// Preguntas pegadas desde un texto y cuenta de lo que falta traducir en una tarea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankQuestion, copyQuestion, looksSpanish, readQuestions, splitCopies, untranslated, workTexts } from '../../site/admin/core/question-text.js';
import { assignmentProblems, cleanQuestions, questionProblems } from '../../site/js/coursework-rules.js';

const short = (question, language = 'en') => [question.type, question[`text_${language}`], question.options.map((option) => `${option.correct ? '*' : ''}${option[`text_${language}`]}`).join('/')];
const PASTED = `1. What do you write first on the page? (2 points)
* The context: date, place and weather
- A list of what you liked most
- The conclusions
> Without that header you can’t compare visits.

2. What do you bring?
* Water
* Rain gear
- Food for the animals

Puddles prove that it rained overnight.
= false

What do you write with?
= pencil
= graphite pencil

Write a question you could answer with a short observation.`;

test('pegar preguntas: cada bloque es una pregunta y su tipo sale de los renglones', () => {
    const list = readQuestions(PASTED, 'quiz');
    assert.deepEqual(list.map((item) => item.type), ['single', 'multiple', 'boolean', 'short', 'open']);
    assert.deepEqual(short(list[0]), ['single', 'What do you write first on the page?', '*The context: date, place and weather/A list of what you liked most/The conclusions']);
    assert.deepEqual([list[0].points, list[1].points, list[0].explain_en, list[0].text_es], [2, 1, 'Without that header you can’t compare visits.', '']);
    assert.equal(list[2].answer, false);
    assert.deepEqual(list[3].accepted, ['pencil', 'graphite pencil']);
    assert.deepEqual(questionProblems(cleanQuestions(list, 'quiz'), 'quiz'), []);
    assert.equal(new Set(list.map((item) => item.id)).size, 5);
});

test('pegar preguntas: entiende las listas de un documento, con renglones vacíos entre medio', () => {
    const [first, second, third] = readQuestions('Pregunta 1: ¿Cuál va primero?\n\na) El contexto\n\nb) La lista\n\nRespuesta: a\n\n2) ¿Qué llevas?\n[x] Agua\n[ ] Comida\n[x] Botiquín\n\n3. ¿Con qué escribes?\nRespuesta: lápiz; grafito', 'quiz', 'es');
    assert.deepEqual(short(first, 'es'), ['single', '¿Cuál va primero?', '*El contexto/La lista']);
    assert.deepEqual(short(second, 'es'), ['multiple', '¿Qué llevas?', '*Agua/Comida/*Botiquín']);
    assert.deepEqual([third.type, third.accepted], ['short', ['lápiz', 'grafito']]);
    assert.deepEqual(readQuestions('What is it?\nA. One (correct)\nB. Two', 'quiz').map((item) => short(item)), [['single', 'What is it?', '*One/Two']]);
});

test('pegar preguntas: con « | » trae los dos idiomas, y en un cuestionario no hay correctas ni puntos', () => {
    const [scale, choice] = readQuestions('How sure do you feel? | ¿Qué tanta seguridad sientes?\n1-5: Not very | Poca, Very | Mucha\n\nWhich part is harder? | ¿Qué parte cuesta más? (3)\n* The context | El contexto\n- The sketch | El croquis', 'questionnaire');
    assert.deepEqual([scale.type, scale.text_en, scale.text_es, scale.low_en, scale.low_es, scale.high_en, scale.high_es], ['scale', 'How sure do you feel?', '¿Qué tanta seguridad sientes?', 'Not very', 'Poca', 'Very', 'Mucha']);
    assert.deepEqual([choice.points, choice.options.some((option) => option.correct), choice.options[0].text_es], [0, false, 'El contexto']);
    // Una escala no se usa en un quiz: queda abierta.
    assert.equal(readQuestions('How sure?\n1-5', 'quiz')[0].type, 'open');
    assert.deepEqual(readQuestions('\n \n', 'quiz'), []);
});

test('idiomas: la copia que hace el servidor vuelve a verse vacía, y se cuenta lo que falta', () => {
    const work = { title_es: 'Notebook quiz', title_en: 'Notebook quiz', instructions_es: '', instructions_en: '', questions: [{ ...blankQuestion('short'), text_es: 'What do you write with?', text_en: 'What do you write with?' }, { ...blankQuestion('boolean'), text_es: '1492', text_en: '1492' }] };
    splitCopies(work);
    assert.deepEqual([work.title_es, work.title_en, work.questions[0].text_es, work.questions[1].text_es], ['', 'Notebook quiz', '', '1492']);
    assert.deepEqual(untranslated(workTexts(work)), { es: 2, en: 0 });
    // Escrita solo en español: lo que queda vacío es el inglés.
    const spanish = splitCopies({ title_es: 'Quiz de la clase', title_en: 'Quiz de la clase', instructions_es: 'Responde con lo que viste.', instructions_en: 'Responde con lo que viste.', questions: [] });
    assert.deepEqual([spanish.title_es, spanish.title_en], ['Quiz de la clase', '']);
    assert.deepEqual(untranslated(workTexts(spanish)), { es: 0, en: 2 });
    assert.equal(looksSpanish('What is the first thing you do?'), false);
});

test('una copia lleva identificadores propios y una pregunta nueva todavía no se puede publicar', () => {
    const question = { ...blankQuestion('single'), text_en: 'One?' };
    const copy = copyQuestion(question);
    assert.notEqual(copy.id, question.id);
    assert.ok(copy.options.every((option, index) => option.id !== question.options[index].id));
    const codes = assignmentProblems({ kind: 'quiz', due_kind: 'none', questions: cleanQuestions([question], 'quiz') }).map((item) => item.code);
    assert.deepEqual(codes, ['options_few', 'correct_none']);
});
