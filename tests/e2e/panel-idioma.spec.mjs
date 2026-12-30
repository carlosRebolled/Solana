// Panel en inglés, con el español a un clic, para quien administra y para quien colabora. En la versión de demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

// Sin idioma elegido, como quien entra por primera vez. La computadora está en español: el panel abre en inglés igual.
test.use({ locale: 'es-CR', storageState: async ({ baseURL }, use) => use({ cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'solara-referral-off', value: 'pruebas' }] }] }) });

const SPANISH = '[ñ¿¡«»]|\\b(el|los|las|una|unos|unas|del|que|para|con|por|cómo|está|están|más|tus?|sus?|nuestr[oa]s?|cursos?|clases?|aquí|también|sin|desde|hasta|cuentas?|contraseñas?|correos?|escuelas?|rutas?|sesión|página|buscar|cerrar|abrir|todos|todas|días?|semanas?|hoy|ayer|avisos?|pagos?|notas?|perfil|guardar|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|personas?|estudiantes?|pedidos?|cupón|cupones|convenios?|becas?|mensajes?|archivos?|imagen|imágenes|carpetas?|borrar|quitar|editar|enviar|agregar|crear|cambiar|volver|nombre|fecha|estado|precio|título|descripción|usuario|interesados?|nuev[oa]s?|ajustes|registro|resumen|borrador|publicad[oa]|próximamente|gratis|ningun[oa]?|faltan?|inglés|español)\\b';
// Nombres propios, códigos, correos, archivos e identificadores: son iguales en los dos idiomas.
const SAME = 'El Jobo|El Salvador|BECA-[A-Z0-9]+|[\\w.-]+@[\\w.-]+|[\\w-]+\\.(?:jpe?g|png|webp|svg|mp4|pdf|csv)|\\b[a-z0-9]+(?:-[a-z0-9]+)+\\b';
// Textos en español a la vista o en los nombres que lee un lector de pantalla. No cuentan los campos que se escriben en español.
const inSpanish = (page, where) => page.evaluate(([source, same, selector]) => {
    const spanish = new RegExp(source, 'i');
    const test = { test: (text) => spanish.test(text.replace(new RegExp(same, 'g'), ' ')) };
    const top = document.querySelector(selector);
    const found = new Set();
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
        const text = walk.currentNode.textContent.trim().replace(/\s+/g, ' ');
        if (test.test(text) && !walk.currentNode.parentElement.closest('script, style, template, noscript, textarea, [lang="es"]')) found.add(text.slice(0, 120));
    }
    for (const node of top.querySelectorAll('*')) for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'data-label']) {
        const text = node.getAttribute(name);
        if (text && test.test(text) && !node.closest('[lang="es"]')) found.add(`${name}: ${text.slice(0, 120)}`);
    }
    return [...found];
}, [SPANISH, SAME, where]);
const go = async (page, hash) => { await page.evaluate((value) => { location.hash = value; }, hash); };
const dialog = (page) => page.locator('#adm-dialog');

const SECTIONS = {
    admin: { panel: 'Hi', tareas: 'Team agenda', cursos: 'Courses and lessons', entregas: 'Submissions', escuelas: 'Schools and paths', archivos: 'Images, videos and logos', blog: 'Blog', personas: 'People', interesados: 'Waitlist', chat: 'Chat', llamadas: 'Calls', notificaciones: 'Notifications', mensajes: 'Messages', correos: 'Emails', pedidos: 'Orders', cupones: 'Coupons', convenios: 'Agreements and scholarships', organizaciones: 'Organizations', textos: 'Site texts', ajustes: 'Site settings', registro: 'Activity log' },
    editor: { panel: 'Hi', tareas: 'Team agenda', cursos: 'Courses and lessons', entregas: 'Submissions', escuelas: 'Schools and paths', archivos: 'Images, videos and logos', blog: 'Blog', chat: 'Chat', llamadas: 'Calls', notificaciones: 'Notifications', mensajes: 'Messages' }
};
for (const [role, sections] of Object.entries(SECTIONS)) {
    test(`el panel abre en inglés para ${role === 'admin' ? 'quien administra' : 'quien colabora'}: menú, secciones y fichas`, { tag: '@esencial' }, async ({ page }) => {
        test.slow();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`/admin.html?demo=${role}`);
        await expect(page.locator('#adm-main h1')).toContainText('Hi');
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page.locator('#adm-nav a')).toHaveCount(Object.keys(sections).length);
        expect(await inSpanish(page, '#adm-shell'), 'menú').toEqual([]);
        for (const [section, title] of Object.entries(sections)) {
            await go(page, `#/${section}`);
            await expect(page.locator('#adm-main h1').first()).toContainText(title);
            await expect(page.locator('#adm-main [aria-busy="true"]')).toHaveCount(0);
            await expect.poll(() => inSpanish(page, '#adm-main'), section).toEqual([]);
            const first = page.locator(`#adm-main a[href^="#/${section}/"]`).first();
            if (!await first.count()) continue;
            await go(page, await first.getAttribute('href'));
            // El chat abre la conversación al lado de la lista, con el mismo título de página.
            if (section === 'chat') await expect(page.locator('#chat-text')).toBeVisible();
            else await expect(page.locator('#adm-main h1').first()).not.toHaveText(title);
            await expect.poll(() => inSpanish(page, '#adm-main'), `ficha de ${section}`).toEqual([]);
        }
        expect(errors).toEqual([]);
    });
}

test('los formularios de crear abren en inglés, con el campo en inglés primero', async ({ page }) => {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hi');
    for (const section of ['cursos', 'blog', 'notificaciones', 'cupones', 'convenios', 'organizaciones', 'correos', 'personas']) {
        await go(page, `#/${section}?new=1`);
        await expect(dialog(page), section).toBeVisible();
        await expect.poll(() => inSpanish(page, '#adm-dialog'), section).toEqual([]);
        const names = await dialog(page).locator('[name$="_en"], [name$="_es"]').evaluateAll((fields) => fields.map((field) => field.name));
        for (const name of names.filter((item) => item.endsWith('_es'))) expect(names.indexOf(name.replace(/_es$/, '_en')), `${section}: ${name}`).toBeLessThan(names.indexOf(name));
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toBeHidden();
    }
    await page.keyboard.press('Control+k');
    await dialog(page).locator('input').fill('orders');
    await expect(dialog(page).locator('li').first()).toContainText('Orders');
});

for (const role of ['admin', 'editor']) {
    test(`${role === 'admin' ? 'quien administra' : 'quien colabora'} cambia el idioma desde el menú y se recuerda`, async ({ page }) => {
        await page.goto(`/admin.html?demo=${role}`);
        await expect(page.locator('#adm-main h1')).toContainText('Hi');
        await go(page, '#/courses');
        await expect(page.locator('#adm-main h1')).toHaveText('Courses and lessons');
        const choice = page.getByRole('group', { name: 'Panel language' });
        await expect(choice.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
        await choice.getByRole('button', { name: 'Español' }).click();
        // Se queda en la misma sección y con la misma cuenta.
        await expect(page.locator('#adm-main h1')).toHaveText('Cursos y clases');
        await expect(page.locator('html')).toHaveAttribute('lang', 'es');
        await expect(page).toHaveURL(/#\/courses$/);
        await page.reload();
        await expect(page.locator('#adm-main h1')).toHaveText('Cursos y clases');
        // Es el mismo ajuste del sitio: la portada también queda en español.
        await page.goto('/index.html');
        await expect(page.locator('html')).toHaveAttribute('lang', 'es');
        await page.goto(`/admin.html?demo=${role}`);
        await page.getByRole('group', { name: 'Idioma del panel' }).getByRole('button', { name: 'English' }).click();
        await expect(page.locator('#adm-main h1')).toContainText('Hi');
    });
}

test('el idioma también se elige antes de entrar', async ({ page }) => {
    await page.goto('/admin.html');
    await expect(page.getByRole('heading', { name: 'Solara Admin' })).toBeVisible();
    expect(await inSpanish(page, 'body')).toEqual([]);
    await page.getByRole('button', { name: 'Español' }).click();
    await expect(page.getByRole('heading', { name: 'Administración de Solara' })).toBeVisible();
    await page.locator('[data-demo-role="editor"]').click();
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
});

test('corregir solo el inglés de algo sin traducir pregunta por el español', async ({ page }) => {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hi');
    await go(page, '#/schools');
    const question = page.locator('dialog.ask[open]');
    const field = (name) => dialog(page).locator(`[name="title_${name}"]`);
    const save = () => dialog(page).locator('[type="submit"]').click();
    const edit = async (title) => { await page.locator('[data-school]', { hasText: title }).locator('[data-edit]').first().click(); await expect(field('en')).toHaveValue(title); };
    await page.locator('#new-school').click();
    await dialog(page).locator('[name="topic"]').fill('field-work');
    await field('en').fill('Feild work');
    await save();
    // Se corrige el inglés: el español, que era su copia, también.
    await edit('Feild work');
    await expect(field('es')).toHaveValue('Feild work');
    await field('en').fill('Field work');
    await save();
    await expect(question).toContainText('Update the Spanish too?');
    await expect(question).toContainText('The Spanish still says “Feild work”.');
    await question.getByRole('button', { name: 'Use the English text' }).click();
    await expect(dialog(page)).toBeHidden();
    // Se escribe en español ahí mismo: la ventana sigue abierta, con el cursor en ese campo, y ya no pregunta.
    await edit('Field work');
    await expect(field('es')).toHaveValue('Field work');
    await field('en').fill('Field studies');
    await save();
    await question.getByRole('button', { name: 'Write it in Spanish' }).click();
    await expect(field('es')).toBeFocused();
    await field('es').fill('Estudios de campo');
    await save();
    await expect(dialog(page)).toBeHidden();
    await edit('Field studies');
    await expect(field('es')).toHaveValue('Estudios de campo');
    await field('en').fill('Outdoor studies');
    await save();
    await expect(dialog(page)).toBeHidden();
    await expect(question).toHaveCount(0);
});

test('ficha de un curso escrito solo en español: al traducir el título se puede conservar el español, también con «Guardar y salir»', async ({ page }) => {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hi');
    await go(page, '#/courses?new=1');
    await dialog(page).locator('[name="title_en"]').fill('Suelos vivos');
    await dialog(page).locator('[type="submit"]').click();
    await expect(page).toHaveURL(/#\/courses\/suelos-vivos/);
    const title = (name) => page.locator(`#course-form [name="title_${name}"]`);
    await expect(title('es')).toHaveValue('Suelos vivos');
    await title('en').fill('Living soils');
    await page.locator('.adm-side a[href="#/blog"]').click();
    const question = page.locator('dialog.ask[open]');
    await question.getByRole('button', { name: 'Save and leave' }).click();
    await expect(question).toContainText('The Spanish still says “Suelos vivos”.');
    // La segunda pregunta se anuncia con su título, no con el de la que se acaba de cerrar.
    await expect(question).not.toHaveAccessibleName('You have unsaved changes');
    await question.getByRole('button', { name: 'Leave it' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');
    await go(page, '#/courses/suelos-vivos');
    await expect(title('en')).toHaveValue('Living soils');
    await expect(title('es')).toHaveValue('Suelos vivos');
});

test('con algo sin guardar, cambiar el idioma pregunta antes', async ({ page }) => {
    const answer = await answerAsk(page);
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hi');
    await go(page, '#/courses/campo');
    const title = page.locator('#adm-main [name="title_en"]').first();
    await title.fill('Fieldwork, step by step');
    answer.accept = false;
    await page.locator('.adm-side .adm-lang [data-language="es"]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    expect(answer.asked[0]).toContain('unsaved changes');
    await expect(title).toHaveValue('Fieldwork, step by step');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    answer.accept = true;
    await page.locator('.adm-side .adm-lang [data-language="es"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('celular: el botón de idioma está en el menú, se toca bien y nada se sale de la pantalla', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hi');
    const button = page.locator('.adm-side .adm-lang [data-language="es"]');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(button).toBeVisible();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(40);
    for (const section of Object.keys(SECTIONS.admin)) {
        await go(page, `#/${section}`);
        await expect(page.locator('#adm-main h1').first()).toContainText(SECTIONS.admin[section]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), section).toBeLessThanOrEqual(0);
    }
});
