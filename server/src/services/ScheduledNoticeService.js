// Avisos que salen en una fecha. No esperan a la tarea diaria: el primero que abre su campana (o el panel) después de la hora los hace
// salir, y a quién le llegan se decide en ese momento, no al programarlos.
import { conflict, needsConfirmation } from '../lib/http.js';
import { timedId } from '../lib/crypto.js';
import { Course } from '../models/Course.js';
import { Notification } from '../models/Notification.js';
import { ScheduledNotice } from '../models/ScheduledNotice.js';
import { lessonsOpen } from '../lib/courseSale.js';
import { SCHEDULED_MAX } from '../../../site/js/schedule-rules.js';
import { countPeople, ensureOpenFor, notice, recipientsOf, resolveNotice, students } from './NotificationService.js';

// Devuelve { row, people, repeated }. `people`: a cuántas personas les llegaría si saliera ahora; puede ser ninguna todavía.
export async function scheduleNotice(env, staff, data, moment, { confirmed = false } = {}) {
    const { user } = await resolveNotice(env, data, moment);
    const { people } = user ? { people: 1 } : await countPeople(env, data);
    if (!user && !confirmed) throw needsConfirmation(people ? `Si saliera ahora, la recibirían ${students(people)}. ¿Programarla?` : 'Si saliera ahora, no le llegaría a nadie. ¿Programarla de todas formas?', { people });
    const now = new Date().toISOString();
    const { title_es, title_en, body_es, body_en, link, kind, event_on, event_time, segment, idle_days, audience, course } = data;
    const created = await ScheduledNotice.create(env.DB, {
        id: timedId(), form_key: data.key, kind, audience, user_id: user, course_id: course, segment, idle_days, title_es, title_en, body_es, body_en, link, event_on, event_time,
        send_at: moment, created_by: staff.id, sender_name: staff.full_name, created_at: now, updated_at: now
    });
    const row = await ScheduledNotice.findByKey(env.DB, data.key);
    if (!row) throw conflict(`Ya hay ${SCHEDULED_MAX} avisos programados. Cancela alguno o espera a que salgan.`);
    return { row, people, repeated: !created };
}

// Falso si ya salió o se canceló. Un recordatorio no se puede mover a un día en que las clases del curso todavía no estén abiertas: no
// le llegaría a nadie.
export async function moveNotice(env, row, moment) {
    if (row.segment) ensureOpenFor(row.segment, await Course.find(env.DB, row.course_id), moment);
    return ScheduledNotice.move(env.DB, row.id, moment);
}

async function send(env, row) {
    const now = new Date().toISOString();
    const key = `scheduled:${row.id}`;
    // Un recordatorio de un curso que se cerró o que todavía no abre no tendría sentido: se da por salido, sin nadie.
    const useful = !row.segment || lessonsOpen(await Course.find(env.DB, row.course_id));
    const { kind, title_es, title_en, body_es, body_en, link, event_on, event_time, segment, idle_days } = row;
    await env.DB.batch([
        ScheduledNotice.sentStatement(env.DB, row.id, now),
        ...(useful ? notice(env, { key, kind, audience: row.audience, user: row.user_id, course: row.course_id, by: row.created_by, sender_name: row.sender_name, at: now, title_es, title_en, body_es, body_en, link, event_on, event_time, segment, idle_days },
            ['scheduled', row.id, now], { people: row.audience === 'user' ? ['one'] : recipientsOf(row) }) : []),
        ScheduledNotice.linkStatement(env.DB, row.id, key)
    ]);
}

// Hace salir los que ya cumplieron su hora. Nunca impide lo que se estaba pidiendo: si algo falla, queda en los registros y se intenta en
// la siguiente consulta. Uno que falla no detiene a los que siguen.
export async function sendDueNotices(env) {
    try {
        const rows = await ScheduledNotice.due(env.DB, new Date().toISOString());
        let sent = 0;
        for (const row of rows) await send(env, row).then(() => { sent += 1; }, (error) => console.error('Aviso programado', row.id, error));
        return sent;
    } catch (error) {
        console.error('Avisos programados', error);
        return 0;
    }
}
