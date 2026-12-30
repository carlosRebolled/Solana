// Vistas de «Entregas»: la cola de lo que espera calificación y la ficha de una entrega, con el trabajo a un lado y la nota al otro.
import { esc, day, fileSize, pill, plural, when } from '../core/format.js';
import { avatar, downloadMenu, empty, head, noMatches, pager, person } from '../core/html.js';
import { exportNote, filterBar, filterSelect, filterSummary, hasFilters, listUrl, searchLabel } from '../core/filters.js';
import { icon } from '../core/icons.js';
import { inLang, named, tr } from '../core/language.js';
import { KINDS, LIMITS, countWords, gradeAnswers, gradeRubric, isAnswered, isAutomatic } from '../../js/coursework-rules.js';
import { editorLink, kindName } from './coursework.js';

// ---------- Cola ----------

// Los filtros con el nombre que llevan en la dirección. Sin estado, lo que espera calificación.
export const QUEUE_FILTERS = ['estado', 'curso', 'tipo', 'tarea', 'q'];
const STATES = { '': ['pending', tr('Por revisar', 'To review')], devueltas: ['returned', tr('Devueltas', 'Returned')], calificadas: ['graded', tr('Calificadas', 'Graded')], todas: ['all', tr('Todas', 'All')] };
export const queueQuery = (filters) => ({ status: (STATES[filters.estado] ?? STATES[''])[0], course: filters.curso, kind: filters.tipo, assignment: filters.tarea, q: filters.q });
export const reviewLink = (id, filters = {}) => listUrl(`entregas/${encodeURIComponent(id)}`, filters);

// Cómo está una entrega: la nota, o qué falta.
export function statePill({ status, kind, grade }) {
    if (status === 'submitted') return pill(tr('Por revisar', 'To review'), 'warn');
    if (status === 'returned') return pill(tr('Devuelta', 'Returned'), 'info');
    return kind === 'questionnaire' ? pill(tr('Leída', 'Read'), 'ok') : pill(`${tr('Nota', 'Grade')}: ${grade}`, 'ok');
}
const latePill = (late) => (late ? pill(tr('Fuera de fecha', 'Late'), 'warn') : '');
// «hoy», «ayer», «hace 4 días»: en una cola importa cuánto lleva esperando.
export function waited(iso, now = Date.now()) {
    const days = Math.floor((now - Date.parse(iso)) / 864e5);
    return days < 1 ? tr('espera desde hoy', 'waiting since today') : tr(`espera hace ${plural(days, 'día', 'días')}`, `waiting ${plural(days, 'day', 'days')}`);
}

function queueRow(row, filters) {
    const link = reviewLink(row.id, filters);
    const pending = row.status === 'submitted';
    return `<tr data-id="${esc(row.id)}"><td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: row.name, email: row.email ?? '', href: link })}</td>
        <td class="is-wide" data-label="${tr('Tarea', 'Assignment')}"><span class="review-task"><span class="work-kind is-${row.kind}">${icon(row.kind)}</span><span><strong>${esc(inLang(row))}</strong><br><span class="adm-muted adm-small">${esc(named(row, 'course_title'))}${row.attempt > 1 ? ` · ${row.kind === 'quiz' ? tr('intento', 'attempt') : tr('versión', 'version')} ${row.attempt}` : ''}${row.files ? ` · ${plural(row.files, ...tr(['archivo', 'archivos'], ['file', 'files']))}` : ''}</span></span></span></td>
        <td data-label="${tr('Entregada', 'Submitted')}"><span class="nowrap">${when(row.submitted_at)}</span>${pending ? `<br><span class="adm-muted adm-small">${waited(row.submitted_at)}</span>` : row.graded_by_name ? `<br><span class="adm-muted adm-small">${tr('revisó', 'reviewed by')} ${esc(row.graded_by_name)}</span>` : ''}</td>
        <td class="is-state" data-label="${tr('Estado', 'Status')}"><span class="review-pills">${statePill(row)}${latePill(row.late)}</span></td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><a class="adm-btn sm${pending ? '' : ' ghost'}" href="${esc(link)}" aria-label="${pending ? tr('Revisar', 'Review') : tr('Abrir', 'Open')}: ${esc(row.name)}, ${esc(inLang(row))}">${pending ? tr('Revisar', 'Review') : tr('Abrir', 'Open')}</a></div></td></tr>`;
}

// `courses`: para el filtro. `assignment`: la tarea del filtro «tarea», si hay. `example`: datos de la demostración.
export function queuePage({ data, filters: given = {}, courses = [], assignment = null, exportUrl = '' }) {
    const filters = { ...Object.fromEntries(QUEUE_FILTERS.map((name) => [name, ''])), ...given };
    if (!(filters.estado in STATES)) filters.estado = '';
    const { totals } = data;
    const narrowed = hasFilters({ ...filters, estado: '' });
    const course = (id) => inLang(courses.find((item) => item.id === id)) || id;
    const none = filters.estado === '' && !narrowed
        ? empty(totals.all ? tr('No queda nada por revisar. Lo que entreguen aparecerá aquí, lo más antiguo primero.', 'Nothing left to review. New submissions will show up here, oldest first.') : tr('Todavía no hay entregas. Agrega tareas a un curso y lo que entreguen los estudiantes aparecerá aquí.', 'There are no submissions yet. Add assignments to a course and what students hand in will show up here.'), 5, { name: 'entregas', action: totals.all ? `<a class="adm-btn ghost sm" href="${listUrl('entregas', { estado: 'todas' })}">${tr('Ver todas las entregas', 'View all submissions')}</a>` : `<a class="adm-btn ghost sm" href="#/courses">${tr('Ir a los cursos', 'Go to the courses')}</a>` })
        : narrowed ? noMatches(5, listUrl('entregas', { estado: filters.estado })) : empty(tr('No hay entregas en este estado.', 'There are no submissions with this status.'), 5, { name: 'entregas' });
    return `${head(tr('Entregas', 'Submissions'), tr('Lo que entregan los estudiantes en las tareas de sus cursos. Los quizzes sin preguntas abiertas se califican solos.', 'What students hand in for their course assignments. Quizzes without open questions grade themselves.'), data.total ? downloadMenu([{ kind: 'submissions', name: tr('Entregas', 'Submissions'), file: tr('entregas', 'submissions'), url: exportUrl, query: queueQuery(filters) }], exportNote({ ...filters, estado: filters.estado || 'pendientes' }, data.total)) : '')}
        ${filterBar({ label: tr('Buscar entregas', 'Search submissions'), hint: tr('Persona, tarea o número', 'Person, assignment or number'), q: filters.q, hidden: { estado: filters.estado, tarea: filters.tarea },
        chips: Object.entries(STATES).map(([key, [status, text]]) => ({ href: listUrl('entregas', { ...filters, estado: key }), text, count: totals[status], on: filters.estado === key })),
        selects: `${filterSelect('curso', tr('Curso', 'Course'), [['', tr('Todos', 'All')], ...courses.map((item) => [item.id, inLang(item)])], filters.curso)}${filterSelect('tipo', tr('Tipo', 'Type'), [['', tr('Todos', 'All')], ...KINDS.map((kind) => [kind, kindName(kind)])], filters.tipo)}` })}
        ${filterSummary({ section: 'entregas', filters, ...data, one: tr('entrega', 'submission'), many: tr('entregas', 'submissions'), labels: { tarea: () => `${tr('Tarea', 'Assignment')}: ${inLang(assignment) || '…'}`, curso: (value) => `${tr('Curso', 'Course')}: ${course(value)}`, tipo: (value) => (KINDS.includes(value) ? kindName(value) : ''), q: searchLabel } }).replace(/(<a class="adm-link adm-small" href=")[^"]*/, `$1${esc(listUrl('entregas', { estado: filters.estado }))}`)}
        <div class="adm-table-wrap"><table class="adm-table stack is-queue"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Tarea', 'Assignment')}</th><th>${tr('Entregada', 'Submitted')}</th><th>${tr('Estado', 'Status')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${data.submissions.length ? data.submissions.map((row) => queueRow(row, filters)).join('') : none}</tbody></table></div>${pager(data, listUrl('entregas', filters))}`;
}

// ---------- Una entrega ----------

const MARK = { right: '<path d="m5 12.5 4.5 4.5L19 7"/>', wrong: '<path d="m7 7 10 10M17 7 7 17"/>' };
const mark = (kind) => `<svg class="adm-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MARK[kind]}</svg>`;
const score = (value) => String(Math.round(value * 100) / 100);
const outOf = (points, max) => tr(`${score(points)} de ${score(max)}`, `${score(points)} of ${score(max)}`);

function answerBody(question, answer, quiz) {
    const none = `<p class="adm-muted">${tr('Sin responder', 'Not answered')}</p>`;
    if (question.type === 'single' || question.type === 'multiple') {
        const chosen = [answer].flat();
        // Un quiz muestra todas las opciones: hay que ver qué confundió. En un cuestionario basta la elegida, entre las demás.
        return `<ul class="review-options">${question.options.map((option) => { const on = chosen.includes(option.id); const state = !quiz ? (on ? 'chosen' : '') : option.correct ? 'right' : on ? 'wrong' : ''; return `<li class="${on ? 'is-chosen ' : ''}${state ? `is-${state}` : ''}">${quiz && state ? mark(state) : '<i aria-hidden="true"></i>'}<span>${esc(inLang(option, 'text'))}</span>${on ? `<small>${tr('su respuesta', 'their answer')}</small>` : quiz && option.correct ? `<small>${tr('correcta', 'correct')}</small>` : ''}</li>`; }).join('')}</ul>${answer === undefined ? none : ''}`;
    }
    if (answer === undefined) return `${none}${quiz && question.type === 'boolean' ? `<p class="adm-small">${tr('Correcta', 'Correct')}: ${question.answer ? tr('verdadero', 'true') : tr('falso', 'false')}</p>` : ''}`;
    if (question.type === 'boolean') { const word = (value) => (value ? tr('Verdadero', 'True') : tr('Falso', 'False')); return `<p class="review-short">${word(answer)}</p>${quiz && answer !== question.answer ? `<p class="adm-small">${tr('Correcta', 'Correct')}: ${word(question.answer).toLowerCase()}</p>` : ''}`; }
    if (question.type === 'scale') return `<p class="review-scale"><span>${esc(inLang(question, 'low'))}</span>${[1, 2, 3, 4, 5].map((value) => `<i class="${value === answer ? 'is-on' : ''}"${value === answer ? '' : ' aria-hidden="true"'}>${value}</i>`).join('')}<span>${esc(inLang(question, 'high'))}</span></p>`;
    if (question.type === 'short') return `<p class="review-short">${esc(answer)}</p>${quiz ? `<p class="adm-small adm-muted">${tr('Se aceptan', 'Accepted')}: ${esc(question.accepted.join(', '))}</p>` : ''}`;
    return `<div class="review-text">${esc(answer)}</div>`;
}

function answersPart({ submission }) {
    const quiz = submission.kind === 'quiz';
    return `<ol class="review-answers">${submission.questions.map((question, index) => {
        const result = submission.results?.[question.id];
        const open = quiz && !isAutomatic(question);
        const tone = !result || open ? '' : result.correct ? ' is-right' : ' is-wrong';
        const points = !quiz ? '' : `<span class="review-points" data-points-of="${esc(question.id)}">${open && result?.points === null ? tr('por calificar', 'to grade') : outOf(result?.points ?? 0, question.points)}</span>`;
        return `<li id="answer-${index + 1}" class="review-answer${tone}"><header><b>${index + 1}</b><h3>${esc(inLang(question, 'text'))}</h3>${points}</header>${answerBody(question, isAnswered(submission.answers, question) ? submission.answers[question.id] : undefined, quiz)}</li>`;
    }).join('')}</ol>`;
}

const isPhoto = (file) => /^image\//.test(file.type);
function filesPart(files, demo) {
    if (!files.length) return '';
    const photos = files.filter(isPhoto);
    return `<section class="adm-card review-files"><h2>${tr('Archivos', 'Files')} <span class="adm-count-soft">${files.length}</span></h2>
        ${photos.length ? `<div class="review-photos">${photos.map((file) => `<button type="button" data-photo="${esc(file.id)}" aria-label="${tr('Ver en grande', 'View larger')}: ${esc(file.name)}"><span class="adm-muted adm-small">${esc(file.name)}</span></button>`).join('')}</div>` : ''}
        <ul class="adm-files">${files.map((file) => `<li data-file="${esc(file.id)}"><span class="adm-file-name">${esc(file.name)}</span><span class="adm-muted adm-small">${fileSize(file.size)}</span><button class="adm-btn ghost sm" type="button" data-download aria-label="${tr('Descargar', 'Download')}: ${esc(file.name)}">${icon('descargar')}${tr('Descargar', 'Download')}</button></li>`).join('')}</ul>
        ${demo ? `<p class="adm-muted adm-small">${tr('Demostración: los archivos solo existen en el navegador donde se subieron.', 'Demo: files only exist in the browser where they were uploaded.')}</p>` : ''}</section>`;
}

// La nota que quedaría con los puntos escritos hasta ahora: { points, max, grade, pending }.
export const gradeSoFar = (submission, marks) => gradeAnswers(submission.questions, submission.answers, marks);
export const quizTotal = (result) => (result.grade === null ? tr(`${outOf(result.points, result.max)} puntos. ${result.pending.length === 1 ? 'Falta 1 respuesta' : `Faltan ${result.pending.length} respuestas`} por calificar.`, `${outOf(result.points, result.max)} points. ${plural(result.pending.length, 'answer', 'answers')} left to grade.`) : `${tr('Nota', 'Grade')}: ${result.grade} · ${tr(`${outOf(result.points, result.max)} puntos`, `${outOf(result.points, result.max)} points`)}`);

// Rúbrica: los puntos ya puestos ({ criterio: puntos }) y la nota que va saliendo.
export const rubricGiven = (submission) => Object.fromEntries((submission.marks?.rubric ?? []).map((row) => [row.id, row.got]));
export const rubricLine = (result) => (result.grade === null ? tr(`${outOf(result.points, result.max)} puntos. Falta${result.pending.length === 1 ? ' 1 criterio' : `n ${result.pending.length} criterios`}.`, `${outOf(result.points, result.max)} points. ${plural(result.pending.length, 'criterion', 'criteria')} left.`) : `${tr('Nota', 'Grade')}: ${result.grade} · ${tr(`${outOf(result.points, result.max)} puntos`, `${outOf(result.points, result.max)} points`)}`);

function gradeFields(detail) {
    const { submission, assignment } = detail;
    const pass = assignment.pass_grade ? `<small>${tr('Nota mínima', 'Passing grade')}: ${assignment.pass_grade}</small>` : '';
    if (submission.kind === 'questionnaire') return `<p class="adm-small">${tr('Un cuestionario no lleva nota. Puedes dejar un comentario y marcarlo como leído.', 'Questionnaires aren’t graded. You can leave a comment and mark it as read.')}</p>`;
    if (submission.kind === 'quiz') {
        const open = submission.questions.map((question, index) => ({ question, number: index + 1 })).filter(({ question }) => !isAutomatic(question) && question.points && isAnswered(submission.answers, question));
        return `${open.map(({ question, number }) => { const value = submission.marks?.[question.id] ?? ''; const { points } = question; return `<div class="review-mark"><label class="adm-field"><span>${tr('Pregunta', 'Question')} ${number}, ${tr(`de 0 a ${score(points)}`, `0 to ${score(points)}`)}</span><input type="number" name="mark_${esc(question.id)}" data-mark="${esc(question.id)}" min="0" max="${points}" step="0.25" inputmode="decimal" value="${esc(value)}"></label><span class="review-quick" role="group" aria-label="${tr('Puntos rápidos', 'Quick points')}">${[0, points / 2, points].map((quick) => `<button type="button" data-quick="${quick}">${score(quick)}</button>`).join('')}</span><button class="adm-link adm-small" type="button" data-answer="${number}">${tr('Ver la respuesta', 'See the answer')}</button></div>`; }).join('')}
            <p class="review-total" role="status" data-total>${quizTotal(gradeSoFar(submission, submission.marks))}</p>${pass}`;
    }
    if (assignment.rubric?.length) {
        const given = rubricGiven(submission);
        return `${assignment.rubric.map((item) => `<div class="review-mark is-criterion"><label class="adm-field"><span>${esc(inLang(item, 'text'))} <small>${tr(`de 0 a ${score(item.points)}`, `0 to ${score(item.points)}`)}</small></span><input type="number" name="mark_${esc(item.id)}" data-mark="${esc(item.id)}" min="0" max="${item.points}" step="0.5" inputmode="decimal" value="${esc(given[item.id] ?? '')}"></label><span class="review-quick" role="group" aria-label="${tr('Puntos rápidos', 'Quick points')}">${[0, item.points / 2, item.points].map((quick) => `<button type="button" data-quick="${quick}">${score(quick)}</button>`).join('')}</span></div>`).join('')}
            <p class="review-total" role="status" data-total>${rubricLine(gradeRubric(assignment.rubric, given))}</p>${pass}`;
    }
    return `<div class="review-grade"><label class="adm-field"><span>${tr('Nota, de 0 a 100', 'Grade, 0 to 100')}</span><input type="number" name="points" min="0" max="100" step="1" inputmode="numeric" value="${esc(submission.grade ?? '')}"></label><span class="review-quick" role="group" aria-label="${tr('Notas rápidas', 'Quick grades')}">${[100, 90, 80, 70, 60].map((quick) => `<button type="button" data-quick="${quick}">${quick}</button>`).join('')}</span></div>${pass}`;
}

// La persona y en qué idioma usa Solara: el comentario va en el suyo.
const languageNote = (submission) => { const first = esc(submission.name.trim().split(/\s+/)[0]); return submission.language === 'es' ? tr(`${first} usa Solara en español.`, `${first} uses Solara in Spanish: write the comment in Spanish.`) : tr(`${first} usa Solara en inglés: escribe el comentario en inglés.`, `${first} uses Solara in English.`); };

function gradePart(detail) {
    const { submission, history, next } = detail;
    if (!detail.can_review) return `<h2>${tr('Hay una versión más nueva', 'There’s a newer version')}</h2><p>${tr('La persona la volvió a entregar: revisa esa. Esta queda como historial.', 'The person handed it in again: review that one. This one stays as history.')}</p>${history[0] ? `<a class="adm-btn" href="${esc(reviewLink(history[0].id))}">${tr('Abrir la nueva', 'Open the new one')}</a>` : ''}${submission.feedback ? `<p class="adm-label review-old">${tr('Comentario que se dejó', 'Comment left on it')}</p><p class="review-comment">${esc(submission.feedback)}</p>` : ''}`;
    const read = submission.kind === 'questionnaire';
    // Sin nada que calificar (un quiz de respuestas automáticas), lo que se guarda es el comentario.
    const settled = submission.status === 'graded' && (read || (submission.kind === 'quiz' && submission.questions.every(isAutomatic)));
    const save = settled ? tr('Guardar comentario', 'Save comment') : read ? tr('Guardar como leído', 'Save as read') : tr('Guardar nota', 'Save grade');
    return `<h2>${read ? tr('Tu respuesta', 'Your reply') : tr('Calificación', 'Grading')}</h2>
        ${submission.status !== 'submitted' && submission.graded_at ? `<p class="adm-muted adm-small">${submission.graded_by_name ? tr(`La revisó ${esc(submission.graded_by_name)}`, `Reviewed by ${esc(submission.graded_by_name)}`) : tr('Se calificó sola', 'Graded automatically')} · ${when(submission.graded_at)}</p>` : ''}
        <form id="review-form" novalidate>${gradeFields(detail)}
            <label class="adm-field"><span>${tr('Comentario para la persona', 'Comment for the person')}</span><textarea name="feedback" rows="7" maxlength="${LIMITS.feedback}" lang="${esc(submission.language ?? 'en')}">${esc(submission.feedback)}</textarea><small>${languageNote(submission)}</small></label>
            <p class="adm-error" role="alert"></p>
            <div class="review-buttons"><button class="adm-btn" type="submit">${save}</button>${next ? `<button class="adm-btn ghost" type="button" data-save-next>${tr('Guardar y seguir', 'Save and next')}${icon('relevo').replace('M4 12h13M12.5 7l5 5-5 5M20.5 5v14', 'M4 12h15M13 6l6 6-6 6')}</button>` : ''}${detail.can_return ? `<button class="adm-btn ghost" type="button" data-return>${icon('devuelto')}${tr('Devolver para corregir', 'Return for changes')}</button>` : ''}</div></form>`;
}

const historyPart = (history, submission, filters) => (history.length ? `<section class="adm-card"><h2>${submission.kind === 'quiz' ? tr('Otros intentos', 'Other attempts') : tr('Otras versiones', 'Other versions')}</h2><ol class="review-history">${history.map((item) => `<li><a href="${esc(reviewLink(item.id, filters))}">${submission.kind === 'quiz' ? tr('Intento', 'Attempt') : tr('Versión', 'Version')} ${item.attempt}</a> ${statePill({ ...item, kind: submission.kind })}<span class="adm-muted adm-small">${when(item.submitted_at)}</span>${item.feedback ? `<p>${esc(item.feedback)}</p>` : ''}</li>`).join('')}</ol></section>` : '');

// `filters`: los de la lista de donde se abrió; `back`: su dirección.
export function reviewPage(detail, { filters = {}, back = '#/submissions', demo = false }) {
    const { submission, assignment, history, previous, next } = detail;
    const work = submission.kind === 'written' || submission.kind === 'field';
    const steps = inLang(assignment, 'instructions');
    const move = (id, name, text, key) => (id ? `<a class="adm-btn ghost sm" href="${esc(reviewLink(id, filters))}" data-go-${name} aria-keyshortcuts="${key}">${text}</a>` : `<span class="adm-btn ghost sm is-off" aria-hidden="true">${text}</span>`);
    const facts = [`${tr('Entregada', 'Submitted')} ${when(submission.submitted_at)}`, `${submission.kind === 'quiz' ? tr('intento', 'attempt') : tr('versión', 'version')} ${submission.attempt}`, submission.number].map(esc).join(' · ');
    const words = countWords(submission.text);
    return `${head(submission.name, `${submission.user_id ? `<a href="#/people/${encodeURIComponent(submission.user_id)}">${esc(submission.email)}</a> · ` : ''}${facts}`, `<nav class="review-nav" aria-label="${tr('Otras entregas', 'Other submissions')}">${move(previous, 'previous', `← ${tr('Anterior', 'Previous')}`, 'P')}${move(next, 'next', `${tr('Siguiente', 'Next')} →`, 'N')}</nav>`, `<a href="${esc(back)}">← ${tr('Entregas', 'Submissions')}</a>`, avatar(submission.name, 'is-big'))}
        <div class="review"><div class="review-work">
            <section class="adm-card review-top"><span class="work-kind is-${submission.kind}">${icon(submission.kind)}</span><div><h2>${esc(inLang(submission))}</h2><p class="adm-muted adm-small">${kindName(submission.kind)} · <a href="#/courses/${encodeURIComponent(submission.course_id)}">${esc(named(submission, 'course_title'))}</a>${assignment.lesson ? ` · ${tr(`después de la clase ${assignment.lesson}`, `after lesson ${assignment.lesson}`)}` : ''} · <a href="${esc(editorLink(submission.course_id, assignment.id))}">${tr('Ver la tarea', 'View the assignment')}</a></p></div><span class="review-pills">${statePill(submission)}${latePill(submission.late)}</span>
                ${steps ? `<details><summary>${tr('Indicaciones que recibió', 'Instructions they were given')}</summary><div class="review-text">${esc(steps)}</div></details>` : ''}</section>
            ${work ? `${submission.text ? `<section class="adm-card"><div class="adm-row-between"><h2>${tr('Su trabajo', 'Their work')}</h2><span class="adm-muted adm-small">${plural(words, ...tr(['palabra', 'palabras'], ['word', 'words']))}</span></div><div class="review-text">${esc(submission.text)}</div></section>` : ''}` : answersPart(detail)}
            ${filesPart(submission.files, demo)}</div>
        <aside class="review-side"><section class="adm-card" id="review-grading">${gradePart(detail)}</section>${historyPart(history, submission, filters)}
            <p class="adm-muted adm-small review-keys">${tr('<kbd>N</kbd> siguiente, <kbd>P</kbd> anterior, <kbd>Ctrl</kbd> <kbd>Enter</kbd> guarda y sigue.', '<kbd>N</kbd> next, <kbd>P</kbd> previous, <kbd>Ctrl</kbd> <kbd>Enter</kbd> saves and moves on.')}</p></aside></div>`;
}

export const photoBox = (file, url) => `<div class="adm-dialog-body review-photo"><h2>${esc(file.name)}</h2><img src="${esc(url)}" alt="${tr('Foto entregada', 'Photo handed in')}: ${esc(file.name)}"><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`;

// El renglón del resumen: cuántas esperan y desde cuándo.
export const waitingLine = ({ pending, oldest }) => `<strong>${tr(`${plural(pending, 'entrega espera', 'entregas esperan')} revisión`, `${plural(pending, 'submission is', 'submissions are')} waiting for review`)}</strong>${oldest ? `<span class="adm-muted adm-small">${pending === 1 ? tr('Desde el', 'Since') : tr('La más antigua, desde el', 'The oldest, since')} ${day(oldest)}</span>` : ''}`;
