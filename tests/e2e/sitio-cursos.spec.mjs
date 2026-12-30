// Ficha en sus tres estados, sendero y escuelas del catálogo, y tarjetas de la portada.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// El día de la prueba es fijo: la preventa del curso de ejemplo termina el 30 de enero de 2027.
async function open(page, path, { lang = 'es', session = false } = {}) {
    await page.clock.setFixedTime(new Date('2026-12-23T10:00:00-06:00'));
    await page.addInitScript(([language, demo]) => {
        localStorage.setItem('solara-language', JSON.stringify([language]));
        localStorage.setItem('solara-referral-off', '1');
        if (demo) localStorage.setItem('solara-demo-session', '{"account":"demo"}');
    }, [lang, session]);
    await page.goto(path);
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('ficha del curso', () => {
    test('próximamente: datos, la foto que se eligió en el panel y artículo, sin botón de ver', async ({ page }) => {
        await open(page, '/course.html?course=sendero');
        await expect(page.locator('#course-stats')).toContainText('Se abre (estimado)');
        await expect(page.locator('#course-stats')).toContainText('2 clases');
        await expect(page.locator('#course-cover')).toHaveAttribute('src', './media/gente-mapa.jpg');
        await expect(page.locator('#preview-play')).toBeHidden();
        await expect(page.locator('#course-wait a')).toHaveCount(1);
        await expect(page.locator('#buy-now')).toHaveClass(/has-bell/);
        await expect(page.locator('.postmark')).toHaveCount(0);
    });

    test('preventa: matasellos con la fecha y un archivo de calendario que la dice', async ({ page }) => {
        await open(page, '/course.html?course=biodiversidad');
        await expect(page.locator('.postmark')).toBeVisible();
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Agregar a mi calendario' }).click()]);
        expect(file.suggestedFilename()).toBe('solara-biodiversidad.ics');
        const text = readFileSync(await file.path(), 'utf8');
        expect(text).toContain('DTSTART;VALUE=DATE:20270130');
        expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/);
        await expect(page.locator('#course-wait')).toBeHidden();
    });

    test('disponible: el idioma de las clases en lugar de «Valoración», y sin nada de lo que se quitó', { tag: '@esencial' }, async ({ page }) => {
        await open(page, '/course.html?course=campo', { lang: 'en' });
        await expect(page.locator('#stat-language')).toContainText('Spanish');
        await expect(page.locator('main')).not.toContainText('None yet');
        // El temario que se quitó no vuelve: del programa solo queda el botón que descarga el PDF.
        await expect(page.locator('main').getByText(/syllabus/i)).toHaveText(['Download the syllabus (PDF)']);
        await expect(page.locator('.postmark')).toHaveCount(0);
        // Con las clases cerradas no se ofrece reproducir: la foto dice cómo se abren.
        await expect(page.locator('#preview-play')).toBeHidden();
        await expect(page.locator('#preview-caption')).toHaveText('Lessons unlock when you buy the course');
        await expect(page.locator('#course-duration')).toHaveText('24 s');
        await expect(page.locator('#practice-list li')).toHaveCount(2);
    });

    test('con el curso ya abierto sí se puede reproducir la primera clase', async ({ page }) => {
        await open(page, '/course.html?course=campo', { session: true });
        await expect(page.locator('#preview-play')).toBeVisible();
        await page.locator('#preview-play').click();
        await expect(page.locator('#lesson-preview video')).toHaveCount(1);
    });

    test('programa en PDF: el error sale al salir del campo, sin mover el foco, y al corregirlo se quita', async ({ page }) => {
        await open(page, '/course.html?course=campo');
        await page.locator('#course-syllabus').click();
        const dialog = page.locator('#syllabus-dialog');
        await expect(dialog.getByLabel('Nombre')).toBeFocused();
        // Un campo vacío que solo se recorrió no se reclama.
        await page.keyboard.press('Tab');
        await expect(dialog.locator('#syllabus-message')).toBeEmpty();
        const email = dialog.getByLabel('Correo electrónico');
        await email.fill('ana@');
        await page.keyboard.press('Tab');
        await expect(dialog.locator('#syllabus-message')).toHaveText('Escribe un correo válido.');
        await expect(email).toHaveAttribute('aria-invalid', 'true');
        await expect(email).not.toBeFocused();
        await email.fill('ana@example.com');
        await expect(email).not.toHaveAttribute('aria-invalid');
        await dialog.getByLabel('Nombre').fill('Ana Mora');
        await expect(dialog.getByRole('checkbox')).not.toBeChecked();
        // El grado de interés se pide; el teléfono es opcional, pero si se escribe lleva los dígitos de su país.
        await dialog.getByRole('button', { name: 'Descargar PDF' }).click();
        await expect(dialog.getByLabel('¿Qué tanto te interesa este curso?')).toHaveAttribute('aria-invalid', 'true');
        await dialog.getByLabel('¿Qué tanto te interesa este curso?').selectOption('high');
        await dialog.getByLabel('País del teléfono').selectOption('CR');
        await dialog.getByLabel('Teléfono o WhatsApp (opcional)').fill('123');
        await dialog.getByRole('button', { name: 'Descargar PDF' }).click();
        await expect(dialog.locator('#syllabus-form')).toContainText('debe tener 8 dígitos');
        await dialog.getByLabel('Teléfono o WhatsApp (opcional)').fill('8888 8888');
        const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Descargar PDF' }).click()]);
        expect(file.suggestedFilename()).toBe('solara-programa-campo.pdf');
        await expect(dialog.locator('.notify-done')).toBeFocused();
    });

    test('«Compartir» copia el enlace del curso', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await open(page, '/course.html?course=campo');
        await page.getByRole('button', { name: 'Compartir', exact: true }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('campo');
    });
});

test.describe('catálogo', () => {
    test('sendero: una parada por curso, con su estado, y «Continuar» en el que ya es de la persona', async ({ page }) => {
        await open(page, '/catalog.html');
        const stops = page.locator('.cat-stop');
        await expect(stops).toHaveCount(3);
        await expect(stops.nth(0)).toContainText('Disponible · $39 USD');
        await expect(stops.nth(1)).toContainText('Se abre el 30 de enero de 2027');
        await expect(stops.nth(2)).toContainText('Próximamente');
        // El camino termina en la última parada.
        await expect(page.locator('.cat-way')).toHaveCount(2);
        await page.locator('#catalog-search').fill('campo');
        await expect(page.locator('.cat-trail')).toHaveCount(0);
        await open(page, '/catalog.html', { session: true });
        await expect(stops.nth(0)).toHaveClass(/is-mine/);
        await expect(stops.nth(0).locator('a')).toHaveAttribute('href', /lesson\.html|campus\.html/);
    });

    test('los cursos van antes que el sendero que se sugiere; con una ruta elegida, su sendero va primero', async ({ page }) => {
        for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
            await page.setViewportSize(viewport);
            const tops = async (path) => {
                await open(page, path);
                await expect(page.locator('.cat-trail')).toBeVisible();
                expect(await noOverflow(page)).toBe(0);
                return Promise.all(['.course-row', '.cat-trail'].map(async (part) => (await page.locator(part).first().boundingBox()).y));
            };
            const [row, trail] = await tops('/catalog.html');
            expect(row).toBeLessThan(viewport.height);
            expect(trail).toBeGreaterThan(row);
            const [chosenRow, chosenTrail] = await tops('/catalog.html?path=observador-de-campo');
            expect(chosenTrail).toBeLessThan(chosenRow);
        }
    });

    test('buscar algo que no hay lo dice con sus palabras, y la equis borra la búsqueda y deja el foco ahí', async ({ page }) => {
        await open(page, '/catalog.html');
        const clear = page.getByRole('button', { name: 'Borrar la búsqueda' });
        await expect(clear).toBeHidden();
        await page.locator('#catalog-search').fill('<b>kayak');
        await expect(page.locator('.cat-empty p')).toHaveText('No encontramos cursos sobre «<b>kayak».');
        await expect(page.locator('.cat-empty [data-open-help]')).toBeVisible();
        await expect(page.locator('#catalog-count')).toHaveText('0 cursos');
        await clear.click();
        await expect(page.locator('#catalog-search')).toHaveValue('');
        await expect(page.locator('#catalog-search')).toBeFocused();
        await expect(page.locator('#catalog-count')).toHaveText('7 cursos');
    });

    test('escuela con cursos: su cabecera y las demás escuelas; sin cursos: dos lecturas y pedir un tema', async ({ page }) => {
        // Hoy todas las escuelas tienen un curso: aquí se quita el de campamentos.
        await page.route('**/js/data.js', async (route) => {
            const body = readFileSync(new URL('../../site/js/data.js', import.meta.url), 'utf8').replace('en } of planned) {', "en } of planned.filter((entry) => entry.id !== 'gestion-riesgos')) {");
            await route.fulfill({ body, contentType: 'text/javascript' });
        });
        await open(page, '/catalog.html?school=campo');
        await expect(page.locator('.cat-school')).toContainText('2 cursos');
        await expect(page.locator('#catalog-results .course-row')).toHaveCount(2);
        await expect(page.locator('.cat-schools li')).toHaveCount(5);
        await page.locator('.cat-schools a', { hasText: 'Gestión de campamentos' }).click();
        await expect(page.locator('.cat-school h2')).toHaveText('Gestión de campamentos y educación recreativa');
        await expect(page.locator('.cat-reads a')).toHaveCount(2);
        await expect(page.locator('.cat-access')).toBeHidden();
        await page.getByRole('link', { name: 'Cuéntanos qué quieres aprender' }).click();
        await expect(page.locator('.help-panel, #help-panel, [id*="help"][role="dialog"]').first()).toBeVisible();
    });
});

test('portada: al filtrar por nivel, una o dos tarjetas llenan la fila', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/');
    const grid = page.locator('.home-course-grid');
    for (const [level, count] of [['Intermedio', 1], ['Inicial', 2]]) {
        await page.locator(`[data-level="${level}"]`).first().click();
        const cards = grid.locator('> .home-course');
        await expect(cards).toHaveCount(count);
        const box = await grid.boundingBox();
        const last = await cards.last().boundingBox();
        expect(Math.abs(box.x + box.width - last.x - last.width), level).toBeLessThanOrEqual(2);
    }
});

test('portada: en tableta, el tercer curso llena su fila', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await open(page, '/');
    await expect(page.locator('.home-course')).toHaveCount(3);
    const [grid, last] = [await page.locator('.home-course-grid').boundingBox(), await page.locator('.home-course').last().boundingBox()];
    expect(Math.abs(grid.width - last.width)).toBeLessThanOrEqual(1);
    expect(await noOverflow(page)).toBe(0);
});

test('un curso por abrir dice su nivel, sus clases y cuándo se abre', async ({ page }) => {
    await open(page, '/course.html?course=campo');
    const card = page.locator('.course-card, .related-card, article', { hasText: 'Lectura del paisaje' }).last();
    await expect(card).toContainText('2 clases');
    await open(page, '/catalog.html');
    await expect(page.locator('.course-row', { hasText: 'Lectura del paisaje' }).first()).toContainText('2 clases');
});

test('un curso anunciado sin clases no dice «0 clases» ni ofrece un programa que descargar', async ({ page }) => {
    await open(page, '/course.html?course=forest-school');
    await expect(page.locator('#course-count')).toHaveText('Por anunciar');
    await expect(page.locator('#course-syllabus')).toBeHidden();
    for (const path of ['/', '/catalog.html?school=experiencial', '/course.html?course=forest-school']) {
        await open(page, path);
        if (path === '/') await page.locator('#course-pages').getByRole('button', { name: 'Página 2' }).click();
        await expect(page.locator('main')).toContainText('Forest School');
        await expect(page.locator('main')).not.toContainText(/\b0 clases/);
    }
    await open(page, '/campus.html#catalog/forest-school', { session: true });
    await expect(page.locator('.sheet-stats')).toContainText('Por anunciar');
    await expect(page.locator('.cat-syllabus')).toHaveCount(0);
});

test('letra grande a 360 px: los títulos parten las palabras largas con guion', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.addInitScript(() => localStorage.setItem('solara-a11y', '{"scale":175}'));
    await open(page, '/course.html?course=campo');
    await expect(page.locator('#course-title')).toHaveCSS('hyphens', 'auto');
    expect(await noOverflow(page)).toBe(0);
});

test('la práctica de paisajes ya no está en el sitio público', async ({ page }) => {
    for (const path of ['/', '/article.html?post=leer-el-paisaje', '/course.html?course=sendero']) {
        await open(page, path);
        await expect(page.locator('main a').first()).toBeAttached();
        await expect(page.locator('a[href*="practica"]')).toHaveCount(0);
    }
});
