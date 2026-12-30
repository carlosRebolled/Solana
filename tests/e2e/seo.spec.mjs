// Pruebas de SEO: páginas estáticas, metadatos, idiomas y sitemap.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { courseLevel, lastChange } from '../../scripts/build-seo.mjs';
import { publishedBase, withBase, withDemoBanner } from '../../scripts/version-assets.mjs';
import { schoolToday } from '../../site/js/course-sale.js';
import { SITE_PHOTOS } from '../../site/js/photos.js';
import { staticPosts } from '../../site/js/posts.js';

const origin = `http://127.0.0.1:${process.env.SITE_TEST_PORT ?? 8875}`;

const data = await import(pathToFileURL(resolve('site/js/data.js')).href);
const { courses, pageFile, pageUrl } = data;
const all = courses.map((course) => ['course', course.id]);

test('cada curso tiene su página en español e inglés con el contenido en el HTML', { tag: '@esencial' }, () => {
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

test('todas las copias de fotos que piden las páginas existen (si falla: npm run seo:build)', { tag: '@esencial' }, () => {
    for (const file of readdirSync('site', { recursive: true }).filter((name) => name.endsWith('.html'))) {
        const html = readFileSync(resolve('site', file), 'utf8');
        const asked = [...html.matchAll(/\ssrcset="([^"]+)"/g)].flatMap(([, list]) => list.split(',').map((copy) => copy.trim().split(' ')[0].replace(/^\.\//, '')));
        const shared = [...html.matchAll(/og:image" content="https:\/\/solarafieldschool\.com\/([^"]+)"/g)].map(([, path]) => path);
        for (const path of [...asked, ...shared]) expect(existsSync(resolve('site', path)), `${file}: ${path}`).toBe(true);
    }
});

test('las copias .jpg anteriores siguen: las pide una página que quedó abierta desde antes de publicar', () => {
    // Las de personas («gente-») llegaron después: nunca tuvieron copias .jpg.
    const before = Object.keys(SITE_PHOTOS).filter((name) => !name.startsWith('gente-'));
    const older = { 480: before, 960: before, 1280: before.filter((name) => !['forest', 'trail'].includes(name)) };
    const missing = Object.entries(older).flatMap(([width, names]) => names.map((name) => `site/media/${width}/${name}.jpg`)).filter((path) => !existsSync(resolve(path)));
    expect(missing).toEqual([]);
});

test('ninguna página pública anuncia cursos que no existen', () => {
    // Temas de escuelas que siguen en «Próximamente»: no hay ningún curso.
    const absent = /risk management|forest school|camp counselor|outdoor stem|youth leadership/i;
    for (const file of readdirSync('site').filter((name) => name.endsWith('.html'))) {
        const described = [...readFileSync(resolve('site', file), 'utf8').matchAll(/<meta (?:name|property)="(?:og:)?description" content="([^"]*)">/g)].map(([, text]) => text);
        for (const text of described) expect(text, file).not.toMatch(absent);
    }
    expect(readFileSync(resolve('site/catalog.html'), 'utf8')).toContain('courses in fieldwork, biodiversity observation and landscape reading');
});

test('las páginas estáticas están al día con su plantilla (si falla: npm run seo:build)', { tag: '@esencial' }, () => {
    const templates = { course: 'course.html' };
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

test('el sitemap lista todas las páginas y cada una existe', { tag: '@esencial' }, () => {
    const sitemap = readFileSync(resolve('site/sitemap.xml'), 'utf8');
    const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
    // Páginas principales: portada, catálogo, blog y las dos páginas legales; cada una con su archivo.
    const main = ['', 'catalog', 'organizations', 'blog', 'privacy', 'terms'];
    expect(urls.length).toBe(main.length + all.length * 2);
    for (const name of main) {
        expect(urls).toContain(`https://solarafieldschool.com/${name}`);
        expect(existsSync(resolve(`site/${name || 'index'}.html`)), name || 'index').toBe(true);
    }
    for (const [kind, id] of all) for (const lang of ['es', 'en']) expect(urls).toContain(pageUrl(kind, id, lang));
});

test('las páginas estáticas funcionan: el curso se reproduce y el carrito responde', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/es/courses/fieldwork-fundamentals');
    await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    // Está una carpeta más adentro: los estilos cargan y los enlaces apuntan a la raíz del sitio.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect(page.locator('a[href="./catalog.html"]').first()).toHaveJSProperty('href', `${origin}/catalog.html`);
    // Los enlaces «#…» se quedan en la misma página.
    await page.locator('a[href="#main"]').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/es\/courses\/fieldwork-fundamentals#main$/);
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-count')).toHaveText('1');
});

test('cambiar a inglés lleva a la página en inglés y vuelve', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/es/courses/reading-the-landscape.html');
    await page.waitForLoadState('networkidle');
    await page.locator('#language-switch [data-value="en"]').click();
    await expect(page).toHaveURL(/courses\/reading-the-landscape/);
    await expect(page.locator('#course-title')).toContainText('Reading the landscape');
    await expect(page.locator('.buy-includes-title')).toHaveText('This course includes');
    // El texto ya viene escrito en el HTML: se espera a que carguen los scripts antes de cambiar el idioma.
    await page.waitForLoadState('networkidle');
    await page.locator('#language-switch [data-value="es"]').click();
    await expect(page).toHaveURL(/es\/courses\/reading-the-landscape/);
    await expect(page.locator('.buy-includes-title')).toHaveText('Este curso incluye');
});

test('con el inglés elegido, una página en español redirige a su versión en inglés', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('solara-language', JSON.stringify(['en'])));
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await expect(page).toHaveURL(/courses\/fieldwork-fundamentals/);
});

test('las direcciones antiguas siguen funcionando y apuntan a la canónica estática', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/course.html?course=biodiversidad');
    await expect(page.locator('#course-title')).toContainText('Observación de biodiversidad');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://solarafieldschool.com/es/courses/observing-biodiversity');
});

test('la portada conserva su título y los enlaces del catálogo van a páginas estáticas', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Solara | Cursos de educación ambiental y al aire libre desde Costa Rica');
    await page.goto('/catalog.html');
    await expect(page.locator('#catalog-results a').first()).toBeVisible();
    const hrefs = await page.$$eval('#catalog-results a[href*="es/courses/"]', (links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(3);
    expect(hrefs.every((href) => /^\.\/es\/courses\/[a-z0-9-]+\.html$/.test(href))).toBe(true);
});

// El público es de Estados Unidos: el HTML de las páginas principales está en inglés y el sitio abre
// en inglés si la persona no eligió idioma. El español queda en el selector «Configuración».
test('el HTML de las páginas principales está en inglés, con el español guardado en data-es', () => {
    const titles = { index: 'Solara | Outdoor education courses', catalog: 'Outdoor Education Course Catalog', blog: 'Blog | Solara' };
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
    test.use({ storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'solara-referral-off', value: 'pruebas' }] }] } });

    test('la portada abre en inglés y se puede pasar a español', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page.locator('#hero-title')).toHaveText('Field skills for outdoor and environmental educators');
        await expect(page).toHaveTitle('Solara | Outdoor education courses');
        await expect(page.locator('.d-settings-text')).toHaveText('Settings');
        await page.waitForLoadState('networkidle');
        await page.locator('#language-switch [data-value="es"]').click();
        await expect(page.locator('#hero-title')).toHaveText('Habilidades de campo para educadores ambientales y al aire libre');
        await expect(page).toHaveTitle('Solara | Cursos de educación ambiental y al aire libre desde Costa Rica');
        await page.reload();
        await expect(page.locator('#hero-title')).toHaveText('Habilidades de campo para educadores ambientales y al aire libre');
    });

    test('el catálogo enlaza las páginas de cursos en inglés', async ({ page }) => {
        await page.goto('/catalog.html');
        await expect(page.locator('#catalog-results a').first()).toBeVisible();
        const hrefs = await page.$$eval('#catalog-results a[href*="courses/"]', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs.length).toBeGreaterThanOrEqual(3);
        await expect(page).toHaveTitle(/Course catalog|Outdoor Education Course Catalog/);
    });

    test('una página de curso en español sigue en español (para quien la busca en español)', async ({ page }) => {
        await page.goto('/es/courses/fieldwork-fundamentals.html');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveURL(/es\/courses\/fieldwork-fundamentals/);
        await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    });
});

// ── Páginas generadas ──
test('las páginas de cursos no guardan nada de la demostración ni lo que cambia cada día', () => {
    for (const [kind, id] of all) {
        for (const lang of ['es', 'en']) {
            const file = pageFile(kind, id, lang);
            const html = readFileSync(resolve('site', file), 'utf8');
            // El aviso de demostración se vería también en el sitio real, encima del botón de compra.
            for (const text of ['env-banner', 'd-footer-note', 'sale-countdown', 'back-to-top']) expect(html, file).not.toContain(text);
            expect(html.indexOf('<meta charset="utf-8">'), file).toBeLessThan(200);
        }
    }
});

test('el nivel del curso va bien en los datos para buscadores, también «Avanzado»', () => {
    expect(['Inicial', 'Intermedio', 'Avanzado'].map((level) => courseLevel(level, 'en'))).toEqual(['Beginner', 'Intermediate', 'Advanced']);
    expect(['Inicial', 'Intermedio', 'Avanzado'].map((level) => courseLevel(level, 'es'))).toEqual(['Inicial', 'Intermedio', 'Avanzado']);
});

test('sitemap: cada página lleva la fecha de su último cambio, no la del día en que se generó', () => {
    const folder = mkdtempSync(join(tmpdir(), 'solara-sitemap-'));
    try {
        const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=Prueba', '-c', 'user.email=prueba@ejemplo.test', '-c', 'commit.gpgsign=false', ...args], { env: { ...process.env, GIT_COMMITTER_DATE: '2026-03-04T12:00:00', GIT_AUTHOR_DATE: '2026-03-04T12:00:00' }, stdio: 'ignore' });
        writeFileSync(join(folder, 'pagina.html'), 'uno');
        git('init');
        git('add', '.');
        git('commit', '-m', 'prueba');
        expect(lastChange(['pagina.html'], folder)).toBe('2026-03-04');
        // Con cambios sin guardar, la de hoy: el comando se corre antes de guardarlos.
        writeFileSync(join(folder, 'pagina.html'), 'dos');
        expect(lastChange(['pagina.html'], folder)).toBe(schoolToday());
        expect(lastChange(['nueva.html', 'pagina.html'], folder)).toBe(schoolToday());
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
    const dates = [...readFileSync(resolve('site/sitemap.xml'), 'utf8').matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map(([, date]) => date);
    for (const date of dates) {
        expect(date).toMatch(/^20\d\d-\d\d-\d\d$/);
        expect(date <= schoolToday(), date).toBe(true);
    }
});

test('robots.txt deja leer el catálogo y el blog, y no tapa las páginas que llevan «noindex»', () => {
    const rules = readFileSync(resolve('site/robots.txt'), 'utf8').split('\n').filter((line) => /^(Allow|Disallow):/.test(line));
    expect(rules).toEqual(['Allow: /api/site-data', 'Allow: /api/posts', 'Disallow: /api/']);
    // El buscador solo ve el «noindex» si puede entrar a la página.
    for (const name of ['admin', 'campus', 'certificate', 'lesson', 'login', 'checkout', '404']) expect(readFileSync(resolve(`site/${name}.html`), 'utf8'), name).toMatch(/<meta name="robots" content="noindex/);
});

test('el ícono de la pestaña es el logo de Solara en un cuadro redondeado', async ({ page }) => {
    const icon = readFileSync(resolve('site/favicon.svg'), 'utf8');
    const flower = readFileSync(resolve('site/media/solara-flor.png')).toString('base64');
    await page.goto('/404.html');
    // El ícono lleva la flor con brillo y el encabezado la plana: se comparan las siluetas, cada una recortada a su borde.
    const { overlap, corner, side } = await page.evaluate(async ([inside, brand]) => {
        const SIZE = 192;
        const read = async (source) => {
            const image = new Image();
            image.src = source;
            await image.decode();
            const canvas = new OffscreenCanvas(SIZE, SIZE).getContext('2d');
            canvas.drawImage(image, 0, 0, SIZE, SIZE);
            const { data } = canvas.getImageData(0, 0, SIZE, SIZE);
            return (x, y) => [...data.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)];
        };
        const shape = (isPetal) => {
            const points = [];
            for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (isPetal(x, y)) points.push([x, y]);
            const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
            const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
            return (u, v) => isPetal(Math.round(left + u * (right - left)), Math.round(top + v * (bottom - top)));
        };
        const [mark, plain] = [await read(inside), await read(brand)];
        const [a, b] = [shape((x, y) => mark(x, y)[3] > 128 && mark(x, y)[0] > 130), shape((x, y) => plain(x, y)[3] > 128)];
        let [both, any] = [0, 0];
        for (let v = 0; v <= 1; v += 0.02) for (let u = 0; u <= 1; u += 0.02) { const [p, q] = [a(u, v), b(u, v)]; both += p && q; any += p || q; }
        return { overlap: both / any, corner: mark(1, 1)[3], side: mark(SIZE / 2, 1) };
    }, [`data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`, `data:image/png;base64,${flower}`]);
    expect(overlap, 'silueta distinta a la de la marca').toBeGreaterThan(0.8);
    // Un cuadro verde: el borde llega al centro de cada lado y solo las esquinas quedan transparentes.
    expect(corner).toBe(0);
    expect(side[3]).toBe(255);
    expect(side[1]).toBeGreaterThan(side[0] + 40);
    expect(icon).toContain('rx="9.6"');
    // Todas las páginas lo usan. El «?v=» se sube al cambiar el dibujo: el navegador guarda el ícono por su dirección.
    for (const name of readdirSync(resolve('site')).filter((file) => file.endsWith('.html'))) expect(readFileSync(resolve('site', name), 'utf8'), name).toMatch(/<link rel="icon" href="\.\/favicon\.svg\?v=3"/);
});

test('las páginas públicas tienen título, descripción e imagen para compartir', { tag: '@esencial' }, () => {
    for (const name of ['index', 'catalog', 'organizations', 'blog', 'privacy', 'terms']) {
        const html = readFileSync(resolve(`site/${name}.html`), 'utf8');
        const meta = (key) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)">`))?.[1];
        const canonical = html.match(/<link rel="canonical" href="([^"]*)">/)[1];
        expect(meta('og:title'), name).toBe(html.match(/<title>([^<]*)<\/title>/)[1]);
        expect(meta('og:description'), name).toBe(meta('description'));
        expect(meta('og:url'), name).toBe(canonical);
        expect(existsSync(resolve('site', meta('og:image').replace('https://solarafieldschool.com/', ''))), name).toBe(true);
        expect(meta('twitter:card'), name).toBe('summary_large_image');
    }
    expect(readFileSync(resolve('site/index.html'), 'utf8').match(/<meta name="description" content="([^"]*)">/)[1].length).toBeLessThanOrEqual(160);
});

test('cada artículo del sitio describe su foto en los dos idiomas', () => {
    for (const post of staticPosts) {
        expect(post.alt, post.id).toHaveLength(2);
        for (const text of post.alt) expect(text.length, post.id).toBeGreaterThan(10);
    }
});

test('el catálogo y los cursos conservan el título escrito para los buscadores', async ({ page }) => {
    await page.goto('/catalog.html');
    await expect(page.locator('#catalog-results a').first()).toBeVisible();
    await expect(page).toHaveTitle('Catálogo de cursos de educación al aire libre | Solara');
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveTitle('Fundamentos de trabajo de campo | Curso en línea | Solara');
    expect(readFileSync(resolve('site/es/courses/fieldwork-fundamentals.html'), 'utf8')).toContain(`<title>${await page.title()}</title>`);
    await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
    await page.goto('/catalog.html');
    await expect(page.locator('#catalog-results a').first()).toBeVisible();
    await expect(page).toHaveTitle('Outdoor Education Course Catalog | Solara');
    await page.goto('/courses/fieldwork-fundamentals.html');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveTitle('Fieldwork fundamentals | Online course | Solara');
});

// ── Con servidor (simulado): el HTML anuncia el entorno, como hace el Worker, y /api/ responde datos de prueba ──
async function withServer(page, { change = () => {}, html = (text) => text } = {}) {
    const { courses, englishCourses, schools, paths, salesPage, contactInfo, access } = data;
    const site = structuredClone({ courses, englishCourses, schools, paths, settings: { salesPage, contactInfo, access, discountContactEmail: '' }, payments: { paypal: { enabled: false }, demo: false } });
    change(site);
    await page.route('**/*', async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/site-data') return route.fulfill({ json: site });
        if (pathname === '/api/posts') return route.fulfill({ json: { posts: [] } });
        if (pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { error: { message: 'Inicia sesión.' } } });
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        return route.fulfill({ response, body: html((await response.text()).replace('<meta name="viewport"', '<meta name="solara-env" content="production">\n    <meta name="viewport"')) });
    });
}
// Un curso que solo existe en la base de datos, creado en el panel.
const addPanelCourse = (site) => {
    site.courses.push({ ...structuredClone(courses[0]), id: 'curso-panel', title: 'Curso del panel' });
    site.englishCourses['curso-panel'] = ['Course made in the panel', ...site.englishCourses.campo.slice(1)];
    site.paths[0].courses.push('curso-panel');
};

test('en el sitio real, la página de un curso no dice que es una demostración', async ({ page }) => {
    // Aunque el HTML traiga el aviso escrito (así estaban las páginas), en producción se quita.
    await withServer(page, { html: (text) => text.replace(/<body[^>]*>/, (body) => `${body}<div class="env-banner is-demo" role="note"><strong>Versión de demostración</strong></div>`) });
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.env-banner')).toHaveCount(0);
    await expect(page.locator('.d-footer-note')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--env-banner-h'))).toBe('');
});

test('en la demostración, la página de un curso muestra el aviso y su alto se mide', async ({ page }) => {
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    const banner = page.locator('.env-banner.is-demo');
    await expect(banner).toHaveCount(1);
    await expect(banner).toContainText('Versión de demostración');
    // El aviso mide distinto en cada pantalla (en el celular es un renglón): la medida lo sigue.
    for (const width of [1280, 660, 320]) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => page.evaluate(() => { const tall = document.querySelector('.env-banner').offsetHeight; return tall > 16 && parseFloat(document.documentElement.style.getPropertyValue('--env-banner-h')) === tall; }), `${width} px`).toBe(true);
    }
});

test('copia de GitHub Pages: con el aviso ya escrito, cada página muestra uno solo, también el panel', async ({ page }) => {
    // Así quedan las páginas al publicar (scripts/version-assets.mjs).
    await page.route(/\.html/, async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        return route.fulfill({ response, body: withDemoBanner(await response.text()) });
    });
    for (const path of ['/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/campus.html', '/lesson.html?course=campo&lesson=1', '/404.html', '/admin.html']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.env-banner'), path).toHaveCount(1);
        await expect(page.locator('.env-banner.is-demo'), path).toContainText('Versión de demostración');
    }
});

test('recién publicado: con la página anterior del campus en la caché, el campus se abre igual', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    // La página anterior no tenía el lugar para el aviso de guardado, la campana, la ventana de la bandeja ni la barra del celular.
    const NEW = [/ id="campus-sync"/, /<button class="campus-bell"[\s\S]*?<\/button>/, /<nav class="campus-tabbar"[\s\S]*?<\/nav>/, /<dialog class="campus-inbox[^"]*"[\s\S]*?<\/dialog>/];
    await page.route(/campus\.html/, async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        for (const part of NEW) expect(html).toMatch(part);
        return route.fulfill({ response, body: NEW.reduce((text, part) => text.replace(part, ''), html) });
    });
    for (const section of ['inicio', 'notificaciones', 'chat', 'curso/campo/0']) {
        await page.goto(`/campus.html?view=${section}#${section}`);
        await page.waitForLoadState('networkidle');
        expect(errors, section).toEqual([]);
        await expect(page.locator('#campus-main h1, #campus-main h2').first(), section).toBeVisible();
    }
});

test('recién publicado: con la página anterior en la caché, el catálogo y el pago funcionan', { tag: '@esencial' }, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo'])));
    // Las páginas anteriores no tenían estos elementos.
    await page.route(/(catalogo|pago)\.html/, async (route) => {
        const response = await route.fetch();
        return route.fulfill({ response, body: (await response.text()).replace(/ id="(catalog-toggle|pay-notice|scholarship-note|buyer-[a-z-]+-error)"/g, '') });
    });
    await page.goto('/catalog.html');
    await expect(page.locator('#catalog-count')).toContainText(/\d+ cursos/);
    await page.goto('/checkout.html');
    await page.waitForLoadState('networkidle');
    // Sin sesión, el enlace para entrar trae de vuelta al pago.
    await expect(page.locator('#demo-approval a').first()).toHaveAttribute('href', './login.html?next=.%2Fcheckout.html');
    expect(errors).toEqual([]);
});

for (const [language, titles] of Object.entries({ es: ['Curso del panel', 'Curso en línea'], en: ['Course made in the panel', 'Online course'] })) {
    test(`un curso creado en el panel se abre desde el catálogo y desde su ruta (${language})`, { tag: '@esencial' }, async ({ page }) => {
        await withServer(page, { change: addPanelCourse });
        await page.addInitScript((value) => localStorage.setItem('solara-language', JSON.stringify([value])), language);
        await page.goto('/catalog.html');
        await page.locator('.course-row', { hasText: titles[0] }).locator('.course-row-more').click();
        await expect(page).toHaveURL(/\/course\.html\?course=curso-panel$/);
        await expect(page.locator('#course-title')).toHaveText(titles[0]);
        await expect(page).toHaveTitle(`${titles.join(' | ')} | Solara`);
        // Sin página propia, su canónica es esa misma dirección (el servidor la muestra sin «.html»).
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://solarafieldschool.com/course?course=curso-panel');
        // Desde una ruta, la dirección lleva los dos datos y el curso se encuentra igual.
        await page.goto(`/catalog.html?path=${data.paths[0].id}`);
        await page.locator('.course-row', { hasText: titles[0] }).locator('.course-row-more').click();
        await expect(page).toHaveURL(new RegExp(`/course\\.html\\?course=curso-panel&path=${data.paths[0].id}$`));
        await expect(page.locator('#course-title')).toHaveText(titles[0]);
    });
}

test('si el título en inglés cambia en el panel, los enlaces siguen llevando a la página que existe', async ({ page }) => {
    await withServer(page, { change: (site) => { site.englishCourses.campo[0] = 'Fieldwork essentials'; } });
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    await page.goto('/catalog.html');
    const more = page.locator('.course-row', { hasText: 'Fieldwork essentials' }).locator('.course-row-more');
    await expect(more).toHaveAttribute('href', './courses/fieldwork-fundamentals.html');
    await more.click();
    await expect(page.locator('#course-title')).toHaveText('Fieldwork essentials');
    await expect(page).toHaveTitle('Fieldwork essentials | Online course | Solara');
});

test('un curso que ya no está en el catálogo no muestra su precio ni el botón de compra', async ({ page }) => {
    await withServer(page, { change: (site) => { site.courses = site.courses.filter((course) => course.id !== 'campo'); } });
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await expect(page.locator('h1:visible')).toHaveCount(1);
    await expect(page.locator('h1:visible')).toHaveText('Curso no encontrado');
    await expect(page).toHaveTitle('Curso no encontrado | Solara');
    for (const id of ['course-content', 'buy-now', 'course-price', 'sticky-buy']) await expect(page.locator(`#${id}`), id).toBeHidden();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('#course-missing a').first()).toHaveAttribute('href', './catalog.html');
});

test('la canónica de course.html sigue el idioma y no apunta a cursos que no existen', async ({ page }) => {
    const canonical = page.locator('link[rel="canonical"]');
    // El servidor sirve la ficha sin «.html».
    await page.goto('/course?course=campo');
    await expect(page.locator('#course-title')).toHaveText('Fundamentos de trabajo de campo');
    await expect(canonical).toHaveAttribute('href', 'https://solarafieldschool.com/es/courses/fieldwork-fundamentals');
    await page.goto('/course.html?course=nada');
    await expect(page.locator('#course-missing')).toBeVisible();
    await expect(page).toHaveTitle('Curso no encontrado | Solara');
    await expect(canonical).toHaveCount(0);
    await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
    await page.goto('/course.html?course=campo');
    await expect(page.locator('#course-title')).toHaveText('Fieldwork fundamentals');
    await expect(canonical).toHaveAttribute('href', 'https://solarafieldschool.com/courses/fieldwork-fundamentals');
});

// ── Página 404 ──
const missingPage = readFileSync(resolve('site/404.html'), 'utf8');
test('página 404: sale con su diseño en cualquier dirección que no exista, en los dos idiomas', { tag: '@esencial' }, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const route of ['/no-existe', '/cursos/nada', '/a/b/c/nada.html?x=1']) {
        const response = await page.goto(route);
        expect(response.status(), route).toBe(404);
        await expect(page.locator('h1:visible'), route).toHaveText('No encontramos esta página');
        await expect(page.locator('#site-footer .d-footer-links a').first(), route).toBeVisible();
        // Los estilos, los scripts y los enlaces salen de la raíz aunque la dirección tenga carpetas.
        expect(await page.evaluate(() => getComputedStyle(document.querySelector('.org-hero')).backgroundImage + getComputedStyle(document.querySelector('h1')).fontFamily), route).toContain('ZT Nature');
        await expect(page.locator('.org-actions a').first(), route).toHaveJSProperty('href', `${origin}/catalog.html`);
    }
    await expect(page).toHaveTitle('Página no encontrada | Solara');
    await expect(page.locator('.org-actions a')).toHaveText(['Ver los cursos', 'Ir a la portada', 'Leer el blog', 'Escríbenos']);
    // «Escríbenos» abre el formulario ahí mismo.
    await page.locator('.org-actions a', { hasText: 'Escríbenos' }).click();
    await expect(page.locator('.help-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    // En inglés.
    await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
    await page.goto('/cursos/nada');
    await expect(page.locator('h1:visible')).toHaveText('We can’t find this page');
    await expect(page).toHaveTitle('Page not found | Solara');
    await page.locator('.org-actions a', { hasText: 'Go to the home page' }).click();
    await expect(page.locator('#hero-title')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
    expect(errors).toEqual([]);
});

test('página 404: también funciona dentro de la carpeta de GitHub Pages', async ({ page }) => {
    // GitHub Pages publica el sitio en /Solana/; version-assets.mjs cambia la base al publicar.
    const published = withBase(missingPage, publishedBase('dueño/Solana'));
    const outside = [];
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (route.request().resourceType() === 'document' && url.pathname === '/Solana/cursos/nada') return route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: published });
        if (!url.pathname.startsWith('/Solana/')) { outside.push(url.pathname); return route.abort(); }
        return route.fulfill({ response: await route.fetch({ url: `${url.origin}${url.pathname.replace('/Solana', '')}${url.search}` }) });
    });
    await page.goto('/Solana/cursos/nada');
    await expect(page.locator('h1:visible')).toHaveText('No encontramos esta página');
    await expect(page.locator('#site-footer .d-footer-links a').first()).toBeVisible();
    await expect(page.locator('.org-actions a').first()).toHaveJSProperty('href', `${origin}/Solana/catalog.html`);
    await page.waitForLoadState('networkidle');
    expect(outside, 'archivos pedidos fuera de /Solana/').toEqual([]);
});

// ── Fotos que se alternan: solo se descargan la que se ve y la que sigue ──
for (const [name, route, selector, files] of [
    ['portada', '/', '#experiences-slides img', ['paisaje-manuel-antonio.jpg', 'paisaje-arenal.jpg', 'paisaje-playa-el-jobo.jpg']],
    ['inicio de sesión', '/login.html', '.auth-stamp-photos img', ['cartago-grabado.jpg', 'grabado-manuel-antonio.jpg', 'grabado-arenal.jpg']]
]) {
    test(`${name}: las fotos que se alternan se descargan de una en una`, async ({ page }) => {
        // Solo cuentan las de este grupo: otras tarjetas de la portada usan los mismos paisajes. Sin «src» no hay descarga.
        const asked = () => page.locator(selector).evaluateAll((images) => images.filter((image) => image.getAttribute('src') || image.srcset).map((image) => image.dataset.file));
        await page.goto(route);
        // Sin esperar a que la foto deje de moverse (su acercamiento lento dura hasta que cambia).
        await page.locator(selector).first().evaluate((image) => image.scrollIntoView({ block: 'center' }));
        await expect.poll(asked).toEqual(files.slice(0, 2));
        // Al pasar a la segunda, pide la tercera.
        await expect(page.locator(`${selector}.is-active`)).toHaveAttribute('data-file', files[1], { timeout: 9000 });
        await expect.poll(asked).toEqual(files);
    });

    test(`${name}: si la foto siguiente no carga, se sigue con la que viene después`, async ({ page }) => {
        await page.route(`**/media/**/${files[1].replace('.jpg', '.*')}`, (route) => route.fulfill({ status: 404, body: '' }));
        await page.goto(route);
        await page.locator(selector).first().scrollIntoViewIfNeeded();
        await expect(page.locator(`${selector}[data-file="${files[1]}"]`)).toHaveCount(0);
        await expect(page.locator(`${selector}.is-active`)).toHaveAttribute('data-file', files[2], { timeout: 9000 });
        await expect.poll(() => page.locator(`${selector}.is-active`).evaluate((image) => image.naturalWidth)).toBeGreaterThan(300);
    });
}

test('con «reducir movimiento» solo se descarga la foto que se ve', async ({ browser }) => {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const asked = [];
    page.on('request', (request) => { const file = request.url().split('/').pop(); if (/^(paisaje-|grabado-|cartago-grabado)/.test(file)) asked.push(file); });
    await page.goto(`${origin}/login.html`);
    await page.locator('.auth-stamp').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect([...new Set(asked)]).toEqual(['cartago-grabado.jpg']);
    await page.goto(`${origin}/`);
    await page.locator('#experiences').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('#experiences-slides img').evaluateAll((images) => images.filter((image) => image.getAttribute('src') || image.srcset).map((image) => image.dataset.file))).toEqual(['paisaje-manuel-antonio.jpg']);
    await page.close();
});
