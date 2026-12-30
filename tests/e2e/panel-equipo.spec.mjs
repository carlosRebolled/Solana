// Panel: notificaciones, mensajes, inicio de cada rol y menú en el celular. En la versión de demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

async function openPanel(page, role, hash = '') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    if (hash) await page.evaluate((value) => { location.hash = value; }, hash);
}
const box = (page) => page.locator('#adm-dialog');
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('enviar a un curso: cuenta a las personas, enseña cómo se verá, confirma, y se puede retirar', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'editor', '#/notifications?new=1&course=campo');
    const form = box(page).locator('form');
    await expect(form.locator('[name="course"]')).toHaveValue('campo');
    await expect(form.locator('[data-reach]')).toHaveText(/^Le llegará a \d+ personas?\.$/);
    const people = (await form.locator('[data-reach]').textContent()).match(/\d+ personas?/)[0];
    await expect(form).toContainText('No se envía por correo');

    // Lo que falta se dice junto al campo, antes de preguntar nada.
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toHaveText('Escribe el título en inglés, de 3 letras o más.');
    await expect(form.locator('[name="title_en"]')).toBeFocused();

    await form.locator('[name="title_en"]').fill('Live session');
    await form.locator('[name="body_en"]').fill('See you <b>on Thursday</b>.');
    const preview = form.locator('[data-preview]');
    await expect(preview.locator('.adm-notice-title')).toHaveText('Live session');
    await expect(preview.locator('.adm-notice-body')).toHaveText('See you <b>on Thursday</b>.');
    await expect(form.locator('label', { has: page.locator('[name="title_en"]') }).locator('.adm-letters')).toHaveText('12 de 120');

    // Al escribir en español, la vista previa pasa a español; lo que falte se lee en inglés.
    await form.getByText('También en español (opcional)').click();
    await form.locator('[name="title_es"]').fill('Sesión en vivo');
    await expect(preview.locator('.adm-notice-title')).toHaveText('Sesión en vivo');
    await expect(preview.locator('.adm-notice-body')).toContainText('See you');
    await expect(form.locator('[data-preview-note]')).toHaveText('Lo que no escribas en español se lee en inglés.');
    await form.getByText('Tiene fecha: ponerla en su calendario').click();
    await form.locator('[name="event_on"]').fill('2099-01-28');
    await form.locator('[name="event_time"]').fill('18:30');
    await expect(preview.locator('.adm-notice-event')).toContainText('28 de enero de 2099');
    await form.getByRole('button', { name: 'Inglés', exact: true }).click();
    await expect(preview.locator('.adm-notice-event')).toContainText('January 28, 2099, 6:30');

    // Decir que no a la pregunta deja todo como estaba.
    answer.accept = false;
    await form.locator('[type="submit"]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    expect(answer.asked[0]).toContain(`¿Enviarla a ${people}?`);
    await expect(form.locator('[name="title_es"]')).toHaveValue('Sesión en vivo');
    answer.accept = true;
    await form.locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: `Notificación enviada a ${people}.` })).toBeVisible();
    await expect(box(page)).toBeHidden();
    const row = page.locator('.adm-notices tbody tr').first();
    await expect(row).toContainText('Sesión en vivo');
    await expect(row).toContainText('Tú');
    await expect(row).toContainText(`0 de ${people.split(' ')[0]}`);

    await row.locator('[data-menu]').click();
    await row.locator('[data-withdraw]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Notificación retirada.' })).toBeVisible();
    await expect(row).toContainText('Retirada');
    expect(answer.asked.at(-1)).toContain('¿Retirar la notificación?');
    await page.locator('.adm-chips a', { hasText: 'Del resto del equipo' }).click();
    await expect(page.locator('.adm-notices')).not.toContainText('Sesión en vivo');
});

test('enviar a una persona por su correo y «Enviar otra igual» desde el detalle', async ({ page }) => {
    const answer = await answerAsk(page);
    await openPanel(page, 'admin');
    const { email, name } = await page.evaluate(async () => {
        const { load } = await import('./admin/models/demo/store.js');
        const user = load().users.find((item) => item.role === 'student' && item.status === 'active');
        return { email: user.email, name: user.full_name };
    });
    await page.evaluate((value) => { location.hash = `#/notifications?new=1&person=${encodeURIComponent(value)}`; }, email);
    const form = box(page).locator('form');
    await expect(form.locator('[name="email"]')).toHaveValue(email);
    await form.locator('[name="email"]').fill('nadie@example.test');
    await form.locator('[name="title_en"]').fill('Tu certificado');
    await form.locator('[name="body_en"]').fill('Ya lo puedes descargar.');
    await form.locator('[name="link"]').selectOption('certificates');
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toHaveText('No hay una cuenta activa con ese correo.');
    await form.locator('[name="email"]').fill(email);
    await form.locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Notificación enviada a 1 persona.' })).toBeVisible();
    expect(answer.asked.at(-1)).toContain('¿Enviarla a 1 persona?');

    await page.locator('.adm-notices tbody tr').first().getByRole('link', { name: 'Tu certificado' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Tu certificado');
    await expect(page.locator('.adm-facts')).toContainText(name);
    await expect(page.locator('.adm-facts')).toContainText('Sus certificados');
    await page.getByRole('button', { name: 'Enviar otra igual' }).click();
    await expect(box(page)).toBeVisible();
    await expect(form.locator('[name="email"]')).toHaveValue(email);
    await expect(form.locator('[name="body_en"]')).toHaveValue('Ya lo puedes descargar.');
    await expect(form.locator('[name="link"]')).toHaveValue('certificates');
    await page.keyboard.press('Escape');
    await expect(box(page)).toBeHidden();
    await expect(page.locator('.adm-chips a', { hasText: 'Automáticas' })).toHaveCount(0);
    await page.getByRole('link', { name: '← Notificaciones' }).click();
    await expect(page.locator('.adm-chips a', { hasText: 'Automáticas' })).toBeVisible();
});

test('mensajes: la colaboradora responde en el chat, pasa otro a la administración y esta lo ve en su inicio', async ({ page }) => {
    await openPanel(page, 'editor', '#/messages');
    const rows = page.locator('.adm-msg');
    await expect(rows.first()).toBeVisible();
    await expect(page.locator('[data-reply]')).toHaveCount(0);
    const target = rows.filter({ has: page.locator('[data-chat]') }).first();
    const id = await target.getAttribute('data-id');
    // Con el teclado: el renglón se abre con Enter y la ventana empieza en la respuesta.
    await target.locator('summary').focus();
    await page.keyboard.press('Enter');
    await target.locator('[data-chat]').focus();
    await page.keyboard.press('Enter');
    await expect(box(page).locator('[name="body"]')).toBeFocused();
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('.adm-error')).toHaveText('Escribe la respuesta.');
    await box(page).locator('[name="body"]').fill('Sí: el certificado lleva las horas.');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('.adm-toast', { hasText: 'Respuesta enviada y mensaje resuelto.' })).toBeVisible();
    await expect(page.locator(`.adm-msg[data-id="${id}"]`)).toHaveCount(0);
    await page.locator('.adm-chips a', { hasText: 'Resueltos' }).click();
    const answered = page.locator(`.adm-msg[data-id="${id}"]`);
    await answered.locator('summary').click();
    await expect(answered).toContainText('Respondido en el campus');
    await answered.getByRole('link', { name: 'Ver la conversación' }).click();
    await expect(page.locator('#adm-main')).toContainText('Sí: el certificado lleva las horas.');

    await page.evaluate(() => { location.hash = '#/messages'; });
    const guest = rows.filter({ hasText: 'Escribió sin entrar a su cuenta' }).first();
    await guest.locator('summary').click();
    await guest.locator('[name="admin_note"]').fill('Pide factura');
    await guest.locator('[data-escalate="yes"]').click();
    await box(page).getByText('Un pago').click();
    await box(page).locator('[type="submit"]').click();
    // La nota que estaba escrita se guarda con el cambio, y el mensaje pasa de «Por atender» a «Con la administración».
    await expect(guest).toHaveCount(0);
    await page.locator('.adm-chips a', { hasText: 'Con la administración (1)' }).click();
    await guest.locator('summary').click();
    await expect(guest.locator('[data-escalate="no"]')).toBeVisible();
    await expect(guest.locator('[name="admin_note"]')).toHaveValue('Pide factura');

    await openPanel(page, 'admin');
    await page.locator('.adm-pending li', { hasText: 'espera a la administración' }).getByRole('link').click();
    await expect(rows).toHaveCount(1);
    await rows.first().locator('summary').click();
    await expect(rows.first().locator('[name="admin_note"]')).toHaveValue('Pide factura');
});

test('inicio: cada rol ve lo que tiene por hacer; «Qué puedes hacer aquí» recuerda si se cerró', async ({ page }) => {
    await openPanel(page, 'editor');
    for (const title of ['Te esperan', 'Tus artículos', 'Lo último que hiciste']) await expect(page.locator('#adm-main h2', { hasText: title })).toBeVisible();
    // Cada asunto, con su cuenta y su enlace. Lo que está al día se dice en un renglón, sin una caja vacía.
    for (const [id, text] of [['chats', 'Chats sin responder'], ['messages', 'Mensajes por atender'], ['courses', /Cursos por completar|Todos los cursos tienen/]]) await expect(page.locator(`#work-${id}`)).toContainText(text);
    await expect(page.locator('#adm-main')).not.toContainText('Ingresos');
    await expect(page.locator('#adm-who')).toContainText('Colaborador');
    const guide = page.locator('#role-guide');
    await expect(guide).toHaveAttribute('open', '');
    await guide.locator('summary').click();
    // Se guarda en cuanto termina de cerrarse: recargar antes la volvería a abrir.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('solara-admin-guide'))).toBe('closed');
    await page.reload();
    await expect(guide).toBeVisible();
    await expect(guide).not.toHaveAttribute('open', '');
    // Desde el inicio se abre directo el mensaje.
    await page.locator('#work-waiting .adm-todo a[href^="#/messages"]').first().click();
    await expect(page.locator('.adm-msg[open]')).toHaveCount(1);

    await openPanel(page, 'admin');
    await expect(page.locator('#adm-main')).toContainText('Ingresos (30 días)');
    await expect(page.locator('#role-guide')).toHaveCount(0);
    await expect(page.locator('#adm-main h2', { hasText: 'Lo último en el panel' })).toBeVisible();
    await page.locator('.adm-quick a', { hasText: 'Enviar notificación' }).click();
    await expect(page.getByRole('dialog', { name: 'Nueva notificación' })).toBeVisible();
});

test('celular: primero la página; el menú trae las secciones, la cuenta y «Cerrar sesión», y todo cabe con el texto al 175 %', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPanel(page, 'editor');
    await expect(page.locator('#adm-nav')).toBeHidden();
    await expect(page.locator('#adm-logout')).toBeHidden();
    expect((await page.locator('#adm-main h1').boundingBox()).y).toBeLessThan(300);
    await page.locator('#adm-menu').click();
    await expect(page.locator('#adm-logout')).toBeVisible();
    await expect(page.locator('#adm-who')).toContainText('Colaborador');
    await page.locator('#adm-nav a', { hasText: 'Notificaciones' }).click();
    await expect(page.locator('#adm-main h1')).toHaveText('Notificaciones');
    await expect(page.locator('#adm-nav')).toBeHidden();
    await page.getByRole('button', { name: /Buscar o ir a/ }).click();
    await expect(page.getByRole('dialog', { name: 'Buscar o ir a…' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.evaluate(() => localStorage.setItem('solara-a11y', JSON.stringify({ scale: 175 })));
    for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const hash of ['#/overview', '#/messages', '#/notifications', '#/people']) {
            await page.goto('/admin.html');
            await page.goto(`/admin.html${hash}`);
            await page.reload();
            await expect(page.locator('#adm-main h1')).toBeVisible();
            expect(await fits(page), `${hash} a ${width} px`).toBeLessThanOrEqual(0);
        }
    }
    await page.goto('/admin.html#/notifications');
    await page.locator('#new-notice').click();
    await expect(box(page).locator('[type="submit"]')).toBeInViewport({ ratio: 1 });
    expect(await box(page).evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
});
