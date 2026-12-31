// Créditos y referidos en la demostración (GitHub Pages): ventana «Invita y gana» de la portada,
// «Mis créditos» en el campus, opinión de un curso terminado y «Usar mis créditos» al pagar.
import { test, expect } from '@playwright/test';

const origin = `http://127.0.0.1:${process.env.SITE_TEST_PORT ?? 8875}`;
const fresh = { cookies: [], origins: [{ origin, localStorage: [{ name: 'solara-language', value: '["es"]' }, { name: 'solara-referral-visits', value: '9' }] }] };
const demo = (extra = []) => ({ cookies: [], origins: [{ origin, localStorage: [
    { name: 'solara-language', value: '["es"]' }, { name: 'solara-referral-off', value: 'pruebas' },
    { name: 'solara-demo-session', value: JSON.stringify({ account: 'demo' }) }, ...extra
] }] });

test.describe('ventana «Invita y gana» de la portada', () => {
    test.use({ storageState: fresh });

    test('aparece 1 de cada 10 cargas y nunca en la primera; explica cómo funciona y se cierra con «Ahora no»', async ({ page }) => {
        await page.goto('/');
        const dialog = page.locator('#referral-dialog');
        await expect(dialog).toBeVisible({ timeout: 4000 });
        await expect(dialog.getByRole('heading', { name: 'Invita y gana' })).toBeVisible();
        await expect(dialog).toContainText('Gana 500+ créditos');
        // Ningún botón sale marcado al abrirse: el foco está en la ventana.
        await expect(dialog).toBeFocused();
        await expect(dialog).toContainText('Tu amigo recibe 500 créditos cuando compra su primer curso');
        await expect(dialog).toContainText('Tú recibes 500 créditos por cada amigo que compre');
        await expect(dialog).toContainText('No se pueden pasar a otra persona ni cambiar por dinero');
        // Sin sesión: se pide crear la cuenta para obtener el enlace.
        await expect(dialog.getByRole('link', { name: 'Obtener mi enlace' })).toHaveAttribute('href', './login.html');
        await dialog.getByRole('button', { name: 'Ahora no' }).click();
        await expect(dialog).toHaveCount(0);
        // En la 11.ª no sale, ni en la primera de quien llega de nuevo; en la 20.ª vuelve a salir.
        for (const before of ['10', '0']) {
            await page.evaluate((value) => localStorage.setItem('solara-referral-visits', value), before);
            await page.reload();
            await page.waitForTimeout(2500);
            await expect(page.locator('#referral-dialog')).toHaveCount(0);
        }
        await page.evaluate(() => localStorage.setItem('solara-referral-visits', '19'));
        await page.reload();
        await expect(page.locator('#referral-dialog')).toBeVisible({ timeout: 4000 });
        expect(await page.evaluate(() => localStorage.getItem('solara-referral-visits'))).toBe('20');
        // En otras páginas no sale.
        await page.goto('/catalog.html');
        await page.waitForTimeout(2500);
        await expect(page.locator('#referral-dialog')).toHaveCount(0);
    });

    test('no interrumpe a quien escribe en el buscador: espera a que termine', async ({ page }) => {
        await page.goto('/');
        const search = page.locator('header input[type="search"]').first();
        await search.click();
        await search.pressSequentially('cuaderno', { delay: 350 });
        await page.waitForTimeout(2500); // con el cursor todavía en el campo
        await expect(page.locator('#referral-dialog')).toHaveCount(0);
        await expect(search).toHaveValue('cuaderno');
        await expect(search).toBeFocused();
        await search.blur();
        await expect(page.locator('#referral-dialog')).toBeVisible({ timeout: 5000 });
    });

    test('Esc la cierra', async ({ page }) => {
        await page.goto('/');
        const dialog = page.locator('#referral-dialog');
        await expect(dialog).toBeVisible({ timeout: 4000 });
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
    });

    test('quien llega con un enlace de invitación ve su premio', async ({ page }) => {
        await page.goto('/?ref=abcd-2345');
        const dialog = page.locator('#referral-dialog');
        await expect(dialog).toBeVisible({ timeout: 4000 });
        await expect(dialog).toContainText('Te invitaron');
        await expect(dialog).toContainText('Compra tu primer curso y recibe 500 créditos');
        await expect(dialog.getByRole('link', { name: 'Crear mi cuenta' })).toBeVisible();
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-ref')).code)).toBe('ABCD2345');
    });
});

test.describe('con la cuenta de demostración', () => {
    test.use({ storageState: demo() });

    test('la ventana muestra el enlace de invitación y lo copia', { tag: '@esencial' }, async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.goto('/');
        await page.evaluate(() => { localStorage.removeItem('solara-referral-off'); localStorage.setItem('solara-referral-visits', '9'); });
        await page.reload();
        const dialog = page.locator('#referral-dialog');
        await expect(dialog).toBeVisible({ timeout: 4000 });
        await expect(dialog.locator('.rw-url')).toHaveText(/\?ref=DEMO2026$/);
        // El botón va con el color de acción de la marca, no en blanco, también con el tema oscuro.
        for (const theme of ['dark', 'light', 'black', 'brown']) {
            const [button, accent] = await dialog.getByRole('button', { name: 'Copiar enlace' }).evaluate((node, name) => {
                document.documentElement.dataset.theme = name;
                node.style.transition = 'none';
                const probe = node.parentElement.appendChild(document.createElement('i'));
                probe.style.background = 'var(--d-accent)';
                const colors = [getComputedStyle(node).backgroundColor, getComputedStyle(probe).backgroundColor];
                probe.remove();
                return colors;
            }, theme);
            expect(button, theme).toBe(accent);
        }
        await dialog.getByRole('button', { name: 'Copiar enlace' }).click();
        await expect(dialog.locator('.rw-copied')).toContainText('Enlace copiado');
        expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\?ref=DEMO2026$/);
    });

    test('campus: «Mis créditos» con saldo, tareas, enlace y movimientos; el perfil completo suma', async ({ page }) => {
        await page.goto('/campus.html#credits');
        await expect(page.getByRole('heading', { level: 1, name: 'Mis créditos' })).toBeVisible();
        // La compra de demostración ($39 USD) devuelve el 5 %: 195 créditos.
        await expect(page.locator('#credits-balance')).toHaveText('195');
        await expect(page.locator('#campus-credits')).toContainText('195');
        await expect(page.locator('.campus-toast')).toContainText('+195 créditos');
        await expect(page.locator(':is(#campus-nav a[href="#billing"], .hub-tabs a[href="#credits"])[aria-current="page"]')).toHaveCount(2);
        await expect(page.locator('.hub-tabs a[href="#credits"]')).toHaveAttribute('aria-current', 'page');
        const tasks = page.locator('.credit-task strong');
        await expect(tasks).toHaveText(['Invita a un amigo', 'Completa tu perfil', 'Termina clases', 'Termina un curso', 'Estudia 7 días seguidos', 'Opina sobre un curso terminado', 'Compra un curso']);
        await expect(page.locator('.credits-invite .rw-url')).toHaveText(/\?ref=DEMO2026$/);
        await expect(page.locator('.credit-history li')).toHaveCount(1);

        await page.evaluate(() => localStorage.setItem('solara-demo-profile', JSON.stringify({ name: 'Ana', role: 'Guía', country: 'CR', bio: 'Trabajo en campo', interests: ['campo'] })));
        await page.goto('/campus.html#home');
        await expect(page.locator('.campus-toast').last()).toContainText('+50 créditos');
        await page.goto('/campus.html#credits');
        await expect(page.locator('#credits-balance')).toHaveText('245');
        await expect(page.locator('.credit-task').nth(1)).toHaveAttribute('data-done', 'true');
    });

    test('opinar sobre un curso terminado da créditos una sola vez', async ({ page }) => {
        await page.goto('/campus.html#home');
        const lessons = await page.evaluate(async () => (await import('./js/data.js')).courses.find((course) => course.id === 'campo').lessons.length);
        await page.evaluate((count) => localStorage.setItem('solara-demo-progress', JSON.stringify(Array.from({ length: count }, (_, index) => `campo:${index}`))), lessons);
        await page.goto('/campus.html#certificates');
        const review = page.getByRole('button', { name: /Opina sobre el curso y gana 100 créditos/ });
        await expect(review).toBeVisible();
        await review.click();
        const dialog = page.locator('#review-dialog');
        const go = () => dialog.getByRole('button', { name: 'Continuar' }).click();
        // De a una pregunta: no se avanza sin contestar y el mensaje se va al corregir.
        await expect(dialog).toContainText('Paso 1 de 3');
        await expect(dialog.getByRole('group', { name: '¿Qué te pareció el curso?' })).toBeVisible();
        await expect(dialog.locator('[name="rating"]:checked')).toHaveCount(0);
        await go();
        await expect(dialog.locator('#review-error')).toHaveText('Elige cuántas estrellas le das.');
        await expect(dialog.locator('.review-stars')).toHaveAttribute('aria-invalid', 'true');
        await dialog.locator('[name="rating"][value="5"]').check({ force: true });
        await expect(dialog.locator('#review-error')).toBeHidden();
        await go();
        await expect(dialog).toContainText('Paso 2 de 3');
        await go();
        await expect(dialog.locator('#review-error')).toHaveText('Escribe al menos 10 caracteres.');
        await expect(dialog.locator('#review-text')).toBeFocused();
        // Con algo escrito, Escape y «Cancelar» preguntan antes de perderlo.
        const box = page.locator('dialog.ask[open]');
        await dialog.locator('#review-text').fill('Muy práctico');
        await page.keyboard.press('Escape');
        await expect(box).toContainText('Todavía no envías tu opinión');
        await box.getByRole('button', { name: 'Seguir escribiendo' }).click();
        // Con un texto muy corto, el primer toque en «Cancelar» cuenta aunque al soltarlo salga el aviso.
        await dialog.locator('#review-text').fill('Muy');
        const place = await dialog.getByRole('button', { name: 'Cancelar' }).boundingBox();
        await page.mouse.move(place.x + place.width / 2, place.y + place.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(150);
        await page.mouse.up();
        await box.getByRole('button', { name: 'Cerrar sin enviar' }).click();
        await expect(dialog).toHaveCount(0);
        await review.click();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(box).toHaveCount(0);
        await review.click();
        await dialog.locator('[name="rating"][value="5"]').check({ force: true });
        await go();
        await dialog.locator('#review-text').fill('Muy práctico y con buenos ejemplos de campo.');
        await go();
        await expect(dialog.locator('[name="publish"]')).not.toBeChecked();
        await dialog.getByRole('button', { name: 'Enviar opinión' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.locator('.campus-toast').last()).toContainText('créditos');
        await expect(page.locator('.cert-reviewed')).toHaveText(/Gracias por tu opinión/);
        await page.goto('/campus.html#credits');
        // 195 de la compra + clases + curso + opinión.
        const expected = 195 + lessons * 10 + 200 + 100;
        await expect(page.locator('#credits-balance')).toHaveText(new Intl.NumberFormat('es-CR').format(expected));
    });

    test('pago: «Usar mis créditos» descuenta hasta el tope y el saldo baja al pagar', { tag: '@esencial' }, async ({ page }) => {
        await page.goto('/checkout.html');
        await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['biodiversidad'])));
        await page.reload();
        const box = page.locator('#credits-box');
        await expect(box).toBeVisible();
        await expect(page.locator('#credits-label')).toContainText('195 créditos');
        await expect(page.locator('#credits-line')).toBeHidden();
        const before = await page.locator('#order-total').textContent();
        await page.locator('#use-credits').check();
        await expect(page.locator('#credits-line')).toBeVisible();
        await expect(page.locator('#order-credits')).toContainText('1,95');
        await expect(page.locator('#order-total')).not.toHaveText(before);
        await page.locator('#demo-approve').click();
        await expect(page.locator('.demo-approved')).toBeVisible();
        await page.goto('/campus.html#credits');
        // Usó los 195 y la compra nueva devuelve el 5 % de lo pagado.
        await expect(page.locator('.credit-history')).toContainText('Usaste créditos en el pedido');
        expect(Number((await page.locator('#credits-balance').textContent()).replace(/\D/g, ''))).toBeLessThan(195);
    });
});

test('sin sesión, el pago no ofrece créditos', async ({ page }) => {
    await page.goto('/checkout.html');
    await page.evaluate(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['biodiversidad'])));
    await page.reload();
    await expect(page.locator('#credits-box')).toBeHidden();
});
