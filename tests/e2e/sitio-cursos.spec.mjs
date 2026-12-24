// Ficha en sus tres estados, sendero y escuelas del catálogo, tarjetas de la portada y «Practica: lee un paisaje».
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { LANDSCAPES } from '../../site/js/landscapes.js';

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
    test('próximamente: datos, la foto que se eligió en el panel, práctica y artículo, sin botón de ver', async ({ page }) => {
        await open(page, '/curso.html?curso=sendero');
        await expect(page.locator('#course-stats')).toContainText('Se abre (estimado)');
        await expect(page.locator('#course-stats')).toContainText('2 clases');
        await expect(page.locator('#course-cover')).toHaveAttribute('src', './media/paisaje-irazu.jpg');
        await expect(page.locator('#preview-play')).toBeHidden();
        await expect(page.locator('#course-wait a')).toHaveCount(2);
        await expect(page.locator('#course-wait a').first()).toHaveAttribute('href', './practica.html?lugar=irazu');
        await expect(page.locator('.postmark')).toHaveCount(0);
    });

    test('preventa: matasellos con la fecha y un archivo de calendario que la dice', async ({ page }) => {
        await open(page, '/curso.html?curso=biodiversidad');
        await expect(page.locator('.postmark')).toBeVisible();
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Agregar a mi calendario' }).click()]);
        expect(file.suggestedFilename()).toBe('solara-biodiversidad.ics');
        const text = readFileSync(await file.path(), 'utf8');
        expect(text).toContain('DTSTART;VALUE=DATE:20270130');
        expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/);
        await expect(page.locator('#course-wait')).toBeHidden();
    });

    test('disponible: el idioma de las clases en lugar de «Valoración», y sin nada de lo que se quitó', async ({ page }) => {
        await open(page, '/curso.html?curso=campo', { lang: 'en' });
        await expect(page.locator('#stat-language')).toContainText('Spanish');
        await expect(page.locator('main')).not.toContainText('None yet');
        await expect(page.locator('main')).not.toContainText(/syllabus/i);
        await expect(page.locator('.postmark')).toHaveCount(0);
        await expect(page.locator('#preview-play')).toBeVisible();
    });

    test('«Compartir» copia el enlace del curso', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await open(page, '/curso.html?curso=campo');
        await page.getByRole('button', { name: 'Compartir', exact: true }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('campo');
    });
});

test.describe('catálogo', () => {
    test('sendero: una parada por curso, con su estado, y «Continuar» en el que ya es de la persona', async ({ page }) => {
        await open(page, '/catalogo.html');
        const stops = page.locator('.cat-stop');
        await expect(stops).toHaveCount(3);
        await expect(stops.nth(0)).toContainText('Disponible · USD 39');
        await expect(stops.nth(1)).toContainText('Se abre el 30 de enero de 2027');
        await expect(stops.nth(2)).toContainText('Estimado');
        // El camino termina en la última parada.
        await expect(page.locator('.cat-way')).toHaveCount(2);
        await page.locator('#catalog-search').fill('campo');
        await expect(page.locator('.cat-trail')).toHaveCount(0);
        await open(page, '/catalogo.html', { session: true });
        await expect(stops.nth(0)).toHaveClass(/is-mine/);
        await expect(stops.nth(0).locator('a')).toHaveAttribute('href', /clase\.html|campus\.html/);
    });

    test('en el celular los cursos van antes que el sendero', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, '/catalogo.html');
        const row = await page.locator('.course-row').first().boundingBox();
        const trail = await page.locator('.cat-trail').boundingBox();
        expect(row.y).toBeLessThan(844);
        expect(trail.y).toBeGreaterThan(row.y);
        expect(await noOverflow(page)).toBe(0);
    });

    test('escuela con cursos: su cabecera y las demás escuelas; sin cursos: dos lecturas y pedir un tema', async ({ page }) => {
        await open(page, '/catalogo.html?escuela=campo');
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
    await open(page, '/curso.html?curso=campo');
    const card = page.locator('.course-card, .related-card, article', { hasText: 'Próximamente' }).last();
    await expect(card).toContainText('2 clases');
    await expect(card).toContainText('Se abre (estimado): 1 de marzo de 2027');
    await open(page, '/catalogo.html');
    await expect(page.locator('.course-row', { hasText: 'Próximamente' }).first()).toContainText('2 clases');
});

test('letra grande a 360 px: los títulos parten las palabras largas con guion', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.addInitScript(() => localStorage.setItem('solara-a11y', '{"scale":175}'));
    await open(page, '/curso.html?curso=campo');
    await expect(page.locator('#course-title')).toHaveCSS('hyphens', 'auto');
    expect(await noOverflow(page)).toBe(0);
});

test.describe('practica: lee un paisaje', () => {
    test('se elige el lugar, se responde y la nota de cada lugar vuelve al recargar', async ({ page }) => {
        await open(page, '/practica.html?lugar=irazu');
        await expect(page.locator('.pr-places-head p')).toHaveText('Lugares de Costa Rica para entrenar la mirada. No son sedes de cursos de Solara.');
        await expect(page.locator('#places a')).toHaveCount(LANDSCAPES.length);
        await expect(page.locator('#places [aria-current]')).toContainText('Irazú');
        await page.getByLabel('¿Qué forma tiene el terreno?').fill('Paredes empinadas <b>y fondo plano</b>');
        await expect(page.locator('#notes-status')).toHaveText('Nota guardada.');
        await page.locator('#places a', { hasText: 'Arenal' }).click();
        await expect(page).toHaveURL(/lugar=arenal/);
        await expect(page.getByLabel('¿Qué forma tiene el terreno?')).toHaveValue('');
        await expect(page.locator('#stage-caption')).toHaveText('Volcán ArenalFoto: Bernard Gagnon');
        await page.goto('/practica.html?lugar=irazu');
        await expect(page.getByLabel('¿Qué forma tiene el terreno?')).toHaveValue('Paredes empinadas <b>y fondo plano</b>');
        await page.getByRole('button', { name: 'Borrar mis notas' }).click();
        await expect(page.getByLabel('¿Qué forma tiene el terreno?')).toHaveValue('');
        await page.getByRole('button', { name: 'Deshacer' }).click();
        await expect(page.getByLabel('¿Qué forma tiene el terreno?')).toHaveValue(/Paredes/);
    });

    test('la lámina se descubre con el teclado, con el ratón y con los botones', async ({ page }) => {
        await open(page, '/practica.html');
        const range = page.getByRole('slider', { name: 'Cuánto se ve de la lámina grabada' });
        const cut = () => page.locator('#stage').evaluate((stage) => stage.style.getPropertyValue('--cut'));
        await expect(range).toHaveAttribute('aria-valuetext', 'Solo la foto');
        await range.focus();
        await page.keyboard.press('ArrowRight');
        expect(await cut()).toBe('1%');
        await page.keyboard.press('End');
        await expect(range).toHaveAttribute('aria-valuetext', 'Solo la lámina');
        const box = await range.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
        expect(Math.abs(parseFloat(await cut()) - 50)).toBeLessThanOrEqual(2);
        await page.getByRole('button', { name: 'Foto', exact: true }).click();
        expect(await cut()).toBe('0%');
    });

    test('las seis parejas existen, y en inglés, a 320 px y con letra grande no se sale nada', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await open(page, '/practica.html', { lang: 'en' });
        await expect(page).toHaveTitle('Practice: read a landscape | Solara Field School');
        for (const { id } of LANDSCAPES) {
            await page.locator(`#places a[data-id="${id}"]`).click();
            for (const image of ['#stage-photo', '#stage-engraving']) await expect.poll(() => page.locator(image).evaluate((node) => node.complete && node.naturalWidth > 0), `${id} ${image}`).toBe(true);
        }
        await page.evaluate(() => { document.documentElement.setAttribute('data-a11y-scale', ''); document.documentElement.style.setProperty('--a11y-scale', '1.75'); });
        expect(await noOverflow(page)).toBe(0);
    });

    test('con el teclado, el encabezado fijo no tapa el campo al que se llega', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await open(page, '/practica.html');
        await expect(page.locator('#places a')).toHaveCount(LANDSCAPES.length);
        // Se entra a los campos desde abajo, como con Mayús + Tab: la página sube hasta cada uno.
        const fields = page.locator('main textarea');
        for (let i = await fields.count() - 1; i >= 0; i--) {
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await fields.nth(i).evaluate((node) => { node.focus({ preventScroll: true }); node.scrollIntoView({ block: 'start', behavior: 'instant' }); });
            const [top, header] = await fields.nth(i).evaluate((node) => [node.getBoundingClientRect().top, document.querySelector('header').getBoundingClientRect().bottom]);
            expect(top).toBeGreaterThanOrEqual(header);
        }
    });

    test('se llega desde la portada, el buscador y el artículo', async ({ page }) => {
        await open(page, '/');
        await expect(page.locator('#experiences-practice')).toHaveAttribute('href', /practica\.html\?lugar=/);
        await page.locator('#search-input').fill('paisaje');
        await expect(page.locator('#search-panel a[href*="practica.html"]')).toBeVisible();
        await open(page, '/articulo.html?post=leer-el-paisaje');
        await page.getByRole('link', { name: 'Practica con una foto' }).click();
        await expect(page).toHaveURL(/practica\.html\?lugar=irazu/);
    });
});
