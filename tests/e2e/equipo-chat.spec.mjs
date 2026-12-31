// El chat del equipo con quien dirige en los dos campus de la demostración.
import { test, expect } from '@playwright/test';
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

test('la lluvia de ideas ya no está en ningún menú; un aviso de antes abre el chat', async ({ page }) => {
    await start(page, 'demo-equipo');
    for (const [space, title] of [['demo-equipo', 'Chat con el director'], ['demo-direccion', 'Chat con tu equipo']]) {
        await page.goto('/campus.html#home');
        await go(page, space);
        await expect(page.locator('[data-view="ideas"]')).toHaveCount(0);
        await page.evaluate((id) => { location.hash = `#ideas/${id}/una-idea`; }, space);
        await expect(page.locator('#view-title')).toHaveText(title);
        await expect(page.locator('#campus-main')).not.toContainText('ya no está en tu equipo');
    }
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
    for (const section of ['home', 'students', 'grades', 'assign', 'lesson-calendar', 'team-certificates', 'skills', 'report', 'handbooks', 'team-notices', 'advice', 'organization']) {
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

test('el pasaporte es solo del campus personal: en el del equipo no hay pestaña, sellos ni dirección', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-referral-off', '1'); if (!localStorage.getItem('solara-campus-space')) localStorage.setItem('solara-campus-space', 'demo-equipo'); });
    await page.goto('/campus.html#passport');
    await expect(page).toHaveURL(/#progress$/);
    await expect(page.locator('.hub-tabs a')).toHaveText(['Progreso', 'Historial', 'Certificados']);
    await expect(page.locator('#campus-main')).not.toContainText(/pasaporte|sellos|logros/i);
    await page.evaluate(() => localStorage.setItem('solara-campus-space', 'personal'));
    await page.goto('/campus.html?otra#passport');
    await expect(page).toHaveURL(/#passport$/);
    await expect(page.locator('.hub-tabs a')).toHaveText(['Progreso', 'Pasaporte', 'Historial', 'Certificados']);
});

test('quien dirige pone cuándo abre y cierra un curso, y cerrado no lo ve nadie del equipo', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-referral-off', '1'); localStorage.setItem('solara-campus-space', 'demo-direccion'); });
    await page.goto('/campus.html#assign');
    await expect(page.locator('[data-course="biodiversidad"] .dir-window')).toContainText('Abre en 10 días · cierra en 20 días');
    await page.locator('[data-org-assign="sendero"]').click();
    const [opens, closes] = ['#org-opens', '#org-due'].map((id) => page.locator(id));
    await expect(page.locator('#org-assign input[type="date"]')).toHaveCount(2);
    // Unas fechas al revés no se guardan.
    await page.locator('[data-due-for="opens"][data-due-in="20"]').click();
    await page.locator('[data-due-for="due"][data-due-in="10"]').click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('#org-assign-status')).toHaveText('La fecha de fin tiene que ser igual o posterior a la de inicio.');
    await page.locator('[data-due-for="opens"][data-due-in="10"]').click();
    await page.locator('[data-due-for="due"][data-due-in="20"]').click();
    await expect(page.locator('#org-window')).toContainText('Abre en 10 días · cierra en 20 días');
    expect(await opens.inputValue() < await closes.inputValue()).toBe(true);
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('[data-course="sendero"] .dir-window')).toContainText('Todavía no abre');
    // En el campus del equipo se ve cuándo abre, pero no se puede entrar.
    await page.getByRole('combobox', { name: 'Estás en' }).selectOption('demo-equipo');
    await page.evaluate(() => { location.hash = '#courses'; });
    const stop = page.locator('.learn-stop', { has: page.locator('[data-course="sendero"]') });
    await expect(stop).toContainText('Abre en 10 días');
    await expect(stop.locator('a[href^="#course/"]')).toHaveCount(0);
    await page.evaluate(() => { location.hash = '#course/sendero/1'; });
    await expect(page.locator('#campus-main')).toContainText('Tu equipo abre este curso el');
    await expect(page.locator('#campus-main video')).toHaveCount(0);
});
