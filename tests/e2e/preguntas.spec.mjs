// Ventana propia para preguntar antes de perder o borrar algo (site/js/ask.js): nunca sale el aviso genérico del navegador.
import { test, expect } from '@playwright/test';
import { mockServer } from './micampus-server.mjs';

async function openCampus(page, hash, { language = 'es' } = {}) {
    await page.addInitScript((value) => localStorage.setItem('solara-language', JSON.stringify([value])), language);
    await mockServer(page, {});
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
}

const ask = (page) => page.locator('dialog.ask');
const option = (page, name) => ask(page).getByRole('button', { name, exact: true });
// Cualquier aviso del navegador (confirm, alert o «¿salir del sitio?») hace fallar la prueba.
test.beforeEach(async ({ page }) => { page.on('dialog', async (dialog) => { const text = `${dialog.type()}: ${dialog.message()}`; await dialog.dismiss(); throw new Error(`Aviso del navegador: ${text}`); }); });

test('perfil: «Guardar y salir» guarda y sigue adonde iba; Escape y tocar afuera se quedan', async ({ page }) => {
    await openCampus(page, '#profile');
    await page.locator('#profile-bio').fill('Guía de campo en Cartago');
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(ask(page)).toBeVisible();
    await expect(ask(page).getByRole('heading')).toHaveText('Tienes cambios sin guardar');
    await expect(ask(page).getByRole('button')).toHaveText(['Seguir editando', 'Salir sin guardar', 'Guardar y salir']);
    await expect(option(page, 'Guardar y salir')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(ask(page)).toHaveCount(0);
    await expect(page.locator('#profile-bio')).toHaveValue('Guía de campo en Cartago');
    await expect(page).toHaveURL(/#profile$/);
    // Tocar fuera de la ventana también es quedarse.
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(option(page, 'Guardar y salir')).toBeFocused();
    await page.mouse.click(5, 5);
    await expect(ask(page)).toHaveCount(0);
    await expect(page).toHaveURL(/#profile$/);

    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await option(page, 'Guardar y salir').click();
    await expect(page.locator('#view-title')).toHaveText('Mis cursos');
    await page.goto('/campus.html#profile');
    await expect(page.locator('#profile-bio')).toHaveValue('Guía de campo en Cartago');
});

test('perfil: con un dato que no es válido, «Guardar y salir» se queda y marca el campo', async ({ page }) => {
    await openCampus(page, '#profile');
    await page.locator('#profile-goal').fill('99');
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await option(page, 'Guardar y salir').click();
    await expect(page.locator('#profile-goal')).toHaveAttribute('aria-invalid', /.*/);
    await expect(page).toHaveURL(/#profile$/);
});

test('perfil: un enlace que sale del campus pregunta con la misma ventana, y no se ofrece guardar una contraseña a medias', async ({ page }) => {
    await openCampus(page, '#profile');
    await page.locator('#password-new').fill('una clave a medias');
    await page.evaluate(() => { const link = Object.assign(document.createElement('a'), { href: './catalog.html', textContent: 'Ir al sitio', id: 'fuera' }); document.querySelector('main').prepend(link); });
    await page.locator('#fuera').click();
    await expect(ask(page).getByRole('button')).toHaveText(['Seguir editando', 'Salir sin guardar']);
    await expect(option(page, 'Seguir editando')).toBeFocused();
    await option(page, 'Salir sin guardar').click();
    await expect(page).toHaveURL(/catalog\.html$/);
});

test('en inglés y en el teléfono: sale desde abajo, con botones a todo lo ancho y sin desbordar', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await openCampus(page, '#profile', { language: 'en' });
    await page.locator('#profile-bio').fill('Field guide');
    await page.evaluate(() => { location.hash = '#courses'; });
    await expect(ask(page).getByRole('heading')).toHaveText('You have unsaved changes');
    await expect(option(page, 'Save and leave')).toBeVisible();
    await expect.poll(async () => Math.round((await ask(page).boundingBox()).y + (await ask(page).boundingBox()).height)).toBe(640);
    expect(await ask(page).evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    const widths = await ask(page).locator('.ask-btn').evaluateAll((nodes) => nodes.map((node) => node.offsetWidth));
    expect(new Set(widths).size).toBe(1);
    expect(widths[0]).toBeGreaterThan(300);
});

test('carrito: vaciarlo pregunta con la ventana propia y cancelar no quita nada', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-language', '["es"]'); localStorage.setItem('solara-referral-off', 'pruebas'); if (!localStorage.getItem('solara-demo-cart')) localStorage.setItem('solara-demo-cart', '["campo","biodiversidad"]'); });
    await page.goto('/checkout.html');
    await page.locator('#order-clear').click();
    await expect(ask(page).getByRole('heading')).toHaveText('¿Vaciar el carrito?');
    await option(page, 'Cancelar').click();
    await expect(page.locator('#order-items [data-remove-item]')).toHaveCount(2);
    await page.locator('#order-clear').click();
    await option(page, 'Vaciar carrito').click();
    await expect(page.locator('#order-items')).toContainText('Tu carrito está vacío');
});

test('panel: cambiar de sección ofrece guardar, y una ventana a medias pregunta encima sin perder lo escrito', async ({ page }) => {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.goto('/admin.html#/courses/campo');
    await page.locator('#course-form [name="description_es"]').fill('Un resumen nuevo del curso para la prueba.');
    await page.evaluate(() => { location.hash = '#/schools'; });
    await expect(ask(page).getByRole('button')).toHaveText(['Seguir editando', 'Salir sin guardar', 'Guardar y salir']);
    await option(page, 'Guardar y salir').click();
    await expect(page.locator('#adm-main h1')).toHaveText(/Escuelas/);
    await page.goto('/admin.html#/courses/campo');
    await expect(page.locator('#course-form [name="description_es"]')).toHaveValue('Un resumen nuevo del curso para la prueba.');

    // Dentro de una ventana: Escape pregunta encima, y quedarse conserva lo escrito.
    await page.locator('#lesson-list [data-edit]').first().click();
    const box = page.locator('#adm-dialog');
    await box.locator('[name="summary_es"]').fill('A medias');
    await page.keyboard.press('Escape');
    await expect(ask(page).getByRole('button')).toHaveText(['Seguir editando', 'Cerrar sin guardar', 'Guardar']);
    await option(page, 'Seguir editando').click();
    await expect(box.locator('[name="summary_es"]')).toHaveValue('A medias');
    await page.keyboard.press('Escape');
    await option(page, 'Cerrar sin guardar').click();
    await expect(box).toBeHidden();
});
