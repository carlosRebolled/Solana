// Panel: tareas y agenda, notas del equipo y lo que se pasa a la administración. En la versión de demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

async function openPanel(page, role, hash = '') {
    await page.goto(`/admin.html?demo=${role}`);
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    if (hash) await page.evaluate((value) => { location.hash = value; }, hash);
}
const box = (page) => page.locator('#adm-dialog');
const toast = (page, text) => page.locator('.adm-toast', { hasText: text });
const menuCount = (page) => page.locator('#adm-nav a[href="#/tasks"] .adm-count');
const task = (page, title) => page.locator('#team-list .team-task', { hasText: title });

test('con pocos pendientes no queda un hueco: la lista a todo el ancho y el mes al lado de lo que viene', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPanel(page, 'admin', '#/tasks');
    await expect(page.locator('.agenda-drafts')).toBeVisible();
    const [whole, list, month, coming] = await page.evaluate(() => ['.team-page', '#team-list', '.agenda-when', '.agenda-list'].map((name) => { const { left, right, top } = document.querySelector(name).getBoundingClientRect(); return { left, right, top }; }));
    expect(Math.abs(whole.right - list.right)).toBeLessThan(2);
    expect(coming.left).toBeGreaterThan(month.right);
    expect(Math.abs(coming.top - month.top)).toBeLessThan(2);
    // En el celular va una cosa debajo de otra.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.querySelector('.agenda-list').getBoundingClientRect().top - document.querySelector('.agenda-when').getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
});

test('una tarea se crea, se ve en la agenda, se marca como hecha y se borra', { tag: '@esencial' }, async ({ page }) => {
    await answerAsk(page);
    await openPanel(page, 'editor', '#/tasks?new=1');
    const form = box(page).locator('form');
    await expect(form).toBeVisible();
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).not.toBeEmpty();
    await expect(form.locator('[name="title"]')).toBeFocused();
    const before = Number(await menuCount(page).textContent());
    await form.locator('[name="title"]').fill('Revisar <b>la portada</b>');
    await form.locator('[name="due_on"]').fill('2099-05-14');
    await form.locator('[name="link"]').selectOption('course:campo');
    await form.locator('[type="submit"]').click();
    await expect(toast(page, 'Pendiente creado.')).toBeVisible();
    await expect(task(page, 'Revisar <b>la portada</b>')).toBeVisible();
    await expect(menuCount(page)).toHaveText(String(before + 1));
    await task(page, 'la portada</b>').locator('a.team-link').click();
    await expect(page).toHaveURL(/#\/courses\/campo$/);
    await expect(page.locator('#course-team')).toContainText('Revisar <b>la portada</b>');

    // En la agenda, en su mes y en su día.
    await page.evaluate(() => { location.hash = '#/tasks?month=2099-05'; });
    await expect(page.locator('.agenda-nav strong')).toHaveText('Mayo de 2099');
    await page.locator('#agenda [data-day="2099-05-14"]').click();
    await expect(page.locator('#agenda [data-day="2099-05-14"]')).toBeFocused();
    await expect(page.locator('.agenda-list li')).toHaveCount(1);
    await page.getByRole('button', { name: 'Volver a hoy' }).or(page.getByRole('button', { name: 'Ver todo' })).first().click();

    const row = task(page, 'la portada</b>');
    await row.locator('[role="checkbox"]').click();
    await expect(toast(page, 'Hecho: «Revisar <b>la portada</b>».')).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(menuCount(page)).toHaveText(String(before));
    await page.locator('.adm-chips a', { hasText: 'Hechos' }).click();
    await expect(task(page, 'la portada</b>')).toContainText('Lo hizo');
    await task(page, 'la portada</b>').locator('.team-task-title').click();
    await box(page).locator('[data-task-remove]').click();
    await expect(toast(page, 'Pendiente borrado.')).toBeVisible();
    await expect(task(page, 'la portada</b>')).toHaveCount(0);
});

test('la tarea que pidió otra persona se lee y se marca, pero no se edita; quien colabora no ve correos', async ({ page }) => {
    await openPanel(page, 'editor', '#/tasks');
    await page.locator('#team-list .team-task', { hasText: 'Lo pidió' }).first().locator('.team-task-title').click();
    await expect(box(page).locator('form')).toHaveCount(0);
    await expect(box(page).locator('[data-task-toggle]')).toBeVisible();
    await box(page).locator('[data-close]').click();
    await page.locator('#new-task').click();
    await expect(box(page).locator('[name="assigned_to"] option')).toHaveCount(3);
    expect(await box(page).locator('[name="assigned_to"]').textContent()).not.toContain('@');
});

test('un mensaje se pasa con su motivo, la administración lo devuelve con una respuesta y quien lo pasó la lee en su inicio', async ({ page }) => {
    await openPanel(page, 'editor', '#/messages');
    const guest = page.locator('.adm-msg').filter({ hasText: 'Escribió sin entrar a su cuenta' }).first();
    const id = await guest.getAttribute('data-id');
    const same = page.locator(`.adm-msg[data-id="${id}"]`);
    await same.locator('summary').click();
    await same.locator('.team-note-form textarea').fill('Quiere <i>factura</i>.');
    await page.keyboard.press('Enter');
    await expect(same.locator('.team-note')).toContainText('Quiere <i>factura</i>.');
    await same.locator('[data-escalate="yes"]').click();
    const form = box(page).locator('form');
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.adm-error')).toHaveText('Elige por qué lo pasas.');
    await form.getByText('Un precio').click();
    await form.locator('[name="note"]').fill('Son ocho guías.');
    await form.locator('[type="submit"]').click();
    // Ya no está entre los suyos por atender: queda en «Con la administración».
    await expect(same).toHaveCount(0);
    await page.locator('.adm-chips a', { hasText: 'Con la administración (1)' }).click();
    await same.locator('summary').click();
    await expect(same.locator('.team-band')).toContainText('Son ocho guías.');

    await openPanel(page, 'admin');
    await page.locator('#work-handoffs .adm-todo a').first().click();
    await expect(page.locator('.adm-msg')).toHaveCount(1);
    await expect(same.locator('.team-band')).toContainText('te lo pasó');
    await expect(same.locator('.team-note')).toHaveCount(1);
    await same.locator('[data-escalate="no"]').click();
    await form.locator('[name="answer"]').fill('Ya le mandé el precio.');
    await form.locator('[type="submit"]').click();
    await expect(same.locator('.adm-badge', { hasText: 'Resuelto' }).first()).toBeVisible();

    await openPanel(page, 'editor');
    const back = page.locator('#work-returned li', { hasText: 'Ya le mandé el precio.' });
    await expect(back).toBeVisible();
    await back.getByRole('button', { name: 'Entendido' }).click();
    await expect(back).toHaveCount(0);
});

test('un chat se pasa a la administración: sale de «Sin responder», guarda las notas y se retoma', async ({ page }) => {
    await openPanel(page, 'editor', '#/chat');
    // Sin ninguna abierta se ofrece la que más ha esperado.
    await expect(page.locator('.chat-rest h2')).toContainText('es quien más ha esperado');
    await page.getByRole('link', { name: 'Abrir la conversación' }).last().click();
    await expect(page.locator('#chat-text')).toBeVisible();
    await page.locator('#chat-notes').click();
    const desk = page.locator('#chat-desk');
    await desk.locator('textarea').fill('Prefiere que le escriban por la tarde.');
    await page.keyboard.press('Enter');
    await expect(desk.locator('.team-note', { hasText: 'por la tarde' })).toBeVisible();
    // Lo que se escribe en la nota no llega al estudiante.
    await expect(page.locator('#chat-log')).not.toContainText('por la tarde');
    await page.locator('[data-chat="pass"]').click();
    await box(page).getByText('Un pago').click();
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('#chat-handoff')).toContainText('Lo tiene la administración');
    await expect(page.locator('.chat-filter', { hasText: 'Con la administración' })).toContainText('1');
    await expect(page.locator('.chat-filter', { hasText: 'Sin responder' })).toContainText('0');
    await page.locator('[data-chat="retake"]').click();
    await expect(page.locator('#chat-handoff')).toBeEmpty();
    await expect(page.locator('.chat-filter', { hasText: 'Con la administración' })).toHaveCount(0);
});

for (const scale of [100, 175]) test(`en el teléfono, con la letra al ${scale} %, la agenda, las notas y las ventanas caben sin desbordar`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const hash of ['#/tasks', '#/chat/demo-ch2', '#/messages?status=everything', '#/courses/campo']) {
        await page.goto('/admin.html');
        await page.evaluate((value) => localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })), scale);
        await openPanel(page, 'admin', hash);
        await expect(page.locator('#adm-main h1:visible, #chat-name:visible').first()).toBeVisible();
        if (hash.includes('mensajes')) await page.locator('.adm-msg summary').first().click();
        if (hash.includes('chat')) { await page.locator('#chat-details').click(); await page.locator('#chat-notes').click(); await expect(page.locator('#chat-desk')).toBeVisible(); await expect(page.locator('#chat-send')).toBeInViewport({ ratio: 1 }); }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${hash} al ${scale} %`).toBeLessThanOrEqual(0);
    }
});
