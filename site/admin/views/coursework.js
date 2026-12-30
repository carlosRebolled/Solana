// Vistas de las tareas de un curso: el bloque en la ficha del curso, el editor a página completa, las preguntas en tarjetas y la
// vista previa como estudiante. Lo que entregan las personas está en views/submissions.js.
import { esc, dateText, pill, plural } from '../core/format.js';
import { field, formFoot, head, rowMenu, select } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { icon } from '../core/icons.js';
import { questionTexts, untranslated, workTexts } from '../core/question-text.js';
import { inLang, lang, pick, tr } from '../core/language.js';
import { FILE_EXTENSIONS, KINDS, KIND_NAMES, LIMITS, PHOTO_EXTENSIONS, QUESTION_NAMES, assignmentProblems, cleanQuestions, hasQuestions, problemText, questionProblems, schoolDay, totalPoints, typesFor } from '../../js/coursework-rules.js';

export const kindName = (kind) => pick(KIND_NAMES[kind]);
const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));
const questionsText = (total) => plural(total, ...tr(['pregunta', 'preguntas'], ['question', 'questions']));
const pointsText = (total) => plural(total, ...tr(['punto', 'puntos'], ['point', 'points']));
export const workStatus = { draft: [tr('Borrador', 'Draft'), ''], published: [tr('Publicada', 'Published'), 'ok'], archived: [tr('Archivada', 'Archived'), 'warn'] };
export const statusPill = (status) => pill(...workStatus[status]);

export const editorLink = (course, id) => `#/courses/${encodeURIComponent(course)}/assignments/${encodeURIComponent(id)}`;
export const newWorkLink = (course, kind) => `#/courses/${encodeURIComponent(course)}/assignments/new?type=${kind}`;
const queueLink = (assignment, estado = '') => listUrl('entregas', { estado, tarea: assignment });

// «Se entrega hasta el 26 dic 2026». Una fecha que ya pasó se dice como lo que es.
export function dueText(work, today = schoolDay()) {
    if (work.due_kind === 'days') return tr(`${plural(work.due_days, 'día', 'días')} después de obtener el curso`, `${plural(work.due_days, 'day', 'days')} after getting the course`);
    if (work.due_kind !== 'date' || !work.due_on) return tr('Sin fecha de entrega', 'No due date');
    return work.due_on < today ? tr(`Venció el ${dateText(work.due_on)}`, `Was due ${dateText(work.due_on)}`) : tr(`Vence el ${dateText(work.due_on)}`, `Due ${dateText(work.due_on)}`);
}

// ---------- Bloque en la ficha del curso ----------

const KIND_NOTES = {
    quiz: tr('Preguntas con respuesta correcta. Se califica solo.', 'Questions with a right answer. It grades itself.'),
    questionnaire: tr('Preguntas sin nota, para saber qué piensan o cómo van.', 'Questions without a grade, to know what people think or how they’re doing.'),
    written: tr('Un texto, archivos o las dos cosas. Lo califica el equipo.', 'A text, files or both. The team grades it.'),
    field: tr('Fotos y observaciones de una salida. La califica el equipo.', 'Photos and observations from an outing. The team grades it.')
};

function workRow(work, index, total, students) {
    const title = esc(inLang(work));
    const facts = [
        kindName(work.kind), work.lesson && tr(`después de la clase ${work.lesson}`, `after lesson ${work.lesson}`), dueText(work),
        hasQuestions(work.kind) && `${questionsText(work.question_count)}${work.kind === 'quiz' && work.question_count ? `, ${pointsText(work.points)}` : ''}`,
        work.kind === 'quiz' && (work.attempts ? plural(work.attempts, ...tr(['intento', 'intentos'], ['attempt', 'attempts'])) : tr('intentos sin límite', 'unlimited attempts'))
    ].filter(Boolean);
    // Un colaborador al que se le quitó el curso pudo entregar antes: nunca se dice «3 de 2».
    const handed = work.people ? tr(`${work.people >= students ? people(work.people) : `${work.people} de ${students} personas`} ${work.people === 1 ? 'entregó' : 'entregaron'}`, `${work.people >= students ? people(work.people) : `${work.people} of ${students} people`} handed it in`) : tr('Nadie ha entregado todavía', 'Nobody has handed it in yet');
    const results = work.status === 'draft' && !work.people ? '' : `<span class="work-row-results">${work.people ? `<a href="${esc(queueLink(work.id, 'todas'))}">${handed}</a>` : `<span class="adm-muted">${handed}</span>`}${work.average === null || work.average === undefined ? '' : `<span class="adm-muted">${tr('promedio', 'average')} ${Math.round(work.average)}</span>`}${work.waiting ? `<a class="work-waiting" href="${esc(queueLink(work.id))}">${tr(`${work.waiting} por revisar`, `${work.waiting} to review`)}</a>` : ''}</span>`;
    const change = work.status === 'published' ? '' : `<button class="adm-btn ghost sm" type="button" data-work="publish" aria-label="${tr('Publicar', 'Publish')}: ${title}">${tr('Publicar', 'Publish')}</button>`;
    const menu = `${work.people ? `<a class="adm-btn ghost sm" href="${esc(queueLink(work.id, 'todas'))}">${tr('Ver sus entregas', 'View its submissions')}</a>` : ''}<button class="adm-btn ghost sm" type="button" data-work="duplicate">${tr('Duplicar', 'Duplicate')}</button>
        ${work.status === 'draft' ? '' : `<button class="adm-btn ghost sm" type="button" data-work="draft">${tr('Pasar a borrador', 'Move back to draft')}</button>`}${work.status === 'archived' ? '' : `<button class="adm-btn ghost sm" type="button" data-work="archive">${tr('Archivar', 'Archive')}</button>`}${work.people ? '' : `<button class="adm-btn danger sm" type="button" data-work="delete">${tr('Borrar', 'Delete')}</button>`}`;
    return `<li class="adm-lesson work-row" data-id="${esc(work.id)}">
        <span class="adm-lesson-move">${total > 1 ? `<span class="work-grip" data-grip title="${tr('Arrastra para ordenar', 'Drag to reorder')}" aria-hidden="true">${icon('mover')}</span><button class="adm-btn ghost sm" type="button" data-shift="-1" ${index === 0 ? 'disabled' : ''} aria-label="${tr('Subir', 'Move up')}: ${title}">${icon('subir')}</button><button class="adm-btn ghost sm" type="button" data-shift="1" ${index === total - 1 ? 'disabled' : ''} aria-label="${tr('Bajar', 'Move down')}: ${title}">${icon('bajar')}</button>` : ''}<span class="work-kind is-${work.kind}">${icon(work.kind)}</span></span>
        <div><strong>${title}</strong><span class="adm-lesson-facts">${statusPill(work.status)}<span class="adm-muted adm-small">${esc(facts.join(' · '))}</span></span>${results}</div>
        <div class="adm-actions"><a class="adm-btn ghost sm" href="${esc(editorLink(work.course_id, work.id))}" aria-label="${tr('Editar', 'Edit')}: ${title}">${tr('Editar', 'Edit')}</a>${change}${rowMenu(`tarea-${work.id}`, inLang(work), menu)}</div></li>`;
}

// `data`: lo que devuelve Assignments.inCourse, o null mientras llega. `problem`: por qué no llegó.
export function courseWorkBlock(data, course, problem = '') {
    const title = `<h2>${tr('Tareas del curso', 'Assignments')}</h2>`;
    if (!data) return `${title}<p class="${problem ? 'adm-error' : 'adm-muted'}">${problem ? esc(problem) : tr('Cargando…', 'Loading…')}</p>${problem ? `<button class="adm-btn ghost sm" type="button" data-work-retry>${tr('Reintentar', 'Try again')}</button>` : ''}`;
    const { assignments, students } = data;
    if (!assignments.length) return `${title}<p class="adm-muted adm-small">${tr('Además de los videos, el curso puede tener ejercicios para entregar. Elige uno para empezar: queda en borrador hasta que lo publiques.', 'Besides its videos, the course can have work to hand in. Pick one to start: it stays a draft until you publish it.')}</p>
        <div class="work-start">${KINDS.map((kind) => `<a href="${newWorkLink(course, kind)}"><span class="work-kind is-${kind}">${icon(kind)}</span><span><strong>${kindName(kind)}</strong><small>${KIND_NOTES[kind]}</small></span></a>`).join('')}</div>`;
    return `<div class="adm-head"><div>${title}<p class="adm-muted adm-small">${students ? tr(`Las publicadas las ve quien tiene el curso: hoy, ${people(students)}. No cambian el certificado.`, `People who have the course see the published ones: ${people(students)} today. They don’t change the certificate.`) : tr('Las publicadas las ve quien tiene el curso. Todavía no lo tiene nadie.', 'People who have the course see the published ones. Nobody has it yet.')}</p></div></div>
        <ol class="adm-lessons" data-work-list>${assignments.map((work, index) => workRow(work, index, assignments.length, students)).join('')}</ol>
        <div class="work-add" role="group" aria-label="${tr('Agregar una tarea', 'Add an assignment')}"><span>${tr('Agregar', 'Add')}</span>${KINDS.map((kind) => `<a class="adm-btn ghost sm" href="${newWorkLink(course, kind)}">${icon(kind)}${kindName(kind)}</a>`).join('')}</div>`;
}

// ---------- Editor ----------

// Una tarea nueva, con los valores de entrada de cada tipo.
export const blankWork = (kind) => ({
    id: null, kind, status: 'draft', title_es: '', title_en: '', instructions_es: '', instructions_en: '', lesson_id: null, due_kind: 'none', due_on: null, due_days: null, accept_late: true,
    attempts: kind === 'quiz' ? 3 : null, pass_grade: null, show_answers: 'exhausted', allow_text: kind === 'written' || kind === 'field', allow_files: kind === 'written' || kind === 'field', file_types: kind === 'field' ? [...PHOTO_EXTENSIONS, 'pdf'] : [], questions: [], rubric: [], delivered: 0, drafts: 0
});

// Los archivos se eligen por familia: nadie piensa en «odt».
export const FILE_GROUPS = [
    ['fotos', tr('Fotos (JPG, PNG, WebP)', 'Photos (JPG, PNG, WebP)'), PHOTO_EXTENSIONS], ['pdf', 'PDF', ['pdf']], ['documentos', tr('Documentos (Word, OpenDocument, texto)', 'Documents (Word, OpenDocument, text)'), ['doc', 'docx', 'odt', 'txt']],
    ['hojas', tr('Hojas de cálculo (Excel, CSV)', 'Spreadsheets (Excel, CSV)'), ['xls', 'xlsx', 'ods', 'csv']], ['laminas', tr('Presentaciones (PowerPoint)', 'Slides (PowerPoint)'), ['ppt', 'pptx']]
];
export const typesOfGroups = (groups) => { const types = FILE_GROUPS.filter(([key]) => groups.includes(key)).flatMap(([, , list]) => list); return types.length === FILE_EXTENSIONS.length ? [] : types; };

export const MODES = [['en', 'English'], ['es', 'Español'], ['both', tr('Los dos', 'Both')]];
// Los textos y las tarjetas no cuentan como campos del formulario (apuntan a uno que no existe): se dibujan una y otra vez, y al abrir
// una tarjeta parecería que se cambió algo. Lo que llevan escrito va en el campo oculto del formulario.
const LOOSE = 'form="work-loose"';
const languages = (mode) => (mode === 'both' ? ['en', 'es'] : [mode]);
const LANGUAGE = { en: tr('inglés', 'English'), es: tr('español', 'Spanish') };
const other = (language) => (language === 'en' ? 'es' : 'en');

// Un texto en los idiomas que se están escribiendo. Si falta en uno, su campo muestra en gris lo que se escribió en el otro.
// `scope`: dónde se guarda (atributos data-… que lee el controlador). `name`: solo los de la tarea, que van en el formulario.
function textField(row, key, label, mode, { rows = 0, max, scope = '', named = false, hint = '', attrs = '' } = {}) {
    return languages(mode).map((language) => {
        const value = row[`${key}_${language}`] ?? '';
        const twin = row[`${key}_${other(language)}`] ?? '';
        const common = `${LOOSE} ${named ? `name="${key}_${language}"` : ''} data-text="${key}_${language}" ${scope} lang="${language}" maxlength="${max}" placeholder="${esc(!value && twin ? twin : hint)}" ${attrs}`;
        return `<label class="adm-field${!value && twin ? ' is-pending' : ''}"><span>${label}${mode === 'both' ? ` (${LANGUAGE[language]})` : ''}</span>${rows ? `<textarea rows="${rows}" ${common}>${esc(value)}</textarea>` : `<input type="text" value="${esc(value)}" autocomplete="off" ${common}>`}</label>`;
    }).join('');
}

// Lo que falta en cada idioma, junto al botón de cada uno.
export function languageBar(work, mode) {
    const missing = untranslated(workTexts(work));
    const total = missing.es + missing.en;
    const note = total ? ['es', 'en'].filter((language) => missing[language]).map((language) => tr(`${missing[language] === 1 ? 'Falta 1 texto' : `Faltan ${missing[language]} textos`} en ${LANGUAGE[language]}`, `${plural(missing[language], 'text', 'texts')} missing in ${LANGUAGE[language]}`)).join(' · ') : '';
    return `<span class="work-langs-label" id="work-langs-label">${tr('Escribir en', 'Write in')}</span><div class="adm-switch" role="group" aria-labelledby="work-langs-label">${MODES.map(([key, name]) => `<button type="button" data-mode="${key}" aria-pressed="${key === mode}"${key === 'both' ? '' : ` lang="${key}"`}>${name}${missing[key] ? `<i title="${tr('faltan', 'missing')}">${missing[key]}</i>` : ''}</button>`).join('')}</div>
        <p class="adm-muted adm-small" role="status">${note ? `${note}. ${tr('Mientras falte, se lee en el otro idioma.', 'Until then, people read it in the other language.')}` : tr('Con un idioma basta para publicar.', 'One language is enough to publish.')}</p>`;
}

// ---------- Preguntas ----------

const OPTION_TYPES = ['single', 'multiple'];
const TYPE_ICON = { single: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/>', multiple: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="m8.3 12.2 2.6 2.6 4.8-5.3"/>', boolean: '<path d="m3.5 12.5 3 3 5-6M14.5 9.500l6 6M20.5 9.500l-6 6"/>', short: '<rect x="3.5" y="8" width="17" height="8" rx="2"/><path d="M7 12h4"/>', open: '<path d="M4 6.500h16M4 11h16M4 15.500h9"/>', scale: '<path d="M4 12h16"/><circle cx="4" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="20" cy="12" r="1.5"/>' };
const typeIcon = (type) => `<svg class="adm-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TYPE_ICON[type]}</svg>`;
// En un cuestionario nada es correcto: «Varias correctas» se llama de otra manera.
const typeName = (type, kind = 'quiz') => (type === 'multiple' && kind === 'questionnaire' ? tr('Varias opciones', 'Several options') : pick(QUESTION_NAMES[type]));

// Lo que le falta a una pregunta para publicarla, ya en palabras.
export const questionIssues = (question, kind) => questionProblems(cleanQuestions([question], kind), kind).filter((item) => item.question && item.code !== 'points_none').map((item) => problemText(item.code, lang()));

// Los avisos del encabezado de una tarjeta: se actualizan al escribir, sin volver a dibujarla.
export function questionMarks(question, kind) {
    const issues = questionIssues(question, kind);
    const missing = untranslated(questionTexts(question));
    return `${issues.length ? `<span class="adm-badge warn" title="${esc(issues.join(' '))}">${tr('Incompleta', 'Incomplete')}</span>` : ''}${['es', 'en'].filter((language) => missing[language]).map((language) => `<span class="adm-badge">${tr(`Falta ${LANGUAGE[language]}`, `${LANGUAGE[language]} missing`)}</span>`).join('')}${kind === 'quiz' ? `<span class="work-q-points">${pointsText(question.points || 0)}</span>` : question.required ? '' : `<span class="work-q-points">${tr('opcional', 'optional')}</span>`}`;
}
export const questionTitle = (question) => { const text = inLang(question, 'text'); return text ? esc(text) : `<span class="adm-muted">${tr('Pregunta sin escribir', 'Question not written yet')}</span>`; };

function optionRow(question, option, index, mode, kind) {
    const quiz = kind === 'quiz';
    const scope = `data-option="${esc(option.id)}"`;
    return `<li data-option-row="${esc(option.id)}">${quiz ? `<label class="work-right" title="${tr('Es correcta', 'It’s correct')}"><input ${LOOSE} type="${question.type === 'single' ? 'radio' : 'checkbox'}" name="right-${esc(question.id)}" data-right="${esc(option.id)}" ${option.correct ? 'checked' : ''}><span class="sr-only">${tr(`La opción ${index + 1} es correcta`, `Option ${index + 1} is correct`)}</span></label>` : `<span class="work-letter" aria-hidden="true">${String.fromCharCode(65 + index)}</span>`}
        <div class="work-pair">${languages(mode).map((language) => {
        const twin = option[`text_${other(language)}`] ?? '';
        const value = option[`text_${language}`] ?? '';
        return `<input ${LOOSE} type="text" data-text="text_${language}" ${scope} lang="${language}" maxlength="${LIMITS.option}" autocomplete="off" value="${esc(value)}" placeholder="${esc(!value && twin ? twin : tr(`Opción ${index + 1}`, `Option ${index + 1}`))}" aria-label="${tr(`Opción ${index + 1}, en ${LANGUAGE[language]}`, `Option ${index + 1}, in ${LANGUAGE[language]}`)}">`;
    }).join('')}</div>
        <button class="adm-btn ghost sm work-x" type="button" data-unoption="${esc(option.id)}" ${question.options.length <= 2 ? 'disabled' : ''} aria-label="${tr(`Quitar la opción ${index + 1}`, `Remove option ${index + 1}`)}">${icon('quitar')}</button></li>`;
}

function answerPart(question, mode, kind) {
    const quiz = kind === 'quiz';
    if (OPTION_TYPES.includes(question.type)) return `<div class="work-answers"><p class="adm-label">${tr('Opciones', 'Options')}${quiz ? `<small>${question.type === 'single' ? tr('Marca la correcta', 'Mark the correct one') : tr('Marca todas las correctas', 'Mark all the correct ones')}</small>` : ''}</p>
        <ol>${question.options.map((option, index) => optionRow(question, option, index, mode, kind)).join('')}</ol>
        ${question.options.length < LIMITS.options ? `<button class="adm-btn ghost sm" type="button" data-add-option>${icon('nuevo')}${tr('Agregar opción', 'Add option')}</button>` : ''}</div>`;
    if (question.type === 'boolean') return quiz ? `<div class="work-answers" role="radiogroup" aria-label="${tr('Respuesta correcta', 'Correct answer')}"><p class="adm-label">${tr('Respuesta correcta', 'Correct answer')}</p><div class="work-bool">${[[true, tr('Verdadero', 'True')], [false, tr('Falso', 'False')]].map(([value, text]) => `<label class="adm-check"><input ${LOOSE} type="radio" name="right-${esc(question.id)}" data-bool="${value}" ${question.answer === value ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div></div>` : '';
    if (question.type === 'short') return quiz ? `<label class="adm-field"><span>${tr('Respuestas válidas, una por renglón', 'Accepted answers, one per line')}</span><textarea ${LOOSE} rows="3" data-accepted>${esc(question.accepted.join('\n'))}</textarea><small>${tr('No importan las mayúsculas ni los acentos. Escribe aquí las de los dos idiomas.', 'Capital letters and accents don’t matter. Include the answers in both languages.')}</small></label>` : `<p class="adm-muted adm-small">${tr('Quien responde escribe unas pocas palabras.', 'People write a few words.')}</p>`;
    if (question.type === 'scale') return `<div class="work-answers"><p class="adm-label">${tr('Qué significa cada extremo', 'What each end means')}</p><div class="work-pair is-ends">${textField(question, 'low', '1', mode, { max: LIMITS.scaleLabel, hint: tr('Poca', 'Not very') })}${textField(question, 'high', '5', mode, { max: LIMITS.scaleLabel, hint: tr('Mucha', 'Very') })}</div></div>`;
    return `<p class="adm-muted adm-small">${quiz ? tr('La lee y la califica el equipo: el quiz queda «En revisión» hasta entonces.', 'The team reads and grades it: the quiz stays “In review” until then.') : tr('Quien responde escribe con sus palabras.', 'People answer in their own words.')}</p>`;
}

// Una pregunta en su tarjeta: plegada muestra lo que hay que saber; abierta, todo lo que se escribe.
export function questionCard(question, index, total, { mode, kind, open = false }) {
    const label = tr(`la pregunta ${index + 1}`, `question ${index + 1}`);
    return `<li class="work-q${open ? ' is-open' : ''}" data-id="${esc(question.id)}">
        <div class="work-q-head"><span class="work-grip" data-grip title="${tr('Arrastra para ordenar', 'Drag to reorder')}" aria-hidden="true">${icon('mover')}</span>
            <button class="work-q-open" type="button" data-toggle aria-expanded="${open}"><span class="work-q-n">${index + 1}</span><span class="work-q-type" title="${typeName(question.type, kind)}">${typeIcon(question.type)}<span class="sr-only">${typeName(question.type, kind)}: </span></span><span class="work-q-text" data-q-title>${questionTitle(question)}</span></button>
            <span class="work-q-marks" data-q-marks>${questionMarks(question, kind)}</span>
            <span class="work-q-tools"><button class="adm-btn ghost sm" type="button" data-shift="-1" ${index === 0 ? 'disabled' : ''} aria-label="${tr('Subir', 'Move up')} ${label}" title="${tr('Subir', 'Move up')}">${icon('subir')}</button><button class="adm-btn ghost sm" type="button" data-shift="1" ${index === total - 1 ? 'disabled' : ''} aria-label="${tr('Bajar', 'Move down')} ${label}" title="${tr('Bajar', 'Move down')}">${icon('bajar')}</button><button class="adm-btn ghost sm" type="button" data-copy-q ${total >= LIMITS.questions ? 'disabled' : ''} aria-label="${tr('Duplicar', 'Duplicate')} ${label}" title="${tr('Duplicar', 'Duplicate')}">${icon('duplicar')}</button><button class="adm-btn ghost sm" type="button" data-remove-q aria-label="${tr('Quitar', 'Remove')} ${label}" title="${tr('Quitar', 'Remove')}">${icon('quitar')}</button></span></div>
        ${open ? `<div class="work-q-body">
            <div class="work-q-first"><label class="adm-field"><span>${tr('Tipo', 'Type')}</span><select ${LOOSE} data-type>${typesFor(kind).map((type) => `<option value="${type}"${type === question.type ? ' selected' : ''}>${typeName(type, kind)}</option>`).join('')}</select></label>${kind === 'quiz' ? `<label class="adm-field is-short"><span>${tr('Puntos', 'Points')}</span><input ${LOOSE} type="number" min="0" max="${LIMITS.points}" step="0.5" inputmode="decimal" data-points value="${esc(question.points)}"></label>` : `<label class="adm-check"><input ${LOOSE} type="checkbox" data-required ${question.required ? 'checked' : ''}><span>${tr('Obligatoria', 'Required')}</span></label>`}</div>
            <div class="work-pair">${textField(question, 'text', tr('Pregunta', 'Question'), mode, { rows: 2, max: LIMITS.question })}</div>
            ${answerPart(question, mode, kind)}
            ${kind === 'quiz' ? `<div class="work-pair">${textField(question, 'explain', tr('Explicación, opcional', 'Explanation, optional'), mode, { rows: 2, max: LIMITS.explain, hint: tr('Se lee junto con la respuesta correcta', 'Shown along with the correct answer') })}</div>` : ''}</div>` : ''}</li>`;
}

// `removed`: la que se acaba de quitar, para poder deshacerlo.
export function questionsPart(work, mode, opened, removed = null) {
    const { questions, kind } = work;
    const full = questions.length >= LIMITS.questions;
    const size = questions.length ? `${questionsText(questions.length)}${kind === 'quiz' ? ` · ${pointsText(totalPoints(questions))}` : ''}` : '';
    return `<div class="adm-row-between"><h2>${tr('Preguntas', 'Questions')}${size ? ` <span class="adm-count-soft" data-q-size>${size}</span>` : ''}</h2>${questions.length > 1 ? `<button class="adm-link adm-small" type="button" data-fold="${opened.size ? 'close' : 'open'}">${opened.size ? tr('Plegar todas', 'Collapse all') : tr('Abrir todas', 'Expand all')}</button>` : ''}</div>
        ${questions.length ? `<ol class="work-qs">${questions.map((question, index) => questionCard(question, index, questions.length, { mode, kind, open: opened.has(question.id) })).join('')}</ol>` : `<p class="work-none">${tr('Elige con qué tipo de pregunta empezar, o pega las que ya tengas escritas en un documento.', 'Choose the type of question to start with, or paste the ones you already have in a document.')}</p>`}
        ${removed ? `<p class="work-undo" role="status"><span>${tr('Quitaste', 'Removed')}: ${questionTitle(removed)}</span><button class="adm-link" type="button" data-undo>${tr('Deshacer', 'Undo')}</button></p>` : ''}
        ${full ? `<p class="adm-muted adm-small">${tr(`Llegaste al máximo de ${LIMITS.questions} preguntas.`, `You’ve reached the limit of ${LIMITS.questions} questions.`)}</p>` : `<p class="adm-label">${tr('Agregar una pregunta', 'Add a question')}</p><div class="work-types" role="group" aria-label="${tr('Agregar una pregunta', 'Add a question')}">${typesFor(kind).map((type) => `<button type="button" data-add="${type}">${typeIcon(type)}<span>${typeName(type, kind)}</span></button>`).join('')}<button type="button" class="is-paste" data-paste>${icon('pegar')}<span>${tr('Pegar varias', 'Paste several')}</span></button></div>
        <p class="adm-muted adm-small work-keys">${tr('<kbd>Enter</kbd> en una opción pasa a la siguiente. <kbd>Ctrl</kbd> <kbd>Enter</kbd> agrega otra pregunta del mismo tipo.', '<kbd>Enter</kbd> in an option goes to the next one. <kbd>Ctrl</kbd> <kbd>Enter</kbd> adds another question of the same type.')}</p>`}`;
}

// ---------- Lo que se entrega (trabajo escrito y actividad de campo) ----------

function deliveryPart(work) {
    const chosen = (list) => !work.file_types.length || list.some((ext) => work.file_types.includes(ext));
    return `<h2>${tr('Qué se entrega', 'What people hand in')}</h2><div class="work-delivery">
        <label class="adm-check"><input type="checkbox" name="allow_text" ${work.allow_text ? 'checked' : ''}><span>${tr('Un texto escrito en el campus', 'A text written in the campus')}<small>${tr('Con contador de palabras y guardado automático.', 'With a word count and automatic saving.')}</small></span></label>
        <label class="adm-check"><input type="checkbox" name="allow_files" ${work.allow_files ? 'checked' : ''}><span>${tr('Archivos', 'Files')}<small>${tr(`Hasta ${LIMITS.files}, de 20 MB cada uno.`, `Up to ${LIMITS.files}, 20 MB each.`)}</small></span></label></div>
        <fieldset class="work-files" data-files ${work.allow_files ? '' : 'hidden'}><legend class="adm-label">${tr('Tipos de archivo que se aceptan', 'File types people can upload')}</legend>${FILE_GROUPS.map(([key, name, list]) => `<label class="adm-check"><input type="checkbox" data-files-of="${key}" ${chosen(list) ? 'checked' : ''}><span>${name}</span></label>`).join('')}</fieldset>`;
}

// ---------- Rúbrica ----------

export const rubricTotal = (rubric) => plural(totalPoints(rubric.map((item) => ({ points: Number(item.points) || 0 }))), ...tr(['punto', 'puntos'], ['point', 'points']));
export function rubricPart(work) {
    const rubric = work.rubric ?? [];
    return `<div class="adm-row-between"><h2>${tr('Rúbrica', 'Rubric')}</h2>${rubric.length ? `<span class="adm-muted adm-small" data-rubric-total>${rubricTotal(rubric)}</span>` : ''}</div>
        <p class="adm-muted adm-small">${rubric.length ? tr('Al calificar pones los puntos de cada criterio y la nota sale sola, del 0 al 100. La persona la ve antes de entregar.', 'When grading, you give points for each criterion and the grade is worked out from 0 to 100. People see it before they submit.') : tr('Opcional. Sin rúbrica, la nota se pone directamente del 0 al 100.', 'Optional. Without a rubric, you enter the grade directly, from 0 to 100.')}</p>
        ${rubric.length ? `<ol class="work-rubric">${rubric.map((item, index) => `<li data-criterion="${esc(item.id)}"><label class="adm-field"><span>${tr('Criterio (inglés)', 'Criterion (English)')}</span><input data-rubric-key="text_en" lang="en" maxlength="${LIMITS.criterion}" value="${esc(item.text_en)}"></label><label class="adm-field"><span>${tr('Criterio (español)', 'Criterion (Spanish)')}</span><input data-rubric-key="text_es" lang="es" maxlength="${LIMITS.criterion}" value="${esc(item.text_es)}"></label><label class="adm-field"><span>${tr('Puntos', 'Points')}</span><input type="number" data-rubric-key="points" min="1" max="${LIMITS.points}" step="1" inputmode="numeric" value="${esc(item.points)}"></label><button class="adm-btn ghost sm" type="button" data-criterion-off aria-label="${tr('Quitar el criterio', 'Remove criterion')} ${index + 1}">${tr('Quitar', 'Remove')}</button></li>`).join('')}</ol>` : ''}
        ${rubric.length < LIMITS.criteria ? `<button class="adm-btn ghost sm" type="button" data-criterion-add>${tr('Agregar criterio', 'Add criterion')}</button>` : ''}`;
}

// ---------- Estado y ajustes ----------

// Lo que impide publicar: [{ text, question, go }]. `go`: a qué campo lleva.
export function missingOf(work) {
    const list = [];
    if ([work.title_es, work.title_en].every((title) => title.trim().length < 3)) list.push({ text: tr('Escribe un título de al menos 3 letras.', 'Write a title of at least 3 letters.'), go: 'title' });
    const GO = { due_missing: 'due_on', days_missing: 'due_days', answers_never: 'show_answers', delivery_none: 'allow_text' };
    // En la tarjeta una opción vacía no cuenta: aquí tampoco (cleanQuestions la quita).
    for (const { code, question } of assignmentProblems({ ...work, questions: cleanQuestions(work.questions, work.kind) })) list.push({ text: `${question ? `${tr('Pregunta', 'Question')} ${question}: ` : ''}${problemText(code, lang())}`, question, go: GO[code] ?? 'questions' });
    return list;
}

export function statusPart(work, { students, open }) {
    const missing = missingOf(work);
    const [name, tone] = workStatus[work.status];
    const seen = { draft: tr('Solo la ve el equipo.', 'Only the team can see it.'), published: !students ? tr('Todavía nadie tiene este curso.', 'Nobody has this course yet.') : open ? tr(`La ${students === 1 ? 've 1 persona' : `ven ${students} personas`} en su campus.`, `${people(students)} can see it in the campus.`) : tr(`${students === 1 ? 'La verá 1 persona' : `La verán ${students} personas`} cuando abra el curso.`, `${people(students)} will see it when the course opens.`), archived: tr('Ya no recibe entregas. Lo entregado se conserva.', 'It no longer accepts submissions. What was handed in is kept.') }[work.status];
    // El campus no muestra borradores ni las tareas de un curso que no abre.
    const campus = work.status === 'published' && open ? ` <a href="./campus.html#assignment/${encodeURIComponent(work.id)}" target="_blank" rel="noopener">${tr('Verla en el campus', 'View in the campus')}</a>` : '';
    return `<h2>${tr('Estado', 'Status')} ${pill(name, tone)}</h2><p class="adm-small">${seen}${campus}</p>
        ${missing.length ? `<p class="adm-label">${work.status === 'published' ? tr('Falta para poder guardar', 'Needed before saving') : tr('Falta para publicar', 'Needed to publish')}</p><ul class="work-missing">${missing.slice(0, 6).map((item) => `<li><button type="button" data-go="${item.go}" ${item.question ? `data-go-question="${item.question}"` : ''}>${esc(item.text)}</button></li>`).join('')}</ul>${missing.length > 6 ? `<p class="adm-muted adm-small">${tr(`Y ${missing.length - 6} más.`, `And ${missing.length - 6} more.`)}</p>` : ''}` : work.status === 'draft' ? `<p class="work-ready">${icon('listo')}${tr('Lista para publicar', 'Ready to publish')}</p>` : ''}
        ${work.delivered || work.drafts ? `<p class="adm-small work-note">${[work.delivered && `<a href="${esc(queueLink(work.id, 'todas'))}">${plural(work.delivered, ...tr(['entrega', 'entregas'], ['submission', 'submissions']))}</a>`, work.drafts && tr(`${plural(work.drafts, 'persona la empezó', 'personas la empezaron')} y no la entrega`, `${plural(work.drafts, 'person has started it', 'people have started it')} and not handed it in`)].filter(Boolean).join(' · ')}. ${hasQuestions(work.kind) ? tr('Si cambias las preguntas, lo ya entregado queda igual.', 'If you change the questions, what was handed in stays the same.') : ''}</p>` : ''}`;
}

const ATTEMPTS = [['', tr('Sin límite', 'Unlimited')], ...Array.from({ length: LIMITS.attempts }, (_, index) => [String(index + 1), String(index + 1)])];
function settingsPart(work, lessons) {
    const quiz = work.kind === 'quiz';
    return `<h2>${tr('Entrega', 'Hand-in')}</h2><div class="adm-form">
        ${select('lesson_id', tr('Va después de', 'Goes after'), [['', tr('Ninguna clase en especial', 'No lesson in particular')], ...lessons.map((lesson) => [lesson.id, `${lesson.position}. ${inLang(lesson)}`])], work.lesson_id ?? '', { wide: true })}
        ${select('due_kind', tr('Fecha de entrega', 'Due date'), [['none', tr('Sin fecha', 'No due date')], ['date', tr('Un día fijo', 'A set day')], ['days', tr('Días después de obtener el curso', 'Days after getting the course')]], work.due_kind, { wide: true })}
        <div class="wide" data-when="date" ${work.due_kind === 'date' ? '' : 'hidden'}>${field('due_on', tr('Último día', 'Last day'), work.due_on ?? '', { type: 'date', help: tr('Vence al terminar ese día en Costa Rica.', 'It ends at the end of that day in Costa Rica.') })}</div>
        <div class="wide" data-when="days" ${work.due_kind === 'days' ? '' : 'hidden'}>${field('due_days', tr('Cuántos días', 'How many days'), work.due_days ?? '', { type: 'number', attrs: 'min="1" max="365" step="1" inputmode="numeric"', help: tr('Se cuentan desde que cada persona tiene el curso o desde que publicas la tarea, lo que pase después.', 'Counted from when each person gets the course or from when you publish the assignment, whichever is later.') })}</div>
        <label class="adm-check wide" data-late ${work.due_kind === 'none' ? 'hidden' : ''}><input type="checkbox" name="accept_late" ${work.accept_late ? 'checked' : ''}><span>${tr('Recibir entregas tardías, marcadas «Fuera de fecha»', 'Accept late submissions, marked “Late”')}</span></label>
        ${quiz ? `${select('attempts', tr('Intentos', 'Attempts'), ATTEMPTS, work.attempts ?? '', { help: tr('Cuenta la mejor nota.', 'The best grade counts.') })}` : ''}
        ${work.kind === 'questionnaire' ? '' : field('pass_grade', tr('Nota mínima', 'Passing grade'), work.pass_grade ?? '', { type: 'number', attrs: 'min="1" max="100" step="1" inputmode="numeric" placeholder="—"', help: tr('Opcional, de 1 a 100.', 'Optional, 1 to 100.') })}
        ${quiz ? select('show_answers', tr('Mostrar las respuestas correctas', 'Show the correct answers'), [['exhausted', tr('Al usar todos los intentos', 'After the last attempt')], ['never', tr('Nunca', 'Never')]], work.show_answers, { wide: true }) : ''}</div>`;
}

const editorMenu = (work) => (work.id ? rowMenu('tarea', inLang(work), `<button class="adm-btn ghost sm" type="button" data-act="duplicate">${tr('Duplicar', 'Duplicate')}</button>${work.status === 'draft' ? '' : `<button class="adm-btn ghost sm" type="button" data-act="draft">${tr('Pasar a borrador', 'Move back to draft')}</button>`}${work.status === 'archived' ? '' : `<button class="adm-btn ghost sm" type="button" data-act="archive">${tr('Archivar', 'Archive')}</button>`}${work.delivered ? '' : `<button class="adm-btn danger sm" type="button" data-act="delete">${tr('Borrar', 'Delete')}</button>`}`) : '');
export const editorHead = (work, course) => head(inLang(work) || tr(...{ quiz: ['Quiz nuevo', 'New quiz'], questionnaire: ['Cuestionario nuevo', 'New questionnaire'], written: ['Trabajo escrito nuevo', 'New written work'], field: ['Actividad de campo nueva', 'New field activity'] }[work.kind]), `<span class="work-kind-line">${icon(work.kind)}${kindName(work.kind)}</span>`, editorMenu(work), `<a href="#/courses/${encodeURIComponent(course.id)}?section=assignments" data-back>← ${esc(inLang(course))}</a>`);
export const editorFoot = (work) => `<p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-preview>${icon('ver')}${tr('Vista previa', 'Preview')}</button>${work.status === 'published' ? `<button class="adm-btn" type="submit">${tr('Guardar cambios', 'Save changes')}</button>` : `<button class="adm-btn ghost" type="submit">${work.status === 'draft' ? tr('Guardar borrador', 'Save draft') : tr('Guardar cambios', 'Save changes')}</button><button class="adm-btn" type="button" data-publish>${tr('Publicar', 'Publish')}</button>`}`;
export const textsPart = (work, mode) => `<div class="work-pair">${textField(work, 'title', tr('Título', 'Title'), mode, { max: LIMITS.title, named: true })}</div><div class="work-pair">${textField(work, 'instructions', tr('Indicaciones', 'Instructions'), mode, { rows: hasQuestions(work.kind) ? 3 : 8, max: LIMITS.instructions, named: true, hint: hasQuestions(work.kind) ? tr('Opcional: qué conviene repasar antes de empezar', 'Optional: what to review before starting') : tr('Qué hay que hacer, paso a paso, y en qué te vas a fijar al calificar', 'What to do, step by step, and what you’ll look at when grading') })}</div>`;

// `lessons`: las clases del curso; `students`: cuántas personas lo tienen; `open`: si sus clases ya están abiertas.
export function editorPage(work, { course, lessons, students, open, mode, opened = new Set() }) {
    return `<div id="work-head">${editorHead(work, course)}</div>
    <form id="work-form" class="work-editor" novalidate>
        <div class="work-main"><div class="work-langs" id="work-langs">${languageBar(work, mode)}</div>
            <section class="adm-card" id="work-texts">${textsPart(work, mode)}</section>
            <section class="adm-card" id="work-body">${hasQuestions(work.kind) ? questionsPart(work, mode, opened) : deliveryPart(work)}</section>${hasQuestions(work.kind) ? '' : `<section class="adm-card" id="work-rubric">${rubricPart(work)}</section>`}</div>
        <aside class="work-side"><section class="adm-card" id="work-status">${statusPart(work, { students, open })}</section><section class="adm-card" id="work-settings">${settingsPart(work, lessons)}</section></aside>
        <input type="hidden" name="questions" value="">
        <div class="adm-form-foot work-foot">${editorFoot(work)}</div></form>`;
}

// ---------- Pegar varias preguntas ----------

const EXAMPLE = tr(`¿Qué se escribe primero en la página? (2)
* El contexto: fecha, lugar y clima
- Lo que más te gustó
- Las conclusiones
> Sin el contexto no se pueden comparar dos visitas.

Ver charcos demuestra que llovió.
= falso

¿Con qué escribes si puede llover?
= lápiz
= lápiz de grafito`, `What do you write first on the page? (2)
* The context: date, place and weather
- What you liked most
- The conclusions
> Without the context you can’t compare two visits.

Seeing puddles proves that it rained.
= false

What do you write with if it might rain?
= pencil
= graphite pencil`);
const SURVEY_EXAMPLE = tr(`¿Qué tanta seguridad sientes al salir al campo?
1-5: Poca, Mucha

¿Qué parte te cuesta más?
- Anotar el contexto
- Hacer un croquis
- Plantear una pregunta

¿Qué te gustaría repasar?`, `How confident do you feel going out into the field?
1-5: Not very, Very

Which part is hardest for you?
- Writing the context
- Drawing a sketch
- Coming up with a question

What would you like to go over again?`);
export const pasteExample = (kind) => (kind === 'quiz' ? EXAMPLE : SURVEY_EXAMPLE);
export const pasteForm = (kind) => `<form novalidate><h2>${tr('Pegar varias preguntas', 'Paste several questions')}</h2>
    <div class="work-paste"><div><label class="adm-field"><span>${tr('Tus preguntas, con un renglón vacío entre una y otra', 'Your questions, with an empty line between them')}</span><textarea name="text" rows="15" autofocus spellcheck="true" placeholder="${esc(pasteExample(kind))}"></textarea></label><button class="adm-link adm-small" type="button" data-example>${tr('Escribir el ejemplo para probar', 'Fill in the example to try it')}</button></div>
        <div><table class="work-signs"><caption>${tr('Cómo empieza cada renglón', 'How each line starts')}</caption><tbody>${[
        ...(kind === 'quiz' ? [['*', tr('opción correcta (dos o más: «varias correctas»)', 'correct option (two or more: “several correct”)')], ['-', tr('otra opción', 'another option')], ['=', tr('respuesta corta válida, «verdadero» o «falso»', 'accepted short answer, “true” or “false”')], ['>', tr('explicación', 'explanation')], ['(2)', tr('al final de la pregunta: sus puntos', 'at the end of the question: its points')]] : [['-', tr('una opción', 'an option')], ['1-5', tr('escala; después de dos puntos, sus extremos: «1-5: Poca, Mucha»', 'scale; after a colon, its ends: “1-5: Not very, Very”')]]),
        [tr('sin nada', 'nothing'), tr('respuesta abierta', 'open answer')], ['|', tr('separa los dos idiomas: inglés | español', 'separates both languages: English | Spanish')]
    ].map(([sign, text]) => `<tr><th scope="row">${sign}</th><td>${text}</td></tr>`).join('')}</tbody></table><p class="adm-muted adm-small">${tr('También se entienden «a)», «b)», las casillas [x] y «Respuesta: b» de un documento.', 'It also understands “a)”, “b)”, [x] boxes and “Answer: b” from a document.')}</p></div></div>
    <section class="work-found" aria-live="polite" data-found></section>${formFoot(tr('Agregar', 'Add'))}</form>`;

// Lo que se entendió, antes de agregarlo. `room`: cuántas caben todavía.
export function pasteResult(questions, kind, room) {
    if (!questions.length) return `<p class="adm-muted adm-small">${tr('Aquí verás lo que se entendió antes de agregarlo.', 'You’ll see what was understood here before adding it.')}</p>`;
    const over = questions.length > room;
    return `<h3>${tr(`${plural(questions.length, 'pregunta encontrada', 'preguntas encontradas')}`, `${plural(questions.length, 'question', 'questions')} found`)}</h3>${over ? `<p class="adm-error">${tr(`Solo caben ${room} más: una tarea admite ${LIMITS.questions}.`, `Only ${room} more fit: an assignment can have ${LIMITS.questions}.`)}</p>` : ''}
        <ol>${questions.map((question) => { const issues = questionIssues(question, kind); const right = question.options.filter((option) => option.correct).map((option) => inLang(option, 'text')); return `<li>${typeIcon(question.type)}<span><strong>${questionTitle(question)}</strong><small>${typeName(question.type, kind)}${OPTION_TYPES.includes(question.type) ? ` · ${plural(question.options.length, ...tr(['opción', 'opciones'], ['option', 'options']))}` : ''}${right.length ? ` · ${tr('correcta', 'correct')}: ${esc(right.join(', '))}` : question.type === 'boolean' && question.answer !== null ? ` · ${question.answer ? tr('verdadero', 'true') : tr('falso', 'false')}` : question.type === 'short' && question.accepted.length ? ` · ${esc(question.accepted.join(', '))}` : ''}${kind === 'quiz' ? ` · ${pointsText(question.points)}` : ''}</small>${issues.length ? `<em>${esc(issues.join(' '))}</em>` : ''}</span></li>`; }).join('')}</ol>`;
}

// ---------- Vista previa como estudiante ----------

const said = (row, key, language) => row[`${key}_${language}`] || row[`${key}_${other(language)}`] || '';
// Los textos de la vista previa van en el idioma que se está mirando, que puede no ser el del panel: por eso su propio `tr`.
const inLanguage = (language) => (es, en) => (language === 'es' ? es : en);

function previewAnswer(question, language, answer) {
    const tr = inLanguage(language);
    const name = `v-${esc(question.id)}`;
    if (OPTION_TYPES.includes(question.type)) return `<div class="work-choices">${question.options.map((option) => `<label><input type="${question.type === 'single' ? 'radio' : 'checkbox'}" name="${name}" value="${esc(option.id)}" ${[answer].flat().includes(option.id) ? 'checked' : ''}><span>${esc(said(option, 'text', language))}</span></label>`).join('')}</div>`;
    if (question.type === 'boolean') return `<div class="work-choices is-row">${[['true', tr('Verdadero', 'True')], ['false', tr('Falso', 'False')]].map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}" ${String(answer) === value ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div>`;
    if (question.type === 'scale') return `<div class="work-scale"><span>${esc(said(question, 'low', language))}</span>${[1, 2, 3, 4, 5].map((value) => `<label><input type="radio" name="${name}" value="${value}" ${answer === value ? 'checked' : ''}><span>${value}</span></label>`).join('')}<span>${esc(said(question, 'high', language))}</span></div>`;
    const label = tr('Tu respuesta', 'Your answer');
    return question.type === 'short' ? `<input type="text" name="${name}" maxlength="${LIMITS.short}" value="${esc(answer ?? '')}" aria-label="${label}" placeholder="${label}" autocomplete="off">` : `<textarea name="${name}" rows="3" maxlength="${LIMITS.open}" aria-label="${label}" placeholder="${label}">${esc(answer ?? '')}</textarea>`;
}

// La tarea como la ve quien estudia. `answers`: lo que se va probando; `checked`: el resultado de gradeAnswers, o null.
export function previewSheet(work, { language, answers = {}, checked = null, lessons = [] }) {
    const tr = inLanguage(language);
    const questions = cleanQuestions(work.questions, work.kind);
    const lesson = lessons.find((item) => item.id === work.lesson_id);
    const facts = [KIND_NAMES[work.kind][language === 'es' ? 0 : 1], lesson && tr(`Después de la clase ${lesson.position}`, `After lesson ${lesson.position}`), work.kind === 'quiz' && (work.attempts ? tr(`${work.attempts} ${work.attempts === 1 ? 'intento' : 'intentos'}`, `${work.attempts} ${work.attempts === 1 ? 'attempt' : 'attempts'}`) : tr('Intentos sin límite', 'Unlimited attempts')), work.pass_grade && tr(`Se aprueba con ${work.pass_grade}`, `Pass with ${work.pass_grade}`)].filter(Boolean);
    const note = (question) => {
        const result = checked?.results[question.id];
        if (!result) return '';
        const full = questions.find((item) => item.id === question.id);
        const right = full.type === 'boolean' ? tr(full.answer ? 'Verdadero' : 'Falso', full.answer ? 'True' : 'False') : full.type === 'short' ? full.accepted.join(', ') : (full.options ?? []).filter((option) => option.correct).map((option) => said(option, 'text', language)).join(', ');
        const verdict = result.correct === null ? tr('La califica el equipo', 'The team grades it') : result.correct ? tr('Correcta', 'Correct') : tr(`Respuesta correcta: ${right || '—'}`, `Correct answer: ${right || '—'}`);
        return `<div class="work-verdict is-${result.correct === null ? 'team' : result.correct ? 'right' : 'wrong'}"><strong>${esc(verdict)}</strong>${said(full, 'explain', language) ? `<p>${esc(said(full, 'explain', language))}</p>` : ''}</div>`;
    };
    const title = said(work, 'title', language);
    const steps = said(work, 'instructions', language);
    const body = hasQuestions(work.kind) ? questions.length ? `<ol class="work-ask">${questions.map((question, index) => `<li><p class="work-ask-text"><b>${index + 1}</b><span>${esc(said(question, 'text', language)) || `<span class="adm-muted">${tr('Pregunta sin escribir', 'Question not written yet')}</span>`}${work.kind === 'quiz' ? ` <small>${question.points} ${tr(question.points === 1 ? 'punto' : 'puntos', question.points === 1 ? 'point' : 'points')}</small>` : question.required ? '' : ` <small>${tr('opcional', 'optional')}</small>`}</span></p>${previewAnswer(question, language, answers[question.id])}${note(question)}</li>`).join('')}</ol>` : `<p class="adm-muted">${tr('Todavía no hay preguntas.', 'There are no questions yet.')}</p>`
        : `${work.allow_text ? `<textarea rows="6" aria-label="${tr('Tu trabajo', 'Your work')}" placeholder="${tr('Escribe aquí tu trabajo', 'Write your work here')}"></textarea>` : ''}${work.allow_files ? `<div class="work-drop">${icon('entregas')}<span>${tr('Arrastra aquí tus archivos o elígelos', 'Drag your files here or choose them')}</span><small>${FILE_GROUPS.filter(([, , list]) => !work.file_types.length || list.some((ext) => work.file_types.includes(ext))).flatMap(([, , list]) => list).join(', ')}</small></div>` : ''}`;
    return `<article class="work-sheet" lang="${language}"><header><p>${esc(facts.join(' · '))}</p><h3>${esc(title) || `<span class="adm-muted">${tr('Sin título', 'No title')}</span>`}</h3>${steps ? `<div class="work-steps">${esc(steps)}</div>` : ''}</header>${body}
        ${checked ? `<p class="work-grade" role="status">${checked.grade === null ? tr('Queda en revisión: el equipo califica las respuestas abiertas.', 'In review: the team grades the open answers.') : `${tr('Nota', 'Grade')}: <strong>${checked.grade}</strong> · ${checked.points} ${tr('de', 'of')} ${checked.max} ${tr('puntos', 'points')}`}</p>` : ''}</article>`;
}
export const previewBox = (work) => `<div class="adm-dialog-body work-preview"><h2>${tr('Vista previa como estudiante', 'Preview as a student')}</h2>
    <div class="work-preview-bar"><div class="adm-switch" role="group" aria-label="${tr('Idioma de la vista previa', 'Preview language')}">${[['en', 'English'], ['es', 'Español']].map(([key, name]) => `<button type="button" data-see="${key}" lang="${key}" aria-pressed="${key === lang()}">${name}</button>`).join('')}</div><p class="adm-muted adm-small">${tr('Puedes responder para probarla. No se guarda ni se entrega nada.', 'You can answer to try it out. Nothing is saved or handed in.')}</p></div>
    <form data-sheet novalidate></form><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button>${work.kind === 'quiz' && work.questions.length ? `<button class="adm-btn" type="button" data-check>${tr('Ver el resultado', 'See the result')}</button>` : ''}</div></div>`;

