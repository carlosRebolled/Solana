// Calendario del campus (#calendario): la apertura de los cursos reservados, los avisos del equipo que tienen fecha, los días
// en que se estudió y el plan de estudio de cada persona. No inventa fechas: si la de un curso todavía es estimada, lo dice.
import { backend, saleState, findCourse } from './data.js';
import { $, tr, esc, courseText } from './ui.js';
import { schoolToday } from './course-sale.js';
import { readActivity, readPrefs, savePrefs, dayKey } from './campus-activity.js';
import { saveFile } from './save-file.js';
import { ask } from './ask.js';
import { atNoon, day, capital, count, addDays, emptyBox, accessOf } from './campus-kit.js';

const DAY = /^\d{4}-\d\d-\d\d$/;
const pad = (n) => String(n).padStart(2, '0');

// Ícono y nombre de cada tipo de fecha: el color nunca es la única señal.
const KINDS = {
    launch: ['book', () => tr('Abre el curso', 'Course opens')], estimate: ['clock', () => tr('Fecha estimada', 'Estimated date')],
    team: ['megaphone', () => tr('Aviso del equipo', 'Team notice')], plan: ['flag', () => tr('Tu plan de estudio', 'Your study plan')],
    enrolled: ['cap', () => tr('Matrícula', 'Enrollment')], certificate: ['award', () => tr('Certificado', 'Certificate')]
};

let tools = null; // { icon, toast, items }
let context = { items: [], events: [], problem: false };
let shown = null; // [año, mes]
let selected = null; // día elegido
let focused = null; // el único día del mes al que se llega con Tab (los demás, con las flechas)
let asked = ''; // el día que pidió la dirección (#calendario/2027-01-30), para atenderlo una sola vez
let draft = null; // plan escrito y sin guardar: se conserva si la vista se vuelve a dibujar o se pasa a otra sección

// ── Fechas ──
// La hora de un aviso es de Costa Rica (UTC−6 todo el año): se muestra en la de este dispositivo.
const moment = (date, time) => new Date(`${date}T${time}:00-06:00`);
const clock = (date) => new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { hour: 'numeric', minute: '2-digit' }).format(date);
const timeOf = (time) => { const [hour, minute] = time.split(':').map(Number); return clock(new Date(2026, 0, 1, hour, minute)); };

export function calendarEvents(items, { certificates = [], notices = [] } = {}) {
    const list = [];
    const today = schoolToday();
    for (const { id, course, text } of items) {
        const state = saleState(course);
        if (!course.launchDate || course.launchDate < today || state === 'available') continue;
        list.push({ id: `abre-${id}`, date: course.launchDate, title: text.title, href: `#curso/${id}`, ...(state === 'presale'
            ? { kind: 'launch', text: tr('Ese día se abren sus clases, a la medianoche de Costa Rica.', 'Its lessons open that day, at midnight in Costa Rica.') }
            : { kind: 'estimate', text: tr('Todavía no es segura: puede cambiar.', 'It is not final yet: it may change.') }) });
    }
    for (const { id, text, course } of items) if (accessOf(id)?.at) list.push({ id: `matricula-${id}`, date: dayKey(accessOf(id).at), kind: 'enrolled', title: text.title, text: tr('Este curso entró en tu cuenta.', 'This course was added to your account.'), href: course.lessons.length ? `#curso/${id}` : '#cursos' });
    for (const cert of certificates) if (!cert.revoked) list.push({ id: `certificado-${cert.folio}`, date: dayKey(new Date(cert.issuedAt)), kind: 'certificate', title: tr(cert.titleEs, cert.titleEn || cert.titleEs), text: `${tr('Folio', 'Number')} ${cert.folio}`, href: '#certificados' });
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
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(plan?.time) ? plan.time : '19:00', minutes: LENGTHS.includes(plan?.minutes) ? plan.minutes : 30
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
function livePlans() {
    const open = plannable(context.items);
    return readPlans().map((plan) => {
        const items = plan.course === ALL ? open : open.filter((item) => item.id === plan.course);
        return items.length ? { ...plan, title: planTitle(plan), from: items.map(startOf).sort()[0], pending: items.reduce((sum, item) => sum + pending(item), 0) } : null;
    }).filter(Boolean);
}
const plansOn = (key) => livePlans().filter((plan) => key >= plan.from && plan.days.includes(atNoon(key).getDay()));
// Los siguientes `total` días de un plan, desde `from`.
function planDays({ days, from }, total) {
    const list = [];
    for (let key = from; list.length < total && days.length; key = dayKey(addDays(key, 1))) if (days.includes(atNoon(key).getDay())) list.push(key);
    return list;
}
// La próxima sesión: la de hoy solo si su hora no ha pasado.
const nextSession = (plan, now = new Date()) => planDays(plan, 2).find((key) => new Date(`${key}T${plan.time}`) > now) ?? null;

// ── Archivo .ics ── lo arma el navegador; cada persona lo abre con el calendario que ya usa.
const WEEKS_OUT = 12;
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const icsText = (value) => String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsMoment = (date) => `${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
// Ninguna línea pasa de 75 bytes (RFC 5545); la que sigue empieza con un espacio.
function fold(line) {
    const encoder = new TextEncoder();
    const rows = [''];
    let size = 0;
    for (const letter of line) {
        const bytes = encoder.encode(letter).length;
        if (size + bytes > 75) { rows.push(' '); size = 1; }
        rows[rows.length - 1] += letter;
        size += bytes;
    }
    return rows.join('\r\n');
}
// Los avisos con hora van en hora universal. El plan va sin zona: «a las 7 p. m.» sigue siéndolo si la persona viaja.
export function icsFile(events, plans = [], { site = new URL('./', location.href).href, now = new Date() } = {}) {
    const compact = (key) => key.replaceAll('-', '');
    const alarm = ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(tr('Recordatorio de Solara', 'Solara reminder'))}`, 'TRIGGER:-PT30M', 'END:VALARM'];
    const entry = (id, start, title, text, href, extra = []) => ['BEGIN:VEVENT', `UID:${id}@solarafieldschool.com`, `DTSTAMP:${icsMoment(now)}`, ...start, `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(text)}`, `URL:${site}campus.html${href || '#calendario'}`, ...extra, 'END:VEVENT'];
    return `${[
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solara Field School//Campus//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Solara Field School',
        ...events.flatMap((event) => entry(event.id, event.at ? [`DTSTART:${icsMoment(event.at)}`] : [`DTSTART;VALUE=DATE:${compact(event.date)}`, `DTEND;VALUE=DATE:${compact(dayKey(addDays(event.date, 1)))}`],
            `${KINDS[event.kind][1]()}: ${event.title}`, event.text, event.href, ['TRANSP:TRANSPARENT', ...(event.at ? alarm : [])])),
        ...plans.flatMap((plan) => entry(`plan-${plan.course === ALL ? 'general' : plan.course}`, [`DTSTART:${compact(planDays(plan, 1)[0])}T${plan.time.replace(':', '')}00`, `DURATION:PT${plan.minutes}M`,
            `RRULE:FREQ=WEEKLY;COUNT=${plan.days.length * WEEKS_OUT};BYDAY=${plan.days.map((value) => DAY_CODES[value]).join(',')}`], `${tr('Estudiar en Solara', 'Study with Solara')}: ${plan.title}`,
        tr('Tu plan de estudio del campus.', 'Your campus study plan.'), plan.course === ALL ? '#cursos' : `#curso/${plan.course}`, alarm)),
        'END:VCALENDAR'
    ].map(fold).join('\r\n')}\r\n`;
}
// Una fecha estimada no se exporta: en el teléfono parecería segura.
const AHEAD = new Set(['launch', 'team']);
const upcoming = (kinds = AHEAD) => context.events.filter((event) => kinds.has(event.kind) && event.date >= dayKey());
function exportDates(what) {
    const events = upcoming().filter((event) => what === 'all' || event.id === what);
    const plans = livePlans().filter((plan) => what === 'all' || `plan:${plan.course}` === what);
    if (!events.length && !plans.length) {
        tools.toast(tr('Todavía no hay fechas para llevar. Elige tus días de estudio y vuelve a intentarlo.', 'There are no dates to add yet. Choose your study days and try again.'));
        $('plan-form')?.scrollIntoView({ block: 'center' });
        $('plan-form')?.querySelector('input[name="days"]')?.focus({ preventScroll: true });
        return;
    }
    const name = what === 'all' ? tr('calendario', 'calendar') : (events[0]?.id ?? `plan-${plans[0].course}`).replace(/[^\w-]+/g, '') || 'plan';
    saveFile(new Blob([icsFile(events, plans)], { type: 'text/calendar;charset=utf-8' }), `solara-${name}.ics`);
    tools.toast(tr('Archivo descargado. Ábrelo para agregar las fechas a tu calendario.', 'File downloaded. Open it to add the dates to your calendar.'), { tone: 'done' });
}

// ── Vista ──
const eventsOn = (key) => context.events.filter((event) => event.date === key);
const studied = (entry) => Boolean(entry) && (entry.lessons > 0 || entry.seconds >= 30);
const monthTitle = () => capital(day(`${shown[0]}-${pad(shown[1] + 1)}-01`, { month: 'long', year: 'numeric' }));

function grid() {
    const [year, month] = shown;
    const activity = readActivity();
    const today = dayKey();
    const weeks = monthWeeks(year, month);
    const inside = weeks.flat().filter((entry) => !entry.outside).map((entry) => entry.key);
    if (!inside.includes(focused)) focused = [selected, today].find((key) => inside.includes(key)) ?? inside[0];
    return `<table class="cal-grid" aria-labelledby="cal-title"><thead><tr>${monthWeeks(2024, 0)[0].map(({ key }) => `<th scope="col" abbr="${day(key, { weekday: 'long' })}">${day(key, { weekday: 'short' }).replace('.', '')}</th>`).join('')}</tr></thead>
        <tbody>${weeks.map((days) => `<tr>${days.map(({ key, number, outside }) => {
        const events = eventsOn(key);
        const plans = plansOn(key);
        const active = studied(activity[key]);
        const facts = [key === today && tr('hoy', 'today'), ...events.map((event) => `${KINDS[event.kind][1]()}: ${event.title}`), active && tr('estudiaste', 'you studied'), plans.length && tr('día de tu plan', 'day in your plan')].filter(Boolean);
        return `<td${outside ? ' data-outside' : ''}${key === today ? ' data-today' : ''}><button type="button" data-cal-day="${key}" tabindex="${key === focused ? 0 : -1}" aria-pressed="${key === selected}" aria-describedby="cal-keys" aria-label="${esc(`${day(key, { weekday: 'long', day: 'numeric', month: 'long' })}${facts.length ? `: ${facts.join(', ')}` : ''}`)}">
            <span class="cal-number">${number}</span>
            <span class="cal-events">${events.slice(0, 2).map((event) => `<span class="cal-event" data-kind="${event.kind}">${tools.icon(KINDS[event.kind][0])}<span>${esc(event.title)}</span></span>`).join('')}${events.length > 2 ? `<span class="cal-more">+${events.length - 2}</span>` : ''}</span>
            <span class="cal-marks">${active ? '<span class="cal-mark is-studied"></span>' : ''}${plans.length ? '<span class="cal-mark is-planned"></span>' : ''}</span></button></td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
}

const row = (icon, eyebrow, title, text, actions = '') => `<li class="cal-row"><span class="cal-row-icon">${tools.icon(icon)}</span>
    <div><p class="campus-eyebrow">${eyebrow}</p><strong>${esc(title)}</strong>${text ? `<p class="muted cal-text">${esc(text)}</p>` : ''}${actions ? `<p class="cal-actions">${actions}</p>` : ''}</div></li>`;
const icsButton = (id, title) => `<button class="campus-link-btn" type="button" data-ics="${esc(id)}">${tools.icon('download')} ${tr('A mi calendario', 'Add to my calendar')}<span class="sr-only">: ${esc(title)}</span></button>`;
function eventRow(event) {
    const [icon, name] = KINDS[event.kind];
    const link = event.href ? `<a class="campus-more" href="${esc(event.href)}">${tr('Abrir', 'Open')}<span class="sr-only"> ${esc(event.title)}</span></a>` : '';
    return row(icon, `${name()}${event.at ? ` · <time datetime="${event.at.toISOString()}">${clock(event.at)}</time>` : ''}`, event.title, event.text, `${link}${AHEAD.has(event.kind) && event.date >= dayKey() ? icsButton(event.id, event.title) : ''}`);
}
const planRow = (plan) => row('flag', `${KINDS.plan[1]()} · ${timeOf(plan.time)}`, plan.title, `${plan.minutes} min`, `<a class="campus-more" href="${plan.course === ALL ? '#cursos' : `#curso/${esc(plan.course)}`}">${tr('Ir a clases', 'Go to lessons')}<span class="sr-only"> ${esc(plan.title)}</span></a>`);

function dayPanel() {
    const entry = readActivity()[selected];
    const facts = entry ? [entry.lessons > 0 && count(entry.lessons, 'clase completada', 'clases completadas', 'lesson completed', 'lessons completed'), entry.seconds >= 30 && `${Math.max(1, Math.round(entry.seconds / 60))} min ${tr('de video', 'of video')}`].filter(Boolean) : [];
    const rows = [...eventsOn(selected).map(eventRow), ...plansOn(selected).map(planRow), studied(entry) ? row('check', tr('Actividad', 'Activity'), tr('Estudiaste', 'You studied'), facts.join(' · ')) : ''].filter(Boolean);
    return `<h2 id="cal-day-title">${capital(day(selected, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
        ${rows.length ? `<ul class="cal-rows">${rows.join('')}</ul>` : `<p class="muted cal-none">${selected < dayKey() ? tr('No quedó nada anotado este día.', 'Nothing was recorded on this day.') : tr('No tienes nada para este día.', 'You have nothing on this day.')}</p>`}`;
}

// Lo que viene, día por día: aperturas, avisos y la próxima sesión de cada plan.
const inDays = (key) => { const days = Math.round((atNoon(key) - atNoon(dayKey())) / 864e5); return new Intl.RelativeTimeFormat(tr('es', 'en'), { numeric: 'auto' }).format(days, 'day'); };
function agenda() {
    const sessions = livePlans().map((plan) => ({ plan, date: nextSession(plan) })).filter((entry) => entry.date).map(({ plan, date }) => ({ date, html: planRow(plan) }));
    const rows = [...upcoming(new Set([...AHEAD, 'estimate'])).slice(0, 10).map((event) => ({ date: event.date, html: eventRow(event) })), ...sessions].sort((a, b) => a.date.localeCompare(b.date));
    const days = [...new Set(rows.map((entry) => entry.date))];
    const warning = context.problem ? `<p class="cal-problem" role="status">${tr('No pudimos cargar los avisos del equipo.', 'We couldn’t load the team notices.')} <button class="campus-link-btn" type="button" data-uni-retry>${tr('Volver a intentarlo', 'Try again')}</button></p>` : '';
    if (!days.length) return `${warning}<p class="muted cal-none">${tr('No hay fechas por delante. Los cursos no tienen fechas de entrega: elige tus días de estudio en «Tu plan de estudio» y aparecerán aquí.', 'There are no dates ahead. Courses have no due dates: choose your study days in “Your study plan” and they will show up here.')}</p>`;
    return `${warning}<ol class="cal-agenda">${days.map((key) => `<li><h3><time datetime="${key}">${capital(day(key, { weekday: 'long', day: 'numeric', month: 'long', ...(key.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) }))}</time> <small>${inDays(key)}</small></h3><ul class="cal-rows">${rows.filter((entry) => entry.date === key).map((entry) => entry.html).join('')}</ul></li>`).join('')}</ol>`;
}

const weekdayName = (value, style = 'long') => day(monthWeeks(2024, 0)[0].find((entry) => entry.weekday === value).key, { weekday: style });
const list = (values) => new Intl.ListFormat(tr('es', 'en'), { type: 'conjunction' }).format(values);
function planHint(plan) {
    const items = plannable(context.items).filter((item) => plan.course === ALL || item.id === plan.course);
    const total = items.reduce((sum, item) => sum + pending(item), 0);
    if (!plan.days.length || !total) return tr('Elige al menos un día.', 'Choose at least one day.');
    const end = planDays({ days: plan.days, from: items.map(startOf).sort()[0] }, total).at(-1);
    return tr(`${total === 1 ? 'Te falta 1 clase' : `Te faltan ${total} clases`}. Con una por sesión terminarías hacia el ${day(end)}. Es una cuenta aproximada.`,
        `You have ${total} ${total === 1 ? 'lesson' : 'lessons'} left. At one per session you would finish around ${day(end)}. This is an estimate.`);
}
function planBox() {
    const head = `<div><h2 id="plan-title">${tr('Tu plan de estudio', 'Your study plan')}</h2><p class="campus-sub">${backend ? tr('Elige cuándo quieres estudiar cada curso. Se guarda en tu cuenta y sale en el calendario.', 'Choose when you want to study each course. It is saved to your account and shows on the calendar.')
        : tr('Elige cuándo quieres estudiar cada curso. Se guarda solo en este navegador y sale en el calendario.', 'Choose when you want to study each course. It is saved only in this browser and shows on the calendar.')}</p></div>`;
    const options = plannable(context.items);
    if (!options.length) {
        return `<section class="campus-box cal-plan" id="cal-plan" aria-labelledby="plan-title">${head}${context.items.length
            ? emptyBox(tr('Ahora no tienes clases pendientes que planear.', 'You have no pending lessons to plan right now.'), '#catalogo', tr('Buscar otro curso', 'Find another course'))
            : emptyBox(tr('Cuando te matricules en un curso podrás elegir tus días y tu hora de estudio.', 'Once you enroll in a course you can choose your study days and time.'), '#catalogo', tr('Ver el catálogo', 'View the catalog'))}</section>`;
    }
    const plans = readPlans();
    const choices = [...options.map((item) => [item.id, item.text.title]), ...(options.length > 1 ? [[ALL, tr('Todos mis cursos', 'All my courses')]] : [])];
    if (draft && !choices.some(([id]) => id === draft.course)) draft = null;
    const first = choices.find(([id]) => plans.some((plan) => plan.course === id))?.[0] ?? choices[0][0];
    const plan = draft ?? plans.find((entry) => entry.course === first) ?? cleanPlan(first, null);
    return `<section class="campus-box cal-plan" id="cal-plan" aria-labelledby="plan-title">${head}
        ${plans.length ? `<ul class="plan-list">${plans.map((entry) => { const live = livePlans().some((one) => one.course === entry.course); return `<li class="campus-sub-box"><div><strong>${esc(planTitle(entry))}</strong>
            <p class="muted">${capital(list(entry.days.map((value) => weekdayName(value))))} · ${timeOf(entry.time)} · ${entry.minutes} min</p>${live ? '' : `<p class="muted">${tr('Sin clases pendientes: ya no sale en el calendario.', 'No pending lessons: it no longer shows on the calendar.')}</p>`}</div>
            <p class="cal-actions">${live ? `${icsButton(`plan:${entry.course}`, planTitle(entry))}<button class="campus-link-btn" type="button" data-plan-edit="${esc(entry.course)}">${tools.icon('pencil')} ${tr('Cambiar', 'Change')}<span class="sr-only">: ${esc(planTitle(entry))}</span></button>` : ''}<button class="campus-link-btn" type="button" data-plan-remove="${esc(entry.course)}">${tools.icon('trash')} ${tr('Quitar', 'Remove')}<span class="sr-only">: ${esc(planTitle(entry))}</span></button></p></li>`; }).join('')}</ul>` : ''}
        <form id="plan-form" class="plan-form" novalidate>
            <label class="plan-field">${tr('Curso', 'Course')}<select name="course">${choices.map(([id, title]) => `<option value="${esc(id)}"${id === plan.course ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></label>
            <fieldset class="cal-days" aria-describedby="plan-hint"><legend>${tr('Días', 'Days')}</legend><div>${WEEK.map((value) => `<label class="interest-chip"><input type="checkbox" name="days" value="${value}"${plan.days.includes(value) ? ' checked' : ''}><span>${capital(weekdayName(value))}</span></label>`).join('')}</div></fieldset>
            <div class="plan-row"><label class="plan-field">${tr('Hora', 'Time')}<input type="time" name="time" value="${plan.time}" required></label>
                <label class="plan-field">${tr('Duración', 'Length')}<select name="minutes">${LENGTHS.map((n) => `<option value="${n}"${plan.minutes === n ? ' selected' : ''}>${n} min</option>`).join('')}</select></label></div>
            <p class="muted" id="plan-hint">${planHint(plan)}</p>
            <div class="plan-save"><button class="btn btn-primary btn-small" type="submit">${tr('Guardar plan', 'Save plan')}</button><p class="muted" id="plan-status" role="status">${unsavedText()}</p></div>
        </form></section>`;
}

function zoneNote() {
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
    if (timeZone === 'America/Costa_Rica') return tr('Las fechas y las horas son de Costa Rica, la misma zona de este dispositivo.', 'Dates and times are in Costa Rica time, the same zone as this device.');
    return tr(`Las horas se ven en la de este dispositivo (${timeZone.replaceAll('_', ' ')}). Los cursos abren a la medianoche de Costa Rica.`, `Times are shown in this device’s zone (${timeZone.replaceAll('_', ' ')}). Courses open at midnight in Costa Rica.`);
}

export function calendarView(items, route, sources) {
    context = { items, events: calendarEvents(items, sources), problem: Boolean(sources.problem) };
    // Se puede llegar a un día concreto: #calendario/2027-01-30.
    if (DAY.test(route.id ?? '') && asked !== route.id && !Number.isNaN(atNoon(route.id).getTime())) {
        asked = route.id;
        selected = dayKey(atNoon(asked));
        shown = [atNoon(selected).getFullYear(), atNoon(selected).getMonth()];
    }
    selected ??= dayKey();
    shown ??= [atNoon(selected).getFullYear(), atNoon(selected).getMonth()];
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Calendario', 'Calendar')}</h1>
            <p class="campus-sub">${tr('La apertura de tus cursos, los avisos del equipo con fecha y tus días de estudio.', 'Your course openings, dated team notices and study days.')}</p></div>
            <div class="uni-actions"><button class="btn btn-outline btn-small" type="button" data-uni-print>${tools.icon('printer')} ${tr('Imprimir', 'Print')}</button>
                <button class="btn btn-outline btn-small" type="button" data-ics="all">${tools.icon('download')} ${tr('Llevar a mi calendario', 'Add to my calendar')}</button></div></div>
        <div class="uni-wrap"><div class="cal-layout">
            <section class="campus-box cal-month" aria-labelledby="cal-title">
                <div class="campus-section-head is-tight"><h2 id="cal-title" aria-live="polite">${monthTitle()}</h2>
                    <div class="cal-nav"><button class="campus-icon-btn" type="button" data-cal-month="-1" aria-label="${tr('Mes anterior', 'Previous month')}">${tools.icon('chevronLeft')}</button>
                        <button class="btn btn-outline btn-small" type="button" data-cal-month="0">${tr('Hoy', 'Today')}</button>
                        <button class="campus-icon-btn" type="button" data-cal-month="1" aria-label="${tr('Mes siguiente', 'Next month')}">${tools.icon('chevronRight')}</button></div></div>
                <p class="sr-only" id="cal-keys">${tr('Flechas: cambiar de día. Re Pág y Av Pág: cambiar de mes. Enter: ver el día.', 'Arrows: change day. Page Up and Page Down: change month. Enter: view the day.')}</p>
                <div id="cal-grid">${grid()}</div>
                <p class="cal-legend"><span><span class="cal-mark is-event"></span> ${tr('Fecha', 'Date')}</span><span><span class="cal-mark is-planned"></span> ${tr('Tu plan', 'Your plan')}</span><span><span class="cal-mark is-studied"></span> ${tr('Estudiaste', 'You studied')}</span></p>
                <p class="cal-zone">${tools.icon('clock')} <span>${esc(zoneNote())}</span></p>
            </section>
            <div class="cal-side">
                <section class="campus-box" id="cal-day" aria-live="polite" aria-labelledby="cal-day-title">${dayPanel()}</section>
                <section class="campus-box" id="cal-next" aria-labelledby="cal-next-title"><h2 id="cal-next-title">${tr('Próximas fechas', 'Upcoming dates')}</h2><div id="cal-agenda">${agenda()}</div></section>
            </div>
            ${planBox()}
        </div></div>`;
}

// Vuelve a dibujar lo que depende de las fechas, sin tocar el plan que se esté escribiendo. Si los datos que llegaron son los
// mismos no toca nada: se perdería el toque que la persona esté haciendo.
export function repaintCalendar(sources) {
    const before = sources && JSON.stringify([context.events, context.problem]);
    if (sources) context = { ...context, events: calendarEvents(context.items, sources), problem: Boolean(sources.problem) };
    if (!$('cal-grid') || (sources && before === JSON.stringify([context.events, context.problem]))) return;
    const inGrid = $('cal-grid').contains(document.activeElement);
    $('cal-grid').innerHTML = grid();
    $('cal-day').innerHTML = dayPanel();
    $('cal-agenda').innerHTML = agenda();
    if (inGrid) $('cal-grid').querySelector('[tabindex="0"]').focus();
}
function repaintPlan() { $('cal-plan').outerHTML = planBox(); }

function showMonth(year, month) {
    const date = new Date(year, month, 1);
    shown = [date.getFullYear(), date.getMonth()];
    $('cal-title').textContent = monthTitle();
    $('cal-grid').innerHTML = grid();
}
function choose(key) {
    selected = key;
    focused = key;
    for (const button of document.querySelectorAll('[data-cal-day]')) { button.setAttribute('aria-pressed', String(button.dataset.calDay === key)); button.tabIndex = button.dataset.calDay === key ? 0 : -1; }
    $('cal-day').innerHTML = dayPanel();
}
// Lleva el cursor a un día, aunque sea de otro mes.
function goTo(key) {
    const date = atNoon(key);
    focused = key;
    showMonth(date.getFullYear(), date.getMonth());
    $('cal-grid').querySelector(`[data-cal-day="${key}"]`).focus();
}

const formPlan = (form) => { const data = new FormData(form); return cleanPlan(data.get('course'), { days: data.getAll('days').map(Number), time: data.get('time'), minutes: Number(data.get('minutes')) }); };

export function setupCalendar(shared) {
    tools = shared;
    addEventListener('hashchange', () => { asked = ''; });
    document.addEventListener('click', async (event) => {
        const target = event.target.closest('[data-cal-month], [data-cal-day], [data-ics], [data-plan-edit], [data-plan-remove]');
        if (!target) return;
        const { calMonth, calDay, ics, planEdit, planRemove } = target.dataset;
        if (calMonth === '0') { const today = new Date(); showMonth(today.getFullYear(), today.getMonth()); choose(dayKey()); }
        else if (calMonth) showMonth(shown[0], shown[1] + Number(calMonth));
        if (calDay) choose(calDay);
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
