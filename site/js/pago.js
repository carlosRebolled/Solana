// Página de pago con PayPal.
// Con servidor (server/): el servidor calcula el total, valida el cupón, crea la orden en PayPal y
// solo da acceso cuando PayPal confirma el cobro. El navegador nunca decide el precio ni el acceso.
// Mientras el servidor no tenga las claves de PayPal, los pagos están apagados: el pedido se ve completo, pero el
// botón dice «Los pagos abren pronto» (menos en un pedido de USD 0). Con las claves todo se enciende solo.
// Sin servidor (GitHub Pages): VISTA PREVIA, no se conecta a PayPal ni cobra; el pago se simula.
import { courses, payments, discountCodes, discountContactEmail, isForSale, saleState, backend, account } from './data.js';
import { $, tr, esc, courseText, levelText, onLanguage, setTitle, getSession } from './ui.js';
import { recordPurchase, hasAccess, continueCourse } from './entitlements.js';
import { api, connection, refreshAccount } from './backend.js';
import { rules as creditRules, creditState, creditsAllowed, creditsText, creditMoney, recordDemoSpend } from './rewards.js';
import { countries } from './account-fields.js';
import { setFieldError } from './field-error.js';
import { launchText } from './course-sale.js';
import { photoAttrs } from './photos.js';
import { ask } from './ask.js';
import { checkOnLeave, popNumber, swapText, shake, working } from './feel.js';
import { emptyCart, alreadyAsked, askForNotice } from './checkout-stages.js';

const loginHref = () => `./login.html?volver=${encodeURIComponent('./pago.html')}`;

// Qué no se pudo cargar del servidor: 'account' (la cuenta), 'site' (los cursos y sus precios) o null. No es lo
// mismo que no tener sesión: no se manda a iniciar sesión, se ofrece volver a intentarlo.
const notLoaded = !backend ? null : !connection.account ? 'account' : !connection.site ? 'site' : null;
const noCatalog = backend && !connection.site;
const paymentsOff = backend && !noCatalog && !payments.paypal.enabled && !payments.demo;
const updateAccount = () => refreshAccount().catch(() => { /* se verá al recargar */ });

// El dinero se calcula en centavos enteros, igual que en el servidor, para que el total que se ve sea el que se cobra.
const cents = (amount) => Math.round(Number(amount) * 100);
const money = (value) => new Intl.NumberFormat(tr('es-CR', 'en-US'), { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 2 }).format(value / 100);

const readCart = () => {
    try {
        const stored = JSON.parse(localStorage.getItem('solara-demo-cart'));
        return new Set(Array.isArray(stored) ? stored : []);
    } catch {
        return new Set();
    }
};

function items() {
    const cart = readCart();
    return courses.filter((course) => cart.has(course.id) && isForSale(course) && !hasAccess(course.id));
}
const cartIds = () => items().map((course) => course.id);

// Código de descuento aplicado (solo en esta página; no se guarda).
let discount = null;
const normalizeCode = (value) => value.trim().toUpperCase().replace(/\s+/g, '');
// La misma cuenta que couponDiscount en server/src/services/OrderService.js.
function couponOff(subtotal) {
    if (!discount || !subtotal) return 0;
    const value = discount.percent ? Math.round((subtotal * Math.min(discount.percent, 100)) / 100) : cents(discount.amount);
    return Math.min(subtotal, Math.max(0, value));
}

// Créditos que se pueden usar en este pedido: el saldo más los apartados en un pago sin terminar de alguno de estos
// mismos cursos (el servidor cancela ese pedido y los libera al volver a pagar).
let useCredits = false;
function usableCredits(list) {
    if (!getSession() || !creditRules.enabled) return 0;
    const { balance, held = [] } = creditState();
    const waiting = held.filter((entry) => entry.courses.some((id) => list.some((course) => course.id === id)));
    return waiting.reduce((sum, entry) => sum + entry.credits, balance);
}

// Total que mandó el servidor cuando ya no era el que se veía aquí. Vale mientras el pedido siga igual.
let serverTotal = null;
// Pago aprobado en PayPal que el servidor no alcanzó a confirmar (ver «Pagos sin confirmar», más abajo).
let unconfirmed = null;
// Mientras se espera la respuesta del servidor, el botón no se puede volver a tocar.
let busy = false;
// Se acaba de confirmar un pedido ('done') o PayPal lo está revisando ('review'). Con el carrito ya vacío no queda nada que llenar
// ni que pagar: la página pasa al último paso, con lo que se abrió y a dónde seguir.
let finished = '';
const ENDINGS = {
    done: [['Tu matrícula está lista', 'Your enrollment is ready'], ['Tus cursos y tu recibo ya están en tu campus.', 'Your courses and your receipt are now in your campus.']],
    review: [['Recibimos tu pago', 'We received your payment'], ['PayPal lo está revisando. Te damos acceso apenas lo confirme.', 'PayPal is reviewing it. We’ll give you access as soon as they confirm it.']]
};
// Antes de eso, dos momentos sin nada que pagar todavía: el carrito vacío ('empty') y los pagos apagados ('soon').
const WAITING = {
    empty: [['Elige un curso para matricularte', 'Choose a course to enroll'], ['Tu carrito está vacío. Agrega un curso y sigues aquí mismo.', 'Your cart is empty. Add a course and carry on right here.']],
    soon: [['Los pagos abren pronto', 'Payments open soon'], ['Todavía no se puede pagar en el sitio. Tu carrito queda guardado en este navegador; déjanos tu correo y te escribimos cuando puedas matricularte.', 'You can’t pay on the site yet. Your cart stays saved in this browser; leave your email and we’ll write to you when you can enroll.']]
};
const STEPS = [['Selección', 'Selection'], ['Datos y pago', 'Details and payment']];
let start = null; // el título y el texto con los que abrió la página
function renderStep(stage) {
    const ending = Boolean(ENDINGS[stage]);
    const heading = [$('checkout-title'), $('checkout-lead')];
    if (stage) start ??= heading.map((node) => [node.dataset.es, node.dataset.en]);
    if (start) heading.forEach((node, index) => setText(node, ...(ENDINGS[stage] ?? WAITING[stage] ?? start)[index]));
    const classes = document.querySelector('.co-page').classList;
    classes.toggle('is-over', ending);
    classes.toggle('is-review', stage === 'review'); // en el celular, un reloj en lugar del visto
    classes.toggle('is-empty', stage === 'empty');
    classes.toggle('is-soon', stage === 'soon');
    const current = stage === 'empty' ? 0 : ending ? 2 : 1;
    document.querySelectorAll('.co-steps li').forEach((step, index) => {
        const done = index < current;
        step.toggleAttribute('data-done', done);
        step.toggleAttribute('data-current', index === current);
        if (index === current) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
        step.querySelector('.co-step-mark').textContent = done ? '' : index + 1; // ya hecho lleva el visto
        if (STEPS[index]) setText(step.querySelector('[data-es]'), ...STEPS[index].map((text) => (done ? `${index + 1}. ${text}` : text)));
        step.querySelector('.co-sr')?.toggleAttribute('hidden', !done); // no está en una copia de la página de antes
    });
}

// Carrito vacío: en lugar del formulario y los totales en cero, los cursos a la venta para agregar uno. El aviso de lo que se acaba
// de quitar se muda con la lista, porque el resumen no se ve.
function renderEmpty(on) {
    if (!$('empty-cart')) return; // una copia de la página de antes
    $('empty-cart').hidden = !on;
    $('empty-cart-list').innerHTML = on ? emptyCart() : '';
    if (on) $('empty-cart').prepend($('order-status')); else document.querySelector('.co-tools').append($('order-status'));
}

// Pagos apagados: los mismos campos de nombre y correo sirven para pedir el aviso; el método de pago queda plegado.
let soonNow = false;
let askAgain = false; // ya había pedido el aviso y quiere cambiar los datos
function renderSoon(on, list) {
    const card = $('soon-done');
    if (!card) return;
    if (on !== soonNow) {
        soonNow = on;
        $('how-to-pay').open = !on;
        $('soon-button').type = on ? 'submit' : 'button'; // con «Intro» se envía el que se ve
        setText($('details-title'), ...(on ? ['¿A dónde te escribimos?', 'Where should we write to you?'] : ['Tus datos', 'Your details']));
        setText($('buyer-email-label'), ...(on ? ['Correo electrónico', 'Email'] : ['Correo para el acceso y constancia', 'Email for access and receipt']));
        (on ? $('soon-scholarship') : $('pay-methods')).append($('scholarship-note'));
    }
    if (!on) return;
    const asked = alreadyAsked(list) && !askAgain;
    document.querySelector('.co-page').classList.toggle('is-asked', asked);
    card.hidden = !asked;
    card.innerHTML = asked ? `<p><strong>${tr('Listo: te escribiremos cuando puedas matricularte.', 'Done: we’ll write to you when you can enroll.')}</strong></p>
        <p>${esc(new Intl.ListFormat(tr('es', 'en')).format(list.map((course) => courseText(course).title)))}</p>
        <button class="d-link" type="button" id="soon-again">${tr('Usar otro correo', 'Use another email')}</button>` : '';
}
const orderKey = () => JSON.stringify([cartIds(), discount?.code ?? null, useCredits]);

// El pedido, en centavos. El total definitivo lo calcula el servidor (OrderService.priceCart); esta es la misma cuenta.
function totals(list = items()) {
    const subtotal = list.reduce((sum, course) => sum + cents(course.price), 0);
    const coupon = couponOff(subtotal);
    const balance = usableCredits(list);
    const maxCredits = creditsAllowed(balance, subtotal - coupon);
    const credits = useCredits ? maxCredits : 0;
    const creditOff = credits * creditRules.creditCents;
    const order = { subtotal, coupon, balance, maxCredits, credits, total: subtotal - coupon - creditOff };
    if (serverTotal?.key !== orderKey()) return order;
    return { ...order, subtotal: serverTotal.subtotal, coupon: Math.max(0, serverTotal.discount - creditOff), total: serverTotal.total };
}

// Créditos de la cuenta: se usan solo si la persona marca la casilla. El servidor decide cuántos
// (con el tope del panel); aquí se muestra la misma cuenta como vista previa.
function renderCredits({ balance, maxCredits, credits }) {
    $('credits-box').hidden = !maxCredits;
    $('use-credits').checked = useCredits;
    $('credits-label').innerHTML = tr(`Usar mis créditos: <strong>${creditsText(maxCredits)}</strong> <span class="co-nowrap">(− ${creditMoney(maxCredits)})</span>`, `Use my credits: <strong>${creditsText(maxCredits)}</strong> <span class="co-nowrap">(− ${creditMoney(maxCredits)})</span>`);
    $('credits-help').textContent = tr(
        `Tienes ${creditsText(balance)}. Cubren hasta el ${creditRules.maxPercent} % de este pedido; los que no uses se quedan en tu cuenta.`,
        `You have ${creditsText(balance)}. They cover up to ${creditRules.maxPercent}% of this order; any you don’t use stay in your account.`
    );
    $('credits-line').hidden = !credits;
    $('credits-line-label').textContent = tr(`Créditos (${creditsText(credits)})`, `Credits (${creditsText(credits)})`);
    $('order-credits').textContent = credits ? `− ${creditMoney(credits)}` : '';
}

$('use-credits').addEventListener('change', (event) => { useCredits = event.target.checked; renderSummary(); });

function renderSummary() {
    setTitle(tr('Matrícula y pago', 'Enrollment and payment'));
    removeOwned();
    const subject = encodeURIComponent(tr('Solicitud de código de descuento', 'Discount code request'));
    $('discount-help').hidden = !discountContactEmail;
    $('discount-help').innerHTML = `${tr('¿No tienes un código de descuento? Escríbenos a', 'Don’t have a discount code? Email us at')} <a href="mailto:${esc(discountContactEmail)}?subject=${subject}">${esc(discountContactEmail)}</a> ${tr('y pide el tuyo.', 'to request one.')}`;
    // Sin el catálogo no se sabe qué hay en el carrito ni cuánto cuesta: no se muestran los precios de ejemplo.
    const list = noCatalog ? [] : items();
    const shown = (value) => (noCatalog ? '—' : money(value));
    // Sin créditos para usar no se ve la casilla, así que tampoco queda marcada.
    if (!totals(list).maxCredits) useCredits = false;
    const order = totals(list);
    renderCredits(order);
    const lessonsText = (count) => tr(`${count} ${count === 1 ? 'clase' : 'clases'}`, `${count} ${count === 1 ? 'lesson' : 'lessons'}`);
    // Un Early Bird se paga hoy y sus clases abren después: en el celular se dice también aquí.
    const opensText = (course) => (saleState(course) === 'presale' && course.launchDate ? `<small class="solo-celular">${esc(tr(`Abre el ${launchText(course.launchDate, 'es')}`, `Opens ${launchText(course.launchDate, 'en')}`))}</small>` : '');
    $('order-items').innerHTML = list.length
        ? list.map((course) => `<li class="co-item"><img ${photoAttrs(course.image, '72px')} alt="" width="64" height="48"><span class="co-item-text"><strong>${esc(courseText(course).title)}</strong><small>${esc(levelText(course.level))} · ${esc(lessonsText(course.lessons?.length ?? 0))}</small>${opensText(course)}</span><span class="co-item-price">${esc(money(cents(course.price)))}</span>
            <button class="co-remove" type="button" data-remove-item="${course.id}" aria-label="${tr('Quitar del carrito:', 'Remove from cart:')} ${esc(courseText(course).title)}" title="${tr('Quitar', 'Remove')}"></button></li>`).join('')
        : noCatalog ? `<li class="empty">${tr('No pudimos cargar los cursos de tu carrito.', 'We couldn’t load the courses in your cart.')}</li>`
        : `<li class="empty">${tr('Tu carrito está vacío.', 'Your cart is empty.')} <a href="./catalogo.html">${tr('Ver cursos', 'Browse courses')}</a></li>`;
    $('order-count').textContent = list.length ? tr(`${list.length} ${list.length === 1 ? 'curso' : 'cursos'}`, `${list.length} ${list.length === 1 ? 'course' : 'courses'}`) : '';
    $('order-clear').hidden = list.length < 2;
    $('order-subtotal').textContent = shown(order.subtotal);
    $('discount-line').hidden = !discount;
    $('discount-label').textContent = discount ? `(${discount.code})` : '';
    // Solo lo que descuenta el código: los créditos tienen su propia línea.
    $('order-discount').textContent = discount ? `− ${money(order.coupon)}` : '';
    popNumber($('order-total'), shown(order.total));
    $('discount-code').disabled = !list.length;
    $('discount-apply').disabled = !list.length;
    renderPayment(list, order.total);
    // Sin sesión cargada o con un pago por confirmar se queda la página completa: ahí está el aviso con lo que hay que hacer.
    const stage = notLoaded || unconfirmed ? '' : !list.length ? finished || 'empty' : paymentsOff && order.total > 0 ? 'soon' : '';
    renderStep(stage);
    renderEmpty(stage === 'empty');
    renderSoon(stage === 'soon', list);
}

// Los cursos que ya son de la persona salen del carrito, y se le dice.
function removeOwned() {
    const owned = [...readCart()].filter((id) => hasAccess(id));
    if (!owned.length) return;
    localStorage.setItem('solara-demo-cart', JSON.stringify([...readCart()].filter((id) => !hasAccess(id))));
    // Al abrir la página, el idioma se pone después de este código: por eso los nombres se leen al mostrar el aviso.
    requestAnimationFrame(() => {
        const list = owned.map((id) => courses.find((course) => course.id === id)).filter(Boolean);
        if (!list.length) return;
        write('order-status', () => {
            const names = new Intl.ListFormat(tr('es', 'en')).format(list.map((course) => courseText(course).title));
            return list.length === 1
                ? tr(`Quitamos del carrito ${names} porque ya es tuyo.`, `We removed ${names} from the cart because you already own it.`)
                : tr(`Quitamos del carrito ${names} porque ya son tuyos.`, `We removed ${names} from the cart because you already own them.`);
        });
    });
}

// ---------- Botón de pago y avisos ----------

let shownNotice = '';

// Botón principal y, encima, por qué todavía no se puede usar (o qué va a pasar si se toca).
function renderPayment(list, total) {
    const free = backend && ((list.length > 0 && total === 0) || (Boolean(finished) && !list.length));
    const off = paymentsOff && !free;
    const button = $('paypal-button');
    swapText($('pay-label'), off ? tr('Los pagos abren pronto', 'Payments open soon')
        : free && list.length ? tr('Confirmar mi matrícula', 'Confirm my enrollment')
        : list.length ? tr(`Confirmar y pagar ${money(total)}`, `Confirm and pay ${money(total)}`)
        : tr('Confirmar y pagar', 'Confirm and pay'));
    button.classList.toggle('is-arrow', !off);
    button.classList.toggle('is-off', off);
    const blocked = unconfirmed?.courses.some((id) => list.some((course) => course.id === id));
    button.disabled = busy || Boolean(notLoaded) || off || !list.length || Boolean(blocked);

    const notice = notLoaded ? loadProblem()
        : unconfirmed ? unconfirmedNotice()
        : off ? `<p>${tr('Todavía no se puede pagar en el sitio.', 'You can’t pay on the site yet.')} ${writeLink('Escríbenos', 'Write to us')} ${tr('y te avisamos en cuanto abran los pagos.', 'and we’ll let you know as soon as payments open.')}</p>`
        : free && list.length ? `<p>${tr('Tu descuento cubre todo el pedido: no tienes que pagar nada.', 'Your discount covers the whole order: there is nothing to pay.')}</p>`
        : '';
    // Recién publicado, el navegador puede tener guardada por unos minutos la página anterior, sin estos avisos.
    if ($('pay-notice') && notice !== shownNotice) {
        shownNotice = notice;
        $('pay-notice').innerHTML = notice;
        $('pay-notice').hidden = !notice;
        $('pay-notice').classList.toggle('is-warning', Boolean(notLoaded || unconfirmed));
    }
    if ($('pay-help')) $('pay-help').hidden = backend && (!payments.paypal.enabled || free || Boolean(notLoaded));
    // Un texto oculto también se leería como descripción del botón: solo se enlaza lo que se ve.
    const described = ['pay-notice', 'pay-help'].filter((id) => $(id) && !$(id).hidden);
    if (described.length) button.setAttribute('aria-describedby', described.join(' '));
    else button.removeAttribute('aria-describedby');
    // Si el pedido queda en cero, PayPal ya no hace falta: se confirma con el botón principal.
    if (free && list.length && $('paypal-buttons')) $('demo-approval').hidden = true;
    if (backend) { renderBackendNote(free); renderScholarshipNote(list); }
}

const writeLink = (es, en) => `<a href="./#escribenos">${tr(es, en)}</a>`;

const loadProblem = () => `<span>${notLoaded === 'account'
    ? tr('No pudimos cargar tu cuenta. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load your account. Check your connection and try again.')
    : tr('No pudimos cargar los cursos y sus precios. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load the courses and their prices. Check your connection and try again.')}</span>
    <button class="btn btn-outline btn-small" type="button" data-retry>${tr('Reintentar', 'Try again')}</button>`;

document.addEventListener('click', (event) => { if (event.target.closest('[data-retry]')) location.reload(); });

// Aviso de arriba según el estado real de los pagos en el servidor.
function renderBackendNote(free) {
    const note = document.querySelector('.checkout-preview-note');
    if (!note) return;
    note.classList.toggle('is-warning', notLoaded === 'account');
    if (notLoaded === 'account') { note.innerHTML = loadProblem(); return; }
    // Si no cargaron los cursos, ya se dice en el resumen y junto al botón.
    // Con un pedido por pagar y los pagos apagados, lo dicen el título y la tarjeta.
    note.hidden = noCatalog || free || (paymentsOff && items().length > 0) || (payments.paypal.enabled && !payments.demo);
    note.textContent = payments.paypal.enabled
        ? tr('Modo de pruebas activo: además de PayPal puedes simular un pago aprobado.', 'Test mode is on: besides PayPal you can simulate an approved payment.')
        : payments.demo
            ? tr('Los pagos con PayPal todavía no están conectados. Puedes simular un pago aprobado para probar el acceso a las clases.', 'PayPal payments are not connected yet. You can simulate an approved payment to test lesson access.')
            : tr('Los pagos se activarán muy pronto. Todavía no se puede comprar desde el sitio.', 'Payments will be available very soon. You can’t buy from the site yet.');
}

// Las becas de los convenios no se usan aquí, sino en la página de cada curso.
function renderScholarshipNote(list) {
    if (!$('scholarship-note')) return;
    const links = list.map((course) => `<a href="./curso.html?curso=${encodeURIComponent(course.id)}#beca">${esc(courseText(course).title)}</a>`);
    $('scholarship-note').hidden = !list.length;
    $('scholarship-note').innerHTML = `${tr('¿Tienes un código de beca de tu colegio? Úsalo en la página del curso:', 'Do you have a scholarship code from your school? Use it on the course page:')} ${links.join(', ')}.`;
}

// Textos fijos de la página que con servidor son otros. Se cambian en los dos idiomas porque app.js los vuelve a
// poner cada vez que cambia el idioma.
function setText(node, es, en) {
    Object.assign(node.dataset, { es, en });
    node.textContent = tr(es, en);
}
if (paymentsOff || noCatalog) {
    const option = document.querySelector('.co-method input[value="paypal"]');
    const method = option.closest('.co-method');
    const tag = method.querySelector('.co-method-tag');
    option.checked = false;
    option.disabled = true;
    method.classList.add('d-soon');
    method.setAttribute('aria-disabled', 'true');
    // Si el servidor no respondió, no se sabe si se puede pagar: no se dice ni «Inmediato» ni «Próximamente».
    tag.classList.toggle('is-soon', paymentsOff);
    setText(tag, paymentsOff ? 'Próximamente' : '', paymentsOff ? 'Coming soon' : '');
    setText($('agreement-soon'), 'Todavía no está disponible.', 'Not available yet.');
}

// ---------- Datos de la persona ----------

// La misma lista de países del registro, con los nombres en el idioma de la página y sin perder lo elegido.
function renderCountries() {
    const select = $('buyer-country');
    const chosen = select.value;
    select.innerHTML = `<option value="">${tr('Elige un país', 'Choose a country')}</option>${countries.map(([code, es, en]) => `<option value="${code}">${esc(tr(es, en))}</option>`).join('')}`;
    select.value = chosen;
}
renderCountries();

function prefillBuyer() {
    if (!backend || !account.user) return;
    if (!$('buyer-name').value) $('buyer-name').value = account.user.name ?? '';
    if (!$('buyer-email').value) $('buyer-email').value = account.user.email ?? '';
    // Estados Unidos viene elegido por defecto; con cuenta, se usa su país si está en la lista.
    if (account.user.country && [...$('buyer-country').options].some((option) => option.value === account.user.country)) $('buyer-country').value = account.user.country;
}
prefillBuyer();

const buyer = () => ({ name: $('buyer-name').value.trim(), email: $('buyer-email').value.trim(), country: $('buyer-country').value });

// Textos que salen después de una acción. Los que llegan como función se escriben otra vez si cambia el idioma; los del
// servidor ya vienen escritos.
const written = new Map();
function write(id, text) {
    written.set(id, text);
    $(id).textContent = typeof text === 'function' ? text() : text;
}

// Mensaje junto al botón de pago.
function say(text, isError = false) {
    $('checkout-message').classList.toggle('is-error', isError);
    write('checkout-message', text);
}

// Recuadro que sale debajo: iniciar sesión, simular el pago o el pedido confirmado. `draw` devuelve su HTML.
let drawBox = null;
function showBox(draw) {
    drawBox = draw;
    $('demo-approval').hidden = false;
    $('demo-approval').innerHTML = draw();
}

// Qué se revisa en cada campo y qué se dice si falta.
const fieldChecks = {
    'buyer-name': [(input) => input.value.trim().length >= 2, () => tr('Escribe tu nombre completo.', 'Enter your full name.')],
    'buyer-email': [(input) => input.value.trim() !== '' && input.checkValidity(), () => tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.')],
    'buyer-country': [(input) => input.value !== '', () => tr('Elige tu país.', 'Choose your country.')],
    'buyer-terms': [(input) => input.checked, () => tr('Debes aceptar las condiciones de uso y la política de privacidad para continuar.', 'You must accept the terms of use and the privacy policy to continue.')]
};

// El error de cada campo se ve debajo de él y queda unido al campo. Sin texto, se quita.
function showFieldError(id, text) {
    if (!$(`${id}-error`)) return;
    $(`${id}-error`).textContent = text;
    setFieldError($(id), `${id}-error`, Boolean(text));
}

// Marca lo que falta en el formulario y devuelve el primer campo con error. El recuadro de abajo está pegado a las
// condiciones: si solo faltan ellas, lo dice el recuadro y no se repite bajo la casilla.
function markFields() {
    const ids = Object.keys(fieldChecks);
    const failed = ids.filter((id) => !fieldChecks[id][0]($(id)));
    const onlyTerms = failed.join() === 'buyer-terms';
    setFieldError($('buyer-terms'), 'checkout-message', false);
    for (const id of ids) showFieldError(id, failed.includes(id) && !onlyTerms ? fieldChecks[id][1]() : '');
    if (onlyTerms) setFieldError($('buyer-terms'), 'checkout-message', true);
    say(failed.length ? () => `${failed.length > 1 ? `${tr('Revisa los campos marcados.', 'Check the highlighted fields.')} ` : ''}${fieldChecks[failed[0]][1]()}` : '', failed.length > 0);
    return failed[0];
}
// Lleva al campo con error. Con el teclado del celular abierto, lo sube para que él y su mensaje se vean encima.
function goToField(id) {
    $(id).focus();
    if (document.documentElement.hasAttribute('data-keyboard')) $(id).scrollIntoView({ block: 'nearest' });
}
// La tecla «siguiente» del celular pasa del nombre al correo; sin esto enviaría el pedido a medias.
$('buyer-name').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || !document.documentElement.hasAttribute('data-keyboard')) return;
    event.preventDefault();
    goToField('buyer-email');
});
// Al salir de un campo con algo escrito se dice ahí mismo si está mal, sin esperar a pagar. Vacío no se reclama todavía.
checkOnLeave($('checkout-form'), ({ id }) => (fieldChecks[id]?.[0]($(id)) === false ? fieldChecks[id][1]() : ''), ({ id }, text) => showFieldError(id, text));
// Revisa el formulario antes de pagar; si falta algo, lleva a ese campo.
function confirmForm() {
    const failed = markFields();
    if (failed) { goToField(failed); shake(failed === 'buyer-terms' ? $(failed).closest('label') : $(failed)); }
    return !failed;
}

// Al corregir un campo, su error desaparece sin tener que enviar otra vez.
$('checkout-form').addEventListener('input', ({ target }) => {
    if (!target.hasAttribute('aria-invalid') || !fieldChecks[target.id]?.[0](target)) return;
    showFieldError(target.id, '');
    setFieldError(target, 'checkout-message', false);
    say('');
});

// Pagos apagados: pide el aviso con el nombre y el correo del formulario.
function checkNotice() {
    const checks = [...['buyer-name', 'buyer-email'].map((id) => [id, ...fieldChecks[id]]),
        ['soon-consent', (input) => input.checked, () => tr('Marca la casilla para que podamos escribirte.', 'Tick the box so we can write to you.')]];
    const failed = checks.filter(([id, valid]) => !valid($(id)));
    for (const [id, valid, text] of checks) showFieldError(id, valid($(id)) ? '' : text());
    return failed[0]?.[0];
}
async function sendNotice() {
    const button = $('soon-button');
    if (button.disabled) return;
    write('soon-message', '');
    const failed = checkNotice();
    if (failed) { goToField(failed); return; }
    const ready = working(button, () => tr('Enviando…', 'Sending…'));
    try {
        await askForNotice(items(), buyer());
        askAgain = false;
        renderSummary();
        $('soon-done').focus();
    } catch (error) {
        const field = { ...serverFields, consent: 'soon-consent' }[error.details?.field];
        if (field) { showFieldError(field, error.message); goToField(field); }
        // Los pagos abrieron con la página abierta: al recargar sale el pago completo.
        else write('soon-message', error.status === 409 ? `${error.message} ${tr('Recarga la página para matricularte.', 'Reload the page to enroll.')}` : error.message);
    } finally {
        ready();
    }
}
$('soon-consent')?.addEventListener('change', ({ target }) => { if (target.checked) showFieldError('soon-consent', ''); });
document.addEventListener('click', ({ target }) => {
    if (!target.closest('#soon-again')) return;
    askAgain = true;
    renderSummary();
    $('buyer-email').focus();
});

$('checkout-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (soonNow) { sendNotice(); return; }
    if ($('paypal-button').disabled || !confirmForm()) return;
    finished = ''; // el recuadro de abajo pasa a ser el de este pedido
    if (backend) { startBackendCheckout(); return; }
    // Sin cuenta configurada no se abre PayPal: solo se informa. Los datos del formulario no se guardan.
    if (!payments.paypal.enabled) {
        say(() => tr(
            'Todo listo para pagar, pero PayPal todavía no está conectado. Es una vista previa: no se realizó ningún cobro y tus datos no se enviaron ni se guardaron.',
            'Everything is ready to pay, but PayPal is not connected yet. This is a preview: no charge was made and your details were not sent or stored.'
        ));
        renderDemoApproval();
    }
});

// DEMOSTRACIÓN: como PayPal no está conectado, se puede simular un pago aprobado para probar el
// desbloqueo de las clases. Con PayPal real, el desbloqueo lo debe confirmar el servidor.
function renderDemoApproval() {
    if (!getSession()) {
        showBox(() => `<p><strong>${tr('Inicia sesión para que los cursos queden en tu cuenta.', 'Sign in so the courses are added to your account.')}</strong></p>
            <a class="btn btn-primary btn-small" href="${loginHref()}">${tr('Iniciar sesión', 'Sign in')}</a>`);
        return;
    }
    showBox(() => `<p><strong>${tr('Modo demostración', 'Demo mode')}</strong> ${tr('Simula que PayPal aprobó el pago para desbloquear las clases. No se cobra nada.', 'Simulate that PayPal approved the payment to unlock the lessons. Nothing is charged.')}</p>
        <button class="btn btn-primary btn-small" type="button" id="demo-approve">${tr('Simular pago aprobado', 'Simulate approved payment')}</button>`);
}
document.addEventListener('click', (event) => {
    if (!event.target.closest('#demo-approve')) return;
    if (backend) { payOnServer('demo', event.target.closest('#demo-approve')); return; }
    const list = items();
    if (!list.length) return;
    const { subtotal, total, credits } = totals(list);
    const created = recordPurchase(list.map((course) => course.id), { method: 'PayPal', discountRate: subtotal ? (subtotal - total) / subtotal : 0 });
    if (created[0]) recordDemoSpend(credits, created[0].order);
    closeOrder(created.map((entry) => entry.course));
    showApproved(() => tr('Pago aprobado (demostración).', 'Payment approved (demo).'), created.map((entry) => ({ course: courses.find((course) => course.id === entry.course), order: entry.order })));
});

// Pedido terminado: el foco va al paso que sigue. En el celular la página se acorta de golpe y Safari se queda en el pie: se sube
// para que lo primero que se lea sea que el pago está hecho.
function showEnding() {
    $('demo-approval').querySelector('a').focus();
    if (matchMedia('(max-width: 640px)').matches) scrollTo({ top: 0, behavior: 'instant' });
}

// Pago aprobado: qué cursos se abrieron y cuáles quedaron reservados (un Early Bird abre sus clases el día del
// lanzamiento, así que no se ofrece empezarlo). `entries`: [{ course, order? }].
function showApproved(title, entries) {
    const line = ({ course, order }, note = '') => `<li><strong>${esc(courseText(course).title)}</strong>${order ? ` · ${esc(order)}` : ''}${note}</li>`;
    const reserved = entries.filter(({ course }) => saleState(course) === 'presale');
    const open = entries.filter((entry) => !reserved.includes(entry));
    const opens = (course) => tr(`Reservado: las clases se abren el ${launchText(course.launchDate, 'es')}.`, `Pre-ordered: lessons open on ${launchText(course.launchDate, 'en')}.`);
    showBox(() => `<p class="demo-approved"><span class="solo-amplio">✓ </span>${esc(title()).replace(/\S+-\S+/, '<span class="co-nowrap">$&</span>')}${open.length ? ` ${tr('Se desbloquearon:', 'Unlocked:')}` : ''}</p>
        ${open.length ? `<ul>${open.map((entry) => line(entry)).join('')}</ul>` : ''}
        ${reserved.length ? `<ul>${reserved.map((entry) => line(entry, `<br>${esc(opens(entry.course))}`)).join('')}</ul>` : ''}
        <div class="demo-actions">${open.length ? `<a class="btn btn-primary btn-small" href="${esc(continueCourse(open[0].course).href)}">${tr('Empezar a ver', 'Start watching')}</a>` : ''}
        <a class="btn ${open.length ? 'btn-outline' : 'btn-primary'} btn-small" href="./campus.html#cursos">${tr('Ir a mis cursos', 'Go to my courses')}</a>
        <a class="btn btn-outline btn-small" href="./campus.html#pagos">${tr('Ver mi recibo', 'View my receipt')}</a></div>`);
    showEnding();
}

function showDiscountMessage(text, isError) {
    write('discount-message', text);
    $('discount-message').classList.toggle('is-error', isError);
    $('discount-code').setAttribute('aria-invalid', String(isError));
    if (isError) shake($('discount-code'));
}
$('discount-code').addEventListener('input', (event) => { if (event.target.getAttribute('aria-invalid') === 'true') showDiscountMessage('', false); });

$('discount-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizeCode($('discount-code').value);
    if (!code) {
        showDiscountMessage(() => tr('Escribe un código de descuento.', 'Enter a discount code.'), true);
        goToField('discount-code');
        return;
    }
    if (backend) { checkCouponOnServer(code); return; }
    const found = discountCodes.find((entry) => entry.code === code);
    if (!found) {
        showDiscountMessage(() => tr(`El código «${code}» no es válido o ya venció.`, `The code “${code}” is not valid or has expired.`), true);
        goToField('discount-code');
        return;
    }
    discount = found;
    $('discount-code').value = '';
    showDiscountMessage(() => tr(`Código aplicado: ${found.label[0]}.`, `Code applied: ${found.label[1]}.`), false);
    renderSummary();
});

$('discount-remove').addEventListener('click', () => {
    discount = null;
    showDiscountMessage(() => tr('Se quitó el código de descuento.', 'The discount code was removed.'), false);
    renderSummary();
    $('discount-code').focus();
});

// Quitar cursos del pedido (uno por uno o todos). El carrito del encabezado se actualiza solo.
function saveCart(ids) {
    localStorage.setItem('solara-demo-cart', JSON.stringify(ids));
    dispatchEvent(new CustomEvent('solara:cart', { detail: { from: 'checkout' } }));
}
$('order-items').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-item]');
    if (!button) return;
    const id = button.dataset.removeItem;
    const title = () => courseText(courses.find((course) => course.id === id)).title;
    const next = [...readCart()].filter((entry) => entry !== id);
    saveCart(next);
    renderSummary();
    write('order-status', () => tr(`Quitaste «${title()}» del carrito.`, `You removed “${title()}” from the cart.`));
    ($('order-items').querySelector('[data-remove-item]') ?? firstToAdd())?.focus();
});
const firstToAdd = () => $('empty-cart-list')?.querySelector('[data-add-item]') ?? $('empty-cart-list')?.querySelector('a') ?? $('order-items').querySelector('a');
// Con el carrito vacío, «Agregar»: vuelve el formulario con ese curso.
$('empty-cart')?.addEventListener('click', ({ target }) => {
    const id = target.closest('[data-add-item]')?.dataset.addItem;
    if (!id) return;
    saveCart([...readCart(), id]);
    renderSummary();
    write('order-status', () => tr(`Agregaste «${courseText(courses.find((course) => course.id === id)).title}».`, `You added “${courseText(courses.find((course) => course.id === id)).title}”.`));
    $('buyer-name').focus();
});
$('order-clear').addEventListener('click', async () => {
    const sure = await ask({
        icon: 'delete', title: tr('¿Vaciar el carrito?', 'Empty your cart?'),
        text: tr('Se quitan todos los cursos que elegiste. Puedes volver a agregarlos cuando quieras.', 'Every course you picked is removed. You can add them again at any time.'),
        options: [{ value: true, label: tr('Vaciar carrito', 'Empty cart'), tone: 'danger' }]
    });
    if (!sure) return;
    saveCart([]);
    discount = null;
    showDiscountMessage('', false);
    renderSummary();
    write('order-status', () => tr('Vaciaste el carrito.', 'You emptied the cart.'));
    firstToAdd()?.focus();
});

// ---------- Pago con servidor ----------

async function checkCouponOnServer(code) {
    const ready = working($('discount-apply'), () => tr('Revisando…', 'Checking…'));
    try {
        const found = await api('POST', '/api/coupons/check', { code });
        discount = { code: found.code, percent: found.kind === 'percent' ? found.value : null, amount: found.kind === 'amount' ? found.value : null, label: found.label };
        $('discount-code').value = '';
        showDiscountMessage(() => tr(`Código aplicado: ${found.label[0] || found.code}.`, `Code applied: ${found.label[1] || found.label[0] || found.code}.`), false);
        renderSummary();
    } catch (error) {
        showDiscountMessage(error.message, true);
        goToField('discount-code');
    } finally {
        ready();
        $('discount-apply').disabled = !items().length;
    }
}

// Sin sesión no se puede pagar: los cursos quedan a nombre de la cuenta. El código aplicado se guarda para la vuelta.
function askToSignIn() {
    try { if (discount) sessionStorage.setItem('solara-cart-code', discount.code); } catch { /* se escribe otra vez */ }
    say('');
    showBox(() => `<p><strong>${tr('Inicia sesión o crea tu cuenta para que los cursos queden a tu nombre.', 'Sign in or create your account so the courses are added to your name.')}</strong></p>
        <a class="btn btn-primary btn-small" href="${loginHref()}">${tr('Iniciar sesión', 'Sign in')}</a> <a class="btn btn-outline btn-small" href="${loginHref()}#crear">${tr('Crear cuenta', 'Create account')}</a>`);
}

function startBackendCheckout() {
    if (!getSession()) { askToSignIn(); return; }
    // Con un cupón del 100 % no hace falta PayPal: el servidor revisa el pedido y da el acceso.
    if (totals().total === 0) { payOnServer('paypal', $('paypal-button')); return; }
    const paypal = () => (payments.paypal.enabled ? `<p class="co-choice" id="pay-choice" tabindex="-1"><strong>${tr('Elige cómo pagar', 'Choose how to pay')}</strong> <span>${tr('Con tu cuenta de PayPal o con tarjeta.', 'With your PayPal account or by card.')}</span></p>
        <div class="co-paypal" id="paypal-buttons"><p class="co-opening" id="paypal-opening"><span>${tr('Abriendo el pago seguro de PayPal…', 'Opening PayPal’s secure payment…')}</span></p></div>` : '');
    const simulated = () => (payments.demo ? `<p><strong>${tr('Modo de pruebas', 'Test mode')}</strong> ${tr('Simula que el pago fue aprobado. No se cobra nada.', 'Simulate an approved payment. Nothing is charged.')}</p>
        <button class="btn btn-primary btn-small" type="button" id="demo-approve">${tr('Simular pago aprobado', 'Simulate approved payment')}</button>` : '');
    showBox(() => paypal() + simulated());
    if (!payments.paypal.enabled) return;
    // «Confirmar y pagar» deja su lugar a los botones de PayPal: así hay un solo paso siguiente a la vista.
    $('pay-choice').focus();
    drawBox = null; // los botones de PayPal no se vuelven a dibujar
    renderPaypalButtons();
}

let paypalScript = null;
function loadPaypal() {
    paypalScript ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(payments.paypal.clientId)}&currency=${payments.paypal.currency ?? 'USD'}&intent=capture&components=buttons&locale=${tr('es_ES', 'en_US')}`;
        script.onload = () => resolve(window.paypal);
        script.onerror = () => { paypalScript = null; reject(new Error('PayPal')); };
        document.head.append(script);
    });
    return paypalScript;
}

// Pide el pedido con lo que se ve en la página: si el total ya no es ese, el servidor no cobra y manda el nuevo.
async function requestOrder(method) {
    const ids = cartIds();
    const order = await api('POST', '/api/checkout', {
        courses: ids, coupon: discount?.code, buyer: buyer(), method, useCredits,
        expectedTotal: totals().total / 100, acceptTerms: $('buyer-terms').checked
    });
    return { ...order, courses: ids };
}

let currentOrder = null;
async function renderPaypalButtons() {
    // Por qué el servidor no creó el pedido (PayPal solo avisa de que algo falló).
    let rejection = null;
    try {
        const paypal = await loadPaypal();
        await paypal.Buttons({
            style: { layout: 'vertical', shape: 'rect', label: 'pay' },
            // El formulario pudo cambiar después de confirmarlo: se revisa otra vez al tocar PayPal.
            onClick: (data, actions) => (confirmForm() ? actions.resolve() : actions.reject()),
            createOrder: async () => {
                rejection = null;
                try {
                    currentOrder = await requestOrder('paypal');
                    return currentOrder.paypalOrderId;
                } catch (error) {
                    rejection = error;
                    throw error;
                }
            },
            onApprove: async (data, actions) => {
                const error = await confirmPayment({ order: currentOrder.order, courses: currentOrder.courses, user: account.user.id });
                // El banco rechazó la tarjeta: PayPal se abre otra vez, con el mismo pedido, para elegir otra.
                if (error?.code === 'card_declined') return actions.restart();
                return undefined;
            },
            onCancel: () => {
                // Al cancelarlo, el servidor libera los créditos apartados.
                if (currentOrder) api('POST', `/api/checkout/${encodeURIComponent(currentOrder.order)}/cancel`).then(updateAccount).catch(() => { /* se libera al volver a pagar */ });
                say(() => tr('Cancelaste el pago. No se cobró nada.', 'You canceled the payment. Nothing was charged.'));
            },
            onError: () => {
                if (rejection) { explainRejection(rejection); return; }
                say(() => tr('PayPal no pudo completar el pago. No se dio acceso ni se cobró. Inténtalo de nuevo.', 'PayPal could not complete the payment. No access was granted and nothing was charged. Try again.'), true);
            }
        }).render('#paypal-buttons');
        $('paypal-opening')?.remove();
    } catch {
        // Vuelve «Confirmar y pagar», para intentarlo otra vez.
        $('demo-approval').hidden = !payments.demo;
        for (const id of ['pay-choice', 'paypal-buttons']) $(id)?.remove();
        say(() => tr('No se pudo cargar PayPal. Revisa tu conexión y vuelve a intentarlo.', 'PayPal could not be loaded. Check your connection and try again.'), true);
    }
}

// Pedido que no pasa por PayPal: el que queda en cero y el pago simulado del modo de pruebas.
async function payOnServer(method, button) {
    say('');
    busy = true;
    const ready = working(button, method === 'demo' ? tr('Confirmando tu pago…', 'Confirming your payment…') : tr('Confirmando tu matrícula…', 'Confirming your enrollment…'));
    try {
        const order = await requestOrder(method);
        if (order.status !== 'paid') await api('POST', `/api/checkout/${encodeURIComponent(order.order)}/capture`);
        finish(order);
    } catch (error) {
        await explainRejection(error);
    } finally {
        busy = false;
        ready();
        renderSummary();
    }
}

// Campo de la página al que se refiere cada campo que revisa el servidor.
const serverFields = { name: 'buyer-name', email: 'buyer-email', country: 'buyer-country' };

// El servidor no creó el pedido y no se cobró nada: se dice por qué (el mensaje ya llega en el idioma de la página)
// y, si algo cambió con la página abierta, se muestra el pedido al día para confirmarlo de nuevo.
async function explainRejection(error) {
    if (error.status === 401) { askToSignIn(); return; }
    const { field, course, total, subtotal, discount: off } = error.details ?? {};
    // El código ya no vale: se quita, y el total vuelve a ser el de los cursos.
    if (field === 'coupon') discount = null;
    if (error.status === 409 || course) {
        $('demo-approval').hidden = true;
        await Promise.all([refreshPrices(), updateAccount()]);
    }
    renderSummary();
    if (error.code === 'total_changed') {
        serverTotal = { key: orderKey(), total: cents(total), subtotal: cents(subtotal), discount: cents(off) };
        renderSummary();
    }
    say(error.message, true);
    if (field === 'coupon') {
        showDiscountMessage(error.message, true);
        goToField('discount-code');
    } else if (serverFields[field]) {
        showFieldError(serverFields[field], error.message);
        goToField(serverFields[field]);
    }
}

// Precios y estados de venta de hoy: pudieron cambiar con la página abierta (por ejemplo, terminó un Early Bird).
async function refreshPrices() {
    const site = await api('GET', '/api/site-data').catch(() => null);
    for (const { id, state, price, regularPrice, launchDate } of site?.courses ?? []) {
        Object.assign(courses.find((course) => course.id === id) ?? {}, { state, price, regularPrice, launchDate });
    }
    if (site?.rewards) Object.assign(creditRules, site.rewards);
}

// Saca del carrito los cursos de un pedido y deja lista la página para otro.
function closeOrder(ids, ending = 'done') {
    saveCart(cartIds().filter((id) => !ids.includes(id)));
    discount = null;
    useCredits = false;
    finished = ending;
    $('discount-code').value = '';
    showDiscountMessage('', false);
    renderSummary();
    say('');
}

// Pago confirmado por el servidor: se muestran los cursos desbloqueados y se actualiza la cuenta.
function finish({ order, courses: ids, total }) {
    closeOrder(ids);
    updateAccount();
    showApproved(() => (total === 0
        ? tr(`Matrícula confirmada. Pedido ${order}.`, `Enrollment confirmed. Order ${order}.`)
        : tr(`Pago confirmado. Pedido ${order}.`, `Payment confirmed. Order ${order}.`)),
    courses.filter((course) => ids.includes(course.id)).map((course) => ({ course })));
}

// PayPal retuvo el cobro para revisarlo: el acceso llega cuando lo confirme.
function showInReview({ order, courses: ids }) {
    closeOrder(ids, 'review');
    updateAccount();
    const titles = () => courses.filter((course) => ids.includes(course.id)).map((course) => `<li><strong>${esc(courseText(course).title)}</strong></li>`);
    showBox(() => `<p class="demo-approved">${tr('Recibimos tu pago y PayPal lo está revisando.', 'We received your payment and PayPal is reviewing it.')}</p>
        <p>${tr('Te damos acceso apenas lo confirme; no vuelvas a pagar.', 'We’ll give you access as soon as they confirm it; don’t pay again.')} ${tr('Pedido', 'Order')} ${esc(order)}:</p>
        <ul>${titles().join('')}</ul>
        <div class="demo-actions"><a class="btn btn-primary btn-small" href="./campus.html#cursos">${tr('Ir a mis cursos', 'Go to my courses')}</a>
        <a class="btn btn-outline btn-small" href="./#escribenos">${tr('Escríbenos', 'Write to us')}</a></div>`);
    showEnding();
}

// ---------- Pagos sin confirmar ----------
// Si la conexión se corta justo después de aprobar el pago en PayPal, no se sabe si ya se cobró. Ese pedido se
// guarda en este navegador para revisarlo también después de recargar, y no se ofrece pagar otra vez lo mismo.

const unconfirmedKey = 'solara-unconfirmed-payment';
// `payment`: { order, courses: [ids], user, checked }. Sin nada, se borra.
function storeUnconfirmed(payment) {
    try {
        if (payment) localStorage.setItem(unconfirmedKey, JSON.stringify(payment));
        else localStorage.removeItem(unconfirmedKey);
    } catch { /* sin almacenamiento: vale mientras la página siga abierta */ }
}
function readUnconfirmed() {
    try {
        const payment = JSON.parse(localStorage.getItem(unconfirmedKey));
        // Sin sesión, o con otra cuenta, no se muestra; queda guardado para quien hizo el pago.
        if (!payment?.courses || payment.user !== account.user?.id) return null;
        if (!payment.courses.every(hasAccess)) return payment;
        storeUnconfirmed(null);
    } catch { /* guardado a medias: no sirve */ }
    return null;
}

const unconfirmedNotice = () => {
    const order = esc(unconfirmed.order);
    const text = unconfirmed.checked
        ? `<strong>${tr('Todavía no pudimos confirmar tu pago.', 'We still couldn’t confirm your payment.')}</strong> ${tr('Espera unos minutos y revísalo otra vez. Si el cobro no aparece en tu cuenta de PayPal, puedes volver a pagar. Si aparece,', 'Wait a few minutes and check it again. If the charge doesn’t show in your PayPal account, you can pay again. If it does,')} ${writeLink('escríbenos', 'write to us')} ${tr(`con el número de pedido ${order}.`, `with your order number, ${order}.`)}`
        : `<strong>${tr('No pudimos confirmar tu pago; no pagues de nuevo todavía.', 'We couldn’t confirm your payment; don’t pay again yet.')}</strong> ${tr(`Puede que PayPal ya lo haya cobrado. Revisa primero el pedido ${order}.`, `PayPal may have already charged it. Check order ${order} first.`)}`;
    return `<p>${text}</p>
        <div class="demo-actions"><button class="btn btn-primary btn-small" type="button" id="payment-check">${tr('Revisar mi pago', 'Check my payment')}</button>
        ${unconfirmed.checked ? `<button class="btn btn-outline btn-small" type="button" id="payment-again">${tr('Volver a pagar', 'Pay again')}</button>` : ''}</div>`;
};

// Mientras el servidor confirma: qué ya pasó y qué se está haciendo. Son los pasos de verdad, en su orden.
function showProgress(on) {
    $('checkout-message').classList.toggle('is-working', on);
    $('demo-approval').classList.toggle('is-waiting', on);
    $('pay-progress').hidden = !on;
    $('pay-progress').innerHTML = on ? `<li data-done>${tr('PayPal aprobó tu pago', 'PayPal approved your payment')}</li><li data-now>${tr('Confirmamos el cobro', 'We confirm the charge')}</li><li>${tr('Abrimos tu curso', 'We open your course')}</li>` : '';
}

// Confirma con el servidor un pago que PayPal ya aprobó. Se puede repetir: es el mismo pedido y no se cobra dos veces.
// Devuelve el error, si lo hubo.
async function confirmPayment(payment) {
    storeUnconfirmed(payment);
    busy = true;
    renderSummary();
    say(() => tr('Confirmando tu pago…', 'Confirming your payment…'));
    showProgress(true);
    let inReview = false;
    let error = null;
    try {
        ({ inReview } = await api('POST', `/api/checkout/${encodeURIComponent(payment.order)}/capture`));
    } catch (failure) {
        error = failure;
    }
    busy = false;
    showProgress(false);
    // Con estas respuestas se sabe que el pedido no se cobró o ya está cerrado; con las demás no se sabe.
    const closed = error && [400, 402, 403, 404, 409].includes(error.status);
    unconfirmed = error && !closed ? { ...payment, checked: Boolean(unconfirmed) } : null;
    storeUnconfirmed(unconfirmed);
    if (!error) {
        if (inReview) showInReview(payment);
        else finish(payment);
        return null;
    }
    say('');
    if (closed || error.status === 401) await explainRejection(error);
    else $('demo-approval').hidden = true;
    renderSummary();
    $('payment-check')?.focus();
    return error;
}

document.addEventListener('click', ({ target }) => {
    if (busy) return;
    if (target.closest('#payment-check')) confirmPayment(unconfirmed);
    if (!target.closest('#payment-again')) return;
    // En PayPal no aparece el cobro: se cierra ese pedido para poder pagar otra vez. Si el cobro sí existiera, el
    // aviso de PayPal al servidor da el acceso igual.
    api('POST', `/api/checkout/${encodeURIComponent(unconfirmed.order)}/cancel`).then(updateAccount).catch(() => { /* se cierra al crear el pedido nuevo */ });
    unconfirmed = null;
    storeUnconfirmed(null);
    renderSummary();
    $('paypal-button').focus();
});

// ---------- Arranque ----------

if (backend) unconfirmed = readUnconfirmed();
onLanguage(() => {
    renderCountries();
    renderSummary();
    for (const [id, text] of written) if (typeof text === 'function') $(id).textContent = text();
    if (drawBox && !$('demo-approval').hidden) $('demo-approval').innerHTML = drawBox();
    if (!document.querySelector('#checkout-form [aria-invalid]')) return;
    if (soonNow) checkNotice(); else markFields();
});
addEventListener('solara:cart', (event) => { if (event.detail?.from !== 'checkout') renderSummary(); });
addEventListener('solara:account', renderSummary);
addEventListener('storage', ({ key }) => { if (key === 'solara-demo-cart') renderSummary(); });

// Código escrito en la ventana del carrito: se aplica aquí, con la misma validación de siempre.
try {
    const fromCart = sessionStorage.getItem('solara-cart-code');
    sessionStorage.removeItem('solara-cart-code');
    if (fromCart && items().length) {
        $('discount-code').value = fromCart;
        $('discount-form').requestSubmit();
    }
} catch { /* sin almacenamiento: se escribe a mano */ }
