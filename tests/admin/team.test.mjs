// Trabajo en equipo en el panel: tareas, agenda, notas y lo que se pasa a la administración. Vistas y «servidor» de la demostración.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { demoRequest: call, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');
const view = await import('../../site/admin/views/team.js');
const tasks = await import('../../site/admin/views/tasks.js');
const chat = await import('../../site/admin/views/chat.js');
const { belongs, messageQuery, messagesPage } = await import('../../site/admin/views/messages.js');
const { fieldLog, weekLine } = await import('../../site/admin/views/dashboard-team.js');

const evil = '<img src=x onerror=alert(1)>"\'';
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const count = (html, piece) => html.split(piece).length - 1;
const rejects = (promise, status) => assert.rejects(promise, (error) => error.status === status);
const today = '2026-12-23';
const task = (extra = {}) => ({ id: 't1', title: 'Revisar', detail: '', due_on: null, assignee: { id: 'u1', name: 'Marta Jefa' }, forMe: false, link: null, author: 'Ana', mine: false, canChange: false, done_at: null, finisher: null, ...extra });
const handoff = (extra = {}) => ({ id: 'h1', reason: 'price', note: 'Son ocho', from: 'Ana', mine: false, at: '2026-12-22T15:00:00.000Z', open: true, answer: '', answeredBy: null, answeredAt: null, seen: false, ...extra });
beforeEach(() => { memory.clear(); store.reset(); startSession('editor'); });

// ---------- Vistas ----------

test('todo lo que escribe el equipo sale escapado', () => {
    const link = { type: 'feedback', id: evil, title: evil, title_en: evil };
    const row = task({ id: evil, title: evil, detail: evil, assignee: { id: evil, name: evil }, author: evil, link, due_on: today });
    const back = handoff({ id: evil, note: evil, from: evil, answer: evil, answeredBy: evil, open: false, mine: true, answeredAt: '2026-12-22T16:00:00.000Z', target: evil, type: 'chat', person: evil });
    const desk = { notes: [{ id: evil, body: evil, author: evil, at: '2026-12-22T15:00:00.000Z', mine: false, canDelete: true }], tasks: [row] };
    const data = { tasks: [row], total: 1, page: 1, pageSize: 50, counts: { mine: 1, all: 1, done: 0 }, today };
    const agenda = { month: '2026-12', today, items: [{ type: 'task', id: evil, date: today, title: evil, title_en: evil, task: row }, { type: 'post', id: evil, date: today, title: evil, title_en: evil }], drafts: [{ id: evil, title: evil, title_en: evil, author: evil }] };
    const html = [
        tasks.tasksPage({ data, slug: '', agenda }), view.taskView(row), view.taskForm(row, { team: [{ id: evil, name: evil }], me: 'x', links: { courses: [[evil, evil]], posts: [] } }), view.taskForm(null, { team: [], me: 'x', fixed: link }),
        view.deskPanel(desk, { target: { type: 'chat', id: evil, name: evil } }), view.passForm({ type: 'chat', name: evil }), view.handBackForm({ type: 'feedback', name: evil, handoff: handoff({ note: evil, from: evil }) }),
        view.handoffBand(back, {}), view.handoffBand(handoff({ note: evil, from: evil }), { answers: true }), view.teamCards({ tasks: [row], open: 9, returned: [back], waiting: [{ ...back, open: true }] }),
        chat.blank({ list: { next: { id: evil, name: evil, lastBody: evil, lastAt: '2026-12-22T15:00:00.000Z' }, counts: { all: 1 } } }), fieldLog({ recent: [{ action: 'post.update', target: evil, target_name: evil, at: '2026-12-22T15:00:00.000Z' }], week: {} })
    ].join('');
    assert.equal(html.includes('<img src=x'), false);
    assert.equal(html.includes('"\'"'), false);
});

test('una tarea dice cuándo vence, de quién es y quién la pidió', () => {
    assert.deepEqual(['2026-12-20', '2026-12-22', today, '2026-12-24'].map((due) => view.dueLabel(due, today).text), ['Venció hace 3 días', 'Venció ayer', 'Hoy', 'Mañana']);
    assert.equal(view.dueLabel(null), null);
    assert.equal(view.dueLabel('2026-12-20', today).kind, 'late');
    assert.match(plain(view.taskRow(task(), { today })), /Para Marta Jefa Lo pidió Ana/);
    assert.match(plain(view.taskRow(task({ assignee: null, forMe: true, mine: true }), { today })), /^Revisar$/);
    assert.match(plain(view.taskRow(task({ link: { type: 'course', id: 'x', title: null } }), { today })), /Ya no existe/);
    assert.match(view.taskRow(task({ done_at: '2026-12-22T15:00:00.000Z', finisher: 'Luis' })), /aria-checked="true".*Lo hizo Luis/s);
});

test('las tareas van por grupos y cada una sale una sola vez', () => {
    const rows = [task({ id: 'a', due_on: '2026-12-20' }), task({ id: 'b', due_on: today }), task({ id: 'c', due_on: '2027-02-01' }), task({ id: 'd' })];
    const html = tasks.taskList({ tasks: rows, today }, 'all');
    assert.deepEqual([...html.matchAll(/<h2>([^<]+) </g)].map(([, title]) => title), ['Vencidos', 'Hoy y los próximos siete días', 'Más adelante', 'Sin fecha']);
    for (const { id } of rows) assert.equal(count(html, `data-task="${id}"`), 1, id);
    assert.match(tasks.taskList({ tasks: [], today }, 'mine'), /adm-stamp.*No tienes nada pendiente/s);
});

test('la agenda muestra semanas completas de lunes a domingo, y en el mes de hoy no repite lo que ya pasó', () => {
    assert.deepEqual(tasks.monthRange('2026-12'), { from: '2026-11-30', to: '2027-01-03' });
    assert.deepEqual(tasks.monthRange('2027-02'), { from: '2027-02-01', to: '2027-02-28' });
    assert.equal(tasks.nextMonth('2026-12', 1), '2027-01');
    assert.equal(tasks.monthOf('2026-13', today), '2026-12');
    const item = (date, title) => ({ type: 'course', id: title, date, title, title_en: title });
    const items = [item('2026-12-03', 'Pasó'), item('2026-12-24', 'Viene')];
    const now = tasks.agendaCard({ month: '2026-12', items, drafts: [], today });
    assert.equal(count(now, '<tr>'), 6);
    assert.match(plain(now), /Mañana, .*Viene/);
    assert.equal(now.includes('<strong>Pasó'), false);
    assert.match(tasks.agendaCard({ month: '2026-12', items, drafts: [], today, selected: '2026-12-03' }), /aria-pressed="true".*<strong>Pasó/s);
});

test('a fin de mes, «Lo que viene» sigue con lo del próximo, sin sumar a la leyenda lo que no está en el mes', () => {
    assert.deepEqual(tasks.agendaRange('2026-12', today), { from: '2026-11-30', to: '2027-02-21' });
    assert.deepEqual(tasks.agendaRange('2027-02', today), tasks.monthRange('2027-02'));
    const item = (date, title, type = 'course') => ({ type, id: title, date, title, title_en: title });
    const next = Array.from({ length: 9 }, (_, index) => item(`2027-01-${11 + index}`, `Enero ${index}`, 'post'));
    const card = (items, more = {}) => tasks.agendaCard({ month: '2026-12', items, drafts: [], today, ...more });
    const few = card([item('2026-12-24', 'Viene'), item('2026-12-28', 'Aviso', 'notice'), ...next]);
    // Seis en total: dos de este mes y cuatro del que sigue.
    assert.match(plain(few), /Viene.*Enero 0.*Enero 3/);
    assert.equal(few.includes('Enero 4'), false);
    assert.match(few, /agenda-key/);
    assert.doesNotMatch(few.split('agenda-key')[1].split('</p>')[0], /Artículos/);
    // Con el mes lleno, solo lo de este mes.
    assert.equal(card([...Array.from({ length: 7 }, (_, index) => item('2026-12-29', `Dic ${index}`)), ...next]).includes('Enero'), false);
    assert.match(card([]), /No hay nada con fecha en las próximas semanas/);
    // Los artículos sin fecha llenan el lado de lo que viene cuando hay poco.
    const drafts = [{ id: 'a', title: 'Borrador', title_en: 'Draft' }];
    assert.match(card([item('2026-12-24', 'Viene')], { drafts }), /agenda-body is-few/);
    assert.doesNotMatch(card(next, { drafts }), /is-few/);
});

test('con pocos pendientes la agenda va debajo de la lista; con muchos, a su lado', () => {
    const agenda = { month: '2026-12', items: [], drafts: [], today };
    const page = (total) => tasks.tasksPage({ data: { tasks: Array.from({ length: total }, (_, index) => ({ id: `t${index}`, title: `Pendiente ${index}`, title_en: '', due_on: null })), today, counts: { mine: total, all: total, done: 0 }, total, page: 1, pages: 1 }, slug: '', agenda });
    assert.match(page(2), /id="team-list" data-few>/);
    assert.match(page(7), /id="team-list">/);
});

test('el relevo se lee distinto según quién lo mira, y lo ya visto no se repite en el chat', () => {
    assert.match(plain(view.handoffBand(handoff(), { answers: true })), /Ana te lo pasó · Un precio .*«Son ocho»/);
    assert.match(plain(view.handoffBand(handoff({ mine: true }), {})), /Lo tiene la administración/);
    assert.match(view.handoffBand(null, { passed: true }), /Lo tiene la administración/, 'lo que se pasó antes de esta versión');
    const answered = handoff({ open: false, mine: true, answer: 'Listo', answeredBy: 'Marta', answeredAt: '2026-12-23T15:00:00.000Z' });
    assert.match(view.handoffBand(answered, { compact: true }), /Contestó Marta.*«Listo».*data-seen="h1"/s);
    assert.equal(view.handoffBand({ ...answered, seen: true }, { compact: true }), '');
    assert.match(chat.chatHandoff({ chat: { escalatedAt: 'x' }, desk: { handoff: handoff() }, answers: true }), /data-chat="return"/);
    assert.match(chat.chatHandoff({ chat: { escalatedAt: 'x' }, desk: { handoff: handoff() } }), /data-chat="retake"/);
});

test('mensajes: quien no puede responder tiene como botón principal pasarlo; lo pasado sale de sus pendientes', () => {
    const guest = { id: 'f1', kind: 'pregunta', message: 'Hola', name: 'Laura', email: 'l@x.cr', status: 'new', created_at: '2026-12-01T15:00:00.000Z', reach: 'guest', admin_note: 'Nota de antes', desk: { notes: [], tasks: [], handoff: null } };
    const page = (item, options) => messagesPage({ data: { feedback: [item], total: 1, page: 1, pageSize: 50, counts: {} }, filters: {}, ...options });
    assert.match(page(guest, { canChat: true }), /class="adm-btn" type="button" data-escalate="yes"/);
    assert.match(page({ ...guest, reach: 'chat' }, { canChat: true }), /class="adm-btn ghost" type="button" data-escalate="yes"/);
    assert.match(page(guest, {}), /value="Nota de antes"/, 'la nota que ya estaba se sigue viendo');
    const passed = { ...guest, escalated_at: '2026-12-22T15:00:00.000Z', desk: { notes: [], tasks: [], handoff: handoff() } };
    assert.match(page(passed, { canMail: true }), /Devolver al equipo/);
    assert.match(page(passed, {}), /Con la administración.*Quitar de la administración/s);
    assert.equal(belongs(passed, { estado: '' }, { aside: true }), false);
    assert.equal(belongs(passed, { estado: '' }), true);
    assert.equal(belongs(passed, { estado: 'administracion' }, { aside: true }), true);
    assert.equal(messageQuery({ estado: 'todos', mensaje: 'f1' }).id, 'f1');
});

test('chat: el filtro de la administración sale solo si tiene algo, y pasarla es de quien colabora', () => {
    const counts = { waiting: 0, open: 1, closed: 0, all: 1, escalated: 0 };
    assert.equal(count(chat.filters({ state: 'open', counts }), 'class="chat-filter"'), 4);
    assert.match(chat.filters({ state: 'open', counts: { ...counts, escalated: 1 }, answers: true }), /Para la administración <span>1/);
    const head = { chat: { id: 'c1', status: 'open', assignedTo: null }, student: { name: 'Ana', since: '2026-12-01T15:00:00.000Z', courses: [] }, me: 'yo', state: 'open' };
    assert.match(chat.chatHead({ ...head, canPass: true }), /data-chat="take".*id="chat-about".*data-chat="pass"/s, 'atenderla queda fuera de las opciones');
    assert.doesNotMatch(chat.chatHead(head), /data-chat="pass"/);
    assert.match(plain(chat.blank({ list: { next: null, counts: { all: 3 } }, messages: 2 })), /Nadie espera respuesta .*por atender 2/);
});

test('la bitácora agrupa por día y dice solo lo que se hizo en la semana', () => {
    assert.equal(weekLine({ chats: 5, lessons: 1, posts: 0, tasks: 2 }), 'Esta semana: 5 chats respondidos, 1 clase, 2 pendientes hechos.');
    assert.equal(weekLine({}), '');
    const now = new Date(2026, 11, 23, 15);
    const at = (day) => new Date(2026, 11, day, 10).toISOString();
    const html = fieldLog({ recent: [{ action: 'task.done', target: 't1', at: at(23), detail: '{"title":"Revisar"}' }, { action: 'course.update', target: 'aves', target_name: 'Aves', at: at(23) }, { action: 'post.delete', target: 'x', at: at(22), detail: '{"title":"Viejo"}' }], week: { posts: 1 }, now });
    assert.equal(count(html, '<h3>'), 2);
    assert.match(html, /href="#\/courses\/aves"/);
    assert.doesNotMatch(html, /blog\?editar=x/, 'lo borrado no se enlaza');
});


// ---------- Demostración ----------

test('demostración: crear, terminar y borrar una tarea; la de otra persona no se edita', async () => {
    const before = (await call('GET', '/api/admin/tasks?view=mine&page=1')).counts;
    const { task: mine } = await call('POST', '/api/admin/tasks', { title: 'Ordenar las fotos', detail: '', due_on: '', assigned_to: '', link: { type: 'course', id: 'campo' } });
    assert.equal(mine.canChange, true);
    assert.equal(mine.link.type, 'course');
    assert.equal((await call('GET', '/api/admin/tasks?view=mine&page=1')).counts.mine, before.mine + 1);
    assert.ok((await call('PUT', `/api/admin/tasks/${mine.id}/done`, { done: true })).task.done_at);
    startSession('admin');
    const { task: other } = await call('POST', '/api/admin/tasks', { title: 'De la administración', detail: '', due_on: '', assigned_to: 'demo-editor', link: null });
    startSession('editor');
    await rejects(call('PUT', `/api/admin/tasks/${other.id}`, { title: 'Cambiada', detail: '', due_on: '', assigned_to: '', link: null, updated_at: other.updated_at }), 403);
    await rejects(call('DELETE', `/api/admin/tasks/${other.id}`), 403);
    await call('DELETE', `/api/admin/tasks/${mine.id}`);
    await rejects(call('PUT', `/api/admin/tasks/${mine.id}/done`, { done: false }), 404);
});

test('demostración: un chat pasado sale de «Sin responder» del colaborador y no de la administración', async () => {
    const waiting = async () => (await call('GET', '/api/admin/chats?state=waiting&q=&page=1')).chats;
    const [first] = await waiting();
    await rejects(call('PUT', `/api/admin/chats/${first.id}/escalation`, { escalated: true, reason: 'inventado', note: '' }), 400);
    await call('PUT', `/api/admin/chats/${first.id}/escalation`, { escalated: true, reason: 'payment', note: 'Pide factura' });
    assert.equal((await waiting()).some((row) => row.id === first.id), false);
    startSession('admin');
    assert.equal((await waiting()).some((row) => row.id === first.id), true);
    assert.ok((await call('GET', '/api/admin/desk')).waiting.some((row) => row.target === first.id && row.note === 'Pide factura'));
    await call('PUT', `/api/admin/chats/${first.id}/escalation`, { escalated: false, answer: 'Ya la envié' });
    startSession('editor');
    const { returned } = await call('GET', '/api/admin/desk');
    const mine = returned.find((row) => row.target === first.id);
    assert.equal(mine.answer, 'Ya la envié');
    await call('PUT', `/api/admin/handoffs/${mine.id}/seen`);
    assert.equal((await call('GET', '/api/admin/desk')).returned.some((row) => row.id === mine.id), false);
});
