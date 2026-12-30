// Chat del campus: cada estudiante tiene una sola conversación y solo ve la suya; el equipo la atiende desde el panel sin
// que un colaborador vea el correo ni la cuenta de nadie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { Chat } from '../../src/models/Chat.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const ago = (seconds) => new Date(Date.now() - seconds * 1000).toISOString();

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', title: 'Diseño de campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon', title: 'Pronto' }, { id: 'borrador', topic: 'campo', status: 'draft', title: 'Borrador' }, { id: 'viejo', topic: 'campo', status: 'archived', title: 'Viejo' }],
        lessons: [{ id: 'c1', course: 'campo', position: 1, title: 'Llegar al sitio' }, { id: 'c2', course: 'campo', position: 2, title: 'Medir' }, { id: 'v1', course: 'viejo', position: 1 }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto', name: 'Beto Ruiz' }, { id: 'carla', name: 'Carla', status: 'disabled' }, { id: 'jefa', role: 'admin', name: 'Marta Jefa' }, { id: 'edi', role: 'editor', name: 'Edi Colabora' }]
    });
    await run(env, "UPDATE courses SET title_en = 'Field design' WHERE id = 'campo'");
    await run(env, "INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'purchase'), ('ana', 'viejo', 'purchase')");
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position) VALUES ('ana', 'campo', 1)");
    for (const [id, user] of [['SOL-20261223-AAA', 'ana'], ['SOL-20261223-BBB', 'beto']]) await run(env, "INSERT INTO orders (id, user_id, status, provider, currency, subtotal_cents, total_cents) VALUES (?, ?, 'paid', 'paypal', 'USD', 100, 100)", id, user);
    await run(env, "INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f-ana', 'pregunta', '¿Cuándo sale el certificado?', 'ANA@example.test', 'ana'), ('f-otro', 'pregunta', 'Escribo desde la compu de Ana', 'prima@example.test', 'ana'), ('f-nadie', 'pregunta', 'Sin cuenta', 'beto@example.test', NULL)");
    return env;
}

const cookies = new WeakMap();
async function api(env, user, method, path, body, headers = {}) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    if (user) known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: user ? known[user] : '', ...headers }, body: body && JSON.stringify(body) }), env, {});
    return { status: response.status, ...(await response.json()) };
}
let turn = 0;
const key = () => `prueba-${(turn += 1).toString().padStart(6, '0')}`;
const write = (env, user, body, extra = {}, headers) => api(env, user, 'POST', '/api/me/chat/messages', { body, clientId: key(), ...extra }, headers);
const answer = (env, staff, id, body, extra = {}) => api(env, staff, 'POST', `/api/admin/chats/${id}/messages`, { body, clientId: key(), ...extra });
const chatOf = async (env, user) => (await one(env, 'SELECT id FROM chats WHERE user_id = ?', user))?.id;
const sync = (env, user, data = {}) => api(env, user, 'POST', '/api/me/chat/sync', { after: 0, read: false, ...data });
const teamSync = (env, staff, id, data = {}) => api(env, staff, 'POST', `/api/admin/chats/${id}/sync`, { after: 0, read: false, ...data });
const presence = (env, staff, available = true) => api(env, staff, 'POST', '/api/admin/chats/presence', { available });
const inbox = (env, user) => all(env, `SELECT n.*, r.read_at FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id WHERE r.user_id = ? AND n.kind = 'chat' ORDER BY n.id`, user);

test('recorrido completo: la persona escribe, el equipo responde y cada lado sabe qué falta por leer', async () => {
    const env = await school();
    const empty = await api(env, 'ana', 'GET', '/api/me/chat');
    assert.deepEqual(empty, { status: 200, chat: null, messages: [], more: false, online: false, teamReadId: 0, unread: 0 });
    assert.deepEqual([(await sync(env, 'ana')).status, await chatOf(env, 'ana')], [null, undefined], 'mirar el chat no crea una conversación');

    const sent = await write(env, 'ana', '  Hola,\r\n¿cómo mido el sitio?  ', { context: 'lesson:campo:2' });
    assert.deepEqual([sent.status, sent.online, sent.message.body, sent.message.fromTeam], [201, false, 'Hola,\n¿cómo mido el sitio?', false]);
    assert.deepEqual(sent.message.context, { type: 'lesson', id: 'campo', lesson: 2, title: 'Field design', lessonTitle: 'Medir' }, 'si la página no dice su idioma, inglés');
    const id = await chatOf(env, 'ana');

    const list = await api(env, 'edi', 'GET', '/api/admin/chats?state=waiting');
    assert.deepEqual([list.total, list.waiting, list.counts], [1, 1, { waiting: 1, open: 1, closed: 0, all: 1, escalated: 0 }]);
    assert.deepEqual([list.chats[0].name, list.chats[0].unread, list.chats[0].waiting, list.chats[0].lastFromTeam], ['Ana Mora', 1, true, false]);
    assert.deepEqual(await presence(env, 'edi'), { status: 200, waiting: 1, unread: 1, latest: { id, message: sent.message.id, name: 'Ana Mora' } });

    // Leer no es responder: deja de estar sin leer, pero sigue esperando respuesta.
    const seen = await teamSync(env, 'edi', id, { read: true });
    assert.deepEqual([seen.messages.length, seen.messages[0].author, seen.chat.unread, seen.chat.waiting], [1, 'Ana Mora', 0, true]);
    assert.equal((await sync(env, 'ana')).teamReadId, sent.message.id);

    const reply = await answer(env, 'edi', id, 'Con una cinta de 30 metros.');
    assert.deepEqual([reply.status, reply.message.fromTeam, reply.message.author], [201, true, 'Edi Colabora']);
    assert.equal((await api(env, 'ana', 'GET', '/api/me')).chat.unread, 1);
    const news = await sync(env, 'ana', { after: sent.message.id });
    assert.deepEqual([news.messages.map((item) => item.body), news.unread, news.online], [['Con una cinta de 30 metros.'], 1, true]);
    assert.equal('author' in news.messages[0], false, 'la persona no ve quién del equipo respondió');
    assert.doesNotMatch(JSON.stringify(news), /Edi/);
    assert.equal((await sync(env, 'ana', { after: sent.message.id, read: true })).unread, 0);
    assert.equal((await teamSync(env, 'edi', id, { after: reply.message.id })).studentReadId, reply.message.id);
    assert.equal((await api(env, 'ana', 'GET', '/api/me')).chat.unread, 0);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/chats?state=waiting')).total, 0);
});

test('carreras: dos primeros mensajes a la vez dejan una conversación, y repetir un envío no lo duplica', async () => {
    const env = await school();
    const [one1, two] = await Promise.all([write(env, 'ana', 'Uno'), write(env, 'ana', 'Dos')]);
    assert.deepEqual([one1.status, two.status], [201, 201]);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chats')).n, 1);

    const clientId = key();
    const again = await Promise.all([1, 2, 3].map(() => write(env, 'ana', 'Tres', { clientId })));
    assert.equal(new Set(again.map((item) => item.message.id)).size, 1);
    assert.deepEqual(again.map((item) => item.status).sort(), [200, 200, 201]);
    assert.equal((await write(env, 'ana', 'Tres', { clientId })).status, 200);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chat_messages')).n, 3);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM auth_attempts WHERE bucket = 'chat:ana'")).n, 3, 'un repetido no gasta intentos');

    const id = await chatOf(env, 'ana');
    const same = key();
    const replies = await Promise.all([1, 2].map(() => answer(env, 'edi', id, 'Hola', { clientId: same })));
    assert.equal(replies[0].message.id, replies[1].message.id);
    assert.equal((await inbox(env, 'ana')).length <= 1, true);
});

test('cada quien ve solo lo suyo, y hace falta sesión', async () => {
    const env = await school();
    await write(env, 'ana', 'Secreto de Ana');
    const id = await chatOf(env, 'ana');
    assert.deepEqual((await api(env, 'beto', 'GET', '/api/me/chat')).messages, []);
    assert.deepEqual((await sync(env, 'beto')).messages, []);
    for (const [method, path, body] of [['GET', '/api/me/chat'], ['POST', '/api/me/chat/messages', { body: 'x', clientId: key() }], ['POST', '/api/me/chat/sync', {}]]) assert.equal((await api(env, null, method, path, body)).status, 401);
    const team = [['GET', '/api/admin/chats'], ['GET', `/api/admin/chats/${id}`], ['POST', `/api/admin/chats/${id}/messages`, { body: 'x', clientId: key() }], ['POST', `/api/admin/chats/${id}/sync`, {}], ['PUT', `/api/admin/chats/${id}`, { status: 'closed' }],
        ['POST', '/api/admin/chats/presence', { available: true }], ['POST', '/api/admin/chats', { user: 'beto' }], ['POST', '/api/admin/feedback/f-ana/replies', { body: 'hola' }], ['GET', '/api/admin/reply-templates'], ['POST', '/api/admin/reply-templates', { title: 'xx', body: 'xx' }]];
    for (const [method, path, body] of team) {
        assert.equal((await api(env, 'ana', method, path, body)).status, 403, `${method} ${path}`);
        assert.equal((await api(env, null, method, path, body)).status, 401, `${method} ${path}`);
    }
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/chats/no-existe')).status, 404);
    // Si en el navegador entró otra cuenta, la página vieja no escribe con ella.
    assert.equal((await write(env, 'ana', 'x', {}, { 'X-Solara-Account': 'beto' })).status, 409);
});

test('las cuentas del equipo no tienen conversación propia', async () => {
    const env = await school();
    assert.deepEqual(await api(env, 'edi', 'GET', '/api/me/chat'), { status: 200, staff: true });
    assert.deepEqual(await sync(env, 'jefa'), { status: 200, staff: true });
    assert.equal((await write(env, 'edi', 'Hola')).status, 403);
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/me')).chat, { unread: 0, staff: true });
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chats')).n, 0);
});

test('el colaborador ve nombre y cursos con su avance, nunca el correo ni la cuenta; la administración, sí', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    const [mine, hers] = [await api(env, 'edi', 'GET', `/api/admin/chats/${id}`), await api(env, 'jefa', 'GET', `/api/admin/chats/${id}`)];
    assert.deepEqual(mine.student.courses.map((course) => [course.id, course.title, course.completed, course.total]).sort(), [['campo', 'Diseño de campo', 1, 2], ['viejo', 'Viejo', 0, 1]]);
    const everything = JSON.stringify([mine, await api(env, 'edi', 'GET', '/api/admin/chats?state=all'), await teamSync(env, 'edi', id), await api(env, 'edi', 'PUT', `/api/admin/chats/${id}`, { assigned: 'me' })]);
    assert.doesNotMatch(everything, /example\.test|"userId"|"ana"/);
    assert.deepEqual([hers.student.id, hers.student.email, hers.chat.userId, hers.chat.email], ['ana', 'ana@example.test', 'ana', 'ana@example.test']);
    // Buscar por correo tampoco le dice al colaborador si existe.
    const search = async (user, q) => (await api(env, user, 'GET', `/api/admin/chats?state=all&q=${encodeURIComponent(q)}`)).total;
    assert.deepEqual([await search('edi', 'ana@example'), await search('jefa', 'ana@example'), await search('edi', 'mora'), await search('edi', 'zzz')], [0, 1, 1, 0]);
});

test('buscar: sin importar tildes, mayúsculas ni el orden de las palabras', async () => {
    const env = await school();
    await run(env, "UPDATE users SET full_name = 'Ángela Núñez Mora' WHERE id = 'ana'");
    await write(env, 'ana', 'Hola'); await write(env, 'beto', 'Hola');
    const search = async (q, state = 'all') => { const { total, chats } = await api(env, 'edi', 'GET', `/api/admin/chats?state=${state}&q=${encodeURIComponent(q)}`); return [total, chats.length]; };
    for (const q of ['Ángela', 'ángela', 'angela', 'nunez', 'NUÑEZ angela']) assert.deepEqual(await search(q), [1, 1], q);
    assert.deepEqual([await search('angela ruiz'), await search(''), await search('angela', 'closed')], [[0, 0], [2, 2], [0, 0]]);
});

test('empezar una conversación: solo la administración, con una cuenta activa de estudiante', async () => {
    const env = await school();
    const open = (staff, user) => api(env, staff, 'POST', '/api/admin/chats', { user });
    assert.equal((await open('edi', 'ana')).status, 403);
    const [first, again] = [await open('jefa', 'ana'), await open('jefa', 'ana')];
    assert.deepEqual([first.status, again.status, first.id === again.id], [201, 200, true]);
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/chats?state=all')).total, 0, 'sin mensajes todavía no sale en la lista');
    assert.deepEqual([(await open('jefa', 'edi')).status, (await open('jefa', 'carla')).status, (await open('jefa', 'nadie')).status], [409, 409, 404]);
    await answer(env, 'jefa', first.id, 'Hola, Ana');
    assert.deepEqual([(await api(env, 'jefa', 'GET', '/api/admin/chats?state=open')).total, (await api(env, 'jefa', 'GET', '/api/admin/chats')).total], [1, 0]);
});

test('de qué se pregunta: solo lo que esa persona puede ver; el nombre sale en el idioma de la página', async () => {
    const env = await school();
    for (const context of ['course:campo', 'course:pronto', 'course:viejo', 'lesson:campo:1', 'order:SOL-20261223-AAA', 'feedback:f-ana', { type: 'lesson', id: 'viejo', lesson: 1 }, null, '']) assert.equal((await write(env, 'ana', 'Hola', { context })).status, 201, JSON.stringify(context));
    const before = (await one(env, 'SELECT COUNT(*) AS n FROM chat_messages')).n;
    for (const context of ['course:borrador', 'course:no-existe', 'lesson:campo:9', 'lesson:campo', 'order:SOL-20261223-BBB', 'order:nada', 'feedback:f-nadie', 'user:beto', "course:x' OR 1=1", { type: 'order' }]) {
        const result = await write(env, 'ana', 'Hola', { context });
        assert.deepEqual([result.status, result.error.details.field], [400, 'context'], JSON.stringify(context));
    }
    assert.equal((await write(env, 'beto', 'Hola', { context: 'course:viejo' })).status, 400, 'archivado y no lo tiene');
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chat_messages')).n, before);

    const read = async (language) => (await api(env, 'ana', 'GET', '/api/me/chat', undefined, { 'X-Solara-Language': language })).messages.map((item) => item.context?.title ?? null);
    assert.deepEqual((await read('en')).slice(0, 6), ['Field design', 'Pronto', 'Viejo', 'Field design', 'SOL-20261223-AAA', '¿Cuándo sale el certificado?']);
    await run(env, "DELETE FROM feedback WHERE id = 'f-ana'");
    assert.equal((await read('es'))[5], null, 'si ya no existe, el mensaje sigue y el tema no se muestra');
    assert.match((await write(env, 'ana', 'Hola', { context: 'user:beto' }, { 'X-Solara-Language': 'en' })).error.message, /^We don’t recognize/);
});

test('mensaje vacío, demasiado largo o sin su número de envío: no se guarda; el límite es de 60 cada 15 minutos', async () => {
    const env = await school();
    for (const [body, clientId] of [['   ', key()], [null, key()], [{ a: 1 }, key()], ['a'.repeat(2001), key()], ['hola', 'x'], ['hola', undefined], ['hola', 'a b c d e f g h']]) assert.equal((await write(env, 'ana', body, { clientId })).status, 400);
    assert.equal((await write(env, 'ana', 'a'.repeat(2000))).status, 201);
    for (let time = 0; time < 59; time += 1) assert.equal((await write(env, 'ana', `n${time}`)).status, 201);
    assert.equal((await write(env, 'ana', 'uno más')).status, 429);
    assert.equal((await write(env, 'beto', 'otra persona sí')).status, 201);
    assert.equal((await answer(env, 'edi', await chatOf(env, 'ana'), 'el equipo también')).status, 201);
});

test('historial: páginas de 30, de la más vieja a la más nueva', async () => {
    const env = await school();
    for (let time = 1; time <= 45; time += 1) await write(env, 'ana', `n${time}`);
    const last = await api(env, 'ana', 'GET', '/api/me/chat');
    assert.deepEqual([last.messages.length, last.messages[0].body, last.messages.at(-1).body, last.more], [30, 'n16', 'n45', true]);
    const id = await chatOf(env, 'ana');
    for (const older of [await api(env, 'ana', 'GET', `/api/me/chat?before=${last.messages[0].id}`), await api(env, 'edi', 'GET', `/api/admin/chats/${id}?before=${last.messages[0].id}`)]) {
        assert.deepEqual([older.messages.length, older.messages[0].body, older.messages.at(-1).body, older.more], [15, 'n1', 'n15', false]);
    }
});

test('«escribiendo…» dura unos segundos y «en línea», poco más de un minuto', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    await sync(env, 'ana', { typing: true });
    let seen = await teamSync(env, 'edi', id);
    assert.deepEqual([seen.studentTyping, seen.studentOnline, seen.chat.online], [true, true, true]);
    await run(env, 'UPDATE chats SET student_typing_at = ?, student_seen_at = ?', ago(7), ago(76));
    seen = await teamSync(env, 'edi', id, { typing: true });
    assert.deepEqual([seen.studentTyping, seen.studentOnline], [false, false]);
    assert.equal((await sync(env, 'ana')).teamTyping, true);
    await answer(env, 'edi', id, 'Listo');
    assert.equal((await sync(env, 'ana')).teamTyping, false, 'al enviar deja de escribir');

    // «En línea» es alguien del equipo con el panel abierto y disponible.
    const online = async () => (await api(env, 'ana', 'GET', '/api/me/chat')).online;
    assert.equal(await online(), false, 'responder no basta: hay que estar disponible');
    await presence(env, 'edi');
    assert.equal(await online(), true);
    await run(env, 'UPDATE chat_presence SET seen_at = ?', ago(76));
    assert.equal(await online(), false);
    await presence(env, 'edi');
    await presence(env, 'edi', false);
    assert.equal(await online(), false, 'no disponible');
    await presence(env, 'edi');
    await run(env, "UPDATE users SET status = 'disabled' WHERE id = 'edi'");
    assert.equal(await online(), false, 'una cuenta desactivada no cuenta');
});

test('lo leído no pasa de lo que se mostró: un mensaje que llega en ese momento sigue sin leer', async () => {
    const env = await school();
    const { message } = await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    await answer(env, 'edi', id, 'Uno');
    // La página dice haber visto un mensaje que no existe: no queda leído lo que venga después.
    await sync(env, 'ana', { after: 9999, read: true });
    assert.equal((await one(env, 'SELECT student_read_id AS n FROM chats')).n, message.id + 1);
    await answer(env, 'edi', id, 'Dos');
    assert.equal((await sync(env, 'ana', { after: message.id + 2 })).unread, 1);
    await teamSync(env, 'edi', id, { after: 0, read: true });
    await write(env, 'ana', 'Otra');
    assert.equal((await teamSync(env, 'edi', id, { after: 9999, read: false })).chat.unread, 1);
});

test('bandeja: un solo aviso sin leer por conversación, que se renueva y se marca leído al ver el chat', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    await run(env, 'UPDATE chats SET student_seen_at = ?', ago(20));
    await answer(env, 'edi', id, 'Recién cerró el chat');
    assert.deepEqual((await inbox(env, 'ana')).map((item) => [item.body_es, item.read_at]), [['Recién cerró el chat', null]]);
    assert.deepEqual((await sync(env, 'ana', { read: true })).notifications, { unread: 0 });
    assert.notEqual((await inbox(env, 'ana'))[0].read_at, null, 'con el chat a la vista queda leído solo');

    const away = () => run(env, 'UPDATE chats SET student_seen_at = ?', ago(80));
    await away();
    await answer(env, 'edi', id, 'Primera');
    await answer(env, 'jefa', id, `Segunda\ncon   más ${'texto '.repeat(60)}`);
    const [notice, ...rest] = await inbox(env, 'ana');
    assert.equal(rest.length, 0);
    assert.deepEqual([notice.title_es, notice.link, notice.read_at, notice.body_es.startsWith('Segunda con más texto'), notice.body_es.length <= 160], ['Jose Ángel Zamora te respondió en el chat', './campus.html#chat', null, true, true]);
    assert.doesNotMatch(JSON.stringify(notice), /Edi|Marta/);
    assert.equal((await api(env, 'ana', 'GET', '/api/me/notifications?filter=team')).notifications.length, 1);

    const seen = await sync(env, 'ana', { read: true });
    assert.deepEqual([seen.unread, seen.notifications], [0, { unread: 0 }]);
    assert.notEqual((await inbox(env, 'ana'))[0].read_at, null);
    assert.equal('notifications' in await sync(env, 'ana', { read: true }), false, 'nada nuevo que marcar');

    await away();
    await answer(env, 'edi', id, 'Tercera');
    const renewed = await inbox(env, 'ana');
    assert.deepEqual([renewed.length, renewed[0].body_es, renewed[0].read_at], [1, 'Tercera', null]);
});

test('cerrar, reabrir, atender y soltar: queda en el registro solo si algo cambió; escribir la reabre', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    const change = (data, staff = 'edi') => api(env, staff, 'PUT', `/api/admin/chats/${id}`, data);
    assert.deepEqual((await change({ assigned: 'me' })).chat.assignedTo, { id: 'edi', name: 'Edi Colabora' });
    await change({ assigned: 'me' });
    assert.equal((await change({ assigned: 'me' }, 'jefa')).chat.assignedTo.name, 'Marta Jefa');
    assert.equal((await change({ assigned: null })).chat.assignedTo, null);
    const closed = await change({ status: 'closed' });
    assert.deepEqual([closed.chat.status, closed.chat.waiting], ['closed', false]);
    await change({ status: 'closed' });
    assert.equal((await sync(env, 'ana')).status, 'closed');
    assert.equal((await presence(env, 'edi')).waiting, 0);
    await answer(env, 'edi', id, 'Una cosa más');
    assert.equal((await sync(env, 'ana')).status, 'closed', 'el equipo puede escribir sin reabrirla');
    await write(env, 'ana', 'Sigo con dudas');
    assert.equal((await sync(env, 'ana')).status, 'open');
    await change({ status: 'closed' }); await change({ status: 'open' });
    assert.deepEqual((await all(env, 'SELECT action, detail FROM audit_log ORDER BY id')).map((row) => row.action), ['chat.assign', 'chat.assign', 'chat.release', 'chat.close', 'chat.close', 'chat.reopen']);
    assert.equal((await one(env, 'SELECT detail FROM audit_log LIMIT 1')).detail, '{"name":"Ana Mora"}');
    for (const wrong of [{}, { status: 'x' }, { assigned: 'jefa' }]) assert.equal((await change(wrong)).status, 400);
});

test('responder un mensaje del formulario: va al chat de quien lo escribió con su cuenta y su correo', async () => {
    const env = await school();
    const reply = (id, data) => api(env, 'edi', 'POST', `/api/admin/feedback/${id}/replies`, { body: 'Sale al terminar el curso.', ...data });
    const sent = await reply('f-ana', { done: true, clientId: 'respuesta-0001' });
    assert.deepEqual([sent.status, sent.chat, sent.message.context.title], [201, await chatOf(env, 'ana'), '¿Cuándo sale el certificado?']);
    assert.equal((await reply('f-ana', { clientId: 'respuesta-0001' })).status, 200);
    assert.equal((await one(env, "SELECT status FROM feedback WHERE id = 'f-ana'")).status, 'resolved');
    const mine = await api(env, 'ana', 'GET', '/api/me/chat');
    assert.deepEqual([mine.messages.length, mine.unread, mine.messages[0].context.type], [1, 1, 'feedback']);
    assert.equal((await inbox(env, 'ana')).length, 1);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/chats')).total, 0, 'lo último lo escribió el equipo: no espera respuesta');

    assert.match((await reply('f-otro')).error.message, /otro correo/);
    assert.match((await reply('f-nadie')).error.message, /sin iniciar sesión/);
    assert.equal((await reply('nada')).status, 404);
    await run(env, "UPDATE users SET status = 'disabled' WHERE id = 'ana'");
    assert.equal((await reply('f-ana')).status, 409);
    assert.equal((await answer(env, 'edi', await chatOf(env, 'ana'), 'Hola')).status, 409);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chat_messages')).n, 1);
});

test('cuenta desactivada o que pasó al equipo: no espera respuesta ni se le puede escribir, y su conversación no se pierde', async () => {
    for (const [change, back, reason] of [["status = 'disabled'", "status = 'active'", /desactivada/], ["role = 'editor'", "role = 'student'", /del equipo/]]) {
        const env = await school();
        await write(env, 'ana', 'Hola');
        const id = await chatOf(env, 'ana');
        await run(env, `UPDATE users SET ${change} WHERE id = 'ana'`);
        assert.deepEqual(await presence(env, 'edi'), { status: 200, waiting: 0, unread: 0, latest: null }, change);
        const list = await api(env, 'edi', 'GET', '/api/admin/chats?state=waiting');
        assert.deepEqual([list.total, list.counts], [0, { waiting: 0, open: 1, closed: 0, all: 1, escalated: 0 }], change);
        const reply = await answer(env, 'edi', id, 'Nadie lo verá');
        assert.equal(reply.status, 409, change);
        assert.match(reply.error.message, reason);
        await run(env, `UPDATE users SET ${back} WHERE id = 'ana'`);
        assert.equal((await presence(env, 'edi')).waiting, 1, 'si vuelve, su pregunta sigue esperando');
    }
});

test('el resumen de la bandeja no parte un emoji por la mitad', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    for (const [total, letters] of [[100, 100], [160, 160], [200, 160]]) {
        await answer(env, 'edi', id, '😀'.repeat(total));
        const [{ body_es: text }] = await inbox(env, 'ana');
        assert.deepEqual([[...text].length, text.isWellFormed(), text.includes('\uFFFD')], [letters, true, false], `${total} emojis`);
    }
});

test('saber si hay alguien del equipo no recorre todas las cuentas', async () => {
    const env = createEnv();
    let sql = '';
    await Chat.teamOnline({ prepare: (text) => { sql = text; return env.DB.prepare(text); } });
    const plan = env.DB.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('').map((row) => row.detail).join(' | ');
    assert.match(plan, /SEARCH u /);
    assert.doesNotMatch(plan, /SCAN u/);
});

test('respuestas guardadas: las comparte el equipo y cambiar o borrar una queda en el registro', async () => {
    const env = await school();
    const call = (method, id = '', body = undefined) => api(env, 'edi', method, `/api/admin/reply-templates${id && `/${id}`}`, body);
    const { id } = await call('POST', '', { title: '  Horas   de acción social ', language: 'es', body: 'Hola, {nombre}:\r\nel certificado dice las horas.' });
    assert.deepEqual((await api(env, 'jefa', 'GET', '/api/admin/reply-templates')).templates, [{ id, title: 'Horas de acción social', language: 'es', body: 'Hola, {nombre}:\nel certificado dice las horas.' }]);
    const opened = { id, title: 'Horas de acción social', language: 'es', body: 'Hola, {nombre}:\nel certificado dice las horas.' };
    assert.equal((await call('PUT', id, { title: 'Hours', language: 'en', body: 'Hi, {nombre}', before: opened })).status, 200);
    // Otra persona la tenía abierta desde antes: no reemplaza la versión nueva sin verla.
    assert.equal((await call('PUT', id, { title: 'Horas', language: 'es', body: 'Hola', before: opened })).error.code, 'stale');
    for (const wrong of [{ title: '', body: 'xx' }, { title: 'xx', body: '' }, { title: 'xx', body: 'xx', language: 'fr' }]) assert.equal((await call('POST', '', wrong)).status, 400);
    assert.equal((await call('DELETE', id)).status, 200);
    assert.deepEqual([(await call('DELETE', id)).status, (await call('PUT', id, { title: 'xx', body: 'xx' })).status], [404, 404]);
    assert.deepEqual((await all(env, 'SELECT action, detail FROM audit_log ORDER BY id')).map((row) => [row.action, JSON.parse(row.detail).title]), [['template.update', 'Hours'], ['template.delete', 'Hours']]);
});

test('borrar una cuenta: se va su conversación; si es del equipo, sus respuestas quedan sin nombre', async () => {
    const env = await school();
    await write(env, 'ana', 'Hola'); await write(env, 'beto', 'Hola');
    const id = await chatOf(env, 'ana');
    await answer(env, 'edi', id, 'Buenas');
    await api(env, 'edi', 'PUT', `/api/admin/chats/${id}`, { assigned: 'me' });
    await presence(env, 'edi');
    assert.equal((await api(env, 'jefa', 'DELETE', '/api/admin/users/edi')).status, 200);
    const chat = await api(env, 'jefa', 'GET', `/api/admin/chats/${id}`);
    assert.deepEqual([chat.messages.at(-1).author, chat.chat.assignedTo, (await one(env, 'SELECT COUNT(*) AS n FROM chat_presence')).n], [null, null, 0]);
    await run(env, "DELETE FROM orders WHERE user_id = 'beto'"); // con pedidos, una cuenta se desactiva y no se borra
    assert.equal((await api(env, 'jefa', 'DELETE', '/api/admin/users/beto')).status, 200);
    assert.equal(await chatOf(env, 'beto'), undefined);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chat_messages')).n, 2);
});

test('asesores: a quien dirige una organización le cambia cada siete sesiones; a los estudiantes, nunca', async () => {
    const env = await school();
    await run(env, "INSERT INTO organizations (id, name, plan, seats, join_code, created_at) VALUES ('roble', 'Roble', 'pilot', 15, 'codigo-roble', '2026-12-01T00:00:00Z')");
    await run(env, "INSERT INTO organization_members (organization_id, user_id, role, seat, joined_at) VALUES ('roble', 'ana', 'director', 0, '2026-12-01T00:00:00Z'), ('roble', 'beto', 'staff', 1, '2026-12-01T00:00:00Z')");
    const open = async (user) => (await api(env, user, 'GET', '/api/me/chat')).advisor;
    const rest = () => run(env, 'UPDATE chat_visits SET seen_at = ?', ago(31 * 60));

    assert.deepEqual([await open('ana'), await open('ana')], ['jose', 'jose']);
    assert.equal((await one(env, "SELECT visits FROM chat_visits WHERE user_id = 'ana'")).visits, 1, 'volver a cargar enseguida es la misma sesión');
    await write(env, 'ana', 'Hola');
    const id = await chatOf(env, 'ana');
    await answer(env, 'edi', id, 'Primera respuesta');
    for (let session = 2; session <= 7; session += 1) { await rest(); assert.equal(await open('ana'), 'jose', `sesión ${session}`); }
    await rest();
    await sync(env, 'ana');
    assert.equal(await open('ana'), 'jose', 'con el chat abierto sigue la misma sesión');
    await rest();
    assert.equal(await open('ana'), 'carlos', 'la octava');
    assert.equal((await api(env, 'edi', 'GET', `/api/admin/chats/${id}`)).student.advisor, 'Carlos Rebolledo', 'el equipo sabe qué nombre ve');
    await answer(env, 'edi', id, 'Segunda respuesta');
    const { messages } = await api(env, 'ana', 'GET', '/api/me/chat');
    assert.deepEqual(messages.map((message) => message.advisor), [undefined, 'jose', 'carlos'], 'cada respuesta conserva su nombre');
    assert.equal((await inbox(env, 'ana')).at(-1).title_es, 'Carlos Rebolledo te respondió en el chat');
    for (let session = 9; session <= 15; session += 1) { await rest(); await open('ana'); }
    assert.equal(await open('ana'), 'jose', 'la quince vuelve a empezar');

    // Un estudiante, también si es del equipo de una organización.
    assert.equal(await open('beto'), undefined);
    await write(env, 'beto', 'Hola');
    await answer(env, 'edi', await chatOf(env, 'beto'), 'Hola, Beto');
    const student = await api(env, 'beto', 'GET', '/api/me/chat');
    assert.equal(student.messages.at(-1).advisor, undefined);
    assert.equal(await one(env, "SELECT visits FROM chat_visits WHERE user_id = 'beto'") ?? null, null);
    assert.match((await inbox(env, 'beto')).at(-1).title_es, /^Jose Ángel Zamora/);
});
