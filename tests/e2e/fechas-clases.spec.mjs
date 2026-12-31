// El día de cada clase en un equipo: quien dirige lo pone en su calendario y el estudiante lo ve en sus cursos, sus tareas y su calendario.
import { test, expect } from '@playwright/test';

test.use({ locale: 'es-CR' });
const start = (page, space, language = 'es') => page.addInitScript(([where, lang]) => {
    localStorage.setItem('solara-language', JSON.stringify([lang]));
    localStorage.setItem('solara-demo-session', '{"account":"demo"}');
    if (!sessionStorage.getItem('listo')) { localStorage.setItem('solara-campus-space', where); sessionStorage.setItem('listo', '1'); }
}, [space, language]);
const inDays = (days) => new Date(Date.now() - 6 * 36e5 + days * 864e5).toISOString().slice(0, 10); // día de Costa Rica

test('«Mis cursos» del equipo es la línea de tiempo de los asignados; los extra van aparte y dicen que son opcionales', { tag: '@esencial' }, async ({ page }) => {
    await start(page, 'demo-equipo');
    await page.goto('/campus.html#courses');
    const main = page.locator('#campus-main');
    await expect(main.locator('#view-title')).toHaveText('Mis cursos');
    await expect(main.locator('[data-course]')).toHaveCount(2);
    await expect(main.locator('[data-course="campo"] .lesson-list li')).toHaveCount(2);
    await expect(main.locator('[data-course="campo"] .due-badge').first()).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Tu línea de tiempo de aprendizaje' })).toBeVisible();
    await expect(main.locator('.learn-line > .learn-stop')).toHaveCount(3); // dos cursos y el final
    await expect(main.locator('#saved-list')).toHaveCount(0);
    await expect(main).not.toContainText(/matr[ií]cula|Para ti|Porque estudias/i);
    // Lo que no asignó la organización, si hay algo abierto, va al final y lo dice.
    const extras = main.locator('.team-extras');
    if (await extras.count()) {
        await expect(extras).toContainText('Son opcionales');
        await expect(extras).toContainText('ni están incluidos en lo que pagó tu organización');
        await expect(extras.locator('.campus-tag')).toHaveText(await extras.locator('.reco-card').evaluateAll((cards) => cards.map(() => 'Extra opcional')));
    }
    await expect(main.locator(':scope > :not(.team-extras) .reco-card')).toHaveCount(0);
    // El campus personal sigue igual: con sus guardados y los cursos por elegir.
    await page.locator('#campus-space').selectOption('personal');
    await page.goto('/campus.html#courses');
    await expect(main).toContainText('Guardados para más adelante');
    await expect(main.locator('.reco-grid')).toBeVisible();
    await expect(main.locator('.lesson-list')).toHaveCount(0);
});

test('las tareas y el calendario del equipo dicen cuándo toca cada clase; el personal no cambia', { tag: '@esencial' }, async ({ page }) => {
    await start(page, 'demo-equipo');
    await page.goto('/campus.html#assignments');
    const lessons = page.locator('.dir-box:has(#team-lessons)');
    await expect(lessons.locator('.lesson-list > li').first()).toContainText('Clase 1: Antes de salir');
    await expect(lessons.locator('.due-badge').first()).toContainText('Faltan 2 días');
    await page.goto('/campus.html#calendar');
    await expect(page.locator('#campus-main')).toContainText('Clase 1: Antes de salir');
    await page.locator('#campus-space').selectOption('personal');
    await page.goto('/campus.html#calendar');
    await expect(page.locator('#cal-grid')).toBeVisible();
    await expect(page.locator('#campus-main')).not.toContainText('Clase 1: Antes de salir');
    await page.goto('/campus.html#assignments');
    await expect(page.locator('#view-title')).toHaveText('Tareas');
    await expect(page.locator('#team-lessons')).toHaveCount(0);
});

test('quien dirige pone, mueve y quita la fecha de una clase, y su estudiante la ve', { tag: '@esencial' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1300 }); // el mes entero a la vista, para arrastrar
    await start(page, 'demo-direccion');
    await page.goto('/campus.html#home');
    await page.locator('.campus-nav:not([hidden]) [data-view="fechas"]').click();
    await expect(page).toHaveURL(/#lesson-calendar$/);
    // Del calendario: un día abre la ventana con ese día; se elige la clase.
    const day = page.locator('td[data-plan-day]:not([data-outside])').nth(14);
    const key = await day.getAttribute('data-plan-day');
    await day.locator('.plan-day').click({ position: { x: 12, y: 12 } });
    await expect(page.locator('#plan-date')).toHaveValue(key);
    await page.locator('.item-kinds').getByLabel('Clase').check();
    await page.locator('#plan-lesson').selectOption('campo-2');
    await page.locator('.remind-dialog [type="submit"]').click();
    const chip = page.locator('[data-plan-lesson="campo-2"]');
    await expect(page.locator(`[data-plan-day="${key}"]`).locator('[data-plan-lesson="campo-2"]')).toBeVisible();
    // Arrastrada a otro día.
    const other = page.locator('td[data-plan-day]:not([data-outside])').nth(20);
    const next = await other.getAttribute('data-plan-day');
    await chip.dragTo(other);
    await expect(page.locator(`[data-plan-day="${next}"] [data-plan-lesson="campo-2"]`)).toBeVisible();
    // Del formulario: una por semana.
    const form = page.locator('[data-plan-form="campo"]');
    await form.locator('[name="from"]').fill(inDays(3));
    await form.locator('[data-plan-weekly]').click();
    await expect(form.locator('[data-plan-date="campo-2"]')).toHaveValue(inDays(10));
    await form.locator('[type="submit"]').click();
    await expect(page.locator(`[data-plan-day="${inDays(3)}"] [data-plan-lesson="campo-1"]`)).toBeVisible();
    // Sin fecha, se quita.
    await page.locator('[data-plan-form="biodiversidad"] [type="submit"]').click();
    await expect(page.locator('[data-plan-form="biodiversidad"] [role="status"]')).toHaveText('No hay cambios por guardar.');
    await page.locator('[data-plan-lesson="campo-1"]').click();
    await page.locator('#plan-date').fill('');
    await page.locator('.remind-dialog [type="submit"]').click();
    await expect(page.locator('[data-plan-lesson="campo-1"]')).toHaveCount(0);
    // Lo ve quien estudia.
    await page.locator('#campus-space').selectOption('demo-equipo');
    await page.locator('.campus-nav:not([hidden]) [data-view="cursos"]').click();
    const own = page.locator('[data-course="campo"] .lesson-list li');
    await expect(own.nth(0)).toContainText('sin fecha');
    await expect(own.nth(1)).toContainText('Faltan 10 días');
});

test('en inglés no queda español y nada se desborda', async ({ page }) => {
    await start(page, 'demo-direccion', 'en');
    await page.goto('/campus.html#lesson-calendar');
    await expect(page.locator('#org-body')).toContainText('One lesson a week from');
    await expect(page.locator('#org-body')).not.toContainText(/[áéíóúñ¿¡]|Clase|Guardar/);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator('#campus-space').selectOption('demo-equipo', { force: true });
    for (const hash of ['#courses', '#assignments']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('.lesson-list').first()).toBeVisible();
        await expect(page.locator('#org-body')).not.toContainText(/[áéíóúñ¿¡]|Clase/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
});
