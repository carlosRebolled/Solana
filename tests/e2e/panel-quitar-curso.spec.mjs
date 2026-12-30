// Quitar un curso desde la ficha de una persona: opciones para el dinero y una confirmación aparte.
import { test, expect } from '@playwright/test';

const box = (page) => page.locator('#adm-dialog');
const ask = (page) => page.locator('dialog[open] .ask-actions');
async function openPerson(page, id) {
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toContainText('Hola');
    await page.evaluate((value) => { location.hash = value; }, `#/people/${id}`);
    await expect(page.locator('#enrollment-list')).toBeVisible();
}

test('curso pagado: hay que elegir y confirmar; cancelar no cambia nada y devolver reembolsa el pedido', { tag: '@esencial' }, async ({ page }) => {
    await openPerson(page, 'demo-u2');
    const rows = page.locator('#enrollment-list [data-revoke]');
    await expect(rows).toHaveCount(1);
    await rows.click();
    await expect(box(page).locator('[name="choice"]')).toHaveCount(3);
    await expect(box(page).locator('[name="choice"]:checked')).toHaveCount(0);
    await box(page).locator('[type="submit"]').click();
    await expect(box(page).locator('.adm-error')).toHaveText('Elige una opción para continuar.');
    await box(page).locator('[value="refund"]').check();
    await expect(box(page).locator('[name="note"]')).toBeVisible();
    await box(page).locator('[name="note"]').fill('Lo pidió por correo');
    await box(page).locator('[type="submit"]').click();
    await expect(page.locator('dialog[open] .ask-body')).toContainText('Un reembolso no se puede deshacer.');
    await ask(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(box(page)).toBeVisible();
    await expect(rows).toHaveCount(1);
    await expect(box(page).locator('[name="note"]')).toHaveValue('Lo pidió por correo');
    await box(page).locator('[type="submit"]').click();
    await ask(page).getByRole('button', { name: 'Quitar y devolver' }).click();
    await expect(box(page)).toBeHidden();
    await expect(rows).toHaveCount(0);
    await expect(page.locator('#user-orders')).toContainText('Reembolsado');
});

test('quitar sin devolver deja el pedido pagado; una beca solo pide confirmar', async ({ page }) => {
    await openPerson(page, 'demo-u2');
    await page.locator('[data-revoke]').click();
    await box(page).locator('[value="only"]').check();
    await expect(box(page).locator('[name="note"]')).toBeHidden();
    await box(page).locator('[type="submit"]').click();
    await ask(page).getByRole('button', { name: 'Quitar el curso' }).click();
    await expect(page.locator('[data-revoke]')).toHaveCount(0);
    await expect(page.locator('#user-orders')).toContainText('Pagado');
    await openPerson(page, 'demo-u3');
    await page.locator('[data-revoke]').click();
    await expect(box(page)).toBeHidden();
    await ask(page).getByRole('button', { name: 'Quitar el curso' }).click();
    await expect(page.locator('[data-revoke]')).toHaveCount(0);
});
