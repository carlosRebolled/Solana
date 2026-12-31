// Campus, tercera ronda: inicio en sus tres estados, menú lateral, buscador, sendero, meta con fecha, resumen de la semana
// y avisos que saltan. Con el servidor simulado o en modo demostración.
import { test, expect } from '@playwright/test';
import { mockServer, owned, certificate, progress } from './micampus-server.mjs';
import { passExam } from './examen.mjs';

const finished = progress('campo:0', 'campo:1');
const store = (page, values) => page.addInitScript((entries) => {
    if (sessionStorage.getItem('prueba')) return;
    sessionStorage.setItem('prueba', '1');
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
}, values);
async function openCampus(page, hash = '', options = {}, local = {}) {
    await store(page, local);
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}
async function openDemo(page, hash = '', local = {}) {
    await store(page, { 'solara-demo-session': JSON.stringify({ account: 'demo' }), ...local });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
}
const prefs = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-prefs') ?? '{}'));
const key = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const inDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return key(date); };
// Diferencia entre lo que llega abajo cada columna del inicio.
const columnsGap = (page) => page.evaluate(() => Math.abs(document.querySelector('.home-main > :last-child').getBoundingClientRect().bottom - document.querySelector('.home-rail > :last-child').getBoundingClientRect().bottom));

test.describe('inicio', () => {
    test('sin cursos: invita a elegir el primero, con lámina, y no muestra «Sigue aprendiendo» vacío', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await openCampus(page, '#home', { enrollments: [], purchases: [] });
        await expect(page.locator('.campus-hello .has-plate')).toContainText('Elige tu primer curso');
        await expect(page.locator('.campus-hello .plate')).toHaveCount(1);
        await expect(page.locator('#campus-main .plate')).toHaveCount(1); // una por página
        await expect(page.locator('.campus-hello .has-plate .btn')).toHaveAttribute('href', '#catalog');
        await expect(page.locator('.home-main .reco-card').first()).toBeVisible();
        await expect(page.locator('.home-steps li')).toHaveCount(4);
        // Se dice cuántas van con palabras: «1/4» parecía el número de una pantalla que hay que deslizar.
        await expect(page.locator('.home-steps .steps-done')).toHaveText(/^(\d de 4 tareas completadas|\d of 4 tasks completed)$/);
        await expect(page.locator('.campus-side-courses')).toBeHidden();
        expect(await columnsGap(page)).toBeLessThan(2);
    });

    test('los pendientes van antes que lo nuevo y la ruta de arriba no corta la sección en ningún ancho', async ({ page }) => {
        await openDemo(page, '#home', progress('campo:0'));
        const top = (selector) => page.locator(selector).evaluate((node) => node.getBoundingClientRect()).then(({ x, y }) => y * 10000 + x);
        for (const width of [768, 1280, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await top('.home-todo'), String(width)).toBeLessThan(await top('#campus-news'));
        }
        await page.goto('/campus.html#record');
        for (const width of [700, 901, 1024, 1280, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            const now = page.locator('#campus-crumbs strong');
            await expect(now).toHaveText('Historial académico');
            expect(await now.evaluate((node) => node.scrollWidth - node.clientWidth), String(width)).toBeLessThanOrEqual(1);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0);
        }
    });

    test('a medio curso: las columnas terminan juntas y el sendero dice dónde se está y qué sigue', { tag: '@esencial' }, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await openDemo(page, '#home', progress('campo:0'));
        await expect(page.locator('.campus-resume')).toContainText('Clase 2');
        const stops = page.locator('.trail li');
        await expect(stops.nth(0)).toHaveAttribute('data-state', 'here');
        await expect(stops.nth(1)).toHaveAttribute('data-state', 'next');
        await expect(stops.nth(1).getByRole('link')).toHaveAttribute('href', '#catalog/biodiversidad');
        await expect(page.locator('.reco-card').first()).toContainText('Sigue en tu ruta');
        expect(await columnsGap(page)).toBeLessThan(2);
    });

    test('todo terminado: la primera caja muestra el certificado y el curso que sigue, sin repetirlo en «Para ti»', async ({ page }) => {
        await openDemo(page, '#home', finished);
        const card = page.locator('#home-finish');
        // Falta el examen: se dice, y el botón principal lleva ahí. Nada promete todavía el certificado.
        await expect(card).toContainText('Para tu certificado falta aprobar: Ejemplo: quiz del cuaderno de campo');
        await expect(card.getByRole('link', { name: 'Ir al examen' })).toHaveAttribute('href', /^#assignments\//);
        await expect(card.locator('canvas')).toHaveCount(0);
        await expect(page.locator('#campus-main')).not.toContainText('descargar');
        await passExam(page);
        await page.goto('/campus.html?ir=1#home');
        await expect(card).toContainText('Fundamentos de trabajo de campo');
        await expect(card.locator('canvas')).toBeVisible();
        await expect(card.getByRole('link', { name: 'Ver certificados' })).toHaveAttribute('href', '#certificates');
        await expect(card.locator('.finish-next')).toContainText('Observación de biodiversidad');
        await expect(page.locator('.reco-card', { hasText: 'Observación de biodiversidad' })).toHaveCount(0);
        await expect(page.locator('.trail li').first()).toHaveAttribute('data-state', 'done');
    });

    test('con cuenta real, la tarjeta se completa al llegar el certificado sin recargar', async ({ page }) => {
        await openCampus(page, '#home', { state: finished, certificates: [certificate('campo')] });
        await expect(page.locator('#home-finish canvas')).toBeVisible();
        await expect(page.locator('#stat-certificates')).toContainText('1');
    });

    test('un certificado anulado no se muestra: va la foto del curso', async ({ page }) => {
        await openCampus(page, '#home', { state: finished, certificates: [certificate('campo', { revoked: true, revokedAt: new Date().toISOString() })] });
        await expect(page.locator('#home-finish > img')).toBeVisible();
        await expect(page.locator('#home-finish canvas')).toHaveCount(0);
    });

    test('solo con un curso reservado: dice cuándo abre y lleva al temario', async ({ page }) => {
        await openCampus(page, '#home', { enrollments: [owned('biodiversidad')], purchases: [] });
        await expect(page.locator('#home-waiting')).toContainText('Abre el');
        await expect(page.locator('#home-waiting').getByRole('link', { name: 'Ver temario' })).toHaveAttribute('href', '#catalog/biodiversidad');
    });

    test('con la letra al 175 % en el celular no se sale nada de la pantalla', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openDemo(page, '#home', { ...finished, 'solara-a11y': JSON.stringify({ scale: 175 }) });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        const outside = await page.evaluate(() => [...document.querySelectorAll('#campus-main .campus-box *')].filter((node) => node.checkVisibility() && !node.closest('.sr-only, svg') && node.getBoundingClientRect().right > innerWidth + 1).map((node) => node.className));
        expect(outside).toEqual([]);
    });
});

test('el resumen de la semana pasada sale el primer día de la semana nueva y no vuelve al siguiente', async ({ page }) => {
    const monday = new Date(); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const past = new Date(monday); past.setDate(past.getDate() - 3);
    const activity = JSON.stringify({ [key(past)]: { lessons: 2, seconds: 120 } });
    await openDemo(page, '#home', { 'solara-demo-activity': activity });
    const row = page.locator('#campus-news [data-kind="week"]');
    await expect(row).toContainText('Tu semana pasada');
    await expect(row).toContainText('2 clases');
    expect((await prefs(page)).semana).toEqual({ week: key(monday), day: key(new Date()) });
    // Como si ya se hubiera visto otro día de esta semana.
    await page.evaluate((week) => localStorage.setItem('solara-demo-prefs', JSON.stringify({ semana: { week, day: '2020-01-01' } })), key(monday));
    await page.reload();
    await expect(page.locator('#campus-news')).toContainText('Lo nuevo');
    await expect(row).toHaveCount(0);
});

// Con «Tareas» y «Mis salidas» ya puestas: el menú completo.
test('el menú completo cabe en 720 px y avisa cuando queda algo abajo', async ({ page }) => {
    for (const height of [560, 720, 800, 900]) {
        await page.setViewportSize({ width: 1440, height });
        await openDemo(page, '#home');
        await expect(page.locator('#campus-nav a[data-view="salidas"]')).toHaveText('Mis salidas');
        const more = page.locator('.campus-side-more button');
        await page.locator('#campus-side').evaluate((side) => side.scrollTo(0, 0));
        // Con los grupos el menú es corto y en una pantalla alta cabe todo: la flecha sale solo si de verdad queda algo abajo.
        const below = await page.locator('#campus-side').evaluate((side) => side.scrollHeight - side.clientHeight >= 12);
        if (height === 560) expect(below).toBe(true);
        await expect(more).toBeVisible({ visible: below });
        if (height < 720) continue;
        const ends = await page.evaluate(() => [[...document.querySelectorAll('#campus-nav a')].at(-1).getBoundingClientRect().bottom, document.querySelector('.campus-side-foot').getBoundingClientRect().top]);
        expect(ends[0]).toBeLessThanOrEqual(ends[1]);
        await page.locator('#campus-side').evaluate((side) => side.scrollTo(0, side.scrollHeight));
        await expect(more).toBeHidden();
    }
});

test('el chat tiene su carril: el botón no queda encima del contenido en el escritorio', async ({ page }) => {
    for (const width of [1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await openDemo(page, '#home');
        const [button, box] = await Promise.all([page.locator('.chat-launcher').boundingBox(), page.locator('.campus-hello').boundingBox()]);
        expect(box.x + box.width).toBeLessThanOrEqual(button.x);
    }
    await expect(page.locator('.chat-launcher')).toHaveAccessibleName(/Chat con el equipo/);
});

test.describe('buscador', () => {
    test('encuentra secciones por otras palabras, el catálogo y los pedidos', async ({ page }) => {
        await openDemo(page, '#home');
        const results = page.locator('#campus-results');
        for (const [word, href] of [['recibo', '#billing'], ['contraseña', '#profile'], ['invoice', '#billing'], ['biodiversidad', '#catalog/biodiversidad']]) {
            await page.fill('#campus-q', word);
            await expect(results.locator(`a[href="${href}"]`).first()).toBeVisible();
        }
        await page.fill('#campus-q', 'zzzz');
        await expect(results).toContainText('No encontramos nada');
        await page.fill('#campus-q', '<b>x</b>');
        await expect(results.locator('b')).toHaveCount(0);
        await page.fill('#campus-q', 'campo');
        expect(await results.locator('li').count()).toBeLessThanOrEqual(8);
    });

    test('se usa con el teclado y puede seguir en el catálogo', async ({ page }) => {
        await openDemo(page, '#home');
        await page.keyboard.press('/');
        await expect(page.locator('#campus-q')).toBeFocused();
        await page.keyboard.type('certificados');
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('#campus-results a').first()).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(page.locator('#campus-q')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#certificates$/);
        await expect(page.locator('#campus-q')).toHaveValue('');
        await page.fill('#campus-q', 'paisaje');
        await page.keyboard.press('Escape');
        await expect(page.locator('#campus-results')).toBeHidden();
        await page.fill('#campus-q', 'paisaje');
        await page.getByRole('button', { name: 'Buscar «paisaje» en el catálogo' }).click();
        await expect(page).toHaveURL(/#catalog$/);
        await expect(page.locator('.cat-card')).toHaveCount(1);
    });

    test('en el aula se abre encima de la clase, y al cerrar vuelve a su lugar', async ({ page }) => {
        await openDemo(page, '#course/campo/1');
        await page.getByRole('button', { name: 'Buscar en el campus' }).click();
        const dialog = page.locator('#campus-search-dialog');
        await expect(dialog).toBeVisible();
        await expect(page.locator('#campus-q')).toBeFocused();
        await page.keyboard.type('recibo');
        await expect(dialog.locator('a[href="#billing"]')).toBeVisible();
        await page.keyboard.press('Escape'); // borra
        await expect(dialog).toBeVisible();
        await page.keyboard.press('Escape'); // cierra
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL(/#course\/campo\/1$/);
        await expect(page.locator('.campus-top #campus-search')).toHaveCount(1);
        await page.keyboard.press('/');
        await page.keyboard.type('recibo');
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#billing$/);
        await expect(page.locator('#campus-q')).toBeVisible();
    });
});

test('la meta con fecha dice si se llega, se guarda en el plan y sale en el calendario y en «Tu semana»', async ({ page }) => {
    await openDemo(page, '#calendar', progress('campo:0'));
    const form = page.locator('#plan-form');
    for (const day of await form.locator('.interest-chip').all()) await day.click();
    await form.locator('[name="until"]').fill(inDays(20));
    await expect(form).toContainText('Llegas a tu meta');
    await form.getByRole('button', { name: /Guardar plan/ }).click();
    expect((await prefs(page))['plan:campo'].until).toBe(inDays(20));
    await expect(page.locator('#campus-main')).toContainText('Tu meta');
    const saved = page.waitForEvent('download');
    await page.locator('[data-ics="meta-campo"]').first().click();
    const file = await (await saved).createReadStream();
    let text = '';
    for await (const part of file) text += part;
    expect(text).toContain(inDays(20).replaceAll('-', ''));
    await page.goto('/campus.html#home');
    await expect(page.locator('.week-target')).toContainText('Falta 1 clase');
});

test('lo que se apaga en «Qué salta en pantalla» no salta, pero queda en la bandeja', async ({ page }) => {
    await openDemo(page, '#notifications');
    await page.getByRole('button', { name: 'Qué salta en pantalla' }).click();
    const dialog = page.getByRole('dialog', { name: 'Qué salta en pantalla' });
    await expect(dialog).toContainText('Pagos, contraseña, sesiones y errores siempre se muestran.');
    await dialog.getByLabel(/Créditos y logros/).uncheck();
    await expect(dialog.getByRole('status')).toHaveText('Guardado.');
    expect((await prefs(page))['avisos:creditos']).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Qué salta en pantalla' })).toBeFocused();
    await page.evaluate(() => { localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])); });
    await page.reload();
    await expect(page.locator('.inbox-list')).toContainText('créditos');
    await page.waitForTimeout(900);
    await expect(page.locator('[data-tone="credits"], .toast.is-credits')).toHaveCount(0);
});

test('sin pagos no hay tabla vacía, y los favoritos vacíos llevan al catálogo del campus', async ({ page }) => {
    await openCampus(page, '#billing', { enrollments: [], purchases: [] });
    await expect(page.locator('.pay-table')).toHaveCount(0);
    await expect(page.locator('.has-plate')).toContainText('no tienes pagos');
    await page.goto('/campus.html#favorites');
    await expect(page.locator('.has-plate .btn')).toHaveAttribute('href', '#catalog');
});

test('en el catálogo se guarda y se marca con corazón sin abrir la ficha', async ({ page }) => {
    await openDemo(page, '#catalog');
    const card = page.locator('.cat-card', { hasText: 'Observación de biodiversidad' });
    await card.locator('[data-save]').click();
    await expect(card.locator('[data-save]')).toHaveAttribute('aria-pressed', 'true');
    await card.locator('.fav-btn').click();
    await expect(card.locator('.fav-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/#catalog$/);
});

test('créditos ganados: en la computadora el aviso sale en la franja de arriba y no tapa el contenido', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const view of ['#home', '#calendar']) {
        await openDemo(page, view, { 'solara-demo-progress': JSON.stringify(['campo:0']) });
        const toast = page.locator('.campus-toasts [data-tone="credits"]');
        await expect(toast).toBeVisible();
        const [notice, main, search] = await Promise.all([toast, page.locator('#view-title'), page.locator('.campus-top .campus-search')].map((node) => node.boundingBox()));
        expect(notice.y + notice.height, view).toBeLessThanOrEqual(main.y);
        expect(notice.x + notice.width, view).toBeLessThanOrEqual(search.x);
        await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
        await page.goto('about:blank');
    }
});

test('tu nombre abre el menú de la cuenta: se usa con el teclado, lleva a cada sección y cierra la sesión', async ({ page }) => {
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await openDemo(page, '#home');
        const name = page.locator('#campus-user .campus-user-link');
        const menu = page.locator('#campus-account-menu');
        await expect(menu).toBeHidden();
        await name.click();
        await expect(menu).toBeVisible();
        await expect(name).toHaveAttribute('aria-expanded', 'true');
        await expect(menu.locator('a, button')).toHaveText(['Mi perfil', 'Mis cursos', /^Notificaciones/, 'Mis créditos', 'Pagos y facturación', 'Página principal', 'Cerrar sesión']);
        const place = await menu.boundingBox();
        expect(place.x).toBeGreaterThanOrEqual(0);
        expect(place.x + place.width).toBeLessThanOrEqual(width);
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('link', { name: 'Mis cursos' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(name).toBeFocused();
        await name.click();
        await page.locator('#campus-main').click({ position: { x: 4, y: 4 } });
        await expect(menu).toBeHidden();
        await name.click();
        await menu.getByRole('link', { name: 'Pagos y facturación' }).click();
        await expect(page).toHaveURL(/#billing$/);
        await expect(menu).toBeHidden();
    }
    await page.locator('#campus-user .campus-user-link').click();
    await page.locator('#campus-account-menu').getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/login\.html/);
});
