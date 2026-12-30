// Página de pago con PayPal.
// Con servidor (server/): el servidor calcula el total, valida el cupón, crea la orden en PayPal y
// solo da acceso cuando PayPal confirma el cobro. El navegador nunca decide el precio ni el acceso.
// Al llegar con la cuenta abierta, el formulario de la tarjeta se abre solo (paypal-card.js) en la hoja blanca (card-sheet.js).
// Mientras el servidor no tenga las claves de PayPal, los pagos están apagados: el pedido se ve completo y se puede
// pedir un aviso (menos en un pedido de $0, que se confirma). Con las claves todo se enciende solo.
// Sin servidor (GitHub Pages): VISTA PREVIA, no se conecta a PayPal ni cobra; se ve una tarjeta de ejemplo y el pago se simula.
import { courses, payments, discountCodes, discountContactEmail, isForSale, saleState, backend, account, demoAccount } from './data.js';
import { $, tr, dollars, esc, courseText, levelText, onLanguage, setTitle, getSession, savings, regularMark, savingsMark } from './ui.js';
import { recordPurchase, hasAccess, continueCourse } from './entitlements.js';
import { api, applyExtensions, connection, refreshAccount, CHECKOUT_DRAFT } from './backend.js';
import { rules as creditRules, creditState, creditsAllowed, creditsText, creditMoney, recordDemoSpend } from './rewards.js';
import { countries } from './account-fields.js';
import { setFieldError } from './field-error.js';
import { launchText } from './course-sale.js';
import { photoAttrs } from './photos.js';
import { ask } from './ask.js';
import { checkOnLeave, popNumber, shake, working } from './feel.js';
import { emptyCart, alreadyAsked, askForNotice } from './checkout-stages.js';
import { paypalPayment } from './paypal-card.js';
import { showSheet, redrawSheet, sheetState, exampleCard } from './card-sheet.js';

// Recién publicado, el navegador puede tener guardada unos minutos la página anterior, sin la hoja de la tarjeta: se pide otra vez.
if (!$('card-sheet')) {
    let tried = true;
    try { tried = sessionStorage.getItem('solara-pago-nuevo'); sessionStorage.setItem('solara-pago-nuevo', '1'); } catch { /* sin almacenamiento no se insiste */ }
    if (!tried) location.reload();
    await new Promise(() => { /* nada de lo que sigue sirve sin ella */ });
}

const loginHref = () => `./login.html?next=${encodeURIComponent('./checkout.html')}`;

// Qué no se pudo cargar del servidor: 'account' (la cuenta), 'site' (los cursos y sus precios) o null. No es lo
// mismo que no tener sesión: no se manda a iniciar sesión, se ofrece volver a intentarlo.
const notLoaded = !backend ? null : !connection.account ? 'account' : !connection.site ? 'site' : null;
const noCatalog = backend && !connection.site;
const paymentsOff = backend && !noCatalog && !payments.paypal.enabled && !payments.demo;
const updateAccount = () => refreshAccount().catch(() => { /* se verá al recargar */ });

// El dinero se calcula en centavos enteros, igual que en el servidor, para que el total que se ve sea el que se cobra.
const cents = (amount) => Math.round(Number(amount) * 100);
const money = (value) => dollars(value / 100);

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

// Lo que se eligió en esta página, para que siga igual al recargar: { code, credits, buyer, declined }. Vive en la pestaña y se borra al
// terminar el pedido y al cerrar la sesión (backend.js).
let kept = {};
try { kept = JSON.parse(sessionStorage.getItem(CHECKOUT_DRAFT)) ?? {}; } catch { /* sin almacenamiento, vale mientras la página siga abierta */ }
function keep(changes) {
    kept = changes ? { ...kept, ...changes } : {};
    try { if (changes) sessionStorage.setItem(CHECKOUT_DRAFT, JSON.stringify(kept)); else sessionStorage.removeItem(CHECKOUT_DRAFT); } catch { /* igual */ }
}

// Código de descuento aplicado. Al volver se revisa otra vez, como si se acabara de escribir.
let discount = null;
function setDiscount(found) {
    discount = found;
    keep({ code: found?.code });
}
const normalizeCode = (value) => value.trim().toUpperCase().replace(/\s+/g, '');
// La misma cuenta que couponDiscount en server/src/services/OrderService.js.
function couponOff(subtotal) {
    if (!discount || !subtotal) return 0;
    const value = discount.percent ? Math.round((subtotal * Math.min(discount.percent, 100)) / 100) : cents(discount.amount);
    return Math.min(subtotal, Math.max(0, value));
}

// Créditos que se pueden usar en este pedido: el saldo más los apartados en pagos sin terminar, de estos cursos o de otros (el servidor
// cancela esos pedidos y los libera al pagar con créditos).
let useCredits = kept.credits === true;
function usableCredits() {
    if (!getSession() || !creditRules.enabled) return 0;
    const { balance, held = [] } = creditState();
    return held.reduce((sum, entry) => sum + entry.credits, balance);
}

// Total que mandó el servidor cuando ya no era el que se veía aquí. Vale mientras el pedido siga igual.
let serverTotal = null;
// Pago aprobado en PayPal que el servidor no alcanzó a confirmar (ver «Pagos sin confirmar», más abajo).
let unconfirmed = null;
// Mientras se espera la respuesta del servidor, el botón no se puede volver a tocar.
let busy = false;
// Se acaba de confirmar un pedido ('done', o 'reserved' si sus clases abren después) o PayPal lo está revisando ('review'). Con el carrito ya vacío no queda nada que llenar
// ni que pagar: la página pasa al último paso, con lo que se abrió y a dónde seguir.
let finished = '';
const ENDINGS = {
    done: [['Tu matrícula está lista', 'Your enrollment is ready'], ['Tus cursos y tu recibo ya están en tu campus.', 'Your courses and your receipt are now in your campus.']],
    reserved: [['Tu lugar está reservado', 'Your place is reserved'], ['', '']], // la fecha la pone finish
    review: [['Recibimos tu pago', 'We received your payment'], ['PayPal lo está revisando. Te damos acceso apenas lo confirme.', 'PayPal is reviewing it. We’ll give you access as soon as they confirm it.']]
};
// Antes de eso, los momentos sin nada que pagar: el pedido en cero ('free'), el carrito vacío ('empty') y los pagos apagados ('soon').
const WAITING = {
    free: [null, ['Revisa tu pedido y confirma tu matrícula.', 'Check your order and confirm your enrollment.']], // con total 0 no hay nada que pagar
    empty: [['Elige un curso para matricularte', 'Choose a course to enroll'], ['Tu carrito está vacío. Agrega un curso y sigues aquí mismo.', 'Your cart is empty. Add a course and carry on right here.']],
    soon: [['Los pagos abren pronto', 'Payments open soon'], ['Todavía no se puede pagar en el sitio. Tu carrito queda guardado en este navegador; déjanos tu correo y te escribimos cuando puedas matricularte.', 'You can’t pay on the site yet. Your cart stays saved in this browser; leave your email and we’ll write to you when you can enroll.']]
};
const STEPS = [['Selección', 'Selection'], ['Datos y pago', 'Details and payment']];
let start = null; // el título y el texto con los que abrió la página
function renderStep(stage) {
    const ending = Boolean(ENDINGS[stage]);
    const waits = ending && stage !== 'done'; // el acceso todavía no llega: el último paso no se da por alcanzado
    const heading = [$('checkout-title'), $('checkout-lead')];
    if (stage) start ??= heading.map((node) => [node.dataset.es, node.dataset.en]);
    if (start) heading.forEach((node, index) => setText(node, ...((ENDINGS[stage] ?? WAITING[stage] ?? start)[index] ?? start[index])));
    const classes = document.querySelector('.co-page').classList;
    classes.toggle('is-over', ending);
    classes.toggle('is-review', stage === 'review'); // en el celular, un reloj en lugar del visto
    classes.toggle('is-empty', stage === 'empty');
    classes.toggle('is-soon', stage === 'soon');
    const current = stage === 'empty' ? 0 : ending ? 2 : 1;
    document.querySelectorAll('.co-steps li').forEach((step, index) => {
        const done = index < current;
        step.toggleAttribute('data-done', done);
        const here = index === current && !waits;
        step.toggleAttribute('data-current', here);
        if (here) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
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
        $('soon-button').type = on ? 'submit' : 'button'; // con «Intro» se envía el que se ve
        setText($('details-title'), ...(on ? ['¿A dónde te escribimos?', 'Where should we write to you?'] : ['Tus datos', 'Your details']));
        setText($('buyer-email-label'), ...(on ? ['Correo electrónico', 'Email'] : ['Correo para el acceso y el recibo', 'Email for access and receipt']));
        (on ? $('soon-scholarship') : $('pay-scholarship')).append($('scholarship-note'));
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
    const balance = usableCredits();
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

$('use-credits').addEventListener('change', (event) => { useCredits = event.target.checked; keep({ credits: useCredits }); renderSummary(); });

function renderSummary() {
    setTitle(tr('Matrícula y pago', 'Enrollment and payment'));
    removeOwned();
    const subject = encodeURIComponent(tr('Problema con un código de descuento', 'Problem with a discount code'));
    $('discount-help').innerHTML = `${tr('¿Debería funcionar? Escríbenos a', 'Should it work? Email us at')} <a href="mailto:${esc(discountContactEmail)}?subject=${subject}">${esc(discountContactEmail)}</a>.`;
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
    // Quien ya lo tuvo paga la extensión, no el curso completo.
    const extendsText = (course) => (course.extension ? `<small>${tr('Extensión de 12 meses de tu acceso', '12-month extension of your access')}</small>` : '');
    $('order-items').innerHTML = list.length
        ? list.map((course) => `<li class="co-item"><img ${photoAttrs(course.image, '72px')} alt="" width="64" height="48"><span class="co-item-text"><strong>${esc(courseText(course).title)}</strong><small>${esc(levelText(course.level))} · ${esc(lessonsText(course.lessons?.length ?? 0))}</small>${opensText(course)}${extendsText(course)}</span><span class="co-item-price">${savings(course) ? `${regularMark(course)} ${savingsMark(course)} ` : ''}<span>${esc(money(cents(course.price)))}</span></span>
            <button class="co-remove" type="button" data-remove-item="${course.id}" aria-label="${tr('Quitar del carrito:', 'Remove from cart:')} ${esc(courseText(course).title)}" title="${tr('Quitar', 'Remove')}"></button></li>`).join('')
        : noCatalog ? `<li class="empty">${tr('No pudimos cargar los cursos de tu carrito.', 'We couldn’t load the courses in your cart.')}</li>`
        : `<li class="empty">${tr('Tu carrito está vacío.', 'Your cart is empty.')} <a href="./catalog.html">${tr('Ver cursos', 'Browse courses')}</a></li>`;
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
    renderToggle(list, order, shown(order.total));
    // Sin sesión cargada o con un pago por confirmar se queda la página completa: ahí está el aviso con lo que hay que hacer.
    const stage = notLoaded || unconfirmed ? '' : !list.length ? finished || 'empty' : paymentsOff && order.total > 0 ? 'soon' : order.total === 0 && list.length ? 'free' : '';
    document.querySelector('.co-summary').classList.toggle('is-fold', list.length > 0 && stage !== 'soon');
    renderStep(stage);
    renderEmpty(stage === 'empty');
    renderSoon(stage === 'soon', list);
}

// En una sola columna (celular y tableta), el resumen empieza en un renglón: qué se compra y cuánto es. Se abre ahí mismo.
let summaryOpen = false;
function renderToggle(list, { maxCredits, credits }, total) {
    const more = discount ? tr(`Código ${discount.code} aplicado`, `Code ${discount.code} applied`)
        : maxCredits && !credits ? tr('Puedes usar tus créditos', 'You can use your credits') : tr('Ver el resumen', 'View summary');
    const [first] = list;
    const html = summaryOpen || !first
        ? `<span class="co-toggle-text"><strong>${tr('Resumen del pedido', 'Order summary')}</strong><small>${tr('Ocultar', 'Hide')}</small></span><b>${esc(total)}</b>`
        : `<img ${photoAttrs(first.image, '56px')} alt="" width="56" height="56"><span class="co-toggle-text"><strong>${esc(list.length === 1 ? courseText(first).title : tr(`${list.length} cursos`, `${list.length} courses`))}</strong><small>${esc(more)}</small></span><b>${esc(total)}</b>`;
    if (html !== toggleShown) $('summary-toggle').innerHTML = toggleShown = html;
    $('summary-toggle').setAttribute('aria-expanded', String(summaryOpen));
    document.querySelector('.co-summary').classList.toggle('is-open', summaryOpen);
}
let toggleShown = '';
$('summary-toggle').addEventListener('click', () => { summaryOpen = !summaryOpen; renderSummary(); });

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

// ---------- Qué se ve en el lugar del pago ----------

let signedOut = false; // el servidor dijo que la sesión ya se cerró
let termsAsked = false; // el servidor pidió aceptar las condiciones
// Solo hace falta la casilla si la cuenta no ha aceptado las condiciones vigentes.
const mustAccept = () => backend && Boolean(account.user) && (termsAsked || !account.user.termsCurrent);
const agreed = () => !mustAccept() || $('buyer-terms').checked;

// La sesión se cerró justo al pagar: hay un pago por confirmar y, para revisarlo, primero hay que entrar.
const mustReturn = () => Boolean(unconfirmed) && signedOut;

function payMode(list, total) {
    const blocked = mustReturn() || unconfirmed?.courses.some((id) => list.some((course) => course.id === id));
    if (unconfirmed && !getSession()) return 'signin'; // el recuadro de entrar dice que ese pago está pendiente
    if (notLoaded || blocked || !list.length) return 'none';
    if (paymentsOff && total > 0) return 'soon';
    if (!getSession() || signedOut) return 'signin';
    if (!payerReady() || (editing && fieldsChanged())) return 'buyer';
    if (total === 0) return 'free';
    if (!agreed()) return 'terms';
    return payments.paypal.enabled ? 'card' : 'example';
}

// El botón de PayPal solo se ve si puede servir: si su código no cargó, queda la hoja con «Reintentar».
let accountShown = false;
function renderAccount(on = accountShown) {
    accountShown = on;
    const useless = $('paypal-account').hasAttribute('disabled')
        && (['broken', 'refused'].includes(sheetState()) || (sheetState() === 'slow' && !customElements.get('paypal-button')));
    $('paypal-other').hidden = !on || useless;
}

let shownNotice = '';
const SHEET = ['card', 'terms', 'buyer', 'example'];

function renderPayment(list, total) {
    const mode = payMode(list, total);
    const free = total === 0 && list.length > 0;
    const paying = [...SHEET, 'free'].includes(mode);

    $('terms-ask').hidden = !paying || !mustAccept();
    $('terms-line').hidden = !paying || mustAccept();
    $('free-button').hidden = mode !== 'free';
    $('free-button').disabled = mode !== 'free' || busy;
    renderAccount(mode === 'card');
    // Con PayPal encendido en el modo de pruebas, además se puede simular; sin PayPal, eso ya lo hace la tarjeta de ejemplo.
    $('demo-simulate').hidden = mode !== 'card' || !payments.demo;
    renderBuyer(mode);
    renderSignIn(mode === 'signin');

    const notice = notLoaded ? loadProblem()
        : unconfirmed && getSession() ? unconfirmedNotice()
        : mode === 'free' ? `<p>${tr('Tu descuento cubre todo el pedido: no tienes que pagar nada.', 'Your discount covers the whole order: there is nothing to pay.')}</p>`
        : '';
    if ($('pay-notice') && notice !== shownNotice) {
        shownNotice = notice;
        $('pay-notice').innerHTML = notice;
        $('pay-notice').hidden = !notice;
        $('pay-notice').classList.toggle('is-warning', Boolean(notice && (notLoaded || unconfirmed)));
    }
    if (backend) renderScholarshipNote(list);
    renderPreviewNote(free || (Boolean(finished) && !list.length));

    $('card-sheet').hidden = !SHEET.includes(mode) || (free && mode === 'buyer');
    popNumber($('sheet-total'), money(total));
    renderCard(mode, total);
}

// ---------- La tarjeta ----------

let cardKey = null; // con qué pedido se abrió la tarjeta que se ve
let cardTotal = null;
let cardTimer = null;
let cardLanguage = null;
// Al abrir la página, app.js pone el idioma después de este código: se espera a que esté, porque el formulario sale en ese idioma.
const languageSet = new Promise((resolve) => {
    document.addEventListener('solara:language', resolve, { once: true });
    setTimeout(resolve, 1500);
});
let openedAt = 0;
let freshNext = false; // PayPal no pudo con ese pedido: el siguiente intento lleva uno nuevo
let repriced = 0; // cuántas veces seguidas cambió el total al pedirlo
let checkingCode = false; // hay un código por revisar: la tarjeta espera, para no abrirse con el total sin descuento

const wantedKey = (total) => JSON.stringify([account.user?.id, orderKey(), total, payer(), mustAccept()]);

const paypal = paypalPayment({
    box: $('card-box'),
    config: () => ({ ...payments.paypal, language: tr('es', 'en'), country: payer().country, title: tr('Formulario de tarjeta de PayPal', 'PayPal card form') }),
    request: (fresh) => requestOrder('paypal', fresh),
    cancel: ({ order }) => api('POST', `/api/checkout/${encodeURIComponent(order)}/cancel`, undefined, { timeout: ORDER_WAIT }).then(() => { updateAccount(); }), // el campus dice otra vez el saldo completo
    on: {
        opening: () => { showSheet('opening', { changed: cardTotal?.changed }); renderAccount(); },
        slow: () => put('slow'),
        open: () => { openedAt = Date.now(); repriced = 0; freshNext = false; cardTotal = { value: cardTotal?.value }; put('open'); },
        // Con la ventana de PayPal abierta, el pedido sigue en uso.
        closed: () => {
            put('closed');
            if (sheetState() === 'account') return false;
            $('card-open').focus();
            return true;
        },
        warned: () => say(() => tr('PayPal no pudo usar esos datos y no se cobró nada. Revísalos en el formulario o prueba con otra tarjeta.', 'PayPal couldn’t use those details and nothing was charged. Check them in the form or try another card.'), true),
        broken: (hadOrder) => { freshNext = hadOrder; put('broken'); },
        refused: refuseCard,
        approve: async (order, byAccount) => {
            const error = await confirmPayment({ order: order.order, courses: order.courses, user: account.user.id }, byAccount);
            // El banco rechazó la tarjeta, o el pedido se cerró en otra pestaña sin cobrarse: se abre otra vez, lista para intentarlo.
            return error?.code === 'card_declined' || error?.status === 409 ? 'again' : 'done';
        },
        accountReady: (on) => { $('paypal-account').toggleAttribute('disabled', !on); renderAccount(); },
        accountOpen: () => { say(''); if (sheetState() !== 'account') beforeAccount = sheetState(); showSheet('account'); $('paypal-account').setAttribute('disabled', ''); },
        accountClosed: (failed) => {
            if (beforeAccount === 'closed') paypal.release();
            backToCard();
            if (failed) say(() => tr('No se pudo abrir la ventana de PayPal. No se cobró nada: inténtalo de nuevo o paga con tarjeta.', 'The PayPal window could not be opened. Nothing was charged: try again or pay by card.'), true);
            else say(() => tr('Cerraste la ventana de PayPal. No se cobró nada.', 'You closed the PayPal window. Nothing was charged.'));
        }
    }
});
let beforeAccount = 'open';
// Lo que le pasa a la tarjeta mientras la ventana de PayPal está abierta se ve al volver: lo de encima sigue diciendo que hay que terminar allá.
function put(state) {
    if (sheetState() === 'account') beforeAccount = state; else showSheet(state);
    renderAccount();
}
// PayPal no siempre avisa que su ventana se cerró (por ejemplo, si no terminó de cargar): por eso también se vuelve con un botón, o sola
// cuando la persona regresa a la página. Los dos caminos usan el mismo pedido, así que no se puede pagar dos veces.
function backToCard() {
    if (sheetState() === 'account') showSheet(beforeAccount);
    $('paypal-account').removeAttribute('disabled');
}
addEventListener('focus', () => setTimeout(() => { if (sheetState() === 'account' && !busy && document.hasFocus()) backToCard(); }, 2000));

function openCard(options = {}) {
    clearTimeout(cardTimer);
    cardLanguage = tr('es', 'en');
    // Después de un rechazo, siempre con un pedido nuevo (también al recargar): PayPal ya no trae escrito el nombre en uno que se vuelve a abrir.
    paypal.open({ ...options, fresh: options.fresh ?? (freshNext || Boolean(kept.declined)) });
}

// Abre la tarjeta al llegar y cada vez que cambia algo del pedido, siempre una sola. Si nada cambió, no se toca: se perdería lo escrito.
function renderCard(mode, total) {
    if (busy) return;
    if (mode !== 'card') {
        clearTimeout(cardTimer);
        if (cardKey !== null) { cardKey = null; paypal.close({ free: mode === 'none' }); }
        if (mode === 'example') $('card-box').innerHTML = exampleCard({ name: payer().name, total: money(total) });
        if (SHEET.includes(mode)) showSheet(mode);
        return;
    }
    if (checkingCode) { showSheet('opening'); return; }
    const key = wantedKey(total);
    if (key === cardKey) return;
    const first = cardKey === null;
    cardKey = key;
    cardTotal = { value: total, changed: cardTotal && cardTotal.value !== total ? money(total) : cardTotal?.changed };
    if (first) {
        cardLanguage = null;
        languageSet.then(() => { if (cardKey === key && cardLanguage === null && !busy) openCard(); });
        return;
    }
    // La de antes se cierra ya; la nueva espera un momento por si cambia algo más.
    say('');
    paypal.close();
    showSheet('opening', { changed: cardTotal.changed });
    clearTimeout(cardTimer);
    cardTimer = setTimeout(openCard, 400);
}
// Si el idioma cambia mientras se abre, se abre en el nuevo. Ya abierta no se toca: se perdería lo escrito.
function followLanguage() {
    if (cardKey && !busy && cardLanguage && cardLanguage !== tr('es', 'en') && ['opening', 'slow'].includes(sheetState())) openCard();
}

$('card-open').addEventListener('click', () => {
    if (sheetState() === 'account') { backToCard(); return; }
    say('');
    renderSummary();
    openCard({ invited: true });
});
$('paypal-account').addEventListener('click', () => { if (!$('paypal-account').hasAttribute('disabled')) paypal.openAccount(); });
$('buyer-terms').addEventListener('change', () => { showFieldError('buyer-terms', ''); renderSummary(); });

// PayPal guarda una orden unas tres horas: al volver a una página que quedó abierta mucho rato, se abre con un pedido nuevo.
document.addEventListener('visibilitychange', () => {
    if (document.hidden || busy || sheetState() !== 'open' || !cardKey || Date.now() - openedAt < 100 * 60_000) return;
    openCard({ fresh: true });
});
addEventListener('pageshow', ({ persisted }) => { if (persisted && cardKey && !busy) openCard(); });

// El servidor no hizo el pedido: se dice por qué. Si con eso cambió lo que hay que pagar, la tarjeta se abre sola con lo nuevo; si no,
// queda cerrada, con el botón para volver a intentarlo.
async function refuseCard(error) {
    const before = cardKey;
    showSheet('refused');
    renderAccount();
    if (error.code === 'total_changed') repriced += 1;
    await explainRejection(error);
    if (cardKey === before || repriced <= 2) return;
    clearTimeout(cardTimer);
    showSheet('refused');
    renderAccount();
}

const writeLink = (es, en) => `<a href="./#write-to-us">${tr(es, en)}</a>`;

const loadProblem = () => `<span>${notLoaded === 'account'
    ? tr('No pudimos cargar tu cuenta. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load your account. Check your connection and try again.')
    : tr('No pudimos cargar los cursos y sus precios. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load the courses and their prices. Check your connection and try again.')}</span>
    <button class="btn btn-outline btn-small" type="button" data-retry>${tr('Reintentar', 'Try again')}</button>`;

document.addEventListener('click', (event) => { if (event.target.closest('[data-retry]')) location.reload(); });

// Aviso de arriba: en la demostración, que es una vista previa; con servidor, según el estado real de los pagos.
function renderPreviewNote(free) {
    const note = document.querySelector('.checkout-preview-note');
    if (!note) return;
    if (!backend) { note.hidden = false; return; }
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
    const links = list.map((course) => `<a href="./course.html?course=${encodeURIComponent(course.id)}#scholarship">${esc(courseText(course).title)}</a>`);
    $('scholarship-note').hidden = !list.length;
    $('scholarship-note').innerHTML = `${tr('¿Tienes un código de beca de tu colegio? Úsalo en la página del curso:', 'Do you have a scholarship code from your school? Use it on the course page:')} ${links.join(', ')}.`;
}

// Textos fijos de la página que con servidor son otros. Se cambian en los dos idiomas porque app.js los vuelve a
// poner cada vez que cambia el idioma.
function setText(node, es, en) {
    Object.assign(node.dataset, { es, en });
    node.textContent = tr(es, en);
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

// Quién paga: viene de la cuenta. `edited` es lo que se cambió con «Cambiar», solo para esta compra y para quien lo cambió.
const whose = () => account.user?.id ?? 'demo';
let edited = getSession() && kept.buyer?.user === whose() ? kept.buyer.data : null;
let editing = false;
const fromAccount = () => (!getSession() ? { name: '', email: '', country: '' }
    : backend ? { name: account.user.name ?? '', email: account.user.email ?? '', country: account.user.country ?? '' }
    : { name: tr(...demoAccount.name), email: demoAccount.email, country: demoAccount.country ?? '' });
const payer = () => edited ?? fromAccount();
const payerReady = () => payer().name.trim().length >= 2 && payer().email !== '';
const buyer = () => ({ name: $('buyer-name').value.trim(), email: $('buyer-email').value.trim(), country: $('buyer-country').value });
const fillBuyer = () => { for (const [key, value] of Object.entries(payer())) $(`buyer-${key}`).value = value; };
const fieldsChanged = () => { const [now, before] = [buyer(), payer()]; return Object.keys(now).some((key) => now[key] !== before[key]); };

function renderBuyer(mode) {
    const paying = [...SHEET, 'free'].includes(mode);
    if (paying && !payerReady()) editing = true; // le falta el nombre: se pide de una vez
    if (!paying) editing = false;
    $('buyer-card').hidden = !paying && mode !== 'soon';
    $('buyer-card').classList.toggle('is-line', paying && !editing);
    $('buyer-shown').textContent = payer().email;
    $('buyer-line').hidden = editing;
    $('buyer-change').setAttribute('aria-expanded', String(editing));
    $('buyer-fields').hidden = paying && !editing;
    $('buyer-cancel').hidden = !payerReady();
}
$('buyer-change').addEventListener('click', () => {
    editing = true;
    fillBuyer();
    renderSummary();
    $('buyer-name').focus();
});
function closeBuyer() {
    editing = false;
    fillBuyer();
    for (const id of ['buyer-name', 'buyer-email', 'buyer-country']) showFieldError(id, '');
    renderSummary();
    $('buyer-change').focus();
}
$('buyer-cancel').addEventListener('click', closeBuyer);
function saveBuyer() {
    if (!confirmBuyer()) return;
    if (fieldsChanged()) { edited = buyer(); keep({ buyer: { user: whose(), data: edited } }); }
    closeBuyer();
}

// Textos que salen después de una acción. Los que llegan como función se escriben otra vez si cambia el idioma; los del
// servidor ya vienen escritos.
const written = new Map();
function write(id, text) {
    written.set(id, text);
    $(id).textContent = typeof text === 'function' ? text() : text;
}

// Mensaje encima de la tarjeta.
function say(text, isError = false) {
    $('checkout-message').classList.toggle('is-error', isError);
    write('checkout-message', text);
}

// Recuadro que ocupa el lugar de la tarjeta: iniciar sesión o el pedido confirmado. `draw` devuelve su HTML.
let drawBox = null;
function showBox(draw) {
    drawBox = draw;
    $('demo-approval').hidden = !draw;
    $('demo-approval').innerHTML = draw ? draw() : '';
}
// Otro curso después de terminar un pedido: la página vuelve a ser la de pagar.
function startAgain() {
    if (finished && items().length) { finished = ''; showBox(null); }
    renderSummary();
}

// Qué se revisa en cada campo y qué se dice si falta.
const fieldChecks = {
    'buyer-name': [(input) => input.value.trim().length >= 2, () => tr('Escribe tu nombre completo.', 'Enter your full name.')],
    'buyer-email': [(input) => input.value.trim() !== '' && input.checkValidity(), () => tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.')],
    'buyer-country': [(input) => input.value !== '', () => tr('Elige tu país.', 'Choose your country.')]
};

// El error de cada campo se ve debajo de él y queda unido al campo. Sin texto, se quita.
function showFieldError(id, text) {
    if (!$(`${id}-error`)) return;
    $(`${id}-error`).textContent = text;
    setFieldError($(id), `${id}-error`, Boolean(text));
}

// Marca lo que falta en los datos y devuelve el primer campo con error.
function markFields() {
    const failed = Object.keys(fieldChecks).filter((id) => !fieldChecks[id][0]($(id)));
    for (const id of Object.keys(fieldChecks)) showFieldError(id, failed.includes(id) ? fieldChecks[id][1]() : '');
    return failed[0];
}
const acceptText = () => tr('Debes aceptar las condiciones de uso y la política de privacidad para continuar.', 'You must accept the terms of use and the privacy policy to continue.');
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
// Al salir de un campo con algo escrito se dice ahí mismo si está mal, sin esperar a guardar. Vacío no se reclama todavía.
checkOnLeave($('checkout-form'), ({ id }) => (fieldChecks[id]?.[0]($(id)) === false ? fieldChecks[id][1]() : ''), ({ id }, text) => showFieldError(id, text));
function confirmBuyer() {
    const failed = markFields();
    if (failed) { goToField(failed); shake($(failed)); }
    return !failed;
}

// Al corregir un campo, su error desaparece sin tener que enviar otra vez. Con un cambio a medias, la tarjeta espera a que se guarde.
$('checkout-form').addEventListener('input', ({ target }) => {
    if (!fieldChecks[target.id]) return;
    if (target.hasAttribute('aria-invalid') && fieldChecks[target.id][0](target)) showFieldError(target.id, '');
    if (editing) renderSummary();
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
    if (soonNow) sendNotice(); else if (editing) saveBuyer();
});

// Pedido en cero: no hay tarjeta, solo se confirma.
$('free-button').addEventListener('click', () => {
    if (!agreed()) {
        showFieldError('buyer-terms', acceptText());
        goToField('buyer-terms');
        shake($('buyer-terms').closest('label'));
        return;
    }
    if (backend) payOnServer('paypal', $('free-button')); else approveDemo();
});

// DEMOSTRACIÓN: como PayPal no está conectado, se puede simular un pago aprobado para probar el
// desbloqueo de las clases. Con PayPal real, el desbloqueo lo debe confirmar el servidor.
document.addEventListener('click', ({ target }) => {
    const button = target.closest('[data-demo-approve]');
    if (!button || busy) return;
    if (backend) payOnServer('demo', button); else approveDemo();
});
function approveDemo() {
    const list = items();
    if (!list.length) return;
    const { email } = payer();
    const { subtotal, total, credits } = totals(list);
    const created = recordPurchase(list.map((course) => course.id), { method: 'PayPal', discountRate: subtotal ? (subtotal - total) / subtotal : 0 });
    if (created[0]) recordDemoSpend(credits, created[0].order);
    const bought = courses.filter((course) => created.some((entry) => entry.course === course.id));
    closeOrder(bought.map((course) => course.id), endingFor(bought));
    showApproved(() => tr('Pago aprobado (demostración).', 'Payment approved (demo).'), bought, { order: created.map((entry) => entry.order).join(', '), email });
}

// Pedido terminado: el foco va al paso que sigue. La página se acorta de golpe y puede quedar más abajo: si el título no se ve, se sube
// para que lo primero que se lea sea que el pago está hecho.
function showEnding() {
    $('demo-approval').querySelector('a').focus({ preventScroll: true });
    const { top, bottom } = $('checkout-title').getBoundingClientRect();
    if (matchMedia('(max-width: 640px)').matches || top < (document.querySelector('.d-top')?.offsetHeight ?? 0) || bottom > innerHeight) scrollTo({ top: 0, behavior: 'instant' });
}

// Un Early Bird se paga hoy y sus clases abren después: si todo el pedido es así, el lugar queda reservado y se dice desde cuándo.
const opensOn = (course) => ['es', 'en'].map((language) => launchText(course.launchDate, language));
function endingFor(bought) {
    if (!bought.length || !bought.every((course) => saleState(course) === 'presale')) return 'done';
    const [es, en] = opensOn(bought[0]);
    const same = es && bought.every((course) => course.launchDate === bought[0].launchDate);
    ENDINGS.reserved[1] = same ? [`Las clases abren el ${es}. Tu recibo ya está en tu campus.`, `Lessons open on ${en}. Your receipt is now in your campus.`]
        : ['Abajo dice cuándo abre cada curso. Tu recibo ya está en tu campus.', 'Below you can see when each course opens. Your receipt is now in your campus.'];
    return 'reserved';
}

// Pago aprobado: qué se compró, con su foto, y un solo botón principal. Debajo, el número de pedido y a nombre de quién quedó.
// Un Early Bird abre sus clases el día del lanzamiento, así que no se ofrece empezarlo.
function showApproved(title, bought, { order, email }) {
    const open = bought.filter((course) => saleState(course) !== 'presale');
    const state = (course) => (open.includes(course) ? tr('Ya está abierto.', 'It’s open now.')
        : tr(`Reservado: las clases se abren el ${opensOn(course)[0]}.`, `Pre-ordered: lessons open on ${opensOn(course)[1]}.`));
    const card = (course) => `<li><img ${photoAttrs(course.image, '96px')} alt="" width="96" height="72"><span><strong>${esc(courseText(course).title)}</strong><small>${esc(state(course))}</small></span></li>`;
    showBox(() => `<p class="demo-approved"><span class="solo-amplio">✓ </span>${esc(title())}${open.length ? ` ${tr('Ya puedes empezar.', 'You can start now.')}` : ''}</p>
        <ul class="co-bought">${bought.map(card).join('')}</ul>
        <div class="demo-actions">${open.length ? `<a class="btn btn-primary btn-small" href="${esc(continueCourse(open[0]).href)}">${tr('Empezar a ver', 'Start watching')}</a>
        <a class="d-link" href="./campus.html#courses">${tr('Ir a mis cursos', 'Go to my courses')}</a>` : `<a class="btn btn-primary btn-small" href="./campus.html#courses">${tr('Ir a mis cursos', 'Go to my courses')}</a>`}
        <a class="d-link" href="./campus.html#billing">${tr('Ver mi recibo', 'View my receipt')}</a></div>
        <p class="co-small co-order">${tr('Pedido', 'Order')} <span class="co-nowrap">${esc(order)}</span> · ${tr('Recibo a nombre de', 'Receipt for')} <strong>${esc(email)}</strong></p>`);
    showEnding();
}

function showDiscountMessage(text, isError) {
    write('discount-message', text);
    $('discount-help').hidden = !(isError && $('discount-code').value && discountContactEmail);
    $('discount-message').classList.toggle('is-error', isError);
    $('discount-code').setAttribute('aria-invalid', String(isError));
    if (isError) shake($('discount-code'));
}
$('discount-code').addEventListener('input', (event) => { if (event.target.getAttribute('aria-invalid') === 'true') showDiscountMessage('', false); });

// El código empieza plegado: quien no tiene uno no lo busca. Se abre al tocarlo, con un código aplicado y si hay un error que corregir.
function openDiscount(focus = true) {
    $('discount-box').open = true;
    if (!focus) return;
    summaryOpen = true;
    renderSummary();
    goToField('discount-code');
}
$('discount-box').addEventListener('toggle', () => { if ($('discount-box').open && document.activeElement === $('discount-open')) $('discount-code').focus(); });

$('discount-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizeCode($('discount-code').value);
    if (!code) {
        showDiscountMessage(() => tr('Escribe un código de descuento.', 'Enter a discount code.'), true);
        openDiscount();
        return;
    }
    if (backend) { checkCouponOnServer(code); return; }
    const found = discountCodes.find((entry) => entry.code === code);
    if (!found) {
        showDiscountMessage(() => tr(`El código «${code}» no es válido o ya venció.`, `The code “${code}” is not valid or has expired.`), true);
        openDiscount();
        return;
    }
    setDiscount(found);
    openDiscount(false);
    $('discount-code').value = '';
    showDiscountMessage(() => tr(`Código aplicado: ${found.label[0]}.`, `Code applied: ${found.label[1]}.`), false);
    renderSummary();
});

$('discount-remove').addEventListener('click', () => {
    setDiscount(null);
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
    startAgain();
    write('order-status', () => tr(`Agregaste «${courseText(courses.find((course) => course.id === id)).title}».`, `You added “${courseText(courses.find((course) => course.id === id)).title}”.`));
    $('summary-title').focus();
});
$('order-clear').addEventListener('click', async () => {
    const sure = await ask({
        icon: 'delete', title: tr('¿Vaciar el carrito?', 'Empty your cart?'),
        text: tr('Se quitan todos los cursos que elegiste. Puedes volver a agregarlos cuando quieras.', 'Every course you picked is removed. You can add them again at any time.'),
        options: [{ value: true, label: tr('Vaciar carrito', 'Empty cart'), tone: 'danger' }]
    });
    if (!sure) return;
    saveCart([]);
    setDiscount(null);
    showDiscountMessage('', false);
    renderSummary();
    write('order-status', () => tr('Vaciaste el carrito.', 'You emptied the cart.'));
    firstToAdd()?.focus();
});

// ---------- Pago con servidor ----------

async function checkCouponOnServer(code) {
    const ready = working($('discount-apply'), () => tr('Revisando…', 'Checking…'));
    try {
        const found = await api('POST', '/api/coupons/check', { code }, { timeout: 12_000 }); // la tarjeta lo espera: no puede quedarse sin respuesta
        if (!items().length) return; // mientras se revisaba, el pedido terminó o se vació el carrito
        setDiscount({ code: found.code, percent: found.kind === 'percent' ? found.value : null, amount: found.kind === 'amount' ? found.value : null, label: found.label });
        openDiscount(false);
        $('discount-code').value = '';
        showDiscountMessage(() => tr(`Código aplicado: ${found.label[0] || found.code}.`, `Code applied: ${found.label[1] || found.label[0] || found.code}.`), false);
        renderSummary();
    } catch (error) {
        if (error.status >= 400 && error.status < 500) keep({ code: undefined }); // no sirve; si solo falló la conexión, se revisa al volver
        showDiscountMessage(error.message, true);
        openDiscount();
    } finally {
        ready();
        checkingCode = false;
        renderSummary();
        $('discount-apply').disabled = !items().length;
    }
}

// Sin sesión no se puede pagar: los cursos quedan a nombre de la cuenta. El carrito y el código aplicado se conservan para la vuelta.
let askingToSignIn = false;
function renderSignIn(on) {
    if (on === askingToSignIn) return;
    askingToSignIn = on;
    $('demo-approval').classList.toggle('is-sign-in', on);
    const words = () => {
        if (unconfirmed) return [tr('Entra para confirmar tu pago', 'Sign in to confirm your payment'), tr(`Falta confirmar el pedido ${esc(unconfirmed.order)}. Entra con la misma cuenta con la que pagaste; no vuelvas a pagar.`, `Order ${esc(unconfirmed.order)} still has to be confirmed. Sign in with the account you paid with; don’t pay again.`)];
        if (signedOut) return [tr('Entra otra vez para pagar', 'Sign in again to pay'), tr('Tu sesión se cerró. Tu carrito está guardado y al volver la tarjeta ya está abierta.', 'Your session ended. Your cart is saved, and when you come back the card form is already open.')];
        return [tr('Entra para pagar', 'Sign in to pay'), tr('Los cursos quedan en tu cuenta. Tu carrito se guarda y al volver la tarjeta ya está abierta.', 'The courses are added to your account. Your cart is saved, and when you come back the card form is already open.')];
    };
    showBox(on && (() => `<h2 class="co-card-title" tabindex="-1">${words()[0]}</h2><p>${words()[1]}</p>
        <div class="demo-actions"><a class="btn btn-primary btn-small" href="${loginHref()}">${tr('Iniciar sesión', 'Sign in')}</a>${unconfirmed ? '' : ` <a class="btn btn-outline btn-small" href="${loginHref()}#sign-up">${tr('Crear cuenta', 'Create account')}</a>`}</div>`));
}

// Si el servidor no contesta en este tiempo, se deja de esperar: el pedido siguiente no puede quedar detrás de uno colgado.
const ORDER_WAIT = 30_000;
// Pide el pedido con lo que se ve en la página: si el total ya no es ese, el servidor no cobra y manda el nuevo.
async function requestOrder(method, fresh = false) {
    const ids = cartIds();
    const { name, email, country } = payer();
    const order = await api('POST', '/api/checkout', {
        courses: ids, coupon: discount?.code, buyer: { name, email, country: country || undefined }, method, useCredits, expectedTotal: totals().total / 100,
        // Solo si la persona marcó la casilla. Las que ya aceptó en su cuenta las sabe el servidor.
        ...(mustAccept() && $('buyer-terms').checked ? { acceptTerms: true } : {}),
        ...(fresh ? { fresh: true } : {})
    }, { timeout: ORDER_WAIT });
    return { ...order, courses: ids };
}

// Pedido que no pasa por PayPal: el que queda en cero y el pago simulado del modo de pruebas.
async function payOnServer(method, button) {
    say('');
    paypal.close(); // un camino a la vez
    cardKey = null;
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
    if (error.status === 401) { signedOut = true; renderSummary(); $('demo-approval').querySelector('h2')?.focus(); return; }
    const { field, course, total, subtotal, discount: off } = error.details ?? {};
    // El código ya no vale: se quita, y el total vuelve a ser el de los cursos.
    if (field === 'coupon') setDiscount(null);
    if (error.status === 409 || course) {
        await Promise.all([refreshPrices(), updateAccount()]);
    }
    if (error.code === 'total_changed') serverTotal = { key: orderKey(), total: cents(total), subtotal: cents(subtotal), discount: cents(off) };
    if (field === 'acceptTerms') termsAsked = true;
    if (serverFields[field] && !editing) { editing = true; fillBuyer(); }
    renderSummary();
    // El pedido se cerró sin cobrarse porque el pago se cambió en otra pestaña: se dice cuánto se va a pagar ahora.
    const closed = error.code === 'order_closed' && items().length;
    say(closed ? () => tr(`Este pago se cambió en otra pestaña. No se cobró nada: escribe la tarjeta otra vez para pagar ${money(totals().total)}.`, `This payment was changed in another tab. Nothing was charged: enter your card again to pay ${money(totals().total)}.`) : error.message, true);
    if (field === 'coupon') {
        showDiscountMessage(error.message, true);
        openDiscount();
    } else if (serverFields[field]) {
        showFieldError(serverFields[field], error.message);
        goToField(serverFields[field]);
    }
}

// Precios y estados de venta de hoy: pudieron cambiar con la página abierta (por ejemplo, terminó un Early Bird).
async function refreshPrices() {
    const site = await api('GET', '/api/site-data').catch(() => null);
    for (const { id, state, price, regularPrice, launchDate } of site?.courses ?? []) {
        Object.assign(courses.find((course) => course.id === id) ?? {}, { state, price, regularPrice, launchDate, extension: false });
    }
    applyExtensions(courses);
    if (site?.rewards) Object.assign(creditRules, site.rewards);
}

// Saca del carrito los cursos de un pedido y deja lista la página para otro.
function closeOrder(ids, ending = 'done') {
    saveCart(cartIds().filter((id) => !ids.includes(id)));
    discount = null;
    edited = null;
    useCredits = false;
    keep(null);
    finished = ending;
    $('discount-code').value = '';
    showDiscountMessage('', false);
    renderSummary();
    say('');
}

// Pago confirmado por el servidor: se muestran los cursos desbloqueados y se actualiza la cuenta.
function finish({ order, courses: ids, total }) {
    const { email } = payer();
    const bought = courses.filter((course) => ids.includes(course.id));
    closeOrder(ids, endingFor(bought));
    updateAccount();
    showApproved(() => (total === 0 ? tr('Matrícula confirmada.', 'Enrollment confirmed.') : tr('Pago confirmado.', 'Payment confirmed.')), bought, { order, email });
}

// PayPal retuvo el cobro para revisarlo: el acceso llega cuando lo confirme.
function showInReview({ order, courses: ids }) {
    closeOrder(ids, 'review');
    updateAccount();
    const titles = () => courses.filter((course) => ids.includes(course.id)).map((course) => `<li><strong>${esc(courseText(course).title)}</strong></li>`);
    showBox(() => `<p class="demo-approved">${tr('Recibimos tu pago y PayPal lo está revisando.', 'We received your payment and PayPal is reviewing it.')}</p>
        <p>${tr('Te damos acceso apenas lo confirme; no vuelvas a pagar.', 'We’ll give you access as soon as they confirm it; don’t pay again.')} ${tr('Pedido', 'Order')} ${esc(order)}:</p>
        <ul>${titles().join('')}</ul>
        <div class="demo-actions"><a class="btn btn-primary btn-small" href="./campus.html#courses">${tr('Ir a mis cursos', 'Go to my courses')}</a>
        <a class="btn btn-outline btn-small" href="./#write-to-us">${tr('Escríbenos', 'Write to us')}</a></div>`);
    showEnding();
}

// ---------- Pagos sin confirmar ----------
// Si la conexión se corta justo después de aprobar el pago en PayPal, no se sabe si ya se cobró. Ese pedido se
// guarda en este navegador para revisarlo también después de recargar, y no se ofrece pagar otra vez lo mismo.

const unconfirmedKey = 'solara-unconfirmed-payment';
// `payment`: { order, courses: [ids], user, checked, signIn }. `signIn`: la sesión se cerró justo entonces y al volver a entrar se revisa solo.
// Puede haber varios, de otras compras o de otra cuenta que usa este navegador: cada uno se guarda y se borra por su número de pedido.
const allUnconfirmed = () => {
    try {
        return [].concat(JSON.parse(localStorage.getItem(unconfirmedKey)) ?? []).filter((payment) => payment?.order && Array.isArray(payment.courses));
    } catch {
        return []; // guardado a medias: no sirve
    }
};
function keepUnconfirmed(list) {
    try {
        if (list.length) localStorage.setItem(unconfirmedKey, JSON.stringify(list));
        else localStorage.removeItem(unconfirmedKey);
    } catch { /* sin almacenamiento: vale mientras la página siga abierta */ }
}
const forgetUnconfirmed = (order) => keepUnconfirmed(allUnconfirmed().filter((payment) => payment.order !== order));
const storeUnconfirmed = (payment) => keepUnconfirmed([...allUnconfirmed().filter(({ order }) => order !== payment.order), payment]);
// El último que falta por confirmar.
function readUnconfirmed() {
    const list = allUnconfirmed();
    // Sin sesión se dice que está pendiente y se pide entrar. Con otra cuenta no se muestra: queda guardado para quien hizo el pago.
    if (!account.user) return connection.account && list.length ? { ...list.at(-1), signIn: true } : null;
    const mine = list.filter((payment) => payment.user === account.user.id);
    for (const payment of mine) if (payment.courses.every(hasAccess)) forgetUnconfirmed(payment.order);
    return mine.findLast((payment) => !payment.courses.every(hasAccess)) ?? null;
}

const unconfirmedNotice = () => {
    const order = esc(unconfirmed.order);
    if (mustReturn()) return `<p><strong>${tr('Tu sesión se cerró.', 'Your session ended.')}</strong> ${tr(`Entra para terminar de confirmar el pedido ${order}; no vuelvas a pagar.`, `Sign in to finish confirming order ${order}; don’t pay again.`)}</p>
        <div class="demo-actions"><a class="btn btn-primary btn-small" id="payment-sign-in" href="${loginHref()}">${tr('Iniciar sesión', 'Sign in')}</a></div>`;
    const text = unconfirmed.checked
        ? `<strong>${tr('Todavía no pudimos confirmar tu pago.', 'We still couldn’t confirm your payment.')}</strong> ${tr('Espera unos minutos y revísalo otra vez. Si el cobro no aparece en tu cuenta de PayPal, puedes volver a pagar. Si aparece,', 'Wait a few minutes and check it again. If the charge doesn’t show in your PayPal account, you can pay again. If it does,')} ${writeLink('escríbenos', 'write to us')} ${tr(`con el número de pedido ${order}.`, `with your order number, ${order}.`)}`
        : `<strong>${tr('No pudimos confirmar tu pago; no pagues de nuevo todavía.', 'We couldn’t confirm your payment; don’t pay again yet.')}</strong> ${tr(`Puede que PayPal ya lo haya cobrado. Revisa primero el pedido ${order}.`, `PayPal may have already charged it. Check order ${order} first.`)}`;
    return `<p>${text}</p>
        <div class="demo-actions"><button class="btn btn-primary btn-small" type="button" id="payment-check">${tr('Revisar mi pago', 'Check my payment')}</button>
        ${unconfirmed.checked ? `<button class="btn btn-outline btn-small" type="button" id="payment-again">${tr('Volver a pagar', 'Pay again')}</button>` : ''}</div>`;
};

// Mientras el servidor confirma: la tarjeta queda tapada con los pasos y no se puede cambiar el pedido.
function showProgress(on) {
    $('checkout-message').classList.toggle('is-working', on);
    for (const node of [document.querySelector('.co-summary'), $('buyer-card'), $('paypal-other'), $('demo-simulate')]) node.inert = on;
    if (on && !$('card-sheet').hidden) showSheet('confirming');
}

// Confirma con el servidor un pago que PayPal ya aprobó. Se puede repetir: es el mismo pedido y no se cobra dos veces.
// Devuelve el error, si lo hubo.
async function confirmPayment(payment, byAccount = false) {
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
    // Sin sesión el servidor no llegó a revisarlo: no cuenta como un intento, y al volver a entrar se revisa solo.
    const ended = error?.status === 401;
    if (ended) signedOut = true;
    if (error && !closed) {
        unconfirmed = { ...payment, checked: ended ? Boolean(payment.checked) : unconfirmed?.order === payment.order && !payment.signIn, signIn: ended };
        storeUnconfirmed(unconfirmed);
    } else {
        forgetUnconfirmed(payment.order);
        unconfirmed = error ? readUnconfirmed() : null; // al terminar bien, si queda otro se dice al volver a esta página
    }
    if (!error) {
        // La tarjeta se quedó tapada mientras se confirmaba: si queda otro curso por pagar, se abre de nuevo.
        if (cardKey) paypal.close();
        cardKey = null;
        if (inReview) showInReview(payment);
        else finish(payment);
        return null;
    }
    say('');
    const before = cardKey;
    if (cardKey) showSheet(['card_declined', 'conflict', 'order_closed'].includes(error.code) ? 'opening' : 'refused');
    if (error.code === 'card_declined') {
        keep({ declined: true });
        if (byAccount) error.message = tr('PayPal no aprobó ese pago. No se cobró nada. Prueba otra vez o paga con tu tarjeta.', 'PayPal did not approve that payment. Nothing was charged. Try again or pay with your card.');
    }
    if (closed) await explainRejection(error);
    renderSummary();
    // No se sabe bien qué pasó con ese pago: la tarjeta no se abre sola otra vez.
    if (cardKey && cardKey === before && error.code !== 'card_declined' && error.status !== 409) { paypal.close(); showSheet('refused'); }
    // En el celular se pagó desde el final del formulario: se sube a donde dice qué pasó.
    if (!unconfirmed) $('checkout-message').scrollIntoView({ block: 'nearest', behavior: 'instant' });
    // Sin la tarjeta la página se acorta: el aviso queda a media pantalla y no debajo del menú.
    else $('pay-notice').scrollIntoView({ block: 'center', behavior: 'instant' });
    ($('payment-check') ?? $('payment-sign-in'))?.focus({ preventScroll: true });
    return error;
}

document.addEventListener('click', async ({ target }) => {
    if (busy) return;
    if (target.closest('#payment-check')) {
        const ready = working(target.closest('#payment-check'), () => tr('Revisando…', 'Checking…'));
        confirmPayment(unconfirmed).finally(ready);
    }
    if (!target.closest('#payment-again')) return;
    // En PayPal no aparece el cobro: se cierra ese pedido para poder pagar otra vez. Si el cobro sí existiera, el
    // aviso de PayPal al servidor da el acceso igual.
    const { order } = unconfirmed;
    busy = true;
    await api('POST', `/api/checkout/${encodeURIComponent(order)}/cancel`).then(updateAccount).catch(() => { /* se cierra al crear el pedido nuevo */ });
    busy = false;
    forgetUnconfirmed(order);
    unconfirmed = readUnconfirmed();
    renderSummary();
    $('card-sheet').scrollIntoView({ block: 'nearest' });
});

// ---------- Arranque ----------

// Código escrito en la ventana del carrito, o el que ya estaba aplicado antes de recargar o de ir a iniciar sesión: se revisa otra vez y la
// tarjeta lo espera.
let waitingCode = '';
try {
    waitingCode = sessionStorage.getItem('solara-cart-code') ?? kept.code ?? '';
    sessionStorage.removeItem('solara-cart-code');
} catch { /* sin almacenamiento: se escribe a mano */ }
if (!normalizeCode(waitingCode) || !items().length) waitingCode = '';
checkingCode = backend && waitingCode !== '';

if (backend) unconfirmed = readUnconfirmed();
if (unconfirmed && !account.user) storeUnconfirmed(unconfirmed);
// Volvió a entrar después de que la sesión se cerró a mitad de un pago: se revisa sin que tenga que pedirlo.
else if (unconfirmed?.signIn) languageSet.then(() => confirmPayment(unconfirmed));
if (getSession()) fillBuyer();
onLanguage(() => {
    renderCountries();
    renderSummary();
    for (const [id, text] of written) if (typeof text === 'function') $(id).textContent = text();
    redrawSheet();
    paypal.rename();
    followLanguage();
    if (drawBox) $('demo-approval').innerHTML = drawBox();
    if ($('buyer-terms').hasAttribute('aria-invalid')) showFieldError('buyer-terms', acceptText());
    if (!document.querySelector('#buyer-card [aria-invalid]')) return;
    if (soonNow) checkNotice(); else markFields();
});
addEventListener('solara:cart', (event) => { if (event.detail?.from !== 'checkout') startAgain(); });
addEventListener('solara:account', renderSummary);
addEventListener('storage', ({ key }) => { if (key === 'solara-demo-cart') startAgain(); });

if (waitingCode) {
    $('discount-code').value = waitingCode;
    $('discount-form').requestSubmit();
}
