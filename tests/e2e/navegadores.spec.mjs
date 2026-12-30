// El sitio en un iPhone con unos años: se quitan de Chrome las funciones que Safari de iOS 16 y 17 no tiene.
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const oldSafari = () => {
    const without = (owner, ...names) => names.forEach((name) => { delete owner[name]; });
    without(Element.prototype, 'checkVisibility');
    without(HTMLElement.prototype, 'showPopover', 'hidePopover', 'togglePopover', 'popover');
    without(HTMLDialogElement.prototype, 'requestClose', 'closedBy');
    without(Promise, 'withResolvers', 'try');
    without(Object, 'groupBy');
    without(Map, 'groupBy');
    without(Array, 'fromAsync');
    without(URL, 'canParse', 'parse');
    without(AbortSignal, 'any');
    without(Document.prototype, 'startViewTransition');
    without(Set.prototype, 'union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom');
    without(window, 'requestIdleCallback', 'cancelIdleCallback', 'scheduler');
    without(Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())), 'map', 'filter', 'take', 'drop', 'flatMap', 'reduce', 'toArray', 'forEach', 'some', 'every', 'find');
    localStorage.setItem('solara-referral-off', '1');
};

const watch = (page) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(`${new URL(page.url()).pathname}: ${error.message}`));
    return errors;
};

test('iPhone con unos años: cada página abre sin fallos y el menú cambia el idioma', { tag: '@esencial' }, async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(oldSafari);
    for (const path of ['/catalog.html', '/es/courses/fieldwork-fundamentals.html', '/blog.html', '/article.html?post=cuaderno-de-campo', '/organizations.html', '/login.html', '/certificate.html', '/checkout.html', '/']) {
        await page.goto(path);
        await expect(page.locator('h1:visible').first()).toBeVisible();
    }
    await page.locator('#navigation-toggle').click();
    await page.locator('#language-switch').getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(errors).toEqual([]);
});

// Windows tiene un modo de alto contraste que quita los colores de fondo: los íconos no pueden depender de ellos.
test('alto contraste de Windows: el carrito, el engranaje y lo elegido se siguen viendo', async ({ browser }) => {
    const context = await browser.newContext({ forcedColors: 'active' });
    const page = await context.newPage();
    const painted = (selector, pseudo) => page.locator(selector).first().evaluate((node, part) => {
        const canvas = getComputedStyle(document.body).backgroundColor;
        return ![canvas, 'rgba(0, 0, 0, 0)'].includes(getComputedStyle(node, part).backgroundColor);
    }, pseudo);
    await page.goto('/catalog.html');
    await expect(page.locator('#catalog-count')).toContainText(/\d+/);
    expect(await painted('#open-cart', '::before'), 'carrito').toBe(true);
    expect(await painted('.d-settings-icon'), 'engranaje').toBe(true);
    const chosen = page.locator('[aria-pressed="true"], [aria-current="page"]').first();
    expect(await chosen.evaluate((node) => getComputedStyle(node).outlineStyle), 'lo elegido').toBe('solid');
    await page.goto('/login.html');
    expect(await painted('.auth-eye', '::before'), 'mostrar la contraseña').toBe(true);
    await context.close();
});

test('iPhone con unos años: cada sección del campus abre sin fallos', { tag: '@esencial' }, async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(oldSafari);
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.goto('/campus.html');
    for (const section of ['notificaciones', 'cursos', 'tareas', 'tarea/demo-w1', 'calendario', 'progreso', 'pasaporte', 'historial', 'certificados', 'catalogo', 'materiales', 'favoritos', 'notas', 'chat', 'perfil', 'creditos', 'inicio']) {
        await page.evaluate((name) => { location.hash = name; }, section);
        await expect(page.locator('main h1:visible').first()).toBeVisible();
    }
    expect(errors).toEqual([]);
});

test('iPhone con unos años: el aula, sus notas y el cierre del curso funcionan sin fallos', async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(oldSafari);
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })); if (!localStorage.getItem('solara-demo-progress')) localStorage.setItem('solara-demo-progress', '["campo:0"]'); });
    await page.goto('/campus.html#course/campo/2');
    await page.locator('#outline-tab-lessons').click();
    await page.locator('#tab-ws-notas').click();
    await page.locator('#mark-text').fill('Una nota');
    await page.locator('#mark-save').click();
    await expect(page.locator('#mark-list .mark-item')).toHaveCount(1);
    await page.locator('[data-side-close]').click();
    await page.locator('#ws-complete').click();
    await expect(page.locator('#finish-dialog')).toBeVisible();
    expect(errors).toEqual([]);
});
