// La formación de un equipo: los cursos de la ruta, el formulario para asignarlos y el detalle de cómo va cada persona.
// Son funciones que devuelven HTML con todo el texto escapado; los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { verifyUrl } from './certificates.js';
import { windowProblem } from './course-window.js';
import { groupsOf } from './campus-team-life.js';
import { accessOf, daysTo, dueBadge, faces, lockedPill, photo, stack, tally, windowText } from './campus-team-kit.js';

export const titleOf = (row) => esc(tr(row.titleEs, row.titleEn || row.titleEs));
const people = (total) => count(total, 'persona', 'personas', 'person', 'people');
const lessonsText = (done, total) => tr(`${done} de ${total} clases`, `${done} of ${total} lessons`);
export const pill = (tone, text) => `<span class="org-pill" data-tone="${tone}">${text}</span>`;
export const statePill = (row) => (row.late ? pill('late', tr('Atrasado', 'Overdue')) : { finished: pill('done', tr('Terminado', 'Finished')), started: pill('going', tr('En curso', 'In progress')), new: pill('new', tr('Sin empezar', 'Not started')) }[row.state]);
export const bar = ({ done, lessons }) => `<span class="org-meter" aria-hidden="true"><i style="width:${lessons ? Math.round((done / lessons) * 100) : 0}%"></i></span>`;
export const dueText = (dueOn) => (dueOn ? `${tr('hasta el', 'until')} ${day(dueOn)}` : tr('sin fecha de fin', 'no end date'));
/** «desde el 9 de enero hasta el 19 de enero»; sin inicio, solo el fin. */
export const datesText = ({ opensOn, dueOn }) => (opensOn ? [`${tr('desde el', 'from')} ${day(opensOn)}`, dueOn ? dueText(dueOn) : ''].filter(Boolean).join(' ') : dueText(dueOn));
const locked = (course) => accessOf(course) !== 'open';
const withCourse = (members, id) => members.map((member) => member.courses.find((row) => row.course === id)).filter(Boolean);

// ---------- Quien dirige ----------

export function coursesCard(track, members) {
    if (!track.length) return `<p>${tr('Todavía no hemos puesto los cursos de tu ruta. Escríbenos y la armamos contigo.', 'We haven’t set up your track’s courses yet. Write to us and we’ll build it with you.')} <a href="#chat">${tr('Abrir el chat', 'Open the chat')}</a></p>`;
    return `<ul class="org-track dir-tracks">${track.map((course) => {
        const takers = members.filter((member) => member.courses.some((row) => row.course === course.id));
        const rows = withCourse(members, course.id);
        const given = rows.length > 0 || course.everyone;
        const finished = rows.filter((row) => row.state === 'finished').length;
        const late = rows.filter((row) => row.late).length;
        const facts = [course.everyone ? tr('todo el equipo', 'whole team') : rows.length ? people(rows.length) : tr('sin asignar', 'not assigned'), given || course.opensOn || course.dueOn ? datesText(course) : ''].filter(Boolean);
        const how = [finished ? tr(`${finished} de ${rows.length} terminaron`, `${finished} of ${rows.length} finished`) : '', late ? tr(`${people(late)} con atraso`, `${people(late)} overdue`) : ''].filter(Boolean);
        return `<li data-course="${esc(course.id)}"${given ? '' : ' class="is-idle"'}>${photo(course.id, '(max-width: 640px) 90vw, 320px')}<div class="dir-track-body"><div><strong>${titleOf(course)}</strong><small>${count(course.lessons, 'clase', 'clases', 'lesson', 'lessons')} · ${facts.join(' · ')}</small>${locked(course) ? `<p class="dir-window">${lockedPill(course)}<span>${windowText(course)}</span></p>` : ''}</div>
            ${!rows.length ? '' : `<div class="dir-track-how">${stack(tally(rows, (row) => (row.late ? 'late' : row.state)))}<small>${how.join(' · ') || tr('Todavía nadie ha terminado.', 'Nobody has finished yet.')}</small></div>`}
            <div class="dir-track-foot">${takers.length ? faces(takers.map((row) => row.name)) : ''}${given && finished < rows.length && accessOf(course) === 'open' ? dueBadge(course.dueOn) : ''}${given ? `<a class="dir-more" href="#lesson-calendar">${tr('Fechas de las clases', 'Lesson dates')}<span class="sr-only">: ${titleOf(course)}</span></a>` : ''}<button class="btn btn-small ${given ? 'btn-outline' : 'btn-primary'}" type="button" data-org-assign="${esc(course.id)}">${given ? tr('Cambiar', 'Change') : tr('Asignar', 'Assign')}<span class="sr-only">: ${titleOf(course)}</span></button></div></div></li>`;
    }).join('')}</ul>`;
}

const DAYS_IN = () => [[0, tr('Hoy', 'Today')], [10, tr('En 10 días', 'In 10 days')], [20, tr('En 20 días', 'In 20 days')], [30, tr('En 30 días', 'In 30 days')]];
const dateField = (name, label, value, choices) => `<div class="profile-field org-due"><label for="org-${name}">${label}</label><input id="org-${name}" name="${name}" type="date" value="${esc(value ?? '')}"><p class="org-quick">${choices.map(([days, text]) => `<button class="btn btn-outline btn-small" type="button" data-due-in="${days}" data-due-for="${name}">${text}<span class="sr-only">: ${label}</span></button>`).join('')}</p></div>`;
/** Lo que pasa con las fechas elegidas, en una frase; con un problema, se dice cuál es. */
export function windowSummary(dates) {
    const problem = windowProblem(dates);
    if (problem) return tr(...problem);
    const text = windowText(dates);
    return !text ? tr('Sin fechas, el curso queda siempre abierto para tu equipo.', 'With no dates, the course is always open to your team.')
        : `${text}. ${tr('Mientras esté cerrado, nadie de tu equipo ve sus clases; el avance y los certificados se conservan.', 'While it’s closed, nobody on your team can see its lessons; progress and certificates are kept.')}`;
}

export function assignForm({ course: id, everyone, people: chosen, dueOn, opensOn }, track, members) {
    const course = track.find((row) => row.id === id);
    const seated = members.filter((row) => row.seat && !row.permission);
    const choice = (value, on, text) => `<label class="profile-check"><input type="radio" name="who" value="${value}" ${on ? 'checked' : ''}> <span>${text}</span></label>`;
    return `<form id="org-assign" novalidate aria-labelledby="org-assign-title"><h3 id="org-assign-title">${titleOf(course)}</h3>
        <fieldset class="org-who"><legend>${tr('¿Quién lo toma?', 'Who takes it?')}</legend>
            ${choice('all', everyone, tr('Todo el equipo, también quien entre después', 'The whole team, including anyone who joins later'))}${choice('some', !everyone, tr('Solo algunas personas', 'Only some people'))}
            <div class="org-people" ${everyone ? 'hidden' : ''}>${seated.length > 3 ? `<button class="campus-link-btn org-all" type="button" data-org-all>${tr('Elegir a todas las personas', 'Select everyone')}</button>` : ''}${groupsOf(seated).map((group) => `<button class="btn btn-outline btn-small" type="button" data-org-group="${esc(group)}">+ ${esc(group)}</button>`).join('')}${seated.map((row) => `<label class="profile-check"><input type="checkbox" name="person" data-group="${esc(row.group ?? '')}" value="${esc(row.id)}" ${chosen.includes(row.id) ? 'checked' : ''}> <span>${esc(row.name)}</span></label>`).join('')
        || `<p class="profile-hint">${tr('Todavía no hay nadie con asiento en el equipo.', 'Nobody on the team has a seat yet.')}</p>`}</div></fieldset>
        <fieldset class="org-dates"><legend>${tr('¿Cuándo lo pueden ver?', 'When can they see it?')}</legend><div class="org-dates-row">
            ${dateField('opens', tr('Fecha de inicio (opcional)', 'Start date (optional)'), opensOn, DAYS_IN())}${dateField('due', tr('Fecha de fin (opcional)', 'End date (optional)'), dueOn, DAYS_IN().slice(1))}</div>
            <p class="profile-hint" id="org-window" role="status">${windowSummary({ dueOn, opensOn })}</p></fieldset>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Guardar', 'Save')}</button><button class="btn btn-outline" type="button" data-org-back>${tr('Volver sin guardar', 'Go back without saving')}</button><p class="profile-status" id="org-assign-status" role="status"></p></div></form>`;
}
export const readAssign = (form) => ({
    everyone: form.elements.who.value === 'all', dueOn: form.elements.due.value || null, opensOn: form.elements.opens.value || null,
    people: [...form.querySelectorAll('[name="person"]:checked')].map((input) => input.value)
});

export const REVIEW_BELOW = 80; // la misma nota desde la que el servidor marca un tema por reforzar
const WORK = () => ({ todo: tr('sin entregar', 'not submitted'), submitted: tr('entregada, por revisar', 'submitted, waiting for review'), returned: tr('devuelta para corregir', 'returned for changes'), graded: tr('calificada', 'graded') });
const workRow = (work) => `<li><span>${titleOf(work)}</span><span${work.grade !== null && work.grade < REVIEW_BELOW ? ' class="is-low"' : ''}>${work.grade === null ? WORK()[work.status] : `${work.grade} / 100`}</span></li>`;

// Lo que falta contra el tiempo que queda. Solo cuenta clases y días: no adivina si la persona llega.
function paceText(row, dueOn) {
    const left = row.lessons - row.done;
    const days = dueOn ? daysTo(dueOn) : -1;
    if (left <= 0 || row.late || days < 0) return '';
    const lessons = tr(`${left === 1 ? 'Le falta 1 clase' : `Le faltan ${left} clases`}`, `${left === 1 ? '1 lesson' : `${left} lessons`} left`);
    return `<small class="org-pace">${lessons} ${days ? tr(`y ${days === 1 ? 'queda 1 día' : `quedan ${days} días`}.`, `with ${days === 1 ? '1 day' : `${days} days`} to go.`) : tr('y vence hoy.', 'and it’s due today.')}</small>`;
}
// La fecha de una persona: la suya, si le dieron más días, o la del curso.
export const dueOf = (row, course) => row.dueOn ?? course.dueOn;
export const congratsButton = (person, course) => `<button class="campus-link-btn dir-congrats" type="button" data-congrats="${esc(person.id)}" data-course="${esc(course)}">${tr('Felicitar', 'Congratulate')}<span class="sr-only"> ${tr('a', '')} ${esc(person.name)}</span></button>`;
/** `person`: de quién es, cuando la mira quien dirige. */
export function courseDetail(row, track, person = null) {
    const course = track.find((item) => item.id === row.course);
    const due = dueOf(row, course);
    const canExtend = course.dueOn && row.state !== 'finished';
    const facts = [lessonsText(row.done, row.lessons), row.grade === null ? '' : `${tr('nota', 'grade')} ${row.grade} / 100`, row.finishedAt ? `${tr('terminó el', 'finished on')} ${day(row.finishedAt)}` : row.lastAt ? `${tr('última clase el', 'last lesson on')} ${day(row.lastAt)}` : '', row.finishedAt ? '' : dueText(due)].filter(Boolean);
    return `<div class="org-course">${photo(row.course)}<div class="org-course-body"><div class="org-course-head"><strong>${titleOf(course)}</strong>${statePill(row)}</div>${bar(row)}<small class="muted">${facts.join(' · ')}</small>${paceText(row, due)}
        ${person && row.state === 'finished' ? `<p class="org-extend">${congratsButton(person, course.id)}</p>` : ''}
        ${canExtend ? `<p class="org-extend">${row.extended ? `<span class="due-badge">${tr('Con más días', 'Extra time')}</span> ` : ''}<button class="campus-link-btn" type="button" data-extend="${esc(course.id)}">${row.extended ? tr('Cambiar su fecha', 'Change their date') : tr('Dar más días', 'Give more time')}<span class="sr-only">: ${titleOf(course)}</span></button></p>` : ''}
        ${row.topics.length ? `<p><strong>${tr('Por reforzar', 'To review')}:</strong> ${row.topics.map(titleOf).join(', ')}</p>` : ''}
        ${row.works.length ? `<ul class="org-works">${row.works.map(workRow).join('')}</ul>` : ''}
        ${row.folio ? `<a href="${esc(verifyUrl(row.folio))}" target="_blank" rel="noopener">${tr('Ver certificado', 'View certificate')} ${esc(row.folio)}</a>` : ''}</div></div>`;
}

// ---------- Cada persona del equipo ----------

// La clase que sigue es la primera sin ver, no siempre la siguiente a las vistas.
export const nextLesson = (row, item) => (item && item.next >= 0 ? item.next : row.done < row.lessons ? row.done : 0);
export const lessonHrefOf = (row, item) => `#course/${encodeURIComponent(row.course)}/${nextLesson(row, item) + 1}`;
// Lo que vence antes va primero; sin fecha, después; lo terminado, al final.
export const byDue = (track) => (a, b) => (a.state === 'finished') - (b.state === 'finished') || (track.find((row) => row.id === a.course).dueOn ?? '9').localeCompare(track.find((row) => row.id === b.course).dueOn ?? '9');

/** La ruta de una persona, como un sendero. `itemOf`: el curso en su cuenta, si hoy puede abrirlo (con el plan vencido se pausan). */
/** `crowd`: cuántas personas del equipo terminaron cada curso, sin nombres; el servidor no lo manda si son pocas. */
export function ownCourses(track, courses, itemOf, crowd = {}) {
    if (!courses.length) return `<p>${tr('Todavía no te han asignado cursos. Te llegará un aviso cuando lo hagan.', 'You have no assigned courses yet. You’ll get a notification when you do.')}</p>`;
    const list = [...courses].sort(byDue(track));
    const current = list.find((row) => row.state !== 'finished' && accessOf(track.find((item) => item.id === row.course)) === 'open');
    return `<ol class="org-track team-path">${list.map((row, index) => {
        const course = track.find((item) => item.id === row.course);
        const item = itemOf(row.course);
        return `<li data-course="${esc(row.course)}" data-state="${row.state}"${row === current ? ' data-now' : ''}><span class="team-step" aria-hidden="true">${row.state === 'finished' ? '✓' : index + 1}</span>${photo(row.course)}<div><strong>${titleOf(course)}</strong><small>${lessonsText(row.done, row.lessons)} · ${row.finishedAt ? `${tr('terminado el', 'finished on')} ${day(row.finishedAt)}` : datesText(course)}</small>${locked(course) ? `<small class="team-window">${windowText(course)}</small>` : ''}${bar(row)}${crowd[row.course]?.finished ? `<small class="team-crowd">${tr(`${crowd[row.course].finished} de ${crowd[row.course].people} personas de tu equipo ya lo terminaron.`, `${crowd[row.course].finished} of ${crowd[row.course].people} people on your team have finished it.`)}</small>` : ''}<span class="team-tags">${accessOf(course) !== 'open' && row.state !== 'finished' ? lockedPill(course) : `${statePill(row)}${row.state === 'finished' ? '' : dueBadge(course.dueOn)}`}</span></div>
            ${!item ? '' : `<a class="btn ${row === current ? 'btn-primary' : 'btn-outline'} btn-small" href="${lessonHrefOf(row, item)}">${row.state === 'finished' ? tr('Repasar', 'Review') : row.state === 'started' ? tr('Continuar', 'Continue') : tr('Empezar', 'Start')}<span class="sr-only">: ${titleOf(course)}</span></a>`}</li>`;
    }).join('')}</ol>`;
}
