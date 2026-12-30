// Notificaciones del campus: cada hecho real avisa una sola vez, en el mismo lote que lo guarda, y cada persona ve y cambia
// solo las suyas.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { TEAM_KINDS } from '../../src/models/Notification.js';
import { courseRequest } from '../../src/requests/catalog.js';
import * as accounts from '../../src/services/AccountService.js';
import * as catalog from '../../src/services/CourseService.js';
import * as orders from '../../src/services/OrderService.js';
import * as rewards from '../../src/services/RewardService.js';
import * as users from '../../src/services/UserService.js';
import { issueCertificates, setCertificateRevoked } from '../../src/services/CertificateService.js';
import { redeemScholarship } from '../../src/services/AgreementService.js';
import { handlePaypalEvent } from '../../src/services/CheckoutService.js';
import { sendStaffMail } from '../../src/services/MailService.js';
import { dailyCleanup } from '../../src/services/AdminService.js';
import { announceNewLessons, announceOpenCourses, dailyNotices } from '../../src/services/NotificationService.js';
import * as say from '../../src/views/notifications.js';
import { seedRows } from '../../scripts/seed.mjs';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const admin = { id: 'jefa', role: 'admin' };
// Avisos que tiene una persona en su bandeja, del más viejo al más nuevo.
const box = (env, user, kind = null) => all(env, `SELECT n.* FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id
    WHERE r.user_id = ?1 AND r.hidden_at IS NULL AND (?2 IS NULL OR n.kind = ?2) ORDER BY n.id`, user, kind);
const kinds = async (env, user) => (await box(env, user)).map((row) => row.kind);

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [
            { id: 'campo', topic: 'campo', title: 'Diseño de campo' }, { id: 'aves', topic: 'campo', title: 'Aves' }, { id: 'borrador', topic: 'campo', status: 'draft', title: 'Borrador' },
            { id: 'pronto', topic: 'campo', status: 'coming_soon', title: 'Pronto' },
            { id: 'reserva', topic: 'campo', status: 'coming_soon', early_price_cents: 1000, launch_date: '2999-01-15', title: 'Reserva' }
        ],
        lessons: [['c1', 'campo', 1], ['c2', 'campo', 2], ['a1', 'aves', 1], ['b1', 'borrador', 1], ['p1', 'pronto', 1], ['r1', 'reserva', 1]].map(([id, course, position]) => ({ id, course, position, video_key: `videos/${id}` })),
        users: [{ id: 'ana', name: 'Ana' }, { id: 'beto', name: 'Beto' }, { id: 'carla', name: 'Carla', status: 'disabled' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }, { id: 'otra', role: 'editor', name: 'Otra' }]
    });
    // Como deja la migración una base que ya funcionaba.
    await run(env, "UPDATE courses SET open_notice_at = '2026-01-01T00:00:00Z' WHERE status = 'published'");
    await run(env, "UPDATE lessons SET announced_at = '2026-01-01T00:00:00Z' WHERE course_id IN ('campo', 'aves')");
    return env;
}
// Una compra de hace dos meses: lejos de sus 12 meses de acceso, para que no se sume el aviso de vencimiento.
const twoMonthsAgo = () => new Date(Date.now() - 60 * 864e5).toISOString();
const enroll = (env, user, course, at = twoMonthsAgo()) => run(env, "INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES (?, ?, 'purchase', ?)", user, course, at);
async function order(env, id, courses, { user = 'ana', provider = 'paypal', total = 3900, status = 'pending', coupon = null } = {}) {
    await run(env, "INSERT INTO orders (id, user_id, status, provider, currency, subtotal_cents, total_cents, coupon_code, provider_capture_id) VALUES (?, ?, ?, ?, 'USD', ?, ?, ?, 'CAP')", id, user, status, provider, total, total, coupon);
    for (const course of courses) await run(env, 'INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES (?, ?, ?, ?)', id, course, course, total);
}
const form = async (env, id, changes) => {
    const row = await one(env, 'SELECT * FROM courses WHERE id = ?', id);
    return courseRequest(env.DB, { ...row, price: row.price_cents / 100, early_price: row.early_price_cents === null ? null : row.early_price_cents / 100, ...changes });
};
const save = async (env, id, changes) => catalog.updateCourse(env, id, await form(env, id, changes), { confirmed: true });

// ---------- Hechos de una persona ----------

test('cuenta nueva: bienvenida en los dos idiomas; crearla en el equipo no avisa', async () => {
    const env = await school();
    const person = { password: 'una clave larga 1', firstName: 'Eva', lastName: 'Mora', country: 'CR', language: 'en', consent: { termsVersion: '1.0', adult: true, marketing: false } };
    const eva = await accounts.register(env, '1.1.1.1', { ...person, email: 'eva@x.test' });
    const [first] = await box(env, eva.id);
    assert.deepEqual([first.kind, first.title_es, first.title_en, first.created_by], ['welcome', 'Te damos la bienvenida a Solara', 'Welcome to Solara', null]);
    await assert.rejects(accounts.register(env, '1.1.1.1', { ...person, email: 'eva@x.test' }), (error) => error.status === 409);
    const made = await users.createUser(env, 'https://x.test', admin, { ...person, email: 'colabora@x.test', role: 'editor' });
    assert.deepEqual(await box(env, made.id), []);
    assert.equal((await accounts.profile(env, eva)).notifications.unread, 1);
});

test('compra: un solo aviso por pedido aunque PayPal, la página y la tarea diaria lo entreguen a la vez', async () => {
    const env = await school();
    await order(env, 'P1', ['campo', 'reserva']);
    await Promise.all([1, 2, 3].map(() => orders.fulfillOrder(env, 'P1', { captureId: 'CAP', confirmedPayment: true })));
    await orders.fulfillOrder(env, 'P1');
    const mine = await box(env, 'ana');
    assert.equal(mine.length, 1);
    assert.deepEqual([mine[0].event_key, mine[0].link], ['purchase:P1', './campus.html#courses']);
    assert.equal(mine[0].body_es, 'Ya tienes acceso a «Diseño de campo». Reservaste «Reserva». Sus clases se abren el 15 de enero de 2999.');
    assert.equal(mine[0].body_en, 'You now have access to “Diseño de campo”. You reserved “Reserva”. Its lessons open on January 15, 2999.');
});

test('compra que no se entrega (cupón sin usos): no avisa', async () => {
    const env = await school();
    await run(env, "INSERT INTO coupons (code, kind, value, max_uses, used) VALUES ('LLENO', 'percent', 100, 1, 1)");
    await order(env, 'G1', ['campo'], { provider: 'free', total: 0, coupon: 'LLENO' });
    await assert.rejects(orders.fulfillOrder(env, 'G1'), (error) => error.status === 409);
    assert.deepEqual(await all(env, 'SELECT * FROM notifications'), []);
});

test('reembolso: dice a qué cursos pierde el acceso y cuáles conserva; repetirlo no avisa otra vez', async () => {
    const env = await school();
    await order(env, 'P1', ['campo', 'aves']); await order(env, 'P2', ['aves']);
    for (const id of ['P1', 'P2']) await orders.fulfillOrder(env, id);
    for (let time = 0; time < 2; time += 1) await orders.refundOrder(env, 'P1', { revoke: true });
    const refunds = await box(env, 'ana', 'refund');
    assert.deepEqual(refunds.map((row) => row.body_es), ['Registramos el reembolso de tu compra. Ya no tienes acceso a «Diseño de campo». Conservas el acceso a «Aves».']);
    assert.deepEqual((await all(env, "SELECT course_id FROM enrollments WHERE user_id = 'ana'")).map((row) => row.course_id), ['aves'], 'lo que dice el aviso es lo que pasó');
});

test('pago rechazado después por PayPal: avisa una vez; uno que ya se había pagado, no', async () => {
    const env = await school();
    await order(env, 'P1', ['campo']); await order(env, 'P2', ['aves'], { status: 'paid' });
    const denied = (id) => handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.DENIED', resource: { id: 'CAP', custom_id: id } });
    for (const id of ['P1', 'P1', 'P2']) await denied(id);
    assert.deepEqual((await box(env, 'ana')).map((row) => row.event_key), ['payment_failed:P1']);
});

test('PayPal devolvió el dinero antes de entregar: el pedido se cierra y se avisa una vez', async () => {
    const env = await school();
    await order(env, 'P1', ['campo']);
    const refunded = { event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { custom_id: 'P1', amount: { value: '39.00', currency_code: 'USD' }, links: [{ rel: 'up', href: 'https://paypal.test/CAP' }] } };
    for (let time = 0; time < 2; time += 1) await handlePaypalEvent(env, refunded);
    assert.deepEqual((await box(env, 'ana')).map((row) => [row.event_key, row.title_es]), [['refund:P1', 'PayPal devolvió tu pago']]);
    assert.equal((await one(env, "SELECT status FROM orders WHERE id = 'P1'")).status, 'refunded');
});

test('acceso dado o quitado desde el panel: avisa cada cambio real; un borrador, solo cuando abre', async () => {
    const env = await school();
    const give = (course) => users.grantEnrollment(env, admin, 'ana', { course, source: 'admin' });
    await give('campo');
    await assert.rejects(give('campo'), (error) => error.status === 409);
    await users.revokeEnrollment(env, 'ana', 'campo');
    await assert.rejects(users.revokeEnrollment(env, 'ana', 'campo'), (error) => error.status === 404);
    await give('campo'); await give('borrador'); await give('reserva');
    const mine = await box(env, 'ana');
    assert.deepEqual(mine.map((row) => [row.kind, row.course_id]), [['access', 'campo'], ['access_removed', 'campo'], ['access', 'campo'], ['access', 'reserva']]);
    assert.match(mine.at(-1).body_es, /Sus clases se abren el 15 de enero de 2999\.$/);
    await save(env, 'borrador', { status: 'published' });
    assert.deepEqual((await box(env, 'ana')).slice(4).map((row) => [row.kind, row.course_id]), [['course_open', 'borrador']]);
});

test('beca: el aviso nombra el colegio y no se repite', async () => {
    const env = await school();
    await run(env, "INSERT INTO agreements (id, institution, code, seats) VALUES ('conv', 'Colegio Los Ríos', 'RIOS', 5)");
    await redeemScholarship(env, { id: 'ana' }, { code: 'RIOS', course: 'campo' });
    await assert.rejects(redeemScholarship(env, { id: 'ana' }, { code: 'RIOS', course: 'aves' }), (error) => error.status === 409);
    const mine = await box(env, 'ana');
    assert.deepEqual([mine.length, mine[0].body_es], [1, 'Tienes acceso a «Diseño de campo» con la beca de Colegio Los Ríos. Ya puedes ver sus clases.']);
});

test('certificado: dos pestañas a la vez dejan uno; anular o restaurar dos veces avisa solo cuando cambia', async () => {
    const env = await school();
    const ana = await one(env, "SELECT * FROM users WHERE id = 'ana'");
    await enroll(env, 'ana', 'campo');
    for (const position of [1, 2]) await run(env, "INSERT INTO lesson_progress (user_id, course_id, position) VALUES ('ana', 'campo', ?)", position);
    await Promise.all([issueCertificates(env, ana), issueCertificates(env, ana)]);
    const { id: folio } = await one(env, 'SELECT id FROM certificates');
    for (const revoked of [true, true, false, false]) await setCertificateRevoked(env, folio, revoked);
    assert.deepEqual(await kinds(env, 'ana'), ['certificate', 'certificate_revoked', 'certificate_restored']);
    await assert.rejects(setCertificateRevoked(env, 'SFS-NOPE', true), (error) => error.status === 404);
});

test('créditos del equipo y premio por invitar: cada uno su aviso, sin decir quién compró', async () => {
    const env = await school();
    await rewards.adjustCredits(env, admin, 'ana', { amount: 50, note: 'Por la demora' });
    await rewards.adjustCredits(env, admin, 'ana', { amount: -1, note: 'Corrección' });
    assert.deepEqual((await box(env, 'ana')).map((row) => [row.title_es, row.body_es]), [['Recibiste 50 créditos', 'Por la demora'], ['Se descontó 1 crédito', 'Corrección']]);
    await run(env, "UPDATE users SET referred_by = 'ana' WHERE id = 'beto'");
    await order(env, 'P1', ['campo'], { user: 'beto' }); await order(env, 'P2', ['aves'], { user: 'beto' });
    for (const id of ['P1', 'P2']) await orders.fulfillOrder(env, id);
    const prize = await box(env, 'ana', 'referral');
    assert.equal(prize.length, 1);
    assert.doesNotMatch(JSON.stringify([prize[0].title_es, prize[0].body_es, prize[0].title_en, prize[0].body_en]), /beto|P1/i);
});

test('contraseña nueva: queda un aviso en la cuenta', async () => {
    const env = await school();
    const eva = await accounts.register(env, '1.1.1.1', { email: 'eva@x.test', password: 'una clave larga 1', firstName: 'Eva', lastName: 'M', language: 'es' });
    await accounts.changePassword(env, eva, { current: 'una clave larga 1', password: 'otra clave larga 2' });
    assert.deepEqual(await kinds(env, eva.id), ['welcome', 'password']);
});

test('respuesta a un mensaje: avisa solo si se escribió con la cuenta, no porque coincida el correo', async () => {
    const env = Object.assign(await school(), { MAIL_PROVIDER: 'cloudflare', MAIL_FROM: 'info@x.test', EMAIL: { send: async () => {} } });
    await run(env, "INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f1', 'pregunta', 'Hola, ¿cuándo?', 'ana@example.test', 'ana'), ('f2', 'pregunta', 'Hola otra vez', 'beto@example.test', NULL)");
    for (const feedback of ['f1', 'f2']) await sendStaffMail(env, admin, { feedback, subject: 'Re', body: 'Respuesta privada', done: true });
    const [mine] = await box(env, 'ana');
    assert.equal(mine.kind, 'reply');
    assert.doesNotMatch(JSON.stringify(mine), /privada|cuándo/);
    assert.deepEqual(await box(env, 'beto'), []);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM feedback WHERE status = 'resolved'")).n, 2);
    env.EMAIL.send = async () => { throw new Error('caído'); };
    const { error } = console; console.error = () => {};
    try { await assert.rejects(sendStaffMail(env, admin, { feedback: 'f1', subject: 'Re', body: 'x' }), (failure) => failure.status === 502); } finally { console.error = error; }
    assert.equal((await box(env, 'ana')).length, 1, 'si el correo no salió, no se dice que salió');
});

// ---------- Cursos y clases ----------

test('apertura: el día del lanzamiento avisa la tarea diaria; si se abre antes, avisa al guardar; nunca dos veces', async () => {
    const env = await school();
    await enroll(env, 'ana', 'reserva');
    await dailyNotices(env);
    assert.deepEqual(await kinds(env, 'ana'), [], 'todavía no abre');
    await run(env, "UPDATE courses SET launch_date = ? WHERE id = 'reserva'", schoolToday());
    await enroll(env, 'beto', 'reserva', new Date().toISOString());
    await Promise.all([dailyNotices(env), dailyNotices(env)]);
    await save(env, 'reserva', { status: 'published' });
    await dailyNotices(env);
    assert.deepEqual((await box(env, 'ana')).map((row) => [row.kind, row.title_es]), [['course_open', '«Reserva» ya abrió']]);
    assert.deepEqual(await box(env, 'beto'), [], 'lo compró ya abierto');

    const early = await school();
    await enroll(early, 'ana', 'reserva');
    await save(early, 'reserva', { status: 'published' });
    await dailyNotices(early);
    assert.deepEqual(await kinds(early, 'ana'), ['course_open'], 'sus clases no se avisan otra vez como nuevas');
});

test('fecha nueva de un Early Bird: avisa a quien lo reservó', async () => {
    const env = await school();
    await enroll(env, 'ana', 'reserva');
    await save(env, 'reserva', { status: 'presale', description_es: 'Solo cambió el texto.' });
    assert.deepEqual(await kinds(env, 'ana'), []);
    await save(env, 'reserva', { status: 'presale', launch_date: '2999-03-01' });
    assert.deepEqual((await box(env, 'ana')).map((row) => row.body_es), ['Ahora sus clases se abren el 1 de marzo de 2999.']);
});

test('clases nuevas: un aviso por curso y día, sin las que no tienen video ni las de un borrador, y no a quien acaba de comprar', async () => {
    const env = await school();
    await enroll(env, 'ana', 'campo'); await enroll(env, 'beto', 'campo', new Date().toISOString()); await enroll(env, 'ana', 'borrador');
    const data = { title_es: 'Nueva', title_en: 'New', summary_es: '', summary_en: '', is_preview: 0, duration_s: null };
    const ids = [];
    for (let time = 0; time < 4; time += 1) ids.push((await catalog.createLesson(env, 'campo', data)).id);
    for (const id of ids.slice(0, 3)) await run(env, 'UPDATE lessons SET video_key = ? WHERE id = ?', `videos/${id}`, id);
    await catalog.createLesson(env, 'borrador', data);
    await Promise.all([dailyNotices(env), dailyNotices(env)]);
    const mine = await box(env, 'ana');
    assert.deepEqual(mine.map((row) => [row.title_es, row.title_en, row.link]), [['3 clases nuevas en «Diseño de campo»', '3 new lessons in “Diseño de campo”', './campus.html#course/campo/3']]);
    assert.deepEqual(await box(env, 'beto'), []);
    // Cambiar el video no repite; el video de la que faltaba, sí avisa.
    await run(env, "UPDATE lessons SET video_key = 'videos/otro' WHERE id = ?", ids[0]);
    await run(env, "UPDATE lessons SET video_key = 'videos/cuarta' WHERE id = ?", ids[3]);
    await dailyNotices(env);
    assert.deepEqual((await box(env, 'ana')).slice(1).map((row) => row.title_es), ['Clase nueva en «Diseño de campo»']);
});

// Con los pagos apagados nadie puede comprar: el aviso espera (la última prueba de este bloque).
const PAYMENTS = { PAYPAL_CLIENT_ID: 'id', PAYPAL_SECRET: 'clave', PAYPAL_ENV: 'live' };

test('«Avísame»: al salir a la venta avisa a quien lo pidió con su cuenta; un correo sin confirmar no', async () => {
    const env = Object.assign(await school(), PAYMENTS);
    await run(env, "UPDATE users SET email_verified = 1 WHERE id = 'beto'");
    await run(env, `INSERT INTO course_leads (course_id, name, email, user_id, consent_at) VALUES ('pronto', 'Ana', 'ana@example.test', 'ana', '2026-01-01'),
        ('pronto', 'Beto', 'beto@example.test', NULL, '2026-01-01'), ('pronto', 'Edi', 'edi@example.test', NULL, '2026-01-01'), ('pronto', 'Nadie', 'nadie@example.test', NULL, '2026-01-01')`);
    await save(env, 'pronto', { status: 'published' });
    await save(env, 'pronto', { status: 'coming_soon' });
    await save(env, 'pronto', { status: 'published' });
    for (const user of ['ana', 'beto']) assert.deepEqual(await kinds(env, user), ['course_available'], user);
    assert.deepEqual(await box(env, 'edi'), []);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM course_leads WHERE notified_at IS NULL')).n, 4, 'el correo prometido sigue pendiente');
});

test('«Avísame»: disponible sin precio todavía no se puede comprar; avisa una vez, cuando ya lo tiene', async () => {
    const env = Object.assign(await school(), PAYMENTS);
    await run(env, "UPDATE courses SET price_cents = NULL WHERE id = 'pronto'");
    await run(env, "INSERT INTO course_leads (course_id, name, email, user_id, consent_at) VALUES ('pronto', 'Ana', 'ana@example.test', 'ana', '2026-01-01')");
    const change = async (changes) => catalog.updateCourse(env, 'pronto', { ...await form(env, 'pronto', { price: null }), ...changes }, { confirmed: true });
    await change({ status: 'published' });
    assert.deepEqual(await kinds(env, 'ana'), []);
    await change({ price_cents: 3900 });
    assert.deepEqual(await kinds(env, 'ana'), ['course_available']);
    await change({ price_cents: 4500 });
    assert.deepEqual(await kinds(env, 'ana'), ['course_available'], 'cambiar el precio no repite el aviso');
});

test('«Avísame» con los pagos apagados: espera al día en que se encienden y avisa una sola vez', async () => {
    const env = await school();
    await run(env, "INSERT INTO course_leads (course_id, name, email, user_id, consent_at) VALUES ('pronto', 'Ana', 'ana@example.test', 'ana', '2026-01-01')");
    await save(env, 'pronto', { status: 'published' });
    await dailyNotices(env);
    assert.deepEqual(await kinds(env, 'ana'), [], 'todavía nadie puede comprarlo');
    Object.assign(env, PAYMENTS);
    await dailyNotices(env);
    await dailyNotices(env);
    await run(env, "UPDATE notifications SET event_key = 'otro-dia' WHERE kind = 'course_available'");
    await dailyNotices(env);
    assert.deepEqual(await kinds(env, 'ana'), ['course_available']);
});

test('base nueva sembrada: lo que ya estaba abierto no se anuncia; una clase agregada después, sí', async () => {
    const env = createEnv();
    env.DB.sqlite.exec(seedRows().join('\n'));
    await seed(env, { users: [{ id: 'ana', name: 'Ana' }] });
    await enroll(env, 'ana', 'campo');
    // Entró hoy: si no, le llegaría además el recordatorio de quien dejó de estudiar (followUp.test.mjs).
    await run(env, "INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at) VALUES ('hoy', 'ana', '2999-01-01T00:00:00Z', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))");
    await dailyNotices(env);
    assert.deepEqual(await box(env, 'ana'), []);
    await run(env, "INSERT INTO lessons (id, course_id, position, title_es, title_en, video_key) VALUES ('campo-nueva', 'campo', 99, 'Nueva', 'New', 'videos/nueva')");
    await dailyNotices(env);
    assert.deepEqual(await kinds(env, 'ana'), ['lessons']);
});

// ---------- API ----------

async function api(env, user, method, path, body, headers = {}) {
    const cookie = user ? (await createSession(env, new Request('http://localhost/'), user)).split(';')[0] : '';
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: body && JSON.stringify(body) }), env, {});
    return { status: response.status, ...(await response.json()) };
}
const KEY = '00000000-0000-4000-8000-000000000000';
const message = (extra = {}) => ({ key: KEY, audience: 'course', course: 'campo', title_es: 'Cambio de horario', body_es: 'Hoy <b>no</b> hay sesión.\nNos vemos mañana.', link: 'course', ...extra });
const yes = { 'X-Solara-Confirm': '1' };

test('bandeja: cada persona ve, marca y borra solo las suyas', async () => {
    const env = await school();
    for (let time = 0; time < 23; time += 1) await rewards.adjustCredits(env, admin, 'ana', { amount: time + 1, note: `n${time + 1}` });
    await rewards.adjustCredits(env, admin, 'beto', { amount: 5, note: 'de Beto' });
    const first = await api(env, 'ana', 'GET', '/api/me/notifications');
    assert.deepEqual([first.notifications.length, first.unread, first.notifications[0].bodyEs], [20, 23, 'n23']);
    assert.deepEqual(Object.keys(first.notifications[0]).sort(), ['bodyEn', 'bodyEs', 'course', 'date', 'eventOn', 'eventTime', 'group', 'id', 'kind', 'link', 'read', 'titleEn', 'titleEs']);
    const second = await api(env, 'ana', 'GET', `/api/me/notifications?before=${first.next}`);
    assert.deepEqual([second.notifications.map((item) => item.bodyEs), second.next], [['n3', 'n2', 'n1'], null]);

    const mine = first.notifications[0].id;
    const [his] = await box(env, 'beto');
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/notifications/${mine}`, { read: true })).unread, 22);
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/notifications/${mine}`, { read: false })).unread, 23);
    for (const [method, body] of [['PUT', { read: true }], ['DELETE']]) assert.equal((await api(env, 'ana', method, `/api/me/notifications/${his.id}`, body)).status, 404);
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/notifications/${mine}`)).unread, 22);
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/notifications/${mine}`)).status, 404);
    // Marcar todas: solo hasta la que se estaba viendo.
    await rewards.adjustCredits(env, admin, 'ana', { amount: 99, note: 'llegó mientras tanto' });
    assert.equal((await api(env, 'ana', 'POST', '/api/me/notifications/read', { until: first.notifications[1].id })).unread, 1);
    assert.equal((await api(env, 'beto', 'GET', '/api/me/notifications?filter=unread')).notifications.length, 1);
    assert.equal((await api(env, 'ana', 'GET', '/api/me')).notifications.unread, 1);

    assert.equal((await api(env, null, 'GET', '/api/me/notifications')).status, 401);
    assert.equal((await api(env, 'ana', 'POST', '/api/me/notifications/read', { until: "x' OR 1=1" })).status, 400);
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/notifications/${mine}`, undefined, { 'X-Solara': '' })).status, 403);
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/notifications/${mine}`, { read: true }, { 'X-Solara-Account': 'beto' })).status, 409);
});

test('bandeja: filtros con su cuenta, deshacer un borrado y fechas para el calendario', async () => {
    const env = await school();
    await enroll(env, 'ana', 'campo'); await enroll(env, 'beto', 'campo');
    await rewards.adjustCredits(env, admin, 'ana', { amount: 5, note: 'Créditos' });
    await users.grantEnrollment(env, admin, 'ana', { course: 'aves', source: 'admin' });
    const day = (days) => new Date(Date.parse(`${schoolToday()}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
    const send = (data) => api(env, 'edi', 'POST', '/api/admin/notifications', message({ key: crypto.randomUUID(), ...data }), yes);
    assert.equal((await send({ event_on: day(-1) })).error.details.field, 'event_on');
    assert.equal((await send({ event_on: day(3), event_time: '25:00' })).error.details.field, 'event_time');
    assert.equal((await send({ event_time: '18:30' })).error.details.field, 'event_on');
    const later = (await send({ title_es: 'Entrega', event_on: day(9) })).id;
    await send({ title_es: 'Sesión en vivo', event_on: day(3), event_time: '18:30' });

    const inbox = await api(env, 'ana', 'GET', '/api/me/notifications');
    assert.deepEqual(inbox.counts, { total: 4, unread: 4, team: 2, courses: 1, account: 1 });
    const only = async (filter) => (await api(env, 'ana', 'GET', `/api/me/notifications?filter=${filter}`)).notifications;
    assert.deepEqual([(await only('team')).length, (await only('courses')).map((item) => item.kind), (await only('account')).map((item) => item.group)], [2, ['access'], ['account']]);
    assert.deepEqual((await only('dates')).map((item) => [item.titleEs, item.eventOn, item.eventTime]), [['Sesión en vivo', day(3), '18:30'], ['Entrega', day(9), null]]);

    // Deshacer la deja como estaba: sin leer. Una que no se borró, la de otra persona o una retirada no vuelven.
    const undo = (user, id) => api(env, user, 'PUT', `/api/me/notifications/${id}`, { hidden: false, read: false });
    assert.equal((await undo('ana', later)).status, 404);
    await api(env, 'ana', 'DELETE', `/api/me/notifications/${later}`);
    assert.equal((await only('dates')).length, 2, 'borrarla de la bandeja no la quita del calendario');
    assert.equal((await undo('beto', later)).status, 404);
    assert.equal((await undo('ana', later)).unread, 4);
    await api(env, 'ana', 'DELETE', `/api/me/notifications/${later}`);
    await api(env, 'edi', 'DELETE', `/api/admin/notifications/${later}`);
    assert.equal((await undo('ana', later)).status, 404);
    assert.equal((await only('dates')).length, 1);
});

test('envío del equipo: lo hacen administración y colaboradores, dice a cuántos y un doble clic no lo repite', async () => {
    const env = await school();
    for (const user of ['ana', 'beto', 'carla']) await enroll(env, user, 'campo');
    assert.equal((await api(env, 'ana', 'POST', '/api/admin/notifications', message())).status, 403);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/notifications/audience?audience=course&course=campo')).people, 2, 'sin la cuenta desactivada');
    const ask = await api(env, 'edi', 'POST', '/api/admin/notifications', message());
    assert.deepEqual([ask.status, ask.error.code, ask.error.details.people, ask.error.message], [409, 'needs_confirmation', 2, 'La van a recibir 2 personas. ¿Enviarla?']);
    const [sent, again] = [await api(env, 'edi', 'POST', '/api/admin/notifications', message(), yes), await api(env, 'edi', 'POST', '/api/admin/notifications', message(), yes)];
    assert.deepEqual([sent.status, sent.people, again.status, again.id === sent.id], [201, 2, 200, true]);
    const [mine] = (await api(env, 'ana', 'GET', '/api/me/notifications')).notifications;
    assert.deepEqual([mine.kind, mine.titleEn, mine.bodyEs, mine.link], ['notice', 'Cambio de horario', 'Hoy <b>no</b> hay sesión.\nNos vemos mañana.', './campus.html#catalog/campo']);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'notification.send'")).n, 1);
    // Quien se registra después no recibe lo anterior.
    await run(env, "INSERT INTO users (id, email, password_hash, full_name) VALUES ('nueva', 'nueva@x.test', 'x', 'Nueva')"); await enroll(env, 'nueva', 'campo');
    assert.deepEqual(await box(env, 'nueva'), []);
    for (const wrong of [message({ key: 'x' }), message({ link: 'https://malo.test' }), message({ title_es: '' }), message({ course: 'no-existe' }), message({ audience: 'user', email: 'nadie@x.test' }), message({ course: 'aves', key: KEY.replace('8', '9') })]) {
        assert.equal((await api(env, 'edi', 'POST', '/api/admin/notifications', wrong, yes)).status, 400, JSON.stringify(wrong));
    }
});

test('las novedades van solo a quien las aceptó', async () => {
    const env = await school();
    const news = (extra) => message({ audience: 'all', kind: 'news', link: 'catalog', ...extra });
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/notifications', news(), yes)).status, 400, 'nadie las aceptó todavía');
    await run(env, "UPDATE users SET marketing_opt_in = 1 WHERE id IN ('beto', 'carla')");
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/notifications', news(), yes)).people, 1);
    assert.deepEqual([await kinds(env, 'ana'), await kinds(env, 'beto')], [[], ['news']]);
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/notifications', news({ audience: 'user', email: 'ana@example.test', key: KEY.replace('8', 'a') }))).status, 400);
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/notifications', message({ audience: 'all', key: KEY.replace('8', 'b') }), yes)).people, 2, 'un aviso del servicio sí le llega a todos');
});

test('historial: el colaborador ve las de grupo y las suyas, sin nombres, y retira solo las suyas', async () => {
    const env = await school();
    for (const user of ['ana', 'beto']) await enroll(env, user, 'campo');
    await rewards.adjustCredits(env, admin, 'ana', { amount: 5, note: 'x' });
    const group = await api(env, 'edi', 'POST', '/api/admin/notifications', message(), yes);
    const person = await api(env, 'jefa', 'POST', '/api/admin/notifications', message({ audience: 'user', email: 'ana@example.test', link: 'none', key: KEY.replace('8', '9') }));
    await api(env, 'ana', 'PUT', `/api/me/notifications/${group.id}`, { read: true });
    const list = await api(env, 'otra', 'GET', '/api/admin/notifications');
    assert.deepEqual(list.notifications.map((row) => [row.id, row.people, row.reads, row.author, row.mine]), [[group.id, 2, 1, 'Edi', false]]);
    assert.deepEqual((await api(env, 'otra', 'GET', '/api/admin/notifications?origin=automatic')).total, 1, 'el filtro no le abre los automáticos');
    assert.deepEqual((await api(env, 'jefa', 'GET', '/api/admin/notifications?origin=automatic')).notifications.map((row) => [row.kind, row.person]), [['credits', 'Ana']]);
    assert.equal((await api(env, 'otra', 'GET', `/api/admin/notifications/${person.id}`)).status, 404);
    const detail = await api(env, 'otra', 'GET', `/api/admin/notifications/${group.id}`);
    assert.deepEqual([detail.recipients, detail.notification.people, detail.notification.course_title, detail.notification.event_key], [undefined, 2, 'Diseño de campo', undefined]);
    assert.deepEqual((await api(env, 'jefa', 'GET', `/api/admin/notifications/${group.id}`)).recipients.map((row) => [row.name, Boolean(row.read_at)]), [['Ana', true], ['Beto', false]]);

    assert.equal((await api(env, 'otra', 'DELETE', `/api/admin/notifications/${group.id}`)).status, 403);
    assert.equal((await api(env, 'edi', 'DELETE', `/api/admin/notifications/${group.id}`)).status, 200);
    assert.equal((await api(env, 'edi', 'DELETE', `/api/admin/notifications/${group.id}`)).status, 409);
    assert.equal((await api(env, 'beto', 'GET', '/api/me')).notifications.unread, 0);
    const [withdrawn] = (await api(env, 'jefa', 'GET', '/api/admin/notifications?status=withdrawn')).notifications;
    assert.deepEqual([withdrawn.id, withdrawn.people, withdrawn.reads], [group.id, 2, 1], 'el historial conserva cuántos la leyeron');
});

test('el número de sin leer y el historial salen de sus índices, sin leer la tabla entera', async () => {
    const env = createEnv();
    const plan = (query, ...binds) => env.DB.sqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...binds).map((row) => row.detail).join(' ');
    assert.match(plan('SELECT COUNT(*) FROM notification_recipients WHERE user_id = ? AND hidden_at IS NULL AND read_at IS NULL', 'ana'), /SEARCH .* USING COVERING INDEX idx_notification_recipients_user/);
    assert.match(plan(`SELECT COUNT(*) FROM notifications n WHERE n.kind IN (${TEAM_KINDS.map((kind) => `'${kind}'`).join(', ')})`), /idx_notifications_team/);
});

test('responder en el campus: el colaborador contesta sin ver el correo ni la cuenta', async () => {
    const env = await school();
    await run(env, "INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f1', 'pregunta', 'Hola, ¿cuándo?', 'ana@example.test', 'ana'), ('f2', 'pregunta', 'Sin cuenta', 'beto@example.test', NULL)");
    const answer = (feedback, key) => api(env, 'edi', 'POST', '/api/admin/notifications', { key, feedback, title_es: 'Sobre tu pregunta', body_es: 'Es mañana.', done: true });
    assert.equal((await answer('f1', KEY)).status, 201);
    assert.equal((await answer('f2', KEY.replace('8', '9'))).status, 409);
    assert.deepEqual(await kinds(env, 'ana'), ['answer']);
    const [sent] = (await api(env, 'edi', 'GET', '/api/admin/notifications')).notifications;
    assert.deepEqual([sent.kind, sent.user_id, sent.person, sent.person_email], ['answer', null, null, null]);
    const { feedback } = await api(env, 'edi', 'GET', '/api/admin/feedback');
    assert.deepEqual(feedback.map((row) => [row.id, row.status, Boolean(row.answered_at)]).sort(), [['f1', 'resolved', true], ['f2', 'new', false]]);
});

test('responder en el campus: no va a la cuenta si dejó otro correo o está desactivada; a alguien del equipo sí le llega', async () => {
    const env = await school();
    await run(env, `INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f-otro', 'pregunta', 'Desde la compu de Ana', 'prima@example.test', 'ana'),
        ('f-carla', 'pregunta', 'Hola', 'carla@example.test', 'carla'), ('f-edi', 'pregunta', 'Hola', 'EDI@example.test', 'edi')`);
    const answer = (feedback) => api(env, 'edi', 'POST', '/api/admin/notifications', { key: crypto.randomUUID(), feedback, title_es: 'Sobre tu pregunta', body_es: 'Es mañana.', done: true });
    for (const [id, reason] of [['f-otro', /otro correo/], ['f-carla', /desactivada/]]) {
        const result = await answer(id);
        assert.equal(result.status, 409, id);
        assert.match(result.error.message, reason);
    }
    assert.equal((await answer('no-existe')).status, 404);
    assert.equal((await answer('f-edi')).status, 201);
    assert.deepEqual([await kinds(env, 'ana'), await kinds(env, 'edi')], [[], ['answer']]);
    assert.deepEqual((await all(env, 'SELECT id, status FROM feedback ORDER BY id')).map((row) => row.status), ['new', 'resolved', 'new'], 'lo que no se respondió sigue pendiente');
});

test('una respuesta retirada ya no cuenta: el mensaje vuelve a «sin responder»', async () => {
    const env = await school();
    await run(env, "INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f1', 'pregunta', 'Hola', 'ana@example.test', 'ana')");
    const unanswered = async () => (await api(env, 'edi', 'GET', '/api/admin/feedback?answered=no')).total;
    const { id } = await api(env, 'edi', 'POST', '/api/admin/notifications', { key: KEY, feedback: 'f1', title_es: 'Sobre tu pregunta', body_es: 'Es mañana.' });
    assert.equal(await unanswered(), 0);
    assert.equal((await api(env, 'edi', 'DELETE', `/api/admin/notifications/${id}`)).status, 200);
    assert.equal(await unanswered(), 1);
});

test('enlace a un curso que se borró con el formulario abierto: dice qué corregir, sea cual sea el destino', async () => {
    const env = await school();
    for (const extra of [{ audience: 'user', email: 'ana@example.test' }, { audience: 'all' }, { audience: 'course' }]) {
        const result = await api(env, 'edi', 'POST', '/api/admin/notifications', message({ course: 'ya-no-existe', ...extra }), yes);
        assert.deepEqual([result.status, result.error.details.field], [400, 'course'], extra.audience);
    }
});

// ---------- Limpieza y borrado ----------

test('limpieza diaria: se van las de más de un año; borrar la cuenta borra las suyas y conserva las de grupo', async () => {
    const env = await school();
    for (const user of ['ana', 'beto']) await enroll(env, user, 'campo');
    await rewards.adjustCredits(env, admin, 'ana', { amount: 5, note: 'x' });
    const group = await api(env, 'edi', 'POST', '/api/admin/notifications', message(), yes);
    await users.deleteUser(env, 'ana');
    assert.deepEqual((await all(env, 'SELECT id FROM notifications')).map((row) => row.id), [group.id]);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM notification_recipients')).n, 1);
    await run(env, "UPDATE notifications SET created_at = '2020-01-01T00:00:00Z'");
    await dailyCleanup(env);
    assert.equal((await one(env, 'SELECT (SELECT COUNT(*) FROM notifications) + (SELECT COUNT(*) FROM notification_recipients) AS n')).n, 0);
});

test('los textos automáticos están en los dos idiomas y solo enlazan dentro del campus', () => {
    const course = { id: 'campo', title_es: 'Título', title_en: 'Title' }; const later = { ...course, opens: '2027-02-01' };
    const row = { id: 'SFS-1', course_title_es: 'Título', course_title_en: 'Title' };
    const samples = [say.welcome(), say.purchase([course]), say.purchase([course, later]), say.purchase(Array.from({ length: 9 }, () => course), { free: true }), say.paymentReturned(), say.paymentFailed(), say.refund({ lost: [course], kept: [] }), say.access(course), say.access(later), say.accessRemoved(course),
        say.scholarship(course, 'Colegio'), say.certificate({ id: 'SFS-1', titleEs: 'Título', titleEn: 'Title' }), say.certificateRevoked(row), say.certificateRestored(row), say.credits(5, ''), say.referral(5),
        say.courseOpen(course), say.courseDate(course, '2027-02-01'), say.courseAvailable(course), say.lessons(course, 1, 2), say.lessons(course, 2, 2), say.reply(), say.password()];
    for (const text of samples) {
        for (const field of ['title_es', 'title_en', 'body_es', 'body_en']) assert.ok(text[field]?.length > 5 && !/undefined|null|NaN/.test(text[field]), `${text.kind} ${field}: ${text[field]}`);
        assert.notEqual(text.title_es, text.title_en, text.kind);
        assert.doesNotMatch(text.title_en + text.body_en, /[«»¿¡áéíóúñ]/, text.kind);
        assert.ok(text.link === null || /^\.\/campus\.html(#[\w/-]+)?$/.test(text.link), text.link);
        assert.ok(text.title_es.length <= 120, 'cabe en el título');
    }
});
