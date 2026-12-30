// Opiniones con permiso, preguntas y testimonios de la portada, aviso a los pendientes y pagos apagados, en el navegador.
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';
import { answerAsk } from './ask.mjs';
import { mockServer } from './pago-server.mjs';

const box = (page) => page.locator('#adm-dialog');
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function openPanel(page, role, hash) {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await page.evaluate((value) => { location.hash = value; }, hash);
}

test('panel: publicar una opinión, retirarla, y las privadas no se pueden publicar', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, 'admin', '#/messages');
    await page.getByRole('link', { name: 'Opiniones de cursos' }).click();
    const cards = page.locator('.adm-review');
    await expect(cards).toHaveCount(1);
    await cards.getByRole('button', { name: /Publicar en la portada/ }).click();
    await expect(page.locator('.adm-toast').last()).toContainText('Opinión publicada');
    await expect(cards).toHaveCount(0);
    await page.locator('.adm-chip', { hasText: 'En la portada' }).click();
    await expect(cards).toHaveCount(2);
    await cards.first().getByRole('button', { name: /Retirar/ }).click();
    await expect(cards).toHaveCount(1);
    await page.locator('.adm-chip', { hasText: 'Solo para el equipo' }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.getByRole('button')).toHaveCount(0);
    // Queda en el registro, con el nombre y el curso.
    await page.evaluate(() => { location.hash = '#/activity'; });
    await expect(page.locator('#adm-main')).toContainText('Ana Mora Jiménez ·');
});

test('panel: el colaborador lee las opiniones, sin publicarlas', async ({ page }) => {
    await openPanel(page, 'editor', '#/messages?view=reviews');
    await expect(page.locator('.adm-review')).toContainText('La publica la administración');
    await expect(page.locator('[data-decide]')).toHaveCount(0);
});

test('panel: preguntas de la portada: agregar, ordenar, editar, quitar y volver a las originales', async ({ page }) => {
    await openPanel(page, 'admin', '#/texts');
    await expect(page.locator('.adm-text-group').first()).toBeVisible();
    await page.getByRole('link', { name: 'Preguntas', exact: true }).click();
    const rows = page.locator('.adm-home-item');
    await expect(rows.first()).toBeVisible();
    const start = await rows.count();
    const first = await rows.first().locator('strong').textContent();
    await page.locator('[data-add]').click();
    await box(page).locator('[name="q_en"]').fill('Is there a <b>library</b>?');
    await box(page).locator('[name="q_es"]').fill('¿Hay biblioteca?');
    await box(page).locator('[name="a_en"]').fill('Yes, for everyone.');
    await expect(box(page).locator('[data-live]')).toContainText('Is there a <b>library</b>?');
    await box(page).locator('[name="a_es"]').fill('Sí, para todas las personas.');
    await box(page).locator('[type="submit"]').click();
    await expect(rows).toHaveCount(start + 1);
    await expect(rows.last()).toContainText('¿Hay biblioteca?');
    await expect(page.locator('#home-preview')).toContainText('¿Hay biblioteca?');
    await page.locator('[data-look="en"]').click();
    await expect(page.locator('#home-preview')).toContainText('Is there a <b>library</b>?');
    // Con el teclado: el cursor sigue a la pregunta que sube.
    await rows.last().locator('[data-move="-1"]').press('Enter');
    await expect(rows.nth(start - 1)).toContainText('¿Hay biblioteca?');
    await expect(rows.nth(start - 1).locator('[data-move="-1"]')).toBeFocused();
    const answer = await answerAsk(page);
    await rows.first().locator('[data-remove]').click();
    await expect(rows).toHaveCount(start);
    await expect(rows.first().locator('strong')).not.toHaveText(first);
    await page.reload();
    await expect(rows).toHaveCount(start);
    await page.locator('[data-restore]').click();
    await expect(rows.first().locator('strong')).toHaveText(first);
    await expect(page.locator('[data-restore]')).toHaveCount(0);
    expect(answer.asked).toHaveLength(2);
});

test('panel: un testimonio real deja fuera a los de ejemplo en la vista previa', async ({ page }) => {
    await openPanel(page, 'admin', '#/texts?view=testimonials');
    const cards = page.locator('#home-preview .adm-quote-card');
    await expect(cards).toHaveCount(4);
    await page.locator('[data-add]').click();
    await box(page).locator('[name="quote_en"]').fill('A calm and useful course.');
    await box(page).locator('[name="who_en"]').fill('Test person');
    await box(page).locator('[name="real"]').check();
    await box(page).locator('[type="submit"]').click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('A calm and useful course.');
});

test('panel: avisar a todos los pendientes de un curso, con vista previa y número exacto', async ({ page }) => {
    await openPanel(page, 'admin', '#/waitlist');
    await page.locator('[data-notify-all]').click();
    await expect(box(page).locator('h2')).toHaveText('Avisar a todos los pendientes');
    const course = box(page).locator('[name="course"]');
    if (await course.count()) await course.selectOption({ index: (await course.locator('option').count()) - 1 });
    const total = Number((await box(page).locator('.adm-note strong').textContent()).match(/\d+/)[0]);
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('.adm-mailing-mail')).toHaveCount(2);
    await expect(box(page)).not.toContainText('{');
    await expect(box(page).locator('[type="submit"]')).toHaveText(new RegExp(`Enviar ${total} correo`));
    await box(page).locator('[data-back]').click();
    await box(page).locator('[type="submit"]').click();
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('.adm-mailing [role="status"]')).toContainText(`${total} de ${total} correo`);
    await expect(box(page).locator('h2')).toHaveText('Listo');
    await box(page).locator('[data-close]').click();
    await expect(page.locator('.adm-chip', { hasText: /Avisados/ })).toContainText(`(${total})`);
});

test('panel: las pantallas nuevas caben a 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await openPanel(page, 'admin', '#/messages?view=reviews&status=all');
    await expect(page.locator('.adm-review').first()).toBeVisible();
    expect(await fits(page)).toBeLessThanOrEqual(0);
    for (const section of ['preguntas', 'testimonios']) {
        await page.evaluate((value) => { location.hash = `#/texts?view=${value}`; }, section);
        await expect(page.locator('.adm-home-item').first()).toBeVisible();
        expect(await fits(page)).toBeLessThanOrEqual(0);
    }
});

test('campus: la opinión lleva permiso sin marcar y firma; llega a la revisión y el permiso se puede retirar', async ({ page }) => {
    await page.goto('/campus.html');
    const lessons = await page.evaluate(async () => (await import('./js/data.js')).courses.find((course) => course.id === 'campo').lessons.length);
    await page.evaluate((count) => {
        localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' }));
        localStorage.setItem('solara-demo-progress', JSON.stringify(Array.from({ length: count }, (_, index) => `campo:${index}`)));
    }, lessons);
    await passExam(page);
    await page.goto('/campus.html?ir=1#certificates');
    await page.getByRole('button', { name: /Opina sobre el curso/ }).click();
    const dialog = page.locator('#review-dialog');
    const consent = dialog.locator('[name="publish"]');
    await dialog.locator('[name="rating"][value="5"]').check({ force: true });
    await dialog.getByRole('button', { name: 'Continuar' }).click();
    await dialog.locator('#review-text').fill('Muy práctico y con buenos ejemplos.');
    await dialog.getByRole('button', { name: 'Continuar' }).click();
    await expect(consent).toBeVisible();
    await expect(consent).not.toBeChecked();
    await expect(dialog.locator('.review-sign')).toBeHidden();
    await consent.check();
    await expect(dialog.locator('.review-sign')).toBeVisible();
    await dialog.locator('[name="signature"][value="none"]').check();
    await dialog.getByRole('button', { name: 'Enviar opinión' }).click();
    await expect(page.locator('.cert-review-note')).toContainText('Diste permiso para publicarla');
    // Administración la ve en la demostración, firmada como la persona eligió.
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await page.evaluate(() => { location.hash = '#/messages?view=reviews'; });
    const card = page.locator('.adm-review', { hasText: 'Muy práctico y con buenos ejemplos.' });
    await expect(card).toContainText('Estudiante de Solara');
    await card.getByRole('button', { name: /Publicar en la portada/ }).click();
    await expect(card).toHaveCount(0);
    await page.goto('/campus.html?ir=2#certificates');
    await expect(page.locator('.cert-review-note')).toContainText('Se ve en la portada');
    await page.getByRole('button', { name: /Cambiar mi opinión/ }).click();
    for (let step = 0; step < 2; step += 1) await dialog.getByRole('button', { name: 'Continuar' }).click();
    await consent.uncheck();
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.locator('.cert-review-note')).not.toContainText('Se ve en la portada');
});

const REVIEWS = [
    { rating: 5, text: 'Volví con un cuaderno lleno y ganas de salir otra vez.', language: 'es', name: 'Ana M.', course: ['Fundamentos de trabajo de campo', 'Fieldwork fundamentals'], rewarded: true },
    { rating: 4, text: 'Clear, practical and short.', language: 'en', name: '', course: ['Fundamentos de trabajo de campo', 'Fieldwork fundamentals'], rewarded: false }
];
test('portada: las opiniones publicadas reemplazan a las de ejemplo y no salen en la ficha del curso', async ({ page }) => {
    const server = await mockServer(page, { user: null });
    await page.goto('/');
    await expect(page.locator('#testimonials')).toContainText('Ejemplo');
    server.site.reviews = REVIEWS;
    await page.reload();
    const section = page.locator('#testimonials');
    await expect(section).toContainText('Volví con un cuaderno lleno');
    await expect(section.locator('[data-quotes="rewarded"]')).toBeVisible();
    await expect(section.locator('[data-quotes="example"]')).toBeHidden();
    await page.goto('/course.html?course=campo');
    await expect(page.locator('#course-title')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Volví con un cuaderno lleno');
    expect(await page.locator('script[type="application/ld+json"]').allTextContents().then((all) => all.join(''))).not.toMatch(/aggregateRating|"Review"/);
});

test('pagos apagados: en el curso y en el pago se deja el correo con «Avísame»', async ({ page }) => {
    const server = await mockServer(page, { user: null });
    await page.goto('/checkout.html');
    await expect(page.locator('#soon-button')).toHaveText('Avísame cuando pueda matricularme');
    await page.goto('/course.html?course=campo');
    await page.locator('#buy-notify').click();
    await expect(page.locator('#notify-dialog')).toContainText('no se cobra nada');
    const form = page.locator('#notify-form');
    await form.locator('[name="name"]').fill('Ana Solís');
    await form.locator('[name="email"]').fill('ana@example.com');
    await form.locator('[name="consent"]').check();
    await form.locator('[type="submit"]').click();
    await expect(form).toContainText('Te escribiremos en cuanto puedas matricularte');
    expect(server.sent('POST /api/courses/campo/notify')).toHaveLength(1);
    await page.goto('/checkout.html');
    // Ya lo pidió: no se le vuelve a preguntar.
    await expect(page.locator('#soon-done')).toContainText('Listo: te escribiremos cuando puedas matricularte.');
});
