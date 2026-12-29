// La lista de preparación de un equipo: quien dirige escribe lo que hay que tener listo y cada persona marca lo suyo. Son funciones que
// devuelven HTML con el texto escapado; los datos y los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { day } from './campus-kit.js';
import { box, dueBadge, more, none } from './campus-team-kit.js';
import { groupTag, groupsOf, seasonText } from './campus-team-life.js';

const doneOf = ({ people }) => people.filter((row) => row.doneAt).length;
const meter = (done, total) => `<span class="org-meter" aria-hidden="true"><i style="width:${total ? Math.round((done * 100) / total) : 0}%"></i></span>`;
// Para empezar sin pensar en la redacción: solo llenan el formulario.
const IDEAS = [['Leer el manual del personal', 'Read the staff handbook'], ['Confirmar el día de llegada', 'Confirm your arrival day'], ['Preparar el equipo de la lista', 'Pack the gear on the list'], ['Conocer las rutas y los puntos de encuentro', 'Get to know the trails and meeting points']];

/** Quien dirige: la lista con quién falta, y el formulario para agregar. `draft`: lo que está a medio escribir. `opened`: las que tienen su lista de personas a la vista. */
export function checklistView({ members, tasks, open }, draft, opened, tools) {
    const names = new Map(members.map((row) => [row.id, row.name]));
    const groups = groupsOf(members);
    // Lo que se comprueba en persona: quien dirige marca a cada quien aquí mismo.
    const seen = (task) => `<div class="task-seen">${task.people.map((row) => `<label><input type="checkbox" data-task-seen="${esc(row.id)}"${row.doneAt ? ' checked' : ''}> <span>${esc(names.get(row.id) ?? '')}</span></label>`).join('')}</div>`;
    const list = (title, rows) => (rows.length ? `<div><strong>${title}</strong><ul>${rows.map((row) => `<li>${esc(names.get(row.id) ?? '')}</li>`).join('')}</ul></div>` : '');
    const written = box('org-tasks', tr('Lo que hay que tener listo', 'What needs to be ready'), tasks.length ? `<ul class="notice-list">${tasks.map((task) => { const done = doneOf(task); return `<li data-task="${esc(task.id)}"><div class="notice-head"><h3>${esc(task.title)}</h3>${groupTag(task.group)}${task.inPerson ? `<span class="org-pill" data-tone="going">${tr('En persona', 'In person')}</span>` : ''}${task.people.length && done < task.people.length ? dueBadge(task.dueOn) : ''}</div>
        ${task.dueOn ? `<small>${tr('para el', 'due')} ${day(task.dueOn)}</small>` : ''}
        ${task.people.length ? `<details class="notice-read"${opened.has(task.id) ? ' open' : ''} data-task-people><summary>${meter(done, task.people.length)}<span>${done === task.people.length ? tr('Todas las personas lo tienen listo', 'Everyone has it ready') : tr(`${done} de ${task.people.length} lo tienen listo`, `${done} of ${task.people.length} have it ready`)}</span></summary>${task.inPerson ? seen(task) : `<div class="notice-people">${list(tr('Falta', 'Not yet'), task.people.filter((row) => !row.doneAt))}${list(tr('Listo', 'Ready'), task.people.filter((row) => row.doneAt))}</div>`}</details>` : `<p class="dir-none">${tr('Hoy no hay nadie a quien le toque.', 'There is nobody this is for today.')}</p>`}
        <button class="campus-link-btn" type="button" data-task-delete>${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(task.title)}</span></button></li>`; }).join('')}</ul>`
        : none(tr('La lista está vacía. Agrega lo primero que tu equipo debe tener listo.', 'The checklist is empty. Add the first thing your team should have ready.')));
    const used = new Set(tasks.map((task) => task.title));
    const ideas = IDEAS.map((idea) => tr(...idea)).filter((idea) => !used.has(idea));
    const form = box('org-task-title', tr('Agrega algo a la lista', 'Add something to the checklist'), `<form id="org-task" class="notice-form" novalidate>
        <div class="profile-field"><label for="task-title">${tr('¿Qué hay que tener listo?', 'What needs to be ready?')}</label><input id="task-title" name="title" type="text" maxlength="120" value="${esc(draft.title)}">
            ${ideas.length ? `<div class="task-ideas"><small>${tr('Ideas:', 'Ideas:')}</small>${ideas.map((idea) => `<button class="btn btn-outline btn-small" type="button" data-task-idea="${esc(idea)}">${tools.icon('plus')} ${idea}</button>`).join('')}</div>` : ''}</div>
        <div class="profile-field"><label for="task-day">${tr('Para cuándo (opcional)', 'By when (optional)')}</label><input id="task-day" name="day" type="date" value="${esc(draft.day)}"></div>
        ${groups.length ? `<div class="profile-field"><label for="task-group">${tr('Para', 'For')}</label><select id="task-group" name="group"><option value="">${tr('Todo el equipo', 'The whole team')}</option>${groups.map((group) => `<option value="${esc(group)}"${group === draft.group ? ' selected' : ''}>${esc(group)}</option>`).join('')}</select></div>` : ''}
        <fieldset class="task-who"><legend>${tr('¿Quién lo marca?', 'Who ticks it?')}</legend><label><input type="radio" name="who" value="self"${draft.inPerson ? '' : ' checked'}> <span>${tr('Cada persona', 'Each person')}</span></label><label><input type="radio" name="who" value="director"${draft.inPerson ? ' checked' : ''}> <span>${tr('Yo, cuando lo vea en persona', 'Me, once I’ve seen it in person')}</span></label></fieldset>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Agregar', 'Add')}</button><p class="profile-status" id="org-task-status" role="status"></p></div></form>`,
    { hint: tr('Aquí solo se marca si está listo. No pidas datos médicos ni documentos: entréguenlos por su medio de siempre.', 'This only records whether it’s ready. Don’t ask for medical details or documents here: hand those in the usual way.') });
    return `<div class="dir-split is-even"><div>${written}</div><div>${open ? form : ''}</div></div>`;
}

/** En el resumen de quien dirige: cuántas personas tienen todo listo. Sin lista, no ocupa lugar. */
export function checklistBox({ tasks = [] }) {
    const people = new Map();
    for (const { id, doneAt } of tasks.flatMap((task) => task.people)) people.set(id, (people.get(id) ?? true) && Boolean(doneAt));
    if (!people.size) return '';
    const ready = [...people.values()].filter(Boolean).length;
    const next = tasks.find((task) => doneOf(task) < task.people.length);
    return box('dir-tasks', tr('Lista de preparación', 'Preparation checklist'), `<div class="notice-last"><strong>${tr(`${ready} de ${people.size} personas tienen todo listo`, `${ready} of ${people.size} people have everything ready`)}</strong>${next ? `<small>${tr('Lo que sigue:', 'Up next:')} ${esc(next.title)}${next.dueOn ? ` · ${tr('para el', 'due')} ${day(next.dueOn)}` : ''}</small>` : ''}${meter(ready, people.size)}</div>`, { more: more('#preparacion', tr('Ver la lista', 'See the checklist')) });
}

/** El equipo: lo que le toca a cada persona, con su casilla. */
export function ownChecklist({ tasks = [], seasonOn }) {
    if (!tasks.length) return '';
    const done = tasks.filter((task) => task.doneAt).length;
    return box('team-tasks', tr('Lista de preparación', 'Preparation checklist'), `${meter(done, tasks.length)}<ul class="team-tasks">${tasks.map((task) => `<li${task.doneAt ? ' data-done' : ''}>${task.inPerson ? `<p><span class="task-dot" aria-hidden="true">${task.doneAt ? '✓' : ''}</span> <span>${esc(task.title)}<small>${task.doneAt ? tr('Lo comprobó quien dirige', 'Checked by your director') : tr('Lo marca quien dirige, en persona', 'Your director ticks this in person')}</small></span></p>` : `<label><input type="checkbox" data-task-mark="${esc(task.id)}"${task.doneAt ? ' checked' : ''}> <span>${esc(task.title)}</span></label>`}${task.doneAt ? '' : dueBadge(task.dueOn)}</li>`).join('')}</ul>`,
        { hint: done === tasks.length ? tr('Tienes todo listo.', 'You have everything ready.') : `${tr(`Tienes listo ${done} de ${tasks.length}.`, `You have ${done} of ${tasks.length} ready.`)}${seasonText(seasonOn) ? ` ${seasonText(seasonOn)}.` : ''}` });
}
/** Lo que tiene fecha, para el calendario del campus. */
export const checklistDates = ({ name, tasks = [] }) => tasks.filter((task) => task.dueOn).map((task) => ({ id: `preparacion-${task.id}`, date: task.dueOn, at: null, end: null, kind: 'ready', title: task.title, text: name, href: '#inicio', done: Boolean(task.doneAt), late: false }));
