// Reglas de las llamadas con el equipo: el horario, las horas libres y en qué queda una llamada con cada cambio. Son cuentas sin
// base de datos ni pantalla: las usan el servidor (server/src/services/CallService.js), la demostración (demo-calls.js) y las dos
// pantallas, para que digan siempre lo mismo.
//
// El equipo trabaja en hora de Costa Rica (UTC−6 todo el año) y su horario se guarda así («09:00»). Cada llamada se guarda en UTC
// y cada quien la ve en su hora: por eso un cambio de horario de verano en otro país no mueve ninguna.

import { SCHOOL_ZONE, plusDays, schoolDay, schoolMoment, schoolTime } from './school-time.js';

export { SCHOOL_ZONE, plusDays, schoolDay, schoolMoment, schoolTime } from './school-time.js';

export const DURATIONS = [15, 20, 30, 45, 60];
export const CHANNELS = ['video', 'phone'];
export const OPTIONS_MAX = 3;
export const LIMITS = { note: 500, message: 500, link: 500, ranges: 4, closed: 60, ahead: 60, notice: 168, capacity: 10, suggestDays: 90 };
export const TOPICS = {
    course: ['Mi curso o una clase', 'My course or a lesson'], payments: ['Pagos y facturas', 'Payments and invoices'], certificate: ['Mi certificado', 'My certificate'],
    account: ['Mi cuenta', 'My account'], other: ['Otra cosa', 'Something else']
};
export const CHANNEL_NAMES = { video: ['Videollamada', 'Video call'], phone: ['Llamada por teléfono', 'Phone call'] };

// Lo que puede fallar: [español, inglés, campo, estado HTTP (400 si no dice)].
export const PROBLEMS = {
    taken: ['Esa hora se acaba de ocupar. Elige otra.', 'That time was just taken. Choose another one.', 'start', 409],
    past: ['Esa hora ya pasó. Elige otra.', 'That time has already passed. Choose another one.', 'start'],
    start: ['Elige una fecha y una hora.', 'Choose a date and a time.', 'start'],
    far: ['Elige una fecha dentro de los próximos 90 días.', 'Choose a date within the next 90 days.', 'start'],
    options: ['Escribe entre una y tres fechas, sin repetir ninguna.', 'Enter one to three dates, all different.', 'options'],
    topic: ['Elige de qué quieres hablar.', 'Choose what you want to talk about.', 'topic'],
    channel: ['El equipo no atiende de esa forma. Elige otra.', 'The team doesn’t offer that kind of call. Choose another one.', 'channel'],
    phone: ['Escribe el teléfono con su código de país, por ejemplo +506 8888 8888.', 'Enter the phone number with its country code, for example +1 305 555 0100.', 'phone'],
    note: ['La nota admite hasta 500 letras.', 'The note can have up to 500 characters.', 'note'],
    message: ['El mensaje admite hasta 500 letras.', 'The message can have up to 500 characters.', 'message'],
    reason: ['Escribe por qué, para que la persona lo sepa.', 'Write the reason, so the person knows.', 'reason'],
    link: ['El enlace debe empezar con https:// y estar completo.', 'The link must start with https:// and be complete.', 'link'],
    active: ['Ya tienes una llamada pendiente. Cámbiala o cancélala antes de pedir otra.', 'You already have a call pending. Change it or cancel it before requesting another.', null, 409],
    closed: ['Esta llamada ya terminó o se canceló.', 'This call is already over or was canceled.', null, 409],
    option: ['Esa fecha ya no está entre las propuestas. Vuelve a cargar la página.', 'That date is no longer one of the options. Reload the page.', 'start', 409],
    early: ['Todavía no es la hora de esta llamada.', 'It isn’t time for this call yet.', null, 409],
    unconfirmed: ['Confirma la llamada antes de marcarla.', 'Confirm the call before marking it.', null, 409],
    ranges: ['Revisa las horas: cada rango debe terminar después de empezar, y no se pueden cruzar.', 'Check the hours: each range must end after it starts, and they can’t overlap.', 'week'],
    ranges_many: ['Cada día admite hasta 4 rangos.', 'Each day can have up to 4 ranges.', 'week'],
    ranges_short: ['Hay un rango más corto que una llamada. Alárgalo o baja la duración.', 'One range is shorter than a call. Make it longer or shorten the calls.', 'week'],
    empty_week: ['Agrega las horas de al menos un día para publicar el horario.', 'Add hours for at least one day before publishing the schedule.', 'week'],
    no_channel: ['Elige al menos una forma de atender: videollamada o teléfono.', 'Choose at least one kind of call: video or phone.', 'channels'],
    notice_long: ['La anticipación es más larga que los días que se muestran: nadie podría elegir una hora.', 'The minimum notice is longer than the days shown, so nobody could choose a time.', 'notice'],
    closed_day: ['Revisa los días sin atención: hay una fecha que no existe.', 'Check the days off: one of the dates doesn’t exist.', 'closed'],
    closed_many: ['Hasta 60 días sin atención. Quita los que ya pasaron.', 'Up to 60 days off. Remove the ones that have passed.', 'closed'],
    hours: ['Los datos del horario no son válidos. Vuelve a cargar la página.', 'The schedule isn’t valid. Reload the page.', null]
};
export class CallProblem extends Error {
    constructor(code) { super(PROBLEMS[code][0]); this.code = code; }
}
const stop = (code) => { throw new CallProblem(code); };

// ---------- Días y horas ----------

const MINUTE = 60_000;
const DAY = 864e5;
const ms = (value) => (typeof value === 'number' ? value : Date.parse(value));
export const iso = (value) => new Date(value).toISOString();
const realDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && iso(`${value}T00:00:00Z`).slice(0, 10) === value;
export const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7; // 1 es lunes y 7, domingo
const inMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const asTime = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

export function isZone(zone) {
    try { return typeof zone === 'string' && zone.length <= 60 && Boolean(new Intl.DateTimeFormat('en', { timeZone: zone })); } catch { return false; }
}
const formats = new Map();
function format(options) {
    const key = JSON.stringify(options);
    if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat('en-CA', options));
    return formats.get(key);
}
// Día y hora que marca el reloj en esa zona.
export const dayIn = (value, timeZone) => format({ timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
export const hourIn = (value, timeZone) => Number(format({ timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(value)));

// «New York (GMT-5)»: la ciudad del dispositivo y la diferencia que tiene ese día.
export const zoneCity = (zone) => String(zone).split('/').at(-1).replaceAll('_', ' ');
const offsetOf = (value, zone) => new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date(value)).find((part) => part.type === 'timeZoneName')?.value;
export const zoneName = (value, zone) => { const offset = offsetOf(value, zone); return `${zoneCity(zone)}${offset ? ` (${offset})` : ''}`; };
// «Tuesday, January 5, 9:00 AM». `language`: es o en.
export const callMoment = (value, zone, language) => new Intl.DateTimeFormat(language === 'es' ? 'es-CR' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date(value));
export const callText = (value, zone, language) => `${callMoment(value, zone, language)} (${language === 'es' ? `hora de ${zoneCity(zone)}` : `${zoneCity(zone)} time`}, ${offsetOf(value, zone)})`;

// ---------- Horario del equipo ----------

// Nada publicado: nadie ve horas inventadas.
export const NO_HOURS = { open: false, week: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] }, duration: 30, notice: 24, ahead: 21, closed: [], capacity: 1, channels: ['video'], link: '', confirm: 'manual' };

export function cleanLink(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    let url = null;
    try { url = new URL(text); } catch { /* no es una dirección */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || text.length > LIMITS.link || /[\s<>"'`]/.test(text)) stop('link');
    return url.href;
}
const whole = (value, min, max) => { const number = Number(value); return Number.isInteger(number) && number >= min && number <= max ? number : stop('hours'); };

export function cleanHours(body) {
    if (typeof body?.open !== 'boolean' || typeof body.week !== 'object' || !body.week || !Array.isArray(body.closed) || !Array.isArray(body.channels)) stop('hours');
    const duration = DURATIONS.includes(Number(body.duration)) ? Number(body.duration) : stop('hours');
    const week = {};
    for (let day = 1; day <= 7; day += 1) {
        const ranges = body.week[day] ?? [];
        if (!Array.isArray(ranges)) stop('hours');
        if (ranges.length > LIMITS.ranges) stop('ranges_many');
        week[day] = ranges.map((range) => (Array.isArray(range) && range.length === 2 && range.every((time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ? [...range] : stop('ranges'))).sort((a, b) => a[0].localeCompare(b[0]));
        week[day].forEach(([from, to], index) => {
            if (to <= from || (index && from < week[day][index - 1][1])) stop('ranges');
            if (inMinutes(to) - inMinutes(from) < duration) stop('ranges_short');
        });
    }
    const closed = [...new Set(body.closed)].sort();
    if (!closed.every(realDay)) stop('closed_day');
    if (closed.length > LIMITS.closed) stop('closed_many');
    const channels = CHANNELS.filter((channel) => body.channels.includes(channel));
    const hours = { open: body.open, week, duration, notice: whole(body.notice, 0, LIMITS.notice), ahead: whole(body.ahead, 1, LIMITS.ahead), closed, capacity: whole(body.capacity, 1, LIMITS.capacity), channels, link: cleanLink(body.link), confirm: body.confirm === 'auto' ? 'auto' : 'manual' };
    if (!channels.length) stop('no_channel');
    if (hours.notice >= (hours.ahead + 1) * 24) stop('notice_long');
    if (hours.open && !Object.values(week).some((ranges) => ranges.length)) stop('empty_week');
    return hours;
}

const crossing = (busy, from, to) => busy.filter((call) => ms(call.starts_at) < to && ms(call.ends_at) > from).length;

// Horas que se pueden elegir ahora, en UTC y en orden. `busy`: las llamadas que ya ocupan una hora ({ starts_at, ends_at }).
export function slotsOf(hours, { now = Date.now(), busy = [] } = {}) {
    if (!hours.open) return [];
    const from = ms(now) + hours.notice * 60 * MINUTE;
    const today = schoolDay(now);
    const slots = [];
    for (let ahead = 0; ahead <= hours.ahead; ahead += 1) {
        const day = plusDays(today, ahead);
        if (hours.closed.includes(day)) continue;
        for (const [start, end] of hours.week[weekday(day)]) {
            for (let at = inMinutes(start); at + hours.duration <= inMinutes(end); at += hours.duration) {
                const begins = ms(schoolMoment(day, asTime(at)));
                if (begins <= ms(now) || begins < from || crossing(busy, begins, begins + hours.duration * MINUTE) >= hours.capacity) continue;
                slots.push(iso(begins));
            }
        }
    }
    return slots;
}
// ¿Esa llamada cabe en el horario? Sirve para avisar cuáles quedan fuera al cambiarlo.
export function insideHours(hours, call) {
    const [day, from, to] = [schoolDay(call.starts_at), schoolTime(call.starts_at), schoolTime(call.ends_at)];
    return hours.open && !hours.closed.includes(day) && schoolDay(call.ends_at) === day && hours.week[weekday(day)].some(([start, end]) => start <= from && to <= end);
}

// Las tres que se ofrecen primero: de tres días distintos si los hay, a distintas horas y, si se puede, de día para quien elige.
export function firstChoices(slots, zone, total = OPTIONS_MAX) {
    const days = new Map();
    for (const slot of slots) { const day = dayIn(slot, zone); if (!days.has(day)) days.set(day, []); days.get(day).push(slot); }
    const awake = (list) => { const good = list.filter((slot) => { const hour = hourIn(slot, zone); return hour >= 8 && hour < 21; }); return good.length ? good : list; };
    const chosen = [...days.values()].slice(0, total).map((list, index) => { const good = awake(list); return good[Math.floor((good.length - 1) * index / Math.max(1, total - 1))]; });
    for (const slot of awake(slots)) if (chosen.length < total && !chosen.includes(slot)) chosen.push(slot);
    return chosen.sort();
}

// ---------- Datos que llegan ----------

const letters = (value, max, code) => {
    const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    return text.length > max ? stop(code) : text;
};
const moment = (value) => { const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && /(Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN; return Number.isNaN(time) ? stop('start') : iso(Math.floor(time / MINUTE) * MINUTE); };
export function cleanStart(value, now) {
    const start = moment(value);
    if (ms(start) <= ms(now)) stop('past');
    if (ms(start) > ms(now) + LIMITS.suggestDays * DAY) stop('far');
    return start;
}
export function cleanOptions(value, now) {
    if (!Array.isArray(value) || !value.length || value.length > OPTIONS_MAX) stop('options');
    const options = value.map((item) => cleanStart(item, now)).sort();
    return new Set(options).size === options.length ? options : stop('options');
}
export const cleanMessage = (value) => letters(value, LIMITS.message, 'message');
export const cleanReason = (value) => letters(value, LIMITS.message, 'message') || stop('reason');
function cleanPhone(value) {
    const text = String(value ?? '').trim();
    const digits = text.replace(/\D/g, '').length;
    return /^\+?[\d\s().-]{7,25}$/.test(text) && digits >= 7 && digits <= 15 ? text : stop('phone');
}

// Lo que pide quien estudia: una hora libre (`start`) o hasta tres fechas que propone (`options`).
export function cleanRequest(body, hours, now) {
    const options = body.start ? [] : cleanOptions(body.options, now);
    const start = body.start ? cleanStart(body.start, now) : null;
    const channel = body.channel ?? hours.channels[0];
    if (typeof body.topic !== 'string' || !Object.hasOwn(TOPICS, body.topic)) stop('topic');
    if (!hours.channels.includes(channel)) stop('channel');
    return { start, options, topic: body.topic, channel, phone: channel === 'phone' ? cleanPhone(body.phone) : null, note: letters(body.note, LIMITS.note, 'note'), timezone: isZone(body.timezone) ? body.timezone : null };
}

// ---------- En qué queda una llamada ----------
// Cada función devuelve solo las columnas que cambian. Las filas tienen la forma de la tabla `calls`, con `options` ya leída.

const endOf = (start, duration) => iso(ms(start) + duration * MINUTE);
const lastOf = (starts, duration) => endOf([...starts].sort().at(-1), duration);
export const isLive = (row, now = Date.now()) => Boolean(row?.active) && ms(row.expires_at) > ms(now);
// Una hora ocupada: lo confirmado y lo que espera confirmación.
export const holdsTime = (row) => Boolean(row.active) && ['requested', 'confirmed'].includes(row.status) && Boolean(row.starts_at);

const at = (start, duration) => ({ starts_at: start, ends_at: endOf(start, duration), duration, options: [], expires_at: endOf(start, duration) });
const between = (options, duration) => ({ starts_at: null, ends_at: null, duration, options, expires_at: lastOf(options, duration) });
const settled = (start, duration, link, now) => ({ ...at(start, duration), status: 'confirmed', link, confirmed_at: iso(ms(now)) });

export function requested(request, hours, now, row = null) {
    const auto = Boolean(request.start) && hours.confirm === 'auto';
    const link = request.channel === 'video' ? row?.link || hours.link : '';
    return {
        topic: request.topic, channel: request.channel, phone: request.phone, note: request.note, timezone: request.timezone ?? row?.timezone ?? null, message: '',
        previous_at: row?.status === 'confirmed' ? row.starts_at : row?.previous_at ?? null,
        ...(auto ? settled(request.start, hours.duration, link, now) : { status: 'requested', link: '', confirmed_at: null, ...(request.start ? at(request.start, hours.duration) : between(request.options, hours.duration)) })
    };
}
// Quien estudia elige una de las fechas que propuso el equipo.
export function accepted(row, start, now) {
    if (row.status !== 'proposed') stop('closed');
    if (!row.options.includes(start)) stop('option');
    if (ms(start) <= ms(now)) stop('past');
    // El mensaje era sobre las fechas propuestas («¿te sirve alguna?»): con una elegida ya no se repite en el aviso ni en la tarjeta.
    return { ...settled(start, row.duration, row.link, now), message: '' };
}
// El equipo confirma: la hora pedida, una de las propuestas u otra. También cambia el enlace o la hora de una ya confirmada.
export function confirmed(row, { start = null, link, message = '' }, now) {
    const chosen = start ? cleanStart(start, now) : row.starts_at ?? (row.options.length === 1 ? row.options[0] : stop('start'));
    if (ms(chosen) <= ms(now) && chosen !== row.starts_at) stop('past');
    const moved = row.starts_at && row.starts_at !== chosen;
    return { ...settled(chosen, row.duration, link === undefined ? row.link : cleanLink(link), row.confirmed_at && !moved ? row.confirmed_at : now), message: cleanMessage(message), previous_at: moved ? row.starts_at : row.previous_at };
}
export function proposed(row, { options, message, link }, now) {
    return { ...between(cleanOptions(options, now), row.duration), status: 'proposed', message: cleanMessage(message), link: link === undefined ? row.link : cleanLink(link), confirmed_at: null, previous_at: row.starts_at ?? row.previous_at ?? null };
}
export const cancelled = (by, reason, now) => ({ status: 'cancelled', active: 0, cancelled_by: by, reason, closed_at: iso(ms(now)) });
// `happened`: se hizo o no se hizo. Solo cuando ya empezó.
export function finished(row, happened, now) {
    if (row.status !== 'confirmed') stop('unconfirmed');
    if (ms(row.starts_at) > ms(now)) stop('early');
    return { status: happened ? 'done' : 'missed', active: 0, closed_at: iso(ms(now)) };
}

// ---------- Lo que ve cada lado ----------

// Quien estudia no recibe quién del equipo atiende ni el enlace antes de que se confirme. `isFree(start)`: si una propuesta sigue libre.
export const studentView = (row, isFree = () => true) => ({
    id: row.id, status: row.status, start: row.starts_at, end: row.ends_at, duration: row.duration, options: row.options.map((start) => ({ start, free: row.status !== 'proposed' || isFree(start, row) })),
    topic: row.topic, channel: row.channel, phone: row.phone, note: row.note, link: ['confirmed', 'done'].includes(row.status) ? row.link : '', message: row.message, reason: row.reason, cancelledBy: row.cancelled_by,
    previous: row.previous_at, updatedAt: row.updated_at
});
// `row.name`, `row.assignee`, `row.chat_id` y `row.author` salen de otras tablas. El teléfono, solo si la llamada es por teléfono.
export const teamView = (row, now = Date.now()) => ({
    id: row.id, status: row.status, live: isLive(row, now), name: row.name, chat: row.chat_id ?? null, start: row.starts_at, end: row.ends_at, duration: row.duration, options: row.options, topic: row.topic, channel: row.channel, phone: row.phone,
    note: row.note, timezone: row.timezone, link: row.link, message: row.message, assignedTo: row.assigned_to ? { id: row.assigned_to, name: row.assignee ?? null } : null, author: row.author ?? null, cancelledBy: row.cancelled_by, reason: row.reason,
    previous: row.previous_at, createdAt: row.created_at, updatedAt: row.updated_at
});

// ---------- Avisos de la campana ----------

const then = (text) => (text ? ` ${text}` : '');
// `zone`: la de la persona; si no se sabe, la del equipo, y siempre se escribe cuál es.
export function callNotice(kind, row, now = Date.now()) {
    const zone = row.timezone ?? SCHOOL_ZONE;
    const when = (language, value = row.starts_at) => callText(value, zone, language);
    const base = { kind: `call_${kind}`, link: './campus.html#chat/llamada' };
    if (kind === 'confirmed') return { ...base, title_es: 'Tu llamada con el equipo está confirmada', title_en: 'Your call with the team is confirmed', body_es: `${when('es')}.${then(row.message)}`, body_en: `${when('en')}.${then(row.message)}` };
    if (kind === 'changed') return { ...base, title_es: 'Cambió tu llamada con el equipo', title_en: 'Your call with the team changed', body_es: `Ahora es: ${when('es')}. Revisa los datos en el campus.${then(row.message)}`, body_en: `It’s now ${when('en')}. Check the details in the campus.${then(row.message)}` };
    if (kind === 'proposed') return { ...base, title_es: 'El equipo te propone fechas para una llamada', title_en: 'The team suggested times for a call', body_es: `${row.options.length === 1 ? 'Confirma si te sirve.' : 'Elige la que te sirva.'}${then(row.message)}`, body_en: `${row.options.length === 1 ? 'Confirm if it works for you.' : 'Choose the one that works for you.'}${then(row.message)}` };
    if (kind === 'cancelled') return { ...base, title_es: 'El equipo canceló tu llamada', title_en: 'The team canceled your call', body_es: `${row.starts_at ? `Era: ${when('es')}. ` : ''}${row.reason}`, body_en: `${row.starts_at ? `It was ${when('en')}. ` : ''}${row.reason}` };
    // La tarea diaria corre a la medianoche de Costa Rica: para quien vive lejos, la llamada puede caer mañana.
    const same = dayIn(now, zone) === dayIn(row.starts_at, zone);
    return { ...base, title_es: same ? 'Tu llamada con el equipo es hoy' : 'Tu llamada con el equipo es mañana', title_en: same ? 'Your call with the team is today' : 'Your call with the team is tomorrow', body_es: `${when('es')}.`, body_en: `${when('en')}.` };
}
