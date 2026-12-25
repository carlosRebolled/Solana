// Pago, acceso y «Avísame». Con servidor se usa uno simulado (pago-server.mjs): no hace falta levantar el Worker ni se
// llama a PayPal. Lo que no lleva mockServer se prueba en la demostración.
import { test, expect } from '@playwright/test';
import { countries } from '../../site/js/account-fields.js';
import { mockServer, failure, student } from './pago-server.mjs';
import { answerAsk } from './ask.mjs';

const pay = (page) => page.locator('#paypal-button');
const total = (page) => page.locator('#order-total');
// Espacio normal o de no separación: Intl escribe «USD 39,00» con el segundo.
const usd = (text) => new RegExp(text.replaceAll(' ', '\\s'));
// Acepta las condiciones y toca el botón principal.
async function confirmOrder(page) {
    await page.locator('#buyer-terms').check();
    await pay(page).click();
}
async function applyCoupon(page, code) {
    await page.fill('#discount-code', code);
    await page.locator('#discount-apply').click();
}
const language = async (page, value) => {
    await page.locator('#settings-toggle').click();
    await page.locator(`#settings-panel [data-group="language"] [data-value="${value}"]`).click();
    await page.keyboard.press('Escape');
};
const coupon = (value, kind = 'percent') => ({ code: 'PRUEBA', kind, value, label: ['Prueba', 'Test'] });
const session = { 'solara-demo-session': JSON.stringify({ account: 'demo', since: '2026-12-22T00:00:00.000Z' }) };
const borderColor = (locator) => locator.evaluate((node) => getComputedStyle(node).borderColor);
// Texto que lee el lector de pantalla junto con el campo.
const description = (locator) => locator.evaluate((node) => (node.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim());

test.describe('pagos apagados (sin las claves de PayPal)', () => {
    test('el pedido se ve completo, pero no se puede pagar y se dice qué hacer', async ({ page }) => {
        const server = await mockServer(page, { cart: ['campo', 'biodiversidad'] });
        await page.goto('/pago.html');
        await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
        await expect(page.locator('#checkout-lead')).toContainText('Todavía no se puede pagar en el sitio.');
        await expect(page.locator('.co-soon a[data-open-help]')).toHaveAttribute('href', './#escribenos');
        // Ni botón de pagar ni casilla de condiciones: no hay nada que confirmar.
        await expect(pay(page)).toBeHidden();
        await expect(pay(page)).toBeDisabled();
        await expect(page.locator('#buyer-terms')).toBeHidden();
        // El método de pago queda plegado. No aparece elegido ni dice «Inmediato», y nada promete que se abrirá PayPal.
        const method = page.locator('.co-method').filter({ hasText: 'PayPal o tarjeta' });
        await expect(method).toBeHidden();
        await page.getByText('Cómo vas a pagar').click();
        await expect(method.locator('.co-method-tag')).toHaveText('Próximamente');
        await expect(method.locator('input')).toBeDisabled();
        await expect(method.locator('input')).not.toBeChecked();
        await expect(page.locator('#pay-help')).toBeHidden();
        await expect(page.locator('#agreement-soon')).toHaveText('Todavía no está disponible.');
        // Los datos y el resumen se siguen viendo.
        await expect(page.locator('#buyer-name')).toHaveValue('Ana Solís');
        await expect(page.locator('#order-items li')).toHaveCount(2);
        await expect(total(page)).toHaveText(usd('USD 68,00'));
        // Enviar el formulario con Enter tampoco crea un pedido.
        await page.locator('#buyer-name').press('Enter');
        await expect(page.locator('#soon-consent-error')).toHaveText('Marca la casilla para que podamos escribirte.');
        await expect(page.locator('#demo-approval')).toBeHidden();
        expect(server.sent('POST /api/checkout')).toEqual([]);
    });

    test('se pide el aviso de todos los cursos del carrito, y queda dicho al volver', async ({ page }) => {
        const server = await mockServer(page, { cart: ['campo', 'biodiversidad'] });
        await page.goto('/pago.html');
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
        await page.goto('/pago.html');
        await page.locator('#soon-consent').check();
        await page.locator('#soon-button').click();
        await expect(page.locator('#soon-message')).toHaveText('Este curso ya se puede comprar. Recarga la página para matricularte.');
        await expect(page.locator('#soon-done')).toBeHidden();
        await expect(page.locator('#soon-button')).toBeEnabled();
    });

    test('un cupón del 100 % sí se puede confirmar', async ({ page }) => {
        const server = await mockServer(page, { routes: { 'POST /api/coupons/check': coupon(100) } });
        await page.goto('/pago.html');
        await applyCoupon(page, 'prueba');
        await expect(total(page)).toHaveText(usd('USD 0,00'));
        await expect(pay(page)).toHaveText('Confirmar mi matrícula');
        await expect(page.locator('#backend-note')).toBeHidden();
        await confirmOrder(page);
        await expect(page.locator('.demo-approved')).toContainText('Matrícula confirmada. Pedido SOL-0001. Se desbloquearon:');
        expect(server.sent('POST /api/checkout')).toMatchObject([{ courses: ['campo'], coupon: 'PRUEBA', expectedTotal: 0, acceptTerms: true }]);
        await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío.');
        await expect(pay(page)).toBeDisabled();
        // Recién confirmado, no se dice que todavía no se puede pagar, y no queda el código usado.
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(page.locator('.checkout-preview-note')).toBeHidden();
        await expect(pay(page)).toHaveText('Confirmar y pagar');
        await expect(page.locator('#discount-code')).toHaveValue('');
        await expect(page.locator('#discount-message')).toBeEmpty();
        // Al agregar otro curso, el aviso vuelve.
        await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new CustomEvent('solara:cart')); });
        await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
        await expect(page.locator('#soon-button')).toBeVisible();
    });

    test('al poner las claves todo se enciende solo', async ({ page }) => {
        await mockServer(page, { paypal: true });
        await page.goto('/pago.html');
        await expect(pay(page)).toHaveText(usd('Confirmar y pagar USD 39,00'));
        await expect(pay(page)).toBeEnabled();
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(page.locator('#pay-help')).toBeVisible();
        await expect(page.locator('.co-method').first().locator('.co-method-tag')).toHaveText('Inmediato');
        await confirmOrder(page);
        await expect(page.locator('#paypal-ok')).toBeVisible();
    });

    test('la demostración sigue con sus textos y su pago simulado', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('solara-demo-cart', '["campo"]'));
        await page.goto('/pago.html');
        await expect(page.locator('#checkout-lead')).toHaveText('Revisa tus datos y los cursos de tu matrícula.');
        await expect(page.locator('.co-method').first().locator('.co-method-tag')).toHaveText('Inmediato');
        await expect(pay(page)).toBeEnabled();
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(page.locator('#scholarship-note')).toBeHidden();
    });
});

test('pago: la lista de países es la del registro, con el de la cuenta elegido', async ({ page }) => {
    const server = await mockServer(page, { paypal: true });
    await page.goto('/pago.html');
    const country = page.locator('#buyer-country');
    await expect(country).toHaveValue('GT');
    await expect(country.locator('option')).toHaveCount(countries.length + 1);
    // Al cambiar el idioma cambian los nombres, no lo elegido.
    await country.selectOption('DO');
    await page.locator('#settings-toggle').click();
    await page.locator('#settings-panel [data-group="language"] [data-value="en"]').click();
    await page.keyboard.press('Escape');
    await expect(country).toHaveValue('DO');
    await expect(country.locator('option:checked')).toHaveText('Dominican Republic');
    // «Otro país» llega como un código de dos letras, que es lo que acepta el servidor.
    await country.selectOption({ label: 'Other country' });
    await confirmOrder(page);
    await page.locator('#paypal-ok').click();
    await expect(page.locator('.demo-approved')).toBeVisible();
    expect(server.sent('POST /api/checkout')[0].buyer).toEqual({ name: 'Ana Solís', email: 'ana@example.com', country: 'OT' });
});

test('tarjeta rechazada: se dice que no se cobró, PayPal se abre otra vez con el mismo pedido y con otra tarjeta se termina', async ({ page }) => {
    const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': failure(402, 'card_declined', 'Tu banco o PayPal rechazó ese medio de pago. No se hizo ningún cobro: elige otro y vuelve a intentarlo.') } });
    await page.goto('/pago.html');
    await confirmOrder(page);
    await page.locator('#paypal-ok').click();
    await expect(page.locator('#checkout-message')).toContainText('No se hizo ningún cobro: elige otro');
    await expect.poll(() => page.evaluate(() => window.paypalRestarts)).toBe(1);
    await expect(page.locator('#pay-notice')).toBeHidden();
    await expect(page.locator('#paypal-ok'), 'los botones siguen ahí').toBeVisible();
    delete server.routes['POST /api/checkout/SOL-0001/capture'];
    await page.locator('#paypal-ok').click();
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    expect(await page.evaluate(() => window.paypalRestarts), 'un pago correcto no vuelve a abrir PayPal').toBe(1);
});

// Con el pago confirmado no queda nada por llenar ni por pagar. Si se agrega otro curso, vuelve a ser la página de pago.
const steps = (page) => page.locator('.co-steps li').evaluateAll((nodes) => nodes.map((node) => `${node.innerText.replace(/\s+/g, ' ').trim()}${node.hasAttribute('data-done') ? ' ✓' : ''}${node.getAttribute('aria-current') ? ' ←' : ''}`));
test('pago confirmado: la página pasa al último paso, y con otro curso en el carrito vuelve a pedir los datos', async ({ page }) => {
    await mockServer(page, { paypal: true });
    await page.goto('/pago.html');
    await expect(page.locator('#checkout-title')).toHaveText('Completa tu matrícula');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2 Datos y pago ←', '3 Acceso']);
    await confirmOrder(page);
    await page.locator('#paypal-ok').click();
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2. Datos y pago (listo) ✓', '3 Acceso ←']);
    for (const part of ['.co-summary', '.co-form > .co-card', '.co-terms', '#paypal-button']) await expect(page.locator(part).first(), part).toBeHidden();
    await expect(page.locator('#demo-approval').getByRole('link', { name: 'Ir a mis cursos' })).toBeVisible();
    await language(page, 'en');
    await expect(page.locator('#checkout-title')).toHaveText('Your enrollment is ready');
    await language(page, 'es');
    // Otro curso, desde el carrito de otra pestaña.
    await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new StorageEvent('storage', { key: 'solara-demo-cart' })); });
    await expect(page.locator('#checkout-title')).toHaveText('Completa tu matrícula');
    await expect(pay(page)).toBeVisible();
    await expect(page.locator('#order-items')).toContainText('Observación de biodiversidad');
    expect(await steps(page)).toEqual(['1. Selección (listo) ✓', '2 Datos y pago ←', '3 Acceso']);
});

test('pago confirmado y otro curso a medio pagar: al quitarlo, el carrito vacío dice a dónde seguir', async ({ page }) => {
    const server = await mockServer(page, { paypal: true });
    await page.goto('/pago.html');
    await confirmOrder(page);
    server.enrollments = [{ course: 'campo', source: 'purchase', order: 'SOL-0001', grantedAt: '2026-12-22' }]; // el servidor da el acceso al cobrar
    await page.locator('#paypal-ok').click();
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    await page.evaluate(() => { localStorage.setItem('solara-demo-cart', '["biodiversidad"]'); dispatchEvent(new StorageEvent('storage', { key: 'solara-demo-cart' })); });
    await confirmOrder(page);
    await expect(page.locator('#paypal-ok')).toBeVisible();
    await page.locator('[data-remove-item="biodiversidad"]').click();
    await expect(page.locator('#checkout-title')).toHaveText('Elige un curso para matricularte');
    await expect(page.locator('#checkout-lead')).toContainText('Tu carrito está vacío.');
    // Solo se ofrece lo que falta: el curso recién pagado ya es suyo.
    await expect(page.locator('#empty-cart [data-add-item]')).toHaveCount(1);
    await expect(page.locator('#empty-cart [data-add-item="biodiversidad"]')).toBeFocused();
    await expect(page.locator('#empty-cart').getByRole('link', { name: 'Ver el catálogo completo' })).toBeVisible();
});

test('con una copia de la página guardada antes de publicar, el pago abre y termina igual', async ({ page }) => {
    await mockServer(page, { paypal: true });
    await page.addInitScript(() => new MutationObserver(() => document.querySelector('.co-steps li:nth-child(2) .co-sr')?.remove()).observe(document, { childList: true, subtree: true }));
    await page.goto('/pago.html');
    await confirmOrder(page);
    await page.locator('#paypal-ok').click();
    await expect(page.locator('#checkout-title')).toHaveText('Tu matrícula está lista');
    await expect(page.locator('.co-steps [data-current]')).toContainText('Acceso');
});

test.describe('Early Bird después de pagar', () => {
    test('con servidor: el Disponible se empieza a ver y el Early Bird queda reservado', async ({ page }) => {
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'] });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Se desbloquearon:');
        await expect(box.locator('li').filter({ hasText: 'Observación de biodiversidad' })).toContainText('Reservado: las clases se abren el 30 de enero de 2027.');
        await expect(box.locator('li').filter({ hasText: 'Fundamentos de trabajo de campo' })).not.toContainText('Reservado');
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveAttribute('href', './campus.html#curso/campo/1');
    });

    test('en la demostración, con solo un Early Bird no se ofrece empezar a verlo', async ({ page }) => {
        await page.clock.setFixedTime(new Date('2027-01-20T12:00:00-06:00'));
        await page.addInitScript((values) => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); }, { ...session, 'solara-demo-cart': '["biodiversidad"]' });
        await page.goto('/pago.html');
        await page.fill('#buyer-name', 'Ana Solís');
        await page.fill('#buyer-email', 'ana@example.com');
        await confirmOrder(page);
        await page.locator('#demo-approve').click();
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Reservado: las clases se abren el 30 de enero de 2027.');
        await expect(box).not.toContainText('Se desbloquearon');
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveCount(0);
        await expect(box.locator('.btn-primary')).toHaveText('Ir a mis cursos');
    });
});

test.describe('errores del formulario de pago', () => {
    test('cada campo dice qué le falta, queda unido a su mensaje y no se confunde con el foco', async ({ page }) => {
        await mockServer(page, { paypal: true, user: null });
        await page.goto('/pago.html');
        await page.selectOption('#buyer-country', '');
        const calm = await borderColor(page.locator('#buyer-email'));
        await pay(page).click();
        await expect(page.locator('#buyer-name')).toBeFocused();
        for (const [id, text] of [['buyer-name', 'Escribe tu nombre completo.'], ['buyer-email', 'Escribe un correo con el formato nombre@dominio.com.'], ['buyer-country', 'Elige tu país.'], ['buyer-terms', 'Debes aceptar las condiciones de uso y la política de privacidad para continuar.']]) {
            await expect(page.locator(`#${id}-error`)).toHaveText(text);
            await expect(page.locator(`#${id}`)).toHaveAttribute('aria-invalid', 'true');
            expect(await description(page.locator(`#${id}`))).toBe(text);
        }
        const wrong = await borderColor(page.locator('#buyer-email'));
        expect(wrong).not.toBe(calm);
        // El campo con error que no tiene el foco no usa el color de acento, que es el del foco.
        expect(wrong).not.toBe(await page.locator('#buyer-name').evaluate((node) => getComputedStyle(node).outlineColor));
        // Con otro idioma, los errores también cambian.
        await page.locator('#settings-toggle').click();
        await page.locator('#settings-panel [data-group="language"] [data-value="en"]').click();
        await page.keyboard.press('Escape');
        await expect(page.locator('#buyer-country-error')).toHaveText('Choose your country.');
        // Al corregir un campo se quita solo su error.
        await page.fill('#buyer-name', 'Ana Solís');
        await expect(page.locator('#buyer-name-error')).toBeEmpty();
        await expect(page.locator('#buyer-name')).not.toHaveAttribute('aria-invalid');
        await expect(page.locator('#buyer-name')).not.toHaveAttribute('aria-describedby');
        await expect(page.locator('#buyer-email')).toHaveAttribute('aria-invalid', 'true');
    });

    test('si solo falta aceptar las condiciones, se dice una sola vez', async ({ page }) => {
        const text = 'Debes aceptar las condiciones de uso y la política de privacidad para continuar.';
        await mockServer(page, { paypal: true });
        await page.goto('/pago.html');
        await pay(page).click();
        const terms = page.locator('#buyer-terms');
        await expect(terms).toBeFocused();
        await expect(page.getByText(text)).toHaveCount(1);
        await expect(terms).toHaveAttribute('aria-invalid', 'true');
        expect(await description(terms)).toBe(text);
        await terms.check();
        await expect(page.getByText(text)).toHaveCount(0);
        await expect(terms).not.toHaveAttribute('aria-invalid');
        await expect(terms).not.toHaveAttribute('aria-describedby');
    });

    test('lo que rechaza el servidor se dice con su mensaje, en el campo que corresponde', async ({ page }) => {
        const message = 'El país debe ser un código de 2 letras.';
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout': failure(400, 'bad_request', message, { field: 'country' }) } });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(page.locator('#buyer-country-error')).toHaveText(message);
        await expect(page.locator('#buyer-country')).toBeFocused();
        await expect(page.locator('body')).not.toContainText('PayPal no pudo completar el pago');
    });

    test('un cupón que no sirve se explica con el mensaje del servidor', async ({ page }) => {
        const server = await mockServer(page, { routes: { 'POST /api/coupons/check': failure(400, 'bad_request', 'El código de descuento no es válido o ya venció.', { field: 'code' }) } });
        await page.goto('/pago.html');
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
    await page.goto('/pago.html');
    await expect(page.locator('#checkout-title')).toHaveText('Los pagos abren pronto');
    const note = page.locator('#scholarship-note');
    await expect(note).toContainText('¿Tienes un código de beca de tu colegio? Úsalo en la página del curso:');
    await expect(note.getByRole('link', { name: 'Fundamentos de trabajo de campo' })).toHaveAttribute('href', './curso.html?curso=campo#beca');
    await expect(note.getByRole('link')).toHaveCount(2);
    // La beca funciona con los pagos apagados: se ve sin abrir nada. El convenio dentro del pago sigue como «Próximamente».
    await expect(note).toBeVisible();
    await expect(page.locator('.co-method').filter({ hasText: 'Convenio universitario' })).toContainText('Próximamente');
});

test.describe('el total que se ve es el que se cobra', () => {
    test('los centavos se redondean igual que en el servidor', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        server.site.courses[0].price = 19.99;
        await page.goto('/pago.html');
        await applyCoupon(page, 'prueba');
        // 50 % de 1999 centavos = 1000 (el servidor redondea la rebaja, no el total).
        await expect(page.locator('#order-discount')).toHaveText(usd('− USD 10,00'));
        await expect(total(page)).toHaveText(usd('USD 9,99'));
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        await expect(page.locator('.demo-approved')).toBeVisible();
        expect(server.sent('POST /api/checkout')).toMatchObject([{ expectedTotal: 9.99, acceptTerms: true, method: 'paypal' }]);
    });

    test('el descuento del cupón y los créditos van cada uno en su línea', async ({ page }) => {
        await mockServer(page, { paypal: true, rewards: { balance: 5000, held: [] }, routes: { 'POST /api/coupons/check': coupon(10) } });
        await page.goto('/pago.html');
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#order-discount')).toHaveText(usd('− USD 3,90'));
        await page.locator('#use-credits').check();
        // Tope: 50 % de 35,10.
        await expect(page.locator('#order-credits')).toHaveText(usd('− USD 17,55'));
        await expect(page.locator('#order-discount')).toHaveText(usd('− USD 3,90'));
        await expect(total(page)).toHaveText(usd('USD 17,55'));
    });

    test('si el precio cambió con la página abierta, no se cobra: se muestra el nuevo y se confirma otra vez', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        const message = 'El total cambió a USD 59.00. No se hizo ningún cobro: revisa el resumen y confirma de nuevo.';
        server.routes['POST /api/checkout'] = (body) => (body.expectedTotal === 59 ? { order: 'SOL-0001', status: 'pending', paypalOrderId: 'PAYPAL-1' } : failure(409, 'total_changed', message, { total: 59, subtotal: 59, discount: 0, currency: 'USD' }));
        await page.goto('/pago.html');
        await confirmOrder(page);
        server.site.courses[0].price = 59;
        await page.locator('#paypal-ok').click();
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(total(page)).toHaveText(usd('USD 59,00'));
        await expect(page.locator('.co-item-price')).toHaveText(usd('USD 59,00'));
        await expect(pay(page)).toHaveText(usd('Confirmar y pagar USD 59,00'));
        // El pedido anterior ya no se puede aprobar por error: hay que confirmar el nuevo.
        await expect(page.locator('#demo-approval')).toBeHidden();
        await pay(page).click();
        await page.locator('#paypal-ok').click();
        await expect(page.locator('.demo-approved')).toBeVisible();
        expect(server.sent('POST /api/checkout').map((body) => body.expectedTotal)).toEqual([39, 59]);
    });
});

test('tocar antes de que cargue el código no envía el formulario: ni se recarga ni quedan datos en la dirección', async ({ page }) => {
    let release;
    const loaded = new Promise((resolve) => { release = resolve; });
    await page.route('**/js/*.js', async (route) => { if (!route.request().url().includes('theme-init')) await loaded; await route.continue(); });
    for (const [path, field, text] of [['pago.html', '#buyer-email', 'ana@example.com'], ['login.html', '#login-email', 'ana@example.com'], ['blog.html', '#blog-newsletter input', 'ana@example.com'], ['catalogo.html', '#catalog-filters input', 'aves']]) {
        await page.goto(`/${path}`, { waitUntil: 'commit' });
        await page.locator(field).first().fill(text);
        await page.evaluate(() => { window.same = true; });
        await page.locator(field).first().press('Enter');
        await expect.poll(() => page.evaluate(() => [window.same, location.search]), path).toEqual([true, '']);
        await expect(page.locator(field).first()).toHaveValue(text);
    }
    await page.goto('/pago.html', { waitUntil: 'commit' });
    await expect(pay(page), 'el botón espera al código').toBeDisabled();
    release();
});

test('créditos apartados en un pago sin terminar: cuentan si es el mismo curso', async ({ page }) => {
    const server = await mockServer(page, { paypal: true, rewards: { balance: 200, held: [{ credits: 300, courses: ['campo'] }, { credits: 900, courses: ['biodiversidad'] }] } });
    await page.goto('/pago.html');
    await expect(page.locator('#credits-label')).toContainText('500 créditos');
    await expect(page.locator('#credits-help')).toContainText('Tienes 500 créditos.');
    // Sin saldo y con el pago pendiente de otro curso, no se ofrecen.
    server.rewards = { balance: 0, held: [{ credits: 900, courses: ['biodiversidad'] }] };
    await page.reload();
    await expect(pay(page)).toBeEnabled();
    await expect(page.locator('#credits-box')).toBeHidden();
});

test.describe('después de aprobar el pago en PayPal', () => {
    test('si no se pudo confirmar, no se ofrece pagar otra vez: se revisa, también al recargar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout/SOL-0001/capture'] = 'offline';
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        const notice = page.locator('#pay-notice');
        await expect(notice).toContainText('No pudimos confirmar tu pago; no pagues de nuevo todavía.');
        await expect(notice).toContainText('SOL-0001');
        await expect(page.locator('#payment-check')).toBeFocused();
        await expect(pay(page)).toBeDisabled();
        await expect(page.locator('#payment-again')).toHaveCount(0);
        await page.reload();
        await expect(notice).toContainText('SOL-0001');
        await expect(pay(page)).toBeDisabled();
        // Volvió la conexión: el mismo pedido se confirma sin crear otro.
        delete server.routes['POST /api/checkout/SOL-0001/capture'];
        await page.locator('#payment-check').click();
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado. Pedido SOL-0001.');
        await expect(notice).toBeHidden();
        expect(server.sent('POST /api/checkout')).toHaveLength(1);
        await page.reload();
        await expect(notice).toBeHidden();
    });

    test('si sigue sin confirmarse, se puede cerrar ese pedido y volver a pagar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': failure(502, 'paypal_error', 'PayPal no pudo procesar la operación.') } });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        await page.locator('#payment-check').click();
        await expect(page.locator('#pay-notice')).toContainText('Todavía no pudimos confirmar tu pago.');
        await page.locator('#payment-again').click();
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(pay(page)).toBeEnabled();
        expect(server.sent('POST /api/checkout/SOL-0001/cancel')).toHaveLength(1);
    });

    test('si PayPal dice que no se cobró, se explica y se puede intentar otra vez', async ({ page }) => {
        const message = 'PayPal no aprobó el pago. No se hizo ningún cobro.';
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': failure(402, 'payment_failed', message) } });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        await expect(page.locator('#checkout-message')).toHaveText(message);
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(pay(page)).toBeEnabled();
    });

    test('si PayPal lo está revisando, no se da por pagado ni se pide pagar otra vez', async ({ page }) => {
        await mockServer(page, { paypal: true, routes: { 'POST /api/checkout/SOL-0001/capture': { order: 'SOL-0001', status: 'pending', inReview: true } } });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        const box = page.locator('#demo-approval');
        await expect(box).toContainText('Recibimos tu pago y PayPal lo está revisando.');
        await expect(box).toContainText('Te damos acceso apenas lo confirme; no vuelvas a pagar.');
        // El título no promete un acceso que todavía no hay.
        await expect(page.locator('#checkout-title')).toHaveText('Recibimos tu pago');
        await expect(box).toContainText('Fundamentos de trabajo de campo');
        await expect(box.getByRole('link', { name: 'Empezar a ver' })).toHaveCount(0);
        await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío.');
        await expect(pay(page)).toBeDisabled();
    });

    test('al terminar se actualiza la cuenta sin recargar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        server.routes['POST /api/checkout/SOL-0001/capture'] = () => {
            server.enrollments = [{ course: 'campo', source: 'purchase', order: 'SOL-0001', grantedAt: '2026-12-22T12:00:00.000Z' }];
            return { order: 'SOL-0001', status: 'paid' };
        };
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-ok').click();
        await expect(page.locator('.demo-approved')).toBeVisible();
        await expect.poll(() => page.evaluate(async () => (await import('./js/entitlements.js')).hasAccess('campo'))).toBe(true);
    });

    test('cancelar en PayPal libera el pedido y se puede volver a pagar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true });
        await page.goto('/pago.html');
        await confirmOrder(page);
        await page.locator('#paypal-cancel').click();
        await expect(page.locator('#checkout-message')).toHaveText('Cancelaste el pago. No se cobró nada.');
        await expect.poll(() => server.sent('POST /api/checkout/SOL-0001/cancel').length).toBe(1);
        await expect(pay(page)).toBeEnabled();
    });
});

test.describe('cuando el servidor no responde al abrir el pago', () => {
    test('sin la cuenta: no manda a iniciar sesión, conserva el carrito y ofrece reintentar', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, down: ['GET /api/me'] });
        await page.goto('/pago.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar tu cuenta. Revisa tu conexión y vuelve a intentarlo.');
        await expect(page).toHaveURL(/pago\.html$/);
        await expect(pay(page)).toBeDisabled();
        await expect(page.locator('#order-items')).toContainText('Fundamentos de trabajo de campo');
        server.down = [];
        await page.locator('#pay-notice [data-retry]').click();
        await expect(page.locator('#buyer-name')).toHaveValue('Ana Solís');
        await expect(page.locator('#pay-notice')).toBeHidden();
        await expect(pay(page)).toBeEnabled();
    });

    test('sin los cursos: no se muestran precios que pueden no ser los de hoy', async ({ page }) => {
        await mockServer(page, { paypal: true, down: ['GET /api/site-data'] });
        await page.goto('/pago.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar los cursos y sus precios.');
        await expect(page.locator('#order-items')).toHaveText('No pudimos cargar los cursos de tu carrito.');
        await expect(total(page)).toHaveText('—');
        // Tampoco se sabe si PayPal está activo: no se dice ni «Inmediato» ni «Próximamente».
        await expect(page.locator('.co-method').first().locator('.co-method-tag')).toBeEmpty();
        await expect(pay(page)).toBeDisabled();
    });

    test('sin la cuenta ni los cursos: tampoco se inventan precios ni se dice que los pagos abren pronto', async ({ page }) => {
        const server = await mockServer(page, { paypal: true, down: ['GET /api/me', 'GET /api/site-data'] });
        await page.goto('/pago.html');
        await expect(page.locator('#pay-notice')).toContainText('No pudimos cargar tu cuenta.');
        await expect(page.locator('#order-items')).toHaveText('No pudimos cargar los cursos de tu carrito.');
        await expect(total(page)).toHaveText('—');
        await expect(page.locator('.co-method').first().locator('.co-method-tag')).toBeEmpty();
        await expect(pay(page)).toHaveText('Confirmar y pagar');
        await expect(pay(page)).toBeDisabled();
        server.down = [];
        await page.locator('#pay-notice [data-retry]').click();
        await expect(pay(page)).toHaveText(usd('Confirmar y pagar USD 39,00'));
    });
});

test.describe('avisos que ya están en la pantalla', () => {
    test('el código aplicado y el pago confirmado cambian con el idioma', async ({ page }) => {
        await mockServer(page, { paypal: true, routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/pago.html');
        await applyCoupon(page, 'prueba');
        await expect(page.locator('#discount-message')).toHaveText('Código aplicado: Prueba.');
        await language(page, 'en');
        await expect(page.locator('#discount-message')).toHaveText('Code applied: Test.');
        await confirmOrder(page);
        // Los botones de PayPal no se vuelven a dibujar.
        const paypal = await page.locator('#paypal-ok').elementHandle();
        await language(page, 'es');
        expect(await paypal.evaluate((node) => node.isConnected)).toBe(true);
        await page.locator('#paypal-ok').click();
        await expect(page.locator('.demo-approved')).toContainText('Pago confirmado. Pedido SOL-0001. Se desbloquearon:');
        await language(page, 'en');
        await expect(page.locator('.demo-approved')).toContainText('Payment confirmed. Order SOL-0001. Unlocked:');
        await expect(page.locator('#demo-approval').getByRole('link', { name: 'Go to my courses' })).toBeVisible();
    });

    test('vaciar el carrito quita también el código y su mensaje', async ({ page }) => {
        await answerAsk(page);
        await mockServer(page, { paypal: true, cart: ['campo', 'biodiversidad'], routes: { 'POST /api/coupons/check': coupon(50) } });
        await page.goto('/pago.html');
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
        ['una clase del campus (con «/»)', './campus.html#curso/campo/1', /campus\.html#curso\/campo\/1$/],
        ['una búsqueda de varias palabras (con «+»)', './catalogo.html?q=trabajo+de+campo', /catalogo\.html\?q=trabajo\+de\+campo$/]
    ]) {
        test(`después de entrar se llega a ${name}`, async ({ page }) => {
            await page.goto(`/login.html?volver=${encodeURIComponent(back)}`);
            await page.fill('#login-email', 'ana@example.com');
            await page.fill('#login-password', 'cualquiera');
            await page.locator('#login-form [type=submit]').click();
            await expect(page).toHaveURL(expected);
        });
    }

    for (const back of ['https://otro.example/campus.html', '//otro.example', './campus.html\\@otro.example', 'javascript:alert(1)', './../otro.html']) {
        test(`no se sale del sitio con «${back}»`, async ({ page }) => {
            await page.goto(`/login.html?volver=${encodeURIComponent(back)}`);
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

    test('el mensaje sale debajo del campo, unido a él, y se quita al corregirlo', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html');
        await page.waitForLoadState('networkidle');
        await submit(page);
        const email = page.locator('#login-email');
        await expect(email).toBeFocused();
        expect(await description(email)).toBe('Escribe un correo con el formato nombre@dominio.com.');
        expect((await message(page).boundingBox()).y).toBeLessThan((await page.locator('#login-password').boundingBox()).y);
        await email.fill('ana@example.com');
        await expect(message(page)).toBeEmpty();
        await expect(email).not.toHaveAttribute('aria-invalid');
        await expect(email).not.toHaveAttribute('aria-describedby');
    });

    test('crear cuenta: los errores salen en el orden del formulario', async ({ page }) => {
        await mockServer(page, { user: null });
        await page.goto('/login.html#crear');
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
        await page.goto('/login.html#crear');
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
        expect(await description(email)).toBe('Escribe un correo con el formato nombre@dominio.com.');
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
        await page.goto('/login.html#crear');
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
        await page.goto('/login.html#crear');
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
        await page.goto('/login.html#crear');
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
        await page.goto('/login.html#crear');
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
        await page.goto('/login.html?volver=.%2Fcatalogo.html#crear');
        await fillSignup(page);
        await submit(page);
        await expect(page.locator('#auth-title')).toHaveText('Cuenta creada');
        await expect(page.locator('#auth-title')).toBeFocused();
        await expect(page.locator('.auth-lead')).toContainText('Tu cuenta está lista, pero el código de invitación no es válido');
        await expect(page).toHaveURL(/login\.html/);
        await page.getByRole('button', { name: 'Continuar' }).click();
        await expect(page).toHaveURL(/catalogo\.html$/);
    });

    test('contraseña nueva desde el enlace del correo: entra de una vez', async ({ page }) => {
        const server = await mockServer(page, { user: null });
        server.routes['POST /api/auth/reset'] = () => { server.user = { ...student }; return { ok: true, user: server.user }; };
        const choose = async () => {
            await page.goto('/login.html?restablecer=abc&volver=.%2Fcatalogo.html');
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
        await expect(page).toHaveURL(/catalogo\.html$/);
        // Una cuenta desactivada cambia su contraseña, pero no entra.
        server.user = null;
        server.routes['POST /api/auth/reset'] = () => ({ ok: true });
        await choose();
        await expect(page.locator('#auth-title')).toHaveText('Iniciar sesión');
        await expect(message(page)).toHaveText('Listo, tu contraseña cambió. Ya puedes iniciar sesión.');
    });

    test('contraseña anulada por el inicio rápido: se explica y se sigue a la página de antes', async ({ page }) => {
        await mockServer(page);
        await page.goto('/login.html?aviso=clave&volver=.%2Fcatalogo.html%3Fq%3Dtrabajo%2Bde%2Bcampo');
        await expect(page.locator('#auth-title')).toHaveText('Ya entraste a tu cuenta');
        await expect(page.locator('.auth-lead')).toContainText('esa contraseña dejó de servir');
        await expect(page.locator('#login-form input')).toHaveCount(0);
        // El aviso sale una sola vez: al recargar, la dirección ya no lo trae.
        await expect(page).toHaveURL(/login\.html\?volver=/);
        await page.getByRole('button', { name: 'Continuar' }).click();
        await expect(page).toHaveURL(/catalogo\.html\?q=trabajo\+de\+campo$/);
    });

    test('contraseña anulada: también se explica sobre «Completa tus datos» y sobre el inicio de sesión', async ({ page }) => {
        const server = await mockServer(page, { user: { ...student, missing: ['country'] } });
        await page.goto('/login.html?aviso=clave&volver=.%2Fcatalogo.html#completar');
        await expect(page.locator('#auth-title')).toHaveText('Completa tus datos');
        await expect(page.locator('#login-form .auth-demo-note')).toContainText('esa contraseña dejó de servir');
        await submit(page);
        await expect(page).toHaveURL(/catalogo\.html$/);
        expect(server.sent('PUT /api/me/details')).toMatchObject([{ firstName: 'Ana', lastName: 'Solís', country: 'GT', phone: '' }]);
        server.user = null;
        await page.goto('/login.html?aviso=clave');
        await expect(page.locator('#auth-title')).toHaveText('Iniciar sesión');
        await expect(page.locator('#login-form .auth-demo-note')).toContainText('esa contraseña dejó de servir');
        // Al cambiar de formulario ya no hace falta.
        await page.locator('#forgot-link').click();
        await expect(page.locator('#login-form .auth-demo-note')).toHaveCount(0);
    });

    test('si no se pudo cerrar la sesión, se dice y no se cambia de página', async ({ page }) => {
        const server = await mockServer(page, { user: { ...student, missing: ['country'] }, down: ['POST /api/auth/logout'] });
        await page.goto('/login.html#completar');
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
        await page.goto('/login.html#crear');
        await page.locator('.auth-optional summary').click();
        await page.selectOption('#signup-phone-code', 'CR');
        expect(await codeFits(page.locator('#signup-phone-code'))).toBe(true);
        const [brand, motto] = await Promise.all(['.auth-lockup-brand', '.auth-lockup p'].map((part) => page.locator(part).boundingBox()));
        expect(motto.x >= brand.x + brand.width || motto.y >= brand.y + brand.height).toBe(true);
        await page.goto('/catalogo.html');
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
    await page.goto('/pago.html');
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
        await page.goto('/catalogo.html');
        await page.locator('.course-row.is-soon [data-notify="sendero"]').click();
        return page.locator('#notify-dialog');
    }

    test('envía el teléfono con su código y las novedades solo si se marcan', async ({ page }) => {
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
