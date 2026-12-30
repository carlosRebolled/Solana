// Lo que cada estudiante hace con su calendario: escribir en un día, corregir, mover, repetir, marcar, borrar y deshacer;
// las vistas, los filtros, las tareas y las llamadas en su día, el teléfono y la impresión. Corre sin servidor (demostración).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockServer, owned, paid } from './micampus-server.mjs';

// Siempre el mismo día, a mediodía de Costa Rica: miércoles 23 de diciembre de 2026.
const NOW = new Date('2026-12-23T18:00:00Z');
const KEY = 'solara-demo-calendar';
test.use({ timezoneId: 'America/Costa_Rica' });
test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

const item = (id, title, date, extra = {}) => ({ id, kind: 'note', title, date, color: 'sand', ...extra });
async function open(page, { entries = [], prefs = {}, hash = '#calendar', lang = 'es', call = false } = {}) {
    await page.addInitScript(([key, list, saved, language]) => {
        if (localStorage.getItem('listo')) return;
        for (const [name, value] of Object.entries({ listo: '1', 'solara-demo-session': '{"account":"demo"}', 'solara-referral-off': '1', 'solara-language': JSON.stringify([language]), 'solara-demo-prefs': JSON.stringify(saved), [key]: JSON.stringify(list) })) localStorage.setItem(name, value);
    }, [KEY, entries, prefs, lang]);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#cal-grid')).toBeVisible();
    await expect(page.locator('#cal-tray')).toContainText(lang === 'es' ? /cómo te sientes|Mostrar \d+ más/ : 'how you feel'); // las tareas ya llegaron
    // Una llamada de ejemplo, tal como la entrega quien las programa.
    if (call) await page.evaluate(async () => {
        const dates = await import('./js/campus-dates.js');
        dates.addDates('calls', () => [{ id: 'call:1', date: '2026-12-28', at: new Date('2026-12-28T20:00:00Z'), end: new Date('2026-12-28T20:30:00Z'), kind: 'call', title: 'Elegir mi próximo curso', text: 'Videollamada', href: '#chat', done: false, late: false, link: 'https://meet.example.com/abc' },
            { id: 'call:2', date: '2026-12-29', at: new Date('2026-12-29T20:00:00Z'), kind: 'call', title: 'Enlace raro', text: '', href: '#chat', done: false, late: false, link: 'javascript:alert(1)' }]);
        dates.datesChanged();
    });
}
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), KEY);
const day = (page, key) => page.locator(`[data-cal-day="${key}"]`);
const cell = (page, key) => page.locator(`[data-cal-cell="${key}"]`);
const editor = (page) => page.locator('.cal-editor');
const undo = (page) => page.locator('.campus-toast [data-cal-undo]');

test('escribir en un día: un clic, el título y Enter; el cursor vuelve al día', { tag: '@esencial' }, async ({ page }) => {
    await open(page);
    await day(page, '2026-12-25').click();
    await expect(editor(page).locator('[name="title"]')).toBeFocused();
    await page.keyboard.type('Caminata con los niños');
    await expect(cell(page, '2026-12-25')).toContainText('Caminata con los niños'); // se ve en su día mientras se escribe
    expect(await saved(page)).toHaveLength(0);
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveCount(0);
    await expect(day(page, '2026-12-25')).toBeFocused();
    await expect(page.locator('#cal-day')).toContainText('Caminata con los niños');
    expect(await saved(page)).toMatchObject([{ kind: 'note', title: 'Caminata con los niños', date: '2026-12-25' }]);
    // Desde el teclado, Enter en el día abre lo mismo; vacío se cierra sin preguntar.
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expect(day(page, '2026-12-25')).toBeFocused();
    // Deshacer con Ctrl + Z.
    await page.keyboard.press('Control+z');
    await expect(page.locator('#cal-day')).not.toContainText('Caminata');
    expect(await saved(page)).toHaveLength(0);
});

test('un clic afuera guarda lo que ya tiene título y no abre otro día; el texto se muestra tal cual', async ({ page }) => {
    await open(page);
    await day(page, '2026-12-08').click();
    await page.keyboard.type('Ver <b>aves</b>');
    await day(page, '2026-12-14').click();
    await expect(editor(page)).toHaveCount(0);
    await expect(cell(page, '2026-12-08')).toContainText('Ver <b>aves</b>');
    expect(await saved(page)).toHaveLength(1);
    await undo(page).click();
    await expect(cell(page, '2026-12-08')).not.toContainText('aves');
});

test('un evento con hora, repetición, curso, color y detalle; lo que falta se dice en su lugar', async ({ page }) => {
    await open(page);
    await page.locator('.cal-new').click();
    const box = editor(page);
    await box.getByRole('button', { name: 'Guardar' }).click();
    await expect(box.locator('.cal-form-problem')).toHaveText('Escribe un título para guardarlo.');
    await box.locator('.cal-kinds label', { hasText: 'Evento' }).click();
    await box.locator('[name="title"]').fill('Grupo de estudio');
    await box.getByRole('button', { name: 'Más opciones' }).click();
    await box.getByRole('button', { name: 'Poner hora' }).click();
    await box.locator('[name="time"]').fill('18:00');
    await box.locator('[name="end"]').fill('17:00');
    await box.getByRole('button', { name: 'Guardar' }).click();
    await expect(box.locator('.cal-form-problem')).toContainText('va después');
    await box.locator('[name="end"]').fill('19:00');
    await box.locator('[name="repeat"]').selectOption('week');
    await box.locator('[name="course"]').selectOption('campo');
    await box.locator('[name="color"][value="lilac"]').check({ force: true });
    await box.locator('[name="text"]').fill('En la biblioteca');
    await box.getByRole('button', { name: 'Guardar' }).click();
    await expect(box).toHaveCount(0);
    expect(await saved(page)).toMatchObject([{ kind: 'event', title: 'Grupo de estudio', date: '2026-12-23', time: '18:00', end: '19:00', repeat: 'week', course: 'campo', color: 'lilac', text: 'En la biblioteca' }]);
    await expect(cell(page, '2026-12-30')).toContainText('Grupo de estudio');
    await expect(page.locator('#cal-day')).toContainText('cada semana');
});

test('lo que se repite: cambiar solo una vez, borrar de ahí en adelante y deshacer', async ({ page }) => {
    await open(page, { entries: [item('r', 'Regar', '2026-12-04', { kind: 'todo', repeat: 'week' })] });
    await cell(page, '2026-12-11').locator('.cal-event').click();
    await editor(page).locator('[name="title"]').fill('Regar y abonar');
    await page.keyboard.press('Enter');
    const ask = page.locator('dialog.ask[open]');
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: /Solo/ }).click();
    await expect(cell(page, '2026-12-11')).toContainText('Regar y abonar');
    await expect(cell(page, '2026-12-18')).not.toContainText('abonar');
    await expect(ask).toHaveCount(0);
    await expect(day(page, '2026-12-11')).toBeFocused();
    await page.keyboard.press('ArrowDown'); // las flechas llevan el cursor; el día se abre con Enter
    await expect(day(page, '2026-12-18')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator('#cal-day-title')).toContainText('18 de diciembre');
    await page.locator('#cal-day [data-cal-remove]').click();
    await ask.getByRole('button', { name: 'Este y los que siguen' }).click();
    await expect(cell(page, '2026-12-18').locator('.cal-event')).toHaveCount(0);
    await expect(cell(page, '2026-12-25').locator('.cal-event')).toHaveCount(0);
    await expect(cell(page, '2026-12-04').locator('.cal-event')).toHaveCount(1);
    await undo(page).click();
    await expect(cell(page, '2026-12-25')).toContainText('Regar');
});

test('mover: arrastrando a otro día y con Mayús más flechas', async ({ page }) => {
    await open(page, { entries: [item('m', 'Comprar binoculares', '2026-12-15')] });
    await cell(page, '2026-12-30').scrollIntoViewIfNeeded(); // que la página no se mueva con el botón ya apretado
    await cell(page, '2026-12-15').locator('.cal-event').dragTo(cell(page, '2026-12-17'));
    await expect(cell(page, '2026-12-17')).toContainText('Comprar');
    await expect(page.locator('#cal-day-title')).toContainText('17 de diciembre');
    await page.locator('#cal-day .cal-open').focus();
    await page.keyboard.press('Shift+ArrowDown');
    await expect(page.locator('#cal-day-title')).toContainText('24 de diciembre');
    await expect(page.locator('#cal-day .cal-open')).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => (await saved(page))[0].date).toBe('2026-12-25');
});

test('un pendiente se marca hecho y sale de «Por hacer»; uno atrasado sigue ahí', async ({ page }) => {
    await open(page, { entries: [item('t', 'Mandar las fotos', '2026-12-21', { kind: 'todo' })] });
    const tray = page.locator('#cal-tray');
    await expect(tray).toContainText('Mandar las fotos');
    await tray.getByRole('checkbox', { name: /Mandar las fotos/ }).click();
    await expect(tray).not.toContainText('Mandar las fotos');
    await expect(page.locator('[data-cal-chip^="own-t"]')).toHaveAttribute('data-done', '');
    await undo(page).click();
    await expect(tray).toContainText('Mandar las fotos');
});

test('tareas y llamadas en su día: la llamada deja entrar solo con un enlace seguro', async ({ page }) => {
    await open(page, { call: true });
    await expect(day(page, '2026-12-28')).toHaveAttribute('aria-label', /Llamada con el equipo: Elegir mi próximo curso/);
    await cell(page, '2026-12-28').locator('.cal-event').click();
    const peek = page.locator('.cal-peek');
    await expect(peek.getByRole('link', { name: /Entrar/ })).toHaveAttribute('href', 'https://meet.example.com/abc');
    await page.keyboard.press('Escape');
    await expect(peek).toHaveCount(0);
    await cell(page, '2026-12-29').locator('.cal-event', { hasText: 'Enlace raro' }).click();
    await expect(peek).toBeVisible();
    await expect(peek.locator('a[href^="javascript"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await cell(page, '2026-12-26').locator('.cal-event').first().click();
    await expect(peek.locator('a[href^="#assignment/"]')).toHaveCount(1);
});

test('un día con mucho no estira el mes: su lista se desplaza y se llega a lo último', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { entries: Array.from({ length: 60 }, (_, n) => item(`n${n}`, `Nota ${n}`, '2026-12-23')) });
    await expect(page.locator('#cal-day .cal-rows > li')).toHaveCount(60);
    expect((await cell(page, '2026-12-01').boundingBox()).height).toBeLessThan(230);
    const last = page.locator('#cal-day .cal-rows > li').last();
    await last.getByRole('button').last().focus();
    await expect(last).toBeInViewport();
});

test('las vistas y los filtros se recuerdan; la lista muestra lo del mes', async ({ page }) => {
    await open(page, { entries: [item('n', 'Luna nueva', '2026-12-09'), item('v', 'Cena', '2026-12-26')], call: true });
    await page.getByRole('button', { name: 'Semana', exact: true }).click();
    await expect(page.locator('.cal-week .cal-col')).toHaveCount(7);
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    const list = page.locator('.cal-list');
    await expect(list).toContainText('Cena');
    await expect(list).toContainText('Elegir mi próximo curso');
    await expect(list).not.toContainText('Luna nueva');
    await page.locator('[data-cal-earlier]').click();
    await expect(list).toContainText('Luna nueva');
    await page.locator('[data-cal-group="calls"]').click();
    await expect(list).not.toContainText('Elegir mi próximo curso');
    await page.reload();
    await expect(page.locator('.cal-list')).toContainText('Cena');
    await expect(page.locator('[data-cal-group="calls"]')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-cal-group="*"]').click();
    await expect(page.locator('[data-cal-group="calls"]')).toHaveAttribute('aria-pressed', 'true');
});

test('el archivo para otro calendario lleva lo propio, las tareas y las llamadas', async ({ page }) => {
    await open(page, { entries: [item('a', 'Salida, con capa', '2026-12-26', { kind: 'event', time: '07:30', end: '09:00' }), item('b', 'Regar', '2026-12-24', { repeat: 'month' })], call: true });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.campus-page-head [data-ics], .cal-head [data-ics], [data-ics="*"], [data-ics=""]').first().click()]);
    const text = readFileSync(await download.path(), 'utf8');
    expect(text).toContain('SUMMARY:Salida\\, con capa');
    expect(text).toContain('RRULE:FREQ=MONTHLY');
    expect(text).toContain('Elegir mi próximo curso');
    expect(text).toMatch(/SUMMARY:.*cuaderno de campo/);
});

test('nextDates entrega lo que viene, en orden y sin lo hecho', async ({ page }) => {
    await open(page, { entries: [item('x', 'Mañana', '2026-12-24'), item('y', 'Hecho', '2026-12-24', { kind: 'todo', done: ['2026-12-24'] })], call: true });
    const next = await page.evaluate(async () => (await import('./js/campus-calendar.js')).nextDates(3).map(({ date, title }) => [date, title]));
    expect(next).toHaveLength(3);
    expect(next[0]).toEqual(['2026-12-24', 'Mañana']);
    expect(next.flat()).not.toContain('Hecho');
    expect(next.map(([date]) => date)).toEqual(next.map(([date]) => date).sort());
});

test('lo que se agrega en otra pestaña aparece aquí', async ({ page, context }) => {
    await open(page);
    const other = await context.newPage();
    await other.goto('/campus.html');
    await other.evaluate(([key, list]) => localStorage.setItem(key, JSON.stringify(list)), [KEY, [item('o', 'Desde otra pestaña', '2026-12-22')]]);
    await expect(cell(page, '2026-12-22')).toContainText('Desde otra pestaña');
});

test('con cuenta, lo propio se guarda en ella y vuelve en otro navegador', { tag: '@esencial' }, async ({ page, browser }) => {
    const server = await mockServer(page, { enrollments: [owned('campo')], purchases: [paid('campo')] });
    await page.goto('/campus.html#calendar');
    await day(page, '2026-12-25').click();
    await page.keyboard.type('Caminata');
    await page.keyboard.press('Enter');
    await expect.poll(() => JSON.parse(server.state[KEY] ?? '[]').map((entry) => entry.title)).toEqual(['Caminata']);
    const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
    const again = await other.newPage();
    await again.clock.setFixedTime(NOW);
    await mockServer(again, { enrollments: [owned('campo')], purchases: [paid('campo')], state: server.state });
    await again.goto('/campus.html#calendar');
    await expect(cell(again, '2026-12-25')).toContainText('Caminata');
    await other.close();
});

test('en inglés, escribir y deshacer', async ({ page }) => {
    await open(page, { lang: 'en' });
    await day(page, '2026-12-25').click();
    await page.keyboard.type('Hike');
    await page.keyboard.press('Enter');
    await expect(page.locator('.campus-toast[data-key="calendar"]')).toContainText('Added to Friday, December 25.');
    await undo(page).click();
    await expect(cell(page, '2026-12-25')).not.toContainText('Hike');
});

test('al imprimir salen los títulos completos, sin botones ni formularios', async ({ page }) => {
    await open(page, { entries: [item('p', 'Una nota con un título bastante largo para leer en papel', '2026-12-23')] });
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#cal-day')).toContainText('bastante largo');
    await expect(page.locator('#cal-day .cal-open')).toBeVisible();
    await expect(page.locator('.cal-new')).toBeHidden();
    await expect(page.locator('#cal-day [data-cal-remove]')).toBeHidden();
});

// Meses de cuatro, cinco y seis semanas, vacíos y llenos: nada se sale y las dos columnas terminan a la misma altura.
for (const [month, weeks] of [['2027-02-10', 4], ['2026-12-23', 5], ['2027-05-12', 6]]) for (const full of [false, true]) test(`mes de ${weeks} semanas ${full ? 'lleno' : 'vacío'}: sin huecos ni desbordes`, async ({ page }) => {
    const prefix = month.slice(0, 8);
    const entries = full ? Array.from({ length: 24 }, (_, index) => item(`f${index}`, `Algo que hacer número ${index}`, `${prefix}${String((index % 12) + 5).padStart(2, '0')}`, { kind: ['note', 'event', 'todo'][index % 3] })) : [];
    await open(page, { entries, hash: `#calendar/${month}` });
    await expect(page.locator('.cal-grid tbody tr')).toHaveCount(weeks);
    for (const [width, height] of [[1440, 900], [1100, 800], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(250);
        const seen = await page.evaluate(() => {
            const box = (selector) => document.querySelector(selector).getBoundingClientRect();
            const [grid, legend, side, cal] = ['.cal-grid', '#cal-legend', '.cal-side', '.cal-month'].map(box);
            return { overflow: document.documentElement.scrollWidth - innerWidth, below: legend.top - grid.bottom, columns: side.left > cal.right ? Math.abs(side.bottom - cal.bottom) : 0, cut: [...document.querySelectorAll('.cal-events')].filter((node) => node.offsetParent && node.getBoundingClientRect().bottom > node.closest('[data-cal-cell]').getBoundingClientRect().bottom + 1).length };
        });
        expect(seen.overflow, `${width}`).toBeLessThanOrEqual(0);
        expect(seen.below, `${width}`).toBeLessThan(32);
        expect(seen.columns, `${width}`).toBeLessThan(3);
        expect(seen.cut, `${width}`).toBe(0);
    }
});

test.describe('teléfono', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('tocar un día muestra lo suyo; agregar abre una hoja que se cierra tocando afuera', async ({ page }) => {
        await open(page, { entries: [item('m', 'Cena', '2026-12-26')] });
        await day(page, '2026-12-26').tap();
        await expect(editor(page)).toHaveCount(0);
        await expect(page.locator('#cal-day-title')).toBeInViewport();
        await expect(page.locator('#cal-day')).toContainText('Cena');
        await page.locator('#cal-day .cal-add').tap();
        const sheet = page.locator('.cal-editor.is-sheet');
        await expect(sheet).toBeVisible();
        await expect.poll(async () => { const box = await sheet.boundingBox(); return [box.width, Math.round(box.y + box.height)]; }).toEqual([390, 844]); // sube y queda pegada abajo
        await page.keyboard.type('Llevar pan');
        await page.keyboard.press('Enter');
        await expect(sheet).toHaveCount(0);
        await expect(page.locator('#cal-day')).toContainText('Llevar pan');
        await page.locator('#cal-day .cal-add').tap();
        await page.touchscreen.tap(200, 90);
        await expect(sheet).toHaveCount(0);
        // Lo que se toca con el dedo mide al menos 40 px de alto.
        const small = await page.locator('#cal-day button:not(.cal-open), .cal-nav button, #cal-legend button').evaluateAll((nodes) => nodes.filter((node) => node.getBoundingClientRect().height < 40).map((node) => node.textContent.trim() || node.ariaLabel));
        expect(small).toEqual([]);
    });
});
