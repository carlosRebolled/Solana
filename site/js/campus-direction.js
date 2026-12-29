// El campus de quien dirige una organización: resumen, estudiantes, calificaciones y certificados. Son funciones que devuelven HTML con todo
// el texto escapado; los datos y los clics los maneja campus-organization.js. Quien dirige ve avance y notas, nunca respuestas ni textos.
import { tr, esc, ring } from './ui.js';
import { count, day } from './campus-kit.js';
import { verifyUrl } from './certificates.js';
import { REVIEW_BELOW, bar, courseDetail, dueText, pill, statePill, titleOf } from './campus-training.js';
import { DUE_SOON, STATES, box, daysTo, dueBadge, face, more, none, photo, stack, stateName, tally } from './campus-team-kit.js';

export const studentsOf = (members) => members.filter((row) => row.seat);
const mean = (list) => (list.length ? Math.round(list.reduce((sum, value) => sum + value, 0) / list.length) : null);
const gradesOf = (rows) => rows.map((row) => row.grade).filter((grade) => grade !== null);
const average = (rows) => mean(gradesOf(rows));
const finishedIn = (rows) => rows.filter((row) => row.state === 'finished').length;
const lessonsIn = (rows) => rows.reduce((sum, row) => ({ done: sum.done + row.done, lessons: sum.lessons + row.lessons }), { done: 0, lessons: 0 });
const lastOf = (rows) => rows.flatMap((row) => [row.lastAt, row.finishedAt, ...row.works.map((work) => work.submittedAt)]).filter(Boolean).sort().at(-1) ?? null;
const rowOf = (member, course) => member.courses.find((row) => row.course === course);
const plainTitle = (row) => tr(row.titleEs, row.titleEn || row.titleEs);
const link = (member, text = esc(member.name)) => `<a href="#estudiantes/${encodeURIComponent(member.id)}">${text}</a>`;
const stats = (tools, list) => `<dl class="campus-stats">${list.map((row) => tools.statCard(...row)).join('')}</dl>`;
const outOf = (value, total) => `${value}<small>/${total}</small>`;
const gradeText = (value) => (value === null ? '—' : outOf(value, 100));
// Un enlace a «Estudiantes» que ya llega con su filtro.
const seeState = (state, text, attrs = '') => `<a href="#estudiantes" data-dir-show="${state}"${attrs}>${text}</a>`;
const writeTo = (tools, member) => `<button class="icon-btn dir-write" type="button" data-dir-write="${esc(member.id)}" title="${tr('Escribirle', 'Write')}" aria-label="${tr('Escribirle a', 'Write to')} ${esc(member.name)}">${tools.icon('mail')}</button>`;

/** Cómo va una persona en todo lo asignado: late, new, started, finished o none (sin cursos). */
export function standing({ courses }) {
    if (!courses.length) return 'none';
    if (courses.some((row) => row.late)) return 'late';
    if (courses.every((row) => row.state === 'finished')) return 'finished';
    return courses.every((row) => row.state === 'new') ? 'new' : 'started';
}
const standingPill = (member) => { const now = standing(member); return now === 'none' ? pill('new', tr('Sin cursos', 'No courses')) : statePill({ late: now === 'late', state: now }); };

// Por qué conviene hablar con alguien, lo más urgente primero: atraso, fecha cerca sin empezar o temas por reforzar.
function reasonsFor(member, track) {
    const courseOf = (row) => track.find((course) => course.id === row.course);
    const titles = (rows) => rows.map((row) => titleOf(courseOf(row))).join(', ');
    const late = member.courses.filter((row) => row.late);
    if (late.length) return { order: 0, tone: 'late', tag: tr('Atrasado', 'Overdue'), text: titles(late) };
    const soon = member.courses.filter((row) => { const due = courseOf(row).dueOn; return row.state === 'new' && due && daysTo(due) <= DUE_SOON; });
    if (soon.length) return { order: 1, tone: 'late', tag: tr('Sin empezar', 'Not started'), text: `${titles(soon)} · ${dueText(courseOf(soon[0]).dueOn)}` };
    const topics = member.courses.flatMap((row) => row.topics);
    return topics.length ? { order: 2, tone: 'going', tag: tr('Por reforzar', 'To review'), text: topics.map(titleOf).join(', ') } : null;
}

// Lo que pasó, de lo más nuevo a lo más viejo: cursos terminados, última clase de cada curso y entregas.
function events(students, track) {
    const name = (id) => titleOf(track.find((course) => course.id === id));
    return students.flatMap((member) => member.courses.flatMap((row) => [
        row.finishedAt && { at: row.finishedAt, icon: 'award', member, text: `${tr('terminó', 'finished')} ${name(row.course)}` },
        !row.finishedAt && row.lastAt && { at: row.lastAt, icon: 'play', member, text: `${tr('vio una clase de', 'watched a lesson of')} ${name(row.course)}` },
        ...row.works.filter((work) => work.submittedAt).map((work) => ({ at: work.submittedAt, icon: 'upload', member, text: `${tr('entregó', 'submitted')} ${titleOf(work)}${work.grade === null ? '' : ` · ${work.grade} / 100`}` }))
    ])).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
}
const when = (tools, at) => `<time datetime="${esc(at)}" title="${day(at)}">${tools.ago(new Date(at).getTime())}</time>`;

function startSteps(students, rows, track) {
    const steps = [!students.length && ['#organizacion', tr('Invita a tus estudiantes', 'Invite your students'), tr('Comparte un enlace o escribe sus correos.', 'Share a link or enter their email addresses.')],
        !rows.length && track.length && ['#asignaciones', tr('Asigna el primer curso', 'Assign the first course'), tr('A todo el equipo o a unas personas, con fecha límite.', 'To the whole team or a few people, with a due date.')]].filter(Boolean);
    return !steps.length ? '' : box('dir-start', tr('Para empezar', 'Getting started'), `<ul class="dir-list">${steps.map(([href, title, text]) => `<li><div><a href="${href}">${title}</a><small>${text}</small></div></li>`).join('')}</ul>`);
}

// El estado del equipo de un vistazo: una barra y, debajo, cuántas personas hay en cada estado. Cada número abre esa lista.
function teamState(students) {
    const totals = tally(students, standing);
    const shown = ['finished', 'started', 'new', 'late', 'none'].filter((state) => totals[state]);
    return `<div class="dir-state"><p>${tr('Cómo va el equipo', 'How the team is doing')}</p>${stack(totals)}<ul>${shown.map((state) => `<li data-tone="${state}">${seeState(state, `<b>${totals[state]}</b> ${stateName(state)}`)}</li>`).join('')}</ul></div>`;
}

export function directorHome({ name, members, track, seats, used }, tools, facts = '', hello = '') {
    const students = studentsOf(members);
    const rows = students.flatMap((row) => row.courses);
    const total = lessonsIn(rows);
    const head = `<section class="campus-box campus-hello campus-page-head dir-hello"><div class="campus-hello-row"><div>${hello ? `<p class="campus-eyebrow">${hello}</p>` : ''}<h1 id="view-title">${esc(name)}</h1><p class="campus-sub">${facts}</p></div>${total.lessons ? `<div class="dir-ring">${ring(Math.round((total.done / total.lessons) * 100), 84)}<small>${tr('avance del equipo', 'team progress')}</small></div>` : ''}</div>${rows.length ? teamState(students) : ''}</section>`;
    const late = students.filter((row) => standing(row) === 'late');
    const cards = stats(tools, [[tr('Estudiantes', 'Students'), outOf(used, seats), 'user'], [tr('Cursos terminados', 'Courses finished'), outOf(finishedIn(rows), rows.length), 'check'],
        [tr('Nota promedio', 'Average grade'), gradeText(average(rows)), 'target'], [tr('Con atraso', 'Overdue'), String(late.length), 'clock']]);
    if (!rows.length) return head + cards + startSteps(students, rows, track);

    const attention = students.map((member) => ({ member, why: reasonsFor(member, track) })).filter(({ why }) => why).sort((a, b) => a.why.order - b.why.order);
    const talk = box('dir-attention', tr('Con quién hablar', 'Who to talk to'), attention.length
        ? `<ul class="dir-list">${attention.slice(0, 6).map(({ member, why }) => `<li>${face(member.name)}<div>${link(member)}<small>${why.text}</small></div>${pill(why.tone, why.tag)}${writeTo(tools, member)}</li>`).join('')}</ul>${late.length > 1 ? `<button class="btn btn-outline btn-small dir-write-all" type="button" data-dir-write="late">${tools.icon('mail')} ${tr(`Escribir a las ${late.length} personas con atraso`, `Write to the ${late.length} people who are overdue`)}</button>` : ''}`
        : none(tr('Nadie va atrasado ni tiene temas por reforzar.', 'Nobody is overdue or has topics to review.')), { more: attention.length ? `<a class="dir-more" href="#estudiantes" data-dir-show="">${tr('Ver a todos', 'See everyone')}</a>` : '' });

    const courses = track.map((course) => ({ course, rows: students.map((member) => rowOf(member, course.id)).filter(Boolean) })).filter((entry) => entry.rows.length);
    const due = courses.filter(({ course, rows: list }) => course.dueOn && finishedIn(list) < list.length).sort((a, b) => a.course.dueOn.localeCompare(b.course.dueOn));
    const dates = box('dir-due', tr('Fechas límite', 'Due dates'), due.length ? `<ul class="dir-list">${due.map(({ course, rows: list }) => { const left = list.length - finishedIn(list); return `<li><span class="dir-day" aria-hidden="true"><b>${Number(course.dueOn.slice(8))}</b>${day(course.dueOn, { month: 'short' })}</span><div><strong>${titleOf(course)}</strong><small>${tr(left === 1 ? 'Falta 1 persona' : `Faltan ${left} personas`, left === 1 ? '1 person to go' : `${left} people to go`)}</small></div>${dueBadge(course.dueOn)}</li>`; }).join('')}</ul>`
        : none(tr('No hay cursos por terminar con fecha límite.', 'There are no unfinished courses with a due date.')), { more: more('#asignaciones', tr('Cambiar fechas', 'Change dates')) });
    const latest = events(students, track).slice(0, 6);
    const activity = box('dir-recent', tr('Lo último', 'Latest activity'), latest.length ? `<ul class="dir-list">${latest.map(({ at, member, text }) => `<li>${face(member.name)}<div>${link(member)}<small>${text}</small></div>${when(tools, at)}</li>`).join('')}</ul>` : none(tr('Todavía nadie ha empezado.', 'Nobody has started yet.')));
    const each = box('dir-courses', tr('Cómo va cada curso', 'How each course is going'), `<ul class="dir-list dir-courses">${courses.map(({ course, rows: list }) => `<li>${photo(course.id)}<div><strong>${titleOf(course)}</strong><small>${tr(`${finishedIn(list)} de ${list.length} terminaron`, `${finishedIn(list)} of ${list.length} finished`)} · ${dueText(course.dueOn)}</small>${stack(tally(list, (row) => (row.late ? 'late' : row.state)))}</div><b>${average(list) === null ? tr('sin notas', 'no grades') : `${average(list)} / 100`}</b></li>`).join('')}</ul>`, { more: more('#calificaciones', tr('Ver calificaciones', 'See grades')) });
    return `${head}${cards}<div class="dir-split"><div>${talk}${each}</div><div>${dates}${activity}</div></div>`;
}

// ---------- Estudiantes ----------

const empty = (text, href, label) => `<div class="campus-empty is-row"><p>${text}</p><a class="btn btn-primary btn-small" href="${href}">${label}</a></div>`;
const nobody = () => empty(tr('Todavía no hay estudiantes en tu equipo.', 'There are no students on your team yet.'), '#organizacion', tr('Invitar', 'Invite'));
const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const share = (member) => { const total = lessonsIn(member.courses); return total.lessons ? total.done / total.lessons : -1; };
const ORDER = {
    name: (a, b) => a.name.localeCompare(b.name), state: (a, b) => [...STATES, 'none'].indexOf(standing(a)) - [...STATES, 'none'].indexOf(standing(b)), done: (a, b) => share(a) - share(b),
    grade: (a, b) => (average(a.courses) ?? -1) - (average(b.courses) ?? -1), last: (a, b) => (lastOf(a.courses) ?? '').localeCompare(lastOf(b.courses) ?? '')
};
// Con un curso elegido, cada persona cuenta solo por ese curso; quien no lo tiene no sale.
const inCourse = (members, course) => (course ? studentsOf(members).map((member) => ({ ...member, courses: member.courses.filter((row) => row.course === course) })).filter((member) => member.courses.length) : studentsOf(members));

/** Quiénes quedan con lo que se escribió, el curso, el estado y el orden elegidos. */
export function matching(members, { text = '', state = '', course = '', sort = 'name', down = false }) {
    const list = inCourse(members, course).filter((row) => (!state || standing(row) === state) && plain(`${row.name} ${row.email}`).includes(plain(text.trim())));
    return list.sort((a, b) => ORDER[sort](a, b) * (down ? -1 : 1) || a.name.localeCompare(b.name));
}

export function studentChips(members, { state, course }) {
    const all = inCourse(members, course);
    const totals = tally(all, standing);
    return [['', tr('Todos', 'Everyone'), all.length], ...[...STATES, 'none'].map((value) => [value, stateName(value), totals[value] ?? 0])].filter(([value, , total]) => !value || total || value === state)
        .map(([value, text, total]) => `<button class="dir-chip" type="button" data-dir-state="${value}" data-tone="${value}" aria-pressed="${value === state}">${text} <b>${total}</b></button>`).join('');
}
export function studentRows(members, filter, tools) {
    const list = matching(members, filter);
    if (!list.length) return `<p class="dir-none" role="status">${tr('Nadie coincide con esa búsqueda.', 'Nobody matches that search.')}</p>`;
    const head = (key, text) => { const on = filter.sort === key; return `<th scope="col"${on ? ` aria-sort="${filter.down ? 'descending' : 'ascending'}"` : ''}><button type="button" data-dir-sort="${key}">${text}<span aria-hidden="true">${on ? (filter.down ? '↓' : '↑') : '↕'}</span></button></th>`; };
    return `<table class="dir-table is-people"><thead><tr>${head('name', tr('Estudiante', 'Student'))}${head('state', tr('Estado', 'Status'))}${head('done', tr('Clases', 'Lessons'))}${head('grade', filter.course ? tr('Nota', 'Grade') : tr('Nota promedio', 'Average grade'))}${head('last', tr('Última actividad', 'Last activity'))}<th><span class="sr-only">${tr('Escribir', 'Write')}</span></th></tr></thead><tbody>${list.map((member) => {
        const total = lessonsIn(member.courses);
        const last = lastOf(member.courses);
        const grade = average(member.courses);
        return `<tr data-student="${esc(member.id)}"><th scope="row"><span class="dir-who">${face(member.name)}<span>${link(member)}<small>${esc(member.email)}</small></span></span></th><td>${standingPill(member)}</td><td class="dir-progress">${total.lessons ? `${bar(total)}<span>${total.done} / ${total.lessons}</span>` : '—'}</td>${grade === null ? '<td class="is-none">—</td>' : cell(grade)}<td>${last ? tools.ago(new Date(last).getTime()) : '—'}</td><td class="dir-end">${writeTo(tools, member)}</td></tr>`;
    }).join('')}</tbody></table>`;
}
export const writeShown = (members, filter, tools) => { const total = matching(members, filter).length; return total < 2 ? '' : `<button class="btn btn-outline btn-small" type="button" data-dir-write="shown">${tools.icon('mail')} ${tr(`Escribir a estas ${total} personas`, `Write to these ${total} people`)}</button>`; };

const givenIn = (track, students) => track.filter((course) => students.some((member) => rowOf(member, course.id)));
export function studentsView({ members, track }, filter, tools) {
    const students = studentsOf(members);
    if (!students.length) return nobody();
    const given = givenIn(track, students);
    return `<div class="dir-tools"><label><span>${tr('Buscar', 'Search')}</span><input type="search" id="dir-search" autocomplete="off" value="${esc(filter.text)}" placeholder="${tr('Nombre o correo', 'Name or email')}"></label>
        ${given.length > 1 ? `<label><span>${tr('Curso', 'Course')}</span><select id="dir-by"><option value="">${tr('Todos los cursos', 'All courses')}</option>${given.map((item) => `<option value="${esc(item.id)}"${item.id === filter.course ? ' selected' : ''}>${titleOf(item)}</option>`).join('')}</select></label>` : ''}<div class="dir-tools-end" id="dir-write-shown">${writeShown(members, filter, tools)}</div></div>
        <div class="dir-chips" id="dir-chips" role="group" aria-label="${tr('Mostrar por estado', 'Show by status')}">${studentChips(members, filter)}</div>
        <section class="campus-box dir-scroll" id="dir-students" aria-label="${tr('Estudiantes', 'Students')}" tabindex="0">${studentRows(members, filter, tools)}</section>`;
}

/** La página de una persona, con cada curso asignado. Se pasa a la anterior y a la siguiente en el orden de la lista. */
export function studentView({ members, track }, id, tools, filter) {
    const member = studentsOf(members).find((row) => row.id === id);
    const list = matching(members, filter);
    const at = list.findIndex((row) => row.id === id);
    const step = (row, icon, text) => (row ? `<a class="btn btn-outline btn-small" href="#estudiantes/${encodeURIComponent(row.id)}" title="${esc(row.name)}" aria-label="${text}: ${esc(row.name)}">${tools.icon(icon)}</a>` : `<span class="btn btn-outline btn-small" aria-hidden="true">${tools.icon(icon)}</span>`);
    const top = `<div class="dir-top"><a class="dir-back" href="#estudiantes">${tools.icon('back')} ${tr('Estudiantes', 'Students')}</a>${at < 0 || list.length < 2 ? '' : `<nav aria-label="${tr('Otras personas', 'Other people')}"><small>${at + 1} / ${list.length}</small>${step(list[at - 1], 'chevronLeft', tr('Anterior', 'Previous'))}${step(list[at + 1], 'chevronRight', tr('Siguiente', 'Next'))}</nav>`}</div>`;
    if (!member) return `${top}<div class="campus-page-head"><h1 id="view-title">${tr('Estudiante', 'Student')}</h1></div>${empty(tr('Esta persona ya no está en tu equipo.', 'This person is no longer on your team.'), '#estudiantes', tr('Ver estudiantes', 'See students'))}`;
    const { courses } = member;
    const total = lessonsIn(courses);
    const head = `<section class="campus-box campus-page-head dir-person">${face(member.name, 'large')}<div><h1 id="view-title">${esc(member.name)}</h1><p class="campus-sub">${esc(member.email)} · ${tr('en el equipo desde el', 'on the team since')} ${day(member.joinedAt)}</p><p class="dir-person-acts">${standingPill(member)}<button class="btn btn-outline btn-small" type="button" data-dir-write="${esc(member.id)}">${tools.icon('mail')} ${tr('Escribirle', 'Write')}</button></p></div>${total.lessons ? ring(Math.round((total.done / total.lessons) * 100), 84) : ''}</section>`;
    if (!courses.length) return top + head + empty(tr('Todavía no le has asignado cursos.', 'You haven’t assigned them any courses yet.'), '#asignaciones', tr('Asignar un curso', 'Assign a course'));
    const past = events([member], track).slice(0, 8);
    return top + head + stats(tools, [[tr('Cursos terminados', 'Courses finished'), outOf(finishedIn(courses), courses.length), 'check'], [tr('Clases vistas', 'Lessons watched'), outOf(total.done, total.lessons), 'book'], [tr('Nota promedio', 'Average grade'), gradeText(average(courses)), 'target'], [tr('Certificados', 'Certificates'), String(courses.filter((row) => row.folio).length), 'award']])
        + `<div class="dir-split"><div>${box('dir-student-courses', tr('Sus cursos asignados', 'Their assigned courses'), courses.map((row) => courseDetail(row, track)).join(''))}</div>
        <div>${box('dir-student-past', tr('Su actividad', 'Their activity'), past.length ? `<ol class="dir-past">${past.map(({ at: moment, icon, text }) => `<li>${tools.icon(icon)}<div>${text[0].toUpperCase()}${text.slice(1)}${when(tools, moment)}</div></li>`).join('')}</ol>` : none(tr('Todavía no ha empezado.', 'They haven’t started yet.')))}
        ${box('dir-student-sees', tr('Qué puedes ver', 'What you can see'), `<p class="dir-note">${tr('Ves su avance, sus notas y sus entregas. Sus respuestas, sus chats con Solara, sus apuntes y los cursos que compre por su cuenta son privados.', 'You see their progress, grades and submissions. Their answers, chats with Solara, personal notes and courses they buy themselves are private.')}</p>`)}</div></div>`;
}

// ---------- Calificaciones ----------

const cell = (grade, note = '') => (grade === null ? `<td class="is-none">${note || '—'}</td>` : `<td${grade < REVIEW_BELOW ? ' class="is-low"' : ''}><b>${grade}</b>${grade < REVIEW_BELOW ? `<span class="sr-only"> · ${tr('por reforzar', 'to review')}</span>` : ''}</td>`);
const workNote = { todo: () => tr('Sin entregar', 'Not submitted'), submitted: () => tr('Por revisar', 'In review'), returned: () => tr('Por corregir', 'Needs changes'), graded: () => '' };
const stateNote = (row) => (row.late ? tr('Atrasado', 'Overdue') : { new: tr('Sin empezar', 'Not started'), started: tr('En curso', 'In progress'), finished: tr('Sin nota', 'No grade') }[row.state]);

// La hoja de notas, igual para la pantalla y para la descarga. Con todos los cursos, una columna por curso; con uno elegido, una por
// cada tarea o examen. Los nombres van sin escapar.
function gradeSheet({ members, track }, chosen) {
    const students = studentsOf(members).filter((row) => row.courses.length);
    const given = givenIn(track, students);
    const course = given.find((row) => row.id === chosen);
    const list = course ? students.filter((member) => rowOf(member, course.id)) : students;
    const works = course ? rowOf(list[0], course.id).works : [];
    const columns = course ? works.map((work, index) => ({ name: plainTitle(work), of: (member) => { const own = rowOf(member, course.id).works[index]; return [own.grade, workNote[own.status]?.() ?? '']; } }))
        : given.map((row) => ({ name: plainTitle(row), of: (member) => { const own = rowOf(member, row.id); return own ? [own.grade, stateNote(own)] : [null, '']; } }));
    return { given, course, works, list, columns, totalOf: (member) => (course ? rowOf(member, course.id).grade : average(member.courses)) };
}
// Dos tareas pueden llamarse igual: cada columna de la descarga lleva su propio nombre.
const unique = (names) => names.map((name, index) => (names.indexOf(name) === index ? name : `${name} (${names.slice(0, index + 1).filter((other) => other === name).length})`));
export function gradesFile(org, chosen) {
    const { columns, list, totalOf } = gradeSheet(org, chosen);
    const names = unique([tr('Estudiante', 'Student'), tr('Correo', 'Email'), ...columns.map((column) => column.name), tr('Promedio', 'Average')]);
    return { names, rows: list.map((member) => Object.fromEntries([member.name, member.email, ...columns.map((column) => { const [grade, note] = column.of(member); return grade ?? note; }), totalOf(member) ?? ''].map((value, index) => [names[index], value]))) };
}

const download = (tools, what) => `<div class="dir-tools-end"><button class="btn btn-outline btn-small" type="button" data-dir-file="${what}">${tools.icon('download')} ${tr('Descargar para Excel (CSV)', 'Download for Excel (CSV)')}</button></div>`;
export function gradesView(org, chosen, tools) {
    const { given, course, works, list, columns, totalOf } = gradeSheet(org, chosen);
    if (!studentsOf(org.members).length) return nobody();
    if (!given.length) return empty(tr('Las notas aparecen aquí cuando asignes un curso.', 'Grades appear here once you assign a course.'), '#asignaciones', tr('Asignar un curso', 'Assign a course'));
    const totals = list.map(totalOf).filter((grade) => grade !== null);
    const row = (name, cells, total) => `<tr>${name}${cells}${cell(total)}</tr>`;
    return `<div class="dir-tools"><label><span>${tr('Curso', 'Course')}</span><select id="dir-course"><option value="">${tr('Todos los cursos', 'All courses')}</option>${given.map((item) => `<option value="${esc(item.id)}"${item.id === course?.id ? ' selected' : ''}>${titleOf(item)}</option>`).join('')}</select></label>${download(tools, 'grades')}</div>
        ${!totals.length ? '' : stats(tools, [[tr('Promedio del grupo', 'Group average'), gradeText(mean(totals)), 'target'], [tr('Nota más alta', 'Highest grade'), gradeText(Math.max(...totals)), 'trophy'], [tr('Nota más baja', 'Lowest grade'), gradeText(Math.min(...totals)), 'flag'], [tr('Personas con nota', 'People with a grade'), outOf(totals.length, list.length), 'user']])}
        ${course && !works.length ? none(tr('Este curso no tiene tareas ni exámenes con nota.', 'This course has no graded assignments or exams.')) : ''}
        <section class="campus-box dir-scroll" aria-label="${tr('Calificaciones', 'Grades')}" tabindex="0"><table class="dir-table is-grades"><thead><tr><th scope="col">${tr('Estudiante', 'Student')}</th>${columns.map((column) => `<th scope="col">${esc(column.name)}</th>`).join('')}<th scope="col">${tr('Promedio', 'Average')}</th></tr></thead>
        <tbody>${list.map((member) => row(`<th scope="row"><span class="dir-who">${face(member.name)}<span>${link(member)}</span></span></th>`, columns.map((column) => cell(...column.of(member))).join(''), totalOf(member))).join('')}</tbody>
        <tfoot>${row(`<th scope="row">${tr('Promedio del equipo', 'Team average')}</th>`, columns.map((column) => cell(mean(list.map((member) => column.of(member)[0]).filter((grade) => grade !== null)))).join(''), mean(totals))}</tfoot></table></section>
        <p class="dir-note">${tr(`Notas de 0 a 100. Las menores de ${REVIEW_BELOW} salen marcadas: conviene reforzar el tema.`, `Grades from 0 to 100. Those below ${REVIEW_BELOW} are marked: the topic is worth reviewing.`)}</p>`;
}

// ---------- Certificados ----------

const certificatesOf = ({ members }) => studentsOf(members).flatMap((member) => member.courses.filter((row) => row.folio).map((row) => ({ member, row }))).sort((a, b) => (b.row.finishedAt ?? '').localeCompare(a.row.finishedAt ?? ''));
export function certificatesFile(org) {
    const names = [tr('Estudiante', 'Student'), tr('Correo', 'Email'), tr('Curso', 'Course'), tr('Fecha', 'Date'), tr('Folio', 'Number'), tr('Página para comprobarlo', 'Page to check it')];
    return { names, rows: certificatesOf(org).map(({ member, row }) => Object.fromEntries([member.name, member.email, plainTitle(org.track.find((course) => course.id === row.course)), row.finishedAt?.slice(0, 10) ?? '', row.folio, new URL(verifyUrl(row.folio), location.href).href].map((value, index) => [names[index], value]))) };
}
export function diplomasView(org, tools) {
    const list = certificatesOf(org);
    if (!studentsOf(org.members).length) return nobody();
    if (!list.length) return empty(tr('Aquí verás el certificado de cada estudiante que termine un curso asignado.', 'You’ll see a certificate here for each student who finishes an assigned course.'), '#estudiantes', tr('Ver estudiantes', 'See students'));
    return `<div class="dir-tools"><p class="dir-count">${count(list.length, 'certificado', 'certificados', 'certificate', 'certificates')}</p>${download(tools, 'certificates')}</div>
        <ul class="dir-diplomas" aria-label="${tr('Certificados del equipo', 'Team certificates')}">${list.map(({ member, row }) => `<li>${tools.icon('award')}<div><strong>${link(member)}</strong><p>${titleOf(org.track.find((course) => course.id === row.course))}</p><small>${row.finishedAt ? day(row.finishedAt) : ''}</small></div><a href="${esc(verifyUrl(row.folio))}" target="_blank" rel="noopener">${esc(row.folio)}<span class="sr-only"> (${tr('comprobar', 'check')})</span></a></li>`).join('')}</ul>
        <p class="dir-note">${tr('Cada folio abre la página donde cualquiera puede comprobarlo. Salen los de quienes están hoy en tu equipo.', 'Each number opens the page where anyone can check it. It lists the people who are on your team today.')}</p>`;
}
