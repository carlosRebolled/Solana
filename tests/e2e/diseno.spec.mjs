// Aspecto común del sitio: alto contraste, colores de estado, bordes de campos, encabezado, pie y desbordes.
// Se mide lo que el navegador pinta de verdad (colores calculados y posiciones), no el texto de los estilos.
import { test, expect } from '@playwright/test';
import { mockServer } from './pago-server.mjs';

// «Escríbenos» de la portada va de a una pregunta: elegir el tipo lleva a la del mensaje.
const writeToUs = async (page) => { await page.locator('#home-feedback .feedback-kind').first().click(); await page.locator('#home-feedback [data-step-next]').click(); await expect(page.locator('#home-feedback textarea')).toBeVisible(); };

const themes = ['dark', 'light', 'black', 'brown'];
const PUBLIC = ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/article.html?post=cuaderno-de-campo', '/organizations.html', '/certificate.html', '/login.html', '/checkout.html', '/privacy.html', '/terms.html'];

// Deja elegidos el modo, los ajustes de accesibilidad y el idioma antes de abrir la página.
const prefer = (page, { theme = 'dark', a11y = null, lang = 'es' } = {}) => page.addInitScript(({ theme, a11y, lang }) => {
    localStorage.setItem('solara-theme', theme);
    localStorage.setItem('solara-language', JSON.stringify([lang]));
    if (a11y) localStorage.setItem('solara-a11y', JSON.stringify(a11y));
}, { theme, a11y, lang });
const asStudent = (page) => page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
const open = async (page, route) => { await page.goto(route); await page.waitForLoadState('networkidle'); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toEnd = async (page) => {
    // Dos veces: al llegar abajo se cargan imágenes que alargan la página.
    for (let i = 0; i < 2; i += 1) { await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(350); }
};

// Colores pintados del primer elemento visible de cada selector, y su contraste con lo que tiene detrás.
const paint = (page, selectors) => page.evaluate((selectors) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    const parse = (color) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (front, back) => [0, 1, 2].map((i) => front[i] * front[3] + back[i] * (1 - front[3])).concat(1);
    const behind = (node) => {
        const layers = [];
        for (let e = node; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= .999) break; }
        return layers.reverse().reduce((back, front) => over(front, back), [255, 255, 255, 1]);
    };
    const light = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    return Object.fromEntries(selectors.map((selector) => {
        const e = [...document.querySelectorAll(selector)].find((node) => node.checkVisibility());
        if (!e) return [selector, null];
        const style = getComputedStyle(e); const back = behind(e); const outside = behind(e.parentElement);
        return [selector, {
            color: style.color, background: style.backgroundColor, line: style.borderTopColor,
            text: ratio(over(parse(style.color), back), back),
            border: Math.min(ratio(over(parse(style.borderTopColor), outside), outside), ratio(over(parse(style.borderTopColor), back), back)),
            example: 'placeholder' in e ? ratio(over(parse(getComputedStyle(e, '::placeholder').color), back), back) : null
        }];
    }));
}, selectors);

for (const theme of themes) {
    test(`alto contraste (${theme}): cambian de verdad los colores del sitio y todo se lee a 7:1 o más`, async ({ page }) => {
        const places = [
            ['/', ['.d-top', 'h1', '#main-navigation a', '.site-footer a', '.home-quote-card']],
            ['/catalog.html', ['h1', '.d-login', '.course-row-body h3', '.cat-group-head h2', '.cat-field input']],
            ['/es/courses/fieldwork-fundamentals.html', ['.buy-card', '#buy-price', '#buy-now', '#add-course']],
            ['/login.html', ['.auth-input', '.auth-field', 'button[type="submit"]']]
        ];
        await prefer(page, { theme });
        const measure = async () => { const all = {}; for (const [route, list] of places) { await open(page, route); all[route] = await paint(page, list); } return all; };
        const normal = await measure();
        await page.evaluate(() => localStorage.setItem('solara-a11y', JSON.stringify({ colors: 'contrast' })));
        const strong = await measure();
        for (const [route, list] of places) for (const selector of list) {
            const [before, after] = [normal[route][selector], strong[route][selector]];
            expect(after, `${route} ${selector} existe`).toBeTruthy();
            expect([after.color, after.background].join(), `${route} ${selector} cambia`).not.toBe([before.color, before.background].join());
            expect(after.text, `${route} ${selector} se lee`).toBeGreaterThanOrEqual(7);
        }
        // El fondo es negro (o blanco, en Claro y en Café), no el verde de la marca.
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--d-bg').trim())).toBe(['light', 'brown'].includes(theme) ? '#FFFFFF' : '#000000');
    });

    test(`alto contraste (${theme}): también en el campus, la clase y las ventanas`, async ({ page }) => {
        await prefer(page, { theme, a11y: { colors: 'contrast' } });
        await asStudent(page);
        await open(page, '/campus.html');
        for (const [name, box] of Object.entries(await paint(page, ['#campus-site-link', '#campus-side', '#campus-main', 'h1', '.campus-card-body h3']))) expect(box?.text, name).toBeGreaterThanOrEqual(7);
        await open(page, '/lesson.html?course=campo');
        await expect(page.locator('.ws-outline')).toBeVisible();
        for (const [name, box] of Object.entries(await paint(page, ['h1', '.ws-outline', '.aula-box']))) expect(box?.text, name).toBeGreaterThanOrEqual(7);
        await open(page, '/catalog.html');
        await page.locator('#settings-toggle').click();
        expect((await paint(page, ['#settings-panel']))['#settings-panel'].text).toBeGreaterThanOrEqual(7);
        await page.keyboard.press('Escape');
        await page.locator('.help-bubble').click();
        const help = await paint(page, ['.help-header h2', '.help-panel']);
        for (const [name, box] of Object.entries(help)) expect(box?.text, name).toBeGreaterThanOrEqual(7);
    });

    test(`campos (${theme}): el borde se distingue a 3:1 y el texto de ejemplo se lee`, async ({ page }) => {
        await prefer(page, { theme });
        for (const [route, list, before] of [
            ['/', ['#home-feedback textarea'], writeToUs],
            ['/', ['#home-feedback input[type="email"]'], async (page) => { await writeToUs(page); await page.locator('#home-feedback textarea').fill('Una pregunta sobre los cursos.'); await page.locator('#home-feedback [data-step-next]').click(); }],
            ['/catalog.html', ['.cat-field input', '.cat-field select', '.d-search-field']],
            ['/login.html', ['#login-email']],
            ['/blog.html', ['.blog-search', '.blog-newsletter-fields input']],
            ['/certificate.html', ['.verify-row input']]
        ]) {
            await open(page, route);
            await before?.(page);
            for (const [name, box] of Object.entries(await paint(page, list))) {
                expect(box, `${route} ${name} existe`).toBeTruthy();
                expect(box.border, `${route} ${name}: borde`).toBeGreaterThanOrEqual(3);
                if (box.example !== null && !name.includes('select')) expect(box.example, `${route} ${name}: ejemplo`).toBeGreaterThanOrEqual(4.5);
            }
        }
    });
}

test('estados: rojo, verde y naranja del manual, y en Claro oscurecidos para que se lean', async ({ page }) => {
    await page.goto('/catalog.html');
    const read = (theme) => page.evaluate((theme) => { document.documentElement.dataset.theme = theme; const s = getComputedStyle(document.documentElement); return ['danger', 'success', 'warning'].map((name) => s.getPropertyValue(`--d-${name}`).trim().toUpperCase()); }, theme);
    for (const theme of ['dark', 'black']) expect(await read(theme), theme).toEqual(['#F87171', '#4ADE80', '#FB923C']);
    expect(await read('light')).toEqual(['#B3261E', '#1B6E3C', '#9A4A0B']);
    expect(await read('brown')).toEqual(['#9E2018', '#1C5A34', '#84400A']);
});

test('un campo con error se ve distinto de uno que solo está seleccionado', async ({ page }) => {
    await prefer(page);
    await open(page, '/');
    await writeToUs(page);
    const field = page.locator('#home-feedback textarea');
    const line = () => field.evaluate((e) => getComputedStyle(e).borderTopColor);
    await field.focus();
    await expect.poll(line).toBe('rgb(217, 238, 146)');
    await page.locator('#home-feedback [data-step-next]').click();
    await expect(field).toHaveAttribute('aria-invalid', /.*/);
    await field.evaluate((e) => e.blur());
    await expect.poll(line).toBe('rgb(248, 113, 113)');
});

for (const [lang, widths] of [['es', [990, 1010, 1024, 1035]], ['en', [915, 940, 960]]]) {
    test(`encabezado con «menos movimiento» (${lang}): no parpadea ni se sale`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await prefer(page, { lang });
        for (const width of widths) {
            await page.setViewportSize({ width, height: 800 });
            await open(page, '/catalog.html');
            const seen = await page.evaluate(() => new Promise((done) => {
                let changes = 0; let most = 0;
                const watch = new MutationObserver((list) => { changes += list.length; });
                watch.observe(document.querySelector('.d-top'), { attributes: true, attributeFilter: ['class'] });
                const timer = setInterval(() => { most = Math.max(most, document.documentElement.scrollWidth - innerWidth); }, 5);
                setTimeout(() => { watch.disconnect(); clearInterval(timer); done({ changes, most }); }, 500);
            }));
            expect(seen.changes, `${width} px`).toBeLessThanOrEqual(3);
            expect(seen.most, `${width} px`).toBeLessThanOrEqual(0);
        }
    });
}

test('«Ir al contenido» se ve entero al llegar con el teclado, por encima del encabezado', async ({ page }) => {
    await prefer(page);
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        for (const route of ['/', '/catalog.html', '/blog.html', '/es/courses/fieldwork-fundamentals.html', '/login.html', '/checkout.html']) {
            await open(page, route);
            const skip = page.locator('.skip');
            await skip.focus();
            await expect.poll(() => skip.evaluate((e) => {
                const box = e.getBoundingClientRect(); let seen = 0;
                for (let x = 1; x < 6; x += 1) for (let y = 1; y < 6; y += 1) seen += document.elementFromPoint(box.x + box.width * x / 6, box.y + box.height * y / 6) === e ? 1 : 0;
                return seen;
            }), `${route} a ${width} px`).toBe(25);
            expect((await paint(page, ['.skip']))['.skip'].text).toBeGreaterThanOrEqual(4.5);
        }
    }
});

test('pie: al final de la página nada tapa la línea legal, tampoco la barra de compra', async ({ page }) => {
    test.setTimeout(90_000);
    await prefer(page);
    for (const width of [320, 390, 768, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html']) {
            await open(page, route);
            await toEnd(page);
            const covered = await page.evaluate(() => {
                const covers = [...document.querySelectorAll('.back-to-top, .help-bubble, .sticky-buy[data-visible="true"]')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((e) => [e.className, e.getBoundingClientRect()]);
                const walk = document.createTreeWalker(document.querySelector('.d-footer-bottom'), NodeFilter.SHOW_TEXT); const range = document.createRange(); const hits = [];
                while (walk.nextNode()) {
                    if (!walk.currentNode.data.trim()) continue;
                    range.selectNodeContents(walk.currentNode);
                    for (const q of range.getClientRects()) for (const [name, k] of covers) if (q.left < k.right && q.right > k.left && q.top < k.bottom && q.bottom > k.top) hits.push(`${name}: ${walk.currentNode.data.trim()}`);
                }
                return hits;
            });
            expect(covered, `${route} a ${width} px`).toEqual([]);
        }
    }
});

test('curso: al bajar con Tab por el pie, lo enfocado no queda detrás de la barra de compra', async ({ page }) => {
    await prefer(page);
    await open(page, '/es/courses/fieldwork-fundamentals.html');
    // Desde el final del contenido, con el pie todavía fuera de la pantalla: el navegador baja lo justo en cada Tab.
    await page.locator('main :is(a, button):visible').last().focus();
    let checked = 0;
    for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(60);
        const seen = await page.evaluate(() => {
            const e = document.activeElement; const bar = document.querySelector('.sticky-buy');
            return { inside: Boolean(e.closest('.site-footer')), name: e.textContent.trim() || e.getAttribute('aria-label'), bottom: e.getBoundingClientRect().bottom, bar: bar.dataset.visible === 'true' ? bar.getBoundingClientRect().top : innerHeight };
        });
        if (!seen.inside) { if (checked) break; continue; }
        checked += 1;
        expect(seen.bottom, seen.name).toBeLessThanOrEqual(seen.bar + 1);
    }
    expect(checked).toBeGreaterThan(8);
});

test('pie: enlaces, redes y contacto van en una sola fila desde 1090 px', async ({ page }) => {
    for (const lang of ['es', 'en']) {
        await prefer(page, { lang });
        for (const width of [1090, 1280, 1440, 1920]) {
            await page.setViewportSize({ width, height: 800 });
            await open(page, '/catalog.html');
            const [links, contact] = await page.evaluate(() => ['.d-footer-links', '.d-footer-contact'].map((s) => { const { left, right, top, bottom } = document.querySelector(s).getBoundingClientRect(); return { left, right, top, bottom }; }));
            expect(contact.top, `${lang} ${width} px`).toBeLessThan(links.bottom);
            expect(contact.left, `${lang} ${width} px`).toBeGreaterThanOrEqual(links.right);
            expect(await overflow(page), `${lang} ${width} px`).toBeLessThanOrEqual(0);
        }
    }
});

test('encabezado: en el celular los botones no tocan el borde y en pantallas muy bajas deja de estar fijo', async ({ page }) => {
    await prefer(page);
    for (const width of [320, 390, 620]) {
        await page.setViewportSize({ width, height: 800 });
        await open(page, '/catalog.html');
        const gap = await page.evaluate(() => { const top = document.querySelector('.d-top').getBoundingClientRect().top; return Math.min(...[...document.querySelectorAll('.d-brand img, .d-nav .nav-actions > *, .d-nav .d-search-field')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().top - top)); });
        expect(gap, `${width} px`).toBeGreaterThanOrEqual(8);
    }
    for (const [width, height] of [[320, 256], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await open(page, '/es/courses/fieldwork-fundamentals.html');
        await page.evaluate(() => scrollTo({ top: 2100, behavior: 'instant' }));
        await expect(page.locator('.sticky-buy')).toHaveAttribute('data-visible', 'true');
        await page.waitForTimeout(400);
        const [head, bar] = await page.evaluate(() => [document.querySelector('.d-top').getBoundingClientRect().bottom, document.querySelector('.sticky-buy').getBoundingClientRect()].map((v) => (typeof v === 'number' ? v : { top: v.top, bottom: v.bottom })));
        expect(head).toBeLessThanOrEqual(0);
        // La barra de compra sigue fija abajo: es la que lleva a pagar.
        expect(bar.bottom).toBeLessThanOrEqual(height + 1);
        expect(bar.top).toBeGreaterThan(height * .6);
    }
});

test('Configuración: se cierra al salir con Tab y sigue abierta después de elegir', async ({ page }) => {
    await prefer(page);
    await open(page, '/catalog.html');
    const panel = page.locator('#settings-panel');
    await page.locator('#settings-toggle').click();
    await panel.locator('[data-group="text"] [data-value="large"]').click();
    await expect(panel).toBeVisible();
    await panel.locator('button, input, a, select').filter({ visible: true }).last().focus();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(panel).toBeHidden();
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
});

test('curso a 900 px: la vista previa y la compra van lado a lado, sin media pantalla vacía', async ({ page }) => {
    await prefer(page);
    await page.setViewportSize({ width: 900, height: 900 });
    for (const route of ['/es/courses/fieldwork-fundamentals.html', '/es/courses/reading-the-landscape.html']) {
        await open(page, route);
        const [side, preview, buy] = await page.evaluate(() => ['.course-hero-side', '.lesson-preview', '.buy-card'].map((s) => { const { left, right, top, width } = document.querySelector(s).getBoundingClientRect(); return { left, right, top, width }; }));
        expect(side.width, route).toBeGreaterThan(780);
        expect(Math.max(preview.left, buy.left), route).toBeGreaterThanOrEqual(Math.min(preview.right, buy.right));
        expect(Math.abs(preview.top - buy.top), route).toBeLessThanOrEqual(2);
    }
});

// El borde derecho de cada bloque llega al borde de su fila, y la columna del texto baja casi tanto como la de al lado.
test('en computadora no queda media pantalla vacía: curso, relacionados, catálogo, blog y organizaciones', async ({ page }) => {
    await prefer(page);
    const box = (selector) => page.locator(selector).evaluate((node) => { const { top, right, bottom, left, width } = node.getBoundingClientRect(); return { top, right, bottom, left, width }; });
    const lastFills = async (grid) => {
        const [row, last] = [await box(grid), await box(`${grid} > :last-child`)];
        expect(Math.abs(row.right - last.right), grid).toBeLessThanOrEqual(2);
    };
    for (const width of [1100, 1366, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const route of ['/es/courses/fieldwork-fundamentals.html', '/es/courses/observing-biodiversity.html']) {
            await open(page, route);
            const [includes, side] = [await box('.cd-includes'), await box('.course-hero-side')];
            expect(includes.right, `${route} a ${width} px`).toBeLessThanOrEqual(side.left);
            expect(Math.abs(includes.bottom - side.bottom), `${route} a ${width} px`).toBeLessThanOrEqual(2);
            await lastFills('#related-courses');
        }
        await open(page, '/catalog.html');
        await expect(page.locator('.course-row').first()).toBeVisible();
        for (const grid of await page.locator('.course-row-grid').all()) {
            const [row, last] = await grid.evaluate((node) => [node, node.lastElementChild].map((item) => item.getBoundingClientRect().right));
            expect(Math.abs(row - last), `catálogo a ${width} px`).toBeLessThanOrEqual(2);
        }
        await open(page, '/blog.html');
        await expect(page.locator('.blog-latest .editorial-card').first()).toBeVisible();
        await lastFills('.blog-latest .editorial-grid');
        // Organizaciones usa el mismo ancho que el encabezado del sitio.
        await open(page, '/organizations.html');
        const [photo, cards] = [await box('.org-hero-photo'), await box('.org-cards')];
        expect(Math.abs(photo.right - cards.right), `organizaciones a ${width} px`).toBeLessThanOrEqual(2);
        expect(cards.width, `organizaciones a ${width} px`).toBeGreaterThan(Math.min(width, 1600) * 0.88);
    }
});

test('campus: «Mis créditos» cabe en un celular angosto', async ({ page }) => {
    await prefer(page);
    await asStudent(page);
    for (const width of [320, 344, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await open(page, '/campus.html#credits');
        await expect(page.locator('.credits-top')).toBeVisible();
        expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(0);
    }
});

test('créditos en Claro: ningún fondo es blanco puro y el recuadro se distingue de la tarjeta', async ({ page }) => {
    await prefer(page, { theme: 'light' });
    await asStudent(page);
    await open(page, '/campus.html#credits');
    const box = await paint(page, ['.rw-card', '.rw-hero', '.rw-pill']);
    for (const [name, value] of Object.entries(box)) if (value) expect(value.background, name).not.toBe('rgb(255, 255, 255)');
    expect(box['.rw-card'].background).toBe('rgb(243, 245, 237)');
    expect(box['.rw-hero'].background).not.toBe(box['.rw-card'].background);
});

test('Ayuda en Claro: se lee el título de la ventana', async ({ page }) => {
    await prefer(page, { theme: 'light' });
    await open(page, '/catalog.html');
    await page.locator('.help-bubble').click();
    expect((await paint(page, ['.help-header h2']))['.help-header h2'].text).toBeGreaterThanOrEqual(4.5);
});

// ── Fotos nítidas: la copia que elige el navegador nunca se estira más de 10 % ──
for (const [width, scale] of [[1440, 1], [390, 2]]) {
    test(`fotos nítidas a ${width} px: ninguna se ve estirada más de 10 %`, async ({ browser, baseURL }) => {
        test.setTimeout(60_000);
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await prefer(page);
        const blurry = [];
        let measured = 0;
        for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/article.html?post=cuaderno-de-campo']) {
            await open(page, route);
            const found = await page.evaluate(async () => {
                const list = [];
                for (const image of document.querySelectorAll('main img[srcset]')) {
                    const box = image.getBoundingClientRect();
                    if (!box.width || !box.height || image.checkVisibility?.({ visibilityProperty: true }) === false) continue;
                    image.scrollIntoView({ block: 'center', behavior: 'instant' });
                    for (let i = 0; i < 40 && !(image.complete && image.naturalWidth); i += 1) await new Promise((done) => setTimeout(done, 50));
                    // Con «srcset», naturalWidth viene ajustado a «sizes»: el tamaño real del archivo se lee cargándolo aparte.
                    const file = new Image();
                    file.src = image.currentSrc;
                    await file.decode();
                    const [across, down] = [image.clientWidth / file.naturalWidth, image.clientHeight / file.naturalHeight];
                    const stretch = (getComputedStyle(image).objectFit === 'cover' ? Math.max(across, down) : across) * devicePixelRatio;
                    list.push({ file: image.currentSrc.split('/media/')[1], width: image.clientWidth, stretch: Math.round(stretch * 100) / 100 });
                }
                return list;
            });
            expect(found.length, `fotos en ${route}`).toBeGreaterThan(0);
            measured += found.length;
            for (const { file, width: shown, stretch } of found) if (stretch > 1.1) blurry.push(`${route} ${file} a ${shown} px: ×${stretch}`);
        }
        await context.close();
        expect(measured).toBeGreaterThan(12);
        expect(blurry).toEqual([]);
    });
}

test('pago: el resumen va antes del formulario en el celular y a su derecha en computadora', async ({ page }) => {
    await prefer(page);
    await page.addInitScript(() => localStorage.setItem('solara-demo-cart', '["campo"]')); // vacío, en su lugar salen los cursos
    await open(page, '/checkout.html');
    const boxes = () => Promise.all(['.co-summary', '#checkout-form'].map((selector) => page.locator(selector).boundingBox()));
    await page.setViewportSize({ width: 390, height: 844 });
    let [summary, form] = await boxes();
    expect(summary.y + summary.height).toBeLessThanOrEqual(form.y);
    await page.setViewportSize({ width: 1440, height: 900 });
    [summary, form] = await boxes();
    expect(summary.x).toBeGreaterThan(form.x + form.width);
    expect(Math.abs(summary.y - form.y)).toBeLessThan(2);
});

// Palabras partidas sin guion: la que ocupa más de un renglón y no lleva guion propio.
const brokenWords = (page, selector) => page.locator(selector).evaluateAll((nodes) => nodes.flatMap((node) => {
    const found = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.parentElement.checkVisibility()) continue;
        for (const word of text.data.matchAll(/[\p{L}\p{N}]+/gu)) {
            const range = document.createRange();
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            if (new Set([...range.getClientRects()].filter((box) => box.width > 0).map((box) => Math.round(box.top))).size > 1) found.push(word[0]);
        }
    }
    return found;
}));

test('letra al 175 %: ni los títulos del celular ni los enlaces del pie se parten a mitad de palabra', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const lang of ['es', 'en']) {
        await prefer(page, { a11y: { scale: 175 }, lang });
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, '/');
        expect(await brokenWords(page, '.home-quotes-top'), `${lang} testimonios`).toEqual([]);
        // Las flechas quedan entre el título y las tarjetas, sin tapar nada.
        const [top, arrow, card] = await page.evaluate(() => ['.home-quotes-note', '.home-quote-arrow.is-next', '.home-quote-card'].map((s) => { const { top, bottom } = document.querySelector(s).getBoundingClientRect(); return { top, bottom }; }));
        expect(arrow.top, lang).toBeGreaterThanOrEqual(top.bottom);
        expect(arrow.bottom, lang).toBeLessThanOrEqual(card.top);
        for (const [width, path] of [[390, '/404.html'], [360, '/404.html'], [390, '/organizations.html']]) {
            await page.setViewportSize({ width, height: 844 });
            await open(page, path);
            expect(await brokenWords(page, '.org-hero h1'), `${lang} ${path} a ${width} px`).toEqual([]);
        }
        for (const width of [1100, 1280, 1440]) {
            await page.setViewportSize({ width, height: 800 });
            await open(page, '/blog.html');
            expect(await brokenWords(page, '.d-footer-links'), `${lang} pie a ${width} px`).toEqual([]);
            expect(await overflow(page), `${lang} ${width} px`).toBeLessThanOrEqual(0);
        }
    }
});

// Los botones solo se dibujan cuando el servidor los tiene activos.
const quickSignIn = async (page) => { (await mockServer(page, { user: null })).site.quickSignIn = ['google', 'microsoft', 'apple']; };

test('letra grande: los botones de inicio rápido no se enciman ni se salen de su borde', async ({ page }) => {
    await quickSignIn(page);
    for (const scale of [130, 175]) {
        await prefer(page, { a11y: { scale } });
        for (const width of [360, 390, 768, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            await open(page, '/login.html');
            const spill = await page.locator('.auth-social-btn').evaluateAll((buttons) => buttons.map((button) => button.scrollWidth - button.clientWidth));
            expect(spill.length).toBe(3);
            expect(Math.max(...spill), `${width} px al ${scale} %`).toBeLessThanOrEqual(0);
            expect(await overflow(page), `${width} px al ${scale} %`).toBeLessThanOrEqual(0);
        }
    }
});

test('inicio rápido: «Microsoft» no toca el borde de su botón en celular ni en tableta', async ({ page }) => {
    await quickSignIn(page);
    await prefer(page);
    for (const width of [381, 390, 414, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await open(page, '/login.html');
        const buttons = await page.locator('.auth-social-btn').evaluateAll((nodes) => nodes.map((node) => {
            const box = node.getBoundingClientRect();
            const text = node.querySelector('span').getBoundingClientRect();
            return { width: Math.round(box.width), left: node.querySelector('svg').getBoundingClientRect().left - box.left, right: box.right - text.right };
        }));
        expect(buttons.length).toBe(3);
        for (const { left, right } of buttons) expect(Math.min(left, right), `${width} px`).toBeGreaterThanOrEqual(7);
        if (width === 1366) expect(new Set(buttons.map((button) => button.width)).size, 'en computadora miden lo mismo').toBe(1);
        expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(0);
    }
});

test('certificado: un diploma de muestra enseña dónde está el folio, en los dos idiomas', async ({ page }) => {
    await prefer(page);
    await open(page, '/certificate.html');
    await expect(page.getByRole('img', { name: 'Ejemplo de certificado: el folio está abajo, a la derecha de la fecha' })).toBeVisible();
    // En el celular el folio de la muestra no se alcanza a leer: la explicación está a la vista.
    await expect(page.locator('.verify-sample .verify-note')).toHaveText('El folio está abajo, a la derecha de la fecha.');
    await expect(page.locator('#verify-form #verify-code')).toBeVisible();
    // La página lateral cambia el idioma: la muestra se vuelve a dibujar, una sola vez.
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    await open(page, '/certificate.html');
    await expect(page.getByRole('img', { name: /^Sample certificate/ })).toHaveCount(1);
});

for (const [name, a11y, widths] of [
    ['tamaño normal', null, [320, 344, 390, 768, 1024, 1280, 1920]],
    ['texto al 175 %', { scale: 175 }, [320, 336, 390, 624, 660, 688, 768, 1280]],
    ['lectura fácil', { readable: true }, [320, 390, 640, 1024]]
]) {
    test(`ninguna página pública se sale de la pantalla: ${name}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await prefer(page, { a11y });
        const wide = [];
        for (const route of PUBLIC) {
            await open(page, route);
            for (const width of widths) {
                await page.setViewportSize({ width, height: 800 });
                await page.waitForTimeout(70);
                const extra = await overflow(page);
                if (extra > 0) wide.push(`${route} a ${width} px: +${extra}`);
            }
        }
        expect(wide).toEqual([]);
    });
}
