// Duplicar un curso o una clase: siempre en borrador, todo o nada, y sin nada de los estudiantes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const rows = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;

async function school() {
    const env = createEnv();
    await seed(env, {
        users: [{ id: 'adm', role: 'admin' }, { id: 'ed', role: 'editor' }, { id: 'ana', role: 'student' }],
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo', status: 'published', price_cents: 3900 }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, video_key: 'videos/a.mp4', is_preview: 1 }, { id: 'l2', course: 'campo', position: 2, video_key: 'videos/b.mp4' }]
    });
    await run(env, "UPDATE courses SET title_es = 'Campo', title_en = 'Field', description_es = 'Sobre el curso' WHERE id = 'campo'");
    await run(env, "UPDATE lessons SET title_es = 'Uno', title_en = 'One', guide_es = 'Paso', video_language = 'es', duration_s = 60 WHERE id = 'l1'");
    await run(env, "INSERT INTO lesson_questions (id, lesson_id, position, kind, prompt_es, options, answer, at_s, answered, first_right, updated_at) VALUES ('q1', 'l1', 1, 'choice', '¿Qué?', '[]', 0, 30, 9, 4, '2026-01-01')");
    const work = (id, lesson, status, due) => run(env, `INSERT INTO assignments (id, course_id, lesson_id, kind, status, position, title_es, title_en, due_kind, due_on, due_days, created_at, updated_at) VALUES (?, 'campo', ?, 'written', ?, 1, 'Tarea', 'Work', ?, ?, ?, '2026-01-01', '2026-01-01')`, id, lesson, status, due, due === 'date' ? '2026-05-01' : null, due === 'days' ? 7 : null);
    await work('w1', 'l2', 'published', 'date');
    await work('w2', null, 'draft', 'days');
    await work('w3', null, 'archived', 'none');
    await run(env, "INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES ('ana', 'campo', 'admin', '2026-01-01')");
    const cookies = {};
    for (const id of ['adm', 'ed', 'ana']) cookies[id] = (await createSession(env, new Request('https://solara.test/'), id)).split(';')[0];
    const call = async (who, path, method = 'POST') => {
        const response = await worker.fetch(new Request(`https://solara.test${path}`, { method, headers: { Cookie: cookies[who] ?? '', Origin: 'https://solara.test', 'X-Solara': '1' } }), env, { waitUntil() {} });
        return { status: response.status, data: await response.json() };
    };
    return { env, call };
}

test('duplicar un curso: textos, clases, preguntas y tareas en borrador; nada de videos ni estudiantes', async () => {
    const { env, call } = await school();
    const made = await call('adm', '/api/admin/courses/campo/duplicate');
    assert.deepEqual([made.status, made.data.id], [201, 'campo-copy']);
    const [copy] = await rows(env, "SELECT * FROM courses WHERE id = 'campo-copy'");
    assert.deepEqual([copy.status, copy.title_es, copy.title_en, copy.description_es, copy.price_cents, copy.launch_date], ['draft', 'Campo (copia)', 'Field (copy)', 'Sobre el curso', 3900, null]);
    const lessons = await rows(env, "SELECT * FROM lessons WHERE course_id = 'campo-copy' ORDER BY position");
    assert.deepEqual(lessons.map((row) => [row.position, row.video_key, row.duration_s, row.is_preview]), [[1, null, null, 1], [2, null, null, 0]]);
    assert.deepEqual([lessons[0].title_es, lessons[0].guide_es, lessons[0].video_language], ['Uno', 'Paso', 'es']);
    const questions = await rows(env, 'SELECT * FROM lesson_questions WHERE lesson_id = ?', lessons[0].id);
    assert.deepEqual(questions.map((row) => [row.prompt_es, row.at_s, row.answered, row.first_right]), [['¿Qué?', null, 0, 0]]);
    const work = await rows(env, "SELECT * FROM assignments WHERE course_id = 'campo-copy' ORDER BY due_kind");
    assert.deepEqual(work.map((row) => [row.status, row.due_kind, row.due_on, row.due_days, row.lesson_id, row.created_by, row.published_at]), [['draft', 'days', null, 7, null, 'adm', null], ['draft', 'none', null, null, lessons[1].id, 'adm', null]]);
    assert.equal((await rows(env, "SELECT * FROM enrollments WHERE course_id = 'campo-copy'")).length, 0);
    assert.equal((await rows(env, "SELECT * FROM lessons WHERE course_id = 'campo'")).filter((row) => row.video_key).length, 2, 'el original no cambia');
    assert.equal((await rows(env, "SELECT * FROM audit_log WHERE action = 'course.duplicate' AND target = 'campo-copy'")).length, 1);
    assert.equal((await call('adm', '/api/admin/courses/campo/duplicate')).data.id, 'campo-copy-2');
});

test('duplicar: el colaborador deja la copia sin precio y sin clases gratis; una cuenta de estudiante no puede', async () => {
    const { env, call } = await school();
    assert.equal((await call('ana', '/api/admin/courses/campo/duplicate')).status, 403);
    assert.equal((await call('ed', '/api/admin/courses/no-hay/duplicate')).status, 404);
    await call('ed', '/api/admin/courses/campo/duplicate');
    assert.equal((await rows(env, "SELECT price_cents FROM courses WHERE id = 'campo-copy'"))[0].price_cents, null);
    assert.ok((await rows(env, "SELECT is_preview FROM lessons WHERE course_id = 'campo-copy'")).every((row) => !row.is_preview));
});

test('duplicar una clase: queda al final, con su guía y sus preguntas, sin video', async () => {
    const { env, call } = await school();
    assert.equal((await call('ana', '/api/admin/lessons/l1/duplicate')).status, 403);
    assert.equal((await call('ed', '/api/admin/lessons/nada/duplicate')).status, 404);
    const { data } = await call('ed', '/api/admin/lessons/l1/duplicate');
    const [copy] = await rows(env, 'SELECT * FROM lessons WHERE id = ?', data.id);
    assert.deepEqual([copy.course_id, copy.position, copy.title_es, copy.title_en, copy.guide_es, copy.video_key, copy.is_preview], ['campo', 3, 'Uno (copia)', 'One (copy)', 'Paso', null, 0]);
    assert.equal((await rows(env, 'SELECT * FROM lesson_questions WHERE lesson_id = ?', data.id)).length, 1);
});

test('vista previa de un borrador: solo el equipo, y el borrador sigue fuera del sitio', async () => {
    const { env, call } = await school();
    await call('ed', '/api/admin/courses/campo/duplicate');
    const path = '/api/admin/courses/campo-copy/preview';
    assert.deepEqual([(await call('nadie', path, 'GET')).status, (await call('ana', path, 'GET')).status, (await call('ed', '/api/admin/courses/nada/preview', 'GET')).status], [401, 403, 404]);
    const { status, data } = await call('ed', path, 'GET');
    assert.equal(status, 200);
    assert.deepEqual([data.course.title, data.english[0], data.course.preview, data.course.state, data.course.price, data.course.lessons.length], ['Campo (copia)', 'Field (copy)', 'draft', 'available', null, 2]);
    assert.deepEqual(data.course.previews, [false, false], 'sin video no hay clase de muestra');
    assert.ok(!JSON.stringify(data).includes('video_key'));
    await run(env, "UPDATE courses SET launch_date = '2099-01-01', price_cents = 3900, early_price_cents = 2900 WHERE id = 'campo-copy'");
    const early = (await call('adm', path, 'GET')).data.course;
    assert.deepEqual([early.state, early.price, early.regularPrice], ['presale', 29, 39]);
    assert.deepEqual((await call('nadie', '/api/site-data', 'GET')).data.courses.map((course) => course.id), ['campo']);
});
