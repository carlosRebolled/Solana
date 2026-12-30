// Chat del panel: lo que se ve (views/chat.js), cada cuánto se pregunta y el «servidor» de la demostración.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { demoRequest: call, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');
const { addDemoMessage, readDemoChat, changeDemoChat } = await import('../../site/js/demo-chat.js');
const view = await import('../../site/admin/views/chat.js');
const { nextSync } = await import('../../site/admin/controllers/chat.js');

const rejects = (promise, status, pattern) => assert.rejects(promise, (error) => error.status === status && (!pattern || pattern.test(error.message)));
const count = (html, piece) => html.split(piece).length - 1;
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
beforeEach(() => { memory.clear(); store.reset(); startSession('admin'); });

// ---------- Vista ----------

const now = new Date(2026, 11, 23, 15, 0);
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const message = (id, fromTeam, body, when, extra = {}) => ({ id, fromTeam, body, at: when, context: null, author: fromTeam ? 'Marta Jefa' : 'Ana Mora', ...extra });
const chat = (extra = {}) => ({ id: 'c1', name: 'Ana Mora', status: 'open', assignedTo: null, lastBody: 'Hola', lastFromTeam: false, lastAt: at(23, 14), unread: 2, waiting: true, online: false, active: true, ...extra });
const student = { name: 'Ana Mora', since: at(1, 8), active: true, courses: [{ id: 'campo', title: 'Diseño de campo', completed: 1, total: 4 }] };
const list = (chats, counts = { waiting: 1, open: 2, closed: 1, all: 3, escalated: 0 }) => ({ chats, total: chats.length, counts });

test('todo lo que escriben las personas sale escapado', () => {
    const bad = '<img src=x onerror=alert(1)>"\'';
    const everything = [
        view.chatPage({ id: bad, state: 'all', q: bad, list: list([chat({ id: bad, name: bad, lastBody: bad, assignedTo: { id: 'x', name: bad } })]), available: true, byEmail: true }),
        view.chatList({ list: list([]), state: 'all', q: bad }),
        view.chatHead({ chat: chat({ assignedTo: { id: 'x', name: bad } }), student: { ...student, name: bad, email: bad, courses: [{ id: bad, title: bad, completed: 0, total: 1 }] }, me: 'yo', details: true, state: 'all', profile: bad }),
        view.chatMessages({ messages: ['course', 'lesson', 'order', 'feedback'].map((type, index) => message(index + 1, index % 2 === 1, bad, at(23, 10 + index), { author: bad, context: { type, id: bad, title: bad, lesson: 1, lessonTitle: bad } })), pending: [{ clientId: bad, body: bad, state: 'failed', error: bad }], typing: true, name: bad, links: { course: true, order: true, feedback: true }, now }),
        view.conversation({ data: { student: { ...student, active: true } }, name: bad, draft: bad }), view.chatNotice({ closed: true, offline: true, name: bad, active: true }), view.chatProblem({ missing: false, message: bad, state: 'all' }),
        view.savedMenu([{ id: bad, title: bad, body: bad, language: 'en' }]), view.templatesDialog([{ id: bad, title: bad, body: bad, language: 'es' }]), view.templateForm({ id: bad, title: bad, body: bad, language: 'es' })
    ].join('');
    assert.doesNotMatch(everything, /<img|onerror=alert\(1\)>/);
    assert.match(everything, /&lt;img/);
});

test('lista: quién espera respuesta, cuántos sin leer, quién la atiende y cuándo fue', () => {
    const html = view.chatList({ list: list([chat({ online: true }), chat({ id: 'c2', name: 'Luis', unread: 0, waiting: true, lastAt: at(22, 9) }), chat({ id: 'c3', name: 'Sofía', unread: 0, waiting: false, lastFromTeam: true, status: 'closed', assignedTo: { id: 'x', name: 'Marta' }, lastAt: at(3, 9) })]), id: 'c2', state: 'all', now });
    assert.equal(count(html, 'aria-current="true"'), 1);
    assert.match(plain(html), /Ana Mora , en línea .*Hola 2 sin leer/);
    assert.match(plain(html), /Luis Ayer Hola Sin responder/);
    assert.match(plain(html), /Sofía 3 dic Equipo: Hola Cerrada · Atiende Marta/);
    assert.equal(view.shortTime(new Date(2025, 0, 5).toISOString(), now).includes('2025'), true);
    assert.equal(view.shortTime(at(20, 9), now), 'Domingo');
    assert.equal(view.dayTitle(at(23, 0), now), 'Hoy');
});

test('lista vacía: dice por qué y qué hacer; los filtros llevan su número y no cierran la conversación abierta', () => {
    const none = { waiting: 0, open: 0, closed: 0, all: 0 };
    assert.match(plain(view.chatList({ list: list([], none), state: 'waiting' })), /Todavía no hay conversaciones/);
    assert.match(view.chatList({ list: list([], { ...none, open: 2, all: 2 }), state: 'waiting' }), /Nadie espera respuesta.*status=open">Ver las abiertas \(2\)/);
    assert.equal(plain(view.chatList({ list: list([]), state: 'closed', q: 'zz' })), 'Nadie coincide con «zz» en este filtro.');
    const filters = view.filters({ id: 'c1', state: 'open', counts: { waiting: 1, open: 2, closed: 3, all: 5 } });
    assert.equal(plain(filters), 'Sin responder 1 Abiertas 2 Cerradas 3 Todas 5');
    assert.equal(count(filters, 'href="#/chat/c1?status='), 4);
    assert.deepEqual([view.stateOf('cerradas'), view.stateOf('otra'), view.slugOf('waiting')], ['closed', null, 'sin-responder']);
});

test('encabezado: el colaborador no ve la ficha ni el correo; «Atender yo» y «Soltar» según quién la lleva', () => {
    const base = { chat: chat(), student, me: 'yo', state: 'waiting', profile: null };
    const html = view.chatHead(base);
    assert.doesNotMatch(html, /Ver su ficha|@/);
    assert.match(html, /data-chat="take".*Atender yo/s);
    assert.match(plain(html), /1 de 4 clases/);
    assert.match(view.chatHead({ ...base, chat: chat({ assignedTo: { id: 'yo', name: 'Yo' } }) }), /data-chat="release"/);
    assert.match(view.chatHead({ ...base, chat: chat({ assignedTo: { id: 'otra', name: 'Marta' }, status: 'closed' }) }), /Atiende Marta.*data-chat="take".*data-chat="reopen"/s);
    assert.match(view.chatHead({ ...base, profile: 'demo-u1' }), /href="#\/people\/demo-u1">Ver su ficha/);
    assert.match(view.chatHead({ ...base, typing: true }), /Escribiendo/);
    assert.match(view.chatHead({ ...base, chat: chat({ online: true }) }), /En línea ahora/);
    assert.doesNotMatch(html, /asesor/);
    assert.match(view.chatHead({ ...base, student: { ...student, advisor: 'Carlos <b>' } }), /Ve como asesor a Carlos &lt;b&gt;/);
    // De la cuenta del campus de demostración no se sabe el avance: no se inventa.
    assert.match(plain(view.chatHead({ ...base, student: { ...student, courses: [{ id: 'a', title: 'A', completed: null, total: 2 }] } })), /A 2 clases/);
});

test('conversación: días, mensajes seguidos, «Visto» solo en el último que vio, y lo que no se envió', () => {
    const lesson = { type: 'lesson', id: 'campo', title: 'Diseño de campo', lesson: 2, lessonTitle: 'Medir' };
    const messages = [message(1, false, 'Hola', at(22, 9), { context: lesson }), message(2, false, 'Una duda', at(22, 9, 1), { context: lesson }), message(3, true, 'Dime', at(23, 10)), message(4, true, 'Aquí estoy', at(23, 10, 1)), message(5, true, '¿Sigues ahí?', at(23, 12))];
    const html = view.chatMessages({ messages, studentReadId: 4, unreadFrom: 2, pending: [{ clientId: 'abc', body: 'Otra', state: 'failed', error: 'Revisa tu conexión.' }, { clientId: 'def', body: 'Más', state: 'sending' }], more: true, typing: true, name: 'Ana Mora', links: { course: true }, now });
    assert.deepEqual([count(html, 'Mensajes nuevos'), count(html, '>Ayer<'), count(html, '>Hoy<')], [1, 1, 1]);
    assert.equal(count(html, 'is-joined'), 1, 'solo el 4: el 2 empieza los nuevos');
    assert.match(html, /href="#\/courses\/campo".*Clase 2: Medir/s);
    assert.deepEqual([count(html, 'Visto<'), count(html, 'Enviado<')], [1, 1]);
    assert.ok(html.indexOf('Visto<') > html.indexOf('Aquí estoy') && html.indexOf('Visto<') < html.indexOf('¿Sigues ahí?'));
    assert.match(html, /No se envió\. Revisa tu conexión\..*data-retry="abc".*data-discard="abc"/s);
    assert.match(html, /Enviando…/);
    assert.match(html, /id="chat-earlier"/);
    assert.match(html, /Ana está escribiendo/);
    // Sin permiso para esa sección, el tema se lee pero no enlaza.
    assert.doesNotMatch(view.chatMessages({ messages, name: 'Ana', now }), /<a /);
    assert.match(view.chatMessages({ messages: [], name: 'Ana Mora', now }), /Escribe el primero: Ana lo recibe/);
});

test('escribir: contador cerca del límite, cuenta desactivada sin campo, y {nombre} en las respuestas guardadas', () => {
    assert.deepEqual([view.counterText(1799), view.counterText(1990), view.counterText(2003)], ['', 'Quedan 10 letras', 'Sobran 3 letras']);
    assert.match(view.composer({ name: 'Ana Mora', active: true }), /aria-label="Escribe a Ana"/);
    assert.doesNotMatch(view.composer({ name: 'Ana', active: false }), /textarea/);
    assert.equal(view.fillTemplate('Hola, {nombre}. {NOMBRE}: $& listo', 'Ana Mora'), 'Hola, Ana. Ana: $& listo');
    assert.equal(view.fillTemplate('Hola, {nombre}', '$1 X'), 'Hola, $1');
    assert.doesNotMatch(view.savedMenu([]), /chat-saved-search/);
    assert.match(view.savedMenu(Array.from({ length: 7 }, (_, id) => ({ id: String(id), title: 't', body: 'b', language: 'es' }))), /chat-saved-search/);
});

test('cada cuánto se pregunta: 3 s al conversar, 10 s después y 30 s si nadie toca la página', () => {
    const minute = 60_000;
    const base = { now: 100 * minute, activity: 100 * minute, touched: 100 * minute };
    assert.deepEqual([nextSync(base), nextSync({ ...base, activity: 97 * minute }), nextSync({ ...base, touched: 94 * minute })], [3000, 10_000, 30_000]);
});

// ---------- Demostración ----------

const send = (id, body, clientId = crypto.randomUUID()) => call('POST', `/api/admin/chats/${id}/messages`, { body, clientId });

test('demostración: conversaciones de ejemplo con sus filtros, y el colaborador sin correos', async () => {
    const all = await call('GET', '/api/admin/chats?state=all');
    assert.deepEqual([all.chats.length, all.counts], [3, { waiting: 1, open: 2, closed: 1, all: 3, escalated: 0 }]);
    assert.ok(all.chats.every((row) => row.userId && row.email));
    assert.equal((await call('GET', '/api/admin/chats?state=all&q=ana.mora@')).total, 1);
    startSession('editor');
    const mine = await call('GET', '/api/admin/chats?state=waiting');
    assert.deepEqual([mine.total, mine.chats[0].name, 'email' in mine.chats[0], 'userId' in mine.chats[0]], [1, 'Ana Mora Jiménez', false, false]);
    const open = await call('GET', `/api/admin/chats/${mine.chats[0].id}`);
    assert.doesNotMatch(JSON.stringify(open), /ejemplo\.test/);
    assert.ok(open.student.courses.length && open.messages[0].context.title);
    assert.equal((await call('GET', '/api/admin/chats?state=all&q=ana.mora@')).total, 0);
    await rejects(call('POST', '/api/admin/chats', { user: 'demo-u1' }), 403);
    store.endSession();
    await rejects(call('GET', '/api/admin/chats'), 401);
});

test('demostración: responder, no repetir un envío, atender y cerrar (queda en el registro)', async () => {
    const [{ id }] = (await call('GET', '/api/admin/chats')).chats;
    const key = crypto.randomUUID();
    const first = await send(id, ' Claro que sí ', key);
    assert.deepEqual([first.message.body, first.message.author, (await send(id, 'x', key)).message.id === first.message.id], ['Claro que sí', 'Administración de demostración', true]);
    assert.equal((await call('GET', '/api/admin/chats')).total, 0);
    await rejects(send(id, '  '), 400);
    await rejects(send(id, 'a'.repeat(2001)), 400);
    await rejects(send('nada', 'hola'), 404);
    const taken = await call('PUT', `/api/admin/chats/${id}`, { assigned: 'me' });
    assert.equal(taken.chat.assignedTo.name, 'Administración de demostración');
    assert.equal((await call('PUT', `/api/admin/chats/${id}`, { status: 'closed', assigned: null })).chat.status, 'closed');
    assert.deepEqual(store.load().audit.slice(0, 3).map((row) => row.action), ['chat.release', 'chat.close', 'chat.assign']);
    await rejects(call('PUT', `/api/admin/chats/${id}`, {}), 400);
});

test('demostración: la conversación del campus de este navegador aparece en vivo y se responde', async () => {
    await call('POST', '/api/admin/chats/presence', { available: true });
    assert.ok(readDemoChat().teamSeenAt, 'el campus sabe que hay alguien');
    const quiet = await call('POST', '/api/admin/chats/presence', { available: true });
    assert.deepEqual([quiet.waiting, quiet.latest], [1, null], 'la de ejemplo cuenta en el menú, pero no saca un aviso en cada carga');
    assert.equal((await call('GET', '/api/admin/chats?state=all')).total, 3, 'sin mensajes todavía no sale');
    const [sent] = [addDemoMessage({ fromTeam: false, body: 'Hola desde el campus', context: { type: 'course', id: 'campo', title: 'Diseño', lesson: null }, clientId: 'campus-0001' })];
    const pulse = await call('POST', '/api/admin/chats/presence', { available: true });
    assert.deepEqual([pulse.waiting, pulse.latest.id, pulse.latest.name], [2, 'demo-vivo', 'Estudiante de demostración']);
    const open = await call('GET', '/api/admin/chats/demo-vivo');
    assert.deepEqual([open.messages[0].context.title, 'clientId' in open.messages[0], open.chat.unread, 'email' in open.student], ['Diseño', false, 1, false]);
    changeDemoChat((chat) => { chat.studentTypingAt = new Date().toISOString(); });
    const seen = await call('POST', '/api/admin/chats/demo-vivo/sync', { after: sent.id, read: true, typing: true });
    assert.deepEqual([seen.studentTyping, seen.chat.unread, readDemoChat().teamReadId], [true, 0, sent.id]);
    await send('demo-vivo', 'Hola, te leemos');
    assert.deepEqual([readDemoChat().messages.at(-1).fromTeam, readDemoChat().teamTypingAt], [true, null]);
    await call('PUT', '/api/admin/chats/demo-vivo', { status: 'closed' });
    assert.equal(readDemoChat().status, 'closed');
    addDemoMessage({ fromTeam: false, body: 'Otra', clientId: 'campus-0002' });
    assert.equal(readDemoChat().status, 'open');
    await call('POST', '/api/admin/chats/presence', { available: false });
    assert.equal(readDemoChat().teamSeenAt, null);
});

test('demostración: abrir una conversación desde la ficha y responder un mensaje del formulario', async () => {
    const opened = await call('POST', '/api/admin/chats', { user: 'demo-u2' });
    assert.equal(opened.id, 'demo-ch2', 'encuentra la que ya tenía');
    await rejects(call('POST', '/api/admin/chats', { user: 'demo-u4' }), 409, /desactivada/);
    await rejects(call('POST', '/api/admin/chats', { user: 'demo-editor' }), 409, /equipo/);
    startSession('editor');
    const answered = await call('POST', '/api/admin/feedback/demo-f2/replies', { body: 'Pronto te contamos.', done: true });
    assert.deepEqual([answered.chat, answered.message.context.type, store.load().feedback.find((item) => item.id === 'demo-f2').status], ['demo-ch1', 'feedback', 'resolved']);
    const anonymous = store.load().feedback.find((item) => !item.user_id);
    if (anonymous) await rejects(call('POST', `/api/admin/feedback/${anonymous.id}/replies`, { body: 'x' }), 409, /sin iniciar sesión/);
});

test('demostración: una cuenta desactivada o que pasó al equipo no espera respuesta ni se le puede escribir', async () => {
    for (const [change, back, reason] of [[{ status: 'disabled' }, { status: 'active' }, /desactivada/], [{ role: 'editor' }, { role: 'student' }, /del equipo/]]) {
        await call('GET', '/api/admin/chats');
        const ana = store.load().users.find((user) => user.id === 'demo-u1');
        Object.assign(ana, change);
        const pulse = await call('POST', '/api/admin/chats/presence', { available: true });
        assert.deepEqual([pulse.waiting, pulse.unread, pulse.latest], [0, 0, null]);
        assert.deepEqual((await call('GET', '/api/admin/chats?state=waiting')).counts, { waiting: 0, open: 2, closed: 1, all: 3, escalated: 0 });
        await rejects(send('demo-ch1', 'Hola'), 409, reason);
        Object.assign(ana, back);
    }
});

test('demostración: respuestas guardadas', async () => {
    const titles = async () => (await call('GET', '/api/admin/reply-templates')).templates.map((item) => item.title);
    const { id } = await call('POST', '/api/admin/reply-templates', { title: 'Horario', body: 'Respondemos de lunes a viernes.' });
    assert.ok((await titles()).includes('Horario'));
    await call('PUT', `/api/admin/reply-templates/${id}`, { title: 'Horario nuevo', body: 'xx', language: 'en' });
    await rejects(call('PUT', `/api/admin/reply-templates/${id}`, { title: '', body: 'xx' }), 400);
    await call('DELETE', `/api/admin/reply-templates/${id}`);
    assert.ok(!(await titles()).includes('Horario nuevo'));
    await rejects(call('DELETE', `/api/admin/reply-templates/${id}`), 404);
});

test('demostración: lo guardado en otra versión del panel sigue sirviendo, y borrar una cuenta quita su conversación', async () => {
    assert.equal(store.load().chats, undefined, 'se agregan al usarlos: no cambia la versión de los datos');
    await call('GET', '/api/admin/chats');
    store.load().users = store.load().users.filter((user) => user.id !== 'demo-u1');
    assert.equal((await call('GET', '/api/admin/chats?state=all')).total, 2);
    await rejects(call('GET', '/api/admin/chats/demo-ch1'), 404);
});
