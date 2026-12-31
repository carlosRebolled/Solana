// Lo que planea quien dirige (plan del año, manuales, competencias, suscripción y recibos) y el negocio en el panel, en la demostración.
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

test('sin «Puestos y sedes»; el último día se pone en la página de cada estudiante', { tag: '@esencial' }, async ({ page }) => {
    await open(page, '#positions');
    await expect(page.locator('#campus-main h1').first()).toBeVisible();
    await expect(page.locator('#campus-side')).not.toContainText('Puestos y sedes');
    await expect(page.locator('#org-position')).toHaveCount(0);
    await page.goto('/campus.html#students/demo-ryan');
    const day = await page.evaluate(() => new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10));
    await page.locator('#student-ends').fill(day);
    await expect(page.locator('#toasts, body')).toContainText('Último día guardado.');
    await expect(page.locator('#student-ends')).toHaveValue(day);
    await page.goto('/campus.html#organization');
    await expect(page.locator('[data-member="demo-ryan"]')).toContainText('último día');
});

test('sin «Plan del año»: los recordatorios están en Asignaciones, la temporada en el calendario y volver a invitar en el equipo', async ({ page }) => {
    await open(page, '#year-plan'); // un enlace de antes abre las asignaciones
    await expect(page.locator('#view-title')).toHaveText('Asignaciones');
    await expect(page.locator('.campus-nav [data-view="plan"]')).toHaveCount(0);
    const remind = page.locator('[data-grow-remind]');
    await remind.uncheck();
    await expect(page.locator('#toasts, body')).toContainText('Recordatorios apagados.');
    await page.goto('/campus.html#lesson-calendar');
    await expect(page.locator('#org-next')).toContainText('Preparar la temporada');
    await page.goto('/campus.html#organization');
    await expect(page.locator('[data-grow-former]')).toBeVisible();
});

test('manuales: se sube un PDF o Word, se publica ahora o un día, y se borra', { tag: '@esencial' }, async ({ page }) => {
    // El navegador de las pruebas no tiene lector de PDF y descargaría cada archivo: se hace pasar por uno que sí, con un texto en su lugar.
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => true });
        const create = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (file) => create(file.type === 'application/pdf' ? new Blob(['PDF'], { type: 'text/plain' }) : file);
    });
    await open(page, '#handbooks');
    const rows = page.locator('[data-manual]');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'Manual de cocina' })).toContainText(/Programado[^]*se publica el/);
    await expect(page.locator('#org-manual')).not.toContainText('Curso');
    // El PDF se ve en la lista y, al tocarlo, completo en una ventana. Aquí se revisa que esté puesto.
    const look = rows.filter({ hasText: 'Manual del personal' }).locator('.manual-preview');
    await expect(look.locator('iframe')).toHaveAttribute('src', /^blob:.*toolbar=0/);
    await look.getByRole('button', { name: 'Ver completo' }).click();
    const full = page.getByRole('dialog', { name: 'Manual del personal' });
    await expect(full.getByRole('link', { name: 'Descargar' })).toHaveAttribute('download', 'staff-handbook.pdf');
    await full.getByRole('button', { name: 'Cerrar' }).click();
    await expect(full).toHaveCount(0);
    const file = (name) => page.locator('#manual-file').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    const submit = page.locator('#org-manual [type="submit"]');
    const status = page.locator('#org-manual-status');
    await submit.click();
    await expect(status).toContainText('Elige el archivo');
    await file('foto.png');
    await submit.click();
    await expect(status).toContainText('PDF o en Word');
    await page.locator('#manual-title').fill('');
    await file('rutas_y-senderos.pdf');
    await expect(page.locator('#manual-title')).toHaveValue('rutas y senderos');
    await expect(page.locator('#manual-day')).toBeHidden();
    await page.getByLabel('En una fecha').check();
    await submit.click();
    await expect(status).toContainText('Elige un día');
    await page.locator('#manual-day').fill('2099-05-01');
    await submit.click();
    const own = rows.filter({ hasText: 'rutas y senderos' });
    await expect(own).toContainText(/Programado[^]*2099/);
    await own.getByRole('button', { name: 'Cambiar la fecha' }).click();
    await page.locator('#manual-later').fill('2099-06-02');
    await page.locator('.remind-dialog [type="submit"]').click();
    await expect(own).toContainText('2 de junio');
    await own.getByRole('button', { name: 'Publicar ahora' }).click();
    await expect(own).toContainText(/Publicado[^]*0 de 7 lo leyeron/);
});

test('manuales en el campus del estudiante: su sección en el menú, descargar y marcar como leído', async ({ page }) => {
    await open(page, '#home', { space: 'demo-equipo' });
    const home = page.locator('.dir-box:has(#team-manuals)');
    await expect(home).toContainText('Manual del personal');
    await page.locator('#campus-side').getByRole('link', { name: 'Manuales' }).click();
    await expect(page.locator('#view-title')).toHaveText('Manuales');
    await expect(home.locator('li')).toHaveCount(1);
    await expect(home).not.toContainText('Manual de cocina');
    const download = page.waitForEvent('download');
    await home.getByRole('link', { name: 'Descargar' }).click();
    expect((await download).suggestedFilename()).toBe('staff-handbook.pdf');
    await home.getByRole('button', { name: 'Ya lo leí' }).click();
    await expect(home).toContainText('Leído');
    await page.goto('/campus.html#home');
    await expect(home).toHaveCount(0);
});

test('competencias: filtrar por grupo y descargar PDF, CSV y el resumen sin nombres', async ({ page }) => {
    // Comparte la fila del menú con los certificados: se pasa de una a otra con pestañas.
    await open(page, '#team-certificates');
    const menu = page.locator('#campus-side .campus-nav:visible');
    await expect(menu.locator('[data-view="competencias"]')).toHaveCount(0);
    await page.locator('.hub-tabs').getByRole('link', { name: 'Competencias e impacto' }).click();
    await expect(page).toHaveURL(/#skills$/);
    await expect(menu.locator('[aria-current="page"]')).toHaveText('Certificados');
    await expect(page.locator('#org-body .dir-table tbody tr').first()).toBeVisible();
    await page.locator('#skill-only').selectOption('Kitchen');
    await expect(page.locator('#org-body .dir-table tbody tr')).toHaveCount(2);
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
    await open(page, '#handbooks', { lang: 'en' });
    for (const [hash, text] of [['assign', 'Automatic reminders'], ['lesson-calendar', 'Next season'], ['handbooks', 'Upload a handbook'], ['skills', 'Skills by person'], ['organization', 'Your subscription']]) {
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
