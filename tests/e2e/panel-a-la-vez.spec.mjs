// El panel con dos personas a la vez, con dos pestañas y con «Atrás»: nadie pisa sin verlo lo que guardó otra persona, al cerrar
// la sesión en una pestaña la otra no sigue mostrando los datos, y volver atrás no pierde el lugar ni lo escrito.
import { test, expect } from '@playwright/test';

async function openPanel(page, hash, role = 'admin') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await go(page, hash);
}
async function go(page, hash) {
    await page.evaluate((value) => { location.hash = value; }, hash);
    await expect(page.locator('#adm-main .adm-skeleton'), 'ya llegaron los datos').toHaveCount(0);
}
// Lo que guarda otra persona del equipo mientras esta página está abierta.
const other = (page, method, path, body) => page.evaluate(async (args) => (await import('/admin/models/demo/server.js')).demoRequest(...args), [method, path, body]);
const toast = (page, text) => page.locator('.adm-toast', { hasText: text });
const asked = (page) => page.locator('dialog.ask[open]');

test('mensajes: resolver uno no borra la nota que otra persona acaba de dejar, y dos notas distintas se avisan', async ({ page }) => {
    await openPanel(page, '#/messages?status=everything');
    const saved = async (id) => (await other(page, 'GET', '/api/admin/feedback?q=')).feedback.find((item) => item.id === id);
    const row = (id) => page.locator(`#feedback-list [data-id="${id}"]`);

    await row('demo-f1').locator('summary').click();
    await other(page, 'PUT', '/api/admin/feedback/demo-f1', { admin_note: 'Ya la llamé' });
    await row('demo-f1').locator('[data-status="resolved"]').click();
    await expect(toast(page, 'Mensaje resuelto.')).toBeVisible();
    expect(await saved('demo-f1')).toMatchObject({ status: 'resolved', admin_note: 'Ya la llamé' });

    // Dos notas distintas: se muestra la otra y lo escrito sigue ahí para juntarlas.
    await row('demo-f2').locator('summary').click();
    const note = row('demo-f2').locator('[name="admin_note"]');
    await note.fill('Avisarle el lunes');
    await other(page, 'PUT', '/api/admin/feedback/demo-f2', { status: 'resolved', admin_note: 'Avisada' });
    await row('demo-f2').locator('.adm-msg-note [type="submit"]').click();
    await expect(row('demo-f2').locator('.adm-msg-note .adm-error')).toContainText('Otra persona guardó esta nota mientras escribías: «Avisada»');
    await expect(note).toHaveValue('Avisarle el lunes');
    await note.fill('Avisada. Llamar el lunes');
    await row('demo-f2').locator('.adm-msg-note [type="submit"]').click();
    // En la casilla seguía «Leído»: se explica por qué no quedó así.
    await expect(toast(page, 'Guardado. El mensaje sigue resuelto: otra persona del equipo ya lo resolvió.')).toBeVisible();
    expect(await saved('demo-f2'), 'sigue resuelto').toMatchObject({ status: 'resolved', admin_note: 'Avisada. Llamar el lunes' });
    await expect(row('demo-f2').locator('.adm-msg-marks')).toContainText('Resuelto');
});

test('textos: el mismo texto editado por dos personas no se reemplaza sin verlo', async ({ page }) => {
    await openPanel(page, '#/texts?on-page=blog');
    const edit = page.locator('tr[data-index] [data-edit]').first();
    await edit.click();
    const box = page.locator('#adm-dialog');
    const key = await box.locator('[name="en"]').inputValue();
    await other(page, 'PUT', '/api/admin/settings/texts', { value: { [key]: { es: 'De otra persona', en: 'Someone else’s' } } });
    await box.locator('[name="es"]').fill('Mi versión');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('.adm-error')).toContainText('Alguien cambió esto mientras lo editabas');
    await expect(box.locator('[name="es"]')).toHaveValue('Mi versión');
    expect((await other(page, 'GET', '/api/admin/settings')).settings.texts[key].es).toBe('De otra persona');

    // La lista ya trae lo nuevo: al abrirlo otra vez se ve y se puede cambiar.
    await box.locator('[data-close]').click();
    await asked(page).getByRole('button', { name: 'Cerrar sin guardar' }).click();
    await edit.click();
    await expect(box.locator('[name="es"]')).toHaveValue('De otra persona');
    await box.locator('[name="es"]').fill('Mi versión');
    await box.locator('[type="submit"]').click();
    await expect(toast(page, 'Texto guardado.')).toBeVisible();
});

test('ajustes: si otra persona guardó antes, entra lo nuevo, lo escrito se queda y se puede guardar', async ({ page }) => {
    await openPanel(page, '#/settings');
    const form = page.locator('[data-key="contactInfo"]');
    const { settings: { contactInfo } } = await other(page, 'GET', '/api/admin/settings');
    await form.locator('[name="phone"]').fill('+506 2222 2222');
    await other(page, 'PUT', '/api/admin/settings/contactInfo', { value: { ...contactInfo, whatsapp: '+506 8888 8888' } });
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toContainText('Otra persona cambió «WhatsApp» mientras editabas');
    await expect(form.locator('[name="whatsapp"]')).toHaveValue('+506 8888 8888');
    await expect(form.locator('[name="phone"]')).toHaveValue('+506 2222 2222');
    await form.locator('[type="submit"]').click();
    await expect(toast(page, 'Ajuste guardado.')).toBeVisible();
    expect((await other(page, 'GET', '/api/admin/settings')).settings.contactInfo).toMatchObject({ phone: '+506 2222 2222', whatsapp: '+506 8888 8888' });

    // Las dos cambiaron el mismo dato: antes de reemplazarlo se ve qué había puesto la otra persona.
    await form.locator('[name="phone"]').fill('+506 1111 1111');
    await form.locator('[name="whatsapp"]').fill('+506 1111 1111');
    await other(page, 'PUT', '/api/admin/settings/contactInfo', { value: { ...contactInfo, phone: '+506 9999 9999', whatsapp: '' } });
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toContainText('Otra persona cambió «Teléfono» (puso «+506 9999 9999») y «WhatsApp» (lo dejó vacío) mientras editabas');
    await expect(form.locator('[name="phone"]')).toHaveValue('+506 1111 1111');
});

test('dos pestañas: cerrar la sesión o cambiar de cuenta en una cambia también la otra', async ({ page, context }) => {
    await openPanel(page, '#/people');
    await page.locator('tbody tr').first().waitFor();
    const second = await context.newPage();
    await openPanel(second, '#/overview');
    await second.locator('#adm-logout').click();
    await expect(second.locator('#adm-gate')).toContainText('Cerraste sesión.');
    await expect(page.locator('#adm-gate')).toContainText('La sesión se cerró en otra pestaña.');
    await expect(page.locator('#adm-shell')).toBeHidden();

    // Entra una persona colaboradora en la otra pestaña: esta deja de mostrar lo de antes y dice quién está.
    await page.locator('[data-demo-role="admin"]').click();
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await go(page, '#/people');
    await expect(page.locator('#adm-main h1')).toHaveText('Personas');
    await second.goto('/admin.html?demo=editor');
    await expect(second.locator('#adm-main h1')).toBeVisible();
    await expect(toast(page, 'el panel ya muestra esa cuenta')).toBeVisible();
    await expect(page.locator('#adm-who')).toContainText('Colaborador');
    await expect(page.locator('#adm-main'), 'esa cuenta no ve las personas').not.toContainText('cuentas de estudiantes');
});

test('«Atrás» con algo sin guardar: seguir editando no pierde el lugar ni la sección anterior', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await openPanel(page, '#/coupons');
    await go(page, '#/settings');
    const phone = page.locator('[data-key="contactInfo"] [name="phone"]');
    await phone.fill('+506 2222 2222');
    const y = () => page.evaluate(() => Math.round(scrollY));
    await expect.poll(y).toBeGreaterThan(100);
    const place = await y();

    await page.goBack();
    await asked(page).getByRole('button', { name: /seguir/i }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(phone).toHaveValue('+506 2222 2222');
    await expect.poll(y).toBe(place);

    // Al salir de verdad, «Atrás» lleva a la sección de antes y «Adelante» vuelve a la que tenía lo escrito.
    await page.goBack();
    await asked(page).getByRole('button', { name: /salir sin guardar/i }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    await page.goForward();
    await expect(page.locator('#adm-main h1')).toHaveText('Ajustes del sitio');
    await expect(phone).not.toHaveValue('+506 2222 2222');

    // Con un enlace del menú pasa lo mismo.
    await phone.fill('+506 3333 3333');
    await page.locator('#adm-nav a[href="#/blog"]').click();
    await asked(page).getByRole('button', { name: /seguir/i }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(phone).toHaveValue('+506 3333 3333');
    // «Atrás» dos veces, la segunda con la pregunta ya abierta: se pregunta una vez y se retrocede una sección, no dos.
    await page.evaluate(() => history.back());
    await expect(asked(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await page.waitForTimeout(200);
    await expect(asked(page)).toHaveCount(1);
    await expect(phone).toHaveValue('+506 3333 3333');
    await asked(page).getByRole('button', { name: /salir sin guardar/i }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/#\/coupons$/);
});

test('«Atrás» a una lista en la que se buscó algo vuelve a donde se estaba, con la búsqueda puesta', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await openPanel(page, '#/courses');
    const search = page.locator('#adm-main [data-list-search]');
    await search.fill('a');
    await expect(page).toHaveURL(/#\/courses\?q=a$/);
    const y = () => page.evaluate(() => Math.round(scrollY));
    await page.evaluate(() => scrollTo(0, 150));
    await expect.poll(y).toBe(150);
    // Con «Atrás» y con el enlace a la lista que tiene la ficha.
    for (const back of [() => page.goBack(), () => page.locator('#adm-main a[href="#/courses?q=a"]').first().click()]) {
        await go(page, '#/courses/campo');
        await expect(page.locator('#adm-main h1')).toContainText('Fundamentos de trabajo de campo');
        await back();
        await expect(search).toHaveValue('a');
        await page.waitForTimeout(300);
        expect(await y()).toBe(150);
    }
});

test('«Atrás» a una página con índice vuelve a donde se estaba, no al inicio de la parte elegida', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await openPanel(page, '#/settings');
    await page.locator('.adm-index [data-section="contacto"]').click();
    await expect(page).toHaveURL(/section=contact$/);
    const y = () => page.evaluate(() => Math.round(scrollY));
    await page.mouse.wheel(0, 260);
    await page.waitForTimeout(400);
    const place = await y();
    await go(page, '#/coupons');
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    await page.goBack();
    await expect(page.locator('#adm-main h1')).toHaveText('Ajustes del sitio');
    await page.waitForTimeout(300);
    expect(Math.abs(await y() - place), `estaba en ${place}`).toBeLessThan(3);
    // Si se había subido hasta arriba, vuelve arriba. Al recargar sí se abre en la parte elegida.
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(y).toBe(0);
    await go(page, '#/coupons');
    await expect(page.locator('#adm-main h1')).toHaveText('Cupones');
    await page.goBack();
    await expect(page.locator('#adm-main h1')).toHaveText('Ajustes del sitio');
    await page.waitForTimeout(300);
    expect(await y()).toBe(0);
    await page.reload();
    await expect(page.locator('[data-part="contacto"] h2')).toBeInViewport();
    await expect.poll(y).toBeGreaterThan(100);
});
