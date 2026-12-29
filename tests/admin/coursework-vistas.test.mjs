// Vistas de las tareas del curso y de las entregas: qué dicen, qué falta para publicar y que todo lo que escriben las personas va escapado.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeAnswers } from '../../site/js/coursework-rules.js';
import { blankQuestion } from '../../site/admin/core/question-text.js';
import { blankWork, courseWorkBlock, dueText, editorPage, languageBar, missingOf, pasteResult, previewSheet, questionCard, statusPart, typesOfGroups, FILE_GROUPS } from '../../site/admin/views/coursework.js';
import { gradeSoFar, queuePage, queueQuery, quizTotal, reviewPage, waited, waitingLine } from '../../site/admin/views/submissions.js';

const evil = '<img src=x onerror=alert(1)>';
const noTags = (html) => assert.doesNotMatch(html, /<img src=x/);
const single = (extra = {}) => ({ ...blankQuestion('single', 'quiz'), text_es: evil, options: [{ id: 'a', text_es: evil, text_en: '', correct: true }, { id: 'b', text_es: 'No', text_en: '', correct: false }], ...extra });
const row = (extra = {}) => ({ id: 't1', course_id: 'campo', kind: 'quiz', status: 'published', title_es: evil, title_en: '', lesson: 2, due_kind: 'none', due_on: null, due_days: null, attempts: 3, points: 6, question_count: 5, people: 1, waiting: 0, average: 83.4, ...extra });

test('el bloque del curso: vacío ofrece los cuatro tipos; con tareas dice cuántas personas entregaron y qué hay por revisar', () => {
    const none = courseWorkBlock({ assignments: [], students: 3 }, 'campo');
    for (const kind of ['quiz', 'questionnaire', 'written', 'field']) assert.ok(none.includes(`assignments/new?type=${kind}`), kind);
    const html = courseWorkBlock({ assignments: [row(), row({ id: 't2', status: 'draft', people: 0, average: null }), row({ id: 't3', kind: 'written', people: 5, waiting: 2, average: null })], students: 3 }, 'campo');
    noTags(html);
    assert.match(html, /1 de 3 personas entregó/);
    assert.match(html, /promedio 83/);
    assert.match(html, /5 personas entregaron/, 'si entregó gente que ya no tiene el curso, no dice «5 de 3»');
    assert.match(html, /href="#\/submissions\?assignment=t3">2 por revisar/);
    assert.equal((html.match(/data-work="publish"/g) ?? []).length, 1, 'publicar solo sale en lo que no está publicado');
    assert.equal((html.match(/data-work="delete"/g) ?? []).length, 1, 'con entregas no se borra: se archiva');
    assert.match(courseWorkBlock(null, 'campo', evil), /Reintentar/);
    noTags(courseWorkBlock(null, 'campo', evil));
});

test('la fecha se dice según el tipo, y una que pasó no dice «vence»', () => {
    assert.equal(dueText({ due_kind: 'none' }), 'Sin fecha de entrega');
    assert.match(dueText({ due_kind: 'date', due_on: '2026-05-10' }, '2026-05-10'), /^Vence el/);
    assert.match(dueText({ due_kind: 'date', due_on: '2026-05-10' }, '2026-05-11'), /^Venció el/);
    assert.equal(dueText({ due_kind: 'days', due_days: 1 }), '1 día después de obtener el curso');
});

test('lo que falta para publicar se dice por pregunta y desaparece al completarlo', () => {
    const work = blankWork('quiz');
    assert.deepEqual(missingOf(work).map((item) => item.go), ['title', 'questions']);
    Object.assign(work, { title_es: 'Aves', questions: [blankQuestion('single', 'quiz')] });
    assert.ok(missingOf(work).length && missingOf(work).every((item) => item.question === 1 && item.text.startsWith('Pregunta 1: ')));
    work.questions = [single()];
    assert.deepEqual(missingOf(work), []);
    // Una opción sin escribir no estorba: no se guarda.
    work.questions[0].options.push({ id: 'c', text_es: '', text_en: '', correct: false });
    assert.deepEqual(missingOf(work), []);
    assert.deepEqual(missingOf({ ...work, due_kind: 'date', due_on: null }).map((item) => item.go), ['due_on']);
    assert.deepEqual(missingOf({ ...blankWork('written'), title_en: 'Page', allow_text: false, allow_files: false }).map((item) => item.go), ['allow_text']);
});

test('una tarea publicada enlaza al campus solo si ahí se ve: ni borradores ni cursos que no abren', () => {
    const work = { ...blankWork('written'), id: 't 1', title_es: 'Mi página' };
    assert.match(statusPart({ ...work, status: 'published' }, { students: 0, open: true }), /href="\.\/campus\.html#assignment\/t%201" target="_blank" rel="noopener">Verla en el campus/);
    for (const [status, open] of [['published', false], ['draft', true], ['archived', true]]) assert.doesNotMatch(statusPart({ ...work, status }, { students: 2, open }), /campus\.html/, `${status}, ${open}`);
});

test('el editor escapa lo escrito, dice cuánto falta en cada idioma y no deja las tarjetas como campos del formulario', () => {
    const work = { ...blankWork('quiz'), id: 't1', title_es: evil, instructions_es: evil, questions: [single()] };
    const html = editorPage(work, { course: { id: 'campo', title_es: 'Campo', title_en: 'Field' }, lessons: [{ id: 'c1', position: 1, title_es: evil, title_en: '' }], students: 2, open: true, mode: 'en', opened: new Set([work.questions[0].id]) });
    noTags(html);
    assert.match(html, /Lista para publicar/);
    assert.match(languageBar(work, 'en'), /Faltan 4 textos en inglés/, '«No» se escribe igual en los dos');
    for (const [field] of html.matchAll(/<(?:input|textarea|select)[^>]*(?:data-text|data-type|data-points|data-right|data-accepted)[^>]*>/g)) assert.match(field, /form="work-loose"/);
    const closed = questionCard(single(), 0, 1, { mode: 'es', kind: 'quiz' });
    assert.doesNotMatch(closed, /<textarea/);
    noTags(closed);
});

test('los archivos se eligen por familia: con todas marcadas se acepta cualquiera', () => {
    assert.deepEqual(typesOfGroups(FILE_GROUPS.map(([key]) => key)), []);
    assert.deepEqual(typesOfGroups(['pdf']), ['pdf']);
});

test('la vista previa sigue su propio idioma y muestra el resultado', () => {
    const work = { ...blankWork('quiz'), title_es: 'Aves', title_en: 'Birds', questions: [single({ text_en: 'Which one?' })] };
    const checked = gradeAnswers(work.questions, { [work.questions[0].id]: 'b' });
    const html = previewSheet(work, { language: 'en', answers: {}, checked });
    noTags(html);
    assert.match(html, /<h3>Birds<\/h3>/);
    assert.match(html, /3 attempts/);
    assert.match(html, /Correct answer: /);
    assert.match(previewSheet(work, { language: 'es' }), /3 intentos/);
});

test('al pegar, se ve lo que se entendió y lo que le falta a cada una', () => {
    const html = pasteResult([single(), blankQuestion('single', 'quiz')], 'quiz', 1);
    noTags(html);
    assert.match(html, /2 preguntas encontradas/);
    assert.match(html, /Solo caben 1 más/);
    assert.match(html, /<em>/);
});

const submission = (extra = {}) => ({ id: 's1', user_id: 'u1', name: evil, email: evil, language: 'en', number: 'SW-1', attempt: 1, status: 'submitted', kind: 'written', title_es: evil, title_en: '', course_id: 'campo', course_title: 'Campo', course_title_en: 'Field', late: true, submitted_at: '2026-05-10T12:00:00.000Z', graded_at: null, grade: null, text: evil, answers: {}, questions: [], marks: {}, feedback: evil, results: null, files: [{ id: 'f1', name: evil, size: 2048, type: 'image/png' }], ...extra });
const detail = (extra = {}, rest = {}) => ({ submission: submission(extra), assignment: { id: 't1', status: 'published', instructions_es: evil, instructions_en: '', pass_grade: 70, lesson: 2 }, history: [], can_review: true, can_return: true, previous: null, next: 's2', ...rest });

test('una entrega: el trabajo escapado, el idioma de la persona y los botones que tocan', () => {
    const html = reviewPage(detail(), { filters: { estado: 'todas' } });
    noTags(html);
    assert.match(html, /en inglés: escribe el comentario en inglés/);
    assert.match(html, /data-return/);
    assert.match(html, /data-save-next/);
    assert.match(html, /#\/submissions\/s2\?status=all/);
    assert.match(html, /Fuera de fecha/);
    const old = reviewPage(detail({}, { can_review: false, can_return: false, history: [{ id: 's9', attempt: 2, status: 'submitted', submitted_at: '2026-05-11T12:00:00.000Z', feedback: evil }] }), {});
    noTags(old);
    assert.match(old, /Hay una versión más nueva/);
    assert.doesNotMatch(old, /id="review-form"/);
    // Quien colabora no recibe el correo ni el enlace a la persona.
    assert.doesNotMatch(reviewPage(detail({ user_id: undefined, email: undefined }), {}), /#\/people|undefined/);
});

test('un quiz con respuesta abierta: puntos, total que cambia al escribir y nada que calificar cuando es automático', () => {
    const questions = [single({ id: 'q1', points: 1 }), { ...blankQuestion('open', 'quiz'), id: 'q2', text_es: 'Explica', points: 3 }];
    const answers = { q1: 'a', q2: evil };
    const quiz = submission({ kind: 'quiz', questions, answers, results: gradeAnswers(questions, answers).results });
    const html = reviewPage(detail(quiz, { can_return: false }), {});
    noTags(html);
    assert.match(html, /por calificar/);
    assert.match(html, /Falta 1 respuesta por calificar/);
    assert.equal(quizTotal(gradeSoFar(quiz, { q2: 2 })), 'Nota: 75 · 3 de 4 puntos');
    const auto = reviewPage(detail({ kind: 'quiz', status: 'graded', grade: 100, graded_at: '2026-05-10T12:00:00.000Z', questions: [questions[0]], answers: { q1: 'a' }, results: gradeAnswers([questions[0]], { q1: 'a' }).results }, { can_return: false }), {});
    assert.match(auto, /Se calificó sola/);
    assert.match(auto, />Guardar comentario</);
});

test('la cola: filtros, vacíos distintos y cuánto lleva esperando', () => {
    assert.deepEqual(queueQuery({ estado: 'raro' }).status, 'pending');
    const totals = { pending: 1, returned: 0, graded: 4, all: 5 };
    const html = queuePage({ data: { submissions: [{ ...submission(), files: 2 }], total: 1, page: 1, pages: 1, totals }, filters: { tarea: 't1' }, assignment: { title_es: evil } });
    noTags(html);
    assert.match(html, /2 archivos/);
    const nothing = (counts, filters) => queuePage({ data: { submissions: [], total: 0, page: 1, pages: 1, totals: counts }, filters });
    assert.match(nothing({ ...totals, pending: 0 }, {}), /No queda nada por revisar/);
    assert.match(nothing({ pending: 0, returned: 0, graded: 0, all: 0 }, {}), /Todavía no hay entregas/);
    assert.match(nothing(totals, { estado: 'devueltas' }), /No hay entregas en este estado/);
    const now = Date.parse('2026-05-12T12:00:00.000Z');
    assert.deepEqual(['2026-05-12T08:00:00.000Z', '2026-05-11T08:00:00.000Z', '2026-05-08T12:00:00.000Z'].map((iso) => waited(iso, now)), ['espera desde hoy', 'espera hace 1 día', 'espera hace 4 días']);
    assert.match(waitingLine({ pending: 1, oldest: null }), /1 entrega espera revisión/);
});
