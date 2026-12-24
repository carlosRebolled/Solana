// Reglas de las tareas (site/js/coursework-rules.js): preguntas, nota, fecha de entrega y cómo va cada persona. Las mismas cuentas
// valen para el servidor, la demostración y las pantallas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../../../site/js/coursework-rules.js';

const { cleanQuestions, questionProblems, assignmentProblems, publicQuestions, cleanAnswers, gradeAnswers, dueOn, dueAt, isPast, progressOf, revealed, cleanFileName, fileProblem, countWords, normal, deliveryProblem, solutions } = rules;

const quizQuestions = () => cleanQuestions([
    { id: 'a', type: 'single', text_es: '¿Qué va primero?', points: 2, options: [{ id: 'x', text_es: 'El contexto', correct: true }, { id: 'y', text_es: 'La conclusión' }], explain_es: 'Primero el contexto.' },
    { id: 'b', type: 'multiple', text_en: 'What do you bring?', points: 3, options: [{ id: 'm', text_en: 'Water', correct: true }, { id: 'n', text_en: 'Food for animals' }, { id: 'o', text_en: 'Rain gear', correct: true }] },
    { id: 'c', type: 'boolean', text_es: '«Llovió de noche» es una observación.', points: 1, answer: false },
    { id: 'd', type: 'short', text_es: '¿Con qué escribes?', points: 2, accepted: ['lápiz', 'Lápiz de grafito', 'pencil'] },
    { id: 'e', type: 'open', text_es: 'Explica por qué.', points: 2 }
], 'quiz');
const right = { a: 'x', b: ['o', 'm'], c: false, d: ' LAPIZ. ', e: 'Porque sí' };
const assignment = (extra = {}) => ({ id: 't1', course_id: 'campo', kind: 'quiz', status: 'published', position: 1, title_es: 'T', title_en: 'T', due_kind: 'none', due_on: null, due_days: null, accept_late: 1, attempts: null, pass_grade: null, show_answers: 'submit', allow_text: 1, allow_files: 1, file_types: [], questions: quizQuestions(), questions_version: 1, published_at: '2026-12-01T18:00:00.000Z', ...extra });
const sent = (attempt, extra = {}) => ({ id: `s${attempt}`, attempt, status: 'graded', grade: 50, points: 5, late: 0, submitted_at: `2026-12-1${attempt}T18:00:00.000Z`, graded_at: `2026-12-1${attempt}T18:00:00.000Z`, answers: {}, marks: {}, questions: quizQuestions(), body: '', feedback: '', ...extra });

test('preguntas: se guardan solo con su forma, en los dos idiomas y con un identificador que no se repite', () => {
    const [first, second, third] = cleanQuestions([
        { id: 'a', type: 'single', text_es: ' Una ', extra: '<x>', options: [{ id: 'o1', text_es: 'Sí', correct: true, secreto: 1 }, { text_es: 'No' }, { text_es: '   ' }], points: '2.5' },
        { id: 'a', type: 'nada', text_en: 'Two', points: -4 }, { id: '__proto__', type: 'scale', text_es: 'x', points: 9 }, 'texto', null
    ], 'quiz');
    assert.deepEqual(first, { id: 'a', type: 'single', text_es: 'Una', text_en: 'Una', points: 2.5, required: false, explain_es: '', explain_en: '', options: [{ id: 'o1', text_es: 'Sí', text_en: 'Sí', correct: true }, { id: 'o2', text_es: 'No', text_en: 'No', correct: false }] });
    assert.deepEqual([second.id, second.type, second.text_es, second.points], ['q1', 'single', 'Two', 0]);
    assert.equal(third.id, 'q2');
    assert.deepEqual([cleanQuestions('x', 'quiz'), cleanQuestions([{ type: 'open' }], 'written')], [[], []]);
    // En un cuestionario no hay respuesta correcta que guardar.
    const [own] = cleanQuestions([{ type: 'single', text_es: 'x', options: [{ text_es: 'a', correct: true }, { text_es: 'b' }], points: 5 }], 'questionnaire');
    assert.deepEqual([own.points, own.required, own.options.some((option) => option.correct)], [0, true, false]);
});

test('preguntas: qué impide publicar, y en cuál', () => {
    const problems = (items, kind = 'quiz') => questionProblems(cleanQuestions(items, kind), kind).map(({ code, question }) => `${question ?? '-'}:${code}`);
    assert.deepEqual(problems([]), ['-:questions_none']);
    assert.deepEqual(questionProblems(quizQuestions(), 'quiz'), []);
    assert.deepEqual(problems([{ type: 'open', text_es: 'a' }, { type: 'single', options: [{ text_es: 'a' }] }]), ['2:text', '2:options_few', '2:correct_none']);
    assert.deepEqual(problems([{ type: 'single', text_es: 'a', options: [{ text_es: 'Sí', correct: true }, { text_es: 'si', correct: true }] }]), ['1:options_same', '1:correct_many']);
    assert.deepEqual(problems([{ type: 'single', text_es: 'a', options: [{ text_es: '+', correct: true }, { text_es: '?' }] }]), [], 'dos signos distintos no son la misma opción');
    assert.deepEqual(problems([{ type: 'boolean', text_es: 'a' }, { type: 'short', text_es: 'b', accepted: [' ', '...'] }, { type: 'scale', text_es: 'c' }]), ['1:correct_none', '2:accepted_none', '3:type']);
    assert.deepEqual(problems([{ type: 'open', text_es: 'a', points: 0 }]), ['-:points_none']);
    assert.deepEqual(problems(Array(41).fill({ type: 'open', text_es: 'a' })), ['-:questions_many']);
    assert.deepEqual(problems([{ type: 'scale', text_es: 'a' }, { type: 'boolean', text_es: 'b' }], 'questionnaire'), []);
    const of = (extra) => assignmentProblems(assignment(extra)).map(({ code }) => code);
    assert.deepEqual(of({ due_kind: 'date' }), ['due_missing']);
    assert.deepEqual(of({ due_kind: 'days', show_answers: 'exhausted' }), ['days_missing', 'answers_never']);
    assert.deepEqual(of({ show_answers: 'exhausted', attempts: 2 }), []);
    assert.deepEqual(of({ kind: 'written', questions: [], allow_text: 0, allow_files: 0 }), ['delivery_none']);
    for (const [es, en] of Object.values(rules.PROBLEMS)) assert.ok(es && en && es !== en);
});

test('antes de entregar no viaja ninguna pista de la respuesta correcta', () => {
    const text = JSON.stringify(publicQuestions(quizQuestions()));
    assert.doesNotMatch(text, /correct|accepted|answer|explain|contexto\."|lápiz/i);
    assert.deepEqual(publicQuestions([{ ...quizQuestions()[2], nuevo_secreto: 1 }]), [{ id: 'c', type: 'boolean', text_es: '«Llovió de noche» es una observación.', text_en: '«Llovió de noche» es una observación.', points: 1, required: false }]);
});

test('respuestas: solo quedan las que corresponden a una pregunta y a su tipo', () => {
    const questions = quizQuestions();
    assert.deepEqual(cleanAnswers(questions, { a: 'nada', b: ['m', 'm', 'zzz'], c: 'false', d: '  hola ', e: 5, otra: 'x' }), { b: ['m'], d: 'hola', e: '5' });
    assert.deepEqual([cleanAnswers(questions, null), cleanAnswers(questions, ['x']), cleanAnswers(questions, 'x')], [{}, {}, {}]);
    const scale = cleanQuestions([{ id: 's', type: 'scale', text_es: 'x' }], 'questionnaire');
    assert.deepEqual([1, 5, 0, 6, 2.5, '3'].map((value) => cleanAnswers(scale, { s: value }).s), [1, 5, undefined, undefined, undefined, undefined]);
    assert.deepEqual(cleanAnswers(cleanQuestions([{ id: 'toString', type: 'open', text_es: 'x' }], 'quiz'), {}), {}, 'un nombre heredado no es una respuesta');
    assert.equal(cleanAnswers(questions, { d: 'x'.repeat(5000) }).d.length, 200);
});

test('nota: las automáticas se califican solas y las abiertas esperan al equipo', () => {
    const questions = quizQuestions();
    const first = gradeAnswers(questions, cleanAnswers(questions, right));
    assert.deepEqual([first.points, first.max, first.grade, first.pending], [8, 10, null, ['e']]);
    const done = gradeAnswers(questions, right, { e: 1.5, a: 0 });
    assert.deepEqual([done.points, done.grade, done.pending], [9.5, 95, []], 'los puntos del equipo no cambian una automática');
    assert.equal(gradeAnswers(questions, right, { e: 99 }).points, 10, 'nunca más de lo que vale');
    assert.equal(gradeAnswers(questions, right, { e: -5 }).points, 8);
    const blank = gradeAnswers(questions, { a: 'y' });
    assert.deepEqual([blank.points, blank.grade, blank.pending], [0, 0, []], 'una abierta en blanco no espera a nadie');
    // En «varias correctas» cuenta entera o no cuenta.
    for (const answer of [['m'], ['m', 'n', 'o'], []]) assert.equal(gradeAnswers(questions, { b: answer }).results.b.points, 0);
    assert.deepEqual(gradeAnswers(questions, { c: undefined }).results.c, { correct: false, points: 0, max: 1 });
    assert.equal(gradeAnswers(cleanQuestions([1, 2, 3].map((n) => ({ id: `n${n}`, type: 'boolean', text_es: 'x', answer: true, points: 1 })), 'quiz'), { n1: true, n2: true }).grade, 67);
});

test('respuesta corta: sin importar mayúsculas, acentos, signos ni espacios', () => {
    for (const text of ['LÁPIZ', ' lapiz ', '¡Lápiz!', '«lápiz».', 'lápiz  de   grafito', 'Pencil']) assert.equal(gradeAnswers(quizQuestions(), { d: text }).results.d.correct, true, text);
    for (const text of ['pluma', 'lapices', '', '...']) assert.equal(gradeAnswers(quizQuestions(), { d: text }).results.d.correct, false, text);
    assert.equal(normal('Don’t'), normal("don't"));
});

test('fecha: vence al terminar el día en Costa Rica', () => {
    const fixed = assignment({ due_kind: 'date', due_on: '2026-12-24' });
    assert.equal(dueOn(fixed), '2026-12-24');
    assert.equal(dueAt('2026-12-24'), '2026-12-25T06:00:00.000Z');
    assert.deepEqual([isPast('2026-12-24', '2026-12-25T05:59:59.999Z'), isPast('2026-12-24', '2026-12-25T06:00:00.000Z'), isPast(null)], [false, true, false]);
    assert.equal(dueAt('2026-12-31'), '2027-01-01T06:00:00.000Z');
});

test('fecha: «N días» cuenta desde obtener el curso, nunca antes de publicar la tarea ni de que abran las clases', () => {
    const days = assignment({ due_kind: 'days', due_days: 7 });
    assert.equal(dueOn(days, { granted: '2026-12-10T05:00:00.000Z' }), '2026-12-16', 'a las 11 de la noche del 9 en Costa Rica');
    assert.equal(dueOn(days, { granted: '2026-06-01T12:00:00.000Z' }), '2026-12-08', 'quien compró hace meses no la recibe ya vencida');
    assert.equal(dueOn(days, { granted: '2026-12-10T12:00:00.000Z', opens: '2027-01-30' }), '2027-02-06');
    assert.equal(dueOn({ ...days, published_at: null }, {}), null);
    assert.equal(dueOn({ ...days, due_days: null }, { granted: '2026-12-10T12:00:00.000Z' }), null);
});

test('cómo va: cada estado, qué cuenta como pendiente y por qué no se puede entregar', () => {
    const now = '2026-12-20T18:00:00.000Z';
    const quiz = assignment({ attempts: 2, pass_grade: 70 });
    const see = (task, rows, extra = {}) => { const { state, pending, can, reason, left, grade, passed, late } = progressOf(task, rows, { granted: '2026-12-01T12:00:00.000Z', now, ...extra }); return { state, pending, can, reason, left, grade, passed, late }; };
    const draft = { id: 'd', attempt: 9, status: 'draft' };
    assert.deepEqual(see(quiz, []), { state: 'todo', pending: true, can: true, reason: null, left: 2, grade: null, passed: null, late: false });
    assert.deepEqual(see(quiz, [draft]).state, 'draft');
    assert.deepEqual(see(quiz, [sent(1)]), { state: 'graded', pending: false, can: true, reason: null, left: 1, grade: 50, passed: false, late: false });
    // Vale la mejor nota, no la última.
    assert.deepEqual(see(quiz, [sent(1, { grade: 90 }), sent(2, { grade: 40 })]), { state: 'graded', pending: false, can: false, reason: 'attempts', left: 0, grade: 90, passed: true, late: false });
    assert.equal(see(quiz, [sent(1), sent(2), draft]).can, true, 'un intento empezado se puede terminar');
    assert.deepEqual([see(quiz, [sent(1, { status: 'submitted', grade: null })]).state, see(quiz, [sent(1), sent(2, { status: 'submitted', grade: null })]).state], ['submitted', 'graded']);

    const work = assignment({ kind: 'written', questions: [], due_kind: 'date', due_on: '2026-12-18' });
    assert.deepEqual([see(work, []).late, see(work, []).can, see(work, []).pending], [true, true, true], 'tarde, pero se recibe');
    const strict = { ...work, accept_late: 0 };
    assert.deepEqual([see(strict, []).reason, see(strict, []).pending, see(strict, [sent(1, { status: 'submitted', grade: null })]).reason], ['late', false, 'late']);
    assert.deepEqual([see(strict, [sent(1, { status: 'returned', grade: null })]).can, see(strict, [sent(1, { status: 'returned', grade: null })]).pending], [true, true], 'lo devuelto se puede volver a entregar');
    assert.deepEqual([see(work, [sent(1)]).reason, see(work, [sent(1, { status: 'submitted', grade: null })]).can], ['reviewed', true]);
    assert.equal(see({ ...work, status: 'archived' }, [sent(1)]).reason, 'closed');
});

test('las respuestas se muestran solo al terminar los intentos', () => {
    const now = '2026-12-20T18:00:00.000Z';
    const shows = (extra, rows) => { const task = assignment({ attempts: 2, ...extra }); return revealed(task, progressOf(task, rows, { now })); };
    assert.deepEqual([shows({}, []), shows({}, [sent(1)]), shows({ show_answers: 'never' }, [sent(1), sent(2)])], [false, false, false], 'con intentos por delante no se muestran');
    assert.deepEqual([shows({ show_answers: 'exhausted' }, [sent(1)]), shows({ show_answers: 'exhausted' }, [sent(1), sent(2)])], [false, true]);
    assert.equal(shows({ show_answers: 'exhausted', due_kind: 'date', due_on: '2026-12-01', accept_late: 0 }, [sent(1)]), true, 'ya no puede hacer otro intento');
    const solved = solutions(quizQuestions());
    assert.deepEqual([solved.a.answer, solved.b.answer, solved.c.answer, solved.d.answer.length, 'answer' in solved.e], [['x'], ['m', 'o'], false, 3, false]);
});

test('entregar: qué falta según el tipo', () => {
    const code = (task, given) => deliveryProblem(task, given)?.code ?? null;
    assert.deepEqual([code(assignment(), {}), code(assignment(), { answers: { a: 'x' } })], ['answer_none', null]);
    const form = assignment({ kind: 'questionnaire', questions: cleanQuestions([{ id: 'r', type: 'open', text_es: 'x' }, { id: 'o', type: 'open', text_es: 'y', required: false }], 'questionnaire') });
    assert.deepEqual(deliveryProblem(form, { answers: { o: 'algo' } }), { code: 'answer_missing', questions: ['r'] });
    const work = (extra) => assignment({ kind: 'written', questions: [], ...extra });
    assert.deepEqual([code(work(), { body: ' \n' }), code(work({ allow_files: 0 }), { files: 2 }), code(work({ allow_text: 0 }), { body: 'x' }), code(work(), { files: 1 }), code(work(), { body: 'x' })], ['work_none', 'work_text', 'work_file', null, null]);
});

test('archivos: nombre limpio, tipos de la tarea, peso y cuántos', () => {
    assert.deepEqual(cleanFileName('C:\\fotos\\Mi "informe"  final.PDF'), { name: 'Mi informe final.pdf', ext: 'pdf' });
    assert.equal(cleanFileName('informe\u202efdp.exe').name, 'informefdp.exe', 'sin marcas que cambian el sentido de la lectura');
    assert.equal(cleanFileName('../../../etc/passwd.txt').name, 'passwd.txt');
    assert.deepEqual([cleanFileName('sin'), cleanFileName('.pdf'), cleanFileName('...pdf'), cleanFileName('')], [null, null, null, null]);
    assert.ok(cleanFileName(`${'a'.repeat(500)}.pdf`).name.length <= 124);
    const work = assignment({ kind: 'written', file_types: ['pdf', 'exe'] });
    const problem = (file, count) => fileProblem(file, work, count);
    assert.deepEqual([problem({ name: 'a.pdf', size: 1 }), problem({ name: 'a.exe', size: 1 }), problem({ name: 'a.docx', size: 1 }), problem({ name: 'a.pdf', size: 0 }), problem({ name: 'a.pdf', size: 21 * 1024 * 1024 }), problem({ name: 'a.pdf', size: 1 }, 5)], [null, 'file_type', 'file_type', 'file_empty', 'file_size', 'file_count']);
    assert.equal(rules.allowedTypes(assignment({ file_types: [] })).length, 15);
});

test('contador de palabras', () => {
    assert.deepEqual(['', '  ', 'Hola', 'Vi 3 aves, no 4.', 'don’t stop', 'El árbol\n\nárido', 'co-investigador — sí', '…'].map(countWords), [0, 0, 1, 5, 2, 3, 2, 0]);
});
