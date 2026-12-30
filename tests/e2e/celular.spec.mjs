// La portada y el campus en el celular (640 px o menos): su propio diseño, como el de una aplicación. De 641 px en adelante no cambia nada.
// Los estilos están en site/css/celular-*.css; la barra de arriba, el menú y la de abajo, en site/js/campus-celular.js.
import { test, expect } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const SECTIONS = ['inicio', 'notificaciones', 'cursos', 'tareas', 'tarea/demo-w1', 'tarea/demo-w2', 'calendario', 'progreso', 'pasaporte', 'historial', 'certificados',
    'catalogo', 'catalogo/campo', 'materiales', 'favoritos', 'notas', 'salidas', 'chat', 'perfil', 'creditos', 'pagos', 'curso/campo/1'];

async function demo(page, hash = '', values = {}) {
    await page.addInitScript((entries) => { for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value); },
        { 'solara-demo-session': JSON.stringify({ account: 'demo' }), 'solara-demo-progress': JSON.stringify(['campo:0']), ...values });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeAttached();
}
const goTo = async (page, section) => { await page.goto(`/campus.html#${section}`); await expect(page.locator('#view-title')).toBeAttached(); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const still = (locator) => locator.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).filter((motion) => motion.effect?.getTiming().iterations !== Infinity).map((motion) => motion.finished)));
const shown = (page, selector) => page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => node.outerHTML.slice(0, 90)));

test('el diseño del celular llega hasta 640 px: en una tableta, en la computadora y al imprimir no queda nada de él', async ({ page }) => {
    await page.setViewportSize({ width: 641, height: 900 });
    await demo(page, '#home');
    const sheets = await page.locator('link[rel="stylesheet"][href*="celular-"]').evaluateAll((links) => links.map((link) => link.media));
    expect(sheets.length).toBeGreaterThan(0);
    expect(new Set(sheets)).toEqual(new Set(['screen and (max-width: 640px)']));
    for (const section of SECTIONS) {
        await goTo(page, section);
        expect(await shown(page, '.solo-celular'), section).toEqual([]);
    }
    await page.setViewportSize({ width: 640, height: 900 });
    await goTo(page, 'inicio');
    expect(await shown(page, '.solo-amplio')).toEqual([]);
    await page.emulateMedia({ media: 'print' });
    expect(await shown(page, '.solo-celular')).toEqual([]);
});

test('cada sección se abre desde el menú, que se cierra solo', { tag: '@esencial' }, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#home');
    const menu = page.locator('#campus-more');
    const side = page.locator('#campus-side');
    // «Mi organización» solo se ve si la cuenta está en un equipo (organizacion.spec.mjs).
    const names = await page.locator('#campus-nav a:not([hidden])').evaluateAll((links) => links.map((link) => link.dataset.view));
    expect(names).toEqual(['inicio', 'cursos', 'tareas', 'calendario', 'progreso', 'catalogo', 'materiales', 'notas', 'salidas', 'chat', 'perfil', 'pagos']);
    for (const name of names) {
        await menu.click();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
        await page.locator(`#campus-nav a[data-view="${name}"]`).click();
        await expect(page.locator('#campus-main')).toHaveAttribute('data-view', name);
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await expect(side).toBeHidden();
    }
    // En la sección en la que ya se está, el menú también se cierra.
    await menu.click();
    await page.locator(`#campus-nav a[data-view="${names.at(-1)}"]`).click();
    await expect(side).toBeHidden();
});

test('la barra de arriba: el título aparece al bajar, y dentro de una sección hay un enlace para volver', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#progress');
    const [bar, title, home, back] = ['.campus-top', '#campus-top-title', '.campus-top-home', '#campus-back'].map((selector) => page.locator(selector));
    await expect(home).toBeVisible();
    await expect(back).toBeHidden();
    await expect(title).toHaveText('Mi progreso');
    await expect(bar).not.toHaveAttribute('data-titled');
    await page.evaluate(() => scrollTo(0, 500));
    await expect(bar).toHaveAttribute('data-titled');
    await page.evaluate(() => scrollTo(0, 0));
    await expect(bar).not.toHaveAttribute('data-titled');
    // La ficha de un curso está dentro del catálogo, y una tarea abierta, dentro de «Tareas».
    for (const [section, parent, name] of [['catalogo/campo', '#catalog', 'Volver a Catálogo académico'], ['tarea/demo-w1', '#assignments', 'Volver a Tareas']]) {
        await goTo(page, section);
        await expect(back).toHaveAccessibleName(name);
        await expect(home).toBeHidden();
        await back.click();
        await expect(page).toHaveURL(new RegExp(`${parent}$`));
        await expect(back).toBeHidden();
    }
});

test('el buscador ocupa la pantalla, dice a dónde ir antes de escribir y encuentra secciones', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#home');
    const open = page.locator('.campus-top [data-open-search]');
    await open.click();
    const dialog = page.locator('#campus-search-dialog');
    await expect(dialog).toBeVisible();
    await still(dialog);
    const area = await dialog.boundingBox();
    expect([area.x, area.width, area.height]).toEqual([0, PHONE.width, PHONE.height]);
    await expect(page.locator('#campus-q')).toBeFocused();
    await expect(page.locator('#campus-results a').first()).toBeVisible();
    await page.locator('#campus-q').fill('certif');
    await expect(page.locator('#campus-results a[href="#certificates"]')).toBeVisible();
    await page.locator('#campus-search-close').click();
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
    await expect(page.locator('.campus-top #campus-search')).toHaveCount(1); // el buscador vuelve a su lugar para la computadora
});

test('las ventanas suben desde abajo, a todo el ancho, y se cierran con Escape o tocando afuera', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#notifications');
    for (const [section, opener, name] of [['notificaciones', '[data-popups]', '#popups-dialog'], ['pagos', '[data-receipt]', '#certificate-dialog'], ['pasaporte', '.ps-open', '#stamp-dialog']]) {
        await goTo(page, section);
        const dialog = page.locator(name);
        for (const close of [() => page.keyboard.press('Escape'), () => page.mouse.click(PHONE.width / 2, 8)]) {
            await page.locator(opener).first().click();
            await expect(dialog).toBeVisible();
            await still(dialog);
            const area = await dialog.boundingBox();
            expect([area.x, area.width, Math.round(area.y + area.height)], section).toEqual([0, PHONE.width, PHONE.height]);
            await close();
            await expect(dialog, section).toBeHidden();
        }
    }
});

test('lo que se toca en las barras y en el menú mide 44 px o más, también en 320 px', async ({ page }) => {
    for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 720 });
        await demo(page, '#home');
        await page.reload();
        const small = (selector) => page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).flatMap((node) => {
            const { width: wide, height: tall } = node.getBoundingClientRect();
            return wide < 43.5 || tall < 43.5 ? [`${node.textContent.trim().slice(0, 30)} ${Math.round(wide)}×${Math.round(tall)}`] : [];
        }));
        expect(await small('.campus-top :is(a, button), .campus-tabbar :is(a, button)'), `${width} px`).toEqual([]);
        await page.locator('#campus-more').click();
        await still(page.locator('#campus-side'));
        expect(await small('#campus-side :is(#campus-nav a, .campus-side-rows > *, .campus-side-head button, .campus-settings-btn, .campus-logout)'), `menú a ${width} px`).toEqual([]);
        await page.keyboard.press('Escape');
    }
});

for (const [width, scale] of [[320, 100], [360, 175], [640, 100]]) {
    test(`ninguna sección se sale de lado a ${width} px con la letra al ${scale} %`, { tag: '@esencial' }, async ({ page }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width, height: 800 });
        await demo(page, '#home', scale === 100 ? {} : { 'solara-a11y': JSON.stringify({ scale }) });
        for (const section of SECTIONS) {
            await goTo(page, section);
            expect(await overflow(page), section).toBeLessThanOrEqual(1);
        }
    });
}

test('la portada: el título, la frase y el botón se ven sin bajar', async ({ page }) => {
    for (const [width, height] of [[390, 844], [360, 740]]) {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        const hero = page.locator('main section').first();
        for (const piece of [hero.locator('h1'), hero.locator('.home-hero-text:visible'), page.locator('#hero-cta')]) {
            await expect(piece).toHaveCount(1);
            const area = await piece.boundingBox();
            expect(area.y + area.height, `${width} px`).toBeLessThanOrEqual(height);
        }
    }
});

test('ninguna foto ocupa más de un tercio de la pantalla, en la portada ni en el campus', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(PHONE);
    const big = () => page.locator('img, video').evaluateAll((nodes, most) => nodes.filter((node) => node.checkVisibility() && node.getBoundingClientRect().height > most)
        .map((node) => `${node.currentSrc || node.id} ${Math.round(node.getBoundingClientRect().height)} px`), PHONE.height / 3);
    await page.goto('/');
    await expect(page.locator('#hero-title')).toBeVisible();
    expect(await big(), 'portada').toEqual([]);
    await demo(page, '#home');
    for (const section of SECTIONS) {
        await goTo(page, section);
        expect(await big(), section).toEqual([]);
    }
});

test('lo principal de cada pantalla queda a mano: escribir en el chat, agregar en el calendario y el video de la clase', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await demo(page, '#chat');
    const bar = await page.locator('#campus-tabbar').boundingBox();
    // En el chat, el campo queda justo arriba de la barra, sin que nada lo tape.
    const field = page.locator('#chat-text');
    await expect(field).toBeVisible();
    const area = await field.boundingBox();
    expect(area.y + area.height).toBeLessThanOrEqual(bar.y);
    expect(area.y).toBeGreaterThan(bar.y - 120);
    await field.click();
    await expect(field).toBeFocused();

    await goTo(page, 'calendario');
    for (const day of await page.locator('#cal-grid [data-cal-day]').all()) {
        const { width, height } = await day.boundingBox();
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(43.5);
    }
    const add = page.locator('.cal-fab');
    await expect(add).toBeInViewport({ ratio: 1 });
    await add.click();
    await expect(page.locator('.cal-editor [name="title"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.cal-editor')).toHaveCount(0);

    // En la clase, el video va arriba, a todo el ancho, y sus botones se alcanzan con el dedo.
    await goTo(page, 'curso/campo/1');
    const video = await page.locator('#ws-player').boundingBox();
    expect([video.x, video.width]).toEqual([0, 360]);
    expect(video.y).toBeLessThan(120);
    for (const id of ['ws-play', 'ws-speed', 'ws-mute', 'ws-full']) {
        const button = page.locator(`#${id}`);
        await expect(button).toBeInViewport({ ratio: 1 });
        const { width, height } = await button.boundingBox();
        expect(Math.min(width, height), id).toBeGreaterThanOrEqual(43.5);
    }
});

test('al girar el teléfono no se pierde lo que se estaba escribiendo', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#profile');
    const name = page.locator('#profile-form input[type="text"]').first();
    await name.fill('Nombre a medias');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(name).toHaveValue('Nombre a medias');
    await page.setViewportSize(PHONE);
    await expect(name).toHaveValue('Nombre a medias');
    await expect(page.locator('#campus-tabbar')).toBeVisible();
});

test('al girar el teléfono con el buscador abierto, Inicio pasa al otro diseño', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#home');
    await expect(page.locator('.campus-home.is-phone')).toBeVisible();
    await page.locator('.campus-top [data-open-search]').click();
    await expect(page.locator('#campus-search-dialog')).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('.campus-home.is-phone')).toHaveCount(0);
    await page.setViewportSize(PHONE);
    await expect(page.locator('.campus-home.is-phone')).toHaveCount(1);
});

// El teclado del celular no achica la página: solo cambia visualViewport. Aquí se imita, porque el navegador de las pruebas no tiene teclado.
const keyboard = (page, height) => page.evaluate((covers) => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - covers });
    visualViewport.dispatchEvent(new Event('resize'));
}, height);
const above = async (locator, limit) => { const { y, height } = await locator.boundingBox(); expect(y).toBeGreaterThanOrEqual(0); expect(Math.round(y + height)).toBeLessThanOrEqual(limit); };

test('con el teclado abierto se esconde la barra de abajo, y al cerrarlo vuelve', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#catalog');
    const bar = page.locator('#campus-tabbar');
    await page.locator('#cat-q').click();
    await expect(bar).toBeVisible(); // con un teclado aparte no se tapa nada
    await keyboard(page, 340);
    await expect(bar).toBeHidden();
    // «Buscar» cierra el teclado para ver lo que salió.
    await page.keyboard.press('Enter');
    await expect(page.locator('#cat-q')).not.toBeFocused();
    await expect(bar).toBeVisible();
});

test('con el teclado abierto, las ventanas quedan encima de él con lo que se escribe y sus botones', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await demo(page, '#calendar');
    await page.locator('.cal-fab').click();
    const editor = page.locator('.cal-editor');
    await expect(editor.locator('[name="title"]')).toBeFocused();
    await keyboard(page, 340);
    await expect.poll(async () => { const box = await editor.boundingBox(); return Math.round(box.y + box.height); }).toBe(504);
    await above(editor.locator('[name="title"]'), 504);
    await above(editor.locator('[type="submit"]'), 504);
    // En la clase, las notas también terminan donde empieza el teclado.
    await goTo(page, 'curso/campo/1');
    await page.reload();
    await page.locator('#tab-ws-notas').click();
    await page.locator('#mark-text').click();
    await keyboard(page, 340);
    await expect.poll(async () => { const box = await page.locator('.ws-side').boundingBox(); return Math.round(box.y + box.height); }).toBe(504);
    await above(page.locator('#mark-text'), 504);
});

test('la portada: con el teclado abierto, «Avísame» queda encima de él y los botones flotantes no estorban', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/index.html');
    await page.locator('[data-notify]').first().click();
    const dialog = page.locator('#notify-dialog');
    await dialog.locator('.notify-more summary').click();
    await dialog.locator('#notify-phone').click();
    await keyboard(page, 340);
    await expect.poll(async () => { const box = await dialog.boundingBox(); return Math.round(box.y + box.height); }).toBe(504);
    await above(dialog.locator('#notify-phone'), 504);
    await expect(page.locator('.help-bubble')).toBeHidden();
});
