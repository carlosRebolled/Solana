// El catálogo, los cursos, el pago, el inicio de sesión y las páginas para leer en el celular (640 px o menos). La portada y el campus están en celular.spec.mjs.
// Lo común (encabezado, menú, pie, ventanas) está en site/css/celular-sitio.css y site/js/celular-sitio.js; lo de cada página, en su hoja.
import { test, expect } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const PAGES = {
    portada: '/index.html', catálogo: '/catalog.html', curso: '/course.html?course=biodiversidad', 'curso generado': '/es/courses/fieldwork-fundamentals.html',
    'pago vacío': '/checkout.html', pago: '/checkout.html?course=campo', 'inicio de sesión': '/login.html', registro: '/login.html#sign-up',
    blog: '/blog.html', artículo: '/article.html?post=cuaderno-de-campo', organizaciones: '/organizations.html', 'verificar certificado': '/certificate.html',
    privacidad: '/privacy.html', condiciones: '/terms.html', 'página 404': '/404.html'
};
const cart = (page) => page.addInitScript(() => { if (localStorage.getItem('solara-demo-cart') === null) localStorage.setItem('solara-demo-cart', JSON.stringify(['campo'])); });
const ready = async (page, path) => { await page.goto(path); await expect(page.locator('#site-footer .d-footer-col').first()).toBeAttached(); await expect(page.locator('main h1:visible').first()).toBeVisible(); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shown = (page, selector) => page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => node.outerHTML.slice(0, 90)));
const keyboard = (page, height) => page.evaluate((covers) => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - covers });
    visualViewport.dispatchEvent(new Event('resize'));
}, height);

test('el diseño del celular llega hasta 640 px: en una tableta y al imprimir no queda nada de él', async ({ page }) => {
    for (const [name, path] of Object.entries(PAGES)) {
        await page.setViewportSize({ width: 641, height: 900 });
        await page.emulateMedia({ media: 'screen' });
        await ready(page, path);
        const sheets = await page.locator('link[rel="stylesheet"][href*="celular-"]').evaluateAll((links) => links.map((link) => link.media));
        expect(sheets, name).toEqual(['screen and (max-width: 640px)', 'screen and (max-width: 640px)']);
        expect(await shown(page, '.solo-celular'), name).toEqual([]);
        await page.setViewportSize({ width: 640, height: 900 });
        expect(await shown(page, '#main .solo-amplio'), name).toEqual([]);
        await page.emulateMedia({ media: 'print' });
        expect(await shown(page, '.solo-celular'), name).toEqual([]);
    }
});

for (const [name, path] of Object.entries(PAGES)) {
    test(`${name}: nada se sale de la pantalla, tampoco en un teléfono angosto con la letra más grande`, async ({ page }) => {
        for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            await ready(page, path);
            expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(0);
        }
        for (const lang of ['es', 'en']) {
            await page.evaluate((code) => { localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })); localStorage.setItem('solara-language', JSON.stringify([code])); }, lang);
            await ready(page, path);
            expect(await overflow(page), `175 %, ${lang}`).toBeLessThanOrEqual(0);
        }
    });
}

test('el menú tiene lo mismo en todas las páginas: abre el buscador, la configuración y la cuenta', { tag: '@esencial' }, async ({ page }) => {
    test.slow(); // abre una por una todas las páginas: con la computadora ocupada pasa de los 30 segundos
    await page.setViewportSize(PHONE);
    for (const [name, path] of Object.entries(PAGES)) {
        await ready(page, path);
        const menu = page.locator('#navigation-toggle');
        const open = async () => { await menu.click(); await expect(menu, name).toHaveAttribute('aria-expanded', 'true'); };
        await open();
        await page.locator('#menu-search').click();
        await expect(page.locator('#search-input'), name).toBeFocused();
        await page.keyboard.press('Escape');
        await open();
        await page.locator('#menu-settings').click();
        await expect(page.locator('#settings-panel'), name).toBeVisible();
        await page.locator('#settings-panel .d-settings-close').click();
        await expect(page.locator('#settings-panel'), name).toBeHidden();
        await open();
        await expect(page.locator('#menu-account'), name).toHaveText('Iniciar sesión');
        await menu.click(); // de /login.html a /login.html#sign-up la página no se recarga: el menú seguiría abierto
    }
    await page.locator('#navigation-toggle').click();
    await page.locator('#menu-account').click();
    await expect(page).toHaveURL(/login/);
});

test('las fotos de los cursos son pequeñas y lo principal se ve sin bajar', async ({ page }) => {
    await page.setViewportSize(PHONE);
    for (const path of [PAGES.catálogo, PAGES.curso, PAGES['pago vacío'], PAGES['inicio de sesión']]) {
        await ready(page, path);
        await page.waitForLoadState('networkidle');
        const tall = await page.locator('#main img').evaluateAll((images) => images.filter((image) => image.checkVisibility() && image.getBoundingClientRect().height > innerHeight / 3).map((image) => image.src));
        expect(tall, path).toEqual([]);
    }
    const seen = async (path, locator) => { await ready(page, path); await expect(locator, path).toBeInViewport({ ratio: 1 }); };
    await seen(PAGES.catálogo, page.locator('#catalog-results h3').first());
    await seen(PAGES['inicio de sesión'], page.locator('#login-form [type="submit"]'));
});

test('al escribir para entrar, el campo y su botón quedan encima del teclado', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await ready(page, PAGES['inicio de sesión']);
    const email = page.locator('#login-form input[type="email"]');
    await email.click();
    await keyboard(page, 340);
    await expect(page.locator('.help-bubble')).toBeHidden();
    const { y, height } = await email.boundingBox();
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + height).toBeLessThanOrEqual(504);
    // Letra de 16 px o más: con menos, el iPhone acerca la página al tocar el campo.
    expect(parseFloat(await email.evaluate((node) => getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
});

test('en el pago, los campos no acercan la página y ningún precio queda escondido', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await cart(page);
    await ready(page, '/checkout.html');
    await page.locator('#summary-toggle').click();
    await page.locator('#discount-open').click();
    const sizes = await page.locator('#main :is(input:not([type="checkbox"], [type="radio"], [type="hidden"]), select, textarea)').evaluateAll((fields) => fields.filter((field) => field.checkVisibility()).map((field) => parseFloat(getComputedStyle(field).fontSize)));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
    await expect(page.locator('#main').getByText(/\$39,00\sUSD/).first()).toBeVisible();
});

test('en el pago, los botones redondos no tapan el total ni el botón de pagar', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await cart(page);
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.addInitScript(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['biodiversidad'])));
    await ready(page, '/checkout.html');
    const help = page.locator('.help-bubble');
    // Lleva cada parte a la franja de abajo, donde flota «Ayuda».
    const under = (part) => page.locator(part).evaluate((node) => scrollBy({ top: node.getBoundingClientRect().bottom - innerHeight + 24, behavior: 'instant' }));
    for (const [part, opacity] of [['.co-total', '0'], ['.co-trust', '1'], ['#demo-approve', '0']]) {
        await under(part);
        await expect(help, part).toHaveCSS('opacity', opacity);
    }
});

test('en el pago, «Siguiente» pasa al correo sin enviar, y al terminar se ve que el lugar está reservado', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.addInitScript(() => { if (localStorage.getItem('solara-demo-cart') === null) localStorage.setItem('solara-demo-cart', JSON.stringify(['biodiversidad'])); });
    await ready(page, '/checkout.html');
    await page.locator('#buyer-change').click();
    await page.locator('#buyer-name').fill('Persona de Prueba');
    await page.locator('#buyer-name').click();
    await keyboard(page, 340);
    await expect(page.locator('html[data-keyboard]')).toBeAttached();
    await page.keyboard.press('Enter');
    await expect(page.locator('#buyer-email')).toBeFocused();
    await expect(page.locator('#buyer-fields'), 'no se guardó a medias').toBeVisible();
    await page.locator('#buyer-email').fill('persona@example.com');
    await page.locator('#buyer-email').blur();
    await keyboard(page, 0);
    await page.locator('#buyer-save').click();
    await expect(page.locator('#buyer-shown')).toHaveText('persona@example.com');
    await page.locator('#demo-approve').click();
    await expect(page.locator('#checkout-title')).toHaveText('Tu lugar está reservado'); // es un Early Bird
    await expect(page.locator('#checkout-title')).toBeInViewport();
});
