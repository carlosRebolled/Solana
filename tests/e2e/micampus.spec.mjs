// Campus (todo menos el aula): cuenta, cursos, certificados, pagos, perfil, avisos y presentación. Casi todo usa el
// servidor simulado de micampus-server.mjs con el backend.js real; lo que dice «demostración» corre sin servidor.
import { test, expect } from '@playwright/test';
import { passExam } from './examen.mjs';
import { mockServer, student, owned, paid, certificate, progress, notice } from './micampus-server.mjs';
import * as site from '../../site/js/data.js';
import { answerAsk } from './ask.mjs';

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

test('si la cuenta no se pudo cargar, el campus lo dice y ofrece reintentar en vez de pedir iniciar sesión', { tag: '@esencial' }, async ({ page }) => {
    const server = await openCampus(page, '#billing', { status: { 'GET /api/me': 500 } });
    await expect(page.locator('#account-problem')).toContainText('No pudimos cargar tu cuenta.');
    await expect(page).toHaveURL(/campus\.html#billing$/);
    server.status = {};
    await page.locator('#account-retry').click();
    await expect(page.locator('#view-title')).toHaveText('Pagos y facturación');
});

test('sin sesión, el campus pide entrar y recuerda la sección', { tag: '@esencial' }, async ({ page }) => {
    await mockServer(page, { user: null });
    await page.goto('/campus.html#certificates');
    await page.waitForURL(/login\.html/);
    expect(new URL(page.url()).searchParams.get('next')).toBe('./campus.html#certificates');
});

test('cerrar sesión: si el servidor no lo confirma, se dice y la persona sigue en el campus', { tag: '@esencial' }, async ({ page }) => {
    const server = await openCampus(page, '#home', { status: { 'POST /api/auth/logout': 500 } });
    await page.locator('#campus-logout').click();
    await expect(page.locator('.campus-toast').last()).toContainText('Error 500');
    await expect(page).toHaveURL(/campus\.html/);
    server.status = {};
    await page.locator('#campus-logout').click();
    await page.waitForURL(/login\.html$/);
});

test('demostración: volver con «Atrás» después de cerrar la sesión no muestra el campus guardado', async ({ page }) => {
    await openDemo(page, '#billing');
    await page.evaluate(() => {
        localStorage.removeItem('solara-demo-session');
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await page.waitForURL(/login\.html/);
});

test('aviso de guardado: sin conexión, sesión vencida, cambio no aceptado y guardado', async ({ page }) => {
    await openCampus(page, '#billing');
    const box = page.locator('#campus-sync');
    await expect(box).toHaveAttribute('role', 'status');
    await sync(page, { state: 'saved' });
    await expect(box).toBeEmpty();
    await sync(page, { state: 'offline' });
    await expect(box).toContainText('Sin conexión.');
    await sync(page, { state: 'expired' });
    await expect(box.locator('a')).toHaveAttribute('href', `./login.html?next=${encodeURIComponent('./campus.html#billing')}`);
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
    await openCampus(page, '#notes', {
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
    await openCampus(page, '#courses', {
        enrollments: [owned('campo'), owned('retirado')], purchases: [paid('campo'), paid('retirado', { order: 'SOL-0002' })],
        unavailable: [{ id: 'retirado', title: ['Aves del bosque', 'Forest birds'] }]
    });
    await expect(page.locator('#courses-resting')).toContainText('Aves del bosque');
    await expect(page.locator('#campus-course-grid .campus-card')).toHaveCount(1);
    for (const hash of ['#home', '#certificates', '#progress', '#profile', '#notes']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('#view-title')).toBeVisible();
    }
    await page.goto('/campus.html#billing');
    await page.locator('[data-receipt="SOL-0002"]').click();
    await expect(page.locator('.receipt')).toContainText('Aves del bosque');
    expect(errors).toEqual([]);
});

test('la biblioteca sale de las matrículas: reembolso con acceso, acceso quitado y acceso devuelto', { tag: '@esencial' }, async ({ page }) => {
    await openCampus(page, '#courses', {
        enrollments: [owned('campo'), owned('sendero', { source: 'manual', order: null })],
        purchases: [paid('campo', { status: 'refunded' }), paid('biodiversidad', { order: 'SOL-0002' }), paid('sendero', { order: 'SOL-0003' })]
    });
    await expect(page.locator('#campus-course-grid .campus-card h3')).toHaveCount(2);
    await expect(page.locator('#campus-course-grid')).not.toContainText('Observación de biodiversidad');
    await page.goto('/campus.html#profile');
    await expect(page.locator('.profile-account .campus-mini-stats')).toContainText('2');
    // «Sendero» se pagó: no se anuncia como gratuito aunque el acceso lo diera el equipo.
    await page.goto('/campus.html#billing');
    await expect(page.locator('#free-title')).toBeHidden();
});

test('un curso reservado dice cuándo abre en lugar de ofrecer empezar', async ({ page }) => {
    const launchDate = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    await openCampus(page, '#courses', { site: siteWith('biodiversidad', { state: 'presale', launchDate }), enrollments: [owned('biodiversidad')], purchases: [paid('biodiversidad')] });
    await expect(page.locator('#campus-course-grid .campus-opens')).toContainText('Abre el');
    await expect(page.locator('#campus-course-grid .btn')).toHaveCount(0);
    await page.goto('/campus.html#home');
    await expect(page.locator('#home-waiting')).toContainText('Abre el');
    await expect(page.locator('.campus-notices')).toContainText('Tu curso reservado');
});

test('catálogo: «Avanzado» filtra y Enter en el buscador no recarga ni borra lo escrito', async ({ page }) => {
    await openCampus(page, '#catalog', { site: siteWith('sendero', { level: 'Avanzado' }) });
    await page.locator('#cat-level').selectOption('Avanzado');
    await expect(page.locator('#cat-grid .cat-card')).toHaveCount(1);
    await expect(page.locator('#cat-grid')).toContainText('Lectura del paisaje');
    await page.locator('#cat-q').fill('paisaje');
    await page.locator('#cat-q').press('Enter');
    await expect(page.locator('#cat-q')).toHaveValue('paisaje');
    await expect(page).toHaveURL(/campus\.html#catalog$/);
    expect(await page.locator('[onsubmit], [onclick], [onchange]').count()).toBe(0);
    // Dos buscadores en la página: cada uno con su nombre.
    const names = await page.locator('[role="search"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain(null);
});

test('catálogo en celular: la foto llena su caja y la etiqueta queda en su esquina; en «Mis cursos» sigue pequeña', async ({ page }) => {
    await openCampus(page, '#catalog');
    for (const width of [360, 390, 640]) {
        await page.setViewportSize({ width, height: 800 });
        const cards = await page.locator('#cat-grid .campus-card-media').evaluateAll((nodes) => nodes.map((node) => {
            const [box, photo, tag] = [node, node.querySelector('img'), node.querySelector('.campus-tag')].map((part) => part.getBoundingClientRect());
            return { photo: [box.width - photo.width, box.height - photo.height].map(Math.round), tag: [tag.left - box.left, tag.top - box.top].map(Math.round), inside: tag.right <= box.right };
        }));
        expect(cards.length).toBeGreaterThan(1);
        for (const card of cards) expect(card, `${width} px`).toEqual({ photo: [0, 0], tag: [12, 12], inside: true });
    }
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/campus.html#courses');
    const photo = await page.locator('.campus-card .campus-card-media img').first().boundingBox();
    expect([photo.width, photo.height]).toEqual([88, 88]);
});

test('los textos con una sola clase van en singular', async ({ page }) => {
    const [first] = site.courses.find((entry) => entry.id === 'campo').lessons;
    await openCampus(page, '#certificates', { site: siteWith('campo', { lessons: [first] }), state: { 'solara-demo-activity': JSON.stringify({ [new Date().toLocaleDateString('en-CA')]: { lessons: 1, seconds: 60 } }) } });
    await expect(page.locator('.campus-cert-next')).toContainText('Falta 1 clase');
    await expect(page.locator('.campus-cert-next')).toContainText('Completa la clase para desbloquear');
    await page.goto('/campus.html#catalog/campo');
    await expect(main(page)).toContainText('1 clase');
    await expect(main(page)).not.toContainText('1 clases');
    await page.goto('/campus.html#progress');
    await expect(main(page)).toContainText('1 día activo ·');
});

// ── Certificados ─────────────────────────────────────────────────────────────────────────

test('el certificado recién ganado aparece solo, sin salir de la sección', async ({ page }) => {
    const server = await openCampus(page, '#certificates', { state: finished });
    await expect(page.locator('.cert-wait')).toContainText('Estamos emitiendo tu certificado');
    server.certificates = [certificate('campo')];
    await expect(page.locator('.cert-folio')).toHaveText('SFS-7K3Q-X9M2', { timeout: 10_000 });
    await expect(page.locator('.campus-stats dd').first()).toHaveText('1');
});

test('un certificado ya emitido se conserva aunque el curso tenga clases nuevas o salga del catálogo', async ({ page }) => {
    await openCampus(page, '#certificates', {
        state: progress('campo:0'), certificates: [certificate('campo'), certificate('retirado', { folio: 'SFS-AAAA-BBBB', titleEs: 'Aves del bosque', titleEn: 'Forest birds' })]
    });
    await expect(page.locator('.campus-cert[data-ready="true"]')).toHaveCount(2);
    await expect(main(page)).toContainText('Aves del bosque');
    await page.locator('[data-certificate="retirado"]').click();
    await expect(page.locator('.certificate-course')).toHaveText('Aves del bosque');
    await page.keyboard.press('Escape');
    await page.goto('/campus.html#home');
    await expect(page.locator('#stat-certificates')).toContainText('2');
});

test('si los certificados no se pueden consultar, se dice y se puede reintentar', async ({ page }) => {
    const server = await openCampus(page, '#certificates', { status: { 'GET /api/me/certificates': 500 } });
    await expect(page.locator('#certs-problem')).toBeVisible({ timeout: 20_000 });
    await expect(main(page)).not.toContainText('Todavía no tienes certificados');
    server.status = {};
    server.certificates = [certificate('campo')];
    await page.locator('[data-certs-retry]').click();
    await expect(page.locator('.cert-folio')).toHaveText('SFS-7K3Q-X9M2');
});

test('un certificado anulado se ve como anulado, no cuenta y no se puede descargar ni compartir', { tag: '@esencial' }, async ({ page }) => {
    await openCampus(page, '#certificates', { state: finished, certificates: [certificate('campo', { revoked: true, revokedAt: '2026-12-01T10:00:00.000Z' })] });
    const card = page.locator('.campus-cert');
    await expect(card).toHaveAttribute('data-revoked', 'true');
    await expect(card.locator('.cert-paper-void')).toHaveText('Anulado');
    await expect(card.locator('.cert-revoked')).toContainText('ya no es válido');
    await expect(card.locator('[data-certificate], .btn-linkedin, [data-copy-verify]')).toHaveCount(0);
    // El curso sí se terminó: opinar sobre él sigue estando.
    await expect(card.locator('[data-review="campo"]')).toContainText('Opina sobre el curso');
    await expect(page.locator('.campus-stats dd').first()).toHaveText('0');
    await page.goto('/campus.html#home');
    await expect(page.locator('#stat-certificates')).toContainText('0');
    await expect(page.locator('#home-done')).not.toContainText('descargar');
});

test('el diploma lleva la flor de Solara y un marco grueso verde bosque, y se imprime legible en modo oscuro', async ({ page }) => {
    await openDemo(page, '#certificates', { 'solara-demo-progress': finished['solara-demo-progress'] });
    await passExam(page);
    await page.reload();
    await page.locator('[data-certificate="campo"]').click();
    // El diploma va dibujado: se revisan sus colores en el dibujo. `share` = parte de la zona con ese color.
    const share = (color, [x, y, wide, tall]) => page.locator('.certificate canvas').evaluate((canvas, [rgb, area]) => {
        const [left, top, width, height] = area.map((part, index) => Math.round(part * (index % 2 ? canvas.height : canvas.width)));
        const { data } = canvas.getContext('2d').getImageData(left, top, width, height);
        let same = 0;
        for (let i = 0; i < data.length; i += 4) if (rgb.every((value, part) => Math.abs(data[i + part] - value) < 14)) same += 1;
        return same / (data.length / 4);
    }, [color, [x, y, wide, tall]]);
    const [forest, lime, paper] = [[0, 80, 68], [217, 238, 146], [243, 245, 237]];
    await expect.poll(() => share(forest, [0.1, 0.031, 0.8, 0.012]), 'marco verde bosque').toBeGreaterThan(0.95);
    expect(await share(paper, [0.1, 0.3, 0.05, 0.3]), 'papel claro').toBeGreaterThan(0.6);
    expect(await share(lime, [0.46, 0.12, 0.08, 0.08]), 'la flor, arriba y al centro').toBeGreaterThan(0.1);
    const look = (locator) => locator.evaluate((node) => { const style = getComputedStyle(node); return { background: style.backgroundColor, shadow: style.boxShadow }; });
    for (const theme of ['dark', 'black', 'brown', 'light']) {
        await page.emulateMedia({ media: 'print' });
        await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
        expect(await look(page.locator('.certificate-dialog')), theme).toMatchObject({ background: 'rgb(255, 255, 255)', shadow: 'none' });
        expect(await share(paper, [0.1, 0.3, 0.05, 0.3]), theme).toBeGreaterThan(0.6);
    }
    // Una sola hoja carta, acostada. Al cerrar la ventana, lo demás del campus se imprime como siempre.
    const sheets = async () => { const text = (await page.pdf({ preferCSSPageSize: true })).toString('latin1'); return [text.match(/\/MediaBox \[[^\]]+\]/)[0], text.match(/\/Type \/Page\b/g).length]; };
    expect(await sheets()).toEqual(['/MediaBox [0 0 792 612]', 1]);
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
});

// ── Pagos ────────────────────────────────────────────────────────────────────────────────

test('pagos con servidor: un pedido de dos cursos es un recibo, con centavos y sin decir que es demostración', async ({ page }) => {
    await openCampus(page, '#billing', {
        enrollments: [owned('campo'), owned('biodiversidad')],
        purchases: [paid('campo', { amount: 33.15 }), paid('biodiversidad', { amount: 28.47 }), paid('sendero', { order: 'SOL-0002', amount: 20, status: 'refunded' })]
    });
    const stats = page.locator('.campus-stats dd');
    await expect(stats.nth(0)).toHaveText(/\$61[.,]62\sUSD/);
    await expect(stats.nth(2)).toHaveText('2');
    await expect(page.locator('.pay-table tbody tr')).toHaveCount(3);
    await expect(page.locator('.pay-table tbody tr').nth(2)).toContainText('Reembolsado');
    await expect(page.locator('.pay-table tfoot')).toContainText(/\$61[.,]62\sUSD/);
    await page.locator('[data-receipt="SOL-0001"]').first().click();
    const receipt = page.locator('.receipt');
    await expect(receipt).toContainText('Fundamentos de trabajo de campo');
    await expect(receipt).toContainText('Observación de biodiversidad');
    await expect(receipt.locator('.is-total')).toContainText(/\$61[.,]62\sUSD/);
    await expect(receipt).toContainText('ana@example.com');
    await expect(receipt).not.toContainText('DEMOSTRACIÓN');
    await page.keyboard.press('Escape');
    await page.locator('[data-receipt="SOL-0002"]').click();
    await expect(receipt).toContainText('Reembolsado');
});

test('un pago simulado en el servidor sí lleva la nota de demostración', async ({ page }) => {
    await openCampus(page, '#billing', { purchases: [paid('campo', { demo: true, provider: 'demo' })] });
    await page.locator('[data-receipt]').click();
    await expect(page.locator('.receipt')).toContainText('DEMOSTRACIÓN');
});

test('el medio de pago sale en el idioma de la página, en la tabla y en el recibo', async ({ page }) => {
    const purchases = [
        paid('campo'), paid('biodiversidad', { order: 'SOL-0002', amount: 0, provider: 'free', method: 'Cupón' }),
        paid('sendero', { order: 'SOL-0003', provider: 'demo', method: 'PayPal (demostración)', demo: true }), paid('campo', { order: 'SOL-0004', provider: 'manual', method: 'Manual' })
    ];
    await openCampus(page, '#billing', { purchases });
    const cells = page.locator('.pay-table tbody td:nth-of-type(2)');
    const inReceipt = async (label) => {
        const texts = [];
        for (const { order } of purchases) {
            await page.locator(`[data-receipt="${order}"]`).click();
            texts.push(await page.locator('.receipt dl > div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd').textContent());
            await page.keyboard.press('Escape');
        }
        return texts;
    };
    const spanish = ['PayPal', 'Cupón', 'PayPal (demostración)', 'Manual'];
    await expect(cells).toHaveText(spanish);
    expect(await inReceipt('Medio de pago')).toEqual(spanish);
    await page.evaluate(() => localStorage.setItem('solara-language', '["en"]'));
    await page.reload();
    const english = ['PayPal', 'Coupon', 'PayPal (demo)', 'Manual'];
    await expect(cells).toHaveText(english);
    expect(await inReceipt('Payment method')).toEqual(english);
});

// ── Perfil ───────────────────────────────────────────────────────────────────────────────

test('perfil: los datos de la cuenta y las novedades se guardan en la cuenta', { tag: '@esencial' }, async ({ page }) => {
    const server = await openCampus(page, '#profile', {
        routes: { 'PUT /api/me/details': (body, mock) => { const { firstName, lastName } = body; mock.user = { ...mock.user, ...body, name: `${firstName} ${lastName}` }; return { user: mock.user }; } }
    });
    await expect(page.locator('#account-marketing-hint')).toContainText('support@solarafieldschool.com');
    await page.locator('#account-first').fill('');
    await page.locator('#account-form [type="submit"]').click();
    await expect(page.locator('#account-first-error')).toHaveText('Escribe tu nombre.');
    await expect(page.locator('#account-first')).toBeFocused();
    await page.locator('#account-first').fill('Ana María');
    await expect(page.locator('#account-first-error')).toBeHidden();
    // Un teléfono incompleto se avisa al salir del campo, sin mover el foco.
    await page.locator('#account-phone').fill('12');
    await page.keyboard.press('Tab');
    await expect(page.locator('#account-phone-error')).toContainText('Costa Rica: el número debe tener 8 dígitos');
    await expect(page.locator('#account-phone')).not.toBeFocused();
    await page.locator('#account-phone').fill('');
    await expect(page.locator('#account-phone-error')).toBeHidden();
    await expect(page.locator('#account-certificate-name')).toHaveText('Ana María Solís');
    await page.locator('#account-marketing').check();
    await page.locator('#account-form [type="submit"]').click();
    await expect(page.locator('.campus-toast').last()).toContainText('Datos de la cuenta guardados.');
    const { body } = server.calls.find(({ key }) => key === 'PUT /api/me/details');
    expect(body).toMatchObject({ firstName: 'Ana María', lastName: 'Solís', country: 'CR', marketing: true });
    await expect(page.locator('#account-first')).toHaveValue('Ana María');
});

test('perfil: cambiar la contraseña revisa, avisa del error del servidor y confirma', { tag: '@esencial' }, async ({ page }) => {
    let wrong = true;
    const server = await openCampus(page, '#profile', {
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

// Aprieta, espera a que saliera el aviso del campo (como un toque de verdad) y suelta donde estaba.
async function slowTap(page, target) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
}

for (const width of [1280, 390]) test(`perfil: el primer toque al salir de un campo mal escrito cuenta, a ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openCampus(page, '#profile');
    const [phone, repeat, email] = ['account-phone', 'password-repeat', 'profile-email'].map((id) => page.locator(`#${id}`));
    await phone.pressSequentially('12');
    await slowTap(page, page.locator('#account-form [type="submit"]'));
    await expect(page.locator('#account-phone-error')).toBeVisible();
    await expect(phone, 'se envió y el cursor volvió al error').toBeFocused();
    await phone.fill('1');
    await slowTap(page, page.locator('label:has(#account-marketing)'));
    await expect(page.locator('#account-marketing')).toBeChecked();
    await page.locator('#password-current').fill('Anterior-2026');
    await page.locator('#password-new').fill('Nueva-Clave-2026');
    await repeat.pressSequentially('otra');
    await slowTap(page, page.locator('#password-form [type="submit"]'));
    await expect(page.locator('#password-repeat-error')).toBeVisible();
    await expect(repeat).toBeFocused();
    const before = await email.inputValue();
    await email.fill('');
    await email.pressSequentially('ana@');
    await slowTap(page, page.locator('#profile-discard'));
    await expect(email).toHaveValue(before);
});

test('perfil: cambiar de idioma mientras se guarda no deja enviar dos veces ni borra los errores', async ({ page }) => {
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    const server = await openCampus(page, '#profile', { routes: { 'PUT /api/me/details': async () => { await wait; return { status: 500, json: { error: { message: 'No se pudo.' } } }; } } });
    await page.locator('#password-form [type="submit"]').click();
    await expect(page.locator('#password-current-error')).toBeVisible();
    const save = page.locator('#account-form [type="submit"]');
    await save.click();
    await expect(save).toHaveText('Guardando…');
    await page.evaluate(() => document.querySelector('[data-group="language"] [data-value="en"]').click());
    await expect(save).toHaveText('Saving…');
    await expect(save).toBeDisabled();
    await expect(page.locator('#password-current-error')).toHaveText('Enter your current password.');
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    release();
    await expect(save).toBeEnabled();
    await expect(page.locator('#account-status')).not.toHaveText('');
    expect(server.calls.filter(({ key }) => key === 'PUT /api/me/details')).toHaveLength(1);
});

test('Mis cursos: al quitar un curso guardado, su marcador de «Para ti» conserva el ícono', async ({ page }) => {
    await openCampus(page, '#courses');
    const id = await page.locator('.campus-bookmark').first().getAttribute('data-save');
    const [mark, remove] = [page.locator(`.campus-bookmark[data-save="${id}"]`), page.locator(`#saved-list [data-save="${id}"]`)];
    await mark.click();
    await remove.click();
    await expect(remove).toHaveCount(0);
    await expect(mark.locator('svg')).toBeVisible();
    await expect(mark).toHaveAttribute('aria-pressed', 'false');
});

test('perfil: a quien entra con Google, Microsoft o Apple no se le pide una contraseña que no tiene', async ({ page }) => {
    const server = await openCampus(page, '#profile', { user: { ...student, hasPassword: false } });
    await expect(page.locator('#password-form')).toHaveCount(0);
    await page.locator('#password-link').click();
    await expect(page.locator('#password-status')).toContainText('Te enviamos un enlace a ana@example.com');
    expect(server.calls.find(({ key }) => key === 'POST /api/auth/forgot').body).toEqual({ email: 'ana@example.com' });
});

test('perfil: salir con cambios sin guardar pregunta, y quedarse conserva lo escrito', async ({ page }) => {
    await openCampus(page, '#profile');
    await page.locator('#profile-bio').fill('Guía de campo');
    const answer = await answerAsk(page);
    answer.accept = false;
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect.poll(() => answer.asked.length).toBe(1);
    await expect(page).toHaveURL(/#profile$/);
    await expect(page.locator('#profile-bio')).toHaveValue('Guía de campo');
    answer.accept = true;
    await page.locator('#campus-nav a[data-view="inicio"]').click();
    await expect(page.locator('.campus-hello')).toBeVisible();
    // Sin cambios no se pregunta.
    await page.locator('#campus-user .campus-user-link').click();
    await page.locator('#campus-account-menu a[href="#profile"]').click();
    await page.locator('#campus-nav a[data-view="cursos"]').click();
    await expect(page.locator('#view-title')).toHaveText('Mis cursos');
    expect(answer.asked).toHaveLength(2);
});

test('perfil: sin cambios de verdad no se pregunta, aunque el navegador rellene la contraseña o se deje todo como estaba', async ({ page }) => {
    await openCampus(page, '#profile');
    const answer = await answerAsk(page);
    const [bio, first, country, status] = ['#profile-bio', '#account-first', '#account-country', '#profile-status'].map((id) => page.locator(id));
    const leave = async () => {
        expect(await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; })).toBe(false);
        await page.locator('#campus-nav a[data-view="cursos"]').click();
        await expect(page.locator('#view-title')).toHaveText('Mis cursos');
        expect(answer.asked).toHaveLength(0);
        await page.locator('#campus-nav a[data-view="perfil"]').click();
        await expect(bio).toBeVisible();
    };
    // El navegador rellena la contraseña guardada, y los campos con lo mismo que ya tenían.
    await page.locator('#password-current').fill('Anterior-2026');
    await page.evaluate(() => { for (const input of document.querySelectorAll('#profile-form :is(input:not([type="file"]), select, textarea), #account-form :is(input, select)')) input.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect(page.locator('#profile-discard')).toBeDisabled();
    await expect(page.locator('#password-status')).toHaveText('');
    await leave();
    // Escribir y volver a dejarlo igual.
    const [name, place] = [await first.inputValue(), await country.inputValue()];
    await bio.fill('Hola');
    await expect(status).toHaveText('Tienes cambios sin guardar.');
    await bio.fill('');
    await expect(status).not.toHaveText('Tienes cambios sin guardar.');
    await first.fill('Otra');
    await first.fill(name);
    await country.selectOption('MX');
    await country.selectOption(place);
    await leave();
    // Un cambio de verdad sí pregunta: en la cuenta y con una contraseña nueva a medias.
    answer.accept = true;
    for (const [index, change] of [() => first.fill('Otra'), () => page.locator('#password-new').fill('Nueva-Clave')].entries()) {
        await change();
        await page.locator('#campus-nav a[data-view="cursos"]').click();
        await expect.poll(() => answer.asked.length).toBe(index + 1);
        await expect(page.locator('#view-title')).toHaveText('Mis cursos');
        await page.locator('#campus-nav a[data-view="perfil"]').click();
        await expect(bio).toBeVisible();
    }
});

test('con servidor los textos dicen que se guarda en la cuenta; en la demostración, en el navegador', async ({ page, browser }) => {
    await openCampus(page, '#profile');
    await expect(page.locator('#profile-photo-hint')).toContainText('se guarda en tu cuenta');
    await expect(page.locator('#profile-name-hint')).toContainText('Datos de la cuenta');
    for (const hash of ['#progress', '#notes']) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator('.campus-page-head .campus-sub')).toContainText('en tu cuenta');
        await expect(main(page)).not.toContainText('en este navegador');
    }
    for (const [hash, place] of [['#favorites', '.campus-page-head .campus-sub'], ['#calendar', '#cal-plan .campus-sub']]) {
        await page.goto(`/campus.html${hash}`);
        await expect(page.locator(place).first()).toContainText('en tu cuenta');
    }
    const demo = await browser.newPage({ storageState: { cookies: [], origins: [] } });
    await openDemo(demo, '#profile', { 'solara-language': '["es"]', 'solara-referral-off': 'pruebas' });
    await expect(demo.locator('#profile-photo-hint')).toContainText('no se sube a ningún servidor');
    await expect(demo.locator('#account-form, #password-form')).toHaveCount(0);
    for (const [hash, place] of [['#favorites', '.campus-page-head .campus-sub'], ['#calendar', '#cal-plan .campus-sub']]) {
        await demo.goto(`/campus.html${hash}`);
        await expect(demo.locator(place).first()).toContainText('solo en este navegador');
        await expect(demo.locator(place).first()).not.toContainText('cuenta');
    }
    await demo.close();
});

test('borrar la actividad la deja vacía en la cuenta, no como pendiente de subir', async ({ page }) => {
    const server = await openCampus(page, '#progress', { state: { ...finished, 'solara-demo-log': JSON.stringify([{ type: 'lesson', course: 'campo', lesson: 0, at: Date.now() }]) } });
    await answerAsk(page);
    await page.locator('#activity-reset').click();
    await expect.poll(() => server.state['solara-demo-log']).toBe('[]');
    expect(JSON.parse(server.state['solara-demo-progress'])).toHaveLength(2);
});

// ── Inicio: avisos ───────────────────────────────────────────────────────────────────────

test('avisos del campus: novedades reales de la cuenta, que se pueden ocultar', async ({ page }) => {
    const server = await openCampus(page, '#home', {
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
    // En la misma pestaña entra otra cuenta: a ella no se le oculta nada.
    server.user = { ...server.user, id: 'cuenta-2' };
    await page.reload();
    await expect(notices).toContainText('Certificado emitido');
});

test('Mis notas: se filtran por tipo y «Nueva nota» lleva al cuaderno del curso en marcha', async ({ page }) => {
    await openCampus(page, '#notes', { enrollments: [owned('campo'), owned('biodiversidad')], state: { ...progress('campo:0'), [NOTES]: JSON.stringify({ campo: 'Llevar botas' }) } });
    const kind = (name) => page.locator(`[data-notes-kind="${name}"]`);
    await kind('marks').click();
    await expect(kind('marks')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#note-campo')).toBeHidden();
    await expect(page.locator('#notes-empty')).toContainText('Todavía no tienes marcas de video');
    await kind('book').click();
    await expect(page.locator('#note-campo')).toBeVisible();
    await expect(page.locator('#notes-empty')).toBeHidden();
    await page.locator('#notes-q').fill('zzz');
    await expect(page.locator('#notes-empty')).toHaveText('Ninguna nota coincide con la búsqueda.');
    await page.getByRole('button', { name: 'Nueva nota' }).click();
    await expect(kind('all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#notes-q')).toHaveValue('');
    await expect(page.locator('#note-campo')).toBeFocused();
});

test('se puede preguntar al equipo por un pedido o un curso, y el curso dice qué falta para terminarlo', async ({ page }) => {
    await openCampus(page, '#billing', { state: progress('campo:0') });
    await expect(page.getByRole('link', { name: /^Preguntar por este pedido/ })).toHaveAttribute('href', '#chat/order/SOL-0001');
    await expect(page.locator('#campus-main').getByRole('link', { name: /^Editar/ })).toHaveAttribute('href', '#profile');
    await page.goto('/campus.html#catalog/campo');
    await expect(page.getByRole('link', { name: 'Preguntar al equipo' })).toHaveAttribute('href', '#chat/course/campo');
    await expect(page.locator('.course-need')).toContainText('Llevas 1 de 2.');
    await page.goto('/campus.html#certificates');
    await expect(page.locator('#campus-main').getByRole('link', { name: 'Ver mi historial académico y mi constancia' })).toHaveAttribute('href', '#record');
    await page.goto('/campus.html#profile');
    await expect(page.locator('#sessions-card')).toBeVisible();
});

test('quien acaba de llegar ve los primeros pasos y los cursos con matrícula abierta', async ({ page }) => {
    await openCampus(page, '', { enrollments: [], purchases: [] });
    await expect(page.locator('.home-steps li')).toHaveCount(4);
    // Los cursos no tienen fechas de entrega: el calendario muestra los días que eligió la persona.
    await expect(page.locator('.home-steps li').nth(2)).toContainText('El calendario te muestra los días que elegiste para estudiar.');
    await expect(page.getByRole('heading', { name: 'Cursos con matrícula abierta' })).toBeVisible();
    await expect(page.locator('.reco-why')).toHaveCount(0);
});

test('la Ayuda del campus tiene lugar para escribir y no tapa el encabezado', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openCampus(page);
    for (const hash of ['inicio', 'curso/campo/1']) {
        await page.goto(`/campus.html?en=${hash.length}#${hash}`);
        await page.locator('.campus-help').click();
        const [box, bar] = [await page.locator('#solara-help-panel').boundingBox(), await page.locator('.campus-top:visible, .aula-bar:visible').first().boundingBox()];
        expect(box.height, hash).toBeGreaterThan(500);
        expect(box.y, hash).toBeGreaterThanOrEqual(bar.y + bar.height);
    }
});

test('el menú deja a la vista la sección en la que se está y «Cerrar sesión»', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 657 });
    await openCampus(page, '#billing');
    await expect(page.locator('#campus-nav a[aria-current="page"]')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#campus-logout')).toBeInViewport({ ratio: 1 });
    const [link, foot] = [await page.locator('#campus-nav a[aria-current="page"]').boundingBox(), await page.locator('.campus-side-foot').boundingBox()];
    expect(link.y + link.height).toBeLessThanOrEqual(foot.y);
});

// ── Presentación y teclado ───────────────────────────────────────────────────────────────

test('con la letra más grande nada empuja el campus hacia un lado', async ({ page }) => {
    await openCampus(page, '#home', {
        state: { ...progress('campo:0'), 'solara-demo-favorites': JSON.stringify(['campo', 'biodiversidad']) },
        notices: [notice(2, 'Encuentro en vivo con todo el grupo', { eventOn: '2027-01-28', eventTime: '18:30' })],
        rewards: { balance: 195, reviewed: [], earned: {}, history: [{ id: 7, amount: 195, reason: 'purchase', reference: 'SOL-20261223-7L6LCX', date: new Date().toISOString() }] }
    }, { 'solara-a11y': JSON.stringify({ scale: 150 }) });
    for (const [width, scale] of [[1024, 150], [1280, 150], [390, 175], [320, 175]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { localStorage.setItem('solara-a11y', JSON.stringify({ scale: value })); }, scale);
        for (const hash of ['inicio', 'notificaciones', 'cursos', 'progreso', 'certificados', 'catalogo', 'catalogo/campo', 'favoritos', 'notas', 'perfil', 'creditos', 'pagos', 'curso/campo/1']) {
            await page.goto(`/campus.html?ancho=${width}#${hash}`);
            await expect(page.locator('#view-title')).toBeVisible();
            expect(await overflow(page), `${hash} a ${width} px y ${scale} %`).toBeLessThanOrEqual(1);
        }
    }
});

test('en el celular, el menú cerrado no recibe el foco, y al abrirlo lo de atrás tampoco', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openCampus(page);
    const skip = page.locator('.skip');
    await skip.focus();
    expect(await contrast(skip)).toBeGreaterThan(4.5);
    await page.keyboard.press('Tab');
    await expect(page.locator('.campus-top-home')).toBeFocused(); // después de «Ir al contenido» sigue la barra de arriba
    await page.locator('#campus-more').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#campus-side')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement.closest('#campus-side')))).toBe(true);
    expect(await page.locator('.campus-body').evaluate((node) => node.inert)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#campus-more')).toBeFocused();
    expect(await page.locator('.campus-body').evaluate((node) => node.inert)).toBe(false);
});

test('los días que faltan de la semana y el avatar salvia se leen bien', async ({ page }) => {
    await openCampus(page, '#profile');
    expect(await contrast(page.locator('.color-swatch[data-color="sage"] > span[aria-hidden]'))).toBeGreaterThan(4.5);
    await page.goto('/campus.html#home');
    const opacity = await page.locator('.week-days li').evaluateAll((days) => days.map((day) => getComputedStyle(day).opacity));
    expect(new Set(opacity)).toEqual(new Set(['1']));
});

test('el mapa de días se recorre con el teclado y dice el detalle', async ({ page }) => {
    await openCampus(page, '#progress');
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
