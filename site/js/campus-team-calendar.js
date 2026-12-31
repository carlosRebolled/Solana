// Lo que va en el calendario de un equipo además de las clases: tareas, notas, eventos y llamadas. Quien dirige lo pone y lo cambia aquí;
// cada persona lo ve en su inicio y en su calendario. Son funciones que devuelven HTML con el texto escapado; los datos y los clics los
// maneja campus-organization.js, y la cuadrícula del mes está en campus-lesson-dates.js.
import { tr, esc } from './ui.js';
import { capital, count, day } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { sign } from './campus-calendar-views.js';
import { box, dueBadge, more, none } from './campus-team-kit.js';
import { groupTag, groupsOf, seasonText, smallDialog } from './campus-team-life.js';
import { ITEM_KINDS, itemProblem } from './team-items.js';

const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
// Ícono, nombre, color (los del calendario personal) y qué se pregunta en cada tipo.
export const ITEMS = {
    lesson: ['book', () => tr('Clase', 'Lesson'), 'course'],
    task: ['task', () => tr('Tarea', 'Task'), 'coral', () => tr('¿Qué hay que hacer o entregar?', 'What needs to be done or handed in?')],
    note: ['notes', () => tr('Nota', 'Note'), 'sand', () => tr('Escribe la nota', 'Write the note')],
    event: ['calendar', () => tr('Evento', 'Event'), 'sage', () => tr('¿Qué evento es?', 'What is the event?')],
    call: ['call', () => tr('Llamada', 'Call'), 'sky', () => tr('¿De qué es la llamada?', 'What is the call about?')]
};
// Para empezar sin pensar en la redacción: solo llenan el título.
const IDEAS = [['Leer el manual del personal', 'Read the staff handbook'], ['Confirmar el día de llegada', 'Confirm your arrival day'], ['Preparar el equipo de la lista', 'Pack the gear on the list'], ['Conocer las rutas y los puntos de encuentro', 'Get to know the trails and meeting points']];

const at = (item, time) => new Date(`${item.dueOn}T${time}`);
const clock = (item, time) => new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { hour: 'numeric', minute: '2-digit' }).format(at(item, time));
export const hours = (item) => (item.startsAt ? `${clock(item, item.startsAt)}${item.endsAt ? ` – ${clock(item, item.endsAt)}` : ''}` : '');
const when = (item) => (item.dueOn ? [item.kind === 'task' ? `${tr('Para el', 'Due')} ${day(item.dueOn, LONG)}` : capital(day(item.dueOn, LONG)), hours(item)].filter(Boolean).join(' · ') : tr('Sin fecha', 'No date'));
const doneOf = ({ people }) => people.filter((row) => row.doneAt).length;
const meter = (done, total) => `<span class="org-meter" aria-hidden="true"><i style="width:${total ? Math.round((done * 100) / total) : 0}%"></i></span>`;
const isPast = (item) => Boolean(item.dueOn && item.dueOn < schoolToday());
// Una llamada se abre hasta que pasa su día.
const join = (item) => (item.link && /^https:\/\//.test(item.link) && !isPast(item) ? `<a class="btn btn-outline btn-small item-join" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${sign('call')} ${tr('Entrar a la llamada', 'Join the call')}<span class="sr-only">: ${esc(item.title)} (${tr('se abre en otra pestaña', 'opens in a new tab')})</span></a>` : '');
const about = (item) => (item.detail ? `<p class="item-detail">${esc(item.detail)}</p>` : '');

// ---------- La cuadrícula ----------

/** Lo que va en cada día: día → fichas. Lo puesto por quien dirige se toca y se arrastra; las fechas de los cursos y de la temporada solo se leen. */
export function itemChips({ tasks = [], track, seasonOn }, hidden) {
    const days = new Map();
    const put = (date, html) => { if (date) days.set(date, [...(days.get(date) ?? []), `<li>${html}</li>`]); };
    if (!hidden.has('dates')) {
        const mark = (words, title = '') => `<span class="plan-mark" title="${esc([words, title].filter(Boolean).join(': '))}"><b>${sign('flag')}</b> ${words}${title ? `: ${esc(title)}` : ''}</span>`;
        put(seasonOn, mark(tr('Empieza la temporada', 'Season starts')));
        for (const course of track) { const name = tr(course.titleEs, course.titleEn || course.titleEs); put(course.opensOn, mark(tr('Abre', 'Opens'), name)); put(course.dueOn, mark(tr('Cierra', 'Closes'), name)); }
    }
    for (const item of tasks) if (!hidden.has(item.kind)) put(item.dueOn, `<button class="plan-chip is-item" type="button" draggable="true" data-plan-item="${esc(item.id)}" data-tone="${ITEMS[item.kind][2]}"${item.people.length && doneOf(item) === item.people.length ? ' data-done' : ''} title="${esc([ITEMS[item.kind][1](), hours(item), item.title].filter(Boolean).join(' · '))}"><b>${sign(ITEMS[item.kind][0])}</b> ${item.startsAt ? `<time>${clock(item, item.startsAt)}</time> ` : ''}${esc(item.title)}<span class="sr-only">, ${ITEMS[item.kind][1]()}. ${tr('Cambiar', 'Edit')}</span></button>`);
    return days;
}
/** Leyenda que filtra: los mismos íconos y colores que las fichas. */
export function itemLegend(hidden) {
    const row = (id, icon, tone, label) => `<button type="button" data-plan-filter="${id}" data-tone="${tone}" aria-pressed="${!hidden.has(id)}">${sign(icon)}<span>${label}</span></button>`;
    const plural = { lesson: tr('Clases', 'Lessons'), task: tr('Tareas', 'Tasks'), note: tr('Notas', 'Notes'), event: tr('Eventos', 'Events'), call: tr('Llamadas', 'Calls') };
    return `<div class="cal-filters item-filters" role="group" aria-label="${tr('Qué se muestra en el calendario', 'What the calendar shows')}">${Object.entries(ITEMS).map(([id, [icon, , tone]]) => row(id, icon, tone, plural[id])).join('')}${row('dates', 'flag', 'notice', tr('Cursos y temporada', 'Courses and season'))}</div>`;
}

// ---------- La lista de quien dirige ----------

function itemRow(item, names, opened) {
    const done = doneOf(item);
    const total = item.people.length;
    const task = item.kind === 'task';
    // Lo que se comprueba en persona: quien dirige marca a cada quien aquí mismo.
    const seen = () => `<div class="task-seen">${item.people.map((row) => `<label><input type="checkbox" data-task-seen="${esc(row.id)}"${row.doneAt ? ' checked' : ''}> <span>${esc(names.get(row.id) ?? '')}</span></label>`).join('')}</div>`;
    const list = (title, rows) => (rows.length ? `<div><strong>${title}</strong><ul>${rows.map((row) => `<li>${esc(names.get(row.id) ?? '')}</li>`).join('')}</ul></div>` : '');
    const people = !task ? '' : item.private ? `<div class="task-seen"><label><input type="checkbox" data-task-mark="${esc(item.id)}"${done ? ' checked' : ''}> <span>${tr('Hecho', 'Done')}</span></label></div>`
        : total ? `<details class="notice-read"${opened.has(item.id) ? ' open' : ''} data-task-people><summary>${meter(done, total)}<span>${done === total ? tr('Todas las personas lo tienen listo', 'Everyone has it ready') : tr(`${done} de ${total} lo tienen listo`, `${done} of ${total} have it ready`)}</span></summary>${item.inPerson ? seen() : `<div class="notice-people">${list(tr('Falta', 'Not yet'), item.people.filter((row) => !row.doneAt))}${list(tr('Listo', 'Ready'), item.people.filter((row) => row.doneAt))}</div>`}</details>`
            : `<p class="dir-none">${tr('Hoy no hay nadie a quien le toque.', 'There is nobody this is for today.')}</p>`;
    return `<li data-task="${esc(item.id)}"><div class="notice-head"><span class="item-kind" data-tone="${ITEMS[item.kind][2]}">${sign(ITEMS[item.kind][0])} ${ITEMS[item.kind][1]()}</span><h3>${esc(item.title)}</h3>${item.private ? `<span class="org-pill" data-tone="quiet">${tr('Solo yo', 'Only me')}</span>` : groupTag(item.group)}${item.inPerson ? `<span class="org-pill" data-tone="going">${tr('En persona', 'In person')}</span>` : ''}${task && done < total ? dueBadge(item.dueOn) : ''}</div>
        <small>${when(item)}</small>${about(item)}${people}
        <p class="grow-links">${join(item)}<button class="campus-link-btn" type="button" data-plan-item="${esc(item.id)}">${tr('Cambiar', 'Edit')}<span class="sr-only">: ${esc(item.title)}</span></button><button class="campus-link-btn" type="button" data-task-delete>${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(item.title)}</span></button></p></li>`;
}
/** Lo que viene y, aparte, lo que ya pasó. Una tarea vencida sigue arriba mientras falte alguien. `opened`: las que tienen su lista de personas a la vista. */
export function itemList({ members, tasks }, opened) {
    const names = new Map(members.map((row) => [row.id, row.name]));
    const over = (item) => isPast(item) && (item.kind !== 'task' || doneOf(item) === item.people.length);
    const rows = (list) => `<ul class="notice-list item-list">${list.map((item) => itemRow(item, names, opened)).join('')}</ul>`;
    const [next, past] = [tasks.filter((item) => !over(item)), tasks.filter(over).reverse()];
    return box('org-tasks', tr('Lo que viene', 'Coming up'), `${next.length ? rows(next) : none(tr('Todavía no hay tareas, notas, eventos ni llamadas. Toca un día del calendario para agregar lo primero.', 'There are no tasks, notes, events or calls yet. Select a day on the calendar to add the first one.'))}
        ${past.length ? `<details class="lesson-more"><summary>${tr('Lo que ya pasó', 'Past')} (${past.length})</summary>${rows(past)}</details>` : ''}`,
    { more: `<button class="btn btn-primary btn-small" type="button" data-plan-add="">${tr('Agregar', 'Add')}</button>` });
}

/** En el resumen de quien dirige: cuántas personas tienen todo listo. Sin tareas, no ocupa lugar. */
export function tasksBox({ tasks = [] }) {
    const shared = tasks.filter((item) => item.kind === 'task' && !item.private);
    const people = new Map();
    for (const { id, doneAt } of shared.flatMap((item) => item.people)) people.set(id, (people.get(id) ?? true) && Boolean(doneAt));
    if (!people.size) return '';
    const ready = [...people.values()].filter(Boolean).length;
    const next = shared.find((item) => doneOf(item) < item.people.length);
    return box('dir-tasks', tr('Tareas del equipo', 'Team tasks'), `<div class="notice-last"><strong>${tr(`${ready} de ${people.size} personas tienen todo listo`, `${ready} of ${people.size} people have everything ready`)}</strong>${next ? `<small>${tr('Lo que sigue:', 'Up next:')} ${esc(next.title)}${next.dueOn ? ` · ${tr('para el', 'due')} ${day(next.dueOn)}` : ''}</small>` : ''}${meter(ready, people.size)}</div>`, { more: more('#lesson-calendar', tr('Ver el calendario', 'See the calendar')) });
}

// ---------- La ventana para agregar o cambiar ----------

let lastKind = 'task'; // se recuerda mientras la página está abierta: quien agrega varias cosas no lo elige cada vez

/** `item`: lo que se cambia; sin él, algo nuevo el día `date`. `lessons`: la lista de clases para elegir, si hay. `save(tipo, datos)` y `remove(id)`. */
export function openItem({ members }, { item = null, date = '', lessons = '', hint = '' }, { save, remove }) {
    const kinds = [...(!item && lessons ? ['lesson'] : []), ...ITEM_KINDS];
    const kind = item?.kind ?? (kinds.includes(lastKind) ? lastKind : 'task');
    const groups = groupsOf(members);
    if (item?.group && !groups.includes(item.group)) groups.push(item.group);
    const option = (value, text, chosen) => `<option value="${esc(value)}"${chosen ? ' selected' : ''}>${esc(text)}</option>`;
    const own = item ?? {};
    // `data-for`: en qué tipos se ve cada campo.
    const part = (forKinds, html) => `<div class="item-field" data-for="${forKinds}">${html}</div>`;
    smallDialog(item ? tr('Cambiar', 'Edit') : date ? capital(day(date, LONG)) : tr('Agregar al calendario', 'Add to the calendar'), `
        <fieldset class="item-kinds"><legend class="sr-only">${tr('Tipo', 'Type')}</legend>${kinds.map((id) => `<label data-tone="${ITEMS[id][2]}"><input type="radio" name="kind" value="${id}"${id === kind ? ' checked' : ''}><span>${sign(ITEMS[id][0])} ${ITEMS[id][1]()}</span></label>`).join('')}</fieldset>
        ${lessons ? part('lesson', lessons) : ''}
        ${part('task note event call', `<label for="item-title"></label><input id="item-title" name="title" type="text" maxlength="120" autocomplete="off" value="${esc(own.title ?? '')}">`)}
        ${item ? '' : part('task', `<div class="task-ideas"><small>${tr('Ideas:', 'Ideas:')}</small>${IDEAS.map((idea) => `<button class="btn btn-outline btn-small" type="button" data-idea="${esc(tr(...idea))}">${tr(...idea)}</button>`).join('')}</div>`)}
        <div class="item-when"><div class="item-field"><label for="plan-date"></label><input id="plan-date" name="date" type="date" value="${esc(own.dueOn ?? date)}"></div>
            ${part('task event call', `<label for="item-start">${tr('Hora (opcional)', 'Time (optional)')}</label><input id="item-start" name="start" type="time" value="${esc(own.startsAt ?? '')}">`)}
            ${part('event call', `<label for="item-end">${tr('Termina (opcional)', 'Ends (optional)')}</label><input id="item-end" name="end" type="time" value="${esc(own.endsAt ?? '')}">`)}</div>
        ${part('call', `<label for="item-link">${tr('Enlace de la videollamada (opcional)', 'Video call link (optional)')}</label><input id="item-link" name="link" type="url" maxlength="500" placeholder="https://" value="${esc(own.link ?? '')}">`)}
        ${part('task note event call', `<label for="item-detail">${tr('Detalle (opcional)', 'Details (optional)')}</label><textarea id="item-detail" name="detail" rows="3" maxlength="500">${esc(own.detail ?? '')}</textarea>`)}
        ${part('task note event call', `<label for="item-for">${tr('Para', 'For')}</label><select id="item-for" name="for">${option('', tr('Todo el equipo', 'The whole team'), !own.group && !own.private)}${groups.map((name) => option(`g:${name}`, name, name === own.group)).join('')}${option('me', tr('Solo yo', 'Only me'), own.private)}</select>`)}
        ${part('task', `<fieldset class="task-who"><legend>${tr('¿Quién lo marca?', 'Who ticks it?')}</legend><label><input type="radio" name="who" value="self"${own.inPerson ? '' : ' checked'}> <span>${tr('Cada persona', 'Each person')}</span></label><label><input type="radio" name="who" value="director"${own.inPerson ? ' checked' : ''}> <span>${tr('Yo, cuando lo vea en persona', 'Me, once I’ve seen it in person')}</span></label></fieldset>`)}
        ${lessons ? part('lesson', `<p class="muted">${hint}</p>`) : ''}
        ${part('task note event call', `<p class="muted" data-item-hint></p>`)}`, tr('Guardar', 'Save'), async (fields) => {
        const chosen = fields.kind.value;
        const fail = (field, text) => { field.focus(); throw new Error(text); };
        if (chosen === 'lesson') {
            if (!fields.date.value) fail(fields.date, tr('Elige un día.', 'Choose a day.'));
            await save('lesson', { lesson: fields.lesson.value, date: fields.date.value });
        } else {
            const shows = (name) => !fields[name].closest('[hidden]');
            const read = (name) => (shows(name) ? fields[name].value.trim() : '') || null;
            if (fields.title.value.trim().length < 3) fail(fields.title, tr('Escribe al menos tres letras.', 'Write at least three letters.'));
            const target = fields.for.value;
            const data = { kind: chosen, title: fields.title.value.trim(), due_on: fields.date.value || null, starts_at: read('start'), ends_at: read('end'), link: read('link'), detail: read('detail'), group: target.startsWith('g:') ? target.slice(2) : '', private: target === 'me', in_person: chosen === 'task' && target !== 'me' && fields.who.value === 'director' };
            const problem = itemProblem({ kind: chosen, dueOn: data.due_on, startsAt: data.starts_at, endsAt: data.ends_at, link: data.link });
            if (problem) fail(fields[{ due_on: 'date', starts_at: 'start', ends_at: 'end', link: 'link' }[problem.field]], tr(...problem.text));
            await save(chosen, data);
        }
        if (!item) lastKind = chosen;
    });
    const dialog = document.querySelector('.remind-dialog[open]');
    const form = dialog.querySelector('form');
    dialog.classList.add('item-dialog');
    const paint = () => {
        const now = form.elements.kind.value;
        const mine = form.elements.for.value === 'me';
        for (const node of form.querySelectorAll('[data-for]')) node.hidden = !node.dataset.for.split(' ').includes(now);
        form.querySelector('.task-who').hidden = mine;
        if (ITEMS[now][3]) form.querySelector('[for="item-title"]').textContent = ITEMS[now][3]();
        form.querySelector('[for="plan-date"]').textContent = now === 'lesson' ? tr('Verla a más tardar el', 'Watch it by') : now === 'task' ? tr('Para cuándo (opcional)', 'By when (optional)') : tr('Día', 'Day');
        form.querySelector('[data-item-hint]').textContent = mine ? tr('Nadie más lo ve.', 'Nobody else sees it.') : tr('Tu equipo lo ve en su inicio y en su calendario. No pidas aquí datos médicos ni documentos.', 'Your team sees it on their home page and calendar. Don’t ask for medical details or documents here.');
    };
    form.addEventListener('change', paint);
    form.addEventListener('click', (event) => { const { idea } = event.target.closest('[data-idea]')?.dataset ?? {}; if (idea) { form.elements.title.value = idea; form.elements.title.focus(); } });
    if (item) {
        const button = Object.assign(document.createElement('button'), { type: 'button', className: 'campus-link-btn is-danger', textContent: tr('Borrar', 'Delete') });
        button.addEventListener('click', () => { dialog.close(); remove(item.id); });
        form.querySelector('.remind-actions').append(button);
    }
    paint();
    if (form.elements.kind.value !== 'lesson') form.elements.title.focus();
}

// ---------- Cada persona del equipo ----------

const FIRST = 5;
/** Su inicio: las tareas que le tocan, con su casilla, y lo próximo del equipo. */
export function ownItems({ tasks = [], seasonOn }) {
    const own = tasks.filter((item) => item.kind === 'task');
    const next = tasks.filter((item) => item.kind !== 'task' && !isPast(item)).slice(0, FIRST);
    const done = own.filter((item) => item.doneAt).length;
    const facts = (item) => [item.startsAt && item.dueOn ? `${day(item.dueOn, LONG)}, ${hours(item)}` : '', item.detail].filter(Boolean).map((text) => `<small>${esc(text)}</small>`).join('');
    const list = !own.length ? '' : box('team-tasks', tr('Lo que debes tener listo', 'What you need to have ready'), `${meter(done, own.length)}<ul class="team-tasks">${own.map((item) => `<li${item.doneAt ? ' data-done' : ''}>${item.inPerson ? `<p><span class="task-dot" aria-hidden="true">${item.doneAt ? '✓' : ''}</span> <span>${esc(item.title)}${facts(item)}<small>${item.doneAt ? tr('Lo comprobó quien dirige', 'Checked by your director') : tr('Lo marca quien dirige, en persona', 'Your director ticks this in person')}</small></span></p>` : `<label><input type="checkbox" data-task-mark="${esc(item.id)}"${item.doneAt ? ' checked' : ''}> <span>${esc(item.title)}${facts(item)}</span></label>`}${item.doneAt ? '' : dueBadge(item.dueOn)}</li>`).join('')}</ul>`,
        { hint: done === own.length ? tr('Tienes todo listo.', 'You have everything ready.') : `${tr(`Tienes listo ${done} de ${own.length}.`, `You have ${done} of ${own.length} ready.`)}${seasonText(seasonOn) ? ` ${seasonText(seasonOn)}.` : ''}` });
    const agenda = !next.length ? '' : box('team-agenda', tr('Próximo en tu equipo', 'Coming up on your team'), `<ul class="dir-list item-agenda">${next.map((item) => `<li><span class="item-kind" data-tone="${ITEMS[item.kind][2]}" title="${ITEMS[item.kind][1]()}">${sign(ITEMS[item.kind][0])}<span class="sr-only">${ITEMS[item.kind][1]()}</span></span><div><strong>${esc(item.title)}</strong><small>${when(item)}</small>${about(item)}${join(item)}</div></li>`).join('')}</ul>`, { more: more('#calendar', tr('Ver en el calendario', 'See in the calendar')) });
    return list + agenda;
}
const EVENT = { task: 'ready', note: 'teamnote', event: 'teamevent', call: 'teamcall' };
/** Lo que tiene fecha, para el calendario del campus. */
export const itemEvents = ({ name, tasks = [] }) => tasks.filter((item) => item.dueOn).map((item) => ({ id: `preparacion-${item.id}`, date: item.dueOn, at: item.startsAt ? at(item, item.startsAt) : null, end: item.endsAt ? at(item, item.endsAt) : null, kind: EVENT[item.kind], title: item.title, text: item.detail || name, href: item.kind === 'task' ? '#home' : '', link: item.link ?? '', done: Boolean(item.doneAt), late: false }));
/** Para el archivo de fechas de quien dirige. */
export const itemDays = ({ tasks = [] }) => tasks.filter((item) => item.dueOn).map((item) => ({ id: item.id, date: item.dueOn, title: `${ITEMS[item.kind][1]()}: ${[hours(item), item.title].filter(Boolean).join(' · ')}` }));
export const itemCount = (tasks, date, hidden) => { const list = tasks.filter((item) => item.dueOn === date && !hidden.has(item.kind)); return list.length ? count(list.length, 'cosa más', 'cosas más', 'other item', 'other items') : ''; };
