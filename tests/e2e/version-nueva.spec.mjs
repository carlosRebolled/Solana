// Se publica una versión nueva mientras alguien tiene el panel abierto. Las secciones se piden al abrirlas: la que llega después trae las
// piezas de la versión nueva, que no saben quién entró. El panel se recarga para no mezclarlas, sin perder lo que estaba a medias.
import { test, expect } from '@playwright/test';

// Lo que entrega el servidor después de publicar: la sección que se pide, y todo lo que ella usa, nombra sus piezas con la versión nueva.
// `times`: cuántas veces llega así esa sección. Después, la página recargada ya es toda de la misma versión.
async function publish(page, file, { times = 1 } = {}) {
    let left = times;
    await page.route(/\.js(\?v=nueva)?$/, async (route) => {
        const url = route.request().url();
        if (!url.endsWith('?v=nueva') && !(url.endsWith(`/admin/controllers/${file}.js`) && left-- > 0)) return route.fallback();
        const response = await route.fetch();
        return route.fulfill({ response, body: (await response.text()).replace(/(\bfrom\s+')(\.[^']+\.js)'/g, "$1$2?v=nueva'") });
    });
}
async function openPanel(page, hash, title) {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.evaluate((value) => { location.hash = value; }, `#/${hash}`);
    await expect(page.locator('#adm-main h1')).toHaveText(title);
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
}

test('al abrir una sección de la versión nueva, el panel se recarga una sola vez y la muestra completa', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, 'tareas', 'Agenda del equipo');
    await publish(page, 'sales');
    let loads = 0;
    page.on('load', () => { loads += 1; });
    await page.evaluate(() => { location.hash = '#/coupons'; });
    await expect.poll(() => loads).toBe(1);
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    // Con las piezas mezcladas, la sección no sabría que quien entró puede crear cupones.
    await expect(page.locator('#adm-main').getByRole('button', { name: 'Nuevo cupón' })).toBeVisible();
    expect(loads).toBe(1);
});

test('si la recarga no basta, no se repite sola: lo dice y deja el botón', async ({ page }) => {
    await openPanel(page, 'tareas', 'Agenda del equipo');
    await publish(page, 'sales', { times: 2 });
    let loads = 0;
    page.on('load', () => { loads += 1; });
    await page.evaluate(() => { location.hash = '#/coupons'; });
    await expect(page.locator('#adm-main')).toContainText('Hay una versión nueva del panel');
    expect(loads).toBe(1);
    await page.locator('#adm-retry').click();
    await expect(page.locator('#adm-main').getByRole('button', { name: 'Nuevo cupón' })).toBeVisible();
    expect(loads).toBe(2);
});

test('con algo a medio escribir no se recarga: avisa, y lo escrito sigue ahí', async ({ page }) => {
    await openPanel(page, 'ajustes', 'Ajustes del sitio');
    await publish(page, 'passwords');
    let loads = 0;
    page.on('load', () => { loads += 1; });
    const field = page.locator('#adm-main [name="email"]').first();
    await field.fill('otra@example.test');
    await page.locator('#adm-who [data-account]').click();
    await expect(page.locator('.adm-toast')).toContainText('Hay una versión nueva del panel');
    await expect(field).toHaveValue('otra@example.test');
    expect(loads).toBe(0);
});
