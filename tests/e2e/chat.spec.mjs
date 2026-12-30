// Chat del campus con el equipo: la ventana del botón «Chat» y la sección #chat. Casi todo usa el backend.js real con un
// servidor simulado que contesta como server/src/services/ChatService.js; lo que dice «demostración» corre sin servidor.
import { test, expect } from '@playwright/test';
import { mockServer, owned, student } from './micampus-server.mjs';

const at = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const team = (id, body, extra = {}) => ({ id, fromTeam: true, body, context: null, at: at(30 - id), ...extra });
const mine = (id, body, extra = {}) => ({ id, fromTeam: false, body, context: null, at: at(30 - id), clientId: `cliente-${id}`, ...extra });

// Conversación del servidor. La prueba cambia `chat` (llega una respuesta, el equipo escribe…) y mira `chat.syncs` y `chat.sent`.
async function openCampus(page, hash = '', options = {}) {
    const chat = { messages: [], status: 'open', online: false, teamReadId: 0, studentReadId: 0, typing: false, fail: 0, refuse: null, syncs: [], sent: [], ...options };
    chat.unread = () => chat.messages.filter((message) => message.fromTeam && message.id > chat.studentReadId).length;
    const context = (code) => { const [type, id, lesson] = code.split(':'); return { type, id, title: 'Fundamentos de trabajo de campo', lesson: Number(lesson) || null }; };
    const server = await mockServer(page, {
        user: { ...student, ...options.user }, enrollments: [owned('campo')],
        routes: {
            'GET /api/me': (_, state) => ({ user: state.user, enrollments: state.enrollments, purchases: [], state: state.state, unavailable: [], archivedCourses: { courses: [], englishCourses: {} }, rewards: state.rewards, chat: { unread: chat.unread() }, ...(options.organizations ? { organizations: options.organizations } : {}) }),
            'GET /api/me/chat': () => (chat.staff ? { staff: true } : { chat: chat.messages.length ? { status: chat.status } : null, messages: chat.messages.slice(-30), more: chat.messages.length > 30, online: chat.online, teamReadId: chat.teamReadId, unread: chat.unread(), ...(chat.advisor ? { advisor: chat.advisor } : {}) }),
            'POST /api/me/chat/messages': (body) => {
                chat.sent.push(body);
                if (chat.fail) { chat.fail -= 1; return { status: 500, json: { error: { code: 'error', message: 'El servidor no pudo.' } } }; }
                if (chat.refuse && body.context === chat.refuse) return { status: 400, json: { error: { code: 'invalid', message: 'No encontramos ese tema.', details: { field: 'context' } } } };
                let message = chat.messages.find((item) => item.clientId === body.clientId);
                if (!message) chat.messages.push(message = { id: (chat.messages.at(-1)?.id ?? 0) + 1, fromTeam: false, body: body.body, context: body.context && context(body.context), at: new Date().toISOString(), clientId: body.clientId });
                chat.status = 'open';
                return { status: 201, json: { message, online: chat.online } };
            },
            'POST /api/me/chat/sync': (body) => {
                chat.syncs.push(body);
                const messages = chat.messages.filter((message) => message.id > body.after);
                if (body.read) chat.studentReadId = messages.at(-1)?.id ?? Math.max(body.after, chat.studentReadId);
                return { status: 200, json: { messages, teamReadId: chat.teamReadId, teamTyping: chat.typing, online: chat.online, status: chat.status, unread: chat.unread() } };
            }
        }
    });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return { chat, server };
}
const openDemo = async (page, hash = '') => {
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
};
// En el aula el botón está en la barra de la clase; en lo demás, flotando. En un celular no flota: la sección se abre en la barra de abajo.
const launcher = (page) => page.locator(':is(.chat-launcher, [data-chat-toggle]):visible');
const panel = (page) => page.locator('#chat-panel');
const text = (page) => page.locator('#chat-text');
const items = (page) => page.locator('.chat-item');
const soon = { timeout: 9000 }; // lo que llega con la pregunta de cada 3 segundos

// ── Escribir ───────────────────────────────────────────────────────────────────────────────

test('chat: se escribe, sale enseguida y pasa de «Enviado» a «Visto»', { tag: '@esencial' }, async ({ page }) => {
    const { chat } = await openCampus(page);
    await expect(launcher(page)).toHaveText('Chat');
    await expect(page.locator('.help-bubble')).toBeHidden();
    await launcher(page).click();
    await expect(text(page)).toBeFocused();
    await expect(page.locator('.chat-state')).toHaveText('Ahora no hay nadie conectado. Deja tu mensaje: te respondemos aquí y te llegará una notificación.');
    await expect(page.locator('.chat-empty')).toContainText('Buscamos responder en dos días hábiles');
    await expect(page.locator('.chat-send')).toBeDisabled();
    await text(page).fill('¿Cuándo abre la clase 3?');
    await text(page).press('Shift+Enter');
    await expect(text(page)).toHaveValue('¿Cuándo abre la clase 3?\n');
    expect(chat.sent).toHaveLength(0);
    await text(page).press('Enter');
    await expect(text(page)).toHaveValue('');
    await expect(text(page)).toBeFocused();
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).locator('.chat-meta')).toContainText('Enviado');
    await expect(page.locator('.chat-empty')).toHaveCount(0);
    expect(chat.sent[0]).toMatchObject({ body: '¿Cuándo abre la clase 3?', context: null });
    expect(chat.sent[0].clientId).toMatch(/^[\w-]{8,64}$/);
    chat.teamReadId = 1;
    await expect(items(page).locator('.chat-meta')).toContainText('Visto', soon);
    await expect(items(page)).toHaveCount(1);
});

test('chat: si no se pudo enviar, se dice y se puede reintentar sin repetir el mensaje', { tag: '@esencial' }, async ({ page }) => {
    const { chat } = await openCampus(page, '', { fail: 1 });
    await launcher(page).click();
    await text(page).fill('Mensaje con mala señal');
    await text(page).press('Enter');
    await expect(items(page)).toContainText('No se envió');
    await expect(items(page)).toContainText('El servidor no pudo.');
    // Queda guardado aunque se vuelva a cargar la página.
    await page.reload();
    await launcher(page).click();
    await expect(items(page)).toContainText('No se envió');
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(items(page).locator('.chat-meta')).toContainText('Enviado');
    await expect(items(page)).toHaveCount(1);
    expect(chat.sent.map((entry) => entry.clientId)).toEqual([chat.sent[0].clientId, chat.sent[0].clientId]);
});

test('chat: el texto de cada quien se muestra tal cual y solo los enlaces https se pueden tocar', async ({ page }) => {
    await openCampus(page, '', { messages: [team(1, 'Mira <img src=x onerror=alert(1)> https://solarafieldschool.com/campus.html#courses, javascript:alert(1) y https://solara@malo.com/x'), mine(2, 'Gracias')] });
    await launcher(page).click();
    const bubble = items(page).first().locator('.chat-bubble');
    await expect(bubble).toContainText('<img src=x onerror=alert(1)>');
    await expect(bubble.locator('img')).toHaveCount(0);
    await expect(bubble.locator('a')).toHaveCount(1);
    await expect(bubble.locator('a')).toHaveAttribute('href', 'https://solarafieldschool.com/campus.html#courses');
    await expect(bubble.locator('a')).toHaveAttribute('rel', /noopener/);
});

test('chat: avisa cerca de 2000 letras y no deja enviar si se pasa', async ({ page }) => {
    const { chat } = await openCampus(page);
    await launcher(page).click();
    await text(page).fill('a'.repeat(1500));
    await expect(page.locator('#chat-count')).toBeEmpty();
    await text(page).fill('a'.repeat(1900));
    await expect(page.locator('#chat-count')).toHaveText('1900/2000');
    await text(page).fill('a'.repeat(2003));
    await expect(page.locator('#chat-count')).toHaveText('Te pasaste por 3 letras');
    await expect(page.locator('.chat-send')).toBeDisabled();
    await text(page).press('Enter');
    expect(chat.sent).toHaveLength(0);
    // El cuadro crece con lo escrito, con un tope.
    expect((await text(page).boundingBox()).height).toBeLessThanOrEqual(145);
});

test('chat: lo escrito no se pierde al cerrar, cambiar de sección, pasar a la sección grande ni volver a cargar', async ({ page }) => {
    await openCampus(page);
    await launcher(page).click();
    await text(page).fill('A medio escribir');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await page.locator('#campus-nav a[data-view="pagos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Pagos y facturación');
    await launcher(page).click();
    await expect(text(page)).toHaveValue('A medio escribir');
    await page.getByRole('link', { name: 'Abrir en grande' }).click();
    await expect(page.locator('#chat-slot #chat-text')).toHaveValue('A medio escribir');
    await expect(text(page)).toBeFocused();
    await page.reload();
    await expect(page.locator('#chat-slot #chat-text')).toHaveValue('A medio escribir');
});

test('chat: al cerrar sesión, aquí o en otra pestaña, lo escrito sin enviar no queda en el navegador', async ({ page }) => {
    const draft = () => page.evaluate(() => sessionStorage.getItem('solara-chat-draft'));
    const write = async () => {
        await launcher(page).click();
        await text(page).fill('Borrador privado');
        expect(await draft()).toContain('Borrador privado');
        await page.keyboard.press('Escape');
    };
    const { server } = await openCampus(page);
    await write();
    // Como si se cerrara la sesión en otra pestaña: esta se vuelve a cargar, ya sin cuenta.
    server.user = null;
    await page.evaluate(() => { localStorage.removeItem('solara-account'); dispatchEvent(new StorageEvent('storage', { key: 'solara-account' })); });
    await page.waitForURL(/login\.html/);
    expect(await draft()).toBeNull();

    server.user = { ...student };
    await page.goto('/campus.html');
    await write();
    await page.locator('#campus-logout').click();
    await page.waitForURL(/login\.html$/);
    expect(await draft()).toBeNull();
});

// ── Recibir ────────────────────────────────────────────────────────────────────────────────

test('chat: la respuesta llega sola, con «escribiendo…» y el estado de verdad', { tag: '@esencial' }, async ({ page }) => {
    const { chat } = await openCampus(page, '', { messages: [mine(1, 'Hola')] });
    await launcher(page).click();
    await expect(page.locator('.chat-log')).toHaveAttribute('role', 'log');
    await expect(page.locator('.chat-log')).toHaveAttribute('aria-live', 'polite');
    chat.online = true;
    chat.typing = true;
    await expect(page.locator('.chat-state')).toHaveText('En línea ahora', soon);
    await expect(page.locator('.chat-typing')).toHaveText('El equipo está escribiendo…');
    chat.typing = false;
    chat.messages.push(team(2, '¡Hola, Ana! ¿En qué te ayudo?', { at: at(0) }));
    await expect(items(page).last()).toContainText('¡Hola, Ana! ¿En qué te ayudo?', soon);
    await expect(items(page).last()).toContainText('Jose Ángel Zamora');
    await expect(page.locator('.chat-typing')).toBeEmpty();
    await expect.poll(() => chat.studentReadId, soon).toBe(2);
    await expect(launcher(page).locator('.chat-badge')).toBeHidden();
});

test('chat: con la ventana cerrada, el botón cuenta lo que falta por leer y un aviso deja abrirla', async ({ page }) => {
    const { chat } = await openCampus(page, '', { messages: [team(1, 'Primera respuesta'), team(2, 'Segunda respuesta')] });
    await expect(launcher(page).locator('.chat-badge')).toHaveText('2');
    await expect(launcher(page)).toHaveAccessibleName('Chat con el equipo, 2 mensajes sin leer');
    await expect(page.locator('.campus-toast')).toHaveCount(0); // lo de antes no se avisa al entrar
    chat.messages.push(team(3, 'Tercera respuesta'));
    await page.evaluate(() => import('./js/backend.js').then((module) => module.refreshAccount()));
    const toast = page.locator('.campus-toast');
    await expect(toast).toContainText('El equipo te respondió');
    expect(chat.syncs).toHaveLength(0); // cerrado no se pregunta
    await toast.getByRole('button', { name: 'Abrir el chat' }).click();
    await expect(panel(page)).toBeVisible();
    await expect(items(page)).toHaveCount(3);
    await expect(launcher(page).locator('.chat-badge')).toBeHidden(soon);
    await expect(launcher(page)).toHaveAccessibleName('Cerrar el chat');
});

test('chat: quien lee más arriba no se mueve; se le avisa y puede saltar a lo nuevo', async ({ page }) => {
    const { chat } = await openCampus(page, '#chat', { messages: Array.from({ length: 30 }, (_, index) => (index % 2 ? team(index + 1, `Respuesta ${index + 1}`) : mine(index + 1, `Pregunta ${index + 1}`))), studentReadId: 30 });
    const log = page.locator('.chat-log');
    await expect(items(page)).toHaveCount(30);
    await expect.poll(() => log.evaluate((node) => node.scrollHeight - node.scrollTop - node.clientHeight)).toBeLessThan(3);
    await log.evaluate((node) => { node.scrollTop = 200; });
    chat.messages.push(team(31, 'Nueva uno'), team(32, 'Nueva dos'));
    const jump = page.locator('.chat-jump');
    await expect(jump).toHaveText('2 mensajes nuevos', soon);
    expect(await log.evaluate((node) => node.scrollTop)).toBe(200);
    expect(chat.studentReadId).toBe(30); // todavía no los vio
    await jump.click();
    await expect(jump).toBeHidden();
    // Al crecer el cuadro de texto, el último mensaje sigue a la vista.
    const away = () => log.evaluate((node) => node.scrollHeight - node.scrollTop - node.clientHeight);
    await text(page).fill('uno\ndos\ntres\ncuatro');
    await expect.poll(away).toBeLessThan(3);
    // Tampoco se corre con cada tecla ni cuando llega algo mientras se escribe.
    await text(page).pressSequentially(' y otra cosa más', { delay: 20 });
    await page.waitForTimeout(200);
    expect(await away()).toBeLessThan(3);
    chat.messages.push(team(33, 'Nueva tres'));
    await expect(items(page)).toHaveCount(33, soon);
    await expect.poll(away).toBeLessThan(3);
    await expect.poll(() => chat.studentReadId, soon).toBe(33);
});

test('chat: los mensajes de antes se piden al subir y la lectura queda donde estaba', async ({ page }) => {
    const all = Array.from({ length: 45 }, (_, index) => mine(index + 1, `Mensaje número ${index + 1}`));
    await openCampus(page, '#chat', { messages: all });
    await page.route('**/api/me/chat?before=*', (route) => {
        expect(new URL(route.request().url()).searchParams.get('before')).toBe('16');
        return route.fulfill({ json: { chat: { status: 'open' }, messages: all.slice(0, 15), more: false, online: false, teamReadId: 0, unread: 0 } });
    });
    await expect(items(page)).toHaveCount(30);
    const log = page.locator('.chat-log');
    await log.evaluate((node) => { node.scrollTop = 0; });
    await expect(items(page)).toHaveCount(45);
    await expect(items(page).first()).toContainText('Mensaje número 1');
    await expect(page.locator('.chat-older')).toBeHidden();
    // El que se estaba leyendo sigue a la vista.
    const [seen, box] = [await items(page).nth(15).boundingBox(), await log.boundingBox()];
    expect(seen.y).toBeGreaterThan(box.y - 5);
    expect(seen.y).toBeLessThan(box.y + 160);
});

test('chat: no se pregunta con la conversación cerrada ni con la pestaña oculta', async ({ page }) => {
    const { chat } = await openCampus(page);
    await launcher(page).click();
    await expect.poll(() => chat.syncs.length, soon).toBeGreaterThan(1);
    const stop = async () => { await page.waitForTimeout(300); const before = chat.syncs.length; await page.waitForTimeout(3600); expect(chat.syncs.length).toBe(before); };
    await page.keyboard.press('Escape');
    await stop();
    await launcher(page).click();
    await expect.poll(() => chat.syncs.length).toBeGreaterThan(2);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await stop();
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    const before = chat.syncs.length;
    await expect.poll(() => chat.syncs.length).toBeGreaterThan(before - 1);
});

test('chat: si no se puede cargar, se dice y se vuelve a intentar', async ({ page }) => {
    const { server } = await openCampus(page);
    server.status['GET /api/me/chat'] = 500;
    await launcher(page).click();
    await expect(page.locator('.chat-empty')).toContainText('No pudimos cargar la conversación');
    server.status = {};
    await page.getByRole('button', { name: 'Volver a intentarlo' }).click();
    await expect(page.locator('.chat-empty')).toContainText('Escríbele al equipo de Solara');
});

test('chat: una conversación cerrada se dice y escribir la vuelve a abrir', async ({ page }) => {
    await openCampus(page, '#chat', { messages: [mine(1, 'Hola'), team(2, 'Listo')], status: 'closed', studentReadId: 2 });
    await expect(page.locator('.chat-closed')).toContainText('El equipo cerró esta conversación');
    await text(page).fill('Otra pregunta');
    await text(page).press('Enter');
    await expect(page.locator('.chat-closed')).toHaveCount(0);
    await expect(items(page)).toHaveCount(3);
});

// ── De qué se pregunta ─────────────────────────────────────────────────────────────────────

test('chat: desde una clase lleva el tema, no detiene el video y sus teclas no mueven el reproductor', async ({ page }) => {
    const { chat } = await openCampus(page, '#course/campo/2');
    const video = page.locator('#ws-player');
    await video.evaluate((node) => { node.muted = true; node.loop = true; return node.play(); });
    await launcher(page).click();
    const chip = page.locator('.chat-chip');
    await expect(chip).toContainText('Sobre: Fundamentos de trabajo de campo · Clase 2');
    await page.locator('.chat-log').focus();
    await page.keyboard.press('m');
    await page.keyboard.press('k');
    await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'false');
    expect(await video.evaluate((node) => node.paused)).toBe(false);
    await text(page).fill('¿Dónde está la guía?');
    await text(page).press('Enter');
    await expect(items(page)).toContainText('Sobre: Fundamentos de trabajo de campo · Clase 2');
    await expect(items(page).locator('.chat-about a')).toHaveAttribute('href', '#course/campo/2');
    expect(chat.sent[0].context).toBe('lesson:campo:2');
    await expect(chip).toBeHidden();
    // Ya se dijo de qué se habla: al volver a abrir no se repite.
    await page.keyboard.press('Escape');
    await launcher(page).click();
    await expect(chip).toBeHidden();
});

test('chat: el tema se puede quitar, y los enlaces de curso, clase y pedido lo traen puesto', async ({ page }) => {
    const { chat } = await openCampus(page, '#catalog/campo');
    await launcher(page).click();
    const chip = page.locator('.chat-chip');
    await expect(chip).toContainText('Sobre: Fundamentos de trabajo de campo');
    await page.getByRole('button', { name: 'Quitar el tema' }).click();
    await expect(chip).toBeHidden();
    await expect(text(page)).toBeFocused();
    for (const [hash, label] of [['#chat/lesson/campo/2', 'Sobre: Fundamentos de trabajo de campo · Clase 2'], ['#chat/course/campo', 'Sobre: Fundamentos de trabajo de campo'], ['#chat/order/SOL-20261222-K7M2QX', 'Sobre: Pedido SOL-20261222-K7M2QX']]) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#chat-slot .chat-chip')).toHaveText(label);
        await expect(text(page)).toBeFocused();
    }
    await text(page).fill('¿Me llega la factura?');
    await text(page).press('Enter');
    await expect(items(page)).toHaveCount(1);
    expect(chat.sent.at(-1).context).toBe('order:SOL-20261222-K7M2QX');
    await page.goto('/campus.html#chat/course/no-existe');
    await expect(chip).toBeHidden();
});

test('chat: si el tema ya no existe, la pregunta se envía sin él', async ({ page }) => {
    const { chat } = await openCampus(page, '#chat/lesson/campo/2', { refuse: 'lesson:campo:2' });
    await text(page).fill('Tengo una duda');
    await text(page).press('Enter');
    await expect(items(page).locator('.chat-meta')).toContainText('Enviado');
    await expect(items(page).locator('.chat-about')).toHaveCount(0);
    expect(chat.sent.map((entry) => entry.context)).toEqual(['lesson:campo:2', null]);
});

test('chat: los temas rápidos ponen el comienzo del mensaje y no envían nada', async ({ page }) => {
    const { chat } = await openCampus(page);
    await launcher(page).click();
    const topics = panel(page).locator('.chat-topics button');
    await expect(topics).toHaveText(['Mi curso o una clase', 'Pagos y facturas', 'Mi certificado', 'Mi cuenta', 'Otra cosa']);
    await topics.nth(2).click();
    await expect(text(page)).toHaveValue('Tengo una pregunta sobre mi certificado: ');
    await expect(text(page)).toBeFocused();
    await page.keyboard.type('¿sale con mi segundo apellido?');
    await topics.nth(1).click();
    await expect(text(page)).toHaveValue('Tengo una pregunta sobre un pago o una factura: ¿sale con mi segundo apellido?');
    expect(chat.sent).toHaveLength(0);
});

// ── Ventana, sección y teclado ─────────────────────────────────────────────────────────────

test('chat: la ventana no tapa la barra de arriba, Escape devuelve el foco y se puede seguir usando la página', async ({ page }) => {
    await openCampus(page);
    await launcher(page).focus();
    await page.keyboard.press('Enter');
    await expect(text(page)).toBeFocused();
    await expect(launcher(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toHaveAttribute('role', 'dialog');
    await expect(panel(page)).toHaveAccessibleName(/^Jose Ángel Zamora/);
    const [window, bar, button] = [await panel(page).boundingBox(), await page.locator('.campus-top').boundingBox(), await launcher(page).boundingBox()];
    expect(window.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(window.y + window.height).toBeLessThanOrEqual(button.y);
    // No es una trampa: se puede salir con el tabulador y la página sigue ahí.
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mis cursos');
    await expect(panel(page)).toBeVisible();
    await text(page).focus();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
});

test('chat: la sección #chat muestra la conversación en grande, con qué esperar, y sin la ventana encima', async ({ page }) => {
    await openCampus(page, '#chat');
    await expect(page.locator('#view-title')).toHaveText('Chat con el equipo');
    await expect(page.locator('#chat-slot #chat-text')).toBeVisible();
    await expect(launcher(page)).toBeHidden();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('.chat-side #call-card')).toContainText('Agenda una llamada'); // la tarjeta, en tests/e2e/llamadas.spec.mjs
    await expect(page.locator('.chat-side')).not.toContainText('Preguntas rápidas'); // ahora van dentro del cuadro de texto
    await expect(page.locator('[data-chat-topic]:visible')).toHaveCount(5); // en la conversación vacía
    await expect(page.locator('.chat-side')).toContainText('Buscamos responder en dos días hábiles');
    await expect(page.locator('.chat-side a')).toHaveCount(0); // el enlace al panel es solo de la demostración
    await page.locator('.chat-empty [data-chat-topic="pagos"]').click();
    await expect(text(page)).toHaveValue('Tengo una pregunta sobre un pago o una factura: ');
    // El formulario de siempre sigue a un toque, y al cerrarlo el foco vuelve.
    await page.getByRole('button', { name: 'Usa el formulario' }).click();
    await expect(page.locator('.help-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Usa el formulario' })).toBeFocused();
});

test('chat: «Enviar un comentario o una queja» abre el formulario de siempre en lugar de la ventana', async ({ page }) => {
    await openCampus(page);
    await launcher(page).click();
    await page.getByRole('button', { name: 'Enviar un comentario o una queja' }).click();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('.help-panel')).toBeVisible();
    expect((await page.locator('.help-panel').boundingBox()).height).toBeGreaterThan(400);
    await expect(launcher(page)).toBeHidden();
    await expect(page.locator('.help-panel .feedback-kind input:checked')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeFocused();
});

test('chat en un celular: en la barra de abajo está la sección, con el número de lo que falta leer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCampus(page, '#courses', { messages: [team(1, 'Hola'), team(2, '¿Cómo vas?')] });
    await expect(launcher(page)).toHaveCount(0);
    const tab = page.locator('#campus-tab-chat');
    await expect(tab).toContainText('2');
    await tab.click();
    await expect(page).toHaveURL(/#chat$/);
    await expect(items(page)).toHaveCount(2);
    await expect(text(page)).toBeInViewport({ ratio: 1 });
    await expect(panel(page)).toBeHidden();
    await expect(tab).not.toContainText('2');
});

test('chat en un celular, dentro de una clase: ocupa la pantalla, lo de atrás queda fuera y se cierra al ir a otra clase', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { chat } = await openCampus(page, '#course/campo/2', { messages: [mine(1, 'Hola', { context: { type: 'lesson', id: 'campo', title: 'Fundamentos', lesson: 1 } })] });
    await expect(launcher(page)).toHaveAccessibleName('Chat con el equipo');
    await launcher(page).click();
    await expect.poll(() => panel(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await expect(panel(page)).toHaveAttribute('aria-modal', 'true');
    expect(await page.evaluate(() => document.querySelector('.campus-shell').inert)).toBe(true);
    await expect(text(page)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await text(page).fill('Desde el celular');
    await page.locator('.chat-send').click();
    await expect(items(page)).toHaveCount(2);
    expect(chat.sent).toHaveLength(1);
    await items(page).first().locator('.chat-about a').click();
    await expect(panel(page)).toBeHidden();
    await expect(page).toHaveURL(/#course\/campo\/1$/);
    await expect(page.locator('.workspace.aula')).toBeVisible();
    expect(await page.evaluate(() => document.querySelector('.campus-shell').inert)).toBe(false);
    await launcher(page).click();
    await panel(page).getByRole('button', { name: 'Cerrar el chat' }).first().click();
    await expect(launcher(page)).toBeFocused();
});

test('chat en un celular con la letra al 175 %: nada se sale y se puede escribir', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
    await openCampus(page, '#chat', { messages: [team(1, 'https://solarafieldschool.com/una/direccion/muy/larga/que/no/cabe/en/una/linea.html')] });
    await expect(text(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.locator('.chat-log').evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    await page.goto('/campus.html#course/campo/1');
    await launcher(page).click();
    // La ventana sube desde abajo: se mide cuando ya llegó.
    await panel(page).evaluate((node) => Promise.all(node.getAnimations().map((motion) => motion.finished)));
    const box = await page.locator('.chat-send').boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
});

test('chat: una cuenta del equipo va al panel y sin sesión no hay chat', { tag: '@esencial' }, async ({ page, browser, baseURL }) => {
    await openCampus(page, '', { staff: true });
    await launcher(page).click();
    await expect(page.locator('.chat-empty')).toContainText('Eres del equipo: responde desde el panel');
    await expect(page.locator('.chat-empty a')).toHaveAttribute('href', './admin.html#/chat');
    await expect(text(page)).toBeHidden();
    const other = await (await browser.newContext()).newPage();
    await mockServer(other, { user: null });
    await other.addInitScript(() => new MutationObserver(() => { if (document.querySelector('.chat-launcher')) sessionStorage.setItem('hubo-chat', '1'); }).observe(document, { childList: true, subtree: true }));
    await other.goto(`${baseURL}/campus.html`, { waitUntil: 'commit' });
    await other.waitForURL(/login\.html/);
    expect(await other.evaluate(() => sessionStorage.getItem('hubo-chat'))).toBeNull();
    await other.context().close();
});

test('chat en inglés: textos y tema', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    await openCampus(page, '#course/campo/1', { user: { language: 'en' } });
    await launcher(page).click();
    await expect(page.locator('.chat-state')).toHaveText('Nobody is online right now. Leave your message: we’ll reply here and you’ll get a notification.');
    await expect(page.locator('.chat-chip')).toContainText('About: Fieldwork fundamentals · Lesson 1');
    await expect(text(page)).toHaveAttribute('placeholder', 'Write your message…');
    await expect(panel(page)).not.toContainText(/Enviar|Escribe|clase/i);
});

test('chat: los textos se leen en los cuatro modos de color', async ({ page }) => {
    await openCampus(page, '', { messages: [mine(1, 'Hola https://solarafieldschool.com', { context: { type: 'order', id: 'SOL-1', title: 'SOL-1', lesson: null } }), team(2, 'Hola https://solarafieldschool.com'), team(3, 'Sin leer')], fail: 1 });
    await launcher(page).click();
    await text(page).fill('No va a salir');
    await text(page).press('Enter');
    await expect(items(page).last()).toContainText('No se envió');
    await page.locator('[data-chat="text"]').fill('Escribiendo');
    for (const theme of ['dark', 'light', 'black', 'brown']) {
        await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, theme);
        await page.waitForTimeout(500); // los colores cambian con una transición
        const low = await page.evaluate(() => {
            const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
            const over = (color, base) => { canvas.fillStyle = `rgb(${base})`; canvas.fillRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3); };
            const light = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
            const paper = (node) => { const chain = []; for (let up = node; up; up = up.parentElement) chain.unshift(getComputedStyle(up).backgroundColor); return chain.reduce((base, color) => over(color, base), [255, 255, 255]); };
            return ['.chat-who h2', '.chat-state', '.is-team .chat-bubble', '.is-mine .chat-bubble', '.is-team .chat-bubble a', '.is-mine .chat-about', '.chat-meta', '.is-failed .chat-bubble', '.chat-failed', '[data-chat-retry]', '.chat-name', '.chat-day', '.chat-hint', '.chat-link', '#chat-text', '.chat-send', '.chat-launcher'].map((selector) => {
                const node = document.querySelector(selector);
                const base = paper(node);
                const [high, below] = [light(over(getComputedStyle(node).color, base)), light(base)].sort((a, b) => b - a);
                return [selector, Number(((high + 0.05) / (below + 0.05)).toFixed(2))];
            }).filter(([, ratio]) => ratio < 4.5);
        });
        expect(low, theme).toEqual([]);
    }
});

// ── Demostración ───────────────────────────────────────────────────────────────────────────

test('demostración: dice que los mensajes no salen del navegador y se ven en vivo con la otra pestaña', async ({ page, context }) => {
    await openDemo(page);
    await launcher(page).click();
    await expect(page.locator('.chat-strip')).toContainText('los mensajes se quedan en este navegador');
    await expect(page.locator('.chat-state')).toHaveText('Ahora no hay nadie conectado.');
    await text(page).fill('Hola desde la demostración');
    await text(page).press('Enter');
    await expect(items(page).locator('.chat-meta')).toContainText('Enviado');
    // La otra pestaña hace lo que hace el panel de demostración, con las mismas funciones de demo-chat.js.
    const other = await context.newPage();
    await other.goto('/legal.html');
    const panelDoes = (code) => other.evaluate(`import('./js/demo-chat.js').then((demo) => { ${code} })`);
    expect(await other.evaluate(() => import('./js/demo-chat.js').then((demo) => demo.readDemoChat().messages.map((message) => [message.fromTeam, message.body, message.author])))).toEqual([[false, 'Hola desde la demostración', null]]);
    await panelDoes("demo.changeDemoChat((chat) => { chat.teamSeenAt = new Date().toISOString(); chat.teamReadId = 1; chat.teamTypingAt = new Date().toISOString(); })");
    await expect(page.locator('.chat-state')).toHaveText('En línea ahora');
    await expect(items(page).locator('.chat-meta')).toContainText('Visto');
    await expect(page.locator('.chat-typing')).toHaveText('El equipo está escribiendo…');
    await panelDoes("demo.addDemoMessage({ fromTeam: true, author: 'Colaborador', body: 'Te leo', clientId: 'panel-0001' })");
    await expect(items(page).last()).toContainText('Te leo');
    await expect(page.locator('.chat-list')).not.toContainText('Colaborador');
    // Con la ventana cerrada, llega el aviso y el número.
    await page.keyboard.press('Escape');
    await panelDoes("demo.addDemoMessage({ fromTeam: true, author: 'Colaborador', body: 'Otra respuesta', clientId: 'panel-0002' })");
    await expect(launcher(page).locator('.chat-badge')).toHaveText('1');
    // Espera su turno detrás del aviso de créditos: no salen dos a la vez.
    await expect(page.locator('.campus-toast', { hasText: 'El equipo te respondió' })).toBeVisible({ timeout: 15_000 });
});

// ── Organizaciones: asesores por turnos ────────────────────────────────────────────────────

test('asesores: quien dirige ve a quien le toca y nunca que no hay nadie; en su campus personal, el chat de siempre', { tag: '@esencial' }, async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' }));
        if (!localStorage.getItem('solara-campus-space')) localStorage.setItem('solara-campus-space', 'demo-direccion');
        // Lleva siete sesiones y la última fue hace una hora: esta es la octava.
        if (!localStorage.getItem('solara-demo-chat')) localStorage.setItem('solara-demo-chat', JSON.stringify({ visits: 7, visitedAt: new Date(Date.now() - 36e5).toISOString(), advisor: 'jose', messages: [{ id: 1, fromTeam: true, advisor: 'jose', author: 'Equipo', body: 'Hola', context: null, at: new Date(Date.now() - 36e5).toISOString(), clientId: 'cliente-uno' }] }));
    });
    await page.goto('/campus.html#chat');
    await expect(page.locator('#chat-title')).toHaveText('Carlos Rebolledo');
    await expect(page.locator('.chat-state')).toHaveText('Siempre hay un asesor para tu organización.');
    await expect(page.locator('.chat-name')).toHaveText('Jose Ángel Zamora');
    await page.locator('#campus-space').selectOption('personal');
    await page.goto('/campus.html#chat');
    await expect(page.locator('#chat-title')).toContainText('Jose Ángel Zamora');
    await expect(page.locator('.chat-state')).toHaveText('Ahora no hay nadie conectado.');
    await expect(page.locator('main')).not.toContainText('Carlos Rebolledo');
});

test('asesores: con cuenta, quien dirige ve su asesor y los nombres de los dos; con el equipo conectado, «En línea ahora»', { tag: '@esencial' }, async ({ page }) => {
    const { chat } = await openCampus(page, '#chat', { advisor: 'carlos', organizations: [{ id: 'roble', name: 'Roble', role: 'director' }], messages: [team(1, 'Hola', { advisor: 'jose' }), team(2, 'Seguimos por aquí', { advisor: 'carlos' })] });
    await expect(page.locator('#chat-title')).toHaveText('Carlos Rebolledo');
    await expect(page.locator('.chat-state')).toHaveText('Siempre hay un asesor para tu organización. Escribe cuando quieras: te respondemos aquí y te llega una notificación.');
    await expect(page.locator('.chat-name')).toHaveText(['Jose Ángel Zamora', 'Carlos Rebolledo']);
    await expect(page.locator('.chat-expect')).toContainText('Tus asesores son Jose Ángel Zamora, Gerente de Programas y Alianzas y Carlos Rebolledo. Se turnan para atenderte.');
    chat.online = true;
    await expect(page.locator('.chat-state')).toHaveText('En línea ahora', soon);
});
