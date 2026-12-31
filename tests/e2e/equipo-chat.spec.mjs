// El chat del equipo con quien dirige y la lluvia de ideas, en los dos campus de la demostración.
import { test, expect } from '@playwright/test';
import { answerAsk } from './ask.mjs';
import { mockServer } from './micampus-server.mjs';

test.use({ locale: 'es-CR' });
const start = (page, space) => page.addInitScript((where) => {
    localStorage.setItem('solara-language', '["es"]');
    localStorage.setItem('solara-demo-session', '{"account":"demo"}');
    if (!sessionStorage.getItem('listo')) { localStorage.setItem('solara-campus-space', where); sessionStorage.setItem('listo', '1'); }
}, space);
const nav = (page, view) => page.locator(`.campus-nav:not([hidden]) [data-view="${view}"]`);
const go = async (page, space) => { await page.evaluate(() => { location.hash = '#home'; }); await page.locator('#campus-space').selectOption(space, { force: true }); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('chat: la persona escribe, quien dirige lo ve sin leer, contesta y le llega', { tag: '@esencial' }, async ({ page }) => {
    await start(page, 'demo-equipo');
    await page.goto('/campus.html#home');
    await expect(nav(page, 'mensajes').locator('[data-talk-count]')).toHaveText('1');
    await nav(page, 'mensajes').click();
    await expect(page.locator('#view-title')).toHaveText('Chat con el director');
    await expect(nav(page, 'mensajes').locator('[data-talk-count]')).toBeHidden();
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.locator('#talk-status')).toHaveText('Escribe un mensaje.');
    await page.locator('#talk-text').fill('¿Llevo <botas>?');
    await page.locator('#talk-text').press('Enter');
    await expect(page.locator('.talk-line.is-mine p')).toHaveText('¿Llevo <botas>?');
    await expect(page.locator('#talk-text')).toHaveValue('');
    await expect(page.locator('#talk-text')).toBeFocused();

    await go(page, 'demo-direccion');
    await expect(nav(page, 'mensajes').locator('[data-talk-count]')).toHaveText('2');
    await nav(page, 'mensajes').click();
    const row = page.locator('.talk-people a', { hasText: 'Estudiante de demostración' });
    await expect(row).toContainText('¿Llevo <botas>?');
    await expect(row.locator('.talk-new')).toContainText('1');
    await row.click();
    await expect(page.locator('.talk-line').last()).toContainText('¿Llevo <botas>?');
    await expect(row.locator('.talk-new')).toHaveCount(0);
    await expect(nav(page, 'mensajes').locator('[data-talk-count]')).toHaveText('1');
    // Lo escrito sin enviar sigue ahí al pasar a otra conversación y volver.
    await page.locator('#talk-text').fill('Sí, de hule');
    await page.locator('.talk-people a', { hasText: 'Emily' }).click();
    await expect(page.locator('#talk-with')).toHaveText('Emily Foster');
    await expect(page.locator('#talk-text')).toHaveValue('');
    await row.click();
    await expect(page.locator('#talk-text')).toHaveValue('Sí, de hule');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.locator('.talk-line.is-mine').last()).toContainText('Sí, de hule');

    await go(page, 'demo-equipo');
    await nav(page, 'mensajes').click();
    await expect(page.locator('.talk-line').last()).toContainText('Sí, de hule');
});

test('ideas: quien dirige publica, edita y cierra; el equipo comenta y solo cambia lo suyo', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    await start(page, 'demo-direccion');
    await page.goto('/campus.html#ideas');
    await page.getByRole('button', { name: 'Nueva idea' }).click();
    await page.getByRole('button', { name: 'Publicar para el equipo' }).click();
    await expect(page.locator('#talk-status')).toContainText('al menos 3 letras');
    await page.locator('#idea-title').fill('Noche de talentos');
    await page.locator('#idea-body').fill('¿Qué número harían?');
    await page.getByRole('button', { name: 'Publicar para el equipo' }).click();
    await expect(page.locator('.idea-card').first()).toContainText('Noche de talentos');

    await go(page, 'demo-equipo');
    await nav(page, 'ideas').click();
    await expect(page.getByRole('button', { name: 'Nueva idea' })).toHaveCount(0);
    await page.locator('.idea-card', { hasText: 'Noche de talentos' }).click();
    await expect(page.locator('[data-idea-edit], [data-idea-delete]')).toHaveCount(0);
    await page.locator('#talk-text').fill('Magia');
    await page.getByRole('button', { name: 'Comentar' }).click();
    const mine = page.locator('.idea-comment', { hasText: 'Tú' });
    await expect(mine).toContainText('Magia');
    await mine.getByRole('button', { name: /^Editar/ }).click();
    await page.locator('#comment-text').fill('Magia con cartas');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(mine).toContainText('Magia con cartas');
    await expect(mine).toContainText('editado');

    await go(page, 'demo-direccion');
    await nav(page, 'ideas').click();
    await page.locator('.idea-card', { hasText: 'Noche de talentos' }).click();
    await page.locator('[data-idea-edit]').click();
    await page.locator('#idea-title').fill('Noche de talentos y fogata');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.locator('#view-title')).toHaveText('Noche de talentos y fogata');
    await page.getByRole('button', { name: 'Cerrar comentarios' }).click();
    await expect(page.locator('[data-talk-form]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Volver a abrir' }).click();
    await expect(page.locator('[data-talk-form]')).toHaveCount(1);
    // Puede borrar el comentario de otra persona, pero no cambiarlo.
    await expect(page.locator('[data-comment-edit]')).toHaveCount(0);
    await page.locator('[data-comment-delete]').click();
    await expect(page.locator('.idea-comment')).toHaveCount(0);
    await page.locator('[data-idea-delete]').click();
    await expect(page.locator('.idea-card', { hasText: 'Noche de talentos' })).toHaveCount(0);
    expect(answer.asked).toHaveLength(2);
});

test('en el celular se ve la lista o la conversación, y nada se sale', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await start(page, 'demo-direccion');
    await page.goto('/campus.html#team-chat');
    await expect(page.locator('.talk-people a').first()).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await page.locator('.talk-people a', { hasText: 'Emily' }).click();
    await expect(page.locator('#talk-text')).toBeVisible();
    await expect(page.locator('.talk-side')).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await page.getByRole('link', { name: 'Todas las personas' }).click();
    await expect(page.locator('.talk-side')).toBeVisible();
    await page.goto('/campus.html#ideas');
    await page.locator('.idea-card').first().click();
    await expect(page.locator('#talk-text')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
});

test('en el celular el menú se ve igual en los tres campus, y ninguna sección de quien dirige se sale', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page, 'personal');
    await page.goto('/campus.html#home');
    const looks = [];
    for (const space of ['personal', 'demo-equipo', 'demo-direccion']) {
        await go(page, space);
        await page.locator('#campus-more').click();
        const link = page.locator('.campus-nav:not([hidden]) a:visible').nth(1);
        await expect(link).toBeVisible();
        looks.push(await link.evaluate((el) => {
            const style = getComputedStyle(el);
            return [style.flexDirection, style.borderRadius, style.backgroundColor, getComputedStyle(el.parentElement).gridTemplateColumns].join(' / ');
        }));
        await page.locator('#campus-side-close').click();
    }
    expect(new Set(looks).size, looks.join('\n')).toBe(1);
    for (const section of ['home', 'students', 'grades', 'assign', 'lesson-calendar', 'team-certificates', 'skills', 'report', 'positions', 'year-plan', 'checklist', 'handbooks', 'team-notices', 'advice', 'organization']) {
        await page.goto(`/campus.html#${section}`);
        await expect(page.locator('#org-body > *').first()).toBeVisible();
        expect(await overflow(page), section).toBeLessThanOrEqual(1);
    }
});

test('el fondo de los chats: el dibujo carga y cambia de color con cada modo', async ({ page }) => {
    await mockServer(page);
    const drawing = await page.request.get('/media/chat-naturaleza.svg');
    expect(drawing.ok()).toBe(true);
    await page.goto('/campus.html#chat');
    const scene = page.locator('.chat-middle').first();
    await expect(scene).toBeVisible();
    const seen = new Set();
    for (const theme of ['light', 'dark', 'black', 'brown']) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
        const look = await scene.evaluate((node) => { const back = getComputedStyle(node, '::before'); return { color: `${getComputedStyle(node).backgroundColor} ${back.backgroundColor}`, mask: back.maskImage || back.webkitMaskImage }; });
        expect(look.mask).toContain('chat-naturaleza.svg');
        seen.add(look.color);
    }
    expect(seen.size).toBe(4);
});
