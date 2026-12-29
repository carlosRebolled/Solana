// Subtítulos, transcripción y práctica de una clase, de punta a punta en la demostración: el panel los guarda y el aula los usa.
import { test, expect } from '@playwright/test';

const VTT = 'WEBVTT\n\n00:00.000 --> 00:04.000\nAntes de salir, define una pregunta.\n\n00:04.000 --> 00:08.000\nElige un lugar y un tiempo.\n\n00:08.000 --> 00:12.000\nAnota la fecha y el clima.\n';
const enter = (page, items = {}) => page.addInitScript((items) => {
    if (sessionStorage.getItem('prueba')) return;
    sessionStorage.setItem('prueba', '1');
    localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' }));
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
}, items);
const captions = (languages) => ({ 'solara-demo-learning': { captions: { 'campo-1': Object.fromEntries(languages.map((language) => [language, { language, vtt: VTT, lines: 3, ends_at: 12, updated_at: 'x' }])) } } });
const lesson = async (page) => { await page.goto('/campus.html#course/campo/1'); await page.waitForFunction(() => document.querySelector('#ws-player')?.readyState >= 1); };
const jump = (page, seconds) => page.locator('#ws-player').evaluate((video, at) => { video.currentTime = at; }, seconds);
const stored = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);

test('sin subtítulos no hay botón ni transcripción; la práctica de ejemplo se responde y se recuerda', async ({ page }) => {
    await enter(page);
    await lesson(page);
    await expect(page.locator('#ws-captions')).toHaveCount(0);
    await expect(page.locator('#tab-ws-texto')).toHaveCount(0);
    await page.getByRole('tab', { name: /Práctica/ }).click();
    const card = page.locator('.ficha');
    await expect(card).toContainText('Ejemplo');
    await expect(card).toContainText('no cambia tu certificado ni tus créditos');
    // Con el teclado: la 1 está mal; se ve cuál era, por qué, y queda para repasar.
    await page.locator('[data-option="0"]').focus();
    await page.keyboard.press('1');
    await expect(card).toContainText('No es esa');
    await expect(page.locator('[data-mark="right"]')).toContainText('Hay charcos');
    await expect(page.locator('[data-next]')).toBeFocused();
    await expect(page.locator('#practica-status')).toContainText('La correcta es');
    await page.keyboard.press('Enter');
    await page.locator('[data-option="0"]').click();
    await expect(card).toContainText('Correcto');
    await page.locator('[data-next]').click();
    await page.locator('[data-draft]').fill('¿Cuántas aves hay a las siete?');
    await page.locator('[data-reveal]').click();
    await expect(card).toContainText('Para comparar');
    await page.locator('[data-knew="true"]').click();
    await page.locator('[data-next]').click();
    await expect(card).toContainText('Acertaste 2 de 3 a la primera.');
    const memory = await stored(page, 'solara-demo-practice');
    expect(Object.values(memory).map((item) => [item.lesson, item.first, item.review])).toEqual([[0, false, true], [0, true, false], [0, true, false]]);
    expect(JSON.stringify(memory)).not.toContain('aves');
    // Repasar solo la que falló. Al acertar ya no queda pendiente, pero «a la primera» no cambia.
    await page.getByRole('button', { name: 'Repasar 1 pregunta' }).click();
    await page.locator('[data-option="1"]').click();
    await page.locator('[data-next]').click();
    await expect(card).toContainText('Acertaste 2 de 3 a la primera.');
    await expect(card).toContainText('No te queda ninguna por repasar');
    // Al volver otro día sigue ahí, y no se completó ninguna clase.
    await page.reload();
    await page.getByRole('tab', { name: /Práctica/ }).click();
    await expect(card).toContainText('Acertaste 2 de 3');
    expect(await stored(page, 'solara-demo-progress') ?? []).toEqual([]);
});

test('subtítulos: el botón y la tecla C los cambian, y la elección se recuerda', async ({ page }) => {
    await enter(page, captions(['es', 'en']));
    await lesson(page);
    const button = page.locator('#ws-captions');
    // Página y video en español: empiezan apagados.
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await jump(page, 5);
    await expect(page.locator('.aula-subs')).toHaveText('Elige un lugar y un tiempo.');
    await page.keyboard.press('c');
    await expect(button).toContainText('English');
    await page.reload();
    await expect(button).toContainText('English');
    await page.locator('body').press('c');
    await expect(button).toContainText('No');
    await expect(page.locator('.aula-subs')).toBeHidden();
    await page.reload();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('transcripción: línea actual, búsqueda sin tildes y salto al minuto', async ({ page }) => {
    await enter(page, captions(['es']));
    await lesson(page);
    await page.locator('#tab-ws-texto').click();
    await jump(page, 5);
    await expect(page.locator('#texto-lines [aria-current="true"]')).toContainText('Elige un lugar');
    await page.locator('#texto-q').fill('fécha');
    await expect(page.locator('#texto-count')).toHaveText('1 línea');
    await expect(page.locator('#texto-lines mark')).toHaveText('fecha');
    await page.locator('#texto-lines li:visible button').click();
    await expect.poll(() => page.locator('#ws-player').evaluate((video) => video.currentTime)).toBeGreaterThan(7.9);
    await page.locator('#texto-q').fill('zzz');
    await expect(page.locator('#texto-count')).toHaveText('Nada coincide con lo que escribiste.');
});

test('al terminar el video se puede practicar en lugar de pasar a la clase siguiente', async ({ page }) => {
    await enter(page, { 'solara-demo-prefs': { autoplay: true } });
    await lesson(page);
    await page.locator('#ws-player').evaluate((video) => { video.muted = true; video.currentTime = video.duration - 0.3; return video.play(); });
    await page.locator('[data-open-practice]').click();
    await expect(page.locator('#ws-practica')).toBeVisible();
    await expect(page.locator('#ws-ended')).toBeHidden();
    await page.waitForTimeout(5500);
    await expect(page).toHaveURL(/#course\/campo\/1$/);
});

test('el panel guarda subtítulos y una pregunta sin perder lo escrito en la clase, y el aula los muestra', async ({ page }) => {
    await page.goto('/admin.html?demo=editor');
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await page.evaluate(() => { location.hash = '#/courses/campo'; });
    await page.locator('[data-id="campo-1"] [data-edit]').click();
    await page.locator('#adm-dialog [name="summary_en"]').fill('Sin guardar todavía');
    await page.locator('[data-cc="es"] [data-captions]').click();
    const sheet = page.locator('dialog.adm-dialog:not(#adm-dialog)');
    await sheet.locator('[data-captions-file]').setInputFiles({ name: 'clase.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:01,000 --> 00:00:05,000\nObservación b\xe1sica\n', 'latin1') });
    await expect(sheet.locator('[data-preview]')).toContainText('Observación básica');
    await sheet.getByRole('button', { name: 'Guardar' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('[data-cc="es"]')).toContainText('1 línea');
    // Una pregunta a medias no se pierde sin preguntar.
    await page.getByRole('button', { name: 'Agregar pregunta' }).click();
    await sheet.locator('[name="prompt_es"]').fill('¿Qué va primero?');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Seguir editando' }).click();
    await sheet.getByRole('button', { name: 'Guardar' }).click();
    await expect(sheet.locator('.adm-error')).toHaveText('Escribe el texto de cada opción, o quita la que sobra.');
    await sheet.locator('[name="option_0_es"]').fill('La fecha');
    await sheet.locator('[name="option_1_es"]').fill('Un dibujo');
    await sheet.locator('[name="answer"][value="0"]').check();
    await expect(sheet.locator('.ficha')).toContainText('La fecha');
    await sheet.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.locator('[data-learn="questions"] li')).toHaveCount(4);
    await expect(page.locator('#adm-dialog [name="summary_en"]')).toHaveValue('Sin guardar todavía');
    await page.evaluate(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await lesson(page);
    await expect(page.locator('#tab-ws-practica')).toContainText('4');
    await page.locator('#tab-ws-texto').click();
    await expect(page.locator('#texto-lines')).toContainText('Observación básica');
});

test.describe('en inglés', () => {
    test('la frase del video de muestra sigue ahí y los subtítulos en inglés salen puestos', async ({ page }) => {
        await enter(page, { ...captions(['en']), 'solara-language': ['en'] });
        await lesson(page);
        await expect(page.locator('.ws-language')).toHaveText('Sample video in Spanish. The lesson text is available in English. Subtitles in English.');
        await expect(page.locator('#ws-captions')).toHaveAttribute('aria-pressed', 'true');
    });
});
