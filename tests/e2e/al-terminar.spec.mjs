// Certificados del campus: la evaluación final de una ruta, su constancia y la encuesta de un curso terminado. Y el acceso de 12 meses.
import { expect, test } from '@playwright/test';
import { mockServer, progress } from './micampus-server.mjs';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('solara-language', '["es"]')); });
async function openCampus(page, hash, options) {
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}

const path = { id: 'inicio', title_es: 'Primeros pasos', title_en: 'First steps', final_id: 't1', evaluation_es: 'Mi salida', evaluation_en: 'My outing', pass: 70, grade: 88, courses: [{ id: 'campo', title_es: 'Campo', title_en: 'Field', done: true }] };
const record = { folio: 'SFS-7K3Q-X9M2', path: 'inicio', revoked: false, courses: [{ title_es: 'Campo', title_en: 'Field', skills_es: 'Leer un sendero', skills_en: 'Read a trail' }] };

test('certificados: la constancia de una ruta trae sus competencias y su folio, sin prometer un título oficial', async ({ page }) => {
    await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), completion: { paths: [path], records: [record], surveys: [] } });
    const card = page.locator('.ruta-card');
    await expect(card).toContainText('SFS-7K3Q-X9M2');
    await expect(card).toContainText('Leer un sendero');
    await expect(card).toContainText('No es un título oficial');
    await expect(card.locator('[data-done="true"]')).toHaveCount(2);
    await expect(card.getByRole('link', { name: 'Ver y verificar' })).toHaveAttribute('href', /SFS-7K3Q-X9M2/);
});

test('certificados: la encuesta pide las tres respuestas y se puede cambiar', async ({ page }) => {
    const server = await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), completion: { paths: [], records: [], surveys: [] } });
    await page.locator('[data-survey-open="campo"]').click();
    const form = page.locator('.encuesta-form');
    await form.locator('[name="clarity"][value="5"]').check({ force: true });
    await form.locator('[type="submit"]').click();
    await expect(form.locator('.form-message')).toHaveText('Contesta las tres preguntas, del 1 al 5.');
    for (const name of ['useful', 'recommend']) {
        await form.locator(`label:has([name="${name}"][value="4"])`).click();
        await expect(form.locator(`[name="${name}"][value="4"]`)).toBeChecked();
    }
    await form.locator('[type="submit"]').click();
    await expect(page.locator('.encuesta-list')).toContainText('Gracias, ya la contestaste.');
    expect(server.calls.some((call) => String(call.path ?? call).includes('/api/me/surveys/campo'))).toBe(true);
});

test('mis cursos: el acceso terminado conserva el avance y se extiende 12 meses por el 30 %', async ({ page }) => {
    await openCampus(page, '#courses', { enrollments: [], state: progress('campo:0'), expired: [{ course: 'campo', endedAt: '2026-11-04T12:00:00Z' }] });
    const box = page.locator('#courses-ended');
    await expect(box).toContainText('Tu avance, tus notas y tus certificados siguen guardados');
    await expect(box.locator('[data-enroll="campo"]')).toContainText(/Extender 12 meses · \$11[.,]70/); // 30 % de $39
});
