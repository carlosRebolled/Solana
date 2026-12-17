// Pruebas funcionales, responsive y de accesibilidad básica del sitio público.
import { test, expect } from '@playwright/test';

const routes = [
    '/', '/catalogo.html', '/catalogo.html?escuela=biodiversidad', '/catalogo.html?ruta=observador-de-campo',
    '/curso.html?curso=campo', '/curso.html?curso=sendero', '/curso.html?curso=no-existe',
    '/pago.html', '/login.html', '/programas.html', '/publico.html', '/blog.html', '/articulo.html?articulo=cuaderno-de-campo'
];

const viewports = [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [768, 1024], [430, 932], [390, 844], [375, 667]];

function trackErrors(page) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    // El navegador cancela (ERR_ABORTED) la descarga de un video al leer solo sus metadatos: no es un error.
    page.on('requestfailed', (request) => {
        const aborted = request.failure()?.errorText === 'net::ERR_ABORTED' && request.url().endsWith('.mp4');
        if (!aborted) errors.push(`${request.url()} ${request.failure()?.errorText}`);
    });
    return errors;
}

for (const route of routes) {
    test(`abre ${route} sin errores y con un solo h1`, async ({ page }) => {
        const errors = trackErrors(page);
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('h1:visible')).toHaveCount(1);
        if (!/blog|articulo/.test(route)) await expect(page.locator('#site-footer .footer-column').first()).toBeVisible();
        const unnamed = await page.$$eval('button, a[href]', (items) => items.filter((item) => item.checkVisibility() && !(item.getAttribute('aria-label') || item.textContent.trim() || item.querySelector('img[alt]:not([alt=""])'))).map((item) => item.outerHTML.slice(0, 80)));
        expect(unnamed, 'botones o enlaces sin nombre accesible').toEqual([]);
        const noAlt = await page.$$eval('img', (images) => images.filter((image) => !image.hasAttribute('alt')).map((image) => image.src));
        expect(noAlt, 'imágenes sin atributo alt').toEqual([]);
        expect(errors).toEqual([]);
    });
}

test.describe('responsive', () => {
    for (const [width, height] of viewports) {
        for (const route of ['/', '/catalogo.html', '/catalogo.html?ruta=observador-de-campo', '/curso.html?curso=campo', '/programas.html', '/publico.html', '/login.html']) {
            test(`${route} sin desbordamiento horizontal a ${width}�${height}`, async ({ page }) => {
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

test('menú móvil: abre, enfoca el primer enlace y se cierra con Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/catalogo.html');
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

test('portada: encabezado del sitio, blog, catálogo de 6 cursos por página con números e historias', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#main-navigation a')).toHaveText(['Cursos', 'Programas', 'Público', 'Blog']);
    await expect(page.locator('#find-lessons')).toBeVisible();
    await expect(page.locator('#account-link')).toHaveText('Iniciar sesión');
    await expect(page.locator('#open-cart')).toBeVisible();
    await expect(page.locator('#language')).toBeVisible();
    // Orden: temario, blog, catálogo, antes y después, historias, precio y preguntas.
    const order = await page.evaluate(() => ['temario', 'blog', 'cursos', 'resultados', 'historias', 'precio', 'preguntas'].map((id) => document.getElementById(id).getBoundingClientRect().top));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await expect(page.locator('#docente')).toHaveCount(0);
    // Historias desde el campo: tarjetas de ejemplo en carrusel.
    await expect(page.locator('#stories-track .testimonial-card')).toHaveCount(4);
    await expect(page.locator('#stories-track .demo-badge').first()).toHaveText('Ejemplo');
    await expect(page.locator('#stories-prev')).toBeDisabled();
    await page.locator('#stories-next').click();
    await expect(page.locator('#stories-prev')).toBeEnabled();
    await expect(page.locator('#catalog-title')).toHaveText('¿Qué quieres aprender?');
    // Solo los tres cursos de ejemplo: caben en una página, sin números.
    await expect(page.locator('#results')).toHaveText('3 cursos · 3 disponibles');
    await expect(page.locator('#course-list .card')).toHaveCount(3);
    await expect(page.locator('#course-pages')).toBeHidden();
    await expect(page.locator('#course-list .card-badge').first()).toHaveText('Disponible');
    await page.fill('#search', 'paisaje');
    await expect(page.locator('#course-list .card')).toHaveCount(1);
    // Blog: los 3 artículos más recientes.
    await expect(page.locator('#home-posts > *')).toHaveCount(3);
});

test('tema: todas las páginas usan el fondo verde bosque del manual de marca', async ({ page }) => {
    for (const route of ['/', '/publico.html', '/programas.html', '/catalogo.html', '/blog.html', '/cursos/campo.html', '/login.html', '/pago.html']) {
        await page.goto(route);
        const colors = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('h1')).color]);
        expect(colors, route).toEqual(['rgb(0, 80, 68)', 'rgb(243, 245, 237)']);
    }
});

test('catálogo: filtros, URL y estado vacío', async ({ page }) => {
    await page.goto('/catalogo.html');
    await page.selectOption('#catalog-school', 'biodiversidad');
    await expect(page).toHaveURL(/escuela=biodiversidad/);
    await expect(page.locator('.course-row')).toHaveCount(1);
    await page.fill('#catalog-search', 'zzzz');
    await expect(page.locator('.empty-state')).toBeVisible();
    await page.locator('.empty-state button').click();
    await expect(page).toHaveURL(/catalogo\.html$/);
    await page.goto('/catalogo.html?ruta=observador-de-campo');
    await expect(page.locator('#catalog-path')).toHaveValue('observador-de-campo');
    await expect(page.locator('.course-row h3')).toHaveText(['Fundamentos de trabajo de campo', 'Observación de biodiversidad', 'Lectura del paisaje']);
});

test('navegación: portada → cursos → curso → vista previa, y el curso lleva al catálogo filtrado', async ({ page }) => {
    await page.goto('/');
    await page.locator('#main-navigation a', { hasText: 'Cursos' }).click();
    await expect(page).toHaveURL(/catalogo\.html/);
    await page.locator('#catalog-results a[href="./cursos/campo.html"]').first().click();
    await expect(page).toHaveURL(/cursos\/campo\.html/);
    const crumbs = await page.$$eval('.breadcrumbs a', (links) => links.map((link) => link.getAttribute('href')));
    expect(crumbs.some((href) => /escuela-|escuelas.html|ruta-|ruta.html/.test(href))).toBe(false);
    expect(crumbs).toContain('./catalogo.html?escuela=campo');
    // Sin pagar, la primera clase también está bloqueada: no se carga el video.
    await page.locator('#preview-play').click();
    await expect(page.locator('#lesson-preview .preview-error')).toContainText('se desbloquea al comprar');
    await expect(page.locator('#lesson-preview video')).toHaveCount(0);
});

test('curso: temario plegable y curso en preparación sin video', async ({ page }) => {
    await page.goto('/curso.html?curso=campo');
    const toggle = page.locator('.module-toggle').first();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Sin comprar, todas las clases están bloqueadas y se puede agregar al carrito.
    await expect(page.locator('#course-status')).toHaveText('Curso disponible');
    await expect(page.locator('.lesson-row[data-locked="true"]')).toHaveCount(2);
    await expect(page.locator('#add-course')).toBeEnabled();
    await expect(page.locator('#preview-caption')).toContainText('se desbloquean al comprar');
});

test('idioma: el cambio a inglés traduce las partes generadas', async ({ page }) => {
    await page.goto('/');
    await page.selectOption('#language', 'en');
    await expect(page.locator('#hero-title')).toHaveText('Turn every outing into real learning');
    await expect(page.locator('#site-footer h3').first()).toHaveText('Learn');
    await expect(page.locator('#catalog-title')).toHaveText('What would you like to learn?');
    await page.selectOption('#language', 'es');
});

test('carrito: lleva a la página de pago con PayPal en vista previa, sin cobrar ni enviar datos', async ({ page }) => {
    const external = [];
    page.on('request', (request) => { if (!request.url().startsWith('http://127.0.0.1')) external.push(request.url()); });
    await page.goto('/curso.html?curso=campo');
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-dialog')).toBeVisible();
    await expect(page.locator('#cart-count')).toHaveText('1');
    await page.locator('#checkout').click();
    await expect(page).toHaveURL(/pago.html/);
    await expect(page.locator('#order-items li')).toHaveCount(1);
    await expect(page.locator('#order-total')).toContainText('39');
    await page.locator('#paypal-button').click();
    await expect(page.locator('#checkout-message')).toContainText('nombre completo');
    await page.fill('#buyer-name', 'Persona de prueba');
    await page.fill('#buyer-email', 'prueba@example.com');
    await page.selectOption('#buyer-country', 'CR');
    await page.locator('#paypal-button').click();
    await expect(page.locator('#checkout-message')).toContainText('condiciones');
    await page.check('#buyer-terms');
    await page.locator('#paypal-button').click();
    await expect(page.locator('#checkout-message')).toContainText('no se realizó ningún cobro');
    expect(external, 'peticiones externas').toEqual([]);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('prueba@example.com');
});

test('pago: con el carrito vacío no se puede pagar', async ({ page }) => {
    await page.goto('/pago.html');
    await expect(page.locator('#order-items .empty')).toBeVisible();
    await expect(page.locator('#paypal-button')).toBeDisabled();
});

test('movimiento reducido: sin animaciones', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const animated = await page.$$eval('.goal-chip', (chips) => chips.filter((chip) => getComputedStyle(chip).animationName !== 'none').length);
    expect(animated).toBe(0);
});


test('menú: cada enlace abre su propia página, sin anclas a la portada', async ({ page }) => {
    for (const route of ['/', '/catalogo.html', '/blog.html']) {
        await page.goto(route);
        const hrefs = await page.$$eval('#main-navigation a, #site-footer a, .footer a', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs.filter((href) => /^(\.\/)?#/.test(href)), route).toEqual([]);
    }
    for (const [link, url, heading] of [['Programas', /programas\.html/, 'Programas y soluciones'], ['Público', /publico\.html/, 'Público'], ['Blog', /blog\.html/, 'Lo último del blog de Solara']]) {
        await page.goto('/');
        await page.locator('#main-navigation a', { hasText: link }).click();
        await expect(page).toHaveURL(url);
        await expect(page.locator('h1')).toHaveText(heading);
    }
});

test('curso: las pestañas abren cada sección en una ventana sin mover la página', async ({ page }) => {
    await page.goto('/curso.html?curso=campo');
    await page.waitForLoadState('networkidle');
    const tab = page.locator('.course-tabs a[href="#temario"]');
    await tab.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await tab.click();
    const dialog = page.locator('#section-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#section-dialog-title')).toHaveText('Temario');
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await dialog.locator('[data-open-lesson="1"]').click();
    await expect(page.locator('#section-dialog-title')).toHaveText('Clases');
    await expect(dialog.locator('#player')).toBeVisible();
    await expect(page.locator('#lessons [data-lesson="1"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#temario #course-syllabus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#lecciones #player')).toHaveCount(1);
    await expect(tab).toBeFocused();
    for (const [id, title] of [['aprendizaje', 'Qué aprenderás'], ['docentes', 'Quién enseña el curso'], ['opiniones', 'Opiniones']]) {
        await page.locator(`.course-tabs a[href="#${id}"]`).click();
        await expect(page.locator('#section-dialog-title')).toHaveText(title);
        await page.locator('#section-dialog-close').click();
        await expect(dialog).toBeHidden();
    }
});

test('acceso: botón arriba a la derecha, cuenta de demostración y cierre de sesión', async ({ page }) => {
    for (const route of ['/', '/catalogo.html', '/blog.html']) {
        await page.goto(route);
        await expect(page.locator('#account-link')).toHaveAttribute('href', './login.html');
    }
    await page.locator('#account-link').click();
    await expect(page).toHaveURL(/login.html/);
    await page.fill('#login-email', 'persona@example.com');
    await page.fill('#login-password', 'contraseña-larga');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page.locator('#login-message')).toContainText('no se guardó ni se envió');
    await expect(page.locator('#login-password')).toHaveValue('');
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('contraseña-larga');
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await expect(page.locator('h1')).toContainText('Cuenta de demostración');
    await page.goto('/catalogo.html');
    await expect(page.locator('#account-link')).toHaveText('Mi campus');
    await expect(page.locator('#account-link')).toHaveAttribute('href', './campus.html');
    await page.goto('/campus.html');
    await page.locator('#campus-logout').click();
    await expect(page).toHaveURL(/login.html/);
    await expect(page.locator('#account-link')).toHaveText('Iniciar sesión');
});

test('pago: código de descuento válido, inválido y quitar', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad'])));
    await page.goto('/pago.html');
    await expect(page.locator('#order-total')).toContainText('78');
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

test('pago: debajo del código aparece el correo para pedir un descuento', async ({ page }) => {
    await page.goto('/pago.html');
    const link = page.locator('#discount-help a');
    await expect(page.locator('#discount-help')).toContainText('¿No tienes un código de descuento?');
    await expect(link).toHaveText('prueba@prueba.com');
    await expect(link).toHaveAttribute('href', /^mailto:prueba@prueba\.com\?subject=/);
});

test('curso: tarjeta de progreso con anillo y temario con casillas que siguen al reproductor', async ({ page }) => {
    // Solo quien compró el curso marca clases (la cuenta de demostración tiene «campo»).
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/curso.html?curso=campo');
    const card = page.locator('#course-progress-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-status', 'new');
    await expect(card.locator('.progress-ring')).toHaveAttribute('aria-label', /^0%/);
    await expect(page.locator('#course-start')).toHaveAttribute('href', '#temario');
    await card.getByRole('link', { name: 'Empezar' }).click();
    const dialog = page.locator('#section-dialog');
    await expect(page.locator('#section-dialog-title')).toHaveText('Clases');
    await expect(page.locator('.course-tabs a[href="#lecciones"]')).toHaveAttribute('aria-current', 'true');
    await dialog.locator('#complete-lesson').click();
    await expect(page.locator('#lessons [data-lesson="0"]')).toHaveAttribute('data-done', 'true');
    await expect(page.locator('#progress-bar')).toHaveAttribute('style', /width: ?50%/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.course-tabs a[aria-current]')).toHaveCount(0);
    await expect(card).toHaveAttribute('data-status', 'active');
    await expect(card.locator('.progress-ring')).toHaveAttribute('aria-label', /^50%/);
    await expect(card.getByRole('link', { name: 'Hoja de progreso' })).toHaveAttribute('href', './campus.html#progreso');
    await expect(page.locator('#course-syllabus .lesson-row[data-done="true"]')).toHaveCount(1);
    await expect(page.locator('#course-syllabus .module-progress')).toContainText('50%');
    await page.goto('/curso.html?curso=gestion-riesgos');
    await expect(page.locator('#course-progress-card')).toBeHidden();
});

test('campus: al iniciar sesión se abre el campus con su propia navegación y espacio de clase', async ({ page }) => {
    await page.goto('/campus.html');
    await expect(page).toHaveURL(/login.html/);
    await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0'])));
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await expect(page.locator('header.top')).toHaveCount(0);
    await expect(page.locator('#campus-nav a[data-view="inicio"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.campus-stats dd').first()).toHaveText('1/4');
    await expect(page.locator('.campus-resume a.btn-primary')).toHaveAttribute('href', './clase.html?curso=campo&clase=2');
    await expect(page.locator('.campus-resume a.btn-primary')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#stat-watched')).toHaveText(/^\d+:\d{2}$/);

    // Espacio de clase dentro del campus: reproductor, completar, siguiente y temario lateral.
    await page.goto('/campus.html#curso/campo/2');
    await expect(page.locator('#view-title')).toHaveText('Tu cuaderno de campo');
    await expect(page.locator('#ws-player')).toHaveAttribute('src', './media/campo-2.mp4');
    await expect(page.locator('.ws-lessons a[aria-current="step"]')).toContainText('Tu cuaderno de campo');
    await expect(page.locator('.ws-actions [data-step="next"]')).toHaveAttribute('aria-disabled', 'true');
    await page.locator('#ws-complete').click();
    await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ws-outline .progress-ring')).toHaveAttribute('aria-label', /^100%/);
    await expect(page.locator('.ws-cert button[data-certificate="campo"]')).toBeVisible();
    await page.locator('.ws-actions [data-step="prev"]').click();
    await expect(page).toHaveURL(/#curso\/campo\/1$/);
    await page.locator('#tab-ws-notas').click();
    await page.fill('#ws-note', 'Llevar lupa');
    await expect(page.locator('[data-note-status="campo"]')).toContainText('guardada');

    // Certificado, notas, filtros y buscador.
    await page.locator('#campus-nav a[data-view="certificados"]').click();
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
    await expect(page.locator('#campus-results a')).toHaveCount(1);
    await page.locator('#campus-results a').click();
    await expect(page).toHaveURL(/#curso\/campo\/2$/);

    // Curso sin acceso y cierre de sesión.
    await page.goto('/campus.html#curso/sendero');
    await expect(page.locator('.campus-empty')).toContainText('no está en tu cuenta');
    await page.locator('#campus-logout').click();
    await expect(page).toHaveURL(/login.html/);
});

test('campus: en móvil la barra lateral se abre como panel y sin desbordamiento', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await expect(page.locator('#campus-side')).not.toBeInViewport();
    await page.locator('#campus-menu').click();
    await expect(page.locator('#campus-side')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('#campus-menu')).toHaveAttribute('aria-expanded', 'false');
    for (const hash of ['#inicio', '#cursos', '#progreso', '#certificados', '#notas', '#perfil', '#curso/biodiversidad/1']) {
        await page.goto('/campus.html' + hash);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    }
});

test('campus: meta semanal, marcas con tiempo, recomendaciones, logros y atajos', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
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
    await page.goto('/campus.html#curso/campo/2');
    await page.locator('#ws-player').evaluate((video) => new Promise((resolve) => (video.readyState ? resolve() : video.addEventListener('loadedmetadata', resolve, { once: true }))));
    await page.locator('#view-title').click();
    await page.keyboard.press('b');
    await expect(page.locator('#mark-text')).toBeFocused();
    await page.fill('#mark-text', 'Libreta con la fecha');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mark-list .mark-item')).toHaveCount(1);
    await expect(page.locator('#tab-ws-notas .tab-count')).toHaveText('1');
    await expect(page.locator('.campus-toast').last()).toContainText('Buena observación');
    // Velocidad guardada y modo enfoque.
    await page.selectOption('#ws-speed', '1.5');
    expect(await page.locator('#ws-player').evaluate((video) => video.playbackRate)).toBe(1.5);
    await page.locator('#ws-focus').click();
    await expect(page.locator('#campus-side')).toBeHidden();
    await page.locator('#ws-focus').click();
    // Atajos: «?» abre la ventana y «M» marca la clase.
    await page.locator('#view-title').click();
    await page.keyboard.press('?');
    await expect(page.locator('#keys-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
    // Mi progreso: racha, mapa, logros e historial.
    await page.locator('#campus-nav a[data-view="progreso"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mi progreso');
    await expect(page.locator('.heatmap .heat[data-level]:not([data-level="0"])')).toHaveCount(1);
    await expect(page.locator('.badge-tile[data-earned="true"]')).not.toHaveCount(0);
    await expect(page.locator('.campus-feed li').first()).toContainText('Completaste');
    await expect(page.locator('#campus-streak')).toContainText('1');
    // Mis notas: la marca aparece, se busca y enlaza al minuto del video.
    await page.locator('#campus-nav a[data-view="notas"]').click();
    await expect(page.locator('[data-note-card="campo"] .mark-item')).toHaveCount(1);
    await page.fill('#notes-q', 'zzz');
    await expect(page.locator('#notes-empty')).toBeVisible();
    await page.fill('#notes-q', 'libreta');
    await expect(page.locator('[data-note-card="campo"]')).toBeVisible();
    await expect(page.locator('[data-note-card="campo"] .mark-time')).toHaveAttribute('href', /^#curso\/campo\/2(\/\d+)?$/);
    // El buscador general también encuentra las marcas.
    await page.fill('#campus-q', 'libreta con');
    await expect(page.locator('#campus-results a')).toContainText('Libreta con la fecha');
});

test('campus: Mi perfil se edita, valida el correo y se refleja en el campus', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await page.locator('#campus-user a[href="#perfil"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mi perfil');
    await expect(page.locator('#campus-nav a[data-view="perfil"]')).toHaveAttribute('aria-current', 'page');
    await page.fill('#profile-name', 'Ana María Solís');
    await expect(page.locator('#profile-preview-name')).toHaveText('Ana María Solís');
    await expect(page.locator('.profile-preview .campus-avatar')).toHaveText('AS');
    await expect(page.locator('#profile-discard')).toBeEnabled();
    await page.fill('#profile-email', 'correo-invalido');
    await page.locator('#profile-save').click();
    await expect(page.locator('#profile-email')).toHaveAttribute('aria-invalid', '');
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
    await expect(page.locator('.campus-toast').last()).toContainText('Perfil guardado');
    await expect(page.locator('#profile-discard')).toBeDisabled();
    await expect(page.locator('#campus-user .campus-avatar')).toHaveAttribute('data-color', 'earth');
    await expect(page.locator('#campus-user .campus-avatar')).toHaveText('AS');
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect(page.locator('#view-title')).toContainText('Ana María Solís');
    await expect(page.locator('#goal-value')).toContainText('5 clases');
    await page.reload();
    await page.goto('/campus.html#perfil');
    await expect(page.locator('#profile-email')).toHaveValue('ana@example.com');
    await expect(page.locator('.interest-chip input:checked')).toHaveCount(1);
});

test('campus: Mi perfil permite subir, recortar y quitar una foto personalizada', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await page.goto('/campus.html#perfil');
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
    await page.goto('/campus.html#perfil');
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

test('portada: cursos que se pagan por separado (sin membresía), temario, prueba social de ejemplo y CTA fijo', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText('Convierte cada salida en aprendizaje real');
    expect((await page.locator('h1').innerText()).split(/\s+/).length).toBeLessThanOrEqual(8);
    await expect(page.locator('#main-navigation a')).toHaveCount(4);
    // En la demostración la cifra va marcada como ejemplo (con servidor, sin alumnos reales no se muestra).
    await expect(page.locator('#hero-proof')).toContainText('alumnos');
    await expect(page.locator('#hero-proof .is-demo')).toHaveText('Dato de ejemplo');
    // No hay paquete ni membresía: se muestra el precio «desde» de un curso y los botones llevan al catálogo.
    await expect(page.locator('[data-price-total]')).toHaveCount(0);
    await expect(page.locator('#hero-cta')).toHaveText(/Elegir un curso\s+desde USD\s39/);
    await expect(page.locator('#hero-cta')).toHaveAttribute('href', '#cursos');
    await expect(page.locator('body')).not.toContainText('117');
    await expect(page.locator('body')).not.toContainText(/pago único|un solo pago/);
    // Temario: tres módulos con duración real; el primero abierto y el botón abre o cierra todos.
    await expect(page.locator('#curriculum details')).toHaveCount(3);
    await expect(page.locator('#curriculum details').first()).toHaveAttribute('open', '');
    await expect(page.locator('#curriculum .sales-module-time').first()).toHaveText(/^\d+:\d{2}$/);
    await page.locator('#curriculum-toggle').click();
    await expect(page.locator('#curriculum details[open]')).toHaveCount(3);
    await expect(page.locator('#curriculum-toggle')).toHaveText('Cerrar todos');
    // Garantía y preguntas.
    await expect(page.locator('#guarantee')).toContainText('Garantía de 14 días');
    // Dos cuadros: para estudiantes (cada curso por separado) y para consejeros (contacto).
    await expect(page.locator('#precio .offer-box')).toHaveCount(2);
    await expect(page.locator('#precio .offer-box').first()).toContainText('Cada curso se paga por separado');
    await expect(page.locator('#precio .offer-box').first()).toContainText(/desde USD\s39\s+por curso/);
    await expect(page.locator('#choose-course')).toHaveAttribute('href', '#cursos');
    await expect(page.locator('#offer-counselors')).toHaveText('Para consejeros y personas que recomiendan');
    await expect(page.locator('#precio .offer-box').nth(1).locator('a[href="#escribenos"]')).toHaveText('Contactar');
    await page.locator('#faq summary', { hasText: '¿Y si no es lo que esperaba?' }).click();
    await expect(page.locator('#faq-guarantee')).toContainText('14 días');
    await expect(page.locator('#faq details[open]')).toHaveCount(1);
    await expect(page.locator('.faq-facts li')).toHaveCount(3);
    await expect(page.locator('.faq-help a[href="#escribenos"]')).toBeVisible();
    await page.locator('#faq-open-help').click();
    await expect(page.locator('.help-bubble')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    // CTA fijo: aparece al pasar el hero y se esconde en el precio.
    await expect(page.locator('#sales-sticky')).toHaveAttribute('data-visible', 'false');
    await page.locator('#resultados').scrollIntoViewIfNeeded();
    await expect(page.locator('#sales-sticky')).toHaveAttribute('data-visible', 'true');
    await page.locator('#precio').scrollIntoViewIfNeeded();
    await expect(page.locator('#sales-sticky')).toHaveAttribute('data-visible', 'false');
    // Arriba va el video de presentación («¿Qué es Solara?»), que todavía no existe: dice «próximamente».
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page.locator('#video-open')).toBeDisabled();
    await expect(page.locator('#video-open .sales-video-caption')).toContainText('¿Qué es Solara?');
    await expect(page.locator('#video-open .sales-video-caption')).toContainText('próximamente');
    await expect(page.locator('#video-player')).not.toHaveAttribute('src', /mp4/);
    const unnamed = await page.$$eval('button, a[href]', (items) => items.filter((item) => item.checkVisibility() && !(item.getAttribute('aria-label') || item.textContent.trim())).map((item) => item.outerHTML.slice(0, 80)));
    expect(unnamed).toEqual([]);
    // «Elegir un curso» lleva al catálogo y no mete nada al carrito.
    await page.locator('#choose-course').click();
    await expect(page).toHaveURL(/#cursos$/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart') ?? '[]'))).toEqual([]);
    expect(errors).toEqual([]);
});

test('portada: en móvil el antes y después usa pestañas y no hay desbordamiento', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    await expect(page.locator('#panel-after')).toBeVisible();
    await expect(page.locator('#panel-before')).toBeHidden();
    await page.locator('#tab-before').click();
    await expect(page.locator('#panel-before')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-after')).toBeFocused();
    await expect(page.locator('#panel-after')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.selectOption('#language', 'en');
    await expect(page.locator('h1')).toHaveText('Turn every outing into real learning');
    await expect(page.locator('#hero-proof')).toContainText('students');
});

test('ayuda: abre directo «Escríbenos» con pregunta, comentario, queja o ayuda, y aviso de demostración', async ({ page }) => {
    await page.goto('/publico.html');
    await page.locator('.help-bubble').click();
    await expect(page.locator('#solara-help-title')).toHaveText('Escríbenos');
    await expect(page.locator('.help-questions, .help-tabs')).toHaveCount(0);
    const header = await page.locator('.help-header').evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node.querySelector('h2')).color]);
    expect(header).toEqual(['rgb(38, 51, 47)', 'rgb(243, 245, 237)']);
    const form = page.locator('#help-pane-write form');
    await expect(form.locator('.feedback-kind')).toHaveText(['Tengo una pregunta', 'Quiero dejar un comentario', 'Quiero presentar una queja', 'Necesito ayuda']);
    await expect(form.locator('.feedback-reference')).toBeHidden();
    await form.locator('.feedback-kind', { hasText: 'queja' }).click();
    await expect(form.locator('.feedback-submit')).toHaveText('Enviar queja');
    await expect(form.locator('.feedback-reference')).toBeVisible();
    await form.locator('.feedback-submit').click();
    await expect(form.locator('[name="message"]')).toHaveAttribute('aria-invalid', '');
    await expect(form.locator('[name="message"]')).toBeFocused();
    await form.locator('[name="message"]').fill('El video de la segunda clase no carga en mi celular.');
    await form.locator('[name="email"]').fill('correo-mal');
    await form.locator('.feedback-submit').click();
    await expect(form.locator('#help-email-error')).toContainText('Revisa el correo');
    await form.locator('[name="email"]').fill('persona@example.com');
    await form.locator('[name="reference"]').fill('DEMO-0001');
    await form.locator('.feedback-submit').click();
    await expect(form.locator('.feedback-status')).toContainText('todavía no se envió a Solara');
    await expect(form.locator('[name="message"]')).toHaveValue('');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-feedback')));
    expect(saved.at(-1)).toMatchObject({ kind: 'queja', reference: 'DEMO-0001', email: 'persona@example.com', page: 'publico.html' });
});

test('portada: bloque «Escríbenos» debajo de las preguntas, también sin correo', async ({ page }) => {
    await page.goto('/#escribenos');
    const form = page.locator('#home-feedback form');
    await form.locator('.feedback-kind', { hasText: 'comentario' }).click();
    await expect(form.locator('.feedback-submit')).toHaveText('Enviar comentario');
    await form.locator('[name="message"]').fill('Me gustó mucho el antes y después del cuaderno.');
    await expect(form.locator('.feedback-count')).toHaveText('47/1000');
    await form.locator('[name="anonymous"]').check();
    await expect(form.locator('[name="email"]')).toBeDisabled();
    await form.locator('.feedback-submit').click();
    await expect(form.locator('.feedback-status')).toContainText('Es una demostración');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-feedback')));
    expect(saved.at(-1)).toMatchObject({ kind: 'comentario', email: null });
});

test('menú y pie: sin Escuelas, Precios ni Contacto arriba, y datos de contacto en el pie de todas las páginas', async ({ page }) => {
    for (const route of ['/', '/catalogo.html', '/publico.html', '/cursos/campo.html', '/blog.html', '/articulo.html?post=cuaderno-de-campo']) {
        await page.goto(route);
        const hrefs = await page.$$eval('#main-navigation a', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs, route).toEqual(['./catalogo.html', './programas.html', './publico.html', './blog.html']);
        const contact = page.locator('.footer-contact');
        await expect(contact, route).toHaveCount(1);
        await expect(contact.locator('dt'), route).toHaveText(['Correo', 'Teléfono', 'WhatsApp', 'Ubicación']);
        await expect(contact.locator('dd').last()).toHaveText('Costa Rica');
    }
    await page.locator('.footer-contact [data-open-help]').click();
    await expect(page.locator('.help-panel')).toBeVisible();
});

test('clase: «Empezar» abre el reproductor en una pestaña nueva con controles, marcas, ajustes y fin de clase', async ({ page, context }) => {
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/campus.html#cursos');
    const card = page.locator('#campus-course-grid .campus-card[data-title="Observación de biodiversidad"]');
    const [tab] = await Promise.all([context.waitForEvent('page'), card.locator('h3 a').click()]);
    await tab.waitForLoadState();
    await expect(tab).toHaveURL(/clase\.html\?curso=biodiversidad&clase=1$/);
    await expect(tab.locator('#lesson-title')).toHaveText('Mirar a distintas escalas');
    await expect(tab.locator('#video')).toHaveAttribute('src', './media/biodiversidad-1.mp4');
    await expect(tab.locator('#outline a')).toHaveCount(2);
    await expect(tab.locator('#outline a[aria-current="step"]')).toContainText('Mirar a distintas escalas');
    await tab.locator('#video').evaluate((video) => new Promise((resolve) => (video.readyState ? resolve() : video.addEventListener('loadedmetadata', resolve, { once: true }))));
    await expect(tab.locator('#time-total')).toHaveText(/^\d+:\d{2}$/);
    // Controles: silenciar, ajustes de velocidad y modo cine.
    await tab.locator('#btn-mute').click();
    expect(await tab.locator('#video').evaluate((video) => video.muted)).toBe(true);
    await tab.locator('#btn-settings').click();
    await expect(tab.locator('#settings')).toBeVisible();
    await tab.locator('#settings [data-speed="1.5"]').click();
    expect(await tab.locator('#video').evaluate((video) => video.playbackRate)).toBe(1.5);
    await tab.keyboard.press('Escape');
    await expect(tab.locator('#settings')).toBeHidden();
    await tab.locator('#btn-theater').click();
    await expect(tab.locator('body')).toHaveClass(/is-theater/);
    await tab.locator('#btn-theater').click();
    // Marca con tiempo (tecla B) y su punto en la barra.
    await tab.locator('#video-stage').focus();
    await tab.keyboard.press('b');
    await expect(tab.locator('#mark-text')).toBeFocused();
    await tab.locator('#mark-text').fill('Comparar el suelo con el dosel');
    await tab.keyboard.press('Enter');
    await expect(tab.locator('#mark-list li')).toHaveCount(1);
    await expect(tab.locator('#notes-count')).toHaveText('1');
    await expect(tab.locator('#mark-dots span')).toHaveCount(1);
    // Al terminar el video: clase completada y la siguiente lista (con cuenta regresiva que se puede cancelar).
    await tab.locator('#video').evaluate((video) => { video.currentTime = Math.max(video.duration - 0.2, 0); return video.play(); });
    await expect(tab.locator('#ended')).toBeVisible({ timeout: 10000 });
    await expect(tab.locator('#ended')).toContainText('Clase completada');
    await expect(tab.locator('#ended a.pl-action')).toHaveAttribute('href', './clase.html?curso=biodiversidad&clase=2');
    await tab.locator('#ended [data-cancel]').click();
    await expect(tab.locator('#lesson-complete')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab.locator('#outline a[data-done="true"]')).toHaveCount(1);
    // Al volver, «Reanudar» ofrece seguir desde el minuto guardado en otra clase.
    await tab.goto('/clase.html?curso=biodiversidad&clase=2');
    await tab.locator('#video').evaluate((video) => new Promise((resolve) => (video.readyState ? resolve() : video.addEventListener('loadedmetadata', resolve, { once: true }))));
    await tab.locator('#video').evaluate((video) => { video.muted = true; video.currentTime = 5; return video.play().then(() => video.pause()); });
    await tab.reload();
    await expect(tab.locator('.pl-resume')).toContainText('Reanudar');
    await tab.goto('/clase.html?curso=sendero&clase=1');
    await expect(tab.locator('#center')).toContainText('Esta clase está bloqueada');
    await expect(tab.locator('#video')).not.toHaveAttribute('src', /mp4/);
});

test('clase: en móvil el reproductor no desborda y los controles principales se ven', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/clase.html?curso=campo&clase=1');
    await expect(page.locator('#btn-play')).toBeVisible();
    await expect(page.locator('#btn-full')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('campus: catálogo y pagos dentro del campus, sin enlaces que regresen al sitio público', async ({ page, context }) => {
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    // El menú lateral está organizado por secciones y ningún enlace sale del campus.
    await expect(page.locator('.campus-nav-label')).toHaveText(['Aprendizaje', 'Recursos', 'Cuenta']);
    const external = await page.$$eval('#campus-side a, #campus-main a', (links) => links.map((link) => link.getAttribute('href')).filter((href) => href && !href.startsWith('#') && !href.startsWith('./clase.html')));
    expect(external).toEqual([]);
    await expect(page.locator('#campus-crumbs')).toContainText('Inicio');
    // Catálogo académico con filtros.
    await page.locator('#campus-nav a[data-view="catalogo"]').click();
    await expect(page.locator('#view-title')).toHaveText('Catálogo académico');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(3);
    await page.locator('#cat-available').check();
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(3);
    await page.locator('#cat-available').uncheck();
    await page.fill('#cat-q', 'paisaje');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(1);
    await page.locator('#cat-grid .cat-card h3 a').click();
    await expect(page).toHaveURL(/#catalogo\/sendero$/);
    await expect(page.locator('.cat-syllabus li')).toHaveCount(2);
    await expect(page.locator('.cat-actions')).toContainText('39');
    // Un curso propio lleva al reproductor en otra pestaña.
    await page.goto('/campus.html#catalogo/campo');
    await expect(page.locator('.cat-actions a[target="_blank"]')).toHaveAttribute('href', './clase.html?curso=campo&clase=1');
    // Pagos y facturación con recibo.
    await page.locator('#campus-nav a[data-view="pagos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Pagos y facturación');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(2);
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

test('acceso por pago: las clases están bloqueadas hasta pagar y se desbloquean con el pago de demostración', async ({ page, context }) => {
    // Sin sesión, en la ficha pública todas las clases están bloqueadas (también la primera).
    await page.goto('/cursos/sendero.html');
    await expect(page.locator('#course-syllabus .lesson-row[data-locked="true"]')).toHaveCount(2);
    for (const lesson of ['1', '0']) {
        await page.locator(`#lessons [data-lesson="${lesson}"]`).click();
        await expect(page.locator('#lesson-lock')).toBeVisible();
        await expect(page.locator('#lesson-lock')).toContainText('Clase bloqueada');
        await expect(page.locator('#player')).not.toHaveAttribute('src', /mp4/);
        await expect(page.locator('#complete-lesson')).toBeHidden();
    }
    // Con la cuenta de demostración, «Lectura del paisaje» todavía no está pagado.
    await page.goto('/login.html');
    await page.locator('#demo-login').click();
    await expect(page).toHaveURL(/campus.html/);
    await page.goto('/clase.html?curso=sendero&clase=2');
    await expect(page.locator('#center')).toContainText('Esta clase está bloqueada');
    await expect(page.locator('#center')).not.toContainText('gratis');
    await expect(page.locator('#lesson-complete')).toBeHidden();
    await expect(page.locator('#outline a[data-locked="true"]')).toHaveCount(2);
    await expect(page.locator('#video')).not.toHaveAttribute('src', /mp4/);
    // Pagar: el botón lleva al pago con el curso en el carrito.
    await page.locator('#unlock-pay').click();
    await expect(page).toHaveURL(/pago\.html/);
    await expect(page.locator('#order-items')).toContainText('Lectura del paisaje');
    await page.fill('#buyer-name', 'Persona de prueba');
    await page.fill('#buyer-email', 'persona@example.com');
    await page.selectOption('#buyer-country', { index: 1 });
    await page.locator('#buyer-terms').check();
    await page.locator('#paypal-button').click();
    await expect(page.locator('#demo-approval')).toBeVisible();
    await page.locator('#demo-approve').click();
    await expect(page.locator('#demo-approval')).toContainText('Se desbloquearon');
    await expect(page.locator('#demo-approval')).toContainText('Lectura del paisaje');
    const orders = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-orders')));
    expect(orders).toEqual([expect.objectContaining({ course: 'sendero', amount: 39, status: 'paid' })]);
    // Ya desbloqueado: la clase 2 se reproduce y el curso aparece en el campus y en los pagos.
    await page.locator('#demo-approval a', { hasText: 'Empezar a ver' }).click();
    await expect(page).toHaveURL(/clase\.html\?curso=sendero&clase=1/);
    await page.goto('/clase.html?curso=sendero&clase=2');
    await expect(page.locator('#video')).toHaveAttribute('src', './media/sendero-2.mp4');
    await expect(page.locator('#outline a[data-locked="true"]')).toHaveCount(0);
    await page.goto('/campus.html#cursos');
    await expect(page.locator('#campus-course-grid .campus-card')).toHaveCount(3);
    await page.goto('/campus.html#pagos');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(3);
    await expect(page.locator('.pay-table tbody')).toContainText('Lectura del paisaje');
    await page.goto('/cursos/sendero.html');
    await expect(page.locator('#add-course')).toHaveText('✓ Ya es tuyo');
});

test('limpieza: las páginas de escuelas, rutas, precios, contacto, nosotros y mi cuenta ya no existen ni se enlazan', async ({ page }) => {
    for (const route of ['/escuelas.html', '/ruta.html', '/precios.html', '/contacto.html', '/nosotros.html', '/mi-cuenta.html', '/escuela-campo.html', '/ruta-observador-de-campo.html']) {
        const response = await page.request.get(route);
        expect(response.status(), route).toBe(404);
    }
    for (const route of ['/', '/catalogo.html', '/cursos/campo.html', '/programas.html', '/publico.html', '/blog.html', '/articulo.html?post=cuaderno-de-campo']) {
        await page.goto(route);
        const hrefs = await page.$$eval('a[href]', (links) => links.map((link) => link.getAttribute('href')));
        expect(hrefs.filter((href) => /^\.\/(escuelas?|ruta|precios|contacto|nosotros|mi-cuenta|school|path)([-.][a-z0-9-]+)?\.html/.test(href)), route).toEqual([]);
    }
});

test('carrito: se pueden quitar cursos en la página de pago y en la ventana del carrito', async ({ page }) => {
    await page.goto('/catalogo.html');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad', 'sendero'])));
    await page.goto('/pago.html');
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
    await expect(page.locator('#paypal-button')).toBeDisabled();
    // Vaciar todo de una vez.
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo', 'biodiversidad'])));
    await page.reload();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#order-clear').click();
    await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío');
    await expect(page.locator('#cart-count')).toHaveText('0');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-cart')))).toEqual([]);
});

test('entorno de demostración (GitHub Pages): aviso visible y cuentas de demostración', async ({ page }) => {
    for (const route of ['/', '/catalogo.html', '/login.html', '/blog.html', '/campus.html']) {
        await page.goto(route);
        await expect(page.locator('.env-banner.is-demo'), route).toContainText('Versión de demostración');
    }
    await page.goto('/login.html');
    await expect(page.locator('#demo-login')).toBeVisible();
    await expect(page.locator('#demo-staff a')).toHaveText([/Administrador.*admin@demo\.solara/, /Colaborador.*colaborador@demo\.solara/]);
    await page.goto('/admin.html');
    await expect(page.locator('#adm-demo-login')).toBeVisible();
    await expect(page.locator('#adm-login')).toHaveCount(0);
});

test('panel de demostración: el administrador cambia datos (solo en el navegador) y el colaborador ve menos', async ({ page }) => {
    const apiCalls = [];
    page.on('request', (request) => { if (request.url().includes('/api/')) apiCalls.push(request.url()); });
    await page.goto('/login.html');
    await page.locator('#demo-staff a', { hasText: 'Administrador' }).click();
    await expect(page.locator('#adm-who')).toContainText('Administrador');
    await expect(page.locator('#adm-nav a')).toHaveCount(11);
    await expect(page.locator('#adm-nav a', { hasText: 'Blog' })).toBeVisible();
    await page.goto('/admin.html#/cupones');
    await page.locator('#new-coupon').click();
    await page.locator('#adm-dialog [name="code"]').fill('prueba15');
    await page.locator('#adm-dialog [name="value"]').fill('15');
    await page.locator('#adm-dialog [type="submit"]').click();
    await expect(page.locator('[data-code="PRUEBA15"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-code="PRUEBA15"]')).toBeVisible();
    await page.locator('#adm-logout').click();
    await page.locator('[data-demo-role="editor"]').click();
    await expect(page.locator('#adm-nav a')).toHaveText([/Resumen/, /Cursos/, /Escuelas/, /Imágenes/, /Blog/, /Mensajes/]);
    await page.goto('/admin.html#/personas');
    await expect(page).toHaveURL(/#\/panel$/);
    expect(apiCalls, 'la demostración no llama al servidor').toEqual([]);
});

test('modos oscuro, negro, café y claro: menú para escoger en todas las páginas, se recuerda y no parpadea al cargar', async ({ page }) => {
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const choose = async (name) => {
        await page.locator('#theme-toggle').click();
        await expect(page.getByRole('menu', { name: 'Modo de color' })).toBeVisible();
        await page.getByRole('menuitemradio', { name }).click();
        await expect(page.getByRole('menu', { name: 'Modo de color' })).toBeHidden();
    };
    await page.goto('/catalogo.html');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Modo de color: Oscuro');
    const dark = await background();
    // El menú marca el modo actual y se cierra con Escape sin cambiar nada.
    await page.locator('#theme-toggle').click();
    await expect(page.getByRole('menuitemradio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('menuitemradio', { name: 'Oscuro' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitemradio', { name: 'Negro' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#theme-menu')).toBeHidden();
    await expect(page.locator('#theme-toggle')).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await choose('Negro');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'black');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Modo de color: Negro');
    expect(await background()).toBe('rgb(26, 26, 26)');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.site-header, .top')).backgroundColor)).toBe('rgb(26, 26, 26)');
    // El modo negro se recuerda al recargar.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'black');
    await choose('Café');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'brown');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Modo de color: Café');
    expect(await background()).toBe('rgb(42, 33, 33)');
    await choose('Claro');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-label', 'Modo de color: Claro');
    expect(await background()).not.toBe(dark);
    // A la derecha de todo, justo después del carrito.
    expect(await page.evaluate(() => document.getElementById('open-cart').nextElementSibling?.id)).toBe('theme-toggle');
    // Se recuerda en las demás páginas (en el panel, el botón está en la barra lateral después de entrar).
    for (const route of ['/', '/login.html', '/campus.html', '/clase.html?curso=campo&clase=1', '/admin.html']) {
        await page.goto(route);
        await expect(page.locator('html'), route).toHaveAttribute('data-theme', 'light');
        if (route !== '/admin.html') await expect(page.locator('#theme-toggle'), route).toBeVisible();
    }
    // Para que no parpadee, cada página aplica el modo con theme-init.js antes de cargar sus estilos.
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const file of readdirSync('site').filter((name) => name.endsWith('.html'))) {
        const html = readFileSync(`site/${file}`, 'utf8');
        const script = html.indexOf('theme-init.js');
        expect(script, file).toBeGreaterThan(-1);
        expect(script, file).toBeLessThan(html.indexOf('rel="stylesheet"'));
    }
    await page.goto('/blog.html');
    await choose('Oscuro');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('accesibilidad: botón junto al modo, ventana con ajustes que se aplican al instante y se recuerdan', async ({ page }) => {
    // Solo errores de JavaScript: al recargar seguido, el navegador cancela descargas de imágenes.
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/catalogo.html');
    const html = page.locator('html');
    // Va justo después del botón de modo claro/oscuro.
    expect(await page.evaluate(() => document.getElementById('theme-toggle').nextElementSibling?.id)).toBe('a11y-toggle');
    await page.locator('#a11y-toggle').click();
    const dialog = page.getByRole('dialog', { name: 'Accesibilidad' });
    await expect(dialog).toBeVisible();
    // Cada ajuste cambia <html> en el momento.
    await dialog.getByRole('radio', { name: 'Muy grande' }).check();
    await expect(html).toHaveAttribute('data-a11y-text', 'xlarge');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('22px');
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
    await expect(page.locator('#a11y-toggle')).toBeFocused();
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
    await page.locator('#language').selectOption('en');
    await page.locator('#a11y-toggle').click();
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
    await expect(page.locator('#a11y-toggle')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('solara-a11y', '{"text":"enorme","colors":"contrast","otra":true}'));
    await page.reload();
    await expect(html).toHaveAttribute('data-a11y-colors', 'contrast');
    // theme-init.js no conoce la lista de ajustes; a11y.js quita los valores que no existen.
    await expect(html).not.toHaveAttribute('data-a11y-text');
    await expect(html).not.toHaveAttribute('data-a11y-otra');
    expect(errors).toEqual([]);
});

test('portada: la banda final sigue el modo de color (no queda verde en negro ni en café) y no promete clases gratis', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sales-final .sales-btn.is-primary')).toHaveAttribute('href', '#cursos');
    await expect(page.locator('.sales-final .sales-btn.is-ghost')).toHaveText('Escríbenos');
    for (const [name, color] of [['Negro', 'rgb(0, 80, 68)'], ['Café', 'rgb(0, 80, 68)']]) {
        await page.locator('#theme-toggle').click();
        await page.getByRole('menuitemradio', { name }).click();
        const band = await page.locator('.sales-final').evaluate((element) => getComputedStyle(element).backgroundColor);
        expect(band, name).not.toBe(color);
    }
    expect(await page.locator('.sales-final').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(59, 47, 47)');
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
            for (const [r, g, b, a] of toRgb(`${style.backgroundColor} ${style.borderTopColor} ${style.color}`)) {
                if (a > 0.3 && g > r + 30 && g > b + 5 && g < 200) found.push(`${element.tagName}.${element.className}`);
            }
        }
        return [...new Set(found)];
    });
    await page.goto('/');
    for (const theme of ['Negro', 'Café']) {
        await page.goto('/');
        await page.locator('#theme-toggle').click();
        await page.getByRole('menuitemradio', { name: theme }).click();
        for (const route of ['/', '/catalogo.html', '/cursos/campo.html', '/blog.html', '/pago.html', '/login.html', '/clase.html?curso=campo&clase=1']) {
            await page.goto(route);
            expect(await greenish(), `${theme} ${route}`).toEqual([]);
        }
    }
});
