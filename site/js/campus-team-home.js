// El inicio del campus del estudiante de una organización: con qué curso seguir, lo que le asignaron, sus tareas y qué reforzar.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { bar, dueText, lessonHrefOf, ownCourses, titleOf } from './campus-training.js';

const box = (id, title, body, more = '') => `<section class="campus-box dir-box" aria-labelledby="${id}"><div class="dir-box-head"><h2 id="${id}" tabindex="-1">${title}</h2>${more}</div>${body}</section>`;

export function teamHome({ name, directors, open, track, courses }, tools, canOpen) {
    const courseOf = (row) => track.find((item) => item.id === row.course);
    // Primero lo que vence antes; sin fecha, al final.
    const pending = courses.filter((row) => row.state !== 'finished').sort((a, b) => (courseOf(a).dueOn ?? '9').localeCompare(courseOf(b).dueOn ?? '9'));
    const next = pending.find((row) => canOpen(row.course));
    const grades = courses.map((row) => row.grade).filter((grade) => grade !== null);
    const done = courses.reduce((sum, row) => sum + row.done, 0);
    const lessons = courses.reduce((sum, row) => sum + row.lessons, 0);
    const works = courses.flatMap((row) => row.works.filter((work) => ['todo', 'returned'].includes(work.status)).map((work) => ({ work, row })));
    const topics = courses.flatMap((row) => row.topics.map((topic) => ({ topic, row })));
    const onlyWork = next && next.done >= next.lessons; // ya vio las clases y le falta una tarea o un examen
    const hero = next ? `<section class="campus-box team-next" aria-labelledby="team-next"><p class="campus-eyebrow">${next.state === 'new' ? tr('Empieza por aquí', 'Start here') : tr('Sigue donde ibas', 'Pick up where you left off')}</p>
            <h2 id="team-next">${titleOf(courseOf(next))}</h2><p>${onlyWork ? tr('Ya viste todas las clases. Te falta una tarea o un examen.', 'You’ve watched every lesson. You still have an assignment or exam to do.') : tr(`Clase ${next.done + 1} de ${next.lessons}`, `Lesson ${next.done + 1} of ${next.lessons}`)} · ${dueText(courseOf(next).dueOn)}</p>${bar(next)}
            <a class="btn btn-primary" href="${onlyWork ? '#tareas' : lessonHrefOf(next)}">${onlyWork ? tr('Ver mis tareas', 'See my assignments') : next.state === 'new' ? tr('Empezar', 'Start') : tr('Continuar', 'Continue')}</a></section>`
        : courses.length && !pending.length ? `<section class="campus-box team-next" aria-labelledby="team-next"><h2 id="team-next">${tr('Terminaste todo lo asignado', 'You finished everything assigned')}</h2><p>${tr('Tus certificados son tuyos, también si sales del equipo.', 'Your certificates are yours, even if you leave the team.')}</p><a class="btn btn-primary" href="#certificados">${tr('Ver mis certificados', 'See my certificates')}</a></section>` : '';
    return `${hero}${!courses.length ? '' : `<dl class="campus-stats is-three">${tools.statCard(tr('Cursos terminados', 'Courses finished'), `${courses.length - pending.length}<small>/${courses.length}</small>`, 'check')}${tools.statCard(tr('Clases vistas', 'Lessons watched'), `${done}<small>/${lessons}</small>`, 'book')}${tools.statCard(tr('Nota promedio', 'Average grade'), grades.length ? `${Math.round(grades.reduce((sum, grade) => sum + grade, 0) / grades.length)}<small>/100</small>` : '—', 'target')}</dl>`}
        ${box('org-courses', tr('Cursos que te asignaron', 'Courses assigned to you'), ownCourses(track, courses, canOpen))}
        ${!works.length && !topics.length ? '' : `<div class="dir-two">${!works.length || !open ? '' : box('team-works', tr('Tareas por entregar', 'Assignments to hand in'), `<ul class="dir-list">${works.slice(0, 5).map(({ work, row }) => `<li><div><strong>${titleOf(work)}</strong><small>${titleOf(courseOf(row))}${work.status === 'returned' ? ` · ${tr('devuelta para corregir', 'returned for changes')}` : ''}</small></div></li>`).join('')}</ul>`, `<a class="dir-more" href="#tareas">${tr('Abrir tareas', 'Open assignments')}</a>`)}
        ${!topics.length ? '' : box('team-topics', tr('Temas por reforzar', 'Topics to review'), `<ul class="dir-list">${topics.map(({ topic, row }) => `<li><div><strong>${titleOf(topic)}</strong><small>${titleOf(courseOf(row))}</small></div></li>`).join('')}</ul>`)}</div>`}
        <p class="dir-note">${directors.length ? `${tr('Dirige tu equipo:', 'Your team is managed by:')} ${directors.map(esc).join(', ')} · ` : ''}<a href="#organizacion">${tr(`Qué puede ver ${esc(name)} de tu cuenta`, `What ${esc(name)} can see of your account`)}</a></p>`;
}
export const teamSub = ({ courses, track }) => {
    const dates = courses.filter((row) => row.state !== 'finished').map((row) => track.find((item) => item.id === row.course).dueOn).filter(Boolean).sort();
    return `${count(courses.length, 'curso asignado', 'cursos asignados', 'assigned course', 'assigned courses')}${dates.length ? ` · ${tr('próxima fecha:', 'next due date:')} ${day(dates[0])}` : ''}`;
};
