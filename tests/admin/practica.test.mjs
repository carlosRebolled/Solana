// Subtítulos y preguntas de práctica en el panel: vistas, lo que se manda al guardar y las rutas de la demostración, que
// comparte sus datos con el campus de demostración.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');
const { useLanguage } = await import('../../site/admin/core/language.js');
const { answerDemo, demoPractice } = await import('../../site/js/demo-learning.js');
const views = await import('../../site/admin/views/learning.js');
const { questionOf, readMinute, withoutBlanks } = await import('../../site/admin/controllers/learning.js');
const { lessonForm } = await import('../../site/admin/views/courses.js');

const rejects = (promise, status, pattern) => assert.rejects(promise, (error) => error.status === status && pattern.test(error.message));
const url = '/api/admin/lessons/campo-1';
const SRT = '1\n00:00:01,000 --> 00:00:03,000\nHola <b>a todos</b>\n';
const QUESTION = { kind: 'choice', prompt_en: 'One?', options: [{ en: 'Yes' }, { en: 'No' }], answer: 0 };
const questions = async () => (await demoRequest('GET', `${url}/questions`)).questions;

beforeEach(() => { useLanguage('es'); store.reset(); startSession('editor'); });

test('demostración: el colaborador sube subtítulos y la ficha del curso dice cuáles hay', async () => {
    const { caption } = await demoRequest('PUT', `${url}/captions/es`, { text: SRT });
    assert.deepEqual([caption.lines, caption.ends_at, caption.vtt], [1, 3, undefined]);
    assert.match((await demoRequest('GET', `${url}/captions/es`)).caption.vtt, /^WEBVTT\n\n00:00:01\.000 --> 00:00:03\.000\nHola a todos/);
    const lesson = (await demoRequest('GET', '/api/admin/courses/campo')).lessons[0];
    assert.deepEqual([lesson.captions[0].language, lesson.questions, lesson.video_language], ['es', 3, 'es']);
    await rejects(demoRequest('PUT', `${url}/captions/es`, { text: SRT.replace('Hola', 'Adiós') }), 409, /./);
    await rejects(demoRequest('PUT', `${url}/captions/en`, { text: 'Hola' }), 400, /No encontramos/);
    await demoRequest('DELETE', `${url}/captions/es`);
    await rejects(demoRequest('GET', `${url}/captions/es`), 404, /no tiene subtítulos/);
});

test('demostración: agrega, ordena, corrige y quita preguntas, con el mismo tope que el servidor', async () => {
    const { question } = await demoRequest('POST', `${url}/questions`, QUESTION);
    const ids = (await questions()).map((item) => item.id);
    assert.equal(ids.at(-1), question.id);
    await demoRequest('PUT', `${url}/questions/order`, { ids: [...ids].reverse() });
    assert.equal((await questions())[0].id, question.id);
    const example = (await questions()).find((item) => item.example);
    const edited = (await demoRequest('PUT', `/api/admin/questions/${example.id}`, { ...example, why_es: 'Porque sí.' })).question;
    assert.deepEqual([edited.example, edited.why_es], [false, 'Porque sí.']);
    for (let count = ids.length; count < 10; count += 1) await demoRequest('POST', `${url}/questions`, QUESTION);
    await rejects(demoRequest('POST', `${url}/questions`, QUESTION), 409, /hasta 10 preguntas/);
    await demoRequest('DELETE', `/api/admin/questions/${question.id}`);
    assert.equal((await questions()).length, 9);
    store.reset();
    assert.equal((await questions()).length, 3, 'empezar de nuevo devuelve los ejemplos');
});

test('demostración: lo que se responde en el campus suma en el panel, una vez y sin nombres', async () => {
    const [first] = demoPractice('campo-1');
    assert.equal(first.example, true);
    assert.equal('answer' in first || 'correct' in first, false);
    const at = { course: 'campo', lesson: 0 };
    const reply = answerDemo(first.id, { choice: 0 }, undefined, at);
    assert.deepEqual([reply.right, reply.correct, reply.entry.first], [false, 1, false]);
    const again = answerDemo(first.id, { choice: 1 }, reply.entry, at);
    assert.deepEqual([again.right, again.entry.first, again.entry.review], [true, false, false]);
    const [question] = await questions();
    assert.deepEqual([question.answered, question.first_right], [1, 0]);
    assert.match(views.questionsBlock([question]), /La respondió 1 persona · 0 % bien a la primera/);
});

test('ventana de la clase: idioma del video, subtítulos y preguntas; lo escrito se escapa', () => {
    const lesson = { id: 'l', title_es: 'Clima', duration_s: 60, captions: [{ language: 'es', lines: 12, ends_at: 300 }], questions: 1, files: [], video_language: 'en' };
    const html = lessonForm(lesson);
    assert.match(html, /<option value="en" selected>/);
    assert.match(html, /12 líneas, hasta 5:00/);
    assert.match(html, /El video dura 1:00: ¿son de este video\?/);
    assert.match(lessonForm(null), /Guarda la clase primero; después podrás agregarlos/);
    const evil = '<img src=x onerror=alert(1)>';
    const question = { ...views.blankQuestion(), id: evil, prompt_es: evil, prompt_en: evil, options: [{ es: evil, en: evil }, { es: evil, en: evil }], answer: 0, why_es: evil, why_en: evil };
    for (const block of [views.questionsBlock([question]), views.questionForm(question, false), views.questionPreview(question, true, { number: 1, total: 1 }), views.captionsForm(lesson, 'es', evil), views.captionsPreview({ cues: [{ start: 0, end: 1, text: evil }] }, true, 60), views.captionsPreview({ problem: evil }, true, 60)]) assert.doesNotMatch(block, /<img/);
});

test('ventana de una pregunta: el minuto, las opciones vacías y la correcta', () => {
    assert.deepEqual(['', '2:14', '1:02:14', '134', '2:99', 'dos'].map(readMinute), [null, 134, 3734, 134, -1, -1]);
    const data = { kind: 'choice', prompt_en: 'One?', prompt_es: '', option_0_en: '', option_0_es: '', option_1_en: 'No', option_1_es: '', option_2_en: 'Yes', option_2_es: '', answer: '2', why_en: '', why_es: '', at_s: '' };
    const question = withoutBlanks(questionOf(data));
    assert.deepEqual([question.options.map((option) => option.en), question.answer], [['No', 'Yes'], 1]);
    // Una vacía marcada como correcta no se quita en silencio: el servidor pide llenarla.
    assert.equal(withoutBlanks(questionOf({ ...data, answer: '0' })).options.length, 3);
});
