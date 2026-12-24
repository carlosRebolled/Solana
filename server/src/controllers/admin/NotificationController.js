// Notificaciones que envía el equipo: historial, a cuántas personas les llegaría, envío, detalle y retiro.
import { conflict, json, readJson, isConfirmed } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { takeAttempt } from '../../lib/auth.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { ensureCanChangeScheduled, ensureCanSee, ensureCanWithdraw, seesAll } from '../../policies/NotificationPolicy.js';
import { Notification } from '../../models/Notification.js';
import { ScheduledNotice } from '../../models/ScheduledNotice.js';
import { countPeople, sendTeamNotice, withdrawNotice } from '../../services/NotificationService.js';
import { moveNotice, scheduleNotice, sendDueNotices } from '../../services/ScheduledNoticeService.js';
import { audienceRequest, historyRequest, noticeRequest, sendAtRequest } from '../../requests/notifications.js';
import { pageRequest } from '../../requests/site.js';

// Sin el permiso de personas no se ve el nombre de la cuenta; el correo, solo si se escribió al enviarla (en una respuesta, no).
const rowFor = (user, { event_key, form_key, ...row }) => ({
    ...row, mine: row.created_by === user.id,
    ...(abilities.users(user) ? {} : { user_id: null, person: null, person_email: row.feedback_id ? null : row.person_email })
});

export async function index(request, env) {
    const user = await authorize(env, request, 'notify');
    await sendDueNotices(env);
    const url = new URL(request.url);
    const page = pageRequest(url);
    const filter = historyRequest(url, user);
    // El colaborador ve solo lo que escribió el equipo: los avisos automáticos dicen qué compró o terminó cada persona.
    const { rows, total } = await Notification.history(env.DB, { ...filter, ...(seesAll(user) ? {} : { team: true, by: user.id }), ...page });
    return json({ notifications: rows.map((row) => rowFor(user, row)), total, page: page.page, pageSize: page.pageSize });
}

export async function audience(request, env) {
    await authorize(env, request, 'notify');
    return json(await countPeople(env, audienceRequest(new URL(request.url))));
}

export async function store(request, env) {
    const user = await authorize(env, request, 'notify');
    const body = await readJson(request);
    const data = noticeRequest(body);
    const moment = sendAtRequest(body, data);
    const confirmed = isConfirmed(request);
    // Preguntar cuántas personas son no cuenta como envío.
    if (confirmed || data.audience === 'user') await takeAttempt(env, { [`notify:${user.id}`]: 20 });
    if (moment) {
        const { row, people, repeated } = await scheduleNotice(env, user, data, moment, { confirmed });
        if (!repeated) await audit(env, request, user, 'notification.schedule', row.id, { audience: row.audience, course: row.course_id, kind: row.kind, title: row.title_es });
        return json({ ok: true, id: row.id, people, send_at: row.send_at }, { status: repeated ? 200 : 201 });
    }
    const { row, people, repeated } = await sendTeamNotice(env, user, data, { confirmed });
    if (!repeated) await audit(env, request, user, 'notification.send', row.id, { audience: row.audience, course: row.course_id, kind: row.kind, people, title: row.title_es });
    return json({ ok: true, id: row.id, people }, { status: repeated ? 200 : 201 });
}

// ---------- Los que esperan su fecha ----------

const DAY = 864e5;
export async function scheduled(request, env) {
    const user = await authorize(env, request, 'notify');
    await sendDueNotices(env);
    // Los que salieron sin nadie a quien llegarle se dicen durante dos semanas.
    const rows = await ScheduledNotice.list(env.DB, { by: seesAll(user) ? null : user.id, since: new Date(Date.now() - 14 * DAY).toISOString() });
    return json({ scheduled: rows.map((row) => rowFor(user, row)) });
}

const gone = () => conflict('Este aviso ya salió o ya se había cancelado. Vuelve a cargar la página.');
export async function reschedule(request, env, { id }) {
    const user = await authorize(env, request, 'notify');
    const row = await ScheduledNotice.find(env.DB, id);
    ensureCanChangeScheduled(user, row);
    const moment = sendAtRequest({ ...(await readJson(request)), when: 'later' }, { event_on: row.event_on });
    if (!(await moveNotice(env, row, moment))) throw gone();
    await audit(env, request, user, 'notification.reschedule', id, { title: row.title_es, send_at: moment });
    return json({ ok: true, send_at: moment });
}
export async function unschedule(request, env, { id }) {
    const user = await authorize(env, request, 'notify');
    const row = await ScheduledNotice.find(env.DB, id);
    ensureCanChangeScheduled(user, row);
    if (!(await ScheduledNotice.cancel(env.DB, id, user.id))) throw gone();
    await audit(env, request, user, 'notification.unschedule', id, { title: row.title_es });
    return json({ ok: true });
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
