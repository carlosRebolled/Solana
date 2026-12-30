// Panel de administración en el navegador (site/admin/): lo que no se ve en las pruebas de tests/admin/, como ventanas,
// foco del teclado, cambios sin guardar, celular y colores. La primera parte usa la versión de demostración. La segunda,
// un servidor simulado: la página se marca como «production» (igual que PageController.js) y /api lo responde el mismo
// código de la demostración, aquí en Node, para poder cortar la red, vencer la sesión o demorar una subida.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';
import { NO_HOURS, cleanHours } from '../../site/js/call-rules.js';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'http://127.0.0.1', pathname: '/admin.html' };
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

async function openPanel(page, hash = '#/overview', { role = 'admin', theme = 'dark' } = {}) {
    await page.addInitScript((value) => { if (!localStorage.getItem('solara-theme')) localStorage.setItem('solara-theme', value); }, theme);
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    if (hash !== '#/overview') await go(page, hash);
}
// Cambia de sección y espera a que se dibuje (el contenedor se cambia por uno nuevo en cada una).
async function go(page, hash) {
    const before = await page.locator('#adm-main').elementHandle();
    await page.evaluate((value) => { location.hash = value; }, hash);
    await page.waitForFunction((old) => !old.isConnected, before);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await expect(page.locator('#adm-main .adm-skeleton'), 'ya llegaron los datos').toHaveCount(0);
}
const box = (page) => page.locator('#adm-dialog');
const lesson = (page, index = 0) => page.locator('#lesson-list .adm-lesson').nth(index);

// ---------- Demostración ----------

test('ventanas: tienen nombre, los avisos quedan encima y preguntan antes de perder lo escrito', async ({ page }) => {
    const answer = await answerAsk(page);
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
    const askedTimes = async (times) => { await expect.poll(() => answer.asked.length).toBe(times); await expect(page.locator('.ask')).toHaveCount(0); };
    await page.keyboard.press('Escape');
    await askedTimes(1);
    await page.keyboard.press('Escape');
    await askedTimes(2);
    await box(page).locator('[data-close]').first().click();
    await askedTimes(3);
    await expect(box(page)).toBeVisible();
    await expect(box(page).locator('[name="title_es"]')).toHaveValue('Un título a medias');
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
    await go(page, '#/coupons');
    await page.locator('#new-coupon').click();
    await box(page).locator('[name="code"]').fill('viejo');
    await box(page).locator('[name="value"]').fill('10');
    await box(page).locator('[name="expires_at"]').fill('2020-01-01');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'la fecha de vencimiento ya pasó' })).toBeVisible();
    await expect(page.locator('[data-code="VIEJO"]')).toContainText('Vencido');
    await expect(page.locator('[data-code="VIEJO"]')).toContainText('1 ene 2020');
});

test('el error de un formulario se lee junto a «Guardar», sin un aviso que lo repita y tape el botón', async ({ page }) => {
    for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openPanel(page, '#/settings');
        const form = page.locator('[data-key="contactInfo"]');
        const email = await form.locator('[name="email"]').inputValue();
        await form.locator('[name="email"]').fill('correo-mal');
        await form.locator('[type="submit"]').click();
        await expect(form.locator('.adm-error')).toHaveText('El correo no tiene un formato válido.');
        await expect(form.locator('.adm-error')).toBeInViewport({ ratio: 1 });
        await expect(form.locator('[type="submit"]')).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.adm-toast.error')).toHaveCount(0);
        await form.locator('[name="email"]').fill(email); // como estaba: nada que preguntar al salir
    }
    // Este formulario no tiene dónde decirlo: ahí sí sale el aviso.
    await openPanel(page, '#/people/demo-u1');
    await page.locator('#credits-form [name="amount"]').fill('5');
    await page.locator('#credits-form [type="submit"]').click();
    await expect(page.locator('.adm-toast.error')).toBeVisible();
});

test('cambios sin guardar: mover una clase no borra lo escrito y salir de la ficha pregunta', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, '#/courses/campo');
    const text = page.locator('#course-form [name="description_es"]');
    await text.fill('Descripción a medio escribir');
    const [first, second] = await page.locator('#lesson-list strong').allTextContents();
    await lesson(page).locator('[data-move="1"]').click();
    await expect(page.locator('#lesson-list strong')).toHaveText([second, first]);
    await expect(text).toHaveValue('Descripción a medio escribir');

    answer.accept = false;
    await page.locator('#adm-nav a', { hasText: 'Cupones' }).click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(page).toHaveURL(/#\/courses\/campo$/);
    await expect(text).toHaveValue('Descripción a medio escribir');

    // Guardado: ya no pregunta al salir.
    await page.locator('#course-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Curso guardado.' })).toBeVisible();
    await page.locator('#adm-nav a', { hasText: 'Cupones' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    expect(answer.asked).toHaveLength(1);
});

test('persona: dar un acceso no borra lo escrito en los datos de la cuenta', async ({ page }) => {
    await openPanel(page, '#/people/demo-u3');
    await page.locator('#user-form [name="profession"]').fill('Guía de campo');
    await page.locator('#grant-form [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Acceso dado.' })).toBeVisible();
    await expect(page.locator('#user-form [name="profession"]')).toHaveValue('Guía de campo');
});

test('mensajes: guardar uno no borra la nota que se escribe en otro', async ({ page }) => {
    await openPanel(page, '#/messages?status=everything');
    const cards = page.locator('#feedback-list [data-id]');
    expect(await cards.count()).toBeGreaterThan(1);
    // Cada mensaje es un renglón que se abre, y pueden quedar varios abiertos.
    for (const index of [0, 1]) await cards.nth(index).locator('summary').click();
    await cards.nth(1).locator('[name="admin_note"]').fill('Nota a medias');
    await cards.nth(0).locator('[name="admin_note"]').fill('Respondido');
    await cards.nth(0).locator('.adm-msg-note [type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Mensaje actualizado.' })).toBeVisible();
    await expect(cards.nth(0).locator('[name="admin_note"]')).toHaveValue('Respondido');
    await expect(cards.nth(1).locator('[name="admin_note"]')).toHaveValue('Nota a medias');
});

test('cursos: quitar el Early Bird avisa del precio que se pierde y afectar a estudiantes pide confirmar', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, '#/courses/biodiversidad');
    const status = page.locator('#course-form [name="status"]');
    const save = page.locator('#course-form [type="submit"]');
    await status.selectOption('archived');
    answer.accept = false;
    await save.click();
    await expect.poll(() => answer.asked[0]).toMatch(/Se quitará el precio Early Bird de \$29\sUSD/);
    await expect(page.locator('.ask')).toHaveCount(0);
    await expect(status).toHaveValue('archived');
    await expect(page.locator('.adm-head .adm-badge').first()).toHaveText(/Early Bird/);

    // Un curso con estudiantes a borrador: el servidor pregunta; al decir que no, nada cambia ni se pierde.
    answer.accept = true; // sale de esta ficha sin guardar
    await page.goto('/admin.html#/courses/campo');
    // Hasta que se dibuja el otro curso, sigue a la vista el título de este.
    await expect(page.locator('#adm-main h1')).toHaveText('Fundamentos de trabajo de campo');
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
    await openPanel(page, '#/courses/campo');
    // Basta con un idioma: solo falta el título si están vacíos los dos, y se pide en inglés, que va primero.
    for (const lang of ['en', 'es']) await page.locator(`#course-form [name="title_${lang}"]`).fill('');
    await page.locator('#course-form [type="submit"]').click();
    await expect(page.locator('#course-form .adm-error')).toHaveText('Falta el campo «Título (inglés)».');
    await expect(page.locator('#course-form [name="title_en"]')).toBeFocused();
    await expect(page.locator('#course-form [name="title_en"]')).toHaveAttribute('aria-invalid', 'true');

    await answerAsk(page);
    await go(page, '#/settings');
    const rewards = page.locator('[data-key="rewards"]');
    const course = rewards.locator('[name="course"]');
    const before = await course.inputValue();
    await course.fill('');
    await rewards.locator('[type="submit"]').click();
    await expect(rewards.locator('.adm-error')).toContainText('Escribe un número en «Cada curso terminado»');
    await expect(course).toBeFocused();
    await go(page, '#/overview');
    await go(page, '#/settings');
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
    await openPanel(page, '#/courses/campo');
    await lesson(page).locator('[data-edit]').focus();
    await page.keyboard.press('Tab');
    const upload = lesson(page).locator('[data-upload]');
    await expect(upload).toBeFocused();
    await expect(upload).toHaveAccessibleName(/Cambiar video de «.+»/);
    expect(await upload.evaluate((node) => getComputedStyle(node.parentElement).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    expect((await asked).isMultiple()).toBe(false);

    await go(page, '#/media');
    const replace = page.locator('[data-replace]').first();
    await replace.focus();
    await expect(replace).toBeFocused();
    await expect(replace).toHaveAccessibleName(/Reemplazar «.+»/);
});

test('teclado: «Ir al contenido» funciona y, al mover una clase, el foco sigue en su fila', async ({ page }) => {
    await openPanel(page, '#/courses/campo');
    await page.locator('.adm-skip').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#adm-main')).toBeFocused();
    await expect(page).toHaveURL(/#\/courses\/campo$/);

    const name = await lesson(page).locator('strong').textContent();
    await lesson(page).locator('[data-move="1"]').focus();
    await page.keyboard.press('Enter');
    await expect(lesson(page, 1).locator('strong')).toHaveText(name);
    await expect.poll(() => page.evaluate(() => document.activeElement.closest('.adm-lesson')?.querySelector('strong').textContent)).toBe(name);
});

test('convenios: tocar a una persona en «Becas usadas» abre su ficha y cierra la ventana', async ({ page }) => {
    await openPanel(page, '#/agreements');
    await page.locator('[data-agreement="demo-a1"] [data-detail]').click();
    await box(page).locator('#redemption-list a').click();
    await expect(page.locator('#user-form')).toBeVisible();
    await expect(box(page)).toBeHidden();
});

test('reembolso: muestra días, avance y garantía antes de confirmar', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, '#/orders');
    await page.locator('[data-order="DEMO-1002"] [data-menu]').click();
    await page.locator('[data-order="DEMO-1002"] [data-refund]').click();
    await expect(box(page)).toContainText('Se pagó hace 12 días');
    await expect(box(page)).toContainText('1 de 2 clases completadas: 50 %');
    await expect(box(page)).toContainText('o con más de la mitad de un curso completado');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('[data-order="DEMO-1002"]')).toContainText('Reembolsado');
});

test('interesados: marcar como avisado deja la marca y no mueve el foco de la fila', async ({ page }) => {
    await openPanel(page, '#/waitlist');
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
    await expect(page).toHaveURL(/#\/courses\/biodiversidad$/);
    await expect(box).toHaveCount(0);
    await page.locator('#adm-find').click();
    await box.locator('input').fill('ana');
    await box.getByRole('link', { name: /en Personas/ }).click();
    await expect(page).toHaveURL(/#\/people\?q=ana$/);
    await expect(page.locator('#user-search [name="q"]')).toHaveValue('ana');
    await page.locator('#adm-find').click();
    await box.locator('input').fill('nuevo cupon');
    await page.keyboard.press('Enter');
    await expect(box.locator('[name="code"]')).toBeVisible();
    await expect(page).toHaveURL(/#\/coupons$/);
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
    await openPanel(page, '#/courses/campo');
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

test('correos: responder un mensaje lo resuelve, queda en el historial y el colaborador no puede enviar', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, '#/messages');
    const card = page.locator('#feedback-list [data-id]').filter({ has: page.locator('[data-reply]') }).first();
    const id = await card.getAttribute('data-id');
    await card.locator('summary').click();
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
    await go(page, '#/emails');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('Respuesta');
    await page.locator('[data-view]').click();
    await expect(box).toContainText('Gracias por escribirnos.');
    await box.locator('[data-close]').click();
    await openPanel(page, '#/messages', { role: 'editor' });
    await expect(page.locator('[data-reply]')).toHaveCount(0);
    await expect(page.locator('#adm-nav a', { hasText: 'Correos' })).toHaveCount(0);
});

test('textos: se edita uno de la portada, queda marcado y se puede volver al original', async ({ page }) => {
    await openPanel(page, '#/texts');
    const row = page.locator('tr[data-index]', { hasText: 'Habilidades de campo para educadores' });
    await row.locator('[data-edit]').click();
    const box = page.locator('dialog[open]');
    await box.locator('[name="es"]').fill('Título nuevo');
    await box.locator('[type="submit"]').click();
    await expect(box).toHaveCount(0);
    const changed = page.locator('tr[data-index]', { hasText: 'Título nuevo' });
    await expect(changed).toContainText('Cambiado');
    await page.locator('.adm-chips a', { hasText: 'Cambiados (1)' }).click();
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

test('textos: al cambiar una frase larga, en el celular se ve esa y no la corta de antes', async ({ page }) => {
    await openPanel(page);
    const result = await page.evaluate(async () => {
        const { applyTexts, textsOf } = await import(new URL('./js/texts.js', document.baseURI).href);
        const html = '<p class="solo-amplio" data-en="Long" data-es="Larga"></p><p class="solo-celular" data-short data-en="Short" data-es="Corta"></p>';
        const after = (texts) => { const box = document.createElement('div'); box.innerHTML = html; applyTexts(box, texts); return [...box.children].map((node) => `${node.dataset.es} ${node.className}`.trim()); };
        const box = document.createElement('div');
        box.innerHTML = html;
        const own = { es: 'Mía', en: 'Mine' };
        return [textsOf(box).map((text) => Boolean(text.phone)), after({ Long: own }), after({ Short: own }), after({ Long: own, Short: { es: 'Mía corta', en: 'Mine, short' } })];
    });
    expect(result).toEqual([[false, true], ['Mía'], ['Larga solo-amplio', 'Mía solo-celular'], ['Mía solo-amplio', 'Mía corta solo-celular']]);
});

test('listas: el buscador filtra mientras se escribe y sigue después de marcar a una persona', async ({ page }) => {
    await openPanel(page, '#/waitlist');
    const rows = page.locator('#leads-list tbody tr:visible');
    await expect(rows).toHaveCount(3);
    await page.getByLabel('Buscar interesado').fill('SOLIS valeria');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('[data-list-count]')).toHaveText('1 de 3');
    // «Copiar correos» cuenta solo a las personas que se ven y siguen por avisar.
    const pending = page.locator('[data-copy-emails]');
    await expect(pending).toHaveText('Copiar 1 correo por avisar');
    await rows.getByRole('button', { name: /Marcar avisado/ }).click();
    await expect(pending).toHaveCount(0);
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
    await openPanel(page, '#/coupons');
    await page.locator('[data-code] [data-edit]').first().click();
    await page.locator('dialog[open] [type="submit"]').click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await go(page, '#/activity');
    await page.getByLabel('Sección').selectOption({ label: 'Pedidos y cupones' });
    // Una lista desplegable se aplica al elegir, sin tocar «Buscar».
    await expect(page).toHaveURL(/#\/activity\?area=/);
    await expect(page.locator('.adm-result')).toContainText('Pedidos y cupones');
    await expect(page.locator('td[data-label="Acción"]').first()).toContainText('Editó el cupón');
    await page.getByLabel('Sección').selectOption({ label: 'Archivos' });
    await expect(page.locator('td[data-label="Acción"]')).toHaveCount(1);
    await page.getByLabel('Quién').selectOption({ label: 'Administración de demostración' });
    await expect(page.locator('.adm-empty')).toContainText('Nada coincide con estos filtros.');
    await expect(page.getByLabel('Sección')).toHaveValue('media');
});

test('blog: «Ver» abre el artículo también cuando el sitio está en una subcarpeta (GitHub Pages)', async ({ page }) => {
    await openPanel(page, '#/blog');
    const href = await page.locator('[data-post] a', { hasText: 'Ver' }).first().getAttribute('href');
    expect(new URL(href, 'https://ejemplo.test/Solana/admin.html').pathname).toBe('/Solana/article.html');
    expect((await page.request.get(new URL(href, page.url()).href)).status()).toBe(200);
});

test('al pasar rápido de una sección a otra, el título de la pestaña es el de la que se ve', async ({ page }) => {
    await openPanel(page);
    await page.evaluate(() => { location.hash = '#/orders'; setTimeout(() => { location.hash = '#/blog'; }, 0); });
    await expect(page.locator('#adm-main h1')).toHaveText('Blog');
    await page.waitForTimeout(300);
    await expect(page).toHaveTitle(/^(\(\d+\) )?Blog/);
    // Una página que no existe lleva a la última que hay.
    await go(page, '#/people?page=9');
    await expect(page.locator('#adm-main tbody tr').first()).toContainText('@');
    await expect(page.locator('#adm-main')).not.toContainText('Página 9');
});

test('celular y anchos intermedios: ninguna sección se sale de la pantalla y el nombre de la clase se lee', async ({ page }) => {
    test.setTimeout(90_000);
    await openPanel(page);
    const sections = ['panel', 'cursos', 'cursos/campo', 'escuelas', 'archivos', 'archivos?type=videos', 'blog', 'personas', 'personas/demo-u1', 'chat', 'notificaciones', 'pedidos', 'cupones', 'convenios', 'organizaciones', 'interesados', 'mensajes', 'ajustes', 'registro'];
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

test('cada sección empieza desde arriba; «Atrás» y «← Cursos» vuelven a donde se estaba', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await openPanel(page, '#/courses');
    const y = () => page.evaluate(() => Math.round(scrollY));
    const down = async (distance) => { await page.evaluate((value) => scrollTo(0, value), distance); await expect.poll(y).toBeGreaterThan(300); return y(); };
    const place = await down(700);
    await go(page, '#/orders');
    expect(await y(), 'otra sección').toBe(0);
    await down(500);
    await page.goBack();
    await expect(page.locator('#adm-main h1')).toHaveText('Cursos y clases');
    await expect.poll(y, 'con «Atrás»').toBe(place);

    await page.locator('#adm-main tr[data-course]').last().locator('a[href^="#/courses/"]').first().click();
    await expect(page.locator('#course-form')).toBeVisible();
    await expect.poll(y, 'una ficha').toBe(0);
    await down(400);
    await page.locator('#adm-main a', { hasText: '← ' }).first().click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cursos y clases');
    await expect.poll(y, 'con el enlace de la ficha').toBeGreaterThan(300);
});

test('menú lateral: conserva su lugar y el foco cuando cambia un número, y muestra la sección abierta', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 560 });
    await openPanel(page, '#/activity');
    const nav = page.locator('#adm-nav');
    await expect(nav.locator('[aria-current]')).toBeInViewport({ ratio: 0.95 });
    const top = await nav.evaluate((node) => node.scrollTop);
    expect(top).toBeGreaterThan(0);
    // En un solo paso: si llega un número entre buscar el enlace y enfocarlo, el menú ya es otro y el foco se pondría en uno que no está.
    await page.evaluate(() => document.querySelector('#adm-nav a[href="#/settings"]').focus({ preventScroll: true }));
    // Alguien escribe en el chat mientras tanto: cambia el número del menú.
    await page.evaluate(async () => (await import('/admin/controllers/chat-presence.js')).setWaiting(7));
    await expect(nav.locator('a[href="#/chat"]')).toContainText('7');
    await expect(nav.locator('a[href="#/settings"]')).toBeFocused();
    expect(await nav.evaluate((node) => node.scrollTop)).toBe(top);
});

test('letra al 175 %: las ventanas, los avisos y el aviso de demostración caben en la pantalla', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
    const inside = async (locator, label) => {
        await expect(locator).toBeVisible();
        const { width, height } = page.viewportSize();
        await expect.poll(async () => { const at = await locator.boundingBox(); return at && [at.x >= 0, at.y >= 0, at.x + at.width <= width + 1, at.y + at.height <= height + 1]; }, label).toEqual([true, true, true, true]);
    };
    for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(size);
        await openPanel(page, '#/coupons');
        await page.locator('tr[data-code] [data-menu]').first().click();
        await page.locator('tr[data-code] [data-delete]').first().click();
        await inside(page.locator('.ask'), `pregunta a ${size.width} px`);
        await page.locator('.ask .is-cancel').click();
        expect((await page.locator('body > .env-banner').boundingBox()).height, 'el aviso de demostración no ocupa media pantalla').toBeLessThan(size.height / 3);
        await page.locator('#new-coupon').click();
        await box(page).locator('[name="code"]').fill('GRANDE');
        await box(page).locator('[name="value"]').fill('10');
        await box(page).locator('[type="submit"]').click();
        await inside(page.locator('.adm-toast').first(), `aviso a ${size.width} px`);
        await page.evaluate(async () => (await import('/admin/models/demo/store.js')).reset());
    }
});

test('un identificador repetido se marca en su campo y el error queda a la vista junto a «Guardar»', async ({ page }) => {
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openPanel(page, '#/courses');
        await page.locator('#new-course').click();
        await box(page).locator('[name="title_es"]').fill('Otro curso');
        await box(page).locator('[name="id"]').fill('campo');
        await box(page).locator('[type="submit"]').click();
        await expect(box(page).locator('.adm-error')).toHaveText('Ya existe un curso con ese identificador.');
        await expect(box(page).locator('.adm-error')).toBeInViewport({ ratio: 1 });
        await expect(box(page).locator('[name="id"]')).toHaveAttribute('aria-invalid', 'true');
        await expect(box(page).locator('[name="id"]')).toBeFocused();
        await box(page).locator('[name="id"]').fill('');
        await page.keyboard.press('Escape');
        await page.locator('.ask .is-danger').click();
    }
});

test('ventana en el celular con el texto agrandado: se ve completa y llega a sus botones', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
    await page.setViewportSize({ width: 390, height: 700 });
    await openPanel(page, '#/orders');
    await page.locator('[data-order="DEMO-1002"] [data-menu]').click();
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
        await openPanel(page, '#/courses', { theme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const visible = async (locator, label) => expect(await contrast(locator), label).toBeGreaterThanOrEqual(4.5);
        await visible(page.locator('.adm-chips [aria-current="true"]'), 'filtro elegido');
        const badges = page.locator('tbody .adm-badge');
        for (let index = 0; index < await badges.count(); index += 1) {
            await visible(badges.nth(index), await badges.nth(index).textContent());
            expect(await badges.nth(index).evaluate((node) => getComputedStyle(node).backgroundColor), 'la etiqueta tiene fondo').not.toBe('rgba(0, 0, 0, 0)');
        }
        await go(page, '#/orders');
        await visible(page.locator('[data-refund]').first(), 'Reembolsar');
        await go(page, '#/coupons');
        await visible(page.locator('[data-delete]').first(), 'Borrar');
    });
}

// ---------- Con servidor simulado ----------

const ANA = { id: 'demo-admin', role: 'admin' };

// `down`: corta la red. `expired`: la sesión venció. `before(clave, ruta)` puede responder antes que la demostración.
async function openWithServer(page, hash = '#/overview') {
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

// Lo mínimo para que se reconozca como un MP4 (site/js/mp4.js).
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(988)]);

test.describe('con servidor', () => {
    // El servidor simulado guarda sus datos en este proceso: una prueba a la vez.
    test.describe.configure({ mode: 'default' });

    test('llamadas: la primera vez, con guardar las horas ya se pueden elegir; sin la casilla, dice que falta publicarlo', async ({ page }) => {
        const server = await openWithServer(page);
        const sent = [];
        server.before = async (key, route) => {
            if (!key.endsWith(' /api/admin/calls/hours')) return false;
            const hours = key.startsWith('PUT') ? route.request().postDataJSON().hours : null;
            try { if (hours) sent.push(cleanHours(hours)); } catch (problem) { await route.fulfill({ status: 400, json: { error: { code: 'bad_request', message: problem.message, details: { field: 'week' } } } }); return true; }
            await route.fulfill({ json: { hours: hours ?? NO_HOURS, updated_at: hours ? '2026-12-23T12:00:00.000Z' : null, slots: [] } });
            return true;
        };
        await page.evaluate(() => { location.hash = '#/calls?view=hours'; });
        const publish = page.locator('#call-hours [name="open"]');
        const save = page.getByRole('button', { name: 'Guardar horario' });
        await expect(publish).toBeChecked();
        await expect(page.locator('#call-preview')).toContainText('Agrega las horas de un día');
        // Sin horas no hay nada que publicar.
        await save.click();
        await expect(page.locator('#call-hours .adm-error')).toContainText('Agrega las horas de al menos un día');
        await page.locator('[data-weekday="1"] [data-range-add]').click();
        await expect(page.locator('#call-preview')).toContainText('horas libres');
        await save.click();
        await expect(page.locator('.adm-toast', { hasText: 'Horario guardado y publicado.' })).toBeVisible();
        expect(sent.at(-1)).toMatchObject({ open: true, week: { 1: [['09:00', '12:00']] } });
        await publish.uncheck();
        await save.click();
        await expect(page.locator('.adm-toast', { hasText: 'Horario guardado, pero sin publicar.' })).toBeVisible();
        expect(sent.at(-1).open).toBe(false);
        // Ya guardado sin publicar, la casilla no se marca sola.
        await expect(publish).not.toBeChecked();
    });

    test('cambiar el correo de quien entra con Google: explica por qué hay que darle un enlace', async ({ page }) => {
        const server = await openWithServer(page);
        server.before = async (key, route) => {
            if (key !== 'PUT /api/admin/users/demo-u1') return false;
            await route.fulfill({ json: { ok: true, reason: 'email', resetLink: 'https://solara.test/login.html?reset=abc', expiresInHours: 72 } });
            return true;
        };
        await go(page, '#/people/demo-u1');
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
        await go(page, '#/orders');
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

    test('en otra pestaña cambia la cuenta del campus: el panel no se recarga ni pierde lo escrito', { tag: '@esencial' }, async ({ page, context }) => {
        const server = await openWithServer(page, '#/blog');
        expect(server.calls.filter((key) => /site-data|\/api\/me$/.test(key)), 'el panel no pide los datos del campus').toEqual([]);
        await page.evaluate(() => { window.sameLoad = true; });
        await page.locator('#new-post').click();
        await box(page).locator('[name="title_es"]').fill('Un título a medias');
        const other = await context.newPage();
        await other.goto('/favicon.svg'); // mismo sitio, sin código
        const asked = page.waitForRequest('**/api/admin/me');
        await other.evaluate(() => localStorage.setItem('solara-account', 'otra-persona'));
        await asked;
        await page.waitForTimeout(400);
        expect(await page.evaluate(() => window.sameLoad)).toBe(true);
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Un título a medias');

        // Si la que entró es de estudiante, el panel deja de mostrar los datos, lo explica y guarda lo escrito para cuando vuelva.
        let student = true;
        server.before = async (key, route) => {
            if (key !== 'GET /api/admin/me' || !student) return false;
            await route.fulfill({ status: 403, json: { error: { code: 'forbidden', message: 'No tienes permiso para esta acción.' } } });
            return true;
        };
        await other.evaluate(() => localStorage.setItem('solara-account', 'una-estudiante'));
        await expect(page.locator('#adm-login')).toContainText('En otra pestaña entró una cuenta de estudiante, y el navegador mantiene una sola a la vez.');
        await expect(page.locator('#adm-shell')).toBeHidden();
        student = false;
        await signIn(page);
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Un título a medias');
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
        await expect(page.locator('#adm-who')).toContainText('Colaborador');
        await expect(box(page)).toBeHidden();
        expect(await page.content()).not.toContain('Esto es de Ana');
    });

    test('dos personas editan la misma clase: avisa, no cierra la ventana y al reabrirla se ve la versión nueva', { tag: '@esencial' }, async ({ page }) => {
        await openWithServer(page, '#/courses/campo');
        await lesson(page).locator('[data-edit]').click();
        await box(page).locator('[name="summary_es"]').fill('Lo que escribió Ana');
        const { lessons } = await demoRequest('GET', '/api/admin/courses/campo');
        await demoRequest('PUT', `/api/admin/lessons/${lessons[0].id}`, { ...lessons[0], title_es: 'Título de Luis' });
        await box(page).locator('[type="submit"]').click();
        await expect(box(page).locator('.adm-error')).toContainText('Alguien cambió esto mientras lo editabas');
        await expect(box(page).locator('[name="summary_es"]')).toHaveValue('Lo que escribió Ana');
        await answerAsk(page);
        await box(page).locator('[data-close]').click();
        await expect(lesson(page).locator('strong')).toHaveText('Título de Luis');
        await lesson(page).locator('[data-edit]').click();
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Título de Luis');
    });

    test('ficha abierta desde antes: guardar un dato no devuelve el rol ni reactiva la cuenta', async ({ page }) => {
        const server = await openWithServer(page, '#/people/demo-u1');
        const saved = () => store.load().users.find((user) => user.id === 'demo-u1');
        Object.assign(saved(), { role: 'editor', status: 'active', marketing_opt_in: 1 });
        await page.reload();
        await expect(page.locator('#user-form [name="role"]')).toHaveValue('editor');
        // Mientras tanto, otra persona le quita el acceso y las novedades.
        await demoRequest('PUT', '/api/admin/users/demo-u1', { role: 'student', status: 'disabled', marketing: false });
        const sent = [];
        server.before = async (key, route) => { if (key === 'PUT /api/admin/users/demo-u1') sent.push(route.request().postDataJSON()); return false; };
        await page.locator('#user-form [name="profession"]').fill('Guardaparques');
        await page.locator('#user-form [type="submit"]').click();
        await expect(page.locator('.adm-toast', { hasText: 'Cuenta guardada.' })).toBeVisible();
        expect(sent).toEqual([{ profession: 'Guardaparques' }]);
        expect([saved().role, saved().status, Boolean(saved().marketing_opt_in), saved().profession]).toEqual(['student', 'disabled', false, 'Guardaparques']);
        await expect(page.locator('#user-form [name="role"]'), 'la ficha trae lo que hay ahora').toHaveValue('student');
    });

    test('cupón desactivado mientras se editaba: avisa, no lo activa y al reabrirlo se ve como está', async ({ page }) => {
        await openWithServer(page, '#/coupons');
        const [coupon] = (await demoRequest('GET', '/api/admin/coupons')).coupons.filter((item) => item.active);
        const row = page.locator(`[data-code="${coupon.code}"]`);
        const edit = async () => { await row.locator('[data-menu]').click(); await row.locator('[data-edit]').click(); };
        await edit();
        await demoRequest('PUT', `/api/admin/coupons/${coupon.code}`, { ...coupon, active: false });
        await box(page).locator('[name="label_es"]').fill('Texto nuevo');
        await box(page).locator('[type="submit"]').click();
        await expect(box(page).locator('.adm-error')).toContainText('Alguien cambió esto mientras lo editabas');
        await expect(box(page).locator('[name="label_es"]'), 'lo escrito sigue ahí').toHaveValue('Texto nuevo');
        expect(store.load().coupons.find((item) => item.code === coupon.code).active).toBeFalsy();
        await answerAsk(page);
        await box(page).locator('[data-close]').click();
        await edit();
        await expect(box(page).locator('[name="active"]')).not.toBeChecked();
    });

    test('un archivo con nombre .mp4 que no es un video ni siquiera empieza a subirse', async ({ page }) => {
        const server = await openWithServer(page, '#/courses/campo');
        await lesson(page).locator('[data-upload]').setInputFiles({ name: 'falso.mp4', mimeType: 'video/mp4', buffer: Buffer.from('esto es un texto') });
        await expect(page.locator('.adm-toast.error')).toContainText('no es un video MP4, aunque su nombre lo diga');
        expect(server.calls.filter((key) => key.includes('/uploads/video'))).toEqual([]);
        await expect(lesson(page).locator('.adm-progress')).toBeHidden();
    });

    test('subida de un video: la fila sigue bloqueada, no borra lo escrito y avisa antes de salir', async ({ page }) => {
        const server = await openWithServer(page, '#/courses/campo');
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
        await lesson(page).locator('[data-upload]').setInputFiles({ name: 'clase.mp4', mimeType: 'video/mp4', buffer: MP4 });
        await expect(lesson(page).locator('.adm-progress')).toBeVisible();
        expect(await leaving(), 'recargar cancelaría la subida').toBe(true);
        // Guardar el curso vuelve a dibujar la lista: la clase que sube sigue bloqueada.
        await page.locator('#course-form [type="submit"]').click();
        await expect(page.locator('.adm-toast', { hasText: 'Curso guardado.' })).toBeVisible();
        await expect(lesson(page).locator('[data-delete]')).toBeDisabled();
        await expect(lesson(page).locator('.adm-progress')).toBeVisible();
        await expect(lesson(page, 1).locator('[data-delete]')).toBeEnabled();
        // Al terminar no se pierde lo que se escribe en otro curso.
        await go(page, '#/courses/sendero');
        await page.locator('#course-form [name="description_es"]').fill('Escribiendo mientras sube');
        finish();
        await expect(page.locator('.adm-toast', { hasText: /^Video de «.+» subido\.$/ })).toBeVisible();
        await expect(page.locator('#course-form [name="description_es"]')).toHaveValue('Escribiendo mientras sube');
    });

    test('quitar un archivo de una clase pregunta, y el foco sigue dentro de la ventana', async ({ page }) => {
        const answer = await answerAsk(page);
        const server = await openWithServer(page, '#/courses');
        store.load().lessons.find((item) => item.course_id === 'campo' && item.position === 1).files = [{ id: 'f1', name: 'Guía.pdf', size: 2048 }];
        server.before = async (key, route) => (key.startsWith('DELETE') && key.includes('/files/') ? route.fulfill({ json: { ok: true } }).then(() => true) : false);
        await go(page, '#/courses/campo');
        await lesson(page).locator('[data-edit]').click();
        await box(page).locator('[name="summary_es"]').fill('Sin guardar');
        answer.accept = false;
        await box(page).locator('[data-unfile]').click();
        await expect.poll(() => answer.asked[0]).toContain('Se quitará «Guía.pdf»');
        await expect(box(page).locator('[data-file]')).toHaveCount(1);
        answer.accept = true;
        await box(page).locator('[data-unfile]').click();
        await expect(box(page).locator('[data-file]')).toHaveCount(0);
        await expect(box(page).locator('[name="summary_es"]')).toHaveValue('Sin guardar');
        expect(await box(page).evaluate((node) => node.contains(document.activeElement))).toBe(true);
    });

    test('varias clases seguidas: el aviso de la anterior no tapa los botones de la ventana', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await openWithServer(page, '#/courses/campo');
        await expect(page.locator('#lesson-list .adm-lesson').first()).toBeVisible();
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
        await go(page, '#/media');
        await expect(page.locator('[data-restore]')).toHaveCount(1);
        await page.locator('.adm-media-card', { has: page.locator('[data-restore]') }).locator('[data-menu]').click();
        await page.locator('[data-restore]').click();
        await page.locator('.ask .is-danger').click();
        await expect(page.locator('.adm-toast', { hasText: 'Volvió la imagen original.' })).toBeVisible();
        await expect(page.locator('[data-restore]')).toHaveCount(0);
        expect(server.calls).toContain('POST /api/admin/media/restore');
    });

    test('con la red lenta, un segundo clic en «Nuevo curso» no borra lo que ya se escribe', async ({ page }) => {
        const server = await openWithServer(page, '#/courses');
        server.before = async (key) => { if (key === 'GET /api/admin/media') await new Promise((resolve) => { setTimeout(resolve, 400); }); return false; };
        await page.locator('#new-course').click();
        await expect(page.locator('#new-course')).toBeDisabled();
        await page.locator('#new-course').dispatchEvent('click');
        await box(page).locator('[name="title_es"]').fill('Curso nuevo');
        await page.waitForTimeout(900);
        await expect(box(page).locator('[name="title_es"]')).toHaveValue('Curso nuevo');
    });
});
