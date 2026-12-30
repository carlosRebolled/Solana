// Chat del panel en la demostración: las mismas rutas que el servidor (ChatController y ReplyTemplateController). Junta dos
// clases de conversaciones: las de ejemplo, que se guardan con los demás datos del panel, y la de verdad que se escribe
// desde el campus de demostración en este mismo navegador (js/demo-chat.js), que se ve en vivo entre las dos pestañas.
import { load, save, newId, withExamples, lazyExamples, accountName } from './store.js';
import { demoAccount } from '../../../js/data.js';
import { readDemoChat, changeDemoChat, addDemoMessage } from '../../../js/demo-chat.js';
import { ADVISORS } from '../../../js/chat-host.js';
import { tr, inLang, locale } from '../../core/language.js';

const LIVE = 'demo-vivo';
const [ONLINE_MS, TYPING_MS, HISTORY, MAX] = [75_000, 6_000, 30, 2000];
const now = () => new Date().toISOString();
const recent = (at, limit) => Boolean(at) && Date.now() - Date.parse(at) < limit;
const ago = (days, minutes = 0) => new Date(Date.now() - days * 86_400_000 - minutes * 60_000).toISOString();

// ---------- Ejemplos ----------

// `tr` lo pone store.js: arma los ejemplos en un idioma o en el otro.
function exampleChats(tr, data) {
    let id = 0;
    const say = (fromTeam, author, body, at, context = null) => ({ id: (id += 1), fromTeam, author, body, context, at, clientId: `ejemplo-${id}` });
    const chat = (chatId, userId, messages, extra = {}) => ({
        id: chatId, userId, status: 'open', assignedTo: null, messages,
        studentReadId: messages.filter((message) => message.fromTeam).at(-1)?.id ?? 0, teamReadId: messages.at(-1).id, studentSeenAt: null, studentTypingAt: null, teamTypingAt: null, ...extra
    });
    const titleOf = (row) => (row ? tr(row.title_es, row.title_en) : null);
    const owned = (userId) => data.courses.find((course) => data.enrollments.some((row) => row.user_id === userId && row.course_id === course.id));
    const lesson = (userId) => { const course = owned(userId); return course ? { type: 'lesson', id: course.id, title: titleOf(course), lesson: 1, lessonTitle: titleOf(data.lessons.find((item) => item.course_id === course.id && item.position === 1)) } : null; };
    const course = (userId) => { const found = owned(userId); return found ? { type: 'course', id: found.id, title: titleOf(found), lesson: null } : null; };
    const team = tr('Colaborador de demostración', 'Collaborator Demo');
    const [luis, ana, sofia] = [
        [say(false, 'Luis Vargas', tr('¿Tengo que ver las clases en orden?', 'Do I have to watch the lessons in order?'), ago(2, 40), course('demo-u2')), say(true, team, tr('Hola, Luis. No hace falta: puedes abrir la que quieras. Te recomendamos empezar por la primera.', 'Hi, Luis. You don’t have to: you can open any lesson you like. We recommend starting with the first one.'), ago(2, 25)), say(false, 'Luis Vargas', tr('Perfecto, muchas gracias.', 'Perfect, thank you very much.'), ago(2, 20)), say(true, team, tr('Con gusto. Si te surge otra duda, escribe por aquí.', 'You’re welcome. If you have any other questions, write to us here.'), ago(2, 18))],
        [say(false, 'Ana Mora Jiménez', tr('Hola, tengo una duda con la primera clase.', 'Hi, I have a question about the first lesson.'), ago(0, 26), lesson('demo-u1')), say(false, 'Ana Mora Jiménez', tr('¿Puedo hacer la práctica en el patio de mi casa o tiene que ser en un parque?', 'Can I do the practice in my backyard, or does it have to be in a park?'), ago(0, 25), lesson('demo-u1'))],
        [say(false, 'Sofía Rojas', tr('Hola, ¿dónde cambio la foto de mi perfil?', 'Hi, where do I change my profile photo?'), ago(5, 90)), say(true, team, tr('Hola, Sofía. En tu campus, en la sección de tu cuenta, está el botón para cambiarla.', 'Hi, Sofía. In your campus, in your account section, there’s a button to change it.'), ago(5, 60)), say(false, 'Sofía Rojas', tr('Listo, ya la cambié. ¡Gracias!', 'Done, I changed it. Thank you!'), ago(5, 50))]
    ];
    return [
        chat('demo-ch1', 'demo-u1', ana, { teamReadId: 0 }),
        chat('demo-ch2', 'demo-u2', luis),
        chat('demo-ch3', 'demo-u3', sofia, { status: 'closed' })
    ].filter((item) => data.users.some((user) => user.id === item.userId));
}

// Una en cada idioma, para responder según quién escribe. Primero, la del idioma del panel.
const HOLA = 'Hola, {nombre}. Gracias por escribirnos. Lo revisamos y te respondemos por aquí.';
const exampleTemplates = (tr) => [
    { id: 'demo-t1', title: tr('Saludo', 'Greeting'), language: tr('es', 'en'), body: tr(HOLA, 'Hi, {name}. Thank you for writing to us. We will look into it and reply here.') },
    { id: 'demo-t2', title: tr('Greeting', 'Greeting in Spanish'), language: tr('en', 'es'), body: tr('Hi, {nombre}. Thank you for writing to us. We will look into it and reply here.', HOLA) }
];
lazyExamples({ chats: exampleChats, templates: exampleTemplates });

// Nombre de quien habla en una conversación, o null si ya no existe. Lo usa team.js.
export function chatPerson(data, id) {
    if (id === LIVE) return readDemoChat().messages.length ? tr('Estudiante de demostración', 'Student Demo') : null;
    const chat = data.chats.find((item) => item.id === id);
    return data.users.find((user) => user.id === chat?.userId)?.full_name ?? null;
}

// ---------- Rutas ----------

// `tools`: las utilidades de server.js (permisos, validación, registro), para no repetirlas aquí.
export function chatRoutes({ route, authorize, fail, notFound, conflict, checkUnchanged, commit, text, oneOf, paginate, page, matches, userName, feedbackPerson, titles, lessonsOf, doneBy, team, ABILITIES }) {
    const store = () => {
        withExamples('chats');
        withExamples('templates');
        return load();
    };
    // La conversación del campus de demostración, con la misma forma que las de ejemplo. Solo cuando tiene mensajes.
    const live = () => { const chat = readDemoChat(); return chat.messages.length ? { ...chat, id: LIVE, userId: null } : null; };
    const chats = (data) => [live(), ...data.chats.filter((chat) => userName(data, chat.userId))].filter(Boolean);
    const find = (data, id) => chats(data).find((chat) => chat.id === id) ?? notFound('Conversación no encontrada.');
    // Cambia una conversación donde esté guardada.
    const change = (id, edit) => {
        if (id === LIVE) { changeDemoChat(edit); return; }
        edit(load().chats.find((chat) => chat.id === id));
        save();
    };

    const last = (chat) => chat.messages.at(-1);
    const unread = (chat) => chat.messages.filter((message) => !message.fromTeam && message.id > chat.teamReadId).length;
    const person = (data, chat) => (chat.userId ? userName(data, chat.userId) : { full_name: tr('Estudiante de demostración', 'Student Demo'), status: 'active', created_at: `${demoAccount.memberSince}T12:00:00.000Z` });
    // Una cuenta desactivada o que pasó al equipo no vería la respuesta: su conversación no espera nada.
    const reachable = (chat) => { const who = person(load(), chat); return who.status === 'active' && (!chat.userId || who.role === 'student'); };
    const isWaiting = (chat) => chat.status === 'open' && Boolean(last(chat)) && !last(chat).fromTeam && reachable(chat);
    const passedAt = (chat) => team.passedAt('chat', chat.id);
    // Lo que se pasó a la administración ya no espera a quien no lo atiende.
    const waitsFor = (user) => (chat) => isWaiting(chat) && !(team.aside(user) && passedAt(chat));
    const row = (data, user, chat) => {
        const who = person(data, chat);
        return {
            id: chat.id, name: who.full_name, status: chat.status, assignedTo: chat.assignedTo && { ...chat.assignedTo, name: accountName(chat.assignedTo.name) }, lastBody: last(chat)?.body.slice(0, 140) ?? '', lastFromTeam: Boolean(last(chat)?.fromTeam), lastAt: last(chat)?.at ?? null,
            unread: unread(chat), waiting: waitsFor(user)(chat), escalatedAt: passedAt(chat), notes: team.notesOf('chat', chat.id).length, online: recent(chat.studentSeenAt, ONLINE_MS), active: who.status === 'active',
            // La del campus de demostración no tiene ficha entre las personas de ejemplo.
            ...(ABILITIES.users(user) && chat.userId ? { userId: chat.userId, email: who.email } : {})
        };
    };
    // De qué habla el mensaje, en el idioma del panel. El nombre se guarda ya resuelto: cambia de idioma si es el que tiene hoy
    // el curso o la clase; si no, queda como estaba.
    const inPanel = (row, title) => ([row?.title_es, row?.title_en].includes(title) ? inLang(row) : title);
    const theme = (context) => {
        if (!context) return null;
        const data = load();
        if (context.type === 'feedback') return { ...context, title: data.feedback.find((item) => item.id === context.id)?.message.slice(0, 140) ?? context.title };
        if (!['course', 'lesson'].includes(context.type)) return context;
        const lesson = data.lessons.find((item) => item.course_id === context.id && item.position === context.lesson);
        return { ...context, title: inPanel(data.courses.find((item) => item.id === context.id), context.title), ...(context.lessonTitle ? { lessonTitle: inPanel(lesson, context.lessonTitle) } : {}) };
    };
    // Los mensajes del equipo llevan su `clientId`, como en el servidor.
    const shown = ({ clientId, ...message }) => ({ ...message, context: theme(message.context), ...(message.fromTeam ? { author: accountName(message.author), clientId } : {}) });
    const body = (value) => {
        const result = text(String(value ?? '').replace(/\r\n?/g, '\n'), 'body', { max: MAX });
        return result || fail(400, 'Escribe tu mensaje.', 'body');
    };
    const clientKey = (value) => (/^[\w-]{8,64}$/.test(value ?? '') ? value : fail(400, 'Vuelve a cargar la página e inténtalo de nuevo.', 'clientId'));
    const studentOf = (data, id) => {
        const who = data.users.find((user) => user.id === id) ?? notFound('Persona no encontrada.');
        if (who.role !== 'student') conflict('Esta persona es del equipo: no tiene chat en el campus.');
        if (who.status !== 'active') conflict('Esta cuenta está desactivada: la persona no vería tu mensaje.');
        return who;
    };
    const openWith = (data, userId) => {
        const found = data.chats.find((chat) => chat.userId === userId);
        if (found) return found;
        const chat = { id: newId('ch'), userId, status: 'open', assignedTo: null, messages: [], studentReadId: 0, teamReadId: 0, studentSeenAt: null, studentTypingAt: null, teamTypingAt: null };
        data.chats.push(chat);
        return chat;
    };
    function reply(data, id, user, message) {
        if (id === LIVE) {
            const saved = addDemoMessage({ fromTeam: true, author: user.full_name, ...message });
            changeDemoChat((chat) => { chat.teamTypingAt = null; });
            return shown(saved);
        }
        const chat = data.chats.find((entry) => entry.id === id);
        const repeated = chat.messages.find((entry) => entry.fromTeam && entry.clientId === message.clientId);
        if (repeated) return shown(repeated);
        const saved = { id: Math.max(0, ...data.chats.flatMap((entry) => entry.messages.map((item) => item.id))) + 1, fromTeam: true, author: user.full_name, context: null, ...message, at: now() };
        chat.messages.push(saved);
        chat.teamTypingAt = null;
        save();
        return shown(saved);
    }

    // Cursos de la persona. De la cuenta del campus de demostración no se sabe aquí cuántas clases terminó.
    function coursesOf(data, chat) {
        if (chat.userId) return data.enrollments.filter((entry) => entry.user_id === chat.userId).map(({ course_id: id }) => ({ id, ...titles(data, id), completed: doneBy(data, chat.userId, id), total: lessonsOf(data, id).length }));
        let bought = [];
        try { bought = JSON.parse(localStorage.getItem('solara-demo-orders')) ?? []; } catch { /* sin compras guardadas */ }
        const ids = [...new Set([...demoAccount.purchases, ...bought].filter((order) => order.status === 'paid').map((order) => order.course))];
        return ids.filter((id) => data.courses.some((course) => course.id === id)).map((id) => ({ id, ...titles(data, id), completed: null, total: lessonsOf(data, id).length }));
    }

    const STATES = {
        waiting: isWaiting, open: (chat) => chat.status === 'open', closed: (chat) => chat.status === 'closed', all: () => true,
        escalated: (chat) => chat.status === 'open' && Boolean(passedAt(chat))
    };

    route('GET', '/api/admin/chats', (params, sent, query) => {
        const user = authorize('chat');
        const data = store();
        const all = chats(data).filter((chat) => chat.messages.length);
        const states = { ...STATES, waiting: waitsFor(user) };
        const counts = Object.fromEntries(Object.entries(states).map(([state, belongs]) => [state, all.filter(belongs).length]));
        const q = (query.get('q') ?? '').trim();
        const rows = all.filter(states[query.get('state')] ?? states.waiting).map((chat) => row(data, user, chat)).filter((item) => matches(q, item.name, item.email)).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
        const result = paginate(rows, page(query));
        const next = all.filter(states.waiting).sort((a, b) => last(a).at.localeCompare(last(b).at))[0];
        return { chats: result.rows, total: result.total, page: result.page, pageSize: result.pageSize, waiting: counts.waiting, counts, next: next ? row(data, user, next) : null };
    });
    route('POST', '/api/admin/chats', (params, sent) => {
        authorize('chat');
        authorize('users');
        const data = store();
        const chat = openWith(data, studentOf(data, sent.user).id);
        save();
        return { id: chat.id };
    });
    // Va antes que las rutas con :id, que también coincidirían.
    route('POST', '/api/admin/chats/presence', (params, sent) => {
        const waits = waitsFor(authorize('chat'));
        // Cada cambio le avisa a la otra pestaña: si ya estaba así, no se vuelve a escribir.
        const seen = readDemoChat().teamSeenAt;
        if (sent.available ? !recent(seen, 20_000) : seen) changeDemoChat((chat) => { chat.teamSeenAt = sent.available ? now() : null; });
        const data = store();
        const open = chats(data).filter((chat) => chat.status === 'open' && reachable(chat) && (waits(chat) || !isWaiting(chat)));
        // Los ejemplos cuentan en el número del menú, pero no se anuncian: sus fechas se arman en cada carga y saldría un aviso cada vez.
        const latest = open.filter((chat) => isWaiting(chat) && unread(chat) && !last(chat).clientId?.startsWith('ejemplo-')).sort((a, b) => last(b).at.localeCompare(last(a).at))[0];
        // `message` solo sirve para saber si hay algo más nuevo: aquí es la hora, porque cada clase de conversación numera aparte.
        return { waiting: open.filter(isWaiting).length, unread: open.reduce((sum, chat) => sum + unread(chat), 0), latest: latest ? { id: latest.id, message: Date.parse(last(latest).at), name: person(data, latest).full_name } : null };
    });
    route('GET', '/api/admin/chats/:id', ({ id }, sent, query) => {
        const user = authorize('chat');
        const data = store();
        const chat = find(data, id);
        const before = Number(query.get('before')) || Infinity;
        const older = chat.messages.filter((message) => message.id < before);
        const who = person(data, chat);
        return {
            chat: row(data, user, chat), messages: older.slice(-HISTORY).map(shown), more: older.length > HISTORY, studentReadId: chat.studentReadId, desk: team.deskOf(user, 'chat', id),
            student: { name: who.full_name, since: who.created_at, active: who.status === 'active', courses: coursesOf(data, chat), ...(ADVISORS[chat.advisor] ? { advisor: ADVISORS[chat.advisor].name } : {}), ...(ABILITIES.users(user) && chat.userId ? { id: chat.userId, email: who.email } : {}) }
        };
    });
    route('PUT', '/api/admin/chats/:id', ({ id }, sent) => {
        const user = authorize('chat');
        const data = store();
        const chat = find(data, id);
        const { name } = row(data, user, chat);
        const status = sent.status === undefined ? undefined : oneOf(sent.status, ['open', 'closed'], 'status');
        if (![undefined, null, 'me'].includes(sent.assigned)) fail(400, 'Solo puedes atender tú la conversación o soltarla.', 'assigned');
        if (status === undefined && sent.assigned === undefined) fail(400, 'Indica qué cambiar en la conversación.');
        if (status !== undefined && status !== chat.status) {
            change(id, (saved) => { saved.status = status; });
            if (status === 'closed') team.settle(user, 'chat', id);
            commit(user, status === 'closed' ? 'chat.close' : 'chat.reopen', id, { name });
        }
        const mine = sent.assigned === 'me' ? { id: user.id, name: user.full_name } : null;
        if (sent.assigned !== undefined && (chat.assignedTo?.id ?? null) !== (mine?.id ?? null)) {
            change(id, (saved) => { saved.assignedTo = mine; });
            commit(user, mine ? 'chat.assign' : 'chat.release', id, { name });
        }
        return { ok: true, chat: row(data, user, find(data, id)) };
    });
    route('PUT', '/api/admin/chats/:id/escalation', ({ id }, sent) => {
        const user = authorize('chat');
        const data = store();
        const { name } = row(data, user, find(data, id));
        team.handOff(user, 'chat', id, sent, { reopen: () => change(id, (chat) => { chat.status = 'open'; }), detail: { name } });
        return { chat: row(data, user, find(data, id)), desk: team.deskOf(user, 'chat', id) };
    });
    route('POST', '/api/admin/chats/:id/messages', ({ id }, sent) => {
        const user = authorize('chat');
        const data = store();
        const message = { body: body(sent.body), clientId: clientKey(sent.clientId) };
        const chat = find(data, id);
        if (person(data, chat).status !== 'active') conflict('Esta cuenta está desactivada: la persona no vería tu respuesta.');
        if (!reachable(chat)) conflict('Esta persona es del equipo: no tiene chat en el campus.');
        return { message: reply(data, id, user, message) };
    });
    // En la demostración el archivo no se guarda: queda su nombre.
    route('POST', '/api/admin/chats/:id/files', ({ id }, sent, query) => {
        const user = authorize('chat');
        const data = store();
        const chat = find(data, id);
        if (person(data, chat).status !== 'active') conflict('Esta cuenta está desactivada: la persona no vería tu respuesta.');
        const name = body(query.get('filename'));
        return { message: { ...reply(data, id, user, { body: name, clientId: clientKey(query.get('clientId')) }), file: { id: null, name, size: Number(query.get('size')) || 0 } } };
    });
    route('POST', '/api/admin/chats/:id/sync', ({ id }, sent) => {
        const user = authorize('chat');
        const data = store();
        const before = find(data, id);
        const upTo = last(before)?.id ?? 0;
        if (sent.typing || (sent.read && upTo > before.teamReadId)) change(id, (chat) => {
            if (sent.typing) chat.teamTypingAt = now();
            if (sent.read) chat.teamReadId = Math.max(chat.teamReadId, upTo);
        });
        const chat = find(data, id);
        return {
            messages: chat.messages.filter((message) => message.id > (Number(sent.after) || 0)).slice(0, 100).map(shown), studentReadId: chat.studentReadId,
            studentTyping: recent(chat.studentTypingAt, TYPING_MS), studentOnline: recent(chat.studentSeenAt, ONLINE_MS), chat: row(data, user, chat)
        };
    });
    route('POST', '/api/admin/feedback/:id/replies', ({ id }, sent) => {
        const user = authorize('feedback');
        const data = store();
        const item = data.feedback.find((entry) => entry.id === id) ?? notFound('Mensaje no encontrado.');
        const who = feedbackPerson(data, item);
        if (who.role !== 'student') conflict('Quien escribió es del equipo: no tiene chat en el campus.');
        const message = { body: body(sent.body), clientId: clientKey(sent.clientId ?? crypto.randomUUID()) };
        const chat = openWith(data, who.id);
        const saved = reply(data, chat.id, user, { ...message, context: { type: 'feedback', id, title: item.message.slice(0, 140), lesson: null } });
        if (sent.done) team.resolve(user, item);
        save();
        return { chat: chat.id, message: saved };
    });

    route('GET', '/api/admin/reply-templates', () => {
        authorize('chat');
        return { templates: [...store().templates].sort((a, b) => a.title.localeCompare(b.title, locale())) };
    });
    const template = (sent) => ({
        title: text(sent.title, 'title', { required: true, min: 2, max: 80 }), language: oneOf(sent.language, ['es', 'en'], 'language', 'en'), body: text(sent.body, 'body', { required: true, min: 2, max: MAX })
    });
    route('POST', '/api/admin/reply-templates', (params, sent) => {
        authorize('chat');
        const row = { id: newId('t'), ...template(sent) };
        store().templates.push(row);
        save();
        return { ok: true, id: row.id };
    });
    route('PUT', '/api/admin/reply-templates/:id', ({ id }, sent) => {
        const user = authorize('chat');
        const row = store().templates.find((entry) => entry.id === id) ?? notFound('Esa respuesta guardada ya no existe.');
        const data = template(sent);
        checkUnchanged(sent.before, row, data);
        Object.assign(row, data);
        commit(user, 'template.update', id, { title: row.title });
        return { ok: true };
    });
    route('DELETE', '/api/admin/reply-templates/:id', ({ id }) => {
        const user = authorize('chat');
        const data = store();
        const row = data.templates.find((entry) => entry.id === id) ?? notFound('Esa respuesta guardada ya no existe.');
        data.templates = data.templates.filter((entry) => entry !== row);
        commit(user, 'template.delete', id, { title: row.title });
        return { ok: true };
    });
}
