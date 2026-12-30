// Cursos: competencias, rúbrica con que se califica un trabajo y revisión de calidad antes de publicar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORK, api, create, detail, grade, one, school, submit } from '../support/coursework.mjs';
import { gradeRubric } from '../../../site/js/coursework-rules.js';
import { qualityOf } from '../../../site/js/course-quality.js';

const RUBRIC = [{ text_en: 'Context', text_es: 'Contexto', points: 30 }, { text_en: 'Sketch', points: 10 }, { text_en: '  ', points: 5 }];

test('con rúbrica se califica criterio por criterio y la persona ve sus puntos', async () => {
    const env = await school();
    const made = await create(env, { ...WORK, rubric: RUBRIC });
    const id = made.id ?? made;
    const before = await detail(env, 'ana', id);
    assert.deepEqual(before.assignment.rubric.map((row) => [row.text_es, row.points]), [['Contexto', 30], ['Sketch', 10]], 'sin el criterio vacío');
    await submit(env, 'ana', id, { text: 'Mi trabajo de campo' });
    const row = await one(env, "SELECT id FROM submissions WHERE status = 'submitted'");
    const [a, b] = before.assignment.rubric.map((item) => item.id);
    const short = await grade(env, 'edi', row.id, { action: 'grade', points: { [a]: 30 } });
    assert.deepEqual([short.status, short.details?.reason], [400, 'marks'], 'faltan puntos de un criterio');
    assert.equal((await grade(env, 'edi', row.id, { action: 'grade', points: { [a]: 24, [b]: 99 } })).submission.grade, 85, 'nunca más de lo que vale');
    // Cambiar la rúbrica después no altera la nota puesta.
    const now = await one(env, 'SELECT updated_at FROM assignments');
    await api(env, 'edi', 'PUT', `/api/admin/assignments/${id}`, { rubric: [], updated_at: now.updated_at });
    const [sent] = (await detail(env, 'ana', id)).submissions;
    assert.deepEqual([sent.grade, sent.rubric.map((item) => item.got)], [85, [24, 10]]);
});

test('la nota de una rúbrica sale de sus puntos', () => {
    const rubric = [{ id: 'a', points: 3 }, { id: 'b', points: 1 }];
    assert.deepEqual([gradeRubric(rubric, { a: 1.5, b: 1 }).grade, gradeRubric(rubric, { a: 3 }).pending], [63, ['b']]);
});

test('las competencias se guardan limpias y solo las recibe quien tiene el curso', async () => {
    const env = await school();
    const { course } = await api(env, 'edi', 'GET', '/api/admin/courses/campo');
    const body = { ...course, skills_en: ' Read a trail \n\n Keep a notebook ', skills_es: 'Leer un sendero' };
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/courses/campo', { ...body, skills_en: 'x\n'.repeat(13) })).status, 400);
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/courses/campo', body)).status, 200);
    assert.deepEqual((await api(env, 'ana', 'GET', '/api/me')).skills.campo, ['Leer un sendero', 'Read a trail\nKeep a notebook']);
    assert.ok(!JSON.stringify(await api(env, 'ana', 'GET', '/api/site-data')).includes('Read a trail'), 'el catálogo público no las trae');
});

test('la revisión de calidad dice qué falta y en cuántas clases', () => {
    const lesson = { title_es: 'Uno', title_en: 'One', summary_es: '', video_key: 'v', captions: ['es'], questions: 1 };
    const course = { description_es: 'a', description_en: 'b', skills_es: 'a', skills_en: 'b' };
    assert.ok(qualityOf(course, [lesson]).every((item) => item.done));
    const lacking = qualityOf({ ...course, skills_en: '' }, [lesson, { ...lesson, captions: [], questions: 0 }, { status: 'draft' }]).filter((item) => !item.done);
    assert.deepEqual(lacking.map((item) => [item.key, item.count]), [['skills', 0], ['captions', 1], ['practice', 1]]);
    assert.ok(qualityOf(course, []).some((item) => item.key === 'videos' && !item.done), 'sin clases nada está listo');
});
