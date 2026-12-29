// Tareas de los cursos por la API: quién ve y entrega, qué se guarda, los archivos, la calificación y los avisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, schoolDay } from '../../../site/js/coursework-rules.js';
import { announceDueTomorrow, dailyNotices } from '../../src/services/NotificationService.js';
import { sweepFiles } from '../../src/services/CourseWorkService.js';
import { OPEN, PDF, PNG, QUIZ, WORK, all, api, create, detail, grade, inbox, key, list, one, run, school, send, submit, upload, zip } from '../support/coursework.mjs';

const YES = { 'X-Solara-Confirm': '1' };
const today = () => schoolDay(new Date().toISOString());

test('quién puede usar cada ruta', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const sent = (await submit(env, 'ana', id, { text: 'Hola' })).submission;
    const student = [['GET', '/api/me/assignments'], ['GET', `/api/me/assignments/${id}`], ['PUT', `/api/me/assignments/${id}/draft`, { text: 'x' }], ['POST', `/api/me/assignments/${id}/files?filename=a.pdf`, PDF], ['DELETE', `/api/me/assignments/${id}/files/nada`], ['POST', `/api/me/assignments/${id}/submit`, { client_id: key() }], ['GET', '/api/submission-files/nada']];
    for (const [method, path, body] of student) assert.equal((await api(env, null, method, path, body)).status, 401, `sin sesión: ${method} ${path}`);
    // Sin el curso, una tarea no existe: ni verla, ni guardar, ni subir, ni entregar.
    for (const [method, path, body] of student.slice(1)) assert.equal((await api(env, 'nadie', method, path, body)).status, 404, `sin el curso: ${method} ${path}`);
    // El equipo la mira, pero no entrega.
    for (const [method, path, body] of [student[2], student[3], student[5]]) assert.equal((await api(env, 'edi', method, path, body)).status, 403, `equipo: ${method} ${path}`);
    const team = [['GET', '/api/admin/courses/campo/assignments'], ['POST', '/api/admin/courses/campo/assignments', WORK], ['PUT', '/api/admin/courses/campo/assignments/order', { ids: [id] }], ['GET', `/api/admin/assignments/${id}`], ['PUT', `/api/admin/assignments/${id}`, { status: 'draft' }], ['DELETE', `/api/admin/assignments/${id}`], ['POST', `/api/admin/assignments/${id}/duplicate`], ['GET', '/api/admin/submissions'], ['GET', '/api/admin/submissions?only=counts'], ['GET', `/api/admin/submissions/${sent}`], ['PUT', `/api/admin/submissions/${sent}/grade`, { action: 'grade', points: 100 }], ['GET', '/api/admin/export/submissions']];
    for (const [method, path, body] of team) {
        assert.equal((await api(env, null, method, path, body)).status, 401, `sin sesión: ${method} ${path}`);
        assert.equal((await api(env, 'ana', method, path, body)).status, 403, `estudiante: ${method} ${path}`);
    }
    assert.equal((await one(env, 'SELECT status FROM submissions WHERE id = ?', sent)).status, 'submitted');
    // Los dos papeles del equipo trabajan con las tareas.
    for (const staff of ['jefa', 'edi']) assert.equal((await api(env, staff, 'GET', '/api/admin/submissions')).status, 200);
    // Sin la cabecera del sitio, nada que escriba.
    assert.equal((await api(env, 'ana', 'POST', `/api/me/assignments/${id}/submit`, { client_id: key(), text: 'x' }, { 'X-Solara': '' })).status, 403);
});

test('se ven las publicadas de los cursos abiertos; un borrador o un curso que no abre no existen', async () => {
    const env = await school();
    const [open, draft, soon, other] = [await create(env, WORK), await create(env, { ...WORK, status: 'draft' }), await create(env, { ...WORK, lesson_id: null }, 'pronto'), await create(env, { ...WORK, lesson_id: null }, 'otro')];
    const mine = await list(env, 'ana');
    assert.deepEqual([mine.assignments.map((item) => item.id), mine.pending, mine.staff], [[open], 1, false]);
    assert.equal(mine.assignments[0].lesson, 2);
    for (const id of [draft, soon, other]) assert.equal((await detail(env, 'ana', id)).status, 404);
    assert.equal((await submit(env, 'ana', soon, { text: 'x' })).status, 404);
    const staff = await list(env, 'edi');
    assert.deepEqual([staff.assignments.map((item) => item.id).sort(), staff.pending, staff.staff], [[open, other].sort(), 0, true]);
    const seen = await detail(env, 'edi', draft);
    assert.deepEqual([seen.status, seen.preview], [200, true], 'el equipo ve cómo quedará un borrador');
    // Quitarle el curso a una persona también le quita sus tareas.
    await run(env, "DELETE FROM enrollments WHERE user_id = 'ana' AND course_id = 'campo'");
    assert.equal((await detail(env, 'ana', open)).status, 404);
});

test('quiz: la respuesta correcta no sale antes de entregar, y después según lo que decidió el equipo', async () => {
    const env = await school();
    const clues = /RESPUESTA-SECRETA|PISTA-EXPLICACI|EXPLAIN-CLUE|"correct"|"accepted"|solutions":\{/;
    const id = await create(env, { ...QUIZ, attempts: 2, show_answers: 'exhausted' });
    const texts = async (user = 'ana') => [await (await send(env, user, 'GET', `/api/me/assignments/${id}`)).text(), await (await send(env, user, 'GET', '/api/me/assignments')).text(), await (await send(env, user, 'PUT', `/api/me/assignments/${id}/draft`, { answers: { a: 'y' } })).text()];
    for (const text of await texts()) assert.doesNotMatch(text, clues);
    const first = await submit(env, 'ana', id, { answers: { a: 'y', b: 'nada' } });
    assert.deepEqual([first.status, first.submissions[0].grade, first.assignment.left, first.submissions[0].results], [201, 0, 1, null]);
    assert.doesNotMatch(JSON.stringify(first), clues, 'todavía le queda un intento');
    const last = await submit(env, 'ana', id, { answers: { a: 'x', b: ' respuesta-SECRETA ' } });
    assert.deepEqual([last.submissions[0].grade, last.assignment.grade, last.assignment.left, last.submissions[0].results.b.correct, last.submissions[0].solutions.b.answer], [100, 100, 0, true, ['RESPUESTA-SECRETA']]);
    assert.equal((await submit(env, 'ana', id, { answers: { a: 'x' } })).details.reason, 'attempts');
    // Lo de una persona no le abre las respuestas a otra.
    for (const text of await texts('beto')) assert.doesNotMatch(text, clues);

    const never = await create(env, { ...QUIZ, show_answers: 'never' });
    assert.doesNotMatch(JSON.stringify(await submit(env, 'ana', never, { answers: { a: 'x' } })), clues);
    const now = await create(env, { ...QUIZ, attempts: 1 });
    assert.equal((await submit(env, 'ana', now, { answers: { a: 'x' } })).submissions[0].solutions.a.explain_es, 'PISTA-EXPLICACIÓN');
});

test('nadie se pone la nota: lo que mande el navegador de más no cuenta', async () => {
    const env = await school();
    const id = await create(env, { ...QUIZ, questions: [...QUIZ.questions, OPEN] });
    const sent = await submit(env, 'ana', id, { answers: { a: 'y', o: 'Mi respuesta' }, grade: 100, points: 99, marks: { o: 2 }, status: 'graded', user_id: 'beto', late: 0, questions: [] });
    assert.deepEqual([sent.assignment.state, sent.submissions[0].grade, sent.submissions[0].points], ['submitted', null, null]);
    const row = await one(env, 'SELECT * FROM submissions');
    assert.deepEqual([row.user_id, row.status, row.grade, row.points, row.marks, row.max_points], ['ana', 'submitted', null, null, '{}', 4]);
    // El equipo pone los puntos de la abierta y sale la nota.
    assert.equal((await grade(env, 'edi', row.id, { action: 'grade' })).details.reason, 'marks');
    const done = await grade(env, 'edi', row.id, { action: 'grade', points: { o: 50, a: 1 }, feedback: 'Bien' });
    assert.deepEqual([done.status, done.submission.points, done.submission.grade, done.submission.marks], [200, 2, 50, { o: 2 }], 'nunca más de lo que vale, y una automática no se toca');
    assert.equal((await grade(env, 'edi', row.id, { action: 'return', feedback: 'x' })).status, 400, 'un quiz no se devuelve');
    // Quien entregó y después entró al equipo no se califica.
    await run(env, "UPDATE users SET role = 'editor' WHERE id = 'ana'");
    assert.equal((await grade(env, 'ana', row.id, { action: 'grade', points: { o: 2 } })).status, 403);
});

test('la nota de un quiz se calcula con las preguntas que respondió, aunque cambien después', async () => {
    const env = await school();
    const id = await create(env, { ...QUIZ, attempts: 1 });
    const page = await detail(env, 'ana', id);
    await submit(env, 'ana', id, { answers: { a: 'x' } });
    const changed = [{ ...QUIZ.questions[0], options: [{ id: 'x', text_es: 'A', correct: false }, { id: 'y', text_es: 'B', correct: true }] }];
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { questions: changed })).status, 200);
    const now = await detail(env, 'ana', id);
    assert.deepEqual([now.submissions[0].grade, now.submissions[0].solutions.a.answer, now.assignment.questionList.length], [50, ['x'], 1]);
    // Quien tenía la página vieja no entrega a ciegas las preguntas nuevas.
    const old = await submit(env, 'beto', id, { answers: { a: 'x' }, questions_version: page.assignment.questionsVersion });
    assert.deepEqual([old.status, old.error, (await one(env, "SELECT COUNT(*) AS n FROM submissions WHERE user_id = 'beto'")).n], [409, 'questions_changed', 0]);
});

test('entregar dos veces a la vez, con la misma clave o con otra, entrega una sola', async () => {
    const env = await school();
    const id = await create(env, { ...QUIZ, attempts: 1 });
    const client_id = key();
    const same = await Promise.all([1, 2, 3].map(() => api(env, 'ana', 'POST', `/api/me/assignments/${id}/submit`, { client_id, answers: { a: 'x' } })));
    assert.deepEqual([same.map((item) => item.status).sort(), new Set(same.map((item) => item.submission)).size], [[200, 200, 201], 1]);
    const other = await Promise.all([1, 2, 3].map(() => submit(env, 'beto', id, { answers: { a: 'x' } })));
    assert.deepEqual(other.map((item) => item.status).sort(), [201, 409, 409]);
    assert.deepEqual(await all(env, 'SELECT user_id, status FROM submissions ORDER BY user_id'), [{ user_id: 'ana', status: 'graded' }, { user_id: 'beto', status: 'graded' }]);
    // Repetir más tarde devuelve lo mismo, aunque ya no queden intentos.
    const again = await api(env, 'ana', 'POST', `/api/me/assignments/${id}/submit`, { client_id, answers: { a: 'y' } });
    assert.deepEqual([again.status, again.repeated, again.submissions.length, again.submissions[0].grade], [200, true, 1, 50]);
    // Otra pestaña que se quedó en el intento 1.
    const free = await create(env, QUIZ);
    await submit(env, 'ana', free, { answers: { a: 'x' }, attempt: 1 });
    assert.equal((await submit(env, 'ana', free, { answers: { a: 'x' }, attempt: 1 })).details.reason, 'delivered');
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/assignments/${free}/draft`, { answers: { a: 'y' }, attempt: 1 })).details.reason, 'delivered', 'un guardado que llega tarde no empieza otro intento');
});

test('borrador: se guarda, no lo ve el equipo y sigue ahí al volver', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const saved = await api(env, 'ana', 'PUT', `/api/me/assignments/${id}/draft`, { text: 'Línea 1\r\nLínea 2' });
    assert.deepEqual([saved.assignment.state, saved.draft.text, saved.draft.attempt], ['draft', 'Línea 1\nLínea 2', 1]);
    const file = await upload(env, 'ana', id, 'Foto.PNG', PNG);
    assert.deepEqual([file.status, file.file.name, file.file.type, file.draft.files.length, file.draft.text], [201, 'Foto.png', 'image/png', 1, 'Línea 1\nLínea 2']);
    assert.deepEqual([(await detail(env, 'ana', id)).draft.text, (await detail(env, 'beto', id)).draft], ['Línea 1\nLínea 2', null]);
    const row = await one(env, 'SELECT id FROM submissions');
    assert.deepEqual([(await api(env, 'jefa', 'GET', `/api/admin/submissions/${row.id}`)).status, (await grade(env, 'jefa', row.id, { action: 'grade', points: 10 })).status, (await api(env, 'jefa', 'GET', `/api/submission-files/${file.file.id}`)).status], [404, 404, 404]);
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/submissions?status=all')).total, 0);
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/assignments/${id}/draft`, { text: 'x'.repeat(60001) })).status, 400);
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/assignments/${id}/draft`, { answers: ['x'] })).status, 400);
    // Dos guardados a la vez, en una tarea sin borrador, dejan uno solo.
    await Promise.all([1, 2].map((turn) => api(env, 'beto', 'PUT', `/api/me/assignments/${id}/draft`, { text: `v${turn}` })));
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM submissions WHERE user_id = 'beto'")).n, 1);
});

test('entregar algo vacío no entrega ni deja un borrador', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const empty = await submit(env, 'ana', id, { text: '  \n ' });
    assert.deepEqual([empty.status, empty.details.reason, (await one(env, 'SELECT COUNT(*) AS n FROM submissions')).n], [400, 'work_none', 0]);
    const form = await create(env, { kind: 'questionnaire', status: 'published', title_es: 'Cómo te fue', title_en: 'How it went', questions: [{ id: 's', type: 'scale', text_es: 'Seguridad', text_en: 'Confidence' }] });
    assert.deepEqual((await submit(env, 'ana', form, { answers: { s: 9 } })).details, { reason: 'answer_missing', questions: ['s'] });
    assert.equal((await api(env, 'ana', 'POST', `/api/me/assignments/${id}/submit`, { text: 'x' })).details.field, 'client_id');
});

test('cambiar lo entregado, devolver, corregir y calificar', async () => {
    const env = await school();
    const id = await create(env, WORK);
    await upload(env, 'ana', id, 'a.pdf');
    const first = await submit(env, 'ana', id, { text: 'Uno' });
    assert.match(first.submissions[0].number, /^SW-\d{8}-[2-9A-Z]{6}$/);
    // Todavía sin revisar: se puede cambiar, y empieza con lo que ya tenía.
    const edited = await api(env, 'ana', 'PUT', `/api/me/assignments/${id}/draft`, { text: 'Dos' });
    assert.deepEqual([edited.draft.files.map((file) => file.name), edited.assignment.state], [['a.pdf'], 'submitted']);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/submissions')).submissions[0].id, first.submission, 'el equipo sigue con la que entregó');
    const second = await submit(env, 'ana', id);
    assert.deepEqual([second.submissions.length, second.submissions[0].text, second.submissions[0].files.length], [1, 'Dos', 1]);
    assert.equal((await api(env, 'edi', 'GET', `/api/admin/submissions/${first.submission}`)).status, 404);

    assert.equal((await grade(env, 'edi', second.submission, { action: 'return', feedback: ' ' })).status, 400, 'devolver sin decir qué corregir');
    const returned = await grade(env, 'edi', second.submission, { action: 'return', feedback: 'Falta la fecha' });
    assert.deepEqual([returned.submission.status, returned.can_review], ['returned', true]);
    const back = await detail(env, 'ana', id);
    assert.deepEqual([back.assignment.state, back.assignment.pending, back.submissions[0].feedback], ['returned', true, 'Falta la fecha']);
    const queue = async (status) => { const { submissions, totals } = await api(env, 'edi', 'GET', `/api/admin/submissions?status=${status}`); return [submissions.map((row) => row.id), totals]; };
    // Mientras la corrige sigue en «Devueltas»; un borrador a medias no la saca de ahí.
    await api(env, 'ana', 'PUT', `/api/me/assignments/${id}/draft`, { text: 'Voy' });
    assert.deepEqual(await queue('returned'), [[second.submission], { pending: 0, returned: 1, graded: 0, all: 1 }]);
    const third = await submit(env, 'ana', id, { text: 'Tres' });
    assert.deepEqual(await queue('returned'), [[], { pending: 1, returned: 0, graded: 0, all: 2 }], 'ya corregida, la anterior no espera a nadie');
    assert.deepEqual(third.submissions.map((item) => [item.attempt, item.status, item.text]), [[3, 'submitted', 'Tres'], [2, 'returned', 'Dos']], 'lo devuelto queda en el historial');
    const team = await api(env, 'edi', 'GET', `/api/admin/submissions/${third.submission}`);
    assert.deepEqual([team.history.map((item) => item.id), team.can_return], [[second.submission], true]);
    assert.equal((await grade(env, 'edi', second.submission, { action: 'grade', points: 10 })).status, 409, 'la versión vieja ya no se califica');
    for (const points of [undefined, '', 101, -1, 'x', { a: 1 }, 5.5]) assert.equal((await grade(env, 'edi', third.submission, { action: 'grade', points })).status, 400, `nota ${JSON.stringify(points)}`);
    const version = (await one(env, 'SELECT updated_at FROM submissions WHERE id = ?', third.submission)).updated_at;
    assert.equal((await grade(env, 'edi', third.submission, { action: 'grade', points: 85, feedback: 'Muy bien', updated_at: version })).submission.grade, 85);
    assert.equal((await grade(env, 'jefa', third.submission, { action: 'grade', points: 10, updated_at: version })).error, 'stale', 'dos del equipo a la vez');
    assert.equal((await submit(env, 'ana', id, { text: 'Cuatro' })).details.reason, 'reviewed');
    assert.deepEqual((await inbox(env, 'ana')).map((item) => item.kind), ['assignment_returned', 'assignment_graded']);
    // Corregir la nota renueva el aviso, no lo repite.
    await grade(env, 'jefa', third.submission, { action: 'grade', points: 90 });
    const notices = await inbox(env, 'ana');
    assert.deepEqual([notices.length, notices[1].body_es, notices[1].link], [2, 'Nota: 90 de 100.', `./campus.html#assignment/${id}`]);
    assert.deepEqual((await all(env, "SELECT action FROM audit_log WHERE action LIKE 'submission.%' ORDER BY rowid")).map((row) => row.action), ['submission.return', 'submission.grade', 'submission.grade']);
});

test('archivos: de más, de otro tipo, disfrazados o demasiado pesados', async () => {
    const env = await school();
    const id = await create(env, { ...WORK, file_types: ['pdf', 'docx', 'txt', 'jpg'] });
    const reason = async (name, body, headers) => { const result = await upload(env, 'ana', id, name, body, headers); return `${result.status} ${result.details?.reason ?? ''}`.trim(); };
    const html = new Uint8Array(Buffer.from('<!doctype html><script>alert(1)</script>'));
    assert.deepEqual([await reason('a.pdf', html), await reason('a.html', html), await reason('a.png', PNG), await reason('a.jpg', PNG), await reason('sin-extension'), await reason('a.exe.pdf', new Uint8Array(Buffer.from('MZ programa')))], ['400 file_content', '400 file_type', '400 file_type', '400 file_content', '400 file_name', '400 file_content']);
    assert.deepEqual([await reason('a.docx', zip('[Content_Types].xml', 'word/document.xml')), await reason('b.docx', zip('virus.exe')), await reason('c.docx', zip('xl/workbook.xml'))], ['201', '400 file_content', '400 file_content']);
    assert.deepEqual([await reason('a.pdf', new Uint8Array(0)), await reason('a.pdf', PDF, { 'Content-Length': String(21 * 1024 * 1024) }), await reason('a.txt', new Uint8Array([65, 0, 66]))], ['400 file_empty', '413 file_size', '400 file_content']);
    // Hasta cinco, también si se suben a la vez.
    const several = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => upload(env, 'ana', id, `${n}.pdf`)));
    assert.equal(several.filter((item) => item.status === 201).length, 4);
    assert.deepEqual([env.FILES.objects.size, (await one(env, 'SELECT COUNT(*) AS n FROM submission_files')).n, (await one(env, 'SELECT COUNT(*) AS n FROM file_trash')).n], [5, 5, 0], 'lo rechazado no queda guardado');
    const quiz = await create(env, QUIZ);
    assert.equal((await upload(env, 'ana', quiz, 'a.pdf')).status, 400);
});

test('archivos: los descarga su dueño y, ya entregados, el equipo; siempre como descarga', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const { file } = await upload(env, 'ana', id, 'Informe «ñ».pdf');
    const get = (user) => send(env, user, 'GET', `/api/submission-files/${file.id}`);
    assert.deepEqual([(await get('ana')).status, (await get('beto')).status, (await get('nadie')).status, (await get('jefa')).status, (await get(null)).status], [200, 404, 404, 404, 401]);
    await submit(env, 'ana', id);
    assert.deepEqual([(await get('beto')).status, (await get('edi')).status], [404, 200]);
    const { headers } = await get('ana');
    assert.match(headers.get('Content-Disposition'), /^attachment; filename="Informe ____?\.pdf"; filename\*=UTF-8''Informe%20/);
    assert.deepEqual([headers.get('Content-Security-Policy'), headers.get('Cache-Control'), headers.get('X-Content-Type-Options')], ["default-src 'none'; sandbox", 'private, no-store', 'nosniff']);
    // Beto tampoco lo borra ni lo mete en lo suyo.
    assert.equal((await api(env, 'beto', 'DELETE', `/api/me/assignments/${id}/files/${file.id}`)).status, 404);
});

test('quitar un archivo de algo ya entregado lo quita de la versión nueva, no de la entregada', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const { file } = await upload(env, 'ana', id, 'a.pdf');
    const sent = await submit(env, 'ana', id, { text: 'x' });
    const removed = await api(env, 'ana', 'DELETE', `/api/me/assignments/${id}/files/${file.id}`);
    assert.deepEqual([removed.status, removed.draft.files, env.FILES.objects.size], [200, [], 1]);
    assert.equal((await api(env, 'edi', 'GET', `/api/admin/submissions/${sent.submission}`)).submission.files.length, 1);
    await submit(env, 'ana', id);
    assert.equal(env.FILES.objects.size, 0, 'al entregar la nueva, el archivo que ya nadie usa se borra');
});

test('borrar la cuenta, el curso o la tarea borra también los archivos', async () => {
    for (const what of ['cuenta', 'curso', 'tarea']) {
        const env = await school();
        const id = await create(env, WORK);
        for (const user of ['ana', 'beto']) await upload(env, user, id, 'a.pdf');
        if (what === 'cuenta') { await submit(env, 'ana', id); assert.equal((await api(env, 'jefa', 'DELETE', '/api/admin/users/ana', undefined, YES)).status, 200); assert.equal(env.FILES.objects.size, 1); continue; }
        if (what === 'curso') { await run(env, 'DELETE FROM enrollments'); await run(env, "UPDATE courses SET status = 'draft' WHERE id = 'campo'"); assert.equal((await api(env, 'jefa', 'DELETE', '/api/admin/courses/campo', undefined, YES)).status, 200); }
        if (what === 'tarea') {
            const ask = await api(env, 'edi', 'DELETE', `/api/admin/assignments/${id}`);
            assert.deepEqual([ask.status, ask.error, ask.details.drafts], [409, 'needs_confirmation', 2]);
            assert.equal((await api(env, 'edi', 'DELETE', `/api/admin/assignments/${id}`, undefined, YES)).status, 200);
        }
        assert.deepEqual([env.FILES.objects.size, (await one(env, 'SELECT COUNT(*) AS n FROM file_trash')).n], [0, 0], what);
    }
});

test('un curso con tareas entregadas no se borra aunque ya nadie lo tenga: se archiva', async () => {
    const env = await school();
    const id = await create(env, WORK);
    await submit(env, 'ana', id, { text: 'Lo que escribí' });
    await run(env, 'DELETE FROM enrollments');
    const refused = await api(env, 'edi', 'DELETE', '/api/admin/courses/campo', undefined, YES);
    assert.deepEqual([refused.status, refused.message, (await one(env, 'SELECT COUNT(*) AS n FROM submissions')).n], [409, 'Este curso tiene tareas entregadas. Archívalo en lugar de borrarlo.', 1]);
});

test('si la subida o el borrado fallan a medias, nada queda suelto', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const { put, delete: remove } = env.FILES;
    env.FILES.put = async (...args) => { await put(...args); throw new Error('R2 se cortó'); };
    const errors = console.error; console.error = () => {};
    assert.equal((await upload(env, 'ana', id, 'a.pdf')).status, 500);
    assert.deepEqual([env.FILES.objects.size, (await one(env, 'SELECT COUNT(*) AS n FROM submission_files')).n], [0, 0]);
    env.FILES.put = put;
    const { file } = await upload(env, 'ana', id, 'b.pdf');
    env.FILES.delete = async () => { throw new Error('R2 no responde'); };
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/assignments/${id}/files/${file.id}`)).status, 200);
    console.error = errors;
    assert.equal(env.FILES.objects.size, 1);
    env.FILES.delete = remove;
    await sweepFiles(env);
    assert.equal(env.FILES.objects.size, 0, 'la tarea diaria lo borra después');
    // Una clave que se está subiendo ahora no se toca.
    await run(env, "INSERT INTO file_trash (key, held_until) VALUES ('submissions/x/y.pdf', '2999-01-01')");
    await put('submissions/x/y.pdf', PDF);
    await sweepFiles(env);
    assert.equal(env.FILES.objects.size, 1);
});

test('fechas: tarde se recibe con su marca, o no se recibe si el equipo lo cerró', async () => {
    const env = await school();
    const past = { due_kind: 'date', due_on: addDays(today(), -1) };
    const late = await create(env, { ...WORK, ...past });
    const sent = await submit(env, 'ana', late, { text: 'x' });
    assert.deepEqual([sent.status, sent.submissions[0].late, sent.assignment.late], [201, true, true]);
    const strict = await create(env, { ...WORK, ...past, accept_late: false });
    assert.deepEqual([(await submit(env, 'ana', strict, { text: 'x' })).details.reason, (await upload(env, 'ana', strict, 'a.pdf')).status], ['late', 409]);
    const last = await create(env, { ...WORK, due_kind: 'date', due_on: today(), accept_late: false });
    assert.deepEqual((await submit(env, 'ana', last, { text: 'x' })).submissions[0].late, false, 'el mismo día todavía está a tiempo');
    // Corregir algo devuelto después de la fecha no lo vuelve tardío.
    await run(env, "UPDATE assignments SET due_on = ? WHERE id = ?", addDays(today(), -3), last);
    await grade(env, 'edi', (await one(env, 'SELECT id FROM submissions WHERE assignment_id = ?', last)).id, { action: 'return', feedback: 'x' });
    assert.deepEqual((await submit(env, 'ana', last, { text: 'y' })).submissions[0].late, false);
});

test('equipo: crear, editar, ordenar, duplicar, archivar y borrar', async () => {
    const env = await school();
    const id = await create(env, WORK);
    const draft = await api(env, 'edi', 'POST', '/api/admin/courses/campo/assignments', { kind: 'quiz', title_es: 'Vacío' });
    assert.equal(draft.status, 201, 'un borrador se guarda a medias');
    const refused = await api(env, 'edi', 'PUT', `/api/admin/assignments/${draft.id}`, { status: 'published' });
    assert.deepEqual([refused.status, refused.details], [400, { field: 'questions', reason: 'questions_none', question: null }]);
    const broken = await api(env, 'edi', 'PUT', `/api/admin/assignments/${draft.id}`, { status: 'published', questions: [QUIZ.questions[0], { type: 'single', text_es: 'x' }] });
    assert.match(broken.message, /^Pregunta 2: /);
    assert.equal(broken.details.question, 2);
    for (const bad of [{ kind: 'nada' }, { title_es: '', title_en: '' }, { lesson_id: 'o1' }, { due_kind: 'date', due_on: '2026-02-30' }, { due_kind: 'days', due_days: 0 }, { file_types: 'pdf' }, { questions: 'x' }]) assert.equal((await api(env, 'edi', 'POST', '/api/admin/courses/campo/assignments', { ...WORK, ...bad })).status, 400, JSON.stringify(bad));
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/courses/nada/assignments', WORK)).status, 404);

    const one1 = (await api(env, 'edi', 'GET', `/api/admin/assignments/${id}`));
    assert.deepEqual([one1.assignment.lesson, one1.assignment.points, one1.lessons.length], [2, 100, 2]);
    const saved = await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { title_en: 'Changed', updated_at: one1.assignment.updated_at });
    assert.equal(saved.status, 200);
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/assignments/${id}`, { title_en: 'Other', updated_at: one1.assignment.updated_at })).error, 'stale');
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { title_en: 'Changed', updated_at: one1.assignment.updated_at })).status, 200, 'repetir el mismo guardado no es un choque');

    const copy = await api(env, 'edi', 'POST', `/api/admin/assignments/${id}/duplicate`);
    const rows = async () => (await api(env, 'edi', 'GET', '/api/admin/courses/campo/assignments')).assignments;
    assert.deepEqual((await rows()).map((row) => [row.id, row.status]), [[id, 'published'], [draft.id, 'draft'], [copy.id, 'draft']]);
    assert.equal((await rows())[2].title_es, 'Tu primera página (copia)');
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/courses/campo/assignments/order', { ids: [copy.id, id] })).status, 400);
    await api(env, 'edi', 'PUT', '/api/admin/courses/campo/assignments/order', { ids: [copy.id, id, draft.id] });
    const batch = env.DB.batch.bind(env.DB);
    env.DB.batch = (statements) => { assert.ok(statements.length, 'D1 no acepta un lote vacío'); return batch(statements); };
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/courses/otro/assignments/order', { ids: [] })).status, 200);
    assert.deepEqual((await rows()).map((row) => row.id), [copy.id, id, draft.id]);

    await submit(env, 'ana', id, { text: 'x' });
    assert.deepEqual([(await rows())[1].people, (await rows())[1].waiting], [1, 1]);
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { kind: 'field' })).status, 409);
    assert.match((await api(env, 'edi', 'DELETE', `/api/admin/assignments/${id}`, undefined, YES)).message, /Archívala/);
    await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { status: 'archived' });
    const kept = await detail(env, 'ana', id);
    assert.deepEqual([kept.status, kept.assignment.canWork, kept.assignment.reason, (await detail(env, 'beto', id)).status], [200, false, 'closed', 404]);
    assert.deepEqual([(await api(env, 'edi', 'DELETE', `/api/admin/assignments/${draft.id}`)).status, (await rows()).length], [200, 2]);
    assert.deepEqual((await all(env, "SELECT DISTINCT action FROM audit_log WHERE action LIKE 'assignment.%' ORDER BY action")).map((row) => row.action), ['assignment.archive', 'assignment.create', 'assignment.delete', 'assignment.duplicate', 'assignment.reorder', 'assignment.update']);
});

test('cola del equipo: filtros, totales, anterior y siguiente, y sin correos para el colaborador', async () => {
    const env = await school();
    const [work, quiz] = [await create(env, WORK), await create(env, { ...QUIZ, questions: [...QUIZ.questions, OPEN] })];
    const sent = [];
    for (const [index, [user, id, data]] of [['ana', work, { text: 'a' }], ['beto', work, { text: 'b' }], ['ana', quiz, { answers: { o: 'c' } }], ['beto', quiz, { answers: { a: 'x' } }]].entries()) {
        const { submission } = await submit(env, user, id, data);
        await run(env, 'UPDATE submissions SET submitted_at = ?, updated_at = ? WHERE id = ?', `2026-01-0${index + 1}T12:00:00.000Z`, `2026-01-0${index + 1}T12:00:00.000Z`, submission);
        sent.push(submission);
    }
    const see = (query, staff = 'edi') => api(env, staff, 'GET', `/api/admin/submissions${query}`);
    const first = await see('');
    assert.deepEqual([first.submissions.map((row) => row.id), first.totals, first.total], [sent.slice(0, 3), { pending: 3, returned: 0, graded: 1, all: 4 }, 3]);
    assert.equal('email' in first.submissions[0] || 'user_id' in first.submissions[0], false);
    assert.equal((await see('', 'jefa')).submissions[0].email, 'ana@example.test');
    assert.deepEqual([(await see('?status=all&kind=quiz')).total, (await see('?status=all&q=beto')).total, (await see(`?assignment=${work}`)).total, (await see('?course=otro')).total, (await see('?status=all&page=1')).submissions[0].id], [2, 2, 2, 0, sent[3]]);
    assert.deepEqual([(await see('?status=all&q=ana@example.test')).total, (await see('?status=all&q=ana@example.test', 'jefa')).total], [0, 2], 'buscar por correo tampoco se lo dice');
    const middle = await see(`/${sent[1]}?status=pending`);
    assert.deepEqual([middle.previous, middle.next, 'email' in middle.submission], [sent[0], sent[2], false]);
    // En qué idioma usa Solara la persona: el comentario se le escribe en el suyo.
    await run(env, "UPDATE users SET language = 'en' WHERE id = 'beto'");
    assert.deepEqual([(await see(`/${sent[0]}`)).submission.language, (await see(`/${sent[1]}`)).submission.language, (await see('')).submissions[0].language], ['es', 'en', 'es']);
    // Recién calificada ya no está en la cola, pero la siguiente sigue siendo la que toca.
    const done = await grade(env, 'edi', sent[1], { action: 'grade', points: 70 });
    assert.deepEqual([done.previous, done.next], [sent[0], sent[2]]);
    const counts = await see('?only=counts');
    assert.deepEqual([counts.pending, counts.oldest], [2, '2026-01-01T12:00:00.000Z']);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/stats')).coursework.pending, 2);

    const csv = await (await send(env, 'edi', 'GET', '/api/admin/export/submissions?lang=es&status=all')).text();
    assert.match(csv, /Número.*Entregada.*Nombre.*Curso.*Tarea/);
    assert.equal(csv.trim().split('\n').length, 5);
    assert.doesNotMatch(csv, /@example/);
});

test('avisos: tarea nueva solo si se pide y una vez, solo a quien tiene el curso', async () => {
    const env = await school();
    const quiet = await create(env, WORK);
    assert.deepEqual(await inbox(env, 'ana'), []);
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/assignments/${quiet}`, { announce: true })).announced, 2);
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/assignments/${quiet}`, { announce: true })).announced, 0);
    assert.deepEqual([(await inbox(env, 'ana')).map((item) => item.kind), (await inbox(env, 'nadie')).length], [['assignment'], 0]);
    const draft = await api(env, 'edi', 'POST', '/api/admin/courses/campo/assignments', { ...WORK, status: 'draft', announce: true });
    const soon = await api(env, 'edi', 'POST', '/api/admin/courses/pronto/assignments', { ...WORK, lesson_id: null, announce: true });
    assert.deepEqual([draft.announced, soon.announced], [0, 0], 'ni un borrador ni un curso que todavía no abre');
});

test('avisos: «vence mañana» solo a quien no entregó, con la misma cuenta de días que ve la persona', async () => {
    const env = await school();
    const fixed = await create(env, { ...WORK, due_kind: 'date', due_on: addDays(today(), 1) });
    await submit(env, 'beto', fixed, { text: 'listo' });
    await announceDueTomorrow(env);
    await announceDueTomorrow(env);
    assert.deepEqual([(await inbox(env, 'ana')).map((item) => item.kind), (await inbox(env, 'beto')).length], [['assignment_due'], 0]);

    // La cuenta de la base y la de coursework-rules.js no se pueden separar: se comparan con distintas horas y fechas.
    const other = await school();
    const task = await create(other, { ...WORK, due_kind: 'days', due_days: 5 });
    const day = (n) => addDays(today(), n);
    for (const [granted, published] of [[`${day(-4)}T06:00:00.000Z`, day(-9)], [`${day(-4)}T05:59:59.000Z`, day(-9)], [`${day(-3)}T05:59:59.000Z`, day(-9)], [`${day(-30)}T12:00:00.000Z`, day(-4)], [`${day(-30)}T12:00:00.000Z`, day(-9)], [`${day(-1)}T12:00:00.000Z`, day(-4)]]) {
        await run(other, "UPDATE enrollments SET granted_at = ? WHERE user_id = 'ana'", granted);
        await run(other, 'UPDATE assignments SET published_at = ? WHERE id = ?', `${published}T18:00:00.000Z`, task);
        await run(other, 'DELETE FROM notifications');
        await announceDueTomorrow(other);
        const due = (await list(other, 'ana')).assignments[0].dueOn;
        assert.equal((await inbox(other, 'ana')).length, due === day(1) ? 1 : 0, `obtenido ${granted}, publicada ${published}, vence ${due}`);
    }
});

test('la tarea diaria no hace más consultas con cada tarea publicada: solo si a alguien le vence mañana', async () => {
    const env = await school();
    const asked = async () => {
        const { prepare } = env.DB;
        let total = 0;
        env.DB.prepare = (sql) => { total += 1; return prepare(sql); };
        await announceDueTomorrow(env).finally(() => { env.DB.prepare = prepare; });
        return total;
    };
    const ids = [];
    for (let n = 0; n < 12; n += 1) ids.push(await create(env, { ...WORK, due_kind: 'days', due_days: 20 }));
    assert.equal(await asked(), 2, 'las tareas y a cuáles les toca');
    assert.equal((await inbox(env, 'ana')).length, 0);
    await run(env, 'UPDATE assignments SET due_days = 1 WHERE id = ?', ids[3]);
    await asked();
    assert.deepEqual((await inbox(env, 'ana')).map((item) => item.link), [`./campus.html#assignment/${ids[3]}`]);
});

test('si un aviso de la tarea diaria falla, los demás salen igual', async (context) => {
    const env = await school();
    await create(env, { ...WORK, due_kind: 'date', due_on: addDays(today(), 1) });
    const { prepare } = env.DB;
    env.DB.prepare = (sql) => { if (sql.includes('open_notice_at IS NULL')) throw new Error('D1 no respondió'); return prepare(sql); };
    const logged = context.mock.method(console, 'error', () => {});
    await dailyNotices(env).finally(() => { env.DB.prepare = prepare; });
    assert.equal(logged.mock.callCount(), 1, 'el fallo queda en el registro');
    assert.deepEqual((await inbox(env, 'ana')).map((item) => item.kind), ['assignment_due']);
});
