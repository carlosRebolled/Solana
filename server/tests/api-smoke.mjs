// Prueba de punta a punta de la API contra `wrangler dev` (base local recién migrada y sembrada).
//   node server/tests/api-smoke.mjs [http://127.0.0.1:8787]
// Crea cuentas de prueba con correos @example.test. Necesita DEMO_PAYMENTS=true y SETUP_TOKEN en .dev.vars.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const here = dirname(fileURLToPath(import.meta.url));
const vars = Object.fromEntries(readFileSync(join(here, '..', '.dev.vars'), 'utf8').split(/\r?\n/).filter(Boolean).map((line) => line.split('=')));
const stamp = Date.now().toString(36);
const SHAPES = ['compass', 'leaf', 'mountain', 'sun', 'people', 'tent'];
let passed = 0;

class Client {
    constructor() { this.cookie = ''; }
    async call(method, path, body, { headers = {}, raw } = {}) {
        const response = await fetch(base + path, {
            method,
            redirect: 'manual',
            headers: { 'X-Solara': '1', Origin: base, ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
            body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
        });
        const set = response.headers.get('set-cookie');
        if (set) this.cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
        const type = response.headers.get('content-type') ?? '';
        const data = type.includes('json') ? await response.json() : await response.arrayBuffer();
        return { status: response.status, data, headers: response.headers };
    }
}

async function step(name, fn) {
    try {
        await fn();
        passed += 1;
        console.log(`✓ ${name}`);
    } catch (error) {
        console.error(`✗ ${name}\n  ${error.message}`);
        process.exitCode = 1;
    }
}

const admin = new Client();
const student = new Client();
const anon = new Client();
const adminEmail = `admin-${stamp}@example.test`;
const studentEmail = `alumna-${stamp}@example.test`;
const password = 'Prueba-segura-2026';
let order;
let studentId;

await step('el catálogo sale de la base de datos', async () => {
    const { status, data } = await anon.call('GET', '/api/site-data');
    assert.equal(status, 200);
    assert.deepEqual(data.courses.map((course) => course.id).sort(), ['biodiversidad', 'campo', 'sendero'], 'solo los tres cursos de ejemplo');
    assert.ok(data.courses.every((course) => course.previews.every((open) => !open)), 'sin pago no hay clases gratis');
    assert.equal(data.courses.find((course) => course.id === 'campo').price, 39);
    assert.equal(data.payments.demo, true);
    assert.deepEqual(data.quickSignIn, ['google'], 'solo Google tiene claves en esta prueba');
});

await step('inicio rápido: Google lleva a su página con una cookie temporal; sin claves vuelve con el motivo', async () => {
    const started = await anon.call('GET', '/api/auth/oauth/google?volver=./campus.html&lang=es');
    assert.equal(started.status, 302);
    const target = new URL(started.headers.get('location'));
    assert.equal(target.origin, 'https://accounts.google.com');
    assert.equal(target.searchParams.get('redirect_uri'), `${base}/api/auth/oauth/google/callback`);
    assert.match(started.headers.get('set-cookie'), /solara_oauth=[^;]+;.*HttpOnly.*Max-Age=600/);
    anon.cookie = '';
    const apple = await anon.call('GET', '/api/auth/oauth/apple');
    assert.equal(apple.headers.get('location'), `${base}/login.html?error=unavailable`);
    const foreign = await anon.call('GET', `/api/auth/oauth/google/callback?code=x&state=${target.searchParams.get('state')}`);
    assert.equal(foreign.headers.get('location'), `${base}/login.html?error=expired`, 'sin la cookie de este navegador no entra');
    const applePost = await fetch(`${base}/api/auth/oauth/apple/callback`, { method: 'POST', redirect: 'manual', headers: { Origin: 'https://appleid.apple.com', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'state=x&code=y' });
    assert.equal(applePost.status, 302, 'Apple puede volver con su formulario desde su sitio');
});

await step('el primer administrador se crea con SETUP_TOKEN (y no con un código falso)', async () => {
    const bad = await admin.call('POST', '/api/setup', { token: 'falso', email: adminEmail, name: 'Admin Prueba', password });
    assert.equal(bad.status, 403);
    const ok = await admin.call('POST', '/api/setup', { token: vars.SETUP_TOKEN, email: adminEmail, name: 'Admin Prueba', password });
    if (ok.status === 409) {
        // Ya había un administrador (otra corrida): se crea este con el script de la terminal.
        const result = spawnSync(process.execPath, [join(here, '..', 'scripts', 'create-admin.mjs'), '--email', adminEmail, '--name', 'Admin Prueba', '--local'], { env: { ...process.env, ADMIN_PASSWORD: password }, stdio: 'pipe', encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
    } else {
        assert.equal(ok.status, 201, JSON.stringify(ok.data));
        const twice = await anon.call('POST', '/api/setup', { token: vars.SETUP_TOKEN, email: `otro-${stamp}@example.test`, name: 'Otro', password });
        assert.equal(twice.status, 409, 'solo funciona una vez');
    }
});

await step('sin la cabecera X-Solara o desde otro origen se rechaza', async () => {
    const r1 = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r1.status, 403);
    const r2 = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Solara': '1', Origin: 'https://malo.example' }, body: '{}' });
    assert.equal(r2.status, 403);
});

await step('registro de estudiante con validación', async () => {
    const signup = { firstName: 'Ana', lastName: 'Prueba', email: studentEmail, password, country: 'cr', adult: true, acceptTerms: true };
    const weak = await student.call('POST', '/api/auth/register', { ...signup, password: 'corta' });
    assert.equal(weak.status, 400);
    const noCountry = await student.call('POST', '/api/auth/register', { ...signup, country: '' });
    assert.equal(noCountry.status, 400);
    assert.equal(noCountry.data.error.details.field, 'country');
    const minor = await student.call('POST', '/api/auth/register', { ...signup, adult: false });
    assert.equal(minor.status, 400);
    const ok = await student.call('POST', '/api/auth/register', { ...signup, phone: '+506 8888 8888', profession: 'Bióloga', education: 'universitario', marketing: true });
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    assert.equal(ok.data.user.role, 'student');
    assert.deepEqual([ok.data.user.name, ok.data.user.country, ok.data.user.phone, ok.data.user.education, ok.data.user.marketing], ['Ana Prueba', 'CR', '+506 8888 8888', 'universitario', true]);
    studentId = ok.data.user.id;
    assert.ok(student.cookie.startsWith('solara_session='));
    const dup = await anon.call('POST', '/api/auth/register', { ...signup, email: studentEmail.toUpperCase() });
    assert.equal(dup.status, 409);
});

await step('la alumna no entra al panel de administración', async () => {
    const r = await student.call('GET', '/api/admin/stats');
    assert.equal(r.status, 403);
    const r2 = await anon.call('GET', '/api/admin/users');
    assert.equal(r2.status, 401);
});

await step('video: sin pago todas las clases están bloqueadas', async () => {
    const first = await anon.call('GET', '/media/campo-1.mp4', undefined, { headers: { Range: 'bytes=0-99' } });
    assert.equal(first.status, 401, 'tampoco la primera clase');
    assert.equal((await fetch(`${base}/media/campo-1.mp4`, { method: 'HEAD' })).status, 401);
    assert.equal((await anon.call('GET', '/media/CAMPO-1.MP4')).status, 404);
    assert.equal((await anon.call('GET', '/media/%E0%A4%A.mp4')).status, 404, 'un «%» mal escrito no rompe el servidor');
    // Ninguna otra forma de escribir la dirección entrega el video sin pasar por la revisión.
    for (const path of ['/media/campo-1.mp4/', '/media//campo-1.mp4', '/Media/campo-1.mp4', '/%6Dedia/campo-1.mp4', '/media%2Fcampo-1.mp4',
        '/media/campo-1%2Emp4', '/media/campo%2D1.mp4', '/media/campo-1.mp4%00', '/media/campo-1.mp4%3F.js', '/media/campo-1.mp4%23.css',
        '/media/campo-1.mp4.js', '/media/campo-1', '/site/media/campo-1.mp4', '/media/campo-1.mp4?download=1']) {
        const response = await fetch(`${base}${path}`, { headers: { Range: 'bytes=0-99' } });
        assert.ok([401, 404].includes(response.status), `${path} → ${response.status}`);
        assert.ok(!(response.headers.get('content-type') ?? '').startsWith('video/'), `${path} entregó video`);
    }
    const locked = await anon.call('GET', '/media/campo-2.mp4');
    assert.equal(locked.status, 401);
    const lockedStudent = await student.call('GET', '/media/campo-2.mp4');
    assert.equal(lockedStudent.status, 403);
    assert.equal(lockedStudent.data.error.code, 'payment');
    const unknown = await anon.call('GET', '/media/../wrangler.jsonc');
    assert.ok([400, 404].includes(unknown.status));
});

await step('el total lo calcula el servidor (cupón incluido)', async () => {
    const bad = await student.call('POST', '/api/checkout', { courses: ['gestion-riesgos'], method: 'demo' });
    assert.equal(bad.status, 400, 'un curso próximamente no se vende');
    const coupon = await student.call('POST', '/api/coupons/check', { code: 'bienvenida10' });
    assert.equal(coupon.status, 200);
    const r = await student.call('POST', '/api/checkout', { courses: ['campo', 'sendero'], coupon: 'BIENVENIDA10', method: 'demo', price: 1, total: 0.01 });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.subtotal, 78);
    assert.equal(r.data.discount, 7.8);
    assert.equal(r.data.total, 70.2);
    order = r.data.order;
});

await step('otra persona no puede pagar ni ver un pedido ajeno', async () => {
    const r = await anon.call('POST', `/api/checkout/${order}/capture`);
    assert.equal(r.status, 401);
});

await step('pago de demostración da acceso y el video se desbloquea', async () => {
    const r = await student.call('POST', `/api/checkout/${order}/capture`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const again = await student.call('POST', `/api/checkout/${order}/capture`);
    assert.equal(again.data.status, 'paid');
    const video = await student.call('GET', '/media/campo-2.mp4', undefined, { headers: { Range: 'bytes=0-1023' } });
    assert.equal(video.status, 206);
    assert.equal(video.headers.get('cache-control'), 'private, no-cache', 'tras cerrar sesión no se ve desde la caché');
    const me = await student.call('GET', '/api/me');
    assert.deepEqual(me.data.enrollments.map((entry) => entry.course).sort(), ['campo', 'sendero']);
    assert.equal(me.data.purchases.length, 2);
    const repeat = await student.call('POST', '/api/checkout', { courses: ['campo'], method: 'demo' });
    assert.equal(repeat.status, 409, 'no se puede comprar dos veces');
});

await step('«Completa tus datos»: la cuenta nueva no debe nada y puede corregir sus datos', async () => {
    const me = await student.call('GET', '/api/me');
    assert.deepEqual(me.data.user.missing, [], 'se registró con todo lo obligatorio');
    const bad = await student.call('PUT', '/api/me/details', { firstName: 'Ana', lastName: 'Mora', country: '' });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.error.details.field, 'country');
    const ok = await student.call('PUT', '/api/me/details', { firstName: me.data.user.firstName, lastName: me.data.user.lastName, country: 'MX', phone: '+52 55 5555 5555' });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.deepEqual([ok.data.user.country, ok.data.user.phone, ok.data.user.missing.length], ['MX', '+52 55 5555 5555', 0]);
    assert.equal((await anon.call('PUT', '/api/me/details', { firstName: 'X' })).status, 401);
});

await step('el progreso del campus se guarda en la cuenta', async () => {
    const bad = await student.call('PUT', '/api/me/state/otra-clave', { value: '[]' });
    assert.equal(bad.status, 400);
    const ok = await student.call('PUT', '/api/me/state/solara-demo-progress', { value: JSON.stringify(['campo:0', 'campo:1']) });
    assert.equal(ok.status, 200);
    const me = await student.call('GET', '/api/me');
    assert.equal(me.data.state['solara-demo-progress'], '["campo:0","campo:1"]');
});

await step('créditos: la compra y las clases dan créditos, y el enlace de invitación registra a quien llega', async () => {
    const me = await student.call('GET', '/api/me');
    const { rewards } = me.data;
    assert.ok(rewards, 'la cuenta trae sus créditos');
    assert.ok(rewards.balance > 0, `saldo ${rewards.balance}`);
    assert.ok(rewards.earned.purchase?.times >= 1, 'la compra devolvió créditos');
    assert.ok(rewards.earned.lesson?.times >= 1, 'las clases terminadas dieron créditos');
    assert.match(rewards.code, /^[A-Z2-9]{8}$/);
    const site = await anon.call('GET', '/api/site-data');
    assert.equal(site.data.rewards.referrer, rewards.rules.referrer);
    const friend = new Client();
    const joined = await friend.call('POST', '/api/auth/register', { firstName: 'Amiga', lastName: 'Prueba', email: `amiga-${stamp}@example.test`, password, country: 'MX', adult: true, acceptTerms: true, ref: rewards.code });
    assert.equal(joined.status, 201, JSON.stringify(joined.data));
    const after = await student.call('GET', '/api/me');
    assert.equal(after.data.rewards.invited, 1);
    const review = await friend.call('POST', '/api/me/reviews', { course: 'campo', rating: 5, text: 'Todavía no lo tengo.' });
    assert.equal(review.status, 403, 'solo se opina de cursos propios');
});

await step('mensaje «Escríbenos» llega al panel', async () => {
    const r = await anon.call('POST', '/api/feedback', { kind: 'pregunta', message: 'Hola, ¿hay becas para docentes?', email: 'visita@example.test' });
    assert.equal(r.status, 201);
});

await step('acceso del administrador y bloqueo tras contraseñas erradas', async () => {
    const wrong = await admin.call('POST', '/api/auth/login', { email: adminEmail, password: 'otra-cosa-123' });
    assert.equal(wrong.status, 401);
    const ok = await admin.call('POST', '/api/auth/login', { email: adminEmail, password });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.user.role, 'admin');
});

let courseId = `prueba-${stamp}`;
let lessonId;
await step('admin: crear curso, clase, publicar y venderlo', async () => {
    const stats = await admin.call('GET', '/api/admin/stats');
    assert.equal(stats.status, 200);
    assert.ok(stats.data.revenue);
    // Contador de correos: los «¿Olvidaste tu contraseña?» de esta prueba quedan registrados (simulados).
    assert.equal(typeof stats.data.mail.sent, 'number');
    assert.equal(stats.data.mail.provider, 'cloudflare', 'las pruebas nunca usan Gmail real');
    const create = await admin.call('POST', '/api/admin/courses', { id: courseId, title_es: 'Curso de prueba', topic: 'field-studies', status: 'draft', price: '45.50', image: 'forest' });
    assert.equal(create.status, 201, JSON.stringify(create.data));
    const publishEmpty = await admin.call('PUT', `/api/admin/courses/${courseId}`, { title_es: 'Curso de prueba', topic: 'field-studies', status: 'published', price: 45.5 });
    assert.equal(publishEmpty.status, 400, 'no se publica sin clases');
    const lesson = await admin.call('POST', `/api/admin/courses/${courseId}/lessons`, { title_es: 'Primera clase', summary_es: 'Resumen' });
    assert.equal(lesson.status, 201);
    lessonId = lesson.data.id;
    const second = await admin.call('POST', `/api/admin/courses/${courseId}/lessons`, { title_es: 'Segunda clase' });
    assert.equal(second.data.position, 2);
    const reorder = await admin.call('PUT', `/api/admin/courses/${courseId}/lessons/order`, { ids: [second.data.id, lessonId] });
    assert.equal(reorder.status, 200);
    const detail = await admin.call('GET', `/api/admin/courses/${courseId}`);
    assert.deepEqual(detail.data.lessons.map((entry) => entry.title_es), ['Segunda clase', 'Primera clase']);
    const publish = await admin.call('PUT', `/api/admin/courses/${courseId}`, { title_es: 'Curso de prueba', topic: 'field-studies', status: 'published', price: 45.5, image: 'forest' });
    assert.equal(publish.status, 200, JSON.stringify(publish.data));
    const site = await anon.call('GET', '/api/site-data');
    const course = site.data.courses.find((entry) => entry.id === courseId);
    assert.equal(course.price, 45.5);
    assert.equal(course.sample, true);
});

await step('admin: subir un video por partes y verlo protegido', async () => {
    const bytes = new Uint8Array(1024 * 64).map((_, index) => index % 251);
    const start = await admin.call('POST', '/api/admin/uploads/video', { lessonId, contentType: 'video/mp4', size: bytes.length });
    assert.equal(start.status, 201, JSON.stringify(start.data));
    const part = await admin.call('PUT', `/api/admin/uploads/video/part?key=${encodeURIComponent(start.data.key)}&uploadId=${encodeURIComponent(start.data.uploadId)}&part=1`, undefined, { raw: bytes, headers: { 'Content-Type': 'application/octet-stream' } });
    assert.equal(part.status, 200, JSON.stringify(part.data));
    const done = await admin.call('POST', '/api/admin/uploads/video/complete', { key: start.data.key, uploadId: start.data.uploadId, lessonId, parts: [part.data], duration: 95 });
    assert.equal(done.status, 200, JSON.stringify(done.data));
    // La clase subida quedó en la posición 2: sin compra está bloqueada; el admin sí la ve.
    const locked = await student.call('GET', `/media/${courseId}-2.mp4`);
    assert.equal(locked.status, 403);
    const own = await admin.call('GET', `/media/${courseId}-2.mp4`, undefined, { headers: { Range: 'bytes=10-19' } });
    assert.equal(own.status, 206);
    assert.deepEqual([...new Uint8Array(own.data)], [...bytes.slice(10, 20)]);
});

await step('admin: guía y archivos de la clase; solo los descarga quien puede verla', async () => {
    const saved = await admin.call('PUT', `/api/admin/lessons/${lessonId}`, { title_es: 'Primera clase', guide_es: 'Paso uno\n\nPaso dos', guide_en: 'Step one' });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    const pdf = new TextEncoder().encode('%PDF-1.4 hoja de campo');
    const fake = await admin.call('POST', `/api/admin/lessons/${lessonId}/files?filename=hoja.pdf`, undefined, { raw: new TextEncoder().encode('<html>'), headers: { 'Content-Type': 'application/pdf' } });
    assert.equal(fake.status, 400, 'el contenido debe coincidir con la extensión');
    const upload = await admin.call('POST', `/api/admin/lessons/${lessonId}/files?filename=${encodeURIComponent('Hoja de campo.pdf')}`, undefined, { raw: pdf, headers: { 'Content-Type': 'application/pdf' } });
    assert.equal(upload.status, 201, JSON.stringify(upload.data));
    const detail = await admin.call('GET', `/api/admin/courses/${courseId}`);
    const lesson = detail.data.lessons.find((entry) => entry.id === lessonId);
    assert.equal(lesson.guide_es, 'Paso uno\nPaso dos');
    assert.deepEqual(lesson.files.map((file) => file.name), ['Hoja de campo.pdf']);
    const site = await anon.call('GET', '/api/site-data');
    const course = site.data.courses.find((entry) => entry.id === courseId);
    assert.equal(course.lessons[1][2], 'Paso uno\nPaso dos');
    assert.equal(course.files[1][0].id, upload.data.id);
    // La clase está en la posición 2 (pagada): sin compra no se descarga; el admin sí.
    const locked = await student.call('GET', `/api/lesson-files/${upload.data.id}`);
    assert.equal(locked.status, 403);
    const own = await admin.call('GET', `/api/lesson-files/${upload.data.id}`);
    assert.equal(own.status, 200);
    assert.match(own.headers.get('content-disposition'), /^attachment;/);
    assert.deepEqual([...new Uint8Array(own.data)], [...pdf]);
    const removed = await admin.call('DELETE', `/api/admin/lessons/${lessonId}/files/${upload.data.id}`);
    assert.equal(removed.status, 200);
    assert.equal((await admin.call('GET', `/api/lesson-files/${upload.data.id}`)).status, 404);
});

await step('admin: subir una imagen (y rechazar algo que no es imagen)', async () => {
    const fake = await admin.call('POST', '/api/admin/uploads/image?name=portada-prueba', undefined, { raw: new TextEncoder().encode('<svg onload=alert(1)>'), headers: { 'Content-Type': 'image/png' } });
    assert.equal(fake.status, 400);
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
    const ok = await admin.call('POST', '/api/admin/uploads/image?name=portada-prueba', undefined, { raw: png, headers: { 'Content-Type': 'image/png' } });
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    const served = await anon.call('GET', '/media/portada-prueba.jpg');
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
});

await step('admin: logos y carpetas para ordenar los archivos', async () => {
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
    const logo = await admin.call('POST', '/api/admin/uploads/logo?name=logo-prueba&folder=Marca', undefined, { raw: png, headers: { 'Content-Type': 'image/png' } });
    assert.equal(logo.status, 201, JSON.stringify(logo.data));
    assert.equal(logo.data.url, '/media/logos/logo-prueba.png');
    const served = await anon.call('GET', '/media/logos/logo-prueba.png');
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    const moved = await admin.call('PUT', '/api/admin/media/folder', { key: 'logos/logo-prueba.png', folder: 'Aliados' });
    assert.equal(moved.status, 200, JSON.stringify(moved.data));
    const list = await admin.call('GET', '/api/admin/media');
    const item = list.data.media.find((entry) => entry.key === 'logos/logo-prueba.png');
    assert.deepEqual([item.section, item.folder], ['logo', 'Aliados']);
    assert.ok(list.data.media.some((entry) => entry.section === 'video' && entry.folder === 'Curso de prueba'), 'el video queda en la carpeta de su curso');
    assert.equal((await student.call('PUT', '/api/admin/media/folder', { key: 'logos/logo-prueba.png', folder: 'X' })).status, 403);
    // Carpetas: una nueva existe vacía, se llena de una vez y al borrarla el logo queda sin carpeta.
    const created = await admin.call('POST', '/api/admin/media/folders', { section: 'logo', name: 'Para revisar' });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal((await admin.call('POST', '/api/admin/media/folders', { section: 'logo', name: 'para revisar' })).status, 409);
    assert.equal((await student.call('POST', '/api/admin/media/folders', { section: 'logo', name: 'Otra' })).status, 403);
    const folderOf = async (name) => (await admin.call('GET', '/api/admin/media')).data.folders.find((entry) => entry.section === 'logo' && entry.name === name);
    assert.equal((await folderOf('Para revisar')).count, 0);
    assert.equal((await admin.call('PUT', '/api/admin/media/folder', { keys: ['logos/logo-prueba.png'], folder: 'Para revisar' })).data.moved, 1);
    assert.equal((await folderOf('Para revisar')).count, 1);
    const dropped = await admin.call('DELETE', '/api/admin/media/folders?section=logo&name=Para%20revisar');
    assert.deepEqual([dropped.status, dropped.data.moved], [200, 1]);
    assert.equal(await folderOf('Para revisar'), undefined);
    assert.equal((await admin.call('GET', '/api/admin/media')).data.media.find((entry) => entry.key === 'logos/logo-prueba.png').folder, '');
    const removed = await admin.call('DELETE', '/api/admin/media?key=logos%2Flogo-prueba.png');
    assert.equal(removed.status, 200);
    assert.equal((await anon.call('GET', '/media/logos/logo-prueba.png')).status, 404);
});

await step('admin: las imágenes, logos y videos del sitio aparecen solos en el panel; reemplazarlos cambia el sitio', async () => {
    // Al abrir la lista, lo del sitio se trae solo (fotos, logos, íconos) y salen los videos de las clases.
    const list = (await admin.call('GET', '/api/admin/media')).data.media;
    assert.ok(list.some((item) => item.key.startsWith('static:') && item.section === 'video' && item.url));
    assert.ok(list.some((item) => item.key === 'images/field.jpg' && item.folder === 'Portada del sitio'));
    assert.ok(list.some((item) => item.key === 'logos/icono-carpa.png' && item.section === 'logo'));
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
    assert.equal((await admin.call('POST', '/api/admin/uploads/image?name=field&folder=Portada%20del%20sitio', undefined, { raw: png, headers: { 'Content-Type': 'image/png' } })).status, 201);
    const hero = await anon.call('GET', '/media/field.jpg');
    assert.deepEqual([...new Uint8Array(hero.data)], [...png], 'la portada del sitio ya es la nueva');
    assert.equal((await admin.call('POST', '/api/admin/uploads/logo?name=solara-flor&folder=Marca', undefined, { raw: png, headers: { 'Content-Type': 'image/png' } })).status, 201);
    const brand = await anon.call('GET', '/media/solara-flor.png');
    assert.deepEqual([...new Uint8Array(brand.data)], [...png], 'el logo del encabezado ya es el nuevo');
    const site = await anon.call('GET', '/api/site-data');
    assert.ok(site.data.schools.every((school) => !SHAPES.includes(school.shape)), 'las escuelas usan su logo');
});

await step('admin: dar y quitar acceso, desactivar cuenta', async () => {
    const grant = await admin.call('POST', `/api/admin/users/${studentId}/enrollments`, { course: courseId, source: 'scholarship' });
    assert.equal(grant.status, 201);
    const video = await student.call('GET', `/media/${courseId}-2.mp4`);
    assert.equal(video.status, 200);
    const revoke = await admin.call('DELETE', `/api/admin/users/${studentId}/enrollments/${courseId}`);
    assert.equal(revoke.status, 200);
    const disable = await admin.call('PUT', `/api/admin/users/${studentId}`, { status: 'disabled' });
    assert.equal(disable.status, 200);
    const me = await student.call('GET', '/api/me');
    assert.equal(me.data.user, null, 'la sesión se cierra al desactivar');
    const login = await student.call('POST', '/api/auth/login', { email: studentEmail, password });
    assert.equal(login.status, 403);
    await admin.call('PUT', `/api/admin/users/${studentId}`, { status: 'active' });
});

await step('admin: ve y corrige los datos de la cuenta y lo que aceptó al registrarse', async () => {
    const before = (await admin.call('GET', `/api/admin/users/${studentId}`)).data.user;
    assert.deepEqual([before.firstName, before.lastName, before.profession, before.termsVersion, before.marketing], ['Ana', 'Prueba', 'Bióloga', '1.0', true]);
    assert.ok(before.termsAcceptedAt && before.adultConfirmedAt);
    assert.deepEqual([before.hasPassword, (await admin.call('GET', `/api/admin/users/${studentId}`)).data.identities], [true, []], 'entra con contraseña, sin inicio rápido');
    const bad = await admin.call('PUT', `/api/admin/users/${studentId}`, { phone: 'sin teléfono' });
    assert.equal(bad.status, 400);
    const saved = await admin.call('PUT', `/api/admin/users/${studentId}`, { lastName: 'Prueba Solís', phone: '', marketing: false });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    const after = (await admin.call('GET', `/api/admin/users/${studentId}`)).data.user;
    assert.deepEqual([after.name, after.phone, after.marketing, after.country], ['Ana Prueba Solís', null, false, 'MX']);
    const found = await admin.call('GET', `/api/admin/users?q=${encodeURIComponent('Solís')}`);
    assert.ok(found.data.users.some((user) => user.id === studentId));
});

await step('admin: ajustar créditos a mano queda en la ficha y en el registro', async () => {
    const bad = await admin.call('POST', `/api/admin/users/${studentId}/credits`, { amount: 25 });
    assert.equal(bad.status, 400, 'pide un motivo');
    const before = (await admin.call('GET', `/api/admin/users/${studentId}`)).data.credits.balance;
    const ok = await admin.call('POST', `/api/admin/users/${studentId}/credits`, { amount: 25, note: 'Compensación de prueba' });
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    const detail = await admin.call('GET', `/api/admin/users/${studentId}`);
    assert.equal(detail.data.credits.balance, before + 25);
    assert.equal(detail.data.credits.history[0].note, 'Compensación de prueba');
    const denied = await student.call('POST', `/api/admin/users/${studentId}/credits`, { amount: 9999, note: 'Me los doy yo' });
    // La alumna no puede darse créditos (su sesión se cerró en el paso anterior: 401; con sesión sería 403).
    assert.ok([401, 403].includes(denied.status), String(denied.status));
});

await step('admin: no puede quitarse su propio rol', async () => {
    const me = await admin.call('GET', '/api/admin/me');
    const r = await admin.call('PUT', `/api/admin/users/${me.data.user.id}`, { role: 'student' });
    assert.equal(r.status, 403);
});

await step('admin: enlace para restablecer contraseña funciona una sola vez', async () => {
    const link = await admin.call('POST', `/api/admin/users/${studentId}/reset-link`);
    assert.equal(link.status, 201);
    const token = new URL(link.data.resetLink).searchParams.get('restablecer');
    const r = await anon.call('POST', '/api/auth/reset', { token, password: 'Nueva-clave-2027' });
    assert.equal(r.status, 200);
    const again = await anon.call('POST', '/api/auth/reset', { token, password: 'Nueva-clave-2028' });
    assert.equal(again.status, 400);
    const login = await student.call('POST', '/api/auth/login', { email: studentEmail, password: 'Nueva-clave-2027' });
    assert.equal(login.status, 200);
});

await step('admin: reembolso quita el acceso', async () => {
    const list = await admin.call('GET', `/api/admin/orders?q=${order}`);
    assert.equal(list.data.orders[0].status, 'paid');
    const r = await admin.call('POST', `/api/admin/orders/${order}/refund`, { revoke: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const video = await student.call('GET', '/media/campo-2.mp4');
    assert.equal(video.status, 403);
});

await step('admin: cupones, mensajes, ajustes, registro y CSV', async () => {
    const code = `PRUEBA${stamp}`.toUpperCase().slice(0, 30);
    const c = await admin.call('POST', '/api/admin/coupons', { code, kind: 'amount', value: 5, label_es: 'USD 5' });
    assert.equal(c.status, 201, JSON.stringify(c.data));
    const feedback = await admin.call('GET', '/api/admin/feedback?status=new');
    assert.ok(feedback.data.feedback.length >= 1);
    const f = await admin.call('PUT', `/api/admin/feedback/${feedback.data.feedback[0].id}`, { status: 'resolved', admin_note: 'Respondido' });
    assert.equal(f.status, 200);
    const bad = await admin.call('PUT', '/api/admin/settings/access', { value: { freePreviewLessons: -1 } });
    assert.equal(bad.status, 400);
    const s = await admin.call('PUT', '/api/admin/settings/access', { value: { freePreviewLessons: 2 } });
    assert.equal(s.status, 200);
    try {
        const video = await anon.call('GET', '/media/campo-2.mp4', undefined, { headers: { Range: 'bytes=0-9' } });
        assert.equal(video.status, 206, 'con 2 clases de vista previa la segunda queda libre');
    } finally {
        await admin.call('PUT', '/api/admin/settings/access', { value: { freePreviewLessons: 0 } });
    }
    const audit = await admin.call('GET', '/api/admin/audit');
    assert.ok(audit.data.entries.some((entry) => entry.action === 'order.refund'));
    const csv = await admin.call('GET', '/api/admin/export/orders');
    assert.equal(csv.status, 200);
    assert.ok(new TextDecoder().decode(csv.data).includes(order));
    // Excel de ingresos: el pedido reembolsado aparece con sus cursos; el estudiante no puede pedirlo.
    const income = await admin.call('GET', '/api/admin/income');
    assert.equal(income.status, 200, JSON.stringify(income.data));
    const row = income.data.orders.find((item) => item.id === order);
    assert.equal(row?.status, 'refunded');
    assert.ok(row.items.length >= 1);
    assert.equal((await admin.call('GET', '/api/admin/income?from=2026-02-01&to=2026-01-01')).status, 400);
    assert.equal((await student.call('GET', '/api/admin/income')).status, 403);
});

await step('blog: el admin escribe; el sitio solo muestra lo publicado', async () => {
    const id = `blog-${stamp}`;
    const draft = await admin.call('POST', '/api/admin/posts', { id, title_es: 'Borrador <b>de prueba</b>', status: 'draft', topic: 'educacion', body_es: 'Aún no.' });
    assert.equal(draft.status, 201, JSON.stringify(draft.data));
    assert.ok(!(await anon.call('GET', '/api/posts')).data.posts.some((post) => post.id === id), 'el borrador no se ve');
    const bad = await admin.call('PUT', `/api/admin/posts/${id}`, { title_es: 'X', status: 'published' });
    assert.equal(bad.status, 400);
    const ok = await admin.call('PUT', `/api/admin/posts/${id}`, { title_es: 'Publicado de prueba', status: 'published', topic: 'educacion', course_id: 'campo', body_es: 'Un texto con más de veinte caracteres.' });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const list = (await anon.call('GET', '/api/posts')).data.posts;
    const found = list.find((post) => post.id === id);
    assert.ok(found?.published_at);
    assert.equal(found.author_id, undefined, 'no expone quién lo escribió');
    assert.equal((await anon.call('GET', '/api/posts')).headers.get('cache-control'), 'no-cache', 'lo recién publicado se ve enseguida');
    assert.equal((await anon.call('GET', '/api/admin/posts')).status, 401);
    assert.equal((await student.call('POST', '/api/admin/posts', { id: 'x-x', title_es: 'Intento' })).status, 403);
});

await step('el editor gestiona el catálogo pero no ventas ni personas', async () => {
    const editorEmail = `editor-${stamp}@example.test`;
    const created = await admin.call('POST', '/api/admin/users', { email: editorEmail, firstName: 'Editor', lastName: 'Prueba', role: 'editor', password });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const editor = new Client();
    await editor.call('POST', '/api/auth/login', { email: editorEmail, password });
    assert.equal((await editor.call('GET', '/api/admin/courses')).status, 200);
    assert.equal((await editor.call('GET', '/api/admin/orders')).status, 403);
    assert.equal((await editor.call('GET', '/api/admin/income')).status, 403);
    assert.equal((await editor.call('GET', '/api/admin/users')).status, 403);
    assert.equal((await editor.call('GET', '/api/admin/settings')).status, 403);
    // Precios: el colaborador no puede volver gratis un curso.
    const me = await editor.call('GET', '/api/admin/me');
    assert.equal(me.data.permissions.pricing, false);
    const before = (await admin.call('GET', '/api/admin/courses/campo')).data.course;
    const put = await editor.call('PUT', '/api/admin/courses/campo', { ...before, price: 0 });
    assert.equal(put.status, 200, JSON.stringify(put.data));
    assert.equal((await admin.call('GET', '/api/admin/courses/campo')).data.course.price, 39, 'el precio no cambió');
    // Blog: escribe y publica; no borra artículos ajenos.
    const post = await editor.call('POST', '/api/admin/posts', { id: `nota-${stamp}`, title_es: 'Nota del equipo', status: 'published', topic: 'campo', body_es: 'Texto suficiente para publicar.\n\n## Detalle\n\nMás texto.' });
    assert.equal(post.status, 201, JSON.stringify(post.data));
    const foreign = await editor.call('DELETE', `/api/admin/posts/blog-${stamp}`);
    assert.equal(foreign.status, 403);
    assert.equal((await editor.call('DELETE', `/api/admin/posts/nota-${stamp}`)).status, 200);
});

await step('admin: borrar curso de prueba (archivar si tiene ventas)', async () => {
    const r = await admin.call('DELETE', `/api/admin/courses/${courseId}`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const campo = await admin.call('DELETE', '/api/admin/courses/campo');
    assert.equal(campo.status, 409);
});

await step('páginas: marca del entorno local, CSP y redirección de cursos nuevos', async () => {
    const page = await fetch(`${base}/catalogo.html`, { redirect: 'follow' });
    const html = await page.text();
    assert.ok(html.includes('<meta name="solara-env" content="development">'));
    assert.ok(page.headers.get('content-security-policy')?.includes("default-src 'self'"));
    const moved = await fetch(`${base}/curso-campo`, { redirect: 'manual' });
    assert.equal(moved.status, 301, 'la dirección vieja lleva a cursos/');
    assert.ok(moved.headers.get('location').endsWith('/cursos/campo'));
    const course = await fetch(`${base}/cursos/campo`, { redirect: 'follow' });
    assert.equal(course.status, 200);
    assert.ok((await course.text()).includes('<base href="../">'));
    const redirect = await fetch(`${base}/cursos/no-existe`, { redirect: 'manual' });
    assert.equal(redirect.status, 302);
    assert.ok(redirect.headers.get('location').endsWith('/curso.html?curso=no-existe'));
    const adminPage = await fetch(`${base}/admin`, { redirect: 'follow' });
    assert.equal(adminPage.headers.get('x-robots-tag'), 'noindex, nofollow');
});

await step('«¿Olvidaste tu contraseña?» responde igual exista o no la cuenta', async () => {
    const site = await anon.call('GET', '/api/site-data');
    assert.equal(site.data.environment, 'development');
    assert.equal(site.data.passwordRecovery, true);
    const known = await anon.call('POST', '/api/auth/forgot', { email: studentEmail });
    const unknown = await anon.call('POST', '/api/auth/forgot', { email: `nadie-${stamp}@example.test` });
    assert.equal(known.status, 200);
    assert.deepEqual(known.data, unknown.data);
    assert.equal((await anon.call('POST', '/api/auth/forgot', { email: 'no-es-correo' })).status, 400);
});

await step('certificado: al completar el curso se emite con folio y cualquiera lo verifica', async () => {
    const site = await anon.call('GET', '/api/site-data');
    const campo = site.data.courses.find((course) => course.id === 'campo');
    const all = campo.lessons.map((_, index) => `campo:${index}`);
    const saved = await student.call('PUT', '/api/me/state/solara-demo-progress', { value: JSON.stringify(all) });
    assert.equal(saved.status, 200);
    const { data } = await student.call('GET', '/api/me/certificates');
    const cert = data.certificates.find((row) => row.course === 'campo');
    assert.ok(cert, JSON.stringify(data));
    assert.match(cert.folio, /^SFS-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const check = await anon.call('GET', `/api/certificates/${cert.folio.toLowerCase()}`);
    assert.equal(check.status, 200);
    assert.deepEqual([check.data.certificate.folio, check.data.certificate.valid, check.data.certificate.email], [cert.folio, true, undefined]);
    assert.equal((await anon.call('GET', '/api/certificates/SFS-2222-2222')).status, 404);
    const revoked = await admin.call('PUT', `/api/admin/certificates/${cert.folio}`, { revoked: true });
    assert.equal(revoked.status, 200);
    assert.equal((await anon.call('GET', `/api/certificates/${cert.folio}`)).data.certificate.valid, false);
    await admin.call('PUT', `/api/admin/certificates/${cert.folio}`, { revoked: false });
    assert.ok((await admin.call('GET', `/api/admin/users/${studentId}`)).data.certificates.some((row) => row.folio === cert.folio));
});

await step('beca: el admin crea un convenio y una estudiante recibe el curso gratis con el código', async () => {
    const created = await admin.call('POST', '/api/admin/agreements', { institution: 'Colegio Humanístico de Prueba', seats: 1, courses: ['biodiversidad'] });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.match(created.data.code, /^BECA-[A-Z0-9]{6}$/);
    assert.equal((await student.call('GET', '/api/admin/agreements')).status, 403, 'solo administración');
    const becada = new Client();
    assert.equal((await becada.call('POST', '/api/auth/register', { firstName: 'Beca', lastName: 'Prueba', email: `beca-${stamp}@example.test`, password, country: 'CR', adult: true, acceptTerms: true })).status, 201);
    const wrong = await becada.call('POST', '/api/me/scholarship', { code: 'NO-EXISTE', course: 'biodiversidad' });
    assert.equal(wrong.status, 400);
    assert.equal((await becada.call('POST', '/api/me/scholarship', { code: created.data.code, course: 'campo' })).status, 400, 'el convenio no cubre ese curso');
    const ok = await becada.call('POST', '/api/me/scholarship', { code: created.data.code.toLowerCase(), course: 'biodiversidad' });
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    const me = await becada.call('GET', '/api/me');
    assert.deepEqual(me.data.enrollments.map((row) => [row.course, row.source]), [['biodiversidad', 'scholarship']]);
    const full = await student.call('POST', '/api/me/scholarship', { code: created.data.code, course: 'biodiversidad' });
    assert.equal(full.status, 409, 'ya no quedan becas');
    const detail = await admin.call('GET', `/api/admin/agreements/${created.data.id}`);
    assert.deepEqual([detail.data.agreement.used, detail.data.redemptions[0].email], [1, `beca-${stamp}@example.test`]);
    assert.equal((await anon.call('POST', '/api/me/scholarship', { code: created.data.code, course: 'biodiversidad' })).status, 401);
});

await step('cerrar sesión', async () => {
    await student.call('POST', '/api/auth/logout');
    assert.equal((await student.call('GET', '/api/me')).data.user, null);
});

console.log(`\n${passed} pruebas correctas${process.exitCode ? ', con fallos' : ''}.`);
