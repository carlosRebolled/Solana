// Vista de «Llamadas»: lo que falta confirmar, lo que viene, lo que pasó y el horario en que el equipo atiende.
import { esc } from '../core/format.js';
import { check, field, formFoot, head, pager, rowMenu, select, emptyArt } from '../core/html.js';
import { chip, listUrl } from '../core/filters.js';
import { icon } from '../core/icons.js';
import { locale, tr } from '../core/language.js';
import { CHANNEL_NAMES, DURATIONS, LIMITS, OPTIONS_MAX, SCHOOL_ZONE, TOPICS, dayIn, schoolDay, schoolTime, zoneCity } from '../../js/call-rules.js';

// Pestañas: [dirección, vista en el servidor, nombre].
export const VIEWS = [['', 'requests', tr('Por confirmar', 'Requests')], ['proximas', 'upcoming', tr('Próximas', 'Upcoming')], ['pasadas', 'past', tr('Pasadas', 'Past')], ['horario', 'hours', tr('Horario', 'Hours')]];
export const viewOf = (slug) => VIEWS.find(([key]) => key === slug) ?? VIEWS[0];

const said = (names) => tr(...names);
const show = (value, zone, options) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: zone }).format(new Date(value));
const CLOCK = { hour: 'numeric', minute: '2-digit' };
const clock = (value, zone = SCHOOL_ZONE) => show(value, zone, CLOCK);
const FULL = { weekday: 'long', day: 'numeric', month: 'long', ...CLOCK };
export const fullTime = (value, zone = SCHOOL_ZONE) => { const text = show(value, zone, FULL); return text.charAt(0).toUpperCase() + text.slice(1); };
// La hora de la persona, si su reloj marca otra. Dice el día cuando allá ya es otro.
export function theirTime(value, zone) {
    if (!zone || clock(value, zone) === clock(value)) return '';
    const other = dayIn(value, zone) !== dayIn(value, SCHOOL_ZONE);
    return `${other ? `${show(value, zone, { weekday: 'short' })}, ` : ''}${clock(value, zone)} ${tr('en', 'in')} ${zoneCity(zone)}`;
}

// ---------- Una llamada ----------

const STATES = {
    requested: ['warn', tr('Por confirmar', 'To confirm')], proposed: ['info', tr('Esperando su respuesta', 'Waiting for their answer')], confirmed: ['ok', tr('Confirmada', 'Confirmed')], done: ['', tr('Hecha', 'Done')],
    missed: ['', tr('No se hizo', 'Didn’t happen')], cancelled: ['bad', tr('Cancelada', 'Canceled')], late: ['warn', tr('Falta marcarla', 'Needs marking')], expired: ['', tr('Pasó sin respuesta', 'Expired without an answer')]
};
export const stateOf = (call) => (call.live || ['done', 'missed', 'cancelled'].includes(call.status) ? call.status : call.status === 'confirmed' ? 'late' : 'expired');
const badge = (call) => { const [tone, text] = STATES[stateOf(call)]; return `<span class="adm-badge ${tone}">${text}</span>`; };

const tile = (value) => (value ? `<time class="call-day" datetime="${esc(value)}"><span>${esc(show(value, SCHOOL_ZONE, { weekday: 'short' }).replace('.', ''))}</span><strong>${esc(show(value, SCHOOL_ZONE, { day: 'numeric' }))}</strong><span>${esc(show(value, SCHOOL_ZONE, { month: 'short' }).replace('.', ''))}</span></time>`
    : `<span class="call-day is-open" aria-hidden="true">${icon('llamadas')}</span>`);
const times = (call) => {
    const line = (value) => { const theirs = theirTime(value, call.timezone); return theirs ? ` <span class="adm-muted">(${esc(theirs)})</span>` : ''; };
    if (call.start) return `<p class="call-when"><strong>${esc(fullTime(call.start))}</strong>${line(call.start)}</p>`;
    return `<p class="call-when">${call.status === 'proposed' ? tr('Fechas que le propusimos:', 'Times we suggested:') : tr('Fechas que propone:', 'Times they suggest:')}</p><ul class="call-options">${call.options.map((value) => `<li><strong>${esc(fullTime(value))}</strong>${line(value)}</li>`).join('')}</ul>`;
};
const fact = (name, html) => `<div><dt>${name}</dt><dd>${html}</dd></div>`;

// Lo que se puede hacer: lo principal a la vista y lo demás en el menú «⋯».
function actions(call) {
    const button = (action, text, tone = 'ghost') => `<button class="adm-btn sm ${tone}" type="button" data-call="${action}" data-id="${esc(call.id)}">${text}</button>`;
    const state = stateOf(call);
    const cancel = button('cancel', tr('Cancelar la llamada', 'Cancel the call'), 'danger');
    const chat = call.chat ? `<a class="adm-btn sm ghost" href="#/chat/${encodeURIComponent(call.chat)}">${tr('Abrir su chat', 'Open their chat')}</a>` : '';
    const more = (items) => rowMenu(call.id, call.name, items);
    if (state === 'requested') return button('confirm', tr('Confirmar', 'Confirm'), '') + button('propose', tr('Proponer otra fecha', 'Suggest other times')) + more(chat + cancel);
    if (state === 'proposed') return button('propose', tr('Cambiar las fechas', 'Change the times')) + more(chat + cancel);
    if (state === 'confirmed') return button('edit', tr('Cambiar', 'Edit')) + button('propose', tr('Proponer otra fecha', 'Suggest other times')) + more(chat + (Date.parse(call.start) <= Date.now() ? button('done', tr('Marcar como hecha', 'Mark as done')) : '') + cancel);
    if (state === 'late') return button('done', tr('Se hizo', 'It happened'), '') + button('missed', tr('No se hizo', 'It didn’t happen')) + (chat ? more(chat) : '');
    return chat;
}

export function callCard(call) {
    const name = call.userId ? `<a href="#/personas/${encodeURIComponent(call.userId)}">${esc(call.name)}</a>` : esc(call.name);
    const channel = `${esc(said(CHANNEL_NAMES[call.channel]))}${call.phone ? `: <a href="tel:${esc(call.phone.replace(/[^\d+]/g, ''))}">${esc(call.phone)}</a>` : ''}`;
    const link = call.link ? `<a href="${esc(call.link)}" target="_blank" rel="noopener noreferrer">${esc(call.link.replace(/^https:\/\//, ''))}</a>` : call.channel === 'video' && call.status === 'confirmed' && call.live ? `<span class="call-missing">${tr('Falta el enlace', 'No link yet')}</span>` : '';
    const buttons = actions(call);
    return `<li class="call" data-call-row="${esc(call.id)}">${tile(call.start)}<div class="call-body">
        <div class="call-head"><h2>${name}</h2>${badge(call)}</div>
        ${times(call)}
        ${call.previous && call.previous !== call.start && call.live ? `<p class="adm-muted adm-small">${tr('Antes era:', 'It was:')} ${esc(fullTime(call.previous))}</p>` : ''}
        <dl class="call-facts">${fact(tr('Tema', 'Topic'), esc(said(TOPICS[call.topic])))}${fact(tr('Cómo', 'How'), channel)}${link ? fact(tr('Enlace', 'Link'), link) : ''}${call.assignedTo ? fact(tr('Atiende', 'Handled by'), esc(call.assignedTo.name ?? tr('Alguien del equipo', 'Someone on the team'))) : ''}</dl>
        ${call.note ? `<blockquote class="call-note">${esc(call.note)}</blockquote>` : ''}
        ${call.message && call.live ? `<p class="call-said"><span>${tr('Le escribimos:', 'We wrote:')}</span> ${esc(call.message)}</p>` : ''}
        ${call.status === 'cancelled' ? `<p class="call-said"><span>${call.cancelledBy === 'team' ? tr('La canceló el equipo:', 'Canceled by the team:') : tr('La canceló la persona.', 'Canceled by the person.')}</span> ${esc(call.reason)}</p>` : ''}
    </div>${buttons ? `<div class="call-actions">${buttons}</div>` : ''}</li>`;
}
export const callCards = (calls) => `<ul class="calls">${calls.map(callCard).join('')}</ul>`;

// ---------- Listas ----------

const NONE = {
    requests: [tr('No hay llamadas por confirmar', 'No calls to confirm'), tr('Cuando alguien pida una llamada desde su campus, sale aquí para que la confirmes o propongas otra fecha.', 'When someone requests a call from their campus, it shows up here so you can confirm it or suggest another time.')],
    upcoming: [tr('No hay llamadas próximas', 'No upcoming calls'), tr('Las confirmadas quedan aquí y en la agenda del equipo.', 'Confirmed calls stay here and in the team agenda.')],
    past: [tr('Todavía no hay llamadas pasadas', 'No past calls yet'), tr('Aquí quedan las que se hicieron, las canceladas y las que falta marcar.', 'Calls that happened, canceled ones and those that need marking stay here.')]
};
function nothing(view, open) {
    const closed = view === 'requests' && !open;
    const [title, text] = closed ? [tr('El horario no está publicado', 'Your hours aren’t published'), tr('Mientras tanto, los estudiantes solo pueden proponer una hora. Publica cuándo atiende el equipo para que elijan entre horas libres.', 'For now, students can only suggest a time. Publish when the team is available so they can choose from open times.')] : NONE[view];
    return `<div class="team-none">${emptyArt('llamadas')}<div><h2>${title}</h2><p class="adm-muted">${text}</p>${view === 'requests' ? `<a class="adm-btn${closed ? '' : ' ghost'}" href="#/llamadas?ver=horario">${closed ? tr('Publicar el horario', 'Publish your hours') : tr('Ver el horario', 'View hours')}</a>` : ''}</div></div>`;
}

export function callList(data, view, q = '') {
    const dropped = data.dropped?.length ? `<section class="call-dropped"><h2>${tr('Canceladas por la persona', 'Canceled by the person')}</h2><p class="adm-muted adm-small">${tr('Ya no hay que atenderlas. Esa hora quedó libre.', 'No one needs to take these. That time is free again.')}</p>${callCards(data.dropped)}</section>` : '';
    if (!data.calls.length) return (q ? `<div class="call-none"><p>${tr(`No hay llamadas de «${esc(q)}» aquí.`, `No calls from “${esc(q)}” here.`)}</p><a class="adm-btn ghost sm" href="${listUrl('llamadas', { ver: VIEWS.find(([, name]) => name === view)[0] })}">${tr('Ver todas', 'View all')}</a></div>` : nothing(view, data.open)) + dropped;
    if (view !== 'requests') return callCards(data.calls) + dropped;
    // Lo que espera al equipo va primero; lo que espera a la persona, aparte.
    const [ours, theirs] = [data.calls.filter((call) => call.status === 'requested'), data.calls.filter((call) => call.status === 'proposed')];
    return `${ours.length ? callCards(ours) : ''}${theirs.length ? `<section class="call-waiting"><h2>${tr('Esperando su respuesta', 'Waiting for their answer')} <span class="adm-count-soft">${theirs.length}</span></h2>${callCards(theirs)}</section>` : ''}`;
}

const tabs = (current, counts) => `<nav class="adm-chips" aria-label="${tr('Partes de las llamadas', 'Call sections')}">${VIEWS.map(([key, view, text]) => chip({ href: listUrl('llamadas', { ver: key }), text, count: view === 'hours' ? undefined : counts[view], on: key === current })).join('')}</nav>`;
const title = () => head(tr('Llamadas', 'Calls'), tr('Las llamadas que piden los estudiantes desde su campus. Tú ves la hora de Costa Rica; cada persona ve la suya.', 'Calls students request from their campus. You see Costa Rica time; each person sees their own.'));
const search = (slug, q) => `<form class="call-search" role="search">${slug ? `<input type="hidden" name="ver" value="${esc(slug)}">` : ''}<label class="adm-field"><span class="sr-only">${tr('Buscar por nombre', 'Search by name')}</span><input type="search" name="q" value="${esc(q)}" maxlength="120" placeholder="${tr('Buscar por nombre', 'Search by name')}"></label><button class="adm-btn ghost" type="submit">${tr('Buscar', 'Search')}</button></form>`;

export function callsPage({ data, slug, q = '' }) {
    const [key, view] = viewOf(slug);
    // Con pocas llamadas no hace falta buscar.
    const many = q || data.counts[view] > 5;
    return `${title()}<div class="call-bar">${tabs(key, data.counts)}${many ? search(key, q) : ''}</div><div class="adm-card" id="call-list">${callList(data, view, q)}${pager(data, listUrl('llamadas', { ver: key, q }))}</div>`;
}
export const callPage = (call) => `${head(tr('Llamada', 'Call'), '', '', `<a href="#/llamadas">← ${tr('Llamadas', 'Calls')}</a>`)}<div class="adm-card" id="call-list">${callCards([call])}</div>`;

// ---------- Ventanas ----------

const assign = (team, value) => select('assigned_to', tr('Quién atiende', 'Who takes it'), [['', tr('Sin asignar', 'Not assigned')], ...team.map((person) => [person.id, person.name])], value ?? '');
const linkField = (value) => field('link', tr('Enlace para entrar', 'Link to join'), value, { type: 'url', wide: true, attrs: `placeholder="https://" maxlength="${LIMITS.link}"`, help: tr('La persona lo ve en su campus cuando la llamada está confirmada.', 'The person sees it in their campus once the call is confirmed.') });
const messageField = (label) => field('message', label, '', { type: 'textarea', wide: true, attrs: `maxlength="${LIMITS.message}" rows="3"` });
const zoneNote = `<p class="call-zone">${tr('Escribe las fechas en hora de Costa Rica. La persona las verá en la suya.', 'Enter times in Costa Rica time. The person will see them in theirs.')}</p>`;
const dateRow = (index, value, label, required) => `<div class="call-date" role="group" aria-label="${esc(label)}"><span class="call-date-name">${esc(label)}</span>
    <label class="adm-field"><span class="sr-only">${tr('Día', 'Day')}</span><input type="date" name="day${index}" value="${value ? schoolDay(value) : ''}" min="${schoolDay(Date.now())}"${required ? ' required' : ''}></label>
    <label class="adm-field"><span class="sr-only">${tr('Hora', 'Time')}</span><input type="time" name="time${index}" value="${value ? schoolTime(value) : ''}" step="300"${required ? ' required' : ''}></label></div>`;

export function confirmForm(call, { team, me, link = '' }) {
    const choose = call.status === 'requested' && call.options.length > 1;
    const edit = call.status === 'confirmed';
    const when = choose ? `<fieldset class="call-choose"><legend>${tr('Elige una de sus fechas (hora de Costa Rica)', 'Choose one of their times (Costa Rica time)')}</legend>${call.options.map((value, index) => `<label class="team-reason"><input type="radio" name="start" value="${esc(value)}"${index ? '' : ' checked'}><span>${esc(fullTime(value))}${theirTime(value, call.timezone) ? `<small>${esc(theirTime(value, call.timezone))}</small>` : ''}</span></label>`).join('')}</fieldset>`
        : edit ? `${dateRow(0, call.start, tr('Fecha', 'Date'), true)}${zoneNote}` : `<p class="team-about"><strong>${esc(fullTime(call.start ?? call.options[0]))}</strong>, ${tr('hora de Costa Rica', 'Costa Rica time')}${theirTime(call.start ?? call.options[0], call.timezone) ? ` (${esc(theirTime(call.start ?? call.options[0], call.timezone))})` : ''}</p>`;
    return `<form novalidate><h2>${edit ? tr(`Cambiar la llamada con ${esc(call.name)}`, `Edit the call with ${esc(call.name)}`) : tr(`Confirmar la llamada con ${esc(call.name)}`, `Confirm the call with ${esc(call.name)}`)}</h2>${when}
        <div class="adm-form">${call.channel === 'video' ? linkField(call.link || link) : ''}${assign(team, call.assignedTo?.id ?? me)}${messageField(tr('Mensaje para la persona (opcional)', 'Message for the person (optional)'))}</div>${formFoot(edit ? tr('Guardar', 'Save') : tr('Confirmar llamada', 'Confirm call'))}</form>`;
}

// `call`: la que se cambia; sin ella, una nueva desde el chat con `name`. `dates`: horas libres para empezar.
export function proposeForm({ call = null, name, dates = [], team, me, channels = ['video'], link = '' }) {
    const labels = [tr('Primera opción', 'First option'), tr('Segunda (opcional)', 'Second (optional)'), tr('Tercera (opcional)', 'Third (optional)')];
    return `<form novalidate><h2>${call ? tr(`Proponer otra fecha a ${esc(name)}`, `Suggest other times to ${esc(name)}`) : tr(`Proponer una llamada a ${esc(name)}`, `Suggest a call to ${esc(name)}`)}</h2>
        <p class="team-about">${tr('La persona elige una en su campus y la llamada queda confirmada.', 'The person chooses one in their campus and the call is confirmed.')}${call?.start ? ` ${tr('La hora de ahora queda libre.', 'The current time is released.')}` : ''}</p>
        <div class="call-dates">${Array.from({ length: OPTIONS_MAX }, (_, index) => dateRow(index, dates[index], labels[index], !index)).join('')}</div>${zoneNote}
        <div class="adm-form">${call ? '' : select('topic', tr('Tema', 'Topic'), Object.entries(TOPICS).map(([key, names]) => [key, said(names)]), 'course') + select('channel', tr('Cómo', 'How'), Object.entries(CHANNEL_NAMES).map(([key, names]) => [key, said(names)]), channels[0])}
            ${(call?.channel ?? 'video') === 'video' ? linkField(call?.link || link) : ''}${assign(team, call?.assignedTo?.id ?? me)}${messageField(tr('Mensaje para la persona (opcional)', 'Message for the person (optional)'))}</div>${formFoot(tr('Enviar las fechas', 'Send the times'))}</form>`;
}

export const cancelForm = (call) => `<form novalidate><h2>${tr(`Cancelar la llamada con ${esc(call.name)}`, `Cancel the call with ${esc(call.name)}`)}</h2><p class="team-about">${tr('Le llega un aviso con lo que escribas, y puede pedir otra.', 'They get a notice with what you write, and can request another one.')}</p>
    ${field('reason', tr('Por qué se cancela', 'Why it’s canceled'), '', { type: 'textarea', wide: true, required: true, attrs: `maxlength="${LIMITS.message}" rows="3"` })}
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Volver', 'Go back')}</button><button class="adm-btn danger" type="submit">${tr('Cancelar la llamada', 'Cancel the call')}</button></div></form>`;

// ---------- Horario ----------

const WEEKDAYS = () => Array.from({ length: 7 }, (_, index) => { const name = new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, index + 1)); return name.charAt(0).toUpperCase() + name.slice(1); });
const PLUS = '<svg class="adm-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const CROSS = '<svg class="adm-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

export const rangeRow = (day, index, [from = '09:00', to = '12:00'] = []) => `<span class="call-range" data-range><input type="time" name="from-${day}-${index}" value="${esc(from)}" step="300" required aria-label="${tr('Desde', 'From')}"><span aria-hidden="true">–</span><input type="time" name="to-${day}-${index}" value="${esc(to)}" step="300" required aria-label="${tr('Hasta', 'Until')}"><button class="call-x" type="button" data-range-remove aria-label="${tr('Quitar estas horas', 'Remove these hours')}">${CROSS}</button></span>`;
export const dayOffChip = (date) => `<span class="call-off" data-off="${esc(date)}"><input type="hidden" name="off-${esc(date)}" value="${esc(date)}">${esc(new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)))}<button class="call-x" type="button" data-off-remove aria-label="${tr('Quitar', 'Remove')} ${esc(date)}">${CROSS}</button></span>`;

const several = (values, value) => (values.includes(value) ? values : [...values, value].sort((a, b) => a - b));
const hoursText = (total) => (total === 0 ? tr('Sin anticipación', 'No notice') : total < 24 || total % 24 ? tr(`${total} ${total === 1 ? 'hora' : 'horas'}`, `${total} ${total === 1 ? 'hour' : 'hours'}`) : tr(`${total / 24} ${total === 24 ? 'día' : 'días'}`, `${total / 24} ${total === 24 ? 'day' : 'days'}`));

// Lo que van a ver los estudiantes con lo que hay en el formulario ahora. `problem`: qué falta corregir; `blank`: ningún día tiene horas.
export function hoursPreview({ open, slots = [], problem = '', blank = false }) {
    if (blank) return `<p class="adm-muted">${tr('Agrega las horas de un día y aquí saldrán las que van a poder elegir.', 'Add hours to a day and the times students can choose will show up here.')}</p>`;
    if (problem) return `<p class="call-preview-problem">${esc(problem)}</p>`;
    const days = [...new Set(slots.map(schoolDay))];
    const list = days.slice(0, 5).map((day) => { const times = slots.filter((slot) => schoolDay(slot) === day); return `<li><strong>${esc(show(times[0], SCHOOL_ZONE, { weekday: 'long', day: 'numeric', month: 'long' }))}</strong><span>${times.slice(0, 4).map((slot) => esc(clock(slot))).join(' · ')}${times.length > 4 ? ` ${tr(`y ${times.length - 4} más`, `and ${times.length - 4} more`)}` : ''}</span></li>`; }).join('');
    const total = tr(`${slots.length} ${slots.length === 1 ? 'hora libre' : 'horas libres'} en ${days.length} ${days.length === 1 ? 'día' : 'días'}`, `${slots.length} open ${slots.length === 1 ? 'time' : 'times'} over ${days.length} ${days.length === 1 ? 'day' : 'days'}`);
    if (!slots.length) return `<p>${tr('Con este horario no queda ninguna hora libre.', 'No times are open with this schedule.')}</p>`;
    return `<p><strong>${total}</strong>${open ? '' : `. ${tr('Nadie las ve hasta que publiques el horario.', 'No one sees them until you publish your hours.')}`}</p><ul>${list}</ul>`;
}

export function hoursPage({ hours, example = false, counts, slots }) {
    const names = WEEKDAYS();
    const row = (day) => `<div class="call-weekday" role="group" aria-label="${names[day - 1]}" data-weekday="${day}"><strong>${names[day - 1]}</strong><div class="call-ranges">${hours.week[day].map((range, index) => rangeRow(day, index, range)).join('')}<span class="adm-muted call-dayoff">${tr('Sin atención', 'Not available')}</span></div>
        <button class="adm-btn ghost sm" type="button" data-range-add aria-label="${tr('Agregar horas:', 'Add hours:')} ${names[day - 1]}">${PLUS}${tr('Horas', 'Hours')}</button></div>`;
    const radio = (value, name, help) => `<label class="team-reason"><input type="radio" name="confirm" value="${value}"${hours.confirm === value ? ' checked' : ''}><span>${name}<small>${help}</small></span></label>`;
    return `${title()}<div class="call-bar">${tabs('horario', counts)}</div>
        ${example ? `<p class="adm-note">${tr('Este horario es un ejemplo de la demostración. Cámbialo y mira cómo cambian las horas en el campus.', 'These hours are a demo example. Change them and see the campus update.')}</p>` : ''}
        <form id="call-hours" class="call-hours" novalidate><div class="call-hours-main">
            <section class="adm-card"><div class="call-publish">${check('open', tr('Publicar el horario', 'Publish hours'), hours.open)}<p class="adm-muted adm-small">${tr('Los estudiantes eligen entre las horas libres. Sin publicarlo, solo pueden proponer una.', 'Students choose from open times. Without publishing, they can only suggest one.')}</p></div>
                <div class="call-section-head"><h2>${tr('Días y horas', 'Days and hours')}</h2><span class="adm-muted adm-small">${tr('Hora de Costa Rica', 'Costa Rica time')}</span><button class="adm-btn ghost sm" type="button" data-copy-monday>${tr('Repetir el lunes de martes a viernes', 'Copy Monday to Tuesday–Friday')}</button></div>
                <div class="call-week">${[1, 2, 3, 4, 5, 6, 7].map(row).join('')}</div></section>
            <section class="adm-card"><h2>${tr('Cómo son las llamadas', 'How calls work')}</h2><div class="adm-form">
                ${select('duration', tr('Cuánto dura cada una', 'Length of each call'), DURATIONS.map((value) => [value, tr(`${value} minutos`, `${value} minutes`)]), hours.duration)}
                ${select('notice', tr('Con cuánta anticipación se piden', 'Minimum notice'), several([0, 1, 2, 4, 12, 24, 48, 72], hours.notice).map((value) => [value, hoursText(value)]), hours.notice)}
                ${select('ahead', tr('Hasta cuántos días adelante', 'How far ahead'), several([7, 14, 21, 30, 60], hours.ahead).map((value) => [value, tr(`${value} días`, `${value} days`)]), hours.ahead)}
                ${field('capacity', tr('Llamadas a la vez', 'Calls at the same time'), hours.capacity, { type: 'number', required: true, attrs: `min="1" max="${LIMITS.capacity}"`, help: tr('Cuántas personas del equipo pueden atender a la misma hora.', 'How many people on the team can take a call at the same time.') })}
                <fieldset class="call-choose wide"><legend>${tr('Por dónde se atiende', 'Kinds of call')}</legend>${check('video', said(CHANNEL_NAMES.video), hours.channels.includes('video'))}${check('phone', said(CHANNEL_NAMES.phone), hours.channels.includes('phone'))}</fieldset>
                ${field('link', tr('Enlace fijo de la videollamada (opcional)', 'Fixed video call link (optional)'), hours.link, { type: 'url', wide: true, attrs: `placeholder="https://" maxlength="${LIMITS.link}"`, help: tr('Si usan siempre la misma sala. También se puede poner uno en cada llamada.', 'If you always use the same room. You can also add one to each call.') })}
                <fieldset class="team-reasons wide"><legend>${tr('Al elegir una hora libre', 'When someone chooses an open time')}</legend>${radio('manual', tr('La confirma el equipo', 'The team confirms it'), tr('Sale en «Por confirmar» y la hora queda apartada.', 'It shows up in “Requests” and the time is held.'))}${radio('auto', tr('Queda confirmada sola', 'It’s confirmed automatically'), tr('La persona recibe el enlace al momento.', 'The person gets the link right away.'))}</fieldset></div></section>
            <section class="adm-card"><h2>${tr('Días sin atención', 'Days off')}</h2><p class="adm-muted adm-small">${tr('Feriados o días en que nadie puede atender.', 'Holidays or days when no one is available.')}</p>
                <div class="call-offs" data-offs>${hours.closed.map(dayOffChip).join('')}</div><div class="call-off-add"><label class="adm-field"><span class="sr-only">${tr('Día sin atención', 'Day off')}</span><input type="date" data-off-date min="${schoolDay(Date.now())}"></label><button class="adm-btn ghost" type="button" data-off-add>${tr('Agregar día', 'Add day')}</button></div></section>
            ${formFoot(tr('Guardar horario', 'Save hours')).replace(/<button class="adm-btn ghost" type="button" data-close>.*?<\/button>/, '')}</div>
            <aside class="adm-card call-preview" aria-labelledby="call-preview-title"><h2 id="call-preview-title">${tr('Lo que verán', 'What students will see')}</h2><div id="call-preview" role="status">${hoursPreview({ open: hours.open, slots })}</div></aside></form>`;
}
