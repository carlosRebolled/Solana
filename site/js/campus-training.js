// La formación de un equipo en «Mi organización»: los cursos de la ruta, el formulario para asignarlos y cómo va cada persona.
// Son funciones que devuelven HTML con todo el texto escapado; los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { verifyUrl } from './certificates.js';

const titleOf = (row) => esc(tr(row.titleEs, row.titleEn || row.titleEs));
const people = (total) => count(total, 'persona', 'personas', 'person', 'people');
const lessonsText = (done, total) => tr(`${done} de ${total} clases`, `${done} of ${total} lessons`);
const pill = (tone, text) => `<span class="org-pill" data-tone="${tone}">${text}</span>`;
const statePill = (row) => (row.late ? pill('late', tr('Atrasado', 'Overdue')) : { finished: pill('done', tr('Terminado', 'Finished')), started: pill('going', tr('En curso', 'In progress')), new: pill('new', tr('Sin empezar', 'Not started')) }[row.state]);
const bar = ({ done, lessons }) => `<span class="org-meter" aria-hidden="true"><i style="width:${lessons ? Math.round((done / lessons) * 100) : 0}%"></i></span>`;
const dueText = (dueOn) => (dueOn ? `${tr('para el', 'due')} ${day(dueOn)}` : tr('sin fecha límite', 'no due date'));
const withCourse = (members, id) => members.map((member) => member.courses.find((row) => row.course === id)).filter(Boolean);

// ---------- Quien dirige ----------

export function coursesCard(track, members) {
    if (!track.length) return `<p>${tr('Todavía no hemos puesto los cursos de tu ruta. Escríbenos y la armamos contigo.', 'We haven’t set up your track’s courses yet. Write to us and we’ll build it with you.')} <a href="#chat">${tr('Abrir el chat', 'Open the chat')}</a></p>`;
    return `<ul class="session-list org-track">${track.map((course) => {
        const rows = withCourse(members, course.id);
        const finished = rows.filter((row) => row.state === 'finished').length;
        const late = rows.filter((row) => row.late).length;
        const facts = [course.everyone ? tr('todo el equipo', 'whole team') : rows.length ? people(rows.length) : tr('sin asignar', 'not assigned'),
            course.everyone || rows.length ? dueText(course.dueOn) : '', finished ? tr(`${finished} de ${rows.length} terminaron`, `${finished} of ${rows.length} finished`) : '', late ? tr(`${people(late)} con atraso`, `${people(late)} overdue`) : ''].filter(Boolean);
        return `<li data-course="${esc(course.id)}"><div><strong>${titleOf(course)}</strong><small class="muted">${count(course.lessons, 'clase', 'clases', 'lesson', 'lessons')} · ${facts.join(' · ')}</small></div>
            <button class="btn btn-small ${rows.length || course.everyone ? 'btn-outline' : 'btn-primary'}" type="button" data-org-assign="${esc(course.id)}">${rows.length || course.everyone ? tr('Cambiar', 'Change') : tr('Asignar', 'Assign')}<span class="sr-only">: ${titleOf(course)}</span></button></li>`;
    }).join('')}</ul>`;
}

export function assignForm({ course: id, everyone, people: chosen, dueOn }, track, members) {
    const course = track.find((row) => row.id === id);
    const seated = members.filter((row) => row.seat);
    const choice = (value, on, text) => `<label class="profile-check"><input type="radio" name="who" value="${value}" ${on ? 'checked' : ''}> <span>${text}</span></label>`;
    return `<form id="org-assign" novalidate aria-labelledby="org-assign-title"><h3 id="org-assign-title">${titleOf(course)}</h3>
        <fieldset class="org-who"><legend>${tr('¿Quién lo toma?', 'Who takes it?')}</legend>
            ${choice('all', everyone, tr('Todo el equipo, también quien entre después', 'The whole team, including anyone who joins later'))}${choice('some', !everyone, tr('Solo algunas personas', 'Only some people'))}
            <div class="org-people" ${everyone ? 'hidden' : ''}>${seated.map((row) => `<label class="profile-check"><input type="checkbox" name="person" value="${esc(row.id)}" ${chosen.includes(row.id) ? 'checked' : ''}> <span>${esc(row.name)}</span></label>`).join('')
        || `<p class="profile-hint">${tr('Todavía no hay nadie con asiento en el equipo.', 'Nobody on the team has a seat yet.')}</p>`}</div></fieldset>
        <div class="profile-field org-due"><label for="org-due">${tr('Fecha límite (opcional)', 'Due date (optional)')}</label><input id="org-due" name="due" type="date" value="${esc(dueOn ?? '')}"></div>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Guardar', 'Save')}</button><button class="btn btn-outline" type="button" data-org-back>${tr('Volver sin guardar', 'Go back without saving')}</button><p class="profile-status" id="org-assign-status" role="status"></p></div></form>`;
}
export const readAssign = (form) => ({
    everyone: form.elements.who.value === 'all', dueOn: form.elements.due.value || null,
    people: [...form.querySelectorAll('[name="person"]:checked')].map((input) => input.value)
});

// Un vistazo antes de la lista: cuántos cursos asignados hay, cuántos terminados y a quién le falta.
export function teamSummary(members) {
    const rows = members.flatMap((member) => member.courses);
    if (!rows.length) return '';
    const waiting = members.filter((member) => member.courses.some((row) => row.late)).map((member) => esc(member.name));
    const finished = rows.filter((row) => row.state === 'finished').length;
    return `<p class="org-summary">${tr(`<strong>${finished} de ${rows.length}</strong> cursos asignados ya están terminados.`, `<strong>${finished} of ${rows.length}</strong> assigned courses are finished.`)}${waiting.length ? ` ${tr('Con atraso', 'Overdue')}: ${waiting.join(', ')}.` : ''}</p>`;
}

const WORK = () => ({ todo: tr('sin entregar', 'not submitted'), submitted: tr('entregada, por revisar', 'submitted, waiting for review'), returned: tr('devuelta para corregir', 'returned for changes'), graded: tr('calificada', 'graded') });
const workRow = (work) => `<li><span>${titleOf(work)}</span><span>${work.grade === null ? WORK()[work.status] : `${work.grade} / 100`}</span></li>`;

function courseDetail(row, track) {
    const course = track.find((item) => item.id === row.course);
    const facts = [lessonsText(row.done, row.lessons), row.grade === null ? '' : `${tr('nota', 'grade')} ${row.grade} / 100`, row.finishedAt ? `${tr('terminó el', 'finished on')} ${day(row.finishedAt)}` : row.lastAt ? `${tr('última clase el', 'last lesson on')} ${day(row.lastAt)}` : '', row.finishedAt ? '' : dueText(course.dueOn)].filter(Boolean);
    return `<div class="org-course"><div class="org-course-head"><strong>${titleOf(course)}</strong>${statePill(row)}</div>${bar(row)}<small class="muted">${facts.join(' · ')}</small>
        ${row.topics.length ? `<p><strong>${tr('Por reforzar', 'To review')}:</strong> ${row.topics.map(titleOf).join(', ')}</p>` : ''}
        ${row.works.length ? `<ul class="org-works">${row.works.map(workRow).join('')}</ul>` : ''}
        ${row.folio ? `<a href="${esc(verifyUrl(row.folio))}" target="_blank" rel="noopener">${tr('Ver certificado', 'View certificate')} ${esc(row.folio)}</a>` : ''}</div>`;
}

// Cómo va una persona del equipo, plegado: el resumen a la vista y el detalle al abrirlo.
export function progressDetail(member, track, open) {
    if (!member.courses.length) return '';
    const finished = member.courses.filter((row) => row.state === 'finished').length;
    const text = tr(`${finished} de ${count(member.courses.length, 'curso terminado', 'cursos terminados', '', '')}`, `${finished} of ${count(member.courses.length, '', '', 'course', 'courses')} finished`);
    return `<details class="org-progress" data-org-progress="${esc(member.id)}" ${open ? 'open' : ''}><summary>${text}${member.courses.some((row) => row.late) ? ` ${pill('late', tr('Atrasado', 'Overdue'))}` : ''}<span class="sr-only">: ${esc(member.name)}</span></summary>${member.courses.map((row) => courseDetail(row, track)).join('')}</details>`;
}

// ---------- Cada persona del equipo ----------

// `canOpen`: si hoy puede ver las clases (con el plan vencido se pausan).
export function ownCourses(track, courses, canOpen) {
    if (!courses.length) return `<p>${tr('Todavía no te han asignado cursos. Te llegará un aviso cuando lo hagan.', 'You have no assigned courses yet. You’ll get a notification when you do.')}</p>`;
    return `<ul class="session-list org-track">${courses.map((row) => {
        const course = track.find((item) => item.id === row.course);
        return `<li data-course="${esc(row.course)}"><div><strong>${titleOf(course)}</strong><small class="muted">${lessonsText(row.done, row.lessons)} · ${dueText(course.dueOn)}</small> ${statePill(row)}</div>
            ${!canOpen(row.course) ? '' : `<a class="btn btn-primary btn-small" href="#curso/${encodeURIComponent(row.course)}/${row.done < row.lessons ? row.done + 1 : 1}">${row.state === 'finished' ? tr('Repasar', 'Review') : row.state === 'started' ? tr('Continuar', 'Continue') : tr('Empezar', 'Start')}<span class="sr-only">: ${titleOf(course)}</span></a>`}</li>`;
    }).join('')}</ul>`;
}
