// El campus de quien dirige una organización: resumen, estudiantes, calificaciones y certificados. Son funciones que devuelven HTML con todo
// el texto escapado; los datos y los clics los maneja campus-organization.js. Quien dirige ve avance y notas, nunca respuestas ni textos.
import { tr, esc } from './ui.js';
import { day } from './campus-kit.js';
import { verifyUrl } from './certificates.js';
import { bar, courseDetail, dueText, pill, statePill, titleOf } from './campus-training.js';

const REVIEW_BELOW = 80; // la misma nota desde la que el servidor marca un tema por reforzar
const DUE_SOON = 7;

export const studentsOf = (members) => members.filter((row) => row.seat);
const mean = (list) => (list.length ? Math.round(list.reduce((sum, value) => sum + value, 0) / list.length) : null);
const gradesOf = (rows) => rows.map((row) => row.grade).filter((grade) => grade !== null);
const average = (rows) => mean(gradesOf(rows));
const finishedIn = (rows) => rows.filter((row) => row.state === 'finished').length;
const lessonsIn = (rows) => rows.reduce((sum, row) => ({ done: sum.done + row.done, lessons: sum.lessons + row.lessons }), { done: 0, lessons: 0 });
const lastOf = (rows) => rows.flatMap((row) => [row.lastAt, row.finishedAt, ...row.works.map((work) => work.submittedAt)]).filter(Boolean).sort().at(-1) ?? null;
const rowOf = (member, course) => member.courses.find((row) => row.course === course);
const link = (member, text = esc(member.name)) => `<a href="#estudiantes/${encodeURIComponent(member.id)}">${text}</a>`;
const box = (id, title, body, more = '') => `<section class="campus-box dir-box" aria-labelledby="${id}"><div class="dir-box-head"><h2 id="${id}" tabindex="-1">${title}</h2>${more}</div>${body}</section>`;
const more = (href, text) => `<a class="dir-more" href="${href}">${text}</a>`;
const stats = (tools, list) => `<dl class="campus-stats">${list.map((row) => tools.statCard(...row)).join('')}</dl>`;
const outOf = (value, total) => `${value}<small>/${total}</small>`;
const gradeText = (value) => (value === null ? '—' : outOf(value, 100));

/** Cómo va una persona en todo lo asignado: late, new, started, finished o none (sin cursos). */
export function standing({ courses }) {
    if (!courses.length) return 'none';
    if (courses.some((row) => row.late)) return 'late';
    if (courses.every((row) => row.state === 'finished')) return 'finished';
    return courses.every((row) => row.state === 'new') ? 'new' : 'started';
}
const standingPill = (member) => { const now = standing(member); return now === 'none' ? pill('new', tr('Sin cursos', 'No courses')) : statePill({ late: now === 'late', state: now }); };

// Por qué conviene hablar con alguien, lo más urgente primero: atraso, fecha cerca sin empezar o temas por reforzar.
function reasonsFor(member, track, today) {
    const titles = (rows) => rows.map((row) => titleOf(track.find((course) => course.id === row.course))).join(', ');
    const limit = new Date(today.getTime() + DUE_SOON * 864e5).toISOString().slice(0, 10);
    const late = member.courses.filter((row) => row.late);
    if (late.length) return { order: 0, tone: 'late', tag: tr('Atrasado', 'Overdue'), text: titles(late) };
    const soon = member.courses.filter((row) => { const due = track.find((course) => course.id === row.course).dueOn; return row.state === 'new' && due && due <= limit; });
    if (soon.length) return { order: 1, tone: 'late', tag: tr('Sin empezar', 'Not started'), text: `${titles(soon)} · ${dueText(track.find((course) => course.id === soon[0].course).dueOn)}` };
    const topics = member.courses.flatMap((row) => row.topics);
    return topics.length ? { order: 2, tone: 'going', tag: tr('Por reforzar', 'To review'), text: topics.map(titleOf).join(', ') } : null;
}

function recent(students, track) {
    const name = (id) => titleOf(track.find((course) => course.id === id));
    return students.flatMap((member) => member.courses.flatMap((row) => [
        row.finishedAt && { at: row.finishedAt, member, text: `${tr('terminó', 'finished')} ${name(row.course)}` },
        !row.finishedAt && row.lastAt && { at: row.lastAt, member, text: `${tr('vio una clase de', 'watched a lesson of')} ${name(row.course)}` },
        ...row.works.filter((work) => work.submittedAt).map((work) => ({ at: work.submittedAt, member, text: `${tr('entregó', 'submitted')} ${titleOf(work)}${work.grade === null ? '' : ` · ${work.grade} / 100`}` }))
    ])).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
}

function startSteps(students, rows, track) {
    const steps = [!students.length && ['#organizacion', tr('Invita a tus estudiantes', 'Invite your students'), tr('Comparte un enlace o escribe sus correos.', 'Share a link or enter their email addresses.')],
        !rows.length && track.length && ['#asignaciones', tr('Asigna el primer curso', 'Assign the first course'), tr('A todo el equipo o a unas personas, con fecha límite.', 'To the whole team or a few people, with a due date.')]].filter(Boolean);
    return !steps.length ? '' : box('dir-start', tr('Para empezar', 'Getting started'), `<ul class="dir-list">${steps.map(([href, title, text]) => `<li><div><a href="${href}">${title}</a><small>${text}</small></div></li>`).join('')}</ul>`);
}

export function directorHome({ members, track, seats, used }, tools, today = new Date()) {
    const students = studentsOf(members);
    const rows = students.flatMap((row) => row.courses);
    const attention = students.map((member) => ({ member, why: reasonsFor(member, track, today) })).filter(({ why }) => why).sort((a, b) => a.why.order - b.why.order);
    const latest = recent(students, track);
    const courses = track.map((course) => ({ course, rows: students.map((member) => rowOf(member, course.id)).filter(Boolean) })).filter((entry) => entry.rows.length);
    return stats(tools, [[tr('Estudiantes', 'Students'), outOf(used, seats), 'user'], [tr('Cursos terminados', 'Courses finished'), outOf(finishedIn(rows), rows.length), 'check'],
        [tr('Nota promedio', 'Average grade'), gradeText(average(rows)), 'target'], [tr('Con atraso', 'Overdue'), String(students.filter((row) => standing(row) === 'late').length), 'clock']])
        + startSteps(students, rows, track)
        + (!rows.length ? '' : `<div class="dir-two">${box('dir-attention', tr('Con quién hablar', 'Who to talk to'), attention.length
            ? `<ul class="dir-list">${attention.slice(0, 6).map(({ member, why }) => `<li><div>${link(member)}<small>${why.text}</small></div>${pill(why.tone, why.tag)}</li>`).join('')}</ul>`
            : `<p class="dir-none">${tr('Nadie va atrasado ni tiene temas por reforzar.', 'Nobody is overdue or has topics to review.')}</p>`, attention.length ? more('#estudiantes', tr('Ver a todos', 'See everyone')) : '')}
        ${box('dir-recent', tr('Lo último', 'Latest activity'), latest.length ? `<ul class="dir-list">${latest.map(({ at, member, text }) => `<li><div>${link(member)}<small>${text}</small></div><time datetime="${esc(at)}">${tools.ago(new Date(at).getTime())}</time></li>`).join('')}</ul>`
            : `<p class="dir-none">${tr('Todavía nadie ha empezado.', 'Nobody has started yet.')}</p>`)}</div>
        ${box('dir-courses', tr('Cómo va cada curso', 'How each course is going'), `<ul class="dir-list dir-courses">${courses.map(({ course, rows: list }) => { const total = lessonsIn(list); return `<li><div><strong>${titleOf(course)}</strong><small>${tr(`${finishedIn(list)} de ${list.length} terminaron`, `${finishedIn(list)} of ${list.length} finished`)} · ${dueText(course.dueOn)}</small></div>${bar(total)}<b>${average(list) === null ? tr('sin notas', 'no grades') : `${average(list)} / 100`}</b></li>`; }).join('')}</ul>`, more('#calificaciones', tr('Ver calificaciones', 'See grades')))}`);
}

// ---------- Estudiantes ----------

const FILTERS = () => [['', tr('Todos', 'Everyone')], ['late', tr('Atrasados', 'Overdue')], ['new', tr('Sin empezar', 'Not started')], ['started', tr('En curso', 'In progress')], ['finished', tr('Terminaron', 'Finished')], ['none', tr('Sin cursos', 'No courses')]];
const empty = (text, href, label) => `<div class="campus-empty is-row"><p>${text}</p><a class="btn btn-primary btn-small" href="${href}">${label}</a></div>`;
const nobody = () => empty(tr('Todavía no hay estudiantes en tu equipo.', 'There are no students on your team yet.'), '#organizacion', tr('Invitar', 'Invite'));
const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Quiénes quedan con lo que se escribió y el filtro elegido. */
export const matching = (members, { text = '', state = '' }) => studentsOf(members).filter((row) => (!state || standing(row) === state) && plain(`${row.name} ${row.email}`).includes(plain(text.trim())));

export function studentRows(members, filter) {
    const list = matching(members, filter);
    if (!list.length) return `<p class="dir-none" role="status">${tr('Nadie coincide con esa búsqueda.', 'Nobody matches that search.')}</p>`;
    return `<table class="dir-table"><thead><tr><th scope="col">${tr('Estudiante', 'Student')}</th><th scope="col">${tr('Estado', 'Status')}</th><th scope="col">${tr('Clases', 'Lessons')}</th><th scope="col">${tr('Nota promedio', 'Average grade')}</th><th scope="col">${tr('Última actividad', 'Last activity')}</th></tr></thead><tbody>${list.map((member) => {
        const total = lessonsIn(member.courses);
        const last = lastOf(member.courses);
        return `<tr data-student="${esc(member.id)}"><th scope="row">${link(member)}<small>${esc(member.email)}</small></th><td>${standingPill(member)}</td><td class="dir-progress">${total.lessons ? `${bar(total)}<span>${total.done} / ${total.lessons}</span>` : '—'}</td><td>${average(member.courses) ?? '—'}</td><td>${last ? day(last, { dateStyle: 'medium' }) : '—'}</td></tr>`;
    }).join('')}</tbody></table>`;
}
export function studentsView({ members }, filter) {
    if (!studentsOf(members).length) return nobody();
    return `<div class="dir-tools"><label><span>${tr('Buscar', 'Search')}</span><input type="search" id="dir-search" autocomplete="off" value="${esc(filter.text)}" placeholder="${tr('Nombre o correo', 'Name or email')}"></label>
        <label><span>${tr('Mostrar', 'Show')}</span><select id="dir-state">${FILTERS().map(([value, text]) => `<option value="${value}"${value === filter.state ? ' selected' : ''}>${text}</option>`).join('')}</select></label></div>
        <section class="campus-box dir-scroll" id="dir-students" aria-label="${tr('Estudiantes', 'Students')}" tabindex="0">${studentRows(members, filter)}</section>`;
}

/** La página de una persona, con cada curso asignado. */
export function studentView({ members, track }, id, tools) {
    const member = studentsOf(members).find((row) => row.id === id);
    const back = `<a class="dir-back" href="#estudiantes">${tools.icon('back')} ${tr('Estudiantes', 'Students')}</a>`;
    if (!member) return { title: tr('Estudiante', 'Student'), back, body: empty(tr('Esta persona ya no está en tu equipo.', 'This person is no longer on your team.'), '#estudiantes', tr('Ver estudiantes', 'See students')) };
    const { courses } = member;
    const total = lessonsIn(courses);
    return {
        title: esc(member.name), back, sub: `${esc(member.email)} · ${tr('en el equipo desde el', 'on the team since')} ${day(member.joinedAt)}`,
        body: !courses.length ? empty(tr('Todavía no le has asignado cursos.', 'You haven’t assigned them any courses yet.'), '#asignaciones', tr('Asignar un curso', 'Assign a course'))
            : stats(tools, [[tr('Cursos terminados', 'Courses finished'), outOf(finishedIn(courses), courses.length), 'check'], [tr('Clases vistas', 'Lessons watched'), outOf(total.done, total.lessons), 'book'], [tr('Nota promedio', 'Average grade'), gradeText(average(courses)), 'target'], [tr('Certificados', 'Certificates'), String(courses.filter((row) => row.folio).length), 'award']])
            + box('dir-student-courses', tr('Sus cursos asignados', 'Their assigned courses'), courses.map((row) => courseDetail(row, track)).join(''))
            + `<p class="dir-note">${tr('Ves su avance, sus notas y sus entregas. Sus respuestas, sus chats con Solara, sus apuntes y los cursos que compre por su cuenta son privados.', 'You see their progress, grades and submissions. Their answers, chats with Solara, personal notes and courses they buy themselves are private.')}</p>`
    };
}

// ---------- Calificaciones ----------

const cell = (grade, note = '') => (grade === null ? `<td class="is-none">${note || '—'}</td>` : `<td${grade < REVIEW_BELOW ? ' class="is-low"' : ''}><b>${grade}</b>${grade < REVIEW_BELOW ? `<span class="sr-only"> · ${tr('por reforzar', 'to review')}</span>` : ''}</td>`);
const workNote = { todo: () => tr('Sin entregar', 'Not submitted'), submitted: () => tr('Por revisar', 'In review'), returned: () => tr('Por corregir', 'Needs changes'), graded: () => '' };
const stateNote = (row) => (row.late ? tr('Atrasado', 'Overdue') : { new: tr('Sin empezar', 'Not started'), started: tr('En curso', 'In progress'), finished: tr('Sin nota', 'No grade') }[row.state]);

// Con todos los cursos, una columna por curso; con uno elegido, una por cada tarea o examen.
export function gradesView({ members, track }, chosen) {
    const students = studentsOf(members).filter((row) => row.courses.length);
    const given = track.filter((course) => students.some((member) => rowOf(member, course.id)));
    if (!studentsOf(members).length) return nobody();
    if (!given.length) return empty(tr('Las notas aparecen aquí cuando asignes un curso.', 'Grades appear here once you assign a course.'), '#asignaciones', tr('Asignar un curso', 'Assign a course'));
    const course = given.find((row) => row.id === chosen);
    const list = course ? students.filter((member) => rowOf(member, course.id)) : students;
    const works = course ? rowOf(list[0], course.id).works : [];
    const columns = course ? works.map((work, index) => ({ name: titleOf(work), of: (member) => { const own = rowOf(member, course.id).works[index]; return [own.grade, workNote[own.status]?.() ?? '']; } }))
        : given.map((row) => ({ name: titleOf(row), of: (member) => { const own = rowOf(member, row.id); return own ? [own.grade, stateNote(own)] : [null, '']; } }));
    const totalOf = (member) => (course ? rowOf(member, course.id).grade : average(member.courses));
    const row = (name, cells, total) => `<tr>${name}${cells}${cell(total)}</tr>`;
    return `<div class="dir-tools"><label><span>${tr('Curso', 'Course')}</span><select id="dir-course"><option value="">${tr('Todos los cursos', 'All courses')}</option>${given.map((item) => `<option value="${esc(item.id)}"${item.id === course?.id ? ' selected' : ''}>${titleOf(item)}</option>`).join('')}</select></label></div>
        ${course && !works.length ? `<p class="dir-none">${tr('Este curso no tiene tareas ni exámenes con nota.', 'This course has no graded assignments or exams.')}</p>` : ''}
        <section class="campus-box dir-scroll" aria-label="${tr('Calificaciones', 'Grades')}" tabindex="0"><table class="dir-table is-grades"><thead><tr><th scope="col">${tr('Estudiante', 'Student')}</th>${columns.map((column) => `<th scope="col">${column.name}</th>`).join('')}<th scope="col">${tr('Promedio', 'Average')}</th></tr></thead>
        <tbody>${list.map((member) => row(`<th scope="row">${link(member)}</th>`, columns.map((column) => cell(...column.of(member))).join(''), totalOf(member))).join('')}</tbody>
        <tfoot>${row(`<th scope="row">${tr('Promedio del equipo', 'Team average')}</th>`, columns.map((column) => cell(mean(list.map((member) => column.of(member)[0]).filter((grade) => grade !== null)))).join(''), mean(list.map(totalOf).filter((grade) => grade !== null)))}</tfoot></table></section>
        <p class="dir-note">${tr(`Notas de 0 a 100. Las menores de ${REVIEW_BELOW} salen marcadas: conviene reforzar el tema.`, `Grades from 0 to 100. Those below ${REVIEW_BELOW} are marked: the topic is worth reviewing.`)}</p>`;
}

// ---------- Certificados ----------

export function diplomasView({ members, track }) {
    const rows = studentsOf(members).flatMap((member) => member.courses.filter((row) => row.folio).map((row) => ({ member, row }))).sort((a, b) => (b.row.finishedAt ?? '').localeCompare(a.row.finishedAt ?? ''));
    if (!studentsOf(members).length) return nobody();
    if (!rows.length) return empty(tr('Aquí verás el certificado de cada estudiante que termine un curso asignado.', 'You’ll see a certificate here for each student who finishes an assigned course.'), '#estudiantes', tr('Ver estudiantes', 'See students'));
    return `<section class="campus-box dir-scroll" aria-label="${tr('Certificados del equipo', 'Team certificates')}" tabindex="0"><table class="dir-table"><thead><tr><th scope="col">${tr('Estudiante', 'Student')}</th><th scope="col">${tr('Curso', 'Course')}</th><th scope="col">${tr('Fecha', 'Date')}</th><th scope="col">${tr('Folio', 'Number')}</th></tr></thead><tbody>${rows.map(({ member, row }) => `<tr><th scope="row">${link(member)}</th><td>${titleOf(track.find((course) => course.id === row.course))}</td><td>${row.finishedAt ? day(row.finishedAt, { dateStyle: 'medium' }) : '—'}</td><td><a href="${esc(verifyUrl(row.folio))}" target="_blank" rel="noopener">${esc(row.folio)}</a></td></tr>`).join('')}</tbody></table></section>
        <p class="dir-note">${tr('Cada folio abre la página donde cualquiera puede comprobarlo. Salen los de quienes están hoy en tu equipo.', 'Each number opens the page where anyone can check it. It lists the people who are on your team today.')}</p>`;
}
