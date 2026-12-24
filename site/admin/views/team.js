// Vistas del trabajo en equipo que se usan en varias secciones: notas con autor y fecha, pendientes enlazados y lo que se pasa a la
// administración. La sección «Agenda del equipo» está en tasks.js.
import { esc, day, when, dateText, plural, pill } from '../core/format.js';
import { avatar, check, field, formFoot, select } from '../core/html.js';
import { icon } from '../core/icons.js';
import { schoolToday } from '../../js/course-sale.js';
import { tr, locale, named } from '../core/language.js';

export const NOTE_MAX = 1000;

// ---------- Fechas de los pendientes ----------

const format = (options) => { const formatter = new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' }); return (date) => formatter.format(new Date(`${date}T00:00:00Z`)); };
const dayMonth = format({ weekday: 'short', day: 'numeric', month: 'short' });
export const daysUntil = (date, today = schoolToday()) => Math.round((Date.parse(date) - Date.parse(today)) / 864e5);

// Cuándo vence, como se diría: { text, kind }. `kind`: late, soon o nada.
export function dueLabel(due, today = schoolToday()) {
    if (!due) return null;
    const days = daysUntil(due, today);
    if (days < 0) return { kind: 'late', text: days === -1 ? tr('Venció ayer', 'Due yesterday') : tr(`Venció hace ${-days} días`, `${-days} days overdue`) };
    if (days === 0) return { kind: 'soon', text: tr('Hoy', 'Today') };
    if (days === 1) return { kind: 'soon', text: tr('Mañana', 'Tomorrow') };
    return { kind: '', text: due.slice(0, 4) === today.slice(0, 4) || days < 60 ? dayMonth(due) : dateText(due) };
}

// ---------- Pendientes ----------

export const LINK_TYPES = {
    course: { icon: 'cursos', name: tr('Curso', 'Course'), href: (id) => `#/cursos/${encodeURIComponent(id)}` },
    post: { icon: 'blog', name: tr('Artículo', 'Post'), href: (id) => `#/blog?editar=${encodeURIComponent(id)}` },
    feedback: { icon: 'mensajes', name: tr('Mensaje de', 'Message from'), href: (id) => `#/mensajes?estado=todos&mensaje=${encodeURIComponent(id)}` },
    chat: { icon: 'chat', name: tr('Chat con', 'Chat with'), href: (id) => `#/chat/${encodeURIComponent(id)}` }
};
export const linkTitle = (link) => (link.title ? named(link) : '');
const linkText = (link) => (['feedback', 'chat'].includes(link.type) ? `${LINK_TYPES[link.type].name} ${linkTitle(link)}` : linkTitle(link));

// A qué está enlazada. Si ya no existe, se dice.
export function linkChip(link) {
    if (!link) return '';
    const { icon: name, href } = LINK_TYPES[link.type];
    if (!linkTitle(link)) return `<span class="team-link is-gone">${icon(name)}<span>${tr('Ya no existe', 'No longer exists')}</span></span>`;
    return `<a class="team-link" href="${esc(href(link.id))}">${icon(name)}<span>${['course', 'post'].includes(link.type) ? `<span class="sr-only">${LINK_TYPES[link.type].name}: </span>` : ''}${esc(linkText(link))}</span></a>`;
}

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.8 3.8 7.4-8"/></svg>';
const checkbox = (task) => `<button class="team-check" type="button" role="checkbox" aria-checked="${Boolean(task.done_at)}" data-task-done="${esc(task.id)}" aria-label="${task.done_at ? tr(`Volver a abrir «${esc(task.title)}»`, `Reopen “${esc(task.title)}”`) : tr(`Marcar «${esc(task.title)}» como hecho`, `Mark “${esc(task.title)}” as done`)}">${TICK}</button>`;

// De quién es y quién lo pidió, sin repetir lo que ya se sabe.
function whose(task) {
    const who = task.forMe ? '' : task.assignee ? tr(`Para ${task.assignee.name}`, `For ${task.assignee.name}`) : tr('De cualquiera del equipo', 'Anyone on the team');
    const by = task.mine || !task.author ? '' : tr(`Lo pidió ${task.author}`, `Asked by ${task.author}`);
    return [who, by].filter(Boolean);
}

// Un renglón. `brief`: sin el detalle ni el enlace (en las notas de algo ya se sabe de qué es). `own`: en «Tus pendientes», solo qué y cuándo.
export function taskRow(task, { today = schoolToday(), brief = false, own = false } = {}) {
    const due = task.done_at ? null : dueLabel(task.due_on, today);
    const facts = task.done_at ? [task.finisher ? tr(`Lo hizo ${task.finisher} el ${day(task.done_at)}`, `Done by ${task.finisher} on ${day(task.done_at)}`) : tr(`Hecho el ${day(task.done_at)}`, `Done on ${day(task.done_at)}`)] : whose(task);
    return `<li class="team-task${task.done_at ? ' is-done' : ''}" data-task="${esc(task.id)}">${checkbox(task)}<div class="team-task-text"><button type="button" class="team-task-title" data-task-open="${esc(task.id)}">${esc(task.title)}</button>
        ${task.detail && !brief && !own ? `<p class="team-task-detail">${esc(task.detail)}</p>` : ''}
        <p class="team-task-facts">${due ? `<span class="team-due${due.kind ? ` is-${due.kind}` : ''}">${icon('calendario')}${esc(due.text)}</span>` : ''}${brief ? '' : linkChip(task.link)}${(own ? [] : facts).map((text) => `<span>${esc(text)}</span>`).join('')}</p></div>
        ${brief || own || !task.assignee ? '' : avatar(task.assignee.name)}</li>`;
}

// Crear o editar. `team`: a quién se le puede dar. `links`: { courses, posts } para elegir; si viene `fixed`, ya se sabe de qué es.
export function taskForm(task, { team, links = null, fixed = null, me }) {
    const people = [['', tr('Cualquiera del equipo', 'Anyone on the team')], ...team.map((person) => [person.id, person.id === me ? tr(`${person.name} (tú)`, `${person.name} (you)`) : person.name])];
    if (task?.assignee && !team.some((person) => person.id === task.assignee.id)) people.push([task.assignee.id, task.assignee.name]);
    const now = task?.link ?? fixed;
    const chosen = now ? `${now.type}:${now.id}` : '';
    const option = ([key, text]) => `<option value="${esc(key)}"${key === chosen ? ' selected' : ''}>${esc(text)}</option>`;
    const groups = links ? [[tr('Cursos', 'Courses'), links.courses, 'course'], [tr('Artículos', 'Posts'), links.posts, 'post']].map(([label, list, type]) => [label, list.map(([id, text]) => [`${type}:${id}`, text])]) : [];
    const known = groups.some(([, list]) => list.some(([key]) => key === chosen));
    return `<form novalidate><h2>${task ? tr('Editar pendiente', 'Edit to-do') : tr('Nuevo pendiente', 'New to-do')}</h2>
        ${fixed ? `<p class="team-about">${linkChip(fixed).replace('<a ', '<span ').replace(/ href="[^"]*"/, '').replace('</a>', '</span>')}</p>` : ''}
        <div class="adm-form">${field('title', tr('Qué hay que hacer', 'What needs doing'), task?.title, { required: true, wide: true, attrs: 'maxlength="160" autofocus autocomplete="off"' })}
        ${select('assigned_to', tr('Quién lo hace', 'Who does it'), people, task ? task.assignee?.id ?? '' : me)}
        ${field('due_on', tr('Para cuándo (opcional)', 'Due date (optional)'), task?.due_on ?? '', { type: 'date' })}
        ${field('detail', tr('Detalles (opcional)', 'Details (optional)'), task?.detail, { type: 'textarea', wide: true, attrs: 'maxlength="2000" rows="3"' })}
        ${links ? `<label class="adm-field wide"><span>${tr('Sobre qué es (opcional)', 'What it’s about (optional)')}</span><select name="link"><option value="">${tr('Nada en particular', 'Nothing in particular')}</option>${chosen && !known ? option([chosen, linkTitle(now) ? linkText(now) : tr('Ya no existe', 'No longer exists')]) : ''}${groups.filter(([, list]) => list.length).map(([label, list]) => `<optgroup label="${label}">${list.map(option).join('')}</optgroup>`).join('')}</select></label>` : ''}</div>
        ${formFoot(task ? tr('Guardar', 'Save') : tr('Crear pendiente', 'Create to-do')).replace('<div class="adm-form-foot">', `<div class="adm-form-foot">${task ? `<button class="adm-btn danger team-foot-first" type="button" data-task-remove>${tr('Borrar', 'Delete')}</button>` : ''}`)}</form>`;
}

// El pendiente de otra persona, solo para leer: se puede marcar como hecho.
export const taskView = (task) => `<div class="adm-dialog-body"><h2>${esc(task.title)}</h2>${task.detail ? `<p class="adm-pre">${esc(task.detail)}</p>` : ''}
    <dl class="team-facts"><div><dt>${tr('Quién lo hace', 'Who does it')}</dt><dd>${task.assignee ? esc(task.assignee.name) : tr('Cualquiera del equipo', 'Anyone on the team')}</dd></div>${task.due_on ? `<div><dt>${tr('Para cuándo', 'Due date')}</dt><dd>${dateText(task.due_on)}</dd></div>` : ''}${task.author ? `<div><dt>${tr('Lo pidió', 'Asked by')}</dt><dd>${esc(task.author)}</dd></div>` : ''}</dl>
    ${task.link ? `<p>${linkChip(task.link)}</p>` : ''}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button><button class="adm-btn" type="button" data-task-toggle>${task.done_at ? tr('Volver a abrir', 'Reopen') : tr('Marcar como hecho', 'Mark as done')}</button></div></div>`;

// ---------- Pasar a la administración ----------

export const REASONS = { payment: tr('Un pago', 'A payment'), price: tr('Un precio', 'A price'), personal: tr('Datos personales', 'Personal data'), other: tr('Otra cosa', 'Something else') };
const HINTS = {
    payment: tr('Reembolsos, facturas o un cobro que no salió.', 'Refunds, invoices or a payment that failed.'), price: tr('Descuentos, grupos o becas.', 'Discounts, groups or scholarships.'),
    personal: tr('Ver, corregir o borrar sus datos o su cuenta.', 'See, correct or delete their data or account.'), other: tr('Cuéntalo abajo en una línea.', 'Say what it is below, in one line.')
};
const quoted = (text) => tr(`«${text}»`, `“${text}”`);

export const passForm = ({ type, name }) => `<form novalidate><h2>${tr('Pasar a la administración', 'Pass to administrators')}</h2>
    <p class="adm-muted">${type === 'chat' ? tr(`Sale de tus chats sin responder. ${esc(name)} no se entera del cambio.`, `It leaves your unanswered chats. ${esc(name)} isn’t told about the change.`) : tr('Sale de tus mensajes por atender. Cuando te contesten, lo ves en tu inicio.', 'It leaves your messages to handle. When they answer, you’ll see it in your overview.')}</p>
    <fieldset class="team-reasons"><legend>${tr('¿Por qué?', 'Why?')}</legend>${Object.entries(REASONS).map(([key, text]) => `<label class="team-reason"><input type="radio" name="reason" value="${key}" required><span><strong>${text}</strong><small>${HINTS[key]}</small></span></label>`).join('')}</fieldset>
    <div class="adm-form">${field('note', tr('Lo que deben saber (opcional)', 'What they should know (optional)'), '', { type: 'textarea', wide: true, attrs: 'maxlength="300" rows="2"' })}</div>
    ${formFoot(tr('Pasar a la administración', 'Pass to administrators'))}</form>`;

export const handBackForm = ({ type, handoff, name }) => `<form novalidate><h2>${handoff?.from ? tr(`Devolver a ${esc(handoff.from)}`, `Hand back to ${esc(handoff.from)}`) : tr('Devolver al equipo', 'Hand back to the team')}</h2>
    ${handoff?.reason || handoff?.note ? `<blockquote class="adm-quote">${handoff.reason ? `<strong>${REASONS[handoff.reason]}</strong>` : ''}${handoff.note ? `${handoff.reason ? '<br>' : ''}${esc(handoff.note)}` : ''}</blockquote>` : ''}
    <div class="adm-form">${field('answer', tr('Tu respuesta para el equipo (opcional)', 'Your reply to the team (optional)'), '', { type: 'textarea', wide: true, attrs: 'maxlength="300" rows="3" autofocus', help: tr(`${name} no la ve. Quien te lo pasó la lee en su inicio.`, `${name} won’t see it. Whoever passed it to you will read it in their overview.`) })}
    ${type === 'feedback' ? `<div class="wide">${check('done', tr('Dejar el mensaje como resuelto', 'Mark the message as resolved'), true)}</div>` : ''}</div>${formFoot(tr('Devolver', 'Hand back'))}</form>`;

// Qué pasó con esto y la administración: quién lo pasó y por qué, o qué contestaron. `answers`: esta cuenta es de la administración.
export function handoffBand(handoff, { passed, answers = false, compact = false } = {}) {
    if (!handoff && !passed) return '';
    if (!handoff) return `<div class="team-band">${icon('relevo')}<div><p><strong>${tr('Lo tiene la administración', 'With administrators')}</strong></p></div></div>`;
    const line = (text) => (text ? `<p class="team-band-quote">${esc(quoted(text))}</p>` : '');
    if (handoff.open) return `<div class="team-band">${icon('relevo')}<div><p><strong>${answers && !handoff.mine ? tr(`${esc(handoff.from ?? 'Alguien del equipo')} te lo pasó`, `${esc(handoff.from ?? 'Someone on the team')} passed this to you`) : tr('Lo tiene la administración', 'With administrators')}</strong>${handoff.reason ? ` · ${REASONS[handoff.reason]}` : ''} <time class="adm-muted" datetime="${esc(handoff.at)}" title="${esc(when(handoff.at))}">${day(handoff.at)}</time></p>${line(handoff.note)}</div></div>`;
    if (compact && (handoff.seen || !handoff.mine)) return '';
    return `<div class="team-band is-back">${icon('devuelto')}<div><p><strong>${tr(`Contestó ${esc(handoff.answeredBy ?? 'la administración')}`, `Answered by ${esc(handoff.answeredBy ?? 'administrators')}`)}</strong> <time class="adm-muted" datetime="${esc(handoff.answeredAt)}" title="${esc(when(handoff.answeredAt))}">${day(handoff.answeredAt)}</time></p>${line(handoff.answer) || `<p class="adm-muted">${tr('Ya lo atendió, sin dejar un mensaje.', 'It was handled, with no message left.')}</p>`}</div>
        ${handoff.mine && !handoff.seen ? `<button class="adm-btn ghost sm" type="button" data-seen="${esc(handoff.id)}">${tr('Entendido', 'Got it')}</button>` : ''}</div>`;
}

// ---------- Notas ----------

const noteItem = (note) => `<li class="team-note" data-note="${esc(note.id)}">${avatar(note.author ?? '')}<div><p class="team-note-by"><strong>${esc(note.mine ? tr('Tú', 'You') : note.author ?? tr('Alguien que ya no está en el equipo', 'Someone no longer on the team'))}</strong> <time class="adm-muted" datetime="${esc(note.at)}" title="${esc(when(note.at))}">${when(note.at)}</time>${note.canDelete ? `<button class="team-note-remove" type="button" data-note-remove="${esc(note.id)}" aria-label="${tr('Borrar esta nota', 'Delete this note')}" title="${tr('Borrar', 'Delete')}">×</button>` : ''}</p><p class="team-note-body">${esc(note.body)}</p></div></li>`;

// Pendientes y notas del equipo sobre un mensaje, una conversación, un curso o un artículo. `target`: { type, id, name }.
export function deskPanel(desk, { target }) {
    const scope = { feedback: tr('Solo las ve el equipo.', 'Only the team sees these.'), chat: tr(`${esc(target.name)} no las ve.`, `${esc(target.name)} doesn’t see these.`), course: tr('Solo las ve el equipo.', 'Only the team sees these.'), post: tr('Solo las ve el equipo.', 'Only the team sees these.') }[target.type];
    return `<div class="team-desk" data-desk="${target.type}:${esc(target.id)}">
        <section><div class="team-desk-head"><h3>${tr('Notas del equipo', 'Team notes')}</h3><span class="adm-muted">${scope}</span></div>
            ${desk.notes.length ? `<ol class="team-notes">${desk.notes.map(noteItem).join('')}</ol>` : ''}
            <form class="team-note-form" novalidate><label><span class="sr-only">${tr('Nueva nota para el equipo', 'New note for the team')}</span><textarea name="note" rows="1" maxlength="${NOTE_MAX}" placeholder="${desk.notes.length ? tr('Agregar una nota…', 'Add a note…') : tr('Escribe la primera nota…', 'Write the first note…')}"></textarea></label><button class="adm-btn ghost sm" type="submit">${tr('Agregar', 'Add')}</button><p class="adm-error" role="alert"></p></form></section>
        <section><div class="team-desk-head"><h3>${tr('Pendientes', 'To-dos')}</h3><button class="adm-btn ghost sm" type="button" data-task-new>${icon('nuevo')}${tr('Nuevo pendiente', 'New to-do')}</button></div>
            ${desk.tasks.length ? `<ul class="team-tasks">${desk.tasks.map((task) => taskRow(task, { brief: true })).join('')}</ul>` : ''}</section></div>`;
}
// Cuánto hay anotado, para los botones que lo abren.
export const deskCount = (desk) => desk.notes.length + desk.tasks.length;

// ---------- Tarjetas para el inicio ----------

const card = (id, name, title, total, link, body) => `<section class="adm-card adm-work-card" id="work-${id}"><div class="adm-row-between"><h2>${icon(name)}${title}${total ? ` <span class="adm-count-soft">${total}</span>` : ''}</h2>${link}</div>${body}</section>`;

// «Tus pendientes»: lo que vence antes.
export function tasksCard(desk) {
    const link = `<a class="adm-link adm-small" href="#/tareas">${tr('Ver todos', 'View all')}</a>`;
    if (!desk.tasks.length) return card('tasks', 'tareas', tr('Tus pendientes', 'Your to-dos'), 0, `<a class="adm-link adm-small" href="#/tareas?nuevo=1">${tr('Nuevo pendiente', 'New to-do')}</a>`, `<p class="adm-muted">${tr('No tienes nada pendiente.', 'You have no open to-dos.')}</p>`);
    return card('tasks', 'tareas', tr('Tus pendientes', 'Your to-dos'), desk.open, link, `<ul class="team-tasks">${desk.tasks.slice(0, 4).map((task) => taskRow(task, { own: true })).join('')}</ul>${desk.open > 4 ? `<p class="adm-muted adm-small">${tr('Y', 'And')} ${plural(desk.open - 4, ...tr(['pendiente más', 'pendientes más'], ['more to-do', 'more to-dos']))}.</p>` : ''}`);
}

const cardRow = (row, text, end) => `<li>${avatar(row.person ?? '')}<a href="${esc(LINK_TYPES[row.type].href(row.target))}"><strong>${esc(row.person ?? tr('Sin nombre', 'No name'))}</strong><span class="adm-muted adm-small">${esc(text)}</span></a>${end}</li>`;
// «Te contestó la administración»: lo que esta persona pasó y todavía no ha visto contestado.
export const returnedCard = (rows) => (rows?.length ? card('returned', 'devuelto', tr('Te contestó la administración', 'Back from administrators'), rows.length, '', `<ul class="adm-todo team-returned">${rows.map((row) => cardRow(row, row.answer ? quoted(row.answer) : tr(`Ya lo atendió ${row.answeredBy ?? 'la administración'}`, `Handled by ${row.answeredBy ?? 'administrators'}`), `<button class="adm-btn ghost sm" type="button" data-seen="${esc(row.id)}">${tr('Entendido', 'Got it')}</button>`)).join('')}</ul>`) : '');
// «Te lo pasó el equipo», para la administración: primero lo que espera hace más.
export const waitingCard = (rows) => (rows?.length ? card('handoffs', 'relevo', tr('Te lo pasó el equipo', 'Passed to you by the team'), rows.length, '', `<ul class="adm-todo">${rows.slice(0, 5).map((row) => cardRow(row, [row.from, row.note ? quoted(row.note) : ''].filter(Boolean).join(' · '), row.reason ? pill(REASONS[row.reason], 'info') : '')).join('')}</ul>`) : '');

// Las tres en orden, para el inicio de cada rol.
export const teamCards = (desk) => `${waitingCard(desk.waiting)}${returnedCard(desk.returned)}${tasksCard(desk)}`;
