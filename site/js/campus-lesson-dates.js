// El día de cada clase en un equipo. Quien dirige lo pone en su calendario; cada estudiante lo ve en «Mis cursos», «Tareas» y su
// calendario. Devuelve HTML con el texto escapado; los clics y los datos los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { atNoon, capital, count, day } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { monthWeeks } from './campus-calendar.js';
import { bar, byDue, datesText, lessonHrefOf, statePill, titleOf } from './campus-training.js';
import { accessOf, box, daysTo, dueBadge, lockedPill, photo, windowText } from './campus-team-kit.js';
import { smallDialog } from './campus-team-life.js';
import { itemChips, itemCount, itemLegend, itemList } from './campus-team-calendar.js';

const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
const plain = (row) => tr(row.titleEs, row.titleEn || row.titleEs);
const planOf = (course) => course?.plan ?? [];

// ---------- Cada estudiante ----------

/** Las clases de un curso asignado: { index, title, dueOn, done, late, href }. Sin `item` (el curso en pausa) no hay enlace. */
export function lessonsOf(row, course, item) {
    return planOf(course).map((lesson, index) => {
        const done = Boolean(item ? item.done[index] : index < row.done);
        return { id: lesson.id, course, index, title: plain(lesson), dueOn: lesson.dueOn, done, locked: accessOf(course) !== 'open', late: Boolean(!done && lesson.dueOn && daysTo(lesson.dueOn) < 0), href: item ? `#course/${encodeURIComponent(course.id)}/${index + 1}` : '' };
    });
}
const allLessons = ({ courses, track }, itemOf) => [...courses].sort(byDue(track)).flatMap((row) => lessonsOf(row, track.find((course) => course.id === row.course), itemOf(row.course)));

const lessonRow = (lesson, { named = false } = {}) => {
    const facts = [named ? titleOf(lesson.course) : '', lesson.done ? tr('vista', 'watched') : lesson.dueOn ? capital(day(lesson.dueOn, LONG)) : tr('sin fecha', 'no date')].filter(Boolean);
    const name = `${tr('Clase', 'Lesson')} ${lesson.index + 1}: ${esc(lesson.title)}`;
    return `<li data-done="${lesson.done}"><span class="team-step" aria-hidden="true">${lesson.done ? '✓' : lesson.index + 1}</span><div>${lesson.href ? `<a href="${lesson.href}">${name}</a>` : `<strong>${name}</strong>`}<small>${facts.join(' · ')}</small></div>${lesson.done ? '' : dueBadge(lesson.dueOn)}</li>`;
};
const lessonList = (lessons, options) => `<ol class="dir-list lesson-list">${lessons.map((lesson) => lessonRow(lesson, options)).join('')}</ol>`;

/** «Mis cursos» en el campus del equipo: solo los que asignó la organización, con sus clases. Nada que comprar. */
export function teamCourses(org, itemOf) {
    if (!org.courses.length) return `<div class="campus-empty"><p>${tr('Todavía no te han asignado cursos. Te llegará un aviso cuando lo hagan.', 'You have no assigned courses yet. You’ll get a notification when you do.')}</p></div>`;
    const rows = [...org.courses].sort(byDue(org.track));
    const [total, seen] = ['lessons', 'done'].map((key) => rows.reduce((sum, row) => sum + row[key], 0));
    const next = lessonTasksLeft(org, itemOf)[0];
    const now = rows.find((row) => row.state !== 'finished' && accessOf(org.track.find((course) => course.id === row.course)) === 'open');
    const left = rows.some((row) => row.state !== 'finished');
    const head = `<section class="campus-box learn-head" aria-labelledby="learn-title"><h2 id="learn-title">${tr('Tu línea de tiempo de aprendizaje', 'Your learning timeline')}</h2>
        <p>${tr(`${seen} de ${total} clases vistas`, `${seen} of ${total} lessons watched`)} · ${count(rows.length, 'curso', 'cursos', 'course', 'courses')}.${next ? ` ${tr('Sigue', 'Up next')}: <strong>${esc(next.title)}</strong>${next.dueOn ? `, ${day(next.dueOn, LONG)}` : ''}.` : ''}</p>
        <span class="learn-bar" aria-hidden="true"><i style="width:${total ? Math.round((seen / total) * 100) : 0}%"></i></span></section>`;
    const end = `<li class="learn-stop is-end" data-state="${left ? 'new' : 'finished'}"><span class="learn-dot" aria-hidden="true">★</span><div class="learn-end"><strong>${left ? tr('Terminas tu formación', 'You finish your training') : tr('Terminaste tu formación', 'You finished your training')}</strong><small>${tr('Tus certificados quedan en', 'Your certificates are kept in')} <a href="#certificates">${tr('Certificados', 'Certificates')}</a>.</small></div></li>`;
    return `${head}<ol class="lesson-courses learn-line">${rows.map((row, place) => {
        const course = org.track.find((entry) => entry.id === row.course);
        const item = itemOf(row.course);
        const lessons = lessonsOf(row, course, item);
        const go = row.state === 'finished' ? tr('Repasar', 'Review') : row.state === 'new' ? tr('Empezar', 'Start') : tr('Continuar', 'Continue');
        return `<li class="learn-stop" data-state="${row.state}"${row === now ? ' data-now' : ''}><span class="learn-dot" aria-hidden="true">${row.state === 'finished' ? '✓' : place + 1}</span><section class="campus-box dir-box" data-course="${esc(row.course)}" aria-labelledby="lessons-${esc(row.course)}"><div class="org-course">${photo(row.course, '(max-width: 640px) 90vw, 200px')}<div class="org-course-body"><div class="org-course-head"><h2 id="lessons-${esc(row.course)}">${titleOf(course)}</h2>${accessOf(course) !== 'open' && row.state !== 'finished' ? lockedPill(course) : statePill(row)}</div>${bar(row)}
            <small class="muted">${tr(`${row.done} de ${row.lessons} clases`, `${row.done} of ${row.lessons} lessons`)}${row.state === 'finished' ? '' : ` · ${datesText(course)}`}</small>${accessOf(course) !== 'open' ? `<p class="team-window">${windowText(course)}</p>` : ''}${item ? `<p><a class="btn ${row.state === 'finished' ? 'btn-outline' : 'btn-primary'} btn-small" href="${lessonHrefOf(row, item)}">${go}<span class="sr-only">: ${titleOf(course)}</span></a></p>` : ''}</div></div>${lessons.length ? lessonList(lessons) : ''}</section></li>`;
    }).join('')}${end}</ol>`;
}

// Las clases por ver, primero la que vence antes.
const lessonTasksLeft = (org, itemOf) => allLessons(org, itemOf).filter((lesson) => !lesson.done && !lesson.locked).sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'));

const FIRST = 10;
/** En «Tareas»: las clases por ver, primero la que vence antes, y aparte las vistas. */
export function lessonTasks(org, itemOf) {
    const lessons = allLessons(org, itemOf);
    if (!lessons.length) return '';
    const left = lessonTasksLeft(org, itemOf);
    const seen = lessons.filter((lesson) => lesson.done);
    const named = { named: true };
    return box('team-lessons', tr('Clases por ver', 'Lessons to watch'), `${left.length ? lessonList(left.slice(0, FIRST), named) : `<p class="dir-none">${tr('Ya viste todas tus clases.', 'You’ve watched all your lessons.')}</p>`}
        ${left.length > FIRST ? `<details class="lesson-more"><summary>${tr(`Ver las otras ${left.length - FIRST}`, `See the other ${left.length - FIRST}`)}</summary>${lessonList(left.slice(FIRST), named)}</details>` : ''}
        ${seen.length ? `<details class="lesson-more"><summary>${tr('Clases vistas', 'Lessons watched')} (${seen.length})</summary>${lessonList(seen, named)}</details>` : ''}`,
    { hint: left.some((lesson) => lesson.dueOn) ? tr('Las fechas las pone quien dirige tu equipo.', 'Your team’s director sets the dates.') : '', more: `<a class="dir-more" href="#calendar">${tr('Ver en el calendario', 'See in the calendar')}</a>` });
}

/** Para el calendario del campus del equipo. */
export const lessonEvents = (org, itemOf) => allLessons(org, itemOf).filter((lesson) => lesson.dueOn && !(lesson.locked && lesson.late)).map((lesson) => ({
    id: `clase-${lesson.id}`, date: lesson.dueOn, at: null, end: null, kind: 'lesson', title: `${tr('Clase', 'Lesson')} ${lesson.index + 1}: ${lesson.title}`, text: plain(lesson.course), href: lesson.href, done: lesson.done, late: lesson.late
}));

// ---------- Quien dirige ----------

const takers = (org, id) => org.members.filter((member) => member.courses.some((row) => row.course === id)).length;
/** Todas las clases con día de la ruta: { course, lesson, index }. */
const placed = (track) => track.flatMap((course) => planOf(course).map((lesson, index) => ({ course, lesson, index })).filter(({ lesson }) => lesson.dueOn));

/** El mes que conviene abrir: el de lo próximo con día o, si no hay nada, el de hoy. */
export function firstMonth({ track, tasks = [] }) {
    const today = schoolToday();
    const [next] = [...placed(track).map(({ lesson }) => lesson.dueOn), ...tasks.map((item) => item.dueOn)].filter(Boolean).filter((date) => date >= today).sort();
    return monthOf(next ?? today);
}
export const monthOf = (date) => [Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1];
export const moveMonth = ([year, month], by) => { const date = new Date(year, month + by, 1); return [date.getFullYear(), date.getMonth()]; };

function monthGrid(org, [year, month], hidden) {
    const { track, tasks = [] } = org;
    const chips = itemChips(org, hidden);
    const today = schoolToday();
    const all = hidden.has('lesson') ? [] : placed(track);
    const weeks = monthWeeks(year, month);
    return `<table class="plan-grid"><caption class="sr-only">${tr('Lo que hay cada día', 'What’s on each day')}</caption><thead><tr>${weeks[0].map(({ key }) => `<th scope="col"><span aria-hidden="true">${day(key, { weekday: 'short' })}</span><span class="sr-only">${day(key, { weekday: 'long' })}</span></th>`).join('')}</tr></thead>
        <tbody>${weeks.map((week) => `<tr>${week.map(({ key, number, outside }) => {
        const own = all.filter(({ lesson }) => lesson.dueOn === key);
        const rest = chips.get(key) ?? [];
        const others = itemCount(tasks, key, hidden);
        return `<td data-plan-day="${key}"${outside ? ' data-outside' : ''}${key === today ? ' data-today' : ''}><button class="plan-day" type="button" data-plan-add="${key}" aria-label="${esc(day(key, LONG))}: ${[own.length ? count(own.length, 'clase', 'clases', 'lesson', 'lessons') : tr('sin clases', 'no lessons'), others].filter(Boolean).join(', ')}. ${tr('Agregar algo', 'Add something')}">${number}</button>
            ${own.length || rest.length ? `<ul>${own.map(({ course, lesson, index }) => `<li><button class="plan-chip" type="button" draggable="true" data-plan-lesson="${esc(lesson.id)}" data-tone="${track.indexOf(course) % 4}" title="${titleOf(course)}"><b>${index + 1}.</b> ${titleOf(lesson)}<span class="sr-only">, ${titleOf(course)}. ${tr('Cambiar la fecha', 'Change the date')}</span></button></li>`).join('')}${rest.join('')}</ul>` : ''}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
}

const courseForm = (org, course, typed) => {
    const people = takers(org, course.id);
    const plan = planOf(course);
    return box(`plan-${esc(course.id)}`, titleOf(course), !plan.length ? `<p class="dir-none">${tr('Este curso todavía no tiene clases publicadas.', 'This course has no published lessons yet.')}</p>` : `<form class="plan-form" data-plan-form="${esc(course.id)}" novalidate>
        <div class="plan-weekly"><label for="from-${esc(course.id)}">${tr('Una clase por semana desde', 'One lesson a week from')}</label><input id="from-${esc(course.id)}" name="from" type="date"><button class="btn btn-outline btn-small" type="button" data-plan-weekly>${tr('Repartir', 'Spread out')}</button></div>
        <ol class="dir-list">${plan.map((lesson, index) => `<li><span class="team-step" aria-hidden="true">${index + 1}</span><div><label for="day-${esc(lesson.id)}">${titleOf(lesson)}</label></div><input id="day-${esc(lesson.id)}" type="date" data-plan-date="${esc(lesson.id)}" value="${esc(typed.get(lesson.id) ?? lesson.dueOn ?? '')}"></li>`).join('')}</ol>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Guardar fechas', 'Save dates')}<span class="sr-only">: ${titleOf(course)}</span></button><p class="profile-status" role="status"></p></div></form>`,
    { hint: [people ? count(people, 'persona lo tiene asignado', 'personas lo tienen asignado', 'person has it assigned', 'people have it assigned') : tr('Nadie lo tiene asignado: sus fechas se verán cuando lo asignes.', 'Nobody has it assigned: its dates will show once you assign it.'), people || course.dueOn || course.opensOn ? datesText(course) : ''].filter(Boolean).join(' · ') });
};

/** `month`: [año, mes]. `typed`: fechas escritas y sin guardar, por clase. `hidden`: lo que la leyenda tiene apagado. `opened`: tareas con sus personas a la vista. */
export function scheduleView(org, month, { typed, hidden, opened }, tools) {
    const name = capital(day(`${month[0]}-${String(month[1] + 1).padStart(2, '0')}-01`, { month: 'long', year: 'numeric' }));
    const step = (by, icon, label) => `<button class="btn btn-outline btn-small" type="button" data-plan-month="${by}" aria-label="${label}">${icon}</button>`;
    return `${box('plan-month', name, itemLegend(hidden) + monthGrid(org, month, hidden), { hint: tr('Toca un día para agregar una clase, tarea, nota, evento o llamada. Toca algo para cambiarlo, o arrástralo a otro día.', 'Select a day to add a lesson, task, note, event or call. Select something to change it, or drag it to another day.'),
        more: `<div class="plan-move">${step(-1, tools.icon('chevronLeft'), tr('Mes anterior', 'Previous month'))}${step(0, tr('Hoy', 'Today'), tr('Ir al mes de hoy', 'Go to the current month'))}${step(1, tools.icon('chevronRight'), tr('Mes siguiente', 'Next month'))}</div>` })}
        ${itemList(org, opened)}
        ${org.track.length ? `<h2 class="plan-title">${tr('Fechas de las clases por curso', 'Lesson dates by course')}</h2><div class="dir-two">${org.track.map((course) => courseForm(org, course, typed)).join('')}</div>` : ''}`;
}

/** Las fechas del formulario de un curso que cambiaron: [{ lesson, due_on }]. */
export const changedDates = (form, course) => [...form.querySelectorAll('[data-plan-date]')].map((input) => ({ lesson: input.dataset.planDate, due_on: input.value || null }))
    .filter((row) => (planOf(course).find((lesson) => lesson.id === row.lesson)?.dueOn ?? null) !== row.due_on);
/** Una clase por semana desde un día, en el orden del curso. */
export function fillWeekly(form) {
    const { from } = form.elements;
    if (!from.value) { from.focus(); return false; }
    [...form.querySelectorAll('[data-plan-date]')].forEach((input, index) => {
        const date = atNoon(from.value);
        date.setDate(date.getDate() + index * 7);
        input.value = date.toLocaleDateString('en-CA');
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return true;
}
export const findLesson = (track, id) => track.flatMap((course) => planOf(course).map((lesson) => ({ course, lesson }))).find((row) => row.lesson.id === id);

/** Para la ventana de un día: la lista de clases. Empieza en la primera sin fecha, que es la que suele faltar. */
export function lessonPicker(track) {
    const courses = track.filter((course) => planOf(course).length);
    if (!courses.length) return '';
    const next = courses.flatMap(planOf).find((lesson) => !lesson.dueOn)?.id;
    return `<label for="plan-lesson">${tr('Clase', 'Lesson')}</label><select id="plan-lesson" name="lesson">${courses.map((course) => `<optgroup label="${titleOf(course)}">${planOf(course).map((lesson, index) => `<option value="${esc(lesson.id)}"${lesson.id === next ? ' selected' : ''}>${index + 1}. ${titleOf(lesson)}${lesson.dueOn ? ` (${day(lesson.dueOn, { day: 'numeric', month: 'short' })})` : ''}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
/** La ventana de una clase que ya está en el calendario. `save(curso, clase, día o null)`. */
export function openLessonDate(track, id, save) {
    const { course, lesson } = findLesson(track, id);
    smallDialog(titleOf(lesson), `<p class="muted">${titleOf(course)}</p>
        <label for="plan-date">${tr('Verla a más tardar el', 'Watch it by')}</label><input id="plan-date" name="date" type="date" value="${esc(lesson.dueOn ?? '')}">
        <p class="muted">${tr('Déjala vacía para quitar la fecha. El cambio le aparece a todo el que tenga el curso.', 'Leave it empty to remove the date. Everyone who has the course will see the change.')}</p>`, tr('Guardar', 'Save'), (fields) => save(course, lesson, fields.date.value || null));
}
