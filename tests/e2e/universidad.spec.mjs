// Lo que el campus tiene de universidad: calendario con plan de estudio, historial académico, constancia de matrícula,
// materiales, requisitos para terminar, sesiones abiertas e impresión. Con el servidor simulado de micampus-server.mjs.
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';
import { readFileSync } from 'node:fs';
import * as site from '../../site/js/data.js';
import { mockServer, owned, paid, certificate, progress } from './micampus-server.mjs';

// Siempre el mismo día, a mediodía de Costa Rica: miércoles 23 de diciembre de 2026.
const NOW = new Date('2026-12-23T18:00:00Z');
test.use({ timezoneId: 'America/Costa_Rica' });
test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

const both = { enrollments: [owned('campo'), owned('biodiversidad', { source: 'scholarship', grantedAt: '2026-12-01T12:00:00.000Z' })], purchases: [paid('campo')] };
const notice = (extra) => ({ id: 'aviso1', titleEs: 'Salida a la reserva', titleEn: 'Trip to the reserve', bodyEs: 'Lleva capa, agua; y repelente.', bodyEn: 'Bring a raincoat.', link: './campus.html#cursos', eventOn: '2026-12-28', eventTime: '18:30', ...extra });
const dated = (...notifications) => ({ 'GET /api/me/notifications': { notifications } });
async function open(page, hash, options = {}) {
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}
async function openDemo(page, hash, local = {}) {
    await page.addInitScript((entries) => { for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value); }, { 'solara-demo-session': JSON.stringify({ account: 'demo' }), ...local });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
}
// Datos del sitio con guías y archivos en las clases de dos cursos.
const withFiles = (server) => {
    const [campo, bio] = ['campo', 'biodiversidad'].map((id) => server.site.courses.find((course) => course.id === id));
    campo.files = [[{ id: 'arch1', name: 'Lista de equipo.pdf', size: 284000 }, { id: 'arch2', name: 'Registro <b>.xlsx', size: 48200 }], []];
    campo.lessons[0][2] = 'Elige un lugar cercano.\nAnota la hora.';
    bio.files = [[], [{ id: 'arch3', name: 'Mapa.jpg', size: 2400000 }]];
};
const downloadBy = async (page, locator) => { const [download] = await Promise.all([page.waitForEvent('download'), locator.click()]); return download; };
const content = async (download) => readFileSync(await download.path());
// El texto de los PDF va invisible sobre el dibujo.
const pdfText = async (download) => [...(await content(download)).toString('latin1').matchAll(/<([0-9a-f]+)> Tj/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(' ').replace(/\s+/g, ' ');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const day = (page, key) => page.locator(`[data-cal-day="${key}"]`);

// ── Calendario ───────────────────────────────────────────────────────────────────────────

test('calendario: apertura del curso reservado, aviso con fecha y matrícula, cada uno en su día', async ({ page }) => {
    await open(page, '#calendario', { ...both, routes: dated(notice()) });
    await expect(page.locator('#cal-title')).toHaveText('Diciembre de 2026');
    await expect(day(page, '2026-12-23')).toHaveAttribute('aria-pressed', 'true');
    await expect(day(page, '2026-12-28')).toHaveAttribute('aria-label', /Lunes, 28 de diciembre: Aviso del equipo: Salida a la reserva/i);
    const next = page.locator('#cal-agenda > ol > li');
    await expect(next).toHaveCount(2);
    await expect(next.first()).toContainText('dentro de 5 días');
    await expect(next.first()).toContainText(/6:30\sp\.\sm\./);
    await expect(next.first().getByRole('link', { name: 'Abrir Salida a la reserva' })).toHaveAttribute('href', '#cursos');
    await expect(next.last()).toContainText('Sábado, 30 de enero de 2027');
    await expect(next.last()).toContainText('Observación de biodiversidad');
    // «Sendero» es de otra persona: su fecha no sale. Tampoco se inventan entregas.
    await expect(page.locator('#campus-main')).not.toContainText('sendero');
    await page.locator('[data-cal-month="-1"]').click();
    await expect(page.locator('#cal-title')).toHaveText('Noviembre de 2026');
    await day(page, '2026-11-04').click({ position: { x: 14, y: 14 } }); // en el número: la ficha abre su propio detalle
    await expect(page.locator('#cal-day')).toContainText('Fundamentos de trabajo de campo');
    await expect(page.locator('.cal-zone')).toContainText('son de Costa Rica, la misma zona');
});

test('calendario: se maneja con el teclado, con un solo día en el orden de Tab', async ({ page }) => {
    await open(page, '#calendario', both);
    const focus = () => page.evaluate(() => document.activeElement.dataset.calDay);
    await expect(page.locator('[data-cal-day][tabindex="0"]')).toHaveCount(1);
    await day(page, '2026-12-23').focus();
    for (const [key, date] of [['ArrowRight', '2026-12-24'], ['ArrowDown', '2026-12-31'], ['ArrowRight', '2027-01-01'], ['Home', '2026-12-28'], ['End', '2027-01-03'], ['PageDown', '2027-02-03'], ['PageUp', '2027-01-03'], ['ArrowUp', '2026-12-27']]) {
        await page.keyboard.press(key);
        expect(await focus(), key).toBe(date);
    }
    await expect(page.locator('#cal-title')).toHaveText('Diciembre de 2026');
    await page.keyboard.press('Enter');
    await expect(page.locator('#cal-day-title')).toHaveText('Domingo, 27 de diciembre');
    await expect(page.locator('[data-cal-day][tabindex="0"]')).toHaveCount(1);
});

test('calendario: una dirección lleva a un día; si los avisos no cargan, se dice y se reintenta', async ({ page }) => {
    const server = await open(page, '#calendario/2027-01-30', { ...both, status: { 'GET /api/me/notifications': 500 }, routes: dated(notice()) });
    await expect(page.locator('#cal-title')).toHaveText('Enero de 2027');
    await expect(page.locator('#cal-day')).toContainText('Ese día se abren sus clases, a la medianoche de Costa Rica.');
    await expect(page.locator('.cal-problem')).toContainText('No pudimos cargar los avisos del equipo.');
    server.status = {};
    await page.locator('.cal-problem button').click();
    await expect(page.locator('.cal-problem')).toHaveCount(0);
    await expect(page.locator('#cal-agenda')).toContainText('Salida a la reserva');
});

test('plan de estudio: pide un día, se guarda en la cuenta, sale en el calendario y se puede quitar', async ({ page }) => {
    const server = await open(page, '#calendario', both);
    const form = page.locator('#plan-form');
    await form.locator('select[name="course"]').selectOption('campo');
    await form.getByRole('button', { name: 'Guardar plan' }).click();
    await expect(page.locator('#plan-hint')).toHaveText('Elige al menos un día para guardar tu plan.');
    for (const name of ['Lunes', 'Miércoles']) await form.getByRole('checkbox', { name }).check();
    await form.locator('[name="time"]').fill('18:15');
    await form.locator('[name="minutes"]').selectOption('45');
    await expect(page.locator('#plan-status')).toHaveText('Tienes cambios sin guardar.');
    // Miércoles 23 y lunes 28: dos clases, una por sesión.
    await expect(page.locator('#plan-hint')).toContainText('Te faltan 2 clases. Con una por sesión terminarías hacia el 28 de diciembre de 2026.');
    await form.getByRole('button', { name: 'Guardar plan' }).click();
    await expect(page.locator('#plan-status')).toHaveText('Plan guardado. Ya está en el calendario.');
    await expect(page.locator('.plan-list li')).toContainText(/Lunes y miércoles · 6:15\sp\.\sm\. · 45 min/);
    await expect(day(page, '2026-12-28')).toHaveAttribute('aria-label', /día de tu plan/);
    await expect(day(page, '2026-12-22')).not.toHaveAttribute('aria-label', /día de tu plan/);
    await expect.poll(() => JSON.parse(server.state['solara-demo-prefs'] ?? '{}')['plan:campo']).toEqual({ days: [1, 3], time: '18:15', minutes: 45 });
    await page.reload();
    await expect(page.locator('.plan-list li')).toContainText('Fundamentos de trabajo de campo');
    await page.locator('[data-plan-remove="campo"]').click();
    const box = page.locator('dialog.ask');
    await expect(box).toContainText('Tu avance no cambia.');
    await box.getByRole('button', { name: 'Quitar plan' }).click();
    await expect(page.locator('.plan-list')).toHaveCount(0);
    await expect(day(page, '2026-12-28')).not.toHaveAttribute('aria-label', /día de tu plan/);
});

test('plan de estudio sin guardar: se conserva entre secciones, y al salir del campus se pregunta y se puede guardar', async ({ page }) => {
    await open(page, '#calendario', both);
    const form = page.locator('#plan-form');
    const box = page.locator('dialog.ask[open]');
    const leave = () => page.locator('#campus-site-link').click();
    const warns = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; });
    // Elegir otro curso sin cambiar nada no es un plan sin guardar.
    await form.locator('select[name="course"]').selectOption('biodiversidad');
    expect(await warns()).toBe(false);
    await form.locator('select[name="course"]').selectOption('campo');
    await form.getByRole('checkbox', { name: 'Martes' }).check();
    expect(await warns()).toBe(true);
    // Deshacer el cambio lo deja como estaba guardado: ni el texto ni la salida dicen que falta guardar.
    await form.getByRole('checkbox', { name: 'Martes' }).uncheck();
    await expect(page.locator('#plan-status')).toHaveText('');
    expect(await warns()).toBe(false);
    await form.getByRole('checkbox', { name: 'Martes' }).check();
    await expect(page.locator('#plan-status')).toHaveText('Tienes cambios sin guardar.');
    // Pasar a otra sección no pierde nada: no se pregunta.
    await page.evaluate(() => { location.hash = '#cursos'; });
    await expect(page.locator('#view-title')).toHaveText('Mis cursos');
    await expect(box).toHaveCount(0);
    await page.evaluate(() => { location.hash = '#calendario'; });
    await expect(form.getByRole('checkbox', { name: 'Martes' })).toBeChecked();
    await expect(page.locator('#plan-status')).toHaveText('Tienes cambios sin guardar.');
    // Al salir del campus, sí.
    await leave();
    await expect(box).toContainText('Cambiaste tu plan de estudio y todavía no lo guardas.');
    await box.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(form.getByRole('checkbox', { name: 'Martes' })).toBeChecked();
    // Sin ningún día no hay plan que guardar: solo se ofrece salir.
    await form.getByRole('checkbox', { name: 'Martes' }).uncheck();
    await form.locator('[name="time"]').fill('06:30');
    await page.locator('#campus-logout').click();
    await expect(box.getByRole('button')).toHaveText(['Seguir editando', 'Salir sin guardar']);
    await box.getByRole('button', { name: 'Seguir editando' }).click();
    await form.getByRole('checkbox', { name: 'Jueves' }).check();
    await leave();
    await box.getByRole('button', { name: 'Guardar y salir' }).click();
    await expect(page).toHaveURL(/index\.html$/);
    // Lo último se envía con la página ya cerrándose (el servidor simulado no alcanza a verlo); aquí basta con que quede guardado.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-prefs') ?? '{}')['plan:campo'])).toEqual({ days: [4], time: '06:30', minutes: 30 });
});

test('.ics: aviso con hora en hora universal, apertura de todo el día y plan que se repite', async ({ page }) => {
    await open(page, '#calendario', { ...both, routes: dated(notice()), state: { 'solara-demo-prefs': JSON.stringify({ 'plan:campo': { days: [1, 3], time: '18:15', minutes: 45 } }) } });
    await expect(page.locator('#cal-agenda')).toContainText('Salida a la reserva');
    const file = await downloadBy(page, page.locator('[data-ics="all"]'));
    expect(file.suggestedFilename()).toBe('solara-calendario.ics');
    const text = (await content(file)).toString('utf8');
    expect(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const line of text.split('\r\n')) expect(Buffer.byteLength(line), line).toBeLessThanOrEqual(75);
    const lines = text.replaceAll('\r\n ', '').split('\r\n');
    expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(3);
    for (const line of ['DTSTART:20261229T003000Z', 'DTSTART;VALUE=DATE:20270130', 'DTEND;VALUE=DATE:20270131', 'DTSTART:20261223T181500', 'DURATION:PT45M', 'RRULE:FREQ=WEEKLY;COUNT=24;BYDAY=MO,WE', 'DESCRIPTION:Lleva capa\\, agua\\; y repelente.']) expect(lines, line).toContain(line);
    const one = await downloadBy(page, page.locator('#cal-agenda [data-ics="abre-biodiversidad"]'));
    expect(one.suggestedFilename()).toBe('solara-abre-biodiversidad.ics');
    expect((await content(one)).toString('utf8').match(/BEGIN:VEVENT/g)).toHaveLength(1);
});

test('otra zona horaria: el aviso cambia de hora y de día, y el calendario lo explica', async ({ browser }) => {
    const context = await browser.newContext({ timezoneId: 'Europe/Madrid', storageState: test.info().project.use.storageState });
    const page = await context.newPage();
    await page.clock.setFixedTime(NOW);
    await open(page, '#calendario', { ...both, routes: dated(notice()) });
    await expect(day(page, '2026-12-29')).toHaveAttribute('aria-label', /Salida a la reserva/);
    await expect(page.locator('#cal-agenda')).toContainText(/1:30\sa\.\sm\./);
    await expect(page.locator('.cal-zone')).toContainText('Madrid (GMT+1)');
    await context.close();
});

// ── Historial, constancia y requisitos ───────────────────────────────────────────────────

test('historial: cursos, horas, estado y certificado, y el PDF lleva lo mismo sin llamarse oficial', async ({ page }) => {
    const server = await mockServer(page, { ...both, state: progress('campo:0', 'campo:1'), certificates: [certificate('campo', { issuedAt: '2026-12-20T18:00:00.000Z' })] });
    server.site.courses.find((course) => course.id === 'campo').durations = [1800, 2700];
    await page.goto('/campus.html#historial');
    const rows = page.locator('.rec-table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('4 de noviembre de 2026');
    await expect(rows.first()).toContainText('1 h 15 min');
    await expect(rows.first()).toContainText('SFS-7K3Q-X9M2');
    await expect(rows.last()).toContainText('Beca');
    await expect(rows.last()).toContainText('Abre el 30 de enero de 2027');
    await expect(page.locator('.rec-note')).toContainText('No es una acreditación oficial');
    const file = await downloadBy(page, page.locator('#record-pdf'));
    expect(file.suggestedFilename()).toBe('solara-historial-academico.pdf');
    const text = await pdfText(file);
    for (const part of ['Historial académico', 'Ana Solís', 'ana@example.com', 'Fundamentos de trabajo de', '1 h 15 min', 'SFS-7K3Q-X9M2', 'DOCUMENTO INFORMATIVO', 'No es una acreditación oficial']) expect(text, part).toContain(part);
    expect(text).not.toContain('Demostración');
});

test('constancia de matrícula: por curso y de todos, con la fecha y sin decir que ya se cursa lo que no ha abierto', async ({ page }) => {
    await open(page, '#historial', { ...both, state: progress('campo:0') });
    const file = await downloadBy(page, page.locator('[data-letter="campo"]'));
    expect(file.suggestedFilename()).toBe('solara-constancia-campo.pdf');
    const text = await pdfText(file);
    for (const part of ['Constancia de matrícula', 'A quien corresponda:', 'desde el 4 de noviembre de 2026', 'ha completado 1 de 2 clases', 'No es una acreditación oficial']) expect(text, part).toContain(part);
    const bio = await pdfText(await downloadBy(page, page.locator('[data-letter="biodiversidad"]')));
    expect(bio).toContain('se abren el 30 de enero de 2027');
    expect(bio).not.toContain('ha completado');
    const all = await downloadBy(page, page.locator('[data-letter=""]'));
    expect(all.suggestedFilename()).toBe('solara-constancia.pdf');
    expect(await pdfText(all)).toContain('en estos 2 cursos en línea');
});

test('requisitos: dice qué clases faltan, con su enlace, y el nombre del certificado', async ({ page }) => {
    await open(page, '#historial', { state: progress('campo:0') });
    const need = page.locator('.rec-needs li').first();
    await expect(need).toContainText('Llevas 1 de 2. Te falta:');
    await expect(need.getByRole('link', { name: /^2\. / })).toHaveAttribute('href', '#curso/campo/2');
    await expect(need).toContainText('Sin examen final');
    await expect(need).toContainText('Las tareas del curso son para practicar: no hacen falta para el certificado.');
    await expect(need).toContainText('Ana Solís');
});

test('historial: si los certificados no cargan se avisa, y no se entrega un PDF incompleto', async ({ page }) => {
    const server = await open(page, '#historial', { status: { 'GET /api/me/certificates': 500 }, state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    await expect(page.locator('#record-body')).toContainText('No pudimos consultar tus certificados.');
    await page.locator('#record-pdf').click();
    await expect(page.locator('.campus-toast[data-tone="error"]')).toContainText('No se pudo crear el documento.');
    server.status = {};
    await page.locator('#record-body [data-uni-retry]').click();
    await expect(page.locator('.rec-table')).toContainText('SFS-7K3Q-X9M2');
});

test('demostración: el documento sale con el sello «sin validez»', async ({ page }) => {
    await openDemo(page, '#historial', { 'solara-demo-progress': JSON.stringify(['campo:0', 'campo:1']) });
    await passExam(page);
    await page.reload();
    await expect(page.locator('.rec-table')).toContainText('SFS-DEMO-CAMP');
    const text = await pdfText(await downloadBy(page, page.locator('[data-letter="campo"]')));
    expect(text.toLowerCase()).toContain('sin validez');
});

// ── Materiales ───────────────────────────────────────────────────────────────────────────

test('materiales: guías y archivos por curso, con búsqueda y filtro; lo que no ha abierto no se descarga', async ({ page }) => {
    const server = await mockServer(page, both);
    withFiles(server);
    await page.goto('/campus.html#materiales');
    const rows = page.locator('.mat-row');
    await expect(rows).toHaveCount(4);
    await expect(page.getByRole('link', { name: /^Descargar ?: Lista de equipo\.pdf$/ })).toHaveAttribute('href', './api/lesson-files/arch1');
    await expect(rows.filter({ hasText: 'Lista de equipo' })).toContainText('278 KB');
    await expect(rows.filter({ hasText: 'Registro <b>.xlsx' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'Mapa.jpg' }).locator('.btn')).toHaveCount(0);
    await expect(page.locator('#mat-results')).toContainText('Los archivos se podrán descargar cuando abran las clases.');
    await page.locator('.mat-guide summary').click();
    await expect(page.locator('.mat-guide li')).toHaveText(['Elige un lugar cercano.', 'Anota la hora.']);
    await page.locator('[data-mat-type="image"]').click();
    await expect(rows).toHaveCount(1);
    await page.locator('[data-mat-type="all"]').click();
    await page.locator('#mat-q').fill('LISTA equipó');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('#mat-results [role="status"]')).toHaveText('1 material encontrado de 4');
    await page.locator('#mat-q').fill('nada de nada');
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(rows).toHaveCount(4);
    await expect(page.locator('#mat-q')).toBeFocused();
});

test('hoja de campo: se descarga en PDF, en el idioma de la página', async ({ page }) => {
    await open(page, '#materiales');
    const file = await downloadBy(page, page.locator('#field-sheet-pdf'));
    expect(file.suggestedFilename()).toBe('solara-hoja-de-campo.pdf');
    const text = await pdfText(file);
    for (const part of ['Hoja de campo', 'Lugar', 'Clima', 'Lo que observé', 'Croquis']) expect(text, part).toContain(part);
    await expect(page.getByRole('link', { name: 'Cómo llenarla' })).toHaveAttribute('href', './articulo.html?post=cuaderno-de-campo');
});

test('cuenta nueva: cada sección explica qué hacer, sin cajas vacías', async ({ page }) => {
    await open(page, '#calendario', { enrollments: [], purchases: [] });
    await expect(page.locator('#cal-plan')).toContainText('Cuando te matricules en un curso');
    for (const [hash, text] of [['#historial', 'Tu historial empieza con tu primer curso.'], ['#materiales', 'Matricúlate en un curso para verlos.']]) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('.campus-empty')).toContainText(text);
        await expect(page.locator('.campus-empty a')).toHaveAttribute('href', '#catalogo');
    }
    await expect(page.locator('#record-pdf')).toHaveCount(0);
});

// ── Sesiones abiertas ────────────────────────────────────────────────────────────────────

const sessions = () => [
    { id: 'aqui', current: true, browser: 'Chrome', system: 'Windows', kind: 'computer', createdAt: '2026-12-20T18:00:00Z', lastSeenAt: NOW.toISOString() },
    { id: 'tel', current: false, browser: 'Safari', system: 'iPhone', kind: 'phone', createdAt: '2026-11-20T18:00:00Z', lastSeenAt: '2026-12-22T18:00:00Z' },
    { id: 'otra', current: false, browser: null, system: null, kind: null, createdAt: '2026-10-20T18:00:00Z', lastSeenAt: '2026-12-01T18:00:00Z' }
];
test('sesiones: muestra dónde está abierta la cuenta; cierra una y luego las demás, preguntando con ventana propia', async ({ page }) => {
    let list = sessions();
    const server = await open(page, '#perfil', { routes: {
        'GET /api/me/sessions': () => ({ sessions: list }),
        'DELETE /api/me/sessions/tel': () => { list = list.filter((row) => row.id !== 'tel'); return { ok: true }; },
        'DELETE /api/me/sessions': () => { list = list.filter((row) => row.current); return { ok: true, closed: 1 }; }
    } });
    const card = page.locator('#sessions-card');
    const rows = card.locator('.session-list li');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('Chrome en Windows');
    await expect(rows.first().locator('button')).toHaveCount(0);
    await expect(rows.nth(1)).toContainText('Última actividad: ayer');
    await expect(rows.nth(2)).toContainText('Navegador sin identificar');
    await card.locator('[data-sessions-others]').click();
    await expect(page.locator('dialog.ask')).toContainText('¿Cerrar las otras 2 sesiones?');
    await page.keyboard.press('Escape');
    expect(server.calls.filter((call) => call.key.startsWith('DELETE'))).toEqual([]);
    await card.getByRole('button', { name: /^Cerrar esta sesión ?: Safari en iPhone$/ }).click();
    await expect(rows).toHaveCount(2);
    await expect(page.locator('.campus-toast')).toContainText('Sesión cerrada.');
    list = sessions();
    await page.reload();
    await card.locator('[data-sessions-others]').click();
    await page.locator('dialog.ask').getByRole('button', { name: 'Cerrar las demás' }).click();
    await expect(rows).toHaveCount(1);
    await expect(card).toContainText('Tu cuenta solo está abierta en este navegador.');
});

test('sesiones: si no cargan se puede reintentar; en la demostración no hay tarjeta', async ({ page }) => {
    const server = await open(page, '#perfil', { status: { 'GET /api/me/sessions': 500 }, routes: { 'GET /api/me/sessions': { sessions: sessions() } } });
    await expect(page.locator('#sessions-list')).toContainText('Error 500');
    server.status = {};
    server.routes['GET /api/me/sessions'] = { sessions: [...sessions(), ...Array.from({ length: 4 }, (_, index) => ({ ...sessions()[1], id: `mas${index}` }))] };
    await page.locator('[data-sessions-retry]').click();
    await expect(page.locator('.session-list li')).toHaveCount(5);
    await page.getByRole('button', { name: 'Ver las 7' }).click();
    await expect(page.locator('.session-list li')).toHaveCount(7);
    await expect(page.locator('[data-session="mas2"]')).toBeFocused();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('about:blank');
    await openDemo(page, '#perfil');
    await expect(page.locator('#sessions-card')).toHaveCount(0);
});

// ── Impresión, teléfono e idioma ─────────────────────────────────────────────────────────

test('al imprimir una sección salen los datos sobre blanco, sin menú ni botones; con un documento abierto, solo el documento', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-theme', 'dark'));
    await open(page, '#historial', { ...both, state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    await expect(page.locator('.rec-table')).toContainText('SFS-7K3Q-X9M2');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.rec-table')).toBeVisible();
    for (const hidden of ['.campus-side', '.campus-top', '.campus-foot', '#record-pdf', '[data-letter="campo"]', '#certificate-dialog']) await expect(page.locator(hidden), hidden).toBeHidden();
    expect(await page.locator('.rec-table tbody th').first().evaluate((node) => [getComputedStyle(node).color, getComputedStyle(document.body).backgroundColor])).toEqual(['rgb(38, 51, 47)', 'rgb(255, 255, 255)']);
    await page.goto('/campus.html#calendario');
    await expect(page.locator('.cal-grid')).toBeVisible();
    await expect(page.locator('#plan-form')).toBeHidden();
    await page.evaluate(() => document.getElementById('certificate-dialog').showModal());
    await expect(page.locator('#certificate-dialog')).toBeVisible();
    await expect(page.locator('.cal-grid')).toBeHidden();
});

test('impresión desde el modo oscuro: en ninguna sección queda texto claro sobre el papel', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-theme', 'dark'));
    await open(page, '#inicio', { ...both, state: progress('campo:0') });
    for (const hash of ['#inicio', '#cursos', '#progreso', '#pagos', '#perfil', '#curso/campo/1', '#calendario', '#historial', '#materiales']) {
        await page.emulateMedia({ media: null });
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#view-title, .aula h1').first()).toBeVisible();
        await page.emulateMedia({ media: 'print' });
        const pale = await page.locator('#campus-main :is(h1, h2, h3, p, a, td, dd, strong)').evaluateAll((nodes) => nodes.filter((node) => {
            if (!node.checkVisibility() || !node.textContent.trim()) return false;
            // Lo que lleva su propio fondo (una foto, una etiqueta) no va sobre el papel.
            for (let parent = node; parent; parent = parent.parentElement) { const { backgroundColor, backgroundImage } = getComputedStyle(parent); if (backgroundImage !== 'none') return false; if (!/, 0\)$/.test(backgroundColor)) { if (backgroundColor !== 'rgb(255, 255, 255)') return false; break; } }
            const [red, green, blue] = getComputedStyle(node).color.match(/[\d.]+/g).map(Number);
            return (red + green + blue) / 3 > 120;
        }).map((node) => node.textContent.trim().slice(0, 40)));
        expect(pale, hash).toEqual([]);
    }
});

for (const [name, width, scale] of [['teléfono', 360, 100], ['teléfono con la letra al 175 %', 390, 175], ['computadora con la letra al 175 %', 1280, 175]]) {
    test(`${name}: nada se sale de la pantalla y lo que se toca es grande`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.addInitScript((value) => localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })), scale);
        const server = await mockServer(page, { ...both, routes: { ...dated(notice()), 'GET /api/me/sessions': { sessions: sessions() } }, state: { 'solara-demo-prefs': JSON.stringify({ 'plan:campo': { days: [1, 3], time: '18:15', minutes: 45 } }) } });
        withFiles(server);
        for (const hash of ['#calendario', '#historial', '#materiales']) {
            await page.goto(`/campus.html${hash}`);
            await expect(page.locator('#view-title')).toBeVisible();
            await page.waitForLoadState('networkidle');
            expect(await overflow(page), hash).toBeLessThanOrEqual(0);
            // Ninguna caja recorta ni deja salir su contenido.
            expect(await page.locator('.campus-box').evaluateAll((boxes) => boxes.filter((box) => box.scrollWidth > box.clientWidth + 1).map((box) => box.textContent.trim().slice(0, 40))), hash).toEqual([]);
        }
        await page.goto('/campus.html#calendario');
        await expect(page.locator('#cal-agenda')).toContainText('Salida a la reserva');
        const box = await day(page, '2026-12-23').boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(34);
    });
}

test.describe('en inglés', () => {
    test.use({ storageState: async ({ baseURL }, use) => use({ cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'solara-language', value: '["en"]' }] }] }) });
    test('las secciones, los avisos y los documentos salen en inglés', async ({ page }) => {
        await open(page, '#calendario', { ...both, routes: dated(notice(), notice({ id: 'aviso2', titleEn: '', eventOn: '2026-12-30', eventTime: null })) });
        await expect(page.locator('#view-title')).toHaveText('Calendar');
        await expect(page.locator('#cal-title')).toHaveText('December 2026');
        await expect(page.locator('#cal-agenda')).toContainText('Trip to the reserve');
        await expect(page.locator('#cal-agenda')).toContainText('Salida a la reserva'); // sin traducción, en español
        await expect(page.locator('#plan-form')).toContainText('Wednesday');
        await page.goto('/campus.html#historial');
        const file = await downloadBy(page, page.locator('[data-letter="campo"]'));
        expect(file.suggestedFilename()).toBe('solara-enrollment-campo.pdf');
        const text = await pdfText(file);
        expect(text).toContain('To whom it may concern:');
        expect(text).toContain('not an official accreditation');
    });
});
