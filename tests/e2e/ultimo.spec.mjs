// Lo último de la tercera ronda con la letra grande y con cursos de muchas clases: lo que ya se vio mal una vez.
import { test, expect } from '@playwright/test';
import { mockServer, owned } from './micampus-server.mjs';

const big = (page, items = {}) => page.addInitScript((items) => {
    for (const [key, value] of Object.entries({ 'solara-lang': 'en', 'solara-a11y': JSON.stringify({ scale: 175 }), ...items })) localStorage.setItem(key, value);
}, items);
const admin = { 'solara-demo-session': JSON.stringify({ account: 'demo' }), 'solara-demo-admin-session': 'admin' };

test('aviso nuevo en el celular con la letra al 175 %: la vista previa se lee y el botón no se corta', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await big(page, admin);
    await page.goto('/admin#/notificaciones');
    await page.locator('#new-notice').click();
    await page.locator('label.adm-choice:has([value=later])').click();
    await page.locator('[name=title_en]').fill('Your course is ready');
    const dialog = page.locator('#adm-dialog');
    expect(await dialog.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    expect((await dialog.locator('.adm-notice-title').boundingBox()).width).toBeGreaterThan(100);
});

test('estudiantes de un curso con doce clases: la barra de avance conserva un ancho que se puede leer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await big(page, { ...admin, 'solara-a11y': JSON.stringify({ scale: 100 }) });
    await page.goto('/admin#/cursos/campo/estudiantes');
    const meter = page.locator('main td .adm-meter').first();
    await meter.evaluate((item) => { item.style.width = '120px'; item.querySelector('small').textContent = '12 of 12 lessons'; });
    expect((await meter.locator('.adm-meter-track').boundingBox()).width).toBeGreaterThanOrEqual(56);
});

test('medidas de una salida con la letra al 175 %: lo medido y cuánto dio se leen completos', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await big(page);
    const outing = { id: 'rio', date: '2026-12-21', place: 'River trail', seen: 'Two herons.', measures: [['Air temperature', '18 °C']] };
    await mockServer(page, { enrollments: [owned('campo')], state: { 'solara-demo-outings': JSON.stringify([outing]) } });
    await page.goto('/campus.html#salidas/rio');
    const name = page.locator('.book-measures input').first();
    await expect(name).toHaveValue('Air temperature');
    expect(await name.evaluate((input) => input.scrollWidth - input.clientWidth)).toBeLessThanOrEqual(0);
});
