// Trabajo en equipo en la demostración: las mismas rutas y reglas que TeamController y TeamService del servidor (tareas, agenda,
// notas y lo que se pasa a la administración), con ejemplos que se arman la primera vez y se guardan con los demás datos.
import { load, save, newId, withExamples, lazyExamples, accountName } from './store.js';
import { schoolToday } from '../../../js/course-sale.js';
import { callsBetween } from './calls.js';
import { schoolTime } from '../../../js/call-rules.js';
import { isWaiting } from '../../../js/schedule-rules.js';
import { tr } from '../../core/language.js';

const now = () => new Date().toISOString();
const ago = (days, hours = 0) => new Date(Date.now() - days * 864e5 - hours * 36e5).toISOString();
const day = (days) => schoolToday(new Date(Date.now() + days * 864e5));
const LINKS = ['course', 'post', 'feedback', 'chat'];
const REASONS = ['payment', 'price', 'personal', 'other'];

// ---------- Ejemplos ----------

// Personas y enlaces van por identificador: sus nombres salen al mostrarlos, en el idioma del panel.
function exampleTasks(tr, data) {
    const course = data.courses.find((item) => item.status === 'published')?.id ?? null;
    const soon = data.courses.find((item) => item.launch_date)?.id ?? course;
    const sample = (es, en) => tr(`Pendiente de ejemplo. ${es}`, `Sample to-do. ${en}`);
    const task = (id, title, detail, due, by, to, link, extra = {}) => ({ id, title, detail, due_on: due === null ? null : day(due), assigned_to: to, link_type: link?.[0] ?? null, link_id: link?.[1] ?? null, created_by: by, created_at: ago(3), updated_at: ago(3), done_at: null, done_by: null, ...extra });
    const [admin, editor] = ['demo-admin', 'demo-editor'];
    return [
        task('demo-k1', tr('Terminar la traducción de la libreta', 'Finish translating the notebook post'), sample('Falta el texto en inglés para poder publicarlo.', 'The Spanish text is missing before it can be published.'), 1, admin, editor, ['post', 'libreta-de-campo']),
        task('demo-k2', tr('Revisar los subtítulos de la primera clase', 'Check the subtitles on the first lesson'), sample('Una estudiante avisó que se adelantan al final.', 'A student said they run ahead near the end.'), -1, admin, editor, course && ['course', course]),
        task('demo-k3', tr('Contestar si hay precio para grupos', 'Answer whether there is a group price'), sample('Laura pregunta por su equipo de guías.', 'Laura is asking for her team of guides.'), 2, editor, admin, ['feedback', 'demo-f1']),
        task('demo-k4', tr('Preparar el aviso de la apertura', 'Prepare the opening announcement'), sample('Que salga en los dos idiomas.', 'It should go out in both languages.'), 9, admin, null, soon && ['course', soon]),
        task('demo-k5', tr('Elegir una foto para el próximo artículo', 'Pick a photo for the next post'), sample('Sin apuro.', 'No rush.'), null, editor, editor, null),
        task('demo-k6', tr('Agregar la guía para imprimir', 'Add the printable guide'), sample('Ya está en la primera clase.', 'It is already in the first lesson.'), -4, admin, editor, course && ['course', course], { done_at: ago(3), done_by: editor })
    ].map((item) => ({ ...item, updated_at: item.done_at ?? item.updated_at }));
}
const exampleNotes = (tr) => [
    { id: 1, type: 'chat', target: 'demo-ch2', body: tr('Nota de ejemplo. Ya vio la primera clase; prefiere que le escribamos en la tarde.', 'Sample note. Already watched the first lesson and prefers to hear from us in the afternoon.'), author_id: 'demo-editor', created_at: ago(2, 2) },
    { id: 2, type: 'post', target: 'libreta-de-campo', body: tr('Nota de ejemplo. Falta una foto de una libreta de verdad.', 'Sample note. It still needs a photo of a real notebook.'), author_id: 'demo-admin', created_at: ago(1, 3) }
];
// Una respuesta de la administración que el colaborador de demostración todavía no ha visto.
const exampleHandoffs = (tr) => [{
    id: 'demo-h1', type: 'chat', target: 'demo-ch3', reason: 'personal', note: tr('También hay que cambiar el correo de la cuenta.', 'The account email needs to change too.'), from_id: 'demo-editor', created_at: ago(5, 1),
    answer: tr('Listo, ya quedó el correo nuevo. Ejemplo de respuesta.', 'Done, the new email is in place. Sample reply.'), answered_by: 'demo-admin', answered_at: ago(4, 20), seen_at: null
}];
lazyExamples({ tasks: exampleTasks, notes: exampleNotes, handoffs: exampleHandoffs });

// ---------- Rutas ----------

// `tools`: las utilidades de server.js. Devuelve lo que necesitan los mensajes, el chat y el blog.
export function teamRoutes({ route, authorize, fail, notFound, checkVersion, commit, text, oneOf, paginate, page, userName, chatPerson, isStaff, ABILITIES }) {
    const store = () => { for (const name of ['chats', 'tasks', 'notes', 'handoffs']) withExamples(name); return load(); };
    const aside = (user) => !ABILITIES.mail(user);
    const nameOf = (data, id) => userName(data, id)?.full_name ?? null;
    const canChange = (user, author) => user.role === 'admin' || author === user.id;

    const target = (data, type, id) => ({
        course: () => data.courses.find((item) => item.id === id), post: () => data.posts.find((item) => item.id === id), feedback: () => data.feedback.find((item) => item.id === id),
        chat: () => { const name = chatPerson(data, id); return name ? { name } : null; }
    }[type]?.() ?? null);
    const titled = (row, nameless) => (row && 'title_es' in row ? { title: row.title_es || row.title_en, title_en: row.title_en || row.title_es } : { title: row ? row.name || nameless[0] : null, title_en: row ? row.name || nameless[1] : null });

    const assignedTo = (data, task) => (userName(data, task.assigned_to) ? task.assigned_to : null);
    const taskRow = (data, user, task) => {
        const to = assignedTo(data, task);
        return {
            id: task.id, title: task.title, detail: task.detail, due_on: task.due_on, assignee: to && { id: to, name: nameOf(data, to) }, forMe: to === user.id,
            link: task.link_type ? { type: task.link_type, id: task.link_id, ...titled(target(data, task.link_type, task.link_id), ['Sin nombre', 'No name']) } : null,
            author: nameOf(data, task.created_by), mine: task.created_by === user.id, canChange: canChange(user, task.created_by), created_at: task.created_at, updated_at: task.updated_at, done_at: task.done_at, finisher: nameOf(data, task.done_by)
        };
    };
    const noteRow = (data, user, note) => ({ id: note.id, body: note.body, author: nameOf(data, note.author_id), at: note.created_at, mine: note.author_id === user.id, canDelete: canChange(user, note.author_id) });
    const handoffRow = (data, user, row) => ({
        id: row.id, reason: row.reason, note: row.note, from: nameOf(data, row.from_id), mine: row.from_id === user.id, at: row.created_at,
        open: !row.answered_at, answer: row.answer, answeredBy: nameOf(data, row.answered_by), answeredAt: row.answered_at, seen: Boolean(row.seen_at)
    });
    const handoffCard = (data, user, row) => {
        const about = target(data, row.type, row.target);
        return { ...handoffRow(data, user, row), type: row.type, target: row.target, person: about?.name ?? null, text: row.type === 'feedback' ? about?.message.slice(0, 140) ?? '' : '' };
    };
    // Primero lo que vence antes; lo que no tiene fecha, al final.
    const byDue = (a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
    const linked = (data, type, id) => data.tasks.filter((task) => !task.done_at && task.link_type === type && task.link_id === id).sort(byDue);

    const deskOf = (user, type, id) => {
        const data = store();
        const last = data.handoffs.filter((row) => row.type === type && row.target === id).sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
        return {
            notes: data.notes.filter((note) => note.type === type && note.target === id).map((note) => noteRow(data, user, note)),
            tasks: linked(data, type, id).map((task) => taskRow(data, user, task)), handoff: last ? handoffRow(data, user, last) : null
        };
    };
    const pending = (type, id) => store().handoffs.find((row) => row.type === type && row.target === id && !row.answered_at) ?? null;
    // El mensaje guarda además cuándo se pasó (escalated_at); la conversación lo sabe por aquí.
    const mark = (type, id, at) => { const item = type === 'feedback' && load().feedback.find((entry) => entry.id === id); if (item) item.escalated_at = at; };
    const settle = (user, type, id, answer = '') => {
        const row = pending(type, id);
        if (row) Object.assign(row, { answered_at: now(), answered_by: user.id, answer });
        mark(type, id, null);
    };
    const resolve = (user, item) => { item.status = 'resolved'; settle(user, 'feedback', item.id); };
    // Igual que TeamService.handOff. `reopen`: vuelve a abrir lo que ya estaba resuelto o cerrado.
    const handOff = (user, type, id, body, { reopen, detail = {} }) => {
        const data = store();
        const row = pending(type, id);
        const reason = oneOf(body.reason, REASONS, 'reason', 'other');
        const [note, answer] = [text(body.note, 'note', { max: 300 }), text(body.answer, 'answer', { max: 300 })];
        if (body.escalated === true) {
            if (row) return;
            const at = now();
            data.handoffs.push({ id: newId('h'), type, target: id, reason, note, from_id: user.id, created_at: at, answer: '', answered_by: null, answered_at: null, seen_at: null });
            mark(type, id, at);
            reopen();
            commit(user, `${type}.escalate`, id, { ...detail, reason });
            return;
        }
        const returns = row && !aside(user) && row.from_id && row.from_id !== user.id;
        if (returns) settle(user, type, id, answer);
        else { data.handoffs = data.handoffs.filter((entry) => entry !== row); mark(type, id, null); }
        const done = body.done === true && type === 'feedback';
        if (done) resolve(user, data.feedback.find((entry) => entry.id === id));
        commit(user, returns ? `${type}.return` : { feedback: 'feedback.release', chat: 'chat.retake' }[type], id, { ...detail, ...(returns && done ? { status: 'resolved' } : {}) });
    };

    // ---------- Tareas ----------

    const VIEWS = {
        mine: (data, user) => (task) => !task.done_at && [null, user.id].includes(assignedTo(data, task)),
        all: () => (task) => !task.done_at,
        done: () => (task) => Boolean(task.done_at)
    };
    const teamList = (data) => data.users.filter((user) => isStaff(user) && user.status === 'active').map(({ id, full_name: name, role }) => ({ id, name, role })).sort((a, b) => a.name.localeCompare(b.name));
    const findTask = (data, id) => data.tasks.find((task) => task.id === id) ?? notFound('Ese pendiente ya no existe.');
    const dayRequest = (value, field) => {
        const result = text(value, field, { max: 10 });
        if (result && (!/^\d{4}-\d{2}-\d{2}$/.test(result) || new Date(`${result}T00:00:00Z`).toISOString().slice(0, 10) !== result)) fail(400, `«${field}» no es una fecha válida.`, field);
        return result || null;
    };
    const taskRequest = (data, body, before = null) => {
        const linkTo = body.link?.type || body.link?.id;
        const task = {
            title: text(body.title, 'title', { required: true, min: 2, max: 160 }).replace(/\s+/g, ' '), detail: text(body.detail, 'detail', { max: 2000 }), due_on: dayRequest(body.due_on, 'due_on'), assigned_to: body.assigned_to || null,
            link_type: linkTo ? oneOf(body.link.type, LINKS, 'link') : null, link_id: linkTo ? text(body.link.id, 'link', { required: true, max: 80 }) : null
        };
        if (task.assigned_to && task.assigned_to !== before?.assigned_to && !teamList(data).some((person) => person.id === task.assigned_to)) fail(400, 'Esa persona ya no es del equipo. Elige otra.', 'assigned_to');
        if (linkTo && !(task.link_type === before?.link_type && task.link_id === before?.link_id) && !target(data, task.link_type, task.link_id)) fail(400, 'Eso ya no existe. Quita el enlace o elige otro.', 'link');
        return task;
    };

    route('GET', '/api/admin/tasks', (params, body, query) => {
        const user = authorize('team');
        const data = store();
        const counts = Object.fromEntries(Object.entries(VIEWS).map(([view, test]) => [view, data.tasks.filter(test(data, user)).length]));
        const view = VIEWS[query.get('view')] ? query.get('view') : 'mine';
        const rows = data.tasks.filter(VIEWS[view](data, user)).sort(view === 'done' ? (a, b) => b.done_at.localeCompare(a.done_at) : byDue);
        const result = paginate(rows.map((task) => taskRow(data, user, task)), page(query));
        return { tasks: result.rows, total: result.total, counts, team: teamList(data), today: schoolToday(), page: result.page, pageSize: result.pageSize };
    });
    route('POST', '/api/admin/tasks', (params, body) => {
        const user = authorize('team');
        const data = store();
        const task = { id: newId('k'), ...taskRequest(data, body), created_by: user.id, created_at: now(), updated_at: now(), done_at: null, done_by: null };
        data.tasks.push(task);
        commit(user, 'task.create', task.id, { title: task.title, due_on: task.due_on });
        return { task: taskRow(data, user, task) };
    });
    route('PUT', '/api/admin/tasks/:id/done', ({ id }, body) => {
        const user = authorize('team');
        const data = store();
        const task = findTask(data, id);
        const done = body.done === true;
        if (done !== Boolean(task.done_at)) {
            Object.assign(task, { done_at: done ? now() : null, done_by: done ? user.id : null, updated_at: now() });
            commit(user, done ? 'task.done' : 'task.reopen', id, { title: task.title });
        }
        return { task: taskRow(data, user, task) };
    });
    route('PUT', '/api/admin/tasks/:id', ({ id }, body) => {
        const user = authorize('team');
        const data = store();
        const task = findTask(data, id);
        if (!canChange(user, task.created_by)) fail(403, 'Solo puedes cambiar los pendientes que creaste. Sí puedes marcarlo como hecho.');
        const next = taskRequest(data, body, task);
        checkVersion(task, body);
        Object.assign(task, next, { updated_at: now() });
        commit(user, 'task.update', id, { title: task.title, due_on: task.due_on });
        return { task: taskRow(data, user, task) };
    });
    route('DELETE', '/api/admin/tasks/:id', ({ id }) => {
        const user = authorize('team');
        const data = store();
        const task = findTask(data, id);
        if (!canChange(user, task.created_by)) fail(403, 'Solo puedes cambiar los pendientes que creaste. Sí puedes marcarlo como hecho.');
        data.tasks = data.tasks.filter((entry) => entry !== task);
        commit(user, 'task.delete', id, { title: task.title });
        return { ok: true };
    });

    // ---------- Notas ----------

    const noteTarget = (data, type, id) => {
        oneOf(type, LINKS, 'type');
        return target(data, type, id) ?? notFound('Eso ya no existe. Vuelve a cargar la página.');
    };
    route('GET', '/api/admin/notes', (params, body, query) => {
        const user = authorize('team');
        noteTarget(store(), query.get('type'), query.get('id'));
        return deskOf(user, query.get('type'), query.get('id'));
    });
    route('POST', '/api/admin/notes', (params, { type, id, body }) => {
        const user = authorize('team');
        const data = store();
        noteTarget(data, type, id);
        const note = text(body, 'note', { max: 1000 }) || fail(400, 'Escribe la nota.', 'note');
        data.notes.push({ id: Math.max(0, ...data.notes.map((entry) => entry.id)) + 1, type, target: id, body: note, author_id: user.id, created_at: now() });
        commit(user, `${type}.note`, id);
        return deskOf(user, type, id);
    });
    route('DELETE', '/api/admin/notes/:id', ({ id }) => {
        const user = authorize('team');
        const data = store();
        const note = data.notes.find((entry) => String(entry.id) === id) ?? notFound('Esa nota ya no existe.');
        if (!canChange(user, note.author_id)) fail(403, 'Solo puedes borrar las notas que escribiste.');
        data.notes = data.notes.filter((entry) => entry !== note);
        commit(user, `${note.type}.unnote`, note.target);
        return deskOf(user, note.type, note.target);
    });
    route('PUT', '/api/admin/handoffs/:id/seen', ({ id }) => {
        const user = authorize('team');
        const row = store().handoffs.find((entry) => entry.id === id && entry.from_id === user.id) ?? notFound('Esa respuesta ya no existe.');
        if (row.answered_at) row.seen_at ??= now();
        save();
        return { ok: true };
    });

    // ---------- Inicio y agenda ----------

    route('GET', '/api/admin/desk', () => {
        const user = authorize('team');
        const data = store();
        const mine = data.tasks.filter(VIEWS.mine(data, user)).sort(byDue);
        const since = ago(7);
        const did = (...actions) => new Set(data.audit.filter((entry) => entry.user_id === user.id && entry.at >= since && actions.includes(entry.action)).map((entry) => entry.target)).size;
        const exists = (row) => target(data, row.type, row.target);
        return {
            tasks: mine.slice(0, 5).map((task) => taskRow(data, user, task)), open: mine.length, late: mine.filter((task) => task.due_on && task.due_on < schoolToday()).length,
            returned: data.handoffs.filter((row) => row.answered_at && !row.seen_at && row.from_id === user.id && row.answered_by !== user.id && exists(row)).sort((a, b) => b.answered_at.localeCompare(a.answered_at)).slice(0, 10).map((row) => handoffCard(data, user, row)),
            week: {
                chats: data.chats.filter((chat) => chat.messages.some((message) => message.fromTeam && accountName(message.author) === user.full_name && message.at >= since)).length,
                lessons: did('lesson.create', 'lesson.update', 'media.video'), posts: did('post.create', 'post.update'), tasks: data.tasks.filter((task) => task.done_by === user.id && task.done_at >= since).length
            },
            ...(aside(user) ? {} : { waiting: data.handoffs.filter((row) => !row.answered_at && exists(row)).sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, 20).map((row) => handoffCard(data, user, row)) })
        };
    });
    route('GET', '/api/admin/agenda', (params, body, query) => {
        const user = authorize('team');
        const data = store();
        const [from, to] = ['from', 'to'].map((field) => dayRequest(text(query.get(field), field, { required: true, max: 10 }), field));
        if (to < from || Date.parse(to) - Date.parse(from) > 100 * 864e5) fail(400, 'La agenda muestra hasta 100 días seguidos.', 'to');
        const named = ({ title_es, title_en }) => ({ title: title_es, title_en });
        const items = [
            ...data.courses.filter((row) => row.launch_date && row.status !== 'archived').map((row) => ({ type: 'course', id: row.id, date: row.launch_date, ...named(row), status: row.status })),
            ...data.notifications.filter((row) => row.event_on && !row.withdrawn_at && row.audience !== 'user').map((row) => ({ type: 'notice', id: row.id, date: row.event_on, time: row.event_time ?? null, ...named(row) })),
            ...data.posts.filter((row) => row.status === 'published').map((row) => ({ type: 'post', id: row.id, date: schoolToday(new Date(row.published_at)), time: isWaiting(row) ? schoolTime(row.published_at) : null, ...named(row), upcoming: isWaiting(row) })),
            ...withExamples('scheduled_notices').filter((row) => !row.sent_at && !row.canceled_at && row.audience !== 'user').map((row) => ({ type: 'scheduled', id: row.id, date: schoolToday(new Date(row.send_at)), time: schoolTime(row.send_at), ...named(row) })),
            ...callsBetween(from, to),
            ...data.tasks.filter((row) => row.due_on).map((row) => ({ type: 'task', id: row.id, date: row.due_on, title: row.title, title_en: row.title, done: Boolean(row.done_at), task: taskRow(data, user, row) }))
        ].filter((item) => item.date >= from && item.date <= to).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
        const drafts = data.posts.filter((row) => row.status === 'draft').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 20);
        return { today: schoolToday(), items, drafts: drafts.map((row) => ({ id: row.id, ...named(row), author: nameOf(data, row.author_id), updated_at: row.updated_at })) };
    });

    return {
        aside, deskOf, handOff, resolve, settle,
        passedAt: (type, id) => pending(type, id)?.created_at ?? null,
        notesOf: (type, id) => store().notes.filter((note) => note.type === type && note.target === id),
        // Todas las notas en un solo texto, para el archivo CSV.
        notesText: (type, id) => { const data = store(); return data.notes.filter((note) => note.type === type && note.target === id).map((note) => `${note.created_at.slice(0, 10)}${nameOf(data, note.author_id) ? ` ${nameOf(data, note.author_id)}` : ''}: ${note.body}`).join(' | ') || null; }
    };
}
