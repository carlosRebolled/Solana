// Formularios públicos (acceso, pago, boletín, «Avísame» y programa): el toque nunca se pierde, cada campo tiene su error,
// los mensajes cambian de idioma y un botón que trabaja se lo dice también al lector de pantalla.
import { test, expect } from '@playwright/test';
import { mockServer, failure, student } from './pago-server.mjs';

const language = async (page, value) => {
    await page.evaluate((lang) => document.querySelector(`[data-group="language"] [data-value="${lang}"]`).click(), value);
    await expect(page.locator('html')).toHaveAttribute('lang', value);
};
// Un toque de persona: aprieta, se queda un momento y suelta en el mismo lugar.
async function press(page, target) {
    await target.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await page.mouse.up();
}
// Una respuesta que espera hasta que la prueba la suelte.
function held(answer) {
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    return { release, answer: async () => { await wait; return answer; } };
}
const status = (page) => page.locator('span[aria-live="polite"][style*="clip-path"]');

for (const width of [1280, 390]) {
    test.describe(`el toque no se pierde al salir de un campo mal escrito, a ${width} px`, () => {
        test.use({ viewport: { width, height: 844 } });

        test('pago: la casilla de condiciones queda marcada', async ({ page }) => {
            await mockServer(page, { paypal: true, user: { ...student, termsCurrent: false } });
            await page.goto('/checkout.html');
            await page.locator('#buyer-change').click();
            await page.locator('#buyer-email').fill('ana@');
            await press(page, page.locator('#buyer-terms'));
            await expect(page.locator('#buyer-terms')).toBeChecked();
            await expect(page.locator('#buyer-email-error')).toHaveText('Escribe un correo con el formato nombre@dominio.com.');
        });

        test('boletín: la casilla queda marcada y lo opcional se abre', async ({ page }) => {
            await page.goto('/blog.html');
            const form = page.locator('#blog-newsletter');
            await form.locator('[name=email]').fill('ana@');
            await press(page, form.locator('[name=consent]'));
            await expect(form.locator('[name=consent]')).toBeChecked();
            await expect(form.locator('[name=email]')).toHaveAccessibleDescription('Escribe un correo válido.');
            await form.locator('[name=name]').fill('A');
            await press(page, form.locator('summary'));
            await expect(form.locator('[name=country]')).toBeVisible();
            await expect(form.locator('[name=name]')).toHaveAccessibleDescription('Escribe tu nombre.');
        });

        test('«Avísame»: la casilla queda marcada y cada campo conserva su error', async ({ page }) => {
            await page.goto('/catalog.html');
            await page.locator('.course-row.is-soon [data-notify="sendero"]').click();
            const form = page.locator('#notify-form');
            const [name, email, consent] = ['name', 'email', 'consent'].map((field) => form.locator(`[name="${field}"]`));
            await name.fill('A');
            await email.fill('ana@');
            await press(page, consent);
            await expect(consent).toBeChecked();
            await expect(name).toHaveAccessibleDescription('Escribe tu nombre.');
            await expect(email).toHaveAccessibleDescription('Escribe un correo válido.');
            await name.fill('Ana');
            await expect(name).not.toHaveAttribute('aria-invalid');
            await expect(email, 'corregir uno no borra el otro').toHaveAccessibleDescription('Escribe un correo válido.');
            // Al enviar se marcan todos y se va al primero.
            await name.fill('');
            await form.locator('[type=submit]').click();
            await expect(name).toBeFocused();
            await expect(form.locator('[aria-invalid]')).toHaveCount(2);
            await expect(form.locator('.form-message.is-error')).toHaveText(['Escribe tu nombre.', 'Escribe un correo válido.']);
        });
    });
}

test('acceso: cambiar de idioma mientras entra no deja enviar dos veces', async ({ page }) => {
    const login = held(failure(401, 'unauthorized', 'El correo o la contraseña no coinciden.'));
    const server = await mockServer(page, { user: null, routes: { 'POST /api/auth/login': login.answer } });
    await page.goto('/login.html');
    await page.fill('#login-email', 'ana@example.com');
    await page.fill('#login-password', 'corta');
    const button = page.locator('#login-form [type=submit]');
    await button.click();
    await language(page, 'en');
    await expect(button).toHaveText('Signing in…');
    await expect(button).toBeDisabled();
    await page.evaluate(() => document.getElementById('login-form').requestSubmit());
    login.release();
    await expect(button).toHaveText('Sign in');
    await expect(button).toBeEnabled();
    await expect(page.locator('#login-message')).toHaveText('El correo o la contraseña no coinciden.');
    expect(server.sent('POST /api/auth/login')).toHaveLength(1);
});

test('acceso: pasar a «Regístrate» mientras entra no crea ninguna cuenta', async ({ page }) => {
    const login = held({ json: { user: null } });
    const server = await mockServer(page, { user: null, routes: { 'POST /api/auth/login': login.answer, 'POST /api/auth/register': failure(422, 'invalid', 'No.') } });
    await page.goto('/login.html');
    await page.fill('#login-email', 'ana@example.com');
    await page.fill('#login-password', 'Clave-segura-2026');
    await page.locator('#login-form [type=submit]').click();
    await page.locator('#auth-tabs [data-tab="signup"]').dispatchEvent('click');
    await expect(page.locator('#signup-first')).toBeVisible();
    login.release();
    await page.waitForTimeout(800);
    expect(server.sent('POST /api/auth/login')).toHaveLength(1);
    expect(server.sent('POST /api/auth/register')).toHaveLength(0);
});

test('acceso: lo opcional se puede plegar aunque el teléfono esté mal escrito', async ({ page }) => {
    await mockServer(page, { user: null });
    await page.goto('/login.html#sign-up');
    const more = page.locator('details:has(#signup-phone)');
    await more.locator('summary').click();
    await page.locator('#signup-phone').fill('12');
    await press(page, more.locator('summary'));
    await page.waitForTimeout(500);
    await expect(more).not.toHaveAttribute('open');
});

test('pago: el botón del código sigue ocupado al cambiar de idioma, y vuelve en el idioma nuevo', async ({ page }) => {
    const code = held(failure(404, 'not_found', 'Ese código no existe.'));
    await mockServer(page, { paypal: true, user: null, routes: { 'POST /api/coupons/check': code.answer } });
    await page.goto('/checkout.html');
    const apply = page.locator('#discount-apply');
    if (!(await page.locator('#discount-code').isVisible())) await page.locator('details:has(#discount-code) > summary').click();
    await page.fill('#discount-code', 'HOLA');
    await apply.click();
    await expect(apply).toHaveText('Revisando…');
    await language(page, 'en');
    await expect(apply).toHaveText('Checking…');
    await expect(apply).toBeDisabled();
    code.release();
    await expect(apply).toHaveText('Apply');
    await expect(apply).toBeEnabled();
});

test('acceso: los errores y los avisos siguen ahí al cambiar de idioma', async ({ page }) => {
    await mockServer(page, { user: null });
    await page.goto('/login.html#sign-up');
    await page.locator('#login-form [type=submit]').click();
    const wrong = page.locator('#login-form [aria-invalid]');
    await expect(wrong).toHaveCount(6);
    await language(page, 'en');
    await expect(wrong).toHaveCount(6);
    await expect(page.locator('#login-message')).toHaveText('Enter your first name.');
    await expect(page.locator('#signup-last')).toHaveAccessibleDescription('Enter your last name.');
    await expect(page.locator('#signup-terms')).toHaveAccessibleDescription('You must accept the terms to create the account.');
    await page.fill('#signup-first', 'Ana');
    await expect(wrong).toHaveCount(5);
    // Recuperar la contraseña: el aviso y el botón de «enviar otro».
    await page.goto('/login.html#reset-password');
    await page.reload();
    await page.fill('#login-email', 'ana@example.com');
    await page.locator('#login-form [type=submit]').click();
    await expect(page.locator('#login-message')).toContainText('It expires in 1 hour.');
    await language(page, 'es');
    await expect(page.locator('#login-message')).toContainText('Vence en 1 hora.');
    await expect(page.locator('#login-form')).toHaveAttribute('data-sent', '');
    await expect(page.locator('#login-form [type=submit] .solo-celular')).toHaveText('Enviar otro enlace');
});

test('acceso a 320 px con la letra al 175 %: cada error queda debajo de su campo', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await mockServer(page, { user: null, store: { 'solara-a11y': '{"scale":175}' } });
    await page.goto('/login.html#sign-up');
    await page.locator('#login-form [type=submit]').click();
    const top = async (selector) => (await page.locator(selector).boundingBox()).y;
    await expect(page.locator('#login-message')).toHaveText('Escribe tu nombre.');
    expect(await top('#signup-first')).toBeLessThan(await top('#login-message'));
    expect(await top('#login-message')).toBeLessThan(await top('#signup-last'));
    expect(await top('#signup-last')).toBeLessThan(await top('#signup-last-error'));
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveAttribute('id', 'signup-first');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('boletín: el mensaje final cambia con el idioma', async ({ page }) => {
    await page.goto('/blog.html');
    const form = page.locator('#blog-newsletter');
    await form.locator('[name=email]').fill('ana@example.com');
    await form.locator('[name=name]').fill('Ana Mora');
    await form.locator('[name=consent]').check();
    await form.locator('[type=submit]').click();
    await expect(page.locator('#newsletter-message')).toContainText('Gracias.');
    await language(page, 'en');
    await expect(page.locator('#newsletter-message')).toHaveText('Thank you. This is a demo: your details were not saved or sent.');
});

test('un botón que trabaja se lo dice una vez al lector de pantalla, solo si la espera se nota y dentro de la ventana abierta', async ({ page }) => {
    const slow = held({ ok: true });
    await mockServer(page, { cart: [], routes: { 'POST /api/courses/sendero/notify': slow.answer } });
    await page.goto('/catalog.html');
    await page.locator('.course-row.is-soon [data-notify="sendero"]').click();
    const dialog = page.locator('#notify-dialog');
    await dialog.locator('[name=consent]').check();
    await dialog.locator('#notify-form [type=submit]').click();
    await expect(status(page)).toHaveText('Enviando…');
    await expect(dialog.locator('span[aria-live="polite"]')).toHaveCount(1);
    slow.release();
    await expect(dialog.locator('.notify-done')).toBeFocused();
    await expect(status(page)).toHaveCount(0);
    // Con una respuesta rápida solo se lee el resultado.
    expect(await page.evaluate(async () => {
        const { working } = await import('/js/feel.js');
        const button = document.body.appendChild(document.createElement('button'));
        const done = working(button, 'Guardando…');
        await new Promise((resolve) => setTimeout(resolve, 100));
        const text = document.querySelector('body > span[aria-live="polite"]').textContent;
        done();
        return [text, document.querySelectorAll('body > span[aria-live="polite"]').length];
    })).toEqual(['', 0]);
});
