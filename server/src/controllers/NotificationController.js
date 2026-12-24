// Bandeja de notificaciones de la propia persona. Cada consulta lleva su user_id: la de otra persona no existe (404).
import { json, readJson, notFound } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { Notification } from '../models/Notification.js';
import { schoolToday } from '../lib/courseSale.js';
import { sendDueNotices } from '../services/ScheduledNoticeService.js';
import { INBOX_SIZE, changeRequest, inboxRequest, readAllRequest } from '../requests/notifications.js';

const missing = () => notFound('Notificación no encontrada.');
// Primer día del mes anterior a una fecha «2026-12-23».
function monthBefore(date) {
    const [year, month] = date.split('-').map(Number);
    return month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, '0')}-01`;
}
const withUnread = async (env, user, data = {}) => json({ ok: true, ...data, unread: await Notification.unread(env.DB, user.id) });

export async function index(request, env) {
    const user = await requireUser(env, request);
    const { dates, ...search } = inboxRequest(new URL(request.url));
    await sendDueNotices(env); // los avisos programados que ya cumplieron su hora
    // El calendario pide todas las que tienen fecha, desde el primer día del mes pasado.
    if (dates) return json({ notifications: (await Notification.dated(env.DB, user.id, monthBefore(schoolToday()))).map(Notification.toPublic) });
    const [rows, counts] = await Promise.all([
        Notification.inbox(env.DB, user.id, { ...search, limit: INBOX_SIZE + 1 }),
        Notification.counts(env.DB, user.id)
    ]);
    const page = rows.slice(0, INBOX_SIZE);
    return json({ notifications: page.map(Notification.toPublic), unread: counts.unread, counts, next: rows.length > INBOX_SIZE ? page.at(-1).id : null });
}

export async function update(request, env, { id }) {
    const user = await requireUser(env, request);
    const { read, restore } = changeRequest(await readJson(request));
    if (!(await (restore ? Notification.restore : Notification.setRead)(env.DB, user.id, id, read))) throw missing();
    return withUnread(env, user);
}

export async function readAll(request, env) {
    const user = await requireUser(env, request);
    await Notification.markAllRead(env.DB, user.id, readAllRequest(await readJson(request)));
    return withUnread(env, user);
}

export async function destroy(request, env, { id }) {
    const user = await requireUser(env, request);
    if (!(await Notification.hide(env.DB, user.id, id))) throw missing();
    return withUnread(env, user);
}
