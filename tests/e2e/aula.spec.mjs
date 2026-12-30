// Aula del campus (campus.html#course/…) y página de la clase (lesson.html): video, avance, notas, certificado y
// cursos cuyas clases todavía no abren. Primero en la demostración y después con servidor.
import { readFileSync } from 'node:fs';
import { mergeState } from '../../server/src/lib/stateMerge.js';
import { test, expect } from '@playwright/test';
import * as site from '../../site/js/data.js';
import { answerAsk } from './ask.mjs';
import { passExam } from './examen.mjs';

const source = (path) => readFileSync(new URL(`../../site/${path}`, import.meta.url), 'utf8');

// Entra con la cuenta de demostración y deja listos los datos del navegador.
const demo = (page, items = {}) => page.addInitScript((items) => {
    if (sessionStorage.getItem('prueba')) return;
    sessionStorage.setItem('prueba', '1');
    localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' }));
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
}, items);
const bought = (...courses) => ({ 'solara-demo-orders': courses.map((course, index) => ({ order: `DEMO-000${index + 2}`, course, date: '2026-12-01', amount: 29, method: 'PayPal', status: 'paid', demo: true })) });
const stored = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);

// Video del aula: `same` dice si sigue siendo el mismo elemento, es decir, que la vista no se volvió a dibujar.
const ready = (page) => page.waitForFunction(() => document.querySelector('#ws-player')?.readyState >= 1);
async function play(page, { from = 0 } = {}) {
    await ready(page);
    await page.locator('#ws-player').evaluate((video, from) => {
        video.muted = true;
        video.dataset.same = 'yes';
        video.currentTime = from;
        return video.play();
    }, from);
}
const playing = (page) => page.locator('#ws-player').evaluate((video) => ({ same: video.dataset.same === 'yes', playing: !video.paused }));
const focused = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('href') || document.activeElement?.tagName);

test.describe('aula en la demostración', () => {
    test('completar la clase pone todo al día sin cortar el video', { tag: '@esencial' }, async ({ page, context }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await demo(page);
        await page.goto('/campus.html#course/campo/1');
        await play(page);
        await page.locator('#tab-ws-notas').click();
        await page.locator('#ws-complete').click();
        await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#ws-complete')).toHaveText('Clase completada');
        await expect(page.locator('#ws-complete')).toBeFocused();
        await expect(page.locator('#aula-progress-text')).toHaveText('1 de 2 clases · 50%');
        await expect(page.locator('#outline-progress')).toHaveText('1 de 2 clases completadas');
        await expect(page.locator('.ws-lessons a').first()).toHaveAttribute('data-done', 'true');
        await expect(page.locator('.ws-cert')).toContainText('1 clase más');
        await expect(page.locator('.campus-toast', { hasText: 'Clase completada' })).toBeVisible();
        // El mismo video sigue corriendo y la pestaña elegida no cambia.
        await expect(page.locator('#ws-notas')).toBeVisible();
        expect(await playing(page)).toEqual({ same: true, playing: true });
        // Con el teclado se desmarca igual.
        await page.keyboard.press('m');
        await expect(page.locator('#ws-complete')).toHaveText('Marcar como completada');
        expect(await playing(page)).toEqual({ same: true, playing: true });
        // Lo que se completa en otra pestaña también se ve, y el foco se queda donde estaba.
        await page.locator('#outline-tab-lessons').click();
        await page.locator('.ws-lessons a').nth(1).focus();
        const other = await context.newPage();
        await other.goto('/privacy.html');
        await other.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])));
        await expect(page.locator('#aula-progress-text')).toHaveText('2 de 2 clases · 100%');
        // Con las clases hechas y el examen sin aprobar, no se dice que el certificado esté listo.
        await expect(page.locator('.ws-cert')).toContainText('falta un examen');
        await expect(page.locator('.ws-cert').getByRole('link', { name: 'Ir al examen' })).toHaveAttribute('href', /^#assignments\//);
        expect(await focused(page)).toBe('#course/campo/2');
        await passExam(other);
        await expect(page.locator('.ws-cert button[data-certificate="campo"]')).toBeVisible();
        expect((await playing(page)).same).toBe(true);
        // Salir con el video en marcha no deja errores.
        await page.locator('.aula-back').click();
        await expect(page.locator('#campus-side')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('con las clases hechas y el examen pendiente, el botón de la última clase lleva al examen y no a un certificado que no existe', async ({ page }) => {
        await demo(page);
        await page.goto('/privacy.html');
        await page.evaluate(() => localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])));
        await page.goto('/campus.html#course/campo/2');
        const next = page.locator('.ws-actions .is-next');
        await expect(next).toHaveText('Ir al examen');
        await expect(next).toHaveAttribute('href', /^#assignments\//);
        await passExam(page);
        await page.reload();
        await expect(next).toHaveText('Ver mi certificado');
        await expect(next).toHaveAttribute('href', '#certificates');
    });

    test('al terminar, el foco pasa a la siguiente clase y esta empieza sola', async ({ page }) => {
        await demo(page, { 'solara-demo-prefs': { autoplay: true } });
        await page.goto('/campus.html#course/campo/1');
        await play(page, { from: 11.5 });
        await expect(page.locator('#ws-ended')).toContainText('Clase completada');
        await expect(page.locator('#ws-ended a')).toBeFocused();
        await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
        await expect(page).toHaveURL(/#course\/campo\/2$/, { timeout: 8000 });
        await expect(page.locator('#view-title')).toBeFocused();
        await expect(page.locator('#ws-play-label')).toHaveText('Pausar');
    });

    test('dos pestañas a la vez: la libreta junta lo de las dos y lo que se escribe no pierde el foco', async ({ page, context }) => {
        await demo(page);
        await page.goto('/campus.html#course/campo/1');
        await page.locator('#tab-ws-notas').click();
        await page.locator('#ws-note').click();
        await page.keyboard.type('En el aula');
        await expect.poll(() => stored(page, 'solara-demo-notes')).toEqual({ campo: 'En el aula' });
        const other = await context.newPage();
        await answerAsk(other); // salir del perfil con cambios pregunta
        await other.goto('/campus.html#notes');
        const card = other.locator('#note-campo');
        await expect(card).toHaveValue('En el aula');
        await card.click();
        await other.keyboard.press('Control+End');
        await other.keyboard.type(' y en mis notas');
        // La primera pestaña tenía el cursor en la libreta: se pone al día igual, y seguir escribiendo no borra lo otro.
        await expect(page.locator('#ws-note')).toHaveValue('En el aula y en mis notas');
        await page.keyboard.type('!');
        await expect.poll(() => stored(page, 'solara-demo-notes')).toEqual({ campo: 'En el aula! y en mis notas' });
        // Un avance en la otra pestaña no vuelve a dibujar lo que se está escribiendo aquí.
        for (const [hash, field] of [['#notes', '#note-campo'], ['#profile', '#profile-role'], ['#catalog', '#cat-q'], ['#certificates', '#verify-code']]) {
            await other.goto(`/campus.html${hash}`);
            await other.locator(field).click();
            await other.keyboard.type('aves');
            await page.locator('#ws-complete').click();
            await expect(other.locator('#campus-side')).toContainText(/%/);
            await other.waitForTimeout(150);
            await expect(other.locator(field), hash).toBeFocused();
        }
        await other.close({ runBeforeUnload: false });
    });

    test('la cuenta regresiva se cancela y no saca a nadie de lo que está escribiendo', async ({ page }) => {
        await demo(page, { 'solara-demo-prefs': { autoplay: true } });
        await page.goto('/campus.html#course/campo/1');
        await play(page, { from: 11.5 });
        await page.locator('#ws-cancel').click();
        await expect(page.locator('#ws-countdown')).toHaveCount(0);
        await expect(page.locator('#ws-ended a')).toBeFocused();
        // Otra vez, ahora escribiendo en la libreta: ni pierde el foco ni cambia de clase.
        await page.locator('#tab-ws-notas').click();
        await play(page, { from: 11.5 });
        await expect(page.locator('#ws-ended')).toBeHidden();
        await page.locator('#ws-note').fill('Tres especies');
        await expect(page.locator('#ws-countdown')).toBeVisible();
        await expect(page.locator('#ws-note')).toBeFocused();
        await expect(page.locator('#ws-countdown')).toHaveCount(0, { timeout: 8000 });
        await expect(page).toHaveURL(/#course\/campo\/1$/);
        await expect(page.locator('#ws-note')).toBeFocused();
    });

    test('la barra del video y los atajos sirven con el teclado', async ({ page }) => {
        await demo(page);
        await page.goto('/campus.html#course/campo/1');
        await ready(page);
        const seek = page.locator('#ws-seek');
        expect((await seek.boundingBox()).height).toBeGreaterThanOrEqual(24);
        await seek.focus();
        await expect(seek).toHaveAttribute('aria-valuetext', '0:00 de 0:12');
        await page.keyboard.press('ArrowRight');
        await expect(seek).toHaveAttribute('aria-valuetext', '0:05 de 0:12');
        await page.keyboard.press('ArrowUp');
        await expect(seek).toHaveAttribute('aria-valuetext', '0:10 de 0:12');
        await page.keyboard.press('ArrowLeft');
        await expect(page.locator('#ws-time')).toHaveText('0:05');
        await page.keyboard.press('Home');
        await expect(page.locator('#ws-time')).toHaveText('0:00');
        // Con el foco en la barra, los demás atajos también responden.
        await page.locator('#ws-player').evaluate((video) => { video.muted = true; });
        await page.keyboard.press('k');
        await expect(page.locator('#ws-play-label')).toHaveText('Pausar');
        await page.keyboard.press('k');
        await expect(page.locator('#ws-play-label')).toHaveText('Reproducir');
        // El temario no dice «Reproduciendo» de un video en pausa.
        await expect(page.locator('.ws-lessons a[aria-current="step"]')).toContainText('Clase actual');
        // «/» abre el buscador del campus encima de la clase, sin salir de ella.
        await page.keyboard.press('/');
        await expect(page.locator('#campus-search-dialog')).toBeVisible();
        await expect(page).toHaveURL(/#course\/campo\/1$/);
        await expect(page.locator('#campus-q')).toBeFocused();
        await expect(page.locator('#campus-q')).toHaveValue('');
    });

    test('un curso reservado dice qué día abre, también en el celular', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await demo(page, bought('biodiversidad', 'sendero'));
        await page.goto('/campus.html#course/biodiversidad/1');
        await expect(page.locator('.aula-closed-box strong')).toHaveText('Abre el 30 de enero de 2027');
        await expect(page.locator('.aula-closed-box p')).toContainText('Ya lo tienes en tu cuenta');
        await expect(page.locator('#ws-player')).toHaveCount(0);
        await expect(page.locator('#ws-complete')).toHaveCount(0);
        // La tarjeta de la clase, el temario y la libreta siguen ahí.
        await expect(page.locator('#view-title')).toHaveText('Mirar a distintas escalas');
        await expect(page.locator('.ws-lessons a')).toHaveCount(2);
        await page.locator('#tab-ws-notas').click();
        await page.locator('#ws-note').fill('Llevar binoculares');
        await expect(page.locator('[data-note-status="biodiversidad"]')).toHaveText('Nota guardada en este navegador.');
        // En el celular las notas suben desde abajo: Escape las cierra.
        await page.keyboard.press('Escape');
        await expect(page.locator('#ws-note')).toBeHidden();
        // Los atajos del video no hacen nada; los demás sí.
        await page.locator('#view-title').click();
        await page.keyboard.press('m');
        await page.keyboard.press('k');
        await page.keyboard.press('n');
        await expect(page).toHaveURL(/#course\/biodiversidad\/2$/);
        expect(await stored(page, 'solara-demo-progress')).toBeNull();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        // En pantallas grandes la fecha también va en la cabecera, en lugar de «Marcar como completada».
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(page.locator('.aula-opens')).toHaveText('Abre el 30 de enero de 2027');
        // Uno que volvió a Próximamente no promete un día: solo la fecha estimada.
        await page.goto('/campus.html#course/sendero/1');
        await expect(page.locator('.aula-closed-box strong')).toHaveText('Próximamente');
        await expect(page.locator('.aula-closed-box p')).toContainText('Tu matrícula se conserva');
    });

    test('la nota no se pierde al salir enseguida', async ({ page }) => {
        await demo(page);
        await page.goto('/campus.html#course/campo/1');
        await page.locator('#tab-ws-notas').click();
        await expect(page.locator('[data-note-status="campo"]')).toHaveText('Se guardan mientras escribes, solo en este navegador.');
        // Escribir y cambiar de sección en el mismo instante.
        await page.evaluate(() => {
            const area = document.querySelector('#ws-note');
            area.value = 'Hojas caídas';
            area.dispatchEvent(new Event('input', { bubbles: true }));
            location.hash = '#notes';
        });
        await expect(page.locator('#note-campo')).toHaveValue('Hojas caídas');
        // Escribir y cerrar la sesión.
        await page.locator('#note-campo').fill('Hojas caídas y musgo');
        await page.locator('#campus-logout').click();
        await expect(page).toHaveURL(/login\.html/);
        expect(await stored(page, 'solara-demo-notes')).toEqual({ campo: 'Hojas caídas y musgo' });
    });

    test('los títulos del aula van en orden', async ({ page }) => {
        await demo(page);
        await page.goto('/campus.html#course/campo/1');
        await expect(page.locator('#view-title')).toBeVisible();
        const levels = await page.$$eval('#campus-main :is(h1, h2, h3, h4)', (titles) => titles.filter((title) => title.checkVisibility()).map((title) => Number(title.tagName[1])));
        expect(levels[0]).toBe(1);
        for (const [index, level] of levels.entries()) expect(level - (levels[index - 1] ?? 0), `títulos ${levels}`).toBeLessThanOrEqual(1);
    });

    test('la página de una clase de Early Bird ofrece reservar y dice cuándo abre', async ({ page }) => {
        await demo(page);
        await page.goto('/lesson.html?course=biodiversidad&lesson=1');
        await expect(page.locator('.pl-lock')).toContainText('Las clases abren el 30 de enero de 2027.');
        await expect(page.locator('#unlock-pay')).toHaveText('Reservar · $29 USD');
        await expect(page.locator('#outline-meta')).toHaveText('0 de 2 clases completadas');
        // Un enlace equivocado se explica en el idioma de la página.
        await page.goto('/lesson.html?course=no-existe');
        await expect(page.locator('#missing h1')).toHaveText('Clase no encontrada');
        await expect(page.locator('#missing a')).toHaveText('Ir a mis cursos');
    });
});

test.describe('aula en inglés', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    test('la fecha de apertura y el temario se leen en inglés', async ({ page }) => {
        await demo(page, bought('biodiversidad'));
        await page.goto('/campus.html#course/biodiversidad/1');
        await expect(page.locator('.aula-closed-box strong')).toHaveText('Opens on January 30, 2027');
        await expect(page.locator('#aula-progress-text')).toHaveText('0 of 2 lessons · 0%');
        await expect(page.locator('.ws-lessons a[aria-current="step"]')).toContainText('Current lesson');
    });
});

// ── Con servidor ───────────────────────────────────────────────────────────────────────────
// Sin levantar el Worker: las páginas se marcan como «production» (como hace PageController) y las direcciones
// de /api se responden aquí con datos inventados para la prueba. Nada sale de esta computadora.
const student = { id: 'cuenta-1', email: 'ana@example.com', name: 'Ana Solís', role: 'student', country: 'CR', createdAt: '2026-11-02T12:00:00.000Z', missing: [], hasPassword: true, emailVerified: true };
const certificate = { folio: 'SFS-7K3Q-X9M2', course: 'campo', name: 'Ana Solís', titleEs: 'Fundamentos de trabajo de campo', titleEn: 'Fieldwork fundamentals', lessons: 2, issuedAt: '2026-12-01T12:00:00.000Z', revoked: false, revokedAt: null };
const progress = (...entries) => ({ 'solara-demo-progress': JSON.stringify(entries) });
const catalogue = (id, changes) => site.courses.map((course) => (course.id === id ? { ...course, ...changes } : course));

// Devuelve el servidor: se puede cambiar durante la prueba, y en `calls` queda lo que pidió la página.
async function withServer(page, options = {}) {
    const server = { user: student, courses: site.courses, owned: ['campo'], unavailable: [], state: {}, certificates: [], accountStatus: 200, calls: [], ...options };
    for (const file of ['campus.html', 'lesson.html']) {
        await page.route(`**/${file}*`, (route) => route.fulfill({ body: source(file).replace('<head>', '<head><meta name="solara-env" content="production">'), contentType: 'text/html; charset=utf-8' }));
    }
    await page.route('**/api/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        server.calls.push(`${request.method()} ${path}`);
        if (path === '/api/site-data') {
            return route.fulfill({ json: {
                courses: server.courses, englishCourses: site.englishCourses, schools: site.schools, paths: site.paths, rewards: site.rewardRules, passwordRecovery: true, quickSignIn: [],
                settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: '' }, payments: { paypal: { enabled: false, clientId: null, currency: 'USD', env: 'sandbox' }, demo: false }
            } });
        }
        if (path === '/api/me') {
            if (server.accountStatus !== 200) return route.fulfill({ status: server.accountStatus, json: { error: { code: 'error', message: 'Error' } } });
            return route.fulfill({ json: {
                user: server.user, state: server.state, unavailable: server.unavailable, archivedCourses: { courses: [], englishCourses: {} }, rewards: { balance: 0, history: [], reviewed: [], earned: {} },
                enrollments: server.owned.map((course) => ({ course, source: 'purchase', order: 'SOL-0001', grantedAt: '2026-11-04T12:00:00.000Z' })),
                purchases: server.owned.map((course) => ({ order: 'SOL-0001', course, date: '2026-11-04', paidAt: server.paidAt, amount: 39, provider: 'paypal', method: 'PayPal', status: 'paid', demo: false }))
            } });
        }
        if (path.startsWith('/api/me/state/')) {
            const { status, error } = server.saving ?? {};
            if (error === 'offline') return route.abort('internetdisconnected');
            if (status) return route.fulfill({ status, json: { error } });
            // Une lo de los dos dispositivos con la regla del servidor de verdad.
            const key = decodeURIComponent(path.split('/').pop());
            const { value, base } = request.postDataJSON();
            server.state[key] = mergeState(key, { base, mine: value, theirs: server.state[key] ?? null });
            return route.fulfill({ json: { ok: true, value: server.state[key] } });
        }
        if (path === '/api/me/certificates' && !server.user) return route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'Inicia sesión para continuar.' } } });
        if (path === '/api/me/certificates') return route.fulfill({ json: { certificates: typeof server.certificates === 'function' ? server.certificates(server) : server.certificates } });
        return route.fulfill({ json: path === '/api/posts' ? { posts: [] } : { ok: true } });
    });
    return server;
}
// Lo que se guardó desde otro dispositivo llega cuando la página vuelve a pedir la cuenta.
async function fromElsewhere(page, server, items) {
    for (const [key, value] of Object.entries(items)) server.state[key] = JSON.stringify(value);
    await page.evaluate(() => import('/js/backend.js').then(({ refreshAccount }) => refreshAccount()));
}

test.describe('aula con servidor', () => {
    test('«Ver certificado» espera a que se emita y lo abre', { tag: '@esencial' }, async ({ page }) => {
        // El servidor lo emite cuando ya recibió la última clase.
        let ready = true;
        const server = await withServer(page, { state: progress('campo:0'), certificates: ({ state }) => (ready && state['solara-demo-progress']?.includes('campo:1') ? [certificate] : []) });
        await page.goto('/campus.html#course/campo/2');
        await expect(page.locator('.ws-cert')).toContainText('1 clase más');
        ready = false;
        await page.locator('#ws-complete').click();
        // La ventana del curso terminado no promete un certificado que todavía no llega.
        await expect(page.locator('#finish-dialog')).toContainText('Estamos preparando tu certificado');
        await page.keyboard.press('Escape');
        await page.locator('.ws-cert button').click();
        await expect(page.locator('.campus-toast', { hasText: 'Estamos emitiendo tu certificado' })).toBeVisible({ timeout: 8000 });
        await expect(page.locator('#certificate-dialog')).toBeHidden();
        ready = true;
        await page.locator('.ws-cert button').click();
        await expect(page.locator('#certificate-dialog')).toBeVisible({ timeout: 8000 });
        await expect(page.locator('.certificate-folio')).toContainText('SFS-7K3Q-X9M2');
        expect(server.calls.indexOf('PUT /api/me/state/solara-demo-progress')).toBeLessThan(server.calls.lastIndexOf('GET /api/me/certificates'));
    });

    test('al completar la última clase, «Siguiente» pasa a «Ver mi certificado» sin recargar ni perder el foco', async ({ page }) => {
        const server = await withServer(page, { state: progress('campo:0') });
        await page.goto('/campus.html#course/campo/2');
        const actions = page.locator('.ws-actions');
        const next = actions.locator('.is-next');
        await expect(next).toHaveText('Siguiente');
        await expect(next).toHaveAttribute('aria-disabled', 'true');
        await page.locator('#ws-complete').press('Enter');
        await expect(next).toHaveText('Ver mi certificado');
        await expect(next).toHaveAttribute('href', '#certificates');
        await expect(next).not.toHaveAttribute('aria-disabled');
        // Al cerrar la ventana del curso terminado, el foco vuelve al botón.
        await expect(page.locator('#finish-dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#ws-complete')).toBeFocused();
        await page.locator('#ws-complete').press('Enter');
        await expect(next).toHaveText('Siguiente');
        await expect(next).toHaveAttribute('aria-disabled', 'true');
        // Si se completa desde otro dispositivo, «Anterior» conserva el foco (el temario tiene un enlace a la misma clase).
        await expect.poll(() => server.state['solara-demo-progress']).toBe('["campo:0"]');
        const previous = actions.locator('[data-step="prev"]');
        await previous.focus();
        await fromElsewhere(page, server, { 'solara-demo-progress': ['campo:0', 'campo:1'] });
        await expect(next).toHaveText('Ver mi certificado');
        await expect(previous).toBeFocused();
        await actions.locator('.aula-ask').click();
        await expect(page.locator('#chat-panel')).toBeVisible();
        await page.keyboard.press('Escape');
        await next.click();
        await expect(page.locator('#view-title')).toHaveText('Certificados');
    });

    test('un certificado anulado no se ofrece como disponible', async ({ page }) => {
        await withServer(page, { state: progress('campo:0', 'campo:1'), certificates: [{ ...certificate, revoked: true, revokedAt: '2026-12-10T12:00:00.000Z' }] });
        await page.goto('/campus.html#course/campo/1');
        await expect(page.locator('.ws-cert')).toContainText('Certificado anulado');
        await expect(page.locator('.ws-cert button')).toHaveCount(0);
        await expect(page.locator('.ws-cert')).not.toContainText('disponible');
    });

    test('lo que cambia en otro dispositivo aparece sin cortar el video ni pisar la nota que se escribe', { tag: '@esencial' }, async ({ page }) => {
        const server = await withServer(page);
        await page.goto('/campus.html#course/campo/1');
        await play(page);
        const note = page.locator('#ws-note');
        const status = page.locator('[data-note-status="campo"]');
        const mark = { id: 'm1', course: 'campo', lesson: 0, time: 4, text: 'Nubes bajas', at: Date.now() };
        await page.locator('#tab-ws-notas').click();
        await expect(status).toHaveText('Se guarda en tu cuenta mientras escribes.');
        await fromElsewhere(page, server, { 'solara-demo-progress': ['campo:0'], 'solara-demo-notes': { campo: 'Desde el teléfono' }, 'solara-demo-marks': [mark] });
        await expect(page.locator('#aula-progress-text')).toHaveText('1 de 2 clases · 50%');
        await expect(page.locator('#ws-complete')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#mark-list .mark-item')).toHaveCount(1);
        await expect(page.locator('#mark-empty')).toBeHidden();
        await expect(page.locator('#tab-ws-notas .tab-count')).toHaveText('1');
        await expect(note).toHaveValue('Desde el teléfono');
        expect(await playing(page)).toEqual({ same: true, playing: true });
        // Mientras escribe, lo que llega de otro lado se agrega al final: ni borra lo suyo ni le mueve el cursor.
        await note.fill('Desde la computadora');
        await fromElsewhere(page, server, { 'solara-demo-notes': { campo: 'Otra vez el teléfono' } });
        await expect(note).toHaveValue('Desde la computadora\nOtra vez el teléfono');
        await expect(note).toBeFocused();
        await expect(status).toHaveText('Guardada en tu cuenta.');
        // Sigue escribiendo donde estaba, y lo del teléfono no se borra.
        await page.keyboard.type(' y más');
        const both = 'Desde la computadora y más\nOtra vez el teléfono';
        await expect(note).toHaveValue(both);
        await expect.poll(() => JSON.parse(server.state['solara-demo-notes'])).toEqual({ campo: both });
        // Lo que se borra a propósito sí se borra.
        await note.fill('Solo esto');
        await expect.poll(() => JSON.parse(server.state['solara-demo-notes'])).toEqual({ campo: 'Solo esto' });
        expect((await playing(page)).same).toBe(true);
    });

    test('la sesión venció y se volvió a entrar en otra pestaña: el aviso se quita solo', async ({ page }) => {
        const server = await withServer(page);
        await page.goto('/campus.html#home');
        const notice = page.locator('#campus-sync');
        await expect(page.locator('#view-title')).toBeVisible();
        const visitor = server.user;
        server.user = null;
        await fromElsewhere(page, server, {});
        await expect(notice).toContainText('Tu sesión venció');
        server.user = visitor;
        await fromElsewhere(page, server, {});
        await expect(notice).toHaveText('Cambios guardados en tu cuenta.');
        await expect(notice).toBeEmpty({ timeout: 6000 });
    });

    test('Certificados con la sesión vencida: lo dice, lleva a entrar y se arregla solo al volver', async ({ page }) => {
        const server = await withServer(page, { state: progress('campo:0', 'campo:1'), certificates: [certificate] });
        await page.goto('/campus.html#profile');
        await expect(page.locator('#view-title')).toBeVisible();
        const visitor = server.user;
        server.user = null;
        await page.evaluate(() => { location.hash = '#certificates'; });
        const waiting = page.locator('.cert-wait');
        await expect(waiting).toContainText('Tu sesión venció. Entra de nuevo para ver tu certificado.', { timeout: 15_000 });
        await expect(waiting.locator('a')).toHaveAttribute('href', /login\.html\?next=.*certificates/);
        await expect(page.locator('#campus-sync')).toContainText('Tu sesión venció');
        server.user = visitor;
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect(page.locator('button[data-certificate="campo"]')).toBeVisible();
        await expect(waiting).toHaveCount(0);
    });

    test('pagó en otra pestaña: esta se pone al día sin esperar ni recargar', async ({ page }) => {
        const server = await withServer(page, { owned: [] });
        await page.goto('/campus.html#catalog/campo');
        await expect(page.locator('[data-enroll="campo"]').first()).toBeVisible();
        await page.evaluate(() => { window.same = true; });
        const other = await page.context().newPage();
        const there = await withServer(other, { owned: [] });
        await other.goto('/campus.html#home');
        await expect(other.locator('#view-title')).toBeVisible();
        server.owned = ['campo'];
        there.owned = ['campo'];
        await fromElsewhere(other, there, {});
        await expect(page.locator('[data-enroll="campo"]')).toHaveCount(0);
        expect(await page.evaluate(() => window.same)).toBe(true);
        await other.close();
    });

    test('el estado de la nota dice dónde quedó de verdad', async ({ page }) => {
        const server = await withServer(page);
        await page.goto('/campus.html#course/campo/1');
        const note = page.locator('#ws-note');
        const status = page.locator('[data-note-status="campo"]');
        await page.locator('#tab-ws-notas').click();
        // Sin conexión, y al volver se envía sola.
        server.saving = { error: 'offline' };
        await note.fill('Tres garzas');
        await expect(status).toHaveText('Sin conexión: guardada en este navegador; se enviará al volver.');
        server.saving = null;
        await page.evaluate(() => dispatchEvent(new Event('online')));
        await expect(status).toHaveText('Guardada en tu cuenta.');
        expect(server.state['solara-demo-notes']).toContain('Tres garzas');
        // El servidor no la acepta: dice el motivo, y no «enviando…». Al corregirla se vuelve a enviar.
        server.saving = { status: 413, error: { code: 'too_large', message: 'La nota es <demasiado> larga.' } };
        await note.fill('Una nota larguísima');
        await expect(status).toHaveText('La nota es <demasiado> larga. La nota sigue guardada en este navegador.');
        server.saving = null;
        await note.fill('Una nota corta');
        await expect(status).toHaveText('Guardada en tu cuenta.');
        // Lo que no se acepta es otra cosa: de la nota no se dice nada falso.
        server.saving = { status: 400, error: { code: 'invalid', message: 'No se guardó.' } };
        const refused = page.waitForResponse((response) => response.url().includes('/api/me/state/') && response.status() === 400);
        await page.locator('#ws-complete').click();
        await refused;
        await expect(status).toHaveText('Guardada en tu cuenta.');
        // La sesión venció: queda aquí y ofrece volver a entrar a esta misma clase.
        server.saving = { status: 401, error: { code: 'login', message: 'Inicia sesión.' } };
        await note.fill('Cuatro garzas');
        await expect(status).toContainText('Tu sesión venció: la nota quedó guardada en este navegador.');
        await expect(status.locator('a')).toHaveAttribute('href', './login.html?next=.%2Fcampus.html%23course%2Fcampo%2F1');
    });

    test('la nota sale hacia la cuenta antes de cerrar la sesión', async ({ page }) => {
        const server = await withServer(page);
        await page.goto('/campus.html#notes');
        await page.locator('#note-campo').fill('Musgo en el lado norte');
        await page.locator('#campus-logout').click();
        await expect(page).toHaveURL(/login\.html/);
        expect(server.state['solara-demo-notes']).toContain('Musgo en el lado norte');
        expect(server.calls.indexOf('PUT /api/me/state/solara-demo-notes')).toBeLessThan(server.calls.indexOf('POST /api/auth/logout'));
    });

    test('si un video no carga se dice por qué y, si sirve, se puede reintentar', { tag: '@esencial' }, async ({ page }) => {
        await withServer(page);
        let answer = { status: 404, code: 'no_video' };
        await page.route('**/media/campo-1.mp4', (route) => (answer ? route.fulfill({ status: answer.status, json: { error: { code: answer.code, message: 'Del servidor' } } }) : route.fallback()));
        const message = page.locator('#ws-ended');
        await page.goto('/campus.html#course/campo/1');
        await expect(message).toContainText('Esta clase todavía no tiene video.');
        await expect(page.locator('#ws-retry')).toHaveCount(0);
        answer = { status: 401, code: 'login' };
        await page.reload();
        await expect(message).toContainText('Tu sesión venció.');
        await expect(message.locator('a')).toHaveAttribute('href', './login.html?next=.%2Fcampus.html%23course%2Fcampo%2F1');
        answer = { status: 403, code: 'not_published' };
        await page.reload();
        await expect(message).toContainText('Esta clase todavía no está abierta.');
        answer = { status: 500, code: 'error' };
        await page.reload();
        await expect(message).toContainText('No se pudo cargar el video.');
        answer = null;
        await page.locator('#ws-retry').click();
        await ready(page);
        await expect(message).toBeHidden();
        await expect(page.locator('#ws-play')).toBeFocused();
    });

    test('un curso reservado no pide sus videos y muestra sus archivos sin enlace; el equipo sí lo ve', { tag: '@esencial' }, async ({ page }) => {
        const videos = [];
        page.on('request', (request) => { if (/biodiversidad-\d\.mp4/.test(request.url())) videos.push(request.url()); });
        const server = await withServer(page, { owned: ['campo', 'biodiversidad'], courses: catalogue('biodiversidad', { files: [[{ id: 'f1', name: 'guia-de-aves.pdf', size: 1887437 }], []], durations: [125, 60] }) });
        await page.goto('/campus.html#course/biodiversidad/1');
        await expect(page.locator('.aula-closed-box strong')).toHaveText('Abre el 30 de enero de 2027');
        await expect(page.locator('.aula-files')).toContainText('guia-de-aves.pdf');
        await expect(page.locator('.aula-files')).toContainText('1,8 MB');
        await expect(page.locator('.aula-files a')).toHaveCount(0);
        await expect(page.locator('#ws-duration')).toHaveText('2:05');
        await page.waitForLoadState('networkidle');
        expect(videos).toEqual([]);
        server.user = { ...student, role: 'editor' };
        await page.reload();
        await expect(page.locator('#ws-player')).toBeVisible();
        await expect(page.locator('#ws-complete')).toBeVisible();
        await expect(page.locator('.aula-files a')).toHaveAttribute('href', './api/lesson-files/f1');
    });

    test('un curso sin clases, con una sola o retirado se explica bien', async ({ page }) => {
        const server = await withServer(page, { courses: catalogue('campo', { lessons: [] }), unavailable: [{ id: 'aves', title: ['Aves del bosque', 'Forest birds'] }] });
        await page.goto('/campus.html#course/campo/1');
        await expect(page.locator('#view-title')).toHaveText('Fundamentos de trabajo de campo');
        await expect(page.locator('.campus-empty')).toContainText('Este curso todavía no tiene clases.');
        await expect(page.locator('.campus-empty a')).toHaveAttribute('href', '#courses');
        await page.goto('/campus.html#course/aves/1');
        await expect(page.locator('#view-title')).toHaveText('Aves del bosque');
        await expect(page.locator('.campus-empty')).toContainText('Sigue siendo tuyo');
        server.courses = catalogue('campo', { lessons: [site.courses[0].lessons[0]] });
        await page.goto('/campus.html#course/campo/1');
        await page.reload();
        await expect(page.locator('#aula-progress-text')).toHaveText('0 de 1 clase · 0%');
        await expect(page.locator('#outline-progress')).toHaveText('0 de 1 clase completada');
        await page.locator('#ws-complete').click();
        await expect(page.locator('#outline-progress')).toHaveText('1 de 1 clase completada');
        // En el resto del campus también va en singular.
        for (const view of ['inicio', 'cursos', 'progreso', 'notas']) {
            await page.goto(`/campus.html#${view}`);
            await expect(page.locator('#campus-main')).toHaveAttribute('data-view', view);
            await expect(page.locator('#campus-main')).not.toContainText(/\b1 clases/);
        }
        await page.goto('/campus.html#courses');
        await expect(page.locator('.campus-card-progress')).toContainText('1 de 1 clase');
    });
});

test.describe('página de la clase con servidor', () => {
    const [first, second] = site.courses[0].lessons;
    const files = [[{ id: 'f1', name: 'lista-de-campo.pdf', size: 20480 }], [], []];

    test('la clase de muestra trae su guía y sus archivos, y cuenta bien las que faltan', async ({ page }) => {
        const server = await withServer(page, { owned: [], courses: catalogue('campo', { lessons: [[...first, 'Dibuja el mapa\nAnota la hora'], second, second], previews: [true, false, false], files }) });
        // El sitio de prueba solo tiene dos videos de «campo».
        await page.route('**/media/campo-3.mp4', (route) => route.continue({ url: route.request().url().replace('campo-3', 'campo-1') }));
        const end = () => page.locator('#video').evaluate(async (video) => {
            if (!video.readyState) await new Promise((resolve) => { video.addEventListener('loadedmetadata', resolve, { once: true }); });
            video.muted = true;
            video.currentTime = video.duration - 0.3;
            return video.play();
        });
        await page.goto('/lesson.html?course=campo&lesson=1');
        await expect(page.locator('.pl-practice li')).toHaveText(['Dibuja el mapa', 'Anota la hora']);
        await expect(page.locator('.pl-files a')).toHaveAttribute('href', './api/lesson-files/f1');
        await expect(page.locator('.pl-files')).toContainText('20 KB');
        await end();
        await expect(page.locator('#ended')).toContainText('Terminaste la vista previa');
        await expect(page.locator('#ended')).toContainText('2 clases más te esperan');
        // Si la muestra es la última clase, tampoco se dice que terminó un curso que no tiene.
        server.courses = catalogue('campo', { lessons: [first, second, second], previews: [false, false, true] });
        await page.goto('/lesson.html?course=campo&lesson=3');
        await end();
        await expect(page.locator('#ended')).toContainText('2 clases más te esperan');
        await expect(page.locator('#ended a')).toHaveAttribute('href', './lesson.html?course=campo&lesson=1');
        // Clase bloqueada de un curso de una sola clase.
        server.courses = catalogue('campo', { lessons: [first], previews: [false] });
        await page.goto('/lesson.html?course=campo&lesson=1');
        await expect(page.locator('.pl-lock')).toContainText('Compra el curso para desbloquear su clase.');
        await expect(page.locator('#outline-meta')).toHaveText('1 de 1 clase completada');
    });

    test('si no se pudo consultar la cuenta no manda a iniciar sesión: ofrece reintentar', async ({ page }) => {
        const server = await withServer(page, { accountStatus: 500 });
        await page.goto('/lesson.html?course=campo&lesson=1');
        await expect(page.locator('#missing h1')).toHaveText('No pudimos cargar tu cuenta.');
        await expect(page).toHaveURL(/lesson\.html/);
        server.accountStatus = 200;
        await page.locator('#account-retry').click();
        await expect(page).toHaveURL(/campus\.html#course\/campo\/1$/);
    });

    test('la nota y el video dicen la verdad en la clase de muestra', async ({ page }) => {
        const server = await withServer(page, { owned: [], courses: catalogue('campo', { previews: [true, false] }) });
        let broken = true;
        await page.route('**/media/campo-1.mp4', (route) => (broken ? route.fulfill({ status: 500, json: { error: { code: 'error', message: 'Error' } } }) : route.fallback()));
        await page.goto('/lesson.html?course=campo&lesson=1');
        await expect(page.locator('#center')).toContainText('No se pudo cargar el video.');
        broken = false;
        await page.locator('#center [data-retry]').click();
        await expect(page.locator('#center')).toBeHidden();
        await page.locator('#tab-notes').click();
        await expect(page.locator('#note-status')).toHaveText('Se guarda en tu cuenta mientras escribes.');
        await page.locator('#course-note').fill('Preguntar por el horario');
        await expect.poll(() => server.state['solara-demo-notes']).toContain('Preguntar por el horario');
        await expect(page.locator('#note-status')).toHaveText('Guardada en tu cuenta.');
    });

    test('en un celular angosto los avisos de la clase se leen completos y sus botones se pueden tocar', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        const server = await withServer(page, { owned: [], courses: catalogue('campo', { previews: [true, false] }) });
        await page.route('**/media/campo-1.mp4', (route) => route.fulfill({ status: 500, json: { error: { code: 'error', message: 'Error' } } }));
        // Dentro del recuadro del video y sin nada encima.
        const reachable = (selector) => page.locator(selector).evaluate((element) => {
            const box = element.getBoundingClientRect();
            const stage = document.querySelector('.pl-stage').getBoundingClientRect();
            const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return box.top >= stage.top && box.bottom <= stage.bottom && element.contains(top);
        });
        const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        await page.goto('/lesson.html?course=campo&lesson=1');
        await expect(page.locator('[data-retry]')).toBeVisible();
        expect(await reachable('[data-retry]')).toBe(true);
        expect(await fits()).toBe(true);
        await expect(page.locator('#pl-course-title')).toHaveText('Fundamentos de trabajo de campo');
        await page.goto('/lesson.html?course=campo&lesson=2');
        await expect(page.locator('.pl-lock')).toBeVisible();
        expect(await reachable('.pl-lock > :first-child')).toBe(true);
        expect(await reachable('#unlock-pay')).toBe(true);
        expect(await fits()).toBe(true);
        expect(server.calls).toContain('GET /api/me');
    });
});

test.describe('fechas de la cuenta', () => {
    test.use({ timezoneId: 'America/Costa_Rica' });
    test('lo comprado de noche lleva el día de quien compró, no el de la hora UTC', async ({ page }) => {
        await withServer(page, { paidAt: '2026-12-23T03:30:00.000Z', user: { ...student, createdAt: '2026-12-23T03:20:00.000Z' } });
        await page.goto('/campus.html#billing');
        await expect(page.locator('.pay-table tbody')).toContainText('22 dic 2026');
        await page.locator('[data-receipt]').first().click();
        await expect(page.locator('dialog[open]')).toContainText('22 de diciembre de 2026');
        await page.keyboard.press('Escape');
        await page.goto('/campus.html#profile');
        await expect(page.locator('.campus-mini-stats')).toContainText('22 de diciembre de 2026');
    });

    test('certificado emitido de noche a fin de mes: LinkedIn propone el mismo mes que se ve', async ({ page }) => {
        await withServer(page, { state: progress('campo:0', 'campo:1'), certificates: [{ ...certificate, issuedAt: '2027-01-01T03:00:00.000Z' }] });
        await page.goto('/campus.html#certificates');
        const link = new URL(await page.locator('.btn-linkedin').first().getAttribute('href'));
        expect([link.searchParams.get('issueYear'), link.searchParams.get('issueMonth')]).toEqual(['2026', '12']);
    });
});

test('aula: el temario queda a la vista al bajar y «Preguntar al equipo» abre el chat sobre esta clase, sin salir del video', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await withServer(page);
    await page.goto('/campus.html#course/campo/1');
    await expect(page.locator('#view-title')).toBeVisible();
    // El video y sus controles caben en la pantalla sin bajar.
    const player = await page.locator('#aula-player').boundingBox();
    expect(player.y + player.height).toBeLessThanOrEqual(900);
    await page.evaluate(() => scrollTo(0, 400));
    await expect(page.locator('#outline-title')).toBeInViewport();
    await page.getByRole('link', { name: 'Preguntar al equipo' }).click();
    await expect(page).toHaveURL(/#course\/campo\/1$/);
    await expect(page.locator('#chat-panel')).toBeVisible();
    await expect(page.locator('[data-chat="about"]')).toHaveText('Sobre: Fundamentos de trabajo de campo · Clase 1');
});
