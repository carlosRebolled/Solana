// Panel de administración en el servidor: búsquedas, exportaciones, interesados por avisar, blog, archivos del sitio,
// convenios y datos que no se aceptan.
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
import { csvCell, dashboard, toCsv } from '../../src/services/AdminService.js';
import { mediaLibrary, restoreSiteMedia, siteMediaMissing } from '../../src/services/SiteMediaService.js';
import { completeVideo, deleteMedia, storeImage, storeLogo, uploadVideoPart } from '../../src/services/MediaService.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { CourseLead } from '../../src/models/CourseLead.js';
import { Media } from '../../src/models/Media.js';
import { Order } from '../../src/models/Order.js';
import { Post } from '../../src/models/Post.js';
import { User } from '../../src/models/User.js';
import * as AgreementController from '../../src/controllers/admin/AgreementController.js';
import * as LeadController from '../../src/controllers/admin/LeadController.js';
import * as PostController from '../../src/controllers/admin/PostController.js';
import * as SalesController from '../../src/controllers/admin/SalesController.js';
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
    assert.deepEqual(await call(env, UserController.destroy, { method: 'DELETE', params: { id: 'ana' } }), { ok: true, remaining: { feedback: 2, leads: 1, mails: 0 } });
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
    assert.match(await csv('orders'), /^\uFEFF?id,status,provider,email,buyer_name,/);
    for (const formula of ['=1+1', ' =1+1', '＝1+1', '＋1', '－1', '＠x', '\n=1', '\t=1']) assert.ok(csvCell(formula).replace(/^"/, '').startsWith("'"), JSON.stringify(formula));
    assert.equal(csvCell('Ana = Mora'), 'Ana = Mora');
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
    assert.deepEqual(await pending(), [{ course: 'pronto', title: 'Aves', total: 2 }], 'quien ya lo tiene no espera aviso');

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
        id: 'aves', title_es: 'Aves de altura', body_es: 'Un texto con más de veinte caracteres.', status: 'published',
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
    assert.match(resetLink, /login\.html\?restablecer=/);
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
