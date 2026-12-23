// Panel de administración en el navegador (site/admin/): lo que no se ve en las pruebas de tests/admin/, como ventanas,
// foco del teclado, cambios sin guardar, celular y colores. La primera parte usa la versión de demostración. La segunda,
// un servidor simulado: la página se marca como «production» (igual que PageController.js) y /api lo responde el mismo
// código de la demostración, aquí en Node, para poder cortar la red, vencer la sesión o demorar una subida.
import { test, expect } from '@playwright/test';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'http://127.0.0.1', pathname: '/admin.html' };
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

// Responde las preguntas del navegador (confirm) y guarda sus textos. `answer.accept` = qué contesta.
function answerDialogs(page) {
    const answer = { accept: true, asked: [] };
    page.on('dialog', (dialog) => { answer.asked.push(dialog.message()); return answer.accept ? dialog.accept() : dialog.dismiss(); });
    return answer;
}
async function openPanel(page, hash = '#/panel', { role = 'admin', theme = 'dark' } = {}) {
    await page.addInitScript((value) => { if (!localStorage.getItem('solara-theme')) localStorage.setItem('solara-theme', value); }, theme);
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    if (hash !== '#/panel') await go(page, hash);
}
// Cambia de sección y espera a que se dibuje (el contenedor se cambia por uno nuevo en cada una).
async function go(page, hash) {
    const before = await page.locator('#adm-main').elementHandle();
    await page.evaluate((value) => { location.hash = value; }, hash);
    await page.waitForFunction((old) => !old.isConnected, before);
    await expect(page.locator('#adm-main h1')).toBeVisible();
}
const box = (page) => page.locator('#adm-dialog');
const lesson = (page, index = 0) => page.locator('#lesson-list .adm-lesson').nth(index);

// ---------- Demostración ----------

test('ventanas: tienen nombre, los avisos quedan encima y preguntan antes de perder lo escrito', async ({ page }) => {
    const answer = answerDialogs(page);
    await openPanel(page, '#/blog');
    await page.locator('#new-post').click();
    await expect(page.getByRole('dialog', { name: 'Nuevo artículo' })).toBeVisible();

    // Sin cambios se cierra sin preguntar.
    await page.keyboard.press('Escape');
    await expect(box(page)).toBeHidden();
    expect(answer.asked).toEqual([]);

    await page.locator('#new-post').click();
    await box(page).locator('[name="title_es"]').fill('Un título a medias');
    answer.accept = false;
    // Escape dos veces seguidas: el navegador solo deja detener la primera si no se atiende la tecla.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await box(page).locator('[data-close]').first().click();
    await expect(box(page)).toBeVisible();
    await expect(box(page).locator('[name="title_es"]')).toHaveValue('Un título a medias');
    expect(answer.asked).toHaveLength(3);
    expect(answer.asked[0]).toContain('cambios sin guardar');

    // El aviso se dibuja encima de la ventana, no detrás.
    await box(page).locator('[data-insert-image]').click();
    const toast = page.locator('.adm-toast', { hasText: 'Imagen agregada al texto.' });
    await expect(toast).toBeVisible();
    expect(await toast.evaluate((node) => {
        node.style.pointerEvents = 'auto'; // elementFromPoint solo ve lo que recibe clics
        const { x, y, width, height } = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);

    answer.accept = true;
    await page.keyboard.press('Escape');
    await expect(box(page)).toBeHidden();
    // La siguiente ventana y sus avisos siguen funcionando.
    await go(page, '#/cupones');
    await page.locator('#new-coupon').click();
    await box(page).locator('[name="code"]').fill('viejo');
    await box(page).locator('[name="value"]').fill('10');
    await box(page).locator('[name="expires_at"]').fill('2020-01-01');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'la fecha de vencimiento ya pasó' })).toBeVisible();
    await expect(page.locator('[data-code="VIEJO"]')).toContainText('Vencido');
    await expect(page.locator('[data-code="VIEJO"]')).toContainText('1 ene 2020');
});

test('cambios sin guardar: mover una clase no borra lo escrito y salir de la ficha pregunta', async ({ page }) => {
    const answer = answerDialogs(page);
    await openPanel(page, '#/cursos/campo');
    const text = page.locator('#course-form [name="description_es"]');
    await text.fill('Descripción a medio escribir');
    const [first, second] = await page.locator('#lesson-list strong').allTextContents();
    await lesson(page).locator('[data-move="1"]').click();
    await expect(page.locator('#lesson-list strong')).toHaveText([second, first]);
    await expect(text).toHaveValue('Descripción a medio escribir');

    answer.accept = false;
    await page.locator('#adm-nav a', { hasText: 'Cupones' }).click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(page).toHaveURL(/#\/cursos\/campo$/);
    await expect(text).toHaveValue('Descripción a medio escribir');

    // Guardado: ya no pregunta al salir.
    await page.locator('#course-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Curso guardado.' })).toBeVisible();
    await page.locator('#adm-nav a', { hasText: 'Cupones' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    expect(answer.asked).toHaveLength(1);
});

test('persona: dar un acceso no borra lo escrito en los datos de la cuenta', async ({ page }) => {
    await openPanel(page, '#/personas/demo-u3');
    await page.locator('#user-form [name="profession"]').fill('Guía de campo');
    await page.locator('#grant-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Acceso dado.' })).toBeVisible();
    await expect(page.locator('#user-form [name="profession"]')).toHaveValue('Guía de campo');
});

test('mensajes: guardar uno no borra la nota que se escribe en otro', async ({ page }) => {
    await openPanel(page, '#/mensajes?estado=todos');
    const cards = page.locator('#feedback-list [data-id]');
    expect(await cards.count()).toBeGreaterThan(1);
    await cards.nth(1).locator('[name="admin_note"]').fill('Nota a medias');
    await cards.nth(0).locator('[name="admin_note"]').fill('Respondido');
    await cards.nth(0).locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Mensaje actualizado.' })).toBeVisible();
    await expect(cards.nth(0).locator('[name="admin_note"]')).toHaveValue('Respondido');
    await expect(cards.nth(1).locator('[name="admin_note"]')).toHaveValue('Nota a medias');
});

test('cursos: quitar el Early Bird avisa del precio que se pierde y afectar a estudiantes pide confirmar', async ({ page }) => {
    const answer = answerDialogs(page);
    await openPanel(page, '#/cursos/biodiversidad');
    const status = page.locator('#course-form [name="status"]');
    const save = page.locator('#course-form [type="submit"]');
    await status.selectOption('archived');
    await save.click();
    await expect(box(page)).toContainText('Se quitará el precio Early Bird de USD 29');
    await box(page).locator('[data-close]').click();
    await expect(status).toHaveValue('archived');
    await expect(page.locator('.adm-head .adm-badge').first()).toHaveText(/Early Bird/);

    // Un curso con estudiantes a borrador: el servidor pregunta; al decir que no, nada cambia ni se pierde.
    await page.goto('/admin.html#/cursos/campo');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    answer.asked.length = 0;
    answer.accept = false;
    await status.selectOption('draft');
    await save.click();
    await expect(page.locator('.adm-toast', { hasText: 'No se hizo ningún cambio.' })).toBeVisible();
    expect(answer.asked[0]).toMatch(/3 personas tienen este curso/);
    await expect(status).toHaveValue('draft');
    answer.accept = true;
    await save.click();
    await expect(page.locator('.adm-head .adm-badge').first()).toHaveText('Borrador');
});

test('formularios: el error marca el campo con el nombre que se ve; un número vacío no se guarda como 0', async ({ page }) => {
    await openPanel(page, '#/cursos/campo');
    await page.locator('#course-form [name="title_es"]').fill('');
    await page.locator('#course-form [type="submit"]').click();
    await expect(page.locator('#course-form .adm-error')).toHaveText('Falta el campo «Título (español)».');
    await expect(page.locator('#course-form [name="title_es"]')).toBeFocused();
    await expect(page.locator('#course-form [name="title_es"]')).toHaveAttribute('aria-invalid', 'true');

    page.on('dialog', (dialog) => dialog.accept());
    await go(page, '#/ajustes');
    const rewards = page.locator('[data-key="rewards"]');
    const course = rewards.locator('[name="course"]');
    const before = await course.inputValue();
    await course.fill('');
    await rewards.locator('[type="submit"]').click();
    await expect(rewards.locator('.adm-error')).toContainText('Escribe un número en «Créditos: Cada curso terminado»');
    await expect(course).toBeFocused();
    await go(page, '#/panel');
    await go(page, '#/ajustes');
    await expect(course).toHaveValue(before);
    // El correo de contacto se llama distinto en el servidor: también se marca el campo.
    const contact = page.locator('[data-key="contactInfo"]');
    await contact.locator('[name="email"]').fill('malo');
    await contact.locator('[type="submit"]').click();
    await expect(contact.locator('[name="email"]')).toBeFocused();
});

test('teclado: el tabulador llega a «Cambiar video» y a «Reemplazar», con su marco a la vista', async ({ page }) => {
    // Se pide desde el principio: el navegador tarda un momento en empezar a avisar.
    const asked = page.waitForEvent('filechooser');
    await openPanel(page, '#/cursos/campo');
    await lesson(page).locator('[data-edit]').focus();
    await page.keyboard.press('Tab');
    const upload = lesson(page).locator('[data-upload]');
    await expect(upload).toBeFocused();
    await expect(upload).toHaveAccessibleName(/Cambiar video de «.+»/);
    expect(await upload.evaluate((node) => getComputedStyle(node.parentElement).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    expect((await asked).isMultiple()).toBe(false);

    await go(page, '#/archivos');
    const replace = page.locator('[data-replace]').first();
    await replace.focus();
    await expect(replace).toBeFocused();
    await expect(replace).toHaveAccessibleName(/Reemplazar «.+»/);
});

test('teclado: «Ir al contenido» funciona y, al mover una clase, el foco sigue en su fila', async ({ page }) => {
    await openPanel(page, '#/cursos/campo');
    await page.locator('.adm-skip').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#adm-main')).toBeFocused();
    await expect(page).toHaveURL(/#\/cursos\/campo$/);

    const name = await lesson(page).locator('strong').textContent();
    await lesson(page).locator('[data-move="1"]').focus();
    await page.keyboard.press('Enter');
    await expect(lesson(page, 1).locator('strong')).toHaveText(name);
    await expect.poll(() => page.evaluate(() => document.activeElement.closest('.adm-lesson')?.querySelector('strong').textContent)).toBe(name);
});

test('convenios: tocar a una persona en «Becas usadas» abre su ficha y cierra la ventana', async ({ page }) => {
    await openPanel(page, '#/convenios');
    await page.locator('[data-agreement="demo-a1"] [data-detail]').click();
    await box(page).locator('#redemption-list a').click();
    await expect(page.locator('#user-form')).toBeVisible();
    await expect(box(page)).toBeHidden();
});

test('reembolso: muestra días, avance y garantía antes de confirmar', async ({ page }) => {
    await openPanel(page, '#/pedidos');
    await page.locator('[data-order="DEMO-1002"] [data-refund]').click();
    await expect(box(page)).toContainText('Se pagó hace 12 días');
    await expect(box(page)).toContainText('1 de 2 clases completadas: 50 %');
    await expect(box(page)).toContainText('La decisión es tuya');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('[data-order="DEMO-1002"]')).toContainText('Reembolsado');
});

test('interesados: marcar como avisado deja la marca y no mueve el foco de la fila', async ({ page }) => {
    await openPanel(page, '#/interesados');
    const row = page.locator('[data-lead]').first();
    await row.locator('[data-notify]').focus();
    await page.keyboard.press('Enter');
    await expect(row).toContainText('Ya avisado el');
    await expect(row.locator('[data-notify]')).toBeFocused();
    await expect(row.locator('[data-notify]')).toHaveText('Quitar marca');
});

test('«Buscar o ir a…»: Ctrl+K abre secciones, cursos, búsquedas y formularios de crear', async ({ page }) => {
    await openPanel(page);
    await page.keyboard.press('Control+k');
    const box = page.locator('dialog[open]');
    await box.locator('input').fill('biodiversidad');
    await expect(box.locator('li a').first()).toContainText('Curso');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/cursos\/biodiversidad$/);
    await expect(box).toHaveCount(0);
    await page.locator('#adm-find').click();
    await box.locator('input').fill('ana');
    await box.getByRole('link', { name: /en Personas/ }).click();
    await expect(page).toHaveURL(/#\/personas\?q=ana$/);
    await expect(page.locator('#user-search [name="q"]')).toHaveValue('ana');
    await page.locator('#adm-find').click();
    await box.locator('input').fill('nuevo cupon');
    await page.keyboard.press('Enter');
    await expect(box.locator('[name="code"]')).toBeVisible();
    await expect(page).toHaveURL(/#\/cupones$/);
});

test('celular: el menú se abre con su botón y se cierra al elegir una sección', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openPanel(page);
    await expect(page.locator('#adm-nav')).toBeHidden();
    await page.locator('#adm-menu').click();
    await expect(page.locator('#adm-menu')).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#adm-nav a', { hasText: 'Cupones' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    await expect(page.locator('#adm-nav')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('curso: con cambios sin guardar, «Guardar cambios» queda a la vista hasta guardar o deshacer', async ({ page }) => {
    await openPanel(page, '#/cursos/campo');
    const form = page.locator('#course-form');
    const title = form.locator('[name="title_es"]');
    const before = await title.inputValue();
    await expect(form).not.toHaveClass(/is-dirty/);
    await title.fill('Otro nombre');
    await expect(form.locator('[type="submit"]')).toBeInViewport({ ratio: 1 });
    await title.fill(before);
    await expect(form).not.toHaveClass(/is-dirty/);
    await title.fill('Otro nombre');
    await form.locator('[type="submit"]').click();
    await expect(page.locator('#adm-main h1')).toHaveText('Otro nombre');
    await expect(page.locator('#course-form')).not.toHaveClass(/is-dirty/);
});

test('correos: responder un mensaje lo resuelve, queda en el historial y el colaborador no puede enviar', async ({ page }) => {
    await openPanel(page, '#/mensajes');
    const card = page.locator('#feedback-list [data-id]').filter({ has: page.locator('[data-reply]') }).first();
    const id = await card.getAttribute('data-id');
    await card.locator('[data-reply]').click();
    const box = page.locator('dialog[open]');
    await expect(box.locator('[name="to"]')).toHaveAttribute('readonly', '');
    await expect(box.locator('[name="body"]')).toBeFocused();
    await box.locator('[type="submit"]').click();
    await expect(box.locator('.adm-error')).toContainText('Mensaje');
    await box.locator('[name="body"]').fill('Gracias por escribirnos.');
    await box.locator('[type="submit"]').click();
    await expect(box).toHaveCount(0);
    await expect(page.locator(`[data-id="${id}"]`)).toHaveCount(0);
    await go(page, '#/correos');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('Respuesta');
    await page.locator('[data-view]').click();
    await expect(box).toContainText('Gracias por escribirnos.');
    await box.locator('[data-close]').click();
    await openPanel(page, '#/mensajes', { role: 'editor' });
    await expect(page.locator('[data-reply]')).toHaveCount(0);
    await expect(page.locator('#adm-nav a', { hasText: 'Correos' })).toHaveCount(0);
});

test('textos: se edita uno de la portada, queda marcado y se puede volver al original', async ({ page }) => {
    await openPanel(page, '#/textos');
    const row = page.locator('tr[data-index]', { hasText: 'Habilidades de campo para educadores' });
    await row.locator('[data-edit]').click();
    const box = page.locator('dialog[open]');
    await box.locator('[name="es"]').fill('Título nuevo');
    await box.locator('[type="submit"]').click();
    await expect(box).toHaveCount(0);
    const changed = page.locator('tr[data-index]', { hasText: 'Título nuevo' });
    await expect(changed).toContainText('Cambiado');
    await page.locator('#texts-page').selectOption('cambiados');
    await expect(page.locator('tr[data-index]')).toHaveCount(1);
    await changed.locator('[data-edit]').click();
    await box.locator('[data-original]').click();
    await expect(page.locator('tr[data-index]')).toHaveCount(0);
});

test('textos: el cambio reemplaza los dos idiomas, también en el texto de «se abren pronto»', async ({ page }) => {
    await openPanel(page);
    const result = await page.evaluate(async () => {
        const { applyTexts, textsOf } = await import(new URL('./js/texts.js', document.baseURI).href);
        const box = document.createElement('div');
        box.innerHTML = '<p data-en="Pay" data-es="Paga" data-soon-en="Soon" data-soon-es="Pronto"></p><p data-en="constructor" data-es="Otro"></p>';
        const keys = textsOf(box).map((text) => text.key);
        applyTexts(box, { Soon: { es: 'Ya casi', en: 'Almost' } });
        return [keys, { ...box.firstChild.dataset }, box.lastChild.dataset.es];
    });
    expect(result).toEqual([['Pay', 'constructor', 'Soon'], { en: 'Pay', es: 'Paga', soonEn: 'Almost', soonEs: 'Ya casi' }, 'Otro']);
});

test('listas: el buscador filtra mientras se escribe y sigue después de marcar a una persona', async ({ page }) => {
    await openPanel(page, '#/interesados');
    const rows = page.locator('#leads-list tbody tr:visible');
    await expect(rows).toHaveCount(3);
    await page.getByLabel('Buscar interesado').fill('SOLIS valeria');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('[data-list-count]')).toHaveText('1 de 3');
    const pending = page.locator('[data-copy-emails]');
    const before = await pending.innerText();
    await rows.getByRole('button', { name: /Marcar avisado/ }).click();
    await expect(pending).not.toHaveText(before);
    await expect(rows).toHaveCount(1);
    await page.getByLabel('Buscar interesado').fill('nadie');
    await expect(page.locator('[data-list-count]')).toHaveText('Nada coincide con lo que escribiste.');
});

test('blog: «Ver cómo queda» muestra lo escrito sin guardar y sin perderlo', async ({ page }) => {
    await openPanel(page, '#/blog');
    await page.locator('#new-post').click();
    const box = page.locator('dialog[open]');
    await box.locator('[name="title_es"]').fill('Salida al páramo');
    await box.locator('[name="body_es"]').fill('## Qué llevar\n\n- Agua\n- Abrigo');
    await box.getByRole('button', { name: 'Ver cómo queda' }).click();
    await expect(box.locator('#post-preview h3')).toHaveText('Salida al páramo');
    await expect(box.locator('#post-preview li')).toHaveText(['Agua', 'Abrigo']);
    await box.locator('[name="title_es"]').fill('Salida al bosque');
    await box.locator('[name="title_es"]').blur();
    await expect(box.locator('#post-preview h3')).toHaveText('Salida al bosque');
    await box.getByRole('button', { name: 'Ocultar vista previa' }).click();
    await expect(box.locator('[name="title_es"]')).toHaveValue('Salida al bosque');
});

test('registro: se filtra por sección y el filtro queda al volver', async ({ page }) => {
    await openPanel(page, '#/cupones');
    await page.locator('[data-code] [data-edit]').first().click();
    await page.locator('dialog[open] [type="submit"]').click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await go(page, '#/registro');
    await page.getByLabel('Sección').selectOption({ label: 'Pedidos y cupones' });
    // La lista ya mostraba el cupón: se espera a que la página se pinte otra vez antes de usar el filtro nuevo.
    await page.locator('#audit-search').evaluate((form) => { form.dataset.before = ''; });
    await page.locator('#audit-search [type="submit"]').click();
    await expect(page.locator('#audit-search[data-before]')).toHaveCount(0);
    await expect(page.locator('td[data-label="Acción"]').first()).toContainText('Editó el cupón');
    await page.getByLabel('Sección').selectOption({ label: 'Blog' });
    await page.locator('#audit-search [type="submit"]').click();
    await expect(page.locator('.adm-empty')).toHaveText('Ningún cambio coincide con la búsqueda.');
    await expect(page.getByLabel('Sección')).toHaveValue('post');
});

test('blog: «Ver» abre el artículo también cuando el sitio está en una subcarpeta (GitHub Pages)', async ({ page }) => {
    await openPanel(page, '#/blog');
    const href = await page.locator('[data-post] a', { hasText: 'Ver' }).first().getAttribute('href');
    expect(new URL(href, 'https://ejemplo.test/Solana/admin.html').pathname).toBe('/Solana/articulo.html');
    expect((await page.request.get(new URL(href, page.url()).href)).status()).toBe(200);
});

test('al pasar rápido de una sección a otra, el título de la pestaña es el de la que se ve', async ({ page }) => {
    await openPanel(page);
    await page.evaluate(() => { location.hash = '#/pedidos'; setTimeout(() => { location.hash = '#/blog'; }, 0); });
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');
    await page.waitForTimeout(300);
    await expect(page).toHaveTitle(/^Blog/);
    // Una página que no existe lleva a la última que hay.
    await go(page, '#/personas?page=9');
    await expect(page.locator('#adm-main tbody tr').first()).toContainText('@');
    await expect(page.locator('#adm-main')).not.toContainText('Página 9');
});

test('celular y anchos intermedios: ninguna sección se sale de la pantalla y el nombre de la clase se lee', async ({ page }) => {
    test.setTimeout(90_000);
    await openPanel(page);
    const sections = ['panel', 'cursos', 'cursos/campo', 'escuelas', 'archivos', 'archivos?tipo=videos', 'blog', 'personas', 'personas/demo-u1', 'pedidos', 'cupones', 'convenios', 'interesados', 'mensajes', 'ajustes', 'registro'];
    for (const section of sections) {
        await page.setViewportSize({ width: 1280, height: 900 });
        if (section !== 'panel') await go(page, `#/${section}`);
        for (const width of [320, 390, 900, 1000]) {
            await page.setViewportSize({ width, height: 844 });
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${section} a ${width} px`).toBeLessThanOrEqual(0);
            if (section === 'cursos/campo') expect(await lesson(page).locator('div').first().evaluate((node) => node.clientWidth), `clase a ${width} px`).toBeGreaterThan(150);
            // La etiqueta de estado no se estira aunque el texto de al lado ocupe dos renglones.
            if (section === 'ajustes') expect(await page.locator('#payments .adm-badge').evaluateAll((nodes) => Math.max(...nodes.map((node) => node.offsetHeight))), `etiquetas a ${width} px`).toBeLessThan(26);
        }
    }
});

test('ventana en el celular con el texto agrandado: se ve completa y llega a sus botones', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 1.75 })));
    await page.setViewportSize({ width: 390, height: 700 });
    await openPanel(page, '#/pedidos');
    await page.locator('[data-order="DEMO-1002"] [data-refund]').click();
    await box(page).locator('[type="submit"]').scrollIntoViewIfNeeded();
    await expect(box(page).locator('[type="submit"]')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// Contraste entre el texto y su fondo ya calculados por el navegador (WCAG).
const contrast = (locator) => locator.evaluate((node) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const paint = (color) => { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); };
    const light = () => {
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const chain = [];
    for (let parent = node; parent; parent = parent.parentElement) chain.unshift(getComputedStyle(parent).backgroundColor);
    paint('#fff');
    chain.forEach(paint);
    const back = light();
    paint(getComputedStyle(node).color);
    const front = light();
    return (Math.max(back, front) + 0.05) / (Math.min(back, front) + 0.05);
});

for (const theme of ['light', 'dark', 'black', 'brown']) {
    test(`colores en el modo ${theme}: el filtro elegido, los estados y «Borrar» se leen`, async ({ page }) => {
        await openPanel(page, '#/cursos', { theme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const visible = async (locator, label) => expect(await contrast(locator), label).toBeGreaterThanOrEqual(4.5);
        await visible(page.locator('.adm-toolbar [aria-current="true"]'), 'filtro elegido');
        const badges = page.locator('tbody .adm-badge');
        for (let index = 0; index < await badges.count(); index += 1) {
            await visible(badges.nth(index), await badges.nth(index).textContent());
            expect(await badges.nth(index).evaluate((node) => getComputedStyle(node).backgroundColor), 'la etiqueta tiene fondo').not.toBe('rgba(0, 0, 0, 0)');
        }
        await go(page, '#/pedidos');
        await visible(page.locator('[data-refund]').first(), 'Reembolsar');
        await go(page, '#/cupones');
        await visible(page.locator('[data-delete]').first(), 'Borrar');
    });
}

// ---------- Con servidor simulado ----------

const ANA = { id: 'demo-admin', role: 'admin' };

// `down`: corta la red. `expired`: la sesión venció. `before(clave, ruta)` puede responder antes que la demostración.
async function openWithServer(page, hash = '#/panel') {
    const server = { down: false, expired: false, calls: [], before: () => false };
    store.reset();
    startSession(ANA.role);
    await page.route((url) => url.pathname.endsWith('/admin.html'), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
    });
    await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const key = `${request.method()} ${url.pathname}`;
        server.calls.push(key);
        if (server.down) return route.abort();
        if (await server.before(key, route)) return undefined;
        const reply = (status, json) => route.fulfill({ status, json });
        if (key === 'POST /api/auth/login') { server.expired = false; return reply(200, { ok: true }); }
        if (key === 'POST /api/auth/logout') { server.expired = true; return reply(200, { ok: true }); }
        if (server.expired) return reply(401, { error: { code: 'unauthorized', message: 'Inicia sesión para continuar.' } });
        try {
            const body = request.headers()['content-type'] === 'application/json' ? request.postDataJSON() : undefined;
            return await reply(200, await demoRequest(request.method(), url.pathname + url.search, body, { confirmed: request.headers()['x-solara-confirm'] === '1' }));
        } catch (error) {
            return reply(error.status ?? 500, { error: { code: error.code, message: error.message, details: error.details } });
        }
    });
    await page.goto(`/admin.html${hash}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    return server;
}
async function signIn(page) {
    await page.locator('#adm-login [name="email"]').fill('admin@ejemplo.test');
    await page.locator('#adm-login [name="password"]').fill('clave-de-prueba');
    await page.locator('#adm-login [type="submit"]').click();
}

test.describe('con servidor', () => {
    // El servidor simulado guarda sus datos en este proceso: una prueba a la vez.
    test.describe.configure({ mode: 'default' });

    test('cambiar el correo de quien entra con Google: explica por qué hay que darle un enlace', async ({ page }) => {
        const server = await openWithServer(page);
        server.before = async (key, route) => {
            if (key !== 'PUT /api/admin/users/demo-u1') return false;
            await route.fulfill({ json: { ok: true, reason: 'email', resetLink: 'https://solara.test/login.html?restablecer=abc', expiresInHours: 72 } });
            return true;
        };
        await go(page, '#/personas/demo-u1');
        await page.locator('#user-form [name="email"]').fill('correo.nuevo@ejemplo.test');
        await page.locator('#user-form [type="submit"]').click();
        await expect(box(page)).toContainText('dejaron de servir los enlaces anteriores y la entrada con Google, Microsoft o Apple, si la usaba');
        await expect(box(page)).toContainText('Envía este enlace a correo.nuevo@ejemplo.test. Vence en 72 horas');
    });

    test('cerrar sesión sin internet: no dice que se cerró y la pantalla sigue ahí', async ({ page }) => {
        const server = await openWithServer(page);
        server.down = true;
        await page.locator('#adm-logout').click();
        await expect(page.locator('.adm-toast.error')).toContainText('No se pudo cerrar la sesión');
        await expect(page.locator('#adm-shell')).toBeVisible();
        await expect(page.locator('#adm-logout')).toBeEnabled();
        server.down = false;
        await page.locator('#adm-logout').click();
        await expect(page.locator('#adm-login')).toContainText('Cerraste sesión.');
    });

    test('sin internet: el mensaje está en español y «Reintentar» carga la sección', async ({ page }) => {
        const server = await openWithServer(page);
        server.down = true;
        await go(page, '#/pedidos');
        await expect(page.locator('#adm-main')).toContainText('No hay conexión con el servidor.');
        await expect(page.locator('#adm-main')).not.toContainText('Failed to fetch');
        server.down = false;
        await page.locator('#adm-retry').click();
        await expect(page.locator('#adm-main h1')).toHaveText('Pedidos');
    });

    test('la sesión vence con una ventana a medias: al volver a entrar sigue lo escrito', async ({ page }) => {
        const server = await openWithServer(page, '#/blog');
        await page.locator('#new-post').click();
        const field = (name) => box(page).locator(`[name="${name}"]`);
        await field('id').fill('sin-perder');
        await field('title_es').fill('Nada se pierde');
        await field('body_es').fill('Un texto largo que nadie quiere escribir dos veces.');
        server.expired = true;
        await box(page).locator('[type="submit"]').click();
        await expect(page.locator('#adm-login')).toContainText('Tu sesión terminó');
        await expect(box(page)).toBeHidden();
        await signIn(page);
        await expect(field('body_es')).toHaveValue('Un texto largo que nadie quiere escribir dos veces.');
        await box(page).locator('[type="submit"]').click();
        await expect(page.locator('[data-post="sin-perder"]')).toBeVisible();
    });

    test('si después entra otra cuenta, no ve lo que escribió la anterior', async ({ page }) => {
        const server = await openWithServer(page, '#/blog');
        await page.locator('#new-post').click();
        await box(page).locator('[name="title_es"]').fill('Esto es de Ana');
        await box(page).locator('[name="id"]').fill('de-ana');
        server.expired = true;
        await box(page).locator('[type="submit"]').click();
        await expect(page.locator('#adm-login')).toBeVisible();
        startSession('editor');
        await signIn(page);
        await expect(page.locator('#adm-who')).toContainText('Editor');
        await expect(box(page)).toBeHidden();
        expect(await page.content()).not.toContain('Esto es de Ana');
    });

    test('dos personas editan la misma clase: avisa, no cierra la ventana y al reabrirla se ve la versión nueva', async ({ page }) => {
        await openWithServer(page, '#/cursos/campo');
        await lesson(page).locator('[data-edit]').click();
        await box(page).locator('[name="summary_es"]').fill('Lo que escribió Ana');
        const { lessons } = await demoRequest('GET', '/api/admin/courses/campo');
        await demoRequest('PUT', `/api/admin/lessons/${lessons[0].id}`, { ...lessons[0], title_es: 'Título de Luis' });
        await box(page).locator('[type="submit"]').click();
        await expect(box(page).locator('.adm-error')).toContainText('Alguien cambió esto mientras lo editabas');
        await expect(box(page).locator('[name="summary_es"]')).toHaveValue('Lo que escribió Ana');
        page.on('dialog', (dialog) => dialog.accept());
        await box(page).locator('[data-close]').click();
        await expect(lesson(page).locator('strong')).toHaveText('Título de Luis');
        await lesson(page).locator('[data-edit]').click();
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Título de Luis');
    });

    test('subida de un video: la fila sigue bloqueada, no borra lo escrito y avisa antes de salir', async ({ page }) => {
        const server = await openWithServer(page, '#/cursos/campo');
        let finish;
        const wait = new Promise((resolve) => { finish = resolve; });
        server.before = async (key, route) => {
            if (!key.includes('/uploads/video')) return false;
            if (key.endsWith('/part')) await wait;
            await route.fulfill({ json: key.endsWith('/part') ? { part: 1, etag: 'a' } : { key: 'videos/a.mp4', uploadId: 'u', partSize: 1024 } });
            return true;
        };
        const leaving = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
        expect(await leaving()).toBe(false);
        await lesson(page).locator('[data-upload]').setInputFiles({ name: 'clase.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(1000) });
        await expect(lesson(page).locator('.adm-progress')).toBeVisible();
        expect(await leaving(), 'recargar cancelaría la subida').toBe(true);
        // Guardar el curso vuelve a dibujar la lista: la clase que sube sigue bloqueada.
        await page.locator('#course-form [type="submit"]').click();
        await expect(page.locator('.adm-toast', { hasText: 'Curso guardado.' })).toBeVisible();
        await expect(lesson(page).locator('[data-delete]')).toBeDisabled();
        await expect(lesson(page).locator('.adm-progress')).toBeVisible();
        await expect(lesson(page, 1).locator('[data-delete]')).toBeEnabled();
        // Al terminar no se pierde lo que se escribe en otro curso.
        await go(page, '#/cursos/sendero');
        await page.locator('#course-form [name="description_es"]').fill('Escribiendo mientras sube');
        finish();
        await expect(page.locator('.adm-toast', { hasText: /^Video de «.+» subido\.$/ })).toBeVisible();
        await expect(page.locator('#course-form [name="description_es"]')).toHaveValue('Escribiendo mientras sube');
    });

    test('quitar un archivo de una clase pregunta, y el foco sigue dentro de la ventana', async ({ page }) => {
        const answer = answerDialogs(page);
        const server = await openWithServer(page, '#/cursos');
        store.load().lessons.find((item) => item.course_id === 'campo' && item.position === 1).files = [{ id: 'f1', name: 'Guía.pdf', size: 2048 }];
        server.before = async (key, route) => (key.startsWith('DELETE') && key.includes('/files/') ? route.fulfill({ json: { ok: true } }).then(() => true) : false);
        await go(page, '#/cursos/campo');
        await lesson(page).locator('[data-edit]').click();
        await box(page).locator('[name="summary_es"]').fill('Sin guardar');
        answer.accept = false;
        await box(page).locator('[data-unfile]').click();
        expect(answer.asked[0]).toContain('Se quitará «Guía.pdf»');
        await expect(box(page).locator('[data-file]')).toHaveCount(1);
        answer.accept = true;
        await box(page).locator('[data-unfile]').click();
        await expect(box(page).locator('[data-file]')).toHaveCount(0);
        await expect(box(page).locator('[name="summary_es"]')).toHaveValue('Sin guardar');
        expect(await box(page).evaluate((node) => node.contains(document.activeElement))).toBe(true);
    });

    test('varias clases seguidas: el aviso de la anterior no tapa los botones de la ventana', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await openWithServer(page, '#/cursos/campo');
        const before = await page.locator('#lesson-list .adm-lesson').count();
        for (const [index, title] of ['Primera', 'Segunda', 'Tercera'].entries()) {
            await page.locator('#add-lesson').click();
            await box(page).locator('[name="title_es"]').fill(title);
            // El clic entra de inmediato, sin esperar a que se vaya el aviso de la clase anterior.
            await box(page).locator('[type="submit"]').click({ timeout: 1500 });
            await expect(page.locator('#lesson-list .adm-lesson')).toHaveCount(before + index + 1);
        }
        // Con una ventana abierta, los avisos quedan por encima de sus botones, no sobre ellos.
        await page.locator('#add-lesson').click();
        const [toast, button] = [await page.locator('.adm-toast').last().boundingBox(), await box(page).locator('[type="submit"]').boundingBox()];
        expect(toast.y + toast.height).toBeLessThanOrEqual(button.y);
    });

    test('imagen del sitio reemplazada: «Volver a la original» la recupera', async ({ page }) => {
        const server = await openWithServer(page);
        store.load().media.find((item) => item.section === 'image').replaced = true;
        await go(page, '#/archivos');
        await expect(page.locator('[data-restore]')).toHaveCount(1);
        await page.locator('[data-restore]').click();
        await box(page).locator('[data-ok]').click();
        await expect(page.locator('.adm-toast', { hasText: 'Volvió la imagen original.' })).toBeVisible();
        await expect(page.locator('[data-restore]')).toHaveCount(0);
        expect(server.calls).toContain('POST /api/admin/media/restore');
    });

    test('con la red lenta, un segundo clic en «Nuevo curso» no borra lo que ya se escribe', async ({ page }) => {
        const server = await openWithServer(page, '#/cursos');
        server.before = async (key) => { if (key === 'GET /api/admin/media') await new Promise((resolve) => { setTimeout(resolve, 400); }); return false; };
        await page.locator('#new-course').click();
        await expect(page.locator('#new-course')).toBeDisabled();
        await page.locator('#new-course').dispatchEvent('click');
        await box(page).locator('[name="title_es"]').fill('Curso nuevo');
        await page.waitForTimeout(900);
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Curso nuevo');
    });
});
