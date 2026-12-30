// El cuaderno del campus: «Mis salidas» (la doble página, el registro y su PDF), «Mis notas», la hoja de campo en Materiales y en
// los artículos, y el chat en la barra del aula. Con el servidor simulado de micampus-server.mjs o en la demostración.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockServer, owned, progress } from './micampus-server.mjs';
import { answerAsk } from './ask.mjs';

const NOW = new Date('2026-12-23T18:00:00Z');
const OUTINGS = 'solara-demo-outings';
test.use({ timezoneId: 'America/Costa_Rica' });
test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

const river = { id: 'rio', date: '2026-12-21', start: '06:40', end: '09:10', place: 'Sendero del río', weather: ['cloudy'], course: 'campo', goal: 'Mirar la orilla', seen: 'Dos garzas en la orilla.', ideas: '¿Buscan peces?', measures: [['Garzas', '2']], next: '¿Vuelven las garzas?' };
const lagoon = { id: 'laguna', date: '2025-11-02', place: 'Laguna', seen: 'Musgo en la sombra.' };
const park = { id: 'parque', date: '2026-10-05', start: '16:00', end: '17:00', place: 'Parque', seen: 'Tres hojas distintas.' };
const hill = { id: 'cerro', date: '2026-09-01', place: 'Cerro', seen: 'Mucha neblina.' };
const four = JSON.stringify([river, park, hill, lagoon]);

async function open(page, hash, options = {}) {
    const server = await mockServer(page, { enrollments: [owned('campo'), owned('biodiversidad')], ...options });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title, #out-place').first()).toBeVisible();
    return server;
}
const downloadBy = async (page, locator) => { const [download] = await Promise.all([page.waitForEvent('download'), locator.click()]); return download; };
const pdfText = async (download) => [...readFileSync(await download.path()).toString('latin1').matchAll(/<([0-9a-f]+)> Tj/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(' ').replace(/\s+/g, ' ');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const saved = (server) => JSON.parse(server.state[OUTINGS] ?? '[]');

test('salidas: la primera vez se ve una página de ejemplo que no se guarda, y la nueva solo existe al escribir', { tag: '@esencial' }, async ({ page }) => {
    const server = await open(page, '#outings');
    await expect(page.locator('.book-tag')).toHaveText('Ejemplo');
    await page.getByRole('link', { name: 'Anotar mi primera salida' }).click();
    await expect(page.locator('#out-date')).toHaveValue('2026-12-23');
    await expect(page.locator('[data-out-status]')).toHaveText('Se guarda en tu cuenta mientras escribes.');
    // Salir sin escribir no deja una página vacía.
    await page.locator('.out-head a').click();
    await expect(page.locator('.book-tag')).toBeVisible();
    expect(server.state[OUTINGS]).toBeUndefined();

    await page.getByRole('link', { name: 'Anotar mi primera salida' }).click();
    await page.locator('#out-place').fill('Sendero <b>del río</b>');
    await page.locator('.book-sky label', { hasText: 'Lluvia' }).click();
    await page.locator('#out-seen').fill('Dos garzas.\nAgua clara.');
    await page.locator('[data-measure="0"]').fill('Garzas');
    await page.locator('[data-value="0"]').fill('2');
    await page.locator('[data-measure="1"]').fill('Ancho');
    await expect(page.locator('[data-measures] li')).toHaveCount(3); // siempre queda un renglón libre
    await expect(page.locator('[data-out-status]')).toHaveText('Guardada en tu cuenta.');
    await expect(page.locator('#view-title')).toHaveText('Sendero <b>del río</b>');
    expect(saved(server)).toHaveLength(1);
    expect(saved(server)[0]).toMatchObject({ place: 'Sendero <b>del río</b>', weather: ['rain'], seen: 'Dos garzas.\nAgua clara.', measures: [['Garzas', '2'], ['Ancho', '']] });
    await page.reload();
    await expect(page.locator('#out-seen')).toHaveValue('Dos garzas.\nAgua clara.');
    await page.locator('.out-head a').click();
    await expect(page.locator('.out-latest')).toContainText('Sendero <b>del río</b>');
});

test('salidas: con teclado se llena una página y Enter no la envía', async ({ page }) => {
    await open(page, '#outings/new');
    await page.locator('#out-place').focus();
    await page.keyboard.type('Parque');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#outings\//);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(page.locator('[data-sky="sunny"]')).toBeChecked();
});

test('salidas: al volver a un lugar aparece la pregunta que quedó', async ({ page }) => {
    await open(page, '#outings/new', { state: { [OUTINGS]: JSON.stringify([river]) } });
    await page.locator('#out-place').fill('sendero del RIO');
    await expect(page.locator('#out-back')).toContainText('Ya estuviste aquí el 21 de diciembre');
    await expect(page.locator('#out-back q')).toHaveText('¿Vuelven las garzas?');
    await page.locator('#out-back a').click();
    await expect(page.locator('#out-place')).toHaveValue('Sendero del río');
});

test('salidas: lista por año, búsqueda y filtro por curso', async ({ page }) => {
    await open(page, '#outings', { state: { [OUTINGS]: four } });
    await expect(page.locator('.out-sum')).toHaveText('4 salidas · 4 lugares · 3 h 30 min en el campo');
    await expect(page.locator('.out-year h2')).toHaveText(['2026', '2025']);
    await page.locator('#out-q').fill('MÚSGO');
    await expect(page.locator('.out-row')).toHaveCount(1);
    await page.locator('#out-q').fill('zzz');
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(page.locator('#out-q')).toBeFocused();
    await page.locator('#out-filter').selectOption('campo');
    await expect(page.locator('.out-row')).toHaveCount(1);
    await expect(page.locator('.out-row')).toContainText('Sendero del río');
});

test('salidas: borrar pide confirmación y se puede deshacer', async ({ page }) => {
    const server = await open(page, '#outings/rio', { state: { [OUTINGS]: four } });
    await answerAsk(page);
    await page.locator('[data-out-remove]').click();
    await expect(page.locator('.out-latest')).toContainText('Parque');
    await expect.poll(() => saved(server).map(({ id }) => id)).not.toContain('rio');
    await page.locator('[data-out-undo]').click();
    await expect(page.locator('#out-seen')).toHaveValue('Dos garzas en la orilla.');
    await expect.poll(() => saved(server).map(({ id }) => id)).toContain('rio');
});

test('salidas: lo que se anota a la vez en otra pestaña no se pierde', async ({ page, context }) => {
    await open(page, '#outings/rio', { state: { [OUTINGS]: JSON.stringify([river]) } });
    await page.locator('#out-ideas').fill('¿Buscan peces? Creo que sí.');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), OUTINGS)).toContain('Creo que sí');
    await page.evaluate((key) => {
        const list = JSON.parse(localStorage.getItem(key));
        list[0].seen += '\nUna libélula.';
        const old = localStorage.getItem(key);
        localStorage.setItem(key, JSON.stringify(list));
        dispatchEvent(new StorageEvent('storage', { key, oldValue: old, newValue: JSON.stringify(list) }));
    }, OUTINGS);
    await expect(page.locator('#out-seen')).toHaveValue('Dos garzas en la orilla.\nUna libélula.');
    await expect(page.locator('#out-ideas')).toHaveValue('¿Buscan peces? Creo que sí.');
});

test('salidas: la página y el registro se bajan en PDF con el texto adentro', async ({ page }) => {
    await open(page, '#outings/rio', { state: { [OUTINGS]: four } });
    const one = await downloadBy(page, page.locator('[data-out-pdf]'));
    expect(one.suggestedFilename()).toBe('solara-salida-2026-12-21.pdf');
    const text = await pdfText(one);
    for (const part of ['Hoja de campo', 'Sendero del río', 'Dos garzas en la orilla.', 'Garzas', 'Solara no lo verificó.']) expect(text, part).toContain(part);
    await page.goto('/campus.html#outings');
    await page.locator('[data-out-record]').click();
    const dialog = page.locator('.out-record');
    await expect(dialog.locator('[data-total]')).toHaveText('4 de 4 elegidas');
    await dialog.locator('.out-pick label', { hasText: 'Laguna' }).click();
    await dialog.locator('.out-full-pages').click();
    const record = await downloadBy(page, dialog.locator('[data-make]'));
    expect(record.suggestedFilename()).toBe('solara-registro-de-campo.pdf');
    const cover = await pdfText(record);
    for (const part of ['Registro de campo', 'Período', 'Parque', 'Mirar la orilla', 'no verificó las salidas']) expect(cover, part).toContain(part);
    expect(cover).not.toContain('Laguna');
    expect(cover).not.toContain('Tres hojas distintas.');
    await expect(dialog).toHaveCount(0);
});

test('salidas: imprimir saca solo la hoja', async ({ page }) => {
    await page.addInitScript(() => { window.print = () => { window.printed = document.querySelectorAll('.print-pages img').length; }; });
    await open(page, '#outings/rio', { state: { [OUTINGS]: four } });
    await page.locator('[data-out-print]').click();
    await expect.poll(() => page.evaluate(() => window.printed)).toBe(1);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-pages')).toBeVisible();
    await expect(page.locator('#campus-app')).toBeHidden();
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.print-pages')).toHaveCount(0);
});

test('salidas: están en el calendario y en el buscador del campus', async ({ page }) => {
    await open(page, '#calendar/2026-12-21', { state: { [OUTINGS]: four } });
    await expect(page.locator('#campus-main')).toContainText('Salida de campo');
    await expect(page.locator('#campus-main a[href="#outings/rio"]').first()).toBeAttached();
    await page.locator('#campus-q').fill('garzas');
    await expect(page.locator('#campus-results a[href="#outings/rio"]')).toContainText('Sendero del río');
    await page.locator('#campus-q').fill('bitacora');
    await expect(page.locator('#campus-results a[href="#outings"]')).toBeVisible();
});

test('salidas: en el teléfono y con letra grande no se corta nada', async ({ page }) => {
    await open(page, '#outings', { state: { [OUTINGS]: four } });
    for (const [width, size] of [[360, '16px'], [390, '28px'], [768, '16px'], [1440, '28px']]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = value; }, size);
        for (const hash of ['#outings', '#outings/rio']) {
            await page.evaluate((value) => { location.hash = value; }, hash);
            await expect(page.locator(hash === '#outings' ? '.out-latest' : '.out-form')).toBeVisible();
            expect(await overflow(page), `${hash} ${width} ${size}`).toBeLessThanOrEqual(0);
        }
    }
});

// ── Mis notas ──
const NOTES = 'solara-demo-notes';
const MARKS = 'solara-demo-marks';
const CALENDAR = 'solara-demo-calendar';
const note = (id, date, title, extra = {}) => ({ id, kind: 'note', title, date, color: 'sand', ...extra });

test('notas: solo se abre el cuaderno en marcha; el que está en blanco espera en una lista', async ({ page }) => {
    await open(page, '#notes', { state: progress('campo:0') });
    await expect(page.locator('.notes-book')).toHaveCount(1);
    await expect(page.locator('#note-campo')).toBeVisible();
    await page.locator('[data-notes-open="biodiversidad"]').click();
    await expect(page.locator('#note-biodiversidad')).toBeFocused();
    await expect(page.locator('#notes-blank')).toHaveCount(0);
});

test('notas: un comienzo se agrega al final de lo escrito y se guarda', async ({ page }) => {
    const server = await open(page, '#notes', { state: { ...progress('campo:0'), [NOTES]: JSON.stringify({ campo: 'Llevar botas' }) } });
    await page.locator('[data-note-prompt="Mi pregunta"]').first().click();
    await page.keyboard.type('¿Llueve?');
    await expect(page.locator('#note-campo')).toHaveValue('Llevar botas\n\nMi pregunta: ¿Llueve?');
    await expect.poll(() => JSON.parse(server.state[NOTES]).campo).toContain('¿Llueve?');
});

test('notas: las del calendario se ven aquí con enlace a su día, sin escribirse dos veces', async ({ page }) => {
    const entries = [note('a', '2026-12-26', 'Preguntar por la guía'), { ...note('b', '2026-12-27', 'Comprar lápiz'), kind: 'todo' }, ...Array.from({ length: 6 }, (_, index) => note(`c${index}`, `2026-11-0${index + 1}`, `Vieja ${index}`))];
    await open(page, '#notes', { state: { ...progress('campo:0'), [CALENDAR]: JSON.stringify(entries) } });
    const rows = page.locator('[data-day-note]:visible');
    await expect(rows).toHaveCount(5);
    await expect(rows.first().locator('a')).toHaveAttribute('href', '#calendar/2026-12-26');
    await expect(page.locator('#notes-days')).not.toContainText('Comprar lápiz');
    await page.locator('[data-notes-all]').click();
    await expect(rows).toHaveCount(7);
    await page.locator('#notes-q').fill('GUIA');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('.notes-book')).toBeHidden();
    await page.locator('#notes-q').fill('');
    await page.locator('[data-notes-kind="days"]').click();
    await expect(page.locator('.notes-book')).toBeHidden();
    await expect(rows).toHaveCount(7);
});

test('notas: todo se baja en un PDF, o solo un curso', async ({ page }) => {
    await open(page, '#notes', { state: { ...progress('campo:0'), [NOTES]: JSON.stringify({ campo: 'Llevar botas\nY capa', biodiversidad: 'Mirar aves' }), [MARKS]: JSON.stringify([{ id: 'm', course: 'campo', lesson: 0, time: 4, text: 'Revisar el clima', created: 1 }]), [CALENDAR]: JSON.stringify([note('a', '2026-12-26', 'Preguntar por la guía')]) } });
    const all = await downloadBy(page, page.locator('#notes-pdf'));
    expect(all.suggestedFilename()).toBe('notas-solara.pdf');
    const text = await pdfText(all);
    for (const part of ['Llevar botas', 'Y capa', 'Revisar el clima', 'Clase 1 · 0:04', 'Mirar aves', 'Notas del calendario', 'Preguntar por la guía']) expect(text, part).toContain(part);
    const one = await pdfText(await downloadBy(page, page.locator('[data-notes-pdf="biodiversidad"]')));
    expect(one).toContain('Mirar aves');
    expect(one).not.toContain('Llevar botas');
});

// ── La hoja de campo ──
test('la hoja de campo se baja desde los artículos que la explican, en el idioma de la página', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    for (const post of ['cuaderno-de-campo', 'salida-de-campo-segura']) {
        await page.goto(`/article.html?post=${post}`);
        const card = page.locator('.article-sheet');
        const file = await downloadBy(page, card.getByRole('button', { name: 'Download PDF' }));
        expect(file.suggestedFilename()).toBe('solara-field-sheet.pdf');
        expect(await pdfText(file)).toContain('What I observed');
        await expect(card.locator('[role="status"]')).toHaveText('Sheet downloaded.');
        await expect(card.getByRole('link')).toHaveAttribute('href', './campus.html#outings');
        // La miniatura es la hoja de verdad, no un cuadro en blanco.
        await expect.poll(() => card.locator('canvas').evaluate((canvas) => canvas.width)).not.toBe(340);
    }
    await page.goto('/article.html?post=leer-el-paisaje');
    await expect(page.locator('.article-body')).toBeVisible();
    await expect(page.locator('.article-sheet')).toHaveCount(0);
});

test('materiales: la hoja de campo se imprime y lleva a «Mis salidas»; cabe en todos los anchos', async ({ page }) => {
    await page.addInitScript(() => { window.print = () => { window.printed = document.querySelectorAll('.print-pages img').length; }; });
    await open(page, '#materials');
    for (const width of [360, 600, 768, 1024, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await overflow(page), String(width)).toBeLessThanOrEqual(0); }
    await page.locator('.mat-sheet [data-out-blank]').click();
    await expect.poll(() => page.evaluate(() => window.printed)).toBe(1);
    await page.locator('.mat-sheet a[href="#outings"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mis salidas');
});

// ── El chat en el aula ──
test('en el aula el chat está en la barra, no encima del temario ni de la guía, y ahí vuelve el foco', async ({ page }) => {
    await open(page, '#course/campo/1');
    const button = page.locator('[data-chat-toggle]');
    await expect(page.locator('.chat-launcher')).toBeHidden();
    await expect(button).toHaveAccessibleName('Chat con el equipo');
    await button.click();
    const panel = page.locator('#chat-panel');
    await expect(panel).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    // La barra cabe entera, también en un celular angosto y con la letra grande.
    for (const [width, size] of [[360, '16px'], [390, '16px'], [390, '28px'], [768, '16px'], [901, '28px']]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = value; }, size);
        const cut = await page.locator('.aula-bar').evaluate((bar) => [...bar.querySelectorAll('a, button')].filter((node) => { const { left, right, width: wide } = node.getBoundingClientRect(); return wide && (left < -0.5 || right > innerWidth + 0.5); }).length);
        expect(cut, `${width} ${size}`).toBe(0);
        expect(await overflow(page), `${width} ${size}`).toBeLessThanOrEqual(0);
    }
    // Fuera del aula vuelve el botón de siempre.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => { location.hash = '#home'; });
    await expect(page.locator('.chat-launcher')).toBeVisible();
});

test('salidas: salir apenas se termina de escribir no pierde lo último', async ({ page }) => {
    const server = await open(page, '#outings/rio', { state: { [OUTINGS]: four } });
    await page.locator('#out-seen').fill('Lo último que escribí');
    await page.evaluate(() => { location.hash = '#home'; });
    await expect.poll(() => saved(server).find(({ id }) => id === 'rio')?.seen).toBe('Lo último que escribí');
});
