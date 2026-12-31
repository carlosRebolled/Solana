// Calendario del campus (#calendar): lo que cada persona agrega, las tareas con su fecha, las llamadas, la apertura de los cursos
// reservados, los avisos del equipo, los días en que se estudió y el plan de estudio. No inventa fechas: si la de un curso todavía
// es estimada, lo dice. Cómo se ve cada fecha va en campus-calendar-views.js; la ventana para agregar, en campus-planner-form.js.
import { backend, saleState, findCourse } from './data.js';
import { zoneName } from './call-rules.js';
import { $, tr, esc, courseText } from './ui.js';
import { calm } from './motion.js';
import { schoolToday } from './course-sale.js';
import { inTeam } from './campus-space.js';
import { readActivity, readPrefs, savePrefs, dayKey } from './campus-activity.js';
import { saveFile } from './save-file.js';
import { icsText, icsMoment, fold } from './calendar-file.js';
import { ask } from './ask.js';
import { atNoon, day, capital, count, addDays, emptyBox, accessOf } from './campus-kit.js';
import { plate } from './campus-plate.js';
import { STAMP_PLACES } from './stamp-places.js';
import { extraDates } from './campus-dates.js';
import { joinDots } from './campus-work-kit.js';
import { startCoursework, pendingWork, titleOf, courseTitle as workCourse } from './coursework.js';
import { KIND_NAMES } from './coursework-rules.js';
import { PLANNER_KEY, readEntries, findEntry, undoLast, canUndo } from './campus-planner.js';
import { occurrences, nextTime, isDone, repeatRule, shiftDay } from './planner-rules.js';
import { KINDS, GROUPS, setupViews, sign, clock, inDays, fullDay, spoken, chip, card, row as plainRow, studiedRow, legend, addButton, icsButton, isOwn, toneOf } from './campus-calendar-views.js';
import { isPhone } from './campus-celular.js';
import { setupPlannerForm, openForm, closeForm, formOpen, formDirty, showBeside, removeOwn, markOwn, moveOwn } from './campus-planner-form.js';

const DAY = /^\d{4}-\d\d-\d\d$/;
const pad = (n) => String(n).padStart(2, '0');
const monthKey = ([year, month]) => `${year}-${pad(month + 1)}`;
const mondayOf = (key) => shiftDay(key, -((atNoon(key).getDay() + 6) % 7));

let tools = null; // { icon, toast, items, calendarSources }
let context = { items: [], events: [], problem: false };
let shown = null; // [año, mes]
let week = null; // el lunes de la semana a la vista
let selected = null; // día elegido
let focused = null; // el único día del mes al que se llega con Tab (los demás, con las flechas)
let asked = ''; // el día que pidió la dirección (#calendar/2027-01-30), para atenderlo una sola vez
let draft = null; // plan escrito y sin guardar: se conserva si la vista se vuelve a dibujar o se pasa a otra sección
let ghost = null; // lo que se está escribiendo en la ventana, que ya se ve en su día
let earlier = false; // en la lista del mes de hoy, si se muestran los días que ya pasaron
let trayOpen = false; // «Por hacer», completa

// Lo que cada quien eligió ver se recuerda con sus demás preferencias del campus.
const VIEWS = ['month', 'week', 'list'];
const view = () => (VIEWS.includes(readPrefs().calendarView) ? readPrefs().calendarView : 'month');
const hidden = () => (Array.isArray(readPrefs().calendarHide) ? readPrefs().calendarHide.filter((id) => GROUPS[id]) : []);
const visible = (event) => !hidden().includes(KINDS[event.kind][2]);

// ── Fechas ──
// La hora de un aviso es de Costa Rica (UTC−6 todo el año): se muestra en la de este dispositivo.
const moment = (date, time) => new Date(`${date}T${time}:00-06:00`);
const timeOf = (time) => { const [hour, minute] = time.split(':').map(Number); return clock(new Date(2026, 0, 1, hour, minute)); };
const byTime = (a, b) => a.date.localeCompare(b.date) || (a.at ?? 0) - (b.at ?? 0);

export function calendarEvents(items, { certificates = [], notices = [] } = {}) {
    const list = [];
    const today = schoolToday();
    for (const { id, course, text } of items) {
        const state = saleState(course);
        if (!course.launchDate || course.launchDate < today || state === 'available') continue;
        list.push({ id: `abre-${id}`, date: course.launchDate, title: text.title, href: `#course/${id}`, ...(state === 'presale'
            ? { kind: 'launch', text: tr('Ese día se abren sus clases, a la medianoche de Costa Rica.', 'Its lessons open that day, at midnight in Costa Rica.') }
            : { kind: 'estimate', text: tr('Todavía no es segura: puede cambiar.', 'It is not final yet: it may change.') }) });
    }
    for (const { id, text, course } of items) if (accessOf(id)?.at) list.push({ id: `matricula-${id}`, date: dayKey(accessOf(id).at), kind: 'enrolled', title: text.title, text: tr('Este curso entró en tu cuenta.', 'This course was added to your account.'), href: course.lessons.length ? `#course/${id}` : '#courses' });
    for (const cert of certificates) if (!cert.revoked) list.push({ id: `certificado-${cert.folio}`, date: dayKey(new Date(cert.issuedAt)), kind: 'certificate', title: tr(cert.titleEs, cert.titleEn || cert.titleEs), text: `${tr('Folio', 'Number')} ${cert.folio}`, href: '#certificates' });
    for (const notice of notices) {
        if (!DAY.test(notice.eventOn ?? '')) continue;
        const at = notice.eventTime ? moment(notice.eventOn, notice.eventTime) : null;
        list.push({ id: `aviso-${notice.id}`, date: at ? dayKey(at) : notice.eventOn, at, kind: 'team', title: tr(notice.titleEs, notice.titleEn || notice.titleEs), text: tr(notice.bodyEs, notice.bodyEn || notice.bodyEs), href: notice.link?.replace(/^\.\/campus\.html(?=#)/, '') ?? '' });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? 0) - (b.at ?? 0));
}

// Semanas de un mes (0 a 11), de lunes a domingo como en «Tu semana».
export function monthWeeks(year, month) {
    const before = (new Date(year, month, 1).getDay() + 6) % 7;
    const weeks = Math.ceil((before + new Date(year, month + 1, 0).getDate()) / 7);
    return Array.from({ length: weeks }, (_, row) => Array.from({ length: 7 }, (_, column) => {
        const date = new Date(year, month, 1 - before + row * 7 + column);
        return { key: dayKey(date), number: date.getDate(), weekday: date.getDay(), outside: date.getMonth() !== month };
    }));
}

// ── Plan de estudio ── vive en las preferencias del campus, que ya se guardan en la cuenta. Cada curso va en su propia
// preferencia («plan:campo»): así, si se cambian dos desde dos dispositivos, se conservan los dos cambios.
const ALL = '*'; // «Todos mis cursos»
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const LENGTHS = [15, 20, 30, 45, 60, 90, 120];
const cleanPlan = (course, plan) => ({
    course, days: WEEK.filter((value) => Array.isArray(plan?.days) && plan.days.includes(value)),
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(plan?.time) ? plan.time : '19:00', minutes: LENGTHS.includes(plan?.minutes) ? plan.minutes : 30,
    // «Quiero terminar a más tardar el…»: opcional y solo de la persona (los cursos no tienen fecha de entrega).
    ...(DAY.test(plan?.until ?? '') && !Number.isNaN(atNoon(plan.until).getTime()) ? { until: plan.until } : {})
});
const storePlan = ({ course, ...plan }) => savePrefs({ [`plan:${course}`]: plan });
export const readPlans = () => Object.entries(readPrefs()).filter(([key, plan]) => key.startsWith('plan:') && plan).map(([key, plan]) => cleanPlan(key.slice(5), plan)).filter((plan) => plan.days.length);

// El plan que se perdería al salir del campus (campus.js pregunta antes). Elegir otro curso sin cambiar nada no cuenta.
export const planDraft = {
    get: () => (draft && JSON.stringify(draft) !== JSON.stringify(readPlans().find((plan) => plan.course === draft.course) ?? cleanPlan(draft.course, null)) ? draft : null),
    set(plan) { draft = plan; },
    save(plan) { const saved = storePlan(plan); if (saved) draft = null; return saved; }
};
const unsavedText = () => (planDraft.get() ? tr('Tienes cambios sin guardar.', 'You have unsaved changes.') : '');

// Cursos que se pueden planear: les falta alguna clase y ya abrieron, o tienen día seguro de apertura.
const pending = (item) => item.total - item.completed;
const plannable = (items) => items.filter((item) => pending(item) > 0 && (!tools.opensText(item.course) || saleState(item.course) === 'presale'));
const startOf = (item) => (tools.opensText(item.course) && item.course.launchDate > dayKey() ? item.course.launchDate : dayKey());
const planTitle = (plan) => (plan.course === ALL ? tr('Todos mis cursos', 'All my courses') : findCourse(plan.course) ? courseText(findCourse(plan.course)).title : tr('Curso no disponible por ahora', 'Course not available right now'));
// Los planes que siguen en marcha, con el día desde el que cuentan.
function livePlans(items = context.items) {
    const open = plannable(items);
    return readPlans().map((plan) => {
        const own = plan.course === ALL ? open : open.filter((item) => item.id === plan.course);
        return own.length ? { ...plan, title: planTitle(plan), from: own.map(startOf).sort()[0], pending: own.reduce((sum, item) => sum + pending(item), 0) } : null;
    }).filter(Boolean);
}
const plansOn = (key, plans = livePlans()) => plans.filter((plan) => key >= plan.from && plan.days.includes(atNoon(key).getDay()));
// Los siguientes `total` días de un plan, desde `from`.
function planDays({ days, from }, total) {
    const list = [];
    for (let key = from; list.length < total && days.length; key = dayKey(addDays(key, 1))) if (days.includes(atNoon(key).getDay())) list.push(key);
    return list;
}
// La próxima sesión: la de hoy solo si su hora no ha pasado.
const nextSession = (plan, now = new Date()) => planDays(plan, 2).find((key) => new Date(`${key}T${plan.time}`) > now) ?? null;
/** Lo que «Días de estudio» (campus-days.js) cuenta del plan: la próxima sesión, los días elegidos y las sesiones de `keys`. */
export function studySessions(items, keys) {
    const plans = livePlans(items);
    const at = (plan, key) => new Date(`${key}T${plan.time}`);
    const [next] = plans.map((plan) => ({ plan, key: nextSession(plan) })).filter((entry) => entry.key).map(({ plan, key }) => ({ date: at(plan, key), minutes: plan.minutes, title: plan.title })).sort((a, b) => a.date - b.date);
    const monday = keys[0];
    return {
        next: next ?? null,
        weekdays: WEEK.filter((value) => plans.some((plan) => plan.days.includes(value))).map((value) => addDays(monday, (value + 6) % 7)),
        on: new Map(keys.flatMap((key) => plans.filter((plan) => key >= plan.from && plan.days.includes(atNoon(key).getDay())).map((plan) => [key, at(plan, key)])))
    };
}

// ── Meta con fecha ── cada plan en marcha con su fecha, como un día más del calendario.
const goalText = (total) => tr(`${total === 1 ? 'Te falta 1 clase' : `Te faltan ${total} clases`}. Es una meta tuya: si la fecha pasa, no pierdes nada.`,
    `${total} ${total === 1 ? 'lesson' : 'lessons'} left. This is your own goal: nothing is lost if the date passes.`);
const goalEvents = (items) => livePlans(items).filter((plan) => plan.until).map((plan) => ({ id: `meta-${plan.course === ALL ? 'general' : plan.course}`, date: plan.until, kind: 'goal', title: plan.title, text: goalText(plan.pending), href: plan.course === ALL ? '#courses' : `#course/${plan.course}` }));
// Para «Tu semana», en Inicio: la meta que vence primero, { title, date, left, late }, o null. Las clases que faltan son las de hoy.
export function studyGoal(items) {
    const open = plannable(items);
    const goals = readPlans().filter((plan) => plan.until).map((plan) => {
        const own = plan.course === ALL ? open : open.filter((item) => item.id === plan.course);
        return own.length ? { title: planTitle(plan), date: plan.until, left: own.reduce((sum, item) => sum + pending(item), 0), late: plan.until < dayKey() } : null;
    }).filter(Boolean);
    return goals.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

// ── Todo junto ──
// Una vez de algo propio, como una fecha más. La hora es la de la pared: la misma en cualquier zona.
const ownEvent = ({ entry, date, done }) => ({
    id: `own-${entry.id}`, entry, date, kind: entry.kind, title: entry.title, text: entry.text ?? '', href: '', done,
    at: entry.time ? new Date(`${date}T${entry.time}`) : null, end: entry.end ? new Date(`${date}T${entry.end}`) : null
});
// Las tareas y las llamadas las traen sus partes (campus-dates.js). Una con un tipo o un día que no se conoce no rompe el calendario.
const brought = () => extraDates().filter((event) => event && KINDS[event.kind] && DAY.test(event.date ?? '')).map((event) => ({ ...event, id: String(event.id), at: event.at ? new Date(event.at) : null, end: event.end ? new Date(event.end) : null, text: event.text ?? '', href: event.href ?? '' }));
const session = (plan, date) => ({ id: `plan:${plan.course}`, date, at: new Date(`${date}T${plan.time}`), end: null, kind: 'plan', title: plan.title, text: `${plan.minutes} min`, href: plan.course === ALL ? '#courses' : `#course/${plan.course}` });
// Todo lo que cae entre dos días, los dos incluidos: { día: [fechas] }. Primero lo de todo el día y después por hora.
function agendaOf(from, to) {
    const plans = livePlans();
    const list = [...context.events, ...goalEvents(), ...brought()].filter((event) => event.date >= from && event.date <= to);
    list.push(...occurrences(readEntries(), from, to).map(ownEvent));
    for (let key = from; plans.length && key <= to; key = shiftDay(key, 1)) for (const plan of plansOn(key, plans)) list.push(session(plan, key));
    const days = new Map();
    const off = hidden();
    for (const event of list.filter((entry) => !off.includes(KINDS[entry.kind][2])).sort(byTime)) days.set(event.date, [...days.get(event.date) ?? [], event]);
    return days;
}
// Lo que viene: de lo que se repite, solo la próxima vez que falta. Lo que ya se hizo o terminó no sale.
function ahead(events = context.events, items = context.items) {
    const [today, now] = [dayKey(), new Date()];
    const next = (entry) => { let date = nextTime(entry, today); while (date && isDone(entry, date)) date = nextTime(entry, shiftDay(date, 1)); return date ? [ownEvent({ entry, date, done: false })] : []; };
    return [...events, ...goalEvents(items), ...brought(), ...readEntries().flatMap(next)]
        .filter((event) => AHEAD.has(event.kind) && event.date >= today && !event.done && !(event.end && event.end < now))
        .concat(livePlans(items).map((plan) => ({ plan, date: nextSession(plan) })).filter((entry) => entry.date).map(({ plan, date }) => session(plan, date)))
        .sort(byTime);
}
/**
 * Las próximas `total` fechas, para el inicio del campus: tareas por entregar, llamadas, aperturas, avisos, lo propio y la próxima
 * sesión de cada plan. Cada una trae { id, kind, date, at, end, title, text, href, link, late } y, listos para mostrar, `name`
 * (el tipo escrito), `icon` (SVG), `tone` (su color) y `when` («mañana»). `title` y `text` van sin escapar.
 */
export function nextDates(total, items = tools.items()) {
    return ahead(calendarEvents(items, tools.calendarSources()), items).slice(0, total)
        .map((event) => ({ ...event, href: event.href || `#calendar/${event.date}`, name: KINDS[event.kind][1](), icon: sign(KINDS[event.kind][0]), tone: toneOf(event), when: inDays(event.date) }));
}
// «Por hacer»: lo que se pasó de su día y las tareas que no tienen fecha.
function trayItems() {
    const today = dayKey();
    const late = brought().filter((event) => ['assignment', 'lesson'].includes(event.kind) && event.late && !event.done && event.date < today);
    const overdue = readEntries().filter((entry) => entry.kind === 'todo' && !entry.repeat && entry.date < today && !isDone(entry, entry.date)).map((entry) => ownEvent({ entry, date: entry.date, done: false }));
    const undated = pendingWork().filter((item) => !item.dueOn).map((item) => ({ id: `assignment:${item.id}`, date: '', at: null, kind: 'assignment', title: titleOf(item), text: workCourse(item.course), work: item.kind, href: `#assignment/${item.id}` }));
    return [...[...late, ...overdue].sort(byTime), ...undated].filter(visible);
}

// ── Archivo .ics ── lo arma el navegador; cada persona lo abre con el calendario que ya usa.
const WEEKS_OUT = 12;
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
// Los avisos y las llamadas con hora van en hora universal. El plan y lo propio van sin zona: «a las 7 p. m.» sigue siéndolo si la
// persona viaja.
export function icsFile(events, plans = [], { site = new URL('./', location.href).href, now = new Date() } = {}) {
    const compact = (key) => key.replaceAll('-', '');
    const wall = (date, time) => `${compact(date)}T${time.replace(':', '')}00`;
    const alarm = ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(tr('Recordatorio de Solara', 'Solara reminder'))}`, 'TRIGGER:-PT30M', 'END:VALARM'];
    const entry = (id, start, title, text, href, extra = []) => ['BEGIN:VEVENT', `UID:${id}@solarafieldschool.com`, `DTSTAMP:${icsMoment(now)}`, ...start, `SUMMARY:${icsText(title)}`, ...(text ? [`DESCRIPTION:${icsText(text)}`] : []), `URL:${site}campus.html${href || '#calendar'}`, ...extra, 'END:VEVENT'];
    const wholeDay = (date) => [`DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${compact(shiftDay(date, 1))}`];
    const own = ({ entry: item, date }) => entry(`own-${item.id}`, [
        ...(item.time ? [`DTSTART:${wall(date, item.time)}`, ...(item.end ? [`DTEND:${wall(date, item.end)}`] : [])] : wholeDay(date)),
        ...(item.repeat ? [repeatRule(item)] : []),
        ...(item.skip ?? []).filter((key) => key > date).map((key) => (item.time ? `EXDATE:${wall(key, item.time)}` : `EXDATE;VALUE=DATE:${compact(key)}`))
    ], item.title, item.text ?? '', '', [...(item.kind === 'event' && item.time ? [] : ['TRANSP:TRANSPARENT']), ...(item.time ? alarm : [])]);
    return `${[
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solara//Campus//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Solara',
        ...events.flatMap((event) => (event.entry ? own(event) : entry(event.id, event.at ? [`DTSTART:${icsMoment(event.at)}`, ...(event.end ? [`DTEND:${icsMoment(event.end)}`] : [])] : wholeDay(event.date),
            `${KINDS[event.kind][1]()}: ${event.title}`, event.text, event.href, [...(event.link ? [`LOCATION:${icsText(event.link)}`] : []), ...(event.kind === 'call' ? [] : ['TRANSP:TRANSPARENT']), ...(event.at ? alarm : [])]))),
        ...plans.flatMap((plan) => entry(`plan-${plan.course === ALL ? 'general' : plan.course}`, [`DTSTART:${wall(planDays(plan, 1)[0], plan.time)}`, `DURATION:PT${plan.minutes}M`,
            `RRULE:FREQ=WEEKLY;COUNT=${plan.days.length * WEEKS_OUT};BYDAY=${plan.days.map((value) => DAY_CODES[value]).join(',')}`], `${tr('Estudiar en Solara', 'Study with Solara')}: ${plan.title}`,
        tr('Tu plan de estudio del campus.', 'Your campus study plan.'), plan.course === ALL ? '#courses' : `#course/${plan.course}`, alarm)),
        'END:VCALENDAR'
    ].map(fold).join('\r\n')}\r\n`;
}
// Una fecha estimada o una llamada por confirmar no se exportan: en el teléfono parecerían seguras.
const EXPORTED = new Set(['launch', 'team', 'goal', 'assignment', 'lesson', 'due', 'ready', 'teamnote', 'teamevent', 'teamcall', 'call', 'note', 'event', 'todo', 'outing']);
const AHEAD = new Set([...EXPORTED, 'estimate']);
const sure = (event) => EXPORTED.has(event.kind) && !event.pending;
function exportDates(what) {
    const events = ahead().filter((event) => sure(event) && (what === 'all' || event.id === what));
    const plans = livePlans().filter((plan) => what === 'all' || `plan:${plan.course}` === what);
    if (!events.length && !plans.length) {
        tools.toast(tr('Todavía no hay fechas para llevar. Agrega algo tuyo o elige tus días de estudio y vuelve a intentarlo.', 'There are no dates to add yet. Add something of your own or choose your study days and try again.'));
        $('plan-form')?.scrollIntoView({ block: 'center' });
        $('plan-form')?.querySelector('input[name="days"]')?.focus({ preventScroll: true });
        return;
    }
    const name = what === 'all' ? tr('calendario', 'calendar') : (events[0]?.id ?? `plan-${plans[0].course}`).replace(/[^\w-]+/g, '') || 'plan';
    saveFile(new Blob([icsFile(events, plans)], { type: 'text/calendar;charset=utf-8' }), `solara-${name}.ics`);
    tools.toast(tr('Archivo descargado. Ábrelo para agregar las fechas a tu calendario.', 'File downloaded. Open it to add the dates to your calendar.'), { tone: 'done' });
}

// ── Vista ──
const studied = (entry) => Boolean(entry) && (entry.lessons > 0 || entry.seconds >= 30);
const studyFacts = (entry) => [entry.lessons > 0 && count(entry.lessons, 'clase completada', 'clases completadas', 'lesson completed', 'lessons completed'), entry.seconds >= 30 && `${Math.max(1, Math.round(entry.seconds / 60))} min ${tr('de video', 'of video')}`].filter(Boolean);
// La actividad de estudio, salvo que se haya apagado en la leyenda.
const activityShown = () => (hidden().includes('studied') ? {} : readActivity());
const monthTitle = () => (view() === 'week'
    ? capital(new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(atNoon(week), addDays(week, 6)))
    : capital(day(`${monthKey(shown)}-01`, { month: 'long', year: 'numeric' })));

// El botón de un día, en el mes y en la semana: a él llega el teclado, y su etiqueta dice todo lo que tiene.
function dayButton(key, events, active, content) {
    const facts = [key === dayKey() && tr('hoy', 'today'), ...events.map(spoken), active && tr('estudiaste', 'you studied')].filter(Boolean);
    return `<button type="button" data-cal-day="${key}" tabindex="${key === focused ? 0 : -1}" aria-pressed="${key === selected}" aria-describedby="cal-keys" aria-label="${esc(`${day(key, { weekday: 'long', day: 'numeric', month: 'long' })}${facts.length ? `: ${facts.join(', ')}` : ''}`)}">${content}</button>`;
}
const keepFocus = (keys) => { if (!keys.includes(focused)) focused = [selected, dayKey()].find((key) => keys.includes(key)) ?? keys[0]; };

function monthGrid() {
    const weeks = monthWeeks(...shown);
    const all = weeks.flat();
    const [activity, days, today] = [activityShown(), agendaOf(all[0].key, all.at(-1).key), dayKey()];
    keepFocus(all.filter((entry) => !entry.outside).map((entry) => entry.key));
    return `<table class="cal-grid" aria-labelledby="cal-title" style="--weeks:${weeks.length}"><thead><tr>${weeks[0].map(({ key }) => `<th scope="col" abbr="${day(key, { weekday: 'long' })}">${day(key, { weekday: 'short' }).replace('.', '')}</th>`).join('')}</tr></thead>
        <tbody>${weeks.map((row) => `<tr>${row.map(({ key, number, outside }) => {
        const events = days.get(key) ?? [];
        const active = studied(activity[key]);
        return `<td data-cal-cell="${key}"${outside ? ' data-outside' : ''}${key === today ? ' data-today' : ''}${key < today ? ' data-past' : ''}>${dayButton(key, events, active, `<span class="cal-number">${number}</span>`)}
            <span class="cal-events" aria-hidden="true"${events.length < 3 ? ' data-few' : ''}>${events.map(chip).join('')}${active ? `<span class="cal-mark is-studied" title="${tr('Estudiaste', 'You studied')}"></span>` : ''}</span></td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
}

function weekBoard() {
    const keys = Array.from({ length: 7 }, (_, index) => shiftDay(week, index));
    const [activity, days, today] = [activityShown(), agendaOf(keys[0], keys[6]), dayKey()];
    keepFocus(keys);
    return `<ol class="cal-week" aria-labelledby="cal-title">${keys.map((key) => {
        const events = days.get(key) ?? [];
        const active = studied(activity[key]);
        return `<li class="cal-col" data-cal-cell="${key}"${key === today ? ' data-today' : ''}${key < today ? ' data-past' : ''}>${dayButton(key, events, active, `<span class="cal-weekday">${day(key, { weekday: 'short' }).replace('.', '')}</span><span class="cal-number">${Number(key.slice(8))}</span>`)}
            <ul class="cal-cards">${events.map(card).join('')}${active ? `<li class="cal-studied">${sign('check')} ${tr('Estudiaste', 'You studied')}</li>` : ''}</ul>${addButton(key, `<span class="sr-only">${esc(tr(`Agregar el ${fullDay(key).toLowerCase()}`, `Add to ${fullDay(key)}`))}</span>`, 'cal-col-add')}</li>`;
    }).join('')}</ol>`;
}

// Los datos de cada fila, sin puntos sueltos en el celular (joinDots en campus-work-kit.js).
const spaced = (html) => html.replace(/(?<=<p class="cal-meta">).*?(?=<\/p>)/s, joinDots);
const row = (event, options) => spaced(plainRow(event, options));
const rowOptions = () => ({ courseTitle: (id) => (findCourse(id) ? courseText(findCourse(id)).title : '') });
const rowOf = (event) => row(event, { ...rowOptions(), exportable: (sure(event) && event.date >= dayKey()) || event.kind === 'plan' });
function dayRows(key, events, activity) { return [...events.map(rowOf), ...(studied(activity[key]) ? [spaced(studiedRow(studyFacts(activity[key])))] : [])]; }

function monthList() {
    const weeks = monthWeeks(...shown).flat().filter((entry) => !entry.outside).map((entry) => entry.key);
    const [activity, days, today] = [activityShown(), agendaOf(weeks[0], weeks.at(-1)), dayKey()];
    const full = weeks.filter((key) => days.has(key) || studied(activity[key]));
    const past = weeks.includes(today) ? full.filter((key) => key < today) : [];
    const list = earlier ? full : full.filter((key) => !past.includes(key));
    const before = past.length ? `<button class="campus-link-btn cal-earlier" type="button" data-cal-earlier data-key="earlier">${earlier ? tr('Ocultar los días que ya pasaron', 'Hide earlier days') : tr(`Mostrar los días que ya pasaron (${past.length})`, `Show earlier days (${past.length})`)}</button>` : '';
    if (!list.length) {
        const next = ahead().filter(visible).find((event) => event.date > weeks.at(-1));
        return `${before}<div class="campus-empty has-plate cal-list-empty">${plate(place())}<div><strong class="plate-title">${past.length ? tr('No queda nada este mes', 'Nothing left this month') : tr('Nada en este mes', 'Nothing in this month')}</strong>
            <p>${next ? tr(`Lo próximo es el ${esc(fullDay(next.date, true).toLowerCase())}: ${esc(next.title)}.`, `Next up is ${esc(fullDay(next.date, true))}: ${esc(next.title)}.`) : tr('Agrega una nota, un evento o un pendiente y sale aquí, junto con tus tareas y las fechas de tus cursos.', 'Add a note, an event or a to-do and it shows up here, next to your assignments and course dates.')}</p>
            <p class="cal-empty-actions">${addButton(weeks.includes(today) ? today : weeks[0], tr('Agregar', 'Add'), 'btn btn-primary btn-small')}${next ? `<button class="btn btn-outline btn-small" type="button" data-cal-show="${next.date}">${tr('Ir a esa fecha', 'Go to that date')}</button>` : ''}</p></div></div>`;
    }
    return `${before}<ol class="cal-list">${list.map((key) => `<li data-cal-cell="${key}"${key === today ? ' data-today' : ''}><h3><span class="cal-list-number" aria-hidden="true">${Number(key.slice(8))}</span><span class="cal-list-day"><time datetime="${key}">${capital(day(key, { weekday: 'long' }))}<span class="sr-only"> ${Number(key.slice(8))}</span></time> <small>${inDays(key)}</small></span></h3><ul class="cal-rows">${dayRows(key, days.get(key) ?? [], activity).join('')}</ul></li>`).join('')}</ol>`;
}
const main = () => ({ month: monthGrid, week: weekBoard, list: monthList }[view()]());

function dayPanel() {
    const activity = activityShown();
    const rows = dayRows(selected, agendaOf(selected, selected).get(selected) ?? [], activity);
    const own = rows.some((html) => html.includes('data-cal-drag'));
    return `<div class="cal-day-head"><h2 id="cal-day-title" tabindex="-1">${fullDay(selected)}</h2><small>${inDays(selected)}</small></div>
        ${rows.length ? `<ul class="cal-rows">${rows.join('')}</ul>` : `<p class="muted cal-none">${selected < dayKey() ? tr('No quedó nada anotado este día.', 'Nothing was recorded on this day.') : tr('No tienes nada para este día.', 'You have nothing on this day.')}</p>`}
        ${addButton(selected)}<p class="cal-hint" id="cal-own-keys"${own ? '' : ' hidden'}>${tr('Para mover lo tuyo, arrástralo a otro día o usa Mayús + flechas.', 'To move your own items, drag them to another day or press Shift + arrow keys.')}</p>`;
}

function trayPanel() {
    const items = trayItems();
    const shownItems = trayOpen ? items : items.slice(0, 3);
    const label = (event) => (event.work ? `${tr(...KIND_NAMES[event.work])} · ${tr('sin fecha', 'no due date')}` : capital(day(event.date, { weekday: 'short', day: 'numeric', month: 'short' })));
    return items.length ? `<div class="cal-day-head"><h2 id="cal-tray-title" tabindex="-1">${tr('Por hacer', 'Still to do')}</h2><small>${items.length}</small></div>
        <ul class="cal-rows">${shownItems.map((event) => row(event, { ...rowOptions(), brief: true, when: label(event) })).join('')}</ul>
        ${items.length > 3 ? `<button class="campus-link-btn" type="button" data-cal-tray data-key="tray" aria-expanded="${trayOpen}">${trayOpen ? tr('Mostrar menos', 'Show less') : tr(`Mostrar ${items.length - 3} más`, `Show ${items.length - 3} more`)}</button>` : ''}` : '';
}

// Lo que viene, día por día. Cuántas caben depende de lo que ya ocupan el día elegido y lo pendiente; la lista las tiene todas.
function agenda() {
    // Lo de hoy no se repite si es el día que ya está abierto arriba.
    const all = ahead().filter(visible);
    const events = selected === dayKey() ? all.filter((event) => event.date > selected) : all;
    const used = (agendaOf(selected, selected).get(selected)?.length ?? 0) + Math.min(3, trayItems().length);
    const rows = events.slice(0, Math.max(3, 7 - used));
    const days = [...new Set(rows.map((event) => event.date))];
    const warning = context.problem ? `<p class="cal-problem" role="status">${tr('No pudimos cargar los avisos del equipo.', 'We couldn’t load the team notices.')} <button class="campus-link-btn" type="button" data-uni-retry>${tr('Volver a intentarlo', 'Try again')}</button></p>` : '';
    if (!days.length) return `${warning}<p class="muted cal-none">${all.length ? tr('Después de hoy no hay más fechas.', 'Nothing else after today.') : tr('No hay fechas por delante. Agrega algo tuyo o elige tus días en «Tu plan de estudio» y aparecerán aquí.', 'There are no dates ahead. Add something of your own or choose your days in “Your study plan” and they will show up here.')}</p>`;
    return `${warning}<ol class="cal-agenda">${days.map((key) => `<li><h3><time datetime="${key}">${fullDay(key, key.slice(0, 4) !== dayKey().slice(0, 4))}</time> <small>${inDays(key)}</small></h3><ul class="cal-rows">${rows.filter((event) => event.date === key).map((event) => row(event, { ...rowOptions(), brief: true, exportable: sure(event) && !isOwn(event) })).join('')}</ul></li>`).join('')}</ol>
        ${events.length > rows.length ? `<button class="campus-link-btn cal-all" type="button" data-cal-view="list" data-key="all">${tr(`Ver ${events.length - rows.length} más en la lista`, `See ${events.length - rows.length} more in the list`)} ${sign('chevronRight')}</button>` : ''}`;
}

// La lámina del mes, como la foto de un calendario de pared: ocupa lo que sobra al lado del mes y no sale si no hay lugar.
const place = () => STAMP_PLACES[(shown[0] * 12 + shown[1]) % STAMP_PLACES.length].file;

const weekdayName = (value, style = 'long') => day(monthWeeks(2024, 0)[0].find((entry) => entry.weekday === value).key, { weekday: style });
const list = (values) => new Intl.ListFormat(tr('es', 'en'), { type: 'conjunction' }).format(values);
// La misma cuenta al revés: si con esos días se llega a la fecha elegida y, si no, qué hace falta.
function goalHint(plan, from, total, end) {
    if (plan.until < dayKey()) return tr('La fecha que elegiste ya pasó. Pon otra cuando quieras, o déjala vacía.', 'The date you chose has passed. Pick another whenever you like, or leave it empty.');
    if (plan.until < from) return tr(`Este curso abre el ${day(from)}, después de la fecha que elegiste.`, `This course opens on ${day(from)}, after the date you chose.`);
    if (end <= plan.until) return tr(`Llegas a tu meta del ${day(plan.until)}.`, `You will make your ${day(plan.until)} goal.`);
    const sessions = (days) => planDays({ days, from }, total).filter((key) => key <= plan.until).length;
    const now = sessions(plan.days);
    const others = WEEK.filter((value) => !plan.days.includes(value));
    const more = others.some((value) => sessions([...plan.days, value]) >= total);
    const each = now ? Math.ceil(total / now) : 0;
    const ways = [more && tr('agrega un día más por semana', 'add one more day a week'), each > 1 && tr(`haz ${each} clases por sesión`, `do ${each} lessons per session`)].filter(Boolean);
    const goal = tr(`Para llegar al ${day(plan.until)}`, `To make it by ${day(plan.until)}`);
    return ways.length ? `${goal}, ${ways.join(tr(' o ', ' or '))}.` : tr(`${goal} hacen falta más días o una fecha más adelante.`, `${goal} you need more days or a later date.`);
}
function planHint(plan) {
    const items = plannable(context.items).filter((item) => plan.course === ALL || item.id === plan.course);
    const total = items.reduce((sum, item) => sum + pending(item), 0);
    if (!plan.days.length || !total) return tr('Elige al menos un día.', 'Choose at least one day.');
    const from = items.map(startOf).sort()[0];
    const end = planDays({ days: plan.days, from }, total).at(-1);
    const text = tr(`${total === 1 ? 'Te falta 1 clase' : `Te faltan ${total} clases`}. Con una por sesión terminarías hacia el ${day(end)}. Es una cuenta aproximada.`,
        `You have ${total} ${total === 1 ? 'lesson' : 'lessons'} left. At one per session you would finish around ${day(end)}. This is an estimate.`);
    return plan.until ? `${text} ${goalHint(plan, from, total, end)}` : text;
}
function planBox() {
    const head = `<div><h2 id="plan-title">${tr('Tu plan de estudio', 'Your study plan')}</h2><p class="campus-sub">${backend ? tr('Elige cuándo quieres estudiar cada curso. Se guarda en tu cuenta y sale en el calendario.', 'Choose when you want to study each course. It is saved to your account and shows on the calendar.')
        : tr('Elige cuándo quieres estudiar cada curso. Se guarda solo en este navegador y sale en el calendario.', 'Choose when you want to study each course. It is saved only in this browser and shows on the calendar.')}</p></div>`;
    const options = plannable(context.items);
    if (!options.length) {
        return `<section class="campus-box cal-plan" id="cal-plan" aria-labelledby="plan-title">${head}${context.items.length
            ? emptyBox(tr('Ahora no tienes clases pendientes que planear.', 'You have no pending lessons to plan right now.'), ...(inTeam() ? ['#courses', tr('Ver mis cursos', 'See my courses')] : ['#catalog', tr('Buscar otro curso', 'Find another course')]))
            : inTeam() ? emptyBox(tr('Cuando te asignen un curso podrás elegir tus días y tu hora de estudio.', 'Once you’re assigned a course you can choose your study days and time.'), '#home', tr('Volver al inicio', 'Back to home'))
            : emptyBox(tr('Cuando te matricules en un curso podrás elegir tus días y tu hora de estudio.', 'Once you enroll in a course you can choose your study days and time.'), '#catalog', tr('Ver el catálogo', 'View the catalog'))}</section>`;
    }
    const plans = readPlans();
    const choices = [...options.map((item) => [item.id, item.text.title]), ...(options.length > 1 ? [[ALL, tr('Todos mis cursos', 'All my courses')]] : [])];
    if (draft && !choices.some(([id]) => id === draft.course)) draft = null;
    const first = choices.find(([id]) => plans.some((plan) => plan.course === id))?.[0] ?? choices[0][0];
    const plan = draft ?? plans.find((entry) => entry.course === first) ?? cleanPlan(first, null);
    return `<section class="campus-box cal-plan" id="cal-plan" aria-labelledby="plan-title">${head}
        ${plans.length ? `<ul class="plan-list">${plans.map((entry) => { const live = livePlans().find((one) => one.course === entry.course); return `<li class="campus-sub-box"><div><strong>${esc(planTitle(entry))}</strong>
            <p class="muted">${joinDots(`${capital(list(entry.days.map((value) => weekdayName(value))))} · ${timeOf(entry.time)} · ${entry.minutes} min${entry.until ? ` · ${tr(`Meta: ${esc(day(entry.until))}`, `Goal: ${esc(day(entry.until))}`)}` : ''}`)}</p>${live ? `<p class="muted">${tr(`Con una clase por sesión terminas hacia el ${day(planDays(live, live.pending).at(-1))}.`, `At one lesson per session you finish around ${day(planDays(live, live.pending).at(-1))}.`)}</p>` : `<p class="muted">${tr('Sin clases pendientes: ya no sale en el calendario.', 'No pending lessons: it no longer shows on the calendar.')}</p>`}</div>
            <p class="cal-actions">${live ? `${icsButton(`plan:${entry.course}`, planTitle(entry))}<button class="campus-link-btn" type="button" data-plan-edit="${esc(entry.course)}">${tools.icon('pencil')} ${tr('Cambiar', 'Change')}<span class="sr-only">: ${esc(planTitle(entry))}</span></button>` : ''}<button class="campus-link-btn" type="button" data-plan-remove="${esc(entry.course)}">${tools.icon('trash')} ${tr('Quitar', 'Remove')}<span class="sr-only">: ${esc(planTitle(entry))}</span></button></p></li>`; }).join('')}</ul>` : ''}
        <form id="plan-form" class="plan-form" novalidate>
            <label class="plan-field">${tr('Curso', 'Course')}<select name="course">${choices.map(([id, title]) => `<option value="${esc(id)}"${id === plan.course ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></label>
            <fieldset class="cal-days" aria-describedby="plan-hint"><legend>${tr('Días', 'Days')}</legend><div>${WEEK.map((value) => `<label class="interest-chip"><input type="checkbox" name="days" value="${value}"${plan.days.includes(value) ? ' checked' : ''}><span>${capital(weekdayName(value))}</span><b class="solo-celular" aria-hidden="true">${capital(weekdayName(value, 'narrow'))}</b></label>`).join('')}</div></fieldset>
            <div class="plan-row"><label class="plan-field">${tr('Hora', 'Time')}<input type="time" name="time" value="${plan.time}" required></label>
                <label class="plan-field">${tr('Duración', 'Length')}<select name="minutes">${LENGTHS.map((n) => `<option value="${n}"${plan.minutes === n ? ' selected' : ''}>${n} min</option>`).join('')}</select></label>
                <label class="plan-field">${tr('Quiero terminar a más tardar el (opcional)', 'I want to finish by (optional)')}<input type="date" name="until" value="${plan.until ?? ''}" min="${dayKey()}"></label></div>
            <p class="muted" id="plan-hint">${planHint(plan)}</p>
            <div class="plan-save"><button class="btn btn-primary btn-small" type="submit">${tr('Guardar plan', 'Save plan')}</button><p class="muted" id="plan-status" role="status">${unsavedText()}</p></div>
        </form></section>`;
}

function zoneNote() {
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
    if (timeZone === 'America/Costa_Rica') return tr('Las fechas y las horas son de Costa Rica, la misma zona de este dispositivo.', 'Dates and times are in Costa Rica time, the same zone as this device.');
    return tr(`Las horas se ven en la de este dispositivo: ${zoneName(new Date(), timeZone)}. Los cursos abren a la medianoche de Costa Rica.`, `Times are shown in this device’s zone: ${zoneName(new Date(), timeZone)}. Courses open at midnight in Costa Rica.`);
}

export function calendarView(items, route, sources) {
    context = { items, events: calendarEvents(items, sources), problem: Boolean(sources.problem) };
    // Se puede llegar a un día concreto: #calendar/2027-01-30.
    if (DAY.test(route.id ?? '') && asked !== route.id && !Number.isNaN(atNoon(route.id).getTime())) {
        asked = route.id;
        selected = dayKey(atNoon(asked));
        reach(selected);
    }
    selected ??= dayKey();
    if (!shown) reach(selected);
    const views = { month: tr('Mes', 'Month'), week: tr('Semana', 'Week'), list: tr('Lista', 'List') };
    // El primer ajuste de fichas y lámina, cuando ya está en la página.
    queueMicrotask(fit);
    requestAnimationFrame(watchSize);
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Calendario', 'Calendar')}</h1>
            <p class="campus-sub"><span class="solo-amplio">${tr('Tus notas, eventos y pendientes, junto a tus tareas, tus llamadas y las fechas de tus cursos.', 'Your notes, events and to-dos, next to your assignments, calls and course dates.')}</span><span class="solo-celular">${tr('Lo tuyo, tus tareas y las fechas de tus cursos.', 'Your own plans, assignments and course dates.')}</span></p></div>
            <div class="uni-actions"><button class="btn btn-outline btn-small" type="button" data-uni-print>${tools.icon('printer')} ${tr('Imprimir', 'Print')}</button>
                <button class="btn btn-outline btn-small" type="button" data-ics="all">${tools.icon('download')} ${tr('Llevar a mi calendario', 'Add to my calendar')}</button></div></div>
        <div class="uni-wrap"><div class="cal-layout" id="cal-layout" data-view="${view()}">
            <section class="campus-box cal-month" aria-labelledby="cal-title">
                <div class="cal-bar"><h2 id="cal-title" aria-live="polite">${monthTitle()}</h2>
                    <div class="cal-nav"><button class="campus-icon-btn" type="button" data-cal-month="-1" aria-label="${navLabel(-1)}">${tools.icon('chevronLeft')}</button>
                        <button class="btn btn-outline btn-small" type="button" data-cal-month="0">${tr('Hoy', 'Today')}</button>
                        <button class="campus-icon-btn" type="button" data-cal-month="1" aria-label="${navLabel(1)}">${tools.icon('chevronRight')}</button></div>
                    <div class="cal-views" role="group" aria-label="${tr('Vista', 'View')}">${VIEWS.map((id) => `<button type="button" data-cal-view="${id}" aria-pressed="${id === view()}">${views[id]}</button>`).join('')}</div>
                    ${addButton('', tr('Agregar', 'Add'), 'btn btn-primary btn-small cal-new')}</div>
                <p class="sr-only" id="cal-keys">${tr('Flechas: cambiar de día. Re Pág y Av Pág: cambiar de mes. Enter: ver el día y agregar.', 'Arrows: change day. Page Up and Page Down: change month. Enter: view the day and add to it.')}</p>
                <div id="cal-grid">${main()}</div>
                <div id="cal-legend">${legend(hidden())}</div>
                <p class="cal-zone">${tools.icon('clock')} <span>${esc(zoneNote())}</span></p>
            </section>
            <div class="cal-side">
                <div class="cal-side-group"><section class="campus-box" id="cal-day" aria-live="polite" aria-labelledby="cal-day-title">${dayPanel()}</section>
                    <div class="cal-picture" id="cal-picture">${plate(place())}</div></div>
                <div class="cal-side-group"><section class="campus-box" id="cal-tray" aria-labelledby="cal-tray-title"${trayItems().length ? '' : ' hidden'}>${trayPanel()}</section>
                    <section class="campus-box" id="cal-next" aria-labelledby="cal-next-title"><h2 id="cal-next-title" tabindex="-1">${tr('Próximas fechas', 'Upcoming dates')}</h2><div id="cal-agenda">${agenda()}</div></section></div>
            </div>
            <button class="cal-fab solo-celular" type="button" data-cal-add="" data-key="fab" aria-label="${tr('Agregar', 'Add')}">${sign('plus')}</button>
            ${planBox()}
        </div></div>`;
}
const navLabel = (step) => (view() === 'week' ? (step < 0 ? tr('Semana anterior', 'Previous week') : tr('Semana siguiente', 'Next week')) : step < 0 ? tr('Mes anterior', 'Previous month') : tr('Mes siguiente', 'Next month'));

// ── Que quepa ── en cada día, las fichas que entran y «+2 más»; al lado, la lámina solo si le queda un buen espacio.
const roomy = () => getComputedStyle($('cal-grid')).getPropertyValue('--cal-chips').trim() === '1';
function fit() {
    const layout = $('cal-layout');
    if (!layout) return;
    const picture = $('cal-picture');
    if (picture) {
        delete layout.dataset.full;
        if (picture.getClientRects().length && picture.clientHeight < 112) layout.dataset.full = '';
    }
    for (const box of layout.querySelectorAll('td .cal-events')) {
        box.querySelector('.cal-more')?.remove();
        const chips = [...box.querySelectorAll('.cal-event')];
        for (const node of chips) node.hidden = false;
        if (!roomy()) { chips.slice(4).forEach((node) => { node.hidden = true; }); continue; }
        if (!chips.length || box.scrollHeight <= box.clientHeight + 1) continue;
        const height = chips[0].offsetHeight + 2;
        const room = Math.max(1, Math.floor((box.clientHeight + 2) / height) - 1);
        chips.slice(room).forEach((node) => { node.hidden = true; });
        box.insertAdjacentHTML('beforeend', `<span class="cal-more" data-cal-more="${box.parentElement.dataset.calCell}">${tr(`${chips.length - room} más`, `${chips.length - room} more`)}</span>`);
    }
}
let sizes = null;
function watchSize() {
    sizes?.disconnect();
    const layout = $('cal-layout');
    if (!layout) return;
    let width = layout.clientWidth;
    fit();
    sizes = new ResizeObserver(() => { if (layout.clientWidth === width) return; width = layout.clientWidth; fit(); });
    sizes.observe(layout);
}

// Cambia el contenido de una caja sin perder el cursor: vuelve a lo mismo o, si ya no está, al título de la caja.
function swap(node, html) {
    const inside = node.contains(document.activeElement);
    const key = inside ? document.activeElement.closest('[data-key]')?.dataset.key : '';
    node.innerHTML = html;
    if (inside) ((key && node.querySelector(`[data-key="${CSS.escape(key)}"]`)) || node.querySelector('[data-cal-day][tabindex="0"]') || node.closest('section')?.querySelector('h2[tabindex]') || $('cal-day-title'))?.focus({ preventScroll: true });
}
function paintGrid() {
    $('cal-title').textContent = monthTitle();
    $('cal-layout').dataset.view = view();
    for (const button of document.querySelectorAll('.cal-views [data-cal-view]')) button.setAttribute('aria-pressed', String(button.dataset.calView === view()));
    for (const step of [-1, 1]) document.querySelector(`[data-cal-month="${step}"]`).setAttribute('aria-label', navLabel(step));
    swap($('cal-grid'), main());
    if ($('cal-picture').dataset.place !== place()) { $('cal-picture').dataset.place = place(); $('cal-picture').innerHTML = plate(place()); }
    paintGhost();
}
function paintSide() {
    $('cal-tray').hidden = !trayItems().length;
    for (const [id, html] of [['cal-day', dayPanel()], ['cal-tray', trayPanel()], ['cal-agenda', agenda()]]) swap($(id), html);
}
// Lo que se está escribiendo ya se ve en su día.
function paintGhost() {
    document.querySelector('.cal-event.is-ghost')?.remove();
    const cell = ghost && document.querySelector(`td[data-cal-cell="${ghost.date}"] .cal-events`);
    if (cell) cell.insertAdjacentHTML('afterbegin', chip({ id: 'nuevo', date: ghost.date, kind: ghost.kind, title: ghost.title || tr('(Sin título)', '(No title)'), at: ghost.time ? new Date(`${ghost.date}T${ghost.time}`) : null, entry: { id: 'nuevo', color: ghost.color } }).replace('class="cal-event"', 'class="cal-event is-ghost"'));
    fit();
}

// Vuelve a dibujar lo que depende de las fechas, sin tocar el plan que se esté escribiendo. Si los datos que llegaron son los
// mismos no toca nada: se perdería el toque que la persona esté haciendo.
export function repaintCalendar(sources) {
    const before = sources && JSON.stringify([context.events, context.problem]);
    if (sources) context = { ...context, events: calendarEvents(context.items, sources), problem: Boolean(sources.problem) };
    if (!$('cal-grid') || (sources && before === JSON.stringify([context.events, context.problem]))) return;
    paintGrid();
    paintSide();
    fit();
}
function repaintPlan() { $('cal-plan').outerHTML = planBox(); }

// Pone a la vista el mes y la semana de un día.
function reach(key) { const date = atNoon(key); shown = [date.getFullYear(), date.getMonth()]; week = mondayOf(key); }
function showMonth(year, month) {
    const date = new Date(year, month, 1);
    shown = [date.getFullYear(), date.getMonth()];
    week = mondayOf(selected?.startsWith(monthKey(shown)) ? selected : `${monthKey(shown)}-01`);
    earlier = false;
    paintGrid();
}
function step(by) {
    if (view() !== 'week') { showMonth(shown[0], shown[1] + by); return; }
    week = shiftDay(week, by * 7);
    const middle = atNoon(shiftDay(week, 3));
    shown = [middle.getFullYear(), middle.getMonth()];
    paintGrid();
}
function choose(key) {
    selected = key;
    focused = key;
    for (const button of document.querySelectorAll('[data-cal-day]')) { button.setAttribute('aria-pressed', String(button.dataset.calDay === key)); button.tabIndex = button.dataset.calDay === key ? 0 : -1; }
    paintSide();
    fit();
}
const dayAt = (key) => document.querySelector(`#cal-grid [data-cal-day="${key}"]`);
// Lleva el cursor a un día, aunque sea de otro mes.
function goTo(key) {
    focused = key;
    reach(key);
    paintGrid();
    dayAt(key)?.focus();
}
// Muestra un día elegido, esté o no a la vista.
function show(key) {
    if (view() === 'list' ? !key.startsWith(monthKey(shown)) : !dayAt(key)) { focused = key; reach(key); paintGrid(); }
    choose(key);
}
function setView(next) {
    if (next === view()) return;
    // Al cambiar de vista se sigue viendo el día elegido o, si no está en este mes, su comienzo.
    if (next === 'week') week = mondayOf(selected.startsWith(monthKey(shown)) ? selected : `${monthKey(shown)}-01`);
    savePrefs({ calendarView: next });
    earlier = false;
    paintGrid();
    paintSide();
    fit();
}

// En computadora, un clic en el día ya deja escribir; en el teléfono primero se ve el día y se agrega desde ahí.
const direct = () => matchMedia('(min-width: 701px) and (pointer: fine)').matches;
const add = (key, anchor, back = '') => openForm({ date: key, anchor, key: back });
const ref = (value) => { const cut = value.lastIndexOf('|'); return [value.slice(0, cut), value.slice(cut + 1)]; };
const edit = (value, anchor, back = '') => { const [id, date] = ref(value); return openForm({ id, date, anchor, key: back }); };

// Al tocar un día sin escribir: si su detalle no se ve, la página baja lo justo para leer cómo empieza, sin perder de vista el mes.
function peekDay() {
    const { top, height } = $('cal-day').getBoundingClientRect();
    const bar = document.querySelector('.campus-tabbar')?.getBoundingClientRect().height ?? 0;
    const missing = top + Math.min(height, 190) - (innerHeight - bar - 8);
    if (missing > 0) scrollBy({ top: missing, behavior: calm() ? 'auto' : 'smooth' });
}

// Una fecha que no es propia, vista desde su ficha: su detalle, al lado (en el celular, una hoja desde abajo).
let peek = null;
function closePeek(focus = false) {
    if (!peek) return;
    const { box, back, outside } = peek;
    peek = null;
    document.removeEventListener('pointerdown', outside, true);
    box.remove();
    if (focus) (back.isConnected ? back : dayAt(selected))?.focus({ preventScroll: true });
}
function openPeek(id, date, anchor) {
    const event = (agendaOf(date, date).get(date) ?? []).find((entry) => entry.id === id);
    if (!event) return;
    const low = isPhone();
    const box = document.createElement('dialog');
    box.className = `cal-box cal-peek${low ? ' is-sheet' : ''}`;
    box.setAttribute('aria-label', event.title);
    box.innerHTML = `<header><p>${fullDay(date)}</p><button class="campus-icon-btn" type="button" data-peek-close aria-label="${tr('Cerrar', 'Close')}">${sign('close')}</button></header><ul class="cal-rows">${rowOf(event)}</ul>`;
    document.body.append(box);
    peek = { box, back: anchor.matches('button') ? anchor : dayAt(date) ?? anchor, outside: (press) => { if (!box.contains(press.target)) closePeek(); } };
    if (low) box.showModal(); else showBeside(box, anchor);
    document.addEventListener('pointerdown', peek.outside, true);
    box.addEventListener('keydown', (press) => { if (press.key === 'Escape') { press.stopPropagation(); closePeek(true); } });
    box.addEventListener('cancel', (press) => { press.preventDefault(); closePeek(true); });
    box.addEventListener('click', (press) => { if (press.target.closest('[data-peek-close]') || (low && press.target === box)) closePeek(true); else if (press.target.closest('a[href^="#"]')) closePeek(); });
    box.querySelector('a, button').focus({ preventScroll: true });
}

function undo() {
    const ids = undoLast();
    if (!ids) return;
    for (const node of document.querySelectorAll('.campus-toast:has([data-cal-undo])')) node.closeToast?.();
    const back = ids.map(findEntry).find(Boolean);
    if (back && $('cal-layout')) show(nextTime(back, selected) === selected ? selected : back.date);
    tools.toast(tr('Se deshizo el cambio.', 'Change undone.'), { tone: 'info', key: 'calendar' });
}
async function moveTo(value, to, focus) {
    const [id, date] = ref(value);
    if (!await moveOwn(id, date, to)) return;
    show(to);
    // Con el teclado, el cursor sigue en lo que se movió.
    if (focus) (document.querySelector(`#cal-day [data-cal-edit^="${CSS.escape(id)}|"]`) ?? [...document.querySelectorAll('#cal-day [data-cal-edit]')].find((node) => node.dataset.calEdit.endsWith(`|${to}`)))?.focus();
}

const formPlan = (form) => { const data = new FormData(form); return cleanPlan(data.get('course'), { days: data.getAll('days').map(Number), time: data.get('time'), minutes: Number(data.get('minutes')), until: data.get('until') }); };

function setupPlanner() {
    setupViews(tools);
    setupPlannerForm({
        toast: tools.toast, courses: () => context.items.map((item) => [item.id, item.text.title]),
        draft(data) { ghost = data; if ($('cal-layout')) paintGhost(); },
        back(date, key) { if (!$('cal-layout')) return; if (date !== selected) show(date); ((key && document.querySelector(`[data-key="${CSS.escape(key)}"]`)) || dayAt(date) || $('cal-day-title'))?.focus({ preventScroll: true }); }
    });
    // Las tareas se cargan aquí también: así el calendario las tiene aunque se abra de primero (si ya empezó, no hace nada).
    startCoursework();
    // Mientras se arrastra no se repinta: se perdería lo que lleva el ratón. Se hace al soltar.
    const repaint = () => { if ($('cal-layout') && $('cal-layout').dataset.dragging === undefined) repaintCalendar(); };
    for (const name of ['solara:planner', 'solara:dates']) addEventListener(name, repaint);
    addEventListener('storage', ({ key }) => { if (key === PLANNER_KEY) repaint(); });
    addEventListener('hashchange', () => { closePeek(); if (formOpen()) closeForm({ keep: true, focus: false }); });
    addEventListener('beforeunload', (event) => { if (formDirty()) event.preventDefault(); });

    // Un clic afuera de la ventana solo la cierra: no abre otra en el día que se tocó.
    let dismissing = false;
    document.addEventListener('pointerdown', () => { dismissing = formOpen() || Boolean(peek); }, true);
    document.addEventListener('click', async (event) => {
        if (event.target.closest('[data-cal-undo]')) { undo(); return; }
        if (!$('cal-layout')) return;
        const target = event.target.closest('[data-cal-month], [data-cal-day], [data-cal-view], [data-cal-group], [data-cal-add], [data-cal-chip], [data-cal-more], [data-cal-edit], [data-cal-remove], [data-cal-done], [data-cal-tray], [data-cal-earlier], [data-cal-show], .cal-col');
        if (!target || (target.closest('.cal-editor') && !target.dataset.calUndo)) return;
        const { calMonth, calDay, calView, calGroup, calAdd, calChip, calMore, calEdit, calRemove, calDone, calTray, calEarlier, calShow } = target.dataset;
        const quiet = dismissing;
        dismissing = false;
        if (calMonth === '0') { reach(dayKey()); earlier = false; paintGrid(); choose(dayKey()); } else if (calMonth) step(Number(calMonth));
        else if (calView) { setView(calView); if (target.matches('.cal-all')) document.querySelector('.cal-views [aria-pressed="true"]').focus(); }
        else if (calGroup) {
            const off = hidden();
            savePrefs({ calendarHide: calGroup === '*' ? [] : off.includes(calGroup) ? off.filter((id) => id !== calGroup) : [...off, calGroup] });
            swap($('cal-legend'), legend(hidden()));
            if (calGroup === '*') $('cal-legend').querySelector('button').focus();
            paintGrid();
            paintSide();
            fit();
        } else if (calAdd !== undefined) { const key = calAdd || selected; if (key !== selected) choose(key); add(key, direct() && !target.matches('.cal-new, .cal-add') ? dayAt(key) ?? target : target, target.dataset.key); }
        else if (calEdit) { closePeek(); edit(calEdit, target.isConnected ? target : null, target.dataset.key); }
        else if (calRemove) { if (await removeOwn(...ref(calRemove))) $('cal-day-title')?.focus({ preventScroll: true }); }
        else if (calDone) { const [id, date] = ref(calDone); markOwn(id, date, !isDone(findEntry(id), date)); }
        else if (calChip) {
            const [id, date] = ref(calChip);
            const key = target.dataset.key;
            choose(date);
            const anchor = key ? document.querySelector(`[data-key="${CSS.escape(key)}"]`) : target;
            if (!quiet) { if (id.startsWith('own-')) edit(`${id.slice(4)}|${date}`, anchor, key); else openPeek(id, date, anchor); }
        } else if (calMore) { choose(calMore); $('cal-day').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); $('cal-day-title').focus({ preventScroll: true }); }
        else if (calTray !== undefined) { trayOpen = !trayOpen; swap($('cal-tray'), trayPanel()); fit(); }
        else if (calEarlier !== undefined) { earlier = !earlier; paintGrid(); }
        else if (calShow) { show(calShow); }
        else {
            const key = calDay ?? target.dataset.calCell;
            choose(key);
            if (direct()) { if (!quiet) add(key, dayAt(key).closest('[data-cal-cell]')); } else peekDay();
        }
    });

    // Arrastrar lo propio a otro día.
    let dragged = '';
    const over = (cell) => { for (const node of document.querySelectorAll('[data-cal-over]')) if (node !== cell) delete node.dataset.calOver; if (cell) cell.dataset.calOver = ''; };
    document.addEventListener('dragstart', (event) => {
        const item = event.target.closest?.('[data-cal-drag]');
        if (!item) return;
        dragged = item.dataset.calDrag;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.querySelector('strong, span:last-child')?.textContent.trim() ?? '');
        $('cal-layout').dataset.dragging = '';
    });
    document.addEventListener('dragover', (event) => {
        const cell = dragged && event.target.closest?.('[data-cal-cell]');
        over(cell || null);
        if (cell) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }
    });
    const release = () => { dragged = ''; over(null); if ($('cal-layout')) delete $('cal-layout').dataset.dragging; };
    document.addEventListener('drop', (event) => {
        const cell = dragged && event.target.closest?.('[data-cal-cell]');
        if (!cell) return;
        event.preventDefault();
        const moved = dragged;
        release(); // al mover, la ficha se vuelve a pintar y «dragend» ya no llega
        moveTo(moved, cell.dataset.calCell);
    });
    document.addEventListener('dragend', () => { if (!dragged) return; release(); repaint(); });

    document.addEventListener('keydown', (event) => {
        if (!$('cal-layout') || event.defaultPrevented) return;
        const own = event.target.closest?.('[data-cal-drag]');
        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (own && by && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            moveTo(own.dataset.calDrag, shiftDay(ref(own.dataset.calDrag)[1], by), true);
        } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && canUndo() && !event.target.closest?.('input, textarea, select, dialog')) { event.preventDefault(); undo(); }
    });
}

export function setupCalendar(shared) {
    tools = shared;
    setupPlanner();
    addEventListener('hashchange', () => { asked = ''; });
    document.addEventListener('click', async (event) => {
        const target = event.target.closest('[data-ics], [data-plan-edit], [data-plan-remove]');
        if (!target) return;
        const { ics, planEdit, planRemove } = target.dataset;
        if (ics) exportDates(ics);
        if (planEdit) { draft = readPlans().find((plan) => plan.course === planEdit); repaintPlan(); draft = null; $('plan-status').textContent = ''; $('plan-form').querySelector('input[name="days"]').focus(); }
        if (planRemove) {
            const plan = readPlans().find((entry) => entry.course === planRemove);
            if (!plan || !await ask({ icon: 'delete', title: tr(`¿Quitar el plan de «${planTitle(plan)}»?`, `Remove the plan for “${planTitle(plan)}”?`), text: tr('Sus días dejan de salir en el calendario. Tu avance no cambia.', 'Its days no longer show on the calendar. Your progress does not change.'), options: [{ value: true, label: tr('Quitar plan', 'Remove plan'), tone: 'danger' }] })) return;
            savePrefs({ [`plan:${planRemove}`]: undefined });
            if (draft?.course === planRemove) draft = null;
            repaintPlan();
            repaintCalendar();
            $('plan-form')?.querySelector('select').focus();
            tools.toast(tr('Plan quitado.', 'Plan removed.'), { tone: 'done' });
        }
    });
    document.addEventListener('keydown', (event) => {
        const button = event.target.closest?.('[data-cal-day]');
        if (!button || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = button.dataset.calDay;
        const weekday = (atNoon(key).getDay() + 6) % 7;
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }[event.key];
        const months = { PageUp: -1, PageDown: 1 }[event.key];
        if (step === undefined && !months) return;
        event.preventDefault();
        if (step !== undefined) { goTo(dayKey(addDays(key, step))); return; }
        const date = atNoon(key);
        const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
        goTo(dayKey(new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last))));
    });
    document.addEventListener('input', (event) => {
        const form = event.target.closest('#plan-form');
        if (!form) return;
        // Al elegir otro curso se muestra el plan que ya tenga.
        if (event.target.name === 'course') {
            const plan = readPlans().find((entry) => entry.course === event.target.value) ?? cleanPlan(event.target.value, null);
            for (const box of form.querySelectorAll('[name="days"]')) box.checked = plan.days.includes(Number(box.value));
            form.elements.time.value = plan.time;
            form.elements.minutes.value = String(plan.minutes);
            form.elements.until.value = plan.until ?? '';
        }
        draft = formPlan(form);
        $('plan-hint').textContent = planHint(draft);
        $('plan-hint').removeAttribute('data-error');
        $('plan-status').textContent = unsavedText();
    });
    document.addEventListener('submit', (event) => {
        if (event.target.id !== 'plan-form') return;
        event.preventDefault();
        const { course, ...plan } = formPlan(event.target);
        if (!plan.days.length) {
            $('plan-hint').dataset.error = 'true';
            $('plan-hint').textContent = tr('Elige al menos un día para guardar tu plan.', 'Choose at least one day to save your plan.');
            event.target.querySelector('[name="days"]').focus();
            return;
        }
        const saved = storePlan({ course, ...plan });
        draft = saved ? null : { course, ...plan };
        // Queda a la vista el curso que se acaba de guardar, aunque haya otros planes.
        const keep = draft;
        draft = { course, ...plan };
        repaintPlan();
        draft = keep;
        repaintCalendar();
        $('plan-status').textContent = saved ? tr('Plan guardado. Ya está en el calendario.', 'Plan saved. It is on the calendar now.') : tr('Este navegador no pudo guardar el plan. Revisa que permita guardar datos del sitio.', 'This browser could not save the plan. Check that it allows site data.');
        $('plan-form').querySelector('[type="submit"]').focus();
    });
}