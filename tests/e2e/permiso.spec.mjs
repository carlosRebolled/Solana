// El permiso de 16 y 17 años: la página que firma la familia, la espera en el campus y la revisión en el panel. Sin enviar ningún correo.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockServer, student } from './micampus-server.mjs';
import { answerAsk } from './ask.mjs';

const ORG = '7a1b2c3d-1111-4222-8333-444455556666';
const TOKEN = 'invitacion-de-prueba-1234567890';
const json = (body) => ({ status: 200, json: body });

test('la familia ve qué falta, firma, y puede retirar el permiso confirmando', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/permission.html');
    await expect(page.locator('h1')).toHaveText('Permiso para Mia Solano');
    const form = page.locator('#permission-form');
    await form.locator('[type="submit"]').click();
    await expect(form).toContainText('Elige tu relación.');
    await expect(page.locator('#sign-name')).toBeFocused();
    await page.locator('#sign-name').fill('Rosa <b>Solano</b>');
    await page.locator('#sign-relation').selectOption('mother');
    await page.locator('#sign-adult').check();
    await page.locator('#sign-accept').check();
    await form.locator('[type="submit"]').click();
    await expect(page.locator('#permission-status')).toContainText('Gracias, tu permiso está firmado');
    await expect(page.locator('#permission-status')).toContainText('Rosa <b>Solano</b> (madre)');
    await page.locator('[data-refuse="ask"]').click();
    await expect(page.locator('[data-refuse="no"]')).toBeFocused();
    await page.locator('[data-refuse="yes"]').click();
    await expect(page.locator('#permission-status')).toContainText('Retiraste tu permiso');
});

test('campus: quien tiene 16 años da el correo de su familia, espera y puede corregirlo', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const user = { ...student, minor: true, waiting: true };
    const waiting = (guardian, guardianEmail) => ({ organization: { id: ORG, name: 'Campamento <Roble>', role: 'staff', waiting: { state: 'sent', guardian, guardianEmail, mailed: true, sentAt: '2026-12-28T12:00:00.000Z' } } });
    let now = waiting('Rosa Solís', 'rosa@example.com');
    const server = await mockServer(page, { user, enrollments: [], purchases: [], routes: {
        [`GET /api/organizations/invitations/${TOKEN}`]: () => json({ invitation: { name: 'Campamento <Roble>', role: 'staff', open: true, full: false, minors: true } }),
        'POST /api/me/organizations': (body, state) => { state.organizations = [{ id: ORG, name: 'Campamento <Roble>', role: 'staff' }]; return json({ id: ORG, waiting: true }); },
        [`GET /api/me/organizations/${ORG}`]: () => json(now),
        [`PUT /api/me/organizations/${ORG}/consent`]: (body) => { now = waiting(body.guardian_name, body.guardian_email); return json({ sent: true }); }
    } });
    await page.goto(`/campus.html#organization/${TOKEN}`);
    await expect(page.locator('#view-title')).toHaveText('Campamento <Roble> te invitó a su equipo');
    await page.locator('[name="accept"]').check();
    await page.locator('#org-join [type="submit"]').click();
    await expect(page.locator('#org-status')).toHaveText('Escribe su nombre completo.');
    await page.locator('[name="guardian_name"]').fill('Rosa Solís');
    await page.locator('[name="guardian_email"]').fill('rosa@example.com');
    await page.locator('#org-join [type="submit"]').click();
    await expect(page.locator('#view-title')).toHaveText('Falta el permiso de tu familia');
    expect(server.calls.find((call) => call.key === 'POST /api/me/organizations').body).toMatchObject({ guardian_name: 'Rosa Solís', guardian_email: 'rosa@example.com' });
    // Mientras espera no hay menú ni otra sección, y no se piden cosas que el servidor le niega.
    await expect(page.locator('#campus-side')).toBeHidden();
    await page.evaluate(() => { location.hash = '#courses'; });
    await expect(page.locator('#view-title')).toHaveText('Falta el permiso de tu familia');
    expect(server.calls.filter((call) => /assignments|calls|notifications/.test(call.key))).toEqual([]);
    await expect(page.locator('.campus-toast')).toHaveCount(0);
    await page.locator('[data-ask-again="open"]').click();
    await page.locator('[name="guardian_email"]').fill('otra@example.com');
    await page.locator('#org-guardian [type="submit"]').click();
    await expect(page.locator('.permission-wait')).toContainText('otra@example.com');
    expect(errors).toEqual([]);
});

test('registro: con una invitación que recibe menores se pide la fecha de nacimiento, y con las demás la casilla de siempre', { tag: '@esencial' }, async ({ page }) => {
    let minors = true;
    await mockServer(page, { user: null, routes: { [`GET /api/organizations/invitations/${TOKEN}`]: () => json({ invitation: { name: 'Campamento', role: 'staff', open: true, full: false, minors } }) } });
    const html = readFileSync(new URL('../../site/login.html', import.meta.url), 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n    <meta name="solara-env" content="production">');
    await page.route('**/login.html*', (route) => route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' }));
    const url = `/login.html?next=${encodeURIComponent(`./campus.html#organization/${TOKEN}`)}`;
    await page.goto(url);
    await expect(page.locator('#signup-birth')).toBeVisible();
    await expect(page.locator('#signup-adult')).toHaveCount(0);
    minors = false;
    await page.reload();
    await expect(page.locator('#signup-adult')).toBeVisible();
    await expect(page.locator('#signup-birth')).toHaveCount(0);
});

test('panel: el permiso firmado sale en el menú y en la lista, y se aprueba o se retira con un motivo', { tag: '@esencial' }, async ({ page }) => {
    await answerAsk(page);
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await page.evaluate(() => { location.hash = '#/organizations'; });
    await page.locator('td [data-consents]').first().click();
    const box = page.locator('#adm-dialog');
    await expect(box.locator('.adm-consent')).toContainText('Por revisar');
    await box.locator('summary').click();
    await expect(box.locator('details p')).toBeVisible();
    await box.locator('[data-consent-do="approve"]').click();
    await expect(box.locator('.adm-consent')).toContainText('Aprobado');
    await box.locator('[data-consent-do="reject"]').click();
    const over = page.locator('dialog.adm-dialog[open]').last();
    await over.locator('[name="reason"]').fill('La familia avisó por teléfono.');
    await over.locator('[type="submit"]').click();
    await expect(box.locator('.adm-consent')).toContainText('No aprobado');
    await expect(box.locator('.adm-consent')).toContainText('La familia avisó por teléfono.');
    await box.locator('[data-consent-do="send"]').click();
    await expect(box.locator('.adm-consent')).toHaveCount(2);
    await expect(box.locator('.adm-link-line')).toHaveCount(1);
});
