// Boletín en el panel de demostración: escribir a los suscritos y el aviso automático de artículos.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { if (!localStorage.getItem('solara-lang')) localStorage.setItem('solara-lang', 'es'); });
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await page.evaluate(() => { location.hash = '#/waitlist?view=newsletter'; });
    await expect(page.locator('.letter-auto')).toBeVisible();
});

test('escribir a los suscritos pregunta a cuántas personas les llega y queda en «Enviados»', async ({ page }) => {
    const rows = page.locator('#letter-issues tbody tr');
    await expect(rows).toHaveCount(1);
    await page.locator('[data-write-all]').click();
    const box = page.locator('#adm-dialog');
    await box.locator('[name="subject_en"]').fill('January outings');
    await box.locator('[name="body_en"]').fill('Hi {name}');
    await box.locator('[type="submit"]').click();
    const ask = page.locator('dialog[open]').last();
    await expect(ask).toContainText('2 personas');
    await ask.getByRole('button', { name: 'Sí, continuar' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('January outings');
    await rows.first().locator('[data-see]').click();
    await expect(page.locator('#adm-dialog')).toContainText('Hi {name}');
});

test('el aviso de artículos nuevos se apaga y se vuelve a encender', async ({ page }) => {
    const card = page.locator('.letter-auto');
    await expect(card).toContainText('Encendido');
    await card.getByRole('button', { name: 'Apagar' }).click();
    await expect(card).toContainText('Apagado');
    await page.reload();
    await expect(card).toContainText('Apagado');
    await card.getByRole('button', { name: 'Encender' }).click();
    await expect(card).toContainText('Encendido');
});
