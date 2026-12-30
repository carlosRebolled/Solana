// Pago, acceso y «Avísame». Con servidor se usa uno simulado (pago-server.mjs): no hace falta levantar el Worker ni se
// llama a PayPal. Lo que no lleva mockServer se prueba en la demostración.
import { test, expect } from '@playwright/test';
import { countries } from '../../site/js/account-fields.js';
import { mockServer, failure, student, cardForm, cardOpen, payByCard } from './pago-server.mjs';
import { answerAsk } from './ask.mjs';

const sheet = (page) => page.locator('#card-sheet');
const total = (page) => page.locator('#order-total');
// Espacio normal o de no separación: el sitio escribe «$39,00 USD» con el segundo.
const usd = (text) => new RegExp(text.replaceAll('$', '\\$').replaceAll(' ', '\\s'));
const log = (page) => page.evaluate(() => window.paypalLog);
// Ningún camino para pagar: ni tarjeta, ni cuenta de PayPal, ni confirmar.
async function cannotPay(page) {
    for (const part of ['#card-sheet', '#paypal-other', '#demo-simulate', '#free-button']) await expect(page.locator(part), part).toBeHidden();
    await expect(page.locator('#card-box iframe')).toHaveCount(0);
}
// El resumen y el código empiezan plegados: el resumen, solo en una columna.
async function openSummary(page) {
    const toggle = page.locator('#summary-toggle');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
}
async function applyCoupon(page, code) {
    await openSummary(page);
    if (!(await page.locator('#discount-code').isVisible())) await page.locator('#discount-open').click();
    // PayPal toma el foco un instante al abrir (la página lo devuelve): se comprueba que el código quedó escrito.
    await expect(async () => { await page.fill('#discount-code', code); await expect(page.locator('#discount-code')).toHaveValue(code, { timeout: 300 }); }).toPass();
    await page.locator('#discount-apply').click();
}
const language = async (page, value) => {
    await page.locator(`#language-switch [data-value="${value}"]`).dispatchEvent('click'); // en el celular está dentro del menú
    await expect(page.locator('html')).toHaveAttribute('lang', value);
};
const coupon = (value, kind = 'percent') => ({ code: 'PRUEBA', kind, value, label: ['Prueba', 'Test'] });
const session = { 'solara-demo-session': JSON.stringify({ account: 'demo', since: '2026-12-22T00:00:00.000Z' }) };
const newTerms = { ...student, termsCurrent: false };
const borderColor = (locator) => locator.evaluate((node) => getComputedStyle(node).borderColor);
// Texto que lee el lector de pantalla junto con el campo.
const description = (locator) => locator.evaluate((node) => (node.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim());
// Cada pedido lleva su número, y el servidor confirma cualquiera.
const numbered = () => { let count = 0; return () => { count += 1; return { order: `SOL-000${count}`, status: 'pending', paypalOrderId: `PAYPAL-${count}` }; }; };

test.describe('la tarjeta se abre sola', () => {
    test('al llegar ya está abierta, sin tocar nada, con el total y sin mover la página', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await expect(cardForm(page).locator('[name=cardnumber]')).toBeVisible();
        await expect(page.locator('#sheet-total')).toHaveText(usd('$39,00 USD'));
        await expect(page.locator('#card-cover')).toBeHidden();
        expect(await page.evaluate(() => scrollY)).toBe(0);
        // Ya no se elige el medio de pago ni hay un botón antes de la tarjeta.
        await expect(page.locator('#checkout-form input[type=radio]')).toHaveCount(0);
        await expect(page.locator('#free-button')).toBeHidden();
        await expect(page.locator('#paypal-account')).not.toHaveAttribute('disabled');
        await expect(page.locator('#buyer-line')).toContainText('El acceso y el recibo van a ana@example.com');
        await expect(page.locator('#buyer-fields')).toBeHidden();
        expect(server.sent('POST /api/checkout')).toEqual([{ courses: ['campo'], buyer: { name: 'Ana Solís', email: 'ana@example.com', country: 'GT' }, method: 'paypal', useCredits: false, expectedTotal: 39 }]);
        expect(await log(page)).toMatchObject({ opened: 1, orders: ['PAYPAL-1'], locales: ['es-GT'] });
    });

    test('en el celular tampoco baja la página, aunque PayPal ponga el foco más abajo', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 700 });
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'] });
        await page.goto('/checkout.html');
        await cardOpen(page);
        expect(await page.evaluate(() => scrollY)).toBe(0);
    });

    test('si la persona ya está escribiendo en otro campo, no se le quita el foco', async ({ page }) => {
        await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await page.locator('#discount-open').click();
        await expect(page.locator('#discount-code')).toBeFocused();
        await cardOpen(page);
        await expect(page.locator('#discount-code')).toBeFocused();
    });

    test('el formulario sale en el idioma de la página, y cambiarlo después no borra lo escrito', async ({ page }) => {
        await mockServer(page, { paypal: true, language: 'en' });
        await page.goto('/checkout.html');
        await cardOpen(page);
        expect((await log(page)).locales).toEqual(['en-GT']);
        await cardForm(page).locator('[name=cardnumber]').fill('4111');
        await language(page, 'es');
        await expect(page.locator('#sheet-title')).toHaveText('Paga con tu tarjeta');
        await expect(cardForm(page).locator('[name=cardnumber]')).toHaveValue('4111');
        expect((await log(page)).opened).toBe(1);
    });

    test('con la X se dice que no se cobró, el pedido se libera y se vuelve a abrir con un toque', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered() } });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await cardForm(page).locator('#cerrar').click();
        await expect(page.locator('#card-status')).toHaveText('Cerraste el formulario. No se cobró nada.');
        await expect(page.locator('#card-open')).toHaveText('Volver a abrir la tarjeta');
        await expect(page.locator('#card-open')).toBeFocused();
        await expect.poll(() => server.sent('POST /api/checkout/SOL-0001/cancel').length, 'no queda un pedido abierto ni créditos apartados').toBe(1);
        await page.locator('#card-open').click();
        await payByCard(page);
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
        const paying = server.calls.map((call) => call.key).filter((key) => key.startsWith('POST /api/checkout'));
        expect(paying, 'primero se cierra y después se pide otro').toEqual(['POST /api/checkout', 'POST /api/checkout/SOL-0001/cancel', 'POST /api/checkout', 'POST /api/checkout/SOL-0002/capture']);
    });

    test('al cambiar el carrito, el código o los créditos se cierra y se abre con el total nuevo, nunca dos a la vez', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'], rewards: { balance: 500, held: [] }, routes: { 'POST /api/checkout': numbered(), 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await cardOpen(page);
        const change = async (run, amount) => {
            await run();
            await expect(sheet(page)).not.toHaveAttribute('data-state', 'open'); // la del total anterior ya no se puede usar
            await expect(page.locator('#card-status')).toContainText(usd(`El total es ${amount}`));
            await cardOpen(page);
            await expect(page.locator('#sheet-total')).toHaveText(usd(amount));
        };
        await change(() => page.locator('[data-remove-item="biodiversidad"]').click(), '$39,00 USD');
        await change(() => applyCoupon(page, 'prueba'), '$19,50 USD');
        await change(() => page.locator('#use-credits').check(), '$14,50 USD');
        expect(server.sent('POST /api/checkout').map((body) => body.expectedTotal)).toEqual([68, 39, 19.5, 14.5]);
        expect(await log(page)).toMatchObject({ opened: 4, most: 1 });
        await cardForm(page).locator('#pagar').click();
        await expect.poll(() => server.sent('POST /api/checkout/SOL-0004/capture').length, 'se cobra el último pedido').toBe(1);
    });

    test('«Cambiar» abre los datos; al guardar otro correo se abre con él, y sin cambios no se toca', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await page.locator('#buyer-change').click();
        await expect(page.locator('#buyer-name')).toBeFocused();
        await page.locator('#buyer-save').click();
        await expect(page.locator('#buyer-change')).toBeFocused();
        expect((await log(page)).opened).toBe(1);
        await page.locator('#buyer-change').click();
        await page.fill('#buyer-email', 'otra@example.com');
        // Con el cambio a medias, no se puede pagar con el correo de antes.
        await expect(page.locator('#card-box iframe')).toHaveCount(0);
        await expect(page.locator('#card-status')).toContainText('Guarda tus datos');
        await page.locator('#buyer-save').click();
        await cardOpen(page);
        await expect(page.locator('#buyer-shown')).toHaveText('otra@example.com');
        expect(server.sent('POST /api/checkout').map((body) => body.buyer.email)).toEqual(['ana@example.com', 'otra@example.com']);
    });

    test('si PayPal no carga, se dice y «Reintentar» la abre', { tag: '@esencial' }, async ({ page }) => {
        await mockServer(page, { paypal: true });
        const block = (route) => route.abort();
        await page.route('https://www.sandbox.paypal.com/**', block);
        await page.goto('/checkout.html');
        await expect(page.locator('#card-status')).toContainText('No se pudo abrir el formulario de PayPal. No se cobró nada');
        await page.unroute('https://www.sandbox.paypal.com/**', block);
        await page.locator('#card-open').click();
        await cardOpen(page);
    });

    test('si PayPal no pudo con un pedido que ya existía, se intenta una vez con uno nuevo', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout'] = (body) => (body.fresh ? { order: 'SOL-0002', status: 'pending', paypalOrderId: 'PAYPAL-2' } : { order: 'SOL-0001', status: 'pending', paypalOrderId: 'PAYPAL-1', reused: true });
        await page.addInitScript(() => { window.paypalPlan = { fail: 1 }; });
        await page.goto('/checkout.html');
        await cardOpen(page);
        expect(server.sent('POST /api/checkout').map((body) => body.fresh)).toEqual([undefined, true]);
        expect((await log(page)).orders).toEqual(['PAYPAL-2']);
    });

    test('un dato que PayPal no acepta se dice sin cerrar el formulario, y una falla ofrece reintentar', async ({ page }) => {
        await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await cardForm(page).locator('#avisar').click();
        await expect(page.locator('#checkout-message')).toContainText('no se cobró nada');
        await cardOpen(page);
        await cardForm(page).locator('#fallar').click();
        await expect(page.locator('#card-open')).toHaveText('Reintentar');
        await page.locator('#card-open').click();
        await payByCard(page);
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    });

    test('con la cuenta de PayPal: cerrar la ventana no pierde la tarjeta, y al aprobar se paga el mismo pedido', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await cardForm(page).locator('[name=cardnumber]').fill('4111');
        await page.locator('#paypal-account').click();
        await expect(page.locator('#card-status')).toContainText('Termina el pago en la ventana de PayPal.');
        await page.locator('#paypal-cancel').click();
        await expect(page.locator('#checkout-message')).toHaveText('Cerraste la ventana de PayPal. No se cobró nada.');
        await cardOpen(page);
        await expect(cardForm(page).locator('[name=cardnumber]')).toHaveValue('4111');
        await page.locator('#paypal-account').click();
        await page.locator('#paypal-ok').click();
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado.');
        expect(server.sent('POST /api/checkout')).toHaveLength(1);
        expect(server.sent('POST /api/checkout/SOL-0001/capture')).toHaveLength(1);
    });

    test('si PayPal no avisa que su ventana se cerró, se vuelve a la tarjeta con un botón', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await cardForm(page).locator('[name=cardnumber]').fill('4111');
        await page.locator('#paypal-account').click();
        await page.locator('#paypal-window').evaluate((node) => node.remove());
        await page.getByRole('button', { name: 'Volver a la tarjeta' }).click();
        await cardOpen(page);
        await expect(cardForm(page).locator('[name=cardnumber]')).toHaveValue('4111');
        await expect(page.locator('#paypal-account')).not.toHaveAttribute('disabled');
        await payByCard(page);
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
        expect(server.sent('POST /api/checkout')).toHaveLength(1);
    });

    test('sin sesión: en el mismo lugar se entra o se crea la cuenta, y el carrito y el código se conservan', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true, user: null, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        const box = page.locator('#demo-approval');
        await expect(box.getByRole('heading')).toHaveText('Entra para pagar');
        await expect(box.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', './login.html?next=.%2Fcheckout.html');
        await expect(box.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', './login.html?next=.%2Fcheckout.html#sign-up');
        await cannotPay(page);
        await applyCoupon(page, 'prueba');
        await expect(total(page)).toHaveText(usd('$19,50 USD'));
        expect(server.sent('POST /api/checkout')).toEqual([]);
        // De vuelta, ya con la cuenta: la tarjeta abierta y el mismo pedido.
        server.user = { ...student };
        await page.evaluate((id) => localStorage.setItem('solara-account', id), student.id);
        await page.reload();
        await cardOpen(page);
        await expect(page.locator('#sheet-total')).toHaveText(usd('$19,50 USD'));
        await expect(box).toBeHidden();
    });

    test('si la sesión se cerró con la página abierta, se pide entrar y no queda una tarjeta esperando', async ({ page }) => {
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': failure(401, 'unauthorized', 'Inicia sesión para continuar.') } });
        await page.goto('/checkout.html');
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Tu sesión se cerró. Tu carrito está guardado');
        await expect(box.getByRole('heading', { name: 'Entra otra vez para pagar' })).toBeFocused();
        await cannotPay(page);
        await expect(page.locator('#order-items li')).toHaveCount(1);
    });
});

// Lo que se eligió o quedó pendiente no se pierde al recargar, y lo que se cuelga se puede volver a intentar.
test.describe('la página se recarga, se cierra la sesión o algo no contesta', () => {
    const signIn = (page, server, user = student) => { server.user = { ...user }; return page.evaluate((id) => localStorage.setItem('solara-account', id), user.id); };

    test('si la sesión se cerró justo al confirmar, se pide entrar y no pagar otra vez; al volver se revisa solo', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        const capture = 'POST /api/checkout/SOL-0001/capture';
        server.routes[capture] = failure(401, 'unauthorized', 'Inicia sesión para continuar.');
        await page.goto('/checkout.html');
        await payByCard(page);
        const notice = page.locator('#pay-notice');
        await expect(notice).toContainText('Entra para terminar de confirmar el pedido SOL-0001; no vuelvas a pagar.');
        await expect(notice.getByRole('link', { name: 'Iniciar sesión' })).toBeFocused();
        await expect(page.locator('#payment-check, #payment-again')).toHaveCount(0);
        await cannotPay(page);
        // Al recargar sin haber entrado, el pago sigue pendiente a la vista.
        server.user = null;
        await page.reload();
        await expect(page.locator('#demo-approval')).toContainText('Falta confirmar el pedido SOL-0001. Entra con la misma cuenta con la que pagaste; no vuelvas a pagar.');
        await cannotPay(page);
        // Con otra cuenta no se muestra ni se confirma, pero queda guardado para quien pagó.
        await signIn(page, server, { ...student, id: 'cuenta-2', email: 'beto@example.com' });
        await page.reload();
        await cardOpen(page);
        await expect(page.locator('#checkout-form')).not.toContainText('SOL-0001');
        expect(server.sent(capture)).toHaveLength(1);
        // Con la misma, se termina de confirmar sin que tenga que pedirlo.
        const orders = server.sent('POST /api/checkout').length;
        server.routes[capture] = { order: 'SOL-0001', status: 'paid' };
        await signIn(page, server);
        await page.reload();
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
        expect(server.sent(capture)).toHaveLength(2);
        expect(server.sent('POST /api/checkout'), 'no se hizo otro pedido').toHaveLength(orders);
    });

    test('al recargar siguen el código, los créditos y el correo cambiado, y la tarjeta nunca se abre con el total sin descuento', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, rewards: { balance: 500, held: [] }, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#sheet-total')).toHaveText(usd('$19,50 USD'));
        await page.locator('#use-credits').check();
        await page.locator('#buyer-change').click();
        await page.fill('#buyer-email', 'otra@example.com');
        await page.locator('#buyer-save').click();
        await cardOpen(page);
        const before = server.sent('POST /api/checkout').length;
        await page.reload();
        await cardOpen(page);
        await expect(page.locator('#sheet-total')).toHaveText(usd('$14,50 USD'));
        await expect(page.locator('#buyer-shown')).toHaveText('otra@example.com');
        expect(server.sent('POST /api/checkout').slice(before)).toMatchObject([{ coupon: 'PRUEBA', useCredits: true, expectedTotal: 14.5, buyer: { email: 'otra@example.com' } }]);
        // El correo no queda en el navegador después de cerrar la pestaña, y al terminar no queda nada.
        expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('otra@example.com');
        await payByCard(page);
        await expect(page.locator('.co-order')).toContainText('otra@example.com');
        expect(await page.evaluate(() => sessionStorage.getItem('solara-checkout'))).toBeNull();
    });

    test('un código guardado que ya no sirve se dice, y uno que no se pudo revisar por la conexión se conserva', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(total(page)).toHaveText(usd('$19,50 USD'));
        const saved = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('solara-checkout') ?? '{}').code);
        server.routes['POST /api/coupons/check'] = 'offline';
        await page.reload();
        await expect(page.locator('#discount-message')).toHaveText('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
        expect(await saved()).toBe('PRUEBA');
        server.routes['POST /api/coupons/check'] = failure(400, 'bad_request', 'El código de descuento no es válido o ya venció.', { field: 'code' });
        await page.reload();
        await expect(page.locator('#discount-message')).toHaveText('El código de descuento no es válido o ya venció.');
        await expect(page.locator('#discount-help')).toContainText('¿Debería funcionar?');
        expect(await saved()).toBeUndefined();
        await cardOpen(page);
        await expect(page.locator('#sheet-total')).toHaveText(usd('$39,00 USD'));
    });

    test('si la revisión del código guardado no contesta, la tarjeta se abre igual y el código se conserva', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(total(page)).toHaveText(usd('$19,50 USD'));
        // El límite de tiempo es del navegador: aquí se acorta para no esperar doce segundos.
        await page.addInitScript(() => { const real = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (time) => real(time === 12_000 ? 300 : time); });
        server.routes['POST /api/coupons/check'] = () => new Promise(() => {});
        await page.reload();
        await expect(page.locator('#discount-message')).toHaveText('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
        await cardOpen(page);
        expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('solara-checkout')).code)).toBe('PRUEBA');
    });

    test('después de un rechazo, al recargar se sigue con un pedido nuevo: con el mismo, PayPal ya no trae el nombre', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered(), 'POST /api/checkout/SOL-0001/capture': failure(402, 'card_declined', 'Tu tarjeta no fue aceptada.') } });
        await page.goto('/checkout.html');
        await payByCard(page);
        await expect.poll(async () => (await log(page)).opened).toBe(2);
        await page.reload();
        await cardOpen(page);
        expect(server.sent('POST /api/checkout').map((body) => body.fresh)).toEqual([undefined, true, true]);
    });

    test('si PayPal o el servidor no contestan, «Reintentar» empieza de nuevo en lugar de esperar lo mismo', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        const never = new Promise(() => {});
        let hangs = 1;
        server.routes['POST /api/checkout'] = async () => { if (hangs > 0) { hangs -= 1; await never; } return { order: 'SOL-0001', status: 'pending', paypalOrderId: 'PAYPAL-1' }; };
        await page.goto('/checkout.html');
        const again = page.locator('#card-open');
        await expect(again, 'el servidor no contesta').toHaveText('Reintentar', { timeout: 11_000 });
        await again.click();
        await cardOpen(page);
        // Ahora es el código de PayPal el que se queda a medias.
        let scripts = 0;
        const hang = async (route) => { scripts += 1; if (scripts === 1) return; await route.fallback(); };
        await page.route('https://www.sandbox.paypal.com/**', hang);
        await page.reload({ waitUntil: 'commit' });
        await expect(again).toHaveText('Reintentar', { timeout: 12_000 });
        await expect(page.locator('#paypal-other'), 'sin su código, su botón no aparece vacío').toBeHidden();
        await again.click();
        await cardOpen(page);
        await expect(page.locator('#paypal-other')).toBeVisible();
        expect(scripts).toBe(2);
    });

    test('lo que pasa con la tarjeta mientras la ventana de PayPal está abierta no la tapa ni cierra su pedido', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.addInitScript(() => { window.paypalPlan = { wait: 1500 }; });
        await page.goto('/checkout.html');
        await expect(page.locator('#paypal-account')).not.toHaveAttribute('disabled');
        await expect(sheet(page)).toHaveAttribute('data-state', 'opening');
        await page.locator('#paypal-account').click();
        await expect.poll(async () => (await log(page)).opened, 'la tarjeta terminó de abrirse detrás').toBe(1);
        await page.waitForTimeout(800);
        await expect(sheet(page)).toHaveAttribute('data-state', 'account');
        await page.locator('#paypal-cancel').click();
        await cardOpen(page);
        expect(server.sent('POST /api/checkout/SOL-0001/cancel')).toEqual([]);
    });

    test('con la tarjeta cerrada, la cuenta de PayPal pide su propio pedido y ese es el que se cobra', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered(), 'POST /api/checkout/SOL-0002/capture': { order: 'SOL-0002', status: 'paid' } } });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await cardForm(page).locator('#cerrar').click();
        await page.locator('#paypal-account').click();
        await page.locator('#paypal-ok').click();
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
        expect(server.sent('POST /api/checkout/SOL-0001/cancel')).toHaveLength(1);
        expect(server.sent('POST /api/checkout/SOL-0001/capture')).toEqual([]);
        expect(server.sent('POST /api/checkout/SOL-0002/capture')).toHaveLength(1);
    });
});

test.describe('lo que se ve al llegar y al terminar', () => {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
        test(`a ${width} px el número de la tarjeta se ve sin bajar, PayPal va antes y nada salta al cargar`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await page.addInitScript(() => {
                window.shift = 0;
                new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value; }).observe({ type: 'layout-shift', buffered: true });
            });
            await mockServer(page, { paypal: true });
            await page.goto('/checkout.html');
            await cardOpen(page);
            const box = (selector) => page.locator(selector).boundingBox();
            const [paypal, card] = [await box('#paypal-account'), await box('#card-box')];
            expect(paypal.y + paypal.height).toBeLessThan(card.y);
            expect(card.y + 110, 'la X y el campo del número, que miden unos 110 px').toBeLessThanOrEqual(height);
            await expect(page.locator('.checkout-preview-note'), 'con pagos reales no es una vista previa').toBeHidden();
            expect(await page.evaluate(() => window.shift)).toBeLessThan(0.1);
            await expect(page.locator('#card-box iframe')).toHaveAttribute('title', 'Formulario de tarjeta de PayPal');
        });
    }

    test('en el celular, el resumen empieza en un renglón y se abre ahí mismo', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'] });
        await page.goto('/checkout.html');
        const toggle = page.locator('#summary-toggle');
        await expect(toggle).toContainText('2 cursos');
        await expect(toggle).toContainText(usd('$68,00 USD'));
        await expect(page.locator('#order-items')).toBeHidden();
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(toggle).toBeFocused();
        await expect(page.locator('#order-items li')).toHaveCount(2);
        await expect(page.locator('#discount-open')).toBeVisible();
        await toggle.click();
        await expect(page.locator('#order-items')).toBeHidden();
    });

    test('pago confirmado: qué se compró con su foto, un solo botón principal, el pedido y el correo, a la vista', { tag: '@esencial' }, async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 560 });
        await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await payByCard(page);
        const box = page.locator('#demo-approval');
        await expect(box.locator('.co-bought li')).toContainText('Fundamentos de trabajo de campo');
        await expect(box.locator('.co-bought img')).toBeVisible();
        await expect(box.locator('.btn-primary')).toHaveText('Empezar a ver');
        await expect(box.locator('.co-order')).toHaveText('Pedido SOL-0001 · Recibo a nombre de ana@example.com');
        await expect(page.locator('#checkout-title')).toBeInViewport();
    });
});

test.describe('condiciones', () => {
    test('ya aceptadas en la cuenta: una frase con sus enlaces, y no se manda una aceptación que nadie dio', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await expect(page.locator('#terms-ask')).toBeHidden();
        const line = page.locator('#terms-line');
        await expect(line).toBeVisible();
        for (const [name, href] of [['condiciones de uso', './terms.html'], ['política de privacidad', './privacy.html']]) {
            await expect(line.getByRole('link', { name })).toHaveAttribute('href', href);
            await expect(line.getByRole('link', { name })).toHaveAttribute('target', '_blank');
        }
        expect(server.sent('POST /api/checkout')[0]).not.toHaveProperty('acceptTerms');
    });

    test('sin aceptar las vigentes: la casilla empieza vacía y la tarjeta se abre al marcarla', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true, user: newTerms });
        await page.goto('/checkout.html');
        await expect(page.locator('#buyer-terms')).not.toBeChecked();
        await expect(page.locator('#card-status')).toContainText('Acepta las condiciones');
        await expect(page.locator('#paypal-other')).toBeHidden();
        expect(server.sent('POST /api/checkout')).toEqual([]);
        await page.locator('#buyer-terms').check();
        await cardOpen(page);
        expect(server.sent('POST /api/checkout')).toMatchObject([{ acceptTerms: true }]);
        // Al quitar la marca, la tarjeta se cierra.
        await page.locator('#buyer-terms').uncheck();
        await expect(page.locator('#card-box iframe')).toHaveCount(0);
    });

    test('si el servidor las pide, aparece la casilla sin marcar', async ({ page }) => {
        const message = 'Acepta las condiciones de uso para continuar.';
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout'] = (body) => (body.acceptTerms ? { order: 'SOL-0001', status: 'pending', paypalOrderId: 'PAYPAL-1' } : failure(400, 'bad_request', message, { field: 'acceptTerms' }));
        await page.goto('/checkout.html');
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(page.locator('#buyer-terms')).not.toBeChecked();
        await page.locator('#buyer-terms').check();
        await cardOpen(page);
    });

    test('en un pedido de $0 USD sin aceptarlas no se confirma, y se dice una sola vez', async ({ page }) => {
        const text = 'Debes aceptar las condiciones de uso y la política de privacidad para continuar.';
        const server = await mockServer(page, { paypal: true, user: newTerms, routes: { 'POST /api/coupons/check': coupon(100) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await page.locator('#free-button').click();
        const terms = page.locator('#buyer-terms');
        await expect(terms).toBeFocused();
        await expect(page.getByText(text)).toHaveCount(1);
        await expect(terms).toHaveAttribute('aria-invalid', 'true');
        expect(await description(terms)).toBe(text);
        expect(server.sent('POST /api/checkout')).toEqual([]);
        await terms.check();
        await expect(page.getByText(text)).toHaveCount(0);
        await expect(terms).not.toHaveAttribute('aria-invalid');
        await expect(terms).not.toHaveAttribute('aria-describedby');
    });
});

test.describe('pagos apagados (sin las claves de PayPal)', () => {
    test('el pedido se ve completo, pero no se puede pagar y se dice qué hacer', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { cart: ['campo', 'biodiversidad'] });
        await page.goto('/checkout.html');
        await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
        await expect(page.locator('#checkout-lead')).toContainText('Todavía no se puede pagar en el sitio.');
        await expect(page.locator('.co-soon a[data-open-help]')).toHaveAttribute('href', './#write-to-us');
        // Ni tarjeta ni casilla de condiciones: no hay nada que confirmar.
        await cannotPay(page);
        await expect(page.locator('#buyer-terms')).toBeHidden();
        // Los datos y el resumen se siguen viendo.
        await expect(page.locator('#buyer-name')).toHaveValue('Ana Solís');
        await expect(page.locator('#order-items li')).toHaveCount(2);
        await expect(total(page)).toHaveText(usd('$68,00 USD'));
        // Enviar el formulario con Enter tampoco crea un pedido.
        await page.locator('#buyer-name').press('Enter');
        await expect(page.locator('#soon-consent-error')).toHaveText('Marca la casilla para que podamos escribirte.');
        await expect(page.locator('#demo-approval')).toBeHidden();
        expect(server.sent('POST /api/checkout')).toEqual([]);
    });

    test('se pide el aviso de todos los cursos del carrito, y queda dicho al volver', async ({ page }) => {
        const server = await mockServer(page, { cart: ['campo', 'biodiversidad'] });
        await page.goto('/checkout.html');
        await page.fill('#buyer-email', 'mal');
        await page.locator('#soon-button').click();
        await expect(page.locator('#buyer-email')).toBeFocused();
        expect(server.sent('POST /api/courses/campo/notify')).toEqual([]);
        await page.fill('#buyer-email', 'ana@example.com');
        await page.locator('#soon-consent').check();
        await page.locator('#soon-button').click();
        await expect(page.locator('#soon-done')).toContainText('Listo: te escribiremos cuando puedas matricularte.');
        await expect(page.locator('#soon-done')).toBeFocused();
        for (const id of ['campo', 'biodiversidad']) {
            expect(server.sent(`POST /api/courses/${id}/notify`)).toMatchObject([{ name: 'Ana Solís', email: 'ana@example.com', consent: true, marketing: false, language: 'es' }]);
        }
        await expect(page.locator('#order-items li')).toHaveCount(2);
        await page.reload();
        await expect(page.locator('#soon-done')).toBeVisible();
        await expect(page.locator('#soon-button')).toBeHidden();
        await page.getByRole('button', { name: 'Usar otro correo' }).click();
        await expect(page.locator('#buyer-email')).toBeFocused();
        await expect(page.locator('#soon-button')).toBeVisible();
    });

    test('si los pagos abrieron mientras tanto, se dice que recargue y no se da por pedido', async ({ page }) => {
        await mockServer(page, { routes: { 'POST /api/courses/campo/notify': failure(409, 'conflict', 'Este curso ya se puede comprar.') } });
        await page.goto('/checkout.html');
        await page.locator('#soon-consent').check();
        await page.locator('#soon-button').click();
        await expect(page.locator('#soon-message')).toHaveText('Este curso ya se puede comprar. Recarga la página para matricularte.');
        await expect(page.locator('#soon-done')).toBeHidden();
        await expect(page.locator('#soon-button')).toBeEnabled();
    });


    test('un cupón del 100 % sí se puede confirmar, y solo al tocar el botón', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { routes: { 'POST /api/coupons/check': coupon(100) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(total(page)).toHaveText(usd('$0,00 USD'));
        const free = page.locator('#free-button');
        await expect(free).toHaveText('Confirmar matrícula');
        await expect(sheet(page)).toBeHidden();
        await expect(page.locator('#pay-notice')).toContainText('no tienes que pagar nada');
        await expect(page.locator('.checkout-preview-note')).toBeHidden();
        expect(server.sent('POST /api/checkout')).toEqual([]);
        await free.click();
        await expect(page.locator('.demo-approved')).toContainText('Matrícula confirmada. Ya puedes empezar.');
        await expect(page.locator('.co-order')).toContainText('SOL-0001');
        expect(server.sent('POST /api/checkout')).toMatchObject([{ courses: ['campo'], coupon: 'PRUEBA', expectedTotal: 0 }]);
        await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío.');
        await cannotPay(page);
        // Recién confirmado, no se dice que todavía no se puede pagar, y no queda el código usado.
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(page.locator('.checkout-preview-note')).toBeHidden();
        await expect(page.locator('#discount-code')).toHaveValue('');
        await expect(page.locator('#discount-message')).toBeEmpty();
        // Al agregar otro curso, el aviso vuelve.
        await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new CustomEvent('solara:cart')); });
        await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
        await expect(page.locator('#soon-button')).toBeVisible();
    });

    test('la demostración enseña una tarjeta de ejemplo en la que no se puede escribir', async ({ page }) => {
        const external = [];
        page.on('request', (request) => { if (!request.url().startsWith('http://127.0.0.1')) external.push(request.url()); });
        await page.addInitScript((values) => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); }, { ...session, 'solara-demo-cart': '["biodiversidad"]' });
        await page.goto('/checkout.html');
        await expect(page.locator('.co-example-tag')).toContainText('Ejemplo: no escribas tu tarjeta');
        await expect(page.locator('#card-box').locator('input, select, textarea, iframe, [contenteditable]')).toHaveCount(0);
        await expect(page.locator('#demo-approve')).toHaveText(usd('Simular el pago de $29,00 USD'));
        await expect(page.locator('#paypal-other')).toBeHidden();
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(page.locator('#scholarship-note')).toBeHidden();
        expect(external).toEqual([]);
    });

    test('modo de pruebas: con PayPal encendido también se puede simular, y no queda la tarjeta abierta', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, demo: true });
        await page.goto('/checkout.html');
        await cardOpen(page);
        await page.locator('#demo-simulate').click();
        await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
        await expect(page.locator('#card-box iframe')).toHaveCount(0);
        expect(server.sent('POST /api/checkout').map((body) => body.method)).toEqual(['paypal', 'demo']);
    });
});

test('pago: la lista de países es la del registro, con el de la cuenta elegido', async ({ page }) => {
    const server = await mockServer(page, { paypal: true });
    await page.goto('/checkout.html');
    await page.locator('#buyer-change').click();
    const country = page.locator('#buyer-country');
    await expect(country).toHaveValue('GT');
    await expect(country.locator('option')).toHaveCount(countries.length + 1);
    // Al cambiar el idioma cambian los nombres, no lo elegido.
    await country.selectOption('DO');
    await language(page, 'en');
    await expect(country).toHaveValue('DO');
    await expect(country.locator('option:checked')).toHaveText('Dominican Republic');
    // «Otro país» llega como un código de dos letras, que es lo que acepta el servidor. PayPal no lo conoce: se usa su idioma de siempre.
    await country.selectOption({ label: 'Other country' });
    await page.locator('#buyer-save').click();
    await payByCard(page);
    await expect(page.locator('.demo-approved')).toBeVisible();
    expect(server.sent('POST /api/checkout').at(-1).buyer).toEqual({ name: 'Ana Solís', email: 'ana@example.com', country: 'OT' });
    expect((await log(page)).locales.at(-1)).toBe('en-US');
});

test('tarjeta rechazada: se dice que no se cobró, el formulario se abre otra vez y con otra tarjeta se termina', { tag: '@esencial' }, async ({ page }) => {
    const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered(), 'POST /api/checkout/SOL-0001/capture': failure(402, 'card_declined', 'Tu tarjeta no fue aceptada. No se cobró nada. Prueba otra o paga con PayPal.'), 'POST /api/checkout/SOL-0002/capture': { order: 'SOL-0002', status: 'paid' } } });
    await page.goto('/checkout.html');
    await payByCard(page);
    await expect(page.locator('#checkout-message')).toHaveText('Tu tarjeta no fue aceptada. No se cobró nada. Prueba otra o paga con PayPal.');
    await expect.poll(async () => (await log(page)).opened).toBe(2);
    await cardOpen(page);
    await expect(page.locator('#checkout-message'), 'el aviso sigue ahí').toContainText('No se cobró nada');
    await expect(page.locator('#pay-notice')).toBeHidden();
    expect(server.sent('POST /api/checkout').map((body) => body.fresh)).toEqual([undefined, true]);
    await payByCard(page);
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    // Un pago correcto no vuelve a abrir la tarjeta, y nunca hubo dos.
    await page.waitForTimeout(3300);
    expect(await log(page)).toMatchObject({ opened: 2, most: 1 });
    expect(server.sent('POST /api/checkout/SOL-0002/capture')).toHaveLength(1);
});

test('mientras se confirma el pago no se puede cambiar el pedido ni pagar por otro lado', { tag: '@esencial' }, async ({ page }) => {
    let answer;
    const waiting = new Promise((resolve) => { answer = resolve; });
    const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': async () => { await waiting; return { order: 'SOL-0001', status: 'paid' }; } } });
    await page.goto('/checkout.html');
    await payByCard(page);
    await expect(sheet(page)).toHaveAttribute('data-state', 'confirming');
    await expect(page.locator('#card-status')).toContainText('No cierres esta página ni vuelvas a pagar.');
    for (const part of ['.co-summary', '#buyer-card', '#paypal-other']) expect(await page.locator(part).evaluate((node) => node.inert), part).toBe(true);
    answer();
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    expect(server.sent('POST /api/checkout')).toHaveLength(1);
});

// Con el pago confirmado no queda nada por llenar ni por pagar. Si se agrega otro curso, vuelve a ser la página de pago.
const steps = (page) => page.locator('.co-steps li').evaluateAll((nodes) => nodes.map((node) => `${node.innerText.replace(/\s+/g, ' ').trim()}${node.hasAttribute('data-done') ? ' ✓' : ''}${node.getAttribute('aria-current') ? ' ←' : ''}`));
test('pago confirmado: la página pasa al último paso, y con otro curso en el carrito vuelve a pedir los datos', async ({ page }) => {
    await mockServer(page, { paypal: true });
    await page.goto('/checkout.html');
    await expect(page.locator('#checkout-title')).toHaveText('Completa tu matrícula');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2 Datos y pago ←', '3 Acceso']);
    await payByCard(page);
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2. Datos y pago (listo) ✓', '3 Acceso ←']);
    for (const part of ['.co-summary', '.co-form > .co-card', '.co-terms', '#card-sheet', '#paypal-other']) await expect(page.locator(part).first(), part).toBeHidden();
    await expect(page.locator('#demo-approval').getByRole('link', { name: 'Ir a mis cursos' })).toBeVisible();
    await language(page, 'en');
    await expect(page.locator('#checkout-title')).toHaveText('Your enrollment is ready');
    await language(page, 'es');
    // Otro curso, desde el carrito de otra pestaña.
    await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new StorageEvent('storage', { key: 'solara-demo-cart' })); });
    await expect(page.locator('#checkout-title')).toHaveText('Completa tu matrícula');
    await cardOpen(page);
    await expect(page.locator('#order-items')).toContainText('Observación de biodiversidad');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2 Datos y pago ←', '3 Acceso']);
});

test('pago confirmado y otro curso a medio pagar: al quitarlo, el carrito vacío dice a dónde seguir', async ({ page }) => {
    const server = await mockServer(page, { paypal: true });
    await page.goto('/checkout.html');
    await cardOpen(page);
    server.enrollments = [{ course: 'campo', source: 'purchase', order: 'SOL-0001', grantedAt: '2026-12-22' }]; // el servidor da el acceso al cobrar
    await payByCard(page);
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new StorageEvent('storage', { key: 'solara-demo-cart' })); });
    await cardOpen(page);
    await page.locator('[data-remove-item="biodiversidad"]').click();
    await expect(page.locator('#checkout-title')).toHaveText('Elige un curso para matricularte');
    await expect(page.locator('#checkout-lead')).toContainText('Tu carrito está vacío.');
    // Solo se ofrece lo que falta: el curso recién pagado ya es suyo.
    await expect(page.locator('#empty-cart [data-add-item]')).toHaveCount(1);
    await expect(page.locator('#empty-cart [data-add-item="biodiversidad"]')).toBeFocused();
    await expect(page.locator('#empty-cart').getByRole('link', { name: 'Ver el catálogo completo' })).toBeVisible();
});

test('con una copia de la página guardada antes de publicar, se pide la nueva una vez y la tarjeta abre', async ({ page }) => {
    await mockServer(page, { paypal: true });
    let old = 2; // la primera visita y, si insistiera, la segunda
    await page.route('**/checkout.html', async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">');
        old -= 1;
        await route.fulfill({ response, body: old > 0 ? body.replace(' id="card-sheet"', '') : body });
    });
    await page.goto('/checkout.html');
    await payByCard(page);
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    await expect(page.locator('.co-steps [data-current]')).toContainText('Acceso');
});

test.describe('Early Bird después de pagar', () => {
    test('con servidor: el Disponible se empieza a ver y el Early Bird queda reservado', async ({ page }) => {
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'] });
        await page.goto('/checkout.html');
        await payByCard(page);
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Ya puedes empezar.');
        await expect(box.locator('li').filter({ hasText: 'Observación de biodiversidad' })).toContainText('Reservado: las clases se abren el 30 de enero de 2027.');
        await expect(box.locator('li').filter({ hasText: 'Fundamentos de trabajo de campo' })).not.toContainText('Reservado');
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveAttribute('href', './campus.html#course/campo/1');
    });

    test('en la demostración, con solo un Early Bird no se ofrece empezar a verlo', async ({ page }) => {
        await page.clock.setFixedTime(new Date('2027-01-20T12:00:00-06:00'));
        await page.addInitScript((values) => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); }, { ...session, 'solara-demo-cart': '["biodiversidad"]' });
        await page.goto('/checkout.html');
        await page.locator('#demo-approve').click();
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Reservado: las clases se abren el 30 de enero de 2027.');
        await expect(box).not.toContainText('Ya puedes empezar');
        // El título tampoco promete un acceso que todavía no hay, ni se da por alcanzado el último paso.
        await expect(page.locator('#checkout-title')).toHaveText('Tu lugar está reservado');
        await expect(page.locator('#checkout-lead')).toContainText('Las clases abren el 30 de enero de 2027.');
        await expect(page.locator('.co-steps [data-current]')).toHaveCount(0);
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveCount(0);
        await expect(box.locator('.btn-primary')).toHaveText('Ir a mis cursos');
    });
});

test.describe('errores del formulario de pago', () => {
    test('cada campo dice qué le falta, queda unido a su mensaje y no se confunde con el foco', async ({ page }) => {
        await mockServer(page, { paypal: true });
        await page.goto('/checkout.html');
        await page.locator('#buyer-change').click();
        const calm = await borderColor(page.locator('#buyer-email'));
        await page.fill('#buyer-name', '');
        await page.fill('#buyer-email', '');
        await page.selectOption('#buyer-country', '');
        await page.locator('#buyer-save').click();
        await expect(page.locator('#buyer-name')).toBeFocused();
        for (const [id, text] of [['buyer-name', 'Escribe tu nombre completo.'], ['buyer-email', 'Escribe un correo con el formato nombre@dominio.com.'], ['buyer-country', 'Elige tu país.']]) {
            await expect(page.locator(`#${id}-error`)).toHaveText(text);
            await expect(page.locator(`#${id}`)).toHaveAttribute('aria-invalid', 'true');
            expect(await description(page.locator(`#${id}`))).toBe(text);
        }
        const wrong = await borderColor(page.locator('#buyer-email'));
        expect(wrong).not.toBe(calm);
        // El campo con error que no tiene el foco no usa el color de acento, que es el del foco.
        expect(wrong).not.toBe(await page.locator('#buyer-name').evaluate((node) => getComputedStyle(node).outlineColor));
        // Con otro idioma, los errores también cambian.
        await language(page, 'en');
        await expect(page.locator('#buyer-country-error')).toHaveText('Choose your country.');
        // Al corregir un campo se quita solo su error.
        await page.fill('#buyer-name', 'Ana Solís');
        await expect(page.locator('#buyer-name-error')).toBeEmpty();
        await expect(page.locator('#buyer-name')).not.toHaveAttribute('aria-invalid');
        await expect(page.locator('#buyer-name')).not.toHaveAttribute('aria-describedby');
        await expect(page.locator('#buyer-email')).toHaveAttribute('aria-invalid', 'true');
        // «Cancelar» deja los datos de la cuenta, sin errores, y la tarjeta vuelve.
        await page.locator('#buyer-cancel').click();
        await expect(page.locator('#buyer-shown')).toHaveText('ana@example.com');
        await cardOpen(page);
    });

    test('lo que rechaza el servidor se dice con su mensaje, en el campo que corresponde', async ({ page }) => {
        const message = 'El país debe ser un código de 2 letras.';
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': failure(400, 'bad_request', message, { field: 'country' }) } });
        await page.goto('/checkout.html');
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(page.locator('#buyer-country-error')).toHaveText(message);
        await expect(page.locator('#buyer-country')).toBeFocused();
        await expect(page.locator('#card-box iframe')).toHaveCount(0);
    });

    test('si el servidor no deja hacer el pedido, se dice por qué y no se abre una tarjeta', async ({ page }) => {
        const message = 'Tienes un pago de este curso que PayPal está revisando.';
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': failure(409, 'conflict', message) } });
        await page.goto('/checkout.html');
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(sheet(page)).toHaveAttribute('data-state', 'refused');
        await expect(page.locator('#paypal-account')).toHaveAttribute('disabled', '');
        await page.waitForTimeout(700);
        expect(server.sent('POST /api/checkout'), 'no insiste solo').toHaveLength(1);
    });

    test('un cupón que no sirve se explica con el mensaje del servidor', async ({ page }) => {
        const server = await mockServer(page, { routes: { 'POST /api/coupons/check': failure(400, 'bad_request', 'El código de descuento no es válido o ya venció.', { field: 'code' }) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'nada');
        await expect(page.locator('#discount-message')).toHaveText('El código de descuento no es válido o ya venció.');
        await expect(page.locator('#discount-code')).toHaveAttribute('aria-invalid', 'true');
        await expect(page.locator('#discount-code')).toBeFocused();
        // Sin conexión, lo mismo: nunca sale el texto técnico del navegador.
        server.offline = true;
        await applyCoupon(page, 'otro');
        await expect(page.locator('#discount-message')).toHaveText('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    });
});

test('beca: el pago explica que el código se usa en la página de cada curso', async ({ page }) => {
    await mockServer(page, { cart: ['campo', 'biodiversidad'] });
    await page.goto('/checkout.html');
    await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
    const note = page.locator('#scholarship-note');
    await expect(note).toContainText('¿Tienes un código de beca de tu colegio? Úsalo en la página del curso:');
    await expect(note.getByRole('link', { name: 'Fundamentos de trabajo de campo' })).toHaveAttribute('href', './course.html?course=campo#scholarship');
    await expect(note.getByRole('link')).toHaveCount(2);
    // La beca funciona con los pagos apagados: se ve sin abrir nada.
    await expect(note).toBeVisible();
});

test.describe('el total que se ve es el que se cobra', () => {
    test('los centavos se redondean igual que en el servidor', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        server.site.courses[0].price = 19.99;
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        // 50 % de 1999 centavos = 1000 (el servidor redondea la rebaja, no el total).
        await expect(page.locator('#order-discount')).toHaveText(usd('− $10,00 USD'));
        await expect(total(page)).toHaveText(usd('$9,99 USD'));
        await expect(page.locator('#sheet-total')).toHaveText(usd('$9,99 USD'));
        await expect.poll(() => server.sent('POST /api/checkout').at(-1).expectedTotal).toBe(9.99);
        await payByCard(page);
        await expect(page.locator('.demo-approved')).toBeVisible();
        expect(server.sent('POST /api/checkout').at(-1)).toMatchObject({ expectedTotal: 9.99, method: 'paypal' });
    });

    test('el descuento del cupón y los créditos van cada uno en su línea', async ({ page }) => {
        await mockServer(page, { paypal: true, rewards: { balance: 5000, held: [] }, routes: { 'POST /api/coupons/check': coupon(10) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#order-discount')).toHaveText(usd('− $3,90 USD'));
        await page.locator('#use-credits').check();
        // Tope: 50 % de 35,10.
        await expect(page.locator('#order-credits')).toHaveText(usd('− $17,55 USD'));
        await expect(page.locator('#order-discount')).toHaveText(usd('− $3,90 USD'));
        await expect(total(page)).toHaveText(usd('$17,55 USD'));
    });

    test('si el precio cambió con la página abierta, no se cobra: se muestra el nuevo y la tarjeta se abre con él', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        const message = 'El total cambió a $59.00 USD. No se hizo ningún cobro: revisa el total antes de pagar.';
        server.routes['POST /api/checkout'] = (body) => {
            server.site.courses[0].price = 59; // cambió justo después de abrir la página
            return body.expectedTotal === 59 ? { order: 'SOL-0001', status: 'pending', paypalOrderId: 'PAYPAL-1' } : failure(409, 'total_changed', message, { total: 59, subtotal: 59, discount: 0, currency: 'USD' });
        };
        await page.goto('/checkout.html');
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(total(page)).toHaveText(usd('$59,00 USD'));
        await expect(page.locator('.co-item-price')).toHaveText(usd('$59,00 USD'));
        await cardOpen(page);
        await expect(page.locator('#sheet-total')).toHaveText(usd('$59,00 USD'));
        await expect(page.locator('#checkout-message'), 'el aviso no se borra al abrir').toHaveText(message);
        // Nunca se pudo pagar el de antes: nada se cobra hasta que la persona paga el nuevo.
        expect((await log(page)).opened).toBe(1);
        expect(server.sent('POST /api/checkout/SOL-0001/capture')).toEqual([]);
        await payByCard(page);
        await expect(page.locator('.demo-approved')).toBeVisible();
        expect(server.sent('POST /api/checkout').map((body) => body.expectedTotal)).toEqual([39, 59]);
    });

    test('si el total sigue cambiando, la tarjeta deja de abrirse sola', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        let price = 39;
        server.routes['POST /api/checkout'] = () => { price += 1; server.site.courses[0].price = price; return failure(409, 'total_changed', 'El total cambió.', { total: price, subtotal: price, discount: 0, currency: 'USD' }); };
        await page.goto('/checkout.html');
        await expect.poll(() => server.sent('POST /api/checkout').length).toBe(3);
        await page.waitForTimeout(900);
        expect(server.sent('POST /api/checkout')).toHaveLength(3);
        await expect(page.locator('#card-open')).toBeVisible();
    });
});

test('tocar antes de que cargue el código no envía el formulario: ni se recarga ni quedan datos en la dirección', async ({ page }) => {
    let release;
    const loaded = new Promise((resolve) => { release = resolve; });
    await page.route('**/js/*.js', async (route) => { if (!route.request().url().includes('theme-init')) await loaded; await route.continue(); });
    for (const [path, field, text] of [['checkout.html', '#discount-code', 'PRUEBA'], ['login.html', '#login-email', 'ana@example.com'], ['blog.html', '#blog-newsletter input', 'ana@example.com'], ['catalog.html', '#catalog-filters input', 'aves']]) {
        await page.goto(`/${path}`, { waitUntil: 'commit' });
        if (path === 'checkout.html') await page.locator('#discount-open').click(); // se abre también sin el código
        await page.locator(field).first().fill(text);
        await page.evaluate(() => { window.same = true; });
        await page.locator(field).first().press('Enter');
        await expect.poll(() => page.evaluate(() => [window.same, location.search]), path).toEqual([true, '']);
        await expect(page.locator(field).first()).toHaveValue(text);
    }
    await page.goto('/checkout.html', { waitUntil: 'commit' });
    await expect(page.locator('#card-status'), 'mientras tanto se dice que se está preparando').toHaveText(/Preparando tu pago|Getting your payment ready/);
    await expect(page.locator('#card-open')).toBeHidden();
    release();
});

test('créditos apartados en un pago sin terminar: cuentan todos, porque el servidor los libera al pagar con créditos', async ({ page }) => {
    const server = await mockServer(page, { paypal: true, rewards: { balance: 200, held: [{ credits: 300, courses: ['campo'] }, { credits: 900, courses: ['biodiversidad'] }] } });
    await page.goto('/checkout.html');
    await expect(page.locator('#credits-label')).toContainText(/1\s400 créditos/);
    await expect(page.locator('#credits-help')).toContainText(/Tienes 1\s400 créditos\./);
    // Sin saldo pero con el pago pendiente de otro curso, también se ofrecen; sin nada de eso, no.
    server.rewards = { balance: 0, held: [{ credits: 900, courses: ['biodiversidad'] }] };
    await page.reload();
    await expect(page.locator('#credits-label')).toContainText('900 créditos');
    server.rewards = { balance: 0, held: [] };
    await page.reload();
    await cardOpen(page);
    await expect(page.locator('#credits-box')).toBeHidden();
});

test.describe('después de aprobar el pago en PayPal', () => {
    test('si no se pudo confirmar, no se ofrece pagar otra vez: se revisa, también al recargar', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout/SOL-0001/capture'] = 'offline';
        await page.goto('/checkout.html');
        await payByCard(page);
        const notice = page.locator('#pay-notice');
        await expect(notice).toContainText('No pudimos confirmar tu pago; no pagues de nuevo todavía.');
        await expect(notice).toContainText('SOL-0001');
        await expect(page.locator('#payment-check')).toBeFocused();
        await cannotPay(page);
        await expect(page.locator('#payment-again')).toHaveCount(0);
        await page.reload();
        await expect(notice).toContainText('SOL-0001');
        await cannotPay(page);
        // Volvió la conexión: el mismo pedido se confirma sin crear otro.
        delete server.routes['POST /api/checkout/SOL-0001/capture'];
        await page.locator('#payment-check').click();
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado.');
        await expect(page.locator('.co-order')).toContainText('SOL-0001');
        await expect(notice).toBeHidden();
        expect(server.sent('POST /api/checkout')).toHaveLength(1);
        await page.reload();
        await expect(notice).toBeHidden();
    });

    test('si sigue sin confirmarse, se puede cerrar ese pedido y volver a pagar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': failure(502, 'payment_unconfirmed', 'PayPal no pudo procesar la operación.') } });
        await page.goto('/checkout.html');
        await payByCard(page);
        await page.locator('#payment-check').click();
        await expect(page.locator('#pay-notice')).toContainText('Todavía no pudimos confirmar tu pago.');
        await cannotPay(page);
        await page.locator('#payment-again').click();
        await expect(page.locator('#pay-notice')).toBeHidden();
        await cardOpen(page);
        expect(server.sent('POST /api/checkout/SOL-0001/cancel')).toHaveLength(1);
        // Primero se cierra el pedido y después se pide el nuevo.
        const keys = server.calls.map((call) => call.key);
        expect(keys.lastIndexOf('POST /api/checkout')).toBeGreaterThan(keys.indexOf('POST /api/checkout/SOL-0001/cancel'));
    });

    test('al confirmarse, la tarjeta del otro curso del carrito se abre de nuevo y no queda tapada', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered(), 'POST /api/checkout/SOL-0001/capture': 'offline' } });
        await page.goto('/checkout.html');
        await payByCard(page);
        await expect(page.locator('#payment-check')).toBeVisible();
        await page.evaluate(() => localStorage.setItem('solara-demo-cart', '["biodiversidad"]'));
        await page.reload();
        await cardOpen(page);
        server.routes['POST /api/checkout/SOL-0001/capture'] = { order: 'SOL-0001', status: 'paid' };
        await page.locator('#payment-check').click();
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado.');
        await cardOpen(page);
        await expect(page.locator('#card-box')).not.toHaveAttribute('inert');
        await expect(page.locator('#card-box iframe')).toHaveCount(1);
    });

    test('cada pago sin confirmar se guarda aparte: otra compra u otra cuenta no lo borran', async ({ page }) => {
        const saved = [{ order: 'SOL-AJENO', courses: ['campo'], user: 'cuenta-2' }, { order: 'SOL-VIEJO', courses: ['paisaje'], user: student.id }];
        const server = await mockServer(page, { paypal: true, store: { 'solara-unconfirmed-payment': JSON.stringify(saved) } });
        const left = () => page.evaluate(() => JSON.parse(localStorage.getItem('solara-unconfirmed-payment') ?? '[]').map((payment) => payment.order));
        await page.goto('/checkout.html');
        await expect(page.locator('#pay-notice')).toContainText('SOL-VIEJO');
        await payByCard(page);
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado.');
        expect(await left()).toEqual(['SOL-AJENO', 'SOL-VIEJO']);
        // Un primer intento sin respuesta no ofrece volver a pagar, aunque haya otro pendiente.
        server.routes['POST /api/checkout/SOL-0001/capture'] = 'offline';
        await page.evaluate(() => localStorage.setItem('solara-demo-cart', '["biodiversidad"]'));
        await page.reload();
        await expect(page.locator('#pay-notice')).toContainText('SOL-VIEJO');
        await payByCard(page);
        await expect(page.locator('#pay-notice')).toContainText('SOL-0001');
        await expect(page.locator('#payment-again')).toHaveCount(0);
        expect(await left()).toEqual(['SOL-AJENO', 'SOL-VIEJO', 'SOL-0001']);
    });

    test('si PayPal dice que no se cobró, se explica y se puede intentar otra vez', async ({ page }) => {
        const message = 'PayPal no aprobó el pago. No se hizo ningún cobro.';
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': failure(402, 'payment_failed', message) } });
        await page.goto('/checkout.html');
        await payByCard(page);
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(page.locator('#pay-notice')).toBeHidden();
        // No se abre sola: la persona decide.
        await expect(sheet(page)).toHaveAttribute('data-state', 'refused');
        await page.waitForTimeout(700);
        expect(server.sent('POST /api/checkout')).toHaveLength(1);
        await page.locator('#card-open').click();
        await cardOpen(page);
    });

    test('si el pedido ya se había cerrado en otra pestaña, se dice cuánto se va a pagar y se abre con uno nuevo', async ({ page }) => {
        const message = 'Este pago se cambió en otra pestaña. No se cobró nada: escribe la tarjeta otra vez para pagar';
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': numbered(), 'POST /api/checkout/SOL-0001/capture': failure(409, 'order_closed', `${message}.`) } });
        await page.goto('/checkout.html');
        await payByCard(page);
        await expect(page.locator('#checkout-message')).toHaveText(usd(`${message} $39,00 USD.`));
        await expect.poll(async () => (await log(page)).orders).toEqual(['PAYPAL-1', 'PAYPAL-2']);
        await cardOpen(page);
        expect(server.sent('POST /api/checkout/SOL-0001/capture')).toHaveLength(1);
    });

    test('si PayPal lo está revisando, no se da por pagado ni se pide pagar otra vez', { tag: '@esencial' }, async ({ page }) => {
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': { order: 'SOL-0001', status: 'pending', inReview: true } } });
        await page.goto('/checkout.html');
        await payByCard(page);
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Recibimos tu pago y PayPal lo está revisando.');
        await expect(box).toContainText('Te damos acceso apenas lo confirme; no vuelvas a pagar.');
        // El título no promete un acceso que todavía no hay.
        await expect(page.locator('#checkout-title')).toHaveText('Recibimos tu pago');
        await expect(box).toContainText('Fundamentos de trabajo de campo');
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveCount(0);
        await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío.');
        await cannotPay(page);
    });

    test('al terminar se actualiza la cuenta sin recargar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout/SOL-0001/capture'] = () => {
            server.enrollments = [{ course: 'campo', source: 'purchase', order: 'SOL-0001', grantedAt: '2026-12-22T12:00:00.000Z' }];
            return { order: 'SOL-0001', status: 'paid' };
        };
        await page.goto('/checkout.html');
        await payByCard(page);
        await expect(page.locator('.demo-approved')).toBeVisible();
        await expect.poll(() => page.evaluate(async () => (await import('./js/entitlements.js')).hasAccess('campo'))).toBe(true);
    });
});

test.describe('cuando el servidor no responde al abrir el pago', () => {
    test('sin la cuenta: no manda a iniciar sesión, conserva el carrito y ofrece reintentar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, down: ['GET /api/me'] });
        await page.goto('/checkout.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar tu cuenta. Revisa tu conexión y vuelve a intentarlo.');
        await expect(page).toHaveURL(/checkout\.html$/);
        await cannotPay(page);
        await expect(page.locator('#demo-approval')).toBeHidden();
        await expect(page.locator('#order-items')).toContainText('Fundamentos de trabajo de campo');
        server.down = [];
        await page.locator('#pay-notice [data-retry]').click();
        await cardOpen(page);
        await expect(page.locator('#buyer-shown')).toHaveText('ana@example.com');
        await expect(page.locator('#pay-notice')).toBeHidden();
    });

    test('sin los cursos: no se muestran precios que pueden no ser los de hoy', async ({ page }) => {
        await mockServer(page, { paypal: true, down: ['GET /api/site-data'] });
        await page.goto('/checkout.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar los cursos y sus precios.');
        await expect(page.locator('#order-items')).toHaveText('No pudimos cargar los cursos de tu carrito.');
        await expect(total(page)).toHaveText('—');
        await cannotPay(page);
    });

    test('sin la cuenta ni los cursos: tampoco se inventan precios ni se dice que los pagos abren pronto', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, down: ['GET /api/me', 'GET /api/site-data'] });
        await page.goto('/checkout.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar tu cuenta.');
        await expect(page.locator('#order-items')).toHaveText('No pudimos cargar los cursos de tu carrito.');
        await expect(total(page)).toHaveText('—');
        await expect(page.locator('#checkout-title')).toHaveText('Completa tu matrícula');
        await cannotPay(page);
        server.down = [];
        await page.locator('#pay-notice [data-retry]').click();
        await cardOpen(page);
        await expect(page.locator('#sheet-total')).toHaveText(usd('$39,00 USD'));
    });
});

test.describe('avisos que ya están en la pantalla', () => {
    test('el código aplicado y el pago confirmado cambian con el idioma', async ({ page }) => {
        await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#discount-message')).toHaveText('Código aplicado: Prueba.');
        await language(page, 'en');
        await expect(page.locator('#discount-message')).toHaveText('Code applied: Test.');
        await cardOpen(page);
        // El formulario de PayPal no se vuelve a dibujar.
        const paypal = await page.locator('#card-box iframe').elementHandle();
        await language(page, 'es');
        expect(await paypal.evaluate((node) => node.isConnected)).toBe(true);
        await payByCard(page);
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado. Ya puedes empezar.');
        await language(page, 'en');
        await expect(page.locator('.demo-approved')).toContainText('Payment confirmed. You can start now.');
        await expect(page.locator('#demo-approval').getByRole('link', { name: 'Go to my courses' })).toBeVisible();
    });

    test('vaciar el carrito quita también el código y su mensaje', async ({ page }) => {
        await answerAsk(page);
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'], routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/checkout.html');
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#discount-message')).toHaveText('Código aplicado: Prueba.');
        await page.locator('#order-clear').click();
        await expect(page.locator('#order-status')).toHaveText('Vaciaste el carrito.');
        await expect(page.locator('#discount-message')).toBeEmpty();
        await expect(page.locator('#discount-line')).toBeHidden();
    });
});

test.describe('volver a la página de antes', () => {
    for (const [name, back, expected] of [
        ['una clase del campus (con «/»)', './campus.html#course/campo/1', /campus\.html#course\/campo\/1$/],
        ['una búsqueda de varias palabras (con «+»)', './catalog.html?q=trabajo+de+campo', /catalog\.html\?q=trabajo\+de\+campo$/]
    ]) {
        test(`después de entrar se llega a ${name}`, async ({ page }) => {
            await page.goto(`/login.html?next=${encodeURIComponent(back)}`);
            await page.fill('#login-email', 'ana@example.com');
            await page.fill('#login-password', 'cualquiera');
            await page.locator('#login-form [type=submit]').click();
            await expect(page).toHaveURL(expected);
        });
    }

    for (const back of ['https://otro.example/campus.html', '//otro.example', './campus.html\\@otro.example', 'javascript:alert(1)', './../otro.html']) {
        test(`no se sale del sitio con «${back}»`, { tag: '@esencial' }, async ({ page }) => {
            await page.goto(`/login.html?next=${encodeURIComponent(back)}`);
            await page.fill('#login-email', 'ana@example.com');
            await page.fill('#login-password', 'cualquiera');
            await page.locator('#login-form [type=submit]').click();
            await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/campus\.html/);
        });
    }
});

test.describe('acceso', () => {
    const submit = (page) => page.locator('#login-form [type=submit]').click();
    const message = (page) => page.locator('#login-message');
    async function fillSignup(page) {
        await page.fill('#signup-first', 'Ana');
        await page.fill('#signup-last', 'Solís');
        await page.fill('#login-email', 'ana@example.com');
        await page.fill('#login-password', 'Monteverde#2026');
        await page.check('#signup-adult');
        await page.check('#signup-terms');
    }

    test('el mensaje sale debajo del campo, unido a él, y se quita al corregirlo', { tag: '@esencial' }, async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html');
        await page.waitForLoadState('networkidle');
        await submit(page);
        const email = page.locator('#login-email');
        await expect(email).toBeFocused();
        // El aviso sale un momento después, para no quitarle el toque a otro botón (afterPress en feel.js).
        await expect.poll(() => description(email)).toBe('Escribe un correo con el formato nombre@dominio.com.');
        expect((await message(page).boundingBox()).y).toBeLessThan((await page.locator('#login-password').boundingBox()).y);
        await email.fill('ana@example.com');
        await expect(message(page)).toBeEmpty();
        await expect(email).not.toHaveAttribute('aria-invalid');
        await expect(email).not.toHaveAttribute('aria-describedby');
    });

    test('crear cuenta: los errores salen en el orden del formulario', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html#sign-up');
        await page.waitForLoadState('networkidle');
        await submit(page);
        await expect(page.locator('#signup-first')).toBeFocused();
        await page.fill('#signup-first', 'Ana');
        await submit(page);
        await expect(page.locator('#signup-last')).toBeFocused();
        await page.fill('#signup-last', 'Solís');
        await submit(page);
        await expect(page.locator('#login-email')).toBeFocused();
    });

    test('crear cuenta: al enviar se marcan todos los campos a la vez y cada uno se corrige por su lado', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html#sign-up');
        await submit(page);
        const wrong = () => page.locator('#login-form [aria-invalid]').evaluateAll((nodes) => nodes.map((node) => node.id));
        const all = ['signup-first', 'signup-last', 'login-email', 'login-password', 'signup-adult', 'signup-terms'];
        await expect.poll(wrong).toEqual(all);
        expect(await description(page.locator('#login-email'))).toBe('Escribe un correo con el formato nombre@dominio.com.');
        expect(await description(page.locator('#signup-terms'))).toBe('Debes aceptar las condiciones para crear la cuenta.');
        await page.fill('#login-email', 'ana@example.com');
        await page.check('#signup-adult');
        expect(await wrong()).toEqual(all.filter((id) => !['login-email', 'signup-adult'].includes(id)));
        await expect(message(page)).toHaveText('Escribe tu nombre.');
        await expect(page.locator('#signup-marketing')).not.toBeChecked();
    });

    test('al salir de un campo mal escrito se dice ahí, sin mover el foco ni perder el toque', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html');
        const email = page.locator('#login-email');
        await email.focus();
        await page.keyboard.press('Tab');
        await expect(email, 'vacío no se reclama').not.toHaveAttribute('aria-invalid');
        await email.fill('ana@');
        await page.keyboard.press('Tab');
        await expect(page.locator('#login-password')).toBeFocused();
        // El aviso sale un momento después, para no quitarle el toque a otro botón (afterPress en feel.js).
        await expect.poll(() => description(email)).toBe('Escribe un correo con el formato nombre@dominio.com.');
        await email.fill('ana@exa mple');
        await page.locator('[data-mode="signup"]').click();
        await expect(page.locator('#auth-title')).toHaveText('Crear una cuenta');
    });

    test('mientras entra, el botón lo dice y no se puede tocar dos veces', async ({ page }) => {
        let answer;
        const waiting = new Promise((resolve) => { answer = resolve; });
        const server = await mockServer(page, { user: null, routes: { 'POST /api/auth/login': async () => { await waiting; return failure(401, 'unauthorized', 'El correo o la contraseña no coinciden.'); } } });
        await page.goto('/login.html');
        await page.fill('#login-email', 'ana@example.com');
        await page.fill('#login-password', 'corta');
        const button = page.locator('#login-form [type=submit]');
        await expect(button).toHaveText('Iniciar sesión');
        await button.click();
        await expect(button).toHaveText('Entrando…');
        await expect(button).toBeDisabled();
        answer();
        await expect(message(page)).toHaveText('El correo o la contraseña no coinciden.');
        await expect(button).toHaveText('Iniciar sesión');
        await expect(button).toBeEnabled();
        await expect(page.locator('#login-password')).toBeFocused();
        expect(server.sent('POST /api/auth/login')).toHaveLength(1);
    });

    test('inicio rápido: solo los que sirven son botones, y al crear la cuenta van antes de los campos', async ({ page }) => {
        const server = await mockServer(page, { user: null });
        server.site.quickSignIn = ['google', 'microsoft'];
        await page.goto('/login.html');
        const quick = page.locator('#auth-social a');
        await expect(quick).toHaveCount(2);
        await expect(quick.first()).toHaveAccessibleName('Continuar con Google');
        await expect(page.locator('.auth-soon-note')).toHaveText('Próximamente podrás entrar con Apple.');
        const above = async () => (await page.locator('#auth-social').boundingBox()).y < (await page.locator('#login-email').boundingBox()).y;
        expect(await above()).toBe(false);
        await page.locator('[data-mode="signup"]').click();
        expect(await above()).toBe(true);
    });

    test('al cambiar el idioma no se pierde la contraseña, aunque se esté viendo, ni lo que dice su indicador', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html');
        // Vacío, el campo dice qué va ahí; no parece que ya tenga una contraseña escrita.
        await expect(page.locator('#login-password')).toHaveAttribute('placeholder', 'Tu contraseña');
        await page.goto('/login.html#sign-up');
        await page.reload();
        const password = page.locator('#login-password');
        await password.fill('Monteverde#2026');
        await page.locator('.auth-eye').first().click();
        await expect(password).toHaveAttribute('type', 'text');
        await expect(page.locator('#password-level')).toHaveText('Fuerte');
        await page.evaluate(() => document.querySelector('[data-group="language"] [data-value="en"]').click());
        await expect(page.locator('#password-level')).toHaveText('Strong');
        await expect(password).toHaveValue('Monteverde#2026');
        await expect(password).toHaveAttribute('type', 'password');
    });

    test('la contraseña conserva la ayuda de sus requisitos además del error', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html#sign-up');
        await fillSignup(page);
        await page.fill('#login-password', 'corta');
        await submit(page);
        const password = page.locator('#login-password');
        await expect(password).toHaveAttribute('aria-describedby', 'password-hint login-message');
        await password.fill('Monteverde#2026');
        await expect(password).toHaveAttribute('aria-describedby', 'password-hint');
    });

    test('los errores del servidor se muestran tal cual y marcan su campo', async ({ page }) => {
        const server = await mockServer(page, { user: null, routes: { 'POST /api/auth/register': failure(409, 'conflict', 'Ya existe una cuenta con ese correo. Inicia sesión.') } });
        await page.goto('/login.html#sign-up');
        await fillSignup(page);
        await submit(page);
        await expect(message(page)).toHaveText('Ya existe una cuenta con ese correo. Inicia sesión.');
        await expect(page.locator('#login-email')).toHaveAttribute('aria-invalid', 'true');
        server.routes['POST /api/auth/register'] = failure(400, 'bad_request', 'Elige tu país de residencia.', { field: 'country' });
        await submit(page);
        await expect(message(page)).toHaveText('Elige tu país de residencia.');
        await expect(page.locator('#signup-country')).toBeFocused();
        // Sin conexión no aparece «Failed to fetch», y el botón se puede volver a tocar.
        server.offline = true;
        await submit(page);
        await expect(message(page)).toHaveText('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
        await expect(page.locator('#login-form [type=submit]')).toBeEnabled();
    });

    test('teléfono del registro: opcional, con los dígitos exactos de cada país', async ({ page }) => {
        const server = await mockServer(page, { user: null, routes: { 'POST /api/auth/register': failure(429, 'too_many_requests', 'Demasiados intentos. Espera unos minutos.') } });
        await page.goto('/login.html#sign-up');
        await fillSignup(page);
        const phone = page.locator('#signup-phone');
        await expect(phone, 'lo opcional empieza plegado').toBeHidden();
        await page.locator('.auth-optional summary').click();
        await expect(phone).toHaveAttribute('placeholder', '10 dígitos');
        await page.selectOption('#signup-country', 'CR');
        await expect(page.locator('#signup-phone-code')).toHaveValue('CR');
        await expect(phone).toHaveAttribute('placeholder', '8 dígitos');
        await phone.fill('8888 888');
        await page.locator('.auth-optional summary').click();
        await expect(phone).toBeHidden();
        await submit(page); // lo que falla se abre solo
        await expect(message(page)).toHaveText('Costa Rica: el número debe tener 8 dígitos, sin contar el código +506.');
        await expect(phone).toBeFocused();
        expect(server.sent('POST /api/auth/register')).toEqual([]);
        // Cambiar el país también corrige el error; con el código escrito a mano vale ese código.
        await page.selectOption('#signup-phone-code', 'PA');
        await expect(message(page)).toBeEmpty();
        await phone.fill('+506 8888.8888');
        await submit(page);
        await expect(message(page)).toHaveText('Demasiados intentos. Espera unos minutos.');
        await phone.fill('');
        await submit(page);
        await expect.poll(() => server.sent('POST /api/auth/register').map((body) => body.phone)).toEqual(['+506 8888 8888', '']);
    });

    test('código de invitación que no existe: la cuenta se crea y se dice antes de seguir', async ({ page }) => {
        const server = await mockServer(page, { user: null });
        server.routes['POST /api/auth/register'] = () => {
            server.user = { ...student };
            return { user: server.user, referralApplied: false };
        };
        await page.goto('/login.html?next=.%2Fcatalog.html#sign-up');
        await fillSignup(page);
        await submit(page);
        await expect(page.locator('#auth-title')).toHaveText('Cuenta creada');
        await expect(page.locator('#auth-title')).toBeFocused();
        await expect(page.locator('.auth-lead')).toContainText('Tu cuenta está lista, pero el código de invitación no es válido');
        await expect(page).toHaveURL(/login\.html/);
        await page.getByRole('button', { name: 'Continuar' }).click();
        await expect(page).toHaveURL(/catalog\.html$/);
    });

    test('contraseña nueva desde el enlace del correo: entra de una vez', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { user: null });
        server.routes['POST /api/auth/reset'] = () => { server.user = { ...student }; return { ok: true, user: server.user }; };
        const choose = async () => {
            await page.goto('/login.html?reset=abc&next=.%2Fcatalog.html');
            await page.locator('#login-password').fill('clave-nueva-22');
            await page.locator('#login-password-2').fill('clave-nueva-22');
            await submit(page);
        };
        await choose();
        await expect(page.locator('#auth-title')).toHaveText('Contraseña cambiada');
        await expect(page.locator('.auth-lead')).toContainText('entraste a tu cuenta');
        expect(server.sent('POST /api/auth/reset')).toEqual([{ token: 'abc', password: 'clave-nueva-22' }]);
        await expect(page, 'el enlace ya usado no queda en la dirección').not.toHaveURL(/restablecer/);
        await page.getByRole('button', { name: 'Continuar' }).click();
        await expect(page).toHaveURL(/catalog\.html$/);
        // Una cuenta desactivada cambia su contraseña, pero no entra.
        server.user = null;
        server.routes['POST /api/auth/reset'] = () => ({ ok: true });
        await choose();
        await expect(page.locator('#auth-title')).toHaveText('Iniciar sesión');
        await expect(message(page)).toHaveText('Listo, tu contraseña cambió. Ya puedes iniciar sesión.');
    });

    test('contraseña anulada por el inicio rápido: se explica y se sigue a la página de antes', async ({ page }) => {
        await mockServer(page);
        await page.goto('/login.html?notice=password&next=.%2Fcatalog.html%3Fq%3Dtrabajo%2Bde%2Bcampo');
        await expect(page.locator('#auth-title')).toHaveText('Ya entraste a tu cuenta');
        await expect(page.locator('.auth-lead')).toContainText('esa contraseña dejó de servir');
        await expect(page.locator('#login-form input')).toHaveCount(0);
        // El aviso sale una sola vez: al recargar, la dirección ya no lo trae.
        await expect(page).toHaveURL(/login\.html\?next=/);
        await page.getByRole('button', { name: 'Continuar' }).click();
        await expect(page).toHaveURL(/catalog\.html\?q=trabajo\+de\+campo$/);
    });

    test('contraseña anulada: también se explica sobre «Completa tus datos» y sobre el inicio de sesión', async ({ page }) => {
        const server = await mockServer(page, { user: { ...student, missing: ['country'] } });
        await page.goto('/login.html?notice=password&next=.%2Fcatalog.html#complete-profile');
        await expect(page.locator('#auth-title')).toHaveText('Completa tus datos');
        await expect(page.locator('#login-form .auth-demo-note')).toContainText('esa contraseña dejó de servir');
        await submit(page);
        await expect(page).toHaveURL(/catalog\.html$/);
        expect(server.sent('PUT /api/me/details')).toMatchObject([{ firstName: 'Ana', lastName: 'Solís', country: 'GT', phone: '' }]);
        server.user = null;
        await page.goto('/login.html?notice=password');
        await expect(page.locator('#auth-title')).toHaveText('Iniciar sesión');
        await expect(page.locator('#login-form .auth-demo-note')).toContainText('esa contraseña dejó de servir');
        // Al cambiar de formulario ya no hace falta.
        await page.locator('#forgot-link').click();
        await expect(page.locator('#login-form .auth-demo-note')).toHaveCount(0);
    });

    test('si no se pudo cerrar la sesión, se dice y no se cambia de página', async ({ page }) => {
        const server = await mockServer(page, { user: { ...student, missing: ['country'] }, down: ['POST /api/auth/logout'] });
        await page.goto('/login.html#complete-profile');
        await page.locator('#complete-logout').click();
        await expect(message(page)).toHaveText('Algo falló en el servidor.');
        await expect(page.locator('#auth-title')).toHaveText('Completa tus datos');
        server.down = [];
        server.routes['POST /api/auth/logout'] = () => { server.user = null; return { ok: true }; };
        await page.locator('#complete-logout').click();
        await expect(page.locator('#auth-title')).toHaveText('Iniciar sesión');
    });
});

test.describe('celular de 320 px', () => {
    test.use({ viewport: { width: 320, height: 720 } });

    // Lo que mide el texto de la opción elegida contra el espacio que tiene la lista.
    const codeFits = (select) => select.evaluate((node) => {
        const style = getComputedStyle(node);
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = style.font;
        return pen.measureText(node.selectedOptions[0].textContent).width <= node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });

    test('el código del país se lee completo y el lema no se encima con el logotipo', async ({ page }) => {
        await mockServer(page, { user: null, cart: [] });
        await page.goto('/login.html#sign-up');
        await page.locator('.auth-optional summary').click();
        await page.selectOption('#signup-phone-code', 'CR');
        expect(await codeFits(page.locator('#signup-phone-code'))).toBe(true);
        const [brand, motto] = await Promise.all(['.auth-lockup-brand', '.auth-lockup p'].map((part) => page.locator(part).boundingBox()));
        expect(motto.x >= brand.x + brand.width || motto.y >= brand.y + brand.height).toBe(true);
        await page.goto('/catalog.html');
        await page.locator('.course-row.is-soon [data-notify="sendero"]').click();
        await page.locator('.notify-more summary').click();
        await page.selectOption('#notify-form [name=phoneCode]', 'CR');
        expect(await codeFits(page.locator('#notify-form [name=phoneCode]'))).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
});

test('resumen del pago a 320 px: cada monto en una sola línea', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'], rewards: { balance: 3000, held: [], history: [], reviewed: [], earned: {} }, routes: { 'POST /api/coupons/check': coupon(50) } });
    await page.goto('/checkout.html');
    await applyCoupon(page, 'prueba');
    await page.locator('#use-credits').check();
    await expect(page.locator('#credits-line')).toBeVisible();
    for (const amount of ['#order-subtotal', '#order-discount', '#order-credits', '#order-total']) {
        const lines = await page.locator(amount).evaluate(async (node) => {
            // El total entra cifra por cifra: se mide cuando ya se quedó quieto.
            await Promise.all(node.getAnimations({ subtree: true }).map((move) => move.finished.catch(() => {})));
            const range = document.createRange();
            range.selectNodeContents(node);
            return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
        });
        expect(lines, amount).toBe(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test.describe('«Avísame»', () => {
    async function openForm(page) {
        await page.goto('/catalog.html');
        await page.locator('.course-row.is-soon [data-notify="sendero"]').click();
        return page.locator('#notify-dialog');
    }

    test('envía el teléfono con su código y las novedades solo si se marcan', { tag: '@esencial' }, async ({ page }) => {
        const server = await mockServer(page, { cart: [] });
        const dialog = await openForm(page);
        // Con cuenta, el nombre y el correo ya vienen: se empieza por el permiso, que nunca viene marcado. El teléfono está plegado.
        await expect(dialog.locator('[name=consent]')).toBeFocused();
        await expect(dialog.locator('[name=consent]')).not.toBeChecked();
        await expect(dialog.locator('#notify-phone')).toBeHidden();
        await dialog.getByText('Agregar teléfono o WhatsApp (opcional)').click();
        // El código empieza en el país de la cuenta.
        await expect(dialog.getByLabel('País del teléfono')).toHaveValue('GT');
        await dialog.getByLabel('País del teléfono').selectOption('CR');
        const phone = dialog.getByLabel('Teléfono o WhatsApp (opcional)');
        await expect(phone).toHaveAttribute('placeholder', '8 dígitos');
        await phone.fill('888');
        await dialog.getByLabel('Acepto que Solara me contacte sobre este curso.').check();
        const news = dialog.getByLabel('Al enviar este formulario acepto que Solara me contacte para fines promocionales, o publicitarios. (opcional)');
        await expect(news).not.toBeChecked();
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        await expect(phone).toBeFocused();
        expect(await description(phone)).toBe('Costa Rica: el número debe tener 8 dígitos, sin contar el código +506.');
        // El error abre el teléfono si se había plegado.
        await dialog.getByText('Agregar teléfono o WhatsApp (opcional)').click();
        await expect(phone).toBeHidden();
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        await expect(phone).toBeFocused();
        await phone.fill('8888.0000');
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        await expect(dialog.locator('.notify-done')).toHaveText('¡Listo! Te avisaremos cuando el curso esté disponible.');
        await expect(dialog.locator('.notify-done')).toBeFocused();
        expect(server.sent('POST /api/courses/sendero/notify')).toEqual([{ name: 'Ana Solís', email: 'ana@example.com', phone: '+506 8888 0000', website: '', consent: true, marketing: false, language: 'es' }]);
    });

    test('sin cuenta ni teléfono también se puede, y las novedades se envían si se marcan', async ({ page }) => {
        const server = await mockServer(page, { cart: [], user: null });
        const dialog = await openForm(page);
        await expect(dialog.getByLabel('País del teléfono')).toHaveValue('US');
        await dialog.getByLabel('Nombre').fill('Ana Mora');
        await dialog.getByLabel('Correo electrónico').fill('ana@example.com');
        await dialog.locator('[name=consent]').check();
        await dialog.locator('[name=marketing]').check();
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        await expect(dialog.locator('.notify-done')).toBeVisible();
        expect(server.sent('POST /api/courses/sendero/notify')).toMatchObject([{ phone: '', consent: true, marketing: true }]);
    });

    test('el error del servidor se muestra tal cual, en su campo y sin perder lo escrito', async ({ page }) => {
        const server = await mockServer(page, { cart: [], routes: { 'POST /api/courses/sendero/notify': failure(400, 'bad_request', 'El correo no es válido.', { field: 'email' }) } });
        const dialog = await openForm(page);
        await dialog.locator('[name=consent]').check();
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        const email = dialog.getByLabel('Correo electrónico');
        await expect(email).toBeFocused();
        expect(await description(email)).toBe('El correo no es válido.');
        await expect(email).toHaveValue('ana@example.com');
        server.routes['POST /api/courses/sendero/notify'] = failure(409, 'conflict', 'Este curso ya se puede comprar.');
        await dialog.getByRole('button', { name: 'Avísame' }).click();
        await expect(dialog.locator('#notify-message')).toHaveText('Este curso ya se puede comprar.');
        await expect(email).not.toHaveAttribute('aria-invalid');
        await expect(dialog.getByRole('button', { name: 'Avísame' })).toBeEnabled();
    });
});
