// Chat en el panel: conversación en vivo, borradores, avisos, respuestas guardadas, celular y teclado. Las primeras pruebas
// usan la demostración con el campus de verdad en otra pestaña (js/demo-chat.js). Las últimas, un servidor simulado (el mismo
// código de la demostración, en Node) para poder cortar la red y vencer la sesión.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'http://127.0.0.1', pathname: '/admin.html' };
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const soon = { timeout: 9000 }; // lo que llega con la pregunta de cada 3 segundos
const input = (page) => page.locator('#chat-text');
const row = (page, name) => page.locator('.chat-row', { hasText: name });
const bubble = (page, body) => page.locator('.chat-bubble', { hasText: body });

async function openPanel(page, hash = '#/chat', role = 'admin') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.evaluate((value) => { location.hash = value; }, hash);
    if (hash.startsWith('#/chat')) await expect(page.locator('.chat')).toBeVisible();
}
// El campus de demostración de este mismo navegador, con el chat abierto.
async function openCampus(context) {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.goto('/campus.html#chat');
    await expect(input(page)).toBeVisible();
    return page;
}
async function write(page, body) { await input(page).fill(body); await input(page).press('Enter'); }

test('en vivo con el campus: llega sola, se responde, «Escribiendo…», «Visto», cerrar y volver a abrir', { tag: '@esencial' }, async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openPanel(page);
    await expect(row(page, 'Ana Mora')).toContainText('sin leer');
    const campus = await openCampus(context);
    await write(campus, 'Hola desde el campus');
    await page.bringToFront();
    await expect(row(page, 'Estudiante de demostración')).toBeVisible(soon);
    await row(page, 'Estudiante de demostración').click();
    await expect(input(page)).toBeFocused();
    await expect(bubble(page, 'Hola desde el campus')).toBeVisible();
    await expect(page.locator('.chat-live')).toHaveText('En línea ahora');

    await input(page).pressSequentially('Hola, te');
    await expect(campus.locator('body')).toContainText(/escribiendo/i, soon);
    await input(page).fill('Hola, te leemos.');
    await input(page).press('Shift+Enter');
    await input(page).pressSequentially('¿Qué necesitas?');
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('');
    await expect(page.locator('.is-team .chat-bubble br')).toHaveCount(1);
    await expect(campus.locator('body')).toContainText('¿Qué necesitas?', soon);
    await expect(page.locator('.chat-mark')).toHaveText('Visto', soon);

    await page.locator('[data-chat="close"]').click();
    await expect(page.locator('#chat-notice')).toContainText('Conversación cerrada');
    await expect(page.locator('[data-chat="reopen"]')).toBeFocused();
    await write(campus, 'Una cosa más');
    await expect(bubble(page, 'Una cosa más')).toBeVisible(soon);
    await expect(page.locator('[data-chat="close"]')).toBeVisible();
    await expect(page.locator('#chat-says')).toHaveText('Estudiante: Una cosa más');
    expect(errors).toEqual([]);
});

test('el borrador de cada conversación se conserva al cambiar y al volver a cargar, sin preguntar nada', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, '#/chat?status=all');
    await row(page, 'Ana Mora').click();
    await input(page).fill('Para Ana, a medias');
    await row(page, 'Luis Vargas').click();
    await expect(input(page)).toHaveAttribute('aria-label', 'Escribe a Luis');
    await expect(input(page)).toHaveValue('');
    await input(page).fill('Para Luis');
    await page.goBack();
    await expect(input(page)).toHaveValue('Para Ana, a medias');
    await page.reload();
    await expect(input(page)).toHaveValue('Para Ana, a medias');
    await page.evaluate(() => { location.hash = '#/overview'; });
    await expect(page.locator('.chat')).toHaveCount(0);
    expect(answer.asked).toEqual([]);
    // Al cerrar la sesión no queda nada escrito en este navegador.
    await page.locator('#adm-logout').click();
    await expect(page.locator('#adm-gate')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('solara-panel-chat'))).toBeNull();
});

test('filtros, búsqueda y lista: la que se responde sigue a la vista hasta pasar a otra', async ({ page }) => {
    await openPanel(page);
    await expect(page.locator('.chat-row')).toHaveCount(1);
    await row(page, 'Ana Mora').click();
    await write(page, 'Donde quieras.');
    await expect(page.locator('.chat-filter[aria-current]')).toContainText('Sin responder 0');
    await expect(row(page, 'Ana Mora')).toContainText('Equipo: Donde quieras.');
    await page.locator('.chat-filter', { hasText: 'Cerradas' }).click();
    await expect(page.locator('.chat-row')).toHaveCount(1);
    await expect(row(page, 'Sofía Rojas')).toContainText('Cerrada');
    await expect(input(page)).toBeVisible(); // cambiar de filtro no cierra la conversación
    await page.locator('.chat-filter', { hasText: 'Todas' }).click();
    await expect(page.locator('.chat-row')).toHaveCount(3);
    await page.locator('#chat-search input').fill('luis');
    await expect(page.locator('.chat-row')).toHaveCount(1);
    await page.locator('#chat-search input').fill('nadie así');
    await expect(page.locator('.chat-list-empty')).toHaveText('Nadie coincide con «nadie así».');
    await page.evaluate(() => { location.hash = '#/chat/no-existe'; });
    await expect(page.locator('#chat-open')).toContainText('Esta conversación ya no existe');
});

test('fuera del chat: el número del menú, el título de la pestaña y un aviso con enlace', async ({ page, context }) => {
    await openPanel(page, '#/blog');
    await expect(page.locator('#adm-nav a[href="#/chat"] .adm-count')).toHaveText('1');
    await expect(page).toHaveTitle('(1) Blog | Administración Solara');
    await expect(page.locator('.adm-toast')).toHaveCount(0);
    const campus = await openCampus(context);
    await write(campus, 'Tengo una duda');
    await page.bringToFront();
    const toast = page.locator('.adm-toast', { hasText: 'Mensaje nuevo de Estudiante de demostración' });
    await expect(toast).toBeVisible(soon);
    await expect(page).toHaveTitle('(2) Blog | Administración Solara');
    await toast.locator('a').click();
    await expect(bubble(page, 'Tengo una duda')).toBeVisible();
    await expect(toast).toHaveCount(0);
});

test('«Disponible»: apagarlo se nota en el campus y se recuerda', async ({ page, context }) => {
    await openPanel(page);
    const available = page.getByRole('switch', { name: /Disponible/i });
    await expect(available).toHaveAttribute('aria-checked', 'true');
    const campus = await openCampus(context);
    await expect(campus.locator('.chat-state')).toContainText('En línea');
    await page.bringToFront();
    await available.click();
    await expect(available).toHaveAttribute('aria-checked', 'false');
    await expect(available).toContainText('No disponible');
    await expect(campus.locator('.chat-state')).toContainText('no hay nadie conectado', soon);
    await page.reload();
    await expect(available).toHaveAttribute('aria-checked', 'false');
});

test('respuestas guardadas: crear, buscar con el teclado, insertar con el nombre y borrar', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, '#/chat/demo-ch1');
    await input(page).fill('Antes. ');
    await page.locator('#chat-saved-open').click();
    await page.locator('#chat-saved-manage').click();
    await page.locator('#new-template').click();
    await page.locator('#adm-dialog [name="title"]').fill('Guía');
    await page.locator('#adm-dialog [name="body"]').fill('{nombre}, la guía está en la clase.');
    await page.locator('#adm-dialog [type="submit"]').click();
    await expect(page.locator('.chat-templates li')).toHaveCount(3);
    await page.locator('.chat-templates li', { hasText: 'Greeting' }).locator('[data-delete-template]').click();
    await expect(page.locator('.chat-templates li')).toHaveCount(2);
    expect(answer.asked).toEqual(['¿Borrar «Greeting»? Deja de estar para todo el equipo. Lo que ya se envió no cambia.']);
    await page.locator('#adm-dialog [data-close]').click();
    await page.locator('#chat-saved-open').click();
    await expect(page.locator('[data-template]').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#chat-saved')).toBeHidden();
    await expect(page.locator('#chat-saved-open')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.locator('[data-template]', { hasText: 'Guía' }).click();
    await expect(input(page)).toHaveValue('Antes. Ana, la guía está en la clase.');
    await expect(input(page)).toBeFocused();
});

test('colaborador: responde y atiende, sin correo, sin ficha y sin poder ver las ventas', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, '#/chat/demo-ch2', 'editor');
    await page.locator('#chat-details').click();
    await expect(page.locator('.chat-courses li')).toHaveCount(1);
    await expect(page.locator('#adm-main')).not.toContainText('@');
    await expect(page.getByText('Ver su ficha')).toHaveCount(0);
    await expect(page.locator('#chat-search input')).toHaveAttribute('placeholder', 'Buscar por nombre');
    await page.locator('[data-chat="take"]').click();
    await expect(page.locator('[data-chat="release"]')).toBeVisible();
    await expect(row(page, 'Luis Vargas')).toHaveCount(0); // «Sin responder» es el filtro de entrada
    await write(page, 'Aquí estamos.');
    await expect(bubble(page, 'Aquí estamos.')).toBeVisible();
});

for (const theme of ['dark', 'light']) test(`celular (${theme}): una cosa a la vez, sin desbordes y con la conversación a toda la pantalla`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.addInitScript((value) => localStorage.setItem('solara-theme', value), theme);
    await openPanel(page);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await wide()).toBeLessThanOrEqual(0);
    await expect(page.locator('.chat-open')).toBeHidden();
    await row(page, 'Ana Mora').tap();
    await expect(input(page)).toBeVisible();
    await expect(page.locator('.chat-side')).toBeHidden();
    await expect(page.locator('.adm-side')).toBeHidden();
    await expect(input(page)).not.toBeFocused(); // el teclado taparía la conversación
    expect(await wide()).toBeLessThanOrEqual(0);
    const send = await page.locator('#chat-send').boundingBox();
    expect(send.y + send.height).toBeLessThanOrEqual(740);
    expect(Math.min(send.width, send.height)).toBeGreaterThanOrEqual(44);
    await expect(page.locator('[data-chat="close"]')).toBeHidden();
    await page.locator('#chat-details').tap();
    await expect(page.locator('[data-chat="close"]')).toBeVisible();
    await page.getByRole('link', { name: 'Volver a las conversaciones' }).tap();
    await expect(row(page, 'Ana Mora')).toBeVisible();
    await context.close();
});

test('texto al 175 % en el celular: se puede leer, escribir y enviar', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await openPanel(page, '#/chat/demo-ch1');
    await page.evaluate(() => { document.documentElement.setAttribute('data-a11y-scale', ''); document.documentElement.style.setProperty('--a11y-scale', '1.75'); });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await input(page).fill('Se ve bien');
    await page.locator('#chat-send').tap();
    await expect(bubble(page, 'Se ve bien')).toBeInViewport();
    await context.close();
});

// ---------- Servidor simulado ----------

async function openServer(page, hash) {
    memory.clear();
    store.reset();
    startSession('admin');
    const server = { down: false, expired: false, refuse: '', sent: [] };
    await page.route('**/admin.html*', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
    });
    await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const reply = (status, json) => route.fulfill({ status, json });
        if (server.down) return route.abort();
        if (url.pathname === '/api/auth/login') { server.expired = false; return reply(200, { ok: true }); }
        if (server.expired || (server.expireOnSend && url.pathname.endsWith('/messages'))) { server.expired = true; server.expireOnSend = false; }
        if (server.expired) return reply(401, { error: { code: 'unauthorized', message: 'Inicia sesión para continuar.' } });
        const body = request.headers()['content-type'] === 'application/json' ? request.postDataJSON() : undefined;
        if (url.pathname.endsWith('/messages')) {
            server.sent.push(body);
            if (server.refuse) return reply(409, { error: { code: 'conflict', message: server.refuse } });
        }
        try { return await reply(200, await demoRequest(request.method(), url.pathname + url.search, body)); } catch (error) { return reply(error.status ?? 500, { error: { code: error.code, message: error.message, details: error.details } }); }
    });
    await page.goto(`/admin.html${hash}`);
    await expect(input(page)).toBeVisible();
    return server;
}
// Mensaje de un estudiante, como si llegara al servidor.
const arrives = (id, body) => { const chat = store.load().chats.find((item) => item.id === id); chat.messages.push({ id: Math.max(...store.load().chats.flatMap((item) => item.messages.map((message) => message.id))) + 1, fromTeam: false, author: 'Ana', body, context: null, at: new Date().toISOString(), clientId: crypto.randomUUID() }); };

test('sin conexión: lo dice, el mensaje se queda y «Reintentar» lo envía una sola vez', async ({ page }) => {
    const server = await openServer(page, '#/chat/demo-ch1');
    server.down = true;
    await write(page, 'No te pierdas');
    await expect(page.locator('.is-failed')).toContainText('No se envió. Revisa tu conexión.');
    await expect(page.locator('#chat-notice')).toContainText('Sin conexión', soon);
    // Volver a cargar tampoco lo pierde.
    server.down = false;
    await page.reload();
    await expect(page.locator('.is-failed')).toContainText('No te pierdas');
    await page.locator('[data-retry]').click();
    await expect(page.locator('.is-pending')).toHaveCount(0);
    await expect(bubble(page, 'No te pierdas')).toHaveCount(1);
    expect(store.load().chats.find((chat) => chat.id === 'demo-ch1').messages.filter((message) => message.body === 'No te pierdas')).toHaveLength(1);

    server.refuse = 'Esta cuenta está desactivada: la persona no vería tu respuesta.';
    await write(page, 'Otro');
    await expect(page.locator('.is-failed')).toContainText('Esta cuenta está desactivada');
    await page.locator('[data-discard]').click();
    await expect(page.locator('.is-failed')).toHaveCount(0);
    await expect(input(page)).toHaveValue('Otro');
});

test('leyendo lo de arriba: lo nuevo no mueve la página ni se marca como leído hasta bajar; lo anterior se carga al subir', async ({ page }) => {
    await openServer(page, '#/chat/demo-ch1');
    for (let time = 1; time <= 60; time += 1) arrives('demo-ch1', `Mensaje número ${time}`);
    store.load().chats[0].teamReadId = 10_000;
    await page.reload();
    await expect(bubble(page, 'Mensaje número 60')).toBeInViewport();
    await expect(page.locator('.chat-bubble')).toHaveCount(30);
    const log = page.locator('#chat-log');
    await log.evaluate((node) => { node.scrollTop = 40; });
    await expect.poll(() => page.locator('.chat-bubble').count()).toBeGreaterThanOrEqual(60);
    await expect(bubble(page, 'Mensaje número 31')).toBeInViewport(); // no se movió lo que se leía
    store.load().chats[0].teamReadId = store.load().chats[0].messages.at(-1).id;
    arrives('demo-ch1', 'Lo más nuevo');
    await expect(page.locator('#chat-jump')).toHaveText('1 mensaje nuevo', { timeout: 14_000 });
    await expect(bubble(page, 'Lo más nuevo')).not.toBeInViewport();
    expect((await demoRequest('GET', '/api/admin/chats/demo-ch1')).chat.unread).toBe(1);
    await page.locator('#chat-jump').click();
    await expect(bubble(page, 'Lo más nuevo')).toBeInViewport();
    await expect.poll(async () => (await demoRequest('GET', '/api/admin/chats/demo-ch1')).chat.unread).toBe(0);
});

test('la sesión vence al enviar: pide entrar y lo escrito sigue ahí', async ({ page }) => {
    const server = await openServer(page, '#/chat/demo-ch1');
    const signIn = async () => {
        await expect(page.locator('#adm-login')).toBeVisible(soon);
        await page.locator('#adm-login [name="email"]').fill('admin@ejemplo.test');
        await page.locator('#adm-login [name="password"]').fill('clave-de-prueba');
        await page.locator('#adm-login [type="submit"]').click();
    };
    server.expireOnSend = true;
    await write(page, 'A medio camino');
    await signIn();
    await expect(page.locator('.is-failed')).toContainText('A medio camino');
    await page.locator('[data-retry]').click();
    await expect(page.locator('.is-pending')).toHaveCount(0);
    await expect(bubble(page, 'A medio camino')).toHaveCount(1);
    // También si vence mientras se escribe.
    server.expired = true;
    await input(page).fill('Sin terminar');
    await signIn();
    await expect(input(page)).toHaveValue('Sin terminar');
});
