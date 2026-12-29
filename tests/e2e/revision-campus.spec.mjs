// Lo que encontró la revisión del campus de la tercera ronda, visto en pantalla: contraste, avisos encimados, letra grande,
// secciones vacías y el chat sin conexión. En modo demostración o con el servidor simulado.
import { test, expect } from '@playwright/test';
import { mockServer, owned } from './micampus-server.mjs';

async function demo(page, hash, values = {}) {
    await page.addInitScript((entries) => { for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value); },
        { 'solara-demo-session': JSON.stringify({ account: 'demo' }), 'solara-demo-progress': JSON.stringify(['campo:0']), ...values });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
}
const big = { 'solara-a11y': JSON.stringify({ scale: 175 }) };
const box = (locator) => locator.evaluate((node) => { const { top, bottom, left, right, width } = node.getBoundingClientRect(); return { top, bottom, left, right, width }; });
// Contraste entre el texto de un elemento y el primer fondo opaco que tiene detrás.
const contrast = (locator) => locator.evaluate((node) => {
    const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (color) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); return paint.getImageData(0, 0, 1, 1).data; };
    const light = ([r, g, b]) => [r, g, b].map((value) => value / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    let back = node;
    while (back.parentElement && rgba(getComputedStyle(back).backgroundColor)[3] < 255) back = back.parentElement;
    const [one, two] = [light(rgba(getComputedStyle(node).color)), light(rgba(getComputedStyle(back).backgroundColor))].sort((a, b) => b - a);
    return (one + 0.05) / (two + 0.05);
});

for (const theme of ['dark', 'black', 'brown', 'light']) {
    test(`el pie de la hoja del trabajo escrito se lee en el tema ${theme}`, async ({ page }) => {
        await demo(page, '#assignment/demo-w2', { 'solara-theme': theme });
        const foot = page.locator('.hoja.is-sheet footer');
        await expect(foot).toBeVisible();
        expect(await foot.evaluate((node) => getComputedStyle(node).position)).toBe('static');
        for (const text of await foot.locator('span, small, p').all()) {
            if (await text.isVisible() && (await text.innerText()).trim()) expect(await contrast(text), await text.innerText()).toBeGreaterThanOrEqual(4.5);
        }
    });
}

test('en el celular, la portada del quiz deja «Empezar» a la vista y el chat no tapa la tarea', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await demo(page, '#assignment/demo-w1');
    const start = page.getByRole('button', { name: /Empezar/ });
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.chat-launcher')).toBeHidden();
    await start.click({ trial: true });
});

test('los avisos de créditos y de logros salen de uno en uno', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await demo(page, '#home');
    const toasts = page.locator('#campus-toasts > *');
    await expect(toasts).toHaveCount(1);
    await expect(toasts).toContainText('créditos');
    await toasts.getByRole('button').click();
    await expect(toasts).toHaveCount(1);
    await expect(toasts).toContainText('Primera clase');
});

test('con la letra al 175 % en la computadora, ninguna columna queda de una palabra por línea', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await demo(page, '#progress', { ...big, 'solara-demo-progress': JSON.stringify(['campo:0', 'campo:1']) });
    const [text, total] = [await box(page.locator('.campus-course-bars li > :first-child').first()), await box(page.locator('.campus-course-total').first())];
    expect(total.top).toBeGreaterThanOrEqual(text.bottom - 1);
    for (const [hash, selector] of [['#profile', '.profile-card'], ['#credits', '.credit-history li'], ['#certificates', '.cert-side'], ['#passport', '.ps-visa']]) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator(selector).first()).toBeVisible();
        const { width } = await box(page.locator(selector).first());
        expect(width, hash).toBeGreaterThan(260);
    }
});

// Palabras partidas a media letra (los correos y enlaces sí se pueden partir).
const broken = (locator) => locator.evaluateAll((nodes) => nodes.flatMap((node) => {
    const found = []; const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) for (const { 0: word, index } of walk.currentNode.data.matchAll(/(?<![@.\p{L}])\p{L}{4,}(?![@.\p{L}])/gu)) {
        if (walk.currentNode.parentElement.closest('svg')) continue; // el matasellos va en círculo
        const range = document.createRange(); range.setStart(walk.currentNode, index); range.setEnd(walk.currentNode, index + word.length);
        if (new Set([...range.getClientRects()].filter((part) => part.width > 1).map((part) => Math.round(part.top))).size > 1) found.push(word);
    }
    return found;
}));
for (const [width, hash, part] of [[1440, '#billing', '.campus-two'], [1100, '#billing', '.campus-two'], [1100, '#credits', '.credit-tasks'], [1100, '#favorites', '.fav-grid'], [768, '#passport', '.ps-stamps'], [390, '#home', '.btn-primary'], [360, '#profile', '.campus-mini-stats']]) {
    test(`con la letra al 175 % a ${width} px, en ${hash} ninguna palabra se parte a la mitad`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await demo(page, hash, { ...big, 'solara-language': '["en"]', 'solara-demo-favorites': '["campo","post:cuaderno-de-campo"]' });
        await expect(page.locator(`main ${part}`).first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await broken(page.locator(`main ${part}`))).toEqual([]);
    });
}

test('con la letra al 175 % a 1100 px, «Configuración» y el idioma no se enciman con «Cerrar sesión» en el menú', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await demo(page, '#home', { ...big, 'solara-language': '["es"]' });
    const [text, out] = [await box(page.locator('#language-switch')), await box(page.locator('#campus-logout'))];
    expect(text.right <= out.left || out.top >= text.bottom).toBe(true);
});

test('en un celular de 360 px con la letra al 175 %, el chat se escribe completo y nada se sale', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await demo(page, '#chat', big);
    const [field, slot] = [await box(page.locator('.chat-field')), await box(page.locator('.chat-slot'))];
    expect(field.right).toBeLessThanOrEqual(slot.right);
    for (const hash of ['#notes', '#record', '#chat', '#calendar']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#view-title')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), hash).toBeLessThanOrEqual(1);
    }
    for (const label of await page.locator('.campus-tabbar span').all()) expect(await label.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});

test('en el celular, los temas del chat vacío no quedan detrás de donde se escribe', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await demo(page, '#chat');
    const topics = page.locator('.chat-empty .chat-topics button');
    await expect(topics.last()).toBeVisible();
    expect((await box(topics.last())).bottom).toBeLessThanOrEqual((await box(page.locator('.chat-form'))).top);
});

test('sin cursos, las secciones vacías muestran los cursos para empezar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockServer(page, { enrollments: [], purchases: [] });
    for (const hash of ['#assignments', '#record', '#notes', '#favorites']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#campus-main .reco-card').first(), hash).toBeVisible();
    }
});

test('con un curso, esas secciones no repiten la oferta', async ({ page }) => {
    await mockServer(page, { enrollments: [owned('campo')] });
    await page.goto('/campus.html#notes');
    await expect(page.locator('.notes-book')).toBeVisible();
    await expect(page.locator('#campus-main .reco-card')).toHaveCount(0);
});

test('sin conexión, el aviso no queda debajo de otro ni encima de lo que se escribe en el chat', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await demo(page, '#chat');
    await page.evaluate(() => dispatchEvent(new CustomEvent('solara:sync', { detail: { state: 'offline', keys: [] } })));
    const notice = page.locator('#campus-sync');
    await expect(notice).toContainText('Sin conexión');
    const room = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--campus-sync-h'));
    expect(parseFloat(room)).toBeGreaterThan(40);
    await page.goto('/campus.html#home');
    await page.evaluate(() => dispatchEvent(new CustomEvent('solara:sync', { detail: { state: 'offline', keys: [] } })));
    const toast = page.locator('#campus-toasts > *').first();
    await expect(toast).toBeVisible();
    await expect(notice).toContainText('Sin conexión');
    await expect.poll(async () => (await box(toast)).bottom - (await box(notice)).top).toBeLessThanOrEqual(0);
});

test('perfil: en computadora las dos columnas terminan iguales y una lámina llena lo que sobra; en el celular no sale', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await demo(page, '#profile');
    const ends = () => page.evaluate(() => ['#profile-form > section', '#profile-form > .profile-aside'].map((name) => document.querySelector(name).getBoundingClientRect().bottom));
    const [left, right] = await ends();
    expect(Math.abs(left - right)).toBeLessThan(2);
    await expect(page.locator('.profile-picture .plate')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.profile-picture .plate')).toBeHidden();
});

test('favoritos: una sola tarjeta va acostada, con su descripción y sin hueco a la derecha; en el celular va de pie', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await demo(page, '#favorites', { 'solara-demo-favorites': JSON.stringify(['campo', 'post:cuaderno-de-campo']) });
    const course = page.locator('section[aria-labelledby="fav-courses-title"]');
    const post = page.locator('section[aria-labelledby="fav-posts-title"]');
    await expect(course.locator('.fav-card-about')).toHaveText(/Convierte una salida/);
    await expect(post.locator('.fav-card-about')).toHaveText(/Qué anotar/);
    const [card, list, photo] = [await box(course.locator('.fav-card')), await box(course.locator('.fav-grid')), await box(course.locator('.fav-card img'))];
    expect(list.right - card.right).toBeLessThan(2);
    expect(photo.right).toBeLessThan(card.left + card.width / 2);
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await box(course.locator('.fav-card img'))).width).toBeGreaterThan((await box(course.locator('.fav-card'))).width - 4);
});

test('el recibo de demostración se lee bien en el tema claro', async ({ page }) => {
    await demo(page, '#billing', { 'solara-theme': 'light' });
    await page.locator('[data-receipt]').first().click();
    const line = page.locator('dialog[open] .certificate-demo');
    await expect(line).toBeVisible();
    expect(await contrast(line)).toBeGreaterThan(4.5);
});

for (const [width, height] of [[1910, 960], [1440, 800], [1280, 640]]) {
    test(`al bajar en el chat a ${width}×${height}, la conversación acompaña pero no tapa «Qué esperar»`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await demo(page, '#chat', { 'solara-language': '["es"]' });
        const chat = page.locator('#chat-slot > .chat-box');
        const expected = page.locator('.chat-side-box').last();
        await expect(page.locator('#call-card button').first()).toBeVisible();
        for (const part of [0, 0.25, 0.5, 0.75, 1]) {
            await page.evaluate((share) => scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * share, behavior: 'instant' }), part);
            expect((await box(chat)).bottom, `bajando ${part * 100} %`).toBeLessThanOrEqual((await box(expected)).top);
        }
    });
}

test('en el chat, el botón del archivo va junto al de enviar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await demo(page, '#chat');
    const [clip, send] = [await box(page.locator('#chat-slot .chat-clip')), await box(page.locator('#chat-slot .chat-send'))];
    expect(send.left - clip.right).toBeGreaterThanOrEqual(0);
    expect(send.left - clip.right).toBeLessThanOrEqual(12);
});
