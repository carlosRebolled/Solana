// Lo corregido en la revisión del código: el movimiento se detiene con el ajuste propio del sitio y no solo con el del sistema.
import { expect, test } from '@playwright/test';
import { passExam } from './examen.mjs';

const start = (page, extra = {}) => page.addInitScript((values) => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); }, { 'solara-referral-off': '1', ...extra });

test('portada: «Detener animaciones» también detiene las fotos de Costa Rica, y al quitarlo siguen', async ({ page }) => {
    await start(page);
    await page.clock.install();
    await page.goto('/');
    await page.locator('#experiences').scrollIntoViewIfNeeded();
    const active = page.locator('#experiences-slides img.is-active');
    const pause = page.locator('#experiences-pause');
    await expect(pause).toBeVisible();
    const set = (calm) => page.evaluate(async (value) => { const { saveSettings, readSettings } = await import('/js/a11y.js'); saveSettings({ ...readSettings(), calm: value }); }, calm);
    await set(true);
    await expect(pause).toBeHidden();
    await expect.poll(() => page.locator('#experiences-slides img').nth(1).evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
    await page.clock.runFor(13_000);
    await expect(active).toHaveAttribute('data-file', 'paisaje-manuel-antonio.jpg');
    await set(false);
    await expect(pause).toBeVisible();
    await page.clock.runFor(6_500);
    await expect(active).toHaveAttribute('data-file', 'paisaje-arenal.jpg');
});

test('campus: con «Detener animaciones» la raya del aviso no se mueve, el aviso se cierra solo y el calendario no se desliza', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page, { 'solara-demo-session': '{"account":"demo"}', 'solara-a11y': '{"calm":true}' });
    await page.addInitScript(() => { window.glides = []; const by = window.scrollBy; window.scrollBy = (...args) => { window.glides.push(args[0]?.behavior); return by.apply(window, args); }; });
    await page.goto('/campus.html#calendar');
    await expect(page.locator('#cal-grid')).toBeVisible();
    await page.evaluate(async () => { const { showToast } = await import('/js/toasts.js'); showToast(document.querySelector('.toast-stack'), { tone: 'info', html: 'Aviso de prueba', seconds: 2 }); });
    const toast = page.locator('.toast-stack > *', { hasText: 'Aviso de prueba' });
    await expect(toast).toBeVisible();
    await expect(toast.locator('.toast-time')).toBeHidden();
    await expect(toast).toHaveCount(0, { timeout: 8000 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('#cal-grid [data-cal-day]').nth(15).click();
    await expect.poll(() => page.evaluate(() => window.glides)).toEqual(['auto']);
});

test('panel: si una sección no llega por falta de conexión, lo dice y «Reintentar» la abre', { tag: '@esencial' }, async ({ page }) => {
    await start(page, { 'solara-demo-admin-session': 'admin' });
    await page.goto('/admin.html');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.route('**/admin/controllers/agreements.js', (route) => route.abort());
    await page.evaluate(() => { location.hash = '#/agreements'; });
    await expect(page.locator('#adm-main')).toContainText('No se pudo abrir esta parte del panel');
    await page.unroute('**/admin/controllers/agreements.js');
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText(/Convenios y becas/);
});

test('panel: abrir el resumen no trae los archivos de las demás secciones, y cada una llega al abrirla', async ({ page }) => {
    const asked = [];
    page.on('request', (request) => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/admin/controllers/')) asked.push(pathname.split('/').pop()); });
    await start(page, { 'solara-demo-admin-session': 'admin' });
    await page.goto('/admin.html');
    await expect(page.locator('#adm-nav a[href="#/submissions"] .adm-count')).toBeVisible();
    for (const name of ['courses.js', 'chat.js', 'media.js', 'users.js', 'blog.js']) expect(asked).not.toContain(name);
    await page.locator('#adm-nav a[href="#/people"]').click();
    await expect(page.locator('#adm-main h1')).toHaveText('Personas');
    expect(asked).toContain('users.js');
});

test('sitio: si llega otra copia de las piezas porque se publicó una versión nueva, «Configuración» abre y el favorito se guarda', async ({ page }) => {
    await start(page, { 'solara-demo-session': '{"account":"demo"}' });
    await page.goto('/catalog.html');
    const heart = page.locator('#catalog-results [data-favorite]').first();
    await expect(heart).toBeVisible();
    await expect(page.locator('#settings-panel [data-close]')).toHaveCount(1);
    await page.evaluate(async () => {
        await import('/js/favorites.js?v=nueva');
        const { renderSettings } = await import('/js/settings.js?v=nueva');
        renderSettings((pair) => pair[1]);
    });
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#settings-toggle').click();
    await expect(page.locator('#settings-panel')).toBeVisible();
});

test('campus: compartir un certificado no trae otra vez las piezas del campus, que con una versión nueva atenderían cada clic dos veces', async ({ page }) => {
    await start(page, { 'solara-demo-session': '{"account":"demo"}', 'solara-demo-progress': '["campo:0","campo:1"]' });
    await page.goto('/campus.html#certificates');
    await passExam(page);
    await page.reload();
    const share = page.locator('[data-certificate-share="campo"]');
    await expect(share).toBeVisible();
    // Lo que entrega el sitio justo después de publicar: cada archivo pide los suyos con la versión nueva.
    await page.route('**/js/*.js*', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace(/(from ')(\.\/[^'?]+\.js)'/g, "$1$2?v=nueva'") });
    });
    const again = [];
    page.on('request', (request) => { if (/\/js\/(ui|data|backend)\.js/.test(request.url())) again.push(request.url()); });
    await share.click();
    await expect(page.locator('#certificate-share')).toBeVisible();
    expect(again).toEqual([]);
});

test('si la conexión se corta a mitad de la carga, la página lo dice en el idioma de la persona y deja volver a cargarla', async ({ page }) => {
    await start(page, { 'solara-demo-session': '{"account":"demo"}', 'solara-demo-admin-session': 'admin', 'solara-language': '["en"]' });
    let cut = true;
    await page.route('**/js/{ui,theme}.js', (route) => (cut ? route.abort('internetdisconnected') : route.continue()));
    for (const path of ['/campus.html', '/admin.html', '/course.html?course=campo']) {
        await page.goto(path);
        await expect(page.locator('#load-failed'), path).toContainText('Part of this page didn’t load.');
        await expect(page.locator('#load-failed'), path).toHaveCount(1);
    }
    cut = false;
    await page.getByRole('button', { name: 'Reload page' }).click();
    await expect(page.locator('h1').filter({ visible: true }).first()).toHaveText('Fieldwork fundamentals');
    await expect(page.locator('#load-failed')).toHaveCount(0);

    cut = true;
    await page.addInitScript(() => localStorage.setItem('solara-language', '["es"]'));
    await page.goto('/es/courses/fieldwork-fundamentals.html');
    await expect(page.locator('#load-failed')).toContainText('Una parte de la página no llegó a cargar.');
});

test('una página guardada de la publicación anterior se vuelve a cargar una vez, y no más, cuando recibe el código nuevo', { tag: '@esencial' }, async ({ page }) => {
    let old = 1;
    let loads = 0;
    // «old»: cuántas veces llega todavía la página anterior, que pide sus archivos con «?v=vieja».
    await page.route('**/blog.html', async (route) => {
        loads += 1;
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replaceAll('.js"', `.js?v=${old-- > 0 ? 'vieja' : 'nueva'}"`) });
    });
    await page.route('**/js/theme-init.js*', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace("var version = '';", "var version = 'nueva';") });
    });
    await page.goto('/blog.html');
    await expect(page.locator('script[src$="theme-init.js?v=nueva"]')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    expect(loads).toBe(2);

    // Si la recarga sigue trayendo la anterior, no se repite.
    await page.evaluate(() => sessionStorage.clear());
    [old, loads] = [9, 0];
    await page.goto('/blog.html');
    await expect.poll(() => loads).toBe(2);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(500);
    expect(loads).toBe(2);
});
