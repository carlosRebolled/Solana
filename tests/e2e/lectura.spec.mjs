// Lectura y páginas de apoyo, en la demostración: listas que se marcan, índice, hoja impresa, buscador del blog, carrito vacío y el
// formulario de Organizaciones.
import { test, expect } from '@playwright/test';

const ARTICLE = '/article.html?post=salida-de-campo-segura';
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
    await page.locator('.blog-nothing').getByRole('button', { name: 'Clear search' }).click();
    await expect(page.locator('.blog-nothing')).toHaveCount(0);
    await expect(page.locator('#blog-search')).toHaveValue('');
    await expect(page.locator('#blog-search')).toBeFocused();
});

test('carrito vacío: se agrega un curso ahí mismo, y al quitarlo vuelven los cursos', async ({ page }) => {
    await speak(page, 'en');
    await page.goto('/checkout.html');
    await expect(page.locator('#checkout-title')).toHaveText('Choose a course to enroll');
    await expect(page.locator('#checkout-form')).toBeHidden();
    await expect(page.locator('#order-total')).toBeHidden();
    await expect(page.locator('.co-steps [aria-current="step"]')).toContainText('Selection');
    // Los que vienen no se ofrecen: todavía no se pueden comprar.
    await expect(page.locator('[data-add-item]')).toHaveCount(2);
    await page.locator('[data-add-item="campo"]').click();
    await expect(page.locator('#checkout-title')).toHaveText('Complete your enrollment');
    await expect(page.locator('#summary-title')).toBeFocused();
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
    const card = (form, name) => form.locator('.st-card, .st-chip').filter({ hasText: name });
    const next = (form) => form.locator('[data-step-next]').click();

    test('una pregunta por pantalla: tocar una tarjeta avanza, cada una pide lo suyo y en la demostración avisa que no se envió', { tag: '@esencial' }, async ({ page }) => {
        await speak(page, 'en');
        await page.goto('/organizations.html');
        await page.locator('#main').getByRole('link', { name: 'Tell us what you need' }).click();
        const form = page.locator('#org-form');
        await expect(form).toBeInViewport();
        await expect(form.locator('.st-count')).toHaveText('Step 1 of 5');
        // Nada viene elegido de antemano, y no se pasa sin responder.
        await expect(form.locator('input:checked')).toHaveCount(0);
        await expect(form.getByRole('button', { name: 'Send' })).toBeHidden();
        await next(form);
        await expect(form.locator('#org-kind')).toHaveAttribute('aria-invalid', 'true');
        await expect(form.locator('#org-kind-error')).toHaveText('Choose the kind of organization.');
        await expect(form.locator('[name="kind"]').first()).toBeFocused();
        await card(form, 'School or university').click();
        await expect(form.locator('.st-count')).toHaveText('Step 2 of 5');
        await expect(form.locator('legend:visible')).toBeFocused();
        await expect(form.locator('legend:visible')).toHaveAccessibleDescription('Step 2 of 5');
        await card(form, '11 to 30').click();
        await expect(form.locator('.st-count')).toHaveText('Step 3 of 5');
        // Lo que aún no está listo lo dice en su tarjeta; la capacitación empieza con un piloto.
        await expect(form.locator('#org-interest small:text("Coming soon")')).toHaveCount(1);
        await expect(form.locator('#org-interest small:text("90-day pilot")')).toHaveCount(1);
        await next(form);
        await expect(form.locator('#org-interest-error')).toHaveText('Tick at least one option.');
        await card(form, 'Scholarships for students').click();
        await expect(form.locator('#org-interest-error')).toBeEmpty();
        await next(form);
        await next(form);
        await expect(form.locator('[aria-invalid="true"]')).toHaveCount(2);
        await expect(form.getByLabel('Your name')).toBeFocused();
        await form.getByLabel('Your name').fill('Ana');
        await form.getByLabel('Email').fill('ana@ejemplo.test');
        await expect(form.locator('[aria-invalid]')).toHaveCount(0);
        // «Intro» también avanza, sin enviar a medias.
        await form.getByLabel('Email').press('Enter');
        await expect(form.locator('.st-count')).toHaveText('Step 5 of 5');
        await expect(form.locator('.st-sum dd:nth-of-type(1)')).toHaveText(['School or university', '11 to 30', 'Scholarships for students', 'Ana\nana@ejemplo.test']);
        // «Cambiar» lleva a esa pregunta, y volver a tocar la misma tarjeta también avanza.
        await form.getByRole('button', { name: 'Change: People' }).click();
        await card(form, '11 to 30').click();
        await expect(form.locator('.st-count')).toHaveText('Step 3 of 5');
        await next(form);
        await next(form);
        await form.getByRole('button', { name: 'Send' }).click();
        const done = page.locator('.st-done');
        await expect(done).toContainText('This is a demo');
        await expect(done).toContainText('School or university');
        await expect(done.locator('h3')).toBeFocused();
        await expect(form).toBeHidden();
        // Se puede escribir otra vez, desde el principio y en blanco.
        await done.getByRole('button', { name: 'Send another message' }).click();
        await expect(done).toHaveCount(0);
        await expect(form.locator('.st-count')).toHaveText('Step 1 of 5');
        await expect(form.locator('input:checked')).toHaveCount(0);
    });

    test('con el teclado, las flechas recorren sin avanzar; lo respondido sigue al cambiar de idioma y al recargar, sin guardar nombre ni correo', async ({ page }) => {
        await speak(page, 'en');
        await page.goto('/organizations.html');
        const form = page.locator('#org-form');
        const count = form.locator('.st-count');
        await form.locator('[name="kind"]').first().focus();
        await page.keyboard.press('Space');
        await page.keyboard.press('ArrowDown');
        await expect(form.locator('[name="kind"][value="nature"]')).toBeChecked();
        await page.waitForTimeout(350); // más de lo que espera una tarjeta tocada
        await expect(count).toHaveText('Step 1 of 5');
        await page.keyboard.press('Enter');
        await card(form, 'Up to 10').click();
        await card(form, 'Staff training').click();
        await next(form);
        await form.getByLabel('Your name').fill('Ana Solís');
        await form.getByLabel('Email').fill('ana');
        await form.getByLabel('Your name').focus();
        // Al salir del campo se avisa ahí mismo, sin quitarle el foco a quien ya escribe en otro.
        await expect(form.getByLabel('Email')).toHaveAccessibleDescription('Enter an email like name@domain.com.');
        await expect(form.getByLabel('Your name')).toBeFocused();
        await page.evaluate(() => { const box = document.getElementById('language'); box.value = 'es'; box.dispatchEvent(new Event('change', { bubbles: true })); });
        await expect(count).toHaveText('Paso 4 de 5');
        await expect(form.getByLabel('Tu nombre')).toHaveValue('Ana Solís');
        await expect(form.getByLabel('Correo electrónico')).toHaveAccessibleDescription('Escribe un correo como nombre@dominio.com.');
        expect(await page.evaluate(() => sessionStorage.getItem('solara-feedback-draft'))).not.toContain('Ana');
        await page.reload();
        await expect(count).toHaveText('Step 4 of 5'); // la prueba vuelve a elegir inglés en cada carga
        await expect(form.getByLabel('Your name')).toHaveValue('');
        await form.locator('[data-step-back]').click();
        await expect(form.locator('[name="interest"][value="training"]')).toBeChecked();
    });

    test('«Preguntar por las becas» llega con esa respuesta marcada', async ({ page }) => {
        await speak(page, 'es');
        await page.goto('/organizations.html');
        await page.getByRole('link', { name: 'Preguntar por las becas' }).click();
        await expect(page.locator('#org-form [name="interest"]:checked')).toHaveValue('scholarships');
        await expect(page.locator('#org-form .st-count')).toHaveText('Paso 1 de 5');
    });

    test('después de enviar se ve el título de la confirmación, debajo de la barra, y los enlaces al formulario empiezan otro mensaje', async ({ page }) => {
        for (const [width, height, big] of [[390, 664], [1280, 600], [320, 640, true]]) {
            await page.setViewportSize({ width, height });
            await speak(page, 'es');
            await page.goto('/organizations.html');
            if (big) await page.evaluate(() => { document.documentElement.setAttribute('data-a11y-scale', ''); document.documentElement.style.setProperty('--a11y-scale', '1.75'); });
            const form = page.locator('#org-form');
            const bar = async () => { const box = await page.locator('.d-top').boundingBox(); return box.y + box.height; };
            await card(form, 'Campamento').click();
            await card(form, 'Hasta 10').click();
            await expect(form.locator('.st-count')).toHaveText('Paso 3 de 5');
            expect((await form.locator('.st-count').boundingBox()).y, `contador a ${width}`).toBeGreaterThanOrEqual(await bar());
            await card(form, 'Los cursos en línea').click();
            await next(form);
            await form.getByLabel('Tu nombre').fill('Ana');
            await form.getByLabel('Correo electrónico').fill('ana@ejemplo.test');
            await next(form);
            await form.getByRole('button', { name: 'Enviar' }).click();
            const title = page.locator('.st-done h3');
            await expect(title).toBeFocused();
            const box = await title.boundingBox();
            expect(box.y, `título a ${width}`).toBeGreaterThanOrEqual(await bar());
            expect(box.y + box.height, `título a ${width}`).toBeLessThanOrEqual(height);
        }
        const form = page.locator('#org-form');
        await page.getByRole('link', { name: 'Preguntar por las becas' }).click();
        await expect(page.locator('.st-done')).toHaveCount(0);
        await expect(form.locator('.st-count')).toBeInViewport();
        await expect(form.locator('[name="interest"]:checked')).toHaveValue('scholarships');
        await expect(form.getByLabel('Tu nombre')).toHaveValue('');
    });

    test('un correo mal escrito no se queda con el toque en «Atrás»', async ({ page }) => {
        await speak(page, 'es');
        await page.goto('/organizations.html');
        const form = page.locator('#org-form');
        await card(form, 'Campamento').click();
        await card(form, 'Hasta 10').click();
        await card(form, 'Los cursos en línea').click();
        await next(form);
        await form.getByLabel('Correo electrónico').fill('ana@');
        const back = await form.locator('[data-step-back]').boundingBox();
        await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(250);
        await page.mouse.up();
        await expect(form.locator('.st-count')).toHaveText('Paso 3 de 5');
    });

    test('sin JavaScript se ve entero y da el correo', async ({ browser, baseURL }) => {
        const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
        const page = await context.newPage();
        await page.goto('/organizations.html');
        await expect(page.locator('#org-form legend')).toHaveCount(5);
        for (const legend of await page.locator('#org-form legend').all()) await expect(legend).toBeVisible();
        await expect(page.locator('#org-form noscript a, #org-form p a[href^="mailto:"]').first()).toBeVisible();
        await context.close();
    });

    test('con servidor llega a Mensajes con su tema y un dato por renglón; si falla, no se pierde lo escrito', { tag: '@esencial' }, async ({ page }) => {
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
        await page.goto('/organizations.html');
        const form = page.locator('#org-form');
        await card(form, 'Campamento').click();
        await card(form, 'Hasta 10').click();
        await form.getByLabel('Capacitación de equipos').check();
        await form.getByLabel('Los cursos en línea').check();
        await next(form);
        await form.getByLabel('Nombre de la organización (opcional)').fill('Campamento Río');
        await form.getByLabel('Tu nombre').fill('Ana');
        await form.getByLabel('Correo electrónico').fill('ana@ejemplo.test');
        await next(form);
        await form.getByRole('button', { name: 'Enviar' }).click();
        await expect(page.locator('#org-status')).toContainText('No se pudo enviar.');
        await expect(form.getByRole('button', { name: 'Enviar' })).toBeEnabled();
        await expect(form.getByLabel('Tu nombre')).toHaveValue('Ana');
        status = 201;
        await form.getByRole('button', { name: 'Enviar' }).click();
        await expect(page.locator('.st-done')).toContainText('Recibimos tu mensaje');
        await expect(page.locator('.st-done')).toContainText('Te responderemos al correo que dejaste.');
        expect(sent[1]).toMatchObject({ kind: 'pregunta', topic: 'instituciones', name: 'Ana', email: 'ana@ejemplo.test', language: 'es',
            message: 'Tipo de organización: Campamento\nPersonas: Hasta 10\nLes interesa: Capacitación de equipos, Los cursos en línea\nOrganización: Campamento Río' });
        expect(await page.evaluate(() => sessionStorage.getItem('solara-feedback-draft'))).toBeNull();
        await page.getByRole('button', { name: 'Enviar otro mensaje' }).click();
        await expect(form.getByLabel('Tu nombre')).toHaveValue('');
    });
});
