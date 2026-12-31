// Portada, catálogo, ficha del curso, carrito, buscador, organizaciones y menú de la cuenta.
// Lo que depende del servidor (pagos, sesión, catálogo) se prueba con respuestas simuladas: nada sale a internet.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SITE_PHOTOS, srcset } from '../../site/js/photos.js';
import { courses, englishCourses, schools, paths, salesPage, contactInfo, access, rewardRules } from '../../site/js/data.js';

const USER = { id: 'u-1', name: 'Ana Prueba', email: 'ana@ejemplo.com', country: 'CR', createdAt: '2026-12-01T00:00:00Z', missing: [], emailVerified: true, hasPassword: true };
const PAYPAL = { enabled: true, clientId: 'prueba', currency: 'USD', env: 'sandbox' };

// Lo que responde /api/site-data. Por defecto, los pagos apagados: PayPal todavía sin conectar.
const siteData = (edit = () => {}, paypal = { enabled: false, clientId: null, currency: 'USD', env: 'sandbox' }) => {
    const data = structuredClone({
        courses, englishCourses, schools, paths,
        settings: { salesPage, contactInfo, access, discountContactEmail: 'support@solarafieldschool.com' },
        payments: { paypal, demo: false }, rewards: rewardRules, passwordRecovery: true, quickSignIn: []
    });
    edit(data);
    return data;
};
const signedIn = (...enrollments) => ({ user: USER, enrollments, purchases: [], state: {}, rewards: null });

// El sitio cree estar en producción. `answers`: { '/api/ruta' o 'POST /api/ruta': respuesta, código o función }.
async function withServer(page, answers = {}) {
    const known = { '/api/site-data': siteData(), '/api/me': { user: null }, '/api/posts': { posts: [] }, ...answers };
    await page.route((url) => !url.pathname.startsWith('/api/'), async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        return route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
    });
    await page.route('**/api/**', (route) => {
        const { pathname } = new URL(route.request().url());
        const found = known[`${route.request().method()} ${pathname}`] ?? known[pathname];
        const answer = typeof found === 'function' ? found(route) : found;
        if (typeof answer === 'number') return route.fulfill({ status: answer, json: { error: { message: 'El servidor no responde.' } } });
        return route.fulfill(answer ? { json: answer } : { status: 404, json: { error: { message: 'No existe' } } });
    });
    // Para cambiar una respuesta a mitad de la prueba.
    return (path, answer) => { known[path] = answer; };
}

// Al terminar una prueba puede quedar una respuesta simulada a medio enviar: no es un error.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function open(page, path) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
}

async function setLanguage(page, language) {
    await page.locator(`#language-switch [data-value="${language}"]`).dispatchEvent('click'); // en el celular está dentro del menú
    await expect(page.locator('html')).toHaveAttribute('lang', language);
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// Solo lo que se ve: los textos ocultos no cuentan.
const visibleText = (page) => page.locator('body').evaluate((body) => body.innerText);

test('con servidor, a quien no tiene el curso no se le pide ningún video para saber cuánto dura', async ({ page }) => {
    // Una clase con la duración guardada y otra que todavía no la tiene; la segunda es la vista previa gratis.
    const data = siteData(({ courses: [first] }) => Object.assign(first, { durations: [90, null], previews: [false, true] }));
    await withServer(page, { '/api/site-data': data });
    const videos = [];
    page.on('request', (request) => { if (/\.mp4/.test(request.url())) videos.push(request.url().split('/').pop()); });
    await open(page, '/');
    await open(page, '/course.html?course=campo');
    expect(videos.filter((name) => name !== 'campo-2.mp4')).toEqual([]);
    // La que sí puede ver le dice cuánto dura, y se suma a la otra.
    expect(videos).toContain('campo-2.mp4');
    await expect(page.locator('#course-duration')).toHaveText(/^1 min [45]\d s$/);
});

test.describe('pagos por abrir (servidor sin PayPal)', () => {
    test('la ficha muestra el precio, dice que los pagos se abren pronto y deja guardar el curso', { tag: '@esencial' }, async ({ page }) => {
        await withServer(page);
        await open(page, '/course.html?course=campo');
        const buy = page.locator('#buy-now');
        await expect(page.locator('#buy-price')).toHaveText('$39 USD');
        await expect(page.locator('#buy-soon')).toHaveText('Los pagos se abren pronto. Todavía no se puede comprar desde el sitio, pero puedes guardar el curso en tu carrito.');
        await expect(buy).toHaveText('Añadir al carrito');
        await expect(page.locator('#sticky-action')).toHaveText('Añadir al carrito');
        await expect(page.locator('#add-course')).toBeHidden();
        await expect(page.locator('.buy-trust')).toHaveText('El pago será con PayPal · Progreso guardado en tu cuenta');
        expect(await visibleText(page)).not.toMatch(/Matricularme|Pago seguro|vista previa: puedes/);
        // Guardarlo abre el carrito, que dice lo mismo y no promete cobrar.
        await buy.click();
        const cart = page.locator('#cart-dialog');
        await expect(cart).toBeVisible();
        await expect(cart.locator('.muted').first()).toHaveText('Los pagos se abren pronto. Puedes guardar cursos en tu carrito; todavía no se cobra nada.');
        await expect(cart.locator('.cart-row')).toHaveCount(1);
        await expect(page.locator('#checkout')).toHaveText('Ver mi pedido');
        await page.keyboard.press('Escape');
        await expect(buy).toHaveText('Ver mi carrito');
        await expect(buy).toBeFocused();
        await expect(page.locator('#add-course')).toHaveText('En el carrito');
        // Sin sesión se puede ver el pedido: todavía no hay nada que pagar.
        await buy.click();
        await page.locator('#checkout').click();
        await expect(page).toHaveURL(/\/checkout\.html$/);
        await expect(page.locator('#order-items')).toContainText('Fundamentos de trabajo de campo');
    });

    test('la portada, el catálogo y Organizaciones no prometen que hoy se puede comprar', async ({ page }) => {
        await withServer(page);
        await open(page, '/');
        // Una nota por curso con precio; «Próximamente» ya dice lo suyo.
        await expect(page.locator('.home-course .pay-soon')).toHaveText(['Los pagos se abren pronto', 'Los pagos se abren pronto']);
        await expect(page.locator('.home-assure li').nth(1)).toHaveText('PayPal: se abre pronto');
        const question = page.locator('#faq details', { hasText: '¿Cómo pago?' });
        await question.locator('summary').click();
        await expect(question.locator('p')).toContainText('Los pagos se abren pronto: todavía no se puede comprar, pero puedes guardar cursos en tu carrito.');
        await expect(question.locator('p')).not.toContainText('vista previa');
        await open(page, '/catalog.html');
        await expect(page.locator('.cat-access')).toHaveText('Los pagos se abren pronto · Acceso inmediato con convenio');
        await expect(page.locator('.course-row .pay-soon')).toHaveCount(2);
        await open(page, '/organizations.html');
        await expect(page.locator('.org-today-lead')).toContainText('Los pagos en línea se abren pronto');
        await expect(page.locator('.org-today .org-points li').first()).toContainText('Los pagos con PayPal se abren pronto');
    });

    test('la ficha ofrece qué leer mientras tanto en computadora; en el celular no, y si ya es tuyo tampoco', async ({ page }) => {
        const answer = await withServer(page, { '/api/posts': { posts: [{ id: 'cuaderno-de-campo', topic: 'campo', image: 'field', course_id: 'campo', title_es: 'Cómo empezar un cuaderno de campo', excerpt_es: 'Qué anotar.', body_es: 'Texto.', published_at: '2026-12-15' }] } });
        await page.setViewportSize({ width: 1440, height: 900 });
        await open(page, '/course.html?course=campo');
        await expect(page.locator('#course-wait')).toBeVisible();
        await expect(page.locator('#course-wait a')).not.toHaveCount(0);
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('#course-wait')).toBeHidden();
        await page.setViewportSize({ width: 1440, height: 900 });
        await expect(page.locator('#course-wait')).toBeVisible();
        answer('/api/me', signedIn({ course: 'campo', source: 'purchase' }));
        await page.reload();
        await expect(page.locator('#buy-price')).toHaveText('✓ Ya lo tienes');
        await expect(page.locator('#course-wait')).toBeHidden();
    });

    test('la descripción de Organizaciones no promete una compra que todavía no se puede hacer', async ({ page }) => {
        await page.goto('/organizations.html');
        for (const tag of ['meta[name="description"]', 'meta[property="og:description"]']) await expect(page.locator(tag)).not.toHaveAttribute('content', /today|hoy/i);
    });

    test('también en inglés, y al cambiar de idioma sin recargar', async ({ page }) => {
        await withServer(page);
        await open(page, '/course.html?course=campo');
        await setLanguage(page, 'en');
        await expect(page.locator('#buy-soon')).toHaveText('Payments open soon. You can’t buy on the site yet, but you can save the course in your cart.');
        await expect(page.locator('#buy-now')).toHaveText('Add to cart');
        await expect(page.locator('.buy-trust')).toHaveText('Payment will be with PayPal · Progress saved in your account');
        await page.locator('#buy-now').click();
        await expect(page.locator('#cart-dialog .muted').first()).toHaveText('Payments open soon. You can save courses in your cart; nothing is charged yet.');
        await expect(page.locator('#checkout')).toHaveText('View my order');
        await open(page, '/');
        await expect(page.locator('.home-course .pay-soon').first()).toHaveText('Payments open soon');
        await expect(page.locator('.home-assure li').nth(1)).toHaveText('PayPal: opening soon');
    });

    test('quien ya tiene el curso no ve avisos de pago', async ({ page }) => {
        await withServer(page, { '/api/me': signedIn({ course: 'campo', source: 'purchase' }, { course: 'biodiversidad', source: 'purchase' }) });
        await open(page, '/course.html?course=campo');
        await expect(page.locator('#buy-price')).toHaveText('✓ Ya lo tienes');
        await expect(page.locator('#buy-soon')).toHaveCount(0);
        await open(page, '/catalog.html');
        await expect(page.locator('.course-row .pay-soon')).toHaveCount(0);
    });
});

test('PayPal activo: se compra como siempre y no queda ningún texto que diga lo contrario', { tag: '@esencial' }, async ({ page }) => {
    await withServer(page, { '/api/site-data': siteData(undefined, PAYPAL) });
    const never = /se abren pronto|todavía no se puede comprar|todavía no están activos|vista previa: puedes/i;
    await open(page, '/course.html?course=campo');
    await expect(page.locator('#buy-now')).toHaveText(/^Matricularme/);
    await expect(page.locator('.buy-trust')).toHaveText('Pago seguro con PayPal · Progreso guardado en tu cuenta');
    expect(await visibleText(page)).not.toMatch(never);
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-dialog')).toBeVisible();
    await expect(page.locator('#cart-dialog .muted').first()).toBeHidden();
    await expect(page.locator('#checkout')).toHaveText('Ir a pagar');
    expect(await visibleText(page)).not.toMatch(never);
    for (const path of ['/', '/catalog.html', '/organizations.html']) {
        await open(page, path);
        await page.locator('details').evaluateAll((all) => all.forEach((details) => { details.open = true; }));
        expect(await visibleText(page), path).not.toMatch(never);
    }
});

test('demostración: los textos de pago siguen siendo los de siempre', async ({ page }) => {
    await open(page, '/course.html?course=campo');
    await expect(page.locator('#buy-now')).toHaveText(/^Matricularme/);
    await expect(page.locator('.buy-trust')).toHaveText('Pago seguro con PayPal · Progreso guardado en tu cuenta');
    await expect(page.locator('#buy-soon')).toHaveCount(0);
    await page.locator('#add-course').click();
    await expect(page.locator('#cart-dialog .muted').first()).toHaveText('Los pagos todavía no están activos. No se realizará ningún cobro.');
    await expect(page.locator('#checkout')).toHaveText('Ir a pagar');
    await open(page, '/');
    await expect(page.locator('.pay-soon')).toHaveCount(0);
    const question = page.locator('#faq details', { hasText: '¿Cómo pago?' });
    await question.locator('summary').click();
    await expect(question.locator('p')).toContainText('Por ahora el pago está en vista previa: puedes recorrer los pasos, pero no se cobra nada.');
});

test('catálogo que no carga: se avisa, no se afirma nada de los pagos y se puede volver a intentar', { tag: '@esencial' }, async ({ page }) => {
    const answer = await withServer(page, { '/api/site-data': 500 });
    for (const path of ['/', '/catalog.html', '/course.html?course=campo', '/checkout.html']) {
        await open(page, path);
        await expect(page.locator('.load-notice'), path).toContainText('No pudimos cargar los cursos.');
        await expect(page.locator('.pay-soon'), path).toHaveCount(0);
    }
    // Un curso que no está en los datos fijos: puede existir, así que no se dice «no encontrado».
    await open(page, '/course.html?course=curso-nuevo');
    await expect(page.locator('#course-missing h1')).toHaveText('No pudimos cargar el curso');
    await expect(page).toHaveTitle('No pudimos cargar el curso | Solara');
    // Donde no hay cursos no hace falta el aviso.
    await open(page, '/privacy.html');
    await expect(page.locator('.load-notice')).toHaveCount(0);
    await open(page, '/catalog.html');
    // Hasta que salga el aviso, el sitio puede estar pidiendo el catálogo por segunda vez.
    await expect(page.locator('.load-notice')).toBeVisible();
    answer('/api/site-data', siteData());
    await page.getByRole('button', { name: 'Volver a intentarlo' }).click();
    await expect(page.locator('.course-row')).toHaveCount(courses.length);
    await expect(page.locator('.load-notice')).toHaveCount(0);
});

test.describe('niveles, precios y textos que vienen del servidor', () => {
    test('nivel Avanzado y precio con centavos se ven igual en todas partes', async ({ page }) => {
        await withServer(page, { '/api/site-data': siteData((data) => Object.assign(data.courses[0], { level: 'Avanzado', price: 29.5 })) });
        await open(page, '/course.html?course=campo');
        await expect(page.locator('#course-level')).toHaveText('Avanzado');
        await expect(page.locator('#buy-price')).toHaveText('$29,50 USD');
        await page.locator('#buy-now').click();
        await expect(page.locator('.cart-info small')).toHaveText('Avanzado · 2 clases');
        await expect(page.locator('.cart-total-amount')).toHaveText('$29,50 USD');
        await open(page, '/');
        await expect(page.locator('.home-course-price').first()).toHaveText('$29,50 USD');
        const level = page.locator('#level-filter [data-level="Avanzado"]');
        await level.click();
        await expect(page.locator('.home-course')).toHaveCount(1);
        await open(page, '/catalog.html');
        await page.locator('#catalog-toggle').click();
        await page.selectOption('#catalog-level', 'Avanzado');
        await expect(page.locator('.course-row')).toHaveCount(1);
        await setLanguage(page, 'en');
        await expect(page.locator('#catalog-level option')).toHaveText(['All levels', 'Beginner', 'Intermediate', 'Advanced']);
        await expect(page.locator('.course-row-price')).toHaveText('$29.50 USD');
    });

    test('sin cursos avanzados no se ofrece ese nivel, y uno desconocido no se inventa', async ({ page }) => {
        await withServer(page, { '/api/site-data': siteData((data) => { data.courses[0].level = 'Otro'; }) });
        await open(page, '/');
        await expect(page.locator('#level-filter [data-level="Avanzado"]')).toBeHidden();
        await open(page, '/catalog.html');
        await expect(page.locator('#catalog-level option')).toHaveText(['Todos los niveles', 'Inicial', 'Intermedio']);
        await open(page, '/course.html?course=campo');
        await expect(page.locator('#course-level')).toHaveText('Nivel por definir');
    });

    test('los cuatro niveles caben en la portada a 320 px, en los dos idiomas', async ({ page }) => {
        await withServer(page, { '/api/site-data': siteData((data) => { data.courses[1].level = 'Avanzado'; }) });
        await page.setViewportSize({ width: 320, height: 700 });
        await open(page, '/');
        for (const language of ['es', 'en']) {
            if (language === 'en') await setLanguage(page, 'en');
            await expect(page.locator('#level-filter [data-level="Avanzado"]')).toBeVisible();
            const edges = await page.locator('#level-filter button').evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().right)));
            expect(Math.max(...edges), language).toBeLessThanOrEqual(300);
            expect(await overflow(page), language).toBe(0);
        }
    });

    test('el HTML dentro de un título o una descripción se ve como texto, nunca se ejecuta', { tag: '@esencial' }, async ({ page }) => {
        const trap = '<img src="x" onerror="window.atrapado = true" data-trampa> "Campo"';
        await withServer(page, { '/api/site-data': siteData((data) => {
            for (const text of [data.courses[0], data.englishCourses.campo]) Object.assign(text, { title: trap, description: trap });
        }) });
        await open(page, '/course.html?course=campo');
        await page.locator('#buy-now').click();
        await expect(page.locator('.cart-info strong')).toHaveText(trap);
        await expect(page.locator('.cart-remove')).toHaveAttribute('aria-label', `Quitar ${trap}`);
        for (const path of [null, '/', '/catalog.html']) {
            if (path) await open(page, path);
            await expect(page.locator('[data-trampa]')).toHaveCount(0);
            expect(await page.evaluate(() => window.atrapado)).toBeUndefined();
        }
    });
});

test.describe('beca', () => {
    const scholarship = async (page, course) => {
        await withServer(page, { '/api/me': signedIn(), 'POST /api/me/scholarship': { course, institution: 'Colegio Prueba' } });
        await open(page, `/course.html?course=${course}`);
        await page.locator('#buy-now').click();
        await page.keyboard.press('Escape');
        await expect(page.locator('#cart-count')).toHaveText('1');
        await page.locator('#scholarship-toggle').click();
        await page.fill('#scholarship-code', 'BECA-1');
        await page.locator('#scholarship-form button').click();
    };

    test('curso disponible: queda tuyo al momento, sale del carrito y la tarjeta deja de ofrecer la compra', { tag: '@esencial' }, async ({ page }) => {
        await scholarship(page, 'campo');
        const next = page.locator('#buy-message a');
        await expect(page.locator('#buy-message')).toContainText('¡Listo! Tu beca de Colegio Prueba te da acceso a este curso.');
        await expect(next).toHaveText('Empezar la clase 1');
        await expect(next).toHaveAttribute('href', './campus.html#course/campo/1');
        await expect(next).toBeFocused();
        await expect(page.locator('#buy-price')).toHaveText('✓ Ya lo tienes');
        await expect(page.locator('#buy-now')).toHaveText('Empezar la clase 1');
        await expect(page.locator('#buy-soon')).toHaveCount(0);
        await expect(page.locator('#scholarship-form')).toBeHidden();
        await expect(page.locator('#cart-count')).toHaveText('0');
    });

    test('Early Bird: dice cuándo abren las clases y lleva a «Mis cursos», no a una clase cerrada', async ({ page }) => {
        await scholarship(page, 'biodiversidad');
        await expect(page.locator('#buy-message')).toContainText(/Las clases se abren el \d{1,2} de \p{L}+ de \d{4}\./u);
        await expect(page.locator('#buy-message a')).toHaveText('Ver en mi campus');
        await expect(page.locator('#buy-message a')).toHaveAttribute('href', './campus.html#courses');
        await expect(page.locator('#buy-price')).toHaveText('✓ Reservado');
    });
});

test('curso comprado desde otro dispositivo: la ficha y el carrito se ponen al día sin recargar', async ({ page }) => {
    const answer = await withServer(page, { '/api/me': signedIn() });
    await open(page, '/course.html?course=campo');
    await page.locator('#buy-now').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#cart-count')).toHaveText('1');
    answer('/api/me', signedIn({ course: 'campo', source: 'purchase', order: 'SOL-1' }));
    await page.evaluate(async () => (await import('./js/backend.js')).refreshAccount());
    await expect(page.locator('#buy-price')).toHaveText('✓ Ya lo tienes');
    await expect(page.locator('#course-progress-card')).toContainText('Tu progreso');
    await expect(page.locator('#cart-count')).toHaveText('0');
});

test.describe('ficha: tarjeta de avance', () => {
    const withSample = siteData((data) => { data.courses[0].previews = [true, false]; });

    test('sin el curso y sin clase de muestra, no aparece', async ({ page }) => {
        await withServer(page);
        await open(page, '/course.html?course=campo');
        await expect(page.locator('#course-progress-card')).toBeHidden();
    });

    test('sin el curso, ofrece la clase de muestra y la reproduce en la misma página', async ({ page }) => {
        await withServer(page, { '/api/site-data': withSample });
        await open(page, '/course.html?course=campo');
        const card = page.locator('#course-progress-card');
        await expect(card).toContainText('Clase de muestra');
        await expect(card).not.toContainText('Tu progreso');
        await card.getByRole('button', { name: 'Ver clase de muestra' }).click();
        await expect(page.locator('#lesson-preview video')).toBeVisible();
        await expect(page).toHaveURL(/course\.html\?course=campo$/);
    });

    test('con el curso, muestra el avance guardado en la cuenta', async ({ page }) => {
        await withServer(page, { '/api/site-data': withSample, '/api/me': signedIn({ course: 'campo', source: 'purchase' }) });
        await open(page, '/course.html?course=campo');
        const card = page.locator('#course-progress-card');
        await expect(card).toContainText('Tu progreso');
        await expect(card.locator('.cpc-note')).toContainText('Se guarda en tu cuenta.');
        await expect(card.getByRole('link', { name: 'Empezar clase 1' })).toHaveAttribute('href', './campus.html#course/campo/1');
    });
});

test('curso inexistente: el título de la pestaña cambia con el idioma', async ({ page }) => {
    await open(page, '/course.html?course=no-existe');
    await expect(page).toHaveTitle('Curso no encontrado | Solara');
    await setLanguage(page, 'en');
    await expect(page).toHaveTitle('Course not found | Solara');
});

test('menú principal: marca la página actual también sin «.html» en la dirección', async ({ page }) => {
    for (const [path, name] of [['/catalog', 'Cursos'], ['/catalog.html', 'Cursos'], ['/organizations', 'Organizaciones']]) {
        await open(page, path);
        await expect(page.locator('#main-navigation [aria-current="page"]'), path).toHaveText([name]);
    }
});

test('portada: «1 disponible» en singular', async ({ page }) => {
    await withServer(page);
    await open(page, '/');
    await expect(page.locator('#results')).toHaveText('7 cursos · 1 disponible');
});

test('portada en inglés: «Intermediate» cabe en su columna a cualquier ancho', async ({ page }) => {
    await open(page, '/');
    await setLanguage(page, 'en');
    await expect(page.locator('.home-course-level').nth(1)).toContainText('Intermediate');
    for (const width of [320, 768, 900, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const cut = await page.locator('.home-course-stats dd').evaluateAll((all) => all.filter((value) => value.scrollWidth > value.clientWidth).map((value) => value.textContent));
        expect(cut, `${width} px`).toEqual([]);
        expect(await overflow(page), `${width} px`).toBe(0);
    }
});

test('portada: «Certificado» y «Por curso» no se parten en el celular, tampoco con el texto grande', async ({ page }) => {
    await page.goto('/index.html');
    for (const language of ['es', 'en']) for (const size of ['normal', 'large', 'xlarge']) for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((lang) => document.querySelector(`[data-group="language"] [data-value="${lang}"]`).click(), language);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        const split = await page.evaluate((text) => {
            document.documentElement.dataset.a11yText = text;
            return [...document.querySelectorAll('.home-facts strong')].filter((node) => {
                const range = document.createRange();
                range.selectNodeContents(node);
                return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
            }).map((node) => node.textContent);
        }, size);
        expect(split, `${language} ${size} ${width} px`).toEqual([]);
    }
});

test('ficha de un curso Próximamente: después de pedir el aviso, el botón lo dice y sigue activo', async ({ page }) => {
    await withServer(page, { 'POST /api/courses/sendero/notify': { ok: true }, '/api/me': signedIn(), '/api/site-data': siteData((data) => { Object.assign(data.courses.find((course) => course.id === 'sendero'), { state: 'soon', price: null }); }) });
    await open(page, '/course.html?course=sendero');
    const button = page.locator('#buy-now');
    await expect(button).toHaveText('Avísame cuando esté disponible');
    await button.click();
    await page.locator('#notify-form [name=consent]').check();
    await page.locator('#notify-form [type=submit]').click();
    await expect(page.locator('.notify-done')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button).toHaveText('Te avisaremos cuando abra');
    await expect(page.locator('#sticky-action')).toHaveText('Te avisaremos');
    await expect(button).toBeEnabled();
    await setLanguage(page, 'en');
    await expect(button).toHaveText('We’ll let you know when it opens');
    await page.reload();
    await expect(button).toHaveText('We’ll let you know when it opens');
});

test('catálogo: fecha estimada con nombre, y sin fecha no se inventa una', async ({ page }) => {
    await withServer(page, { '/api/site-data': siteData((data) => { data.courses.find((course) => course.id === 'sendero').launchDate = '2027-03-01'; }) });
    await open(page, '/catalog.html');
    const note = page.locator('.course-row', { hasText: 'Lectura del paisaje' }).locator('.course-row-note');
    await expect(note).toHaveText('Fecha estimada: 1 de marzo de 2027.');
    await page.unrouteAll();
    await withServer(page, { '/api/site-data': siteData((data) => { data.courses.find((course) => course.id === 'sendero').launchDate = null; }) });
    await open(page, '/catalog.html');
    await expect(note).toHaveText('Estamos preparando este curso.');
});

test('catálogo en el celular: los filtros se abren con un botón y los cursos quedan a la vista', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/catalog.html');
    const toggle = page.locator('#catalog-toggle');
    const filters = page.locator('#catalog-school, #catalog-path, #catalog-level, #catalog-reset, .cat-checks');
    await expect(toggle).toHaveText('Filtros');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    for (const filter of await filters.all()) await expect(filter).toBeHidden();
    await expect(page.locator('#catalog-search')).toBeVisible();
    expect(await page.locator('.course-row').first().evaluate((card) => card.getBoundingClientRect().top)).toBeLessThan(844);
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const filter of await filters.all()) await expect(filter).toBeVisible();
    // Dice cuántos hay puestos, también en inglés y al volver a la página con ellos en la dirección.
    await page.selectOption('#catalog-school', 'biodiversidad');
    await page.selectOption('#catalog-level', 'Intermedio');
    await expect(toggle).toHaveText('Filtros (2)');
    await setLanguage(page, 'en');
    await expect(toggle).toHaveText('Filters (2)');
    await page.reload();
    await expect(toggle).toHaveText('Filters (2)');
    await expect(page.locator('.course-row')).toHaveCount(1);
    await toggle.click();
    await page.locator('#catalog-reset').click();
    await expect(toggle).toHaveText('Filters');
    // Con pantalla angosta o letra grande el botón baja de línea y nada se sale. En pantallas anchas no hace falta.
    for (const [width, scale] of [[320, 100], [320, 175], [390, 175], [640, 100]]) {
        await page.evaluate((value) => localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })), scale);
        await page.setViewportSize({ width, height: 844 });
        await open(page, '/catalog.html');
        await expect(toggle, `${width} px, letra al ${scale} %`).toBeVisible();
        expect(await overflow(page), `${width} px, letra al ${scale} %`).toBe(0);
    }
    await page.evaluate(() => localStorage.removeItem('solara-a11y'));
    await page.setViewportSize({ width: 1024, height: 844 });
    await open(page, '/catalog.html');
    // En pantallas anchas el buscador, la escuela y «Limpiar» están siempre a la vista, y lo demás se abre con «Más filtros».
    await setLanguage(page, 'es');
    await expect(toggle).toHaveText('Más filtros');
    const more = page.locator('#catalog-path, #catalog-level, .cat-checks');
    for (const filter of await page.locator('#catalog-search, #catalog-school, #catalog-reset').all()) await expect(filter).toBeVisible();
    for (const filter of await more.all()) await expect(filter).toBeHidden();
    await toggle.press('Enter');
    for (const filter of await filters.all()) await expect(filter).toBeVisible();
    // Con uno puesto en la dirección, ya están abiertos y el botón dice cuántos.
    await open(page, '/catalog.html?level=Intermedio');
    await expect(page.locator('#catalog-level')).toHaveValue('Intermedio');
    await expect(page.locator('#catalog-level')).toBeVisible();
    await expect(toggle).toHaveText('Más filtros (1)');
});

test('catálogo: las escuelas sin cursos dicen «Próximamente» y al elegirlas no parecen un error', async ({ page }) => {
    // Hoy todas las escuelas tienen un curso: aquí se quitan los de dos.
    const empty = ['outdoor-skills', 'camp-management'];
    await withServer(page, { '/api/site-data': siteData((data) => { data.courses = data.courses.filter((course) => !empty.includes(course.topic)); }) });
    await open(page, '/catalog.html');
    const school = page.locator('#catalog-school');
    const soon = schools.filter(({ topic }) => empty.includes(topic));
    expect(soon).toHaveLength(2);
    expect(await school.locator('option', { hasText: 'Próximamente' }).evaluateAll((options) => options.map((option) => option.value))).toEqual(soon.map(({ id }) => id));
    await school.selectOption(soon[0].id);
    // La cabecera de la escuela lo dice; no sale el aviso de «ningún curso coincide».
    await expect(page.locator('.cat-school')).toContainText('Todavía sin cursos abiertos');
    await expect(page.locator('.cat-empty')).toHaveCount(0);
    await setLanguage(page, 'en');
    await expect(school.locator('option', { hasText: 'Coming soon' })).toHaveCount(soon.length);
});

test.describe('buscador', () => {
    test('Escape cierra también desde los botones del panel, y «Cerrar» lo deja cerrado', async ({ page }) => {
        await open(page, '/catalog.html');
        const input = page.locator('#search-input');
        const panel = page.locator('#search-panel');
        await input.click();
        await input.fill('biodiversidad');
        await expect(panel).toBeVisible();
        await panel.locator('.d-search-close').focus();
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
        await expect(input).toBeFocused();
        await input.press('ArrowDown');
        await expect(panel).toBeVisible();
        await panel.locator('.d-search-close').click();
        await expect(panel).toBeHidden();
        await expect(input).toHaveValue('biodiversidad');
    });

    test('se encuentra dónde verificar un certificado y dónde usar una beca, en los dos idiomas', async ({ page }) => {
        await open(page, '/organizations.html');
        await expect(page.locator('.org-points a[href="./certificate.html"]')).toHaveText(['Ver cómo se comprueba', 'Verificar un certificado']);
        await expect(page.locator('#site-footer a[href="./certificate.html"]')).toHaveText('Verificar un certificado');
        const input = page.locator('#search-input');
        const first = page.locator('#search-option-0');
        await input.click();
        for (const word of ['verify', 'verificar', 'folio', 'certificate', 'certificado']) {
            await input.fill(word);
            await expect(first, word).toHaveAttribute('href', './certificate.html');
        }
        for (const word of ['scholarship', 'beca', 'becas']) {
            await input.fill(word);
            await expect(first, word).toHaveAttribute('href', /#scholarship$/);
        }
        // Buscar el curso no trae la beca.
        await input.fill('campo');
        await expect(page.locator('#search-panel .d-search-row[href$="#scholarship"]')).toHaveCount(0);
        // Sin sesión, la ficha dice que primero hay que entrar.
        await input.fill('beca');
        await first.click();
        await expect(page.locator('#buy-message')).toContainText('Para usar tu beca, primero inicia sesión.');
        await expect(page.locator('#scholarship-toggle')).toBeInViewport();
    });

    test('el texto de ejemplo nunca se corta: si no cabe, dice «Buscar»', async ({ page }) => {
        await open(page, '/catalog.html');
        const input = page.locator('#search-input');
        const fits = () => input.evaluate((field) => {
            const pen = document.createElement('canvas').getContext('2d');
            const style = getComputedStyle(field);
            pen.font = style.font;
            return pen.measureText(field.placeholder).width <= field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        });
        for (const width of [1280, 1024, 900, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 800 });
            await expect.poll(fits, { message: `${width} px` }).toBe(true);
        }
        await page.setViewportSize({ width: 850, height: 800 });
        await expect(input).toHaveAttribute('placeholder', 'Buscar');
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(input).toHaveAttribute('placeholder', 'Busca cursos, artículos o temas');
    });

    test('blog: el texto de ejemplo cabe en cualquier celular, en los dos idiomas', async ({ page }) => {
        await open(page, '/blog.html');
        const input = page.locator('#blog-search');
        const fits = () => input.evaluate((field) => {
            const pen = document.createElement('canvas').getContext('2d');
            const style = getComputedStyle(field);
            pen.font = style.font;
            return pen.measureText(field.placeholder).width <= field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        });
        for (const [language, short, long] of [['es', 'Buscar artículos', 'Busca artículos, ideas o guías…'], ['en', 'Search articles', 'Search articles, ideas, guides…']]) {
            await page.setViewportSize({ width: 1280, height: 800 });
            await setLanguage(page, language);
            await expect(input).toHaveAttribute('placeholder', long);
            for (const width of [390, 360, 320]) {
                await page.setViewportSize({ width, height: 800 });
                await expect(input).toHaveAttribute('placeholder', short);
                await expect.poll(fits, { message: `${language} ${width} px` }).toBe(true);
            }
        }
    });
});

test.describe('menú de la cuenta', () => {
    const signIn = async (page, path = '/catalog.html') => {
        await page.goto('/privacy.html');
        await page.evaluate(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
        await open(page, path);
    };

    test('sin sesión, el botón es un enlace a iniciar sesión y no hay menú', async ({ page }) => {
        await open(page, '/catalog.html');
        const link = page.locator('#account-link');
        await expect(link).toHaveAttribute('href', './login.html');
        await expect(link).not.toHaveAttribute('aria-expanded');
        await expect(page.locator('#account-menu')).toBeHidden();
    });

    test('con teclado: abre, se recorre con flechas, cierra con Escape y al salir con Tab', { tag: '@esencial' }, async ({ page }) => {
        await signIn(page);
        const link = page.locator('#account-link');
        const menu = page.locator('#account-menu');
        await expect(link).toHaveAttribute('aria-expanded', 'false');
        await expect(link).toHaveAccessibleName(/^Mi campus: menú de la cuenta/);
        await link.focus();
        await page.keyboard.press('Enter');
        await expect(menu).toBeVisible();
        await expect(link).toHaveAttribute('aria-expanded', 'true');
        await expect(menu.getByRole('link')).toHaveText(['Mi campus', 'Mis cursos', /^Notificaciones/, 'Mis créditos', 'Pagos y facturación', 'Mi perfil']);
        await expect(menu.getByRole('link', { name: 'Mi campus' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('link', { name: 'Mis cursos' })).toBeFocused();
        await page.keyboard.press('End');
        await expect(menu.getByRole('button', { name: 'Cerrar sesión' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(link).toBeFocused();
        await page.keyboard.press('Space');
        await expect(menu.getByRole('link', { name: 'Mi campus' })).toBeFocused();
        for (let step = 0; step < 7; step += 1) await page.keyboard.press('Tab');
        await expect(menu).toBeHidden();
    });

    test('con el ratón: abre, lleva a cada parte del campus y se cierra al hacer clic afuera', async ({ page }) => {
        await signIn(page, '/blog.html');
        const link = page.locator('#account-link');
        const menu = page.locator('#account-menu');
        await link.click();
        await expect(menu).toBeVisible();
        await page.locator('h1').first().click();
        await expect(menu).toBeHidden();
        await link.click();
        await menu.getByRole('link', { name: 'Mis cursos' }).click();
        await expect(page).toHaveURL(/campus\.html#courses$/);
        await open(page, '/blog.html');
        await link.click();
        await menu.getByRole('link', { name: 'Mi perfil' }).click();
        await expect(page).toHaveURL(/campus\.html#profile$/);
    });

    test('cabe entero a 320 px, con renglones de 44 px', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await signIn(page);
        await page.locator('#account-link').click();
        const box = await page.locator('#account-menu').boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        expect(await overflow(page)).toBe(0);
        const heights = await page.locator('#account-menu :is(a, button)').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
        expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    });

    test('demostración: el botón y el menú dicen cuántas notificaciones faltan por leer, sin haber abierto el campus', async ({ page }) => {
        await signIn(page, '/blog.html');
        const link = page.locator('#account-link');
        await expect(link).toHaveAccessibleName(/^Mi campus: menú de la cuenta, [1-9]\d* sin leer$/);
        const waiting = (await link.getAttribute('aria-label')).split(', ')[1];
        await expect(link).toHaveClass(/has-unread/);
        await link.click();
        await expect(page.getByRole('link', { name: `Notificaciones ${waiting}` })).toBeVisible();
        // Un aviso de la cuenta no cierra el menú que está abierto.
        await page.evaluate(() => dispatchEvent(new CustomEvent('solara:account')));
        await expect(page.locator('#account-menu')).toBeVisible();
        // Es el mismo número que dice la campana del campus.
        await open(page, '/campus.html');
        await expect(page.getByRole('button', { name: `Notificaciones, ${waiting}` })).toBeVisible();
        await open(page, '/blog.html');
        await link.click();
        await page.getByRole('button', { name: 'Cerrar sesión' }).click();
        await expect(link).toHaveAccessibleName('Iniciar sesión');
        await expect(link).not.toHaveClass(/has-unread/);
    });

    test('con servidor, el nombre del botón dice cuántas hay sin leer, en los dos idiomas', async ({ page }) => {
        const answer = await withServer(page, { '/api/me': { ...signedIn(), notifications: { unread: 3 } } });
        await open(page, '/blog.html');
        const link = page.locator('#account-link');
        await expect(link).toHaveAccessibleName('Mi campus: menú de la cuenta, 3 sin leer');
        await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
        await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
        await open(page, '/blog.html');
        await expect(link).toHaveAccessibleName('My campus: account menu, 3 unread');
        answer('/api/me', { ...signedIn(), notifications: { unread: 0 } });
        await open(page, '/blog.html');
        await expect(link).toHaveAccessibleName('My campus: account menu');
    });

    test('cerrar sesión: la página queda abierta, ya sin la cuenta', { tag: '@esencial' }, async ({ page }) => {
        await signIn(page, '/blog.html');
        await page.locator('#account-link').click();
        await page.getByRole('button', { name: 'Cerrar sesión' }).click();
        await expect(page.locator('#account-link')).toHaveText('Iniciar sesión');
        await expect(page).toHaveURL(/blog\.html$/);
    });

    test('si no se pudo cerrar, lo dice y la sesión sigue abierta; al volver a intentar, se cierra', async ({ page }) => {
        const answer = await withServer(page, { '/api/me': signedIn(), 'POST /api/auth/logout': 500 });
        await open(page, '/catalog.html');
        const link = page.locator('#account-link');
        const button = page.getByRole('button', { name: 'Cerrar sesión' });
        await link.click();
        await button.click();
        await expect(page.locator('#account-menu [role="alert"]')).not.toBeEmpty();
        await expect(button).toBeEnabled();
        await expect(link).toHaveText('Mi campus');
        answer('POST /api/auth/logout', { ok: true });
        answer('/api/me', { user: null });
        await button.click();
        await expect(link).toHaveText('Iniciar sesión');
    });
});

test('Ayuda: en un celular, mientras se escribe en un campo queda solo su ícono', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // En esta página no hay texto debajo del botón: llega entero.
    await open(page, '/certificate.html');
    const help = page.locator('.help-bubble');
    const width = () => help.evaluate((button) => Math.round(button.getBoundingClientRect().width));
    const search = page.locator('main .verify-form input').first();
    const whole = await width();
    expect(whole).toBeGreaterThan(80);
    await search.focus();
    await expect.poll(width).toBeLessThan(whole - 30);
    await expect(help).toHaveAccessibleName('Ayuda');
    await search.blur();
    await expect.poll(width).toBe(whole);
    // En una casilla no hay teclado en pantalla: no cambia.
    await page.goto('./login.html#sign-up');
    await page.locator('#signup-first').focus();
    await expect(page.locator('.help-chat')).toHaveClass(/is-small/);
    await page.locator('#signup-first').blur();
    await expect(page.locator('.help-chat')).not.toHaveClass(/is-small/);
    await page.locator('#signup-marketing').focus();
    await expect(page.locator('.help-chat')).not.toHaveClass(/is-small/);
});

test('Ayuda: entero al llegar; al bajar, o si taparía un botón o un texto, queda solo su ícono', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 864 });
    await open(page, '/blog.html');
    const help = page.locator('.help-bubble');
    const width = () => help.evaluate((button) => Math.round(button.getBoundingClientRect().width));
    const whole = await width();
    expect(whole).toBeGreaterThan(80);
    await page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
    await expect.poll(width).toBe(44);
    await expect(help).toHaveAccessibleName('Ayuda');
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(width).toBe(whole);
    // En la verificación de un certificado, a 390 px, no tapa el campo ni el botón.
    await page.setViewportSize({ width: 390, height: 660 });
    await open(page, '/certificate.html');
    const [bubble, button] = await Promise.all([help.boundingBox(), page.locator('#verify-form button').boundingBox()]);
    const clear = bubble.y >= button.y + button.height || bubble.y + bubble.height <= button.y || bubble.width === 44;
    expect(clear).toBe(true);
});

test('el aviso del entorno es una zona con nombre, en los dos idiomas', async ({ page }) => {
    await open(page, '/catalog.html');
    await expect(page.getByRole('complementary', { name: 'Aviso del entorno' })).toContainText('Versión de demostración');
    await setLanguage(page, 'en');
    await expect(page.getByRole('complementary', { name: 'Environment notice' })).toContainText('Demo version');
});

test('garantía predeterminada: los mismos 7 días de las condiciones de uso', async ({ page }) => {
    expect(salesPage.guarantee.days).toBe(7);
    await open(page, '/terms.html');
    await expect(page.locator('main')).toContainText('dentro de los 7 días naturales después de la compra');
});

test('organizaciones: un mensaje para cada tipo de organización, sin salirse a 320 px', async ({ page }) => {
    await open(page, '/organizations.html');
    const kinds = page.locator('.org-kinds li');
    await expect(kinds.locator('strong')).toHaveText(['Campamentos', 'Centros de naturaleza', 'Organizaciones juveniles', 'Escuelas y colegios']);
    expect(new Set(await kinds.locator('span').allTextContents()).size).toBe(4);
    await setLanguage(page, 'en');
    await expect(kinds.locator('strong')).toHaveText(['Camps', 'Nature centers', 'Youth organizations', 'Schools']);
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await overflow(page)).toBe(0);
});

test('fotos: el celular baja copias livianas y una foto subida desde el panel se usa tal cual', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const photos = [];
    page.on('request', (request) => { const { pathname } = new URL(request.url()); if (/\.(jpg|webp)$/.test(pathname)) photos.push(pathname); });
    for (const path of ['/', '/catalog.html', '/blog.html', '/es/courses/observing-biodiversity.html']) {
        photos.length = 0;
        await page.goto(path, { waitUntil: 'networkidle' });
        for (const image of await page.locator('main img[srcset]').all()) if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
        await expect.poll(() => photos.filter((file) => /^\/media\/(480|960)\/.+\.webp$/.test(file)).length, path).toBeGreaterThan(0);
        const originals = photos.filter((file) => Object.hasOwn(SITE_PHOTOS, file.slice('/media/'.length, -'.jpg'.length)));
        expect(originals, `${path}: fotos completas`).toEqual([]);
    }
    await withServer(page, { '/api/site-data': siteData((site) => { site.courses[0].image = 'subida-en-el-panel'; }) });
    await page.route('**/media/subida-en-el-panel.jpg', (route) => route.fulfill({ path: 'site/media/field.jpg' }));
    await page.goto('/catalog.html');
    const uploaded = page.locator('.course-row-media img[src="./media/subida-en-el-panel.jpg"]').first();
    await expect(uploaded).toBeVisible();
    expect(await uploaded.getAttribute('srcset')).toBeNull();
    await context.close();
});

test('portada: las copias escritas en el HTML son las de photos.js', () => {
    const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
    const found = [...html.matchAll(/src="\.\/media\/([a-z-]+)\.jpg" srcset="([^"]+)"/g)];
    expect(found.length).toBe(10);
    for (const [, name, written] of found) expect(written, name).toBe(srcset(name));
});

test('celular de alta densidad: las tarjetas bajan la copia de 960 px, no la de 1280', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const [path, cards] of [['/', '.home-course-media img[srcset], .editorial-card .post-media img'], ['/blog.html', '.editorial-card .post-media img'], ['/catalog.html', '.course-row-media img[srcset]']]) {
        await open(page, path);
        const images = page.locator(cards);
        // Las láminas de los cursos por abrir tienen un solo tamaño (780 px, unos 170 KB): no cuentan aquí.
        expect(await images.count(), path).toBeGreaterThan(1);
        for (const image of await images.all()) {
            await image.scrollIntoViewIfNeeded();
            await expect.poll(() => image.evaluate((node) => node.complete && node.currentSrc.split('/media/')[1]), path).toMatch(/^960\//);
        }
    }
    await context.close();
});

test('las fotos de 404 y Organizaciones se describen en el idioma elegido', async ({ page }) => {
    for (const [path, es] of [['/404.html', 'Puente colgante en el bosque nuboso de Monteverde'], ['/organizations.html', 'Personal de campamento riendo junto a una carpa']]) {
        await open(page, path);
        await expect(page.locator('.org-hero-photo'), path).toHaveAttribute('alt', es);
    }
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    await open(page, '/organizations.html');
    await expect(page.locator('.org-hero-photo')).toHaveAttribute('alt', 'Camp staff laughing next to a tent');
});

test('carrito: sin código, el error sale debajo del campo y nada lo tapa, tampoco con letra grande', async ({ page }) => {
    for (const [width, height, scale] of [[1280, 800, 1], [390, 664, 1], [320, 640, 1.75]]) {
        await page.setViewportSize({ width, height });
        await page.addInitScript(() => localStorage.setItem('solara-demo-cart', JSON.stringify(['campo'])));
        await open(page, '/');
        if (scale > 1) await page.evaluate((size) => { document.documentElement.setAttribute('data-a11y-scale', ''); document.documentElement.style.setProperty('--a11y-scale', size); }, scale);
        await page.locator('#open-cart').click();
        const field = page.locator('#cart-code');
        const free = (node) => node.evaluate((element) => { const box = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(box.left + 12, box.bottom - 4)); });
        await field.focus();
        expect(await free(field), `campo a ${width}`).toBe(true);
        await page.locator('.cart-code button').click();
        await expect(field).toBeFocused();
        await expect(field).toHaveAccessibleDescription(/Escribe un código de descuento\.$/);
        const error = page.locator('#cart-code-error');
        expect((await error.boundingBox()).y - (await field.boundingBox()).y).toBeLessThan(140);
        expect(await free(error), `error a ${width}`).toBe(true);
        await expect(page.locator('#checkout-status')).toBeEmpty();
        await field.fill('A');
        await expect(error).toBeHidden();
    }
});

test('portada: el certificado se promete con su condición, y capacitar al equipo lleva a Organizaciones', async ({ page }) => {
    await open(page, '/');
    const said = await page.locator('body').textContent();
    expect(said).toContain('si el curso tiene examen, apruébalo para recibir tu certificado');
    expect(said).toContain('aprobar su examen si lo tiene, obtienes un certificado');
    await expect(page.locator('.home-xp-items li').nth(1).locator('a')).toHaveAttribute('href', './organizations.html');
    await open(page, '/organizations.html');
    await expect(page.locator('.org-today .org-points')).toContainText('aprobar su examen si lo tiene, recibe su certificado');
});

test('organizaciones: el campamento se dibuja, cambia con el modo de color y se queda quieto con «Reducir animaciones»', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/organizations.html');
    // El texto, los botones, la foto y la lista de personal siguen a la vista, y el dibujo no tapa los botones.
    for (const id of ['#org-title', '.org-hero .org-lead', '.org-facts', '.org-hero-photo', '.org-roster']) await expect(page.locator(id)).toBeVisible();
    await page.locator('.org-hero .org-actions .d-btn').click({ trial: true });
    // La sección que sigue sube y tapa el dibujo, sin dejar un hueco ni crear barra horizontal.
    expect(await page.evaluate(() => document.querySelector('.org-hero').getBoundingClientRect().bottom >= document.querySelector('.org-hero + .org-section').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // El color del suelo, abajo en el centro, y una huella de todo el dibujo.
    const drawing = () => page.locator('.camp-scene canvas').evaluate((canvas) => {
        const small = Object.assign(document.createElement('canvas'), { width: 64, height: 40 });
        const ctx = small.getContext('2d');
        ctx.drawImage(canvas, 0, 0, 64, 40);
        const { data } = ctx.getImageData(0, 0, 64, 40);
        return { light: data.reduce((sum, value) => sum + value, 0) / data.length, print: data.join() };
    });
    const paint = async (theme) => {
        await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
        await page.waitForTimeout(200);
        return drawing();
    };
    const night = await paint('dark');
    const day = await paint('light');
    expect(day.light).toBeGreaterThan(night.light + 40);
    expect((await paint('black')).light).toBeLessThan(night.light);
    const [before] = [await drawing(), await page.waitForTimeout(400)];
    expect((await drawing()).print).toBe(before.print);
    // Con contraste alto y en el celular no se usa.
    await page.evaluate(() => { document.documentElement.dataset.a11yColors = 'contrast'; });
    await expect(page.locator('.camp-scene')).toBeHidden();
    await page.evaluate(() => { delete document.documentElement.dataset.a11yColors; });
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.locator('.camp-scene')).toBeHidden();
    expect(errors).toEqual([]);
});

for (const [place, path, scene] of [['portada', '/', '.home-forest'], ['organizaciones', '/organizations.html', '.camp-scene']]) {
    test(`${place}: el cursor alumbra de noche; en claro y en café es de día y no alumbra, pero mueve las copas`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto(path);
        await page.evaluate(() => document.documentElement.setAttribute('data-a11y-calm', ''));
        // Brillo junto a un punto del dibujo. Quieto, lo único que cambia entre las dos medidas es dónde está el cursor.
        // El punto queda lejos de los rótulos de campo, que salen al acercarse y tienen fondo claro.
        const at = { x: 1180, y: 360 };
        const brightness = async (cursor) => {
            await page.mouse.move(cursor.x, cursor.y);
            await page.waitForTimeout(200);
            return page.locator(`${scene} canvas`).evaluate((canvas, { x, y }) => {
                const dot = Object.assign(document.createElement('canvas'), { width: 20, height: 20 }).getContext('2d');
                const ratio = canvas.width / innerWidth;
                dot.drawImage(canvas, (x - 60) * ratio, (y - 60) * ratio, 120 * ratio, 120 * ratio, 0, 0, 20, 20);
                const { data } = dot.getImageData(0, 0, 20, 20);
                return data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / 1200;
            }, at);
        };
        const gain = async (theme) => {
            await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
            const away = await brightness({ x: 300, y: 700 });
            return await brightness(at) - away;
        };
        expect(await gain('dark')).toBeGreaterThan(8);
        expect(await gain('black')).toBeGreaterThan(8);
        expect(await gain('light')).toBeLessThan(3);
        expect(await gain('brown')).toBeLessThan(3);
        // La brisa: junto al cursor las copas se apartan y se mecen; lejos no.
        const [close, far] = await page.evaluate(async () => {
            const { sway } = await import('./js/hero-brisa.js');
            return [sway({ x: 0, y: 0 }, 60, 0, 1, 0), sway({ x: 0, y: 0 }, 900, 0, 1, 0)];
        });
        expect(close.dx).toBeGreaterThan(3);
        expect(far).toEqual({ dx: 0, dy: 0, turn: 0 });
        expect(errors).toEqual([]);
    });
}

test('portada: el bloque de oportunidades es claro en modo claro, y su texto se lee en los cuatro modos', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/');
    const read = async (theme) => {
        await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
        await page.waitForTimeout(400);
        // El fondo de las filas cambia con una transición: se mide cuando terminó.
        await page.waitForFunction(() => document.getAnimations().every((item) => !(item instanceof CSSTransition) || !item.effect.target?.closest?.('.home-xp')));
        return page.evaluate(() => {
            const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
            const light = (color) => {
                dot.fillStyle = color;
                dot.fillRect(0, 0, 1, 1);
                const [r, g, b] = [...dot.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const one = (selector) => getComputedStyle(document.querySelector(selector));
            const ratio = (text, back) => { const [a, b] = [light(one(text).color), light(one(back).backgroundColor)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
            const row = '.home-xp-items li';
            return {
                list: light(one('.home-xp-list').backgroundColor),
                ratios: [[`${row} a`, row], ['.home-xp-number', row], ['.home-xp-heading', '.home-xp-list'], ['.home-xp-heading > span em', '.home-xp-heading > span'], ['.home-xp-motto', '.home-xp-motto']]
                    .map(([text, back]) => ({ text, ratio: ratio(text, back), color: one(text).color, back: one(back).backgroundColor }))
            };
        });
    };
    for (const theme of ['light', 'dark', 'black', 'brown']) {
        const seen = await read(theme);
        expect(seen.ratios.filter((pair) => pair.ratio < 4.5), theme).toEqual([]);
        if (theme === 'light') expect(seen.list).toBeGreaterThan(0.7);
        else if (theme === 'brown') expect(seen.list).toBeGreaterThan(0.5); // arena: también es un modo claro
        else expect(seen.list, theme).toBeLessThan(0.1);
    }
});

test('pie: el paisaje en vivo se dibuja en los cuatro modos, se mueve, y deja la imagen cuando corresponde', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/privacy.html');
    const art = page.locator('#site-footer .d-footer-art');
    const live = art.locator('canvas');
    const toEnd = () => page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    // Una versión pequeña del dibujo, para comparar.
    const shot = () => live.evaluate((canvas) => {
        const dot = Object.assign(document.createElement('canvas'), { width: 160, height: 43 }).getContext('2d');
        dot.drawImage(canvas, 0, 0, 160, 43);
        return dot.getImageData(0, 0, 160, 43).data.join();
    });
    await toEnd();
    await expect(live).toBeVisible();
    await expect(art.locator('img')).toHaveCSS('opacity', '0');
    // La tierra cubre todo el ancho de abajo: ningún hueco transparente.
    await expect.poll(() => shot().then((data) => { const all = data.split(','); return Array.from({ length: 160 }, (_, x) => Number(all[(36 * 160 + x) * 4 + 3])).every((alpha) => alpha === 255); })).toBe(true);
    // Se mueve; con «Detener animaciones» se queda quieto.
    const first = await shot();
    await expect.poll(async () => (await shot()) !== first).toBe(true);
    await page.evaluate(() => document.documentElement.setAttribute('data-a11y-calm', ''));
    await page.waitForTimeout(300);
    const looks = new Set();
    for (const theme of ['light', 'dark', 'black', 'brown']) {
        await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
        await page.waitForTimeout(300);
        const calm = await shot();
        await page.waitForTimeout(250);
        expect(await shot() === calm, theme).toBe(true);
        looks.add(calm);
    }
    expect(looks.size).toBe(4);
    // Al cambiar de idioma el pie se arma otra vez y sigue con un solo dibujo.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('solara:language')));
    await toEnd();
    await expect(live).toHaveCount(1);
    await expect(live).toBeVisible();
    // Con contraste alto y en el celular se ve la imagen.
    await page.evaluate(() => { document.documentElement.dataset.a11yColors = 'contrast'; });
    await expect(live).toBeHidden();
    await expect(art.locator('img')).toHaveCSS('opacity', '1');
    await page.evaluate(() => { delete document.documentElement.dataset.a11yColors; });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(live).toBeHidden();
    await expect(art.locator('img')).toHaveCSS('opacity', '1');
    // Si en el panel se cambia la imagen del pie, se ve la nueva y no el dibujo.
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.route('**/media/pie-paisaje.jpg', (route) => route.fulfill({ path: 'site/media/paisaje-corcovado.jpg' }));
    await page.reload();
    await toEnd();
    await expect.poll(() => art.locator('img').evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
    await page.waitForTimeout(600);
    await expect(art.locator('canvas')).toHaveCount(0);
    await expect(art.locator('img')).toHaveCSS('opacity', '1');
    expect(errors).toEqual([]);
});

test('dibujos: la portada, Organizaciones y el pie son de la misma familia: mismos verdes en claro, mismos ocres en café', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    // Tono promedio (0 a 360) de la parte con color de un dibujo: a la derecha en las portadas, los potreros en el pie.
    const hue = (selector, zone) => page.locator(selector).evaluate((canvas, [x, y, w, h]) => {
        const dot = Object.assign(document.createElement('canvas'), { width: 40, height: 20 }).getContext('2d');
        dot.drawImage(canvas, x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height, 0, 0, 40, 20);
        const { data } = dot.getImageData(0, 0, 40, 20);
        const [r, g, b] = [0, 1, 2].map((k) => data.reduce((sum, value, i) => (i % 4 === k ? sum + value : sum), 0) / 800);
        const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
        const at = max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min);
        return (at * 60 + 360) % 360;
    }, zone);
    for (const [theme, low, high] of [['light', 80, 150], ['brown', 20, 50]]) {
        const seen = [];
        for (const [path, hero] of [['/', '.home-forest canvas'], ['/organizations.html', '.camp-scene canvas']]) {
            await page.goto(path);
            await page.evaluate((name) => { document.documentElement.setAttribute('data-a11y-calm', ''); document.documentElement.dataset.theme = name; }, theme);
            await page.waitForTimeout(400);
            seen.push(await hue(hero, [0.6, 0.35, 0.38, 0.6]));
        }
        await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
        await expect(page.locator('.d-footer-art canvas')).toBeVisible();
        await page.waitForTimeout(400);
        seen.push(await hue('.d-footer-art canvas', [0.3, 0.72, 0.5, 0.2]));
        for (const value of seen) { expect(value, `${theme}: ${seen}`).toBeGreaterThan(low); expect(value, `${theme}: ${seen}`).toBeLessThan(high); }
        expect(Math.max(...seen) - Math.min(...seen), `${theme}: ${seen}`).toBeLessThan(35);
    }
});
