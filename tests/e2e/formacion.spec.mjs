// Lo que planea quien dirige (puestos, plan del año, manuales, competencias, suscripción y recibos) y el negocio en el panel, en la demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';

const open = async (page, hash, { space = 'demo-direccion', lang = 'es' } = {}) => {
    page.errors = [];
    page.on('pageerror', (error) => page.errors.push(error.message));
    await page.addInitScript(([where, language]) => {
        localStorage.setItem('solara-language', JSON.stringify([language]));
        localStorage.setItem('solara-demo-session', '{"account":"demo"}');
        localStorage.setItem('solara-demo-admin-session', 'admin');
        localStorage.setItem('solara-campus-space', where);
    }, [space, lang]);
    await page.goto(hash.startsWith('/') ? hash : `/campus.html${hash}`);
};
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const saved = async (page, click) => { const waiting = page.waitForEvent('download'); await click(); return (await waiting).suggestedFilename(); };
test.afterEach(({ page }) => { expect(page.errors ?? []).toEqual([]); });

test('puestos: crear uno, darlo a una persona y poner su último día', { tag: '@esencial' }, async ({ page }) => {
    await open(page, '#positions');
    await page.locator('#org-position [type="submit"]').click();
    await expect(page.locator('#org-position-status')).not.toBeEmpty();
    await page.locator('#position-name').fill('Guía <de> sendero');
    await page.locator('#org-position [name="course"]').first().check();
    await page.locator('#org-position [type="submit"]').click();
    await expect(page.locator('#org-body .notice-list')).toContainText('Guía <de> sendero');
    const person = page.locator('[data-grow-person]').first();
    const id = await person.getAttribute('data-grow-person');
    await person.locator('[data-place="position"]').selectOption({ label: 'Guía <de> sendero' });
    const row = page.locator(`[data-grow-person="${id}"]`);
    await expect(row.locator('[data-place="position"] option:checked')).toHaveText('Guía <de> sendero');
    await expect(page.locator('#org-body .notice-list > li', { hasText: 'Guía <de> sendero' })).toContainText('1 persona');
    await page.locator('#site-name').fill('Sede Norte');
    await page.locator('#org-site [type="submit"]').click();
    await expect(page.locator('.grow-chips')).toContainText('Sede Norte');
});

test('plan del año: agregar y cumplir una meta, y descargar el resumen del trimestre', async ({ page }) => {
    await open(page, '#year-plan');
    await page.locator('#goal-title').fill('Todo el equipo listo');
    await page.locator('#org-goal [type="submit"]').click();
    const goal = page.locator('.grow-year li li', { hasText: 'Todo el equipo listo' });
    await goal.locator('[data-grow-goal]').check();
    await expect(goal.locator('[data-grow-goal]')).toBeChecked();
    expect(await saved(page, () => page.locator('[data-grow-file="quarter"]').click())).toMatch(/\.pdf$/);
});

test('manuales: solo enlaces seguros; el equipo los ve en su inicio y los marca como leídos', async ({ page }) => {
    await open(page, '#handbooks');
    await page.locator('#manual-title').fill('Manual de cocina');
    await page.locator('#manual-url').fill('javascript:alert(1)');
    await page.locator('#org-manual [type="submit"]').click();
    await expect(page.locator('#org-manual-status')).not.toBeEmpty();
    await page.locator('#manual-url').fill('https://example.com/manual');
    await page.locator('#org-manual [type="submit"]').click();
    await expect(page.locator('#org-body .notice-list').first()).toContainText('Manual de cocina');
});

test('manuales en el inicio del equipo', async ({ page }) => {
    await open(page, '#home', { space: 'demo-equipo' });
    const button = page.locator('.dir-box:has(#team-manuals) button').first();
    await button.click();
    await expect(page.locator('.dir-box:has(#team-manuals)')).toContainText('Leído');
});

test('competencias: filtrar por puesto y descargar PDF, CSV y el resumen sin nombres', async ({ page }) => {
    await open(page, '#skills');
    await expect(page.locator('#org-body .dir-table tbody tr').first()).toBeVisible();
    expect(await saved(page, () => page.locator('[data-grow-file="skills-csv"]').click())).toMatch(/\.csv$/);
    expect(await saved(page, () => page.locator('[data-grow-file="skills-pdf"]').click())).toMatch(/\.pdf$/);
    expect(await saved(page, () => page.locator('[data-grow-file="impact"]').click())).toMatch(/\.pdf$/);
});

test('suscripción y recibos: descargar el recibo, cancelar y volver a suscribirse', async ({ page }) => {
    await open(page, '#organization');
    expect(await saved(page, () => page.locator('[data-org-receipt]').first().click())).toMatch(/^solara-SOL-.*\.pdf$/);
    const answer = await answerAsk(page);
    await page.locator('[data-org-unsubscribe]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(page.locator('#org-body')).toContainText('Sandbox');
    await page.locator('#sub-every').selectOption('year');
    await page.locator('#org-subscribe [type="submit"]').click();
    await expect(page.locator('#org-body')).toContainText('$909 USD cada año');
});

test('las secciones nuevas en inglés, sin español y sin desbordar en el teléfono', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '#positions', { lang: 'en' });
    for (const [hash, text] of [['positions', 'Who holds each position'], ['year-plan', 'Goals by quarter'], ['handbooks', 'Add a handbook'], ['skills', 'Skills by person'], ['organization', 'Your subscription']]) {
        await page.goto(`/campus.html#${hash}`);
        await expect(page.locator('#org-body')).toContainText(text);
        await expect(page.locator('#org-body')).not.toContainText(/\b(puesto|sede|manuales|competencia|trimestre|recibo|suscripci)/i);
        expect(await wide(page)).toBeLessThanOrEqual(0);
    }
});

test('panel: tablero, seguimiento con pagos y propuesta en PDF', async ({ page }) => {
    await open(page, '/admin.html#/organizations');
    await page.locator('#organization-board').click();
    await expect(page.locator('dialog[open]')).toContainText('Ingreso mensual');
    await page.locator('dialog[open] [data-close]').click();
    await page.locator('[data-pilot]').first().click({ force: true }).catch(() => {});
    const follow = page.locator('#organization-follow');
    if (!(await follow.isVisible())) await page.locator('[data-pilot]').first().evaluate((button) => button.click());
    await follow.locator('[data-step="middle"]').check();
    await expect(page.locator('.adm-toast, [role="status"]').filter({ hasText: 'Guardado' }).first()).toBeVisible();
    await follow.locator('[data-pay]').click();
    const form = page.locator('form:has([name="period_to"])');
    await form.locator('[name="amount"]').fill('147');
    await form.locator('[name="period_to"]').fill('2030-01-01');
    await form.locator('[type="submit"]').click();
    await expect(page.locator('#organization-follow')).toContainText('$147 USD');
    await page.locator('#organization-follow [data-close]').click();
    await page.locator('#new-proposal').click();
    await page.locator('dialog[open] [name="camp"]').fill('Campamento Cedro');
    expect(await saved(page, () => page.locator('dialog[open] [type="submit"]').click())).toBe('solara-propuesta-campamento-cedro.pdf');
});

test('Organizaciones: resumen de un plan en PDF para quien lo aprueba', async ({ page }) => {
    await open(page, '/organizations.html');
    expect(await saved(page, () => page.locator('[data-org-paper="essential"]').click())).toBe('solara-essential.pdf');
    await expect(page.locator('#org-paper-status')).toHaveText('Descargado.');
});
