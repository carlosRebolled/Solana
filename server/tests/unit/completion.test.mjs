// Al terminar: evaluación final de una ruta con su constancia, y encuesta de un curso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORK, api, create, grade, one, run, school, submit } from '../support/coursework.mjs';
import { summarize, surveyInput } from '../../../site/js/completion-rules.js';

async function ready() {
    const env = await school();
    const made = await create(env, WORK);
    const id = made.id ?? made;
    await run(env, "UPDATE courses SET skills_es = 'Leer un sendero', skills_en = 'Read a trail' WHERE id = 'campo'");
    const path = { title_es: 'Primeros pasos', title_en: 'First steps', course_ids: ['campo'], requires: [], final_assignment_id: id };
    return { env, id, path };
}
const finish = (env) => run(env, "INSERT INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons) VALUES ('SFS-AAAA-BBBB', 'ana', 'campo', 'Ana Mora', 'Campo', 'Field', 2)");

test('la constancia de una ruta sale con los cursos terminados y la evaluación aprobada', async () => {
    const { env, id, path } = await ready();
    const wrong = await api(env, 'edi', 'POST', '/api/admin/paths', { ...path, id: 'ruta', course_ids: ['otro'] });
    assert.deepEqual([wrong.status, wrong.details.field], [400, 'final_assignment_id'], 'la evaluación es de uno de sus cursos');
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/paths', { ...path, id: 'ruta' })).status, 201);
    await submit(env, 'ana', id, { text: 'Mi trabajo' });
    const row = await one(env, "SELECT id FROM submissions WHERE status = 'submitted'");
    await grade(env, 'edi', row.id, { action: 'grade', points: 60 });
    await finish(env);
    let mine = await api(env, 'ana', 'GET', '/api/me/completion');
    assert.deepEqual([mine.paths[0].courses[0].done, mine.paths[0].grade, mine.records.length], [true, 60, 0], 'con 60 no aprueba');
    await grade(env, 'edi', row.id, { action: 'grade', points: 88 });
    mine = await api(env, 'ana', 'GET', '/api/me/completion');
    const [record] = mine.records;
    assert.deepEqual([record.grade, record.courses[0].skills_en, (await api(env, 'ana', 'GET', '/api/me/completion')).records.length], [88, 'Read a trail', 1]);
    const { certificate } = await api(env, null, 'GET', `/api/certificates/${record.folio}`);
    assert.deepEqual([certificate.kind, certificate.valid, certificate.name, 'grade' in certificate], ['path', true, 'Ana Mora', false], 'la nota no es pública');
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM notifications WHERE event_key LIKE 'path_record:%'")).n, 1);
    // Anularla usa el mismo control que un certificado.
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/certificates/${record.folio}`, { revoked: true })).status, 200);
    assert.equal((await api(env, null, 'GET', `/api/certificates/${record.folio}`)).certificate.valid, false);
    assert.deepEqual((await api(env, 'beto', 'GET', '/api/me/completion')).records, [], 'solo la persona que la ganó');
});

test('la encuesta la contesta quien terminó el curso y al equipo le llega sin nombre', async () => {
    const { env } = await ready();
    const answers = { clarity: 5, useful: 4, recommend: 3, comment: '  Más ejemplos  ' };
    assert.equal((await api(env, 'ana', 'PUT', '/api/me/surveys/campo', answers)).status, 403, 'todavía no lo termina');
    await finish(env);
    assert.equal((await api(env, 'ana', 'PUT', '/api/me/surveys/campo', { ...answers, useful: 9 })).details.field, 'useful');
    await api(env, 'ana', 'PUT', '/api/me/surveys/campo', answers);
    await api(env, 'ana', 'PUT', '/api/me/surveys/campo', { ...answers, recommend: 5 });
    const seen = await api(env, 'edi', 'GET', '/api/admin/surveys');
    assert.deepEqual([seen.courses.length, seen.courses[0].total, seen.courses[0].recommend, seen.comments[0].comment], [1, 1, 5, 'Más ejemplos']);
    assert.ok(!/ana|Mora/i.test(JSON.stringify(seen)), 'sin la persona');
    assert.equal((await api(env, 'ana', 'GET', '/api/admin/surveys')).status, 403);
});

test('los promedios llevan un decimal y falta avisar qué pregunta quedó sin contestar', () => {
    const row = (clarity) => ({ course_id: 'a', clarity, useful: 5, recommend: 5 });
    assert.equal(summarize([row(5), row(4), row(4)])[0].clarity, 4.3);
    assert.equal(surveyInput({ clarity: 3 }).missing, 'useful');
});
