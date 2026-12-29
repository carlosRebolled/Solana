// Ficha del curso: dónde se detiene la gente, lo que falta para publicarlo, la tarjeta del catálogo y la clase como la ve el estudiante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './es.mjs';

const { courseReach } = await import('../../site/admin/core/course-reach.js');
const { catalogCard } = await import('../../site/admin/views/course-aids.js');
const { lessonPreview } = await import('../../site/admin/views/lesson-preview.js');

const lessons = [1, 2, 3].map((position) => ({ id: `l${position}`, position }));
const done = (...totals) => totals.map((total, index) => ({ position: index + 1, total }));

test('avance: señala la clase antes de la que se detiene más gente, solo con números que digan algo', () => {
    const reach = courseReach({ lessons, completions: done(18, 10, 9), enrollments: 27 });
    assert.deepEqual(reach.stop && [reach.stop.lesson.id, reach.stop.before.id, reach.stop.stopped, reach.stop.of], ['l2', 'l1', 8, 18]);
    assert.equal(courseReach({ lessons, completions: done(4, 0, 0), enrollments: 4 }).stop, null, 'con cuatro personas no se señala nada');
    assert.equal(courseReach({ lessons, completions: done(9, 8, 8), enrollments: 20 }).stop, null, 'una sola persona de diferencia no dice nada');
    assert.equal(courseReach({ lessons, completions: done(3), enrollments: 1 }).total, 3, 'nunca «3 de 1»');
});

test('tarjeta del catálogo: el precio sale solo cuando el curso está a la venta, y todo escapado', () => {
    assert.match(catalogCard({ title_es: 'Mareas', status: 'published', price: '39' }, { src: 'a.webp', lessons: 2 }), /\$39\sUSD/);
    const soon = catalogCard({ title_es: '<b>Mareas', status: 'coming_soon', price: '39' }, { src: 'a.webp', lessons: 0 });
    assert.doesNotMatch(soon, /39|<b>/);
    assert.match(soon, /cat-card-notify/);
});

test('vista previa de la clase: su guía o los pasos de siempre, el otro idioma si falta uno, y todo escapado', () => {
    const html = lessonPreview({ title_es: 'Mareas', title_en: '', guide_es: 'Uno\n<b>Dos', guide_en: '' }, { language: 'en', place: { number: 1, total: 2 } });
    assert.match(html, /<h3>Mareas<\/h3>/);
    assert.match(html, /To practice/);
    assert.match(html, /<li>&lt;b&gt;Dos<\/li>/);
    assert.match(html, /Falta escribir en este idioma: el título, la guía/);
    assert.match(html, /doesn’t have a video yet/);
    assert.match(lessonPreview({ title_es: 'x' }, { language: 'es' }), /Mira el video y pausa/);
});

test('avisos programados: a quién, cuándo y qué puede hacer cada quien; todo escapado', async () => {
    const { audienceText, scheduledList } = await import('../../site/admin/views/notifications.js');
    const row = { id: 's1', kind: 'notice', audience: 'course', course_title: 'Campo', segment: 'stalled', idle_days: 14, title_es: '<i>Hola', title_en: 'Hi', send_at: '2099-01-05T14:00:00.000Z', author: 'Edi', mine: false };
    assert.equal(audienceText(row), 'Estudiantes de «Campo» sin avanzar hace 14 días');
    assert.equal(scheduledList([], true), '');
    const theirs = scheduledList([row], false);
    assert.doesNotMatch(theirs, /data-move|data-cancel|<i>/, 'lo de otra persona se ve, pero no se cambia');
    assert.match(scheduledList([row], true), /data-move[\s\S]*data-cancel/);
    const nobody = scheduledList([{ ...row, sent_at: '2099-01-05T14:00:01.000Z' }], true);
    assert.match(nobody, /ya no había a quién enviarla/);
    assert.doesNotMatch(nobody, /data-move/);
});

test('agenda: cada tipo de lo que tiene fecha lleva su nombre en la leyenda', async () => {
    const source = (await import('node:fs')).readFileSync(new URL('../../site/admin/views/tasks.js', import.meta.url), 'utf8');
    const types = [...source.match(/const KINDS = \{([\s\S]*?)\n\};/)[1].matchAll(/^ {4}(\w+): \{ icon/gm)].map((match) => match[1]);
    const legend = source.match(/class="agenda-key"[^\n]*/)[0];
    assert.ok(types.length >= 6);
    for (const type of types) assert.match(legend, new RegExp(`\\b${type}: tr\\(`), type);
});

test('avance por clase: perfil, frase de dónde se detienen y barras; nunca con dos personas', async () => {
    const { reachCard, stoppedText } = await import('../../site/admin/views/reach.js');
    const stations = (...values) => values.map(([done, waiting], index) => ({ id: `l${index}`, position: index + 1, title_es: `<b>Clase ${index + 1}`, title_en: `Lesson ${index + 1}`, done, waiting }));
    const course = { id: 'campo' };
    const totals = { total: 27, stalled: 8 };
    const html = reachCard({ course, lessons: stations([18, 5], [10, 2], [9, 1]), totals, days: 14 });
    assert.match(html, /is-profile[\s\S]*18 de 27/);
    assert.match(html, /5 de las 8 personas sin avanzar hace 14 días se quedaron antes de <a [^>]*>«&lt;b&gt;Clase 1»/);
    assert.doesNotMatch(html, /<b>Clase/);
    assert.equal(stoppedText({ course, lessons: stations([1, 1]), totals: { total: 4, stalled: 1 }, days: 14 }), '');
    assert.doesNotMatch(reachCard({ course, lessons: stations(...Array.from({ length: 13 }, () => [3, 0])), totals, days: 14 }), /is-profile/, 'con muchas clases, barras');
    assert.match(reachCard({ course, lessons: stations([0, 0]), totals, days: 14 }), /Todavía nadie/);
    assert.equal(reachCard({ course, lessons: [], totals, days: 14 }), '');
});

test('duplicar una clase: en un curso que ya se ve se avisa que la copia sale enseguida', async () => {
    const { copyLessonText } = await import('../../site/admin/views/courses.js');
    for (const status of ['published', 'coming_soon']) assert.match(copyLessonText({ id: 'campo', status }), /la copia aparece ahí enseguida/);
    assert.doesNotMatch(copyLessonText({ id: 'campo', status: 'draft' }), /enseguida/);
});
