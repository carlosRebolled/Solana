// Mensajes de «Escríbenos» en la demostración: las mismas rutas y reglas que SiteController y models/Feedback.js del servidor.
import { load } from './store.js';
import { feedbackChange } from '../../../js/changed-meanwhile.js';

const PRIVACY = 'datos personales';
const open = (item) => item.status !== 'resolved';
const byDate = (a, b) => String(a.created_at).localeCompare(String(b.created_at));

export function feedbackCounts(list) {
    const count = (test) => list.filter(test).length;
    return {
        total: list.length, new: count((item) => item.status === 'new'), read: count((item) => item.status === 'read'), open: count(open), resolved: count((item) => !open(item)),
        privacy: count((item) => open(item) && item.topic === PRIVACY), escalated: count((item) => open(item) && item.escalated_at), oldest: list.filter(open).sort(byDate)[0]?.created_at ?? null
    };
}

// `tools`: las utilidades de server.js (permisos, validación, registro).
export function feedbackRoutes({ route, authorize, notFound, reject, needsConfirmation, commit, text, oneOf, paginate, page, matches, userName, ABILITIES }) {
    const find = (id) => load().feedback.find((entry) => entry.id === id) ?? notFound('Mensaje no encontrado.');
    const row = (data, user, { user_id, ...item }) => {
        const who = userName(data, user_id);
        const chat = (data.chats ?? []).find((entry) => entry.userId === user_id);
        const answers = [...data.notifications.filter((entry) => entry.feedback_id === item.id && !entry.withdrawn_at).map((entry) => entry.created_at),
            ...(chat?.messages ?? []).filter((message) => message.fromTeam && message.context?.type === 'feedback' && message.context.id === item.id).map((message) => message.at)];
        return {
            ...item, escalated_at: item.escalated_at ?? null, replied_at: data.mails.find((mail) => mail.feedback_id === item.id)?.created_at ?? null, answered_at: answers.sort().at(-1) ?? null,
            reach: !who ? 'guest' : who.role !== 'student' ? 'staff' : who.status !== 'active' ? 'disabled' : who.email === item.email?.toLowerCase() ? 'chat' : 'other',
            chat_id: chat?.id ?? null, ...(ABILITIES.users(user) ? { user_id } : {})
        };
    };

    // Los mensajes que pide una lista o una descarga. `get(nombre)` lee cada filtro.
    const search = (data, user, get) => {
        const [status, topic, escalated] = [get('status'), get('topic') === PRIVACY ? PRIVACY : '', get('escalated') === '1'];
        const answered = { yes: true, no: false }[get('answered')];
        const rows = data.feedback.map((item) => row(data, user, item)).filter((item) => (!status || (status === 'open' ? open(item) : item.status === status)) && (!topic || item.topic === topic)
            && (!get('kind') || item.kind === get('kind')) && (!escalated || (item.escalated_at && open(item))) && (answered === undefined || Boolean(item.replied_at ?? item.answered_at) === answered)
            && matches(get('q').trim(), item.name, item.email, item.message, item.topic, item.reference, item.admin_note));
        rows.sort(status === 'open' || topic || escalated ? (a, b) => open(b) - open(a) || byDate(a, b) : (a, b) => byDate(b, a));
        return rows;
    };

    route('GET', '/api/admin/feedback', (params, body, query) => {
        const user = authorize('feedback');
        const data = load();
        const result = paginate(search(data, user, (name) => query.get(name) ?? ''), page(query));
        return { feedback: result.rows, total: result.total, counts: feedbackCounts(data.feedback), page: result.page, pageSize: result.pageSize };
    });
    route('PUT', '/api/admin/feedback/:id', ({ id }, body) => {
        const user = authorize('feedback');
        const item = find(id);
        const data = body.admin_note === undefined ? {} : { admin_note: text(body.admin_note, 'admin_note', { max: 2000 }) || null };
        if (body.status !== undefined || !('admin_note' in data)) data.status = oneOf(body.status, ['new', 'read', 'resolved'], 'status');
        const { clash, status, admin_note } = feedbackChange(item, data, body.before);
        if (clash) reject(409, 'conflict', clash, { current: { admin_note: item.admin_note } });
        const same = admin_note === (item.admin_note || null);
        Object.assign(item, { status, admin_note });
        commit(user, 'feedback.update', id, { status, ...(same ? {} : { note: admin_note ? 'cambiada' : 'borrada' }) });
        return { ok: true, item: { status, admin_note } };
    });
    route('PUT', '/api/admin/feedback/:id/escalation', ({ id }, body) => {
        const user = authorize('feedback');
        const item = find(id);
        item.escalated_at = body.escalated === true ? new Date().toISOString() : null;
        commit(user, item.escalated_at ? 'feedback.escalate' : 'feedback.release', id);
        return { ok: true, escalated_at: item.escalated_at };
    });
    route('DELETE', '/api/admin/feedback/:id', ({ id }, body, query, isConfirmed) => {
        const user = authorize('feedback');
        const item = find(id);
        if (item.topic === PRIVACY && open(item) && !isConfirmed) needsConfirmation('Es una solicitud sobre datos personales y todavía no está resuelta. Hay que responderla en cinco días hábiles. ¿Borrarla de todas formas?');
        const data = load();
        data.feedback = data.feedback.filter((entry) => entry.id !== id);
        data.mails = data.mails.filter((mail) => mail.feedback_id !== id);
        commit(user, 'feedback.delete', id, { kind: item.kind, topic: item.topic, status: item.status, received: item.created_at.slice(0, 10) });
        return { ok: true };
    });
    return search;
}
