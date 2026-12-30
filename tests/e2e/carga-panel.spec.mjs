// Panel: lo que pasa cuando una sección no se puede mostrar, o cuando una parte llega tarde. En la versión de demostración.
import { test, expect } from '@playwright/test';

const go = (page, hash) => page.evaluate((value) => { location.hash = value; }, hash);
const heading = (page) => page.locator('#adm-main h1');
async function open(page) {
    await page.goto('/admin.html?demo=admin');
    await expect(heading(page)).toContainText('Hola');
}

test('si una sección no se puede mostrar, el título de la pestaña y el cursor son los de esa sección, no los de la anterior', async ({ page }) => {
    await open(page);
    await go(page, '#/people');
    await expect(page).toHaveTitle(/Personas \|/);
    await go(page, '#/courses/no-existe');
    await expect(heading(page)).toHaveText('No se pudo cargar');
    await expect(page).toHaveTitle(/Cursos y clases \|/);
    await expect(heading(page)).toBeFocused();
});

test('una dirección copiada a medias dice que no existe, en vez de dejar la página vacía', { tag: '@esencial' }, async ({ page }) => {
    await open(page);
    for (const hash of ['#/people/%E0%A4%A', '#/courses/%E0%A4%A']) {
        await go(page, hash);
        await expect(heading(page)).toHaveText('No se pudo cargar');
        await expect(page.locator('#adm-main')).toContainText(/no existe|no encontrad/i);
    }
});

test('si se cierra la sesión antes de que lleguen el buscador o «Mi cuenta», no se abren sobre la página de acceso', async ({ page }) => {
    let let_go;
    const later = new Promise((done) => { let_go = done; });
    await page.route(/controllers\/(finder|passwords)\.js/, async (route) => { await later; await route.continue(); });
    await open(page);
    await page.keyboard.press('Control+k');
    await page.locator('.adm-account').click();
    await page.locator('#adm-logout').click();
    await expect(page.locator('[data-demo-role="admin"]')).toBeVisible();
    const arrived = Promise.all(['finder', 'passwords'].map((name) => page.waitForResponse(new RegExp(`controllers/${name}\\.js`))));
    let_go();
    await arrived;
    await page.waitForTimeout(400);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('leer un cuestionario sin escribir nada no dice que la persona ya puede ver un comentario', async ({ page }) => {
    await open(page);
    await go(page, '#/submissions?type=questionnaire&status=all');
    await page.locator('#adm-main tbody a[href*="submissions/"]').first().click();
    await expect(page.locator('#review-form')).toBeVisible();
    await page.locator('#review-form [name="feedback"]').fill('');
    await page.locator('#review-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Marcado como leído.' })).toBeVisible();
    await expect(page.locator('.adm-toast', { hasText: 'tu comentario' })).toHaveCount(0);
});
