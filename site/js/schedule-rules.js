// Publicar o enviar algo en una fecha: las mismas reglas en el servidor y en la demostración del panel. La hora es siempre la de Costa
// Rica (UTC−6 todo el año) y se guarda en UTC. Nada espera a la tarea diaria: un artículo programado es uno publicado con su fecha
// por delante, y un aviso sale en la primera consulta después de su hora.
import { schoolDay, schoolMoment, schoolTime, plusDays } from './call-rules.js';

export const POST_AHEAD = 365; // hasta cuántos días por delante
export const NOTICE_AHEAD = 90;
export const SCHEDULED_MAX = 30; // avisos esperando a la vez
export const DEFAULT_TIME = '08:00';

// Un problema con la fecha elegida. El mensaje es el del servidor (en español; server-messages.js lo traduce).
export class ScheduleProblem extends Error {
    constructor(message, field) { super(message); this.field = field; }
}

// Día («2026-12-28») y hora («08:00») de Costa Rica → el momento en UTC.
export function scheduleMoment(day, time, { ahead, now = Date.now(), fields = ['publish_on', 'publish_time'] }) {
    const [onField, timeField] = fields;
    const date = String(day ?? '').trim();
    const hour = String(time ?? '').trim() || DEFAULT_TIME;
    const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`);
    if (!real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) throw new ScheduleProblem('Elige el día en que sale.', onField);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) throw new ScheduleProblem('Escribe la hora como 18:30.', timeField);
    const moment = schoolMoment(date, hour);
    if (Date.parse(moment) <= now) throw new ScheduleProblem('Esa hora ya pasó en Costa Rica. Elige una que todavía no llegue.', date < schoolDay(now) ? onField : timeField);
    if (date > plusDays(schoolDay(now), ahead)) throw new ScheduleProblem(`Elige una fecha dentro de los próximos ${ahead} días.`, onField);
    return moment;
}

// El momento guardado → { day, time } de Costa Rica, para volver a llenar el formulario.
export const schoolParts = (iso) => ({ day: schoolDay(iso), time: schoolTime(iso) });

// ---------- Avisos a una parte del curso ----------

// Cómo va cada estudiante (la misma cuenta de «Estudiantes»). Con `days`, hace cuánto completó su última clase.
export const SEGMENTS = ['not_started', 'active', 'stalled', 'finished'];
export const usesDays = (segment) => segment === 'active' || segment === 'stalled';
export const IDLE_DAYS = [7, 14, 30];
// Recordarle a alguien que empiece o que siga: como mucho uno por persona y curso en estos días.
export const isReminder = (segment) => segment === 'not_started' || segment === 'stalled';
export const REMIND_DAYS = 7;

// ---------- Artículos ----------

export const isWaiting = (post, now = Date.now()) => post?.status === 'published' && Boolean(post.published_at) && Date.parse(post.published_at) > now;
export const isLive = (post, now = Date.now()) => post?.status === 'published' && !isWaiting(post, now);
// Estado como se elige en el formulario: draft, scheduled o published.
export const postState = (post, now = Date.now()) => (isWaiting(post, now) ? 'scheduled' : post?.status ?? 'draft');

// Fecha de publicación al guardar. `state`: el que se eligió; `moment`: cuándo sale, si se programó. Un artículo que ya salió conserva
// su fecha; uno que esperaba y se publica ahora, toma la de ahora; si vuelve a borrador, la pierde.
export function publishedAt(before, state, moment, now = Date.now()) {
    if (state === 'scheduled') {
        if (isLive(before, now)) throw new ScheduleProblem('Este artículo ya está publicado. Para programarlo, pásalo antes a borrador.', 'status');
        return moment;
    }
    const kept = before?.published_at && Date.parse(before.published_at) <= now ? before.published_at : null;
    return kept ?? (state === 'published' ? new Date(now).toISOString() : null);
}
