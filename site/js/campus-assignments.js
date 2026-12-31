// Tareas del curso en el campus: la sección #assignments, la página #assignment/<id> y las piezas que van en otras partes (el número del menú,
// «Tus pendientes» del inicio, los apartados de «Mis cursos», el temario del aula y el buscador). Los datos y lo que se guarda están
// en coursework.js; el quiz, en campus-quiz.js; la hoja y los archivos, en campus-written.js.
import { campusRead } from './addresses.js';
import { $, tr, lang, esc, onLanguage } from './ui.js';
import { calm } from './motion.js';
import { working } from './feel.js';
import { backend, findCourse } from './data.js';
import { photoAttrs } from './photos.js';
import { ask } from './ask.js';
import { plateState } from './campus-plate.js';
import { hasPassport, inTeam } from './campus-space.js';
import { extraDates } from './campus-dates.js';
import { day, signInHref } from './campus-kit.js';
import { work, onWork, startCoursework, loadWork, pendingWork, workHere, courseWork, courseSections, titleOf, courseTitle, openTask, taskOf, closeTask, retrySave, submitTask } from './coursework.js';
import { KINDS, hasQuestions, problemText, isAnswered } from './coursework-rules.js';
import { chip, clockTime, dotted, dueClock, dueText, glyph, kindName, kindPlural, patch, points, prose, shortDate } from './campus-work-kit.js';
import { attemptLine, editable, quizClick, quizInput, quizKeys, quizScreen, quizStart, quizSync, quizView, shownOf } from './campus-quiz.js';
import { confirmWork, rubricTable, setupDrop, showPhotos, writtenChange, writtenClick, writtenInput, writtenScreen, writtenStart, writtenSync, writtenView } from './campus-written.js';

let tools = null;
const taskHref = (item) => `#assignment/${encodeURIComponent(item.id)}`;
const lessonText = (item) => (item.lesson ? `${tr('Clase', 'Lesson')} ${item.lesson}` : '');

// ---------- Cómo va cada una ----------

const groupOf = (item) => (item.state === 'submitted' ? 'review' : item.state === 'returned' ? 'returned' : item.state === 'graded' ? 'graded' : item.canWork || work.staff ? 'todo' : 'closed');
const GROUPS = {
    todo: () => tr('Por hacer', 'To do'), returned: () => tr('Devueltas para corregir', 'Returned for changes'), review: () => tr('En revisión', 'In review'), graded: () => tr('Calificadas', 'Graded'), closed: () => tr('Cerradas', 'Closed')
};
// El estado en palabras y su color.
function stateOf(item) {
    if (item.state === 'graded') return item.grade === null ? [tr('Leído por el equipo', 'Read by the team'), 'done'] : item.passed === false ? [tr('Por debajo del mínimo', 'Below the minimum'), 'soon'] : [item.passed ? tr('Aprobado', 'Passed') : tr('Calificada', 'Graded'), 'done'];
    if (item.state === 'submitted') return [tr('En revisión', 'In review'), 'wait'];
    if (item.state === 'returned') return [tr('Devuelta', 'Returned'), 'soon'];
    if (groupOf(item) === 'closed') return [tr('Cerrada', 'Closed'), ''];
    if (item.late) return [tr('Fuera de fecha', 'Late'), 'late'];
    return item.state === 'draft' ? [tr('Empezada', 'Started'), 'wait'] : [tr('Sin empezar', 'Not started'), ''];
}
const worth = (item) => (item.points === null ? tr('Sin nota', 'Not graded') : points(item.points));

// ---------- #assignments ----------

const filter = { course: '', kind: '' };
let applied = '';
function readFilter([course, kind] = []) {
    if (location.hash === applied) return;
    applied = location.hash;
    Object.assign(filter, { course: work.list.some((item) => item.course === course) ? course : '', kind: KINDS.includes(kind) ? kind : '' });
    if (course && course !== 'todos' && work.phase !== 'ready') applied = ''; // se vuelve a leer cuando llegue la lista
}
const inFilter = (item) => (!filter.course || item.course === filter.course) && (!filter.kind || item.kind === filter.kind);

function row(item) {
    const group = groupOf(item);
    const due = dueText(item);
    const when = group === 'todo' || group === 'closed' || group === 'returned' ? `<span class="work-due" data-tone="${group === 'returned' && due.tone === 'late' ? 'plain' : due.tone}">${due.text}</span>`
        : `<span class="work-due">${group === 'graded' && item.gradedAt ? tr(`Revisada el ${shortDate(item.gradedAt)}`, `Reviewed ${shortDate(item.gradedAt)}`) : tr(`Entregada el ${shortDate(item.submittedAt)}`, `Submitted ${shortDate(item.submittedAt)}`)}</span>`;
    const again = item.kind === 'quiz' && item.state === 'graded' && item.canWork ? (item.left === null ? tr('Puedes repetirlo', 'You can take it again') : item.left === 1 ? tr('Te queda 1 intento', '1 attempt left') : tr(`Te quedan ${item.left} intentos`, `${item.left} attempts left`)) : worth(item);
    return `<li><a class="work-row" href="${taskHref(item)}" data-key="${esc(item.id)}" data-group="${group}">
        <span class="work-kind">${glyph(item.kind)}</span>
        <span class="work-about"><strong>${esc(titleOf(item))}</strong><small>${dotted([kindName(item.kind), courseTitle(item.course), lessonText(item)].map(esc))}</small></span>
        <span class="work-when">${when}<small>${again}</small></span>
        <span class="work-state">${item.grade !== null ? `<span class="work-grade">${item.grade}<small>/100</small></span>` : ''}${chip(...stateOf(item))}</span></a></li>`;
}
// La primera por hacer, con su foto y un botón: lo que conviene abrir ahora.
function featured(item) {
    const due = dueText(item);
    const facts = dotted([item.questions ? (item.questions === 1 ? tr('1 pregunta', '1 question') : tr(`${item.questions} preguntas`, `${item.questions} questions`)) : '', worth(item), item.kind === 'quiz' ? (item.left === null ? tr('intentos sin límite', 'unlimited attempts') : item.left === 1 ? tr('te queda 1 intento', '1 attempt left') : tr(`te quedan ${item.left} intentos`, `${item.left} attempts left`)) : '']);
    const started = item.hasDraft;
    const verb = started ? tr('Seguir', 'Continue') : item.kind === 'quiz' ? tr('Empezar el quiz', 'Start the quiz') : item.kind === 'questionnaire' ? tr('Responder', 'Answer it') : tr('Empezar', 'Start');
    return `<li class="work-first"><img ${photoAttrs(findCourse(item.course)?.image ?? '', '(max-width: 700px) 90vw, 300px')} alt="" width="400" height="260">
        <div><p class="work-due" data-tone="${due.tone}">${due.text}</p><h3><a href="${taskHref(item)}" data-key="${esc(item.id)}">${esc(titleOf(item))}</a></h3>
            <p class="work-first-meta">${dotted([kindName(item.kind), courseTitle(item.course), lessonText(item)].map(esc))}<br>${facts}</p>
            <a class="btn btn-primary" href="${taskHref(item)}" tabindex="-1" aria-hidden="true">${verb} ${glyph('next')}</a></div></li>`;
}
function listBody() {
    if (work.phase === 'failed') return `<div class="campus-box campus-problem" role="alert"><h2>${tr('No pudimos cargar tus tareas.', 'We couldn’t load your assignments.')}</h2><p class="campus-sub">${esc(work.problem)}</p><button class="btn btn-primary" type="button" data-work-retry>${tr('Reintentar', 'Try again')}</button></div>`;
    if (work.phase !== 'ready') return skeleton();
    if (!workHere().length && inTeam()) return `<p class="muted">${tr('No tienes quizzes ni trabajos por entregar.', 'You have no quizzes or written work to hand in.')}</p>`;
    if (!workHere().length) return plateState({ art: 'corcovado', heading: 'h2', title: tr('Todavía no hay tareas', 'No assignments yet'), text: tools.items().length ? tr('Cuando un curso tenga un quiz, un cuestionario o un trabajo, lo verás aquí con su fecha.', 'When one of your courses has a quiz, a questionnaire or written work, you will see it here with its due date.') : tr('Las tareas vienen con los cursos. Elige uno para empezar.', 'Assignments come with the courses. Pick one to get started.'), href: tools.items().length ? '#courses' : '#catalog', link: tools.items().length ? tr('Ir a mis cursos', 'Go to my courses') : tr('Ver el catálogo', 'Browse the catalog') }) + (tools.items().length ? tools.studyNext() : '');
    const shown = workHere().filter(inFilter);
    if (!shown.length) return `<div class="campus-empty"><p>${tr('No hay tareas con ese filtro.', 'No assignments match that filter.')}</p><button class="btn btn-outline btn-small" type="button" data-work-clear>${tr('Ver todas', 'Show all')}</button></div>`;
    return Object.keys(GROUPS).map((group) => {
        const items = shown.filter((item) => groupOf(item) === group);
        return items.length ? `<section class="campus-box work-group" data-group="${group}" aria-labelledby="work-${group}"><h2 id="work-${group}">${GROUPS[group]()} <span class="work-total">${items.length}</span></h2><ul class="work-list">${items.map((item, index) => (group === 'todo' && !index && !work.staff && findCourse(item.course)?.image ? featured(item) : row(item))).join('')}</ul></section>` : '';
    }).join('');
}
function filtersHtml() {
    if (work.phase !== 'ready' || workHere().length < 2) return '';
    const courses = [...new Set(workHere().map((item) => item.course))];
    const inCourse = workHere().filter((item) => !filter.course || item.course === filter.course);
    const kinds = KINDS.filter((kind) => workHere().some((item) => item.kind === kind));
    return `${kinds.length > 1 ? `<div class="filter-chips campus-chips" role="group" aria-label="${tr('Filtrar por tipo', 'Filter by type')}">${['', ...kinds].map((kind) => `<button type="button" data-work-kind="${kind}" data-key="kind-${kind}" aria-pressed="${filter.kind === kind}">${kind ? kindPlural(kind) : tr('Todas', 'All')} <span>${inCourse.filter((item) => !kind || item.kind === kind).length}</span></button>`).join('')}</div>` : ''}
        ${courses.length > 1 ? `<label class="campus-select"><span>${tr('Curso', 'Course')}</span><select id="work-course"><option value="">${tr('Todos', 'All')}</option>${courses.map((id) => `<option value="${esc(id)}"${filter.course === id ? ' selected' : ''}>${esc(courseTitle(id))}</option>`).join('')}</select></label>` : ''}`;
}
// Una frase que orienta: cuánto falta y qué vence primero.
function summaryText() {
    if (inTeam()) return tr('Lo que te toca ver y entregar, con su fecha.', 'What you need to watch and hand in, with its date.');
    if (work.phase !== 'ready' || !workHere().length) return tr('Quizzes, cuestionarios y trabajos de tus cursos.', 'Quizzes, questionnaires and written work from your courses.');
    if (work.staff) return tr('Las ves como parte del equipo: puedes abrirlas, pero no entregar.', 'You see them as part of the team: you can open them, but not submit.');
    const pending = pendingWork();
    if (!pending.length) return tr('No tienes nada pendiente.', 'You have nothing pending.');
    return pending.length === 1 ? tr('Te falta una.', 'You have one left to do.') : tr(`Te faltan ${pending.length}. Primero va la que vence antes.`, `You have ${pending.length} left to do. The one due soonest comes first.`);
}
const skeleton = () => `<div class="sk-page" aria-hidden="true">${'<div class="sk-row"><span class="sk-lines"><span class="sk-line is-title"></span><span class="sk-line is-short"></span></span></div>'.repeat(3)}</div><p class="sr-only" role="status">${tr('Cargando…', 'Loading…')}</p>`;

// `before`: en el campus de un equipo, las clases por ver (campus-lesson-dates.js).
const listView = (items, route, { before = '' } = {}) => {
    readFilter(route.rest);
    return `<div class="work-page" data-work-list><div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Tareas', 'Assignments')}</h1><p class="campus-sub" data-part="summary"></p></div><div class="campus-toolbar" data-part="filters"></div></div>
        ${before}<div class="work-groups" data-part="list"></div>
        <p class="work-foot-note" data-part="note"></p></div>`;
};
function paintList() {
    const root = document.querySelector('[data-work-list]');
    if (!root) return;
    if (!applied) readFilter(campusRead(location.hash).split('/').slice(1).map(decodeURIComponent));
    const part = (name) => root.querySelector(`[data-part="${name}"]`);
    patch(part('summary'), esc(summaryText()));
    patch(part('filters'), filtersHtml());
    patch(part('list'), listBody());
    patch(part('note'), work.phase === 'ready' && workHere().length ? !hasPassport() ? tr('Los quizzes son exámenes: hay que aprobarlos para el certificado. Las demás tareas son para practicar.', 'Quizzes are exams: you need to pass them for your certificate. Other assignments are for practice.') : tr('Los quizzes son exámenes: hay que aprobarlos para el certificado y el sello del pasaporte. Las demás tareas son para practicar.', 'Quizzes are exams: you need to pass them for your certificate and passport stamp. Other assignments are for practice.') : '');
}

// ---------- #assignment/<id> ----------

// La tarea que está a la vista. `state` es de su pantalla (campus-quiz.js o campus-written.js) y se recuerda mientras no se cierre.
let page = null; // { id, hash, state, problem, error }
const pageRoot = () => document.querySelector('[data-work-page]');
const wide = (task) => hasQuestions(task.assignment.kind);

function taskView(items, { id = '' }) {
    const known = work.list.find((item) => item.id === id);
    return `<article class="work-page is-task" data-work-page="${esc(id)}" data-lang="${lang()}" data-hash="${esc(location.hash)}">
        <a class="work-back" href="#assignments">${glyph('back')}${tr('Tareas', 'Assignments')}</a>
        <header class="work-head"><div data-part="eyebrow"></div><h1 id="view-title">${known ? esc(titleOf(known)) : tr('Tarea', 'Assignment')}</h1><div data-part="facts"></div></header>
        <div class="work-alert" data-part="alert" role="status"></div>
        <div class="work-grid"><div class="work-main" data-part="main">${skeleton()}</div><aside class="work-side" data-part="side" aria-label="${tr('Sobre esta tarea', 'About this assignment')}"></aside></div>
        <p class="sr-only" role="status" data-part="live"></p></article>`;
}
async function loadTask(id) {
    if (page?.id !== id) page = { id, state: null, error: null };
    const mine = page;
    const open = taskOf(id);
    if (open && mine.state) paintTask(); // otro idioma: sigue donde estaba
    try {
        await openTask(id);
        mine.error = null;
    } catch (error) {
        // Con la tarea ya a la vista, una falla al ponerla al día no la quita.
        if (!taskOf(id) || error.status === 404) mine.error = error;
    }
    if (page !== mine) return;
    paintTask();
}

function problemView({ error }) {
    if (error.status === 404) return plateState({ art: 'irazu', heading: 'h2', title: tr('Esta tarea no está disponible', 'This assignment isn’t available'), text: tr('Puede que el equipo la haya quitado o que sea de un curso que no tienes.', 'The team may have removed it, or it belongs to a course you don’t have.'), href: '#assignments', link: tr('Ver mis tareas', 'See my assignments') });
    return `<div class="campus-box campus-problem" role="alert"><h2>${tr('No pudimos abrir la tarea.', 'We couldn’t open the assignment.')}</h2><p class="campus-sub">${esc(error.message)} ${tr('Lo que hayas escrito sigue guardado en este navegador.', 'Anything you wrote is still saved in this browser.')}</p>
        ${error.status === 401 ? `<a class="btn btn-primary" href="${esc(signInHref())}">${tr('Iniciar sesión', 'Sign in')}</a>` : `<button class="btn btn-primary" type="button" data-task-retry>${tr('Reintentar', 'Try again')}</button>`}</div>`;
}

function factsHtml({ assignment }) {
    const due = dueText(assignment);
    const done = ['submitted', 'graded'].includes(assignment.state);
    const facts = [
        ['calendar', due.text, done ? 'none' : due.tone],
        ...(assignment.points === null ? [] : [['star', points(assignment.points)]]),
        ...(assignment.kind === 'quiz' ? [['retry', assignment.attempts ? tr(`${assignment.used} de ${assignment.attempts} intentos usados`, `${assignment.used} of ${assignment.attempts} attempts used`) : tr('Intentos sin límite', 'Unlimited attempts')]] : [])
    ];
    return `<ul class="work-facts">${facts.map(([sign, text, tone = '']) => `<li data-tone="${tone}">${glyph(sign)}${text}</li>`).join('')}<li>${chip(...stateOf(assignment))}</li></ul>`;
}

// Lo que impide seguir, o lo que pasa con el guardado.
function alertHtml(task) {
    const { assignment, state, problem, problemStatus: status, preview } = task;
    const box = (tone, sign, text, action = '') => `<div class="work-alert-box" data-tone="${tone}">${glyph(sign)}<p>${text}</p>${action}</div>`;
    if (preview) return box('', 'book', tr('Vista del equipo: ves la tarea como la ve un estudiante, pero aquí no se entrega.', 'Team view: you see the assignment as a student does, but you can’t submit here.'));
    const copy = task.text ? `<button class="btn btn-outline btn-small" type="button" data-copy-work>${glyph('copy')}${tr('Copiar mi texto', 'Copy my text')}</button>` : '';
    if (state === 'stopped') return box('late', 'offline', `${tr('No pudimos guardar tu último cambio.', 'We couldn’t save your last change.')} ${esc(problem)}`, copy);
    // El aviso se queda hasta que se guarde de verdad: no aparece y desaparece mientras se escribe.
    if (state === 'failed' || (['waiting', 'saving'].includes(state) && task.failures)) {
        const save = `<button class="btn btn-outline btn-small" type="button" data-save-now data-key="save-now">${tr('Guardar ahora', 'Save now')}</button>`;
        if (status === 401) return box('soon', 'offline', tr('Tu sesión venció. Lo que escribiste está a salvo en este navegador; entra de nuevo y se guarda en tu cuenta.', 'Your session expired. What you wrote is safe in this browser; sign in again and it will be saved to your account.'), `<a class="btn btn-primary btn-small" href="${esc(signInHref())}">${tr('Iniciar sesión', 'Sign in')}</a>`);
        if (!status) return box('soon', 'offline', tr('Sin conexión. Puedes seguir: todo queda en este navegador y se guarda en tu cuenta cuando vuelva.', 'You’re offline. You can keep going: everything stays in this browser and is saved to your account once you’re back.'), save);
        return box('soon', 'offline', `${tr('Todavía no se guardó en tu cuenta. Lo tuyo está a salvo en este navegador y lo volvemos a intentar.', 'It isn’t saved to your account yet. Your work is safe in this browser and we’ll keep trying.')}`, save);
    }
    if (assignment.reason === 'late' || (assignment.reason === 'closed' && !task.submissions.length)) return box('late', 'clock', problemText(assignment.reason, lang()));
    if (assignment.late && editable(task) && !task.submissions.length) return box('soon', 'clock', tr('La fecha ya pasó, pero todavía la recibimos. Quedará marcada como entregada fuera de fecha.', 'The due date has passed, but we still accept it. It will be marked as late.'));
    return '';
}

function sideHtml(task, state) {
    const { assignment, submissions } = task;
    const asked = tr(assignment.instructionsEs, assignment.instructionsEn);
    const clock = dueClock(assignment);
    const working = state.mode !== 'intro' && wide(task) && asked;
    const facts = [
        clock && (assignment.canWork || !['submitted', 'graded'].includes(assignment.state)) ? [tr('Se recibe hasta', 'Accepted until'), `${clock}<small>${tr('en la hora de tu dispositivo', 'in your device’s time zone')}</small>${assignment.acceptLate ? `<small>${tr('Después también, marcada como fuera de fecha.', 'After that too, marked as late.')}</small>` : ''}`] : null,
        assignment.kind === 'quiz' && assignment.passGrade ? [tr('Para aprobar', 'To pass'), tr(`${assignment.passGrade} de 100`, `${assignment.passGrade} out of 100`)] : null,
        assignment.allowFiles ? [tr('Archivos', 'Files'), tr(`Hasta ${assignment.maxFiles}, de 20 MB cada uno`, `Up to ${assignment.maxFiles}, 20 MB each`)] : null,
        [tr('Curso', 'Course'), `<a href="#course/${encodeURIComponent(assignment.course)}${assignment.lesson ? `/${assignment.lesson}` : ''}">${esc(courseTitle(assignment.course))}</a>${assignment.lesson ? `<small>${tr(`Va después de la clase ${assignment.lesson}`, `Goes after lesson ${assignment.lesson}`)}</small>` : ''}`]
    ].filter(Boolean);
    const about = `${assignment.lesson ? `lesson:${assignment.course}:${assignment.lesson}` : `course:${assignment.course}`}`;
    const current = state.mode === 'result' || state.mode === 'sent' ? shownOf(task, state)?.id : null;
    return `${working ? `<details class="campus-box work-brief"><summary>${tr('Instrucciones', 'Instructions')}</summary><div class="work-prose">${prose(asked)}</div></details>` : ''}
        <section class="campus-box work-card"><h2>${tr('Lo que debes saber', 'Good to know')}</h2><dl>${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>
            ${!backend ? `<p class="work-demo">${assignment.allowFiles ? tr('En esta demostración, lo que escribas y tus archivos no salen de este navegador.', 'In this demo, what you write and your files never leave this browser.') : tr('En esta demostración, tus respuestas no salen de este navegador.', 'In this demo, your answers never leave this browser.')}</p>` : ''}
            <a class="btn btn-outline btn-small" href="#chat" data-open-chat="${esc(about)}">${glyph('chat')}${tr('Preguntar al equipo', 'Ask the team')}</a></section>
        ${submissions.length ? `<section class="campus-box work-history"><h2>${assignment.kind === 'quiz' ? tr('Tus intentos', 'Your attempts') : tr('Tus entregas', 'Your submissions')}</h2><ol>${submissions.map((sent) => `<li><button type="button" data-show="${esc(sent.id)}" data-key="show-${esc(sent.id)}"${sent.id === current ? ' aria-current="true"' : ''}><span>${attemptLine(sent, assignment.kind)}<small>${esc(sent.number)}</small></span><strong>${sent.grade !== null ? sent.grade : sent.status === 'graded' ? tr('Leído', 'Read') : sent.status === 'returned' ? tr('Devuelta', 'Returned') : tr('En revisión', 'In review')}</strong></button></li>`).join('')}</ol></section>` : ''}`;
}

const saving = (task) => (!editable(task) || task.preview ? '' : { saved: task.savedAt ? `${glyph('tick')}${tr(`Guardado a las ${clockTime(task.savedAt)}`, `Saved at ${clockTime(task.savedAt)}`)}` : '', waiting: tr('Guardando…', 'Saving…'), saving: tr('Guardando…', 'Saving…'), failed: tr('Guardado solo en este navegador', 'Saved only in this browser'), stopped: tr('Sin guardar', 'Not saved') }[task.failures && ['waiting', 'saving'].includes(task.state) ? 'failed' : task.state]);

let screen = '';
function paintTask({ focus = '' } = {}) {
    const root = pageRoot();
    if (!root || !page || root.dataset.workPage !== page.id) return;
    const part = (name) => root.querySelector(`[data-part="${name}"]`);
    const task = taskOf(page.id);
    root.dataset.ready = String(Boolean(task && !page.error));
    if (!task || page.error) {
        if (page.error) { for (const name of ['eyebrow', 'facts', 'alert', 'side']) patch(part(name), ''); part('main').innerHTML = problemView(page); screen = ''; }
        return;
    }
    const { assignment } = task;
    const quiz = hasQuestions(assignment.kind);
    page.state ??= (quiz ? quizStart : writtenStart)(task);
    const { state } = page;
    // Se entregó o se cerró desde otra pestaña mientras se respondía.
    if (!editable(task) && !task.preview && task.submissions.length && !['result', 'sent'].includes(state.mode)) state.mode = quiz ? 'result' : 'sent';
    if (!task.submissions.length && ['result', 'sent'].includes(state.mode)) state.mode = quiz ? 'intro' : 'edit';
    if (state.step >= assignment.questionList.length) state.step = 0;
    root.dataset.kind = assignment.kind;
    root.dataset.mode = state.mode;
    $('view-title').textContent = titleOf(assignment);
    patch(part('eyebrow'), `<p class="campus-eyebrow work-eyebrow">${glyph(assignment.kind)}<span>${dotted([kindName(assignment.kind), esc(courseTitle(assignment.course))])}</span></p>`);
    patch(part('facts'), factsHtml(task));
    patch(part('alert'), alertHtml(task));
    patch(part('side'), sideHtml(task, state));
    const now = `${page.id}|${lang()}|${(quiz ? quizScreen : writtenScreen)(task, state)}`;
    const main = part('main');
    if (now !== screen || !main.dataset.drawn) {
        const same = focus ? '' : document.activeElement?.closest('[data-part="main"]') && (document.activeElement.id ? `#${document.activeElement.id}` : document.activeElement.dataset.key ? `[data-key="${CSS.escape(document.activeElement.dataset.key)}"]` : '');
        const asked = tr(assignment.instructionsEs, assignment.instructionsEn);
        main.innerHTML = `${!quiz && asked ? `<details class="campus-box work-brief"${state.mode === 'edit' ? ' open' : ''}><summary>${tr('Qué hay que hacer', 'What to do')}</summary><div class="work-prose">${prose(asked)}</div></details>` : ''}${assignment.rubric?.length && state.mode === 'edit' ? `<details class="campus-box work-brief"><summary>${tr('Cómo se califica', 'How it’s graded')}</summary>${rubricTable(assignment.rubric)}</details>` : ''}${(quiz ? quizView : writtenView)(task, state)}`;
        main.dataset.drawn = 'true';
        screen = now;
        // En el celular la guía de preguntas es una fila que se desliza: la que se contesta queda a la vista.
        const step = main.querySelector('.quiz-map [aria-current]')?.closest('li');
        if (step) step.parentElement.scrollLeft += step.getBoundingClientRect().left - step.parentElement.getBoundingClientRect().left - (step.parentElement.clientWidth - step.offsetWidth) / 2;
        if (same) main.querySelector(same)?.focus({ preventScroll: true });
        if (page.problem) { const place = main.querySelector('[data-problem]'); if (place) place.textContent = page.problem; page.problem = ''; }
    }
    (quiz ? quizSync : writtenSync)(main, task, state);
    if (!quiz) showPhotos(main);
    for (const node of main.querySelectorAll('[data-saved]')) patch(node, saving(task) ?? '');
    for (const button of main.querySelectorAll('[data-submit]')) { sendingButton(button, task); }
    if (focus) {
        const target = $(focus);
        if (target && !target.matches('textarea, input, button, a')) target.tabIndex = -1;
        target?.focus({ preventScroll: true });
        bringUp(main);
    }
}
// Mientras la entrega viaja, el botón lo dice; después vuelve a ser el de antes.
const sending = new WeakMap();
function sendingButton(button, task) {
    if (task.submitting) { if (!sending.has(button)) sending.set(button, working(button, tr('Enviando tu entrega…', 'Sending your work…'))); return; }
    sending.get(button)?.();
    sending.delete(button);
    button.disabled = !editable(task);
}
// Al cambiar de pregunta, el comienzo de la hoja queda a la vista sin saltos si ya lo estaba.
function bringUp(main) {
    const top = main.getBoundingClientRect().top;
    const head = document.querySelector('.campus-top')?.getBoundingClientRect().bottom ?? 0;
    if (top < head || top > innerHeight * 0.6) scrollBy({ top: top - head - 16, behavior: calm() ? 'auto' : 'smooth' });
}
const live = (text) => { const node = pageRoot()?.querySelector('[data-part="live"]'); if (node) node.textContent = text; };
const tell = (text, tone) => tools.toast(esc(text), { tone });

// Lo que necesita cada pantalla para actuar.
function context() {
    const task = page && taskOf(page.id);
    return task && page.state && pageRoot()?.dataset.workPage === page.id ? { id: page.id, task, state: page.state, root: pageRoot(), draw: paintTask, tell } : null;
}

async function deliver() {
    const ctx = context();
    if (!ctx || ctx.task.submitting) return;
    const { id, task, state } = ctx;
    const quiz = hasQuestions(task.assignment.kind);
    const problem = (text) => { const place = pageRoot()?.querySelector('[data-problem]'); if (place) place.textContent = text; };
    problem('');
    if (quiz) {
        const missing = task.assignment.questionList.filter((question) => question.required && !isAnswered(task.answers, question)).map((question) => question.id);
        const blank = task.assignment.questionList.filter((question) => !isAnswered(task.answers, question)).length;
        if (missing.length || blank === task.assignment.questionList.length) { state.missing = missing; page.problem = problemText(missing.length ? 'answer_missing' : 'answer_none', lang()); screen = ''; paintTask(); return; }
        if (task.assignment.kind === 'quiz' && blank && !(await ask({
            icon: 'warn', title: tr('¿Entregar con preguntas en blanco?', 'Submit with blank questions?'), cancel: tr('Seguir respondiendo', 'Keep answering'),
            text: blank === 1 ? tr('Queda una sin responder y vale 0.', 'One is not answered and counts as 0.') : tr(`Quedan ${blank} sin responder y valen 0.`, `${blank} are not answered and count as 0.`), options: [{ value: true, label: tr('Entregar así', 'Submit anyway') }]
        }))) return;
    } else {
        const { allowText, allowFiles } = task.assignment;
        const [text, file] = [allowText && task.text.trim(), allowFiles && task.files.length];
        if (task.uploads.some((item) => item.state === 'sending')) { problem(tr('Espera a que terminen de subir tus archivos.', 'Wait for your files to finish uploading.')); return; }
        if (!text && !file) { problem(problemText(allowText && allowFiles ? 'work_none' : allowText ? 'work_text' : 'work_file', lang())); return; }
        if (!(await confirmWork(task))) return;
    }
    try {
        const sent = await submitTask(id);
        if (page?.id !== id) { tell(tr(`Recibimos tu tarea. Número ${sent.number}.`, `We received your assignment. Number ${sent.number}.`), 'done'); return; }
        Object.assign(state, { mode: quiz ? 'result' : 'sent', shown: null, step: 0, missing: [] });
        paintTask({ focus: quiz ? 'quiz-title' : 'sheet-title' });
        live(tr(`Entregado. Número ${sent.number}.`, `Submitted. Number ${sent.number}.`));
    } catch (error) {
        if (page?.id !== id) { tell(error.message, 'error'); return; }
        if (quiz) { Object.assign(state, { mode: 'review', missing: error.details?.questions ?? [] }); screen = ''; }
        page.problem = error.message;
        paintTask();
        problem(error.message);
    }
}

// El campus vuelve a dibujar su sección cuando llega algo de la cuenta. Aquí se conserva la página: solo se pone al día.
export function refreshTask() {
    const root = pageRoot();
    if (!root || root.dataset.hash !== location.hash || root.dataset.lang !== lang()) return false;
    paintTask();
    return true;
}

// ---------- En otras partes del campus ----------

// Mis cursos: los apartados del curso con cuántas van. Las clases las cuenta el campus.
export function courseStrip(item, href) {
    return `<div class="work-strip" data-work-strip="${esc(item.id)}" data-lessons="${item.completed}/${item.total}" data-href="${esc(href)}">${stripHtml(item.id, `${item.completed}/${item.total}`, href)}</div>`;
}
function stripHtml(course, lessons, href) {
    const sections = courseSections(course);
    if (!sections.length) return '';
    const cell = (sign, name, done, total, link) => `<li><a href="${link}" data-key="strip-${esc(course)}-${sign}"${done >= total ? ' data-done' : ''}>${glyph(sign)}<span>${name}</span><strong>${done}/${total}</strong></a></li>`;
    const [done, total] = lessons.split('/').map(Number);
    return `<ul>${cell('book', tr('Clases', 'Lessons'), done, total, href)}${sections.map((section) => {
        const own = courseWork(course).filter((item) => item.kind === section.kind);
        return cell(section.kind, kindPlural(section.kind), section.done, section.total, own.length === 1 ? taskHref(own[0]) : `#assignments/${encodeURIComponent(course)}/${section.kind}`);
    }).join('')}</ul>`;
}

// Aula: el panel de al lado, con «Clases», «Tareas» (si el curso tiene) y «Notas». El hueco de las tareas va siempre; se
// llena cuando llega la lista. La pestaña elegida se conserva al pasar de clase.
const SIDE = { lessons: ['outline-tab-lessons', 'outline-lessons'], work: ['outline-tab-work', 'outline-work'], notes: ['tab-ws-notas', 'ws-notas'] };
let tab = 'lessons';
const shown = (course) => (tab === 'work' && !courseWork(course).length ? 'lessons' : tab);
const sideTab = (id, course, label) => { const on = shown(course) === id; return `<button type="button" role="tab" id="${SIDE[id][0]}" aria-controls="${SIDE[id][1]}" aria-selected="${on}" tabindex="${on ? 0 : -1}">${glyph({ lessons: 'book', work: 'written', notes: 'notes' }[id])}<span>${label}</span></button>`; };
export const outlineTabs = (course, marks = 0) => `<div class="ws-side-tabs" role="tablist" aria-label="${tr('Temario, tareas y notas', 'Outline, assignments and notes')}">${sideTab('lessons', course, tr('Clases', 'Lessons'))}<span class="work-tabs" role="none" data-work-tabs="${esc(course)}">${tabsHtml(course)}</span>${sideTab('notes', course, `${tr('Notas', 'Notes')}${marks ? ` <span class="tab-count">${marks}</span>` : ''}`)}</div>`;
export const outlinePanel = (course) => `<div class="work-outline" id="outline-work" role="tabpanel" aria-labelledby="outline-tab-work" data-work-outline="${esc(course)}"${shown(course) === 'work' ? '' : ' hidden'}>${outlineHtml(course)}</div>`;
export const outlineLessons = (course) => ` role="tabpanel" aria-labelledby="outline-tab-lessons"${shown(course) === 'lessons' ? '' : ' hidden'}`;
export const outlineNotes = (course) => ` role="tabpanel" aria-labelledby="tab-ws-notas"${shown(course) === 'notes' ? '' : ' hidden'}`;
function tabsHtml(course) {
    const own = courseWork(course);
    if (!own.length) return '';
    const left = own.filter((item) => item.pending).length;
    return sideTab('work', course, `${tr('Tareas', 'Assignments')}${left ? ` <span class="tab-count">${left}<span class="sr-only"> ${tr('por hacer', 'to do')}</span></span>` : ''}`);
}
const outlineRow = (item) => `<li><a href="${taskHref(item)}" data-key="outline-${esc(item.id)}">${glyph(item.submittedAt && !item.pending ? 'tick' : item.kind)}<span><strong>${esc(titleOf(item))}</strong><small>${[kindName(item.kind), item.grade !== null ? `${item.grade}/100` : groupOf(item) === 'todo' ? dueText(item).text : stateOf(item)[0]].join(' · ')}</small></span></a></li>`;
const outlineHtml = (course) => (courseWork(course).length ? `<header><h2>${tr('Tareas del curso', 'Course assignments')}</h2><p class="muted">${tr('Los quizzes cuentan para el certificado; las demás tareas, no.', 'Quizzes count toward the certificate; other assignments don’t.')}</p></header><ul class="work-outline-list">${courseWork(course).map(outlineRow).join('')}</ul>` : '');
// Las de una clase, debajo de ella; con `null`, las que son de todo el curso, al final.
export const lessonWork = (course, lesson) => { const own = courseWork(course, lesson); return own.length ? `<ul class="work-outline-list ${lesson === null ? 'is-after' : 'is-under'}" aria-label="${lesson === null ? tr('Tareas de todo el curso', 'Assignments for the whole course') : tr('Tareas de esta clase', 'Assignments for this lesson')}">${own.map(outlineRow).join('')}</ul>` : ''; };
// Al terminar el video: la primera tarea de esa clase que falta entregar.
export const workInvite = (course, lesson) => { const item = courseWork(course, lesson).find((entry) => entry.pending); return item ? ` <a class="btn btn-outline btn-small" href="${taskHref(item)}">${kindName(item.kind)} · ${dueText(item).text}</a>` : ''; };
export function pickTab(next, focus) {
    tab = next;
    for (const [id, [button, panel]] of Object.entries(SIDE)) {
        const [node, box, on] = [$(button), $(panel), id === next];
        if (node) { node.setAttribute('aria-selected', String(on)); node.tabIndex = on ? 0 : -1; if (on && focus) node.focus(); }
        if (box) box.hidden = !on;
    }
    document.querySelector('.ws-side')?.setAttribute('data-tab', next);
}

// Inicio: lo próximo por hacer y la próxima llamada con el equipo.
const nextCall = () => extraDates().filter((entry) => entry.kind === 'call' && !entry.done && entry.at && (entry.end ?? entry.at) > new Date()).sort((a, b) => a.at - b.at)[0];
const todoRows = () => { const pending = pendingWork(); return [pending.filter((item) => item.state === 'returned'), pending.filter((item) => item.state !== 'returned')].flat(); };
// Cuánto ocupa la caja, para repartir las columnas del inicio (campus-home.js).
export const todoSize = () => Math.min(todoRows().length, 3) + (nextCall() ? 1 : 0);
export const todoBox = () => `<div class="home-todo" data-work-todo>${todoHtml()}</div>`;
function todoHtml() {
    const rows = todoRows();
    const call = nextCall();
    if (!rows.length && !call) return '';
    return `<section class="campus-box" aria-labelledby="todo-title"><div class="campus-section-head is-tight"><h2 id="todo-title">${tr('Tus pendientes', 'Your to-dos')}</h2>${rows.length ? `<a class="campus-more" href="#assignments">${rows.length > 3 ? tr(`Ver las ${rows.length}`, `View all ${rows.length}`) : tr('Ver todas', 'View all')} ${glyph('next')}</a>` : ''}</div>
        <ul class="todo-list">${call ? `<li><a href="${esc(call.href)}">${glyph('call')}<span><strong>${esc(call.title)}</strong><small>${day(call.at, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></span></a></li>` : ''}${rows.slice(0, 3).map((item) => { const due = dueText(item); return `<li><a href="${taskHref(item)}">${glyph(item.kind)}<span><strong>${esc(titleOf(item))}</strong><small data-tone="${item.state === 'returned' ? 'soon' : due.tone}">${item.state === 'returned' ? tr('Devuelta para corregir', 'Returned for changes') : due.tone === 'none' ? `${kindName(item.kind)} · ${due.text}` : due.text}</small></span></a></li>`; }).join('')}</ul></section>`;
}

// Buscador: las tareas por su nombre, su tipo o su curso.
export const findWork = (has) => work.list.filter((item) => has(item.titleEs, item.titleEn, kindName(item.kind), courseTitle(item.course)))
    .map((item) => ({ href: taskHref(item), title: titleOf(item), meta: [kindName(item.kind), courseTitle(item.course), groupOf(item) === 'todo' ? dueText(item).text : stateOf(item)[0]].join(' · ') }));

function paintCount() {
    const total = pendingWork().length;
    for (const node of document.querySelectorAll('[data-work-count]')) { node.hidden = !total; node.textContent = total > 9 ? '9+' : total; }
    for (const node of document.querySelectorAll('[data-work-note]')) node.textContent = total ? tr(`, ${total} por hacer`, `, ${total} to do`) : '';
}
function paintSlots() {
    paintCount();
    paintList();
    for (const node of document.querySelectorAll('[data-work-strip]')) patch(node, stripHtml(node.dataset.workStrip, node.dataset.lessons, node.dataset.href));
    for (const node of document.querySelectorAll('[data-work-todo]')) patch(node, todoHtml());
    for (const node of document.querySelectorAll('[data-work-outline]')) patch(node, outlineHtml(node.dataset.workOutline));
    for (const node of document.querySelectorAll('[data-work-tabs]')) {
        patch(node, tabsHtml(node.dataset.workTabs));
        pickTab(shown(node.dataset.workTabs));
    }
}

// ---------- Conectar ----------

// Secciones del campus, con la forma de las de campus-university.js.
export const WORK = {
    tareas: { name: () => tr('Tareas', 'Assignments'), view: listView, ready: paintList },
    tarea: { name: () => tr('Tareas', 'Assignments'), view: taskView, ready: (items, route) => loadTask(route.id ?? '') }
};

export function setupAssignments(shared) {
    tools = shared;
    let first = true;
    let uploads = '';
    onWork(({ id }) => {
        if (id !== null) {
            if (id !== page?.id) return;
            paintTask();
            // Lo que terminó de subir o falló, dicho en voz alta.
            const task = taskOf(id);
            const now = task ? [...task.files.map((file) => file.name), ...task.uploads.filter((item) => item.state === 'failed').map((item) => `${item.name}: ${item.error}`)] : [];
            const fresh = now.filter((name) => !uploads.split('\n').includes(name));
            if (uploads && fresh.length) live(fresh.map((name) => (name.includes(': ') ? name : tr(`${name}, subido.`, `${name}, uploaded.`))).join(' '));
            uploads = `·\n${now.join('\n')}`;
            return;
        }
        paintSlots();
        if (work.phase !== 'ready' || !first) return;
        first = false;
        // La lista llegó después de dibujar: el inicio reparte otra vez sus cajas y el aula pone cada tarea bajo su clase.
        if (work.list.length && document.querySelector('.campus-home, .workspace.aula')) tools.redraw();
    });
    startCoursework();
    onLanguage(paintCount);
    addEventListener('solara:dates', () => { for (const node of document.querySelectorAll('[data-work-todo]')) patch(node, todoHtml()); });
    addEventListener('hashchange', () => {
        if (!page || location.hash === `#assignment/${encodeURIComponent(page.id)}`) return;
        const { id } = page;
        page = null;
        screen = '';
        uploads = '';
        closeTask(id);
    });
    addEventListener('beforeunload', (event) => { if (page && taskOf(page.id)?.uploads.some((item) => item.state === 'sending')) event.preventDefault(); });
    setupDrop(context);

    document.addEventListener('click', (event) => {
        const button = event.target.closest('button, a');
        if (!button) return;
        const { workKind, show } = button.dataset;
        if (workKind !== undefined) { filter.kind = workKind; paintList(); }
        if ('workClear' in button.dataset) { Object.assign(filter, { course: '', kind: '' }); paintList(); $('view-title').tabIndex = -1; $('view-title').focus({ preventScroll: true }); }
        if ('workRetry' in button.dataset) loadWork();
        if ('taskRetry' in button.dataset && page) loadTask(page.id);
        if (button.closest('.ws-side-tabs')) pickTab(Object.keys(SIDE).find((id) => SIDE[id][0] === button.id));
        const ctx = button.closest('[data-work-page]') && context();
        if (!ctx) return;
        const quiz = hasQuestions(ctx.task.assignment.kind);
        if (show) { Object.assign(ctx.state, { shown: show, mode: quiz ? 'result' : 'sent' }); paintTask({ focus: quiz ? 'quiz-title' : 'sheet-title' }); }
        if ('saveNow' in button.dataset) retrySave(ctx.id).then((saved) => { if (saved) live(tr('Guardado en tu cuenta.', 'Saved to your account.')); });
        if ('copyWork' in button.dataset) navigator.clipboard.writeText(ctx.task.text).then(() => tell(tr('Texto copiado.', 'Text copied.'), 'done'), () => tell(tr('No se pudo copiar. Selecciona el texto y cópialo.', 'It couldn’t be copied. Select the text and copy it.'), 'error'));
        if ('submit' in button.dataset) { deliver(); return; }
        if (button.closest('[data-part="main"]')) (quiz ? quizClick : writtenClick)(event, ctx);
    });
    document.addEventListener('input', (event) => {
        const ctx = event.target.closest('[data-work-page]') && context();
        if (ctx && !event.target.matches('[type="file"]')) (hasQuestions(ctx.task.assignment.kind) ? quizInput : writtenInput)(event, ctx);
    });
    document.addEventListener('change', (event) => {
        if (event.target.id === 'work-course') { filter.course = event.target.value; paintList(); }
        const ctx = event.target.matches('[data-pick]') && context();
        if (ctx) writtenChange(event, ctx);
    });
    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
        if (event.target.closest?.('.ws-side-tabs') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            const list = Object.keys(SIDE).filter((id) => $(SIDE[id][0]));
            const at = list.findIndex((id) => SIDE[id][0] === event.target.id);
            event.preventDefault();
            pickTab({ Home: list[0], End: list.at(-1) }[event.key] ?? list.at((at + (event.key === 'ArrowRight' ? 1 : -1)) % list.length), true);
            return;
        }
        const ctx = context();
        const outside = event.target !== document.body && !event.target.closest('[data-part="main"]');
        if (ctx && !outside && hasQuestions(ctx.task.assignment.kind)) quizKeys(event, ctx);
    });
}
