// Notificaciones que envía el equipo: historial, a cuántas personas les llegaría, envío, detalle y retiro.
import { json, readJson, isConfirmed } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { takeAttempt } from '../../lib/auth.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { ensureCanSee, ensureCanWithdraw, seesAll } from '../../policies/NotificationPolicy.js';
import { Notification } from '../../models/Notification.js';
import { sendTeamNotice, withdrawNotice } from '../../services/NotificationService.js';
import { audienceRequest, historyRequest, noticeRequest } from '../../requests/notifications.js';
import { pageRequest } from '../../requests/site.js';

// Sin el permiso de personas no se ve el nombre de la cuenta; el correo, solo si se escribió al enviarla (en una respuesta, no).
const rowFor = (user, { event_key, ...row }) => ({
    ...row, mine: row.created_by === user.id,
    ...(abilities.users(user) ? {} : { user_id: null, person: null, person_email: row.feedback_id ? null : row.person_email })
});

export async function index(request, env) {
    const user = await authorize(env, request, 'notify');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const filter = historyRequest(url, user);
    // El colaborador ve solo lo que escribió el equipo: los avisos automáticos dicen qué compró o terminó cada persona.
    const { rows, total } = await Notification.history(env.DB, { ...filter, ...(seesAll(user) ? {} : { team: true, by: user.id }), ...page });
    return json({ notifications: rows.map((row) => rowFor(user, row)), total, page: page.page, pageSize: page.pageSize });
}

export async function audience(request, env) {
    await authorize(env, request, 'notify');
    return json({ people: await Notification.audienceCount(env.DB, audienceRequest(new URL(request.url))) });
}

export async function store(request, env) {
    const user = await authorize(env, request, 'notify');
    const data = noticeRequest(await readJson(request));
    const confirmed = isConfirmed(request);
    // Preguntar cuántas personas son no cuenta como envío.
    if (confirmed || data.audience === 'user') await takeAttempt(env, { [`notify:${user.id}`]: 20 });
    const { row, people, repeated } = await sendTeamNotice(env, user, data, { confirmed });
    if (!repeated) await audit(env, request, user, 'notification.send', row.id, { audience: row.audience, course: row.course_id, kind: row.kind, people, title: row.title_es });
    return json({ ok: true, id: row.id, people }, { status: repeated ? 200 : 201 });
}

// Los nombres y quién la leyó son datos de cuentas: solo con el permiso de personas.
export async function show(request, env, { id }) {
    const user = await authorize(env, request, 'notify');
    const row = await Notification.find(env.DB, id);
    ensureCanSee(user, row);
    const page = pageRequest(new URL(request.url));
    return json({ notification: rowFor(user, row), ...(abilities.users(user) ? { recipients: await Notification.recipients(env.DB, id, page), page: page.page, pageSize: page.pageSize } : {}) });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'notify');
    const row = await Notification.find(env.DB, id);
    ensureCanWithdraw(user, row);
    await withdrawNotice(env, user, row);
    await audit(env, request, user, 'notification.withdraw', id, { title: row.title_es });
    return json({ ok: true });
}
