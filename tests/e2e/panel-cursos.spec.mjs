// Hacer cursos y artículos en el panel: borradores que se guardan solos, artículos programados, duplicar y la ficha del curso.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';
import { fillEditorial } from './editorial.mjs';

async function open(page, hash, role = 'admin') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await go(page, hash);
}
async function go(page, hash) {
    const before = await page.locator('#adm-main').elementHandle();
    await page.evaluate((value) => { location.hash = value; }, hash);
    await page.waitForFunction((old) => !old.isConnected, before);
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
}
const box = (page) => page.locator('#adm-dialog');
const field = (page, name) => box(page).locator(`[name="${name}"]`);

test('borrador: lo escrito vuelve después de cerrar la página, y se va al guardar', { tag: '@esencial' }, async ({ page }) => {
    await open(page, '#/blog', 'editor');
    await page.locator('#new-post').click();
    await field(page, 'title_en').fill('Tide pools');
    await field(page, 'body_en').fill('Tide pools change every six hours, so check first.');
    await expect(box(page).locator('.adm-draft-note')).toContainText('Borrador guardado en este dispositivo');
    await page.reload();
    await page.locator('#new-post').click();
    await expect(field(page, 'title_en')).toHaveValue('');
    await expect(box(page).locator('.adm-draft')).toContainText('Tienes texto sin guardar');
    await box(page).locator('[data-draft="restore"]').click();
    await expect(field(page, 'title_en')).toHaveValue('Tide pools');
    await expect(field(page, 'id')).toHaveValue('tide-pools');
    await expect(box(page).locator('.adm-draft')).toHaveCount(0);
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('[data-post="tide-pools"]')).toBeVisible();
    await page.locator('#new-post').click();
    await expect(box(page).locator('.adm-draft'), 'ya se guardó: no se ofrece otra vez').toHaveCount(0);
});

test('borrador: si se acepta salir sin guardar, o se descarta, no vuelve', async ({ page }) => {
    const answer = await answerAsk(page);
    answer.accept = true;
    await open(page, '#/blog');
    for (const leave of ['salir', 'descartar']) {
        await page.locator('#new-post').click();
        await field(page, 'title_en').fill(`Texto para ${leave}`);
        await expect(box(page).locator('.adm-draft-note')).toBeVisible();
        if (leave === 'salir') await page.keyboard.press('Escape');
        else {
            await page.reload();
            await page.locator('#new-post').click();
            await box(page).locator('[data-draft="discard"]').click();
            await page.keyboard.press('Escape');
        }
        await expect(box(page)).toBeHidden();
        await page.locator('#new-post').click();
        await expect(field(page, 'title_en')).toHaveValue('');
        await expect(box(page).locator('.adm-draft')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(box(page)).toBeHidden();
    }
});

test('artículo: se programa, se le cambia la fecha, se deja en borrador y se duplica', async ({ page }) => {
    const answer = await answerAsk(page);
    answer.accept = true;
    await open(page, '#/blog', 'editor');
    await page.locator('#new-post').click();
    await field(page, 'title_en').fill('Tide pools');
    await field(page, 'body_en').fill('Tide pools change every six hours, so check first.');
    await expect(field(page, 'publish_on')).toBeHidden();
    await field(page, 'status').selectOption('scheduled');
    await expect(box(page).locator('[data-says]')).toContainText('mañana');
    await field(page, 'publish_on').fill('2020-01-01');
    await expect(box(page).locator('[data-says]')).toContainText('ya pasó');
    const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await field(page, 'publish_on').fill(day);
    await fillEditorial(box(page).locator('form'));
    await box(page).locator('[type="submit"]').click();
    const row = page.locator('[data-post="tide-pools"]');
    await expect(row).toContainText('Programado');
    await expect(page.locator('.adm-toast')).toContainText('Artículo programado');
    await expect(page.locator('.adm-toast .sched-mark')).toBeVisible();

    await row.locator('[data-date]').click();
    await field(page, 'publish_time').fill('18:30');
    await box(page).locator('[type="submit"]').click();
    await expect(box(page)).toBeHidden();
    await expect(row).toContainText('6:30');

    await row.locator('[data-menu]').click();
    await row.locator('[data-duplicate]').click();
    await expect(box(page).getByRole('heading', { name: 'Editar artículo' })).toBeVisible();
    await expect(field(page, 'status')).toHaveValue('draft');
    await expect(field(page, 'title_en')).toHaveValue('Tide pools (copy)');
    await page.keyboard.press('Escape');

    await row.locator('[data-date]').click();
    await box(page).locator('[data-stop]').click();
    await expect(row).toContainText('Borrador');
    await expect(row.locator('[data-date]')).toHaveCount(0);
});

test('curso: la tarjeta del catálogo sigue lo que se escribe, la copia es un borrador y el borrador del formulario vuelve', async ({ page }) => {
    await answerAsk(page);
    await open(page, '#/courses/campo');
    const card = page.locator('[data-catalog-card]');
    await page.locator('#course-form [name="title_es"]').fill('Leer el bosque');
    await expect(card).toContainText('Leer el bosque');
    await page.locator('#course-form [name="status"]').selectOption('coming_soon');
    await expect(card.locator('.cat-card-notify')).toBeVisible();
    await expect(card).not.toContainText('39');
    await expect(page.locator('.adm-draft-note')).toBeVisible();
    await go(page, '#/courses');
    await go(page, '#/courses/campo');
    await page.locator('#duplicate-course').click();
    await expect(page.locator('#adm-main h1')).toContainText('(copia)');
    await expect(page.locator('#course-lacks .course-trail > li')).toHaveCount(6);
    await expect(page.locator('#lesson-list .adm-lesson')).toHaveCount(2);
    await expect(page.locator('#lesson-list .has-video')).toHaveCount(0);
    await expect(page.locator('#course-form [name="status"]')).toHaveValue('draft');
});

test('clases: se ordenan arrastrando, se duplican y se ven como las verá el estudiante', { tag: '@esencial' }, async ({ page }) => {
    await answerAsk(page);
    await open(page, '#/courses/campo', 'editor');
    const names = () => page.locator('#lesson-list .adm-lesson strong').allTextContents();
    const [first, second] = await names();
    await page.locator('#lesson-list .adm-lesson').last().scrollIntoViewIfNeeded();
    const grip = await page.locator('#lesson-list [data-grip]').first().boundingBox();
    const target = await page.locator('#lesson-list .adm-lesson').last().boundingBox();
    await page.mouse.move(grip.x + 5, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(grip.x + 5, target.y + target.height - 4, { steps: 8 });
    await page.mouse.up();
    await expect.poll(names).toEqual([second, first]);

    await page.locator('#lesson-list [data-menu]').first().click();
    await page.locator('#lesson-list [data-see-lesson]').first().click();
    await expect(box(page).locator('.see-lesson h3')).toHaveText(second);
    await box(page).locator('[data-see-lang="en"]').click();
    await expect(box(page).locator('.see-lesson h4').first()).toHaveText('To practice');
    await box(page).locator('[data-see-step="1"]').click();
    await expect(box(page).locator('.see-place')).toContainText('Lesson 2 of 2');
    await box(page).locator('[data-see-edit]').click();
    await box(page).locator('[data-preview-lesson]').click();
    await field(page, 'guide_es').fill('Un paso nuevo');
    await expect(box(page).locator('#lesson-preview ol li')).toHaveText(['Un paso nuevo']);
    await box(page).locator('[data-close]').first().click();

    await page.locator('#lesson-list [data-menu]').first().click();
    await page.locator('#lesson-list [data-duplicate-lesson]').first().click();
    await expect.poll(names).toEqual([second, first, `${second} (copia)`]);
});

test('avisos: solo a quien no ha empezado, en una fecha; se cambia, sale en la agenda y se cancela', async ({ page }) => {
    const answer = await answerAsk(page);
    answer.accept = true;
    await open(page, '#/courses/campo/students', 'editor');
    await go(page, '#/courses/campo/students?progress=not-started');
    await page.evaluate(() => { location.hash = '#/notifications?new=1&course=campo&part=not_started'; });
    await expect(field(page, 'segment')).toHaveValue('not_started');
    await expect(box(page).locator('[data-reach]')).toContainText('Le llegará a');
    await box(page).locator('[data-suggest]').click();
    await expect(field(page, 'title_es')).toHaveValue('Tu curso está listo para ti');
    await expect(box(page).locator('[data-suggest]')).toBeHidden();
    await box(page).locator('[name="when"][value="later"]').check();
    await expect(box(page).locator('[data-says]')).toContainText('Sale el');
    await expect(box(page).locator('[type="submit"]')).toHaveText('Programar notificación');
    await box(page).locator('[type="submit"]').click();
    const card = page.locator('.sched-card', { hasText: 'Tu curso está listo para ti' });
    await expect(card).toContainText('que no han empezado');
    await expect(page.locator('.adm-toast .sched-mark')).toBeVisible();
    await card.locator('[data-move]').click();
    await field(page, 'publish_time').fill('16:30');
    await box(page).locator('[type="submit"]').click();
    await expect(card).toContainText('4:30');
    await go(page, '#/tasks');
    await expect(page.locator('a[href*="scheduled="]', { hasText: 'Tu curso está listo para ti' }).first()).toBeVisible();
    await go(page, '#/notifications');
    await card.locator('[data-menu]').click();
    await card.locator('[data-cancel]').click();
    await expect(card).toHaveCount(0);
    expect(answer.asked.at(-1)).toContain('no se enviará a nadie');
});

test('vista previa: el borrador se ve en su página, sin nada que comprar', async ({ page, context }) => {
    await open(page, '#/courses/campo', 'editor');
    await page.locator('#duplicate-course').click();
    await page.getByRole('button', { name: 'Crear la copia' }).click();
    await expect(page.locator('#adm-main h1')).toContainText('(copia)');
    const opened = context.waitForEvent('page');
    await page.getByRole('link', { name: 'Vista previa' }).click();
    const site = await opened;
    await expect(site.locator('.cd-preview')).toContainText('solo el equipo ve esta página');
    await expect(site.locator('#course-title')).toContainText('(copia)');
    await expect(site.locator('#buy-price')).toHaveText('Precio por definir');
    await expect(site.locator('#buy-now')).toBeDisabled();
    await expect(site.locator('#add-course')).toBeHidden();
    await site.goto('/catalog.html');
    await expect(site.locator('#course-list, #catalog-results').first()).not.toContainText('(copia)');
    await site.goto('/course.html?course=nada&preview=1');
    await expect(site.locator('#course-missing h1')).toHaveText('No encontramos esta vista previa');
});

test('tareas: lo escrito en el editor vuelve después de cerrar la página, y no después de guardar', async ({ page }) => {
    await open(page, '#/courses/campo/assignments/new?type=quiz', 'editor');
    const form = page.locator('#work-form');
    await form.locator('[name^="title"]').first().fill('Repaso de campo');
    await form.locator('[data-add]').first().click();
    await form.locator('.work-q [data-text]').first().fill('¿Qué anotas primero?');
    await expect(form.locator('.adm-draft-note')).toBeVisible();
    await page.reload();
    await expect(form.locator('.adm-draft')).toBeVisible();
    await expect(form.locator('[name^="title"]').first()).toHaveValue('');
    await form.locator('[data-draft="restore"]').click();
    await expect(form.locator('[name^="title"]').first()).toHaveValue('Repaso de campo');
    await expect(form.locator('.work-q').first()).toContainText('¿Qué anotas primero?');
    await expect(form.locator('.adm-draft-clash')).toHaveCount(0);
    await form.locator('.work-foot [type="submit"]').click();
    await expect(page).not.toHaveURL(/nueva/);
    await expect(form.locator('.adm-draft-note')).toBeHidden();
    await go(page, '#/courses/campo/assignments/new?type=quiz');
    await expect(form.locator('.adm-draft')).toHaveCount(0);
});
