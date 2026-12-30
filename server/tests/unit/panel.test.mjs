// Panel de administración en el servidor: búsquedas, exportaciones, interesados por avisar, blog, archivos del sitio,
// convenios y datos que no se aceptan.
import { READY } from '../support/editorial.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession, currentUser } from '../../src/lib/auth.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { integer, isoDate, onOff, priceToCents } from '../../src/lib/validate.js';
import { settingRequests } from '../../src/requests/site.js';
import { schoolRequest } from '../../src/requests/catalog.js';
import { agreementRequest, couponRequest } from '../../src/requests/sales.js';
import { postRequest } from '../../src/requests/blog.js';
import { dashboard } from '../../src/services/AdminService.js';
import { csvCell, toCsv } from '../../../site/js/csv.js';
import { mediaLibrary, restoreSiteMedia, siteMediaMissing } from '../../src/services/SiteMediaService.js';
import { completeVideo, deleteMedia, storeImage, storeLogo, uploadVideoPart } from '../../src/services/MediaService.js';
import * as catalog from '../../src/services/CourseService.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { CourseLead } from '../../src/models/CourseLead.js';
import { Media } from '../../src/models/Media.js';
import { Order } from '../../src/models/Order.js';
import { Post } from '../../src/models/Post.js';
import { User } from '../../src/models/User.js';
import * as AgreementController from '../../src/controllers/admin/AgreementController.js';
import * as DashboardController from '../../src/controllers/admin/DashboardController.js';
import * as LeadController from '../../src/controllers/admin/LeadController.js';
import * as PostController from '../../src/controllers/admin/PostController.js';
import * as SalesController from '../../src/controllers/admin/SalesController.js';
import * as SchoolController from '../../src/controllers/admin/SchoolController.js';
import * as SiteController from '../../src/controllers/admin/SiteController.js';
import * as UserController from '../../src/controllers/admin/UserController.js';

const longEmail = `${'persona-con-un-correo-larguisimo-de-verdad'.padEnd(48, 'x')}@ejemplo-largo.test`;
const jefa = { id: 'jefa', role: 'admin' };

async function panel() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1 }, { id: 'l2', course: 'campo', position: 2 }],
        users: [{ id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'otra', role: 'admin', email: 'otra@example.test' }, { id: 'ana', name: 'Ana Mora' }, { id: 'larga', email: longEmail }]
    });
    return env;
}

const addEditor = (env) => env.DB.prepare("INSERT INTO users (id, email, full_name, role, password_hash) VALUES ('editora', 'editora@example.test', 'Eva Editora', 'editor', 'x')").run();
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const call = async (env, handler, { method = 'GET', path = '/', body, params = {}, user = 'jefa', headers = {} } = {}) => {
    const cookie = (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const response = await handler(new Request(`http://localhost${path}`, {
        method, headers: { 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body)
    }), env, params);
    return (response.headers.get('Content-Type') ?? '').includes('json') ? response.json() : response.text();
};
const status = (expected) => (error) => { assert.equal(error.status, expected, error.message); return true; };

// ---------- Datos que no se aceptan ----------

test('un número o un precio vacío, una casilla o una lista no valen como cero ni como uno', () => {
    for (const value of ['', '   ', true, false, [], [7], {}]) assert.throws(() => integer(value, { field: 'x' }), status(400), JSON.stringify(value));
    for (const value of ['   ', true, false, [], [1], 'gratis']) assert.throws(() => priceToCents(value), status(400), JSON.stringify(value));
    assert.deepEqual([integer('12', { field: 'x' }), integer(' 3 ', { field: 'x' }), integer(0, { field: 'x' })], [12, 3, 0]);
    assert.deepEqual([priceToCents('39.50'), priceToCents(0), priceToCents(''), priceToCents(null)], [3950, 0, null, null]);
});

test('fechas: solo días que existen, con hora opcional y guardadas en UTC', () => {
    for (const value of [5, true, 'mañana', '2027-02-31', '2027-13-01', '31/12/2027']) assert.throws(() => isoDate(value, { field: 'x' }), status(400), String(value));
    assert.equal(isoDate('2027-06-30T23:59:59Z'), '2027-06-30T23:59:59.000Z');
    assert.equal(isoDate('2027-12-31T23:59:59-06:00'), '2028-01-01T05:59:59.000Z', 'fin del día en Costa Rica');
    assert.equal(isoDate('2027-06-30'), '2027-06-30T00:00:00.000Z');
    assert.deepEqual([isoDate(''), isoDate(null), isoDate(undefined)], [null, null, null]);
});

test('un valor raro en «activo» se rechaza en vez de apagar el cupón', () => {
    const coupon = { kind: 'percent', value: 10 };
    assert.deepEqual([couponRequest(coupon).active, couponRequest({ ...coupon, active: false }).active, couponRequest({ ...coupon, active: 'true' }).active], [1, 0, 1]);
    assert.throws(() => couponRequest({ ...coupon, active: 'quizas' }), status(400));
    assert.equal(onOff(0), 0);
});

test('ajustes: un campo vacío se rechaza y dice cuál es; el orden vacío de una escuela sí vale 0', async () => {
    const rewards = { enabled: true, creditCents: 1, maxPercent: 50, profile: 50, lesson: 10, course: 200, streak: 100, review: 100, purchasePercent: 5, referrer: 500, referred: 500 };
    assert.equal(settingRequests.rewards(rewards).course, 200);
    assert.throws(() => settingRequests.rewards({ ...rewards, course: '' }), (error) => error.details.field === 'course');
    assert.throws(() => settingRequests.access({ freePreviewLessons: '' }), (error) => error.details.field === 'freePreviewLessons');
    const page = { path: 'x', students: { value: 0 }, rating: { value: 0, reviews: 0 }, guarantee: { days: 7 } };
    assert.throws(() => settingRequests.salesPage({ ...page, students: { value: '' } }), (error) => error.details.field === 'students');
    for (const value of [' ', 'abc', true, [4]]) assert.throws(() => settingRequests.salesPage({ ...page, rating: { value, reviews: 0 } }), (error) => error.details.field === 'rating', JSON.stringify(value));
    assert.deepEqual(['4.55', 0, 9].map((value) => settingRequests.salesPage({ ...page, rating: { value, reviews: 0 } }).rating.value), [4.6, 0, 5]);
    for (const seats of [true, [7], '', 'abc', 0, 2.5]) assert.throws(() => agreementRequest({ institution: 'Colegio', seats }), (error) => error.details.field === 'seats', JSON.stringify(seats));
    assert.deepEqual(['30', 30].map((seats) => agreementRequest({ institution: 'Colegio', seats }).seats), [30, 30]);
    assert.equal((await schoolRequest((await panel()).DB, { title_es: 'Escuela', topic: 'nuevo', position: '' }, 'nueva')).position, 0);
});

// ---------- Búsquedas y registro ----------

test('mensajes: se pueden ver solo las solicitudes sobre datos personales, en cualquier estado', async () => {
    const env = await panel();
    await env.DB.batch([
        env.DB.prepare("INSERT INTO feedback (id, kind, message, topic, status) VALUES ('d1', 'ayuda', 'Borren mis datos', 'datos personales', 'read')"),
        env.DB.prepare("INSERT INTO feedback (id, kind, message, topic) VALUES ('d2', 'ayuda', 'Quiero verlos', 'datos personales')"),
        env.DB.prepare("INSERT INTO feedback (id, kind, message, topic) VALUES ('otro', 'ayuda', 'No abre', 'campo')")
    ]);
    const ids = async (query) => (await call(env, SiteController.feedback, { path: `/${query}` })).feedback.map((item) => item.id).sort();
    assert.deepEqual(await ids('?topic=datos%20personales'), ['d1', 'd2']);
    assert.deepEqual(await ids('?topic=datos%20personales&status=new'), ['d2']);
    assert.deepEqual(await ids('?topic=campo'), ['d1', 'd2', 'otro'], 'otro tema no filtra');
});

test('mensajes: se pueden ver solo los de organizaciones', async () => {
    const env = await panel();
    await env.DB.batch([
        env.DB.prepare("INSERT INTO feedback (id, kind, message, topic) VALUES ('o1', 'pregunta', 'Personas: De 11 a 30', 'instituciones')"),
        env.DB.prepare("INSERT INTO feedback (id, kind, message, topic) VALUES ('otro', 'ayuda', 'No abre', 'campus')")
    ]);
    assert.deepEqual((await call(env, SiteController.feedback, { path: '/?topic=instituciones' })).feedback.map((item) => item.id), ['o1']);
});

test('buscar un correo largo o con tildes no falla, y «%» no trae a todo el mundo', async () => {
    const env = await panel();
    await env.DB.prepare("INSERT INTO orders (id, user_id, status, provider, subtotal_cents, total_cents) VALUES ('p1', 'larga', 'paid', 'paypal', 3900, 3900)").run();
    const users = async (q) => (await User.search(env.DB, { q, limit: 50, offset: 0 })).rows.map((row) => row.id);
    const orders = async (q) => (await Order.search(env.DB, { q, limit: 50, offset: 0 })).rows.map((row) => row.id);
    assert.deepEqual(await users(longEmail.toUpperCase()), ['larga']);
    assert.deepEqual(await orders(longEmail), ['p1']);
    assert.deepEqual([await users('%'), await users('á'.repeat(60)), await orders('%')], [[], [], []]);
    assert.equal((await users('')).length, 4);
    assert.deepEqual(await users('ana mora'), ['ana']);
});

test('registro: si quien hizo el cambio ya no tiene cuenta, se ve su correo', async () => {
    const env = await panel();
    await env.DB.prepare("INSERT INTO audit_log (user_id, action, target) VALUES ('otra', 'credits.adjust', 'ana')").run();
    await call(env, UserController.destroy, { method: 'DELETE', params: { id: 'otra' } });
    const entries = await AuditLog.page(env.DB, { limit: 10, offset: 0 });
    const row = (action) => entries.find((entry) => entry.action === action);
    assert.equal(row('credits.adjust').user_label, 'otra@example.test (cuenta borrada)');
    assert.deepEqual([row('user.delete').user_label, row('user.delete').full_name], [null, 'Jefa']);
});

test('registro: se busca por persona, objeto o detalle y se filtra por sección', async () => {
    const env = await panel();
    await env.DB.prepare(`INSERT INTO audit_log (user_id, action, target, detail) VALUES ('otra', 'course.update', 'campo', '{"title":"Fundamentos"}'), ('otra', 'lesson.delete', 'campo-1', NULL), ('otra', 'coupon.create', 'VERANO', NULL)`).run();
    const search = async (params) => (await call(env, SiteController.auditLog, { path: `/api/admin/audit?${new URLSearchParams(params)}` })).entries.map((entry) => entry.action);
    assert.deepEqual(await search({}), ['coupon.create', 'lesson.delete', 'course.update']);
    assert.deepEqual(await search({ q: 'FUNDAMENTOS' }), ['course.update']);
    assert.deepEqual(await search({ area: 'course,lesson' }), ['lesson.delete', 'course.update']);
    assert.deepEqual(await search({ q: 'verano', area: 'course' }), []);
    assert.equal((await search({ area: "x') OR 1=1 --" })).length, 3, 'un filtro que no existe no se usa');
});

test('borrar una cuenta dice cuántos mensajes y avisos con ese correo siguen guardados', async () => {
    const env = await panel();
    await env.DB.batch([
        env.DB.prepare("INSERT INTO feedback (id, kind, message, user_id) VALUES ('m1', 'pregunta', 'Hola', 'ana')"),
        env.DB.prepare("INSERT INTO feedback (id, kind, message, email) VALUES ('m2', 'queja', 'Hola', 'ANA@example.test')"),
        env.DB.prepare("INSERT INTO course_leads (course_id, name, email, consent_at) VALUES ('pronto', 'Ana', 'ana@example.test', '2026-12-01')")
    ]);
    assert.deepEqual(await call(env, UserController.destroy, { method: 'DELETE', params: { id: 'ana' } }), { ok: true, remaining: { feedback: 2, leads: 1, newsletter: 0, mails: 0 } });
});

test('cerrar las sesiones de alguien que no existe o borrar un cupón que no existe responde 404', async () => {
    const env = await panel();
    await assert.rejects(call(env, UserController.revokeSessions, { method: 'DELETE', params: { id: 'nadie' } }), status(404));
    await assert.rejects(call(env, SalesController.destroyCoupon, { method: 'DELETE', params: { code: 'NADA' } }), status(404));
    assert.equal((await one(env, 'SELECT COUNT(*) AS total FROM audit_log')).total, 0, 'no se registra algo que no pasó');
});

// ---------- Exportaciones ----------

test('CSV: siempre trae los encabezados y no deja pasar fórmulas', async () => {
    const env = await panel();
    const csv = (kind) => call(env, SiteController.exportCsv, { params: { kind } });
    for (const kind of ['leads', 'feedback', 'orders', 'enrollments']) assert.equal((await csv(kind)).trim().split('\r\n').length, 1, `${kind}: solo encabezados`);
    assert.match(await csv('orders'), /^\uFEFF?Pedido,Estado,Medio de pago,Correo,Comprador,/);
    for (const formula of ['=1+1', ' =1+1', '＝1+1', '＋1', '－1', '＠x', '\n=1', '\t=1']) assert.ok(csvCell(formula).replace(/^"/, '').startsWith("'"), JSON.stringify(formula));
    assert.equal(csvCell('Ana = Mora'), 'Ana = Mora');
    // En un Excel en español, que separa por «;», después de un «;», una tabulación o un salto de línea empieza otra celda.
    assert.equal(csvCell('hola;=1+2;fin\n=3+4'), `"hola;'=1+2;fin\n'=3+4"`);
    assert.equal(csvCell('x; "@y'), `"x; ""'@y"`);
    assert.equal(csvCell('a\t+1'), `"a\t'+1"`);
    assert.equal(csvCell('Lunes; martes'), '"Lunes; martes"');
    assert.equal(toCsv([{ a: 1 }]), toCsv([{ a: 1 }], ['a']));
});

// ---------- Interesados ----------

test('interesados: el inicio dice a cuántos falta avisar de un curso que ya se puede comprar', async () => {
    const env = await panel();
    const lead = (course_id, email, extra = {}) => CourseLead.save(env.DB, { course_id, name: 'Ana', email, phone: '', language: 'es', user_id: null, consent_at: '2026-12-01T00:00:00Z', ...extra });
    await lead('pronto', 'uno@example.test', { marketing: true });
    await lead('pronto', 'ana@example.test');
    await lead('pronto', 'dos@example.test');
    const pending = async () => (await dashboard(env, jefa)).pendingNotices;
    assert.deepEqual(await pending(), [], 'todavía no se puede comprar');
    await env.DB.batch([
        env.DB.prepare("UPDATE courses SET status = 'published', title_es = 'Aves' WHERE id = 'pronto'"),
        env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'pronto', 'purchase')")
    ]);
    assert.deepEqual(await pending(), [{ course: 'pronto', title: 'Aves', title_en: 'pronto', total: 2 }], 'quien ya lo tiene no espera aviso');

    const { leads } = await call(env, LeadController.index);
    const first = leads.find((row) => row.email === 'uno@example.test');
    assert.deepEqual([first.notified_at, first.marketing_opt_in], [null, true]);
    const params = { id: String(first.id) };
    const { notified_at } = await call(env, LeadController.update, { method: 'PUT', params, body: { notified: true } });
    assert.ok(notified_at);
    assert.equal((await pending())[0].total, 1);
    assert.equal((await call(env, LeadController.update, { method: 'PUT', params, body: { notified: false } })).notified_at, null);
    await call(env, LeadController.update, { method: 'PUT', params, body: { notified: true } });
    await lead('pronto', 'uno@example.test');
    assert.equal((await pending())[0].total, 2, 'si se vuelve a anotar, espera un aviso nuevo');

    await assert.rejects(call(env, LeadController.update, { method: 'PUT', params, body: { notified: 'sí' } }), status(400));
    await assert.rejects(call(env, LeadController.update, { method: 'PUT', params: { id: '999' }, body: { notified: true } }), status(404));
    assert.equal('pendingNotices' in (await dashboard(env, { id: 'c', role: 'editor' })), false, 'los colaboradores no ven interesados');
});

// ---------- Blog ----------

test('artículo: textos para buscadores, texto de la imagen y fuentes llegan al sitio', async () => {
    const env = await panel();
    const body = {
        ...READY, seo_title_en: '', id: 'aves', title_es: 'Aves de altura', body_es: 'Un texto con más de veinte caracteres.', status: 'published',
        seo_title_es: 'Aves de Costa Rica', seo_description_es: 'Qué mirar en el bosque.', image_alt_es: 'Un quetzal', sources: 'Guía de aves\nhttps://example.test/aves'
    };
    await call(env, PostController.store, { method: 'POST', body });
    const [post] = await Post.published(env.DB);
    assert.deepEqual([post.seo_title_es, post.seo_description_es, post.image_alt_es, post.seo_title_en, post.sources], ['Aves de Costa Rica', 'Qué mirar en el bosque.', 'Un quetzal', '', 'Guía de aves\nhttps://example.test/aves']);
    for (const [field, max] of [['seo_title_es', 70], ['seo_description_en', 170], ['image_alt_es', 200], ['sources', 4000]]) {
        await assert.rejects(postRequest(env.DB, { ...body, [field]: 'x'.repeat(max + 1) }), (error) => error.details.field === field);
    }
    for (const course_id of [[], {}, 'no-existe']) await assert.rejects(postRequest(env.DB, { ...body, course_id }), status(400));
    assert.equal((await postRequest(env.DB, { ...body, course_id: '' })).course_id, null);
});

test('artículo: si otra persona lo cambió mientras tanto, no se pisa su versión', async () => {
    const env = await panel();
    const body = { id: 'aves', title_es: 'Aves', body_es: 'Un texto con más de veinte caracteres.' };
    await call(env, PostController.store, { method: 'POST', body });
    await env.DB.prepare("UPDATE posts SET updated_at = '2026-01-01T00:00:00Z'").run();
    const opened = (await call(env, PostController.show, { params: { id: 'aves' } })).updated_at;
    const update = (changes) => call(env, PostController.update, { method: 'PUT', params: { id: 'aves' }, body: { ...body, ...changes } });
    const saved = await update({ title_es: 'De la primera', updated_at: opened });
    assert.notEqual(saved.updated_at, opened);
    await assert.rejects(update({ title_es: 'De la segunda', updated_at: opened }), (error) => error.status === 409 && error.code === 'stale');
    assert.equal((await Post.find(env.DB, 'aves')).title_es, 'De la primera');
    assert.deepEqual(await update({ title_es: 'De la primera', updated_at: opened }), saved, 'repetir el mismo guardado no es un choque');
    await update({ title_es: 'De la segunda', updated_at: saved.updated_at });
    await update({ title_es: 'Sin fecha' });
    assert.equal((await Post.find(env.DB, 'aves')).title_es, 'Sin fecha', 'sin la fecha se guarda como antes');
});

// ---------- Personas ----------

test('quien cambia su propio correo sigue dentro en este dispositivo y recibe su enlace si no tiene contraseña', async () => {
    const env = await panel();
    await env.DB.prepare("UPDATE users SET password_hash = 'disabled$x' WHERE id = 'jefa'").run();
    const session = (value) => new Request('http://localhost/', { headers: { Cookie: value } });
    const cookie = async () => (await createSession(env, new Request('http://localhost/'), 'jefa')).split(';')[0];
    const [here, phone] = [await cookie(), await cookie()];
    const update = async (id, body) => UserController.update(new Request('http://localhost/', {
        method: 'PUT', headers: { 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: here }, body: JSON.stringify(body)
    }), env, { id });
    const response = await update('jefa', { email: 'jefa-nueva@example.test' });
    const { reason, resetLink } = await response.json();
    assert.equal(reason, 'email');
    assert.match(resetLink, /login\.html\?reset=/);
    const next = response.headers.get('Set-Cookie').split(';')[0];
    assert.equal((await currentUser(env, session(next))).email, 'jefa-nueva@example.test');
    assert.deepEqual([await currentUser(env, session(here)), await currentUser(env, session(phone))], [null, null], 'las demás sesiones se cierran');
});

test('cambiar el correo de otra persona, o los demás datos propios, no abre una sesión nueva', async () => {
    const env = await panel();
    const cookie = (await createSession(env, new Request('http://localhost/'), 'jefa')).split(';')[0];
    const update = (id, body) => UserController.update(new Request('http://localhost/', {
        method: 'PUT', headers: { 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body)
    }), env, { id });
    assert.equal((await update('ana', { email: 'ana-nueva@example.test' })).headers.get('Set-Cookie'), null);
    assert.equal((await update('jefa', { phone: '+506 8888 8888' })).headers.get('Set-Cookie'), null);
});

test('los CSV llevan un nombre en español con el día de Costa Rica', async () => {
    const env = await panel();
    const cookie = (await createSession(env, new Request('http://localhost/'), 'jefa')).split(';')[0];
    for (const [kind, name] of [['users', 'personas'], ['orders', 'pedidos'], ['enrollments', 'accesos'], ['leads', 'interesados'], ['feedback', 'mensajes']]) {
        const response = await SiteController.exportCsv(new Request('http://localhost/', { headers: { Cookie: cookie } }), env, { kind });
        assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="solara-${name}-${schoolToday()}.csv"`);
    }
});

test('Excel: la misma descarga con ?format=rows trae columnas con su tipo, palabras de cada idioma y queda en el registro', async () => {
    const env = await panel();
    await addEditor(env);
    await env.DB.prepare("INSERT INTO orders (id, user_id, status, provider, buyer_country, subtotal_cents, discount_cents, total_cents, paid_at) VALUES ('SOL-1', 'ana', 'paid', 'paypal', 'US', 3900, 0, 3900, '2026-12-01T15:00:00.000Z')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-1', 'campo', 'Campo', 3900)").run();
    await env.DB.prepare("INSERT INTO feedback (id, kind, message, status, topic) VALUES ('m1', 'queja', '=1+1', 'new', 'pagos'), ('m2', 'pregunta', 'Hola', 'resolved', NULL)").run();
    const table = (kind, query = '', user = 'jefa') => call(env, SiteController.exportCsv, { path: `/?format=rows&${query}`, params: { kind }, user });
    const orders = await table('orders', 'lang=en');
    assert.equal(orders.file, 'orders');
    const cell = (data, title, row = 0) => data.rows[row][data.columns.findIndex((column) => column.title === title)];
    assert.deepEqual(['Status', 'Payment method', 'Country', 'Total', 'Course IDs'].map((title) => cell(orders, title)), ['Paid', 'PayPal', 'United States', 39, 'campo']);
    assert.deepEqual(['Total', 'Payment date', 'Order'].map((title) => orders.columns.find((column) => column.title === title).type), ['money', 'date', 'text']);
    const people = await table('users', 'q=ana');
    assert.deepEqual(['Rol', 'Estado de la cuenta', 'Acepta novedades'].map((title) => cell(people, title)), ['Estudiante', 'Activa', 'No']);
    assert.equal((await table('feedback', 'kind=queja&lang=en')).rows.length, 1, 'respeta los filtros de la lista');
    const complaint = await table('feedback', 'kind=queja&lang=en');
    assert.deepEqual(['Type', 'Topic', 'Status', 'Message'].map((title) => cell(complaint, title)), ['Complaint', 'Payments and pricing', 'New', '=1+1']);
    const { detail } = await one(env, "SELECT detail FROM audit_log WHERE action = 'export' ORDER BY id DESC LIMIT 1");
    assert.deepEqual(JSON.parse(detail), { rows: 1, kind: 'queja', format: 'xlsx' });
    for (const kind of ['users', 'orders', 'enrollments', 'leads', 'scholarships']) await assert.rejects(table(kind, '', 'editora'), status(403), kind);
    assert.equal((await table('feedback', '', 'editora')).rows.length, 2, 'colaboración baja solo lo que ya podía ver');
});

test('Resumen: 7, 30 o 90 días, cada cifra con la del periodo anterior', async () => {
    const env = await panel();
    await addEditor(env);
    const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
    const order = (id, provider, days, cents) => env.DB.prepare("INSERT INTO orders (id, user_id, status, provider, subtotal_cents, total_cents, paid_at) VALUES (?, 'ana', 'paid', ?, ?, ?, ?)").bind(id, provider, cents, cents, ago(days)).run();
    await order('A', 'paypal', 2, 3900); await order('B', 'paypal', 10, 3000); await order('C', 'paypal', 40, 1000); await order('D', 'demo', 3, 9900); await order('E', 'paypal', 100, 500);
    await env.DB.prepare('UPDATE users SET created_at = ?').bind(ago(35)).run();
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES ('ana', 'campo', 'purchase', ?)").bind(ago(5)).run();
    const stats = (query = '', user = 'jefa') => call(env, DashboardController.stats, { path: `/${query}`, user });
    const month = await stats();
    assert.equal(month.days, 30, 'sin pedir nada, 30 días como siempre');
    assert.deepEqual(month.revenue, { orders: 4, total: 84, recent: 69, recentOrders: 2, previous: 10, previousOrders: 1 });
    assert.deepEqual([month.students.recent, month.students.previous, month.access], [0, 2, { recent: 1, previous: 0 }]);
    const week = await stats('?days=7');
    assert.deepEqual([week.days, week.revenue.recent, week.revenue.previous, week.daily.length], [7, 39, 30, 1]);
    const quarter = await stats('?days=90');
    assert.deepEqual([quarter.revenue.recent, quarter.revenue.previous, quarter.daily.length], [79, 5, 3]);
    assert.equal((await stats('?days=365')).days, 30);
    assert.equal('revenue' in (await stats('?days=7', 'editora')), false, 'colaboración sigue sin ver ventas');
});

// ---------- Ventas ----------

test('detalle del pedido: cuántas clases tiene cada curso y cuántas completó la persona', async () => {
    const env = await panel();
    await env.DB.batch([
        env.DB.prepare("INSERT INTO orders (id, user_id, status, provider, subtotal_cents, total_cents) VALUES ('p1', 'ana', 'paid', 'paypal', 3900, 3900)"),
        env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('p1', 'campo', 'Campo', 3900)"),
        env.DB.prepare("INSERT INTO lesson_progress (user_id, course_id, position) VALUES ('ana', 'campo', 1), ('ana', 'campo', 9), ('jefa', 'campo', 2)")
    ]);
    const { items } = await call(env, SalesController.showOrder, { params: { id: 'p1' } });
    assert.deepEqual([items[0].lessons, items[0].done, items[0].price], [2, 1, 39]);
});

test('convenio: solo cursos que existen, aceptando uno que ya tenía; el registro dice de qué convenio era', async () => {
    const env = await panel();
    const body = { institution: 'Colegio Uno', seats: 3, courses: ['campo'] };
    await assert.rejects(call(env, AgreementController.save, { method: 'POST', body: { ...body, courses: ['campo', 'no-existe'] } }), (error) => error.status === 400 && error.details.field === 'courses');
    const { id, code } = await call(env, AgreementController.save, { method: 'POST', body: { ...body, courses: ['campo', 'pronto'] } });
    await env.DB.prepare("DELETE FROM courses WHERE id = 'pronto'").run();
    await call(env, AgreementController.save, { method: 'PUT', params: { id }, body: { ...body, seats: 5, courses: ['campo', 'pronto'] } });
    assert.equal((await one(env, 'SELECT seats FROM agreements')).seats, 5);
    await assert.rejects(call(env, AgreementController.save, { method: 'PUT', params: { id: 'nada' }, body }), status(404));
    await call(env, AgreementController.destroy, { method: 'DELETE', params: { id } });
    const [entry] = await AuditLog.page(env.DB, { limit: 1, offset: 0 });
    assert.deepEqual([entry.action, JSON.parse(entry.detail)], ['agreement.delete', { institution: 'Colegio Uno', code }]);
});

// ---------- Archivos ----------

const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]).buffer;
const withSite = async () => {
    const env = await panel();
    env.ASSETS = { fetch: async (request) => new Response(`original ${new URL(request.url).pathname}`, { headers: { 'Content-Type': request.url.endsWith('.png') ? 'image/png' : 'image/jpeg' } }) };
    return env;
};
const ORIGIN = 'https://solara.test';
const listed = async (env, key) => (await mediaLibrary(env, ORIGIN, jefa)).media.find((item) => item.key === key);

test('archivos del sitio: se sabe cuáles se cambiaron y se puede volver a la original', async () => {
    const env = await withSite();
    assert.deepEqual([(await listed(env, 'images/field.jpg')).site, (await listed(env, 'images/field.jpg')).replaced], [true, false]);
    await storeImage(env, jefa, { name: 'field', type: 'image/png', bytes: png(), filename: 'nueva.png', folder: 'Otra' });
    await storeImage(env, jefa, { name: 'propia', type: 'image/png', bytes: png(), filename: 'propia.png' });
    assert.equal((await listed(env, 'images/field.jpg')).replaced, true);
    assert.equal((await listed(env, 'images/propia.jpg')).site, undefined);
    const restored = await restoreSiteMedia(env, ORIGIN, jefa, 'images/field.jpg');
    assert.deepEqual([restored.key, restored.url], ['images/field.jpg', '/media/field.jpg']);
    const back = await listed(env, 'images/field.jpg');
    assert.deepEqual([back.replaced, back.folder, back.content_type], [false, 'Otra', 'image/jpeg']);
    assert.equal(new TextDecoder().decode(env.FILES.objects.get('images/field.jpg')), 'original /media/field.jpg');
    await assert.rejects(restoreSiteMedia(env, ORIGIN, jefa, 'images/propia.jpg'), status(400));
});

test('un logo del sitio reemplazado en otro formato no vuelve solo a la versión original', async () => {
    const env = await withSite();
    await mediaLibrary(env, ORIGIN, jefa);
    await env.DB.prepare("UPDATE schools SET shape = 'logo:icono-hoja.png' WHERE id = 'campo'").run();
    await storeLogo(env, jefa, { name: 'icono-hoja', type: 'image/webp', ext: 'webp', bytes: png(), filename: 'hoja.webp' });
    assert.equal(await siteMediaMissing(env), 0);
    assert.equal((await mediaLibrary(env, ORIGIN, jefa)).imported, 0);
    assert.equal(await Media.find(env.DB, 'logos/icono-hoja.png'), null);
    assert.equal((await listed(env, 'logos/icono-hoja.webp')).replaced, true);
    await restoreSiteMedia(env, ORIGIN, jefa, 'logos/icono-hoja.webp');
    assert.equal(await Media.find(env.DB, 'logos/icono-hoja.webp'), null);
    assert.equal((await one(env, "SELECT shape FROM schools WHERE id = 'campo'")).shape, 'logo:icono-hoja.png');
});

test('con más de mil archivos, los del sitio siguen en la lista y no se traen otra vez', async () => {
    const env = await withSite();
    await mediaLibrary(env, ORIGIN, jefa);
    await env.DB.prepare("UPDATE media SET created_at = '2020-01-01T00:00:00Z'").run();
    await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1100)
        INSERT INTO media (key, kind, content_type, size) SELECT 'images/foto-' || i || '.jpg', 'image', 'image/jpeg', 1 FROM n`).run();
    const { media, imported } = await mediaLibrary(env, ORIGIN, jefa);
    assert.equal(imported, 0);
    assert.ok(media.some((item) => item.key === 'images/field.jpg'));
});

test('no se borra la imagen de un artículo; un logo con el mismo nombre que una portada sí', async () => {
    const env = await withSite();
    await call(env, PostController.store, { method: 'POST', body: { id: 'aves', title_es: 'Aves', image: 'quetzal' } });
    await storeImage(env, jefa, { name: 'quetzal', type: 'image/png', bytes: png(), filename: 'quetzal.png' });
    await assert.rejects(deleteMedia(env, 'images/quetzal.jpg'), (error) => error.status === 409 && /un artículo/.test(error.message));
    await storeLogo(env, jefa, { name: 'forest', type: 'image/png', ext: 'png', bytes: png(), filename: 'forest.png' });
    await deleteMedia(env, 'logos/forest.png');
    assert.equal(await Media.find(env.DB, 'logos/forest.png'), null);
});

test('un logo que es la portada de un curso no se borra; si hay una imagen con ese nombre, sí', async () => {
    const env = await withSite();
    const logo = { name: 'logo-alianza', type: 'image/png', ext: 'png', bytes: png(), filename: 'alianza.png' };
    await storeLogo(env, jefa, logo);
    await env.DB.prepare("UPDATE courses SET image = 'logo-alianza' WHERE id = 'campo'").run();
    await assert.rejects(deleteMedia(env, 'logos/logo-alianza.png'), { status: 409, message: /portada de un curso/ });
    assert.ok(await Media.find(env.DB, 'logos/logo-alianza.png'));
    await storeImage(env, jefa, { name: 'logo-alianza', type: 'image/png', bytes: png(), filename: 'foto.png' });
    await deleteMedia(env, 'logos/logo-alianza.png');
    assert.equal(await Media.find(env.DB, 'logos/logo-alianza.png'), null);
});

test('video: si R2 ya no tiene la subida, el mensaje lo dice; otro fallo no se disfraza', async () => {
    const env = await panel();
    const failing = (message) => { env.FILES.resumeMultipartUpload = () => ({ uploadPart: async () => { throw new Error(message); }, complete: async () => { throw new Error(message); } }); };
    const part = { key: 'videos/campo/l1-a.mp4', uploadId: 'x', part: 1, body: null };
    failing('uploadPart: The specified multipart upload does not exist. (10024)');
    await assert.rejects(uploadVideoPart(env, part), (error) => error.status === 409 && error.code === 'upload_expired' && /Vuelve a subir/.test(error.message));
    await assert.rejects(completeVideo(env, jefa, { key: part.key, lessonId: 'l1', uploadId: 'x', parts: [] }), status(409));
    failing('Internal error (10001)');
    await assert.rejects(uploadVideoPart(env, part), /10001/);
});

// ---------- Dos personas a la vez ----------

const isStale = (error) => { assert.deepEqual([error.status, error.code], [409, 'stale'], error.message); return true; };

test('cupón: si alguien lo desactivó mientras se editaba, guardar no lo vuelve a activar', async () => {
    const env = await panel();
    const body = { kind: 'amount', value: '7.50', label_es: 'Verano', expires_at: '2027-06-30T23:59:59-06:00' };
    await call(env, SalesController.saveCoupon, { method: 'POST', body: { ...body, code: 'VERANO' } });
    const list = async () => (await call(env, SalesController.coupons)).coupons[0];
    const save = (changes, before) => call(env, SalesController.saveCoupon, { method: 'PUT', params: { code: 'VERANO' }, body: { ...body, ...changes, before } });
    const opened = await list();
    // Mientras tanto se usó: eso no es un cambio de lo que se edita.
    await env.DB.prepare('UPDATE coupons SET used = 3').run();
    await save({ label_es: 'Verano 2027' }, opened);

    const again = await list();
    await save({ label_es: 'Verano 2027', active: false }, again);
    await assert.rejects(save({ label_es: 'Otro texto' }, again), isStale);
    assert.deepEqual([(await list()).active, (await list()).label_es], [0, 'Verano 2027']);
    // Se cortó la conexión justo después de guardar y se intenta otra vez: no es un choque.
    await save({ label_es: 'Verano 2027', active: false }, again);
    await save({ label_es: 'Sin «before»' });
    assert.equal((await list()).label_es, 'Sin «before»', 'quien no lo manda guarda como antes');
    await assert.rejects(call(env, SalesController.saveCoupon, { method: 'PUT', params: { code: 'NADA' }, body: { ...body, before: opened } }), status(404));
});

test('convenio, escuela, ruta y ajustes: tampoco se guarda encima del cambio de otra persona', async () => {
    const env = await panel();
    const agreement = { institution: 'Colegio Uno', seats: 3, courses: ['campo'] };
    const { id } = await call(env, AgreementController.save, { method: 'POST', body: agreement });
    const opened = (await call(env, AgreementController.index)).agreements[0];
    const saveAgreement = (changes) => call(env, AgreementController.save, { method: 'PUT', params: { id }, body: { ...agreement, ...changes, before: opened } });
    await env.DB.prepare('UPDATE agreements SET active = 0').run();
    await assert.rejects(saveAgreement({ contact: 'Laura' }), isStale);
    assert.equal((await one(env, 'SELECT active FROM agreements')).active, 0);
    await env.DB.prepare('UPDATE agreements SET active = 1').run();
    await saveAgreement({ contact: 'Laura' });
    assert.equal((await one(env, 'SELECT contact FROM agreements')).contact, 'Laura');

    const path = { id: 'inicio', title_es: 'Ruta de inicio', school_id: 'campo', course_ids: ['campo'], requires: [] };
    await call(env, SchoolController.savePath, { method: 'POST', body: path });
    const { schools: [school], paths: [route] } = await call(env, SchoolController.index);
    const saveSchool = (changes) => call(env, SchoolController.save, { method: 'PUT', params: { id: 'campo' }, body: { ...school, ...changes, before: school } });
    const savePath = (changes) => call(env, SchoolController.savePath, { method: 'PUT', params: { id: 'inicio' }, body: { ...path, ...changes, before: route } });
    await saveSchool({ title_es: 'Escuela de campo' });
    await assert.rejects(saveSchool({ title_es: 'Otra escuela' }), isStale);
    await savePath({ course_ids: ['campo', 'pronto'] });
    await assert.rejects(savePath({ title_es: 'Otra ruta' }), isStale);
    assert.deepEqual([(await one(env, 'SELECT title_es FROM schools')).title_es, (await one(env, 'SELECT course_ids FROM paths')).course_ids], ['Escuela de campo', '["campo","pronto"]']);

    const { settings } = await call(env, SiteController.settings);
    const saveSetting = (key, value, before) => call(env, SiteController.putSetting, { method: 'PUT', params: { key }, body: { value, before } });
    const saved = await saveSetting('contactInfo', { ...settings.contactInfo, phone: '+506 2222 2222' }, settings.contactInfo);
    await assert.rejects(saveSetting('contactInfo', { ...settings.contactInfo, whatsapp: '+506 8888 8888' }, settings.contactInfo), isStale);
    await saveSetting('contactInfo', { ...saved.value, whatsapp: '+506 8888 8888' }, saved.value);
    const { contactInfo } = (await call(env, SiteController.settings)).settings;
    assert.deepEqual([contactInfo.phone, contactInfo.whatsapp].map((value) => value.replace(/\D/g, '')), ['50622222222', '50688888888']);
});

test('un identificador o un código que ya existe dice en qué campo está', async () => {
    const env = await panel();
    const at = (field) => (error) => { assert.deepEqual([error.status, error.details], [409, { field }], error.message); return true; };
    const school = { title_es: 'Escuela', topic: 'nuevo' };
    await assert.rejects(catalog.createCourse(env, 'campo', {}), at('id'));
    await assert.rejects(call(env, SchoolController.save, { method: 'POST', body: { ...school, id: 'campo' } }), at('id'));
    await assert.rejects(call(env, SchoolController.save, { method: 'POST', body: { ...school, id: 'nueva', topic: 'campo' } }), at('topic'));
    const post = { id: 'aves', title_es: 'Aves', body_es: 'Un texto con más de veinte caracteres.' };
    await call(env, PostController.store, { method: 'POST', body: post });
    await assert.rejects(call(env, PostController.store, { method: 'POST', body: post }), at('id'));
    const coupon = { kind: 'percent', value: 10, code: 'VERANO' };
    await call(env, SalesController.saveCoupon, { method: 'POST', body: coupon });
    await assert.rejects(call(env, SalesController.saveCoupon, { method: 'POST', body: coupon }), at('code'));
    await assert.rejects(call(env, UserController.update, { method: 'PUT', params: { id: 'ana' }, body: { email: 'otra@example.test' } }), at('email'));
});

test('video: un archivo que no es MP4 no reemplaza al video de la clase', async () => {
    const env = await panel();
    const mp4 = (first = 'ftyp', brand = 'isom') => new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode(`${first}${brand}`), ...new Array(40).fill(7)]);
    const upload = async (name, bytes) => {
        const key = `videos/campo/l1-${name}.mp4`;
        env.FILES.resumeMultipartUpload = () => ({ complete: async () => { await env.FILES.put(key, bytes); return { size: bytes.length }; } });
        await completeVideo(env, jefa, { key, lessonId: 'l1', parts: [], uploadId: 'u', duration: 12, filename: 'clase.mp4' });
    };
    const now = async () => [(await one(env, "SELECT video_key FROM lessons WHERE id = 'l1'")).video_key, [...env.FILES.objects.keys()].join(' ')];
    await upload('bueno', mp4());
    for (const [name, bytes] of [['texto', new TextEncoder().encode('no soy un video, solo un texto')], ['vacio', new Uint8Array(1)], ['foto', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1])],
        ['foto-iphone', mp4('ftyp', 'heic')], ['foto-avif', mp4('ftyp', 'avif')], ['audio', mp4('ftyp', 'M4A ')]]) {
        await assert.rejects(upload(name, bytes), (error) => error.status === 400 && /no es un video MP4/.test(error.message), name);
        assert.deepEqual(await now(), ['videos/campo/l1-bueno.mp4', 'videos/campo/l1-bueno.mp4'], `${name}: sigue el bueno y no queda nada suelto`);
    }
    for (const [name, ...kind] of [['viejo', 'moov'], ['celular', 'ftyp', 'M4V '], ['camara', 'ftyp', 'mp42']]) {
        await upload(name, mp4(...kind));
        assert.deepEqual(await now(), [`videos/campo/l1-${name}.mp4`, `videos/campo/l1-${name}.mp4`], 'uno de verdad sí lo reemplaza');
    }
});
