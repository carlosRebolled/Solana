// Tareas de los cursos en la demostración: el campus y el panel de ejemplo comparten lo guardado, y cada respuesta tiene la misma
// forma que la del servidor (se piden las dos y se comparan).
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN, QUIZ, WORK, api, create, grade, school, submit } from '../../server/tests/support/coursework.mjs';
import { useLanguage } from '../../site/admin/core/language.js';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { demoRequest: call, demoCsv, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');
const { demoStudentWork, demoWorkNotices, readDemoWork } = await import('../../site/js/demo-coursework.js');
const { Assignments, Submissions, submissionFilters } = await import('../../site/admin/models/coursework.js');
globalThis.document = { documentElement: { lang: 'es' } }; // después de cargar: el sitio busca otras cosas si encuentra una página

beforeEach(() => { memory.clear(); store.reset(); startSession('admin'); useLanguage('es'); });
const who = { id: 'demo', courses: new Map([['campo', { granted: '2026-11-04T18:00:00.000Z', opens: null }]]) };
let turn = 0;
const key = () => `demo-prueba-${(turn += 1)}`;
const rejects = (promise, status, check = () => true) => assert.rejects(promise, (error) => { assert.equal(error.status, status, error.message); return check(error); });
const file = (name, size = 10) => new File([new Uint8Array(size)], name);

// Los nombres de los campos, por dentro también; de cada lista, el primero.
const shape = (value) => (Array.isArray(value) ? value.slice(0, 1).map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, shape(value[name])])) : typeof value === 'object' || value === undefined ? 'nada' : 'dato');
// Un dato y su ausencia son el mismo campo.
const same = (demo, server, name) => {
    const clean = (value) => JSON.stringify(value, null, 1).replaceAll('"nada"', '"dato"');
    assert.equal(clean(shape(demo)), clean(shape(server)), name);
};

test('la demostración contesta con la misma forma que el servidor', async () => {
    const env = await school();
    const task = { ...QUIZ, questions: [...QUIZ.questions, OPEN] };
    const quiz = [await create(env, task), (await call('POST', '/api/admin/courses/campo/assignments', task)).id];
    const work = [await create(env, { ...WORK, lesson_id: 'c2' }), (await call('POST', '/api/admin/courses/campo/assignments', { ...WORK, lesson_id: 'campo-2' })).id];
    const student = (method, id, rest, body) => api(env, 'ana', method, `/api/me/assignments/${id}${rest}`, body);
    const plain = ({ status, ...result }) => result;
    const keepOnly = (result, ids) => ({ ...result, assignments: result.assignments.filter((item) => ids.includes(item.id)) });

    same(keepOnly(await demoStudentWork.list(who), work), keepOnly(plain(await api(env, 'ana', 'GET', '/api/me/assignments')), work), 'lista de quien estudia');
    same(await demoStudentWork.detail(who, quiz[1]), plain(await student('GET', quiz[0], '')), 'tarea sin empezar');
    same(await demoStudentWork.saveDraft(who, work[1], { text: 'Hola' }), plain(await student('PUT', work[0], '/draft', { text: 'Hola' })), 'borrador');
    const answers = { a: 'x', b: 'nada', o: 'Porque sí' };
    const [sentDemo, sent] = [await demoStudentWork.submit(who, quiz[1], { client_id: key(), answers }), await submit(env, 'ana', quiz[0], { answers })];
    same(sentDemo, plain(sent), 'quiz entregado, con sus respuestas correctas');
    const [workDemo, workServer] = [await demoStudentWork.submit(who, work[1], { client_id: key() }), await submit(env, 'ana', work[0])];

    const team = async (path, demoPath = path) => [await call('GET', demoPath), plain(await api(env, 'jefa', 'GET', path))];
    const [demoList, list] = await team('/api/admin/courses/campo/assignments');
    same({ ...demoList, assignments: demoList.assignments.filter((row) => row.id === quiz[1]) }, { ...list, assignments: list.assignments.filter((row) => row.id === quiz[0]) }, 'tareas del curso');
    same(...await team(`/api/admin/assignments/${quiz[0]}`, `/api/admin/assignments/${quiz[1]}`), 'tarea en el panel');
    same(...await team(`/api/admin/submissions?assignment=${quiz[0]}`, `/api/admin/submissions?assignment=${quiz[1]}`), 'cola');
    same(...await team('/api/admin/submissions?only=counts'), 'cuántas faltan');
    same(...await team(`/api/admin/submissions/${sent.submission}`, `/api/admin/submissions/${sentDemo.submission}`), 'entrega de un quiz');
    const back = { action: 'return', feedback: 'Falta la fecha' };
    same(await call('PUT', `/api/admin/submissions/${workDemo.submission}/grade`, back), plain(await grade(env, 'jefa', workServer.submission, back)), 'devolver');
    assert.equal((await call('GET', '/api/admin/stats')).coursework.pending, 3);

    // Los errores también: el mismo número, el mismo código y los mismos detalles.
    for (const [body, name] of [[{ kind: 'nada' }, 'tipo'], [{ status: 'published', questions: [] }, 'sin preguntas'], [{ status: 'published', questions: [QUIZ.questions[0], { type: 'open' }] }, 'pregunta 2'], [{ due_kind: 'date', due_on: '2026-02-30' }, 'fecha'], [{ lesson_id: 'x' }, 'clase']]) {
        const server = await api(env, 'jefa', 'POST', '/api/admin/courses/campo/assignments', { ...QUIZ, ...body });
        await rejects(call('POST', '/api/admin/courses/campo/assignments', { ...QUIZ, ...body }), server.status, (error) => { assert.deepEqual([error.code, error.details, error.message], [server.error, server.details, server.message], name); return true; });
    }
});

test('ejemplos: tres tareas marcadas como ejemplo en «campo», que siempre vencen más adelante', async () => {
    const { assignments, students } = await Assignments.inCourse('campo');
    assert.deepEqual(assignments.map((row) => row.kind), ['quiz', 'written', 'questionnaire']);
    for (const row of assignments) { assert.match(row.title_es, /^Ejemplo: /); assert.match(row.title_en, /^Example: /); assert.equal(row.status, 'published'); }
    assert.ok(students >= 2);
    const mine = await demoStudentWork.list(who);
    assert.deepEqual([mine.pending, mine.assignments.some((item) => item.late)], [3, false]);
    const queue = await Submissions.page({ status: 'all' });
    assert.deepEqual([queue.totals, queue.submissions.map((row) => row.name).sort()], [{ pending: 2, returned: 0, graded: 1, all: 3 }, ['Ana Mora Jiménez', 'Luis Vargas', 'Luis Vargas']]);
    assert.equal(queue.submissions.find((row) => row.kind === 'quiz').grade, 83);
    // Cada ejemplo se podría publicar: no le falta nada ni en español ni en inglés.
    for (const row of readDemoWork().assignments) assert.equal((await call('PUT', `/api/admin/assignments/${row.id}`, { status: 'published' })).ok, true);
    useLanguage('en');
    const written = queue.submissions.find((row) => row.kind === 'written');
    assert.match((await Submissions.find(written.id)).submission.text, /^Context: /);
});

test('lo que entrega el estudiante de ejemplo aparece en el panel, y la nota vuelve al campus', async () => {
    const saved = await demoStudentWork.addFile(who, 'demo-w2', file('Mi página.PDF'));
    assert.deepEqual([saved.file.name, saved.draft.files.length], ['Mi página.pdf', 1]);
    assert.equal((await Submissions.page({})).total, 2, 'un borrador no lo ve el equipo');
    const sent = await demoStudentWork.submit(who, 'demo-w2', { client_id: key(), text: 'Mi primera página' });
    const row = (await Submissions.page({ q: 'demostración' })).submissions[0];
    assert.deepEqual([row.id, row.name, row.files], [sent.submission, 'Estudiante de demostración', 1]);
    await Submissions.giveBack(row.id, { feedback: 'Falta el clima', updated_at: row.updated_at }, {});
    assert.deepEqual([(await demoStudentWork.detail(who, 'demo-w2')).assignment.state, demoWorkNotices(who, () => ({ es: 'x', en: 'x' })).map((item) => item.kind)], ['returned', ['assignment_returned']]);
    assert.deepEqual((await Submissions.page({ status: 'returned' })).submissions.map((item) => item.id), [row.id]);
    const again = await demoStudentWork.submit(who, 'demo-w2', { client_id: key(), text: 'Con el clima' });
    assert.deepEqual([again.submissions.length, again.submissions[0].files.length], [2, 1]);
    // Ya corregida, la versión anterior sale de «Devueltas» y sigue en «Todas».
    const after = await Submissions.page({ status: 'returned' });
    assert.deepEqual([after.submissions, after.totals.returned, after.totals.all], [[], 0, 5]);
    assert.equal((await Submissions.grade(again.submission, { points: 92, feedback: '' }, { status: 'pending' })).submission.grade, 92);
    assert.equal((await demoStudentWork.detail(who, 'demo-w2')).assignment.grade, 92);
    await rejects(Submissions.grade(again.submission, { points: 10, updated_at: '2026-01-01' }), 409, (error) => error.code === 'stale');
});

test('un quiz de la demostración tampoco enseña las respuestas antes de entregar ni entrega dos veces', async () => {
    assert.doesNotMatch(JSON.stringify([await demoStudentWork.detail(who, 'demo-w1'), await demoStudentWork.list(who)]), /correct|accepted|explain|no se corre/);
    const client_id = key();
    const answers = { contexto: 'a', lluvia: false, mochila: ['d', 'a', 'c'], lapiz: 'LAPIZ', tormenta: 'b' };
    const [one, two] = [await demoStudentWork.submit(who, 'demo-w1', { client_id, answers }), await demoStudentWork.submit(who, 'demo-w1', { client_id, answers })];
    assert.deepEqual([one.submissions[0].grade, two.repeated, two.submissions.length, one.submission === two.submission], [100, true, 1, true]);
    await rejects(demoStudentWork.saveDraft(who, 'demo-w1', { answers, attempt: 1 }), 409, (error) => error.details.reason === 'delivered');
    await rejects(demoStudentWork.detail({ id: 'demo', courses: new Map() }, 'demo-w1'), 404);
    for (const [id, name] of [['demo-w2', 'a.exe'], ['demo-w1', 'a.pdf']]) await rejects(demoStudentWork.addFile(who, id, file(name)), 400, (error) => error.details.reason === 'file_type');
});

test('panel de ejemplo: permisos, orden, copia, borrado y aviso', async () => {
    const { id, announced } = await Assignments.create('campo', { ...WORK, lesson_id: 'campo-1' }, { announce: true });
    assert.ok(announced >= 2);
    assert.deepEqual(demoWorkNotices(who, () => ({ es: 'Campo', en: 'Field' })).map((item) => [item.kind, item.titleEs]), [['assignment', 'Tarea nueva en «Campo»']]);
    const copy = await Assignments.duplicate(id);
    const ids = async () => (await Assignments.inCourse('campo')).assignments.map((row) => row.id);
    await Assignments.reorder('campo', [...await ids()].reverse());
    assert.equal((await ids())[0], copy.id);
    await demoStudentWork.saveDraft(who, id, { text: 'x' });
    await rejects(call('DELETE', `/api/admin/assignments/${id}`), 409, (error) => error.code === 'needs_confirmation' && error.details.drafts === 1);
    await call('DELETE', `/api/admin/assignments/${id}`, undefined, { confirmed: true });
    assert.equal(readDemoWork().submissions.some((row) => row.assignment_id === id), false);
    await rejects(Assignments.remove('demo-w1'), 409);

    startSession('editor');
    const queue = await Submissions.page({ status: 'all' });
    assert.equal(queue.submissions.length, 3);
    assert.doesNotMatch(JSON.stringify(queue), /@|user_id/);
    assert.equal((await Submissions.page({ status: 'all', q: 'ana.mora@' })).total, 0);
    const csv = decodeURIComponent(demoCsv('submissions', { status: 'all' }));
    assert.equal(csv.trim().split('\r\n').length, 4);
    assert.doesNotMatch(csv, /@/);
    assert.deepEqual(submissionFilters({ status: 'all', q: '', page: 0 }), { status: 'all' });
});
