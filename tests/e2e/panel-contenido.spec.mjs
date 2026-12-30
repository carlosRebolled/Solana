// Contenido en el panel: cursos por completar, ficha con índice, blog, imágenes, textos del sitio, ajustes y escuelas. En la
// versión de demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

async function openPanel(page, role, hash) {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await go(page, hash);
}
async function go(page, hash) {
    const before = await page.locator('#adm-main').elementHandle();
    await page.evaluate((value) => { location.hash = value; }, hash);
    await page.waitForFunction((old) => !old.isConnected, before);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
}
const box = (page) => page.locator('#adm-dialog');
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// Una foto de verdad, hecha en el navegador, del ancho que se pida.
const photo = async (page, width, height) => Buffer.from(await page.evaluate(async ([w, h]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const paint = canvas.getContext('2d');
    for (let x = 0; x < w; x += 20) { paint.fillStyle = `hsl(${x % 360} 50% 50%)`; paint.fillRect(x, 0, 20, h); }
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}, [width, height]), 'base64');

test('cursos: «Qué falta» filtra, lleva a la parte de la ficha donde se resuelve y vuelve a la misma lista', { tag: '@esencial' }, async ({ page }) => {
    // En la demostración cada curso tiene su foto: a «Lectura del paisaje» se le pone la de «Fundamentos».
    await openPanel(page, 'admin', '#/courses/sendero');
    await page.locator('#course-form select[name="image"]').selectOption('gente-cuaderno');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.locator('#course-form select[name="image"]')).toHaveValue('gente-cuaderno');
    await expect(page.getByText('Otro curso usa la misma foto de portada.')).toBeVisible();
    await go(page, '#/courses');
    const rows = page.locator('tr[data-course]');
    const all = await rows.count();
    await page.locator('select[name="falta"]').selectOption('portada');
    await expect(page).toHaveURL(/#\/courses\?missing=cover$/);
    await expect.poll(() => rows.count()).toBeLessThan(all);
    const link = rows.first().locator('.adm-lacks a', { hasText: 'Foto repetida' });
    await link.click();
    await expect(page.locator('#course-form')).toBeVisible();
    await expect(page).toHaveURL(/#\/courses\/[^?]+\?section=cover$/);
    await expect(page.locator('.adm-index [aria-current="true"]')).toContainText('Portada');
    await expect(page.locator('[data-part="portada"] legend')).toBeInViewport();
    await page.getByRole('link', { name: '← Cursos' }).click();
    await expect(page).toHaveURL(/#\/courses\?missing=cover$/);
    await expect(rows.first()).toBeVisible();
});

test('curso: el índice no borra lo escrito, las acciones de la clase están en «⋯» y se avisa a sus estudiantes', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin', '#/courses/campo');
    await page.locator('#course-form [name="audience_es"]').fill('Quien empieza');
    await page.locator('.adm-index [data-section="portada"]').click();
    await expect(page).toHaveURL(/section=cover$/);
    await expect(page.locator('#course-form [name="audience_es"]')).toHaveValue('Quien empieza');
    await page.locator('#course-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Curso guardado.' })).toBeVisible();

    const lesson = page.locator('#lesson-list .adm-lesson').first();
    await expect(lesson.locator('[data-unvideo]')).toBeHidden();
    await lesson.locator('[data-menu]').click();
    await expect(lesson.locator('[data-delete]')).toBeVisible();
    await lesson.locator('[data-unvideo]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(lesson).toContainText('Falta video');

    await page.getByRole('link', { name: 'Avisar a sus estudiantes' }).click();
    await expect(box(page).locator('[name="course"]')).toHaveValue('campo');
});

test('curso: publicar sin precio lo explica y pide confirmar', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin', '#/courses/campo');
    const save = page.locator('#course-form [type="submit"]');
    answer.accept = true;
    await page.locator('#course-form [name="status"]').selectOption('draft');
    await page.locator('#course-form [name="price"]').fill('');
    await save.click();
    await expect(page.locator('.adm-head .adm-badge').first()).toHaveText('Borrador');
    answer.asked.length = 0;
    // Primero, lo que le falta al curso; cancelar no cambia nada.
    answer.accept = false;
    await page.locator('#course-form [name="status"]').selectOption('published');
    await save.click();
    await expect.poll(() => answer.asked[0]).toContain('Revisión de calidad');
    await expect(page.locator('.adm-toast', { hasText: 'No se hizo ningún cambio.' })).toBeVisible();
    // Con lo demás completo o aceptado, el precio se pregunta aparte.
    answer.accept = (text) => text.includes('Revisión de calidad');
    await save.click();
    await expect.poll(() => answer.asked[2]).toContain('no tiene precio');
    await expect(page.locator('.adm-toast', { hasText: 'No se hizo ningún cambio.' })).toBeVisible();
    await expect(page.locator('.adm-head .adm-badge').first()).toHaveText('Borrador');
});

test('blog: filtros, «?edit=» abre ese artículo y «?new=1» la ventana vacía', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin', '#/blog');
    const rows = page.locator('tr[data-post]');
    const published = rows.filter({ hasText: 'Publicado' }).first();
    const id = await published.getAttribute('data-post');
    const title = await published.locator('strong').textContent();
    await page.locator('.adm-chips a', { hasText: 'Publicados' }).click();
    await expect(page).toHaveURL(/#\/blog\?status=published$/);
    // La dirección cambia antes que la lista: se escribe cuando ya es la de «Publicados».
    await expect(page.locator('.adm-chips a[aria-current]', { hasText: 'Publicados' })).toBeVisible();
    await page.getByLabel('Buscar artículo').fill('zzzz');
    await expect(page.locator('[data-list-count]')).toHaveText('Nada coincide con lo que escribiste.');

    await go(page, `#/blog?edit=${id}`);
    await expect(box(page).locator('[name="title_es"]')).toHaveValue(title);
    await expect(page, 'al recargar no se abre otra vez').toHaveURL(/#\/blog$/);
    // Pasarlo a borrador lo quita del sitio: se pregunta, y decir que no deja la ventana como estaba.
    answer.accept = false;
    await box(page).locator('[name="status"]').selectOption('draft');
    await box(page).locator('[type="submit"]').click();
    await expect.poll(() => answer.asked[0]).toContain('su enlace dará error');
    await expect(box(page).locator('[name="status"]')).toHaveValue('draft');
    answer.accept = true;
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator(`tr[data-post="${id}"]`)).toContainText('Borrador');

    await go(page, '#/blog?new=1');
    await expect(page.getByRole('dialog', { name: 'Nuevo artículo' })).toBeVisible();
    await expect(box(page).locator('[name="title_es"]')).toHaveValue('');
});

test('imágenes: nombre que se entiende, dónde se usa, filtros y menú', async ({ page }) => {
    await openPanel(page, 'editor', '#/media');
    const card = page.locator('.adm-media-card', { hasText: 'field.jpg' });
    await expect(card.locator('strong')).toHaveText('Portada del sitio');
    await expect(card).toContainText('Foto grande del inicio');
    await expect(card.locator('img')).toHaveAttribute('src', /media\/480\/field\.webp/);
    await card.locator('[data-menu]').click();
    await expect(card.getByRole('button', { name: 'Copiar enlace' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Borrar' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.getByLabel('Buscar', { exact: true }).fill('arenal');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/q=arenal/);
    const others = page.locator('.adm-media-card strong').filter({ hasNotText: 'Arenal' });
    await expect(others).toHaveCount(0);
    await expect(page.locator('.adm-media-card strong', { hasText: 'Arenal' }).first()).toBeVisible();
});

test('imágenes: una foto de cámara se reduce antes de subirla y una pequeña avisa', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin', '#/media');
    const [large, small] = [await photo(page, 4000, 3000), await photo(page, 600, 400)];
    const reduced = await page.evaluate(async (data) => {
        const { preparePhoto, photoWidth } = await import(new URL('./admin/core/photo-file.js', document.baseURI).href);
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        const file = await preparePhoto(new File([bytes], 'camara.png', { type: 'image/jpeg' }));
        return [file.name, file.type, await photoWidth(file)];
    }, large.toString('base64'));
    expect(reduced).toEqual(['camara.jpg', 'image/jpeg', 1920]);

    await page.locator('#media-upload').click();
    await box(page).locator('[name="name"]').fill('foto-nueva');
    const note = box(page).locator('[data-photo-note]');
    await box(page).locator('[name="file"]').setInputFiles({ name: 'chica.jpg', mimeType: 'image/jpeg', buffer: small });
    await expect(note).toContainText('mide 600 px de ancho');
    await expect(box(page).locator('[name="name"]')).toHaveValue('foto-nueva');
    await box(page).locator('[name="file"]').setInputFiles({ name: 'grande.jpg', mimeType: 'image/jpeg', buffer: large });
    await expect(note).toHaveText('');
    await box(page).locator('[data-close]').first().click();
    await expect(box(page)).toBeHidden();

    // Al reemplazar, la pequeña pregunta; decir que no la deja como estaba.
    answer.accept = false;
    answer.asked.length = 0;
    await page.locator('[data-replace]').first().setInputFiles({ name: 'chica.jpg', mimeType: 'image/jpeg', buffer: small });
    await expect.poll(() => answer.asked[0]).toContain('se verá borrosa');
});

test('textos: guía por página, búsqueda sin tildes que ofrece las demás páginas y lista completa', async ({ page }) => {
    await openPanel(page, 'admin', '#/texts');
    const rows = page.locator('tr[data-index]');
    await expect(rows).toHaveCount(40);
    await page.locator('[data-more]').click();
    await expect.poll(() => rows.count()).toBeGreaterThan(40);
    await expect(rows.nth(40).locator('[data-edit]')).toBeFocused();
    await page.locator('.adm-index a', { hasText: 'Certificado' }).click();
    await expect(page).toHaveURL(/on-page=certificate/);
    await expect(page.locator('#adm-main h2')).toHaveText('Certificado');
    const search = page.getByLabel('Buscar un texto');
    await search.fill('EDUCACION');
    await page.getByRole('link', { name: /buscar en todo el sitio/ }).click();
    await expect(page.locator('#adm-main h2')).toHaveText('Todas las páginas');
    await expect(search).toHaveValue('EDUCACION');
    expect(await rows.count()).toBeGreaterThan(0);
    // En el celular, la guía es una lista desplegable.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.adm-index')).toBeHidden();
    await page.locator('#texts-page').selectOption('blog');
    await expect(page.locator('#adm-main h2')).toHaveText('Blog');
});

test('ajustes: el índice lleva a cada tema sin borrar lo escrito y se guarda cada uno por separado', async ({ page }) => {
    await openPanel(page, 'admin', '#/settings?section=contact');
    await expect(page.locator('.adm-index [aria-current="true"]')).toContainText('Contacto');
    const phone = page.locator('[data-key="contactInfo"] [name="phone"]');
    await expect(phone).toBeInViewport();
    await phone.fill('+506 2222 2222');
    await page.locator('.adm-index [data-section="descuentos"]').click();
    await expect(page).toHaveURL(/section=discounts$/);
    await expect(page.locator('[data-part="descuentos"] h2')).toBeInViewport();
    await expect(phone).toHaveValue('+506 2222 2222');
    await page.locator('[data-key="contactInfo"] [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Ajuste guardado.' })).toBeVisible();
    await expect(page.locator('#payments')).toContainText('apagado a propósito');
});

test('escuelas: los cursos de cada una llevan a la lista filtrada y borrar está en el menú', async ({ page }) => {
    await openPanel(page, 'editor', '#/schools');
    const row = page.locator('tr[data-school]').first();
    const total = Number(await row.locator('td[data-label="Cursos"]').textContent());
    await row.locator('[data-menu]').click();
    await expect(row.locator('[data-delete]')).toBeVisible();
    await page.keyboard.press('Escape');
    await row.locator('td[data-label="Cursos"] a').click();
    await expect(page).toHaveURL(/#\/courses\?school=/);
    await expect(page.locator('tr[data-course]')).toHaveCount(total);
});

test('contenido: nada se sale de la pantalla en el celular ni con el texto al 175 %', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await openPanel(page, 'admin', '#/courses');
    for (const scale of ['', '175']) {
        if (scale) {
            await page.evaluate(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
            await page.reload();
            await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
        }
        for (const hash of ['#/blog', '#/courses/campo', '#/schools', '#/media', '#/texts', '#/settings', '#/courses']) {
            await go(page, hash);
            expect(await fits(page), `${hash} ${scale}`).toBeLessThanOrEqual(0);
            // La miniatura de una fila no tapa su texto.
            const covered = await page.locator('td.is-cover').evaluateAll((cells) => cells.filter((cell) => cell.querySelector('img').getBoundingClientRect().right > cell.nextElementSibling.getBoundingClientRect().left + 1 && cell.nextElementSibling.getBoundingClientRect().top < cell.querySelector('img').getBoundingClientRect().bottom).length);
            expect(covered, `${hash} ${scale}`).toBe(0);
        }
    }
    expect(errors).toEqual([]);
});
