// Estados comerciales de los cursos (Próximamente, Early Bird, Disponible) e interesados («Avísame»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { saleOf, schoolToday } from '../../src/lib/courseSale.js';
import { courseRequest } from '../../src/requests/catalog.js';
import { leadRequest } from '../../src/requests/site.js';
import * as catalog from '../../src/services/CourseService.js';
import { priceCart } from '../../src/services/OrderService.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { lessonAccess } from '../../src/policies/LessonPolicy.js';
import { notifyCourse } from '../../src/controllers/PublicController.js';
import * as LeadController from '../../src/controllers/admin/LeadController.js';
import * as CourseController from '../../src/controllers/admin/CourseController.js';
import { exportCsv } from '../../src/controllers/admin/SiteController.js';
import { createSession } from '../../src/lib/auth.js';

// Días de Costa Rica relativos a hoy: plusDays(1) es mañana.
const plusDays = (days) => new Date(Date.parse(`${schoolToday()}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);

async function store() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [
            { id: 'campo', topic: 'campo', price_cents: 3999 },
            { id: 'pronto', topic: 'campo', status: 'coming_soon', price_cents: 3999, launch_date: plusDays(90) },
            { id: 'early', topic: 'campo', status: 'coming_soon', price_cents: 3999, early_price_cents: 2999, launch_date: plusDays(10) },
            { id: 'hoy', topic: 'campo', status: 'coming_soon', price_cents: 3999, early_price_cents: 2999, launch_date: plusDays(0) },
            { id: 'lanzado', topic: 'campo', status: 'coming_soon', price_cents: 3999, early_price_cents: 2999, launch_date: plusDays(-1) },
            { id: 'borrador', topic: 'campo', status: 'draft' }
        ],
        lessons: ['campo', 'pronto', 'early', 'hoy', 'lanzado'].flatMap((course) => [1, 2].map((position) => ({ id: `${course}-${position}`, course, position }))),
        users: [{ id: 'ana', email: 'ana@example.test' }, { id: 'admin', role: 'admin' }, { id: 'editor', role: 'editor' }]
    });
    return env;
}

const call = async (env, handler, { method = 'GET', path = '/', user = null, body, params = {} } = {}) => {
    const cookie = user ? (await createSession(env, new Request('http://localhost/'), user)).split(';')[0] : null;
    const headers = { 'X-Solara': '1', 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...(cookie ? { Cookie: cookie } : {}) };
    return handler(new Request(`http://localhost${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, params);
};

test('estado comercial: Próximamente sin precio, Early Bird hasta el lanzamiento (incluido) y luego precio regular', () => {
    const base = { status: 'coming_soon', price_cents: 3999, early_price_cents: 2999, launch_date: '2027-01-30' };
    // Costa Rica es UTC−6: el 30 de enero empieza a las 06:00 UTC.
    assert.deepEqual(saleOf(base, new Date('2027-01-30T05:59:00Z')), { state: 'presale', price_cents: 2999, regular_cents: 3999, launch_date: '2027-01-30' });
    assert.deepEqual(saleOf(base, new Date('2027-01-30T06:00:00Z')), { state: 'available', price_cents: 2999, regular_cents: 3999, launch_date: '2027-01-30' });
    assert.equal(saleOf(base, new Date('2027-01-31T05:59:00Z')).price_cents, 2999, 'todo el día del lanzamiento vale el precio Early Bird');
    assert.equal(saleOf(base, new Date('2027-01-31T06:00:00Z')).price_cents, 3999, 'al día siguiente vuelve el precio regular');
    assert.deepEqual(saleOf({ ...base, early_price_cents: null }, new Date('2027-01-01')), { state: 'soon', price_cents: null, regular_cents: null, launch_date: '2027-01-30' });
    assert.equal(saleOf({ status: 'published', price_cents: 3999 }).state, 'available');
    assert.equal(saleOf({ status: 'draft', price_cents: 3999 }).state, 'hidden');
    assert.equal(saleOf({ status: 'archived', price_cents: 3999 }).state, 'hidden');
});

test('formulario del curso: Early Bird se guarda como Próximamente con precio anticipado y fecha', async () => {
    const env = await store();
    const body = { title_es: 'Curso nuevo', topic: 'campo', price: '39.99', early_price: '29.99', launch_date: '2027-01-30' };
    assert.deepEqual(
        (({ status, presale, price_cents, early_price_cents, launch_date }) => ({ status, presale, price_cents, early_price_cents, launch_date }))(await courseRequest(env.DB, { ...body, status: 'presale' })),
        { status: 'coming_soon', presale: true, price_cents: 3999, early_price_cents: 2999, launch_date: '2027-01-30' }
    );
    // Próximamente: la fecha es solo estimada y no hay precio anticipado. Disponible: ninguna de las dos.
    const soon = await courseRequest(env.DB, { ...body, status: 'coming_soon' });
    assert.deepEqual([soon.early_price_cents, soon.launch_date], [null, '2027-01-30']);
    const published = await courseRequest(env.DB, { ...body, status: 'published' });
    assert.deepEqual([published.early_price_cents, published.launch_date], [null, null]);
    await assert.rejects(courseRequest(env.DB, { ...body, status: 'presale', launch_date: '30/01/2027' }), /año-mes-día/);
    await assert.rejects(courseRequest(env.DB, { ...body, status: 'presale', launch_date: '2027-02-30' }), /año-mes-día/);
});

test('Early Bird: precio menor que el regular, fecha que no haya pasado y al menos una clase', async () => {
    const env = await store();
    const presale = async (id, changes) => catalog.updateCourse(env, id, { ...(await courseRequest(env.DB, { title_es: 'Curso', topic: 'campo', status: 'presale', price: '39.99', early_price: '29.99', launch_date: plusDays(20), ...changes })) });
    await assert.rejects(presale('campo', { price: '' }), /precio regular/);
    await assert.rejects(presale('campo', { early_price: '' }), /Falta el precio Early Bird/);
    await assert.rejects(presale('campo', { early_price: '39.99' }), /menor que el precio regular/);
    await assert.rejects(presale('campo', { launch_date: '' }), /fecha de lanzamiento/);
    await assert.rejects(presale('campo', { launch_date: plusDays(-1) }), /ya pasó/);
    await assert.rejects(presale('borrador', {}), /al menos una clase/);
    await presale('campo', {});
    const saved = await env.DB.prepare('SELECT status, price_cents, early_price_cents, launch_date FROM courses WHERE id = ?').bind('campo').first();
    assert.deepEqual({ ...saved }, { status: 'coming_soon', price_cents: 3999, early_price_cents: 2999, launch_date: plusDays(20) });
    // Un Early Bird ya lanzado se puede seguir editando sin cambiar su fecha.
    await presale('lanzado', { launch_date: plusDays(-1) });
});

test('Early Bird: el colaborador no pone ni cambia el precio anticipado', async () => {
    const env = await store();
    const body = { title_es: 'Early', topic: 'campo', status: 'presale', price: '1', early_price: '0.5', launch_date: plusDays(10) };
    assert.equal((await call(env, CourseController.update, { method: 'PUT', user: 'editor', body, params: { id: 'early' } })).status, 200);
    const kept = await env.DB.prepare('SELECT price_cents, early_price_cents FROM courses WHERE id = ?').bind('early').first();
    assert.deepEqual({ ...kept }, { price_cents: 3999, early_price_cents: 2999 });
    // Pasar a Early Bird un curso que no tenía precio anticipado: solo el administrador.
    await assert.rejects(call(env, CourseController.update, { method: 'PUT', user: 'editor', body: { ...body, title_es: 'Pronto' }, params: { id: 'pronto' } }), /Solo el administrador/);
});

test('pago: en Early Bird se cobra el precio anticipado; después del lanzamiento, el regular; Próximamente no se vende', async () => {
    const env = await store();
    assert.equal((await priceCart(env, { id: 'ana' }, ['early'], null)).total, 2999);
    assert.equal((await priceCart(env, { id: 'ana' }, ['hoy'], null)).total, 2999);
    assert.equal((await priceCart(env, { id: 'ana' }, ['lanzado'], null)).total, 3999);
    assert.equal((await priceCart(env, { id: 'ana' }, ['campo'], null)).total, 3999);
    await assert.rejects(priceCart(env, { id: 'ana' }, ['pronto'], null), /no está a la venta/);
});

test('clases: quien compró en Early Bird entra el día del lanzamiento, no antes', async () => {
    const env = await store();
    for (const course of ['early', 'hoy', 'lanzado']) await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', ?, 'purchase')").bind(course).run();
    const ana = { id: 'ana', role: 'student' };
    assert.deepEqual((({ allowed, reason }) => ({ allowed, reason }))(await lessonAccess(env, ana, 'early', 2)), { allowed: false, reason: 'not_published' });
    assert.equal((await lessonAccess(env, ana, 'hoy', 2)).allowed, true);
    assert.equal((await lessonAccess(env, ana, 'lanzado', 2)).allowed, true);
    assert.equal((await lessonAccess(env, { id: 'admin', role: 'admin' }, 'early', 2)).allowed, true, 'el personal revisa el curso antes');
});

test('catálogo del sitio: Próximamente sin precio; Early Bird con precio anticipado, regular y fecha', async () => {
    const env = await store();
    const { courses } = await publicCatalog(env);
    const pick = (id) => (({ state, price, regularPrice, launchDate, sample }) => ({ state, price, regularPrice, launchDate, sample }))(courses.find((course) => course.id === id));
    assert.deepEqual(pick('pronto'), { state: 'soon', price: null, regularPrice: undefined, launchDate: plusDays(90), sample: false });
    assert.deepEqual(pick('early'), { state: 'presale', price: 29.99, regularPrice: 39.99, launchDate: plusDays(10), sample: false });
    assert.deepEqual(pick('hoy'), { state: 'available', price: 29.99, regularPrice: 39.99, launchDate: plusDays(0), sample: true });
    assert.deepEqual(pick('lanzado'), { state: 'available', price: 39.99, regularPrice: undefined, launchDate: plusDays(-1), sample: true });
    assert.deepEqual(pick('campo'), { state: 'available', price: 39.99, regularPrice: undefined, launchDate: undefined, sample: true });
    assert.equal(courses.some((course) => course.id === 'borrador'), false);
    // La fecha de un Próximamente es estimada: si ya pasó, el sitio no la muestra.
    await env.DB.prepare("UPDATE courses SET launch_date = ? WHERE id = 'pronto'").bind(plusDays(-1)).run();
    const late = (await publicCatalog(env)).courses.find((course) => course.id === 'pronto');
    assert.deepEqual([late.state, late.launchDate], ['soon', undefined]);
});

test('«Avísame»: sin cuenta, con permiso, sin duplicar el correo y solo en cursos Próximamente', () => {
    assert.throws(() => leadRequest({ name: 'Ana', email: 'ana@example.test' }), /Marca la casilla/);
    assert.throws(() => leadRequest({ name: 'A', email: 'ana@example.test', consent: true }), /nombre/);
    assert.throws(() => leadRequest({ name: 'Ana', email: 'no-es-correo', consent: true }), /correo/);
    assert.throws(() => leadRequest({ name: 'Ana', email: 'ana@example.test', phone: '<b>', consent: true }), /teléfono/);
    assert.deepEqual(leadRequest({ name: ' Ana Mora ', email: 'ANA@Example.test', phone: '+506 8888-0000', consent: true, language: 'en' }),
        { name: 'Ana Mora', email: 'ana@example.test', phone: '+506 8888-0000', language: 'en' });
    // Con sesión, el nombre y el correo salen de la cuenta.
    assert.deepEqual(leadRequest({ consent: '1' }, { full_name: 'Ana', email: 'ana@example.test' }), { name: 'Ana', email: 'ana@example.test', phone: '', language: 'en' });
});

test('«Avísame»: escribir un correo ajeno varias veces no borra los datos de su dueña', async () => {
    const env = await store();
    const notify = (name, phone) => call(env, notifyCourse, { method: 'POST', path: '/api/courses/pronto/notify', body: { name, phone, email: 'maria@example.test', consent: true }, params: { id: 'pronto' } });
    const saved = async () => env.DB.prepare("SELECT name, previous_contact FROM course_leads WHERE email = 'maria@example.test'").first();
    // El primer envío también puede ser el falso.
    await notify('Falsa Cero', '7000-0000');
    await notify('María', '8888-1111');
    await notify('Falsa Uno', '7000-0001');
    await notify('Falsa Dos', '7000-0002');
    assert.deepEqual({ ...await saved() }, { name: 'Falsa Dos', previous_contact: 'Falsa Cero · 7000-0000 | María · 8888-1111 | Falsa Uno · 7000-0001' });
    for (let index = 0; index < 40; index += 1) await env.DB.prepare('DELETE FROM auth_attempts').run().then(() => notify(`Otra ${index}`, '7000-0003'));
    const { previous_contact: previous } = await saved();
    assert.ok(previous.length <= 500 && previous.includes('María · 8888-1111'));
});

test('«Avísame»: guarda los datos, actualiza si se repite y el panel los lista solo al administrador', async () => {
    const env = await store();
    const notify = (id, body, user) => call(env, notifyCourse, { method: 'POST', path: `/api/courses/${id}/notify`, user, body, params: { id } });
    assert.equal((await notify('pronto', { name: 'Luis', email: 'luis@example.test', phone: '8888-0000', consent: true })).status, 201);
    assert.equal((await notify('pronto', { name: 'Luis Vargas', email: 'LUIS@example.test', consent: true })).status, 201);
    assert.equal((await notify('pronto', { consent: true }, 'ana')).status, 201);
    // Campo trampa: se responde bien pero no se guarda nada.
    assert.equal((await notify('pronto', { name: 'Robot', email: 'robot@example.test', consent: true, website: 'x' })).status, 202);
    // Un curso a la venta solo se avisa mientras los pagos están apagados: con ellos ya se puede comprar.
    const PAYMENTS = { PAYPAL_CLIENT_ID: 'id', PAYPAL_SECRET: 'clave', PAYPAL_ENV: 'live' };
    Object.assign(env, PAYMENTS);
    await assert.rejects(notify('early', { name: 'Luis', email: 'luis@example.test', consent: true }), { status: 409 });
    for (const key of Object.keys(PAYMENTS)) delete env[key];
    assert.equal((await notify('early', { name: 'Eva', email: 'eva@example.test', consent: true })).status, 201);
    await env.DB.prepare("DELETE FROM course_leads WHERE email = 'eva@example.test'").run();
    await assert.rejects(notify('borrador', { name: 'Luis', email: 'luis@example.test', consent: true }), { status: 404 });

    await assert.rejects(call(env, LeadController.index, { user: 'editor' }), { status: 403 });
    const { leads } = await (await call(env, LeadController.index, { user: 'admin' })).json();
    assert.deepEqual(leads.map(({ email, name, phone, user_id, course_title }) => ({ email, name, phone, user_id, course_title })).sort((a, b) => a.email.localeCompare(b.email)), [
        { email: 'ana@example.test', name: 'ana', phone: '', user_id: 'ana', course_title: 'pronto' },
        { email: 'luis@example.test', name: 'Luis Vargas', phone: '8888-0000', user_id: null, course_title: 'pronto' }
    ]);
    // Si después compra el curso, la lista lo marca.
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'pronto', 'admin')").run();
    const again = (await (await call(env, LeadController.index, { user: 'admin' })).json()).leads;
    assert.equal(again.find((lead) => lead.email === 'ana@example.test').enrolled, true);
    assert.equal(again.find((lead) => lead.email === 'luis@example.test').enrolled, false);

    // CSV con encabezados claros, solo para el administrador.
    await assert.rejects(call(env, exportCsv, { user: 'editor', params: { kind: 'leads' } }), { status: 403 });
    const csv = await (await call(env, exportCsv, { user: 'admin', params: { kind: 'leads' } })).text();
    assert.match(csv, /^\uFEFF?Fecha,Nombre,Correo,Teléfono,Curso,Identificador del curso,Idioma,Tiene cuenta,Aceptó que lo contacten,Acepta novedades,Avisado,Antes escribió como,Ya tiene el curso\r\n/);
    assert.match(csv, /luis@example\.test/);

    // Borrar un interesado (por ejemplo, si lo pide).
    const id = again.find((lead) => lead.email === 'luis@example.test').id;
    assert.equal((await call(env, LeadController.destroy, { method: 'DELETE', user: 'admin', params: { id: String(id) } })).status, 200);
    await assert.rejects(call(env, LeadController.destroy, { method: 'DELETE', user: 'admin', params: { id: String(id) } }), { status: 404 });
});
