// Panel: las tareas de un curso (bloque, editor y vista previa) y la sección «Entregas». En la versión de demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

async function openPanel(page, role, hash = '') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText(/Hola|Hi/);
    if (hash) await page.evaluate((value) => { location.hash = value; }, hash);
}
const toast = (page, text) => page.locator('.adm-toast', { hasText: text });
const block = (page) => page.locator('#course-work');
const card = (page, number) => page.locator('.work-q').nth(number - 1);
const save = (page) => page.locator('.work-foot [type="submit"]');
const publish = (page) => page.locator('.work-foot [data-publish]');
const menuCount = (page) => page.locator('#adm-nav a[href="#/submissions"] .adm-count');
// Lo que haría una estudiante en el campus de la demostración, en esta misma pestaña.
const handIn = (page, id, { text = null, answers = null, files = [] }) => page.evaluate(async ([task, body, given, names]) => {
    const { demoStudentWork } = await import('/js/demo-coursework.js');
    const who = { id: 'demo-u1', courses: new Map([['campo', { granted: '2026-01-01T00:00:00.000Z', opens: null }]]) };
    for (const name of names) {
        const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
        canvas.getContext('2d').fillStyle = '#2f7d5b';
        canvas.getContext('2d').fillRect(0, 0, 320, 240);
        const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
        await demoStudentWork.addFile(who, task, new File([blob], name, { type: 'image/png' }));
    }
    return (await demoStudentWork.submit(who, task, { text: body, answers: given, client_id: crypto.randomUUID() })).submission;
}, [id, text, answers, files]);

test('un quiz se arma con el teclado, se prueba como estudiante y se publica diciendo a cuántas personas', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, 'editor', '#/courses/campo');
    await expect(block(page).locator('.work-row')).toHaveCount(3);
    await expect(page.locator('.adm-index [data-section="tareas"]')).toContainText('3');
    await block(page).locator('.work-add a', { hasText: 'Quiz' }).click();
    await expect(page.locator('h1')).toHaveText('Quiz nuevo');
    await expect(page.locator('#work-status')).toContainText('Escribe un título');

    await page.locator('[name="title_es"]').fill('Repaso de aves');
    await page.locator('[data-add="single"]').click();
    await expect(card(page, 1).locator('[data-text="text_es"]').first()).toBeFocused();
    await page.keyboard.type('¿Qué ave canta <al amanecer>?');
    await card(page, 1).locator('[data-option]').first().click();
    await page.keyboard.type('El yigüirro');
    await page.keyboard.press('Enter');
    await page.keyboard.type('El búho');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Ninguna');
    await expect(card(page, 1).locator('[data-option-row]')).toHaveCount(3);
    await expect(card(page, 1).locator('[data-q-marks]')).toContainText('Incompleta');
    await card(page, 1).locator('[data-right]').first().check();
    await expect(card(page, 1).locator('[data-q-marks]')).not.toContainText('Incompleta');
    // Falta el inglés, y se dice cuánto.
    await expect(page.locator('#work-langs')).toContainText('Faltan 5 textos en inglés');

    await card(page, 1).locator('[data-option]').last().click();
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('.work-q')).toHaveCount(2);
    await expect(card(page, 2).locator('[data-text="text_es"]').first()).toBeFocused();
    await card(page, 2).locator('[data-type]').selectOption('open');
    await card(page, 2).locator('[data-text="text_es"]').fill('Describe un ave que viste');
    await card(page, 2).locator('[data-points]').fill('2');
    await expect(page.locator('[data-q-size]')).toHaveText('2 preguntas · 3 puntos');

    // Como estudiante: se responde, se ve el resultado y no se guarda nada.
    await page.locator('[data-preview]').click();
    const preview = page.locator('#adm-dialog');
    await expect(preview.locator('.work-ask-text').first()).toContainText('<al amanecer>');
    await preview.locator('.work-choices label', { hasText: 'El búho' }).click();
    await preview.locator('[data-check]').click();
    await expect(preview.locator('.work-verdict').first()).toContainText('Respuesta correcta: El yigüirro');
    await preview.locator('[data-see="en"]').click();
    await expect(preview.locator('.work-verdict').first()).toContainText('Correct answer: El yigüirro');
    await preview.locator('[data-close]').first().click();

    await save(page).click();
    await expect(toast(page, 'Guardado.')).toBeVisible();
    await expect(page).toHaveURL(/#\/courses\/campo\/assignments\/(?!nueva).+/);
    await expect(page.locator('h1')).toHaveText('Repaso de aves');
    await publish(page).click();
    const ask = page.locator('dialog.ask');
    await expect(ask).toContainText('3 personas tienen este curso');
    await expect(ask).toContainText('en un solo idioma');
    await ask.locator('button', { hasText: 'Publicar y avisar' }).click();
    await expect(toast(page, 'Tarea publicada. Le avisamos a 3 personas')).toBeVisible();
    await page.locator('[data-back]').click();
    await expect(block(page).locator('.work-row', { hasText: 'Repaso de aves' })).toContainText('Publicada');
    await expect(block(page).locator('.work-row')).toHaveCount(4);
});

test('pegar varias preguntas, ordenarlas, duplicarlas y quitar una con vuelta atrás', async ({ page }) => {
    await openPanel(page, 'admin', '#/courses/campo/assignments/new?type=quiz');
    await page.locator('[data-paste]').click();
    const box = page.locator('dialog.adm-dialog[open]');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('.adm-error')).toHaveText('Pega al menos una pregunta.');
    await box.locator('textarea').fill('¿Qué ves? (2)\n* Un charco\n- Que llovió\n> Lo segundo se supone.\n\nLos charcos prueban que llovió.\n= falso\n\nSin nada más');
    await expect(box.locator('[data-found]')).toContainText('3 preguntas encontradas');
    await expect(box.locator('[data-found]')).toContainText('correcta: Un charco');
    await box.locator('[type="submit"]').click();
    await expect(box).toBeHidden();
    const titles = () => page.locator('.work-q [data-q-title]').allTextContents();
    await expect.poll(titles).toEqual(['¿Qué ves?', 'Los charcos prueban que llovió.', 'Sin nada más']);
    await card(page, 1).locator('[data-shift="1"]').click();
    await expect.poll(titles).toEqual(['Los charcos prueban que llovió.', '¿Qué ves?', 'Sin nada más']);
    await expect(card(page, 2).locator('[data-shift="1"]')).toBeFocused();
    // Arrastrando: la última, arriba de todo.
    const grip = await card(page, 3).locator('[data-grip]').boundingBox();
    const top = await card(page, 1).boundingBox();
    await page.mouse.move(grip.x + 8, grip.y + 10);
    await page.mouse.down();
    await page.mouse.move(grip.x + 8, top.y + 30, { steps: 8 });
    await page.mouse.move(grip.x + 8, top.y + 4, { steps: 4 });
    await page.mouse.up();
    await expect.poll(titles).toEqual(['Sin nada más', 'Los charcos prueban que llovió.', '¿Qué ves?']);
    await card(page, 3).locator('[data-copy-q]').click();
    await expect(page.locator('.work-q')).toHaveCount(4);
    await card(page, 1).locator('[data-remove-q]').click();
    await expect(page.locator('.work-undo')).toContainText('Quitaste: Sin nada más');
    await page.locator('[data-undo]').click();
    await expect.poll(titles).toEqual(['Sin nada más', 'Los charcos prueban que llovió.', '¿Qué ves?', '¿Qué ves?']);
    // Con algo sin guardar, avisa antes de salir.
    const answer = await answerAsk(page);
    answer.accept = false;
    await page.locator('[data-back]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(page.locator('#work-form')).toBeVisible();
});

test('abrir y mirar una tarea no cuenta como cambio; lo que falta en un idioma se ve y se completa', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'editor', '#/courses/campo/assignments/demo-w1');
    await expect(page.locator('.work-q')).toHaveCount(5);
    await expect(page.locator('#work-langs')).toContainText('Con un idioma basta');
    await page.locator('[data-fold="open"]').click();
    await page.locator('[data-mode="both"]').click();
    await expect(page.locator('[name="title_en"]')).toHaveValue('Example: field notebook quiz');
    await page.locator('[data-fold="close"]').click();
    await page.locator('[data-back]').click();
    await expect(block(page).locator('.work-row')).toHaveCount(3);
    expect(answer.asked).toEqual([]);

    await page.evaluate(() => { location.hash = '#/courses/campo/assignments/demo-w1'; });
    await page.locator('[name="title_en"]').fill('');
    await expect(page.locator('#work-langs')).toContainText('Falta 1 texto en inglés');
    await expect(page.locator('[name="title_en"]')).toHaveAttribute('placeholder', 'Ejemplo: quiz del cuaderno de campo');
    // Publicada no se puede guardar con algo incompleto: dice qué y lleva ahí.
    await card(page, 2).locator('[data-toggle]').click();
    await card(page, 2).locator('[data-text="text_es"]').fill('');
    await card(page, 2).locator('[data-text="text_en"]').fill('');
    await card(page, 2).locator('[data-toggle]').click();
    await save(page).click();
    await expect(page.locator('.work-foot .adm-error')).toContainText('Pregunta 2');
    await expect(card(page, 2).locator('[data-text="text_en"]')).toBeFocused();
});

test('ordenar, archivar, duplicar y borrar desde la ficha del curso', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin', '#/courses/campo');
    const names = () => block(page).locator('.work-row strong').allTextContents();
    await expect.poll(names).toEqual(['Ejemplo: quiz del cuaderno de campo', 'Ejemplo: tu primera página', 'Ejemplo: cómo te sientes con tu cuaderno']);
    await block(page).locator('.work-row').first().locator('[data-shift="1"]').click();
    await expect.poll(names).toEqual(['Ejemplo: tu primera página', 'Ejemplo: quiz del cuaderno de campo', 'Ejemplo: cómo te sientes con tu cuaderno']);
    const quiz = block(page).locator('.work-row', { hasText: 'quiz del cuaderno' });
    const act = async (name) => { await quiz.first().locator('[data-menu]').click(); await page.locator(`[data-work="${name}"]:visible`).click(); };
    await act('archive');
    await expect(toast(page, 'Tarea archivada.')).toBeVisible();
    expect(answer.asked.at(-1)).toContain('3 personas tienen este curso y ya no podrán entregarla');
    await expect(quiz).toContainText('Archivada');
    await act('duplicate');
    await expect(block(page).locator('.work-row')).toHaveCount(4);
    const copy = block(page).locator('.work-row').last();
    await expect(copy).toContainText('Borrador');
    await copy.locator('[data-menu]').click();
    await page.locator('[data-work="delete"]:visible').click();
    await expect(block(page).locator('.work-row')).toHaveCount(3);
    // Un curso sin tareas explica los cuatro tipos.
    await page.evaluate(() => { location.hash = '#/courses/biodiversidad'; });
    await expect(block(page).locator('.work-start a')).toHaveCount(4);
});

test('calificar: la cola, guardar y seguir, devolver con comentario y el número del menú', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, 'admin');
    await expect(menuCount(page)).toHaveText('2');
    await expect(page.locator('#work-submissions')).toContainText('Entregas por revisar');
    await page.locator('.adm-todo a[href="#/submissions"]').click();
    const rows = page.locator('.is-queue tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Ana Mora');
    await rows.first().locator('.is-actions a').click();
    await expect(page.locator('.review-text').last()).toContainText('Contexto: sábado');
    const form = page.locator('#review-form');
    // Sin nota no se guarda, y una nota de más se dice.
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).not.toBeEmpty();
    await form.locator('[name="points"]').fill('120');
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toHaveText('Escribe un número entre 0 y 100.');
    // Devolver pide decir qué corregir.
    await form.locator('[name="points"]').fill('');
    await form.locator('[data-return]').click();
    await expect(form.locator('.adm-error')).not.toBeEmpty();
    await expect(menuCount(page)).toHaveText('2');
    await form.locator('[data-quick="90"]').click();
    await expect(form.locator('[name="points"]')).toHaveValue('90');
    await form.locator('[name="feedback"]').fill('Muy buen contexto <3');
    await form.locator('[name="feedback"]').press('Control+Enter');
    await expect(toast(page, 'Nota de Ana Mora Jiménez: 90. Queda 1 por revisar.')).toBeVisible();
    await expect(page.locator('h1')).toHaveText('Luis Vargas');
    await expect(menuCount(page)).toHaveText('1');
    await page.locator('#review-form [name="feedback"]').fill('Cuéntame más de la segunda respuesta.');
    await page.locator('#review-form [data-return]').click();
    await expect(toast(page, 'Devuelta. Luis Vargas')).toBeVisible();
    await expect(menuCount(page)).toHaveCount(0);
    await page.locator('.adm-crumb a, a[href^="#/submissions"]').filter({ hasText: '← Entregas' }).click();
    await expect(page.locator('.is-queue')).toContainText('No queda nada por revisar');
    await page.locator('.adm-chips a, a').filter({ hasText: /^Devueltas/ }).first().click();
    await expect(rows).toHaveCount(1);
});

test('un quiz con respuesta abierta se califica por puntos; las fotos se ven y se descargan', async ({ page }) => {
    await openPanel(page, 'admin');
    const [quiz, field] = await page.evaluate(async () => {
        const { Assignments } = await import('/admin/models/coursework.js');
        const base = { status: 'published', title_en: '', instructions_es: '', instructions_en: '', lesson_id: null, due_kind: 'none', due_on: null, due_days: null, accept_late: true, attempts: 2, pass_grade: null, show_answers: 'exhausted', allow_text: false, allow_files: false, file_types: [], questions: [] };
        const one = await Assignments.create('campo', { ...base, kind: 'quiz', title_es: 'Con respuesta abierta', questions: [{ id: 'a', type: 'boolean', text_es: 'Llueve', text_en: '', points: 1, answer: true }, { id: 'b', type: 'open', text_es: 'Explica', text_en: '', points: 3 }] });
        const two = await Assignments.create('campo', { ...base, kind: 'field', title_es: 'Fotos del sendero', attempts: null, allow_files: true, allow_text: true });
        return [one.id, two.id];
    });
    const sent = await handIn(page, quiz, { answers: { a: true, b: 'Porque hay nubes' } });
    const photos = await handIn(page, field, { text: 'Vi un río.', files: ['rio.png'] });
    await page.evaluate((id) => { location.hash = `#/submissions/${id}`; }, sent);
    await expect(page.locator('[data-total]')).toContainText('Falta 1 respuesta por calificar');
    await page.locator('[data-mark]').fill('1.5');
    await expect(page.locator('[data-total]')).toHaveText('Nota: 63 · 2.5 de 4 puntos');
    await page.locator('#review-form [type="submit"]').click();
    await expect(toast(page, 'Nota de Ana Mora Jiménez: 63.')).toBeVisible();
    await expect(page.locator('.review-top')).toContainText('Nota: 63');

    await page.evaluate((id) => { location.hash = `#/submissions/${id}`; }, photos);
    await expect(page.locator('.review-photos img')).toBeVisible();
    await page.locator('[data-photo]').click();
    await expect(page.locator('#adm-dialog img')).toBeVisible();
    await page.locator('#adm-dialog [data-close]').first().click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-download]').click()]);
    expect(file.suggestedFilename()).toBe('rio.png');
});

test('quien colabora califica sin ver correos, también en inglés y en un teléfono angosto', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    await openPanel(page, 'editor', '#/submissions?status=all');
    await expect(page.locator('h1')).toHaveText('Submissions');
    await expect(page.locator('.is-queue tbody tr')).toHaveCount(3);
    await expect(page.locator('#adm-main')).not.toContainText('@');
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fits()).toBe(true);
    await page.locator('.is-queue .is-actions a').first().click();
    await expect(page.locator('#review-form')).toBeVisible();
    await expect(page.locator('#adm-main')).not.toContainText('@');
    expect(await fits()).toBe(true);
    await page.evaluate(() => { location.hash = '#/courses/campo/assignments/demo-w1'; });
    await page.locator('[data-fold="open"]').click();
    expect(await fits()).toBe(true);
    await page.evaluate(() => { location.hash = '#/courses/campo'; });
    await expect(page.locator('.work-row')).toHaveCount(3);
    expect(await fits()).toBe(true);
});

test('sin elegir nada, ninguna opción se ve marcada', async ({ page }) => {
    await openPanel(page, 'admin', '#/courses/campo/assignments/demo-w1');
    await page.locator('[data-preview]').click();
    const filled = () => page.locator('.work-choices input[type="radio"]').evaluateAll((all) => all.slice(0, 2).map((input) => getComputedStyle(input).backgroundColor));
    const before = await filled();
    expect(before[0]).toBe(before[1]);
    await page.locator('.work-choices input[type="radio"]').first().check();
    await expect.poll(async () => (await filled())[0]).not.toBe(before[0]);
    expect((await filled())[1]).toBe(before[1]);
});
