// Vista de «Agenda del equipo»: lo que hay por hacer, y un mes con lo que tiene fecha (aperturas, avisos, artículos, llamadas y pendientes).
import { esc, plural } from '../core/format.js';
import { head, pager, emptyArt } from '../core/html.js';
import { chip, listUrl } from '../core/filters.js';
import { icon } from '../core/icons.js';
import { schoolToday } from '../../js/course-sale.js';
import { daysUntil, taskRow } from './team.js';
import { tr, locale, named } from '../core/language.js';

// Filtros: [dirección, filtro en el servidor, nombre].
export const VIEWS = [['', 'mine', tr('Para mí', 'Mine')], ['equipo', 'all', tr('Todo el equipo', 'Everyone')], ['hechas', 'done', tr('Hechos', 'Done')]];
export const viewOf = (slug) => VIEWS.find(([key]) => key === slug) ?? VIEWS[0];

// ---------- Pendientes ----------

const GROUPS = [
    [tr('Vencidos', 'Overdue'), (days) => days !== null && days < 0], [tr('Hoy y los próximos siete días', 'Today and the next seven days'), (days) => days !== null && days >= 0 && days <= 7],
    [tr('Más adelante', 'Later'), (days) => days > 7], [tr('Sin fecha', 'No date'), (days) => days === null]
];

const NONE = {
    mine: [tr('No tienes nada pendiente', 'You’re all caught up'), tr('Aquí sale lo que te asignen y lo que no tiene a nadie asignado.', 'To-dos assigned to you, and those with no one assigned, show up here.')],
    all: [tr('El equipo no tiene nada pendiente', 'The team has no open to-dos'), tr('Anota lo que haya que hacer y quién lo hace.', 'Write down what needs doing and who will do it.')],
    done: [tr('Todavía no hay pendientes hechos', 'Nothing done yet'), tr('Al marcar uno como hecho, queda aquí con quién lo hizo y cuándo.', 'When you mark one as done, it stays here with who did it and when.')]
};
const nothing = (view) => `<div class="team-none">${emptyArt('tareas')}<div><h2>${NONE[view][0]}</h2><p class="adm-muted">${NONE[view][1]}</p>${view === 'done' ? '' : `<button class="adm-btn ghost" type="button" data-task-new>${tr('Crear un pendiente', 'Create a to-do')}</button>`}</div></div>`;

export function taskList(data, view) {
    if (!data.tasks.length) return nothing(view);
    const rows = (tasks) => `<ul class="team-tasks">${tasks.map((task) => taskRow(task, { today: data.today })).join('')}</ul>`;
    if (view === 'done') return rows(data.tasks);
    const days = (task) => (task.due_on ? daysUntil(task.due_on, data.today) : null);
    return GROUPS.map(([title, belongs]) => [title, data.tasks.filter((task) => belongs(days(task)))]).filter(([, tasks]) => tasks.length)
        .map(([title, tasks]) => `<section class="team-group"><h2>${title} <span class="adm-count-soft">${tasks.length}</span></h2>${rows(tasks)}</section>`).join('');
}

// ---------- Agenda ----------

const utc = (date) => new Date(`${date}T00:00:00Z`);
const plus = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const format = (options) => { const formatter = new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' }); return (date) => formatter.format(utc(date)); };
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const monthName = format({ month: 'long', year: 'numeric' });
const weekdayName = format({ weekday: 'short' });
const longDay = format({ weekday: 'long', day: 'numeric', month: 'long' });

export const monthOf = (value, today = schoolToday()) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? '') ? value : today.slice(0, 7));
export const nextMonth = (month, step) => { const date = utc(`${month}-01`); date.setUTCMonth(date.getUTCMonth() + step); return date.toISOString().slice(0, 7); };
// Primer y último día que se ven: semanas completas, de lunes a domingo.
export function monthRange(month) {
    const first = `${month}-01`;
    const last = plus(`${nextMonth(month, 1)}-01`, -1);
    return { from: plus(first, -((utc(first).getUTCDay() + 6) % 7)), to: plus(last, (7 - utc(last).getUTCDay()) % 7) };
}
// Lo que se pide para la agenda. En el mes de hoy alcanza dos meses: a fin de mes, lo que viene ya está en el siguiente.
export function agendaRange(month, today = schoolToday()) {
    const { from, to } = monthRange(month);
    const ahead = plus(today, 60);
    return { from, to: month === today.slice(0, 7) && ahead > to ? ahead : to };
}

const KINDS = {
    course: { icon: 'cursos', name: tr('Abre un curso', 'Course opens'), href: (item) => `#/cursos/${encodeURIComponent(item.id)}` },
    notice: { icon: 'notificaciones', name: tr('Aviso con fecha', 'Dated notification'), href: (item) => `#/notificaciones/${encodeURIComponent(item.id)}` },
    scheduled: { icon: 'notificaciones', name: tr('Aviso programado', 'Scheduled notification'), href: (item) => `#/notificaciones?programada=${encodeURIComponent(item.id)}` },
    post: { icon: 'blog', name: tr('Artículo publicado', 'Post published'), href: (item) => `#/blog?editar=${encodeURIComponent(item.id)}` },
    call: { icon: 'llamadas', name: tr('Llamada', 'Call'), href: (item) => `#/llamadas/${encodeURIComponent(item.id)}` },
    task: { icon: 'tareas', name: tr('Pendiente', 'To-do') }
};
// «15:00» → «3:00 PM» o «3:00 p. m.», como en las demás horas del panel.
const hour = (time) => (/^\d\d:\d\d$/.test(time) ? new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${time}:00Z`)).replace(/\s/g, '\u00a0') : time);
const kindName = (item) => (item.type === 'call' ? [tr('Llamada', 'Call'), item.done ? tr('hecha', 'done') : item.assignee].filter(Boolean).join(' · ') : item.type === 'post' && item.upcoming ? tr('Artículo por publicar', 'Post to be published') : item.type === 'task' ? [tr('Pendiente', 'To-do'), item.done ? tr('hecho', 'done') : item.task.forMe ? tr('para ti', 'for you') : item.task.assignee?.name].filter(Boolean).join(' · ') : KINDS[item.type].name);

const agendaItem = (item) => {
    const inside = `<span class="agenda-icon is-${item.type}">${icon(KINDS[item.type].icon)}</span><span class="agenda-text"><strong>${esc(named(item))}</strong><small>${esc(kindName(item))}${item.time ? ` · ${esc(hour(item.time))}` : ''}</small></span>`;
    return `<li${item.done ? ' class="is-done"' : ''}>${item.type === 'task' ? `<button type="button" data-task-open="${esc(item.id)}">${inside}</button>` : `<a href="${esc(KINDS[item.type].href(item))}">${inside}</a>`}</li>`;
};
const byDay = (items) => [...new Set(items.map((item) => item.date))].map((date) => [date, items.filter((item) => item.date === date)]);
const relative = (date, today) => ({ 0: tr('Hoy', 'Today'), 1: tr('Mañana', 'Tomorrow') }[daysUntil(date, today)]);
const dayBlock = ([date, items], today) => `<section class="agenda-day"><h3>${relative(date, today) ? `${relative(date, today)}, ${esc(longDay(date))}` : esc(sentence(longDay(date)))}</h3><ul>${items.map(agendaItem).join('')}</ul></section>`;

function calendar({ month, items, today, selected }) {
    const { from, to } = monthRange(month);
    const days = Array.from({ length: daysUntil(to, from) + 1 }, (_, index) => plus(from, index));
    const cell = (date) => {
        const found = items.filter((item) => item.date === date);
        const classes = [date.slice(0, 7) === month ? '' : 'is-outside', date === today ? 'is-today' : '', found.length ? 'has-items' : ''].filter(Boolean).join(' ');
        const number = `<span class="agenda-number">${Number(date.slice(8))}</span>`;
        if (!found.length) return `<td class="${classes}"${date === today ? ' aria-current="date"' : ''}><span class="agenda-cell">${number}</span></td>`;
        const kinds = [...new Set(found.map((item) => item.type))];
        return `<td class="${classes}"${date === today ? ' aria-current="date"' : ''}><button class="agenda-cell" type="button" data-day="${date}" aria-pressed="${date === selected}" aria-label="${esc(longDay(date))}: ${plural(found.length, ...tr(['cosa', 'cosas'], ['item', 'items']))}">${number}<span class="agenda-dots" aria-hidden="true">${kinds.map((kind) => `<i class="is-${kind}"></i>`).join('')}</span></button></td>`;
    };
    const weeks = Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
    return `<table class="agenda-month"><thead><tr>${days.slice(0, 7).map((date) => `<th scope="col">${esc(weekdayName(date).replace('.', ''))}</th>`).join('')}</tr></thead><tbody>${weeks.map((week) => `<tr>${week.map(cell).join('')}</tr>`).join('')}</tbody></table>`;
}

// Con menos cosas que estas en lo que queda del mes, «Lo que viene» sigue con las del próximo.
const COMING = 6;

// `selected`: el día que se tocó; sin él, lo que viene (o todo el mes, si no es el de hoy).
export function agendaCard({ month, items, drafts, today, selected = null }) {
    const current = month === today.slice(0, 7);
    const { to } = monthRange(month);
    const shown = selected ? items.filter((item) => item.date === selected) : current ? items.filter((item) => item.date >= today).filter((item, index) => item.date <= to || index < COMING) : items.filter((item) => item.date.slice(0, 7) === month);
    const kinds = [...new Set(items.filter((item) => item.date <= to).map((item) => item.type))];
    // Con poco por venir, los artículos sin fecha van debajo de eso y no del mes: a la derecha quedaría un hueco.
    const few = shown.length < 4 && drafts.length && current && !selected;
    return `<section class="adm-card agenda" id="agenda"><div class="agenda-body${few ? ' is-few' : ''}"><div class="agenda-when"><div class="agenda-head"><h2>${tr('Agenda', 'Agenda')}</h2><div class="agenda-nav"><button class="adm-btn ghost sm" type="button" data-month="${nextMonth(month, -1)}" aria-label="${tr('Mes anterior', 'Previous month')}">←</button><strong role="status">${esc(sentence(monthName(`${month}-01`)))}</strong><button class="adm-btn ghost sm" type="button" data-month="${nextMonth(month, 1)}" aria-label="${tr('Mes siguiente', 'Next month')}">→</button></div></div>
        ${calendar({ month, items, today, selected })}
        ${kinds.length > 1 ? `<p class="agenda-key" aria-hidden="true">${kinds.map((kind) => `<span><i class="is-${kind}"></i>${{ course: tr('Aperturas', 'Openings'), notice: tr('Avisos con fecha', 'Dated notifications'), scheduled: tr('Avisos programados', 'Scheduled notifications'), post: tr('Artículos', 'Posts'), task: tr('Pendientes', 'To-dos'), call: tr('Llamadas', 'Calls') }[kind]}</span>`).join('')}</p>` : ''}</div>
        <div class="agenda-list"><div class="agenda-list-head"><h2>${selected ? esc(sentence(longDay(selected))) : current ? tr('Lo que viene', 'Coming up') : esc(sentence(monthName(`${month}-01`)))}</h2>${selected ? `<button class="adm-btn ghost sm" type="button" data-day="">${tr('Ver todo', 'View all')}</button>` : current ? '' : `<button class="adm-btn ghost sm" type="button" data-month="${today.slice(0, 7)}">${tr('Volver a hoy', 'Back to today')}</button>`}</div>
        ${shown.length ? (selected ? `<ul>${shown.map(agendaItem).join('')}</ul>` : byDay(shown).map((entry) => dayBlock(entry, today)).join('')) : `<p class="adm-muted">${current ? tr('No hay nada con fecha en las próximas semanas.', 'Nothing has a date in the coming weeks.') : tr('Nada con fecha en este mes.', 'Nothing has a date in this month.')}</p>`}</div>
        ${drafts.length && current && !selected ? `<div class="agenda-list agenda-drafts"><h2>${tr('Artículos sin fecha', 'Posts without a date')}</h2><ul>${drafts.slice(0, 5).map((post) => `<li><a href="#/blog?editar=${encodeURIComponent(post.id)}"><span class="agenda-icon is-post">${icon('blog')}</span><span class="agenda-text"><strong>${esc(named(post))}</strong><small>${tr('Borrador', 'Draft')}${post.author ? ` · ${esc(post.author)}` : ''}</small></span></a></li>`).join('')}</ul></div>` : ''}</div></section>`;
}

// ---------- Página ----------

// Hasta aquí la lista es corta: va a todo el ancho y la agenda debajo, para no dejar un hueco a su lado.
const FEW = 6;

export function tasksPage({ data, slug, agenda }) {
    const [key, view] = viewOf(slug);
    return `${head(tr('Agenda del equipo', 'Team agenda'), tr('Lo que hay por hacer, quién lo hace y lo que viene.', 'What needs doing, who’s doing it and what’s coming up.'), `<button class="adm-btn" type="button" id="new-task">${tr('Nuevo pendiente', 'New to-do')}</button>`)}
        <div class="team-page"><div class="team-main"><nav class="adm-chips" aria-label="${tr('Filtrar pendientes', 'Filter to-dos')}">${VIEWS.map(([to, name, text]) => chip({ href: listUrl('tareas', { ver: to }), text, count: data.counts[name], on: to === key })).join('')}</nav>
            <div class="adm-card" id="team-list"${agenda && data.tasks.length <= FEW ? ' data-few' : ''}>${taskList(data, view)}${pager(data, listUrl('tareas', { ver: key }))}</div></div>
        ${agenda ? agendaCard(agenda) : ''}</div>`;
}
