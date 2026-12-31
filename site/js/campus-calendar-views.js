// Cómo se ve cada cosa del calendario del campus: la ficha del mes, la tarjeta de la semana, la fila con su detalle y la leyenda
// que sirve de filtro. Son funciones que devuelven HTML con todo texto escapado; las fechas y los cambios van en campus-calendar.js.
//
// Una fecha es { id, date, at, end, kind, title, text, href, link, done, late, entry? }. `entry`: solo en lo propio (planner-rules.js).
import { tr, esc } from './ui.js';
import { dayKey } from './campus-activity.js';
import { day, atNoon, capital } from './campus-kit.js';

let icon = () => '';
// Íconos que solo usa el calendario; los demás son los del campus.
const DRAWN = {
    task: '<path d="M8 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-2"/><rect x="8" y="2.5" width="8" height="4" rx="1"/><path d="m8.8 14 2.3 2.3 4.2-4.6"/>',
    call: '<path d="M5 4h4l1.8 4.6-2.3 1.7a12 12 0 0 0 5.2 5.2l1.7-2.3L20 15v4a1.5 1.5 0 0 1-1.6 1.5A15.4 15.4 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z"/>',
    todo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.4 12.3 2.6 2.6 4.8-5.4"/>',
    outing: '<path d="M12 21.2s7-6.3 7-11.7a7 7 0 0 0-14 0c0 5.4 7 11.7 7 11.7Z"/><path d="m8.6 12 3.4-5 3.4 5Z"/>',
    repeat: '<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20M17 3l3 3-3 3"/><path d="M20 13v1.5A3.5 3.5 0 0 1 16.5 18H4M7 21l-3-3 3-3"/>'
};
export function setupViews(tools) {
    icon = (name) => (DRAWN[name] ? `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${DRAWN[name]}</svg>` : tools.icon(name));
}
export const sign = (name) => icon(name);

// Ícono, nombre, grupo de la leyenda y color de cada tipo de fecha: el color nunca es la única señal.
export const KINDS = {
    launch: ['book', () => tr('Abre el curso', 'Course opens'), 'courses', 'course'], estimate: ['clock', () => tr('Fecha estimada', 'Estimated date'), 'courses', 'course'],
    enrolled: ['cap', () => tr('Matrícula', 'Enrollment'), 'courses', 'course'], certificate: ['award', () => tr('Certificado', 'Certificate'), 'courses', 'course'],
    team: ['megaphone', () => tr('Aviso del equipo', 'Team notice'), 'team', 'notice'],
    teamnote: ['notes', () => tr('Nota del equipo', 'Team note'), 'team', 'sand'], teamevent: ['calendar', () => tr('Evento del equipo', 'Team event'), 'team', 'sage'], teamcall: ['call', () => tr('Llamada del equipo', 'Team call'), 'calls', 'sky'],
    plan: ['flag', () => tr('Tu plan de estudio', 'Your study plan'), 'plan', 'plan'], goal: ['target', () => tr('Tu meta', 'Your goal'), 'plan', 'plan'],
    assignment: ['task', () => tr('Entrega de tarea', 'Assignment due'), 'tasks', 'coral'], ready: ['task', () => tr('Tarea del equipo', 'Team task'), 'tasks', 'coral'], lesson: ['book', () => tr('Clase por ver', 'Lesson to watch'), 'tasks', 'coral'], due: ['flag', () => tr('Fecha de fin del curso', 'Course end date'), 'tasks', 'coral'], call: ['call', () => tr('Llamada con el equipo', 'Call with the team'), 'calls', 'sky'],
    note: ['notes', () => tr('Nota', 'Note'), 'mine', 'sand'], event: ['calendar', () => tr('Evento', 'Event'), 'mine', 'sage'], todo: ['todo', () => tr('Pendiente', 'To-do'), 'mine', 'lilac'],
    outing: ['outing', () => tr('Salida de campo', 'Field outing'), 'mine', 'sage']
};
export const GROUPS = {
    mine: ['notes', 'sand', () => tr('Lo mío', 'Mine')], tasks: ['task', 'coral', () => tr('Tareas', 'Assignments')], calls: ['call', 'sky', () => tr('Llamadas', 'Calls')],
    team: ['megaphone', 'notice', () => tr('Avisos', 'Notices')], courses: ['book', 'course', () => tr('Cursos', 'Courses')],
    plan: ['flag', 'plan', () => tr('Mi plan', 'My plan')], studied: ['check', 'studied', () => tr('Estudiaste', 'Studied')]
};
export const isOwn = (event) => Boolean(event.entry);
export const toneOf = (event) => event.entry?.color ?? KINDS[event.kind][3];

const format = (options) => new Intl.DateTimeFormat(tr('es-CR', 'en-US'), options);
export const clock = (date) => format({ hour: 'numeric', minute: '2-digit' }).format(date);
export const span = (event) => (!event.at ? '' : event.end ? format({ hour: 'numeric', minute: '2-digit' }).formatRange(event.at, event.end) : clock(event.at));
export const inDays = (key) => new Intl.RelativeTimeFormat(tr('es', 'en'), { numeric: 'auto' }).format(Math.round((atNoon(key) - atNoon(dayKey())) / 864e5), 'day');
export const fullDay = (key, year = false) => capital(day(key, { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }));

// Lo que se lee de una fecha en la etiqueta de su día.
export function spoken(event) {
    if (event.kind === 'plan') return `${tr('día de tu plan', 'day in your plan')}: ${event.title}, ${clock(event.at)}`;
    return [`${KINDS[event.kind][1]()}: ${event.title}`, span(event), event.done && (event.kind === 'assignment' ? tr('entregada', 'submitted') : tr('hecho', 'done')), event.late && tr('fuera de fecha', 'late')].filter(Boolean).join(', ');
}

// ── Ficha del mes ── solo para el ratón y el dedo: lo mismo se lee en la etiqueta del día y en su detalle.
const attrs = (event) => `data-tone="${toneOf(event)}" data-kind="${event.kind}"${event.done ? ' data-done' : ''}${isOwn(event) ? ` draggable="true" data-cal-drag="${esc(event.entry.id)}|${event.date}"` : ''}`;
export const chip = (event) => `<span class="cal-event" ${attrs(event)} data-cal-chip="${esc(event.id)}|${event.date}" title="${esc([span(event), event.title].filter(Boolean).join(' · '))}">${icon(event.done ? 'tick' : KINDS[event.kind][0])}<span>${event.at ? `<time>${clock(event.at)}</time> ` : ''}${esc(event.title)}</span></span>`;

// ── Tarjeta de la semana ──
// En columnas angostas se lee lo corto; lo completo está en la etiqueta y en el detalle del día.
const SHORT = { assignment: () => tr('Entrega', 'Due'), call: () => tr('Llamada', 'Call'), plan: () => tr('Tu plan', 'Your plan'), team: () => tr('Aviso', 'Notice') };
const cardFact = (event) => {
    const full = event.at ? span(event) : KINDS[event.kind][1]();
    const short = event.at ? clock(event.at) : SHORT[event.kind]?.() ?? full;
    return full === short ? `<span>${full}</span>` : `<span class="cal-card-full">${full}</span><span class="cal-card-short" aria-hidden="true">${short}</span>`;
};
export const card = (event) => `<li><button type="button" class="cal-card" ${attrs(event)} data-cal-chip="${esc(event.id)}|${event.date}" data-key="card:${esc(event.id)}:${event.date}">
    <span class="cal-card-kind">${icon(event.done ? 'tick' : KINDS[event.kind][0])}${cardFact(event)}</span><strong>${esc(event.title)}</strong>${event.done ? `<span class="sr-only">, ${tr('hecho', 'done')}</span>` : ''}</button></li>`;

// ── Fila con su detalle ── `brief`: en «Próximas fechas», donde el día va arriba y las acciones son solo íconos.
const repeats = (entry) => (entry.repeat ? (entry.repeat === 'week' ? tr('cada semana', 'every week') : tr('cada mes', 'every month')) : '');
export const icsButton = (id, title, brief) => (brief ? `<button class="campus-icon-btn" type="button" data-ics="${esc(id)}" data-key="ics:${esc(id)}" title="${tr('A mi calendario', 'Add to my calendar')}" aria-label="${tr('A mi calendario', 'Add to my calendar')}: ${esc(title)}">${icon('download')}</button>`
    : `<button class="campus-link-btn" type="button" data-ics="${esc(id)}" data-key="ics:${esc(id)}">${icon('download')} ${tr('A mi calendario', 'Add to my calendar')}<span class="sr-only">: ${esc(title)}</span></button>`);
const goLabel = (event) => (event.kind === 'plan' ? tr('Ir a clases', 'Go to lessons') : event.kind === 'assignment' ? (event.done ? tr('Ver entrega', 'View submission') : tr('Abrir tarea', 'Open assignment')) : event.kind === 'lesson' ? tr('Ver la clase', 'Watch the lesson') : event.kind === 'call' ? tr('Ver llamada', 'View call') : event.kind === 'outing' ? tr('Abrir página', 'Open page') : tr('Abrir', 'Open'));
const openLink = (event, brief) => (!event.href ? '' : brief ? `<a class="campus-icon-btn" href="${esc(event.href)}" title="${goLabel(event)}" aria-label="${goLabel(event)} ${esc(event.title)}">${icon('chevronRight')}</a>`
    : `<a class="campus-more" href="${esc(event.href)}">${goLabel(event)}<span class="sr-only"> ${esc(event.title)}</span></a>`);
// Entrar a la llamada: solo si el equipo ya puso la dirección, es segura y la llamada no terminó.
const joinLink = (event) => (['call', 'teamcall'].includes(event.kind) && /^https:\/\//.test(event.link ?? '') && (event.end ?? new Date(event.at?.getTime() + 36e5)) > new Date()
    ? `<a class="btn btn-primary btn-small" href="${esc(event.link)}" target="_blank" rel="noopener noreferrer">${tr('Entrar', 'Join')}<span class="sr-only">: ${esc(event.title)} (${tr('se abre en otra pestaña', 'opens in a new tab')})</span></a>` : '');

export function row(event, { brief = false, when = '', courseTitle = () => '', exportable = false } = {}) {
    const [name, label] = KINDS[event.kind];
    const { entry } = event;
    const ref = entry ? `${esc(entry.id)}|${event.date}` : '';
    const late = event.late && !event.done;
    // Lo corto (el curso de una tarea, los minutos de una sesión) va en el mismo renglón.
    const inline = event.kind === 'assignment' || event.kind === 'lesson' || event.kind === 'plan';
    const facts = [event.at ? `<time datetime="${event.at.toISOString()}">${span(event)}</time>` : '', event.done && event.kind === 'assignment' ? tr('Entregada', 'Submitted') : '', late ? `<span class="cal-late">${tr('Fuera de fecha', 'Late')}</span>` : '', when, entry ? repeats(entry) : '', entry?.course ? esc(courseTitle(entry.course)) : '', inline ? esc(event.text) : ''].filter(Boolean);
    const mark = event.kind === 'todo'
        ? `<button class="cal-check" type="button" role="checkbox" aria-checked="${Boolean(event.done)}" data-cal-done="${ref}" data-key="done:${ref}" aria-label="${tr('Hecho', 'Done')}: ${esc(event.title)}">${icon('tick')}</button>`
        : `<span class="cal-row-icon">${icon(name)}</span>`;
    const title = entry ? `<button class="cal-open" type="button" data-cal-edit="${ref}" data-key="edit:${ref}" aria-describedby="cal-own-keys">${esc(event.title)}</button>` : esc(event.title);
    const actions = entry
        ? (brief ? '' : `<button class="campus-icon-btn" type="button" data-cal-edit="${ref}" title="${tr('Editar', 'Edit')}" aria-label="${tr('Editar', 'Edit')}: ${esc(event.title)}">${icon('pencil')}</button><button class="campus-icon-btn" type="button" data-cal-remove="${ref}" title="${tr('Borrar', 'Delete')}" aria-label="${tr('Borrar', 'Delete')}: ${esc(event.title)}">${icon('trash')}</button>`)
        : `${joinLink(event)}${openLink(event, brief)}${exportable ? icsButton(event.id, event.title, brief) : ''}`;
    return `<li class="cal-row${brief ? ' is-brief' : ''}${entry || brief ? ' has-side' : ''}" ${entry ? attrs(event) : `data-tone="${toneOf(event)}"${event.done ? ' data-done' : ''}`}>${mark}
        <div class="cal-row-main"><strong>${title}</strong><p class="cal-meta">${[...(event.work ? [] : [label()]), ...facts].join(' · ')}</p>${event.text && !brief && !inline ? `<p class="muted cal-text">${esc(event.text)}</p>` : ''}</div>${actions ? `<p class="cal-actions">${actions}</p>` : ''}</li>`;
}
export const studiedRow = (facts) => `<li class="cal-row" data-tone="studied"><span class="cal-row-icon">${icon('check')}</span><div class="cal-row-main"><strong>${tr('Estudiaste', 'You studied')}</strong><p class="cal-meta">${[tr('Actividad', 'Activity'), ...facts].join(' · ')}</p></div></li>`;

// ── Leyenda que filtra ──
export const legend = (hidden) => `<div class="cal-filters" role="group" aria-label="${tr('Qué se muestra en el calendario', 'What the calendar shows')}">${Object.entries(GROUPS).map(([id, [name, tone, label]]) => `<button type="button" data-cal-group="${id}" data-key="group:${id}" data-tone="${tone}" aria-pressed="${!hidden.includes(id)}">${icon(name)}<span>${label()}</span></button>`).join('')}${hidden.length ? `<button type="button" class="cal-show-all" data-cal-group="*" data-key="group:*">${tr('Mostrar todo', 'Show all')}</button>` : ''}</div>`;

export const addButton = (key, label = tr('Agregar nota, evento o pendiente', 'Add a note, event or to-do'), className = 'cal-add') => `<button class="${className}" type="button" data-cal-add="${key}" data-key="add:${key}">${icon('plus')} <span>${label}</span></button>`;
