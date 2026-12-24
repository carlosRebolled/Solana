// Subtítulos, idioma del video y preguntas de práctica de cada clase: lectura de los archivos, permisos, cuentas sin nombres y
// lo que recuerda cada estudiante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEnv, seed, fakeRequest } from '../support/fakes.mjs';
import { sentences } from '../support/messages.mjs';
import { api } from '../../src/routes.js';
import { errorResponse } from '../../src/lib/http.js';
import { createSession } from '../../src/lib/auth.js';
import { mergeState } from '../../src/lib/stateMerge.js';
import { inEnglish } from '../../src/views/messages.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { reorderLessons, deleteLesson } from '../../src/services/CourseService.js';
import { saveState } from '../../src/services/AccountService.js';
import { UserState } from '../../src/models/Account.js';
import { parseCaptions, toVtt } from '../../../site/js/webvtt.js';
import { readQuestion } from '../../../site/js/practice-rules.js';

const SRT = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hola</i> & bienvenidos\r\n\r\n2\r\n00:01:05,2 --> 00:01:08,000\r\nSegunda línea\r\nen dos renglones\r\n';
const CHOICE = { kind: 'choice', prompt_en: 'What is an observation?', prompt_es: '¿Qué es una observación?', options: [{ en: 'What you see', es: 'Lo que ves' }, { en: 'What you guess', es: 'Lo que supones' }], answer: 0, why_en: 'Anyone could confirm it.', at_s: 14 };
const OPEN = { kind: 'open', prompt_en: 'Why end with a question?', answer_en: 'It gives you something to check next time.' };

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon', early_price_cents: 1000, launch_date: '2999-01-01' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, is_preview: 1, video_key: 'static:campo-1.mp4' }, { id: 'l2', course: 'campo', position: 2, video_key: 'videos/l2/x.mp4' }, { id: 'l3', course: 'campo', position: 3 }, { id: 'p1', course: 'pronto', position: 1, is_preview: 1 }],
        users: [{ id: 'admin', role: 'admin' }, { id: 'editor', role: 'editor' }, { id: 'ana' }, { id: 'beto' }, { id: 'curioso' }]
    });
    for (const user of ['ana', 'beto']) await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES (?, 'campo', 'purchase')").bind(user).run();
    const cookies = {};
    for (const user of ['admin', 'editor', 'ana', 'beto', 'curioso']) cookies[user] = (await createSession(env, fakeRequest(), user)).split(';')[0];
    // Pasa por la tabla de rutas, como una petición de verdad.
    const call = async (who, method, path, body) => {
        const request = fakeRequest(`https://solara.test${path}`, { method, headers: { ...(who ? { Cookie: cookies[who] } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
        const { handler, params } = api.match(method, path);
        const response = await handler(request, env, params).catch((error) => errorResponse(error, request));
        const type = response.headers.get('Content-Type');
        return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : await response.text() };
    };
    const ask = async (lesson, data) => (await call('admin', 'POST', `/api/admin/lessons/${lesson}/questions`, data)).body.question;
    return { env, call, ask };
}
const counts = async (env, id) => { const row = await env.DB.prepare('SELECT answered, first_right FROM lesson_questions WHERE id = ?').bind(id).first(); return [row.answered, row.first_right]; };

// ---------- Archivos de subtítulos ----------

test('subtítulos: lee .srt y .vtt, quita etiquetas y guarda WebVTT limpio', () => {
    const { cues } = parseCaptions(SRT);
    assert.deepEqual(cues, [{ start: 1, end: 3.5, text: 'Hola & bienvenidos' }, { start: 65.2, end: 68, text: 'Segunda línea\nen dos renglones' }]);
    assert.equal(toVtt(cues), 'WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nHola &amp; bienvenidos\n\n00:01:05.200 --> 00:01:08.000\nSegunda línea\nen dos renglones\n');
    assert.deepEqual(parseCaptions(toVtt(cues)).cues, cues, 'al volver a leerlo queda igual');
    const vtt = 'WEBVTT - Clase 1\n\nNOTE\n00:00 --> esto es un apunte\n\nSTYLE\n::cue { color: red }\n\nuno\n00:02.000 --> 00:04.000 align:start line:0\n<v Ana>¿Listos? &lt;b&gt;\n<00:03.000><c.verde>Vamos</c>\n';
    assert.deepEqual(parseCaptions(vtt).cues, [{ start: 2, end: 4, text: 'Ana: ¿Listos? <b>\nVamos' }]);
    // Un .srt sin líneas vacías en medio: el número del siguiente no se cuela en el texto.
    assert.deepEqual(parseCaptions('1\n00:00:01,000 --> 00:00:02,000\nUno\n2\n00:00:03,000 --> 00:00:04,000\nDos').cues.map((cue) => cue.text), ['Uno', 'Dos']);
});

test('subtítulos: cada error dice en qué línea está y tiene su traducción', () => {
    const problem = (text) => parseCaptions(text).problem;
    const cases = {
        'Hola a todos': /No encontramos subtítulos/,
        'WEBVTT\n\n00:00:xx --> 00:00:03.000\nHola': /línea 3/,
        'WEBVTT\n\n00:00:75.000 --> 00:01:20.000\nHola': /línea 3/,
        'WEBVTT\n\n00:00:05.000 --> 00:00:03.000\nHola': /línea 3.*termina antes/,
        'WEBVTT\n\n00:09.000 --> 00:10.000\nA\n\n00:01.000 --> 00:02.000\nB': /línea 6 empieza antes/,
        [`WEBVTT\n\n00:01.000 --> 00:02.000\n${'x'.repeat(501)}`]: /muy largo/,
        [Array.from({ length: 2002 }, () => '00:01.000 --> 00:02.000\nx\n').join('\n')]: /demasiados subtítulos/,
        ['x'.repeat(210 * 1024)]: /200 KB/
    };
    for (const [text, expected] of Object.entries(cases)) {
        assert.match(problem(text), expected);
        assert.notEqual(inEnglish(problem(text)), problem(text));
    }
    // Los mensajes de las reglas compartidas viven en site/js: se revisan aquí.
    const messages = ['site/js/webvtt.js', 'site/js/practice-rules.js'].flatMap((file) => sentences(readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')));
    assert.ok(messages.length > 12, `se encontraron ${messages.length} mensajes`);
    assert.deepEqual(messages.filter((message) => inEnglish(message) === message || /[áéíóúñ¿¡«»]/.test(inEnglish(message))), []);
});

test('subtítulos: el equipo los sube y solo los lee quien puede ver la clase', async () => {
    const { env, call } = await school();
    const url = '/api/admin/lessons/l2/captions/en';
    for (const who of [null, 'ana']) assert.equal((await call(who, 'PUT', url, { text: SRT })).status, who ? 403 : 401);
    const first = await call('editor', 'PUT', url, { text: SRT });
    assert.equal(first.status, 200);
    assert.deepEqual([first.body.caption.lines, first.body.caption.ends_at], [2, 68]);
    assert.equal((await call('editor', 'PUT', '/api/admin/lessons/l2/captions/fr', { text: SRT })).status, 400);
    assert.equal((await call('editor', 'PUT', '/api/admin/lessons/nada/captions/en', { text: SRT })).status, 404);

    // Repetir lo mismo no es un choque; otra persona con el texto viejo, sí.
    assert.equal((await call('admin', 'PUT', url, { text: SRT })).status, 200);
    const other = await call('admin', 'PUT', url, { text: SRT.replace('Hola', 'Buenas') });
    assert.equal(other.body.error.code, 'stale');
    const open = (await call('admin', 'GET', url)).body.caption;
    assert.equal((await call('admin', 'PUT', url, { text: open.vtt.replace('Hola', 'Buenas'), updated_at: open.updated_at })).status, 200);

    const read = (who, course = 'campo', position = 2) => call(who, 'GET', `/api/courses/${course}/lessons/${position}/captions/en`);
    const shown = await read('ana');
    assert.match(shown.body, /^WEBVTT\n\n00:00:01\.000 --> 00:00:03\.500\nBuenas &amp; bienvenidos/);
    assert.equal(shown.headers.get('Content-Type'), 'text/vtt; charset=utf-8');
    assert.equal(shown.headers.get('Cache-Control'), 'private, no-store');
    assert.equal((await read(null)).status, 401);
    assert.deepEqual([(await read('curioso')).status, (await read('curioso')).body.error.code], [403, 'payment']);
    assert.equal((await read('ana', 'campo', 3)).status, 404, 'esa clase no tiene');
    assert.equal((await read('ana', 'pronto', 1)).status, 403, 'un Early Bird no abre antes de su día');

    // El catálogo público dice en qué idiomas hay, nunca el texto.
    const site = await publicCatalog(env);
    assert.deepEqual(site.courses.find((course) => course.id === 'campo').captions, [[], ['en'], []]);
    assert.doesNotMatch(JSON.stringify(site), /bienvenidos/);

    assert.equal((await call('editor', 'DELETE', url)).status, 200);
    assert.equal((await call('editor', 'DELETE', url)).status, 404);
    const actions = (await env.DB.prepare('SELECT action FROM audit_log ORDER BY id').all()).results.map((row) => row.action);
    assert.ok(actions.includes('lesson.captions') && actions.includes('lesson.captions.remove'));
});

test('idioma del video: se guarda con la clase, y una página vieja que no lo manda no lo borra', async () => {
    const { env, call } = await school();
    const save = (data) => call('editor', 'PUT', '/api/admin/lessons/l2', { title_en: 'Two', ...data });
    assert.equal((await save({ video_language: 'en' })).status, 200);
    assert.equal((await save({})).status, 200);
    const course = async () => (await publicCatalog(env)).courses.find((item) => item.id === 'campo');
    assert.deepEqual((await course()).videoLanguages, [null, 'en', null]);
    // Solo la primera clase tiene un video de muestra: en las demás no se dice que lo sea.
    assert.deepEqual((await course()).sampleVideos, [true, false, false]);
    assert.equal((await save({ video_language: 'fr' })).status, 400);
    await save({ video_language: '' });
    assert.deepEqual((await course()).videoLanguages, [null, null, null]);
    const created = await call('admin', 'POST', '/api/admin/courses/campo/lessons', { title_en: 'Four', video_language: 'es' });
    assert.equal((await env.DB.prepare('SELECT video_language FROM lessons WHERE id = ?').bind(created.body.id).first()).video_language, 'es');
});

// ---------- Preguntas ----------

test('preguntas: qué se acepta y qué se rechaza', () => {
    const reason = (change, base = CHOICE) => readQuestion({ ...base, ...change }).message;
    assert.equal(reason({}), undefined);
    assert.equal(reason({}, OPEN), undefined);
    assert.match(reason({ kind: 'examen' }), /tipo/);
    assert.match(reason({ prompt_en: ' ', prompt_es: '' }), /Escribe la pregunta/);
    assert.match(reason({ options: [CHOICE.options[0]] }), /2 a 4/);
    assert.match(reason({ options: Array(5).fill(CHOICE.options[0]) }), /2 a 4/);
    assert.match(reason({ options: [CHOICE.options[0], { en: '', es: '' }] }), /cada opción/);
    assert.match(reason({ options: [{ en: 'Same' }, { en: 'same' }] }), /lo mismo/);
    for (const answer of [undefined, 2, -1, '0', 0.5]) assert.match(reason({ answer }), /correcta/);
    assert.match(reason({ answer_en: '' }, OPEN), /para comparar/);
    assert.match(reason({ at_s: 1.5 }), /minuto/);
    assert.match(reason({ prompt_en: 'x'.repeat(301) }), /máximo 300/);
    assert.equal(readQuestion({ ...CHOICE, at_s: '' }).data.at_s, null);
});

test('preguntas: el equipo las agrega, ordena, cambia y quita; hasta 10 por clase', async () => {
    const { env, call, ask } = await school();
    assert.equal((await call('ana', 'GET', '/api/admin/lessons/l2/questions')).status, 403);
    const [one, two] = [await ask('l2', CHOICE), (await call('editor', 'POST', '/api/admin/lessons/l2/questions', OPEN)).body.question];
    assert.deepEqual([one.position, two.position, one.options.length, two.answer], [1, 2, 2, null]);
    assert.equal((await call('editor', 'PUT', '/api/admin/lessons/l2/questions/order', { ids: [two.id, one.id] })).status, 200);
    assert.equal((await call('editor', 'PUT', '/api/admin/lessons/l2/questions/order', { ids: [two.id] })).status, 400);
    const list = (await call('editor', 'GET', '/api/admin/lessons/l2/questions')).body.questions;
    assert.deepEqual(list.map((question) => question.id), [two.id, one.id]);

    assert.equal((await call('admin', 'PUT', `/api/admin/questions/${one.id}`, { ...CHOICE, why_en: 'New', updated_at: '2020-01-01T00:00:00Z' })).body.error.code, 'stale');
    assert.equal((await call('admin', 'PUT', `/api/admin/questions/${one.id}`, { ...CHOICE, why_en: 'New', updated_at: list[1].updated_at })).body.question.why_en, 'New');
    for (let index = 0; index < 8; index += 1) await ask('l2', { ...OPEN, prompt_en: `Question ${index}` });
    const extra = await call('admin', 'POST', '/api/admin/lessons/l2/questions', OPEN);
    assert.deepEqual([extra.status, extra.body.error.message], [409, 'Cada clase admite hasta 10 preguntas. Quita una antes de agregar otra.']);
    assert.equal((await call('editor', 'DELETE', `/api/admin/questions/${two.id}`)).status, 200);
    assert.equal((await call('editor', 'DELETE', `/api/admin/questions/${two.id}`)).status, 404);
    assert.deepEqual((await publicCatalog(env)).courses.find((course) => course.id === 'campo').practice, [0, 9, 0]);
    // Al borrar la clase se van con ella.
    await deleteLesson(env, 'l2');
    assert.equal((await env.DB.prepare('SELECT COUNT(*) AS total FROM lesson_questions').first()).total, 0);
});

test('práctica: la respuesta correcta no viaja hasta contestar y solo practica quien ve la clase', async () => {
    const { call, ask } = await school();
    const [choice, open] = [await ask('l2', CHOICE), await ask('l2', OPEN)];
    const list = (who) => call(who, 'GET', '/api/courses/campo/lessons/2/questions');
    assert.equal((await list(null)).status, 401);
    assert.equal((await list('curioso')).status, 403);
    const { body, headers } = await list('ana');
    assert.equal(headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(body.questions[0], { id: choice.id, kind: 'choice', prompt: ['¿Qué es una observación?', 'What is an observation?'], options: [['Lo que ves', 'What you see'], ['Lo que supones', 'What you guess']], at: 14 });
    assert.deepEqual(body.questions[1].prompt, ['Why end with a question?', 'Why end with a question?'], 'lo que falta en un idioma sale en el otro');
    assert.doesNotMatch(JSON.stringify(body), /confirm it|something to check|"answer|correct/);

    const reply = (who, id, data) => call(who, 'POST', `/api/lesson-questions/${id}/answer`, data);
    assert.equal((await reply(null, choice.id, { choice: 0 })).status, 401);
    assert.equal((await reply('curioso', choice.id, { choice: 0 })).status, 403);
    assert.equal((await reply('ana', choice.id, { choice: 5 })).status, 400);
    assert.equal((await reply('ana', 'nada', { choice: 0 })).status, 404);
    const wrong = (await reply('ana', choice.id, { choice: 1 })).body;
    assert.deepEqual([wrong.right, wrong.correct, wrong.why], [false, 0, ['Anyone could confirm it.', 'Anyone could confirm it.']]);
    const shown = (await reply('ana', open.id, { reveal: true })).body;
    assert.deepEqual([shown.answer[1], shown.entry], ['It gives you something to check next time.', undefined]);
    assert.equal((await reply('ana', open.id, {})).status, 400);
    assert.equal((await reply('ana', open.id, { right: true })).body.entry.first, true);
});

test('práctica: cuenta a cada persona una vez, sin nombres, y no cuenta al equipo', async () => {
    const { env, call, ask } = await school();
    const { id } = await ask('l2', CHOICE);
    const reply = (who, choice) => call(who, 'POST', `/api/lesson-questions/${id}/answer`, { choice });
    await reply('ana', 1);
    await reply('ana', 0); // la segunda vez acierta: no cambia lo de la primera
    await reply('beto', 0);
    await reply('admin', 0);
    assert.deepEqual(await counts(env, id), [2, 1]);
    const state = JSON.parse(await UserState.find(env.DB, 'ana', 'solara-demo-practice'))[id];
    assert.deepEqual([state.course, state.lesson, state.first, state.last, state.review], ['campo', 1, false, true, false]);
    const shown = (await call('editor', 'GET', '/api/admin/lessons/l2/questions')).body;
    assert.doesNotMatch(JSON.stringify(shown), /ana|beto/i);
    // Corregir una letra conserva las cuentas; cambiar cuál es la correcta las empieza de nuevo.
    const edit = (data) => call('editor', 'PUT', `/api/admin/questions/${id}`, { ...CHOICE, ...data });
    await edit({ why_en: 'Fixed.' });
    assert.deepEqual(await counts(env, id), [2, 1]);
    await edit({ answer: 1 });
    assert.deepEqual(await counts(env, id), [0, 0]);
});

test('práctica: lo que recuerda cada estudiante sigue a su clase al reordenar o borrar', async () => {
    const { env } = await school();
    const value = { a: { course: 'campo', lesson: 0, first: true }, b: { course: 'campo', lesson: 1, first: false }, c: { course: 'otro', lesson: 1, first: true } };
    await saveState(env, { id: 'ana', full_name: 'Ana', created_at: '2026-01-01T00:00:00Z' }, 'solara-demo-practice', JSON.stringify(value));
    const state = async () => JSON.parse(await UserState.find(env.DB, 'ana', 'solara-demo-practice'));
    await reorderLessons(env, 'campo', ['l2', 'l3', 'l1']);
    assert.deepEqual(Object.entries(await state()).map(([id, item]) => [id, item.lesson]), [['a', 2], ['b', 0], ['c', 1]]);
    await deleteLesson(env, 'l2');
    assert.deepEqual(Object.entries(await state()).map(([id, item]) => [id, item.lesson]), [['a', 1], ['c', 1]]);
});

test('práctica en dos dispositivos: se suman las respuestas y «a la primera» es la primera', () => {
    const merge = (base, mine, theirs) => JSON.parse(mergeState('solara-demo-practice', { base: base && JSON.stringify(base), mine: JSON.stringify(mine), theirs: JSON.stringify(theirs) }));
    const item = (first, at, extra = {}) => ({ course: 'campo', lesson: 0, first, last: first, review: !first, at, ...extra });
    assert.deepEqual(Object.keys(merge(null, { a: item(true, 1) }, { b: item(false, 2) })).sort(), ['a', 'b']);
    // En el celular falló primero; en la computadora, sin enterarse, acertó después.
    assert.deepEqual(merge(null, { a: item(true, 20) }, { a: item(false, 10) }).a, { ...item(true, 20), first: false });
    assert.deepEqual(merge({ a: item(false, 1) }, { a: item(false, 5, { review: false }) }, { a: item(false, 9, { last: true }) }).a, item(false, 9, { last: true }));
});

test('la práctica no da créditos ni toca el certificado', async () => {
    const { env, call, ask } = await school();
    const { id } = await ask('l2', CHOICE);
    await call('ana', 'POST', `/api/lesson-questions/${id}/answer`, { choice: 0 });
    for (const table of ['credit_ledger', 'certificates', 'lesson_progress']) assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first()).total, 0, table);
});
