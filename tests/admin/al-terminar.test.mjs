// Vistas nuevas del panel: instituciones interesadas, metas de ingresos, encuestas de cursos, revisión de calidad, rúbrica y biblioteca de fuentes del blog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './es.mjs';

const { surveysPage } = await import('../../site/admin/views/surveys.js');
const { qualityCard, qualityQuestion } = await import('../../site/admin/views/course-aids.js');
const { rubricPart, blankWork } = await import('../../site/admin/views/coursework.js');
const { rubricLine } = await import('../../site/admin/views/submissions.js');
const { sourcesPage } = await import('../../site/admin/views/blog-library.js');
const { prospectsView } = await import('../../site/admin/views/prospects.js');
const { goalsForm, goalsView } = await import('../../site/admin/views/goals.js');
const { gradeRubric } = await import('../../site/js/coursework-rules.js');
const BAD = '<img src=x onerror=alert(1)>';
const safe = (html) => assert.ok(!html.includes('<img src=x'), 'el texto se escapa');

test('las encuestas muestran promedios y comentarios, o dicen dónde se contestan', () => {
    const html = surveysPage({ courses: [{ course_id: 'a', course_title: BAD, course_title_en: BAD, total: 3, clarity: 4.3, useful: 5, recommend: 4 }], comments: [{ course_id: 'a', course_title: 'A', course_title_en: 'A', comment: BAD, day: '2026-12-30' }] });
    safe(html);
    assert.match(html, /4[.,]3/);
    assert.match(surveysPage({ courses: [], comments: [] }), /Certificados|Certificates/);
});

test('la revisión de calidad enlaza a lo que falta y pregunta antes de publicar', () => {
    const lesson = { title_es: 'Uno', title_en: 'One', video_key: null, captions: [], questions: 1 };
    const html = qualityCard({ status: 'draft', description_es: 'a', description_en: 'b' }, [lesson], '#/courses/a');
    assert.match(html, /data-goto="clases"/);
    assert.match(html, /data-goto="textos"/);
    assert.match(qualityQuestion({}, [lesson]), /\?$/);
    const whole = { description_es: 'a', description_en: 'b', skills_es: 'a', skills_en: 'b' };
    assert.equal(qualityQuestion(whole, [{ ...lesson, video_key: 'v', captions: ['es'] }]), '');
    assert.equal(qualityCard({ status: 'archived' }, [lesson], '#'), '');
});

test('la rúbrica se arma por criterios y la nota va saliendo', () => {
    const rubric = [{ id: 'a', text_es: BAD, text_en: BAD, points: 30 }, { id: 'b', text_es: 'B', text_en: 'B', points: 10 }];
    safe(rubricPart({ ...blankWork('written'), rubric }));
    assert.match(rubricLine(gradeRubric(rubric, { a: 30 })), /30/);
    assert.match(rubricLine(gradeRubric(rubric, { a: 30, b: 5 })), /88/);
});

test('la biblioteca de fuentes escapa lo escrito', () => {
    safe(sourcesPage({ sources: [{ id: 'b1', title: BAD, author: BAD, year: 2024, url: 'https://a.org', origin: 'primary', topic: 'educacion', supports: BAD, checks: 'author,date', posts: [], updated_at: '2026-12-30T00:00:00Z' }], filters: {} }));
});

test('las instituciones interesadas muestran lo atrasado y los mensajes sin seguimiento', () => {
    const row = { id: 'a', name: BAD, contact: BAD, email: '', people: 5, stage: 'call', owner_name: null, next_step: BAD, next_on: '2026-01-01', note: '' };
    const html = prospectsView({ prospects: [row], waiting: [{ id: 'm', name: BAD, email: 'a@b.co', message: BAD, created_at: '2026-01-01T00:00:00Z' }], today: '2026-01-02' });
    safe(html);
    assert.match(html, /Atrasado|Overdue/);
    assert.match(html, /data-follow-message/);
    assert.doesNotMatch(prospectsView({ prospects: [{ ...row, stage: 'won' }], waiting: [], today: '2026-01-02' }), /Atrasado|Overdue/);
});

test('las metas del mes comparan lo que entró; sin meta no se inventa un avance', () => {
    const data = { month: '2026-12', income: { courses: 15000, paths: 0, total: 60000, organizations: 45000 }, goals: { courses: 30000, paths: null, total: 50000 } };
    const html = goalsView(data, '2026-12');
    assert.match(html, /50 %/);
    assert.match(html, /Sin meta|No goal/);
    assert.match(html, /Cumplida|Reached/);
    assert.doesNotMatch(html, /Mes siguiente|Next month/);
    assert.match(goalsForm('2026-12', data.goals), /value="300"/);
});
