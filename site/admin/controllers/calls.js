// Controlador de «Llamadas»: confirmar, proponer otra fecha, cancelar, marcar y el horario en que se atiende.
import { bindRowMenus, busy, dialog, fail, goTo, redraw, startList, submitForm, toast, trackForms } from '../core/ui.js';
import { can, session } from '../core/state.js';
import { listUrl } from '../core/filters.js';
import { tr } from '../core/language.js';
import { Calls } from '../models/calls.js';
import { callPage, callsPage, cancelForm, confirmForm, dayOffChip, hoursPage, hoursPreview, proposeForm, rangeRow, viewOf } from '../views/calls.js';
import { CHANNELS, CallProblem, LIMITS, PROBLEMS, SCHOOL_ZONE, cleanHours, firstChoices, schoolMoment, slotsOf } from '../../js/call-rules.js';

// Cuántas esperan al equipo: lo escribe app.js en el menú.
let onCount = null;
let polling = 0;
let onScreen = null; // la lista que está a la vista, para ponerla al día
let known = ''; // los números de la última vez
const countCalls = (counts) => { known = JSON.stringify(counts); onCount?.(counts.waiting); };
const refreshCount = () => Calls.counts().then(countCalls, () => null /* sin el número, el menú funciona igual */);
export function watchCalls(listener) {
    if (!can('calls')) return;
    if (!onCount) Calls.onOtherTab(() => { refreshCount(); onScreen?.(); });
    onCount = listener;
    refreshCount();
    clearInterval(polling);
    // Con la pestaña a la vista se revisa cada minuto: una llamada pedida para hoy no puede esperar a que se recargue la página.
    polling = setInterval(async () => {
        if (document.hidden || !can('calls')) return;
        const before = known;
        await refreshCount();
        if (known !== before) onScreen?.();
    }, 60_000);
}

// ---------- Acciones ----------

const datesOf = (data) => [0, 1, 2].filter((index) => data[`day${index}`] || data[`time${index}`]).map((index) => {
    const [day, time] = [data[`day${index}`], data[`time${index}`]];
    if (!day || !time) throw Object.assign(new Error(tr('Completa el día y la hora de cada opción.', 'Fill in the day and time of each option.')), { details: { field: day ? `time${index}` : `day${index}` } });
    return schoolMoment(day, time);
});
const loadHours = () => Calls.hours();
const freeDates = (slots) => firstChoices(slots, SCHOOL_ZONE);

async function openConfirm(call, team, done) {
    const link = call.channel === 'video' && !call.link ? (await loadHours()).hours.link : '';
    const edit = call.status === 'confirmed';
    dialog(confirmForm(call, { team, me: session.me.id, link }), {
        onSubmit: async (data) => {
            const start = edit ? datesOf(data)[0] : data.start;
            if (edit && !start) throw Object.assign(new Error(tr(...PROBLEMS.start)), { details: { field: 'day0' } });
            const answer = await Calls.change(call, 'confirm', { start: start === call.start ? undefined : start, link: data.link, message: data.message, assigned_to: data.assigned_to });
            toast(edit ? tr('Llamada guardada.', 'Call saved.') : tr('Llamada confirmada. La persona ya lo ve en su campus.', 'Call confirmed. The person can see it in their campus.'));
            done(answer);
        }
    });
}
async function openPropose(call, team, done) {
    const { slots, hours } = await loadHours();
    dialog(proposeForm({ call, name: call.name, dates: call.status === 'proposed' ? call.options : freeDates(slots), team, me: session.me.id, link: hours.link }), {
        onSubmit: async (data) => {
            const answer = await Calls.change(call, 'propose', { options: datesOf(data), message: data.message, link: data.link, assigned_to: data.assigned_to });
            toast(tr('Fechas enviadas. Te avisamos aquí cuando elija una.', 'Times sent. You’ll see it here when they choose one.'));
            done(answer);
        }
    });
}
const openCancel = (call, done) => dialog(cancelForm(call), { onSubmit: async ({ reason }) => { const answer = await Calls.change(call, 'cancel', { reason }); toast(tr('Llamada cancelada. La persona recibe el aviso.', 'Call canceled. The person will be notified.')); done(answer); } });

// Desde una conversación del chat: propone una llamada, o abre la que ya tiene pendiente.
export async function suggestCall({ chat, name }) {
    const [{ call, team }, { slots, hours }] = await Promise.all([Calls.ofChat(chat), loadHours()]);
    if (call) { toast(tr(`${name} ya tiene una llamada pendiente.`, `${name} already has a call pending.`), false, 'info'); goTo(`#/llamadas/${encodeURIComponent(call.id)}`); return; }
    const box = dialog(proposeForm({ name, dates: freeDates(slots), team, me: session.me.id, channels: hours.channels, link: hours.link }), {
        onSubmit: async (data) => {
            const answer = await Calls.propose({ chat, options: datesOf(data), topic: data.topic, channel: data.channel, message: data.message, link: data.channel === 'video' ? data.link : '', assigned_to: data.assigned_to });
            countCalls(answer.counts);
            toast(tr(`Fechas enviadas a ${name}.`, `Times sent to ${name}.`));
        }
    });
    // Una llamada por teléfono no lleva enlace.
    const [channel, link] = [box.querySelector('[name="channel"]'), box.querySelector('[name="link"]').closest('.adm-field')];
    const fit = () => { link.hidden = channel.value !== 'video'; };
    channel.addEventListener('change', fit);
    fit();
}

function bindCards(el, find, reload) {
    const done = ({ counts }) => { countCalls(counts); reload(); };
    el.addEventListener('click', (event) => {
        const button = event.target.closest('[data-call]');
        const found = button && find(button.dataset.id);
        if (!found) return;
        const { call, team } = found;
        const action = button.dataset.call;
        if (action === 'confirm' || action === 'edit') busy(button, () => openConfirm(call, team, done));
        else if (action === 'propose') busy(button, () => openPropose(call, team, done));
        else if (action === 'cancel') openCancel(call, done);
        else busy(button, async () => { done(await Calls.change(call, action)); toast(action === 'done' ? tr('Marcada como hecha.', 'Marked as done.') : tr('Marcada: no se hizo.', 'Marked: it didn’t happen.')); });
    });
}

// ---------- Páginas ----------

export async function index({ el, query }) {
    const slug = query.get('ver') ?? '';
    if (viewOf(slug)[1] === 'hours') return hoursScreen(el);
    startList(el, tr('Llamadas', 'Calls'));
    const q = (query.get('q') ?? '').trim();
    const load = () => Calls.list({ view: viewOf(slug)[1], q, page: Number(query.get('page')) || 1 });
    let data = await load();
    countCalls(data.counts);
    const html = () => callsPage({ data, slug, q });
    el.innerHTML = html();
    const reload = async () => {
        if (!el.isConnected) { if (onScreen === reload) onScreen = null; return; }
        try { data = await load(); } catch (error) { fail(error); return; }
        if (!el.isConnected) return;
        countCalls(data.counts);
        redraw(el, html(), ['.adm-chips', '#call-list']);
    };
    onScreen = reload;
    bindRowMenus(el);
    bindCards(el, (id) => { const call = [...data.calls, ...(data.dropped ?? [])].find((item) => item.id === id); return call && { call, team: data.team }; }, reload);
    el.querySelector('.call-search')?.addEventListener('submit', (event) => { event.preventDefault(); goTo(listUrl('llamadas', Object.fromEntries(new FormData(event.target)))); });
    return undefined;
}

// Una sola: desde la agenda del equipo o desde el chat.
export async function show({ el, id }) {
    let data = await Calls.find(id);
    el.innerHTML = callPage(data.calls[0]);
    const reload = async () => {
        if (!el.isConnected) { if (onScreen === reload) onScreen = null; return; }
        try { data = await Calls.find(id); } catch (error) { fail(error); return; }
        if (el.isConnected) redraw(el, callPage(data.calls[0]), ['#call-list']);
    };
    onScreen = reload;
    bindRowMenus(el);
    bindCards(el, () => ({ call: data.calls[0], team: data.team }), reload);
}

// ---------- Horario ----------

// Lo que hay escrito en el formulario, con la forma de site/js/call-rules.js → cleanHours.
export function readHours(form) {
    const value = (name) => form.elements[name].value;
    const week = Object.fromEntries([...form.querySelectorAll('[data-weekday]')].map((row) => [row.dataset.weekday, [...row.querySelectorAll('[data-range]')].map((range) => [...range.querySelectorAll('input')].map((input) => input.value.slice(0, 5)))]));
    return {
        open: form.elements.open.checked, week, duration: Number(value('duration')), notice: Number(value('notice')), ahead: Number(value('ahead')), capacity: Number(value('capacity')), channels: CHANNELS.filter((channel) => form.elements[channel].checked),
        link: value('link').trim(), confirm: value('confirm'), closed: [...form.querySelectorAll('[data-off]')].map((item) => item.dataset.off)
    };
}

async function hoursScreen(el) {
    onScreen = null;
    let [{ hours, updated_at: updatedAt, example, slots }, counts] = await Promise.all([Calls.hours(), Calls.counts()]);
    countCalls(counts);
    // La primera vez «Publicar el horario» sale marcado: con guardar las horas ya se pueden elegir. Sin horas, no deja publicarlo.
    let first = !updatedAt && !example && !hours.open;
    if (first) hours = { ...hours, open: true };
    let turn = 100; // número de cada rango que se agrega: los nombres de los campos no se repiten
    const form = () => el.querySelector('#call-hours');
    const touched = () => form().dispatchEvent(new Event('input', { bubbles: true }));
    const preview = () => {
        const written = readHours(form());
        let next = { blank: !Object.values(written.week).some((ranges) => ranges.length) };
        if (!next.blank) {
            try { const read = cleanHours(written); next = { open: read.open, slots: slotsOf({ ...read, open: true }) }; } catch (error) {
                if (!(error instanceof CallProblem)) throw error;
                next = { problem: tr(...PROBLEMS[error.code]) };
            }
        }
        el.querySelector('#call-preview').innerHTML = hoursPreview(next);
    };
    // Con el horario publicado, las horas libres vienen del servidor, sin las ya ocupadas. Si no, se calculan con lo que hay en el formulario.
    const draw = () => { el.innerHTML = hoursPage({ hours, example, counts, slots }); trackForms(el); if (first || !hours.open) preview(); };
    draw();
    const add = (day, range) => { day.querySelector('.call-dayoff').insertAdjacentHTML('beforebegin', rangeRow(day.dataset.weekday, turn += 1, range)); return [...day.querySelectorAll('[data-range]')].at(-1); };
    el.addEventListener('input', preview);
    el.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const day = button.closest('[data-weekday]');
        if (button.matches('[data-range-add]')) {
            const taken = [...day.querySelectorAll('[data-range]')];
            if (taken.length >= LIMITS.ranges) { toast(tr(...PROBLEMS.ranges_many), true); return; }
            // Con la mañana puesta, lo que sigue suele ser la tarde.
            add(day, taken.length ? ['14:00', '17:00'] : ['09:00', '12:00']).querySelector('input').focus();
        } else if (button.matches('[data-range-remove]')) { button.closest('[data-range]').remove(); day.querySelector('[data-range-add]').focus(); } else if (button.matches('[data-copy-monday]')) {
            const monday = readHours(form()).week[1];
            for (const row of form().querySelectorAll('[data-weekday]')) if (Number(row.dataset.weekday) > 1 && Number(row.dataset.weekday) < 6) { row.querySelectorAll('[data-range]').forEach((range) => range.remove()); monday.forEach((range) => add(row, range)); }
            toast(tr('Listo: de martes a viernes quedó como el lunes.', 'Done: Tuesday to Friday now match Monday.'));
        } else if (button.matches('[data-off-add]')) {
            const input = el.querySelector('[data-off-date]');
            if (!input.value) { input.focus(); return; }
            if (!el.querySelector(`[data-off="${CSS.escape(input.value)}"]`)) el.querySelector('[data-offs]').insertAdjacentHTML('beforeend', dayOffChip(input.value));
            input.value = '';
            input.focus();
        } else if (button.matches('[data-off-remove]')) { button.closest('[data-off]').remove(); el.querySelector('[data-off-date]').focus(); } else return;
        touched();
    });
    el.addEventListener('submit', async (event) => {
        event.preventDefault();
        const saved = await submitForm(event.target, async () => {
            const next = readHours(form());
            if (!(next.capacity >= 1 && next.capacity <= LIMITS.capacity && Number.isInteger(next.capacity))) throw Object.assign(new Error(tr(`«Llamadas a la vez» va de 1 a ${LIMITS.capacity}.`, `“Calls at the same time” goes from 1 to ${LIMITS.capacity}.`)), { details: { field: 'capacity' } });
            const answer = await Calls.saveHours(next, updatedAt);
            ({ hours, updated_at: updatedAt, slots } = answer);
            [example, first] = [false, false];
        });
        if (!saved || !el.isConnected) return;
        draw();
        if (hours.open) toast(tr('Horario guardado y publicado.', 'Hours saved and published.'));
        else toast(tr('Horario guardado, pero sin publicar. Marca «Publicar el horario» para que los estudiantes puedan elegir.', 'Hours saved but not published. Tick “Publish hours” so students can choose a time.'), false, 'info');
    });
}
