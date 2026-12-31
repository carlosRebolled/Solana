// Blog, artículo, «Escríbenos», páginas legales, favoritos y verificación de certificados.
// Las pruebas «con servidor» no levantan el Worker: ponen en el HTML la marca del entorno, como hace él, y
// responden /api/ con los datos fijos de data.js y los artículos de abajo.
import { test, expect } from '@playwright/test';
import * as data from '../../site/js/data.js';

const siteData = {
    courses: data.courses, englishCourses: data.englishCourses, schools: data.schools, paths: data.paths,
    settings: { salesPage: data.salesPage, contactInfo: data.contactInfo, access: data.access, discountContactEmail: '' },
    payments: { paypal: { enabled: false, clientId: null, currency: 'USD' }, demo: false }, rewards: data.rewardRules,
    passwordRecovery: true, quickSignIn: []
};

// Un artículo como lo entrega el servidor. Se publicó a las 9:30 de la noche del 15 en Costa Rica (UTC−6).
const bird = {
    id: 'aves-al-amanecer', topic: 'biodiversidad', image: 'field', course_id: null, published_at: '2026-12-16T03:30:00.000Z',
    title_es: 'Aves al amanecer', title_en: 'Birds at dawn', excerpt_es: 'Qué escuchar en la primera hora de luz.', excerpt_en: 'What to listen for in the first hour of light.',
    body_es: '## Antes de salir\n\nLleva agua.\n\n## En el sendero\n\nCamina despacio.', body_en: '',
    seo_title_es: 'Cómo observar aves al amanecer', seo_title_en: '', seo_description_es: 'Guía corta para escuchar y anotar aves.', seo_description_en: '',
    image_alt_es: 'Un cuaderno "abierto" junto al sendero', image_alt_en: 'An open notebook beside the trail',
    sources: 'Autora de ejemplo (2020). Guía de campo. https://ejemplo.org/aves/Tangara_(ave)?a=1&b=2.\r\n\n- Una fuente <b>sin</b> enlace\njavascript:alert(1)'
};
const plain = { id: 'sin-extras', topic: 'campo', image: 'trail', course_id: 'campo', published_at: '2026-12-10T18:00:00.000Z',
    title_es: 'Artículo anterior', title_en: '', excerpt_es: 'Sin los campos nuevos.', excerpt_en: '', body_es: 'Un solo párrafo.', body_en: '' };

// `posts` es la lista o una función que responde la petición; `head`, etiquetas que el servidor ya escribió.
async function withServer(page, { posts = [bird, plain], head = '' } = {}) {
    await page.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/posts' && typeof posts === 'function') return posts(route);
        if (path === '/api/posts') return route.fulfill({ json: { posts } });
        if (path === '/api/site-data') return route.fulfill({ json: siteData });
        if (path === '/api/me') return route.fulfill({ json: { user: null } });
        if (path === '/api/feedback') return route.fulfill({ status: 201, json: { ok: true } });
        return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'No encontrado.' } } });
    });
    await page.route((url) => /\/$|\.html$/.test(url.pathname), async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        await route.fulfill({ response, body: html.replace('<head>', `<head><meta name="solara-env" content="production">${head}`) });
    });
}

async function setLanguage(page, language) {
    await page.waitForLoadState('networkidle');
    await page.locator(`#language-switch [data-value="${language}"]`).dispatchEvent('click'); // en el celular está dentro del menú
    await expect(page.locator('html')).toHaveAttribute('lang', language);
}

const headContent = (page, selector) => page.$$eval(selector, (nodes) => nodes.map((node) => node.content ?? node.href));

test.describe('blog y artículo', () => {
    test('artículo de la demostración: descripción y dirección canónica propias, en los dos idiomas', { tag: '@esencial' }, async ({ page }) => {
        await page.goto('/article.html?post=cuaderno-de-campo');
        await expect(page.locator('#blog-article h1')).toHaveText('Cómo empezar un cuaderno de campo');
        expect(await headContent(page, 'meta[name="description"]')).toEqual(['Qué anotar, en qué orden y cómo usar tus notas después. Una guía para llenar tu primera página.']);
        expect(await headContent(page, 'link[rel="canonical"]')).toEqual(['https://solarafieldschool.com/article?post=cuaderno-de-campo']);
        await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
        await setLanguage(page, 'en');
        await expect(page).toHaveTitle('How to start a field notebook | Solara');
        expect((await headContent(page, 'meta[name="description"]')).join()).toMatch(/^What to write down/);
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    });

    test('artículo que no existe: lo dice en la pestaña, en el idioma elegido, y no sale en los buscadores', async ({ page }) => {
        await page.goto('/article.html?post=no-existe');
        await expect(page.locator('h1')).toHaveText('Artículo no encontrado');
        await expect(page).toHaveTitle('Artículo no encontrado | Solara');
        expect(await headContent(page, 'meta[name="robots"]')).toEqual(['noindex']);
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
        await setLanguage(page, 'en');
        await expect(page).toHaveTitle('Article not found | Solara');
        await expect(page.locator('meta[name="robots"]')).toHaveCount(1);
    });

    test('título y descripción para buscadores: usa los del panel y las etiquetas que el servidor ya escribió', async ({ page }) => {
        await withServer(page, { head: '<link rel="canonical" href="https://solarafieldschool.com/article?post=aves-al-amanecer">' });
        await page.goto('/article.html?post=aves-al-amanecer');
        await expect(page.locator('#blog-article h1')).toHaveText('Aves al amanecer');
        await expect(page).toHaveTitle('Cómo observar aves al amanecer | Solara');
        expect(await headContent(page, 'meta[name="description"]')).toEqual(['Guía corta para escuchar y anotar aves.']);
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
        // En inglés no hay título ni descripción aparte: valen el título y el resumen en inglés.
        await setLanguage(page, 'en');
        await expect(page).toHaveTitle('Birds at dawn | Solara');
        expect(await headContent(page, 'meta[name="description"]')).toEqual(['What to listen for in the first hour of light.']);
        // Un artículo sin los campos nuevos se ve como antes.
        await page.goto('/article.html?post=sin-extras');
        await expect(page).toHaveTitle('Artículo anterior | Solara');
        await expect(page.locator('.article-cover')).toHaveAttribute('alt', '');
        await expect(page.locator('.article-sources')).toHaveCount(0);
    });

    test('fecha: el día en que se publicó en Costa Rica, no el de UTC', async ({ page }) => {
        await withServer(page);
        await page.goto('/article.html?post=aves-al-amanecer');
        await expect(page.locator('.article-meta time')).toHaveText('15 de diciembre de 2026');
        await expect(page.locator('.article-meta time')).toHaveAttribute('datetime', '2026-12-15');
        await page.goto('/blog.html');
        await expect(page.locator('#blog-featured time')).toHaveText('15 de diciembre de 2026');
        await expect(page.locator('#blog-posts time')).toHaveText('10 de diciembre de 2026');
    });

    test('portada con texto alternativo y «Fuentes» al final, con las direcciones como enlaces seguros', async ({ page }) => {
        await withServer(page);
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/article.html?post=aves-al-amanecer');
        await expect(page.locator('.article-cover')).toHaveAttribute('alt', 'Un cuaderno "abierto" junto al sendero');
        const sources = page.locator('.article-body > :last-child');
        await expect(sources.getByRole('heading', { name: 'Fuentes' })).toBeVisible();
        await expect(sources.locator('li')).toHaveText(['Autora de ejemplo (2020). Guía de campo. https://ejemplo.org/aves/Tangara_(ave)?a=1&b=2.', 'Una fuente <b>sin</b> enlace', 'javascript:alert(1)']);
        // Solo la dirección http es un enlace, sin el punto final de la frase.
        await expect(sources.locator('a')).toHaveCount(1);
        await expect(sources.locator('a')).toHaveAttribute('href', 'https://ejemplo.org/aves/Tangara_(ave)?a=1&b=2');
        await expect(sources.locator('a')).toHaveAttribute('rel', 'noopener nofollow');
        await expect(sources.locator('a')).toHaveAttribute('target', '_blank');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'sin desplazamiento de lado').toBeLessThanOrEqual(0);
        await setLanguage(page, 'en');
        await expect(page.locator('.article-cover')).toHaveAttribute('alt', 'An open notebook beside the trail');
        await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible();
    });

    test('si los artículos no cargan, se dice en la portada, el blog y el artículo, y «Reintentar» vuelve a pedirlos', { tag: '@esencial' }, async ({ page }) => {
        let down = true;
        await withServer(page, { posts: (route) => (down ? route.fulfill({ status: 500, body: '' }) : route.fulfill({ json: { posts: [bird, plain] } })) });
        await page.goto('/');
        await expect(page.locator('#home-posts')).toContainText('No pudimos cargar los artículos. Inténtalo de nuevo.');
        await expect(page.locator('#home-posts [data-posts-retry]')).toBeVisible();
        await page.goto('/blog.html');
        await expect(page.locator('#blog-featured')).toContainText('No pudimos cargar los artículos. Inténtalo de nuevo.');
        await expect(page.locator('#blog-results')).toHaveText('No pudimos cargar los artículos.');
        await page.locator('#blog-search').fill('aves');
        await expect(page.locator('#blog-results')).toHaveText('No pudimos cargar los artículos.');
        // En el artículo no se dice que no existe ni se pide que salga de los buscadores.
        await page.goto('/article.html?post=aves-al-amanecer');
        await expect(page.locator('h1')).toHaveText('No pudimos cargar el artículo');
        await expect(page).toHaveTitle('No pudimos cargar el artículo | Solara');
        await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
        down = false;
        await page.getByRole('button', { name: 'Reintentar' }).click();
        await expect(page.locator('h1')).toHaveText('Aves al amanecer');
    });

    test('blog con un solo artículo: no dice que faltan resultados hasta que alguien busca', async ({ page }) => {
        await withServer(page, { posts: [bird] });
        await page.goto('/blog.html');
        await expect(page.locator('#blog-featured h2')).toHaveText('Aves al amanecer');
        await expect(page.locator('#blog-results')).toHaveText('Pronto publicaremos más artículos.');
        await page.locator('#blog-topics').getByRole('button', { name: 'Educación' }).click();
        await expect(page.locator('#blog-results')).toHaveText('No hay artículos para estos filtros.');
        await page.locator('#blog-topics').getByRole('button', { name: 'Biodiversidad' }).click();
        await expect(page.locator('#blog-posts h3')).toHaveText(['Aves al amanecer']);
    });

    test('blog sin artículos: una sola vez, y sin hablar de filtros', async ({ page }) => {
        await withServer(page, { posts: [] });
        await page.goto('/blog.html');
        await expect(page.locator('#blog-featured')).toHaveText('Todavía no hay artículos publicados.');
        await expect(page.locator('#blog-results')).toHaveText('');
    });

    test('artículo: el lugar del texto se guarda mientras carga, así el pie no salta', async ({ page }) => {
        // El artículo no se dibuja hasta que llega app.js: aquí, cuando la prueba lo suelta.
        let release;
        const arrived = new Promise((resolve) => { release = resolve; });
        await page.route('**/js/app.js', async (route) => { await arrived; await route.continue(); });
        await page.goto('/article.html?post=cuaderno-de-campo', { waitUntil: 'commit' });
        await expect.poll(() => page.evaluate(() => document.querySelector('#site-footer')?.getBoundingClientRect().top >= innerHeight), { message: 'el pie empieza fuera de la pantalla' }).toBe(true);
        await expect(page.locator('#blog-article')).toBeEmpty();
        release();
        await expect(page.locator('.article-cover')).toHaveAttribute('fetchpriority', 'high');
        await page.goto('/blog.html');
        await expect(page.locator('#blog-featured img')).toHaveAttribute('fetchpriority', 'high');
    });

    test('buscador del blog: la equis lo vacía, trae todo de vuelta y deja el foco en el campo', async ({ page }) => {
        await page.goto('/blog.html');
        const clear = page.getByRole('button', { name: 'Borrar la búsqueda' });
        await expect(clear).toBeHidden();
        await page.locator('#blog-search').fill('garrapatas');
        await expect(page.locator('.blog-featured-band')).toBeHidden();
        await clear.click();
        await expect(page.locator('#blog-search')).toHaveValue('');
        await expect(page.locator('#blog-search')).toBeFocused();
        await expect(page.locator('.blog-featured-band')).toBeVisible();
        await expect(clear).toBeHidden();
    });

    test('«Buscar» sigue la curva del campo que lo contiene', async ({ page }) => {
        await page.goto('/blog.html');
        const [field, button] = await Promise.all(['.blog-search', '.blog-search-btn'].map((selector) => page.locator(selector).evaluate((node) => parseFloat(getComputedStyle(node).borderTopRightRadius))));
        expect(button).toBeGreaterThan(0);
        expect(button).toBeLessThan(field);
    });
});

test.describe('artículo sin JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('el aviso se ve sin bajar', async ({ page }) => {
        await page.goto('/article.html?post=cuaderno-de-campo');
        await expect(page.locator('main noscript p')).toHaveText('Enable JavaScript to read this article.');
        await expect(page.locator('main noscript p')).toBeInViewport();
    });
});

test.describe('boletín', () => {
    test('con la sesión abierta: el correo de la cuenta ya está puesto, y después se quita ahí mismo', { tag: '@esencial' }, async ({ page }) => {
        await withServer(page);
        const sent = [];
        let on = false;
        await page.route('**/api/me', (route) => route.fulfill({ json: { user: { id: 'u1', name: 'Ana Mora', email: 'ana@example.com', role: 'student' }, enrollments: [], purchases: [], state: {} } }));
        await page.route('**/api/newsletter', (route) => {
            const method = route.request().method();
            if (method === 'GET') return route.fulfill({ json: { subscribed: on } });
            on = method === 'POST';
            sent.push([method, route.request().postDataJSON()?.email]);
            return route.fulfill({ json: { ok: true, mail: true } });
        });
        await page.goto('/blog.html');
        const [form, own, email] = ['#blog-newsletter', '#newsletter-own', '#newsletter-email'].map((id) => page.locator(id));
        await expect(email).toHaveValue('ana@example.com');
        await expect(page.locator('#newsletter-name')).toHaveValue('Ana Mora');
        await expect(email).not.toBeEditable();
        await expect(page.locator('#newsletter-email-own')).toHaveText('Es el correo de tu cuenta.');
        await form.locator('[name="consent"]').check();
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(own).toContainText('ana@example.com');
        await expect(form).toBeHidden();
        // Al volver a entrar sigue diciendo que está suscrito.
        await page.reload();
        await own.getByRole('button', { name: 'Quitar mi suscripción' }).click();
        await expect(form).toBeVisible();
        await expect(page.locator('#newsletter-message')).toContainText('Ya no recibirás el boletín.');
        await expect(email).toHaveValue('ana@example.com');
        expect(sent).toEqual([['POST', 'ana@example.com'], ['DELETE', undefined]]);
    });

    test('la baja desde un correo se confirma con un botón', async ({ page }) => {
        await page.goto('/blog.html?unsubscribe=abc');
        await expect(page.locator('#blog-newsletter')).toBeHidden();
        const box = page.locator('#newsletter-leave');
        await expect(box).toBeInViewport();
        await box.getByRole('button', { name: 'Darme de baja' }).click();
        await expect(box).toHaveText('Listo. Ya no recibirás el boletín.');
    });

    test('el error queda unido al campo y se quita al corregirlo', async ({ page }) => {
        await page.goto('/blog.html');
        const email = page.locator('#newsletter-email');
        await page.locator('#blog-newsletter [name="name"]').fill('Ana Mora');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(email).toHaveAttribute('aria-invalid', 'true');
        await expect(email).toHaveAccessibleDescription('Escribe un correo válido.');
        await email.fill('persona@example.com');
        await expect(email).not.toHaveAttribute('aria-invalid');
        await expect(email).toHaveAccessibleDescription('');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        const consent = page.locator('#blog-newsletter [name="consent"]');
        await expect(consent).toHaveAccessibleDescription('Marca la casilla para que podamos escribirte.');
        await consent.check();
        await expect(consent).toHaveAccessibleDescription('');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(page.locator('#newsletter-message')).toHaveText('Gracias. Es una demostración: tus datos no se guardaron ni se enviaron.');
    });

    test('dice todo lo que falta a la vez, avisa al salir del correo y lo opcional empieza plegado', async ({ page }) => {
        await page.goto('/blog.html');
        const [email, name, consent] = ['email', 'name', 'consent'].map((field) => page.locator(`#blog-newsletter [name="${field}"]`));
        await expect(page.locator('#blog-newsletter [name="country"]')).toBeHidden();
        await expect(consent).not.toBeChecked();
        await email.fill('persona@');
        await name.focus();
        await expect(email).toHaveAccessibleDescription('Escribe un correo válido.');
        await expect(name, 'el foco se queda donde estaba').toBeFocused();
        await expect(name).not.toHaveAttribute('aria-invalid');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(page.locator('.blog-newsletter-error')).toHaveText(['Escribe un correo válido.', 'Escribe tu nombre.', 'Marca la casilla para que podamos escribirte.']);
        await expect(email).toBeFocused();
    });

    test('con servidor, mientras se envía el botón lo dice, y una falla se explica sin borrar nada', async ({ page }) => {
        await withServer(page);
        let release;
        const wait = new Promise((resolve) => { release = resolve; });
        await page.route('**/api/newsletter', async (route) => { await wait; await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: { code: 'validation', message: 'Revisa tu profesión.', details: { field: 'profession' } } }) }); });
        await page.goto('/blog.html');
        await page.locator('#blog-newsletter [name="name"]').fill('Ana Mora');
        await page.locator('#blog-newsletter [name="consent"]').check();
        await page.locator('#newsletter-email').fill('persona@example.com');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(page.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
        release();
        await expect(page.getByRole('button', { name: 'Suscribirme' })).toBeEnabled();
        await expect(page.locator('#newsletter-message')).not.toBeEmpty();
        await expect(page.locator('#blog-newsletter [name="profession"]')).toBeFocused();
        await expect(page.locator('#newsletter-email')).toHaveValue('persona@example.com');
    });

    test('con servidor guarda los datos de la persona', async ({ page }) => {
        await withServer(page);
        let sent;
        await page.route('**/api/newsletter', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}' }); });
        await page.goto('/blog.html');
        await page.locator('#blog-newsletter [name="name"]').fill('Ana Mora');
        await page.locator('#blog-newsletter [name="consent"]').check();
        await page.locator('#newsletter-email').fill('persona@example.com');
        await page.getByRole('button', { name: 'Suscribirme' }).click();
        await expect(page.locator('#newsletter-message')).toHaveText(/^¡Listo! Te avisaremos por correo cuando haya un artículo nuevo\. .*darte de baja/);
        await expect(page.locator('#newsletter-own')).toBeHidden();
        expect([sent.name, sent.email, sent.consent]).toEqual(['Ana Mora', 'persona@example.com', true]);
    });
});

test.describe('«Escríbenos»', () => {
    // Llena las tres pantallas (qué quieres hacer, el mensaje y cómo responderte) y se queda en la última.
    const next = (form) => form.locator('[data-step-next]').click();
    async function write(form, { kind = 'pregunta', message, email }) {
        await form.locator('.feedback-kind', { hasText: kind }).click();
        await next(form);
        await form.locator('[name="message"]').fill(message);
        await next(form);
        if (email) await form.locator('[name="email"]').fill(email);
    }
    const done = (form) => form.locator('xpath=following-sibling::*[contains(@class, "st-done")]');

    test('con servidor: la respuesta dice si podremos contestar, y el pedido de ejemplo es como los reales', { tag: '@esencial' }, async ({ page }) => {
        await withServer(page);
        await page.goto('/#write-to-us');
        const form = page.locator('#home-feedback form');
        const send = async () => {
            const [request] = await Promise.all([page.waitForRequest('**/api/feedback'), form.locator('.feedback-submit').click()]);
            return request.postDataJSON();
        };
        await expect(form.locator('[name="reference"]')).toHaveAttribute('placeholder', /^Ej\.: SOL-\d{8}-[A-Z0-9]{6}$/);
        await write(form, { message: '¿Los cursos tienen horario fijo?', email: 'persona@example.com' });
        expect(await send()).toMatchObject({ kind: 'pregunta', topic: null, reference: null, email: 'persona@example.com' });
        await expect(done(form).locator('h3')).toHaveText('Recibimos tu mensaje');
        await expect(done(form).locator('h3')).toBeFocused();
        await expect(done(form)).toContainText('Te responderemos al correo que dejaste.');
        await expect(done(form)).toContainText('¿Los cursos tienen horario fijo?');
        // El formulario queda listo para otro mensaje.
        await done(form).getByRole('button', { name: 'Enviar otro mensaje' }).click();
        await expect(form.locator('.st-count')).toHaveText('Paso 1 de 3');
        await expect(form.locator('.feedback-count')).toHaveText('0/1000');
    });

    test('elegir qué quieres hacer no avanza solo: se pasa con «Continuar»', async ({ page }) => {
        await page.goto('/#write-to-us');
        const form = page.locator('#home-feedback form');
        for (const kind of ['Necesito ayuda', 'comentario', 'comentario']) {
            await form.locator('.feedback-kind', { hasText: kind }).click();
            await page.waitForTimeout(400);
            await expect(form.locator('.st-count')).toHaveText('Paso 1 de 3');
        }
        await next(form);
        await expect(form.locator('.st-count')).toHaveText('Paso 2 de 3');
        await expect(form.locator('[name="kind"]:checked')).toHaveValue('comentario');
    });

    test('con la sesión abierta se responde al correo de la cuenta, que ya sale puesto', async ({ page }) => {
        await withServer(page);
        await page.route('**/api/me', (route) => route.fulfill({ json: { user: { id: 'u1', name: 'Ana Mora', email: 'ana@example.com', role: 'student', enrollments: [], orders: [] }, state: {} } }));
        await page.goto('/#write-to-us');
        const form = page.locator('#home-feedback form');
        await write(form, { message: '¿Los cursos tienen horario fijo?' });
        const email = form.locator('[name="email"]');
        await expect(email).toHaveValue('ana@example.com');
        await expect(email).not.toBeEditable();
        await expect(email).toHaveAccessibleDescription('Es el correo de tu cuenta.');
        await setLanguage(page, 'en');
        await expect(email).toHaveValue('ana@example.com');
        const [request] = await Promise.all([page.waitForRequest('**/api/feedback'), form.locator('.feedback-submit').click()]);
        expect(request.postDataJSON()).toMatchObject({ name: 'Ana Mora', email: 'ana@example.com' });
        await done(form).locator('[data-step-again]').click();
        await expect(email).toHaveValue('ana@example.com');
    });

    test('cada error queda unido a su campo y se quita al corregirlo', async ({ page }) => {
        await page.goto('/#write-to-us');
        const form = page.locator('#home-feedback form');
        const [message, email] = ['message', 'email'].map((name) => form.locator(`[name="${name}"]`));
        await next(form);
        await next(form);
        await expect(form.locator('.st-count')).toHaveText('Paso 2 de 3');
        await expect(message).toBeFocused();
        await expect(message).toHaveAttribute('aria-invalid', 'true');
        await expect(message).toHaveAccessibleDescription(/Escribe al menos 10 caracteres/);
        await message.fill('Una pregunta sobre los cursos.');
        await expect(message).not.toHaveAttribute('aria-invalid');
        await next(form);
        await form.locator('.feedback-submit').click();
        await expect(email).toHaveAttribute('aria-invalid', 'true');
        await expect(email).toHaveAccessibleDescription('Escribe tu correo para que podamos responderte.');
        await email.fill('persona@example.com');
        for (const field of [message, email]) await expect(field).not.toHaveAttribute('aria-invalid');
        await expect(email).toHaveAccessibleDescription('');
    });

    test('con servidor, si el catálogo no cargó, el mensaje se envía igual y no dice que es una demostración', async ({ page }) => {
        await withServer(page);
        await page.route('**/api/site-data', (route) => route.fulfill({ status: 500, body: '' }));
        await page.goto('/blog.html');
        await page.locator('.help-bubble').click();
        const form = page.locator('#help-pane-write form');
        await expect(form).not.toContainText('Demostración');
        await write(form, { kind: 'Necesito ayuda', message: 'El catálogo no me carga hoy.', email: 'persona@example.com' });
        await Promise.all([page.waitForRequest('**/api/feedback'), form.locator('.feedback-submit').click()]);
        await expect(done(form)).toContainText('Recibimos tu mensaje');
    });

    for (const [where, route, selector] of [['la portada', '/', '#home-feedback form'], ['la ayuda', '/blog.html', '#help-pane-write form']]) {
        test(`cambiar de idioma no borra lo escrito en ${where}`, async ({ page }) => {
            await page.goto(route);
            const form = page.locator(selector);
            if (route !== '/') await page.locator('.help-bubble').click();
            await form.locator('.feedback-kind', { hasText: 'queja' }).click();
            await next(form);
            await form.locator('.st-chip', { hasText: 'Pagos y precios' }).click();
            await form.locator('[name="reference"]').fill('DEMO-0001');
            await form.locator('[name="message"]').fill('Me cobraron dos veces el curso.');
            await next(form);
            await form.locator('[name="name"]').fill('Ana');
            await form.locator('[name="email"]').fill('correo-mal');
            await form.locator('.feedback-submit').click();
            await expect(form.locator('[name="email"]')).toHaveAccessibleDescription('Revisa el correo: debe verse como nombre@dominio.com.');
            await setLanguage(page, 'en');
            await expect(form.locator('.st-count')).toHaveText('Step 3 of 3');
            await expect(form.locator('.st-sum')).toContainText('Payments and pricing');
            await expect(form.locator('.feedback-submit')).toHaveText('Send complaint');
            await expect(form.locator('.feedback-hint')).toHaveText(/^Explain what happened/);
            await expect(form.locator('[name="kind"]:checked')).toHaveValue('queja');
            await expect(form.locator('[name="topic"]:checked')).toHaveValue('pagos');
            await expect(form.locator('[name="reference"]')).toHaveValue('DEMO-0001');
            await expect(form.locator('[name="message"]')).toHaveValue('Me cobraron dos veces el curso.');
            await expect(form.locator('.feedback-count')).toHaveText('31/1000');
            await expect(form.locator('[name="name"]')).toHaveValue('Ana');
            // El error sigue junto a su campo, ya en inglés.
            await expect(form.locator('[name="email"]')).toHaveAttribute('aria-invalid', 'true');
            await expect(form.locator('[name="email"]')).toHaveAccessibleDescription('Check the email: it should look like name@domain.com.');
            await form.locator('[name="email"]').fill('persona@example.com');
            await setLanguage(page, 'es');
            await expect(form.locator('[name="email"]')).toHaveValue('persona@example.com');
            await expect(form.locator('[name="email"]')).not.toHaveAttribute('aria-invalid');
            await form.locator('[data-step-back]').click();
            await expect(form.locator('[name="reference"]')).toBeVisible();
            // La confirmación también cambia de idioma.
            await next(form);
            await form.locator('.feedback-submit').click();
            await expect(done(form).locator('h3')).toHaveText('Mensaje guardado, sin enviar');
            await setLanguage(page, 'en');
            await expect(done(form).locator('h3')).toHaveText('Message saved, not sent');
            await expect(done(form)).toContainText('I want to make a complaint');
            await expect(form).toBeHidden();
        });
    }

    test('al cambiar de idioma siguen «Enviando…» y el aviso de que no se pudo enviar', async ({ page }) => {
        let answer;
        await withServer(page);
        await page.route('**/api/feedback', (route) => { answer = () => route.fulfill({ status: 500, json: {} }); });
        await page.goto('/');
        const form = page.locator('#home-feedback form');
        await write(form, { kind: 'Necesito ayuda', message: 'El catálogo no me carga hoy.', email: 'persona@example.com' });
        await form.locator('.feedback-submit').click();
        const button = form.locator('.feedback-submit');
        await expect(button).toHaveText('Enviando…');
        // setLanguage espera a que no haya peticiones, y aquí hay una sin responder.
        await page.evaluate(() => { const box = document.getElementById('language'); box.value = 'en'; box.dispatchEvent(new Event('change', { bubbles: true })); });
        await expect(button).toHaveText('Sending…');
        await expect(button).toBeDisabled();
        await answer();
        await expect(button).toHaveText('Ask for help');
        await expect(button).toBeEnabled();
        await expect(form.locator('.feedback-status')).toContainText('It could not be sent.');
        await setLanguage(page, 'es');
        await expect(form.locator('.feedback-status')).toContainText('No se pudo enviar.');
    });

    for (const [where, selector] of [['la portada', '#home-feedback form'], ['la ayuda', '#help-pane-write form']]) {
        test(`después de enviar en ${where}, con letra grande en un celular, se ve el título de la confirmación`, async ({ page }) => {
            await page.setViewportSize({ width: 320, height: 640 });
            await page.goto('/');
            await page.evaluate(() => { document.documentElement.setAttribute('data-a11y-scale', ''); document.documentElement.style.setProperty('--a11y-scale', '1.75'); });
            if (where === 'la ayuda') await page.locator('.help-bubble').click();
            const form = page.locator(selector);
            await write(form, { kind: 'Necesito ayuda', message: 'El catálogo no me carga hoy.', email: 'persona@example.com' });
            await form.locator('.feedback-submit').click();
            const title = done(form).locator('h3');
            await expect(title).toBeFocused();
            // Nada tapa su primer renglón: ni la barra de arriba ni la del panel.
            expect(await title.evaluate((node) => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.left + 6, box.top + 12)); })).toBe(true);
        });
    }

    test('un enlace que abre la Ayuda lleva el foco a la pregunta y lo recibe de vuelta al cerrar', async ({ page }) => {
        await page.goto('/privacy.html');
        const link = page.locator('.legal-body section').filter({ hasText: 'Tus derechos' }).getByRole('link', { name: '«Escríbenos»' });
        await link.press('Enter');
        await expect(page.locator('#help-pane-write [name="topic"]:checked')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('.help-panel')).toBeHidden();
        await expect(link).toBeFocused();
    });

    test('datos personales: tema propio, con el plazo de la política, y se envía con ese tema', async ({ page }) => {
        await withServer(page);
        await page.goto('/privacy.html');
        // Desde la política de privacidad, el formulario se abre con el tema ya elegido.
        await page.locator('.legal-body section').filter({ hasText: 'Tus derechos' }).getByRole('link', { name: '«Escríbenos»' }).click();
        const form = page.locator('#help-pane-write form');
        await expect(form).toBeVisible();
        await expect(form.locator('.st-count')).toHaveText('Paso 2 de 3');
        await expect(form.locator('.st-chip', { has: page.locator(':checked') })).toHaveText('Mis datos personales');
        await expect(form.locator('.feedback-hint')).toBeVisible();
        await expect(form.locator('.feedback-hint')).toHaveText(/ver, corregir o borrar tus datos.*máximo de cinco días hábiles/);
        await form.locator('[name="message"]').fill('Quiero una copia de mis datos.');
        await next(form);
        await form.locator('[name="email"]').fill('persona@example.com');
        const [request] = await Promise.all([page.waitForRequest('**/api/feedback'), form.locator('.feedback-submit').click()]);
        expect(request.postDataJSON()).toMatchObject({ kind: 'pregunta', topic: 'datos personales', email: 'persona@example.com' });
        await expect(done(form)).toContainText('Recibimos tu mensaje');
        // Con otro tema vuelve la pista de siempre.
        await done(form).getByRole('button', { name: 'Enviar otro mensaje' }).click();
        await next(form);
        await form.locator('.st-chip', { hasText: 'Cursos y clases' }).click();
        await expect(form.locator('.feedback-hint')).toHaveText('Pregunta lo que no encontraste en las preguntas frecuentes.');
    });
});

test('datos personales en la demostración: dice que el mensaje no se envía y da el correo', async ({ page }) => {
    await page.goto('/privacy.html');
    await page.locator('.legal-body section').filter({ hasText: 'Tus derechos' }).getByRole('link', { name: '«Escríbenos»' }).click();
    const hint = page.locator('#help-pane-write .feedback-hint');
    await expect(hint).toHaveText(/^En esta demostración el mensaje no se envía\..*privacy@solarafieldschool\.com/);
});

test('certificado: cambiar de idioma conserva el folio escrito y su error', async ({ page }) => {
    await page.goto('/certificate.html');
    await page.locator('#verify-code').fill('SFS-7K3');
    await setLanguage(page, 'en');
    await expect(page.locator('h1')).toHaveText('Verify a certificate');
    await expect(page.locator('#verify-code')).toHaveValue('SFS-7K3');
    await page.locator('#verify-form button').click();
    await setLanguage(page, 'es');
    await expect(page.locator('#verify-code')).toHaveValue('SFS-7K3');
    await expect(page.locator('#verify-code')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#verify-code')).toHaveAccessibleDescription(/^Escribe el folio como aparece/);
    // Al revisar un folio bien escrito, el campo queda con su forma completa y sin error.
    await page.locator('#verify-code').fill('sfs 2222 2222');
    await page.locator('#verify-form button').click();
    await expect(page.locator('.verify-result h2')).toHaveText('No encontramos ese folio');
    await expect(page.locator('#verify-code')).toHaveValue('SFS-2222-2222');
    await expect(page.locator('#verify-code')).not.toHaveAttribute('aria-invalid');
});

test('favoritos sin sesión: «Iniciar sesión» devuelve a la misma página', async ({ page }) => {
    const signInFrom = async (route, heart) => {
        await page.goto(route);
        await page.locator(heart).first().click();
        return page.locator('#fav-login a');
    };
    const back = async (link) => new URL(await link.getAttribute('href'), 'http://x/').searchParams.get('next');
    // Direcciones limpias, como las del servidor: login.js solo vuelve a páginas con «.html».
    expect(await back(await signInFrom('/catalog?school=biodiversidad', '#catalog-results [data-favorite]'))).toBe('./catalog.html?school=biodiversidad');
    expect(await back(await signInFrom('/', '#course-list [data-favorite]'))).toBe('./index.html');
    // La ficha de un curso está en otra carpeta: se vuelve a la ficha general del mismo curso.
    await (await signInFrom('/courses/observing-biodiversity.html', '#related-courses [data-favorite]')).click();
    await page.waitForURL(/\/login\.html/);
    await page.waitForLoadState('networkidle');
    await page.fill('#login-email', 'estudiante@ejemplo.com');
    await page.fill('#login-password', 'demostracion');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page).toHaveURL(/\/course(\.html)?\?course=biodiversidad$/);
    await expect(page.locator('h1:visible')).toHaveText('Observación de biodiversidad');
    // El corazón que se tocó antes de entrar queda guardado, y se dice.
    await expect(page.locator('#fav-login')).toContainText(/está en tus favoritos|is in your favorites/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-favorites')))).toHaveLength(1);
    await page.reload();
    await expect(page.locator('h1:visible')).toHaveText('Observación de biodiversidad');
    await expect(page.locator('#fav-login')).toHaveCount(0);
});

test('favorito guardado al volver de iniciar sesión: el aviso sale en el idioma de la página y cambia con él', async ({ page }) => {
    await page.goto('/login.html');
    await page.fill('#login-email', 'estudiante@ejemplo.com');
    await page.fill('#login-password', 'demostracion');
    await page.locator('#login-form button[type=submit]').click();
    await expect(page).toHaveURL(/campus/);
    await page.evaluate(() => sessionStorage.setItem('solara-fav-pending', JSON.stringify(['campo', 'Fundamentos de trabajo de campo'])));
    await page.goto('/catalog.html');
    const notice = page.locator('#fav-login');
    await expect(notice).toContainText('«Fundamentos de trabajo de campo» está en tus favoritos.');
    await notice.hover(); // con el puntero encima no se va
    await page.evaluate(() => { const box = document.getElementById('language'); box.value = 'en'; box.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect(notice).toContainText('“Fieldwork fundamentals” is in your favorites.');
    await notice.getByRole('button', { name: 'Close' }).click();
    await expect(notice).toHaveCount(0);
});

test('verificar un certificado no pide cuenta, y se llega desde «Iniciar sesión»', { tag: '@esencial' }, async ({ page }) => {
    await page.goto('/login.html');
    await page.getByRole('link', { name: 'Verificar un certificado sin cuenta' }).click();
    await expect(page).toHaveURL(/\/certificate\.html$/);
    await expect(page.locator('#verify')).toContainText('no necesitas una cuenta ni iniciar sesión');
    await page.locator('#verify-code').fill('SFS-2222-2222');
    await page.getByRole('button', { name: 'Verificar', exact: true }).click();
    await expect(page.locator('.verify-result h2')).toHaveText('No encontramos ese folio');
});
