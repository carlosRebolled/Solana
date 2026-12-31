// El inicio del campus del estudiante de una organización: con qué clase seguir y a qué ritmo, su ruta, lo que falta para el certificado,
// sus tareas y qué reforzar.
import { tr, esc, ring } from './ui.js';
import { backend, findCourse } from './data.js';
import { photoAttrs } from './photos.js';
import { addDays, count, day, holder } from './campus-kit.js';
import { readEntries } from './campus-planner.js';
import { schoolToday } from './course-sale.js';
import { courseWork, pendingWork, titleOf as workTitle } from './coursework.js';
import { bar, byDue, dueText, lessonHrefOf, nextLesson, ownCourses, titleOf } from './campus-training.js';
import { itemEvents, ownItems } from './campus-team-calendar.js';
import { memberNotices, ownRequests, seasonText } from './campus-team-life.js';
import { lessonsOf } from './campus-lesson-dates.js';
import { box, daysTo, dueBadge, face, more } from './campus-team-kit.js';

/** A qué ritmo se llega a la fecha con las clases que faltan. */
export function pace(left, dueOn) {
    if (!left || !dueOn) return '';
    const days = daysTo(dueOn);
    if (days < 0) return ''; // ya cerró
    if (days === 0 || left === 1) return left === 1 ? tr('Te falta una sola clase.', 'You have just one lesson left.') : tr(`Vence hoy y te faltan ${left} clases.`, `It’s due today and you have ${left} lessons left.`);
    const every = Math.floor(days / left);
    return every >= 2 ? tr(`Con una clase cada ${every} días llegas a tiempo.`, `One lesson every ${every} days gets you there on time.`)
        : every === 1 ? tr('Con una clase al día llegas a tiempo.', 'One lesson a day gets you there on time.')
        : tr(`Con ${Math.ceil(left / days)} clases al día llegas a tiempo.`, `${Math.ceil(left / days)} lessons a day gets you there on time.`);
}

// Lo que pide el certificado: todas las clases y aprobar cada examen. Las demás tareas no lo cambian.
function certificateSteps(row) {
    const own = courseWork(row.course);
    const exams = row.works.filter((work) => work.kind === 'quiz').map((work) => {
        const mine = own.find((item) => item.titleEs === work.titleEs);
        return { done: mine ? mine.state === 'graded' && mine.passed !== false : work.status === 'graded', text: titleOf(work), href: mine ? `#assignment/${encodeURIComponent(mine.id)}` : '#assignments', note: work.grade === null ? tr('examen', 'exam') : `${work.grade} / 100` };
    });
    return [{ done: row.lessons > 0 && row.done >= row.lessons, text: tr('Ver todas las clases', 'Watch every lesson'), note: `${row.done} / ${row.lessons}` }, ...exams];
}
const stepList = (steps) => `<ol class="team-steps">${steps.map((step, index) => `<li data-done="${step.done}"><span class="team-step" aria-hidden="true">${step.done ? '✓' : index + 1}</span><span>${step.href && !step.done ? `<a href="${step.href}">${step.text}</a>` : step.text}${step.done ? `<span class="sr-only"> (${tr('listo', 'done')})</span>` : ''}</span><small>${step.note}</small></li>`).join('')}</ol>`;

function hero(next, course, item) {
    const lesson = nextLesson(next, item);
    const onlyWork = next.done >= next.lessons; // ya vio las clases y le falta un examen
    const name = item.text.lessons[lesson]?.[0];
    const image = findCourse(next.course)?.image;
    // Con un día puesto para esta clase, ese es el que cuenta; si no, el del curso.
    const lessonDue = onlyWork ? null : lessonsOf(next, course, item)[lesson]?.dueOn;
    return `<article class="campus-resume team-resume">${image ? `<img ${photoAttrs(image, '(max-width: 700px) 90vw, 420px')} alt="" width="520" height="300">` : ''}<div class="campus-resume-body">
        <p class="campus-eyebrow">${next.state === 'new' ? tr('Empieza por aquí', 'Start here') : tr('Sigue donde ibas', 'Pick up where you left off')}</p><h2 id="team-next">${titleOf(course)}</h2>
        <p class="campus-resume-lesson">${onlyWork ? tr('Ya viste todas las clases. Te falta aprobar el examen.', 'You’ve watched every lesson. You still need to pass the exam.') : `${tr('Clase', 'Lesson')} ${lesson + 1}${name ? `: ${esc(name)}` : ''}`}</p>
        ${lessonDue ? `<p class="team-due">${tr('Mira esta clase a más tardar el', 'Watch this lesson by')} ${day(lessonDue, { weekday: 'long', day: 'numeric', month: 'long' })} ${dueBadge(lessonDue)}</p>` : `<p class="team-due">${dueText(course.dueOn)[0].toUpperCase()}${dueText(course.dueOn).slice(1)} ${dueBadge(course.dueOn)}</p>`}${bar(next)}${!lessonDue && pace(next.lessons - next.done, course.dueOn) ? `<p class="team-pace">${pace(next.lessons - next.done, course.dueOn)}</p>` : ''}${planLine(next, course)}
        <a class="btn btn-primary" href="${onlyWork ? '#assignments' : lessonHrefOf(next, item)}">${onlyWork ? tr('Ver mis tareas', 'See my assignments') : next.state === 'new' ? tr('Empezar la clase', 'Start the lesson') : tr('Continuar la clase', 'Continue the lesson')}</a></div></article>`;
}

// Los días reservados en su calendario para las clases que faltan. Se ofrece con fecha por delante y más de una clase pendiente.
export const plannedFor = (course) => readEntries().filter((entry) => entry.course === course && entry.kind === 'todo' && entry.date >= schoolToday()).length;
function planLine(next, course) {
    const planned = plannedFor(course.id);
    if (planned) return `<p class="team-plan"><a href="#calendar">${tr(`${planned === 1 ? 'Tienes 1 clase' : `Tienes ${planned} clases`} en tu calendario`, `You have ${count(planned, '', '', 'lesson', 'lessons')} in your calendar`)}</a></p>`;
    return course.dueOn && daysTo(course.dueOn) > 0 && next.lessons - next.done > 0 ? `<p class="team-plan"><button class="campus-link-btn" type="button" data-plan="${esc(course.id)}">${tr('Repartir mis clases en el calendario', 'Spread my lessons over the calendar')}</button></p>` : '';
}

/** Reparte las clases que faltan entre hoy y la fecha de fin, la última un día antes si se puede: [{ title, date, … }]. */
export function lessonPlan(row, course, item) {
    const left = item.text.lessons.map(([title], index) => ({ title, index })).filter(({ index }) => index >= row.done);
    const days = Math.max(1, daysTo(course.dueOn));
    return left.map(({ title, index }, at) => ({ kind: 'todo', course: course.id, date: addDays(schoolToday(), Math.min(days - 1, Math.floor((at * days) / left.length))).toLocaleDateString('en-CA'), title: `${tr('Clase', 'Lesson')} ${index + 1}: ${title}` }));
}

export function teamHome(org, tools, itemOf) {
    const { name, directors, open, track, courses, seasonOn, group, crowd } = org;
    const courseOf = (row) => track.find((item) => item.id === row.course);
    const sorted = [...courses].sort(byDue(track));
    const pending = sorted.filter((row) => row.state !== 'finished');
    const next = pending.find((row) => itemOf(row.course));
    const done = courses.reduce((sum, row) => sum + row.done, 0);
    const lessons = courses.reduce((sum, row) => sum + row.lessons, 0);
    const grades = courses.map((row) => row.grade).filter((grade) => grade !== null);
    const first = backend ? holder().split(' ')[0] : ''; // la cuenta de demostración no tiene nombre de persona
    const allDone = courses.length > 0 && !pending.length;
    const sub = allDone ? tr('Terminaste todo lo que te asignaron. ¡Buen trabajo!', 'You finished everything you were assigned. Great work!') : !courses.length ? tr('Tu organización todavía no te asigna cursos.', 'Your organization hasn’t assigned you any courses yet.')
        : tr(`${pending.length === 1 ? 'Te falta 1 curso' : `Te faltan ${pending.length} cursos`} de ${courses.length}.`, `You have ${pending.length} of ${count(courses.length, '', '', 'course', 'courses')} left.`);
    const head = `<section class="campus-box campus-hello"><div class="campus-hello-row"><div><p class="campus-eyebrow">${esc(name)}${group ? ` · ${esc(group)}` : ''}</p><h1 id="view-title">${first ? tr(`Hola, ${esc(first)}`, `Hi, ${esc(first)}`) : tr('Tu formación', 'Your training')}</h1><p class="campus-sub">${sub}</p>${seasonText(seasonOn) ? `<p class="team-season">${tools.icon('flag')} ${seasonText(seasonOn)}</p>` : ''}</div>${lessons ? ring(Math.round((done / lessons) * 100), 84) : ''}</div>
        ${next ? hero(next, courseOf(next), itemOf(next.course)) : allDone ? `<div class="team-finished"><p>${tr('Tus certificados son tuyos, también si sales del equipo.', 'Your certificates are yours, even if you leave the team.')}</p><a class="btn btn-primary" href="#certificates">${tr('Ver mis certificados', 'See my certificates')}</a></div>` : ''}</section>`;
    const stats = !courses.length ? '' : `<dl class="campus-stats is-three">${tools.statCard(tr('Cursos terminados', 'Courses finished'), `${courses.length - pending.length}<small>/${courses.length}</small>`, 'check')}${tools.statCard(tr('Clases vistas', 'Lessons watched'), `${done}<small>/${lessons}</small>`, 'book')}${tools.statCard(tr('Nota promedio', 'Average grade'), grades.length ? `${Math.round(grades.reduce((sum, grade) => sum + grade, 0) / grades.length)}<small>/100</small>` : '—', 'target')}</dl>`;

    // Las tareas salen de su propia lista, con enlace y fecha; mientras carga, de lo que ya se sabe del curso.
    const mine = pendingWork().filter((item) => courses.some((row) => row.course === item.course)).sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'));
    const works = mine.length ? mine.map((item) => ({ title: `<a href="#assignment/${encodeURIComponent(item.id)}">${esc(workTitle(item))}</a>`, course: item.course, badge: dueBadge(item.dueOn) }))
        : courses.flatMap((row) => row.works.filter((work) => ['todo', 'returned'].includes(work.status)).map((work) => ({ title: `<strong>${titleOf(work)}</strong>`, course: row.course, badge: work.status === 'returned' ? `<span class="due-badge" data-tone="soon">${tr('Devuelta', 'Returned')}</span>` : '' })));
    const todo = !open || !works.length ? '' : box('team-works', tr('Por entregar', 'To hand in'), `<ul class="dir-list">${works.slice(0, 5).map((work) => `<li><div>${work.title}<small>${titleOf(track.find((course) => course.id === work.course))}</small></div>${work.badge}</li>`).join('')}</ul>`, { more: more('#assignments', works.length > 5 ? tr(`Ver las ${works.length}`, `See all ${works.length}`) : tr('Abrir tareas', 'Open assignments')) });
    const topics = courses.flatMap((row) => row.topics.map((topic) => {
        // Un tema lleva el nombre de su clase: si se reconoce, se abre.
        const at = itemOf(row.course)?.text.lessons.findIndex(([title]) => title === tr(topic.titleEs, topic.titleEn || topic.titleEs)) ?? -1;
        return `<li><div>${at >= 0 ? `<a href="#course/${encodeURIComponent(row.course)}/${at + 1}">${titleOf(topic)}</a>` : `<strong>${titleOf(topic)}</strong>`}<small>${titleOf(courseOf(row))}</small></div></li>`;
    }));
    const review = topics.length ? box('team-topics', tr('Vale la pena repasar', 'Worth reviewing'), `<ul class="dir-list">${topics.join('')}</ul>`) : '';
    const certificate = next ? box('team-certificate', tr('Lo que falta para tu certificado', 'What’s left for your certificate'), stepList(certificateSteps(next)), { hint: titleOf(courseOf(next)) }) : '';
    const team = box('team-people', tr('Tu equipo', 'Your team'), `${directors.length ? `<ul class="dir-list">${directors.map((person) => `<li>${face(person)}<div><strong>${esc(person)}</strong><small>${tr('Dirige tu equipo', 'Manages your team')}</small></div></li>`).join('')}</ul>` : ''}<p class="dir-note"><a href="#organization">${tr(`Qué puede ver ${esc(name)} de tu cuenta`, `What ${esc(name)} can see of your account`)}</a></p><button class="btn btn-outline btn-small team-record" type="button" data-help>${tools.icon('chat')} ${tr('Pedir ayuda', 'Ask for help')}</button>${courses.length ? `<button class="btn btn-outline btn-small team-record" type="button" data-record>${tools.icon('download')} ${tr('Descargar mi registro de formación', 'Download my training record')}</button>` : ''}`);
    return `${head}${memberNotices(org)}${ownRequests(org)}${stats}<div class="dir-split"><div>${box('org-courses', tr('Tu ruta', 'Your path'), ownCourses(track, courses, itemOf, crowd), { hint: tr('Los cursos que te asignaron, en el orden en que vencen.', 'The courses assigned to you, in the order they’re due.') })}${todo}</div><div>${ownItems(org)}${certificate}${review}${team}</div></div>`;
}

/** Las fechas límite de los cursos asignados, para el calendario del campus. */
export const teamDates = ({ name, track, courses, tasks }) => itemEvents({ name, tasks }).concat(courses.flatMap((row) => {
    const course = track.find((item) => item.id === row.course);
    const opens = course.opensOn >= schoolToday() ? [{ id: `abre-${course.id}`, date: course.opensOn, at: null, end: null, kind: 'lesson', title: `${tr('Abre', 'Opens')}: ${tr(course.titleEs, course.titleEn || course.titleEs)}`, text: name, href: '#courses', done: false, late: false }] : [];
    return course.dueOn ? [...opens, { id: `equipo-${course.id}`, date: course.dueOn, at: null, end: null, kind: 'due', title: tr(course.titleEs, course.titleEn || course.titleEs), text: `${tr('Fecha de fin de', 'End date set by')} ${name}`, href: `#course/${encodeURIComponent(course.id)}`, done: row.state === 'finished', late: row.late }] : opens;
}));
