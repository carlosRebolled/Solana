// Lectura y páginas de apoyo, en la demostración: listas que se marcan, índice, hoja impresa, buscador del blog, carrito vacío y el
// formulario de Organizaciones.
import { test, expect } from '@playwright/test';

const ARTICLE = '/articulo.html?post=salida-de-campo-segura';
const speak = (page, language, extra = {}) => page.addInitScript(([value, store]) => {
    localStorage.setItem('solara-language', JSON.stringify([value]));
    for (const [key, text] of Object.entries(store)) if (localStorage.getItem(key) === null) localStorage.setItem(key, text);
}, [language, extra]);

test('lista del artículo: lo marcado se cuenta, se conserva al volver y en el otro idioma, y se puede deshacer al borrar', async ({ page }) => {
    await speak(page, 'en');
    await page.goto(ARTICLE);
    const checks = page.locator('.article-checks input');
    await expect(checks).toHaveCount(16);
    await checks.nth(0).check();
    await checks.nth(3).check();
    await expect(page.locator('.article-side')).toContainText('2 of 16 done');
    await page.reload();
    await expect(checks.nth(3)).toBeChecked();
    await page.evaluate(() => localStorage.setItem('solara-language', '["es"]'));
    await page.goto('/blog.html');
    await page.addInitScript(() => localStorage.setItem('solara-language', '["es"]'));
    await page.goto(ARTICLE);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(checks.nth(0)).toBeChecked();
    await expect(checks.nth(3)).toBeChecked();
    await page.getByRole('button', { name: 'Quitar marcas' }).click();
    await expect(page.locator('.article-checks input:checked')).toHaveCount(0);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.locator('.article-checks input:checked')).toHaveCount(2);
});

test('índice del artículo: marca la sección que se está leyendo', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await speak(page, 'en');
    await page.goto(ARTICLE);
    const links = page.locator('.article-toc a');
    const last = await links.count() - 1;
    await links.nth(last).click();
    await expect(page.locator('.article-toc a[aria-current]')).toHaveCount(1);
    await expect(links.nth(last)).toHaveAttribute('aria-current', /.+/);
});

test('artículo impreso: solo el texto, sin menú, pie ni botones, con la dirección al final', async ({ page }) => {
    await speak(page, 'en', { 'solara-theme': 'dark' });
    await page.goto(ARTICLE);
    await expect(page.locator('.article-body')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    for (const hidden of ['#site-header', '#site-footer', '.article-side', '.related-posts']) await expect(page.locator(hidden).first(), hidden).toBeHidden();
    await expect(page.locator('.article-print-foot')).toContainText('post=salida-de-campo-segura');
    // Desde el modo oscuro, la tinta sale oscura.
    const ink = await page.locator('.article-body p').first().evaluate((node) => getComputedStyle(node).color.match(/\d+/g).slice(0, 3).map(Number));
    expect(Math.max(...ink)).toBeLessThan(120);
});

test('«Sigue leyendo» lleva la foto de cada artículo', async ({ page }) => {
    await speak(page, 'en');
    await page.goto(ARTICLE);
    const photos = page.locator('.related-posts img');
    await expect(photos.first()).toBeAttached();
    expect(await photos.count()).toBe(await page.locator('.article-more-grid > *').count());
});

test('blog sin resultados: dice qué se buscó, sin interpretar etiquetas, y vuelve a mostrar todo', async ({ page }) => {
    await speak(page, 'en');
    await page.goto('/blog.html');
    await page.fill('#blog-search', 'kayak <b>x</b>');
    await expect(page.locator('.blog-nothing h3')).toHaveText('Nothing about “kayak <b>x</b>”');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.locator('.blog-nothing')).toHaveCount(0);
    await expect(page.locator('#blog-search')).toHaveValue('');
    await expect(page.locator('#blog-search')).toBeFocused();
});

test('carrito vacío: se agrega un curso ahí mismo, y al quitarlo vuelven los cursos', async ({ page }) => {
    await speak(page, 'en');
    await page.goto('/pago.html');
    await expect(page.locator('#checkout-title')).toHaveText('Choose a course to enroll');
    await expect(page.locator('#checkout-form')).toBeHidden();
    await expect(page.locator('#order-total')).toBeHidden();
    await expect(page.locator('.co-steps [aria-current="step"]')).toContainText('Selection');
    // Los que vienen no se ofrecen: todavía no se pueden comprar.
    await expect(page.locator('[data-add-item]')).toHaveCount(2);
    await page.locator('[data-add-item="campo"]').click();
    await expect(page.locator('#checkout-title')).toHaveText('Complete your enrollment');
    await expect(page.locator('#buyer-name')).toBeFocused();
    await expect(page.locator('#order-items li')).toHaveCount(1);
    await expect(page.locator('#order-status')).toHaveText('You added “Fieldwork fundamentals”.');
    await page.locator('[data-remove-item="campo"]').click();
    await expect(page.locator('#empty-cart')).toBeVisible();
    // Lo que se acaba de quitar se dice donde se ve, y el foco pasa al primer curso.
    await expect(page.locator('#order-status')).toBeVisible();
    await expect(page.locator('#order-status')).toContainText('Fieldwork fundamentals');
    await expect(page.locator('[data-add-item="campo"]')).toBeFocused();
});

test.describe('formulario de Organizaciones', () => {
    test('pide los tres datos y dice qué falta en cada uno; en la demostración avisa que no se envió', async ({ page }) => {
        await speak(page, 'en');
        await page.goto('/organizaciones.html');
        await page.locator('.org-hero').getByRole('link', { name: 'Tell us what you need' }).click();
        const form = page.locator('#org-form');
        await expect(form).toBeInViewport();
        await form.getByRole('button', { name: 'Send' }).click();
        await expect(form.locator('[name="kind"]')).toBeFocused();
        await expect(form.locator('[aria-invalid="true"]')).toHaveCount(5);
        await form.getByLabel('Kind of organization').selectOption('school');
        await expect(form.locator('#org-kind-error')).toBeEmpty();
        await form.getByLabel('How many people').selectOption('30');
        await form.getByLabel('Scholarships for students').check();
        await form.getByLabel('Your name').fill('Ana');
        await form.getByLabel('Email').fill('ana@ejemplo.test');
        await expect(form.locator('[aria-invalid]')).toHaveCount(0);
        await form.getByRole('button', { name: 'Send' }).click();
        await expect(page.locator('#org-status')).toContainText('This is a demo');
        await expect(page.locator('#org-status')).toBeFocused();
    });

    test('con servidor llega a Mensajes con su tema y un dato por renglón; si falla, no se pierde lo escrito', async ({ page }) => {
        let status = 500;
        const sent = [];
        await page.route('**/api/**', (route) => {
            if (new URL(route.request().url()).pathname !== '/api/feedback') return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'No encontrado.' } } });
            sent.push(route.request().postDataJSON());
            return route.fulfill({ status, json: { ok: status < 400 } });
        });
        await page.route((url) => url.pathname.endsWith('.html'), async (route) => {
            const response = await route.fetch();
            await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
        });
        await speak(page, 'es');
        await page.goto('/organizaciones.html');
        const form = page.locator('#org-form');
        await form.getByLabel('Tipo de organización').selectOption('camp');
        await form.getByLabel('Cuántas personas').selectOption('10');
        await form.getByLabel('Capacitación de equipos').check();
        await form.getByLabel('Los cursos en línea').check();
        await form.getByLabel('Nombre de la organización (opcional)').fill('Campamento Río');
        await form.getByLabel('Tu nombre').fill('Ana');
        await form.getByLabel('Correo electrónico').fill('ana@ejemplo.test');
        await form.getByRole('button', { name: 'Enviar' }).click();
        await expect(page.locator('#org-status')).toContainText('No se pudo enviar.');
        await expect(form.getByLabel('Tu nombre')).toHaveValue('Ana');
        status = 201;
        await form.getByRole('button', { name: 'Enviar' }).click();
        await expect(page.locator('#org-status')).toHaveText('Recibimos tu mensaje. Te responderemos al correo que dejaste.');
        expect(sent[1]).toMatchObject({ kind: 'pregunta', topic: 'instituciones', name: 'Ana', email: 'ana@ejemplo.test', language: 'es',
            message: 'Tipo de organización: Campamento\nPersonas: Hasta 10\nLes interesa: Capacitación de equipos, Los cursos en línea\nOrganización: Campamento Río' });
        await expect(form.getByLabel('Tu nombre')).toHaveValue('');
    });
});
