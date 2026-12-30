// Campus: «Agenda una llamada» en la sección #chat y «Preguntas rápidas» dentro del cuadro de texto. Con el servidor simulado se
// revisa lo que se le pide y cómo se muestra lo que contesta; el recorrido con el panel corre en la demostración, en dos pestañas.
import { test, expect } from '@playwright/test';
import { mockServer, owned, student } from './micampus-server.mjs';

test.use({ timezoneId: 'America/New_York' });
const DAY = 864e5;
// El día se cuenta en Nueva York: con el de UTC, después de las 7 p. m. «dentro de 3 días» ya eran 4.
const noon = (days) => { const date = new Date(Date.now() - 5 * 3600e3 + days * DAY); date.setUTCHours(18, 0, 0, 0); return date.toISOString(); };
const end = (start) => new Date(Date.parse(start) + 30 * 60_000).toISOString();
const call = (extra = {}) => ({ id: 7, status: 'confirmed', start: noon(3), end: end(noon(3)), duration: 30, options: [], topic: 'course', channel: 'video', phone: null, note: '', link: null, message: '', reason: '', cancelledBy: null, previous: null, updatedAt: '2026-01-01T00:00:00.000Z', ...extra });
const empty = { staff: false, open: true, duration: 30, channels: ['video'], confirm: 'manual', slots: [noon(2), noon(3), noon(4), noon(9)], phone: '', call: null, cancelled: null, held: [] };

async function openCampus(page, state = {}, hash = '#chat') {
    const calls = { data: { ...empty, ...state }, sent: [], messages: [], refuse: null };
    const answer = (method) => (body) => {
        calls.sent.push({ method, body });
        if (calls.refuse) { const { error, data } = calls.refuse; calls.refuse = null; Object.assign(calls.data, data); return { status: 409, json: { error } }; }
        Object.assign(calls.data, calls.next);
        return { status: 200, json: calls.data };
    };
    await mockServer(page, {
        user: student, enrollments: [owned('campo')],
        routes: {
            'GET /api/me/chat': () => ({ chat: null, messages: [], more: false, online: false, teamReadId: 0, unread: 0 }),
            'POST /api/me/chat/messages': (body) => { calls.messages.push(body.body); return { status: 201, json: { message: { id: 1, fromTeam: false, body: body.body, context: null, at: new Date().toISOString(), clientId: body.clientId }, online: false } }; },
            'GET /api/me/calls': () => calls.data, 'POST /api/me/calls': answer('POST'), 'PUT /api/me/calls/7': answer('PUT'), 'DELETE /api/me/calls/7': answer('DELETE')
        }
    });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return calls;
}
const card = (page) => page.locator('#call-card');
const title = (page) => card(page).locator('#call-title');
const text = (page) => page.locator('#chat-text');
const list = (page) => page.locator('#chat-quick-list');

// ── La tarjeta ─────────────────────────────────────────────────────────────────

test('llamadas: tres fechas, la primera elegida, y con el teclado se pide otra', { tag: '@esencial' }, async ({ page }) => {
    const calls = await openCampus(page);
    await expect(title(page)).toHaveText('Elige una fecha para tu llamada');
    const boxes = card(page).getByRole('radio');
    await expect(boxes).toHaveCount(3);
    await expect(boxes.first()).toBeChecked();
    await expect(card(page)).toContainText('New York');
    await boxes.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(boxes.nth(1)).toBeChecked();
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await expect(title(page)).toBeFocused();
    await expect(card(page)).toContainText('Paso 2 de 3');
    await card(page).getByRole('radio', { name: 'Pagos y facturas' }).check();
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await expect(title(page)).toBeFocused();
    await expect(card(page)).toContainText('Pagos y facturas');
    await card(page).getByLabel('Nota (opcional)').fill('Sobre mi recibo');
    calls.next = { call: call({ status: 'requested', topic: 'payments' }) };
    await card(page).getByRole('button', { name: 'Pedir la llamada' }).click();
    await expect(title(page)).toHaveText('Estamos confirmando tu llamada');
    expect(calls.sent).toHaveLength(1);
    expect(calls.sent[0].body).toMatchObject({ start: noon(3), topic: 'payments', channel: 'video', note: 'Sobre mi recibo', timezone: 'America/New_York' });
});

test('llamadas: por teléfono, el número se revisa al salir del campo y un error del servidor vuelve a su pregunta', async ({ page }) => {
    const calls = await openCampus(page, { channels: ['video', 'phone'] });
    const go = () => card(page).getByRole('button', { name: 'Continuar' }).click();
    await go();
    await go();
    await expect(card(page)).toContainText('Paso 3 de 4');
    await card(page).getByRole('radio', { name: 'Por teléfono' }).check({ force: true });
    const phone = card(page).getByLabel('Teléfono, con código de país');
    await phone.fill('12');
    await phone.blur();
    await expect(card(page).getByRole('alert')).toContainText('código de país');
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await go();
    await expect(phone).toBeFocused();
    await phone.fill('+1 305 555 0100');
    await expect(card(page).getByRole('alert')).toBeEmpty();
    await go();
    await expect(card(page)).toContainText('+1 305 555 0100');
    calls.refuse = { error: { code: 'validation', message: 'Revisa el teléfono.', details: { field: 'phone' } }, data: {} };
    await card(page).getByRole('button', { name: 'Pedir la llamada' }).click();
    await expect(card(page).getByRole('alert')).toHaveText('Revisa el teléfono.');
    await expect(phone).toBeFocused();
    expect(calls.sent[0].body).toMatchObject({ topic: 'course', channel: 'phone', phone: '+1 305 555 0100', note: '' });
});

test('llamadas: con el teléfono mal escrito, «Volver» funciona al primer toque', async ({ page }) => {
    await openCampus(page, { channels: ['video', 'phone'] });
    for (let step = 0; step < 2; step += 1) await card(page).getByRole('button', { name: 'Continuar' }).click();
    await card(page).getByRole('radio', { name: 'Por teléfono' }).check({ force: true });
    await card(page).getByLabel('Teléfono, con código de país').pressSequentially('12');
    const back = card(page).getByRole('button', { name: 'Volver' });
    await back.scrollIntoViewIfNeeded();
    const box = await back.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(card(page)).toContainText('Paso 2 de 4');
});

test('llamadas: mientras se cancela, el botón lo dice; si falla, vuelve con el motivo', async ({ page }) => {
    const calls = await openCampus(page, { call: call() });
    let go;
    await page.route('**/api/me/calls/7', async (route) => { await new Promise((resolve) => { go = resolve; }); await route.fallback(); });
    calls.refuse = { error: { code: 'conflict', message: 'No se pudo cancelar.' }, data: {} };
    await card(page).getByRole('button', { name: 'Cancelar la llamada' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar la llamada' }).click();
    const button = card(page).locator('[data-call-cancel]');
    await expect(button).toHaveText('Cancelando…');
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toBeDisabled();
    await expect.poll(() => typeof go).toBe('function');
    go();
    await expect(button).toHaveText('Cancelar la llamada');
    await expect(card(page).getByRole('alert')).toHaveText('No se pudo cancelar.');
});

test('llamadas: si alguien se adelanta, lo dice y ofrece las horas que quedan', async ({ page }) => {
    const calls = await openCampus(page);
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    calls.refuse = { error: { code: 'conflict', message: 'Esa hora ya se ocupó. Elige otra.', details: { reason: 'taken', field: 'start' } }, data: { slots: empty.slots.slice(1) } };
    await card(page).getByRole('button', { name: 'Pedir la llamada' }).click();
    await expect(card(page).getByRole('alert')).toHaveText('Esa hora ya se ocupó. Elige otra.');
    await expect(title(page)).toHaveText('Elige una fecha para tu llamada');
    await expect(card(page).locator(`input[value="${noon(2)}"]`)).toHaveCount(0);
    await expect(card(page).getByRole('radio')).toHaveCount(3);
});

test('llamadas: sin horario publicado lo dice y deja proponer una hora propia', async ({ page }) => {
    const calls = await openCampus(page, { open: false, slots: [] });
    await expect(card(page)).toContainText('El equipo todavía no publica su horario');
    await expect(card(page).getByRole('radio')).toHaveCount(0);
    // Las casillas están en la tarjeta misma, sin un paso de más.
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await expect(card(page).getByRole('alert')).toHaveText('Completa el día y la hora.');
    await expect(card(page)).toContainText('El equipo todavía no publica su horario');
    const day = noon(3).slice(0, 10);
    await card(page).locator('[data-call-date="0"]').fill(day);
    await card(page).locator('[data-call-time="0"]').fill('15:30');
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    // Al volver, lo escrito sigue ahí.
    await card(page).getByRole('button', { name: 'Volver' }).click();
    await expect(card(page).locator('[data-call-time="0"]')).toHaveValue('15:30');
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    calls.next = { call: call({ status: 'requested', start: null, end: null, options: [{ start: noon(3), free: true }] }) };
    await card(page).getByRole('button', { name: 'Pedir la llamada' }).click();
    await expect(title(page)).toHaveText('Estamos confirmando tu llamada');
    const sent = calls.sent[0].body.options;
    expect(sent).toHaveLength(1);
    expect(new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York', dateStyle: 'short', timeStyle: 'short' }).format(new Date(sent[0]))).toBe(`${day} 15:30`);
});

test('llamadas: las fechas que propone el equipo salen en los cuadros, y la ocupada no se puede elegir', async ({ page }) => {
    const calls = await openCampus(page, { call: call({ status: 'proposed', start: null, end: null, message: 'Esa semana viajamos.', options: [{ start: noon(5), free: false }, { start: noon(6), free: true }] }) });
    await expect(card(page)).toContainText('Esa semana viajamos.');
    await expect(card(page).getByRole('radio').first()).toBeDisabled();
    await expect(card(page).getByRole('radio').nth(1)).toBeChecked();
    calls.next = { call: call({ start: noon(6), end: end(noon(6)) }) };
    await card(page).getByRole('button', { name: 'Confirmar esta fecha' }).click();
    await expect(title(page)).toHaveText('Tu llamada con el equipo');
    expect(calls.sent[0].body).toEqual({ action: 'accept', start: noon(6), updated_at: '2026-01-01T00:00:00.000Z' });
});

test('llamadas: la confirmada dice cuánto falta, se baja para el calendario y se cancela preguntando', async ({ page }) => {
    const calls = await openCampus(page, { call: call({ link: 'https://meet.example.com/solara' }) });
    await expect(card(page).locator('[data-call-until]')).toHaveText('Dentro de 3 días');
    await expect(card(page).getByRole('link', { name: /Entrar a la llamada/ })).toHaveAttribute('href', 'https://meet.example.com/solara');
    const [file] = await Promise.all([page.waitForEvent('download'), card(page).getByRole('button', { name: 'Agregar a mi calendario' }).click()]);
    const { readFile } = await import('node:fs/promises');
    const ics = await readFile(await file.path(), 'utf8');
    expect(ics).toContain(`DTSTART:${noon(3).replace(/[-:]|\.\d+/g, '')}`);
    expect(ics).toContain('SUMMARY:Llamada con el equipo de Solara');
    await card(page).getByRole('button', { name: 'Cancelar la llamada' }).click();
    await page.keyboard.press('Escape');
    expect(calls.sent).toHaveLength(0);
    await card(page).getByRole('button', { name: 'Cancelar la llamada' }).click();
    calls.next = { call: null };
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar la llamada' }).click();
    await expect(title(page)).toHaveText('Elige una fecha para tu llamada');
    expect(calls.sent.map((sent) => sent.method)).toEqual(['DELETE']);
});

test('llamadas: la confirmada queda en las fechas del calendario del campus', async ({ page }) => {
    await openCampus(page, { call: call() });
    await expect(title(page)).toHaveText('Tu llamada con el equipo');
    const dates = await page.evaluate(async () => {
        const { extraDates } = await import('./js/campus-dates.js');
        return extraDates().filter((item) => item.kind === 'call').map((item) => ({ ...item, at: item.at.toISOString() }));
    });
    expect(dates).toHaveLength(1);
    expect(dates[0]).toMatchObject({ id: 'llamada-7', at: noon(3), title: 'Llamada con el equipo de Solara', href: '#chat/call', done: false });
});

test('llamadas: la que falta confirmar sale en el calendario y lo dice, pero no se lleva al del teléfono', async ({ page }) => {
    await openCampus(page, { call: call({ status: 'requested', start: noon(1), end: end(noon(1)) }) }, '#calendar/lista');
    const row = page.locator('li', { hasText: 'Llamada con el equipo (por confirmar)' }).last();
    await expect(row.getByRole('link', { name: 'Ver llamada' })).toBeVisible();
    await expect(page.locator('[data-ics*="llamada-7"]')).toHaveCount(0);
});

test('llamadas: en un celular, desde la ventana del chat se llega a la tarjeta y nada se sale', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openCampus(page, {}, '#course/campo/1');
    await page.locator('[data-chat-toggle]').click();
    await page.locator('#chat-panel').getByRole('link', { name: 'Agendar una llamada' }).click();
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toBeInViewport();
    await card(page).getByRole('button', { name: 'Ver más horarios' }).click();
    // En lugar del mes, los días con horas libres en una fila que se desliza.
    const days = card(page).locator('.call-days button');
    await expect(card(page).locator('.call-month table')).toBeHidden();
    await expect(days).toHaveCount(4);
    await days.last().click();
    await expect(days.last()).toHaveAttribute('aria-pressed', 'true');
    await expect(days.last()).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('demostración: se pide en el campus, se confirma en el panel y el campus lo muestra al momento', { tag: '@esencial' }, async ({ page, context }) => {
    await context.addInitScript(() => { localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })); localStorage.setItem('solara-demo-admin-session', 'editor'); });
    await page.goto('/campus.html#chat');
    await expect(card(page)).toContainText('Horario de ejemplo');
    await expect(title(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await expect(title(page)).toHaveText('¿De qué quieres hablar?');
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await expect(title(page)).toHaveText('¿Cómo prefieres hablar?');
    await card(page).getByRole('button', { name: 'Continuar' }).click();
    await card(page).getByLabel('Nota (opcional)').fill('Prueba de punta a punta');
    await card(page).getByRole('button', { name: 'Pedir la llamada' }).click();
    await expect(title(page)).toHaveText('Estamos confirmando tu llamada');
    const panel = await context.newPage();
    await panel.goto('/admin.html#/calls');
    await panel.locator('.call', { hasText: 'Prueba de punta a punta' }).locator('[data-call="confirm"]').click();
    await panel.locator('#adm-dialog [name="link"]').fill('https://meet.example.com/demo');
    await panel.locator('#adm-dialog [type="submit"]').click();
    await expect(title(page)).toHaveText('Tu llamada con el equipo');
    await expect(card(page).getByRole('link', { name: /Entrar a la llamada/ })).toBeVisible();
});

// ── Preguntas rápidas ──────────────────────────────────────────────────────────

test('preguntas rápidas: el botón abre los cinco temas, se eligen con flechas y Enter, y Escape solo cierra la lista', async ({ page }) => {
    await openCampus(page, {}, '');
    await page.locator('.chat-launcher').click();
    const button = page.getByRole('button', { name: 'Preguntas rápidas' });
    await expect(list(page)).toBeHidden();
    await button.click();
    await expect(list(page).getByRole('option')).toHaveCount(5);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await expect(page.locator('#chat-panel')).toBeVisible();
    await button.click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    await expect(text(page)).toHaveValue('Tengo una pregunta sobre un pago o una factura: ');
    await expect(text(page)).toBeFocused();
    await expect(page.locator('.chat-item')).toHaveCount(0);
});

test('preguntas rápidas: al escribir salen los temas parecidos, sin acentos ni idioma, y Enter sigue enviando', async ({ page }) => {
    const calls = await openCampus(page);
    for (const [typed, found] of [['pag', ['Pagos y facturas']], ['cert', ['Mi certificado']], ['mi contraseña', ['Mi cuenta']], ['invoice', ['Pagos y facturas']]]) {
        await text(page).fill(typed);
        await expect(list(page).getByRole('option')).toHaveText(found);
    }
    await text(page).fill('hola');
    await expect(list(page)).toBeHidden();
    await text(page).fill('no puedo ver bien mi curso');
    await expect(list(page)).toBeHidden();
    await text(page).fill('cert');
    await list(page).getByRole('option').click();
    await expect(text(page)).not.toHaveValue(/cert$/);
    await text(page).fill('pago');
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    await expect(page.locator('.chat-item')).toHaveCount(1);
    await expect.poll(() => calls.messages).toEqual(['pago']);
});

test('demostración: desde el chat del panel el equipo propone fechas y el campus las ofrece en los cuadros', async ({ page, context }) => {
    await context.addInitScript(() => { localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })); localStorage.setItem('solara-demo-admin-session', 'editor'); });
    await page.goto('/campus.html#chat');
    await text(page).fill('Hola, ¿podemos hablar?');
    await page.keyboard.press('Enter');
    await expect(page.locator('.chat-item')).toHaveCount(1);
    const panel = await context.newPage();
    await panel.goto('/admin.html#/chat');
    await panel.getByRole('link', { name: /podemos hablar/ }).first().click();
    await panel.locator('[data-chat="call"]').first().click();
    const form = panel.locator('#adm-dialog form');
    const day = noon(6).slice(0, 10);
    await form.locator('[name="day0"]').fill(day);
    await form.locator('[name="time0"]').fill('10:00');
    await form.locator('[type="submit"]').click();
    await expect(title(page)).toHaveText('Elige una fecha para tu llamada');
    await expect(card(page)).toContainText('El equipo te propone estas.');
    // Las que ya venían sugeridas y la que se cambió: las 10:00 de Costa Rica se ven en la hora de Nueva York.
    await expect(card(page).getByRole('radio')).toHaveCount(3);
    const start = new Date(`${day}T10:00:00-06:00`);
    await expect(card(page)).toContainText(new Intl.DateTimeFormat('es-CR', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).format(start));
    await card(page).locator(`input[value="${start.toISOString()}"]`).check();
    await card(page).getByRole('button', { name: 'Confirmar esta fecha' }).click();
    await expect(title(page)).toHaveText('Tu llamada con el equipo');
    await panel.goto('/admin.html#/calls?view=upcoming');
    await expect(panel.locator('.call').first()).toBeVisible();
});
