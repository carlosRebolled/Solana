// Pruebas de SEO: páginas estáticas, metadatos, idiomas y sitemap.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const data = await import(pathToFileURL(resolve('site/js/data.js')).href);
const { courses, pageFile, pageUrl } = data;
const all = courses.map((course) => ['course', course.id]);

test('cada curso tiene su página en español e inglés con el contenido en el HTML', () => {
    for (const [kind, id] of all) {
        for (const lang of ['es', 'en']) {
            const html = readFileSync(resolve('site', pageFile(kind, id, lang)), 'utf8');
            const where = `${pageFile(kind, id, lang)}`;
            expect(html, where).toContain(`<link rel="canonical" href="${pageUrl(kind, id, lang)}">`);
            expect(html, where).toContain(`hreflang="${lang === 'es' ? 'en' : 'es'}"`);
            expect(html, where).toMatch(/<h1[^>]*>[^<]{6,}<\/h1>/);
            expect(html, where).toMatch(/<meta name="description" content="[^"]{40,}">/);
            expect(html, where).toContain(`data-page-lang="${lang}"`);
            expect(html, where).not.toContain('127.0.0.1');
            expect(html.match(/<title>/g), where).toHaveLength(1);
            for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) expect(() => JSON.parse(json), where).not.toThrow();
        }
    }
});

test('las páginas estáticas están al día con su plantilla (si falla: npm run seo:build)', () => {
    const templates = { course: 'curso.html' };
    for (const [kind, template] of Object.entries(templates)) {
        const ids = [...readFileSync(resolve('site', template), 'utf8').matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
        for (const [entryKind, id] of all.filter(([entryKind]) => entryKind === kind)) {
            for (const lang of ['es', 'en']) {
                const html = readFileSync(resolve('site', pageFile(entryKind, id, lang)), 'utf8');
                const missing = ids.filter((name) => !html.includes(`id="${name}"`));
                expect(missing, `${pageFile(entryKind, id, lang)} desactualizada`).toEqual([]);
            }
        }
    }
});

test('el sitemap lista todas las páginas y cada una existe', () => {
    const sitemap = readFileSync(resolve('site/sitemap.xml'), 'utf8');
    const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
    // Páginas principales: portada, catálogo, blog y las dos páginas legales; cada una con su archivo.
    const main = ['', 'catalogo', 'organizaciones', 'blog', 'privacidad', 'condiciones'];
    expect(urls.length).toBe(main.length + all.length * 2);
    for (const name of main) {
        expect(urls).toContain(`https://solarafieldschool.com/${name}`);
        expect(existsSync(resolve(`site/${name || 'index'}.html`)), name || 'index').toBe(true);
    }
    for (const [kind, id] of all) for (const lang of ['es', 'en']) expect(urls).toContain(pageUrl(kind, id, lang));
});

test('las páginas estáticas funcionan: el curso se reproduce y el carrito responde', async ({ page }) => {
    await page.goto('/cursos/campo');
    await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    // Está una carpeta más adentro: los estilos cargan y los enlaces apuntan a la raíz del sitio.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect(page.locator('a[href="./catalogo.html"]').first()).toHaveJSProperty('href', 'http://127.0.0.1:8875/catalogo.html');
    // Los enlaces «#…» se quedan en la misma página.
    await page.locator('a[href="#main"]').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/cursos\/campo#main$/);
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-count')).toHaveText('1');
});

test('cambiar a inglés lleva a la página en inglés y vuelve', async ({ page }) => {
    await page.goto('/cursos/sendero.html');
    await page.waitForLoadState('networkidle');
    await page.locator('#settings-toggle').click();
    await page.locator('#settings-panel [data-group="language"] [data-value="en"]').click();
    await expect(page).toHaveURL(/courses\/reading-the-landscape/);
    await expect(page.locator('#course-title')).toContainText('Reading the landscape');
    await expect(page.locator('.buy-includes-title')).toHaveText('This course includes');
    // El texto ya viene escrito en el HTML: se espera a que carguen los scripts antes de abrir «Configuración».
    await page.waitForLoadState('networkidle');
    await page.locator('#settings-toggle').click();
    await page.locator('#settings-panel [data-group="language"] [data-value="es"]').click();
    await expect(page).toHaveURL(/cursos\/sendero/);
    await expect(page.locator('.buy-includes-title')).toHaveText('Este curso incluye');
});

test('con el inglés elegido, una página en español redirige a su versión en inglés', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('solara-language', JSON.stringify(['en'])));
    await page.goto('/cursos/campo.html');
    await expect(page).toHaveURL(/courses\/fieldwork-fundamentals/);
});

test('las direcciones antiguas siguen funcionando y apuntan a la canónica estática', async ({ page }) => {
    await page.goto('/curso.html?curso=biodiversidad');
    await expect(page.locator('#course-title')).toContainText('Observación de biodiversidad');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://solarafieldschool.com/cursos/biodiversidad');
});

test('la portada conserva su título y los enlaces del catálogo van a páginas estáticas', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Solara Field School | Cursos de educación ambiental y al aire libre desde Costa Rica');
    await page.goto('/catalogo.html');
    await expect(page.locator('#catalog-results a').first()).toBeVisible();
    const hrefs = await page.$$eval('#catalog-results a[href*="cursos/"]', (links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(3);
    expect(hrefs.every((href) => /^\.\/cursos\/[a-z0-9-]+\.html$/.test(href))).toBe(true);
});

// El público es de Estados Unidos: el HTML de las páginas principales está en inglés y el sitio abre
// en inglés si la persona no eligió idioma. El español queda en el selector «Configuración».
test('el HTML de las páginas principales está en inglés, con el español guardado en data-es', () => {
    const titles = { index: 'Solara Field School | Outdoor and environmental education', catalogo: 'Outdoor Education Course Catalog', blog: 'Blog | Solara Field School' };
    for (const [name, title] of Object.entries(titles)) {
        const html = readFileSync(resolve('site', `${name}.html`), 'utf8');
        expect(html, name).toContain('<html lang="en">');
        expect(html.match(/<title>([^<]*)<\/title>/)[1], name).toContain(title);
        expect(html, name).toContain('<meta property="og:locale" content="en_US">');
        expect(html, name).toMatch(/<meta name="description" content="[A-Z][^"]{40,}">/);
        expect(html, name).toMatch(/<h1[^>]*data-es="[^"]+"[^>]*>[^<]+<\/h1>/);
        // Cada texto traducible muestra el inglés (data-en) y guarda el español (data-es).
        for (const [, en, text] of html.matchAll(/<\w+[^>]*\sdata-en="([^"]*)"[^>]*>([^<]*)</g)) expect(text, name).toBe(en);
    }
    const course = readFileSync(resolve('site', pageFile('course', 'campo', 'es')), 'utf8');
    expect(course).toContain(`hreflang="x-default" href="${pageUrl('course', 'campo', 'en')}"`);
});

test.describe('sin idioma elegido', () => {
    // Sin la ventana «Invita y gana», para que no tape la configuración.
    test.use({ storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:8875', localStorage: [{ name: 'solara-referral-off', value: 'pruebas' }] }] } });

    test('la portada abre en inglés y se puede pasar a español', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page.locator('#hero-title')).toHaveText('Field skills for outdoor and environmental educators');
        await expect(page).toHaveTitle('Solara Field School | Outdoor and environmental education courses from Costa Rica');
        await expect(page.locator('.d-settings-text')).toHaveText('Settings');
        await page.waitForLoadState('networkidle');
        await page.locator('#settings-toggle').click();
        await page.locator('#settings-panel [data-group="language"] [data-value="es"]').click();
        await expect(page.locator('#hero-title')).toHaveText('Habilidades de campo para educadores ambientales y al aire libre');
        await expect(page).toHaveTitle('Solara Field School | Cursos de educación ambiental y al aire libre desde Costa Rica');
        await page.reload();
        await expect(page.locator('#hero-title')).toHaveText('Habilidades de campo para educadores ambientales y al aire libre');
    });

    test('el catálogo enlaza las páginas de cursos en inglés', async ({ page }) => {
        await page.goto('/catalogo.html');
        await expect(page.locator('#catalog-results a').first()).toBeVisible();
        const hrefs = await page.$$eval('#catalog-results a[href*="courses/"]', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs.length).toBeGreaterThanOrEqual(3);
        await expect(page).toHaveTitle(/Course catalog|Outdoor Education Course Catalog/);
    });

    test('una página de curso en español sigue en español (para quien la busca en español)', async ({ page }) => {
        await page.goto('/cursos/campo.html');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveURL(/cursos\/campo/);
        await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    });
});
