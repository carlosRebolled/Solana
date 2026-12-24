// Resumen del panel, menú y filtros en el celular, en la demostración.
import { test, expect } from '@playwright/test';

async function openPanel(page, { role = 'admin', hash = '' } = {}) {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    // El título sale con «cargando»: se mide cuando ya llegó el contenido.
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
    if (hash) await page.evaluate((value) => { location.hash = value; }, hash);
}

test('Resumen: 7, 30 o 90 días cambia las cifras y la gráfica, no mueve la página y se recuerda', async ({ page }) => {
    await openPanel(page);
    await expect(page.locator('#school-numbers')).toContainText('Ingresos (30 días)');
    const quarter = page.getByRole('button', { name: '90 días' });
    await quarter.click();
    await expect(quarter).toHaveAttribute('aria-pressed', 'true');
    await expect(quarter, 'el cursor sigue en el botón').toBeFocused();
    await expect(page.locator('#school-numbers')).toContainText('Ingresos (90 días)');
    await expect(page.locator('#daily-sales h2')).toHaveText('Ventas por semana');
    await expect(page.locator('#sales-plot [data-point]')).toHaveCount(13);
    await page.reload();
    await expect(quarter).toHaveAttribute('aria-pressed', 'true');
    // Nada de porcentajes: con pocas ventas engañan.
    await expect(page.locator('#school-numbers')).not.toContainText('%');
});

for (const role of ['admin', 'editor']) test(`Resumen (${role}): sin huecos ni nada que se salga, con una tarjeta de trabajo más o sin ella`, async ({ page }) => {
    await openPanel(page, { role });
    for (const width of [1440, 1100, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const extra of [false, true]) {
            const found = await page.evaluate((more) => {
                document.getElementById('extra')?.remove();
                if (more) document.querySelector('#work-waiting').after(Object.assign(document.querySelector('#work-posts').cloneNode(true), { id: 'extra' }));
                const area = document.querySelector('.adm-work').getBoundingClientRect();
                // Cada fila de tarjetas llega hasta el borde derecho.
                const rows = Map.groupBy([...document.querySelectorAll('.adm-work .adm-card')].map((card) => card.getBoundingClientRect()), (box) => Math.round(box.top));
                return { gaps: [...rows.values()].map((row) => Math.round(area.right - Math.max(...row.map((box) => box.right)))), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
            }, extra);
            expect(found.gaps.every((gap) => gap <= 1), `${width} px: ${found.gaps}`).toBe(true);
            expect(found.wide, `${width} px`).toBeLessThanOrEqual(0);
        }
    }
});

test('menú: con 21 secciones cabe a 800 y 900 px de alto; a 720 se desplaza y «Cerrar sesión» sigue a la vista', async ({ page }) => {
    await openPanel(page);
    for (const height of [900, 800, 720]) {
        await page.setViewportSize({ width: 1440, height });
        const nav = await page.evaluate(() => {
            const area = document.getElementById('adm-nav');
            while (area.querySelectorAll('a').length < 21) { const extra = area.querySelector('a').cloneNode(true); extra.removeAttribute('aria-current'); area.querySelector('a').after(extra); }
            return { hidden: area.scrollHeight - area.clientHeight, wrapped: [...area.querySelectorAll('a')].filter((link) => link.offsetHeight > 30).length };
        });
        if (height > 720) expect(nav.hidden, `${height} px`).toBeLessThanOrEqual(0);
        expect(nav.wrapped, 'ninguna sección ocupa dos renglones').toBe(0);
        const logout = await page.getByRole('button', { name: 'Cerrar sesión' }).boundingBox();
        expect(logout.y + logout.height).toBeLessThanOrEqual(height);
    }
});

test('demostración: abrir el panel dos veces no saca avisos de mensajes de ejemplo', async ({ page }) => {
    await openPanel(page);
    await expect(page.locator('#adm-nav a[href="#/chat"] .adm-count')).toHaveText('1');
    for (let load = 0; load < 2; load += 1) {
        const pulse = page.waitForFunction(() => document.querySelector('#adm-nav a[href="#/chat"] .adm-count'));
        await page.reload();
        await pulse;
        await expect(page.locator('#school-numbers')).toBeVisible();
        await expect(page.locator('.adm-toast')).toHaveCount(0);
    }
});

test('celular: la entrada cabe con el texto al 175 %', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
    await page.goto('/admin.html');
    await expect(page.locator('#adm-demo-login')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('celular: los filtros van plegados y la lista se ve enseguida', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPanel(page, { hash: '#/pedidos' });
    const status = page.getByRole('combobox', { name: 'Estado', exact: true });
    const toggle = page.getByRole('button', { name: /^Filtros/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(status).toBeHidden();
    expect((await page.locator('#adm-main tbody tr').first().boundingBox()).y).toBeLessThan(420);
    await toggle.click();
    await status.selectOption({ label: 'Pagados' });
    await expect(page.getByRole('button', { name: 'Filtros (1)' })).toBeVisible();
    await expect(page.locator('#adm-main tbody tr')).toHaveCount(2);
});
