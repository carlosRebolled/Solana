// Pruebas funcionales, responsive y de accesibilidad básica del sitio público.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';

const routes = [
    '/', '/catalog.html', '/catalog.html?school=biodiversidad', '/catalog.html?path=observador-de-campo',
    '/course.html?course=campo', '/course.html?course=sendero', '/course.html?course=no-existe',
    '/checkout.html', '/login.html', '/blog.html', '/article.html?post=cuaderno-de-campo', '/privacy.html', '/terms.html', '/organizations.html', '/certificate.html', '/certificate.html?folio=SFS-2222-2222'
];

const viewports = [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [768, 1024], [430, 932], [390, 844], [375, 667]];

function trackErrors(page) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    // El navegador cancela (ERR_ABORTED) lo que ya no hace falta: el resto de un video al leer sus metadatos, o las fotos y los dibujos a medio
    // bajar al cambiar de página. No es un error del sitio. Un archivo que falta sí se detecta: responde 404 y sale arriba, en la consola.
    page.on('requestfailed', (request) => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(`${request.url()} ${request.failure()?.errorText}`);
    });
    return errors;
}


// Modo de color desde el panel «Configuración» (en el campus y el panel sigue el menú #theme-toggle).
const THEME_VALUES = { Oscuro: 'dark', Negro: 'black', Café: 'brown', Claro: 'light' };
async function setTheme(page, name) {
    await page.waitForLoadState('networkidle');
    await page.locator('#settings-toggle').click();
    await page.locator(`#settings-panel [data-group="theme"] [data-value="${THEME_VALUES[name]}"]`).click();
    await page.keyboard.press('Escape');
}

// El idioma se cambia con las banderas del encabezado.
async function setLanguage(page, language) {
    await page.waitForLoadState('networkidle');
    await page.locator(`#language-switch [data-value="${language}"]`).dispatchEvent('click'); // en el celular está dentro del menú
    await expect(page.locator('html')).toHaveAttribute('lang', language);
}

for (const route of routes) {
    test(`abre ${route} sin errores y con un solo h1`, { tag: '@esencial' }, async ({ page }) => {
        const errors = trackErrors(page);
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('h1:visible')).toHaveCount(1);
        await expect(page.locator('#site-footer .d-footer-links a').first()).toBeVisible();
        const unnamed = await page.$$eval('button, a[href]', (items) => items.filter((item) => item.checkVisibility() && !item.closest('[aria-hidden="true"]') && !(item.getAttribute('aria-label') || item.textContent.trim() || item.querySelector('img[alt]:not([alt=""])'))).map((item) => item.outerHTML.slice(0, 80)));
        expect(unnamed, 'botones o enlaces sin nombre accesible').toEqual([]);
        const noAlt = await page.$$eval('img', (images) => images.filter((image) => !image.hasAttribute('alt')).map((image) => image.src));
        expect(noAlt, 'imágenes sin atributo alt').toEqual([]);
        expect(errors).toEqual([]);
    });
}

test.describe('responsive', () => {
    for (const [width, height] of viewports) {
        for (const route of ['/', '/catalog.html', '/catalog.html?path=observador-de-campo', '/course.html?course=campo', '/login.html']) {
            test(`${route} sin desbordamiento horizontal a ${width}×${height}`, async ({ page }) => {
                await page.setViewportSize({ width, height });
                await page.goto(route);
                await page.waitForLoadState('networkidle');
                const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
                expect(overflow).toBeLessThanOrEqual(0);
                const clipped = await page.$$eval('h1, h2, h3', (headings) => headings.filter((heading) => heading.checkVisibility() && !heading.classList.contains('sr-only') && heading.scrollWidth > heading.clientWidth + 2).map((heading) => heading.textContent.trim().slice(0, 40)));
                expect(clipped, 'títulos cortados').toEqual([]);
            });
        }
    }
});

// Los tres cursos Disponibles a $39 USD, para probar el carrito, los pagos y el desbloqueo sin depender
// de la fecha (en la demostración real, «biodiversidad» es Early Bird hasta su lanzamiento).
async function allAvailable(page) {
    await page.route('**/js/data.js', async (route) => {
        const body = readFileSync(new URL('../../site/js/data.js', import.meta.url), 'utf8').replace(/sale: \{[^}]*\}/g, "sale: { status: 'published', price: 39 }");
        await route.fulfill({ body, contentType: 'text/javascript' });
    });
}

// Entra con la cuenta de demostración desde el formulario (cualquier correo y contraseña).
async function demoLogin(page) {
    await page.waitForLoadState('networkidle');
    await page.fill('#login-email', 'estudiante@ejemplo.com');
    await page.fill('#login-password', 'demostracion');
    await page.locator('#login-form button[type=submit]').click();
}

test('menú móvil: abre, enfoca el primer enlace y se cierra con Escape', { tag: '@esencial' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/catalog.html');
    const toggle = page.locator('#navigation-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#main-navigation a').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
    await toggle.click();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('portada: encabezado del sitio, cursos con filtro por nivel, blog, preguntas y «Escríbenos»', { tag: '@esencial' }, async ({ page }) => {
    await allAvailable(page);
    await page.goto('/');
    await expect(page.locator('#main-navigation a')).toHaveText(['Cursos', 'Blog', 'Organizaciones']);
    await expect(page.locator('#account-link')).toHaveText('Iniciar sesión');
    await expect(page.locator('#open-cart')).toBeVisible();
    await expect(page.locator('#settings-toggle')).toHaveText('Configuración');
    // Orden: cursos, blog y «Escríbenos», con las preguntas dentro, debajo de su texto.
    await expect(page.locator('#write-to-us #questions #faq details')).toHaveCount(4);
    const order = await page.evaluate(() => ['courses', 'blog', 'write-to-us', 'questions'].map((id) => document.getElementById(id).getBoundingClientRect().top));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await expect(page.locator('#catalog-title')).toHaveText('Cursos cortos para futuros educadores ambientales y al aire libre');
    // Los tres cursos de ejemplo y los cuatro anunciados: van de 3 en 3.
    await expect(page.locator('#results')).toHaveText('7 cursos · 3 disponibles');
    await expect(page.locator('#course-list .card')).toHaveCount(3);
    await expect(page.locator('#course-pages .page-dot')).toHaveText(['1', '2', '3']);
    await expect(page.locator('#course-list .card-badge').first()).toHaveText('Disponible');
    // Los videos de muestra duran 24 segundos: no se dice ni se redondea a un minuto.
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#course-list .card').first().locator('.home-course-time')).toBeHidden();
    await expect(page.locator('#course-list .card').first()).not.toContainText(/\d+ (s|min)\b/);
    await expect(page.locator('#course-list .card').first()).toContainText('2 clases');
    // Filtro por nivel.
    await page.locator('#level-filter [data-level="Intermedio"]').click();
    await expect(page.locator('#level-filter [data-level="Intermedio"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#course-list .card')).toHaveCount(1);
    await page.locator('#level-filter [data-level=""]').click();
    await expect(page.locator('#course-list .card')).toHaveCount(3);
    // Blog: los 3 artículos más recientes.
    await expect(page.locator('#home-posts > *')).toHaveCount(3);
    // De 3 en 3: con 6 artículos hay dos bloques y se pasa al segundo con los números.
    const postPages = page.locator('#home-post-pages');
    await expect(postPages).toBeVisible();
    await expect(postPages.locator('.page-dot')).toHaveText(['1', '2']);
    const firstTitle = await page.locator('#home-posts h3').first().textContent();
    await postPages.getByRole('button', { name: 'Página 2' }).click();
    await expect(postPages.locator('[aria-current="page"]')).toHaveText('2');
    await expect(page.locator('#home-posts > *')).toHaveCount(3);
    await expect(page.locator('#home-posts h3').first()).not.toHaveText(firstTitle);
    await postPages.getByRole('button', { name: 'Página anterior' }).click();
    await expect(page.locator('#home-posts h3').first()).toHaveText(firstTitle);
    await expect(page.locator('#home-feedback')).toBeVisible();
});

test('tema: todas las páginas usan el fondo verde bosque del manual de marca', async ({ page }) => {
    for (const route of ['/', '/catalog.html', '/blog.html', '/es/courses/fieldwork-fundamentals.html', '/login.html', '/checkout.html']) {
        await page.goto(route);
        const colors = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('h1')).color]);
        expect(colors, route).toEqual(['rgb(0, 80, 68)', 'rgb(243, 245, 237)']);
    }
});

test('catálogo: filtros, URL y estado vacío', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/catalog.html');
    await page.selectOption('#catalog-school', 'biodiversidad');
    await expect(page).toHaveURL(/school=biodiversidad/);
    await expect(page.locator('.course-row')).toHaveCount(1);
    await page.fill('#catalog-search', 'zzzz');
    await expect(page.locator('.empty-state')).toBeVisible();
    await page.locator('.empty-state button').click();
    await expect(page).toHaveURL(/catalog\.html$/);
    await page.goto('/catalog.html?path=observador-de-campo');
    await expect(page.locator('#catalog-path')).toHaveValue('observador-de-campo');
    await expect(page.locator('.course-row h3')).toHaveText(['Fundamentos de trabajo de campo', 'Observación de biodiversidad', 'Lectura del paisaje']);
});

test('navegación: portada → cursos → curso → vista previa, y el curso lleva al catálogo filtrado', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/');
    await page.locator('#main-navigation a', { hasText: 'Cursos' }).click();
    await expect(page).toHaveURL(/catalog\.html/);
    await page.locator('#catalog-results a[href="./es/courses/fieldwork-fundamentals.html"]').first().click();
    await expect(page).toHaveURL(/es\/courses\/fieldwork-fundamentals\.html/);
    await expect(page.locator('.breadcrumbs a').first()).toBeVisible();
    const crumbs = await page.$$eval('.breadcrumbs a', (links) => links.map((link) => link.getAttribute('href')));
    expect(crumbs.some((href) => /escuela-|escuelas.html|ruta-|ruta.html/.test(href))).toBe(false);
    expect(crumbs).toContain('./catalog.html?school=campo');
    // Sin pagar, la primera clase también está bloqueada: no se ofrece reproducirla ni se carga el video.
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#preview-play')).toBeHidden();
    await expect(page.locator('#preview-caption')).toContainText('se desbloquean al comprar');
    await expect(page.locator('#lesson-preview video')).toHaveCount(0);
});

test('curso: sin temario, aula, docentes ni opiniones; beca con código y sin clase gratis', async ({ page }) => {
    await page.goto('/course.html?course=campo');
    for (const id of ['#temario', '#lecciones', '#docentes', '#opiniones', '#player']) await expect(page.locator(id)).toHaveCount(0);
    // Sin la barra de secciones ni «Qué aprenderás», «Para quién es este curso» y «Preguntas frecuentes».
    for (const id of ['.course-tabs', '#aprendizaje', '#who-its-for', '#preguntas-curso', '#section-dialog', '#course-start']) await expect(page.locator(id)).toHaveCount(0);
    await expect(page.locator('#related')).toBeVisible();
    await expect(page.locator('#course-count')).toHaveText('2 clases');
    await expect(page.locator('#buy-now')).toHaveText('Matricularme ahora');
    await expect(page.locator('body')).not.toContainText(/Clase 1 abierta|clase gratis|Acceso anual/);
    // Beca por convenio: sin sesión pide entrar y vuelve al curso con el formulario abierto.
    await expect(page.locator('.cd-deal')).toHaveText('Gratis con beca de tu colegio');
    await page.locator('#scholarship-toggle').click();
    await expect(page.locator('#buy-message')).toContainText('Para usar tu beca, primero inicia sesión.');
    await expect(page.locator('#buy-message a').first()).toHaveAttribute('href', './login.html?next=.%2Fcourse.html%3Fcourse%3Dcampo%23scholarship');
    await expect(page.locator('#scholarship-form')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart') ?? '[]'))).toEqual([]);
    // Sin comprar, todas las clases están bloqueadas y se puede agregar al carrito.
    await expect(page.locator('#course-status')).toHaveText('Curso disponible');
    await expect(page.locator('#add-course')).toBeEnabled();
    await expect(page.locator('#preview-caption')).toContainText('se desbloquean al comprar');
});

test('idioma: el cambio a inglés traduce las partes generadas', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/');
    await setLanguage(page, 'en');
    await expect(page.locator('#hero-title')).toHaveText('Field skills for outdoor and environmental educators');
    await expect(page.locator('#site-footer .d-footer-col h2')).toHaveText(['Courses', 'Solara', 'Help']);
    await expect(page.locator('#site-footer .d-footer-links a').first()).toHaveText('Fieldwork fundamentals');
    await expect(page.locator('#catalog-title')).toHaveText('Short courses for future outdoor and environmental educators');
    await setLanguage(page, 'es');
    await expect(page.locator('#catalog-title')).toHaveText('Cursos cortos para futuros educadores ambientales y al aire libre');
});

test('carrito: lleva a la página de pago con PayPal en vista previa, sin cobrar ni enviar datos', { tag: '@esencial' }, async ({ page }) => {
    const external = [];
    page.on('request', (request) => { if (!request.url().startsWith('http://127.0.0.1')) external.push(request.url()); });
    // «Lectura del paisaje», que la cuenta de demostración todavía no tiene (ya tiene Fundamentos).
    await allAvailable(page);
    await page.goto('/course.html?course=sendero');
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-dialog')).toBeVisible();
    await expect(page.locator('#cart-count')).toHaveText('1');
    // Sin sesión, primero pide entrar; después de entrar sigue al pago con el curso en el carrito.
    await page.locator('#checkout').click();
    await expect(page.locator('#checkout-status')).toContainText('Para matricularte, primero inicia sesión.');
    await expect(page).not.toHaveURL(/checkout.html/);
    await page.locator('#checkout-status').getByRole('link', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/login\.html/);
    await demoLogin(page);
    await expect(page).toHaveURL(/checkout.html/);
    await expect(page.locator('#order-items li')).toHaveCount(1);
    await expect(page.locator('#order-total')).toContainText('39');
    await page.locator('#buyer-change').click();
    await page.fill('#buyer-name', '');
    await page.locator('#buyer-save').click();
    await expect(page.locator('#buyer-name-error')).toContainText('nombre completo');
    await page.fill('#buyer-name', 'Persona de prueba');
    await page.fill('#buyer-email', 'prueba@example.com');
    await page.selectOption('#buyer-country', 'CR');
    await page.locator('#buyer-save').click();
    await expect(page.locator('#buyer-shown')).toHaveText('prueba@example.com');
    await expect(page.locator('.checkout-preview-note')).toContainText('No se realizará ningún cobro');
    await expect(page.locator('.co-example-tag')).toContainText('Aquí no se cobra nada.');
    expect(external, 'peticiones externas').toEqual([]);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('prueba@example.com');
});

test('pago: con el carrito vacío no se puede pagar', async ({ page }) => {
    await page.goto('/checkout.html');
    await expect(page.locator('#checkout-lead')).toContainText('Tu carrito está vacío.');
    await expect(page.locator('#empty-cart')).toBeVisible();
    for (const part of ['#card-sheet', '#paypal-other', '#free-button']) await expect(page.locator(part), part).toBeHidden();
});

test('movimiento reducido: sin animaciones', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const animated = await page.$$eval('.goal-chip', (chips) => chips.filter((chip) => getComputedStyle(chip).animationName !== 'none').length);
    expect(animated).toBe(0);
});


test('menú: Cursos, Blog y Organizaciones llevan a su página (Contacto y Preguntas ya están en la portada)', async ({ page }) => {
    for (const route of ['/', '/catalog.html', '/blog.html', '/organizations.html', '/es/courses/fieldwork-fundamentals.html', '/privacy.html']) {
        await page.goto(route);
        const hrefs = await page.$$eval('#main-navigation a', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs, route).toEqual(['./catalog.html', './blog.html', './organizations.html']);
    }
    for (const [link, url, check] of [['Cursos', /catalog\.html/, 'h1'], ['Blog', /blog\.html/, 'h1'], ['Organizaciones', /organizations\.html/, 'h1']]) {
        await page.goto('/blog.html');
        await page.locator('#main-navigation a', { hasText: link }).click();
        await expect(page).toHaveURL(url);
        await expect(page.locator(check).first()).toBeVisible();
    }
});
test('acceso: botón arriba a la derecha, cuenta de demostración y cierre de sesión', { tag: '@esencial' }, async ({ page }) => {
    for (const route of ['/', '/catalog.html', '/blog.html']) {
        await page.goto(route);
        await expect(page.locator('#account-link')).toHaveAttribute('href', './login.html');
    }
    await page.locator('#account-link').click();
    await expect(page).toHaveURL(/login.html/);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    // En la demostración, cualquier correo y contraseña abre la cuenta de demostración, sin guardar la contraseña.
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#login-message')).toContainText('correo');
    await page.fill('#login-email', 'persona@example.com');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#login-message')).toContainText('contraseña');
    await page.fill('#login-password', 'contraseña-larga');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page).toHaveURL(/campus.html/);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('contraseña-larga');
    await expect(page.locator('h1')).toContainText('Cuenta de demostración');
    await page.goto('/catalog.html');
    await expect(page.locator('#account-link')).toHaveText('Mi campus');
    await expect(page.locator('#account-link')).toHaveAttribute('href', './campus.html');
    await page.goto('/campus.html');
    await page.locator('#campus-logout').click();
    await expect(page).toHaveURL(/login.html/);
    await expect(page.locator('#account-link')).toHaveText('Iniciar sesión');
});

test('pago: código de descuento válido, inválido y quitar', { tag: '@esencial' }, async ({ page }) => {
    await allAvailable(page);
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad'])));
    await page.goto('/checkout.html');
    await expect(page.locator('#order-total')).toContainText('78');
    // Empieza plegado: quien no tiene un código no lo busca.
    await expect(page.locator('#discount-code')).toBeHidden();
    await page.locator('#discount-open').click();
    await page.locator('#discount-apply').click();
    await expect(page.locator('#discount-message')).toContainText('Escribe un código');
    await page.fill('#discount-code', 'NOEXISTE');
    await page.locator('#discount-apply').click();
    await expect(page.locator('#discount-message')).toContainText('no es válido');
    await expect(page.locator('#discount-line')).toBeHidden();
    await page.fill('#discount-code', ' bienvenida10 ');
    await page.keyboard.press('Enter');
    await expect(page.locator('#discount-line')).toBeVisible();
    await expect(page.locator('#order-discount')).toContainText('7,8');
    await expect(page.locator('#order-total')).toContainText('70,2');
    await page.fill('#discount-code', 'CAMPO5');
    await page.locator('#discount-apply').click();
    await expect(page.locator('#order-total')).toContainText('73');
    await page.locator('#discount-remove').click();
    await expect(page.locator('#discount-line')).toBeHidden();
    await expect(page.locator('#order-total')).toContainText('78');
});

test('pago: no se invita a pedir un código; el correo sale solo cuando uno no funciona', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo'])));
    await page.goto('/checkout.html');
    const link = page.locator('#discount-help a');
    await expect(page.locator('#order-total')).toContainText('39');
    await expect(link).toBeHidden();
    await page.locator('#discount-open').click();
    await page.fill('#discount-code', 'NOEXISTE');
    await page.keyboard.press('Enter');
    await expect(page.locator('#discount-help')).toContainText('¿Debería funcionar? Escríbenos a');
    await expect(link).toHaveText('support@solarafieldschool.com');
    await expect(link).toHaveAttribute('href', /^mailto:support@solarafieldschool\.com\?subject=/);
});

test('buscador: barra junto a Cursos · Blog · Organizaciones, con sugerencias para organizaciones y estudiantes que se despliegan debajo', async ({ page }) => {
    const errors = trackErrors(page);
    const input = page.locator('#search-input');
    const panel = page.locator('#search-panel');
    const rows = panel.locator('.d-search-row');
    // Está en el encabezado, justo después del menú, en las páginas principales y en las de los cursos.
    for (const route of ['/', '/catalog.html', '/blog.html', '/organizations.html', '/es/courses/fieldwork-fundamentals.html']) {
        await page.goto(route);
        await expect(input, route).toBeVisible();
        expect(await page.locator('#main-navigation').evaluate((nav) => nav.nextElementSibling?.id), route).toBe('site-search');
    }
    // Ocupa el espacio libre del encabezado: va de Organizaciones hasta los botones.
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const [menu, bar, actions] = await Promise.all(['#main-navigation', '#site-search', '.d-top .nav-actions'].map((selector) => page.locator(selector).boundingBox()));
    expect(bar.x - (menu.x + menu.width)).toBeLessThanOrEqual(32);
    expect(actions.x - (bar.x + bar.width)).toBeLessThanOrEqual(32);
    expect(bar.width).toBeGreaterThan(300);
    // No es una ventana emergente: la lista se despliega debajo de la barra.
    await expect(panel).toBeHidden();
    await input.click();
    await expect(panel).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect((await panel.boundingBox()).y).toBeGreaterThan(bar.y + bar.height);
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.locator('.d-search-title')).toHaveText('¿Qué quieres encontrar?');
    // Sugerencias numeradas según el buyer persona: tres para organizaciones y tres para estudiantes.
    await expect(rows.locator('.d-search-text')).toHaveText([
        'Capacitar al personal de mi campamento', 'Preparar una gira educativa con objetivos de aprendizaje', 'Revisar la seguridad de una salida de campo',
        'Ganar experiencia práctica en trabajo de campo', 'Cursos cortos con certificado de finalización', 'Observar biodiversidad con un método'
    ]);
    await expect(rows.locator('.d-search-kind')).toHaveText(['Organizaciones', 'Organizaciones', 'Organizaciones', 'Estudiantes', 'Estudiantes', 'Estudiantes']);
    await expect(rows.locator('.d-search-num')).toHaveText(['1', '2', '3', '4', '5', '6']);
    expect(await rows.evaluateAll((links) => links.map((link) => link.getAttribute('href')))).toEqual([
        './organizations.html', './article.html?post=preparar-gira-educativa', './article.html?post=salida-de-campo-segura',
        './es/courses/fieldwork-fundamentals.html', './catalog.html', './article.html?post=observar-biodiversidad'
    ]);
    await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
    // Flechas para moverse; Esc cierra la lista sin salir de la barra.
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-option-1');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(rows.nth(5)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(input).toBeFocused();
    // Se va llenando mientras se escribe; Enter abre el primero.
    await input.pressSequentially('segur');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.d-search-title')).toHaveText('Resultados');
    await expect(rows.first().locator('.d-search-text')).toHaveText('Lista para una salida de campo segura');
    await expect(rows.first().locator('.d-search-kind')).toHaveText('Artículo');
    await input.fill('capacitar consejeros');
    await expect(rows.locator('.d-search-text')).toHaveText(['Organizaciones']);
    await input.fill('biodiversidad');
    await expect(rows.locator('.d-search-kind')).toContainText(['Curso · Early Bird', 'Área', 'Artículo']);
    // Sin resultados: se ofrece escribirnos o ver los cursos.
    await input.fill('xyzzy');
    await expect(panel.locator('.d-search-empty')).toHaveText('No encontramos resultados para «xyzzy».');
    await expect(rows.locator('.d-search-text')).toHaveText(['Escríbenos y te ayudamos a encontrarlo', 'Ver todos los cursos']);
    // Clic fuera: se cierra.
    await page.locator('h1').click();
    await expect(panel).toBeHidden();
    await input.fill('gira');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/article\.html\?post=preparar-gira-educativa$/);
    await expect(page.locator('h1')).toContainText('gira educativa');
    // «/» lleva a la barra; con la barra vacía, el número elige la sugerencia (también con <base>).
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('/');
    await expect(input).toBeFocused();
    await expect(rows).toHaveCount(6);
    await page.keyboard.press('1');
    await expect(page).toHaveURL(/\/organizations\.html$/);
    // «Buscar ↵» abre la fila marcada.
    await input.click();
    await expect(rows).toHaveCount(6);
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowDown');
    await panel.locator('.d-search-submit').click();
    await expect(page).toHaveURL(/\/es\/courses\/fieldwork-fundamentals\.html$/);
    // En inglés.
    await setLanguage(page, 'en');
    await expect(input).toHaveAttribute('placeholder', 'Search courses, articles or topics');
    await input.click();
    await expect(panel.locator('.d-search-title')).toHaveText('What are you looking for?');
    await expect(rows.first().locator('.d-search-text')).toHaveText('Train my camp staff');
    await expect(rows.first().locator('.d-search-kind')).toHaveText('Organizations');
    await expect(panel.locator('.d-search-submit')).toContainText('Search');
    // Al cambiar de página rápido, el navegador cancela imágenes a medio cargar (ERR_ABORTED): no es un error.
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});

test('buscador: en pantallas medianas el menú y la barra siguen a la vista; en el celular la barra va en su propia fila', async ({ page }) => {
    for (const width of [1024, 960]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#main-navigation a').first(), `${width}`).toBeVisible();
        await expect(page.locator('#navigation-toggle'), `${width}`).toBeHidden();
        expect((await page.locator('#site-search').boundingBox()).width, `${width}`).toBeGreaterThan(250);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}`).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    const bar = await page.locator('#site-search').boundingBox();
    const brand = await page.locator('.d-top .d-brand').boundingBox();
    expect(bar.y).toBeGreaterThan(brand.y + brand.height - 1);
    expect(bar.width).toBeGreaterThan(340);
    await page.locator('#search-input').click();
    const panel = await page.locator('#search-panel').boundingBox();
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(390);
    await expect(page.locator('#search-panel .d-search-hint')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('organizaciones: página propia que explica la oferta en orden, marca lo que no está listo y termina en cómo escribirnos', { tag: '@esencial' }, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.locator('#hero-organizations').click();
    await expect(page).toHaveURL(/\/organizations\.html$/);
    await expect(page).toHaveTitle('Capacitación de personal de campamentos | Solara');
    await expect(page.locator('h1')).toHaveText('Deja de capacitar a tu personal desde cero cada temporada');
    await expect(page.locator('#main-navigation a[href="./organizations.html"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.org-plan h3')).toHaveText(['Essential', 'Professional', 'Institutional']);
    await expect(page.locator('.org-pill')).toHaveText(['Próximamente']);
    await expect(page.locator('.org-today .org-points li')).toHaveCount(4);
    await expect(page.locator('.org-mail')).toHaveAttribute('href', /^mailto:support@solarafieldschool\.com\?subject=/);
    // El orden de las preguntas de quien compra: el problema; en el carrusel, qué pasa cuando alguien se va, cómo funciona, qué recibe y para quién; después, los cursos, cuánto cuesta, cómo empezar y las dudas.
    expect(await page.locator('h2[id^="org-"][id$="-title"]').evaluateAll((titles) => titles.map((title) => title.id))).toEqual(['problem', 'memory', 'how', 'get', 'kinds', 'courses', 'plans', 'pilot', 'faq', 'today', 'contact'].map((name) => `org-${name}-title`));
    await expect(page.locator('.org-next li')).toHaveCount(3);
    await setLanguage(page, 'en');
    await expect(page.locator('h1')).toHaveText('Stop training your camp staff from zero every season');
    await expect(page.locator('#main-navigation a')).toHaveText(['Courses', 'Blog', 'Organizations']);
    expect(errors).toEqual([]);
});

test('correos por tema: ayuda en el formulario, el pago y el campus; privacidad en el perfil', async ({ page }) => {
    // El formulario «Escríbenos» ofrece también el correo de ayuda.
    await page.goto('/');
    await expect(page.locator('#home-feedback .feedback-mail')).toHaveText('¿Prefieres el correo? Escribe a support@solarafieldschool.com.');
    await expect(page.locator('#home-feedback .feedback-mail a')).toHaveAttribute('href', 'mailto:support@solarafieldschool.com');
    // En el campus: problemas de pago y devoluciones a support@; datos y borrar la cuenta a privacy@.
    await page.goto('/login.html');
    await demoLogin(page);
    await page.goto('/campus.html#billing');
    await expect(page.locator('.pay-help')).toHaveText('¿Un problema con un pago o quieres pedir una devolución? Escribe a support@solarafieldschool.com con el número de pedido.');
    await page.goto('/campus.html#profile');
    await expect(page.locator('.profile-privacy')).toHaveText('Para pedir una copia de tus datos o borrar tu cuenta, escribe a privacy@solarafieldschool.com desde el correo de tu cuenta. Más detalles en la política de privacidad.');
    await expect(page.locator('.profile-privacy a').first()).toHaveAttribute('href', 'mailto:privacy@solarafieldschool.com');
});

test('curso: tarjeta de progreso con anillo; «Empezar» abre la clase en el aula del campus', async ({ page }) => {
    // Solo quien compró el curso marca clases (la cuenta de demostración tiene «campo»).
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/course.html?course=campo');
    const card = page.locator('#course-progress-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-status', 'new');
    await expect(card.locator('.progress-ring')).toHaveAttribute('aria-label', /^0%/);
    await expect(card.getByRole('link', { name: 'Hoja de progreso' })).toHaveAttribute('href', './campus.html#progress');
    // Con una clase vista, la tarjeta sigue con la segunda.
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    await page.reload();
    await expect(card).toHaveAttribute('data-status', 'active');
    await expect(card.locator('.progress-ring')).toHaveAttribute('aria-label', /^50%/);
    await card.getByRole('link', { name: 'Continuar clase 2' }).click();
    await expect(page).toHaveURL(/campus\.html#course\/campo\/2/);
    await page.goto('/course.html?course=gestion-riesgos');
    await expect(page.locator('#course-progress-card')).toBeHidden();
});

test('campus: al iniciar sesión se abre el campus con su propia navegación y espacio de clase', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/campus.html');
    await expect(page).toHaveURL(/login.html/);
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await expect(page.locator('header.top')).toHaveCount(0);
    await expect(page.locator('#campus-nav a[data-view="inicio"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.campus-stats dd').first()).toHaveText('1/2');
    await expect(page.locator('.campus-resume a.btn-primary')).toHaveAttribute('href', '#course/campo/2');
    await expect(page.locator('.campus-resume a.btn-primary')).not.toHaveAttribute('target', /./);
    await expect(page.locator('#stat-watched')).toHaveText(/^\d+:\d{2}$/);

    // Espacio de clase dentro del campus: reproductor, completar, siguiente y temario lateral.
    await passExam(page);
    await page.goto('/campus.html?ir=1#course/campo/2');
    await expect(page.locator('#view-title')).toHaveText('Tu cuaderno de campo');
    await expect(page.locator('#ws-player')).toHaveAttribute('src', './media/campo-2.mp4');
    await expect(page.locator('.ws-lessons a[aria-current="step"]')).toContainText('Tu cuaderno de campo');
    await expect(page.locator('.ws-actions [data-step="next"]')).toHaveAttribute('aria-disabled', 'true');
    await page.locator('#ws-complete').click();
    await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#outline-progress')).toHaveText('2 de 2 clases completadas');
    await expect(page.locator('#aula-progress-text')).toHaveText('2 de 2 clases · 100%');
    // Era la última: sale la ventana del curso terminado.
    await expect(page.locator('#finish-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.ws-cert button[data-certificate="campo"]')).toBeVisible();
    await page.locator('.ws-actions [data-step="prev"]').click();
    await expect(page).toHaveURL(/#course\/campo\/1$/);
    await page.locator('#tab-ws-notas').click();
    await page.fill('#ws-note', 'Llevar lupa');
    await expect(page.locator('[data-note-status="campo"]')).toContainText('guardada');

    // Certificado, notas, filtros y buscador (se sale del aula con «Mis cursos»).
    await page.locator('.aula-back').click();
    await page.locator('#campus-nav a[data-view="progreso"]').click();
    await page.locator('.hub-tabs a[href="#certificates"]').click();
    await page.locator('[data-certificate="campo"]').click();
    await expect(page.locator('#certificate-dialog')).toBeVisible();
    await expect(page.locator('.certificate-course')).toHaveText('Fundamentos de trabajo de campo');
    await expect(page.locator('.certificate-demo')).toContainText('DEMOSTRACIÓN');
    await page.keyboard.press('Escape');
    await page.locator('#campus-nav a[data-view="notas"]').click();
    await expect(page.locator('#note-campo')).toHaveValue('Llevar lupa');
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await page.locator('[data-filter="done"]').click();
    await expect(page.locator('#campus-course-grid .campus-card:visible')).toHaveCount(1);
    await page.fill('#campus-q', 'cuaderno');
    // La clase que se llama así va primero; las tareas que lo nombran, después.
    await expect(page.locator('#campus-results a').first()).toHaveAttribute('href', '#course/campo/2');
    await page.locator('#campus-results a').first().click();
    await expect(page).toHaveURL(/#course\/campo\/2$/);

    // Curso sin acceso y cierre de sesión.
    await page.goto('/campus.html#course/sendero');
    await expect(page.locator('#campus-main')).toContainText('no está en tu cuenta');
    await page.locator('#campus-logout').click();
    await expect(page).toHaveURL(/login.html/);
});

test('campus: el aula de clase tiene su cabecera, controles propios y temario', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/campus.html#course/campo/1');
    // Pantalla enfocada: sin la barra lateral ni la barra superior del campus.
    await expect(page.locator('body')).toHaveClass(/campus-aula/);
    await expect(page.locator('#campus-side')).toBeHidden();
    await expect(page.locator('.campus-top')).toBeHidden();
    await expect(page.locator('.aula-bar .aula-back')).toHaveAttribute('href', '#courses');
    await expect(page.locator('.aula-course')).toContainText('Fundamentos de trabajo de campo');
    await expect(page.locator('#aula-progress-text')).toHaveText('0 de 2 clases · 0%');
    await expect(page.locator('#outline-title')).toHaveText('Temario del curso');
    await expect(page.locator('.ws-lessons a[aria-current="step"]')).toContainText('Clase actual');
    // El reproductor no usa los controles del navegador, sino los del aula.
    const video = page.locator('#ws-player');
    expect(await video.evaluate((node) => node.controls)).toBe(false);
    await video.evaluate((node) => { node.muted = true; });
    await page.locator('#ws-play').click();
    await expect(page.locator('#ws-play-label')).toHaveText('Pausar');
    await expect(page.locator('#ws-status')).toContainText('Reproduciendo');
    await page.locator('#ws-play').click();
    await expect(page.locator('#ws-play-label')).toHaveText('Reproducir');
    await expect(page.locator('#ws-status')).toContainText('Pausado');
    // «Anotar en …» abre las notas de clase con el minuto actual.
    await page.locator('#ws-note-at').click();
    await expect(page.locator('#ws-notas')).toBeVisible();
    await expect(page.locator('#mark-text')).toBeFocused();
    await page.fill('#mark-text', 'Revisar el pronóstico');
    await page.locator('#mark-save').click();
    await expect(page.locator('#mark-list .mark-item')).toHaveCount(1);
    await expect(page.locator('#tab-ws-notas .tab-count')).toHaveText('1');
    // Marcar como completada desde la cabecera.
    await page.locator('#ws-complete').click();
    await expect(page.locator('#ws-complete')).toHaveText('Clase completada');
    await expect(page.locator('#aula-progress-text')).toHaveText('1 de 2 clases · 50%');
    // Al salir del aula vuelve la navegación del campus.
    await page.locator('.aula-back').click();
    await expect(page.locator('#campus-side')).toBeVisible();
    await expect(page.locator('body')).not.toHaveClass(/campus-aula/);
});

test('campus: en el celular «Menú» abre la navegación a pantalla completa y nada se desborda', { tag: '@esencial' }, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#campus-side')).not.toBeInViewport();
    await expect(page.locator('#campus-menu')).toBeHidden(); // en el celular el menú se abre desde la barra de abajo
    await page.locator('#campus-more').click();
    const bar = await page.locator('#campus-tabbar').boundingBox();
    await expect.poll(async () => { const box = await page.locator('#campus-side').boundingBox(); return [box.x, box.width, Math.round(box.y + box.height)]; }).toEqual([0, 375, Math.round(bar.y)]);
    await page.keyboard.press('Escape');
    await expect(page.locator('#campus-more')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#campus-side')).not.toBeInViewport();
    for (const hash of ['#home', '#courses', '#progress', '#certificates', '#notes', '#profile', '#course/biodiversidad/1']) {
        await page.goto('/campus.html' + hash);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    }
});

test('campus: meta semanal, marcas con tiempo, recomendaciones, logros y atajos', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    // Meta semanal editable.
    await expect(page.locator('#goal-value')).toContainText('3 clases');
    await page.locator('[data-goal="1"]').click();
    await expect(page.locator('#goal-value')).toContainText('4 clases');
    // Recomendaciones del catálogo: guardar y verlas en «Mis cursos».
    const pick = page.locator('.reco-card [data-save]').first();
    const id = await pick.getAttribute('data-save');
    await pick.click();
    await expect(page.locator(`.reco-card [data-save="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(page.locator(`#saved-list [data-save="${id}"]`)).toBeVisible();
    // Marca con tiempo en una clase, con su atajo y su lista.
    await page.goto('/campus.html#course/campo/2');
    await page.locator('#ws-player').evaluate((video) => new Promise((resolve) => (video.readyState ? resolve() : video.addEventListener('loadedmetadata', resolve, { once: true }))));
    await page.locator('#view-title').click();
    await page.keyboard.press('b');
    await expect(page.locator('#mark-text')).toBeFocused();
    await page.fill('#mark-text', 'Libreta con la fecha');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mark-list .mark-item')).toHaveCount(1);
    await expect(page.locator('#tab-ws-notas .tab-count')).toHaveText('1');
    // En el aula los avisos salen de uno en uno: el logro espera a que se quite el que ya estaba.
    await expect(page.locator('.campus-toast').last()).toContainText('Buena observación', { timeout: 15_000 });
    // Velocidad guardada: el botón pasa por 1,25× y 1,5×.
    await page.locator('#ws-speed').click();
    await page.locator('#ws-speed').click();
    await expect(page.locator('#ws-speed')).toHaveText('1,5×');
    expect(await page.locator('#ws-player').evaluate((video) => video.playbackRate)).toBe(1.5);
    // Atajos: «?» abre la ventana y «M» marca la clase.
    await page.locator('#view-title').click();
    await page.keyboard.press('?');
    await expect(page.locator('#keys-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
    // Mi progreso: racha, mapa, logros e historial.
    await page.locator('.aula-back').click();
    await page.locator('#campus-nav a[data-view="progreso"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mi progreso');
    await expect(page.locator('.heatmap .heat[data-level]:not([data-level="0"])')).toHaveCount(1);
    await expect(page.locator('[aria-labelledby="all-badges-title"] [data-stamp]')).not.toHaveCount(0);
    await expect(page.locator('.campus-feed li').first()).toContainText('Completaste');
    await expect(page.locator('#campus-streak')).toContainText('1');
    // Mis notas: la marca aparece, se busca y enlaza al minuto del video.
    await page.locator('#campus-nav a[data-view="notas"]').click();
    await expect(page.locator('[data-note-card="campo"] .mark-item')).toHaveCount(1);
    await page.fill('#notes-q', 'zzz');
    await expect(page.locator('#notes-empty')).toBeVisible();
    await page.fill('#notes-q', 'libreta');
    await expect(page.locator('[data-note-card="campo"]')).toBeVisible();
    await expect(page.locator('[data-note-card="campo"] .mark-time')).toHaveAttribute('href', /^#course\/campo\/2(\/\d+)?$/);
    // El buscador general también encuentra las marcas.
    await page.fill('#campus-q', 'libreta con');
    await expect(page.locator('#campus-results a')).toContainText('Libreta con la fecha');
});

test('campus: Mi perfil se edita, valida el correo y se refleja en el campus', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await page.locator('#campus-user .campus-user-link').click();
    await page.locator('#campus-account-menu a[href="#profile"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mi perfil');
    await expect(page.locator('#campus-nav a[data-view="perfil"]')).toHaveAttribute('aria-current', 'page');
    await page.fill('#profile-name', 'Ana María Solís');
    await expect(page.locator('#profile-preview-name')).toHaveText('Ana María Solís');
    await expect(page.locator('.profile-preview .campus-avatar')).toHaveText('AS');
    await expect(page.locator('#profile-discard')).toBeEnabled();
    await page.fill('#profile-email', 'correo-invalido');
    await page.locator('#profile-save').click();
    await expect(page.locator('#profile-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#profile-email-error')).toContainText('Revisa el correo');
    await expect(page.locator('#profile-email')).toBeFocused();
    await page.fill('#profile-email', 'ana@example.com');
    await page.fill('#profile-role', 'Docente de ciencias');
    await page.fill('#profile-bio', 'Llevo grupos a la montaña.');
    await expect(page.locator('#profile-bio-count')).toHaveText('26');
    await page.locator('.color-swatch[data-color="earth"]').click();
    await page.locator('.interest-chip', { hasText: 'Leer el paisaje' }).click();
    await page.fill('#profile-goal', '5');
    await page.locator('#profile-save').click();
    await expect(page.locator('.campus-toast', { hasText: 'Perfil guardado' })).toBeVisible();
    // Con el perfil completo también se ganan créditos (una sola vez).
    await expect(page.locator('.campus-toast', { hasText: '+50 créditos' })).toBeVisible();
    await expect(page.locator('#profile-discard')).toBeDisabled();
    await expect(page.locator('#campus-user .campus-avatar')).toHaveAttribute('data-color', 'earth');
    await expect(page.locator('#campus-user .campus-avatar')).toHaveText('AS');
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect(page.locator('#view-title')).toContainText('Ana María Solís');
    await expect(page.locator('#goal-value')).toContainText('5 clases');
    await page.reload();
    await page.goto('/campus.html#profile');
    await expect(page.locator('#profile-email')).toHaveValue('ana@example.com');
    await expect(page.locator('.interest-chip input:checked')).toHaveCount(1);
});

test('campus: Mi perfil permite subir, recortar y quitar una foto personalizada', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await page.goto('/campus.html#profile');
    // Un archivo que no es imagen se rechaza con un mensaje.
    await page.locator('#profile-photo-input').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
    await expect(page.locator('#profile-photo-error')).toContainText('Usa una imagen');
    // Una imagen abre el recorte; se acerca, se mueve y se usa.
    await page.locator('#profile-photo-input').setInputFiles('site/media/field.jpg');
    await expect(page.locator('#photo-dialog')).toBeVisible();
    await expect(page.locator('#profile-photo-error')).toBeHidden();
    await page.locator('#photo-zoom').fill('1.6');
    await page.locator('#photo-frame').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('#photo-use').click();
    await expect(page.locator('#photo-dialog')).toBeHidden();
    await expect(page.locator('#profile-photo-drop img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await expect(page.locator('#profile-status')).toContainText('Foto lista');
    await page.locator('#profile-save').click();
    await expect(page.locator('#campus-user .campus-avatar img')).toBeVisible();
    await expect(page.locator('#profile-photo-pick')).toHaveText('Cambiar foto');
    const size = await page.locator('#campus-user .campus-avatar img').evaluate((img) => [img.naturalWidth, img.naturalHeight]);
    expect(size).toEqual([320, 320]);
    // Cancelar el recorte no cambia nada; quitar la foto vuelve a las iniciales.
    await page.goto('/campus.html#profile');
    await page.locator('#profile-photo-input').setInputFiles('site/media/field.jpg');
    await expect(page.locator('#photo-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#photo-dialog')).toBeHidden();
    await expect(page.locator('#profile-discard')).toBeDisabled();
    await page.locator('#profile-photo-remove').click();
    await expect(page.locator('#profile-photo-drop img')).toHaveCount(0);
    await page.locator('#profile-save').click();
    await expect(page.locator('#campus-user .campus-avatar img')).toHaveCount(0);
    await expect(page.locator('#campus-user .campus-avatar')).toHaveText('CD');
});

test('ayuda: abre directo «Escríbenos» con pregunta, comentario, queja o ayuda, y aviso de demostración', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/blog.html');
    await page.locator('.help-bubble').click();
    await expect(page.locator('#solara-help-title')).toHaveText('Escríbenos');
    await expect(page.locator('.help-questions, .help-tabs')).toHaveCount(0);
    const header = await page.locator('.help-header').evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node.querySelector('h2')).color]);
    expect(header).toEqual(['rgb(38, 51, 47)', 'rgb(243, 245, 237)']);
    const form = page.locator('#help-pane-write form');
    await expect(form.locator('.feedback-kind')).toHaveText(['Tengo una pregunta', 'Quiero dejar un comentario', 'Quiero presentar una queja', 'Necesito ayuda']);
    await expect(form.locator('.feedback-reference')).toBeHidden();
    await form.locator('.feedback-kind', { hasText: 'queja' }).click();
    await form.locator('[data-step-next]').click();
    await expect(form.locator('.feedback-reference')).toBeVisible();
    await form.locator('[data-step-next]').click();
    await expect(form.locator('[name="message"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('[name="message"]')).toBeFocused();
    await form.locator('[name="message"]').fill('El video de la segunda clase no carga en mi celular.');
    await form.locator('[name="reference"]').fill('DEMO-0001');
    await form.locator('[data-step-next]').click();
    await expect(form.locator('.feedback-submit')).toHaveText('Enviar queja');
    await form.locator('[name="email"]').fill('correo-mal');
    await form.locator('.feedback-submit').click();
    await expect(form.locator('#help-email-error')).toContainText('Revisa el correo');
    await form.locator('[name="email"]').fill('persona@example.com');
    await form.locator('.feedback-submit').click();
    await expect(page.locator('#help-pane-write .st-done')).toContainText('todavía no se envió a Solara');
    await page.locator('#help-pane-write [data-step-again]').click();
    await expect(form.locator('[name="message"]')).toHaveValue('');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-feedback')));
    expect(saved.at(-1)).toMatchObject({ kind: 'queja', reference: 'DEMO-0001', email: 'persona@example.com', page: 'blog.html' });
});

test('un mensaje a medio escribir sigue en la página siguiente y se borra al enviarlo, sin guardar nombre ni correo', async ({ page }) => {
    const open = async (path) => { await page.goto(path); await page.locator('.help-bubble').click(); };
    const form = page.locator('#help-pane-write form');
    const kept = () => page.evaluate(() => sessionStorage.getItem('solara-feedback-draft'));
    await open('/blog.html');
    await form.locator('.feedback-kind', { hasText: 'queja' }).click();
    await form.locator('[data-step-next]').click();
    await form.locator('[name="reference"]').fill('DEMO-0001');
    await form.locator('[name="message"]').fill('El video de la segunda clase no carga.');
    await form.locator('[data-step-next]').click();
    await form.locator('[name="name"]').fill('Ana Solís');
    await form.locator('[name="email"]').fill('persona@example.com');
    expect(await kept()).not.toMatch(/Ana|persona@/);
    await open('/catalog.html');
    await expect(form.locator('[name="message"]')).toHaveValue('El video de la segunda clase no carga.');
    await expect(form.locator('[name="reference"]')).toHaveValue('DEMO-0001');
    await expect(form.locator('.feedback-submit')).toHaveText('Enviar queja');
    await expect(form.locator('.feedback-count')).toHaveText('38/1000');
    await expect(form.locator('[name="email"]')).toHaveValue('');
    await form.locator('[data-step-next]').click();
    await form.locator('[name="email"]').fill('persona@example.com');
    await form.locator('.feedback-submit').click();
    await expect(page.locator('#help-pane-write .st-done')).toContainText('todavía no se envió a Solara');
    expect(await kept()).toBeNull();
    await page.locator('#help-pane-write [data-step-again]').click();
    await form.locator('.feedback-kind').first().click();
    await form.locator('[data-step-next]').click();
    // Lo que se borra a mano tampoco vuelve.
    await form.locator('[name="message"]').fill('Otra cosa');
    expect(await kept()).toContain('Otra cosa');
    await form.locator('[name="message"]').fill('');
    expect(await kept()).toBeNull();
    // Al cerrar la sesión de demostración se borra, como con una cuenta de verdad.
    await form.locator('[name="message"]').fill('Otra cosa');
    await page.evaluate(() => localStorage.setItem('solara-demo-session', '{"account":"demo"}'));
    await page.goto('/campus.html');
    expect(await kept()).toContain('Otra cosa');
    await page.locator('#campus-logout').click();
    await page.waitForURL(/login\.html$/);
    expect(await kept()).toBeNull();
});

test('portada: bloque «Escríbenos» con las preguntas debajo de su texto, y el correo es obligatorio', async ({ page }) => {
    await page.goto('/#write-to-us');
    const form = page.locator('#home-feedback form');
    await form.locator('.feedback-kind', { hasText: 'comentario' }).click();
    await form.locator('[data-step-next]').click();
    await form.locator('[name="message"]').fill('Me gustó mucho el antes y después del cuaderno.');
    await expect(form.locator('.feedback-count')).toHaveText('47/1000');
    await form.locator('[data-step-next]').click();
    await expect(form.locator('.feedback-submit')).toHaveText('Enviar comentario');
    await expect(form.locator('[type="checkbox"]')).toHaveCount(0);
    await form.locator('.feedback-submit').click();
    await expect(form.locator('#home-email-error')).toHaveText('Escribe tu correo para que podamos responderte.');
    await expect(form.locator('[name="email"]')).toBeFocused();
    await form.locator('[name="email"]').fill('persona@example.com');
    await form.locator('.feedback-submit').click();
    await expect(page.locator('#home-feedback .st-done')).toContainText('Es una demostración');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-feedback')));
    expect(saved.at(-1)).toMatchObject({ kind: 'comentario', email: 'persona@example.com' });
});

test('pie: mismo pie en todas las páginas, con «Configuración»', async ({ page }) => {
    for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/article.html?post=cuaderno-de-campo', '/login.html', '/checkout.html']) {
        await page.goto(route);
        await expect(page.locator('#site-footer .d-footer-col h2'), route).toHaveText(['Cursos', 'Solara', 'Ayuda']);
        await expect(page.locator('#site-footer .d-footer-links a'), route).toHaveText(['Fundamentos de trabajo de campo', 'Observación de biodiversidad', 'Lectura del paisaje', 'Todos los cursos', 'Cómo funciona', 'Para quién es', 'Organizaciones', 'El campus por dentro', 'Blog', 'Preguntas frecuentes', 'Escríbenos', 'Verificar un certificado', 'Mi campus', 'Iniciar sesión']);
        await expect(page.locator('#site-footer .d-footer-contact'), route).toContainText('Costa Rica');
        await expect(page.locator('#site-footer .d-footer-art img'), route).toHaveAttribute('src', './media/pie-paisaje.jpg');
    }
    // «Configuración» del pie abre el mismo panel del encabezado.
    await page.locator('#site-footer [data-open-settings]').click();
    await expect(page.getByRole('dialog', { name: 'Configuración' })).toBeVisible();
});
test('pie: ilustración con el cielo en degradado, enlaces que existen y ningún dato inventado', async ({ page }) => {
    await page.goto('/');
    const footer = page.locator('#site-footer');
    await footer.scrollIntoViewIfNeeded();
    // La ilustración (volcán, montañas, vacas y plantas) es decorativa y carga entera.
    const art = footer.locator('.d-footer-art img');
    await expect(art).toHaveAttribute('alt', '');
    await expect.poll(() => art.evaluate((image) => image.complete && image.naturalWidth)).toBe(2240);
    // Su cielo blanco toma el degradado que empieza con el color de la sección de arriba.
    const look = await art.evaluate((image) => ({ blend: getComputedStyle(image).mixBlendMode, sky: getComputedStyle(image.parentElement).backgroundImage, above: getComputedStyle(document.querySelector('.home-write-section')).backgroundColor }));
    expect(look.blend).toBe('multiply');
    expect(look.sky.startsWith(`linear-gradient(${look.above}`), look.sky).toBe(true);
    // Cada enlace lleva a una página que existe y, si tiene #, a una sección que existe.
    const links = await footer.locator('a[href]:not([href^="mailto:"])').evaluateAll((items) => items.map((item) => item.href));
    expect(links.length).toBeGreaterThan(10);
    for (const href of new Set(links)) {
        const url = new URL(href);
        expect(url.origin, href).toBe(new URL(page.url()).origin);
        expect((await page.request.get(url.pathname)).status(), href).toBe(200);
        if (url.hash && url.pathname.endsWith('/')) await expect(page.locator(url.hash), href).toHaveCount(1);
    }
    // El correo de ayuda (support@, alias de info@) sí está; teléfono y redes no se inventan; sí «Escríbenos».
    await expect(footer.locator('.d-footer-contact a[href="mailto:support@solarafieldschool.com"]')).toHaveText('correo: support@solarafieldschool.com');
    await expect(footer.locator('.d-footer-contact')).not.toContainText(/tel\./);
    await expect(footer.locator('.d-footer-circle')).toHaveCount(2);
    await expect(footer.locator('a[href^="mailto:"]')).toHaveCount(2);
    await expect(footer.locator('a[href^="https://"], a[href^="tel:"]')).toHaveCount(0);
    await expect(footer.locator('.d-footer-note')).toHaveText('Catálogo, precios y compras de demostración. No se realiza ningún cobro.');
    await expect(footer.locator('.d-footer-legal')).toHaveText(`© ${new Date().getFullYear()} Solara. Todos los derechos reservados.`);
    // El círculo de mensaje abre el chat de ayuda sin salir de la página.
    await footer.locator('.d-footer-circle[data-open-help]').click();
    await expect(page.locator('.help-bubble')).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL(/\/(\?.*)?$/);
});

test('pie: el cielo empieza con el color de lo que queda encima y se tiñe con el modo de color', async ({ page }) => {
    const sky = () => page.locator('#site-footer .d-footer-art').evaluate((art) => getComputedStyle(art).backgroundImage);
    const above = (selector) => page.locator(selector).last().evaluate((element) => getComputedStyle(element).backgroundColor);
    for (const [route, selector] of [['/', '.home-write-section'], ['/es/courses/fieldwork-fundamentals.html', '.cd-band'], ['/checkout.html', '.co-page'], ['/login.html', 'main.auth-stage']]) {
        await page.goto(route);
        await page.locator('#site-footer .d-footer-art').waitFor();
        expect((await sky()).startsWith(`linear-gradient(${await above(selector)}`), `${route}: ${await sky()}`).toBe(true);
    }
    // El horizonte nunca es blanco: toma un tono medio del modo (en Café, arena) y sigue al modo elegido.
    // La claridad sale de detrás del volcán y no forma una franja; en Claro y en Café el cielo es claro y no la lleva.
    const glow = () => page.locator('#site-footer .d-footer-art').evaluate((art) => { const { content, backgroundImage } = getComputedStyle(art, '::before'); return content === 'none' ? 'sin claridad' : backgroundImage; });
    await page.goto('/');
    expect(await sky()).not.toContain('rgb(255, 255, 255)');
    expect(await glow()).toMatch(/^radial-gradient/);
    await setTheme(page, 'Claro');
    await expect.poll(sky).toContain('rgb(185, 205, 191)');
    expect(await glow()).toBe('sin claridad');
    await setTheme(page, 'Café');
    await expect.poll(sky).toContain('rgb(207, 182, 143)');
    expect(await glow()).toBe('sin claridad');
    // Se espera a que el cielo y el bloque de arriba terminen de cambiar.
    await expect.poll(async () => (await sky()).startsWith(`linear-gradient(${await above('.home-write-section')}`)).toBe(true);
    expect(await page.locator('#site-footer .d-footer-art img').evaluate((image) => getComputedStyle(image).filter)).toContain('sepia');
});

test('pie: en un equipo lento, el cielo espera a que terminen de cambiar los colores del modo', async ({ page }) => {
    await page.goto('/');
    await page.locator('#site-footer .d-footer-art').waitFor();
    for (const theme of ['light', 'dark']) {
        // Los colores de los elementos cambian con una transición lenta (como en un equipo lento o con la de cada elemento).
        await page.evaluate((next) => {
            const root = document.documentElement;
            const slow = document.createElement('style');
            slow.textContent = '* { transition: background-color 400ms !important; }';
            document.head.append(slow);
            getComputedStyle(root).color;
            root.dataset.theme = next;
            if (!document.getAnimations().some((animation) => animation.transitionProperty === 'background-color')) throw new Error('el fundido no empezó');
            slow.remove();
        }, theme);
        // Terminado el cambio, el cielo empieza con el color de la sección que queda encima.
        await expect.poll(() => page.evaluate(() => {
            if (document.getAnimations().some((animation) => animation.transitionProperty === 'background-color')) return 'todavía cambia';
            const [sky] = getComputedStyle(document.querySelector('#site-footer .d-footer-art')).backgroundImage.match(/rgba?\([^)]*\)/);
            return sky === getComputedStyle(document.querySelector('.home-write-section')).backgroundColor;
        }), theme).toBe(true);
    }
});

test('páginas legales: privacidad y condiciones en los dos idiomas, enlazadas desde el pie y el pago, sin datos inventados', { tag: '@esencial' }, async ({ page }) => {
    // Desde el pie se llega a las dos páginas.
    await page.goto('/');
    await page.locator('#site-footer').getByRole('link', { name: 'Privacidad', exact: true }).click();
    await expect(page).toHaveURL(/\/privacy\.html$/);
    await expect(page).toHaveTitle('Política de privacidad | Solara');
    const legal = page.locator('#legal');
    await expect(legal.getByRole('heading', { level: 1 })).toHaveText('Política de privacidad');
    await expect(legal.locator('section h2')).toHaveText(['Quién cuida tus datos', 'Qué datos guardamos', 'Qué se queda en tu navegador', 'Para qué los usamos', 'Con quién los compartimos', 'Cuánto tiempo los guardamos', 'Tus derechos', 'Cómo protegemos tus datos', 'Menores de edad', 'Cambios a esta política']);
    await expect(legal.locator('.article-meta')).toContainText('Versión 1.0');
    // Decisiones del documento de políticas 1.0: plazo de respuesta y conservación de compras.
    await expect(legal).toContainText('en un máximo de cinco días hábiles');
    await expect(legal).toContainText('Compras y comprobantes: cinco años');
    await expect(legal.locator('.legal-pending')).toHaveCount(1);
    await expect(legal.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    // Lo que falta decidir se ve marcado y la página avisa que es un borrador.
    await expect(legal.locator('.legal-pending').first()).toContainText('Por confirmar:');
    await expect(legal.locator('.legal-draft')).toHaveText('Borrador en revisión jurídica: los puntos marcados «Por confirmar» todavía no están decididos.');
    // Los datos personales se piden a privacy@ (alias de info@) o con el formulario «Escríbenos»; las promociones se dejan en support@.
    expect(new Set(await legal.locator('a[href^="mailto:"]').evaluateAll((items) => items.map((item) => item.getAttribute('href'))))).toEqual(new Set(['mailto:privacy@solarafieldschool.com', 'mailto:support@solarafieldschool.com']));
    // El índice tiene un enlace por tema y cada uno lleva al suyo.
    const contents = legal.getByRole('navigation', { name: 'En esta página' });
    expect(await contents.getByRole('link').allTextContents()).toEqual(await legal.locator('section h2').allTextContents());
    await contents.getByRole('link', { name: 'Tus derechos' }).click();
    await expect(legal.locator('section:target h2')).toHaveText('Tus derechos');
    await expect(legal.locator('section:target h2')).toBeInViewport();
    await expect(legal.locator('.legal-body section').filter({ hasText: 'Tus derechos' })).toContainText('Para ver, corregir o borrar tus datos, o para lo demás, escribe a privacy@solarafieldschool.com o usa el formulario «Escríbenos».');
    await expect(legal.getByRole('link', { name: '«Escríbenos»' }).first()).toHaveAttribute('href', './#write-to-us');
    // Cada enlace de la página lleva a una página que existe.
    for (const href of new Set(await legal.locator('a[href^="./"], a[href^="/"]').evaluateAll((items) => items.map((item) => item.href)))) {
        expect((await page.request.get(new URL(href).pathname)).status(), href).toBe(200);
    }

    // En inglés cambian el título y el texto, y los enlaces siguen ahí.
    await setLanguage(page, 'en');
    await expect(page).toHaveTitle('Privacy policy | Solara');
    await expect(legal.getByRole('heading', { level: 1 })).toHaveText('Privacy policy');
    await expect(legal.locator('.legal-pending').first()).toContainText('To be confirmed:');
    await legal.getByRole('link', { name: 'terms of use' }).click();
    await expect(page).toHaveURL(/\/terms\.html$/);
    await expect(page.locator('#legal h1')).toHaveText('Terms of use');
    await setLanguage(page, 'es');
    await expect(page.locator('#legal h1')).toHaveText('Condiciones de uso');
    await expect(page.locator('#legal')).toContainText('No es una acreditación profesional oficial: no equivale a un título universitario');
    // Acceso de 12 meses con extensión al 30 %, garantía de 7 días con menos del 25 % y créditos.
    await expect(page.locator('#legal section h2')).toHaveText(['Quién ofrece los cursos', 'Aceptación', 'Tu cuenta', 'Edad y menores de edad', 'Precios y pagos', 'Acceso a los cursos', 'Créditos y referidos', 'Garantía, devoluciones y retracto', 'Certificado', 'Uso del contenido', 'Ayuda y fallas técnicas', 'Seguridad en el campo', 'Tu nombre, tu imagen y tus opiniones', 'Tus datos personales', 'Contacto', 'Ley aplicable y cambios']);
    await expect(page.locator('#legal')).toContainText('Tienes acceso a cada curso durante 12 meses');
    await expect(page.locator('#legal')).toContainText('otros 12 meses por el 30 % del precio');
    await expect(page.locator('#legal')).toContainText('dentro de los 7 días naturales después de la compra y llevas menos del 25 % del curso');
    await expect(page.locator('#legal')).toContainText('100 créditos valen $1,00 USD y cubren hasta el 50 % de un pedido');
    await expect(page.locator('#legal')).toContainText('Estas condiciones se rigen por las leyes de Costa Rica');
    await expect(page.locator('#legal h1')).toHaveCount(1);
    // Cada tema tiene su correo: ayuda, condiciones y datos personales; la devolución se pide a support@.
    const contactSection = page.locator('#legal .legal-body section').filter({ has: page.getByRole('heading', { name: 'Contacto' }) });
    expect(await contactSection.locator('a[href^="mailto:"]').evaluateAll((items) => items.map((item) => item.textContent))).toEqual(['support@solarafieldschool.com', 'legal@solarafieldschool.com', 'privacy@solarafieldschool.com']);
    await expect(page.locator('#legal .legal-body section').filter({ hasText: 'Para pedir una devolución' })).toContainText('Para pedir una devolución, escribe a support@solarafieldschool.com o usa el formulario «Escríbenos» con el curso o el número de pedido.');

    // La casilla del pago (la ve quien todavía no aceptó las vigentes) enlaza las dos páginas en otra pestaña, para no perder lo escrito.
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', '["campo"]'));
    await page.goto('/checkout.html');
    const accept = page.locator('label:has(#buyer-terms)');
    await expect(accept).toHaveText('Acepto las condiciones de uso y la política de privacidad de Solara.');
    await expect(accept.locator('a')).toHaveCount(2);
    for (const [name, href] of [['condiciones de uso', './terms.html'], ['política de privacidad', './privacy.html']]) {
        const link = accept.getByRole('link', { name, includeHidden: true });
        await expect(link).toHaveAttribute('href', href);
        await expect(link).toHaveAttribute('target', '_blank');
    }
});

test('clase: «Empezar» abre el aula del campus y los enlaces viejos del reproductor también llevan ahí', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    // Desde la tarjeta del curso: misma pestaña, aula nueva.
    await page.goto('/campus.html#courses');
    const card = page.locator('#campus-course-grid .campus-card[data-title="Fundamentos de trabajo de campo"]');
    await expect(card.locator('h3 a')).not.toHaveAttribute('target', /./);
    await card.locator('h3 a').click();
    await expect(page).toHaveURL(/campus\.html#course\/campo\/1$/);
    await expect(page.locator('.aula-bar')).toBeVisible();
    await expect(page.locator('#ws-player')).toHaveAttribute('src', './media/campo-1.mp4');
    // Un enlace viejo a lesson.html de un curso propio abre el aula (con el minuto, si lo trae).
    await page.goto('/lesson.html?course=campo&lesson=2');
    await expect(page).toHaveURL(/campus\.html#course\/campo\/2$/);
    await expect(page.locator('#view-title')).toHaveText('Tu cuaderno de campo');
    await page.goto('/lesson.html?course=campo&lesson=1&t=5');
    await expect(page).toHaveURL(/campus\.html#course\/campo\/1\/5$/);
    // Un curso que no es tuyo sigue mostrando la clase bloqueada.
    await page.goto('/lesson.html?course=sendero&lesson=1');
    await expect(page.locator('#center')).toContainText('Esta clase está bloqueada');
    await expect(page.locator('#video')).not.toHaveAttribute('src', /mp4/);
});

test('campus: catálogo y pagos dentro del campus, sin enlaces que regresen al sitio público', async ({ page, context }) => {
    await allAvailable(page);
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    // El menú lateral está organizado por secciones y ningún enlace sale del campus: «Volver a la página principal» está en el pie.
    await expect(page.locator('#campus-nav .campus-nav-label')).toHaveText(['Aprendizaje', 'Recursos', 'Cuenta']);
    await expect(page.locator('#campus-site-link')).toHaveText('Volver a la página principal');
    const external = await page.$$eval('#campus-side a:not(.solo-celular a), #campus-main a', (links) => links.map((link) => link.getAttribute('href')).filter((href) => href && !href.startsWith('#') && !href.startsWith('./lesson.html')));
    expect(external).toEqual([]);
    await expect(page.locator('#campus-crumbs')).toContainText('Inicio');
    // Catálogo académico con filtros.
    await page.locator('#campus-nav a[data-view="catalogo"]').click();
    await expect(page.locator('#view-title')).toHaveText('Catálogo académico');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(7);
    await page.locator('#cat-available').check();
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(3);
    await page.locator('#cat-available').uncheck();
    await page.fill('#cat-q', 'paisaje');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(1);
    await page.locator('#cat-grid .cat-card h3 a').click();
    await expect(page).toHaveURL(/#catalog\/sendero$/);
    await expect(page.locator('.cat-syllabus li')).toHaveCount(2);
    await expect(page.locator('.cat-actions')).toContainText('39');
    // Un curso propio lleva al aula de clase, en la misma pestaña.
    await page.goto('/campus.html#catalog/campo');
    await expect(page.locator('.cat-actions a.btn-primary')).toHaveAttribute('href', '#course/campo/1');
    // Pagos y facturación con recibo.
    await page.locator('#campus-nav a[data-view="pagos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Pagos y facturación');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(1);
    await page.locator('[data-receipt="DEMO-0001"]').click();
    await expect(page.locator('#certificate-dialog')).toBeVisible();
    await expect(page.locator('#certificate-dialog-title')).toHaveText('Recibo de pago');
    await expect(page.locator('.receipt')).toContainText('DEMOSTRACIÓN');
    await page.keyboard.press('Escape');
    // Matrícula pendiente: el pago se abre en otra pestaña y el campus sigue abierto.
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['sendero', 'no-existe'])));
    await page.reload();
    await expect(page.locator('.pay-pending')).toContainText('Lectura del paisaje');
    await expect(page.locator('.pay-pending')).not.toContainText('no-existe');
});

test('acceso por pago: las clases están bloqueadas hasta pagar y se desbloquean con el pago de demostración', { tag: '@esencial' }, async ({ page, context }) => {
    await allAvailable(page);
    // Sin sesión, en la ficha pública todas las clases están bloqueadas (también la primera).
    await page.goto('/es/courses/reading-the-landscape.html');
    await expect(page.locator('#preview-caption')).toContainText('se desbloquean al comprar');
    // Con la cuenta de demostración, «Lectura del paisaje» todavía no está pagado.
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/lesson.html?course=sendero&lesson=2');
    await expect(page.locator('#center')).toContainText('Esta clase está bloqueada');
    await expect(page.locator('#center')).not.toContainText('gratis');
    await expect(page.locator('#lesson-complete')).toBeHidden();
    await expect(page.locator('#outline a[data-locked="true"]')).toHaveCount(2);
    await expect(page.locator('#video')).not.toHaveAttribute('src', /mp4/);
    // Pagar: el botón lleva al pago con el curso en el carrito.
    await page.locator('#unlock-pay').click();
    await expect(page).toHaveURL(/checkout\.html/);
    await expect(page.locator('#order-items')).toContainText('Lectura del paisaje');
    await page.locator('#demo-approve').click();
    await expect(page.locator('#demo-approval')).toContainText('Ya puedes empezar.');
    await expect(page.locator('#demo-approval')).toContainText('Lectura del paisaje');
    const orders = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-orders')));
    expect(orders).toEqual([expect.objectContaining({ course: 'sendero', amount: 39, status: 'paid' })]);
    // Ya desbloqueado: la clase 2 se reproduce y el curso aparece en el campus y en los pagos.
    await page.locator('#demo-approval a', { hasText: 'Empezar a ver' }).click();
    await expect(page).toHaveURL(/campus\.html#course\/sendero\/1$/);
    await page.goto('/lesson.html?course=sendero&lesson=2');
    await expect(page).toHaveURL(/campus\.html#course\/sendero\/2$/);
    await expect(page.locator('#ws-player')).toHaveAttribute('src', './media/sendero-2.mp4');
    await page.goto('/campus.html#courses');
    await expect(page.locator('#campus-course-grid .campus-card')).toHaveCount(2);
    await page.goto('/campus.html#billing');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(2);
    await expect(page.locator('.pay-table tbody')).toContainText('Lectura del paisaje');
    await page.goto('/es/courses/reading-the-landscape.html');
    await expect(page.locator('#add-course')).toHaveText('✓ Ya es tuyo');
});

test('limpieza: las páginas de escuelas, rutas, precios, contacto, nosotros y mi cuenta ya no existen ni se enlazan', async ({ page }) => {
    for (const route of ['/escuelas.html', '/ruta.html', '/precios.html', '/contacto.html', '/nosotros.html', '/mi-cuenta.html', '/escuela-campo.html', '/ruta-observador-de-campo.html']) {
        const response = await page.request.get(route);
        expect(response.status(), route).toBe(404);
    }
    for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/article.html?post=cuaderno-de-campo']) {
        await page.goto(route);
        const hrefs = await page.$$eval('a[href]', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs.filter((href) => /^\.\/(escuelas?|ruta|precios|contacto|nosotros|mi-cuenta|school|path)([-.][a-z0-9-]+)?\.html/.test(href)), route).toEqual([]);
    }
});

test('carrito: se pueden quitar cursos en la página de pago y en la ventana del carrito', async ({ page }) => {
    await allAvailable(page);
    await page.goto('/catalog.html');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad', 'sendero'])));
    await page.goto('/checkout.html');
    await expect(page.locator('#order-items [data-remove-item]')).toHaveCount(3);
    await expect(page.locator('#order-total')).toContainText('117');
    await expect(page.locator('#cart-count')).toHaveText('3');
    await page.locator('#order-items [data-remove-item="biodiversidad"]').click();
    await expect(page.locator('#order-items [data-remove-item]')).toHaveCount(2);
    await expect(page.locator('#order-total')).toContainText('78');
    await expect(page.locator('#order-status')).toContainText('Quitaste «Observación de biodiversidad»');
    await expect(page.locator('#cart-count')).toHaveText('2');
    // Desde la ventana del carrito también se quita y el resumen del pago se actualiza.
    await page.locator('#open-cart').click();
    await page.locator('#cart-items [data-remove="sendero"]').click();
    await expect(page.locator('#cart-count')).toHaveText('1');
    await page.keyboard.press('Escape');
    await expect(page.locator('#order-items [data-remove-item]')).toHaveCount(1);
    await expect(page.locator('#order-clear')).toBeHidden();
    await page.locator('#order-items [data-remove-item="campo"]').click();
    await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío');
    for (const part of ['#card-sheet', '#paypal-other', '#free-button']) await expect(page.locator(part), part).toBeHidden();
    // Vaciar todo de una vez.
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad'])));
    await page.reload();
    await page.locator('#order-clear').click();
    await page.locator('.ask').getByRole('button', { name: 'Vaciar carrito' }).click();
    await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío');
    await expect(page.locator('#cart-count')).toHaveText('0');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart')))).toEqual([]);
});

test('entorno de demostración (GitHub Pages): aviso visible y cuentas de demostración', { tag: '@esencial' }, async ({ page }) => {
    for (const route of ['/', '/catalog.html', '/login.html', '/blog.html', '/campus.html']) {
        await page.goto(route);
        await expect(page.locator('.env-banner.is-demo'), route).toContainText('Versión de demostración');
    }
    // El inicio de sesión se ve igual que con servidor: solo una línea dice que se entra con cualquier correo.
    await page.goto('/login.html');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.auth-card .auth-demo, .auth-card .auth-note, #demo-staff, .auth-small')).toHaveCount(0);
    await expect(page.locator('.auth-demo-note')).toHaveText('Demostración: entra con cualquier correo y contraseña.');
    await expect(page.locator('.auth-foot')).toHaveText(['¿No tienes una cuenta? Regístrate', 'Verificar un certificado sin cuenta']);
    // Los correos del equipo de demostración abren el panel.
    for (const [email, role] of [['admin@demo.solara', 'admin'], ['colaborador@demo.solara', 'editor']]) {
        await page.goto('/login.html');
        await page.waitForLoadState('networkidle');
        await page.fill('#login-email', email);
        await page.fill('#login-password', 'demostracion');
        await page.locator('#login-form button[type=submit]').click();
        // El panel cambia enseguida la dirección (?demo=…) por la suya: se espera el resultado final.
        await expect(page).toHaveURL(/\/admin\.html#\/overview$/);
        await expect(page.locator('#adm-who')).toContainText(role === 'admin' ? 'Administrador' : 'Colaborador');
    }
    // La sesión de demostración se guarda en el navegador: al salir, el panel ofrece otra vez las cuentas de ejemplo.
    await page.locator('#adm-logout').click();
    await expect(page.locator('#adm-gate')).toContainText('Cerraste sesión.');
    await page.goto('/admin.html');
    await expect(page.locator('#adm-demo-login')).toBeVisible();
    await expect(page.locator('#adm-login')).toHaveCount(0);
});

test('panel de demostración: el administrador cambia datos (solo en el navegador) y el colaborador ve menos', { tag: '@esencial' }, async ({ page }) => {
    const apiCalls = [];
    page.on('request', (request) => { if (request.url().includes('/api/')) apiCalls.push(request.url()); });
    await page.goto('/login.html');
    await page.waitForLoadState('networkidle');
    await page.fill('#login-email', 'admin@demo.solara');
    await page.fill('#login-password', 'demostracion');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#adm-who')).toContainText('Administrador');
    await expect(page.locator('#adm-nav a')).toHaveCount(21);
    // En el menú va el nombre corto, para que quepa en un renglón; el completo es el título de la página.
    await expect(page.locator('#adm-nav a[href="#/agreements"]')).toContainText('Convenios');
    await expect(page.locator('#adm-nav a', { hasText: 'Interesados' })).toBeVisible();
    await expect(page.locator('#adm-nav a', { hasText: 'Blog' })).toBeVisible();
    await page.goto('/admin.html#/coupons');
    await page.locator('#new-coupon').click();
    await page.locator('#adm-dialog [name="code"]').fill('prueba15');
    await page.locator('#adm-dialog [name="value"]').fill('15');
    await page.locator('#adm-dialog [type="submit"]').click();
    await expect(page.locator('[data-code="PRUEBA15"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-code="PRUEBA15"]')).toBeVisible();
    await page.locator('#adm-logout').click();
    await page.locator('[data-demo-role="editor"]').click();
    await expect(page.locator('#adm-nav a')).toHaveText([/Resumen/, /Agenda del equipo/, /Cursos/, /Entregas/, /Escuelas/, /Imágenes/, /Blog/, /Chat/, /Llamadas/, /Notificaciones/, /Mensajes/]);
    // Una sección que no puede abrir lo dice y explica a quién pedirla.
    await page.goto('/admin.html#/people');
    await expect(page.locator('#adm-main h1')).toHaveText('Personas');
    await expect(page.locator('#adm-main')).toContainText('es solo para la administración');
    await expect(page.locator('#adm-main table')).toHaveCount(0);
    expect(apiCalls, 'la demostración no llama al servidor').toEqual([]);
});

test('modos oscuro, negro, café y claro: se eligen en «Configuración», se recuerdan y no parpadean al cargar', { tag: '@esencial' }, async ({ page }) => {
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.goto('/catalog.html');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = await background();
    // El panel marca el modo actual y se cierra con Escape sin cambiar nada; el foco vuelve al botón.
    const toggle = page.locator('#settings-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByRole('dialog', { name: 'Configuración' });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Oscuro' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Elegir un modo no cierra el panel (se pueden probar varios).
    await toggle.click();
    await panel.getByRole('button', { name: 'Negro' }).click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Negro' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'black');
    // Los colores se funden en 0,4 s: se espera al color final.
    await expect.poll(background).toBe('rgb(26, 26, 26)');
    // Un clic fuera lo cierra.
    await page.locator('h1').click();
    await expect(panel).toBeHidden();
    // El modo negro se recuerda al recargar.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'black');
    await setTheme(page, 'Café');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'brown');
    await expect.poll(background).toBe('rgb(227, 211, 185)');
    await setTheme(page, 'Claro');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(background).not.toBe(dark);
    // Se recuerda en las demás páginas (el campus, la clase y el panel usan su propio botón).
    for (const route of ['/', '/login.html', '/campus.html', '/lesson.html?course=sendero&lesson=1', '/admin.html']) {
        await page.goto(route);
        await expect(page.locator('html'), route).toHaveAttribute('data-theme', 'light');
        if (route !== '/admin.html') await expect(page.locator('#settings-toggle, #theme-toggle').first(), route).toBeVisible();
    }
    // Para que no parpadee, cada página aplica el modo con theme-init.js antes de cargar sus estilos.
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const file of readdirSync('site').filter((name) => name.endsWith('.html'))) {
        const html = readFileSync(`site/${file}`, 'utf8');
        if (html.includes('data-moved=')) continue; // solo lleva a la página de ahora, sin nada que ver
        const script = html.indexOf('theme-init.js');
        expect(script, file).toBeGreaterThan(-1);
        expect(script, file).toBeLessThan(html.indexOf('rel="stylesheet"'));
    }
    // «Restablecer valores» vuelve al modo oscuro.
    await page.goto('/blog.html');
    await toggle.click();
    await panel.getByRole('button', { name: 'Restablecer valores' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
test('accesibilidad: desde «Configuración», ajustes que se aplican al instante y se recuerdan', { tag: '@esencial' }, async ({ page }) => {
    // Solo errores de JavaScript: al recargar seguido, el navegador cancela descargas de imágenes.
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/catalog.html');
    const html = page.locator('html');
    // El panel trae lo básico (texto, contraste, animaciones) y abre la ventana con todos los ajustes.
    const panel = page.getByRole('dialog', { name: 'Configuración' });
    await page.locator('#settings-toggle').click();
    await panel.getByRole('button', { name: 'Grande' }).click();
    await expect(html).toHaveAttribute('data-a11y-text', 'large');
    await panel.getByRole('button', { name: /Alto contraste/ }).click();
    await expect(html).toHaveAttribute('data-a11y-colors', 'contrast');
    await expect(panel.getByRole('button', { name: /Alto contraste/ })).toHaveAttribute('aria-pressed', 'true');
    await panel.getByRole('button', { name: /Alto contraste/ }).click();
    await expect(html).not.toHaveAttribute('data-a11y-colors');
    await panel.getByRole('button', { name: /Reducir animaciones/ }).click();
    await expect(html).toHaveAttribute('data-a11y-calm', '');
    await panel.getByRole('button', { name: /Reducir animaciones/ }).click();
    await panel.getByRole('button', { name: 'Normal' }).click();
    await expect(html).not.toHaveAttribute('data-a11y-text');
    await panel.getByRole('button', { name: 'Más ajustes de accesibilidad' }).click();
    const dialog = page.getByRole('dialog', { name: 'Accesibilidad' });
    await expect(dialog).toBeVisible();
    // Cada ajuste cambia <html> en el momento.
    await dialog.getByRole('radio', { name: 'Muy grande' }).check();
    await expect(html).toHaveAttribute('data-a11y-text', 'xlarge');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('22.4px');
    await dialog.getByRole('radio', { name: 'Blanco y negro' }).check();
    await expect(html).toHaveAttribute('data-a11y-colors', 'gray');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).filter)).toBe('grayscale(1)');
    await dialog.getByRole('radio', { name: 'Rojo' }).check();
    await expect(html).toHaveAttribute('data-a11y-vision', 'protan');
    await expect(page.locator('#a11y-filters')).toHaveCount(1);
    await dialog.getByLabel('Lectura fácil (dislexia)').check();
    await expect(html).toHaveAttribute('data-a11y-readable', '');
    // Perfil TDAH: deja exactamente sus ajustes (modo enfoque y sin animaciones); lo demás vuelve a normal.
    const adhd = dialog.getByRole('button', { name: 'TDAH' });
    const epilepsy = dialog.getByRole('button', { name: 'Epilepsia o mareo' });
    const status = dialog.locator('.a11y-status');
    await expect(status).toHaveText('Usando tus ajustes propios');
    await adhd.click();
    await expect(html).toHaveAttribute('data-a11y-mask', '');
    await expect(html).toHaveAttribute('data-a11y-calm', '');
    await expect(html).not.toHaveAttribute('data-a11y-text');
    await expect(html).not.toHaveAttribute('data-a11y-readable');
    await expect(dialog.getByLabel('Modo enfoque (TDAH)')).toBeChecked();
    await expect(adhd).toHaveAttribute('aria-pressed', 'true');
    // Solo uno a la vez: Epilepsia (que también detiene animaciones) no se marca con TDAH.
    await expect(epilepsy).toHaveAttribute('aria-pressed', 'false');
    await expect(status).toHaveText('Usando: TDAH');
    // Otro perfil lo reemplaza, y otra vez el mismo lo quita todo.
    await epilepsy.click();
    await expect(epilepsy).toHaveAttribute('aria-pressed', 'true');
    await expect(adhd).toHaveAttribute('aria-pressed', 'false');
    await expect(html).not.toHaveAttribute('data-a11y-mask');
    await epilepsy.click();
    await expect(epilepsy).toHaveAttribute('aria-pressed', 'false');
    await expect(html).not.toHaveAttribute('data-a11y-calm');
    await expect(status).toBeHidden();
    // TDAH + texto grande: deja de ser TDAH y pasan a ser ajustes propios.
    await adhd.click();
    await dialog.getByRole('radio', { name: 'Grande', exact: true }).check();
    await expect(adhd).toHaveAttribute('aria-pressed', 'false');
    await expect(status).toHaveText('Usando tus ajustes propios');
    // Tocar TDAH otra vez vuelve a sus ajustes: texto normal.
    await adhd.click();
    await expect(adhd).toHaveAttribute('aria-pressed', 'true');
    await expect(html).not.toHaveAttribute('data-a11y-text');
    await expect(dialog.getByRole('radio', { name: 'Normal' }).first()).toBeChecked();
    // Para lo que sigue: modo enfoque con texto muy grande (ajustes propios).
    await dialog.getByRole('radio', { name: 'Muy grande' }).check();
    // Escape cierra y el foco vuelve al botón.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#settings-toggle')).toBeFocused();
    await page.mouse.move(400, 300);
    await expect(page.locator('.a11y-mask-top')).toBeVisible();
    // En el celular (sin ratón) la franja va donde se toca.
    await page.evaluate(() => dispatchEvent(new PointerEvent('pointerdown', { clientY: 600, pointerType: 'touch' })));
    expect(await page.evaluate(() => parseFloat(document.querySelector('.a11y-mask-bottom').style.top))).toBeGreaterThan(600);
    // Se recuerda en otras páginas y se aplica antes de pintar (theme-init.js, en el <head>).
    await page.goto('/blog.html');
    expect(await page.evaluate(() => document.documentElement.dataset.a11yText)).toBe('xlarge');
    await expect(html).toHaveAttribute('data-a11y-mask', '');
    // En inglés, la ventana también.
    await setLanguage(page, 'en');
    await page.locator('#settings-toggle').click();
    await page.getByRole('button', { name: 'More accessibility settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Accessibility' })).toBeVisible();
    // Restablecer lo quita todo.
    await page.getByRole('button', { name: 'Reset all' }).click();
    for (const name of ['data-a11y-text', 'data-a11y-colors', 'data-a11y-vision', 'data-a11y-readable', 'data-a11y-mask', 'data-a11y-calm']) {
        await expect(html).not.toHaveAttribute(name);
    }
    expect(await page.evaluate(() => localStorage.getItem('solara-a11y'))).toBeNull();
    // Un dato guardado dañado o desconocido no rompe la página.
    await page.evaluate(() => localStorage.setItem('solara-a11y', '{"text":"<b>","colors":"contrast","otra":true'));
    await page.reload();
    await expect(page.locator('#settings-toggle')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('solara-a11y', '{"text":"enorme","colors":"contrast","otra":true}'));
    await page.reload();
    await expect(html).toHaveAttribute('data-a11y-colors', 'contrast');
    // theme-init.js no conoce la lista de ajustes; a11y.js quita los valores que no existen.
    await expect(html).not.toHaveAttribute('data-a11y-text');
    await expect(html).not.toHaveAttribute('data-a11y-otra');
    expect(errors).toEqual([]);
});

test('portada: hero del diseño con datos reales, convenios «Próximamente» y preguntas de una en una', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText('Habilidades de campo para educadores ambientales y al aire libre');
    await expect(page.locator('#hero-cta')).toHaveAttribute('href', '#courses');
    // Sin membresía ni promesas que no existen.
    await expect(page.locator('body')).not.toContainText(/Acceso anual|pago único|un solo pago|Clase 1 abierta/);
    // «Para organizaciones» lleva a su página, igual que la tarjeta «Organizaciones» de «Para quién es».
    await expect(page.locator('#hero-organizations')).toHaveAttribute('href', './organizations.html');
    await expect(page.locator('.home-audience-link[href="./organizations.html"]')).toHaveText('Para organizaciones');
    // Preguntas: una abierta a la vez.
    await expect(page.locator('#faq-title')).toHaveText('Antes de matricularte');
    const questions = page.locator('#faq summary');
    await questions.nth(0).click();
    await questions.nth(2).click();
    await expect(page.locator('#faq details[open]')).toHaveCount(1);
    await expect(page.locator('#faq details').nth(2)).toHaveAttribute('open', '');
    // «Elegir un curso» no mete nada al carrito.
    await page.locator('#hero-cta').click();
    await expect(page).toHaveURL(/#courses$/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart') ?? '[]'))).toEqual([]);
    expect(errors).toEqual([]);
});
test('modos negro y café: ninguna página deja restos del verde del modo oscuro', async ({ page }) => {
    // Busca fondos, bordes y textos verdosos (el verde bosque y sus mezclas).
    const greenish = () => page.evaluate(() => {
        const found = [];
        const toRgb = (value) => [...value.matchAll(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g)].map(([, r, g, b, a]) => [+r, +g, +b, a === undefined ? 1 : +a])
            .concat([...value.matchAll(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/g)].map(([, r, g, b]) => [r * 255, g * 255, b * 255, 1]));
        for (const element of document.querySelectorAll('body *')) {
            const style = getComputedStyle(element);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            if (element.matches('.home-cert, .how-diploma, .how-diploma em')) continue; // los certificados de muestra son papel: llevan el marco verde del diploma en todos los modos
            for (const [r, g, b, a] of toRgb(`${style.backgroundColor} ${style.borderTopColor} ${style.color}`)) {
                if (a > 0.3 && g > r + 30 && g > b + 5 && g < 200) found.push(`${element.tagName}.${element.className}`);
            }
        }
        return [...new Set(found)];
    });
    await page.goto('/');
    for (const theme of ['Negro', 'Café']) {
        await page.goto('/');
        await setTheme(page, theme);
        for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/checkout.html', '/login.html', '/lesson.html?course=sendero&lesson=1']) {
            await page.goto(route);
            expect(await greenish(), `${theme} ${route}`).toEqual([]);
        }
    }
});

test('blog: artículo completo con fecha, índice, listas, consejo, curso relacionado, «Sigue leyendo» y «Compartir»', { tag: '@esencial' }, async ({ page, context }) => {
    const errors = trackErrors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/article.html?post=cuaderno-de-campo');
    await expect(page).toHaveTitle('Cómo empezar un cuaderno de campo | Solara');
    const article = page.locator('#blog-article');
    await expect(article.locator('.article-byline')).toContainText('Equipo Solara');
    await expect(article.locator('.article-meta .post-chip')).toHaveText('Trabajo de campo');
    await expect(article.locator('.article-meta time')).toHaveAttribute('datetime', '2026-12-15');
    await expect(article.locator('.article-meta')).toContainText(/\d+ min de lectura · 15 de diciembre de 2026/);
    // Índice y curso relacionado van al lado del texto.
    const [body, side] = await Promise.all([article.locator('.article-body').boundingBox(), article.locator('.article-side').boundingBox()]);
    expect(side.x).toBeGreaterThan(body.x + body.width);
    // El índice lleva a cada subtítulo.
    const toc = page.getByRole('navigation', { name: 'En este artículo' });
    await expect(toc.getByRole('link')).toHaveCount(6);
    await toc.getByRole('link', { name: 'Separa lo que ves de lo que supones' }).click();
    await expect(page).toHaveURL(/#seccion-3$/);
    await expect(page.locator('#seccion-3 h2')).toHaveText('Separa lo que ves de lo que supones');
    await expect(article.locator('.article-body section ul li')).toHaveCount(4);
    await expect(article.locator('.article-body section ol li')).toHaveCount(4);
    await expect(article.getByRole('note')).toContainText('Consejo:');
    // Imagen dentro del texto, con su pie de foto.
    const figure = article.locator('.article-body .article-figure');
    await expect(figure).toHaveCount(1);
    await expect(figure.locator('img')).toHaveAttribute('src', './media/trail.jpg');
    await expect(figure.locator('figcaption')).toContainText('Un sendero como este');
    await figure.scrollIntoViewIfNeeded();
    expect(await figure.locator('img').evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
    // Curso relacionado y artículos parecidos (primero los del mismo tema).
    await expect(article.locator('.article-course h2')).toHaveText('Fundamentos de trabajo de campo');
    await expect(article.locator('.article-course a')).toHaveAttribute('href', /courses\/fieldwork-fundamentals/);
    await expect(article.locator('.article-course-price')).toHaveText('$39 USD');
    await expect(article.locator('.related-posts h2')).toHaveText('Sigue leyendo');
    await expect(article.locator('.article-more-card')).toHaveCount(2);
    await expect(article.locator('.article-more-topic').first()).toHaveText('Trabajo de campo');
    await expect(article.locator('.article-more-card h3 a').first()).toHaveAttribute('href', /article\.html\?post=/);
    // Copiar el enlace (sin el #sección).
    await article.getByRole('button', { name: 'Compartir' }).click();
    await expect(article.locator('[data-copy-status]')).toHaveText('Enlace copiado.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/article(\.html)?\?post=cuaderno-de-campo$/);
    // En inglés, todo el artículo cambia.
    await setLanguage(page, 'en');
    await expect(article.locator('h1')).toHaveText('How to start a field notebook');
    await expect(page.getByRole('navigation', { name: 'In this article' })).toBeVisible();
    await expect(article.locator('.article-meta')).toContainText('December 15, 2026');
    await expect(article.locator('.related-posts h2')).toHaveText('Keep reading');
    expect(errors).toEqual([]);
});

test('blog: si una imagen del texto no existe, no queda un hueco roto', async ({ page }) => {
    await page.route('**/media/**/trail.*', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/article.html?post=cuaderno-de-campo');
    await expect(page.locator('#blog-article h1')).toHaveText('Cómo empezar un cuaderno de campo');
    await page.locator('#seccion-4').scrollIntoViewIfNeeded();
    await expect(page.locator('.article-figure')).toHaveCount(0);
});

test('blog: seis artículos y el buscador encuentra palabras dentro del texto', async ({ page }) => {
    await page.goto('/blog.html');
    await expect(page.locator('#blog-featured h2')).toHaveText('Cómo empezar un cuaderno de campo');
    await expect(page.locator('#blog-results')).toHaveText('5 artículos');
    // «garrapatas» solo aparece dentro de un artículo, no en su título ni en su resumen.
    await page.locator('#blog-search').fill('garrapatas');
    await expect(page.locator('#blog-posts h3')).toHaveText(['Lista para una salida de campo segura']);
    await page.locator('#blog-search').fill('');
    await page.locator('#blog-topics').getByRole('button', { name: 'Biodiversidad' }).click();
    await expect(page.locator('#blog-posts h3')).toHaveCount(2);
    // Un artículo que no existe lo dice, sin errores.
    await page.goto('/article.html?post=no-existe');
    await expect(page.locator('h1')).toHaveText('Artículo no encontrado');
});

test('campus: la barra lateral no se sale de lado ni se corta abajo, con el aviso de demostración arriba', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    for (const [width, height] of [[1280, 800], [1024, 640], [375, 667]]) {
        await page.setViewportSize({ width, height });
        await page.goto('/campus.html');
        await expect(page.locator('#campus-logout')).toBeAttached();
        const phone = width <= 640;
        if (width < 900) await page.locator('[aria-controls="campus-side"]:visible').first().click();
        const side = page.locator('#campus-side');
        await side.evaluate((node) => Promise.all(node.getAnimations().map((motion) => motion.finished))); // en el celular sube desde abajo: se mide ya quieta
        const box = await side.evaluate((node) => { node.scrollTop = node.scrollHeight; return { overflow: node.scrollWidth - node.clientWidth }; });
        expect(box.overflow, `${width}px: sin barra de desplazamiento de lado`).toBeLessThanOrEqual(0);
        // «Configuración» abajo y «Cerrar sesión» debajo (al lado, si la pantalla es baja), los dos visibles completos.
        const settings = await page.locator('#settings-toggle').boundingBox();
        const logout = await page.locator('#campus-logout').boundingBox();
        expect(settings.y, `${width}px`).toBeGreaterThanOrEqual(0);
        expect(logout.y + logout.height, `${width}px: «Cerrar sesión» dentro de la pantalla`).toBeLessThanOrEqual(height);
        expect(width < 900 ? logout.y > settings.y : logout.x >= settings.x + settings.width, `${width}px: no se enciman`).toBe(true);
        // El panel de «Configuración» se abre hacia arriba (encima del botón; en el celular, debajo, empujando lo que sigue) y se ve completo.
        await page.locator('#settings-toggle').click();
        await expect(page.locator('#settings-panel')).toBeVisible();
        await side.evaluate((node) => { node.scrollTop = node.scrollHeight; });
        const panel = await page.locator('#settings-panel').boundingBox();
        const button = await page.locator('#settings-toggle').boundingBox();
        if (phone) expect(panel.y, `${width}px: el panel queda debajo del botón`).toBeGreaterThanOrEqual(button.y + button.height - 1);
        else expect(panel.y + panel.height, `${width}px: el panel queda encima del botón`).toBeLessThanOrEqual(button.y + 1);
        expect(await side.evaluate((node) => node.scrollWidth - node.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
        const options = page.locator('#settings-panel [data-group="theme"] button');
        await expect(options).toHaveCount(4);
        for (const option of await options.all()) {
            await option.scrollIntoViewIfNeeded();
            const item = await option.boundingBox();
            expect(item.y, `${width}px`).toBeGreaterThanOrEqual(0);
            expect(item.y + item.height, `${width}px: opción del modo dentro de la pantalla`).toBeLessThanOrEqual(height);
            expect(item.x + item.width, `${width}px`).toBeLessThanOrEqual(width);
        }
        await page.keyboard.press('Escape');
    }
});

// Estados de venta del curso. Aquí se cambia el estado de «sendero» en data.js al vuelo, con fechas lejanas
// para que la prueba no dependa del día en que se corre.
async function sendero(page, fields) {
    await page.route('**/js/data.js', async (route) => {
        const body = readFileSync(new URL('../../site/js/data.js', import.meta.url), 'utf8').replace("sale: { status: 'coming_soon', price: 39 },", `sale: ${fields},`);
        await route.fulfill({ body, contentType: 'text/javascript' });
    });
}

test('curso en Early Bird: precio anticipado, regular tachado, fecha y botón de reserva', { tag: '@esencial' }, async ({ page }) => {
    const errors = trackErrors(page);
    await sendero(page, "{ status: 'coming_soon', price: 49, early_price: 29, launch_date: '2099-01-30' }");
    await page.goto('/course.html?course=sendero');
    await expect(page.locator('#buy-price')).toHaveText(/29/);
    await expect(page.locator('#buy-price-note s')).toHaveText(/49/);
    await expect(page.locator('#buy-price-note')).toContainText('Early Bird');
    await expect(page.locator('#buy-price-note')).toContainText('30 de enero de 2099');
    // El ahorro: 20 de 49 es 40,8 %, y se dice 40 % (nunca más de lo que es).
    await expect(page.locator('#buy-price-note .deal-save')).toHaveText('Ahorras −40%');
    await expect(page.locator('#buy-price-note .buy-until')).toContainText(/Ahorras \$20\sUSD hasta el 30 de enero de 2099/);
    await expect(page.locator('#buy-now')).toHaveText('Matricularme con precio Early Bird');
    await expect(page.locator('#buy-includes')).toContainText('Acceso a todas las clases el 30 de enero de 2099');
    // Sin sesión, «Matricularme» avisa que hay que entrar primero y guarda el curso en el carrito.
    await page.locator('#buy-now').click();
    await expect(page.locator('#buy-message')).toContainText('Para matricularte, primero inicia sesión.');
    await expect(page.locator('#buy-message').getByRole('link', { name: 'Crear cuenta' })).toHaveCount(0, { timeout: 1 });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart')))).toContain('sendero');
    await page.locator('#buy-message').getByRole('link', { name: 'Iniciar sesión' }).click();
    await demoLogin(page);
    await expect(page).toHaveURL(/checkout\.html/);
    await page.waitForLoadState('networkidle');
    // Con la sesión abierta, el botón va directo al pago.
    await page.goto('/course.html?course=sendero');
    await page.waitForLoadState('networkidle'); // sin cortar las descargas de esta página al pasar a la otra
    await page.locator('#buy-now').click();
    await expect(page).toHaveURL(/checkout\.html/);
    expect(errors).toEqual([]);
});

test('Early Bird: el precio con su ahorro sale en la portada, el catálogo, el campus y el pago, y un curso sin rebaja no lo lleva', async ({ page }) => {
    const errors = trackErrors(page);
    await page.clock.setFixedTime(new Date('2027-01-20T12:00:00-06:00'));
    await page.goto('/');
    const card = page.locator('.home-course[data-state="presale"]');
    await expect(card.locator('.deal-was')).toHaveText(/\$39\sUSD/);
    await expect(card.locator('.deal-save')).toHaveText('Ahorras −25%');
    await expect(card.locator('.deal-until')).toHaveText(/^Early Bird hasta el 30 ene/);
    // El botón queda al lado del precio, no debajo.
    const [price, button] = [await card.locator('.deal').boundingBox(), await card.locator('.home-course-link').boundingBox()];
    expect(button.y).toBeLessThan(price.y + price.height);
    await expect(page.locator('.home-course[data-state="available"] .deal')).toHaveCount(0);
    await page.goto('/catalog.html');
    await expect(page.locator('.course-row .deal-save')).toHaveText('Ahorras −25%');
    await page.goto('/login.html');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', '["biodiversidad"]'));
    await demoLogin(page);
    await expect(page).toHaveURL(/campus|pago/);
    await page.goto('/campus.html?view=1#catalog');
    await expect(page.locator('#cat-grid .deal-save')).toHaveText('Ahorras −25%');
    await page.goto('/checkout.html');
    await expect(page.locator('.co-item-price')).toHaveText(/\$39\sUSD.*−25%.*\$29,00\sUSD/);
    await expect(page.locator('#order-total')).toHaveText(/\$29,00\sUSD/);
    // Al cambiar de página se cortan descargas que venían en camino: eso no es una falla.
    expect(errors.filter((error) => !error.includes("ERR_ABORTED"))).toEqual([]);
});

// «Observación de biodiversidad» abre el 30 de enero de 2027 en la demostración; el reloj se fija para
// que la cuenta no dependa del día en que se corre la prueba (días de Costa Rica).
test('Early Bird: la etiqueta de la tarjeta cuenta los días que faltan para abrir, en una sola línea, y da la fecha completa', async ({ page }) => {
    const errors = trackErrors(page);
    await page.clock.setFixedTime(new Date('2027-01-20T12:00:00-06:00'));
    await page.goto('/');
    const card = page.locator('.home-course-state[data-state="presale"]');
    // Se ve «Early Bird · 🕒 10 días»; el lector de pantalla oye «faltan 10 días».
    await expect(card).toHaveText('Early Bird · faltan 10 días');
    await expect(card.locator('.sale-clock')).toBeVisible();
    await expect(card.locator('.sr-only')).toHaveText('faltan');
    await expect(card).toHaveAttribute('title', 'Se abre el 30 de enero de 2027');
    // En las tarjetas angostas (tres por fila) cabe en una sola línea.
    await page.setViewportSize({ width: 900, height: 900 });
    await card.scrollIntoViewIfNeeded();
    expect((await card.boundingBox()).height).toBeLessThan(30);
    // Las demás etiquetas no cambian.
    await expect(page.locator('.home-course-state[data-state="soon"]')).toHaveText('Próximamente');
    // Se espera a que carguen las fotos antes de cambiar de página, para no cortar ninguna descarga.
    await page.waitForLoadState('networkidle');
    await page.goto('/catalog.html');
    await expect(page.locator('.course-row-tag[data-state="presale"]')).toHaveText('Early Bird · faltan 10 días');
    await page.waitForLoadState('networkidle');
    // El día antes de abrir: «1 día».
    await page.clock.setFixedTime(new Date('2027-01-29T08:00:00-06:00'));
    await page.goto('/');
    await expect(card).toHaveText('Early Bird · falta 1 día');
    expect(errors).toEqual([]);
});

test('curso Próximamente: sin precio y «Avísame» con formulario sin cuenta', { tag: '@esencial' }, async ({ page }) => {
    const errors = trackErrors(page);
    await sendero(page, "{ status: 'coming_soon', price: 39, launch_date: '2099-03-01' }");
    await page.goto('/course.html?course=sendero');
    await expect(page.locator('#buy-price')).toHaveText('Próximamente');
    await expect(page.locator('#buy-price-note')).toContainText('Fecha estimada: 1 de marzo de 2099');
    await expect(page.locator('#buy-card')).not.toContainText('USD');
    // Sin ficha: no hay preguntas ni carrito; solo «Avísame».
    for (const id of ['#add-course', '#buy-includes', '#preview-play']) await expect(page.locator(id)).toBeHidden();
    // Los datos que sí se saben (nivel, clases y fecha estimada) quedan a la vista.
    await expect(page.locator('#course-stats')).toContainText('1 mar 2099');
    await expect(page.locator('#buy-now')).toHaveText('Avísame cuando esté disponible');
    await page.locator('#buy-now').click();

    const dialog = page.locator('#notify-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Nombre')).toBeFocused();
    await dialog.getByLabel('Nombre').fill('Ana Mora');
    await dialog.getByLabel('Correo electrónico').fill('ana@ejemplo.test');
    await dialog.getByRole('button', { name: 'Avísame' }).click();
    await expect(dialog.locator('#notify-message')).toHaveText('Marca la casilla para que podamos avisarte.');
    await dialog.getByText('Agregar teléfono o WhatsApp (opcional)').click();
    await dialog.getByLabel('Teléfono o WhatsApp (opcional)').fill('abc');
    await dialog.getByLabel('Acepto que Solara me contacte sobre este curso.').check();
    await dialog.getByRole('button', { name: 'Avísame' }).click();
    await expect(dialog.locator('#notify-message')).toContainText('El teléfono solo puede tener números');
    await dialog.getByLabel('Teléfono o WhatsApp (opcional)').fill('+506 8888-0000');
    await dialog.getByRole('button', { name: 'Avísame' }).click();
    await expect(dialog).toContainText('Es una demostración: tus datos no se guardaron ni se enviaron.');
    await page.keyboard.press('Escape');
    await expect(page.locator('#notify-dialog')).toHaveCount(0);

    // En la tarjeta del catálogo tampoco aparece el precio.
    await page.goto('/catalog.html');
    // En el catálogo, la tarjeta no lleva al curso: solo ofrece «Avísame».
    const card = page.locator('#catalog-results .course-row.is-soon').filter({ hasText: 'Lectura del paisaje' });
    await expect(card).toContainText('Próximamente');
    await expect(card).not.toContainText('USD');
    await expect(page.locator('#catalog-results a[href*="sendero"]')).toHaveCount(0);
    await card.getByRole('button', { name: /Avísame cuando esté disponible/ }).click();
    await expect(page.locator('#notify-dialog')).toBeVisible();
    expect(errors).toEqual([]);
});

test('panel: los botones caben en su caja y «Cerrar sesión» se ve sin bajar; en el celular está dentro del menú', async ({ page }) => {
    // Sin idioma elegido abre en inglés; el español se elige en la misma tarjeta.
    for (const [width, height, hello] of [[1366, 768, 'Hi'], [1366, 768, 'Hola'], [390, 844, 'Hi'], [390, 844, 'Hola']]) {
        await page.setViewportSize({ width, height });
        await page.goto('/admin.html');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        if (hello === 'Hola') await page.getByRole('button', { name: 'Español' }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', hello === 'Hola' ? 'es' : 'en');
        // Entrada: las dos cuentas de demostración dentro de la tarjeta; «Volver a los datos» con estilo de enlace.
        const card = await page.locator('#adm-demo-login').boundingBox();
        for (const button of await page.locator('[data-demo-role]').all()) {
            const box = await button.boundingBox();
            expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 1);
        }
        expect(await page.locator('#adm-demo-reset').evaluate((node) => getComputedStyle(node).textDecorationLine)).toContain('underline');

        await page.locator('[data-demo-role=admin]').click();
        await expect(page.locator('#adm-main h1')).toContainText(hello);
        const logout = page.locator('#adm-logout');
        if (width <= 860) {
            // Primero la página: el menú, la cuenta y «Cerrar sesión» quedan plegados.
            await expect(logout).toBeHidden();
            expect((await page.locator('.adm-side').boundingBox()).height).toBeLessThan(80);
            await page.locator('#adm-menu').click();
            await expect(logout).toBeVisible();
        } else {
            const box = await logout.boundingBox();
            expect(box.y + box.height).toBeLessThanOrEqual(height);
        }
        // Los botones del pie tienen la misma altura.
        const heights = await page.locator('.adm-side-foot > #adm-logout, .adm-side-foot .theme-toggle').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
        const tight = await page.locator('.adm-site, #adm-logout, .adm-side .adm-lang button').evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent.trim()));
        expect(tight, `letras que no caben a ${width} px`).toEqual([]);
        await logout.click();
    }
});

test('portada: los botones del encabezado miden lo mismo y en el celular caben en una fila', async ({ page }) => {
    const controls = '#sales-header :is(#open-cart, #settings-toggle, #account-link, #navigation-toggle)';
    for (const width of [1366, 820, 390, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/');
        const boxes = await page.locator(controls).evaluateAll((nodes) => nodes.filter((node) => node.offsetParent).map((node) => node.getBoundingClientRect()).map(({ y, height }) => [Math.round(y), Math.round(height)]));
        expect(new Set(boxes.map(([, height]) => height)), `mismo alto a ${width} px`).toEqual(new Set([36]));
        expect(new Set(boxes.map(([y]) => y)).size, `todos en la misma fila a ${width} px`).toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    // Celular: marca, carrito, «Configuración», «Iniciar sesión» y «Menú» en una fila; el menú abre los enlaces.
    await expect(page.locator('#main-navigation a').first()).toBeHidden();
    const [brand, cart] = await Promise.all(['#sales-header .brand', '#open-cart'].map((selector) => page.locator(selector).boundingBox()));
    expect(Math.abs((brand.y + brand.height / 2) - (cart.y + cart.height / 2))).toBeLessThan(12);
    await page.locator('#navigation-toggle').click();
    await expect(page.locator('#main-navigation a').first()).toBeVisible();
    // En el celular «Configuración» e «Iniciar sesión» son solo íconos, pero conservan su nombre.
    await expect(page.locator('#settings-toggle')).toHaveAccessibleName(/^Configuración/);
    await expect(page.locator('#account-link')).toHaveAccessibleName('Iniciar sesión');
});
test('cambiar el idioma: el texto anterior se desvanece, el nuevo aparece poco a poco y las fotos no parpadean', async ({ page }) => {
    const errors = trackErrors(page);
    const change = (value) => page.evaluate(async (next) => {
        document.querySelector(`#language-switch [data-value="${next}"]`).click();
        const moving = () => document.getAnimations().filter(({ id }) => id === 'words').map(({ effect }) => effect.target);
        // Primero se va el texto anterior, todavía en su idioma.
        const gone = [moving().includes(document.querySelector('h1')), document.documentElement.lang];
        while (document.documentElement.lang !== next) await new Promise((done) => setTimeout(done, 5));
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const words = moving();
        const cards = document.getAnimations().filter(({ animationName, playState }) => animationName === 'block-in' && playState === 'running').length;
        return { gone, title: words.includes(document.querySelector('h1')), count: words.length, photos: words.some((node) => node.querySelector('img')), brand: words.some((node) => node.textContent.trim() === 'solara'), cards };
    }, value);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const seen = await change('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(seen.count).toBeGreaterThan(5);
    expect(seen).toMatchObject({ gone: [true, 'es'], title: true, photos: false, brand: false, cards: 0 });
    // Al terminar no queda nada a medias.
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(({ id }) => id === 'words').length)).toBe(0);
    await expect(page.locator('h1')).toHaveCSS('opacity', '1');
    // La ficha de un curso es otra página en cada idioma: llega con un fundido y a la misma altura.
    await page.goto('/courses/fieldwork-fundamentals.html');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
    await page.locator('#language-switch [data-value="es"]').click();
    await expect(page).toHaveURL(/es\/courses\/fieldwork-fundamentals/);
    await expect(page.locator('html')).toHaveAttribute('data-language-fade', '300');
    // Chromium funde una página con la otra; donde no se puede, la nueva aparece sola.
    expect(await page.evaluate(() => 'CSSViewTransitionRule' in window && [...document.head.querySelectorAll('style')].some((style) => style.textContent.includes('@view-transition')))).toBe(true);
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(300);
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-language-fade');
    // Clics seguidos: queda el último, también si se arrepiente antes de que cambie la página o a mitad del fundido.
    for (const wait of [60, 260, 330, 400, 500]) {
        await page.goto('/courses/fieldwork-fundamentals.html');
        await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
        await page.goto('/courses/fieldwork-fundamentals.html');
        await page.waitForLoadState('networkidle');
        await page.locator('#language-switch [data-value="es"]').click();
        await page.waitForTimeout(wait);
        await page.locator('#language-switch [data-value="en"]').click();
        await expect.poll(() => page.evaluate(() => [document.documentElement.lang, document.querySelector('#language-switch [aria-pressed="true"]')?.dataset.value, getComputedStyle(document.querySelector('#course-title') ?? document.documentElement).opacity, 'words' in document.documentElement.dataset].join()).catch(() => 'cambiando de página'), { message: `${wait} ms` }).toBe('en,en,1,false');
    }
    await page.evaluate(() => localStorage.setItem('solara-language', '["es"]'));
    // Con menos movimiento en el sistema, cambia de una vez.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(await change('en')).toMatchObject({ gone: [false, 'en'], count: 0 });
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});
test('«Configuración» es solo su ícono y el idioma va al lado, con la bandera de España y la de Estados Unidos', async ({ page }) => {
    const errors = trackErrors(page);
    const languages = page.locator('#language-switch');
    for (const [route, inside] of [['/', '#sales-header'], ['/es/courses/fieldwork-fundamentals.html', '#sales-header'], ['/campus.html', '#campus-side']]) {
        if (route === '/campus.html') await page.addInitScript(() => localStorage.setItem('solara-demo-session', '{"account":"demo"}'));
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const gear = page.locator(`${inside} #settings-toggle`);
        const [button, box] = [await gear.boundingBox(), await languages.boundingBox()];
        expect(button.width, route).toBeLessThanOrEqual(40);
        expect((await gear.locator('.d-settings-text').boundingBox()).width, route).toBeLessThanOrEqual(1);
        expect(box.x - button.x - button.width, `${route}: juntos`).toBeLessThanOrEqual(12);
        expect(Math.abs(box.y + box.height / 2 - button.y - button.height / 2), route).toBeLessThan(3);
        for (const name of ['Español', 'English']) expect(await languages.getByRole('button', { name }).locator('.d-flag').evaluate((node) => getComputedStyle(node).backgroundImage)).toContain('data:image/svg');
        await expect(languages.getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true');
        await gear.click();
        await expect(page.locator('#settings-panel [data-group="language"]')).toHaveCount(0);
        await expect(page.locator('#settings-panel [data-group="theme"]')).toBeVisible();
        await page.keyboard.press('Escape');
    }
    await languages.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(languages.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    // En el celular está dentro del menú.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(languages).toBeHidden();
    await page.locator('#navigation-toggle').click();
    await languages.getByRole('button', { name: 'Español' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});
test('accesibilidad: «Grande» y «Extra» agrandan de verdad las letras de cada página', async ({ page }) => {
    const sizes = () => page.evaluate(() => ['main p', '#main-navigation a', 'h1'].map((selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)));
    for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/checkout.html', '/login.html']) {
        await page.goto(route);
        const normal = await sizes();
        await page.evaluate(() => localStorage.setItem('solara-a11y', JSON.stringify({ text: 'xlarge' })));
        await page.reload();
        const big = await sizes();
        // Texto y menú crecen lo mismo que la página; los títulos, que ya son grandes, crecen menos.
        expect(big[0] / normal[0], route + ' texto').toBeGreaterThan(1.3);
        expect(big[1] / normal[1], route + ' menú').toBeGreaterThan(1.3);
        expect(big[2], route + ' título').toBeGreaterThan(normal[2]);
        await page.evaluate(() => localStorage.removeItem('solara-a11y'));
    }
});

test('accesibilidad: control deslizante del tamaño del texto (Normal es el mínimo) que se recuerda', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/catalog.html');
    await page.waitForLoadState('networkidle');
    const html = page.locator('html');
    const base = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.locator('#settings-toggle').click();
    const range = page.locator('#settings-text-scale');
    await expect(range).toHaveAttribute('min', '100');
    await expect(range).toHaveValue('100');
    await range.fill('155');
    await expect(page.locator('#settings-panel .d-range-value')).toHaveText('155 %');
    expect(await base()).toBeCloseTo(16 * 1.55, 1);
    await expect(html).toHaveAttribute('data-a11y-scale', '');
    // Ningún botón queda marcado: es un tamaño a la medida. El panel sigue abierto.
    await expect(page.locator('#settings-panel [data-group="text"] [aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator('#settings-panel')).toBeVisible();
    // Coincide con «Grande»: se marca el botón.
    await range.fill('120');
    await expect(page.locator('#settings-panel [data-group="text"] [data-value="large"]')).toHaveAttribute('aria-pressed', 'true');
    await range.fill('170');
    // Se recuerda en otra página, aplicado antes de pintar.
    await page.goto('/blog.html');
    expect(await base()).toBeCloseTo(16 * 1.7, 1);
    await page.locator('#settings-toggle').click();
    await expect(range).toHaveValue('170');
    // Un botón reemplaza el tamaño a la medida.
    await page.locator('#settings-panel [data-group="text"] [data-value="normal"]').click();
    expect(await base()).toBe(16);
    await expect(html).not.toHaveAttribute('data-a11y-scale');
    await expect(range).toHaveValue('100');
    expect(errors).toEqual([]);
});

for (const width of [1366, 1024, 820, 390]) {
    test(`accesibilidad: con el texto al máximo, el encabezado cabe (pasa a «Menú» si no cabe entero) y nada se sale de la pantalla a ${width} px`, async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
        await page.setViewportSize({ width, height: 800 });
        for (const route of ['/', '/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/checkout.html', '/login.html']) {
            await page.goto(route);
            await page.waitForLoadState('networkidle');
            expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route} a ${width} px`).toBeLessThanOrEqual(width);
            if (!(await page.locator('#navigation-toggle').isVisible())) {
                // Si el menú entero cabe (los botones pasan a solo ícono antes de esconderlo), nada se encima.
                const boxes = await page.locator('.d-nav > *:visible').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
                for (let i = 1; i < boxes.length; i++) expect(boxes[i].left, `${route} a ${width} px`).toBeGreaterThanOrEqual(boxes[i - 1].right);
                expect(boxes.at(-1).right, `${route} a ${width} px`).toBeLessThanOrEqual(width);
                continue;
            }
            await expect(page.locator('#navigation-toggle'), `${route} a ${width} px`).toBeVisible();
        }
    });
}

test('inicio de sesión: el panel del sello y el formulario miden casi lo mismo, igual que con servidor', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/login.html');
    await page.waitForLoadState('networkidle');
    const [art, card] = await Promise.all(['.auth-art', '.auth-card'].map((selector) => page.locator(selector).boundingBox()));
    expect(Math.abs(card.height - art.height)).toBeLessThan(120);
    expect(art.height).toBeLessThan(640);
    // La imagen del sello conserva su forma (no queda alargada).
    const image = await page.locator('.auth-stamp img.is-active').boundingBox();
    expect(image.height / image.width).toBeLessThan(1.1);
    await expect(page.locator('#login-remember')).toHaveCount(0);
});

test('campus de demostración: se ve igual que con servidor, sin avisos ni etiquetas extra', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus.html/);
    await expect(page.locator('#campus-main')).toContainText('Bienvenida al campus virtual');
    await expect(page.locator('#campus-main')).not.toContainText('Modo demostración');
    await page.goto('/campus.html#profile');
    await expect(page.locator('#profile-form')).toBeVisible();
    await expect(page.locator('#campus-main .demo-badge, .profile-demo, #profile-reset')).toHaveCount(0);
    await expect(page.locator('#campus-main')).not.toContainText('Solo para la demostración');
    await expect(page.locator('#campus-main')).toContainText('Aparece en tus recibos.');
    await page.goto('/campus.html#billing');
    await expect(page.locator('#method-title')).toBeVisible();
    await expect(page.locator('#campus-main')).not.toContainText('Vista previa');
});

test('portada: cada tarjeta de curso muestra la imagen del curso', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('#course-list .home-course');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(3);
    await expect(page.locator('#course-list .home-course-media img')).toHaveCount(count);
    await expect(cards.first().locator('.home-course-media img')).toHaveAttribute('src', './media/gente-cuaderno.jpg');
    // Ninguna foto se repite entre los cursos.
    const files = await page.locator('#course-list .home-course-media img').evaluateAll((images) => images.map((image) => image.getAttribute('src')));
    expect(new Set(files).size).toBe(count);
    for (const image of await page.locator('#course-list .home-course-media img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((node) => node.complete && node.naturalWidth > 0)).toBe(true);
    }
});

test('portada: si falta la imagen de un curso, la tarjeta usa una foto general', async ({ page }) => {
    await page.route('**/media/**/gente-mapa.*', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/');
    const image = page.locator('#course-list .home-course-media img[src$="gente-mapa.jpg"], #course-list .home-course-media img[src$="field.jpg"]').last();
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveAttribute('src', './media/field.jpg');
});

test('las páginas «Programas» y «Público» ya no existen ni se enlazan', async ({ page }) => {
    for (const route of ['/programas.html', '/publico.html']) expect((await page.request.get(route)).status(), route).toBe(404);
    for (const route of ['/', '/catalog.html', '/blog.html', '/es/courses/fieldwork-fundamentals.html']) {
        await page.goto(route);
        await expect(page.locator('#site-footer .d-footer-links a').first()).toBeVisible();
        await expect(page.locator('a[href*="programas"], a[href*="publico"]'), route).toHaveCount(0);
    }
});

test('portada: tarjetas de curso con foto, estado, ficha y precio con flecha', async ({ page }) => {
    await page.goto('/');
    const campo = page.locator('#course-list .home-course').filter({ hasText: 'Fundamentos de trabajo de campo' });
    await expect(campo.locator('.home-course-state')).toHaveText('Disponible');
    await expect(campo.locator('.home-course-stats dt')).toHaveText(['Duración', 'Lecciones', 'Nivel']);
    await expect(campo.locator('.home-course-stats dd').nth(1)).toHaveText('2 clases');
    await expect(campo.locator('.home-course-level')).toHaveText('Inicial');
    await expect(campo.locator('.home-course-price')).toHaveText('$39 USD');
    await expect(campo.locator('.home-course-link')).toHaveAttribute('href', './es/courses/fieldwork-fundamentals.html');
    await expect(campo.locator('.home-course-link')).toHaveAccessibleName('Ver curso: Fundamentos de trabajo de campo');
    const soon = page.locator('#course-list .home-course[data-state="soon"]').first();
    await expect(soon.locator('.home-course-link')).toHaveCount(0);
    await expect(soon.locator('.home-course-notify')).toBeVisible();
});

test('portada: oportunidades y experiencias, en los dos idiomas', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#experiences-title')).toHaveText('Aprende habilidades reales con experiencias prácticas.');
    await expect(page.locator('.home-xp-items strong')).toHaveText(['Prepárate para tu carrera.', 'Capacita a tu equipo.', 'Aprende jugando.']);
    for (const image of await page.locator('.home-xp-items img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((node) => node.complete && node.naturalWidth > 0)).toBe(true);
    }
    await setLanguage(page, 'en');
    await expect(page.locator('#experiences-title')).toHaveText('Learn real-world skills through hands-on experiences.');
    await expect(page.locator('.home-xp-items strong')).toHaveText(['Get career-ready.', 'Train your team.', 'Learn through play.']);
});

// Número de la tarjeta que está primera (pegada al margen izquierdo del texto); vacío mientras la lista se mueve.
const firstQuote = (page) => page.locator('.home-quote-track').evaluate((list) => {
    const start = list.getBoundingClientRect().left + parseFloat(getComputedStyle(list).paddingLeft);
    return [...list.children].find((card) => Math.abs(card.getBoundingClientRect().left - start) < 3)?.dataset.quote ?? '';
});

test('portada: testimonios de ejemplo en tarjetas de colores de la marca que se deslizan con flechas', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const box = page.locator('#testimonial');
    await expect(page.locator('#testimonials-title')).toHaveText('Testimonios');
    await expect(page.locator('.home-quotes-note')).toHaveText('Testimonios de ejemplo: todavía no son de personas reales.');
    // Cuatro tarjetas, cada una con su color del manual de marca y marcada como ejemplo; la cita sin «» repetidas.
    const cards = box.locator('.home-quote-card:not([data-copy])');
    await expect(cards).toHaveCount(4);
    await expect(cards.locator('.home-quote-badge')).toHaveText(['Ejemplo', 'Ejemplo', 'Ejemplo', 'Ejemplo']);
    await expect(cards.first().locator('blockquote')).toHaveText('El grupo volvió con preguntas propias y un cuaderno que pudimos revisar en clase.');
    // En el modo oscuro, los tonos del manual de marca: bosque, salvia, carbón y verde medio.
    expect(await cards.evaluateAll((items) => items.map((item) => getComputedStyle(item).backgroundColor)))
        .toEqual(['rgb(0, 80, 68)', 'rgb(168, 203, 185)', 'rgb(38, 51, 47)', 'rgb(47, 107, 94)']);
    await expect(box.locator('.home-quote-shape').first()).toHaveAttribute('aria-hidden', 'true');
    // Las copias del bucle no existen para el lector de pantalla.
    expect(await box.locator('.home-quote-card[data-copy]:not([aria-hidden="true"])').count()).toBe(0);
    // Las dos flechas están siempre; tras la última tarjeta vuelve la primera, y hacia atrás sale la última.
    const next = box.getByRole('button', { name: 'Siguiente testimonio' });
    const prev = box.getByRole('button', { name: 'Testimonio anterior' });
    await expect.poll(() => firstQuote(page)).toBe('0');
    for (const place of ['1', '2', '3', '0', '1']) { await next.click(); await expect.poll(() => firstQuote(page)).toBe(place); }
    for (const place of ['0', '3', '2']) { await prev.click(); await expect.poll(() => firstQuote(page)).toBe(place); }
    // Con toques seguidos no se pierde ninguno ni se llega a un final: nueve adelante desde la tercera es la cuarta.
    for (let step = 0; step < 9; step += 1) await next.click();
    await expect.poll(() => firstQuote(page)).toBe('3');
    await expect(next).toBeVisible();
    await expect(prev).toBeVisible();
    // Nada se sale de la pantalla.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
});

test('portada: con teclado, los testimonios dan la vuelta y la flecha conserva el foco, en cualquier ancho', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [390, 1440, 2560]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/');
        for (const [name, places] of [['Siguiente testimonio', ['1', '2', '3', '0', '1']], ['Testimonio anterior', ['0', '3', '2', '1', '0']]]) {
            const arrow = page.getByRole('button', { name });
            await arrow.focus();
            for (const place of places) { await page.keyboard.press('Enter'); await expect.poll(() => firstQuote(page), `${width} ${name}`).toBe(place); }
            await expect(arrow).toBeFocused();
        }
        // Nunca queda un hueco a la derecha.
        expect(await page.locator('.home-quote-track').evaluate((list) => list.lastElementChild.getBoundingClientRect().right)).toBeGreaterThan(width);
    }
});

test('portada: con un minuto o más, la tarjeta sí dice cuánto dura el curso', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(HTMLMediaElement.prototype, 'duration', { get: () => 400 }));
    await page.goto('/');
    await expect(page.locator('[data-course-time="campo"]')).toHaveText('13 min');
    await expect(page.locator('[data-course-time="campo"]')).toBeVisible();
});

test('portada: «Ver cursos de nivel inicial» filtra, y la garantía de las condiciones está junto a «¿Cómo pago?»', async ({ page }) => {
    await page.goto('/');
    await page.locator('.home-audience-link.is-button').click();
    await expect(page.locator('#level-filter [data-level="Inicial"]')).toHaveAttribute('aria-pressed', 'true');
    for (const card of await page.locator('#course-list .card').all()) await expect(card).toHaveAttribute('data-level', 'Inicial');
    await expect(page).toHaveURL(/#courses$/);
    const promise = await page.locator('#questions .home-guarantee span').textContent();
    await expect(page.locator('#questions .home-guarantee a')).toHaveAttribute('href', './terms.html');
    await page.goto('/terms.html');
    await expect(page.locator('main')).toContainText(promise);
});

test('cómo funciona: carrusel hacia la derecha con su línea de tiempo, los precios del catálogo y nada cortado en ningún ancho', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const steps = page.locator('#how-it-works .home-step');
    await expect(steps.locator('.how-pill')).toHaveText(['Paso 1', 'Paso 2', 'Paso 3', 'Paso 4']);
    await expect(page.locator('#how-it-works .how-sample')).toHaveText('Pantallas de ejemplo, con nombres y datos de muestra.');
    await expect(steps.nth(2).locator('.how-host')).toContainText('Gerente de Programas y Alianzas');
    await expect(steps.nth(3).locator('.how-diploma strong')).toHaveText('Hannah Reed');
    // Avanza con la flecha, con un punto de la línea y, después del último, vuelve al primero.
    const seen = () => page.locator('#how-track').evaluate((track) => [...track.children].findIndex((step) => { const [a, b] = [step.getBoundingClientRect(), track.getBoundingClientRect()]; return a.left >= b.left - 2 && a.right <= b.right + 2; }));
    const dots = page.locator('#how-rail button');
    await expect(dots).toHaveText(['Elige un curso', 'Paga solo ese curso', 'Aprende en tu campus', 'Recibe tu certificado']);
    expect(await seen()).toBe(0);
    const next = page.getByRole('button', { name: 'Paso siguiente' });
    await next.click();
    await expect.poll(seen).toBe(1);
    await expect(dots.nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(dots.nth(0)).toHaveClass(/is-past/);
    await dots.nth(3).click();
    await expect.poll(seen).toBe(3);
    await expect(page.locator('.how-count')).toHaveText('4 de 4');
    await next.click();
    await expect.poll(seen).toBe(0);
    // Los precios de ejemplo son los del catálogo.
    const catalog = await page.evaluate(async () => { const { findCourse } = await import('./js/data.js'); const { price } = await import('./js/ui.js'); return [...document.querySelectorAll('[data-how-price]')].map((node) => [node.textContent, findCourse(node.dataset.howPrice).price ? price(findCourse(node.dataset.howPrice).price) : 'Próximamente']); });
    for (const [shown, real] of catalog) expect(shown).toBe(real);
    for (const width of [1915, 1440, 1025, 1024, 820, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width)).toBe(true);
        const cut = await steps.locator('.how-product').evaluateAll((all) => all.map((node) => Math.max(node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight)));
        expect(Math.max(...cut), String(width)).toBeLessThanOrEqual(1);
        // En cualquier ancho, cada punto lleva a su paso.
        for (const step of [2, 0]) { await dots.nth(step).click(); await expect.poll(seen, String(width)).toBe(step); }
    }
    expect(errors).toEqual([]);
});

test('portada: garantías, cómo funciona, campus de ejemplo, para quién y cierre, en orden y en español', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.locator('.home-assure li')).toHaveText(['Pagas solo el curso que eliges', 'Pago con PayPal', 'Acceso en cuanto pagas']);
    await expect(page.locator('.home-facts li').nth(1)).toContainText('Por curso');
    await expect(page.locator('.home-step h3')).toHaveText(['Elige un curso', 'Paga solo ese curso', 'Aprende en tu campus', 'Recibe tu certificado']);
    await expect(page.locator('#inside-title')).toHaveText('Todo tu curso en un solo lugar');
    // La vista del campus avisa que es de ejemplo y que el certificado no es una acreditación oficial.
    await expect(page.locator('#preview-note')).toContainText('datos de muestra');
    await expect(page.locator('#preview-note')).toContainText('no una acreditación profesional oficial');
    await expect(page.locator('.home-audience-card h3')).toHaveCount(3);
    await expect(page.locator('#close-title')).toHaveText('Empieza con un curso');
    const order = await page.evaluate(() => ['courses', 'experiences', 'how-it-works', 'campus-virtual', 'who-its-for', 'blog', 'testimonials', 'close-title', 'write-to-us']
        .map((id) => document.getElementById(id).getBoundingClientRect().top + scrollY));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await page.locator('.home-close-actions a', { hasText: 'Ver los cursos' }).click();
    await expect(page).toHaveURL(/#courses$/);
    expect(errors).toEqual([]);
});

test('inicio rápido: en la demostración una frase dice que Google, Microsoft y Apple vienen pronto, sin botones apagados', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    await expect(page.locator('.auth-soon-note')).toHaveText('Próximamente podrás entrar con Google, Microsoft o Apple.');
    await expect(page.locator('#auth-social :is(a, button)')).toHaveCount(0);
    // Un inicio rápido que no se completó vuelve con su motivo, que se explica y se quita de la dirección.
    await page.goto('/login.html?error=cancelled');
    await expect(page.locator('#login-message')).toContainText('Cancelaste el inicio de sesión');
    await expect(page).not.toHaveURL(/error=/);
    expect(errors).toEqual([]);
});

test('barra superior fija arriba del todo y botón para subir al inicio', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/catalog.html');
    const up = page.locator('.back-to-top');
    await expect(up).toBeHidden();
    await page.evaluate(() => scrollTo(0, 2000));
    await expect(up).toBeVisible();
    await expect(up).toHaveAccessibleName('Subir al inicio de la página');
    expect(await page.locator('.top.d-top').evaluate((bar) => bar.getBoundingClientRect().top)).toBe(0);
    await up.click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(up).toBeHidden();
    // En el campus no aparece (tiene su propia navegación).
    await page.goto('/login.html');
    await demoLogin(page);
    await page.evaluate(() => scrollTo(0, 2000));
    await expect(page.locator('.back-to-top')).toHaveCount(0);
});

test('beca: con la cuenta de demostración el formulario se abre y explica que en la demostración no se usan becas', async ({ page }) => {
    await page.goto('/login.html');
    await demoLogin(page);
    await page.goto('/course.html?course=biodiversidad#scholarship');
    await expect(page.locator('#scholarship-form')).toBeVisible();
    await page.locator('#scholarship-form button').click();
    await expect(page.locator('#buy-message')).toHaveText('Escribe el código de beca que te dio tu colegio.');
    await page.fill('#scholarship-code', 'BECA-PRUEBA');
    await page.locator('#scholarship-form button').click();
    await expect(page.locator('#buy-message')).toContainText('En la demostración no se pueden usar becas');
});

test('certificados: folio de ejemplo, LinkedIn solo con cuentas reales y verificación pública', { tag: '@esencial' }, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])));
    await passExam(page);
    await page.goto('/campus.html?ir=1#certificates');
    const card = page.locator('.campus-cert').first();
    await expect(card.locator('.cert-folio')).toHaveText('SFS-DEMO-CAMP');
    await expect(card.locator('.btn-linkedin')).toHaveAttribute('aria-disabled', 'true');
    await expect(card.locator('[data-copy-verify]')).toHaveAttribute('data-copy-verify', /certificate\.html\?folio=SFS-DEMO-CAMP$/);
    await card.locator('[data-certificate]').click();
    await expect(page.locator('.certificate-folio')).toContainText('SFS-DEMO-CAMP');
    await page.keyboard.press('Escape');
    // Verificador: un folio mal escrito se explica; uno bueno abre la página pública.
    await page.fill('#verify-code', 'abc');
    await page.locator('#verify-form button').click();
    await expect(page.locator('#verify-msg')).toContainText('por ejemplo SFS-7K3Q-X9M2');
    await page.fill('#verify-code', 'sfs demo camp');
    await page.locator('#verify-form button').click();
    await expect(page).toHaveURL(/certificate\.html\?folio=SFS-DEMO-CAMP/);
    await expect(page.locator('.verify-result h2')).toHaveText('Certificado de demostración');
    await expect(page.locator('.verify-facts')).toContainText('Fundamentos');
    await page.fill('#verify-code', 'SFS-2222-2222');
    await page.locator('#verify-form button').click();
    await expect(page.locator('.verify-result h2')).toHaveText('No encontramos ese folio');
    expect(errors).toEqual([]);
});

test('Mi progreso: «Descargar imagen» crea un PNG de 1080 × 1350 con la tarjeta de progreso', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    await page.goto('/campus.html#progress');
    await expect(page.locator('[data-progress-image="share"]')).toHaveText(/Compartir mi progreso/);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-progress-image="download"]').click()]);
    expect(download.suggestedFilename()).toMatch(/^solara-progreso-\d{4}-\d{2}-\d{2}\.png$/);
    const bytes = readFileSync(await download.path());
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350]);
    await expect(page.locator('.campus-toast, [role="status"]').filter({ hasText: 'Imagen descargada' }).first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('favoritos: sin sesión piden iniciar sesión; con sesión se guardan y aparecen en «Mis favoritos» del campus', async ({ page }) => {
    const errors = trackErrors(page);
    // Sin sesión: el corazón no guarda nada y ofrece iniciar sesión volviendo a la misma página.
    await page.goto('/catalog.html');
    const first = page.locator('#catalog-results [data-favorite]').first();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#fav-login')).toBeVisible();
    await expect(page.locator('#fav-login a')).toHaveAttribute('href', /login\.html\?next=.*catalog\.html/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#fav-login')).toHaveCount(0);
    // Con la cuenta de demostración.
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    await page.goto('/index.html');
    const heart = page.locator('#course-list [data-favorite]').first();
    const id = await heart.getAttribute('data-favorite');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fav-status')).toHaveText(/favorit/);
    await page.goto('/catalog.html?favorites=1');
    await expect(page.locator('#catalog-results .course-row')).toHaveCount(1);
    await expect(page.locator(`#catalog-results [data-favorite="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    // Un artículo del blog también.
    await page.goto('/blog.html');
    const postHeart = page.locator('#blog-posts [data-favorite]').first();
    await postHeart.click();
    await expect(postHeart).toHaveAttribute('aria-pressed', 'true');
    // En la página del artículo el botón tiene texto, y su nombre empieza por él (control por voz).
    await page.goto(`/article.html?post=${(await postHeart.getAttribute('data-favorite')).split(':').pop()}`);
    const like = page.locator('#blog-article .fav-btn');
    await expect(like).toHaveText('En tus favoritos');
    await expect(like).toHaveAccessibleName(/^En tus favoritos: quitar «.+»$/);
    await like.click();
    await expect(like).toHaveText('Me gusta');
    await expect(like).toHaveAccessibleName(/^Me gusta: agregar «.+» a favoritos$/);
    await like.click();
    await page.goto('/campus.html#favorites');
    await expect(page.locator('#view-title')).toHaveText(/favorit/i);
    await expect(page.locator('section[aria-labelledby="fav-courses-title"] .fav-card')).toHaveCount(1);
    await expect(page.locator('section[aria-labelledby="fav-posts-title"] .fav-card')).toHaveCount(1);
    // Quitarlo desde el campus lo saca de la lista.
    await page.locator(`.fav-card [data-favorite="${id}"]`).click();
    await expect(page.locator(`.fav-card [data-favorite="${id}"]`)).toHaveCount(0);
    // Al cambiar de página rápido, el navegador cancela archivos a medio cargar (ERR_ABORTED): no es un error.
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});

test('carga: los bloques muestran un esqueleto mientras llega el contenido y luego lo reemplazan', async ({ page }) => {
    const errors = trackErrors(page);
    await page.route('**/js/app.js', async (route) => { await new Promise((resolve) => setTimeout(resolve, 1500)); await route.continue(); });
    await page.goto('/index.html', { waitUntil: 'commit' });
    await expect(page.locator('#course-list .sk-card')).toHaveCount(3);
    await expect(page.locator('#course-list .home-course').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#course-list .sk-card')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('modo de color: los colores se funden (sin bloquear la página) y el modo queda guardado', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/index.html');
    const fading = await page.evaluate(async () => {
        const { setTheme } = await import('./js/theme.js');
        setTheme('light');
        const image = () => document.getAnimations().some((animation) => animation.effect?.pseudoElement?.includes('view-transition'));
        for (let i = 0; i < 60 && !image(); i++) await new Promise((r) => setTimeout(r, 15));
        const colors = document.getAnimations().filter((animation) => /color/.test(animation.transitionProperty ?? '')).map((animation) => animation.effect.target.className).filter((name) => name !== 'seg-thumb');
        return { image: image(), colors };
    });
    // Se funde la imagen de la página; ningún elemento anima su color por su cuenta (eso congelaba la pantalla).
    expect(fading).toEqual({ image: true, colors: [] });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme-view', '');
    expect(await page.evaluate(() => localStorage.getItem('solara-theme'))).toBe('light');
    expect(errors).toEqual([]);
});

test('contraseña nueva: la seguridad estimada y los requisitos siguen las reglas del servidor', async ({ page }) => {
    await page.goto('/login.html');
    const results = await page.evaluate(async () => {
        const { checkPassword } = await import('./js/password-meter.js');
        return ['', 'abc', 'monteverde', 'monteverde7', 'Monteverde#2026', '1234567890a'].map((value) => { const { ok, score, rules } = checkPassword(value); return [ok, score, rules.symbol]; });
    });
    expect(results).toEqual([[false, 0, false], [false, 1, false], [false, 1, false], [true, 2, false], [true, 4, true], [true, 1, false]]);
});

test('organizaciones: «Enviar un correo institucional» abre un correo con la plantilla en el idioma de la página', async ({ page }) => {
    await page.goto('/organizations.html');
    await page.evaluate(() => localStorage.setItem('solara-lang', 'es'));
    await page.reload();
    const link = page.locator('[data-org-mail]').first();
    await expect(link).toHaveText('Enviar un correo institucional');
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^mailto:support@solarafieldschool\.com\?subject=/);
    expect(decodeURIComponent(href)).toContain('Cuántas personas:');
});

test('teléfono: se elige el país con su código y se guarda como +código número', async ({ page }) => {
    await page.goto('/login.html');
    const results = await page.evaluate(async () => {
        const { splitPhone, joinPhone, phoneCodes } = await import('./js/account-fields.js');
        return {
            split: [splitPhone('+506 6000 0000', 'CR'), splitPhone('+1 555 123 4567', 'CA'), splitPhone('+52 55 1234 5678'), splitPhone('8888 8888')],
            join: [joinPhone('MX', '055 1234 5678'), joinPhone('US', '+44 20 7946 0000'), joinPhone('CR', '  ')],
            hasResidenceCountries: ['CR', 'MX', 'PA', 'US', 'ES'].every((iso) => phoneCodes.some(([code]) => code === iso)),
            firstPhone: phoneCodes[0][0],
            firstCountry: (await import('./js/account-fields.js')).countries[0][0],
            plusOne: splitPhone('+1 212 555 0100').iso
        };
    });
    expect(results.split).toEqual([{ iso: 'CR', number: '6000 0000' }, { iso: 'CA', number: '555 123 4567' }, { iso: 'MX', number: '55 1234 5678' }, { iso: null, number: '8888 8888' }]);
    expect(results.join).toEqual(['+52 55 1234 5678', '+44 20 7946 0000', '']);
    expect(results.hasResidenceCountries).toBe(true);
    // Estados Unidos va primero y es lo predeterminado.
    expect([results.firstPhone, results.firstCountry, results.plusOne]).toEqual(['US', 'US', 'US']);
    await page.goto('/checkout.html');
    await expect(page.locator('#buyer-country')).toHaveValue('US');
});

test('pestaña deslizante: el fondo de la opción elegida se mueve a la nueva', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/index.html');
    const filter = page.locator('#level-filter');
    await expect(filter.locator('.seg-thumb')).toHaveCount(1);
    const target = filter.locator('[data-level]').nth(2);
    await target.click();
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => {
        const [thumb, button] = await Promise.all([filter.locator('.seg-thumb').boundingBox(), target.boundingBox()]);
        return Math.round(Math.abs(thumb.x - button.x) + Math.abs(thumb.width - button.width));
    }).toBeLessThan(2);
    expect(errors).toEqual([]);
});

test('portada: el público principal (estudiantes y recién graduados) va primero y destacado', async ({ page }) => {
    await page.goto('/index.html');
    const cards = page.locator('#who-its-for .home-audience-card');
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toHaveClass(/is-main/);
    await expect(cards.first().locator('.home-audience-tag')).toBeVisible();
    await expect(cards.first().locator('h3')).toHaveText(/Students and recent graduates|Estudiantes y recién graduados/);
    const [main, other] = await Promise.all([cards.first().boundingBox(), cards.nth(1).boundingBox()]);
    expect(main.width * main.height).toBeGreaterThan(other.width * other.height * 1.5);
});

test('cursos que no han salido: botón «Notify me» con campana, que abre el aviso', async ({ page }) => {
    await page.goto('/catalog.html');
    const button = page.locator('.course-row.is-soon [data-notify]').first();
    await expect(button).toHaveClass(/notify-btn/);
    // La campana de verdad se dibuja: es una máscara con su imagen, no un cuadro vacío.
    expect(await button.locator('.notify-box').evaluate((box) => { const look = getComputedStyle(box, '::before'); return look.maskImage.includes('svg') && parseFloat(look.width) > 10; })).toBe(true);
    await expect(button.locator('.notify-text')).toHaveText(/Notify me|Avísame/);
    await button.click();
    await expect(page.locator('#notify-dialog')).toBeVisible();
});

test('configuración: tocar rápido dos veces un modo de color no cierra el panel', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/catalog.html');
    await page.locator('#settings-toggle').click();
    // Clic directo con el mouse (sin esperar a que termine la animación), como una persona que toca rápido.
    const tap = async (value) => {
        const box = await page.locator(`[data-group="theme"] [data-value="${value}"]`).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(60);
    };
    for (const value of ['black', 'black', 'brown', 'brown', 'light']) await tap(value);
    await page.waitForTimeout(700);
    await expect(page.locator('#settings-panel')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('[data-group="theme"] [data-value="light"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
});

test('demostración: «Crear cuenta» se puede ver y llenar, pero no crea ninguna cuenta', async ({ page }) => {
    const errors = trackErrors(page);
    const apiCalls = [];
    page.on('request', (request) => { if (request.url().includes('/api/')) apiCalls.push(request.url()); });
    await page.goto('/login.html');
    await page.locator('#login-form').waitFor();
    await page.locator('[data-mode="signup"]').click();
    await expect(page.locator('.auth-demo-note')).toBeVisible();
    await expect(page.locator('#signup-country')).toHaveValue('US');
    await expect(page.locator('#signup-phone-code')).toHaveValue('US');
    await page.fill('#signup-first', 'Ana');
    await page.fill('#signup-last', 'Prueba');
    await page.fill('#login-email', 'ana@example.com');
    await page.fill('#login-password', 'Monteverde#2026');
    await expect(page.locator('#password-meter')).toHaveAttribute('data-score', '4');
    // Las mismas revisiones que en el sitio real.
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#login-message')).toHaveClass(/is-error/);
    await page.check('#signup-adult');
    await page.check('#signup-terms');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#login-message')).toContainText(/demo|demostración/i);
    await expect(page).toHaveURL(/login/);
    expect(await page.evaluate(() => localStorage.getItem('solara-demo-session'))).toBeNull();
    await page.locator('.auth-demo-note a').click();
    await expect(page).toHaveURL(/campus\.html/);
    expect(apiCalls).toEqual([]);
    expect(errors).toEqual([]);
});

test('campus: se puede volver a la página principal sin cerrar sesión, y «Mi campus» regresa', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    // En el pie y en la ruta de arriba.
    await expect(page.locator('#campus-crumbs a.campus-crumb-home')).toHaveAttribute('href', './index.html');
    await page.locator('#campus-site-link').click();
    await expect(page).toHaveURL(/\/(index\.html)?$/);
    // La sesión sigue: el botón de la barra abre el menú de la cuenta, y «Mi campus» lleva de vuelta.
    // Mientras carga la página, el botón es un enlace al campus.
    await expect(page.locator('#account-link')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#account-link').click();
    await page.locator('#account-menu').getByRole('link', { name: 'Mi campus' }).click();
    await expect(page).toHaveURL(/campus\.html/);
    await expect(page.locator('#campus-site-link')).toBeVisible();
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});

test('cursos que ya son tuyos: «Ya lo tienes» y un botón para seguir con la clase, sin volver a comprarlos', { tag: '@esencial' }, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    // La cuenta de demostración tiene «campo»; ya terminó la clase 1.
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await expect(page.locator('#buy-price')).toHaveText('✓ Ya lo tienes');
    await expect(page.locator('#buy-now')).toHaveText('Continuar la clase 2');
    await expect(page.locator('#scholarship-toggle')).toBeHidden();
    await expect(page.locator('#add-course')).toBeHidden();
    await page.locator('#buy-now').click();
    await expect(page).toHaveURL(/campus\.html#course\/campo\/2$/);
    // Un curso que no es tuyo se sigue ofreciendo.
    await page.goto('/es/courses/observing-biodiversity.html');
    await expect(page.locator('#buy-now')).toHaveText(/Matricularme/);
    await expect(page.locator('#scholarship-toggle')).toBeVisible();
    // Portada y catálogo.
    await page.goto('/');
    await expect(page.locator('.home-course-continue')).toHaveCount(1);
    await expect(page.locator('.home-course-continue')).toHaveAttribute('href', './campus.html#course/campo/2');
    await page.goto('/catalog.html');
    await expect(page.locator('.course-row.is-owned')).toHaveCount(1);
    await expect(page.locator('.course-row.is-owned .course-row-more')).toHaveAttribute('href', './campus.html#course/campo/2');
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});

// Abajo de la tarjeta de la portada: en tarjetas angostas (tres por fila), «Ya lo tienes» y
// «Próximamente» no se parten ni quedan tapados; el botón pasa a la línea de abajo. En las anchas sigue al lado.
test('portada: el bosque se dibuja detrás de los bloques de siempre, y la foto queda en el celular y con contraste alto', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    const forest = page.locator('.home-forest');
    await expect(forest).toBeVisible();
    // Los llamados a la acción, las garantías y los datos siguen en su sitio, y se pueden usar.
    for (const id of ['#hero-title', '#hero-cta', '#hero-organizations', '.home-assure', '.home-facts', '.home-hero-card img']) await expect(page.locator(id)).toBeVisible();
    await expect(page.locator('.home-assure li')).toHaveCount(3);
    const onTop = (id) => page.locator(id).evaluate((node) => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); });
    expect([await onTop('#hero-cta'), await onTop('#hero-organizations')]).toEqual([true, true]);
    // Con «Reducir animaciones» el dibujo se queda quieto; sin eso, el grupo camina.
    const drawing = () => page.locator('.home-forest canvas').evaluate((canvas) => canvas.toDataURL());
    const first = await drawing();
    await expect.poll(drawing).not.toBe(first);
    await page.evaluate(() => document.documentElement.setAttribute('data-a11y-calm', ''));
    await page.waitForTimeout(300);
    const still = await drawing();
    await page.waitForTimeout(400);
    expect(await drawing()).toBe(still);
    // La sección de los cursos sube y tapa el bosque, sin dejar un hueco ni crear barra horizontal.
    const [end, next] = await page.evaluate(() => [document.querySelector('.home-hero').getBoundingClientRect().bottom, document.querySelector('#courses').getBoundingClientRect().top]);
    expect(end).toBeGreaterThanOrEqual(next);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => { document.documentElement.dataset.a11yColors = 'contrast'; });
    await expect(forest).toBeHidden();
    await expect(page.locator('.home-hero-card img')).toBeVisible();
    await page.evaluate(() => { delete document.documentElement.dataset.a11yColors; });
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(forest).toBeHidden();
    await expect(page.locator('.home-hero-card img')).toBeVisible();
    expect(errors).toEqual([]);
});

test('portada: el bosque toma los colores del modo del sitio', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await expect(page.locator('.home-forest')).toBeVisible();
    // Brillo promedio del dibujo, reducido a un punto.
    const brightness = () => page.evaluate(() => { const dot = document.createElement('canvas'); dot.width = dot.height = 1; const at = dot.getContext('2d'); at.drawImage(document.querySelector('.home-forest canvas'), 0, 0, 1, 1); return at.getImageData(0, 0, 1, 1).data[1]; });
    await expect.poll(brightness).toBeGreaterThan(10);
    const dark = await brightness();
    expect(dark).toBeLessThan(110);
    // Al elegir «Claro» el dibujo toma los colores nuevos y el fundido lo hace la página entera.
    await page.evaluate(async () => (await import('./js/theme.js')).setTheme('light'));
    await expect.poll(brightness).toBeGreaterThan(150);
    await expect(page.locator('#hero-title')).toHaveCSS('color', 'rgb(0, 80, 68)');
    // Con «Reducir animaciones» el color cambia de una vez, y el dibujo también.
    await page.evaluate(async () => { document.documentElement.setAttribute('data-a11y-calm', ''); (await import('./js/theme.js')).setTheme('black'); });
    await expect.poll(brightness).toBeLessThan(110);
    expect(errors).toEqual([]);
});

test('portada: cada modo de color cambia la atmósfera del bosque: noche, noche cerrada, tormenta de polvo y día', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await page.evaluate(() => document.documentElement.setAttribute('data-a11y-calm', ''));
    // Color promedio de una zona del dibujo (en partes de la ventana).
    const look = async (theme) => {
        await page.evaluate(async (next) => (await import('./js/theme.js')).setTheme(next), theme);
        await page.waitForTimeout(300);
        return page.evaluate(() => {
            const canvas = document.querySelector('.home-forest canvas');
            const zone = (x, y, w, h) => { const dot = document.createElement('canvas'); dot.width = dot.height = 16; const at = dot.getContext('2d'); at.drawImage(canvas, x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height, 0, 0, 16, 16); const all = at.getImageData(0, 0, 16, 16).data; const sum = [0, 0, 0]; all.forEach((value, i) => { if (i % 4 < 3) sum[i % 4] += value / 256; }); return sum; };
            return { corner: zone(0.78, 0.72, 0.2, 0.26), top: zone(0.45, 0.13, 0.4, 0.12), trees: zone(0.6, 0.55, 0.38, 0.4) };
        });
    };
    const light = (color) => color[0] + color[1] + color[2];
    const [dark, black, brown, day] = [await look('dark'), await look('black'), await look('brown'), await look('light')];
    expect(light(black.corner)).toBeLessThan(light(dark.corner) * 0.5); // lejos de las linternas casi no se ve nada
    expect(brown.trees[0]).toBeGreaterThan(brown.trees[2] * 1.3); // polvo: domina el ocre
    expect(day.trees[1]).toBeGreaterThan(day.trees[0]); // de día sigue mandando el verde…
    expect(day.trees[1]).toBeGreaterThan(day.trees[2]);
    expect(day.top[1]).toBeGreaterThan(day.top[2] * 1.1); // …también arriba: son los potreros del pie, sin un cielo celeste aparte
    expect(light(day.trees)).toBeGreaterThan(light(dark.trees) * 2);
    expect(errors).toEqual([]);
});

test('portada: en tarjetas angostas «Ya lo tienes» y «Próximamente» se leen completos y el botón baja de línea', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.goto('/login.html');
    await demoLogin(page);
    await expect(page).toHaveURL(/campus/);
    await page.waitForLoadState('networkidle');
    const layout = () => page.$$eval('.home-course', (cards) => cards.map((card) => {
        const text = card.querySelector('.home-course-price').getBoundingClientRect();
        const button = card.querySelector('.home-course-bottom :is(a, button)').getBoundingClientRect();
        const price = card.querySelector('.home-course-price');
        return {
            state: card.dataset.state,
            text: price.textContent.trim(),
            // El precio con ahorro va en renglones (el de antes, el de hoy, hasta cuándo): ninguno se parte en dos.
            oneLine: price.querySelector('.deal') ? [...price.querySelectorAll('.deal > *')].every((part) => part.getBoundingClientRect().height < 34) : text.height < 30,
            cut: price.scrollWidth > price.clientWidth + 1,
            overlap: !(button.left >= text.right || button.top >= text.bottom),
            below: button.top >= text.bottom - 2
        };
    }));
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto('/');
    await expect(page.locator('.home-course-continue')).toHaveCount(1);
    const narrow = await layout();
    const owned = narrow.find((card) => card.text === '✓ Ya lo tienes');
    const soon = narrow.find((card) => card.state === 'soon');
    for (const card of [owned, soon]) expect(card, card.text).toMatchObject({ oneLine: true, cut: false, overlap: false, below: true });
    await page.waitForLoadState('networkidle');
    await page.setViewportSize({ width: 1280, height: 900 });
    const wide = await layout();
    for (const card of wide) expect(card, card.text).toMatchObject({ oneLine: true, cut: false, overlap: false, below: false });
    expect(errors).toEqual([]);
});

test('portada: «Aprende. Vive. Crece.» muestra fotos de lugares de Costa Rica que se alternan, con el lugar, la autoría y pausa', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.goto('/');
    const slides = page.locator('#experiences-slides img');
    await expect(slides).toHaveCount(6);
    await page.locator('#experiences').scrollIntoViewIfNeeded();
    await expect(page.locator('#experiences-slides img.is-active')).toHaveAttribute('data-file', 'paisaje-manuel-antonio.jpg');
    await expect(page.locator('#experiences-place')).toHaveText(/Manuel Antonio.*Bernard Gagnon/);
    // Todas las fotos existen. Al abrir solo se descargan la que se ve y la que sigue.
    for (const image of await slides.all()) expect((await page.request.get(`/media/${await image.getAttribute('data-file')}`)).status()).toBe(200);
    // Cargaron, y la copia que eligió el navegador alcanza para el tamaño en que se ve.
    for (const index of [0, 1]) await expect.poll(() => slides.nth(index).evaluate(async (node) => {
        if (!node.complete || !node.naturalWidth) return 0;
        const file = await createImageBitmap(await (await fetch(node.currentSrc)).blob());
        return file.width / (node.clientWidth * devicePixelRatio);
    })).toBeGreaterThanOrEqual(1);
    expect(await slides.evaluateAll((nodes) => nodes.filter((node) => node.hasAttribute('src')).length)).toBeLessThan(6);
    // Cambia sola a la siguiente (cada 6 s) y el lugar cambia con ella.
    await expect(page.locator('#experiences-slides img.is-active')).toHaveAttribute('data-file', 'paisaje-arenal.jpg', { timeout: 9000 });
    await expect(page.locator('#experiences-place')).toContainText('Arenal');
    // Con pausa se queda quieta.
    const pause = page.locator('#experiences-pause');
    await pause.click();
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(6500);
    await expect(page.locator('#experiences-slides img.is-active')).toHaveAttribute('data-file', 'paisaje-arenal.jpg');
    expect(errors.filter((error) => !/\.mp4|ERR_ABORTED/.test(error))).toEqual([]);
});

test('portada: con «reducir movimiento» las fotos de Costa Rica no se mueven ni cambian', async ({ browser }) => {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('solara-referral-off', '1'));
    await page.goto('/');
    await page.locator('#experiences').scrollIntoViewIfNeeded();
    await expect(page.locator('#experiences-pause')).toBeHidden();
    await page.waitForTimeout(6500);
    await expect(page.locator('#experiences-slides img.is-active')).toHaveAttribute('data-file', 'paisaje-manuel-antonio.jpg');
    expect(await page.locator('#experiences-slides img.is-active').evaluate((image) => getComputedStyle(image).animationName)).toBe('none');
    await page.close();
});

test('inicio de sesión: el sello conserva su diseño y alterna grabados de lugares de Costa Rica con su nombre y número', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/login.html');
    const stamp = page.locator('.auth-stamp');
    await expect(stamp.locator('.auth-stamp-top')).toHaveText('Solara');
    await expect(stamp.locator('.auth-stamp-foot')).toHaveText(/(Valle Central|Central Valley)\s*Costa Rica\s*01/);
    const images = stamp.locator('.auth-stamp-photos img');
    await expect(images).toHaveCount(7);
    // Todos los grabados existen. Al abrir solo se descargan el que se ve y el que sigue.
    for (const image of await images.all()) expect((await page.request.get(`/media/${await image.getAttribute('data-file')}`)).status()).toBe(200);
    // Las nuevas miden tres veces el ancho del sello: al encogerlas no salen rayas que no están en el dibujo.
    for (const [index, width] of [640, 780].entries()) await expect.poll(() => images.nth(index).evaluate((node) => { node.loading = 'eager'; return node.complete && node.naturalWidth; })).toBe(width);
    expect(await images.evaluateAll((nodes) => nodes.filter((node) => node.hasAttribute('src')).length)).toBeLessThan(7);
    // El marco ocupa lo mismo que la imagen de antes: 304 × 352 el sello en computadora.
    expect(await stamp.evaluate((node) => [node.offsetWidth, node.offsetHeight])).toEqual([304, 352]);
    // Cambia solo por tiempo, al mismo ritmo que la portada (cada 6 s), aunque el puntero esté encima.
    await stamp.hover();
    await expect(stamp.locator('.auth-stamp-foot')).toHaveText(/Manuel Antonio\s*Costa Rica\s*02/, { timeout: 8000 });
    await expect(stamp.locator('.auth-stamp-photos img.is-active')).toHaveAttribute('data-file', 'grabado-manuel-antonio.jpg');
    await expect(stamp.locator('.auth-stamp-no')).toHaveText('03', { timeout: 8000 });
    expect(errors.filter((error) => !error.includes('ERR_ABORTED'))).toEqual([]);
});
