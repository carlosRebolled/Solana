// Campus (todo menos el aula): cuenta, cursos, certificados, pagos, perfil, avisos y presentación. Casi todo usa el
// servidor simulado de micampus-server.mjs con el backend.js real; lo que dice «demostración» corre sin servidor.
import { test, expect } from '@playwright/test';
import { mockServer, student, owned, paid, certificate, progress } from './micampus-server.mjs';
import * as site from '../../site/js/data.js';

const NOTES = 'solara-demo-notes';
const finished = progress('campo:0', 'campo:1');
const course = (id, extra) => site.courses.map((entry) => ({ ...structuredClone(entry), ...(entry.id === id ? extra : {}) }));
// Datos del sitio con cambios en un curso.
const siteWith = (id, extra) => ({
    courses: course(id, extra), englishCourses: site.englishCourses, schools: site.schools, paths: site.paths,
    settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: site.mailboxes.support },
    payments: { paypal: { enabled: false, clientId: null, currency: 'USD' }, demo: false }, rewards: site.rewardRules, passwordRecovery: true, quickSignIn: []
});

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
const main = (page) => page.locator('#campus-main');
const sync = (page, detail) => page.evaluate((value) => { dispatchEvent(new CustomEvent('solara:sync', { detail: value })); }, detail);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// Contraste entre el color del texto y el fondo de un elemento.
const contrast = (locator) => locator.evaluate((node) => {
    const light = (color) => {
        const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((value) => value / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const { color, backgroundColor } = getComputedStyle(node);
    const [high, low] = [light(color), light(backgroundColor)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
});

// ── Cuenta y sesión ──────────────────────────────────────────────────────────────────────

test('si la cuenta no se pudo cargar, el campus lo dice y ofrece reintentar en vez de pedir iniciar sesión', async ({ page }) => {
    const server = await openCampus(page, '#pagos', { status: { 'GET /api/me': 500 } });
    await expect(page.locator('#account-problem')).toContainText('No pudimos cargar tu cuenta.');
    await expect(page).toHaveURL(/campus\.html#pagos$/);
    server.status = {};
    await page.locator('#account-retry').click();
    await expect(page.locator('#view-title')).toHaveText('Pagos y facturación');
});

test('sin sesión, el campus pide entrar y recuerda la sección', async ({ page }) => {
    await mockServer(page, { user: null });
    await page.goto('/campus.html#certificados');
    await page.waitForURL(/login\.html/);
    expect(new URL(page.url()).searchParams.get('volver')).toBe('./campus.html#certificados');
});

test('cerrar sesión: si el servidor no lo confirma, se dice y la persona sigue en el campus', async ({ page }) => {
    const server = await openCampus(page, '#inicio', { status: { 'POST /api/auth/logout': 500 } });
    await page.locator('#campus-logout').click();
    await expect(page.locator('.campus-toast').last()).toContainText('Error 500');
    await expect(page).toHaveURL(/campus\.html/);
    server.status = {};
    await page.locator('#campus-logout').click();
    await page.waitForURL(/login\.html$/);
});

test('demostración: volver con «Atrás» después de cerrar la sesión no muestra el campus guardado', async ({ page }) => {
    await openDemo(page, '#pagos');
    await page.evaluate(() => {
        localStorage.removeItem('solara-demo-session');
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await page.waitForURL(/login\.html/);
});

test('aviso de guardado: sin conexión, sesión vencida, cambio no aceptado y guardado', async ({ page }) => {
    await openCampus(page, '#pagos');
    const box = page.locator('#campus-sync');
    await expect(box).toHaveAttribute('role', 'status');
    await sync(page, { state: 'saved' });
    await expect(box).toBeEmpty();
    await sync(page, { state: 'offline' });
    await expect(box).toContainText('Sin conexión.');
    await sync(page, { state: 'expired' });
    await expect(box.locator('a')).toHaveAttribute('href', `./login.html?volver=${encodeURIComponent('./campus.html#pagos')}`);
    await sync(page, { state: 'rejected', message: 'El valor es <b>demasiado</b> grande.' });
    await expect(box).toContainText('El valor es <b>demasiado</b> grande.');
    // «Guardando» no quita el motivo: sigue hasta que se corrija.
    await sync(page, { state: 'saving' });
    await expect(box).toContainText('Tu cuenta no aceptó un cambio');
    await sync(page, { state: 'saved' });
    await expect(box).toContainText('Cambios guardados en tu cuenta.');
    await expect(box).toBeEmpty({ timeout: 8000 });
});

test('una nota que el servidor no acepta muestra el motivo hasta que se corrige', async ({ page }) => {
    await openCampus(page, '#notas', {
        routes: { 'PUT /api/me/state': (body) => (body.value.includes('larga') ? { status: 400, json: { error: { code: 'bad_request', message: 'Acorta tus notas.' } } } : { ok: true, earned: 0 }) }
    });
    const write = (text) => page.evaluate(([key, value]) => { localStorage.setItem(key, value); }, [NOTES, JSON.stringify({ campo: text })]);
    await write('nota larga');
    await expect(page.locator('#campus-sync')).toContainText('Acorta tus notas.');
    await write('nota corta');
    await expect(page.locator('#campus-sync')).toContainText('Cambios guardados en tu cuenta.');
});

// ── Cursos ───────────────────────────────────────────────────────────────────────────────

test('un curso retirado del catálogo no deja el campus en blanco y se sigue nombrando', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openCampus(page, '#cursos', {
        enrollments: [owned('campo'), owned('retirado')], purchases: [paid('campo'), paid('retirado', { order: 'SOL-0002' })],
        unavailable: [{ id: 'retirado', title: ['Aves del bosque', 'Forest birds'] }]
    });
    await expect(page.locator('#courses-resting')).toContainText('Aves del bosque');
    await expect(page.locator('#campus-course-grid .campus-card')).toHaveCount(1);
    for (const hash of ['#inicio', '#certificados', '#progreso', '#perfil', '#notas']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#view-title')).toBeVisible();
    }
    await page.goto('/campus.html#pagos');
    await page.locator('[data-receipt="SOL-0002"]').click();
    await expect(page.locator('.receipt')).toContainText('Aves del bosque');
    expect(errors).toEqual([]);
});

test('la biblioteca sale de las matrículas: reembolso con acceso, acceso quitado y acceso devuelto', async ({ page }) => {
    await openCampus(page, '#cursos', {
        enrollments: [owned('campo'), owned('sendero', { source: 'manual', order: null })],
        purchases: [paid('campo', { status: 'refunded' }), paid('biodiversidad', { order: 'SOL-0002' }), paid('sendero', { order: 'SOL-0003' })]
    });
    await expect(page.locator('#campus-course-grid .campus-card h3')).toHaveCount(2);
    await expect(page.locator('#campus-course-grid')).not.toContainText('Observación de biodiversidad');
    await page.goto('/campus.html#perfil');
    await expect(page.locator('.profile-account .campus-mini-stats')).toContainText('2');
    // «Sendero» se pagó: no se anuncia como gratuito aunque el acceso lo diera el equipo.
    await page.goto('/campus.html#pagos');
    await expect(page.locator('#free-title')).toBeHidden();
});

test('un curso reservado dice cuándo abre en lugar de ofrecer empezar', async ({ page }) => {
    const launchDate = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    await openCampus(page, '#cursos', { site: siteWith('biodiversidad', { state: 'presale', launchDate }), enrollments: [owned('biodiversidad')], purchases: [paid('biodiversidad')] });
    await expect(page.locator('#campus-course-grid .campus-opens')).toContainText('Abre el');
    await expect(page.locator('#campus-course-grid .btn')).toHaveCount(0);
    await page.goto('/campus.html#inicio');
    await expect(page.locator('#home-waiting')).toContainText('Abre el');
    await expect(page.locator('.campus-notices')).toContainText('Tu curso reservado');
});

test('catálogo: «Avanzado» filtra y Enter en el buscador no recarga ni borra lo escrito', async ({ page }) => {
    await openCampus(page, '#catalogo', { site: siteWith('sendero', { level: 'Avanzado' }) });
    await page.locator('#cat-level').selectOption('Avanzado');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(1);
    await expect(page.locator('#cat-grid')).toContainText('Lectura del paisaje');
    await page.locator('#cat-q').fill('paisaje');
    await page.locator('#cat-q').press('Enter');
    await expect(page.locator('#cat-q')).toHaveValue('paisaje');
    await expect(page).toHaveURL(/campus\.html#catalogo$/);
    expect(await page.locator('[onsubmit], [onclick], [onchange]').count()).toBe(0);
    // Dos buscadores en la página: cada uno con su nombre.
    const names = await page.locator('[role="search"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain(null);
});

test('los textos con una sola clase van en singular', async ({ page }) => {
    const [first] = site.courses.find((entry) => entry.id === 'campo').lessons;
    await openCampus(page, '#certificados', { site: siteWith('campo', { lessons: [first] }), state: { 'solara-demo-activity': JSON.stringify({ [new Date().toLocaleDateString('en-CA')]: { lessons: 1, seconds: 60 } }) } });
    await expect(page.locator('.campus-cert-next')).toContainText('Falta 1 clase');
    await expect(page.locator('.campus-cert-next')).toContainText('Completa la clase para desbloquear');
    await page.goto('/campus.html#catalogo/campo');
    await expect(main(page)).toContainText('1 clase');
    await expect(main(page)).not.toContainText('1 clases');
    await page.goto('/campus.html#progreso');
    await expect(main(page)).toContainText('1 día activo ·');
});

// ── Certificados ─────────────────────────────────────────────────────────────────────────

test('el certificado recién ganado aparece solo, sin salir de la sección', async ({ page }) => {
    const server = await openCampus(page, '#certificados', { state: finished });
    await expect(page.locator('.cert-wait')).toContainText('Estamos emitiendo tu certificado');
    server.certificates = [certificate('campo')];
    await expect(page.locator('.cert-folio')).toHaveText('SFS-7K3Q-X9M2', { timeout: 10_000 });
    await expect(page.locator('.campus-stats dd').first()).toHaveText('1');
});

test('un certificado ya emitido se conserva aunque el curso tenga clases nuevas o salga del catálogo', async ({ page }) => {
    await openCampus(page, '#certificados', {
        state: progress('campo:0'), certificates: [certificate('campo'), certificate('retirado', { folio: 'SFS-AAAA-BBBB', titleEs: 'Aves del bosque', titleEn: 'Forest birds' })]
    });
    await expect(page.locator('.campus-cert[data-ready="true"]')).toHaveCount(2);
    await expect(main(page)).toContainText('Aves del bosque');
    await page.locator('[data-certificate="retirado"]').click();
    await expect(page.locator('.certificate-course')).toHaveText('Aves del bosque');
    await page.keyboard.press('Escape');
    await page.goto('/campus.html#inicio');
    await expect(page.locator('#stat-certificates')).toContainText('2');
});

test('si los certificados no se pueden consultar, se dice y se puede reintentar', async ({ page }) => {
    const server = await openCampus(page, '#certificados', { status: { 'GET /api/me/certificates': 500 } });
    await expect(page.locator('#certs-problem')).toBeVisible({ timeout: 20_000 });
    await expect(main(page)).not.toContainText('Todavía no tienes certificados');
    server.status = {};
    server.certificates = [certificate('campo')];
    await page.locator('[data-certs-retry]').click();
    await expect(page.locator('.cert-folio')).toHaveText('SFS-7K3Q-X9M2');
});

test('un certificado anulado se ve como anulado, no cuenta y no se puede descargar ni compartir', async ({ page }) => {
    await openCampus(page, '#certificados', { state: finished, certificates: [certificate('campo', { revoked: true, revokedAt: '2026-12-01T10:00:00.000Z' })] });
    const card = page.locator('.campus-cert');
    await expect(card).toHaveAttribute('data-revoked', 'true');
    await expect(card.locator('.cert-paper-void')).toHaveText('Anulado');
    await expect(card.locator('.cert-revoked')).toContainText('ya no es válido');
    await expect(card.locator('[data-certificate], .btn-linkedin, [data-copy-verify]')).toHaveCount(0);
    // El curso sí se terminó: opinar sobre él sigue estando.
    await expect(card.locator('[data-review="campo"]')).toContainText('Opina sobre el curso');
    await expect(page.locator('.campus-stats dd').first()).toHaveText('0');
    await page.goto('/campus.html#inicio');
    await expect(page.locator('#stat-certificates')).toContainText('0');
    await expect(page.locator('#home-done')).not.toContainText('descargar');
});

test('el diploma lleva la flor de Solara y un marco grueso verde bosque, y se imprime legible en modo oscuro', async ({ page }) => {
    await openDemo(page, '#certificados', { 'solara-demo-progress': finished['solara-demo-progress'] });
    await page.locator('[data-certificate="campo"]').click();
    const diploma = page.locator('.certificate');
    await expect(diploma.locator('img.brand-mark')).toHaveAttribute('src', /solara-flor\.png$/);
    const look = (locator) => locator.evaluate((node) => { const style = getComputedStyle(node); return { color: style.color, background: style.backgroundColor, border: style.borderTopColor, width: parseFloat(style.borderTopWidth), shadow: style.boxShadow }; });
    expect(await look(diploma)).toMatchObject({ border: 'rgb(0, 80, 68)', background: 'rgb(243, 245, 237)' });
    expect((await look(diploma)).width).toBeGreaterThanOrEqual(7);
    for (const theme of ['dark', 'black', 'brown', 'light']) {
        await page.emulateMedia({ media: 'print' });
        await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
        expect((await look(page.locator('.certificate-name'))).color, theme).toBe('rgb(38, 51, 47)');
        expect(await look(page.locator('.certificate-dialog')), theme).toMatchObject({ background: 'rgb(255, 255, 255)', shadow: 'none' });
    }
});

// ── Pagos ────────────────────────────────────────────────────────────────────────────────

test('pagos con servidor: un pedido de dos cursos es un recibo, con centavos y sin decir que es demostración', async ({ page }) => {
    await openCampus(page, '#pagos', {
        enrollments: [owned('campo'), owned('biodiversidad')],
        purchases: [paid('campo', { amount: 33.15 }), paid('biodiversidad', { amount: 28.47 }), paid('sendero', { order: 'SOL-0002', amount: 20, status: 'refunded' })]
    });
    const stats = page.locator('.campus-stats dd');
    await expect(stats.nth(0)).toHaveText(/USD\s61[.,]62/);
    await expect(stats.nth(2)).toHaveText('2');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(3);
    await expect(page.locator('.pay-table tbody tr').nth(2)).toContainText('Reembolsado');
    await expect(page.locator('.pay-table tfoot')).toContainText(/USD\s61[.,]62/);
    await page.locator('[data-receipt="SOL-0001"]').first().click();
    const receipt = page.locator('.receipt');
    await expect(receipt).toContainText('Fundamentos de trabajo de campo');
    await expect(receipt).toContainText('Observación de biodiversidad');
    await expect(receipt.locator('.is-total')).toContainText(/USD\s61[.,]62/);
    await expect(receipt).toContainText('ana@example.com');
    await expect(receipt).not.toContainText('DEMOSTRACIÓN');
    await page.keyboard.press('Escape');
    await page.locator('[data-receipt="SOL-0002"]').click();
    await expect(receipt).toContainText('Reembolsado');
});

test('un pago simulado en el servidor sí lleva la nota de demostración', async ({ page }) => {
    await openCampus(page, '#pagos', { purchases: [paid('campo', { demo: true, provider: 'demo' })] });
    await page.locator('[data-receipt]').click();
    await expect(page.locator('.receipt')).toContainText('DEMOSTRACIÓN');
});

// ── Perfil ───────────────────────────────────────────────────────────────────────────────

test('perfil: los datos de la cuenta y las novedades se guardan en la cuenta', async ({ page }) => {
    const server = await openCampus(page, '#perfil', {
        routes: { 'PUT /api/me/details': (body, mock) => { const { firstName, lastName } = body; mock.user = { ...mock.user, ...body, name: `${firstName} ${lastName}` }; return { user: mock.user }; } }
    });
    await expect(page.locator('#account-marketing-hint')).toContainText('support@solarafieldschool.com');
    await page.locator('#account-first').fill('');
    await page.locator('#account-form [type="submit"]').click();
    await expect(page.locator('#account-first-error')).toHaveText('Escribe tu nombre.');
    await expect(page.locator('#account-first')).toBeFocused();
    await page.locator('#account-first').fill('Ana María');
    await expect(page.locator('#account-certificate-name')).toHaveText('Ana María Solís');
    await page.locator('#account-marketing').check();
    await page.locator('#account-form [type="submit"]').click();
    await expect(page.locator('.campus-toast').last()).toContainText('Datos de la cuenta guardados.');
    const { body } = server.calls.find(({ key }) => key === 'PUT /api/me/details');
    expect(body).toMatchObject({ firstName: 'Ana María', lastName: 'Solís', country: 'CR', marketing: true });
    await expect(page.locator('#account-first')).toHaveValue('Ana María');
});

test('perfil: cambiar la contraseña revisa, avisa del error del servidor y confirma', async ({ page }) => {
    let wrong = true;
    const server = await openCampus(page, '#perfil', {
        routes: { 'POST /api/me/password': () => (wrong ? { status: 401, json: { error: { code: 'unauthorized', message: 'La contraseña actual no es correcta.' } } } : { ok: true }) }
    });
    const save = page.locator('#password-form [type="submit"]');
    await page.locator('#password-current').fill('Anterior-2026');
    await page.locator('#password-new').fill('Nueva-Clave-2026');
    await page.locator('#password-repeat').fill('otra');
    await save.click();
    await expect(page.locator('#password-repeat-error')).toHaveText('Las dos contraseñas no coinciden.');
    expect(server.calls.some(({ key }) => key === 'POST /api/me/password')).toBe(false);
    await page.locator('#password-repeat').fill('Nueva-Clave-2026');
    await save.click();
    await expect(page.locator('#password-current-error')).toHaveText('La contraseña actual no es correcta.');
    await expect(page.locator('#password-new')).toHaveValue('Nueva-Clave-2026');
    wrong = false;
    await save.click();
    await expect(page.locator('.campus-toast').last()).toContainText('Contraseña cambiada.');
    await expect(page.locator('#password-new')).toHaveValue('');
});

test('perfil: a quien entra con Google, Microsoft o Apple no se le pide una contraseña que no tiene', async ({ page }) => {
    const server = await openCampus(page, '#perfil', { user: { ...student, hasPassword: false } });
    await expect(page.locator('#password-form')).toHaveCount(0);
    await page.locator('#password-link').click();
    await expect(page.locator('#password-status')).toContainText('Te enviamos un enlace a ana@example.com');
    expect(server.calls.find(({ key }) => key === 'POST /api/auth/forgot').body).toEqual({ email: 'ana@example.com' });
});

test('perfil: salir con cambios sin guardar pregunta, y quedarse conserva lo escrito', async ({ page }) => {
    await openCampus(page, '#perfil');
    await page.locator('#profile-bio').fill('Guía de campo');
    let answer = 'dismiss';
    let asked = 0;
    page.on('dialog', (dialog) => { asked += 1; return dialog[answer](); });
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect.poll(() => asked).toBe(1);
    await expect(page).toHaveURL(/#perfil$/);
    await expect(page.locator('#profile-bio')).toHaveValue('Guía de campo');
    answer = 'accept';
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect(page.locator('.campus-hello')).toBeVisible();
    // Sin cambios no se pregunta.
    await page.locator('#campus-user .campus-user-link').click();
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mis cursos');
    expect(asked).toBe(2);
});

test('con servidor los textos dicen que se guarda en la cuenta; en la demostración, en el navegador', async ({ page, browser }) => {
    await openCampus(page, '#perfil');
    await expect(page.locator('#profile-photo-hint')).toContainText('se guarda en tu cuenta');
    await expect(page.locator('#profile-name-hint')).toContainText('Datos de la cuenta');
    for (const hash of ['#progreso', '#notas']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('.campus-page-head .campus-sub')).toContainText('en tu cuenta');
        await expect(main(page)).not.toContainText('en este navegador');
    }
    const demo = await browser.newPage({ storageState: { cookies: [], origins: [] } });
    await openDemo(demo, '#perfil', { 'solara-language': '["es"]', 'solara-referral-off': 'pruebas' });
    await expect(demo.locator('#profile-photo-hint')).toContainText('no se sube a ningún servidor');
    await expect(demo.locator('#account-form, #password-form')).toHaveCount(0);
    await demo.close();
});

test('borrar la actividad la deja vacía en la cuenta, no como pendiente de subir', async ({ page }) => {
    const server = await openCampus(page, '#progreso', { state: { ...finished, 'solara-demo-log': JSON.stringify([{ type: 'lesson', course: 'campo', lesson: 0, at: Date.now() }]) } });
    page.on('dialog', (dialog) => dialog.accept());
    await page.locator('#activity-reset').click();
    await expect.poll(() => server.state['solara-demo-log']).toBe('[]');
    expect(JSON.parse(server.state['solara-demo-progress'])).toHaveLength(2);
});

// ── Inicio: avisos ───────────────────────────────────────────────────────────────────────

test('avisos del campus: novedades reales de la cuenta, que se pueden ocultar', async ({ page }) => {
    await openCampus(page, '#inicio', {
        state: finished, certificates: [certificate('campo')],
        rewards: { balance: 30, reviewed: [], earned: {}, history: [{ id: 7, amount: 30, reason: 'course', reference: 'campo', date: new Date().toISOString() }] }
    });
    const notices = page.locator('.campus-notices');
    await expect(notices).toContainText('Certificado emitido');
    await expect(notices).toContainText('Ganaste');
    await page.locator('#notices-close').click();
    await expect(notices).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#stat-certificates')).toContainText('1');
    await expect(notices).toHaveCount(0);
});

// ── Presentación y teclado ───────────────────────────────────────────────────────────────

test('con la letra más grande nada empuja el campus hacia un lado', async ({ page }) => {
    await openCampus(page, '#inicio', { state: progress('campo:0') }, { 'solara-a11y': JSON.stringify({ scale: 150 }) });
    for (const [width, scale] of [[1024, 150], [1280, 150], [390, 175], [320, 175]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })); }, scale);
        for (const hash of ['inicio', 'cursos', 'progreso', 'certificados', 'catalogo', 'favoritos', 'notas', 'perfil', 'creditos', 'pagos']) {
            await page.goto(`/campus.html?ancho=${width}#${hash}`);
            await expect(page.locator('#view-title')).toBeVisible();
            expect(await overflow(page), `${hash} a ${width} px y ${scale} %`).toBeLessThanOrEqual(1);
        }
    }
});

test('en celular, el menú cerrado no recibe el foco: después de «Ir al contenido» sigue «Menú»', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openCampus(page);
    const skip = page.locator('.skip');
    await skip.focus();
    expect(await contrast(skip)).toBeGreaterThan(4.5);
    await page.keyboard.press('Tab');
    await expect(page.locator('#campus-menu')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#campus-side')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement.closest('#campus-side')))).toBe(true);
});

test('los días que faltan de la semana y el avatar salvia se leen bien', async ({ page }) => {
    await openCampus(page, '#perfil');
    expect(await contrast(page.locator('.color-swatch[data-color="sage"] > span[aria-hidden]'))).toBeGreaterThan(4.5);
    await page.goto('/campus.html#inicio');
    const opacity = await page.locator('.week-days li').evaluateAll((days) => days.map((day) => getComputedStyle(day).opacity));
    expect(new Set(opacity)).toEqual(new Set(['1']));
});

test('el mapa de días se recorre con el teclado y dice el detalle', async ({ page }) => {
    await openCampus(page, '#progreso');
    const today = page.locator('.heatmap .heat[tabindex="0"]');
    await expect(today).toHaveCount(1);
    await today.focus();
    const detail = page.locator('#heat-detail');
    const first = await detail.textContent();
    expect(first).toContain('clases');
    await page.keyboard.press('ArrowLeft');
    await expect(detail).not.toHaveText(first);
    await expect(page.locator('.heatmap .heat[tabindex="0"]')).toHaveCount(1);
});
