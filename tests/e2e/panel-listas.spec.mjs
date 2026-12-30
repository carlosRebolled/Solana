// Listas del panel en la demostración: filtros en la dirección, menú de cada fila, varios a la vez, estudiantes de un
// curso, cuentas del equipo y ficha de una persona.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { answerAsk } from './ask.mjs';

async function openPanel(page, hash, { role = 'admin', theme = 'dark' } = {}) {
    await page.addInitScript((value) => { if (!localStorage.getItem('solara-theme')) localStorage.setItem('solara-theme', value); }, theme);
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.evaluate((value) => { location.hash = value; }, hash);
    await expect(page.locator('#adm-main .adm-table, #adm-main .adm-facts').first()).toBeVisible();
}
const box = (page) => page.locator('#adm-dialog');
const rows = (page) => page.locator('#adm-main tbody tr:visible');
const result = (page) => page.locator('[data-result]');

test('pedidos: los filtros se aplican al elegirlos, quedan en la dirección y se quitan', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, '#/orders');
    // El tercero de ejemplo no se terminó de pagar: no cuenta como compra y tiene su propio estado.
    await expect(result(page)).toHaveText('2 pedidos');
    const status = page.getByRole('combobox', { name: 'Estado', exact: true });
    await status.selectOption({ label: 'Sin terminar' });
    await expect(result(page)).toHaveText('1 pedido');
    await expect(rows(page)).toContainText('DEMO-1003');
    await status.focus();
    await status.selectOption({ label: 'Pagados' });
    await expect(page).toHaveURL(/#\/orders\?status=paid$/);
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByRole('combobox', { name: 'Estado', exact: true }), 'el cursor sigue en el filtro').toBeFocused();
    await page.getByRole('button', { name: 'Descargar', exact: true }).click();
    await expect(page.locator('#download-menu')).toContainText('Las 2 filas que ves con estos filtros');
    await page.keyboard.press('Escape');

    // Buscar no distingue tildes ni mayúsculas y se suma al filtro.
    await page.getByLabel('Buscar pedidos').fill('ana JIMENEZ');
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('Ana Mora Jiménez');

    // Al recargar y al volver de otra sección, la lista está igual.
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByLabel('Buscar pedidos')).toHaveValue('ana JIMENEZ');
    await page.getByRole('link', { name: 'Quitar filtros' }).click();
    await expect(page).toHaveURL(/#\/orders$/);
    await expect(rows(page)).toHaveCount(2);

    await page.evaluate(() => { location.hash = '#/orders?status=refunded'; });
    await expect(page.locator('.adm-empty')).toContainText('Nada coincide con estos filtros.');
    await page.locator('.adm-empty').getByRole('link').click();
    await expect(rows(page)).toHaveCount(2);
});

test('menú de una fila: se abre y se cierra con el teclado y devuelve el cursor', async ({ page }) => {
    await openPanel(page, '#/orders');
    const dots = page.locator('[data-order="DEMO-1002"] [data-menu]');
    const menu = page.locator('[data-order="DEMO-1002"] .adm-menu');
    await expect(dots).toHaveAccessibleName('Más acciones: pedido DEMO-1002');
    await dots.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(dots).toBeFocused();
    await page.keyboard.press('Enter');
    await menu.getByRole('button', { name: 'Reembolsar' }).click();
    await expect(menu).toBeHidden();
    await expect(box(page)).toContainText('Antes de reembolsar');
    // El menú siempre cabe en la pantalla.
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 360, height: 640 });
    await dots.click();
    // El menú se coloca un instante después de abrirse.
    await expect.poll(async () => { const place = await menu.boundingBox(); return place && [place.x >= 0, place.x + place.width <= 360, place.y + place.height <= 640]; }).toEqual([true, true, true]);
});

test('descarga: el CSV trae solo lo que se filtró', { tag: '@esencial' }, async ({ page }) => {
    await openPanel(page, '#/orders?status=unfinished');
    await page.getByRole('button', { name: 'Descargar', exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'CSV' }).click()]);
    const lines = (await readFile(await file.path(), 'utf8')).split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^DEMO-1003,Sin terminar/);
});

test('descarga: el Excel trae las mismas filas y encabezados para personas', async ({ page }) => {
    await openPanel(page, '#/orders?status=unfinished');
    await page.getByRole('button', { name: 'Descargar', exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel (.xlsx)' }).click()]);
    expect(file.suggestedFilename()).toMatch(/^solara-pedidos-\d{4}-\d\d-\d\d\.xlsx$/);
    const text = (await readFile(await file.path())).toString('utf8');
    for (const part of ['Filtros: Sin terminar', 'Datos de ejemplo de la demostración', 'Medio de pago', 'DEMO-1003', 'Sin terminar']) expect(text).toContain(part);
    expect(text).not.toContain('DEMO-1002');
    await expect(page.locator('.adm-toast')).toContainText('Excel descargado con 1 fila.');
});

test('personas: «Equipo» muestra su trabajo y la ficha vuelve a la lista como estaba', async ({ page }) => {
    await openPanel(page, '#/people');
    await page.getByRole('combobox', { name: 'Rol', exact: true }).selectOption({ label: 'Equipo' });
    await expect(page.getByRole('columnheader', { name: 'Cambios (30 días)' })).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole('link', { name: 'Colaboración de demostración' }).click();
    await expect(page.locator('#user-work')).toContainText('Escribió el artículo');
    await page.getByRole('link', { name: '← Personas' }).click();
    await expect(page).toHaveURL(/#\/people\?role=team$/);
    await expect(rows(page)).toHaveCount(2);
});

test('nuevo colaborador: deja listo el mensaje con su enlace y avisa si el correo ya tiene cuenta', async ({ page }) => {
    await openPanel(page, '#/people');
    await page.getByRole('button', { name: 'Nuevo colaborador' }).click();
    const form = box(page);
    await expect(form.locator('h2')).toHaveText('Nuevo colaborador');
    await expect(form.locator('[name="role"]')).toHaveValue('editor');
    await form.locator('[name="firstName"]').fill('Irene');
    await form.locator('[name="lastName"]').fill('Campos');
    await form.locator('[name="country"]').selectOption('CR');
    await form.getByText('Que la persona la elija con un enlace').click();
    await form.locator('[name="email"]').fill('ana.mora@ejemplo.test');
    await form.locator('[type="submit"]').click();
    await expect(form.locator('[data-exists]')).toContainText('Ya existe una cuenta de estudiante con ese correo.');
    await expect(form.locator('[data-exists] a')).toHaveAttribute('href', '#/people/demo-u1');

    await form.locator('[name="email"]').fill('irene@ejemplo.test');
    await form.locator('[type="submit"]').click();
    await expect(page.locator('#invite-text')).toContainText('equipo de colaboración');
    await expect(page.locator('#invite-text')).toContainText('reset=');
    await page.getByRole('button', { name: 'Enviárselo por correo' }).click();
    await expect(box(page).locator('[name="to"]')).toHaveValue('irene@ejemplo.test');
    await expect(box(page).locator('[name="body"]')).toHaveValue(/Hola, Irene/);
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast')).toContainText('Anotado como enviado');

    // En «Correos», el mismo correo sirve de base para otro.
    await page.evaluate(() => { location.hash = '#/emails'; });
    await rows(page).getByRole('button', { name: /Ver el correo/ }).click();
    await box(page).getByRole('button', { name: 'Escribir otra vez' }).click();
    await expect(box(page).locator('[name="to"]')).toHaveValue('irene@ejemplo.test');
    await expect(box(page).locator('[name="to"]')).toBeEditable();
});

test('el menú abre la ventana ya como colaborador con «?new=1&role=editor»', async ({ page }) => {
    await openPanel(page, '#/people?new=1&role=editor');
    await expect(box(page).locator('h2')).toHaveText('Nuevo colaborador');
    await page.keyboard.press('Escape');
    await expect(rows(page), 'el rol no quedó como filtro').toHaveCount(6);
});

test('ficha: suspender y devolver el acceso, detalle del pedido y notificación con su correo', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, '#/people');
    await page.getByRole('link', { name: 'Luis Vargas' }).click();
    await expect(page.locator('#user-facts')).toContainText('Última visita');
    await expect(page.locator('#adm-main')).toContainText('1 de 2 clases');
    await page.getByRole('button', { name: 'DEMO-1002' }).click();
    await expect(box(page).locator('h2')).toHaveText('Pedido DEMO-1002');
    await page.keyboard.press('Escape');

    await page.locator('.adm-head [data-menu]').click();
    await page.getByRole('button', { name: 'Suspender acceso' }).click();
    await expect.poll(() => answer.asked[0]).toContain('no podrá entrar al campus');
    await expect(page.locator('.adm-head .adm-badge').last()).toHaveText('Desactivada');
    await expect(page.getByRole('button', { name: 'Abrir chat' })).toHaveCount(0);
    await page.locator('.adm-head [data-menu]').click();
    await page.getByRole('button', { name: 'Devolver acceso' }).click();
    await expect(page.locator('.adm-head .adm-badge').last()).toHaveText('Activa');

    await page.getByRole('link', { name: 'Enviarle una notificación' }).click();
    await expect(box(page).locator('[name="email"]')).toHaveValue('luis.vargas@ejemplo.test');
});

test('ficha: «Abrir chat» lleva a la conversación de esa persona', async ({ page }) => {
    await openPanel(page, '#/people');
    await page.getByRole('link', { name: 'Sofía Rojas' }).click();
    await page.getByRole('button', { name: 'Abrir chat' }).click();
    await expect(page).toHaveURL(/#\/chat\/[^/]+$/);
    await expect(page.locator('#adm-main')).toContainText('Sofía Rojas');
});

test('a 1280 px ninguna tabla se sale de su tarjeta, aunque un nombre, un correo o un cupón sean largos', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPanel(page, '#/orders');
    await page.evaluate(async () => {
        const { load, save } = await import('/admin/models/demo/store.js');
        const data = load();
        const long = { full_name: 'Maximiliana Guadalupe Ñuñoa de los Ángeles Fernández-Echeverría', name: 'Maximiliana Guadalupe Ñuñoa de los Ángeles', email: 'maximiliana.guadalupe.fernandez-echeverria@correo-largo.ejemplo.test', phone: '+506 8000 0001' };
        for (const list of [data.users, data.leads]) Object.assign(list[0], long);
        Object.assign(data.orders[0], { coupon_code: 'CAMPAMENTODEVERANO2027', discount: 39 });
        save();
    });
    await page.reload();
    await expect(page.locator('#adm-main')).toContainText('CAMPAMENTODEVERANO2027');
    for (const section of ['orders', 'courses', 'people', 'waitlist', 'coupons', 'agreements', 'organizations', 'blog', 'notifications']) {
        await page.evaluate((value) => { location.hash = `#/${value}`; }, section);
        await expect(page.locator(`#adm-nav a[href="#/${section}"]`)).toHaveAttribute('aria-current', 'page');
        const wrap = page.locator('#adm-main .adm-table-wrap').first();
        await expect(wrap).toBeVisible();
        expect(await wrap.evaluate((node) => Math.round(node.querySelector('table').getBoundingClientRect().width - node.clientWidth)), section).toBeLessThanOrEqual(1);
    }
    await page.evaluate(() => { location.hash = '#/courses'; });
    const names = page.locator('.is-courses td.is-main');
    await expect(names.first()).toBeVisible();
    expect((await names.first().boundingBox()).width, 'el nombre del curso no queda en una tira').toBeGreaterThan(150);
});

test('interesados: marcar a varios de una vez, y la descarga sigue a lo que se ve', async ({ page }) => {
    await openPanel(page, '#/waitlist');
    await page.getByRole('link', { name: /^Por avisar \(\d\)$/ }).click();
    await expect(page).toHaveURL(/status=to-notify/);
    // La dirección cambia antes que la lista: se espera la lista filtrada para contarla.
    await expect(page.getByRole('link', { name: /^Por avisar/ })).toHaveAttribute('aria-current', 'true');
    const total = await rows(page).count();
    await page.getByRole('button', { name: `Marcar las ${total} que se ven` }).click();
    await expect(page.locator('#leads-bulk')).toContainText(`${total} personas marcadas`);
    // Al buscar, lo que ya no se ve deja de estar marcado.
    await page.getByLabel('Buscar interesados').fill('valeria');
    await expect(page.locator('#leads-bulk')).toContainText('1 persona marcada');
    await expect(page.getByRole('link', { name: 'Descargar esta fila (CSV)' })).toBeVisible();
    await page.getByRole('button', { name: 'Marcar como avisadas' }).click();
    await expect(page.locator('.adm-toast')).toContainText('1 persona quedó con la marca de avisado.');
    await page.getByLabel('Buscar interesados').fill('');
    await expect(rows(page)).toHaveCount(total - 1);
    await expect(page.getByRole('link', { name: 'Avisados (1)' })).toBeVisible();
});

test('estudiantes de un curso: desde la ficha del curso, con su avance y a quién avisar', async ({ page }) => {
    await openPanel(page, '#/courses');
    await page.evaluate(() => { location.hash = '#/courses/campo'; });
    await page.getByRole('link', { name: 'Ver quiénes son y su avance' }).click();
    await expect(page).toHaveURL(/#\/courses\/campo\/students$/);
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole('link', { name: 'Sin empezar (2)' }).click();
    await expect(rows(page)).toHaveCount(2);
    await page.getByLabel('Buscar estudiantes').fill('sofia');
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(1);
    await expect(page).toHaveURL(/#\/courses\/campo\/students\?progress=not-started&q=sofia$/);
    await page.getByRole('link', { name: 'Avisar a sus estudiantes' }).click();
    await expect(box(page).locator('[name="course"]')).toHaveValue('campo');
});

test('colaboración: de un curso ve los nombres y el avance, sin correos ni descarga', async ({ page }) => {
    await openPanel(page, '#/courses/campo/students', { role: 'editor' });
    await expect(page.locator('#adm-main table tbody tr').first()).toBeVisible();
    await expect(page.locator('#adm-main table')).not.toContainText('@');
    await expect(page.locator('#adm-main a[download]')).toHaveCount(0);
});

test('registro: por persona, con enlace a lo que cambió', async ({ page }) => {
    await openPanel(page, '#/activity');
    await page.getByLabel('Quién').selectOption({ label: 'Administración de demostración' });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).getByRole('link')).toHaveAttribute('href', /^#\/courses\//);
});

for (const scale of [100, 175]) {
    test(`celular con texto al ${scale} %: ninguna lista se sale de la pantalla`, async ({ page }) => {
        await page.addInitScript((value) => localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })), scale);
        await page.setViewportSize({ width: 390, height: 844 });
        await openPanel(page, '#/orders', { theme: 'light' });
        for (const hash of ['people?role=team', 'waitlist', 'emails', 'activity', 'coupons', 'agreements', 'organizations', 'courses/campo/students', 'orders?status=paid&note=1']) {
            await page.evaluate((value) => { location.hash = `#/${value}`; }, hash);
            await page.waitForFunction((value) => document.querySelector('#adm-main .adm-table') && !document.querySelector('#adm-main [aria-busy="true"]') && location.hash === `#/${value}`, hash);
            await page.waitForLoadState('networkidle');
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), hash).toBeLessThanOrEqual(0);
        }
    });
}
