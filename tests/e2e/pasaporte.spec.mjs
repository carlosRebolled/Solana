// Pasaporte de campo, días de estudio y el certificado como pieza pública (compartir y verificar).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockServer, certificate, progress } from './micampus-server.mjs';

const DAY = 864e5;
const key = (daysAgo = 0) => { const day = new Date(Date.now() - daysAgo * DAY); return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`; };
const earned = (map) => ({ 'solara-demo-badges': JSON.stringify(Object.fromEntries(Object.entries(map).map(([id, days]) => [id, Date.now() - days * DAY]))) });
const done = progress('campo:0', 'campo:1');
async function openCampus(page, hash, options) {
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}
const downloadBy = async (page, click) => { const [file] = await Promise.all([page.waitForEvent('download'), click()]); return file; };
async function pngSize(file) {
    const bytes = readFileSync(await file.path());
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test('pasaporte: los ocho logros salen como sellos, los ganados con su fecha y los demás con lo que falta', async ({ page }) => {
    await openCampus(page, '#passport', { state: { ...progress('campo:0'), ...earned({ 'first-lesson': 5 }) } });
    await expect(page.locator('#view-title')).toHaveText('Pasaporte de campo');
    await expect(page.locator('#campus-nav a[data-view="progreso"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.hub-tabs [aria-current="page"]')).toHaveText('Pasaporte');
    await expect(page.locator('.ps-stamps > li')).toHaveCount(8);
    const stamp = page.locator('.ps-stamps [data-stamp="first-lesson"]');
    await expect(stamp).toHaveAccessibleName(/Primera clase · Cartago · ganado el/);
    await expect(page.locator('.ps-stamps [data-stamp]')).toHaveCount(1);
    await expect(page.locator('.ps-stamps')).toHaveCount(2);
    await expect(page.locator('.ps-stamps').first()).toContainText('Completa 3 clases.');
    await expect(page.locator('.ps-stamps').first()).toContainText('1/3');
});

test('pasaporte: un sello se abre con el teclado, se descarga y al cerrar el foco vuelve', async ({ page }) => {
    await openCampus(page, '#passport', { state: { ...done, ...earned({ 'first-lesson': 5, 'first-course': 2, 'all-courses': 2 }) } });
    const stamp = page.locator('.ps-stamps [data-stamp="first-lesson"]');
    await stamp.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('#stamp-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('h2')).toHaveText('Primera clase');
    const one = await downloadBy(page, () => dialog.locator('[data-stamp-image="download"]').click());
    expect(one.suggestedFilename()).toBe('solara-sello-01.png');
    expect(await pngSize(one)).toEqual([1080, 1350]);
    await dialog.getByRole('button', { name: /^Sello siguiente/ }).click();
    await expect(dialog.locator('h2')).toHaveText('Primer curso');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect.poll(() => page.evaluate(() => document.activeElement?.dataset.stamp)).toBe('first-lesson');
    const book = await downloadBy(page, () => page.locator('[data-passport-image="download"]').click());
    expect(await pngSize(book)).toEqual([1800, 1500]);
});

test('pasaporte: cada curso terminado deja su visa con el folio; una anulada lo dice', async ({ page }) => {
    await openCampus(page, '#passport', { state: done, certificates: [certificate('campo')] });
    await expect(page.locator('.ps-visa').first()).toContainText('Fundamentos de trabajo de campo');
    await expect(page.locator('.ps-visa').first()).toContainText('SFS-7K3Q-X9M2');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockServer(page, { state: done, certificates: [certificate('campo', { revoked: true, revokedAt: '2026-12-12T15:00:00.000Z' })] });
    await page.reload();
    await expect(page.locator('.ps-visa').first()).toContainText('Certificado anulado');
});

test('la tira del inicio y de Mi progreso lleva al pasaporte, y el aviso de un logro nuevo muestra su sello', async ({ page }) => {
    await openCampus(page, '#home', { state: { ...progress('campo:0') } });
    const toast = page.locator('.campus-toast', { hasText: 'Primera clase' });
    await expect(toast.locator('.toast-art img')).toHaveAttribute('src', /cartago-grabado\.jpg/);
    const home = page.locator('[aria-labelledby="badges-title"]');
    await expect(home).toContainText('1 de 8 sellos');
    await expect(home).toContainText('En marcha');
    await home.locator('a[href="#passport"]').first().click();
    await expect(page.locator('#view-title')).toHaveText('Pasaporte de campo');
    await page.goto('/campus.html#progress');
    await expect(page.locator('[aria-labelledby="all-badges-title"] a[href="#passport"]').first()).toBeVisible();
});

test('días de estudio: casillas cuadradas, los días antes de entrar se ven tenues y las sesiones del plan se marcan', async ({ page }) => {
    const user = { id: 'u1', name: 'Ana Solís', email: 'ana@example.com', emailVerified: true, role: 'student', createdAt: new Date(Date.now() - 30 * DAY).toISOString() };
    await openCampus(page, '#progress', { user, state: { 'solara-demo-prefs': JSON.stringify({ 'plan:*': { days: [0, 1, 2, 3, 4, 5, 6], time: '23:59', minutes: 30 } }), 'solara-demo-activity': JSON.stringify({ [key(2)]: { lessons: 1, seconds: 300 } }) } });
    const box = await page.locator('.heatmap .heat').first().boundingBox();
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(box.width).toBeGreaterThan(20);
    expect(await page.locator('.heatmap .heat[data-before="true"]').count()).toBeGreaterThan(60);
    await expect(page.locator('.heatmap .heat[tabindex="0"]')).toHaveAttribute('data-plan', 'true');
    await expect(page.locator('.heatmap .heat[tabindex="0"]')).toHaveAccessibleName(/sesión de tu plan/);
    const facts = page.locator('.days-facts');
    await expect(facts).toContainText('Esta semana');
    await expect(facts).toContainText('Semana pasada');
    await expect(facts).toContainText(/Hoy, 11:59/);
    await expect(facts).toContainText('30 min · Todos mis cursos');
});

test('compartir el certificado: imagen de 1200 × 630, enlace y línea para el currículum; anulado no se ofrece', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const long = 'María Fernanda de los Ángeles Villalobos Rodríguez Montenegro Castellanos Etcheverría';
    await openCampus(page, '#certificates', { state: done, certificates: [certificate('campo', { name: long, issuedAt: '2026-12-10T15:00:00.000Z' }), certificate('aves', { folio: 'SFS-AAAA-BBBB', titleEs: 'Aves del bosque', revoked: true, revokedAt: '2026-12-12T15:00:00.000Z' })] });
    await expect(page.locator('[data-certificate-share]')).toHaveCount(1);
    await page.locator('[data-certificate-share="campo"]').click();
    const dialog = page.locator('#certificate-share');
    await expect(dialog.getByRole('img')).toHaveAccessibleName(new RegExp(long));
    await expect(dialog).toContainText('Fundamentos de trabajo de campo, Solara Field School, certificado SFS-7K3Q-X9M2, diciembre de 2026');
    const file = await downloadBy(page, () => dialog.locator('[data-share-download]').click());
    expect(file.suggestedFilename()).toBe('solara-certificado-sfs-7k3q-x9m2-compartir.png');
    expect(await pngSize(file)).toEqual([1200, 630]);
    await dialog.locator('[data-share-copy="link"]').click();
    await expect(dialog.locator('.campus-toast').last()).toContainText('Enlace de verificación copiado.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/certificate\.html\?folio=SFS-7K3Q-X9M2$/);
    await dialog.locator('[data-share-copy="line"]').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Solara Field School, certificado SFS-7K3Q-X9M2');
});

test.describe('en el celular', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test('compartir el certificado abre el menú del teléfono con la imagen', async ({ page }) => {
        await page.addInitScript(() => {
            navigator.canShare = () => true;
            navigator.share = async (data) => { window.sent = { text: data.text, name: data.files[0].name, type: data.files[0].type }; };
        });
        await openCampus(page, '#certificates', { state: done, certificates: [certificate('campo')] });
        await page.locator('[data-certificate-share="campo"]').click();
        await expect.poll(() => page.evaluate(() => window.sent?.type)).toBe('image/png');
        expect(await page.evaluate(() => window.sent.text)).toContain('certificate.html?folio=SFS-7K3Q-X9M2');
        await expect(page.locator('#certificate-share')).toHaveCount(0);
    });
});

// certificate.html con servidor: `row` es lo que devuelve GET /api/certificates/:folio.
async function openVerify(page, row) {
    await mockServer(page, { user: null, routes: { 'GET /api/certificates/SFS-7K3Q-X9M2': { certificate: row } } });
    await page.route('**/certificate.html*', (route) => route.fulfill({ body: readFileSync(new URL('../../site/certificate.html', import.meta.url), 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="solara-env" content="production">'), contentType: 'text/html; charset=utf-8' }));
    // Se anota lo que escribe el diploma: así se sabe si dice «sin validez».
    await page.addInitScript(() => { window.drawn = []; const fill = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.drawn.push(text); return fill.call(this, text, ...rest); }; });
    await page.goto('/certificate.html?folio=SFS-7K3Q-X9M2');
}
const publicRow = { folio: 'SFS-7K3Q-X9M2', course: 'campo', name: 'Ana Solís', titleEs: 'Fundamentos de trabajo de campo', titleEn: 'Fieldwork fundamentals', lessons: 2, issuedAt: '2026-12-10T15:00:00.000Z', valid: true };

test('verificar un folio válido: se ve el certificado de verdad, sin la marca de la demostración, y lleva al curso', async ({ page }) => {
    await openVerify(page, publicRow);
    await expect(page.locator('.verify-result h2')).toHaveText('Certificado auténtico');
    await expect(page.getByRole('img', { name: 'Certificado de Ana Solís' })).toBeVisible();
    await expect(page.locator('.verify-sample')).toHaveCount(0);
    const drawn = (await page.evaluate(() => window.drawn)).join('\n');
    expect(drawn).toContain('Ana Solís');
    expect(drawn).toContain('SFS-7K3Q-X9M2');
    expect(drawn.toLowerCase()).not.toContain('sin validez');
    expect(drawn).not.toContain('ANULADO');
    await expect(page.getByRole('link', { name: 'Ver este curso' })).toHaveAttribute('href', /es\/courses\/fieldwork-fundamentals/);
    // El enlace pegado enseña la escuela, nunca a la persona.
    const tags = await page.locator('head meta[property^="og:"]').evaluateAll((list) => list.map((tag) => tag.content).join(' '));
    expect(tags).toContain('Solara Field School');
    expect(tags).not.toContain('Ana');
    // En el celular va de primero el resultado y después el diploma.
    await page.setViewportSize({ width: 390, height: 844 });
    const [facts, paper] = await Promise.all(['.verify-result', '.verify-paper'].map((selector) => page.locator(selector).boundingBox()));
    expect(facts.y + facts.height).toBeLessThanOrEqual(paper.y);
});

test('verificar un folio anulado: el diploma sale cruzado con «Anulado»; si el curso ya no está, no hay enlace', async ({ page }) => {
    await openVerify(page, { ...publicRow, course: 'retirado', valid: false });
    await expect(page.locator('.verify-result h2')).toHaveText('Certificado anulado');
    await expect(page.getByRole('img', { name: 'Certificado de Ana Solís' })).toBeVisible();
    expect(await page.evaluate(() => window.drawn)).toContain('ANULADO');
    await expect(page.locator('.verify-course')).toHaveCount(0);
});
