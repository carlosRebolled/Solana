// Secciones del campus que comparten una fila del menú (site/js/campus-hubs.js): pestañas, enlaces de antes y buscador.
import { campusAddress } from '../../site/js/addresses.js';
import { test, expect } from '@playwright/test';

const GROUPS = {
    progreso: { row: 'Progreso y credenciales', tabs: { progreso: 'Mi progreso', pasaporte: 'Pasaporte de campo', historial: 'Historial académico', certificados: 'Certificados' } },
    notas: { row: 'Notas y guardados', tabs: { notas: 'Mis notas', favoritos: 'Mis favoritos' } },
    pagos: { row: 'Pagos y créditos', tabs: { pagos: 'Pagos y facturación', creditos: 'Mis créditos' } }
};
const open = async (page, hash) => {
    await page.addInitScript(() => {
        localStorage.setItem('solara-lang', 'es');
        localStorage.setItem('solara-demo-session', '{"account":"demo"}');
        localStorage.setItem('solara-referral-off', '1');
    });
    await page.goto(`/campus.html${hash}`);
};

for (const [hub, { row, tabs }] of Object.entries(GROUPS)) {
    test(`«${row}»: una fila en el menú, y adentro sus ${Object.keys(tabs).length} pestañas`, async ({ page }) => {
        await open(page, '#home');
        const link = page.locator(`#campus-nav a[data-view="${hub}"]`);
        await expect(link).toHaveText(row);
        await link.click();
        const bar = page.getByRole('navigation', { name: row });
        await expect(bar.getByRole('link')).toHaveCount(Object.keys(tabs).length);
        for (const [view, title] of Object.entries(tabs)) {
            await bar.locator(`a[href="${campusAddress(`#${view}`)}"]`).click();
            await expect(page.locator('#view-title')).toHaveText(title);
            await expect(page.locator('#campus-main')).toHaveAttribute('data-view', view);
            await expect(bar.locator('[aria-current="page"]')).toHaveAttribute('href', campusAddress(`#${view}`));
            await expect(link).toHaveAttribute('aria-current', 'page');
        }
        // Un enlace de antes (de un correo, por ejemplo) abre su pestaña directamente.
        const last = Object.keys(tabs).at(-1);
        await page.goto(`/campus.html?correo=1#${last}`);
        await expect(page.locator('#view-title')).toHaveText(tabs[last]);
    });
}

test('el buscador encuentra cada pestaña por su nombre, y las notificaciones aunque no estén en el menú', async ({ page }) => {
    await open(page, '#home');
    for (const [query, view] of [['favoritos', 'favoritos'], ['passport', 'pasaporte'], ['historial', 'historial'], ['diploma', 'certificados'], ['saldo', 'creditos'], ['notificaciones', 'notificaciones']]) {
        await page.fill('#campus-q', query);
        await expect(page.locator(`#campus-results a[href="${campusAddress(`#${view}`)}"]`), query).toBeVisible();
    }
    // Una sección que no está en un grupo no lleva pestañas.
    await page.goto('/campus.html?otra=1#profile');
    await expect(page.locator('#view-title')).toHaveText('Mi perfil');
    await expect(page.locator('.hub-tabs')).toHaveCount(0);
});
