// Página de pago con PayPal.
// Con servidor (server/): el servidor calcula el total, valida el cupón, crea la orden en PayPal y
// solo da acceso cuando PayPal confirma el cobro. El navegador nunca decide el precio ni el acceso.
// Sin servidor (GitHub Pages): VISTA PREVIA, no se conecta a PayPal ni cobra; el pago se simula.
import { courses, payments, discountCodes, discountContactEmail, isForSale, backend, account } from './data.js';
import { $, tr, esc, courseText, levelText, onLanguage, setTitle, getSession } from './ui.js';
import { recordPurchase, hasAccess } from './entitlements.js';
import { api } from './backend.js';
import { rules as creditRules, creditState, creditsAllowed, creditsText, creditMoney, recordDemoSpend } from './rewards.js';

const loginHref = () => `./login.html?volver=${encodeURIComponent('./pago.html')}`;

const money = (amount) => new Intl.NumberFormat(tr('es-CR', 'en-US'), { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 2 }).format(amount);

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

// Código de descuento aplicado (solo en esta página; no se guarda).
let discount = null;
const normalizeCode = (value) => value.trim().toUpperCase().replace(/\s+/g, '');
const discountValue = (subtotal) => {
    if (!discount || !subtotal) return 0;
    // El total definitivo lo calcula el servidor; esto es solo la vista previa.
    const value = discount.percent ? (subtotal * discount.percent) / 100 : discount.amount;
    return Math.min(subtotal, Math.round(value * 100) / 100);
};

// Créditos de la cuenta: se usan solo si la persona marca la casilla. El servidor decide cuántos
// (con el tope del panel); aquí se muestra la misma cuenta como vista previa.
let useCredits = false;
function creditsFor(amount) {
    const balance = getSession() && creditRules.enabled ? creditState().balance : 0;
    return { balance, max: creditsAllowed(balance, Math.round(amount * 100)) };
}

function renderCredits(afterCoupon, hasItems) {
    const { balance, max } = creditsFor(afterCoupon);
    const box = $('credits-box');
    box.hidden = !hasItems || balance <= 0 || max <= 0;
    if (box.hidden) useCredits = false;
    $('use-credits').checked = useCredits;
    $('credits-label').innerHTML = tr(`Usar mis créditos: <strong>${creditsText(max)}</strong> <span class="co-nowrap">(− ${creditMoney(max)})</span>`, `Use my credits: <strong>${creditsText(max)}</strong> <span class="co-nowrap">(− ${creditMoney(max)})</span>`);
    $('credits-help').textContent = tr(
        `Tienes ${creditsText(balance)}. Cubren hasta el ${creditRules.maxPercent} % de este pedido; los que no uses se quedan en tu cuenta.`,
        `You have ${creditsText(balance)}. They cover up to ${creditRules.maxPercent}% of this order; any you don’t use stay in your account.`
    );
    const credits = useCredits ? max : 0;
    $('credits-line').hidden = !credits;
    $('credits-line-label').textContent = tr(`Créditos (${creditsText(credits)})`, `Credits (${creditsText(credits)})`);
    $('order-credits').textContent = credits ? `− ${creditMoney(credits)}` : '';
    return { credits, amount: (credits * creditRules.creditCents) / 100 };
}

$('use-credits').addEventListener('change', (event) => { useCredits = event.target.checked; renderSummary(); });

function renderSummary() {
    setTitle(tr('Matrícula y pago', 'Enrollment and payment'));
    const owned = [...readCart()].filter((id) => hasAccess(id));
    if (owned.length) {
        localStorage.setItem('solara-demo-cart', JSON.stringify([...readCart()].filter((id) => !hasAccess(id))));
        const names = owned.map((id) => courseText(courses.find((course) => course.id === id)).title);
        requestAnimationFrame(() => { $('order-status').textContent = tr(`Quitamos del carrito ${names.join(', ')} porque ya es tuyo.`, `We removed ${names.join(', ')} from the cart because you already own it.`); });
    }
    const subject = encodeURIComponent(tr('Solicitud de código de descuento', 'Discount code request'));
    $('discount-help').hidden = !discountContactEmail;
    $('discount-help').innerHTML = `${tr('¿No tienes un código de descuento? Escríbenos a', 'Don’t have a discount code? Email us at')} <a href="mailto:${esc(discountContactEmail)}?subject=${subject}">${esc(discountContactEmail)}</a> ${tr('y pide el tuyo.', 'to request one.')}`;
    const list = items();
    const subtotal = list.reduce((sum, course) => sum + course.price, 0);
    const off = discountValue(subtotal) + renderCredits(subtotal - discountValue(subtotal), list.length > 0).amount;
    const lessonsText = (count) => tr(`${count} ${count === 1 ? 'clase' : 'clases'}`, `${count} ${count === 1 ? 'lesson' : 'lessons'}`);
    $('order-items').innerHTML = list.length
        ? list.map((course) => `<li class="co-item"><img src="./media/${course.image}.jpg" alt="" width="64" height="48"><span class="co-item-text"><strong>${esc(courseText(course).title)}</strong><small>${esc(levelText(course.level))} · ${esc(lessonsText(course.lessons?.length ?? 0))}</small></span><span class="co-item-price">${esc(money(course.price))}</span>
            <button class="co-remove" type="button" data-remove-item="${course.id}" aria-label="${tr('Quitar del carrito:', 'Remove from cart:')} ${esc(courseText(course).title)}" title="${tr('Quitar', 'Remove')}"></button></li>`).join('')
        : `<li class="empty">${tr('Tu carrito está vacío.', 'Your cart is empty.')} <a href="./catalogo.html">${tr('Ver cursos', 'Browse courses')}</a></li>`;
    $('order-count').textContent = list.length ? tr(`${list.length} ${list.length === 1 ? 'curso' : 'cursos'}`, `${list.length} ${list.length === 1 ? 'course' : 'courses'}`) : '';
    $('pay-label').textContent = list.length ? tr(`Confirmar y pagar ${money(subtotal - off)}`, `Confirm and pay ${money(subtotal - off)}`) : tr('Confirmar y pagar', 'Confirm and pay');
    $('order-clear').hidden = list.length < 2;
    $('order-subtotal').textContent = money(subtotal);
    $('discount-line').hidden = !discount;
    $('discount-label').textContent = discount ? `(${discount.code})` : '';
    $('order-discount').textContent = discount ? `− ${money(off)}` : '';
    $('order-total').textContent = money(Math.max(0, subtotal - off));
    $('discount-code').disabled = !list.length;
    $('discount-apply').disabled = !list.length;
    $('paypal-button').disabled = !list.length;
    if (backend) renderBackendNote();
}

// Aviso de arriba según el estado real de los pagos en el servidor.
function renderBackendNote() {
    const note = document.querySelector('.checkout-preview-note');
    if (!note) return;
    note.hidden = payments.paypal.enabled && !payments.demo;
    note.textContent = payments.paypal.enabled
        ? tr('Modo de pruebas activo: además de PayPal puedes simular un pago aprobado.', 'Test mode is on: besides PayPal you can simulate an approved payment.')
        : payments.demo
            ? tr('Los pagos con PayPal todavía no están conectados. Puedes simular un pago aprobado para probar el acceso a las clases.', 'PayPal payments are not connected yet. You can simulate an approved payment to test lesson access.')
            : tr('Los pagos se activarán muy pronto. Todavía no se puede comprar desde el sitio.', 'Payments will be available very soon. You can’t buy from the site yet.');
}

function prefillBuyer() {
    if (!backend || !account.user) return;
    if (!$('buyer-name').value) $('buyer-name').value = account.user.name ?? '';
    if (!$('buyer-email').value) $('buyer-email').value = account.user.email ?? '';
    // Estados Unidos viene elegido por defecto; con cuenta, se usa su país si está en la lista.
    if (account.user.country && [...$('buyer-country').options].some((option) => option.value === account.user.country)) $('buyer-country').value = account.user.country;
}
prefillBuyer();

function validate() {
    const checks = [
        ['buyer-name', (input) => input.value.trim().length >= 2, tr('Escribe tu nombre completo.', 'Enter your full name.')],
        ['buyer-email', (input) => input.value.trim() !== '' && input.checkValidity(), tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.')],
        ['buyer-country', (input) => input.value !== '', tr('Elige tu país.', 'Choose your country.')],
        ['buyer-terms', (input) => input.checked, tr('Debes aceptar las condiciones de uso y la política de privacidad para continuar.', 'You must accept the terms of use and the privacy policy to continue.')]
    ];
    for (const [id, test] of checks) $(id).setAttribute('aria-invalid', String(!test($(id))));
    const failed = checks.find(([id, test]) => !test($(id)));
    return failed ? { id: failed[0], message: failed[2] } : null;
}

$('checkout-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const message = $('checkout-message');
    const error = validate();
    message.classList.toggle('is-error', Boolean(error));
    if (error) {
        message.textContent = error.message;
        $(error.id).focus();
        return;
    }
    if (backend) { startBackendCheckout(); return; }
    // Sin cuenta configurada no se abre PayPal: solo se informa. Los datos del formulario no se guardan.
    if (!payments.paypal.enabled) {
        message.textContent = tr(
            'Todo listo para pagar, pero PayPal todavía no está conectado. Es una vista previa: no se realizó ningún cobro y tus datos no se enviaron ni se guardaron.',
            'Everything is ready to pay, but PayPal is not connected yet. This is a preview: no charge was made and your details were not sent or stored.'
        );
        renderDemoApproval();
    }
});

// DEMOSTRACIÓN: como PayPal no está conectado, se puede simular un pago aprobado para probar el
// desbloqueo de las clases. Con PayPal real, el desbloqueo lo debe confirmar el servidor.
function renderDemoApproval() {
    const box = $('demo-approval');
    box.hidden = false;
    if (!getSession()) {
        box.innerHTML = `<p><strong>${tr('Inicia sesión para que los cursos queden en tu cuenta.', 'Sign in so the courses are added to your account.')}</strong></p>
            <a class="btn btn-primary btn-small" href="./login.html">${tr('Iniciar sesión', 'Sign in')}</a>`;
        return;
    }
    box.innerHTML = `<p><strong>${tr('Modo demostración', 'Demo mode')}</strong> ${tr('Simula que PayPal aprobó el pago para desbloquear las clases. No se cobra nada.', 'Simulate that PayPal approved the payment to unlock the lessons. Nothing is charged.')}</p>
        <button class="btn btn-primary btn-small" type="button" id="demo-approve">${tr('Simular pago aprobado', 'Simulate approved payment')}</button>`;
}
document.addEventListener('click', (event) => {
    if (!event.target.closest('#demo-approve')) return;
    if (backend) { payOnServer('demo', event.target.closest('#demo-approve')); return; }
    const list = items();
    if (!list.length) return;
    const subtotal = list.reduce((sum, course) => sum + course.price, 0);
    const credits = useCredits ? creditsFor(subtotal - discountValue(subtotal)).max : 0;
    const rate = subtotal ? (discountValue(subtotal) + (credits * creditRules.creditCents) / 100) / subtotal : 0;
    const created = recordPurchase(list.map((course) => course.id), { method: 'PayPal', discountRate: rate });
    if (created[0]) recordDemoSpend(credits, created[0].order);
    saveCart([]);
    discount = null;
    useCredits = false;
    renderSummary();
    $('checkout-message').textContent = '';
    const box = $('demo-approval');
    box.innerHTML = `<p class="demo-approved">✓ ${tr('Pago aprobado (demostración). Se desbloquearon:', 'Payment approved (demo). Unlocked:')}</p>
        <ul>${created.map((order) => { const course = courses.find((entry) => entry.id === order.course); return `<li><strong>${esc(courseText(course).title)}</strong> · ${order.order}</li>`; }).join('')}</ul>
        <div class="demo-actions">${created[0] ? `<a class="btn btn-primary btn-small" href="./campus.html#curso/${encodeURIComponent(created[0].course)}/1">${tr('Empezar a ver', 'Start watching')}</a>` : ''}
        <a class="btn btn-outline btn-small" href="./campus.html#cursos">${tr('Ir a mis cursos', 'Go to my courses')}</a>
        <a class="btn btn-outline btn-small" href="./campus.html#pagos">${tr('Ver mi recibo', 'View my receipt')}</a></div>`;
    box.querySelector('a')?.focus();
});

function showDiscountMessage(text, isError) {
    const node = $('discount-message');
    node.textContent = text;
    node.classList.toggle('is-error', isError);
    $('discount-code').setAttribute('aria-invalid', String(isError));
}

$('discount-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizeCode($('discount-code').value);
    if (!code) {
        showDiscountMessage(tr('Escribe un código de descuento.', 'Enter a discount code.'), true);
        $('discount-code').focus();
        return;
    }
    if (backend) { checkCouponOnServer(code); return; }
    const found = discountCodes.find((entry) => entry.code === code);
    if (!found) {
        showDiscountMessage(tr(`El código «${code}» no es válido o ya venció.`, `The code “${code}” is not valid or has expired.`), true);
        $('discount-code').focus();
        return;
    }
    discount = found;
    $('discount-code').value = '';
    showDiscountMessage(tr(`Código aplicado: ${found.label[0]}.`, `Code applied: ${found.label[1]}.`), false);
    renderSummary();
});

$('discount-remove').addEventListener('click', () => {
    discount = null;
    showDiscountMessage(tr('Se quitó el código de descuento.', 'The discount code was removed.'), false);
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
    const title = courseText(courses.find((course) => course.id === id)).title;
    const next = [...readCart()].filter((entry) => entry !== id);
    saveCart(next);
    renderSummary();
    $('order-status').textContent = tr(`Quitaste «${title}» del carrito.`, `You removed “${title}” from the cart.`);
    ($('order-items').querySelector('[data-remove-item]') ?? $('order-items').querySelector('a'))?.focus();
});
$('order-clear').addEventListener('click', () => {
    if (!confirm(tr('¿Quitar todos los cursos del carrito?', 'Remove every course from the cart?'))) return;
    saveCart([]);
    discount = null;
    renderSummary();
    $('order-status').textContent = tr('Vaciaste el carrito.', 'You emptied the cart.');
    $('order-items').querySelector('a')?.focus();
});

onLanguage(renderSummary);
addEventListener('solara:cart', (event) => { if (event.detail?.from !== 'checkout') renderSummary(); });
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

// ---------- Pago con servidor ----------

const buyer = () => ({ name: $('buyer-name').value.trim(), email: $('buyer-email').value.trim(), country: $('buyer-country').value });
const cartIds = () => items().map((course) => course.id);

async function checkCouponOnServer(code) {
    $('discount-apply').disabled = true;
    try {
        const found = await api('POST', '/api/coupons/check', { code });
        discount = { code: found.code, percent: found.kind === 'percent' ? found.value : null, amount: found.kind === 'amount' ? found.value : null, label: found.label };
        $('discount-code').value = '';
        showDiscountMessage(tr(`Código aplicado: ${found.label[0] || found.code}.`, `Code applied: ${found.label[1] || found.label[0] || found.code}.`), false);
        renderSummary();
    } catch (error) {
        showDiscountMessage(error.status === 429 ? tr('Demasiados intentos. Espera unos minutos.', 'Too many attempts. Wait a few minutes.') : tr(`El código «${code}» no es válido o ya venció.`, `The code “${code}” is not valid or has expired.`), true);
        $('discount-code').focus();
    } finally {
        $('discount-apply').disabled = !items().length;
    }
}

function startBackendCheckout() {
    const box = $('demo-approval');
    const message = $('checkout-message');
    box.hidden = false;
    if (!getSession()) {
        message.textContent = '';
        box.innerHTML = `<p><strong>${tr('Inicia sesión o crea tu cuenta para que los cursos queden a tu nombre.', 'Sign in or create your account so the courses are added to your name.')}</strong></p>
            <a class="btn btn-primary btn-small" href="${loginHref()}">${tr('Iniciar sesión', 'Sign in')}</a> <a class="btn btn-outline btn-small" href="${loginHref()}#crear">${tr('Crear cuenta', 'Create account')}</a>`;
        return;
    }
    const parts = [];
    if (payments.paypal.enabled) parts.push(`<p><strong>${tr('Elige cómo pagar con PayPal:', 'Choose how to pay with PayPal:')}</strong></p><div id="paypal-buttons"></div>`);
    if (payments.demo) parts.push(`<p><strong>${tr('Modo de pruebas', 'Test mode')}</strong> ${tr('Simula que el pago fue aprobado. No se cobra nada.', 'Simulate an approved payment. Nothing is charged.')}</p>
        <button class="btn btn-primary btn-small" type="button" id="demo-approve">${tr('Simular pago aprobado', 'Simulate approved payment')}</button>`);
    if (!parts.length) {
        box.hidden = true;
        message.textContent = tr('Los pagos todavía no están activos. Escríbenos y te avisamos en cuanto puedas comprar.', 'Payments are not active yet. Write to us and we will let you know as soon as you can buy.');
        return;
    }
    message.textContent = '';
    box.innerHTML = parts.join('');
    if (payments.paypal.enabled) renderPaypalButtons();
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

let currentOrder = null;
async function renderPaypalButtons() {
    try {
        const paypal = await loadPaypal();
        await paypal.Buttons({
            style: { layout: 'vertical', shape: 'rect', label: 'pay' },
            createOrder: async () => {
                const order = await api('POST', '/api/checkout', { courses: cartIds(), coupon: discount?.code, buyer: buyer(), method: 'paypal', useCredits });
                currentOrder = order;
                // Con un cupón del 100 % no hace falta PayPal: el servidor ya dio el acceso.
                if (order.status === 'paid') { await finish(order); throw new Error('free'); }
                return order.paypalOrderId;
            },
            onApprove: async () => {
                const result = await api('POST', `/api/checkout/${encodeURIComponent(currentOrder.order)}/capture`);
                await finish({ ...currentOrder, ...result });
            },
            onCancel: () => {
                if (currentOrder) api('POST', `/api/checkout/${encodeURIComponent(currentOrder.order)}/cancel`).catch(() => {});
                $('checkout-message').textContent = tr('Cancelaste el pago. No se cobró nada.', 'You cancelled the payment. Nothing was charged.');
            },
            onError: (error) => {
                if (error?.message === 'free') return;
                $('checkout-message').classList.add('is-error');
                $('checkout-message').textContent = tr('PayPal no pudo completar el pago. No se dio acceso ni se cobró. Inténtalo de nuevo.', 'PayPal could not complete the payment. No access was granted and nothing was charged. Try again.');
            }
        }).render('#paypal-buttons');
    } catch {
        $('checkout-message').classList.add('is-error');
        $('checkout-message').textContent = tr('No se pudo cargar PayPal. Revisa tu conexión y vuelve a intentarlo.', 'PayPal could not be loaded. Check your connection and try again.');
    }
}

async function payOnServer(method, button) {
    const message = $('checkout-message');
    message.classList.remove('is-error');
    button.disabled = true;
    try {
        const order = await api('POST', '/api/checkout', { courses: cartIds(), coupon: discount?.code, buyer: buyer(), method, useCredits });
        const result = order.status === 'paid' ? order : await api('POST', `/api/checkout/${encodeURIComponent(order.order)}/capture`);
        await finish({ ...order, ...result });
    } catch (error) {
        message.classList.add('is-error');
        message.textContent = error.message;
        button.disabled = false;
    }
}

// Pago confirmado por el servidor: se actualiza la cuenta y se muestran los cursos desbloqueados.
async function finish(order) {
    const list = items();
    try {
        const me = await api('GET', '/api/me');
        account.enrollments = me.enrollments;
        account.purchases = me.purchases;
        account.rewards = me.rewards ?? account.rewards;
    } catch { /* se verá al recargar */ }
    saveCart([]);
    discount = null;
    useCredits = false;
    renderSummary();
    $('checkout-message').textContent = '';
    const box = $('demo-approval');
    box.hidden = false;
    box.innerHTML = `<p class="demo-approved">✓ ${tr(`Pago confirmado. Pedido ${order.order}. Se desbloquearon:`, `Payment confirmed. Order ${order.order}. Unlocked:`)}</p>
        <ul>${list.map((course) => `<li><strong>${esc(courseText(course).title)}</strong></li>`).join('')}</ul>
        <div class="demo-actions">${list[0] ? `<a class="btn btn-primary btn-small" href="./campus.html#curso/${encodeURIComponent(list[0].id)}/1">${tr('Empezar a ver', 'Start watching')}</a>` : ''}
        <a class="btn btn-outline btn-small" href="./campus.html#cursos">${tr('Ir a mis cursos', 'Go to my courses')}</a>
        <a class="btn btn-outline btn-small" href="./campus.html#pagos">${tr('Ver mi recibo', 'View my receipt')}</a></div>`;
    box.querySelector('a')?.focus();
}
