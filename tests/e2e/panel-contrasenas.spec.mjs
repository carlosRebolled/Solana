// Contraseñas dentro del panel, en el navegador: cuenta nueva con su contraseña, la de otra persona, la que va con un rol del
// equipo y «Mi cuenta» en los dos roles. La primera parte usa la demostración; la segunda, un servidor simulado.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

const GENERATED = /^([a-z]{3,8}-){4}\d{4}$/;
const box = (page) => page.locator('#adm-dialog');
const press = (root, key) => root.locator(`[data-pw="${key}"]`).click();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function openPanel(page, role, hash = '') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    if (hash) await page.evaluate((value) => { location.hash = value; }, hash);
}
async function fillPerson(page, email) {
    await box(page).locator('[name="firstName"]').fill('Nora');
    await box(page).locator('[name="lastName"]').fill('Vega');
    await box(page).locator('[name="email"]').fill(email);
}

test('nuevo colaborador con su contraseña: se genera, se ve, se copia y no se vuelve a ver', { tag: '@esencial' }, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPanel(page, 'admin', '#/people');
    await page.locator('[data-new-team]').click();
    await fillPerson(page, 'nora@ejemplo.test');
    const input = box(page).locator('[name="password"]');
    // Vacía no crea la cuenta con un enlace sin avisar.
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('.adm-error')).toHaveText('Escribe una contraseña o usa «Generar».');
    await expect(input).toBeFocused();
    await expect(box(page).locator('[data-pw="copy"]')).toBeDisabled();
    await press(box(page), 'make');
    await expect(input).toHaveValue(GENERATED);
    await expect(input).toHaveAttribute('type', 'text');
    await expect(box(page).locator('.adm-error')).toHaveText('');
    await expect(box(page).locator('[data-pw-text]')).toContainText(/Buena|Fuerte/);
    const password = await input.inputValue();
    await press(box(page), 'show');
    await expect(input).toHaveAttribute('type', 'password');
    await box(page).locator('[type="submit"]').click();

    await expect(box(page).locator('h2')).toHaveText('Cuenta creada');
    await expect(box(page).locator('#password-shown')).toHaveText(password);
    await expect(box(page)).toContainText('aquí no hay contraseñas reales');
    await box(page).locator('[data-copy-password]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);
    await box(page).locator('.adm-more summary').click();
    await expect(box(page).locator('#invite-text')).toContainText(`Contraseña: ${password}`);
    await box(page).locator('[data-close]').click();
    await expect(box(page)).toBeHidden();
    // No queda ni en la página ni en el navegador. Se borra con el evento «close», que el navegador envía justo después de cerrar.
    await expect.poll(() => page.evaluate((value) => document.body.innerHTML.includes(value) || JSON.stringify(localStorage).includes(value), password), { timeout: 1000 }).toBe(false);
    await expect(page.locator('.adm-table')).toContainText('Nora Vega');
});

test('cuenta nueva con un enlace: sigue ahí como segunda opción', async ({ page }) => {
    await openPanel(page, 'admin', '#/people');
    await page.locator('#new-user').click();
    await fillPerson(page, 'enlace@ejemplo.test');
    await box(page).getByText('Que la persona la elija con un enlace').click();
    await expect(box(page).locator('[name="password"]')).toBeHidden();
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('#invite-text')).toContainText('reset=');
});

test('ficha: cambiar la contraseña de otra persona sin enlace; queda en el registro sin la contraseña', async ({ page }) => {
    await openPanel(page, 'admin', '#/people/demo-u1');
    const card = page.locator('#user-password');
    await card.locator('[type="submit"]').click();
    await expect(card.locator('.adm-error')).toHaveText('Escribe una contraseña o usa «Generar».');
    await card.locator('[name="password"]').fill('corta-1');
    await card.locator('[type="submit"]').click();
    await expect(card.locator('.adm-error')).toHaveText('La contraseña debe tener al menos 10 caracteres.');
    await press(card, 'make');
    const password = await card.locator('[name="password"]').inputValue();
    await card.locator('[type="submit"]').click();
    await expect(box(page).locator('h2')).toHaveText('Contraseña guardada');
    await expect(box(page).locator('#password-shown')).toHaveText(password);
    await page.keyboard.press('Escape');
    await expect(box(page)).toBeHidden();
    await expect(card.locator('[name="password"]')).toHaveValue('');
    // El enlace se conserva debajo y en el menú.
    await card.locator('[data-reset-link]').click();
    await expect(box(page).locator('input')).toHaveValue(/reset=/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { location.hash = '#/activity'; });
    await expect(page.locator('.adm-table')).toContainText('Cambió la contraseña de');
    await expect(page.locator('.adm-table')).not.toContainText(password);
});

test('dar un rol del equipo a una cuenta sin confirmar: la contraseña se pone en el mismo paso', async ({ page }) => {
    await openPanel(page, 'admin');
    await page.evaluate(async () => {
        const { load, save } = await import('./admin/models/demo/store.js');
        load().users.find((user) => user.id === 'demo-u1').email_verified = false;
        save();
        location.hash = '#/people/demo-u1';
    });
    const form = page.locator('#user-form');
    const extra = page.locator('#role-password');
    await expect(form).toBeVisible();
    await expect(extra).toBeHidden();
    await form.locator('[name="role"]').selectOption('editor');
    await expect(extra).toContainText('Su correo no está confirmado');
    await form.locator('[name="role"]').selectOption('student');
    await expect(extra).toBeHidden();
    await form.locator('[name="role"]').selectOption('editor');
    await press(extra, 'make');
    const password = await extra.locator('input').inputValue();
    await form.locator('.adm-form-foot [type="submit"]').click();
    await expect(box(page).locator('#password-shown')).toHaveText(password);
    await expect(box(page)).not.toContainText('reset=');
    await page.keyboard.press('Escape');
    await expect(extra).toBeHidden();
    await expect(form.locator('[name="role"]')).toHaveValue('editor');
});

test('poner a alguien como colaborador y cambiarle la contraseña: un solo campo y un solo «Guardar»', async ({ page }) => {
    await openPanel(page, 'admin', '#/people/demo-u1');
    const form = page.locator('#user-form');
    const extra = page.locator('#role-password');
    const card = page.locator('#user-password');
    // Se escribió en la tarjeta antes de elegir el rol: pasa junto al rol y no quedan dos campos iguales.
    await card.locator('[name="password"]').fill('la-que-escribi-33');
    await form.locator('[name="role"]').selectOption('editor');
    await expect(extra).toContainText('Es opcional');
    await expect(extra.locator('input')).toHaveValue('la-que-escribi-33');
    await expect(card.locator('form')).toBeHidden();
    await expect(card).toContainText('Ponla junto al rol');
    // Al deshacer el cambio vuelve a la tarjeta.
    await form.locator('[name="role"]').selectOption('student');
    await expect(card.locator('[name="password"]')).toHaveValue('la-que-escribi-33');
    await expect(extra).toBeHidden();
    await form.locator('[name="role"]').selectOption('editor');
    await form.locator('.adm-form-foot [type="submit"]').click();
    await expect(box(page).locator('#password-shown')).toHaveText('la-que-escribi-33');
    await page.keyboard.press('Escape');
    await expect(form.locator('[name="role"]')).toHaveValue('editor');
    await expect(card.locator('form')).toBeVisible();
    await expect(card.locator('[name="password"]')).toHaveValue('');
});

test('«Mi cuenta» en los dos roles: desde el menú y con el teclado, sin salir de la sección', async ({ page }) => {
    await openPanel(page, 'editor', '#/blog');
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');
    await page.locator('#adm-who [data-account]').focus();
    await page.keyboard.press('Enter');
    const form = box(page).locator('form');
    await expect(box(page).locator('h2')).toHaveText('Mi cuenta');
    await expect(box(page).locator('#own-sessions')).toContainText('Este navegador, abierto ahora');
    await form.locator('[name="current"]').fill('la-de-antes-1');
    await form.locator('[name="password"]').fill('una-nueva-22');
    await form.locator('[name="repeat"]').fill('otra-nueva-22');
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toHaveText('Las dos contraseñas no coinciden.');
    await form.locator('[name="repeat"]').fill('una-nueva-22');
    await form.locator('[type="submit"]').click();
    await expect(box(page)).toBeHidden();
    await expect(page.locator('.adm-toast', { hasText: 'En la demostración no se guarda ninguna contraseña.' })).toBeVisible();
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');

    // Administración: su propia ficha lleva a la misma ventana, no a la caja de otras personas.
    await openPanel(page, 'admin', '#/people/demo-admin');
    await expect(page.locator('#user-password-form')).toHaveCount(0);
    await page.locator('#user-password [data-account]').click();
    await expect(box(page).locator('h2')).toHaveText('Mi cuenta');
});

for (const theme of ['dark', 'light', 'black', 'brown']) {
    test(`celular, ${theme}: «Mi cuenta» y la caja de contraseña caben, con la letra normal y grande`, async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 760 });
        await page.addInitScript((value) => localStorage.setItem('solara-theme', value), theme);
        await openPanel(page, 'admin', '#/people/demo-u1');
        await press(page.locator('#user-password'), 'make');
        for (const zoom of ['1', '1.75']) {
            await page.evaluate((value) => document.documentElement.style.setProperty('zoom', value), zoom);
            expect(await fits(page), `ficha a ${zoom}`).toBeLessThanOrEqual(1);
        }
        await page.evaluate(() => document.documentElement.style.removeProperty('zoom'));
        await page.locator('#adm-menu').click();
        await page.locator('#adm-who [data-account]').click();
        await expect(box(page).locator('#own-sessions li')).toHaveCount(1);
        const spare = () => box(page).evaluate((node) => node.scrollWidth - node.clientWidth);
        expect(await spare()).toBeLessThanOrEqual(1);
        // Con el ajuste de letra del sitio al 175 %.
        const size = (value) => page.evaluate(async (scale) => (await import('./js/a11y.js')).applySettings({ scale }), value);
        await size(175);
        expect(await spare(), '«Mi cuenta» al 175 %').toBeLessThanOrEqual(1);
        await size(undefined);
        // «Mostrar» queda al lado de cada campo.
        const [input, button] = await Promise.all(['[name="current"]', '[data-pw="show"]'].map((selector) => box(page).locator(selector).first().boundingBox()));
        expect(Math.abs(input.y + input.height / 2 - (button.y + button.height / 2))).toBeLessThan(3);
    });
}

test.describe('en inglés', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    test('todo sale en inglés, también la contraseña generada y los errores', async ({ page }) => {
        await page.goto('/admin.html?demo=admin');
        await expect(page.locator('#adm-who')).toContainText('My account');
        await page.evaluate(() => { location.hash = '#/people/demo-u1'; });
        const card = page.locator('#user-password');
        await card.locator('[name="password"]').fill('short-1');
        await card.locator('[type="submit"]').click();
        await expect(card.locator('.adm-error')).toHaveText('The password must have at least 10 characters.');
        await press(card, 'make');
        await expect(card.locator('[name="password"]')).toHaveValue(GENERATED);
        await card.locator('[type="submit"]').click();
        await expect(box(page).locator('h2')).toHaveText('Password saved');
        await expect(box(page)).toContainText('can now sign in with this password');
        expect((await box(page).innerText()).replace('Ana Mora Jiménez', '')).not.toMatch(/[áéíóúñ¿«]/);
    });
});

test.describe('con servidor', () => {
    const ME = { id: 'edi', name: 'Edi Mora', email: 'edi@ejemplo.test', role: 'editor', hasPassword: true };
    const session = (id, current) => ({ id, current, browser: 'Chrome', system: 'Windows', kind: 'computer', createdAt: '2026-12-20T10:00:00Z', lastSeenAt: '2026-12-21T10:00:00Z' });
    // Responde lo justo para «Mi cuenta»; lo demás del inicio puede fallar sin estorbar.
    async function open(page, { me = ME, recovery = false, sessions = [session('aqui', true)], permissions = { catalog: true } } = {}) {
        const server = { calls: [], sessions, answer: {} };
        await page.route((url) => url.pathname.endsWith('/admin.html'), async (route) => {
            const response = await route.fetch();
            await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
        });
        await page.route('**/api/**', async (route) => {
            const request = route.request();
            const key = `${request.method()} ${new URL(request.url()).pathname}`;
            server.calls.push([key, request.postDataJSON?.() ?? null]);
            const [status, json] = server.answer[key] ?? {
                'GET /api/admin/me': [200, { user: me, permissions }], 'GET /api/me/sessions': [200, { sessions: server.sessions }], 'GET /api/site-data': [200, { passwordRecovery: recovery }],
                'POST /api/auth/forgot': [200, { ok: true, message: 'Te enviamos un enlace.' }]
            }[key] ?? [404, { error: { code: 'not_found', message: 'No encontrado.' } }];
            await route.fulfill({ status, json });
        });
        await page.goto('about:blank');
        await page.goto('/admin.html#/overview');
        await page.locator('#adm-who [data-account]').click();
        await expect(box(page).locator('h2')).toHaveText('Mi cuenta');
        return server;
    }

    test('la contraseña actual equivocada no saca del panel; si la sesión venció, sí pide entrar', { tag: '@esencial' }, async ({ page }) => {
        const server = await open(page);
        const form = box(page).locator('form');
        server.answer['POST /api/me/password'] = [401, { error: { code: 'unauthorized', message: 'La contraseña actual no es correcta.', details: { field: 'current' } } }];
        for (const [name, value] of [['current', 'equivocada-1'], ['password', 'una-nueva-22'], ['repeat', 'una-nueva-22']]) await form.locator(`[name="${name}"]`).fill(value);
        await form.locator('[type="submit"]').click();
        await expect(form.locator('.adm-error')).toHaveText('La contraseña actual no es correcta.');
        await expect(form.locator('[name="current"]')).toBeFocused();
        await expect(page.locator('#adm-shell')).toBeVisible();
        // Solo viaja lo necesario.
        expect(server.calls.find(([key]) => key === 'POST /api/me/password')[1]).toEqual({ current: 'equivocada-1', password: 'una-nueva-22' });
        server.answer['POST /api/me/password'] = [401, { error: { code: 'unauthorized', message: 'Inicia sesión para continuar.' } }];
        await form.locator('[type="submit"]').click();
        await expect(page.locator('#adm-login')).toBeVisible();
    });

    test('cerrar otra sesión y cerrar las demás', async ({ page }) => {
        const answer = await answerAsk(page);
        const server = await open(page, { sessions: [session('aqui', true), session('b', false), session('c', false)] });
        const list = box(page).locator('#own-sessions');
        await expect(list.locator('li')).toHaveCount(3);
        server.answer['DELETE /api/me/sessions/b'] = [200, { ok: true }];
        server.sessions = [session('aqui', true), session('c', false)];
        await list.locator('[data-id="b"] button').click();
        await expect(list.locator('li')).toHaveCount(2);
        server.answer['DELETE /api/me/sessions'] = [200, { ok: true, closed: 1 }];
        server.sessions = [session('aqui', true)];
        await list.locator('[data-close-others]').click();
        await expect(list).toContainText('Tu cuenta solo está abierta en este navegador.');
        expect(answer.asked[0]).toContain('¿Cerrar las demás sesiones?');
    });

    test('quien entró con Google: enlace por correo si el sitio puede enviarlo; si no, a quién pedírsela', async ({ page }) => {
        const server = await open(page, { me: { ...ME, hasPassword: false }, recovery: true });
        await expect(box(page).locator('form')).toHaveCount(0);
        await box(page).locator('[data-own-mail]').click();
        await expect(page.locator('.adm-toast', { hasText: 'Te enviamos un enlace.' })).toBeVisible();
        expect(server.calls.find(([key]) => key === 'POST /api/auth/forgot')[1]).toEqual({ email: ME.email });
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await open(page, { me: { ...ME, hasPassword: false } });
        await expect(box(page).locator('#own-none')).toContainText('pídesela a una persona administradora');
    });
});
