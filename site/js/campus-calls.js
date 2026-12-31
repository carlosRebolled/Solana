// Llamadas con el equipo en el campus: la tarjeta de la sección #chat y las fechas para el calendario. Con servidor usa
// /api/me/calls; en la demostración, demo-calls.js, con las mismas respuestas. Las reglas están en call-rules.js y el HTML, en
// campus-calls-view.js.
import { account, backend } from './data.js';
import { api } from './backend.js';
import { tr, getSession, onLanguage } from './ui.js';
import { ask } from './ask.js';
import { saveFile } from './save-file.js';
import { fold, icsMoment, icsText } from './calendar-file.js';
import { addDates, datesChanged } from './campus-dates.js';
import { demoStudentCalls, onDemoCalls } from './demo-calls.js';
import { CallProblem, PROBLEMS, TOPICS, cleanOptions, dayIn } from './call-rules.js';
import { isPhone } from './campus-celular.js';
import { checkOnLeave, shake } from './feel.js';
import { card, channelOf, dayText, deviceZone, shortText, stepsOf, timeText, untilText } from './campus-calls-view.js';

const PATH = '/api/me/calls';
const server = {
    show: () => api('GET', PATH, undefined, { timeout: 15_000 }), store: (body) => api('POST', PATH, body, { timeout: 20_000 }),
    update: (id, body) => api('PUT', `${PATH}/${encodeURIComponent(id)}`, body, { timeout: 20_000 }), destroy: (id) => api('DELETE', `${PATH}/${encodeURIComponent(id)}`, undefined, { timeout: 20_000 })
};
const source = backend ? server : demoStudentCalls;

export const calls = { phase: 'idle', data: null, problem: '' }; // idle, loading, ready, failed
const fresh = () => ({ step: 'pick', chosen: null, options: [], day: null, month: null, topic: 'course', channel: null, phone: null, note: '', dates: [], error: '', wrong: '', busy: false, changing: false });
let ui = fresh();
let toast = () => {};
let loadedAt = 0;
let turn = 0;
const box = () => document.getElementById('call-card');

// ---------- Datos ----------

function receive(data) {
    const before = JSON.stringify(calls.data?.call ?? null);
    Object.assign(calls, { phase: 'ready', data, problem: '' });
    loadedAt = Date.now();
    // Si la llamada cambió desde otro lado, lo que se estaba eligiendo para ella ya no vale.
    if (ui.changing && JSON.stringify(data.call ?? null) !== before) ui = fresh();
    datesChanged();
    draw();
}
export async function loadCalls() {
    if (!getSession() || ui.busy || account.user?.waiting) return;
    const mine = turn += 1;
    if (!calls.data) { calls.phase = 'loading'; draw(); }
    try { const data = await source.show(); if (mine === turn) receive(data); } catch (error) {
        if (mine !== turn || error.status === 401) return;
        // Con algo ya cargado, una falla de paso no borra lo que se ve.
        if (!calls.data) { Object.assign(calls, { phase: 'failed', problem: error.message }); draw(); }
    }
}

// Para el calendario del campus (campus-dates.js): la que tiene hora, aunque falte que el equipo la confirme, y las que ya se hicieron.
function dates() {
    if (!calls.data || calls.data.staff) return [];
    const { call: live, held = [] } = calls.data;
    const waits = (call) => call.status === 'requested';
    return [...held, ...(live?.start && (waits(live) || live.status === 'confirmed') ? [live] : [])].map((call) => ({
        id: `llamada-${call.id}`, date: dayIn(call.start, deviceZone()), at: new Date(call.start), end: new Date(call.end), kind: 'call', pending: waits(call),
        title: waits(call) ? tr('Llamada con el equipo (por confirmar)', 'Call with the team (to be confirmed)') : tr('Llamada con el equipo de Solara', 'Call with the Solara team'), text: tr(...TOPICS[call.topic]),
        href: '#chat/call', done: call.status === 'done' || Date.parse(call.end) <= Date.now(), late: false, link: call.link || null
    }));
}

// ---------- Tarjeta ----------

// Vuelve a dibujar sin perder el cursor ni lo que se escribe: solo si algo cambió.
let drawn = '';
function draw({ focus = '' } = {}) {
    foot();
    const root = box();
    if (!root) { drawn = ''; return; }
    const html = card(calls, ui);
    if (html !== drawn || !root.firstElementChild) {
        const active = root.contains(document.activeElement) ? document.activeElement : null;
        const days = root.querySelector('.call-days')?.scrollLeft;
        const mark = active && ['name', 'data-call-date', 'data-call-time', 'data-call-day', 'data-call-month', 'data-call-step'].map((name) => (active.hasAttribute(name) ? `[${name}="${CSS.escape(active.getAttribute(name))}"]${active.type === 'radio' ? `[value="${CSS.escape(active.value)}"]` : ''}` : '')).find(Boolean);
        root.innerHTML = html;
        drawn = html;
        showDay(root.querySelector('.call-days'), days);
        // Los días están dos veces: en el mes y, en el celular, en la fila que se desliza. Vale el que se ve.
        if (mark && !focus) [...root.querySelectorAll(mark)].find((node) => node.getClientRects().length)?.focus({ preventScroll: true });
        else if (active && !focus && !root.contains(document.activeElement)) root.querySelector('#call-title')?.focus({ preventScroll: true });
    }
    if (focus === '#call-title') reveal(); else if (focus) root.querySelector(focus)?.focus();
}
// La fila de días del celular sigue por donde iba; recién abierta, muestra el día elegido.
function showDay(row, from) {
    if (!row) return;
    const day = row.querySelector('[aria-pressed="true"]');
    row.scrollLeft = from ?? (day ? day.offsetLeft - row.offsetLeft - 16 : 0);
}
// Lleva el cursor al título y, si no se ve, la página baja o sube hasta dejarlo debajo de la barra de arriba.
function reveal(always = false) {
    const title = box()?.querySelector('#call-title');
    if (!title) return;
    title.focus({ preventScroll: true });
    const bar = [...document.querySelectorAll('.campus-top')].find((node) => node.getClientRects().length)?.getBoundingClientRect().bottom ?? 0;
    const { top, bottom } = title.getBoundingClientRect();
    if (!always && top > bar && bottom < innerHeight * 0.7) return;
    box().style.scrollMarginTop = `${Math.round(bar) + 12}px`;
    box().scrollIntoView({ block: 'start' });
}
// El enlace al pie del chat: en la ventana y en pantallas angostas la tarjeta no está al lado. En el celular va en la cabecera, en
// una o dos palabras; su nombre completo lo dice el lector de pantalla.
function foot() {
    const call = calls.data?.call;
    const text = call?.status === 'confirmed' ? tr(`Tu llamada: ${shortText(call.start)}`, `Your call: ${shortText(call.start)}`) : call?.status === 'proposed' ? tr('Elige la fecha de tu llamada', 'Pick a date for your call') : call ? tr('Ver tu llamada', 'View your call') : tr('Agendar una llamada', 'Schedule a call');
    for (const link of document.querySelectorAll('[data-chat="call"], [data-chat-call]')) {
        link.hidden = Boolean(calls.data?.staff);
        if (!link.hasAttribute('data-chat-call')) { link.textContent = text; continue; }
        link.dataset.status = call?.status ?? '';
        link.setAttribute('aria-label', text);
        link.lastElementChild.textContent = call?.status === 'proposed' ? tr('Elige la fecha', 'Pick a date') : call ? tr('Tu llamada', 'Your call') : tr('Llamada', 'Call');
    }
}
// Pasa a un paso o, con un error, se queda en él y lleva el cursor a lo que falta (`field`: su selector).
const go = (step, error = '', field = '') => { Object.assign(ui, { step, error, wrong: error && field === '[name="phone"]' ? 'phone' : '' }); draw({ focus: error ? field : '#call-title' }); if (error) shake(field ? box()?.querySelector(field) : box()?.querySelector('.call-problem')); };
// El teléfono se revisa como en el servidor (call-rules.js) antes de seguir.
const phoneOf = () => String(ui.phone ?? calls.data?.phone ?? '').trim();
const phoneFits = (value) => /^\+?[\d\s().-]{7,25}$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, ''));
// Un error que aparece o se va al escribir: se pone en su lugar, sin volver a dibujar la tarjeta.
function sayPhone(input, text) {
    Object.assign(ui, { error: text, wrong: text ? 'phone' : '' });
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    box().querySelector('.call-problem').textContent = text;
    drawn = card(calls, ui);
}

// Lo escrito en la tarjeta, para que un dibujo nuevo no lo pierda.
function remember(target) {
    if (target.name === 'call-start') ui.chosen = target.value;
    else if (target.dataset.callDate) (ui.dates[target.dataset.callDate] ??= {}).day = target.value;
    else if (target.dataset.callTime) (ui.dates[target.dataset.callTime] ??= {}).time = target.value;
    else if (['topic', 'channel', 'phone', 'note'].includes(target.name)) ui[target.name] = target.value;
    else return;
    if (target.name === 'channel') { Object.assign(ui, { error: '', wrong: '' }); draw(); } else if (target.name === 'phone' && ui.wrong && phoneFits(phoneOf())) sayPhone(target, ''); else drawn = card(calls, ui); // ya está a la vista
}

// Envía un cambio. Con una falla, la tarjeta dice qué pasó y vuelve a pedir las horas, que pudieron cambiar.
async function change(work, done, busy = 'send') {
    if (ui.busy) return;
    ui.busy = busy;
    ui.error = '';
    turn += 1; // una lectura que venía en camino ya es vieja
    draw();
    try {
        const data = await work();
        ui = fresh();
        receive(data);
        toast(done, { tone: 'done' });
        draw({ focus: '#call-title' });
    } catch (error) {
        ui.busy = false;
        const reason = error.details?.reason;
        const field = error.details?.field;
        const steps = stepsOf(calls.data ?? { channels: [] });
        if (reason === 'taken' && steps.includes(ui.step)) { ui.chosen = null; ui.step = 'pick'; }
        // Se vuelve a la pregunta que tiene el error.
        const place = { topic: 'details', channel: 'how', phone: 'how', note: 'note' }[field];
        if (steps.includes(ui.step) && steps.includes(place)) ui.step = place;
        ui.wrong = field === 'phone' ? 'phone' : '';
        ui.error = error.message;
        if (error.status === 409) { const said = ui.error; await loadCalls(); ui.error = said; }
        draw({ focus: field && box()?.querySelector(`[name="${CSS.escape(field)}"]`) ? `[name="${CSS.escape(field)}"]` : '' });
    }
}

function submitSuggest() {
    const written = [0, 1, 2].map((index) => ui.dates[index]).filter((row) => row?.day || row?.time);
    const half = written.length ? [0, 1, 2].find((index) => Boolean(ui.dates[index]?.day) !== Boolean(ui.dates[index]?.time)) : 0;
    if (half !== undefined) return go('suggest', tr('Completa el día y la hora.', 'Fill in the day and the time.'), `[data-call-${ui.dates[half]?.day ? 'time' : 'date'}="${half}"]`);
    try { ui.options = cleanOptions(written.map((row) => new Date(`${row.day}T${row.time}`).toISOString()), Date.now()); } catch (error) {
        return go('suggest', error instanceof CallProblem ? tr(...PROBLEMS[error.code]) : tr(...PROBLEMS.start));
    }
    return go('details');
}
function submitStep(kind) {
    const steps = stepsOf(calls.data);
    const byPhone = channelOf(calls.data, ui) === 'phone';
    if (kind === 'how' && byPhone && !phoneFits(phoneOf())) return go('how', tr(...PROBLEMS.phone), '[name="phone"]');
    return kind === 'note' ? send() : go(steps[steps.indexOf(kind) + 1]);
}
function send() {
    const { data } = calls;
    const channel = channelOf(data, ui);
    const body = { ...(ui.options.length ? { options: ui.options } : { start: ui.chosen }), topic: ui.topic, channel, phone: channel === 'phone' ? phoneOf() : undefined, note: ui.note ?? '', timezone: deviceZone() };
    const sure = !ui.options.length && data.confirm === 'auto';
    const text = sure ? tr('Tu llamada quedó agendada.', 'Your call is scheduled.') : tr('Llamada pedida. Te avisamos cuando el equipo la confirme.', 'Call requested. We’ll let you know when the team confirms it.');
    return change(() => (data.call ? source.update(data.call.id, { ...body, action: 'change', updated_at: data.call.updatedAt }) : source.store(body)), text);
}

async function cancel() {
    const { call } = calls.data;
    const sure = await ask({
        title: tr('¿Cancelar la llamada?', 'Cancel the call?'), icon: 'warn', text: call.start ? tr(`${dayText(call.start)}, ${timeText(call.start).replace(/\.$/, '')}. Esa hora queda libre para otra persona.`, `${dayText(call.start)}, ${timeText(call.start).replace(/\.$/, '')}. That time will be available to someone else.`) : tr('Puedes pedir otra cuando quieras.', 'You can request another one anytime.'),
        cancel: tr('Dejarla como está', 'Keep it'), options: [{ value: true, label: tr('Cancelar la llamada', 'Cancel the call'), tone: 'danger' }]
    });
    if (sure) change(() => source.destroy(call.id), tr('Llamada cancelada.', 'Call canceled.'), 'cancel');
}

// Un archivo .ics con aviso de 30 minutos antes: lo abre cualquier calendario.
export function callFile(call, now = new Date()) {
    const text = [tr(...TOPICS[call.topic]), call.channel === 'phone' ? call.phone && tr(`Te llamamos al ${call.phone}.`, `We’ll call you at ${call.phone}.`) : call.link].filter(Boolean).join('\n');
    return `${[
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solara//Llamadas//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:llamada-${call.id}@solarafieldschool.com`, `DTSTAMP:${icsMoment(now)}`,
        `DTSTART:${icsMoment(new Date(call.start))}`, `DTEND:${icsMoment(new Date(call.end))}`, `SUMMARY:${icsText(tr('Llamada con el equipo de Solara', 'Call with the Solara team'))}`, `DESCRIPTION:${icsText(text)}`, ...(call.link ? [`URL:${call.link}`, `LOCATION:${icsText(call.link)}`] : []),
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(tr('Recordatorio de Solara', 'Solara reminder'))}`, 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'
    ].map(fold).join('\r\n')}\r\n`;
}

function onClick(event) {
    // Tocar «Agendar una llamada» en el celular, estando ya en #chat/call, no cambia la dirección: hay que llevar a la tarjeta igual.
    const here = event.target.closest('a[href="#chat/call"]');
    if (here && isPhone() && location.hash === '#chat/call') setTimeout(() => reveal(true), 0);
    const button = event.target.closest('button');
    if (!button || !box()?.contains(button)) return;
    const { data } = calls;
    if (button.dataset.callStep === 'other') { ui = { ...fresh(), changing: true, step: 'suggest', topic: data.call.topic, channel: data.call.channel, phone: data.call.phone, note: data.call.note }; draw({ focus: '#call-title' }); } else if (button.dataset.callStep) {
        const to = button.dataset.callStep;
        // Sin tocar nada, vale la que está marcada.
        ui.chosen ??= box().querySelector('[name="call-start"]:checked')?.value ?? null;
        if (to === 'details') { ui.options = []; if (!ui.chosen) { go(ui.step, tr('Elige una hora.', 'Choose a time.')); return; } }
        go(to);
    } else if (button.dataset.callDay) { ui.day = button.dataset.callDay; if (ui.chosen && dayIn(ui.chosen, deviceZone()) !== ui.day) ui.chosen = null; draw(); } else if (button.dataset.callMonth) { ui.month = button.dataset.callMonth; ui.day = null; ui.chosen = null; const first = data.slots.find((slot) => dayIn(slot, deviceZone()).startsWith(ui.month)); if (first) ui.day = dayIn(first, deviceZone()); draw(); } else if (button.hasAttribute('data-call-reload')) loadCalls();
    else if (button.hasAttribute('data-call-change')) { ui = { ...fresh(), changing: true, topic: data.call.topic, channel: data.call.channel, phone: data.call.phone, note: data.call.note }; draw({ focus: '#call-title' }); } else if (button.hasAttribute('data-call-keep')) { ui = fresh(); draw({ focus: '#call-title' }); } else if (button.hasAttribute('data-call-cancel')) cancel();
    else if (button.hasAttribute('data-call-accept')) {
        const start = box().querySelector('[name="call-start"]:checked')?.value;
        if (start) change(() => source.update(data.call.id, { action: 'accept', start, updated_at: data.call.updatedAt }), tr('Listo: tu llamada quedó confirmada.', 'Done: your call is confirmed.'));
    } else if (button.hasAttribute('data-call-ics')) saveFile(new Blob([callFile(data.call)], { type: 'text/calendar;charset=utf-8' }), 'solara-call.ics');
}

// ---------- Arranque ----------

export function setupCalls(tools) {
    if (!getSession()) return;
    toast = tools.toast;
    addDates('calls', dates);
    document.addEventListener('click', onClick);
    for (const type of ['input', 'change']) document.addEventListener(type, (event) => { if (box()?.contains(event.target)) remember(event.target); });
    document.addEventListener('submit', (event) => {
        const kind = event.target.dataset?.callForm;
        if (!kind) return;
        event.preventDefault();
        if (kind === 'suggest') submitSuggest(); else submitStep(kind);
    });
    checkOnLeave(document, (input) => (input.name === 'phone' && box()?.contains(input) && !phoneFits(input.value.trim()) ? tr(...PROBLEMS.phone) : ''), sayPhone);
    onLanguage(() => { drawn = ''; draw(); });
    for (const event of ['solara:account', 'solara:notifications']) addEventListener(event, loadCalls);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > 60_000) loadCalls(); });
    if (!backend) onDemoCalls(loadCalls);
    // Cuánto falta, al día. Cuando la llamada termina, se vuelve a preguntar.
    setInterval(() => {
        const call = calls.data?.call;
        const text = box()?.querySelector('[data-call-until]');
        if (document.hidden || call?.status !== 'confirmed') return;
        const until = untilText(call.start, call.end);
        if (!until) loadCalls(); else if (text && text.textContent !== until) { text.textContent = until; drawn = card(calls, ui); }
    }, 30_000);
    loadCalls();
}

// Después de dibujar la sección #chat. #chat/call lleva a la tarjeta: en un celular está debajo de la conversación.
let shownAt = '';
export function callsReady(route) {
    drawn = '';
    draw();
    const here = location.hash;
    if (route.rest?.[0] === 'llamada' && here !== shownAt) setTimeout(() => reveal(true), 60);
    shownAt = here;
    if (calls.data && Date.now() - loadedAt > 60_000) loadCalls();
}
addEventListener('hashchange', () => { if (!location.hash.startsWith('#chat')) shownAt = ''; });
