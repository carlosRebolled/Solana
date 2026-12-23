// Cursos y clases con estudiantes: nada a la venta queda vacío, nadie pierde el acceso sin que el panel avise, y al
// mover o borrar clases el avance de cada persona sigue a su clase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import * as catalog from '../../src/services/CourseService.js';
import { saveState } from '../../src/services/AccountService.js';
import { certificatesFor } from '../../src/services/CertificateService.js';
import { courseRequest } from '../../src/requests/catalog.js';
import { UserState } from '../../src/models/Account.js';
import { CourseLead } from '../../src/models/CourseLead.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;

const ana = { id: 'ana', full_name: 'Ana', created_at: '2026-01-01T00:00:00Z' };
const admin = { id: 'jefa', role: 'admin' };
const editor = { id: 'colabora', role: 'editor' };

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [
            { id: 'campo', topic: 'campo' }, { id: 'aves', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon' },
            { id: 'reserva', topic: 'campo', status: 'coming_soon', early_price_cents: 1000, launch_date: '2999-01-01' }
        ],
        lessons: [...['uno', 'dos', 'tres'].map((id, index) => ({ id, course: 'campo', position: index + 1 })), { id: 'ave', course: 'aves', position: 1 }, { id: 'res', course: 'reserva', position: 1 }],
        users: [{ id: 'ana' }, { id: 'beto' }]
    });
    return env;
}
const enroll = (env, course, user = 'ana') => env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES (?, ?, 'purchase')").bind(user, course).run();
const form = async (env, id, changes) => {
    const row = await one(env, 'SELECT * FROM courses WHERE id = ?', id);
    return courseRequest(env.DB, { ...row, price: row.price_cents / 100, ...changes });
};
const save = (env, key, value, user = ana) => saveState(env, user, `solara-demo-${key}`, JSON.stringify(value));
const saved = async (env, key, user = 'ana') => JSON.parse(await UserState.find(env.DB, user, `solara-demo-${key}`));

// ---------- Cursos ----------

test('no se crea un curso ya publicado: todavía no tiene clases', async () => {
    const env = await school();
    const data = await form(env, 'campo', { title_es: 'Nuevo', status: 'published' });
    await assert.rejects(catalog.createCourse(env, 'nuevo', data), (error) => error.status === 400 && error.details.field === 'status');
    assert.equal(await one(env, "SELECT 1 FROM courses WHERE id = 'nuevo'"), null);
    await catalog.createCourse(env, 'nuevo', { ...data, status: 'draft' });
});

test('un curso con estudiantes no pasa a borrador ni a Próximamente sin confirmarlo', async () => {
    const env = await school();
    for (const user of ['ana', 'beto']) await enroll(env, 'campo', user);
    for (const status of ['draft', 'coming_soon']) {
        await assert.rejects(catalog.updateCourse(env, 'campo', await form(env, 'campo', { status })), (error) => {
            assert.deepEqual([error.status, error.code, error.details], [409, 'needs_confirmation', { students: 2 }]);
            return /2 personas tienen este curso/.test(error.message);
        });
        assert.equal((await one(env, "SELECT status FROM courses WHERE id = 'campo'")).status, 'published');
    }
    // Archivarlo no quita el acceso, y un curso sin estudiantes tampoco pregunta.
    await catalog.updateCourse(env, 'campo', await form(env, 'campo', { status: 'archived' }));
    await catalog.updateCourse(env, 'aves', await form(env, 'aves', { status: 'draft' }));
    // Confirmado, sí cambia.
    await catalog.updateCourse(env, 'campo', await form(env, 'campo', { status: 'draft' }), { confirmed: true });
    assert.equal((await one(env, "SELECT status FROM courses WHERE id = 'campo'")).status, 'draft');
});

test('un Early Bird ya reservado también pregunta antes de volver a borrador', async () => {
    const env = await school();
    await enroll(env, 'reserva');
    await assert.rejects(catalog.updateCourse(env, 'reserva', await form(env, 'reserva', { status: 'draft' })), /1 persona tiene este curso y no podría/);
});

test('borrar un curso con interesados: solo la administración y después de confirmarlo', async () => {
    const env = await school();
    await CourseLead.save(env.DB, { course_id: 'pronto', name: 'Luis', email: 'luis@example.test', phone: '', language: 'es', user_id: null, consent_at: '2026-12-01T00:00:00Z' });
    await assert.rejects(catalog.deleteCourse(env, 'pronto', { user: editor, confirmed: true }), { status: 403 });
    await assert.rejects(catalog.deleteCourse(env, 'pronto', { user: admin }), (error) => error.code === 'needs_confirmation' && error.details.leads === 1);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM course_leads')).n, 1);
    await catalog.deleteCourse(env, 'pronto', { user: admin, confirmed: true });
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM course_leads')).n, 0);
});

test('dos personas editando lo mismo: la segunda no borra lo que guardó la primera', async () => {
    const env = await school();
    const opened = (await one(env, "SELECT updated_at FROM courses WHERE id = 'campo'")).updated_at;
    const { updated_at } = await catalog.updateCourse(env, 'campo', await form(env, 'campo', { title_es: 'Primera' }), { version: opened });
    await assert.rejects(catalog.updateCourse(env, 'campo', await form(env, 'campo', { title_es: 'Segunda' }), { version: opened }), { status: 409, code: 'stale' });
    assert.equal((await one(env, "SELECT title_es FROM courses WHERE id = 'campo'")).title_es, 'Primera');
    // Se cortó la conexión justo después de guardar y lo intenta otra vez: ya está guardado, no es un choque.
    assert.deepEqual(await catalog.updateCourse(env, 'campo', await form(env, 'campo', { title_es: 'Primera' }), { version: opened }), { changed: {}, updated_at });
    await catalog.updateCourse(env, 'campo', await form(env, 'campo', { title_es: 'Tercera' }), { version: updated_at });

    const lesson = { title_es: 'Uno', title_en: 'One', summary_es: '', summary_en: '', is_preview: 0, duration_s: null };
    const before = (await one(env, "SELECT updated_at FROM lessons WHERE id = 'uno'")).updated_at;
    const saved = await catalog.updateLesson(env, 'uno', lesson, { version: before });
    await assert.rejects(catalog.updateLesson(env, 'uno', { ...lesson, title_es: 'Otra' }, { version: before }), { code: 'stale' });
    assert.deepEqual(await catalog.updateLesson(env, 'uno', lesson, { version: before }), saved, 'repetir el mismo guardado no es un choque');
    await assert.rejects(catalog.updateLesson(env, 'nohay', lesson), { status: 404 });
    // Un formulario que no manda la fecha se guarda como siempre.
    await catalog.updateLesson(env, 'uno', lesson);
});

// ---------- Clases ----------

test('un curso a la venta no se queda sin clases, tampoco en Early Bird ni ya lanzado', async () => {
    const env = await school();
    await assert.rejects(catalog.deleteLesson(env, 'res'), { status: 409, code: 'conflict' });
    await env.DB.prepare("UPDATE courses SET launch_date = '2020-01-01' WHERE id = 'reserva'").run();
    await assert.rejects(catalog.deleteLesson(env, 'res'), { status: 409, code: 'conflict' });
    await env.DB.prepare("UPDATE courses SET status = 'draft' WHERE id = 'reserva'").run();
    await catalog.deleteLesson(env, 'res');
});

test('al cambiar el orden, el avance de cada persona sigue a su clase', async () => {
    const env = await school();
    await enroll(env, 'campo');
    await save(env, 'progress', ['campo:0', 'aves:0', 'campo:1']);
    await save(env, 'positions', { 'campo:0': 12.5, 'aves:0': 3, 'campo:2': 40 });
    await save(env, 'marks', [{ id: 'm1', course: 'campo', lesson: 0, time: 5, text: 'la "primera"' }, { id: 'm2', course: 'aves', lesson: 0, time: 1, text: 'ave' }]);
    await save(env, 'log', [{ type: 'lesson', course: 'campo', lesson: 1, at: 30 }, { type: 'course', course: 'aves', at: 20 }, { type: 'lesson', course: 'campo', lesson: 0, at: 10 }]);
    await save(env, 'last', { course: 'campo', lesson: 1 });
    await save(env, 'notes', { campo: 'campo:0 es la mejor' });
    await env.DB.prepare("UPDATE lesson_progress SET completed_at = '2026-01-0' || position").run();

    await catalog.reorderLessons(env, 'campo', ['tres', 'uno', 'dos']);
    assert.deepEqual((await all(env, "SELECT id FROM lessons WHERE course_id = 'campo' ORDER BY position")).map((row) => row.id), ['tres', 'uno', 'dos']);
    assert.deepEqual(await saved(env, 'progress'), ['campo:1', 'aves:0', 'campo:2']);
    assert.deepEqual(await saved(env, 'positions'), { 'campo:1': 12.5, 'aves:0': 3, 'campo:0': 40 });
    assert.deepEqual(await saved(env, 'marks'), [{ id: 'm1', course: 'campo', lesson: 1, time: 5, text: 'la "primera"' }, { id: 'm2', course: 'aves', lesson: 0, time: 1, text: 'ave' }]);
    assert.deepEqual((await saved(env, 'log')).map((item) => [item.course, item.lesson, item.at]), [['campo', 2, 30], ['aves', undefined, 20], ['campo', 1, 10]]);
    assert.deepEqual(await saved(env, 'last'), { course: 'campo', lesson: 2 });
    assert.deepEqual(await saved(env, 'notes'), { campo: 'campo:0 es la mejor' }, 'las notas son por curso y no cambian');
    assert.deepEqual((await all(env, "SELECT course_id, position, completed_at FROM lesson_progress ORDER BY course_id, position")).map((row) => Object.values(row)),
        [['aves', 1, '2026-01-01'], ['campo', 2, '2026-01-01'], ['campo', 3, '2026-01-02']]);
});

test('mover y borrar clases no da un certificado a quien no terminó', async () => {
    const env = await school();
    await enroll(env, 'campo');
    await save(env, 'progress', ['campo:0', 'campo:1']);
    await catalog.reorderLessons(env, 'campo', ['tres', 'uno', 'dos']);
    await assert.rejects(catalog.deleteLesson(env, 'uno'), (error) => error.code === 'needs_confirmation' && error.details.students === 1);
    await catalog.deleteLesson(env, 'uno', { confirmed: true });
    assert.deepEqual(await saved(env, 'progress'), ['campo:1']);
    assert.deepEqual(await certificatesFor(env, ana), [], 'nunca vio «tres»');
    // Lo de la clase borrada se quita; quien estaba en ella vuelve al comienzo del curso.
    await save(env, 'last', { course: 'campo', lesson: 1 });
    await save(env, 'marks', [{ id: 'a', course: 'campo', lesson: 0 }, { id: 'b', course: 'campo', lesson: 1 }]);
    await catalog.deleteLesson(env, 'dos', { confirmed: true });
    assert.deepEqual([await saved(env, 'last'), (await saved(env, 'marks')).map((mark) => mark.id), await saved(env, 'progress')], [{ course: 'campo', lesson: 0 }, ['a'], []]);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM lesson_progress')).n, 0);
});

test('datos raros guardados por un navegador no impiden ordenar las clases', async () => {
    const env = await school();
    const raw = (key, value, user) => env.DB.prepare('INSERT INTO user_state (user_id, key, value) VALUES (?, ?, ?)').bind(user, `solara-demo-${key}`, value).run();
    await raw('marks', JSON.stringify(['campo', 5, null, { course: 'campo', lesson: 0 }]), 'ana');
    await raw('progress', '{"campo":1}', 'ana');
    await raw('last', '"campo"', 'ana');
    await raw('log', `${'['.repeat(1500)}"campo"${']'.repeat(1500)}`, 'ana');
    await raw('positions', '{roto campo', 'beto');
    await catalog.reorderLessons(env, 'campo', ['tres', 'dos', 'uno']);
    assert.deepEqual(await saved(env, 'marks'), [{ course: 'campo', lesson: 2 }]);
    assert.deepEqual(await saved(env, 'progress'), { campo: 1 });
});

test('los créditos ya ganados siguen a su clase al moverla, y los de una clase borrada no estorban', async () => {
    const env = await school();
    await enroll(env, 'campo');
    const rewards = async () => (await all(env, "SELECT reference, amount FROM credit_ledger WHERE user_id = 'ana' AND reason = 'lesson' ORDER BY reference")).map((row) => row.reference);
    await save(env, 'progress', ['campo:0']);
    assert.deepEqual(await rewards(), ['campo:1']);
    await catalog.reorderLessons(env, 'campo', ['dos', 'tres', 'uno']);
    assert.deepEqual(await rewards(), ['campo:3']);
    // Otra clase da sus créditos una sola vez: «uno» no se vuelve a pagar y «dos», que ocupa su número anterior, sí.
    await save(env, 'progress', ['campo:2', 'campo:0']);
    assert.deepEqual(await rewards(), ['campo:1', 'campo:3']);
    await catalog.deleteLesson(env, 'dos', { confirmed: true });
    assert.deepEqual(await rewards(), ['campo:2', 'campo:borrada:dos'], 'se conservan los créditos de la clase borrada');
    await save(env, 'progress', ['campo:1', 'campo:0']);
    assert.deepEqual(await rewards(), ['campo:1', 'campo:2', 'campo:borrada:dos']);
});

test('dos personas cambiando las clases a la vez no dejan huecos en la numeración', async () => {
    const env = await school();
    const lessons = async () => (await all(env, "SELECT id, position FROM lessons WHERE course_id = 'campo' ORDER BY position")).map((row) => `${row.id}@${row.position}`);
    await Promise.all([catalog.deleteLesson(env, 'uno'), catalog.deleteLesson(env, 'dos')]);
    assert.deepEqual(await lessons(), ['tres@1']);
    const created = { title_es: 'Nueva', title_en: 'New', summary_es: '', summary_en: '', is_preview: 0, duration_s: null };
    const { id: first } = await catalog.createLesson(env, 'campo', created);
    const [, { id: second }] = await Promise.all([catalog.deleteLesson(env, 'tres'), catalog.createLesson(env, 'campo', created)]);
    assert.deepEqual(await lessons(), [`${first}@1`, `${second}@2`]);
    // Una lista vieja, sin la clase que otra persona acaba de crear: esa queda al final.
    await catalog.reorderLessons(env, 'campo', [second]);
    assert.deepEqual(await lessons(), [`${second}@1`, `${first}@2`]);
});

test('si dos personas borran a la vez las dos últimas clases de un curso a la venta, queda una', async () => {
    const env = await school();
    await enroll(env, 'campo');
    await catalog.deleteLesson(env, 'tres');
    await save(env, 'progress', ['campo:0', 'campo:1']);
    const results = await Promise.allSettled(['uno', 'dos'].map((id) => catalog.deleteLesson(env, id, { confirmed: true })));
    assert.deepEqual(results.map((result) => result.reason?.message ?? 'bien'), ['bien', 'Un curso a la venta necesita al menos una clase.']);
    assert.deepEqual((await all(env, "SELECT id, position FROM lessons WHERE course_id = 'campo'")).map((row) => [row.id, row.position]), [['dos', 1]]);
    assert.deepEqual(await saved(env, 'progress'), ['campo:0'], 'la que se queda conserva su avance');
    // La misma clase borrada dos veces a la vez: la segunda dice que ya no está.
    await env.DB.prepare("UPDATE courses SET status = 'draft' WHERE id = 'campo'").run();
    const twice = await Promise.allSettled([1, 2].map(() => catalog.deleteLesson(env, 'dos', { confirmed: true })));
    assert.deepEqual(twice.map((result) => result.reason?.status ?? 200), [200, 404]);
});

test('dos clases creadas a la vez quedan en posiciones distintas', async () => {
    const env = await school();
    const lesson = (title) => ({ title_es: title, title_en: title, summary_es: '', summary_en: '', is_preview: 0, duration_s: null });
    const created = await Promise.all(['a', 'b', 'c'].map((title) => catalog.createLesson(env, 'campo', lesson(title))));
    assert.deepEqual(created.map((item) => item.position).sort(), [4, 5, 6]);
    assert.equal((await catalog.createLesson(env, 'pronto', lesson('primera'))).position, 1);
    await assert.rejects(catalog.createLesson(env, 'nohay', lesson('x')), { status: 404 });
});
