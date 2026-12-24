// Lo que encontró la revisión del panel ya unido, en la demostración.
import { test, expect } from '@playwright/test';

const open = async (page, hash, role = 'admin') => {
    await page.addInitScript((who) => { localStorage.setItem('solara-demo-admin-session', who); localStorage.setItem('solara-language', '["en"]'); }, role);
    await page.goto(`/admin.html#/${hash}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    // El título sale con «cargando»: se mide cuando ya llegó el contenido.
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
};

test('llamadas: una fecha borrada o un cupo imposible se explican con palabras del panel', async ({ page }) => {
    await open(page, 'llamadas?ver=horario');
    await page.locator('[name="capacity"]').fill('99');
    await page.getByRole('button', { name: 'Save hours' }).click();
    await expect(page.locator('#call-hours .adm-error')).toHaveText('“Calls at the same time” goes from 1 to 10.');
    await page.locator('[name="capacity"]').fill('1');
    await page.goto('/admin.html#/llamadas?ver=proximas');
    await page.reload();
    await page.locator('[data-call="edit"]').first().click();
    const dialog = page.locator('dialog[open]');
    await dialog.locator('[name="day0"]').fill('');
    await dialog.locator('[name="time0"]').fill('');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.locator('.adm-error')).toHaveText('Choose a date and a time.');
    await expect(dialog.locator('[name="day0"]')).toBeFocused();
});

test('la ventana de cambios sin guardar pone sus tres botones en un renglón y el ícono sobre la franja', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'cursos/campo');
    await page.locator('[name="title_en"]').first().fill('Otro título');
    await page.evaluate(() => { location.hash = '#/blog'; });
    const ask = page.locator('dialog.ask[open]');
    await expect(ask.locator('.ask-btn')).toHaveCount(3);
    const tops = await ask.locator('.ask-btn').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    const [band, body] = await ask.evaluate((node) => ['.ask-top', '.ask-body'].map((name) => node.querySelector(name).getBoundingClientRect()).map((box) => [box.top, box.bottom]));
    expect(Math.round(body[0])).toBe(Math.round(band[1]));
});

test('los números del menú se ponen al día al cambiar de sección, aunque lo haya resuelto otra persona', async ({ page }) => {
    await page.clock.install();
    await open(page, 'panel');
    const count = page.locator('#adm-nav a[href="#/mensajes"] .adm-count');
    await expect(count).toBeVisible();
    // Otra persona marca todos los mensajes como resueltos, sin que esta pantalla lo sepa.
    await page.evaluate(async () => {
        const { Feedback } = await import('/admin/models/site.js');
        const found = await Feedback.list({ status: 'open' });
        for (const item of Object.values(found).find(Array.isArray)) await Feedback.update(item.id, { status: 'resolved' });
    });
    await page.locator('#adm-nav a[href="#/blog"]').click();
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');
    await expect(count).toBeVisible();
    await page.clock.fastForward(61_000);
    await page.locator('#adm-nav a[href="#/cursos"]').click();
    await expect(count).toHaveCount(0);
});

for (const role of ['admin', 'editor']) test(`el número de Mensajes en el menú es el de «Por atender», la lista con la que se abre (${role})`, async ({ page }) => {
    await open(page, 'mensajes', role);
    const list = await page.locator('#adm-main .adm-chips [aria-current]').innerText();
    const rows = await page.locator('#adm-main .adm-msg').count();
    expect(list).toBe(`To handle (${rows})`);
    await expect(page.locator('#adm-nav a[href="#/mensajes"] .adm-count')).toHaveText(String(rows));
});

test('la ficha de una persona reparte sus tarjetas: ninguna columna deja un hueco grande', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'personas');
    await page.locator('#adm-main tbody a').first().click();
    await expect(page.locator('#user-account')).toBeVisible();
    const [left, right] = await page.locator('#adm-main .adm-column').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
    // Antes, con las sesiones a la derecha, quedaban casi 600 px vacíos debajo de la cuenta.
    expect(Math.abs(left - right)).toBeLessThan(350);
});

test('con la letra al 175 %, el horario de llamadas cabe en el celular y la lista de testimonios no queda aplastada', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-a11y', '{"scale":175}'));
    await open(page, 'llamadas?ver=horario');
    for (const width of [1024, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(page.locator('.call-range').first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(await page.locator('.call-range input').evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).length), 'horas cortadas').toBe(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin.html#/textos?ver=testimonios');
    await expect(page.locator('.adm-home-text').first()).toBeVisible();
    expect((await page.locator('.adm-home-text').first().boundingBox()).width).toBeGreaterThan(300);
});

for (const role of ['admin', 'editor']) test(`inicio a 1024 px: ningún acceso rápido queda solo y a todo el ancho (${role})`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await open(page, 'panel', role);
    const widths = await page.locator('.adm-quick > a').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(5);
    expect(Math.max(...widths)).toBeLessThan(Math.min(...widths) * 1.5);
});

test('celular con la letra al 175 %: calificar cabe en la pantalla y las fechas de una llamada se leen completas', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-a11y', '{"scale":175}'));
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'entregas');
    await page.locator('#adm-main .adm-btn', { hasText: 'Grade' }).or(page.locator('#adm-main .adm-btn', { hasText: 'Review' })).first().click();
    const side = page.locator('.review-grade');
    await expect(side).toBeVisible();
    const box = await side.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.goto('/admin.html#/llamadas');
    await page.locator('[data-call="propose"]').first().click();
    const [day, time] = await Promise.all(['day0', 'time0'].map((name) => page.locator(`dialog[open] [name="${name}"]`).boundingBox()));
    expect(time.y, 'la hora va debajo del día').toBeGreaterThan(day.y + day.height - 1);
});
