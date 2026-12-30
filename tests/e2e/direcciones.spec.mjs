// Los enlaces de antes, en español, siguen sirviendo: abren lo mismo y la barra queda con la dirección en inglés.
import { expect, test } from '@playwright/test';

test('páginas públicas: la de antes lleva a la de ahora con sus parámetros', { tag: '@esencial' }, async ({ page }) => {
    for (const [old, now] of [['/organizaciones.html', /\/organizations\.html$/], ['/catalogo.html?escuela=biodiversidad', /\/catalog\.html\?school=biodiversidad$/], ['/curso.html?curso=campo&ruta=x', /\/course\.html\?course=campo&path=x$/], ['/condiciones.html', /\/terms\.html$/], ['/login.html#crear', /\/login\.html#sign-up$/], ['/index.html#preguntas', /\/index\.html#questions$/]]) {
        await page.goto(old);
        await expect(page).toHaveURL(now);
        await expect(page.locator('h1:visible').first()).toBeVisible();
    }
    await page.goto('/cursos/campo.html');
    await expect(page).toHaveURL(/\/(es\/)?courses\/fieldwork-fundamentals\.html$/);
    await expect(page.locator('#course-title')).not.toBeEmpty();
});

test('campus y panel: la sección de antes abre y la barra pasa a inglés, también sin recargar', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.goto('/admin.html#/cursos?estado=published');
    await expect(page.locator('#adm-main .adm-table')).toBeVisible();
    await expect(page).toHaveURL(/#\/courses\?status=published$/);
    await page.evaluate(() => { location.hash = '#/organizaciones'; });
    await expect(page).toHaveURL(/#\/organizations$/);
    await expect(page.locator('#adm-main h1')).toHaveText(/Organizations|Organizaciones/);
});
