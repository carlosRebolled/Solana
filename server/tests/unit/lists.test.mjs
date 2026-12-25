// Listas del panel: buscar sin tildes ni mayúsculas, filtros, días de Costa Rica, orden, descargas y permisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { between, digits, matchesWords, where, words } from '../../src/models/search.js';
import { createSession } from '../../src/lib/auth.js';
import * as SalesController from '../../src/controllers/admin/SalesController.js';
import * as UserController from '../../src/controllers/admin/UserController.js';
import * as LeadController from '../../src/controllers/admin/LeadController.js';
import * as MailController from '../../src/controllers/admin/MailController.js';
import * as StudentController from '../../src/controllers/admin/StudentController.js';
import { auditLog, exportCsv } from '../../src/controllers/admin/SiteController.js';
import { auditListRequest, dayRange, leadsUpdateRequest, orderListRequest, studentListRequest, usedFilters, userListRequest } from '../../src/requests/lists.js';

const link = (query = '') => new URL(`https://solara.test/?${query}`);

test('búsqueda: cada palabra en cualquier orden, sin tildes ni mayúsculas, y sin comodines', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'sofia', name: 'Sofía Brenes' }, { id: 'jose', name: 'JOSÉ JIMÉNEZ' }, { id: 'nora', name: 'Nora Ñurinda' }, { id: 'joao', name: 'João Peña' }] });
    await env.DB.prepare("UPDATE users SET phone = '+506 8001-0001' WHERE id = 'jose'").run();
    const find = async (q) => {
        const filter = where([[q, matchesWords(['email', 'full_name', 'phone', digits('phone')]), words(q)]]);
        return (await env.DB.prepare(`SELECT id FROM users ${filter.where} ORDER BY id`).bind(...filter.binds).all()).results.map((row) => row.id);
    };
    assert.deepEqual(await find('Sofia Brenes'), ['sofia']);
    assert.deepEqual(await find('brenes  SOFÍA'), ['sofia']);
    assert.deepEqual([await find('jimenez'), await find('Jiménez jose')], [['jose'], ['jose']]);
    assert.deepEqual([await find('nurinda'), await find('Ñurinda')], [['nora'], ['nora']]);
    assert.deepEqual([await find('João'), await find('pena')], [['joao'], ['joao']]);
    assert.deepEqual([await find('80010001'), await find('8001-0001')], [['jose'], ['jose']]);
    assert.deepEqual([await find('%'), await find('á'.repeat(60)), await find('x'.repeat(5000)), await find("' OR 1=1 --")], [[], [], [], []]);
    assert.equal((await find('')).length, 4);
    assert.equal(JSON.parse(words('a b c d e f g h i j')).length, 8);
});

test('los filtros se unen entre paréntesis y solo los que se usan', () => {
    assert.deepEqual(where([]), { where: '', binds: [] });
    assert.deepEqual(where([['x', 'a = ? OR b = ?', 1, 2], [null, 'c = ?', 3], ...between('d', { fromIso: 'hoy' })]), { where: 'WHERE (a = ? OR b = ?) AND (d >= ?)', binds: [1, 2, 'hoy'] });
});

test('fechas: días de Costa Rica, con «hasta» incluido, y lo que no existe se ignora', () => {
    assert.deepEqual(dayRange(link('from=2026-12-01&to=2026-12-31')), { from: '2026-12-01', to: '2026-12-31', fromIso: '2026-12-01T06:00:00.000Z', beforeIso: '2027-01-01T06:00:00.000Z' });
    assert.equal(dayRange(link('from=2026-12-31&to=2026-12-01')).from, '2026-12-01', 'al revés se cambian');
    for (const value of ['2026-02-31', '2026-13-01', 'ayer', '31/12/2026']) assert.equal(dayRange(link(`from=${value}`)).fromIso, null, value);
});

test('un filtro que no existe se ignora en vez de dar error', () => {
    const orders = orderListRequest(link(`status=paid' OR 1=1&course=a b&provider=raro&sort=total;DROP&q=${'x'.repeat(300)}&coupon=campo5`));
    assert.deepEqual([orders.status, orders.course, orders.provider, orders.sort, orders.coupon, orders.q.length], [null, null, null, 'recent', 'CAMPO5', 120]);
    const now = new Date('2026-12-23T12:00:00Z');
    assert.equal(userListRequest(link('access=30'), now).seenBefore, '2026-11-23T12:00:00.000Z');
    assert.deepEqual([userListRequest(link('access=never')).seenBefore, userListRequest(link('role=team&country=cr')).country, userListRequest(link('role=team')).role], [null, null, 'team']);
    assert.deepEqual([studentListRequest(link('days=99'), now).days, studentListRequest(link('days=7'), now).since], [14, '2026-12-16T12:00:00.000Z']);
    assert.deepEqual(auditListRequest(link("area=x') OR 1=1")).areas, []);
    assert.deepEqual(usedFilters(orderListRequest(link('status=paid&from=2026-12-01'))), { status: 'paid', from: '2026-12-01' });
});

test('marcar varios: de 1 a 200 números, sin repetir', () => {
    assert.deepEqual(leadsUpdateRequest({ ids: [3, 3, 1], notified: true }), { ids: [3, 1], notified: true });
    for (const ids of [undefined, [], ['1'], [0], [1.5], Array.from({ length: 201 }, (_, index) => index + 1)]) assert.throws(() => leadsUpdateRequest({ ids, notified: true }), (error) => error.status === 400 && error.details.field === 'ids');
    assert.throws(() => leadsUpdateRequest({ ids: [1] }), (error) => error.details.field === 'notified');
});

// ---------- Con datos ----------

const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();

async function school() {
    const env = createEnv();
    // D1 admite menos niveles de anidado que SQLite: así la prueba avisa si una consulta se pasa.
    if (env.DB.sqlite?.limits) env.DB.sqlite.limits.exprDepth = 100;
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'aves', topic: 'campo', title: 'Aves de Costa Rica' }, { id: 'mapas', topic: 'campo', title: 'Mapas' }],
        lessons: [1, 2, 3].map((position) => ({ id: `aves-${position}`, course: 'aves', position })),
        users: [{ id: 'admin', role: 'admin', name: 'Jefa' }, { id: 'editor', role: 'editor', name: 'Colabora' }, { id: 'ana', name: 'Ana Jiménez' }, { id: 'beto', name: 'Beto Mora' }, { id: 'caro', name: 'Caro Peña', status: 'disabled' }, { id: 'dani', name: 'Dani Solís' }]
    });
    const run = (sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
    await run("UPDATE users SET country = 'CR', last_login_at = ?, marketing_opt_in = 1 WHERE id = 'ana'", ago(100));
    await run("UPDATE users SET country = 'US', last_login_at = ? WHERE id = 'beto'", ago(100));
    // Beto no vuelve a escribir su clave, pero su sesión se usó ayer.
    await run("INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at) VALUES ('s', 'beto', ?, ?)", ago(-5), ago(1));
    for (const [user, days] of [['ana', 40], ['beto', 30], ['caro', 20], ['dani', 10]]) await run("INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES (?, 'aves', 'purchase', ?)", user, ago(days));
    // Ana terminó; Beto avanza; Caro se detuvo; Dani no ha empezado (su única clase ya no existe).
    for (const [user, position, days] of [['ana', 1, 30], ['ana', 2, 29], ['ana', 3, 28], ['beto', 1, 2], ['caro', 1, 19], ['caro', 2, 18], ['dani', 9, 1]]) await run("INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES (?, 'aves', ?, ?)", user, position, ago(days));
    await run("INSERT INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons) VALUES ('SFS-1111-1111', 'ana', 'aves', 'Ana Jiménez', 'Aves', 'Birds', 3)");
    const order = (id, user, status, provider, total, extra = {}) => run(`INSERT INTO orders (id, user_id, status, provider, currency, subtotal_cents, discount_cents, total_cents, refunded_cents, coupon_code, provider_capture_id, note, created_at, paid_at, refunded_at)
        VALUES (?, ?, ?, ?, 'USD', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`, id, user, status, provider, total, total, extra.refunded ?? 0, extra.coupon ?? null, extra.capture ?? null, extra.note ?? null, extra.at ?? '2026-12-10T12:00:00.000Z', ['paid', 'refunded'].includes(status) ? extra.at ?? '2026-12-10T12:00:00.000Z' : null, status === 'refunded' ? '2026-12-20T12:00:00.000Z' : null);
    await run("INSERT INTO coupons (code, kind, value) VALUES ('CAMPO5', 'percent', 5)");
    await order('SOL-1', 'ana', 'paid', 'paypal', 5000, { coupon: 'CAMPO5', capture: 'CAP-ABC', at: '2026-12-01T05:59:59.000Z' });
    await order('SOL-2', 'beto', 'paid', 'paypal', 4000, { refunded: 1000, note: 'PayPal devolvió una parte', at: '2026-12-01T06:00:00.000Z' });
    await order('SOL-3', 'beto', 'paid', 'demo', 9900);
    await order('SOL-4', 'caro', 'pending', 'paypal', 4900, { capture: 'CAP-REV' });
    await order('SOL-5', 'caro', 'pending', 'paypal', 4900);
    await order('SOL-6', 'dani', 'refunded', 'paypal', 3900);
    await run("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-1', 'aves', 'Aves de Costa Rica', 5000), ('SOL-2', 'mapas', 'Mapas', 4000)");
    return env;
}

async function call(env, action, { method = 'GET', query = '', user = 'admin', params = {}, body } = {}) {
    const session = await createSession(env, new Request('https://solara.test/'), user);
    return action(new Request(`https://solara.test/?${query}`, { method, headers: { Cookie: session.split(';')[0], 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params);
}
const get = async (...args) => (await call(...args)).json();

test('pedidos: cada filtro, el orden y la suma de lo cobrado de verdad', async () => {
    const env = await school();
    const list = async (query) => { const { orders, total, sums } = await get(env, SalesController.orders, { query }); assert.equal(orders.length, total); return { ids: orders.map((order) => order.id).sort().join(' '), sums }; };
    // SOL-5 abrió la página de pago y no pagó: sin filtros no sale, pero se encuentra por su estado o al buscar.
    const cases = { '': 'SOL-1 SOL-2 SOL-3 SOL-4 SOL-6', 'status=unfinished': 'SOL-5', 'q=caro': 'SOL-4 SOL-5', 'q=sol-5': 'SOL-5', 'q=jimenez': 'SOL-1', 'q=cap-abc': 'SOL-1', 'q=campo5': 'SOL-1', 'status=paid': 'SOL-1 SOL-2 SOL-3', 'status=partial': 'SOL-2', 'status=review': 'SOL-4', 'status=pending': 'SOL-4 SOL-5', 'provider=demo': 'SOL-3', 'course=mapas': 'SOL-2', 'coupon=campo5': 'SOL-1', 'note=1': 'SOL-2',
        // El día va de medianoche a medianoche de Costa Rica (6 a. m. UTC).
        'from=2026-12-01&to=2026-12-01': 'SOL-2', 'to=2026-11-30': 'SOL-1', 'date=refunded&from=2026-12-20': 'SOL-6', 'status=paid&q=beto&provider=paypal&course=mapas&note=1&from=2026-12-01&to=2026-12-02&sort=total': 'SOL-2', 'status=raro': 'SOL-1 SOL-2 SOL-3 SOL-4 SOL-6' };
    for (const [query, expected] of Object.entries(cases)) assert.equal((await list(query)).ids, expected, query);
    assert.deepEqual((await list('')).sums, [{ currency: 'USD', orders: 5, paid: 80 }], 'sin lo devuelto, lo pendiente ni los de prueba');
    assert.deepEqual((await list('q=nadie')).sums, []);
    const order = (await get(env, SalesController.orders, { query: 'sort=total' })).orders.map((row) => row.id);
    assert.equal(order[0], 'SOL-3');
    assert.equal((await get(env, SalesController.orders, { query: 'sort=oldest' })).orders[0].id, 'SOL-1');
    await assert.rejects(call(env, SalesController.orders, { user: 'editor' }), { status: 403 });
});

test('personas: filtros, última visita, lo pagado de verdad y el equipo con su trabajo', async () => {
    const env = await school();
    const list = async (query) => (await get(env, UserController.index, { query })).users;
    // Entrar con la sesión de la prueba cuenta como visita de la administradora.
    const cases = { 'role=team': 'admin editor', 'role=student&status=disabled': 'caro', 'country=CR': 'ana', 'marketing=1': 'ana', 'course=none': 'admin editor', 'course=aves&q=mora': 'beto', 'access=30&role=student': 'ana', 'access=never&role=student': 'caro dani', 'q=pena': 'caro' };
    for (const [query, expected] of Object.entries(cases)) assert.equal((await list(query)).map((user) => user.id).sort().join(' '), expected, query);
    const beto = (await list('q=beto'))[0];
    assert.equal(beto.spent, 30, 'sin la devolución ni el pedido de prueba');
    assert.ok(beto.seenAt > ago(2), 'la última visita es la de su sesión');
    assert.deepEqual((await list('sort=name&role=student')).map((user) => user.id), ['ana', 'beto', 'caro', 'dani']);
    assert.deepEqual((await list('sort=spent'))[0].id, 'ana');
    const page = await get(env, UserController.index, { query: 'q=ana' });
    assert.deepEqual([page.total, page.accounts, page.countries], [1, 6, ['CR', 'US']]);
    assert.ok(!JSON.stringify(page).includes('disabled$'), 'la contraseña guardada nunca sale');

    await env.DB.batch(['editor', 'admin'].map((id) => env.DB.prepare("INSERT INTO audit_log (user_id, action, target, detail) VALUES (?, 'course.update', 'aves', '{}')").bind(id)));
    await env.DB.prepare("INSERT INTO audit_log (user_id, action, target, at) VALUES ('editor', 'course.update', 'aves', ?)").bind(ago(60)).run();
    await env.DB.prepare("INSERT INTO posts (id, status, topic, image, title_es, author_id) VALUES ('uno', 'draft', 'campo', 'field', 'Uno', 'editor')").run();
    assert.deepEqual((await list('role=team&q=colabora'))[0].work, { changes: 1, posts: 0, drafts: 1 });
    assert.equal((await list('q=colabora'))[0].work, undefined);
    const { work, mails, leads } = await get(env, UserController.show, { params: { id: 'editor' } });
    assert.deepEqual([work.changes, work.drafts, work.recent.length, work.recent[0].target_name], [1, 1, 2, 'Aves de Costa Rica']);
    assert.deepEqual([mails, leads], [[], []]);
    const ana = await get(env, UserController.show, { params: { id: 'ana' } });
    assert.equal(ana.work, undefined, 'la ficha de un estudiante no trae trabajo del panel');
    assert.deepEqual({ ...ana.progress[0], last_at: undefined }, { course_id: 'aves', done: 3, lessons: 3, last_at: undefined });
    await assert.rejects(call(env, UserController.store, { method: 'POST', body: { firstName: 'Ana', lastName: 'Jiménez', email: 'ANA@example.test', role: 'editor' } }), (error) => error.status === 409 && error.details.user === 'ana');
});

test('estudiantes de un curso: cómo va cada uno; el colaborador ve nombres y avance, no correos', async () => {
    const env = await school();
    const list = (query = '', user = 'admin') => get(env, StudentController.index, { query, user, params: { id: 'aves' } });
    const all = await list();
    assert.deepEqual(all.totals, { total: 4, not_started: 1, active: 1, stalled: 1, finished: 1 });
    assert.deepEqual(all.students.map((row) => [row.id, row.state, row.done, row.lessons, row.folio]), [['dani', 'not_started', 0, 3, null], ['caro', 'stalled', 2, 3, null], ['beto', 'active', 1, 3, null], ['ana', 'finished', 3, 3, 'SFS-1111-1111']]);
    assert.deepEqual((await list('state=stalled')).students.map((row) => row.id), ['caro']);
    assert.deepEqual((await list('days=30')).totals.stalled, 0, 'con 30 días de margen, Caro sigue avanzando');
    assert.deepEqual((await list('q=pena&sort=name')).total, 1);
    assert.deepEqual((await list('sort=progress')).students[0].id, 'ana');
    const seen = await list('q=ana', 'editor');
    assert.deepEqual([seen.students.map((row) => row.full_name).length, seen.students.some((row) => 'email' in row)], [1, false], 've los nombres y el avance, sin correos');
    assert.equal((await list('q=example.test', 'editor')).total, 0, 'tampoco los encuentra buscando por correo');
    assert.deepEqual(seen.lessons.map((row) => [row.position, row.done, row.waiting]), [[1, 3, 0], [2, 2, 0], [3, 1, 1]], 'cuántas personas completaron cada clase y dónde se detuvieron');
    assert.deepEqual(all.students.map((row) => row.next_position), [1, 3, 2, null]);
    await assert.rejects(call(env, StudentController.index, { user: 'ana', params: { id: 'aves' } }), { status: 403 });
    await assert.rejects(call(env, StudentController.index, { params: { id: 'nada' } }), { status: 404 });
});

test('descargas: siguen los filtros de su lista, quedan anotadas y respetan los permisos', async () => {
    const env = await school();
    const csv = async (kind, query = '', user = 'admin') => (await (await call(env, exportCsv, { query, user, params: { kind } })).text()).split('\r\n');
    assert.equal((await csv('orders')).length, 6, 'los mismos que la lista');
    const states = async (query) => (await csv('orders', query)).slice(1).map((line) => line.split(',').slice(0, 2).join(' ')).sort();
    assert.deepEqual(await states('q=caro'), ['SOL-4 En revisión de PayPal', 'SOL-5 Sin terminar']);
    assert.equal((await csv('orders', 'status=partial')).length, 2);
    assert.equal((await csv('users', 'role=team')).length, 3);
    assert.equal((await csv('enrollments', 'q=ana')).length, 2);
    assert.equal((await csv('enrollments')).length, 5);
    const students = await csv('students', 'course=aves&state=finished');
    assert.equal(students[0].replace('\uFEFF', ''), 'Nombre,Correo,Clases completadas,Clases del curso,Última clase,Acceso desde,Origen,Certificado');
    assert.match(students[1], /^Ana Jiménez,ana@example\.test,3,3,.*,Compra,SFS-1111-1111$/);
    const { detail } = await env.DB.prepare("SELECT detail FROM audit_log WHERE action = 'export' ORDER BY id DESC LIMIT 1").first();
    assert.deepEqual(JSON.parse(detail), { rows: 1, course: 'aves', state: 'finished', days: 14 });
    await assert.rejects(csv('students'), { status: 404 });
    for (const kind of ['orders', 'users', 'students', 'scholarships', 'enrollments', 'leads']) await assert.rejects(csv(kind, 'course=aves', 'editor'), { status: 403 }, kind);

    await env.DB.prepare("INSERT INTO feedback (id, kind, message, status) VALUES ('m1', 'queja', 'Uno', 'new'), ('m2', 'pregunta', 'Dos', 'resolved')").run();
    assert.equal((await csv('feedback')).length, 3);
    assert.equal((await csv('feedback', 'kind=queja', 'editor')).length, 2);

    await env.DB.prepare("INSERT INTO agreements (id, institution, code, seats) VALUES ('c1', 'Liceo', 'BECA-1', 5), ('c2', 'Colegio', 'BECA-2', 5)").run();
    await env.DB.prepare("INSERT INTO agreement_redemptions (agreement_id, user_id, course_id) VALUES ('c1', 'ana', 'aves'), ('c2', 'beto', 'aves')").run();
    const grants = await csv('scholarships', 'agreement=c1');
    assert.equal(grants.length, 2);
    assert.match(grants[1], /^Liceo,BECA-1,Ana Jiménez,ana@example\.test,Aves de Costa Rica,.*,3,3,/);
});

test('interesados: marcar varios no toca la fecha de quien ya estaba avisado', async () => {
    const env = await school();
    const lead = (id, email, at = null) => env.DB.prepare("INSERT INTO course_leads (id, course_id, name, email, consent_at, notified_at, language) VALUES (?, 'aves', ?, ?, '2026-12-01T00:00:00.000Z', ?, 'es')").bind(id, email.split('@')[0], email, at).run();
    await lead(1, 'uno@example.test'); await lead(2, 'dos@example.test', '2026-12-02T00:00:00.000Z'); await lead(3, 'ana@example.test');
    const mark = (body, user) => call(env, LeadController.updateMany, { method: 'PUT', body, user });
    await assert.rejects(mark({ ids: [1], notified: true }, 'editor'), { status: 403 });
    await assert.rejects(mark({ ids: [], notified: true }), { status: 400 });
    const csv = async (query) => (await (await call(env, exportCsv, { query, params: { kind: 'leads' } })).text()).split('\r\n').length - 1;
    assert.deepEqual([await csv('status=pending'), await csv('status=notified'), await csv('status=enrolled'), await csv('q=dos&language=es&course=aves'), await csv('language=en')], [1, 1, 1, 1, 0]);
    assert.equal((await (await mark({ ids: [1, 2, 99], notified: true })).json()).changed, 1);
    const at = async (id) => (await env.DB.prepare('SELECT notified_at FROM course_leads WHERE id = ?').bind(id).first()).notified_at;
    assert.ok(await at(1));
    assert.equal(await at(2), '2026-12-02T00:00:00.000Z');
    assert.equal((await (await mark({ ids: [1, 2, 3], notified: false })).json()).changed, 2);
    assert.equal(await at(2), null);
    const entries = (await env.DB.prepare("SELECT target FROM audit_log WHERE action = 'lead.update' ORDER BY id").all()).results.map((row) => row.target);
    assert.deepEqual(entries, ['1 persona', '2 personas'], 'una línea por cada vez');
    assert.equal((await get(env, LeadController.index)).total, 3);
});

test('registro y correos: por persona, fecha y tipo, con el nombre de lo que se cambió y el total', async () => {
    const env = await school();
    const log = (user, action, target, at) => env.DB.prepare('INSERT INTO audit_log (user_id, action, target, detail, at) VALUES (?, ?, ?, ?, ?)').bind(user, action, target, '{"course":"aves"}', at).run();
    await log('admin', 'enrollment.grant', 'ana', '2026-12-10T12:00:00Z'); await log('editor', 'course.update', 'aves', '2026-12-11T05:00:00Z'); await log('editor', 'lesson.update', 'aves-2', '2026-12-12T12:00:00Z');
    const list = (query) => get(env, auditLog, { query });
    const all = await list('');
    assert.deepEqual(all.entries.map((row) => row.target_name), ['Aves de Costa Rica · aves-2', 'Aves de Costa Rica', 'Ana Jiménez']);
    assert.deepEqual([all.total, all.people.map((row) => row.name)], [3, ['Colabora', 'Jefa']]);
    for (const [query, total] of [['user=editor', 2], ['area=course', 1], ['q=jimenez', 1], ['from=2026-12-10&to=2026-12-10', 2], ['user=editor&area=lesson&q=aves&from=2026-12-12', 1]]) assert.equal((await list(query)).total, total, query);

    const mail = (id, sender, feedback, at) => env.DB.prepare('INSERT INTO sent_mails (id, user_id, feedback_id, to_email, to_name, subject, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, sender, feedback, 'ana@example.test', 'Ana Jiménez', `Asunto ${id}`, 'Hola', at).run();
    await env.DB.prepare("INSERT INTO feedback (id, kind, message) VALUES ('m1', 'queja', 'Uno')").run();
    await mail('a', 'admin', null, '2026-12-10T12:00:00.000Z'); await mail('b', 'editor', 'm1', '2026-12-15T12:00:00.000Z');
    const mails = async (query) => (await get(env, MailController.index, { query }));
    for (const [query, ids] of [['', 'b a'], ['type=reply', 'b'], ['type=other', 'a'], ['sender=admin', 'a'], ['q=jimenez&from=2026-12-12', 'b']]) assert.equal((await mails(query)).mails.map((row) => row.id).join(' '), ids, query);
    assert.equal((await mails('')).senders.length, 2);
    assert.deepEqual(Object.keys(await mails('only=status')), ['status']);
    assert.equal((await get(env, UserController.show, { params: { id: 'ana' } })).mails.length, 2);
    const coupon = (await get(env, SalesController.coupons)).coupons[0];
    assert.deepEqual([coupon.orders, coupon.sold], [1, 50]);
});
