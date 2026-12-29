// Bandeja de notificaciones del campus: la campana, su ventana y la sección #notificaciones. Usa el servidor simulado de
// micampus-server.mjs con el backend.js real; lo que dice «demostración» corre sin servidor.
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';
import { mockServer, notice, progress } from './micampus-server.mjs';

// Los avisos con fecha llevan al día de este dispositivo: el resultado no debe depender de la computadora que prueba.
test.use({ timezoneId: 'America/Costa_Rica' });

const store = (page, values) => page.addInitScript((entries) => {
    if (sessionStorage.getItem('prueba')) return;
    sessionStorage.setItem('prueba', '1');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
}, values);
async function open(page, hash = '', options = {}, local = {}) {
    await store(page, local);
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}
const DAY = 1440;
const some = () => [
    notice(5, 'Encuentro en vivo', { eventOn: '2027-01-28', eventTime: '18:30', link: './campus.html#calendario' }),
    notice(12, 'Clases nuevas', { kind: 'lessons', link: './campus.html#cursos' }),
    notice(3 * DAY, 'Compra confirmada', { kind: 'purchase', link: './campus.html#pagos', read: true }),
    notice(30 * DAY, 'Aviso viejo', { read: true })
];
const bell = (page) => page.locator('#campus-bell');
const panel = (page) => page.locator('#campus-inbox');
const box = (page) => page.locator('#inbox-section');
const row = (scope, title) => scope.locator('.inbox-item').filter({ has: scope.page().getByRole('link', { name: title, exact: true }) });
const chip = (page, name) => page.locator(`[data-inbox-filter="${name}"]`);
// Como si se volviera a la pestaña un rato después.
const comeBack = (page, seconds = 20) => page.evaluate((wait) => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + wait * 1000;
    document.dispatchEvent(new Event('visibilitychange'));
}, seconds);

test('la campana dice cuántas hay sin leer; abrir una la marca como leída y lleva a su sección', async ({ page }) => {
    const server = await open(page, '', { notices: some() });
    await expect(bell(page)).toHaveAccessibleName('Notificaciones, 2 sin leer');
    await expect(bell(page).locator('.inbox-count')).toHaveText('2');
    // Solo en la campana: el menú ya no repite la fila.
    await expect(page.locator('#campus-nav a[data-view="notificaciones"]')).toHaveCount(0);
    await bell(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page).locator('.inbox-item')).toHaveCount(4);
    await expect(row(panel(page), 'Encuentro en vivo')).toContainText('Equipo Solara');
    await expect(row(panel(page), 'Encuentro en vivo').locator('.inbox-event a')).toHaveAttribute('href', '#calendario/2027-01-28');
    await expect(row(panel(page), 'Encuentro en vivo').locator('.inbox-event')).toContainText('(hora de Costa Rica)');
    await panel(page).getByRole('link', { name: 'Clases nuevas', exact: true }).click();
    await expect(page).toHaveURL(/#cursos$/);
    await expect(panel(page)).toBeHidden();
    await expect(bell(page).locator('.inbox-count')).toHaveText('1');
    await expect.poll(() => server.notices[1].read).toBe(true);
});

test.describe('en otra zona horaria', () => {
    test.use({ timezoneId: 'Europe/Madrid' });
    test('la fecha de un aviso con hora abre el día en que el calendario lo tiene', async ({ page }) => {
        // 6:30 p. m. en Costa Rica ya es el día siguiente en Madrid; un aviso sin hora se queda en su día.
        await open(page, '#notificaciones', { notices: [...some(), notice(8, 'Cierre de matrícula', { eventOn: '2027-01-28' })] });
        await expect(row(box(page), 'Cierre de matrícula').locator('.inbox-event a')).toHaveAttribute('href', '#calendario/2027-01-28');
        const link = row(box(page), 'Encuentro en vivo').locator('.inbox-event a');
        await expect(link).toHaveAttribute('href', '#calendario/2027-01-29');
        await expect(link).toContainText('(hora de Costa Rica)');
        await link.click();
        await expect(page.locator('#cal-agenda')).toContainText('Encuentro en vivo');
    });
});

test('la sección agrupa por día, filtra y dice los totales', async ({ page }) => {
    await open(page, '#notificaciones', { notices: some() });
    await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();
    await expect(box(page).locator('.inbox-item')).toHaveCount(4);
    await expect(box(page).locator('.inbox-day').last()).toHaveText('Antes');
    await expect(chip(page, 'all').locator('span')).toHaveText('4');
    await expect(chip(page, 'team').locator('span')).toHaveText('2');
    await chip(page, 'team').click();
    await expect(chip(page, 'team')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'team')).toBeFocused();
    await expect(box(page).locator('.inbox-item')).toHaveCount(2);
    await chip(page, 'account').click();
    await expect(box(page).locator('.inbox-title a')).toHaveText(['Compra confirmada']);
    await chip(page, 'courses').click();
    await expect(box(page).locator('.inbox-title a')).toHaveText(['Clases nuevas']);
    await chip(page, 'unread').click();
    await expect(box(page).locator('.inbox-item')).toHaveCount(2);
});

test('marcar como no leída, y marcar todas', async ({ page }) => {
    const server = await open(page, '#notificaciones', { notices: some() });
    await row(box(page), 'Compra confirmada').getByRole('button', { name: /^Marcar como no leída/ }).click();
    await expect(bell(page).locator('.inbox-count')).toHaveText('3');
    await expect.poll(() => server.notices[2].read).toBe(false);
    await box(page).getByRole('button', { name: 'Marcar todas como leídas' }).click();
    await expect(bell(page)).toHaveAccessibleName('Notificaciones');
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
    await expect(box(page).locator('[data-unread="true"]')).toHaveCount(0);
    await expect(page.locator('#view-title')).toBeFocused();
    await expect.poll(() => server.notices.every((entry) => entry.read)).toBe(true);
    await chip(page, 'unread').click();
    await expect(box(page)).toContainText('Estás al día');
});

test('borrar ofrece deshacer, y lo borrado no vuelve al recargar', async ({ page }) => {
    const server = await open(page, '#notificaciones', { notices: some() });
    const remove = () => row(box(page), 'Encuentro en vivo').getByRole('button', { name: /^Borrar/ }).click();
    await remove();
    await expect(box(page).locator('.inbox-undo')).toContainText('Notificación borrada');
    await expect(chip(page, 'all').locator('span')).toHaveText('3');
    await expect(bell(page).locator('.inbox-count')).toHaveText('1');
    const undo = box(page).getByRole('button', { name: /^Deshacer/ });
    await expect(undo).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(row(box(page), 'Encuentro en vivo')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Encuentro en vivo', exact: true })).toBeFocused();
    await expect(chip(page, 'all').locator('span')).toHaveText('4');
    await remove();
    await expect.poll(() => server.calls.filter((call) => call.key.startsWith('DELETE ')).length).toBe(2);
    await page.reload();
    await expect(box(page).locator('.inbox-item')).toHaveCount(3);
    await expect(row(box(page), 'Encuentro en vivo')).toHaveCount(0);
});

test('«Ver más» trae las anteriores sin repetir y deja el foco en la primera', async ({ page }) => {
    const server = await open(page, '#notificaciones', { notices: Array.from({ length: 45 }, (_, index) => notice(index * 60 + 1, `Aviso ${index + 1}`, { read: true })) });
    await expect(box(page).locator('.inbox-item')).toHaveCount(20);
    const more = box(page).locator('[data-inbox-more]');
    await more.click();
    await expect(box(page).locator('.inbox-item')).toHaveCount(40);
    await expect(page.getByRole('link', { name: 'Aviso 21', exact: true })).toBeFocused();
    server.status['GET /api/me/notifications'] = 500;
    await more.click();
    await expect(box(page).getByRole('alert')).toContainText('No pudimos traer las anteriores');
    delete server.status['GET /api/me/notifications'];
    await more.click();
    await expect(box(page).locator('.inbox-item')).toHaveCount(45);
    await expect(more).toHaveCount(0);
});

test('si llega una nueva con el campus abierto, avisa una sola vez y suma al número', async ({ page }) => {
    const server = await open(page, '', { notices: some() });
    await expect(page.locator('.campus-notices')).toContainText('Encuentro en vivo');
    await expect(page.locator('.campus-toast')).toHaveCount(0);
    server.notices.push(notice(0, 'Mensaje recién llegado', { link: './campus.html#calendario' }));
    await comeBack(page);
    await expect(page.locator('.campus-toast')).toContainText('Mensaje recién llegado');
    await expect(bell(page).locator('.inbox-count')).toHaveText('3');
    await expect(page.locator('.campus-notices .inbox-title').first()).toContainText('Mensaje recién llegado');
    await page.reload();
    await expect(bell(page).locator('.inbox-count')).toHaveText('3');
    await comeBack(page);
    await page.waitForTimeout(300);
    await expect(page.locator('.campus-toast')).toHaveCount(0);
});

test('con la ventana abierta, una nueva aparece en la lista sin aviso emergente', async ({ page }) => {
    const server = await open(page, '', { notices: some() });
    await bell(page).click();
    await expect(panel(page).locator('.inbox-item')).toHaveCount(4);
    server.notices.push(notice(0, 'Otra más'));
    await comeBack(page);
    await expect(panel(page).locator('.inbox-title a').first()).toHaveText('Otra más');
    await expect(page.locator('.campus-toast')).toHaveCount(0);
});

test('otra pestaña de la misma cuenta se pone al día al leer', async ({ page, context }) => {
    const server = await open(page, '#notificaciones', { notices: some() });
    const second = await context.newPage();
    const other = await mockServer(second, { notices: server.notices });
    await second.goto('/campus.html#inicio');
    await expect(second.locator('#campus-bell .inbox-count')).toHaveText('2');
    await box(page).getByRole('button', { name: 'Marcar todas como leídas' }).click();
    await expect.poll(() => other.notices.every((entry) => entry.read)).toBe(true);
    await second.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(second.locator('#campus-bell .inbox-count')).toBeHidden();
});

test('sin conexión se explica y se puede reintentar; un cambio que no se guarda se deshace', async ({ page }) => {
    const server = await open(page, '#notificaciones', { notices: some(), status: { 'GET /api/me/notifications': 500 } });
    await expect(box(page).getByRole('alert')).toContainText('No pudimos cargar tus notificaciones');
    delete server.status['GET /api/me/notifications'];
    await box(page).getByRole('button', { name: 'Volver a intentarlo' }).click();
    await expect(box(page).locator('.inbox-item')).toHaveCount(4);
    server.offline = true;
    await row(box(page), 'Encuentro en vivo').getByRole('button', { name: /^Marcar como leída/ }).click();
    await expect(page.locator('.campus-toast')).toBeVisible();
    await expect(row(box(page), 'Encuentro en vivo')).toHaveAttribute('data-unread', 'true');
    await expect(bell(page).locator('.inbox-count')).toHaveText('2');
});

test('sin notificaciones se explica qué va a llegar', async ({ page }) => {
    await open(page, '#notificaciones');
    await expect(box(page)).toContainText('Todavía no tienes notificaciones');
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
    await chip(page, 'team').click();
    await expect(box(page).getByRole('link', { name: 'Abrir el chat' })).toHaveAttribute('href', '#chat');
});

test('un mensaje sin enlace se abre en la bandeja, y el texto de las personas no se interpreta', async ({ page }) => {
    const [text] = [notice(3, '<img src=x onerror=window.roto=1>', { link: 'https://otro-sitio.example/' })];
    await open(page, '', { notices: [text] });
    await bell(page).click();
    const link = panel(page).locator('.inbox-title a');
    await expect(link).toHaveText('<img src=x onerror=window.roto=1>');
    await expect(link).toHaveAttribute('href', `#notificaciones/${text.id}`);
    await link.click();
    await expect(box(page).locator('[data-target="true"]')).toHaveCount(1);
    await expect(box(page).locator('[data-target="true"] .inbox-title a')).toBeFocused();
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
    expect(await page.evaluate(() => window.roto)).toBeUndefined();
});

test('con el teclado: se abre, Escape la cierra y el foco vuelve a la campana', async ({ page }) => {
    await open(page, '', { notices: some() });
    await expect(bell(page).locator('.inbox-count')).toHaveText('2');
    await bell(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#inbox-title')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel(page).getByRole('button', { name: 'Marcar todas como leídas' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(bell(page)).toBeFocused();
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'false');
    // Tocar fuera también la cierra.
    await bell(page).click();
    await page.locator('#view-title').click();
    await expect(panel(page)).toBeHidden();
});

test('en el aula también está la campana', async ({ page }) => {
    await open(page, '#curso/campo/1', { notices: some() });
    const inside = page.locator('.aula-bar [data-inbox-toggle]');
    await expect(inside.locator('.inbox-count')).toHaveText('2');
    await inside.click();
    await expect(panel(page).locator('.inbox-item')).toHaveCount(4);
    const [top, bar] = [await panel(page).boundingBox(), await page.locator('.aula-bar').boundingBox()];
    expect(top.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
});

test.describe('en el celular', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('es una hoja desde abajo, la barra lleva a las secciones y «Menú» abre lo demás', async ({ page }) => {
        await open(page, '', { notices: some(), chatUnread: 3 });
        await bell(page).click();
        await expect(panel(page)).toBeVisible();
        expect(await page.evaluate(() => document.querySelector('#campus-inbox').matches(':modal'))).toBe(true);
        await expect.poll(async () => { const area = await panel(page).boundingBox(); return [area.x, Math.round(area.width), Math.round(area.y + area.height)]; }).toEqual([0, 390, 844]);
        await panel(page).getByRole('button', { name: 'Cerrar las notificaciones' }).click();
        await expect(bell(page)).toBeFocused();
        const bar = page.locator('#campus-tabbar');
        await expect(bar.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
        await bar.getByRole('link', { name: 'Cursos' }).click();
        await expect(page).toHaveURL(/#cursos$/);
        await expect(bar.getByRole('link', { name: 'Cursos' })).toHaveAttribute('aria-current', 'page');
        // El chat tiene su lugar en la barra, con los mensajes sin leer: por eso no hay un botón flotante encima de la página.
        await expect(bar.getByRole('link', { name: 'Chat' }).locator('.inbox-count')).toHaveText('3');
        await expect(page.locator('.chat-launcher')).toBeHidden();
        const more = bar.getByRole('button', { name: 'Menú' });
        await more.click();
        await expect(more).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#campus-nav a[data-view="chat"] .inbox-count')).toHaveText('3');
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        // La barra no tapa el final de la página.
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const [foot, area] = [await page.locator('.campus-help').boundingBox(), await bar.boundingBox()];
        expect(foot.y + foot.height).toBeLessThanOrEqual(area.y);
    });
});

test('en inglés', async ({ page }) => {
    await open(page, '#notificaciones', { notices: some() }, { 'solara-language': JSON.stringify(['en']) });
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName('Notifications, 2 unread');
    await expect(box(page).locator('.inbox-title a').first()).toHaveText('EN Encuentro en vivo');
    await expect(chip(page, 'team')).toContainText('From the team');
    await expect(box(page)).toContainText('Costa Rica time');
});

test('Inicio: «Lo nuevo» junta lo último sin repetirlo y se puede ocultar hasta que llegue algo', async ({ page }) => {
    const server = await open(page, '', { notices: [notice(1, 'Bienvenida de prueba', { kind: 'welcome' })] });
    const news = page.locator('.campus-notices');
    await expect(news).toContainText('Bienvenida de prueba');
    await expect(news).not.toContainText('Bienvenida al campus virtual');
    await news.getByRole('button', { name: /^Marcar como leída/ }).click();
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
    await page.locator('#notices-close').click();
    await expect(news).toHaveCount(0);
    server.notices.push(notice(0, 'Algo nuevo'));
    await comeBack(page);
    await expect(news).toContainText('Algo nuevo');
    await expect(news).not.toContainText('Bienvenida de prueba');
});

test('demostración: lo que el equipo le escribe a la cuenta del campus llega a su bandeja', async ({ page }) => {
    await store(page, { 'solara-demo-session': JSON.stringify({ account: 'demo' }) });
    await page.goto('/admin.html?demo=editor');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.evaluate(() => { location.hash = '#/notificaciones?nuevo=1'; });
    const form = page.locator('#adm-dialog form');
    await form.locator('.adm-choice', { hasText: 'Una persona' }).click();
    const email = (await form.locator('[data-when="user"] small').innerText()).match(/\S+@\S+\.\w+/)[0];
    await form.locator('[name="email"]').fill(email);
    await form.locator('[name="title_en"]').fill('Tu material ya está');
    await form.locator('[name="body_en"]').fill('Lo encuentras en tu curso.');
    await form.locator('[type="submit"]').click();
    await page.locator('dialog.ask[open] .is-primary').click();
    await expect(page.locator('.adm-notices tbody tr').first()).toContainText(email);
    await page.goto('/campus.html#notificaciones');
    await expect(row(box(page), 'Tu material ya está')).toBeVisible();
});

test('demostración: sale de lo que se hizo en este navegador y se recuerda qué se leyó y qué se borró', async ({ page }) => {
    await store(page, { 'solara-demo-session': JSON.stringify({ account: 'demo' }), ...progress('campo:0', 'campo:1') });
    await page.goto('/campus.html#notificaciones');
    await passExam(page);
    await page.reload();
    await expect(row(box(page), 'Bienvenida al campus virtual')).toBeVisible();
    await expect(row(box(page), 'Terminaste «Fundamentos de trabajo de campo»')).toBeVisible();
    await expect(box(page)).toContainText('En esta demostración');
    await box(page).getByRole('button', { name: 'Marcar todas como leídas' }).click();
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
    await row(box(page), 'Bienvenida al campus virtual').getByRole('button', { name: /^Borrar/ }).click();
    await page.reload();
    await expect(row(box(page), 'Terminaste «Fundamentos de trabajo de campo»')).toBeVisible();
    await expect(row(box(page), 'Bienvenida al campus virtual')).toHaveCount(0);
    await expect(bell(page).locator('.inbox-count')).toBeHidden();
});
