// Tarjeta «Agenda una llamada» de la sección #chat: funciones que devuelven su HTML. Todo texto de personas pasa por `esc`. Las
// horas se escriben en la zona de este dispositivo, que siempre se dice.
import { backend } from './data.js';
import { tr, esc } from './ui.js';
import { CHANNEL_NAMES, LIMITS, OPTIONS_MAX, TOPICS, dayIn, firstChoices, zoneName } from './call-rules.js';

const ICONS = {
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/>',
    video: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 11 6-3.5v9l-6-3.5"/>',
    phone: '<path d="M7 3.8h2.8l1.5 4.2-2.1 1.7a11.6 11.6 0 0 0 5.1 5.1l1.7-2.1 4.2 1.5V17a2.2 2.2 0 0 1-2.4 2.2A15.6 15.6 0 0 1 4.8 6.2 2.2 2.2 0 0 1 7 3.8Z"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>', clock: '<circle cx="12" cy="12" r="8.7"/><path d="M12 7.2V12l3.2 2"/>',
    people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 15c1.9.8 3 2.5 3.5 5"/>'
};
const TOPIC_ICONS = {
    course: '<path d="M12 6.2C9.6 4.6 6.4 4.3 3.5 5v13.5c2.9-.7 6.1-.4 8.5 1.2 2.4-1.6 5.6-1.9 8.5-1.2V5c-2.9-.7-6.1-.4-8.5 1.2Zm0 0v13.5"/>', payments: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6"/>',
    certificate: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2"/>', account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>', other: '<path d="M4 5h16v12h-9l-5 4v-4H4Z"/>'
};
const icon = (name) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

export const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
const locale = () => tr('es-CR', 'en-US');
const show = (value, options) => { const text = new Intl.DateTimeFormat(locale(), { ...options, timeZone: deviceZone() }).format(new Date(value)); return text.charAt(0).toUpperCase() + text.slice(1); };
const weekdayText = (value) => show(value, { weekday: 'long' });
const clock = (value) => show(value, { hour: 'numeric', minute: '2-digit' });
const dateText = (value) => new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', timeZone: deviceZone() }).format(new Date(value));
export const dayText = (value) => show(value, { weekday: 'long', month: 'long', day: 'numeric' });
export const timeText = (start, end) => (end ? new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit', timeZone: deviceZone() }).formatRange(new Date(start), new Date(end)) : clock(start));
export const shortText = (value) => show(value, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const said = (names) => tr(...names);

// «En 3 días», «En 2 horas», «En 5 minutos», «Es ahora».
export function untilText(start, end, now = Date.now()) {
    const minutes = Math.ceil((Date.parse(start) - now) / 60_000);
    if (minutes <= 0) return Date.parse(end) > now ? tr('Es ahora', 'It’s now') : '';
    const days = Math.round((Date.parse(`${dayIn(start, deviceZone())}T00:00:00Z`) - Date.parse(`${dayIn(now, deviceZone())}T00:00:00Z`)) / 864e5);
    const format = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    const text = minutes < 60 ? format.format(minutes, 'minute') : days < 1 ? format.format(Math.round(minutes / 60), 'hour') : format.format(days, 'day');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- Piezas ----------

const head = (title, small = '', kicker = tr('Agenda una llamada', 'Schedule a call')) => `<div class="call-card-head"><p class="call-kicker">${kicker}</p><h2 id="call-title" tabindex="-1">${title}</h2>${small ? `<p>${small}</p>` : ''}</div>`;
// Después de elegir la fecha, una pregunta por paso. `how` (video o teléfono) sale solo si hay algo que contestar.
export const stepsOf = (data) => ['details', ...(data.channels.length > 1 || data.channels[0] === 'phone' ? ['how'] : []), 'note'];
export const channelOf = (data, ui) => (data.channels.includes(ui.channel) ? ui.channel : data.channels[0]);
function askHead(data, ui, title) {
    const [at, total] = [stepsOf(data).indexOf(ui.step) + 2, stepsOf(data).length + 1];
    return `<div class="call-card-head"><div class="st-progress"><p class="st-count" id="call-count">${tr(`Paso ${at} de ${total}`, `Step ${at} of ${total}`)}</p><div class="st-bar" aria-hidden="true"><i style="transform:scaleX(${at / total})"></i></div></div>
        <h2 id="call-title" tabindex="-1" aria-describedby="call-count">${title}</h2></div>`;
}
const wide = (step, text) => `<button class="call-wide" type="button" data-call-step="${step}">${icon('calendar')}<span>${text}</span></button>`;
// `busy`: lo que se está haciendo ('send' o 'cancel'). Solo el botón que se tocó dice que trabaja; los demás esperan apagados.
const primary = (attrs, text, busy) => `<button class="btn btn-primary call-main${busy === 'send' ? ' is-working' : ''}" ${attrs}${busy ? ' disabled' : ''}${busy === 'send' ? ' aria-busy="true"' : ''}>${busy === 'send' ? tr('Enviando…', 'Sending…') : text}</button>`;
const zone = (value) => `<p class="call-zone">${icon('clock')}<span>${tr('Horas en tu zona:', 'Times in your time zone:')} ${esc(zoneName(value, deviceZone()))}</span></p>`;
const problem = (error) => `<p class="call-problem" id="call-problem" role="alert">${error ? esc(error) : ''}</p>`;
const link = (attrs, text) => `<button class="call-link" type="button" ${attrs}>${text}</button>`;
// Los tres cuadros: círculo, día de la semana, fecha y hora. `taken`: la ocupó otra persona mientras se decidía.
const boxes = (options, chosen, label) => `<fieldset class="call-boxes"><legend class="sr-only">${label}</legend>${options.map(({ start, free = true }) => `<label class="call-box${free ? '' : ' is-taken'}"><input type="radio" name="call-start" value="${esc(start)}"${start === chosen ? ' checked' : ''}${free ? '' : ' disabled'}><span class="call-box-text"><strong>${esc(weekdayText(start))}</strong><span>${esc(dateText(start))} · ${esc(clock(start))}</span>${free ? '' : `<small>${tr('Ya no está libre', 'No longer available')}</small>`}</span></label>`).join('')}</fieldset>`;
const chosenLine = (start, options) => `<div class="call-chosen">${icon('calendar')}<div>${start ? `<strong>${esc(dayText(start))}</strong><span>${esc(timeText(start))}</span>` : options.map((value) => `<strong>${esc(shortText(value))}</strong>`).join('')}</div></div>`;

// ---------- Elegir ----------

function pick(data, ui) {
    const offered = firstChoices(data.slots, deviceZone());
    // La que se eligió en «Más horarios» también está entre los cuadros: es la que se va a pedir.
    const options = ui.chosen && !offered.includes(ui.chosen) ? [ui.chosen, ...offered.slice(0, OPTIONS_MAX - 1)].sort() : offered;
    const how = data.channels.length > 1 ? tr('por video o por teléfono', 'video or phone') : data.channels[0] === 'phone' ? tr('por teléfono', 'by phone') : tr('por video', 'by video');
    const cancelled = data.cancelled && !ui.changing ? `<div class="call-note is-warn" role="note"><strong>${tr('El equipo canceló tu llamada', 'The team canceled your call')}</strong><p>${data.cancelled.start ? `${esc(shortText(data.cancelled.start))}. ` : ''}${esc(data.cancelled.reason)}</p></div>` : '';
    const suggest = tr('Proponer otra hora', 'Suggest another time');
    if (!options.length) return `${head(tr('Habla con el equipo', 'Talk with the team'))}${cancelled}
        <p class="call-text">${data.open ? tr('Ahora no quedan horas libres. Dinos cuándo te sirve y el equipo te confirma.', 'There are no open times right now. Tell us when works for you and the team will confirm.') : tr('El equipo todavía no publica su horario. Dinos cuándo te sirve y te confirmamos una de esas horas.', 'The team hasn’t published its hours yet. Tell us when works for you and we’ll confirm one of those times.')}</p>${times(ui)}${ui.changing ? link('data-call-keep', tr('Dejar la llamada como está', 'Keep the call as it is')) : ''}`;
    return `${head(ui.changing ? tr('Elige otra fecha', 'Pick another date') : tr('Elige una fecha para tu llamada', 'Pick a date for your call'), tr(`${data.duration} minutos, ${how}.`, `${data.duration} minutes, ${how}.`))}${cancelled}
        ${boxes(options.map((start) => ({ start })), ui.chosen ?? options[0], tr('Fechas para la llamada', 'Dates for the call'))}
        ${data.slots.length > options.length ? link('data-call-step="more"', tr('Ver más horarios', 'More times')) : ''}${problem(ui.error)}
        ${primary('type="button" data-call-step="details"', tr('Continuar', 'Continue'))}
        ${wide('suggest', suggest)}
        ${zone(options[0])}
        ${data.example ? `<p class="call-example">${tr('Horario de ejemplo: esto es una demostración.', 'Example hours: this is a demo.')}</p>` : ''}
        ${ui.changing ? link('data-call-keep', tr('Dejar la llamada como está', 'Keep the call as it is')) : ''}`;
}

// Un mes con los días que tienen horas libres y, debajo, las horas del día elegido.
function more(data, ui) {
    const here = deviceZone();
    const days = new Map();
    for (const slot of data.slots) { const day = dayIn(slot, here); days.set(day, [...(days.get(day) ?? []), slot]); }
    const all = [...days.keys()];
    const day = days.has(ui.day) ? ui.day : ui.chosen && days.has(dayIn(ui.chosen, here)) ? dayIn(ui.chosen, here) : all[0];
    const months = [...new Set(all.map((value) => value.slice(0, 7)))];
    const month = months.includes(ui.month) ? ui.month : day.slice(0, 7);
    const first = new Date(`${month}-01T00:00:00Z`);
    const start = new Date(first); start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7)); // de lunes a domingo, como el calendario del campus
    const utc = (options) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' });
    const cells = Array.from({ length: 42 }, (_, index) => { const date = new Date(start); date.setUTCDate(start.getUTCDate() + index); return date.toISOString().slice(0, 10); });
    const rows = Array.from({ length: 6 }, (_, week) => cells.slice(week * 7, week * 7 + 7)).filter((week) => week.some((value) => value.startsWith(month)));
    const cell = (value) => (!value.startsWith(month) ? '<td></td>' : days.has(value) ? `<td><button type="button" data-call-day="${value}" aria-pressed="${value === day}" aria-label="${esc(utc({ weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${value}T00:00:00Z`)))}">${Number(value.slice(8))}</button></td>` : `<td><span>${Number(value.slice(8))}</span></td>`);
    // En el celular, en lugar del mes: los días con horas libres, en una fila que se desliza.
    const named = (value, options) => esc(utc(options).format(new Date(`${value}T00:00:00Z`)));
    const strip = `<div class="call-days solo-celular" role="group" aria-label="${tr('Días con horas libres', 'Days with open times')}">${all.map((value) => `<button type="button" data-call-day="${value}" aria-pressed="${value === day}" aria-label="${named(value, { weekday: 'long', day: 'numeric', month: 'long' })}"><span>${named(value, { weekday: 'short' })}</span><strong>${Number(value.slice(8))}</strong><span>${named(value, { month: 'short' })}</span></button>`).join('')}</div>`;
    const at = months.indexOf(month);
    const turn = (index, name, text) => `<button class="call-turn" type="button" data-call-month="${months[index] ?? ''}"${months[index] ? '' : ' disabled'} aria-label="${text}">${icon(name)}</button>`;
    const title = utc({ month: 'long', year: 'numeric' }).format(first);
    return `${head(tr('Más horarios', 'More times'))}${strip}
        <div class="call-month"><div class="call-month-head">${turn(at - 1, 'back', tr('Mes anterior', 'Previous month'))}<strong role="status">${esc(title.charAt(0).toUpperCase() + title.slice(1))}</strong>${turn(at + 1, 'next', tr('Mes siguiente', 'Next month'))}</div>
            <table><thead><tr>${cells.slice(0, 7).map((value) => `<th scope="col"><abbr title="${esc(utc({ weekday: 'long' }).format(new Date(`${value}T00:00:00Z`)))}">${esc(utc({ weekday: 'narrow' }).format(new Date(`${value}T00:00:00Z`)))}</abbr></th>`).join('')}</tr></thead><tbody>${rows.map((week) => `<tr>${week.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
        <fieldset class="call-times"><legend>${esc(dayText(days.get(day)[0]))}</legend><div>${days.get(day).map((slot) => `<label><input type="radio" name="call-start" value="${esc(slot)}"${slot === ui.chosen ? ' checked' : ''}><span>${esc(clock(slot))}</span></label>`).join('')}</div></fieldset>
        ${zone(days.get(day)[0])}${problem(ui.error)}
        ${primary('type="button" data-call-step="details"', tr('Continuar', 'Continue'))}${link('data-call-step="pick"', tr('Volver', 'Back'))}`;
}

// Hasta tres fechas que propone la persona. Sin horario publicado van en la tarjeta misma: no queda casi vacía ni pide un paso de más.
function times(ui) {
    const label = [tr('Primera opción', 'First option'), tr('Segunda (opcional)', 'Second (optional)'), tr('Tercera (opcional)', 'Third (optional)')];
    const today = dayIn(Date.now(), deviceZone());
    const last = dayIn(Date.now() + LIMITS.suggestDays * 864e5, deviceZone());
    const row = (index) => `<fieldset class="call-suggest"><legend>${label[index]}</legend><span class="solo-celular" aria-hidden="true">${tr('Día', 'Day')}</span><input type="date" data-call-date="${index}" value="${esc(ui.dates[index]?.day ?? '')}" min="${today}" max="${last}" aria-label="${tr('Día', 'Day')}"${index ? '' : ' required'}><span class="solo-celular" aria-hidden="true">${tr('Hora', 'Time')}</span><input type="time" data-call-time="${index}" value="${esc(ui.dates[index]?.time ?? '')}" step="300" aria-label="${tr('Hora', 'Time')}"${index ? '' : ' required'}></fieldset>`;
    return `<form data-call-form="suggest" novalidate>${[0, 1, 2].slice(0, OPTIONS_MAX).map(row).join('')}${zone(Date.now())}${problem(ui.error)}${primary('type="submit"', tr('Continuar', 'Continue'))}</form>`;
}
function suggest(data, ui) {
    return `${head(tr('¿Cuándo te sirve?', 'When works for you?'), tr('Escribe hasta tres fechas en tu hora. El equipo confirma una.', 'Enter up to three times in your time zone. The team will confirm one.'))}
        ${times(ui)}
        ${data.slots.length ? link('data-call-step="pick"', tr('Volver', 'Back')) : link('data-call-keep', tr('Dejar la llamada como está', 'Keep the call as it is'))}`;
}

const goOn = () => primary('type="submit"', tr('Continuar', 'Continue'));
const back = (to) => link(`data-call-step="${to}"`, tr('Volver', 'Back'));
const picked = (ui) => chosenLine(ui.options.length ? null : ui.chosen, ui.options);
function details(data, ui) {
    return `${askHead(data, ui, tr('¿De qué quieres hablar?', 'What would you like to talk about?'))}${picked(ui)}
        <form data-call-form="details" novalidate><fieldset class="st-step call-topics" aria-labelledby="call-title"><div class="st-cards">${Object.entries(TOPICS).map(([key, names]) => `<label class="st-card"><svg viewBox="0 0 24 24" aria-hidden="true">${TOPIC_ICONS[key] ?? TOPIC_ICONS.other}</svg><span>${esc(said(names))}</span><input type="radio" name="topic" value="${key}"${key === ui.topic ? ' checked' : ''}></label>`).join('')}</div></fieldset>
            ${problem(ui.error)}${goOn()}</form>
        ${back(ui.options.length ? 'suggest' : 'pick')}`;
}
function how(data, ui) {
    const channel = channelOf(data, ui);
    return `${askHead(data, ui, data.channels.length > 1 ? tr('¿Cómo prefieres hablar?', 'How would you like to talk?') : tr('¿A qué número te llamamos?', 'What number should we call?'))}
        <form data-call-form="how" novalidate>
            ${data.channels.length > 1 ? `<fieldset class="call-how"><legend class="sr-only">${tr('Cómo prefieres hablar', 'How you’d like to talk')}</legend><div>${data.channels.map((key) => `<label><input type="radio" name="channel" value="${key}"${key === channel ? ' checked' : ''}><span>${icon(key)}${key === 'phone' ? tr('Por teléfono', 'Phone call') : esc(said(CHANNEL_NAMES[key]))}</span></label>`).join('')}</div></fieldset>` : ''}
            ${channel === 'phone' ? `<label class="call-field"><span>${tr('Teléfono, con código de país', 'Phone number, with country code')}</span><input type="tel" name="phone" value="${esc(ui.phone ?? data.phone ?? '')}" maxlength="25" autocomplete="tel" placeholder="+1 305 555 0100" aria-describedby="call-problem"${ui.wrong === 'phone' ? ' aria-invalid="true"' : ''} required><small>${tr('Lo usamos solo para esta llamada.', 'We only use it for this call.')}</small></label>` : ''}
            ${problem(ui.error)}${goOn()}</form>
        ${back('details')}`;
}
function note(data, ui) {
    const auto = ui.options.length === 0 && data.confirm === 'auto';
    const channel = channelOf(data, ui);
    return `${askHead(data, ui, tr('¿Quieres contarnos algo antes?', 'Anything we should know first?'))}${picked(ui)}${about({ channel, topic: ui.topic, phone: channel === 'phone' ? ui.phone ?? data.phone : '' })}
        <form data-call-form="note" novalidate>
            <label class="call-field"><span>${tr('Nota (opcional)', 'Note (optional)')}</span><textarea name="note" rows="3" maxlength="${LIMITS.note}" placeholder="${tr('Lo que quieras contarnos antes', 'Anything you’d like us to know first')}">${esc(ui.note)}</textarea></label>
            ${problem(ui.error)}${primary('type="submit"', auto ? tr('Agendar la llamada', 'Schedule the call') : ui.changing ? tr('Pedir el cambio', 'Request the change') : tr('Pedir la llamada', 'Request the call'), ui.busy)}</form>
        ${back(stepsOf(data).at(-2))}`;
}

// ---------- Con una llamada ----------

const mine = () => tr('Llamadas', 'Calls');
const about = (call) => `<ul class="call-about"><li>${icon(call.channel)}<span>${esc(said(CHANNEL_NAMES[call.channel]))}${call.phone ? `, ${esc(call.phone)}` : ''}</span></li><li>${icon('people')}<span>${esc(said(TOPICS[call.topic]))}</span></li></ul>`;
const teamMessage = (call) => (call.message ? `<div class="call-note"><strong>${tr('Mensaje del equipo', 'Message from the team')}</strong><p>${esc(call.message)}</p></div>` : '');
const tools = (ui, change = true) => `<div class="call-tools">${change ? `<button type="button" data-call-change${ui.busy ? ' disabled' : ''}>${tr('Cambiar', 'Change')}</button>` : ''}<button type="button" data-call-cancel${ui.busy ? ' disabled' : ''}${ui.busy === 'cancel' ? ' class="is-working" aria-busy="true"' : ''}>${ui.busy === 'cancel' ? tr('Cancelando…', 'Canceling…') : tr('Cancelar la llamada', 'Cancel the call')}</button></div>`;

function requested(call, ui) {
    return `${head(tr('Estamos confirmando tu llamada', 'We’re confirming your call'), backend ? tr('Te avisamos en la campana cuando el equipo la confirme.', 'You’ll get a notification in the campus when the team confirms it.') : tr('En esta demostración la confirmas tú, desde el panel de demostración.', 'In this demo you confirm it yourself, from the demo admin panel.'), mine())}
        <div class="call-pass is-waiting">${chosenLine(call.start, call.options.map((option) => option.start))}${zone(call.start ?? call.options[0].start)}${about(call)}</div>${problem(ui.error)}${tools(ui)}`;
}
function proposed(call, ui) {
    const free = call.options.filter((option) => option.free);
    const chosen = free.some((option) => option.start === ui.chosen) ? ui.chosen : free[0]?.start;
    return `${head(tr('Elige una fecha para tu llamada', 'Pick a date for your call'), tr('El equipo te propone estas.', 'The team suggested these.'))}${teamMessage(call)}${boxes(call.options, chosen, tr('Fechas que propone el equipo', 'Dates the team suggested'))}${call.phone ? `<p class="call-text">${tr(`Te llamamos al ${esc(call.phone)}. El equipo lo ve cuando confirmas.`, `We’ll call you at ${esc(call.phone)}. The team sees it once you confirm.`)}</p>` : ''}${problem(ui.error || (free.length ? '' : tr('Esas horas ya se ocuparon. Propón otra.', 'Those times were taken. Suggest another one.')))}
        ${free.length ? primary('type="button" data-call-accept', tr('Confirmar esta fecha', 'Confirm this date'), ui.busy) : ''}${wide('other', tr('Proponer otra hora', 'Suggest another time'))}${zone(call.options[0].start)}${tools(ui, false)}`;
}
function confirmed(call, ui) {
    const until = untilText(call.start, call.end);
    const join = call.channel === 'phone' ? `<p class="call-text">${call.phone ? tr(`Te llamamos al ${esc(call.phone)}.`, `We’ll call you at ${esc(call.phone)}.`) : tr('El equipo no tiene tu teléfono. Escríbelo con «Cambiar» o en el chat.', 'The team doesn’t have your phone number. Add it with “Change” or in the chat.')}</p>`
        : call.link ? `<a class="btn btn-primary call-main" href="${esc(call.link)}" target="_blank" rel="noopener noreferrer">${icon('video')}${tr('Entrar a la llamada', 'Join the call')}<span class="sr-only"> ${tr('(se abre en otra pestaña)', '(opens in a new tab)')}</span></a>` : `<p class="call-text">${tr('El enlace para entrar aparece aquí cuando el equipo lo agregue.', 'The link to join shows up here when the team adds it.')}</p>`;
    return `${head(tr('Tu llamada con el equipo', 'Your call with the team'), '', mine())}
        <div class="call-pass"><div class="call-ticket"><strong>${esc(dayText(call.start))}</strong><span>${esc(timeText(call.start, call.end))}</span>${until ? `<em data-call-until>${esc(until)}</em>` : ''}</div>
        ${zone(call.start)}${about(call)}${teamMessage(call)}</div>${problem(ui.error)}${join}
        <button class="call-wide" type="button" data-call-ics>${icon('calendar')}<span>${tr('Agregar a mi calendario', 'Add to my calendar')}</span></button>${tools(ui)}`;
}

export function card({ phase, data, problem: failure }, ui) {
    if (phase === 'failed') return `${head(tr('No pudimos cargar las llamadas', 'We couldn’t load calls'))}<p class="call-text">${esc(failure)}</p>${primary('type="button" data-call-reload', tr('Volver a intentarlo', 'Try again'))}`;
    if (!data) return `${head(tr('Habla con el equipo', 'Talk with the team'))}<div class="call-loading" role="status"><span class="sr-only">${tr('Cargando las horas…', 'Loading times…')}</span><span></span><span></span><span></span></div>`;
    if (data.staff) return `${head(tr('Las llamadas se atienden en el panel', 'Calls are handled in the admin panel'))}<p class="call-text">${tr('Aquí los estudiantes piden una llamada. El equipo publica su horario y las confirma en el panel.', 'Students request a call here. The team publishes its hours and confirms calls in the admin panel.')}</p><a class="call-wide" href="./admin.html#/llamadas">${icon('calendar')}<span>${tr('Abrir las llamadas', 'Open calls')}</span></a>`;
    if (data.call && !ui.changing) return { requested, proposed, confirmed }[data.call.status](data.call, ui);
    if (ui.step === 'more' && data.slots.length) return more(data, ui);
    if (ui.step === 'suggest' && (data.slots.length || ui.changing)) return suggest(data, ui);
    if (stepsOf(data).includes(ui.step) && (ui.options.length || ui.chosen)) return { details, how, note }[ui.step](data, ui);
    return pick(data, ui);
}
