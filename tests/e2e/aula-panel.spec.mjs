// El aula con el panel al lado: notas sobre el video, temario en forma de sendero, un aviso a la vez y el cierre de la clase y del
// curso. Lo demás del aula (avance, servidor, certificados) está en aula.spec.mjs.
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';

const open = async (page, { hash = '#course/campo/1', progress = [], items = {}, lang = 'es', size = null } = {}) => {
    if (size) await page.setViewportSize(size);
    await page.addInitScript(([progress, items, lang]) => {
        if (sessionStorage.getItem('prueba')) return;
        sessionStorage.setItem('prueba', '1');
        localStorage.setItem('solara-demo-session', '{"account":"demo"}');
        localStorage.setItem('solara-demo-progress', JSON.stringify(progress));
        if (lang === 'en') localStorage.setItem('solara-language', '["en"]');
        for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
    }, [progress, items, lang]);
    await page.goto(`/campus.html${hash}`);
    await page.waitForFunction(() => !document.getElementById('ws-player') || document.getElementById('ws-player').readyState >= 1 || document.getElementById('ws-player').error);
};
const play = (page, from = 0) => page.locator('#ws-player').evaluate((video, from) => { video.muted = true; video.currentTime = from; return video.play(); }, from);
const paused = (page) => page.locator('#ws-player').evaluate((video) => video.paused);
const finish = (page) => page.locator('#ws-player').evaluate((video) => { video.muted = true; video.currentTime = video.duration - 0.3; return video.play(); });
const marks = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-marks') ?? '[]'));
const mark = (id, time, text) => ({ id, course: 'campo', lesson: 0, time, text, at: 1 });
const box = (page, selector) => page.locator(selector).first().boundingBox();
const apart = (a, b) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;

test('se toman notas viendo el video: escribir lo detiene, guardar lo sigue, y la nota se corrige', async ({ page }) => {
    await open(page);
    await play(page, 2);
    await page.keyboard.press('b');
    await expect(page.locator('#mark-text')).toBeFocused();
    expect(await paused(page)).toBe(true);
    await expect(page.locator('#ws-player')).toBeInViewport({ ratio: 0.95 });
    await page.keyboard.type('Huellas junto al río');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mark-list .mark-text')).toHaveText('Huellas junto al río');
    await expect(page.locator('#aula-live')).toContainText('Nota guardada en 0:02');
    expect(await paused(page)).toBe(false);
    await expect(page.locator('.aula-dots i')).toHaveCount(1);
    // El lápiz: Escape la deja igual y Enter guarda, con el mismo minuto.
    const [before] = await marks(page);
    await page.locator('[data-edit-mark]').click();
    await page.locator('#mark-edit-text').fill('Otra cosa');
    await page.keyboard.press('Escape');
    await expect(page.locator('#mark-list .mark-text')).toHaveText('Huellas junto al río');
    await expect(page.locator('[data-edit-mark]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.locator('#mark-edit-text').fill('Huellas de <b>tapir</b>');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mark-list .mark-text')).toHaveText('Huellas de <b>tapir</b>');
    expect(await marks(page)).toEqual([{ ...before, text: 'Huellas de <b>tapir</b>' }]);
});

test('en el celular la nota se escribe sobre el video y Escape la cancela', async ({ page }) => {
    await open(page, { size: { width: 390, height: 844 } });
    await play(page, 2);
    await page.locator('#ws-note-at').click();
    await expect(page.locator('#quick-text')).toBeFocused();
    expect(await paused(page)).toBe(true);
    await page.keyboard.type('Una idea');
    await page.keyboard.press('Escape');
    await expect(page.locator('#aula-quick')).toBeHidden();
    expect(await marks(page)).toEqual([]);
    expect(await paused(page)).toBe(false);
    await page.locator('#ws-note-at').click();
    await page.keyboard.type('Otra idea');
    await page.locator('#aula-quick [type="submit"]').click();
    await expect(page.locator('#tab-ws-notas .tab-count')).toHaveText('1');
    expect((await marks(page))[0].text).toBe('Otra idea');
});

test('los puntos de la barra dicen su nota y un clic cae en su minuto', async ({ page }) => {
    await open(page, { items: { 'solara-demo-marks': [mark('a', 3.4, 'El guía mira el viento')] } });
    const dot = await box(page, '.aula-dots i');
    await page.mouse.move(dot.x + dot.width / 2 + 3, dot.y + dot.height / 2);
    await expect(page.locator('.aula-peek')).toHaveText('0:03El guía mira el viento');
    await page.mouse.click(dot.x + dot.width / 2 + 3, dot.y + dot.height / 2);
    await expect.poll(() => page.locator('#ws-player').evaluate((video) => video.currentTime)).toBeCloseTo(3.4, 2);
});

test('en el celular el temario está a un toque, debajo del video, y se cierra igual', async ({ page }) => {
    await open(page, { size: { width: 360, height: 740 } });
    const tab = page.locator('#outline-tab-lessons');
    await expect(tab).toBeInViewport({ ratio: 1 });
    await expect(tab).toHaveAttribute('aria-expanded', 'false');
    await tab.click();
    await expect(tab).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.ws-lessons a').first()).toBeInViewport();
    const [stage, sheet] = [await box(page, '.aula-stage'), await box(page, '.ws-side')];
    expect(sheet.y).toBeGreaterThanOrEqual(stage.y + stage.height - 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await tab.click();
    await expect(page.locator('.ws-lessons a').first()).toBeHidden();
    await page.locator('#tab-ws-notas').click();
    await expect(page.locator('#mark-text')).toBeVisible();
    await page.locator('[data-side-close]').click();
    await expect(page.locator('#mark-text')).toBeHidden();
    await expect(page.locator('#tab-ws-notas')).toBeFocused();
});

test('con el celular acostado, el video, sus controles y el temario caben sin bajar', async ({ page }) => {
    await open(page, { size: { width: 844, height: 390 } });
    for (const selector of ['.aula-stage', '.aula-controls', '#outline-title']) await expect(page.locator(selector)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(844);
});

for (const many of [2, 40]) {
    test(`con ${many} clases las dos columnas terminan igual y la clase actual queda a la vista`, async ({ page }) => {
        await page.route('**/js/data.js', async (route) => {
            const response = await route.fetch();
            await route.fulfill({ response, body: `${await response.text()}\n{ const { lessons } = courses.find((course) => course.id === 'campo'); while (lessons.length < ${many}) lessons.push(['Clase ' + (lessons.length + 1), 'Resumen']); const english = englishCourses.campo[2]; while (english.length < ${many}) english.push(['Lesson ' + (english.length + 1), 'Summary']); }` });
        });
        await open(page, { hash: `#course/campo/${many}`, progress: ['campo:0'] });
        await expect(page.locator('.ws-lessons [aria-current="step"]')).toBeInViewport({ ratio: 1 });
        const [main, side] = [await box(page, '.ws-main'), await box(page, '.ws-outline')];
        expect(Math.abs(main.y + main.height - side.y - side.height)).toBeLessThanOrEqual(1);
        expect(Math.abs(main.y - side.y)).toBeLessThanOrEqual(1);
    });
}

test('completar una clase avisa una sola vez, sin tapar el video, los controles ni el temario', async ({ page }) => {
    await open(page);
    await page.locator('#ws-complete').click();
    const toast = page.locator('.campus-toast');
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText('Clase completada');
    await expect(toast).toContainText('Llevas 1 de 2 · +10 créditos');
    const place = await toast.boundingBox();
    for (const selector of ['.aula-stage', '.aula-buttons', '.ws-outline', '#ws-complete']) expect(apart(place, await box(page, selector)), selector).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    const tall = await toast.boundingBox();
    for (const selector of ['.aula-stage', '.aula-buttons', '.ws-outline', '.aula-bar']) expect(apart(tall, await box(page, selector)), selector).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    const small = await toast.boundingBox();
    for (const selector of ['.aula-stage', '.ws-side', '.aula-bar']) expect(apart(small, await box(page, selector)), selector).toBe(true);
});

test('al terminar el curso sale una sola ventana con el certificado, el sello, lo que falta y el curso que sigue', { tag: '@esencial' }, async ({ page }) => {
    await open(page, { hash: '#course/campo/2', progress: ['campo:0'] });
    await expect(page.locator('.campus-toast')).toHaveCount(1);
    await page.locator('.toast-close').click();
    await passExam(page);
    await page.reload();
    await expect(page.locator('#ws-complete')).toBeVisible();
    await finish(page);
    const dialog = page.locator('#finish-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('h2')).toHaveText('Terminaste Fundamentos de trabajo de campo');
    await expect(dialog.locator('canvas')).toBeVisible();
    await expect(dialog.locator('.ps-visa')).toContainText('Fundamentos de trabajo de campo');
    await expect(dialog).toContainText('Te quedan 2 tareas por entregar. No cambian tu certificado.');
    await expect(dialog).toContainText('Ganaste');
    await expect(dialog.locator('.fin-next a')).toHaveAttribute('href', /^#catalog\//);
    await expect(page.locator('.campus-toast')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#ws-ended')).toContainText('Terminaste todas las clases del curso.');
    await expect(page.locator('#ws-ended a').first()).toBeFocused();
    // Desmarcarla y volver a completarla no repite la fiesta.
    await page.locator('#ws-complete').click();
    await page.locator('#ws-complete').click();
    await expect(page.locator('.campus-toast')).toContainText('Clase completada');
    await expect(dialog).toHaveCount(0);
});

test('si queda una clase sin hacer lo dice, y «Siguiente» lleva a ella', async ({ page }) => {
    await open(page, { hash: '#course/campo/2' });
    await expect(page.locator('.ws-actions .is-next')).toHaveText('Ir a la clase 1');
    await finish(page);
    const card = page.locator('#ws-ended');
    await expect(card).toContainText('Te falta la clase 1');
    await expect(card).not.toContainText('Terminaste');
    await expect(card.locator('.btn-primary')).toHaveAttribute('href', '#course/campo/1');
    await expect(page.locator('#finish-dialog')).toHaveCount(0);
    // La tarjeta vive dentro del video y ahí se lee completa, también en un celular.
    await page.setViewportSize({ width: 360, height: 740 });
    const [stage, paper] = [await box(page, '.aula-stage'), await box(page, '.cierre')];
    expect(paper.y).toBeGreaterThanOrEqual(stage.y);
    expect(paper.y + paper.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
});

test('«solo el video y mis notas» esconde el temario, se recuerda y la nota se escribe en el video', async ({ page }) => {
    await open(page, { lang: 'en' });
    await page.keyboard.press('t');
    await expect(page.locator('.ws-outline')).toBeHidden();
    await expect(page.locator('#ws-theater')).toHaveAttribute('aria-label', 'Show the outline again');
    await page.keyboard.press('b');
    await expect(page.locator('#quick-text')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.locator('#ws-play')).toBeVisible();
    await expect(page.locator('.ws-outline')).toBeHidden();
    await page.locator('#ws-theater').click();
    await expect(page.locator('.ws-outline')).toBeVisible();
});

test('el botón grande conserva su verde y, con el video andando, no guarda el foco', async ({ page }) => {
    await open(page);
    const big = page.locator('#ws-big-play');
    await big.hover();
    await expect(big).toHaveCSS('background-color', 'rgb(200, 223, 126)');
    await page.locator('#ws-player').evaluate((video) => { video.muted = true; });
    await big.press('Enter');
    await expect(big).toBeHidden();
    await expect(page.locator('#ws-play')).toBeFocused();
});

test('la pregunta al equipo empieza con el minuto o con la nota, sin pisar lo escrito', async ({ page }) => {
    await open(page, { items: { 'solara-demo-marks': [mark('a', 3.4, 'El guía mira el viento')] } });
    await page.locator('#ws-player').evaluate((video) => { video.currentTime = 7; });
    await expect(page.locator('#ws-time')).toHaveText('0:07');
    await page.locator('.aula-ask').click();
    const text = page.locator('#chat-panel textarea');
    await expect(text).toHaveValue('En el minuto 0:07 del video: ');
    await page.keyboard.press('Escape');
    await page.locator('#tab-ws-notas').click();
    await page.locator('.mark-tools [data-open-chat]').click();
    await expect(text).toHaveValue('Sobre mi nota en 0:03 («El guía mira el viento»): ');
    await text.fill('Mi pregunta');
    await page.keyboard.press('Escape');
    await page.locator('.aula-ask').click();
    await expect(text).toHaveValue('Mi pregunta');
});

test('un curso que no es suyo muestra qué trae y un solo botón principal', async ({ page }) => {
    await open(page, { hash: '#course/biodiversidad/1' });
    await expect(page.locator('#view-title')).toHaveText('Observación de biodiversidad');
    await expect(page.locator('.course-door')).toContainText('Abre el 30 de enero de 2027');
    await expect(page.locator('.course-door-plan li')).toHaveCount(2);
    await expect(page.locator('.course-door .btn-primary:not(.btn-small)')).toHaveAttribute('href', '#catalog/biodiversidad');
    await page.goto('/lesson.html?course=biodiversidad&lesson=1');
    await expect(page.locator('.pl-lock-icon svg')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
});

test('en pantalla completa la nota se escribe sobre el video y las letras no lo mueven', async ({ page }) => {
    await open(page);
    await play(page, 1);
    await page.locator('#ws-full').click();
    await page.waitForFunction(() => document.fullscreenElement);
    await page.locator('#ws-note-at').click();
    await expect(page.locator('#quick-text')).toBeFocused();
    expect(await page.evaluate(() => document.fullscreenElement.contains(document.getElementById('quick-text')))).toBe(true);
    const time = await page.locator('#ws-player').evaluate((video) => video.currentTime);
    await page.keyboard.type('hello');
    expect(await page.locator('#ws-player').evaluate((video) => video.currentTime)).toBe(time);
    await page.keyboard.press('Enter');
    await expect(page.locator('#aula-quick')).toBeHidden();
    expect((await marks(page)).map(({ text }) => text)).toEqual(['hello']);
    expect(await paused(page)).toBe(false);
});

test('notas: «Todavía no hay notas» se lee sobre el papel en todos los colores', async ({ page }) => {
    for (const theme of ['light', 'dark', 'coffee', 'black']) {
        await page.addInitScript((theme) => localStorage.setItem('solara-theme', theme), theme);
        await page.goto('about:blank'); // la misma dirección con # no recarga la página
        await open(page);
        await page.locator('main').getByRole('tab', { name: 'Notas' }).click();
        const empty = page.locator('#mark-empty');
        await expect(empty).toBeVisible();
        // Sin caja propia: detrás queda el papel claro de la hoja, con el que se eligió ese gris.
        await expect(empty, theme).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(page.locator('#ws-notas'), theme).toHaveCSS('background-color', 'rgb(243, 245, 237)');
        await expect(empty, theme).toHaveCSS('color', 'rgb(60, 91, 83)');
    }
});
