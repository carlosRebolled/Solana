// Avisos a una parte del curso y avisos que salen en una fecha, en la demostración: las mismas reglas que ScheduledNoticeService y
// Notification del servidor, sobre los datos guardados en este navegador.
import { load, save, newId, withExamples } from './store.js';
import { saleOf } from '../../../js/course-sale.js';
import { schoolDay } from '../../../js/call-rules.js';
import { IDLE_DAYS, NOTICE_AHEAD, REMIND_DAYS, SCHEDULED_MAX, SEGMENTS, isReminder, scheduleMoment, usesDays } from '../../../js/schedule-rules.js';

const DAY = 864e5;
const now = () => new Date().toISOString();
const lessonsOpen = (course, at = new Date()) => course.status === 'archived' || saleOf(course, at).state === 'available';
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

// `tools`: las utilidades de server.js. `peopleOf`: a quiénes les llega un grupo completo; `rowOf`: cómo se muestra una notificación.
export function noticeRoutes({ route, authorize, fail, notFound, conflict, needsConfirmation, commit, oneOf, onDate, people, peopleOf, rowOf, lessonsOf, userName }) {
    const all = () => withExamples('scheduled_notices');
    const waiting = (row) => !row.sent_at && !row.canceled_at;

    // La parte del curso que se pidió: { segment, idle_days }. `read`: de dónde sale cada campo.
    function segmentOf(audience, read) {
        const segment = audience === 'course' && read('segment') ? oneOf(read('segment'), SEGMENTS, 'segment') : null;
        return { segment, idle_days: segment && usesDays(segment) ? Number(oneOf(String(read('days') || 14), IDLE_DAYS.map(String), 'days')) : null };
    }
    function stateIn(data, userId, courseId, since) {
        const ids = new Set(lessonsOf(data, courseId).map((lesson) => lesson.id));
        const dates = data.progress.filter((row) => row.user_id === userId && ids.has(row.lesson_id)).map((row) => row.completed_at).filter(Boolean).sort();
        const done = data.progress.filter((row) => row.user_id === userId && ids.has(row.lesson_id)).length;
        return !done ? 'not_started' : done >= ids.size ? 'finished' : (dates.at(-1) ?? '') >= since ? 'active' : 'stalled';
    }
    // { list, skipped }: a quiénes les llega ahora, y a cuántos no porque ya se les recordó esta semana.
    function recipients({ audience, course, kind, segment, idle_days }) {
        const data = load();
        const group = peopleOf(data, { audience, course, news: kind === 'news' });
        if (!segment) return { list: group, skipped: 0 };
        const those = group.filter((person) => stateIn(data, person.id, course, ago(idle_days ?? 14)) === segment);
        const told = new Set(!isReminder(segment) ? [] : data.notifications.filter((row) => row.course_id === course && isReminder(row.segment) && !row.withdrawn_at && row.created_at >= ago(REMIND_DAYS)).flatMap((row) => row.recipients.map((person) => person.user_id)));
        const list = those.filter((person) => !told.has(person.id));
        return { list, skipped: those.length - list.length };
    }
    function ensureOpen(course, segment, at = now()) {
        const row = segment && load().courses.find((item) => item.id === course);
        if (row && !lessonsOpen(row, new Date(at))) fail(400, 'Las clases de este curso no están abiertas: todavía nadie puede avanzar. Avisa a todos sus estudiantes.', 'segment');
    }

    // Cuándo sale, si se eligió una fecha.
    function sendAt(body, eventOn) {
        const moment = onDate(() => scheduleMoment(body.publish_on, body.publish_time, { ahead: NOTICE_AHEAD }));
        if (eventOn && eventOn < schoolDay(moment)) fail(400, 'El aviso saldría después de la fecha que anuncia. Elige un día antes.', 'publish_on');
        return moment;
    }
    // `row`: la notificación ya revisada; `list`: a quiénes les llegaría hoy.
    function schedule(user, row, moment, list, isConfirmed) {
        const repeated = all().find((item) => item.key === row.key);
        if (repeated) return { ok: true, id: repeated.id, people: list.length, send_at: repeated.send_at };
        if (row.audience !== 'user' && !isConfirmed) needsConfirmation(list.length ? `Si saliera ahora, la recibirían ${people(list.length)}. ¿Programarla?` : 'Si saliera ahora, no le llegaría a nadie. ¿Programarla de todas formas?', { people: list.length });
        if (all().filter(waiting).length >= SCHEDULED_MAX) conflict(`Ya hay ${SCHEDULED_MAX} avisos programados. Cancela alguno o espera a que salgan.`);
        const { recipients: none, created_at: at, withdrawn_at: gone, feedback_id: answered, ...data } = row;
        const item = { ...data, id: newId('s'), created_at: at, updated_at: at, send_at: moment, sent_at: null, notification_id: null, canceled_at: null };
        all().push(item);
        commit(user, 'notification.schedule', item.id, { audience: item.audience, course: item.course_id, kind: item.kind, title: item.title_es });
        return { ok: true, id: item.id, people: list.length, send_at: moment };
    }

    // Los que ya cumplieron su hora se vuelven una notificación, para quien va así en ese momento.
    function sendDue() {
        const due = all().filter((row) => waiting(row) && row.send_at <= now());
        for (const row of due) {
            const data = load();
            row.sent_at = now();
            const course = data.courses.find((item) => item.id === row.course_id);
            const person = row.audience === 'user' && userName(data, row.user_id);
            const list = row.audience === 'user' ? [person].filter(Boolean) : (row.audience === 'course' && !course) || (row.segment && !lessonsOpen(course)) ? [] : recipients({ ...row, course: row.course_id }).list;
            if (!list.length) continue;
            const { send_at: at, sent_at: sent, canceled_at: canceled, updated_at: changed, notification_id: none, ...notice } = row;
            row.notification_id = newId('n');
            data.notifications.unshift({ ...notice, id: row.notification_id, feedback_id: null, created_at: now(), withdrawn_at: null, recipients: list.map((item) => ({ user_id: item.id, read_at: null })) });
        }
        if (due.length) save();
    }

    function mine(user, id) {
        const row = all().find((item) => item.id === id);
        if (!row || (user.role !== 'admin' && row.audience === 'user' && row.created_by !== user.id)) notFound('Notificación no encontrada.');
        if (user.role !== 'admin' && row.created_by !== user.id) fail(403, 'Solo puedes cambiar los avisos que programaste.');
        if (!waiting(row)) conflict('Este aviso ya salió o ya se había cancelado. Vuelve a cargar la página.');
        return row;
    }
    route('GET', '/api/admin/notifications/scheduled', () => {
        const user = authorize('notify');
        sendDue();
        const rows = all().filter((row) => !row.canceled_at && (!row.sent_at || (!row.notification_id && row.sent_at >= ago(14))) && (user.role === 'admin' || row.audience !== 'user' || row.created_by === user.id));
        return { scheduled: rows.sort((a, b) => a.send_at.localeCompare(b.send_at)).map((row) => rowOf(load(), { ...row, recipients: [] }, user)) };
    });
    route('PUT', '/api/admin/notifications/scheduled/:id', ({ id }, body) => {
        const user = authorize('notify');
        const row = mine(user, id);
        const moment = sendAt(body, row.event_on);
        ensureOpen(row.course_id, row.segment, moment);
        row.send_at = moment;
        row.updated_at = now();
        commit(user, 'notification.reschedule', id, { title: row.title_es, send_at: row.send_at });
        return { ok: true, send_at: row.send_at };
    });
    route('DELETE', '/api/admin/notifications/scheduled/:id', ({ id }) => {
        const user = authorize('notify');
        const row = mine(user, id);
        row.canceled_at = now();
        commit(user, 'notification.unschedule', id, { title: row.title_es });
        return { ok: true };
    });

    return { segmentOf, recipients, ensureOpen, sendAt, schedule, sendDue, waitingFor: (course) => all().filter((row) => waiting(row) && row.course_id === course).length, waiting: () => all().filter((row) => waiting(row) && row.audience !== 'user') };
}
