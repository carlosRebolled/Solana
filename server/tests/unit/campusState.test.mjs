// El campus en dos dispositivos a la vez: lo que se guarda en uno no borra lo del otro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { mergeState } from '../../src/lib/stateMerge.js';
import { mergeText } from '../../../site/js/merge-text.js';
import { saveState, storeState, profile } from '../../src/services/AccountService.js';
import { createLesson, reorderLessons } from '../../src/services/CourseService.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { putState } from '../../src/controllers/AccountController.js';
import { stateRequest } from '../../src/requests/site.js';
import { createSession } from '../../src/lib/auth.js';
import { UserState } from '../../src/models/Account.js';

const PROGRESS = 'solara-demo-progress';
const NOTES = 'solara-demo-notes';
const merge = (key, base, mine, theirs) => JSON.parse(mergeState(key, Object.fromEntries(Object.entries({ base, mine, theirs }).map(([name, value]) => [name, value === null ? null : JSON.stringify(value)]))));
const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;

async function campus() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo' }, { id: 'aves', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon', early_price_cents: 1000, launch_date: '2999-01-01' }],
        lessons: [...[1, 2, 3].map((position) => ({ id: `c${position}`, course: 'campo', position })), { id: 'a1', course: 'aves', position: 1 }, { id: 'p1', course: 'pronto', position: 1 }],
        users: [{ id: 'ana' }, { id: 'beto' }]
    });
    for (const course of ['campo', 'pronto']) await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', ?, 'purchase')").bind(course).run();
    return env;
}
const ana = { id: 'ana', full_name: 'Ana', created_at: '2026-01-01T00:00:00Z' };
const put = (env, key, value, base) => storeState(env, ana, key, JSON.stringify(value), base === undefined ? undefined : base === null ? null : JSON.stringify(base));
const saved = async (env, key) => JSON.parse(await UserState.find(env.DB, 'ana', key));

// ---------- La regla ----------

test('listas: se suman las clases de los dos y se respeta lo que se desmarcó', () => {
    assert.deepEqual(merge(PROGRESS, [], ['campo:1'], ['campo:0']), ['campo:0', 'campo:1']);
    assert.deepEqual(merge(PROGRESS, ['campo:0', 'campo:1'], ['campo:1'], ['campo:0', 'campo:1', 'campo:2']), ['campo:1', 'campo:2']);
    // El otro dispositivo quitó un favorito y aquí se agregó otro.
    assert.deepEqual(merge('solara-demo-favorites', ['a', 'b'], ['a', 'b', 'c'], ['a']), ['a', 'c']);
    assert.deepEqual(merge(PROGRESS, null, ['campo:1'], ['campo:0']), ['campo:0', 'campo:1'], 'sin base, se suman');
});

test('si nadie más guardó, vale lo de este dispositivo; si aquí no cambió nada, lo del otro', () => {
    assert.deepEqual(merge(PROGRESS, ['campo:0'], [], ['campo:0']), []);
    assert.deepEqual(merge(PROGRESS, ['campo:0'], ['campo:0'], ['campo:0', 'campo:1']), ['campo:0', 'campo:1']);
    assert.deepEqual(merge(PROGRESS, null, ['campo:0'], null), ['campo:0']);
});

test('enviar dos veces lo mismo no cambia el resultado', () => {
    const cases = [
        [PROGRESS, ['campo:0'], ['campo:1'], ['campo:0', 'campo:2']],
        [NOTES, { campo: 'uno' }, { campo: 'uno\ndos' }, { campo: 'uno\ntres' }],
        ['solara-demo-activity', { '2026-01-01': { lessons: 1, seconds: 10 } }, { '2026-01-01': { lessons: 2, seconds: 40 } }, { '2026-01-01': { lessons: 1, seconds: 10 } }]
    ];
    for (const [key, base, mine, theirs] of cases) {
        const once = merge(key, base, mine, theirs);
        assert.deepEqual(merge(key, base, mine, once), once, key);
    }
});

test('notas: cada curso por separado, y en el mismo curso quedan las líneas de los dos', () => {
    assert.deepEqual(merge(NOTES, {}, { campo: 'nota uno' }, { aves: 'nota dos' }), { aves: 'nota dos', campo: 'nota uno' });
    assert.deepEqual(merge(NOTES, { campo: 'hola' }, { campo: 'hola\nuno' }, { campo: 'hola\ndos' }), { campo: 'hola\nuno\ndos' });
    // Borrar una nota se respeta, salvo que en el otro dispositivo se haya escrito más.
    assert.deepEqual(merge(NOTES, { campo: 'hola', aves: 'x' }, { aves: 'x' }, { campo: 'hola', aves: 'y' }), { aves: 'y' });
    assert.deepEqual(merge(NOTES, { campo: 'hola' }, {}, { campo: 'hola\nmás' }), { campo: 'hola\nmás' });
    // Lo escrito aquí queda primero y tal cual, para no mover el cursor de quien escribe.
    assert.equal(mergeText('a', 'a\nmi li', 'a\nla otra\n\na'), 'a\nmi li\nla otra');
    assert.equal(mergeText('a', '', 'a\nla otra'), 'la otra', 'si aquí se borró todo, no queda una línea vacía de primera');
});

test('tiempo de estudio: se suma lo de los dos dispositivos, sin bajar de cero', () => {
    const day = '2026-03-01';
    assert.deepEqual(merge('solara-demo-activity', { [day]: { lessons: 1, seconds: 100 } }, { [day]: { lessons: 2, seconds: 160 } }, { [day]: { lessons: 1, seconds: 130 }, '2026-03-02': { lessons: 0, seconds: 30 } }),
        { [day]: { lessons: 2, seconds: 190 }, '2026-03-02': { lessons: 0, seconds: 30 } });
    assert.deepEqual(merge('solara-demo-activity', { [day]: { lessons: 3, seconds: 0 } }, { [day]: { lessons: 0, seconds: 0 } }, { [day]: { lessons: 1, seconds: 5 } })[day], { lessons: 0, seconds: 5 });
});

test('marcas, historial, logros, perfil y posiciones', () => {
    const mark = (id) => ({ id, course: 'campo', lesson: 0, time: 5, text: id });
    assert.deepEqual(merge('solara-demo-marks', [mark('a'), mark('b')], [mark('b'), mark('c')], [mark('a'), mark('b'), mark('d')]).map((item) => item.id), ['b', 'd', 'c']);
    const event = (at) => ({ type: 'lesson', course: 'campo', lesson: 0, at });
    const log = merge('solara-demo-log', [event(1)], [event(30), event(1)], Array.from({ length: 40 }, (_, index) => event(index + 40)).reverse());
    assert.deepEqual([log.length, log[0].at, log.at(-1).at], [40, 79, 40]);
    assert.deepEqual(merge('solara-demo-badges', {}, { 'first-lesson': 200, 'three-lessons': 300 }, { 'first-lesson': 100 }), { 'first-lesson': 100, 'three-lessons': 300 });
    assert.deepEqual(merge('solara-demo-profile', { name: 'Ana', bio: '' }, { name: 'Ana M.', bio: '' }, { name: 'Ana', bio: 'Guía' }), { name: 'Ana M.', bio: 'Guía' });
    assert.deepEqual(merge('solara-demo-positions', { 'campo:0': 10 }, { 'campo:0': 50 }, { 'campo:0': 30, 'campo:1': 7 }), { 'campo:0': 50, 'campo:1': 7 });
    assert.deepEqual(merge('solara-demo-last', { course: 'campo', lesson: 0 }, { course: 'campo', lesson: 2 }, { course: 'aves', lesson: 0 }), { course: 'campo', lesson: 2 });
});

test('un valor con otra forma no rompe nada: vale el último en guardar', () => {
    assert.deepEqual(merge(NOTES, {}, ['raro'], { campo: 'x' }), ['raro']);
    assert.equal(mergeState(PROGRESS, { base: '[]', mine: '["campo:0"]', theirs: '{roto' }), '["campo:0"]');
    assert.deepEqual(merge(NOTES, {}, { ['__proto__']: 'x' }, { campo: 'y' }).campo, 'y');
});

// ---------- En la base de datos ----------

test('dos dispositivos abiertos a la vez: quedan las clases y las notas de los dos', async () => {
    const env = await campus();
    assert.deepEqual(await put(env, PROGRESS, ['campo:0'], null), { value: '["campo:0"]', earned: 10 });
    assert.equal((await put(env, PROGRESS, ['campo:1'], null)).value, '["campo:0","campo:1"]');
    await put(env, NOTES, { campo: 'nota uno' }, null);
    await put(env, NOTES, { campo: 'nota dos' }, null);
    assert.equal((await saved(env, NOTES)).campo, 'nota dos\nnota uno');
    assert.deepEqual((await all(env, 'SELECT position FROM lesson_progress ORDER BY position')).map((row) => row.position), [1, 2]);
});

test('guardados al mismo tiempo: ninguno se pierde', async () => {
    const env = await campus();
    await put(env, PROGRESS, ['campo:0'], null);
    await Promise.all(['campo:1', 'campo:2', 'aves:0'].map((item) => put(env, PROGRESS, ['campo:0', item], ['campo:0'])));
    assert.deepEqual((await saved(env, PROGRESS)).sort(), ['aves:0', 'campo:0', 'campo:1', 'campo:2']);
    assert.equal((await all(env, 'SELECT 1 FROM lesson_progress')).length, 4);
});

test('sin `base` (una página abierta desde antes) el valor reemplaza a lo guardado, y null lo borra', async () => {
    const env = await campus();
    await put(env, PROGRESS, ['campo:0', 'campo:1']);
    assert.deepEqual(await saveState(env, ana, PROGRESS, '["campo:2"]'), 10);
    assert.deepEqual(await saved(env, PROGRESS), ['campo:2']);
    await saveState(env, ana, PROGRESS, null);
    assert.equal(await UserState.find(env.DB, 'ana', PROGRESS), null);
    assert.equal((await all(env, 'SELECT 1 FROM lesson_progress')).length, 0);
});

test('una clase completada conserva su fecha al completar otra', async () => {
    const env = await campus();
    await put(env, PROGRESS, ['campo:0'], null);
    await env.DB.prepare("UPDATE lesson_progress SET completed_at = '2026-01-01T00:00:00Z'").run();
    await put(env, PROGRESS, ['campo:0', 'campo:1'], ['campo:0']);
    const rows = await all(env, 'SELECT position, completed_at FROM lesson_progress ORDER BY position');
    assert.equal(rows[0].completed_at, '2026-01-01T00:00:00Z');
    assert.notEqual(rows[1].completed_at, '2026-01-01T00:00:00Z');
});

test('las clases de un curso que todavía no abre no se agregan; las ya guardadas no se quitan', async () => {
    const env = await campus();
    const result = await put(env, PROGRESS, ['campo:0', 'pronto:0'], null);
    assert.deepEqual(result, { value: '["campo:0"]', earned: 10 });
    // El día del lanzamiento no aparece un certificado de clases que nadie pudo ver.
    await env.DB.prepare("UPDATE courses SET launch_date = '2020-01-01' WHERE id = 'pronto'").run();
    await put(env, PROGRESS, ['campo:0', 'campo:1'], ['campo:0']);
    assert.equal((await all(env, "SELECT 1 FROM certificates WHERE course_id = 'pronto'")).length, 0);
    // Si el curso vuelve a borrador para corregirlo, el avance guardado sigue ahí.
    await put(env, PROGRESS, ['campo:0', 'campo:1', 'pronto:0'], ['campo:0', 'campo:1']);
    await env.DB.prepare("UPDATE courses SET status = 'draft' WHERE id = 'pronto'").run();
    await put(env, PROGRESS, ['campo:0', 'campo:1', 'pronto:0', 'campo:2'], ['campo:0', 'campo:1', 'pronto:0']);
    assert.ok((await saved(env, PROGRESS)).includes('pronto:0'));
});

test('una clase que no existe no se agrega: la que se cree después con ese número no nace completada', async () => {
    const env = await campus();
    assert.deepEqual(await put(env, PROGRESS, ['campo:0', 'campo:3', 'no-existe:0'], null), { value: '["campo:0"]', earned: 10 });
});

test('una página abierta desde antes de mover las clases no marca una por otra', async () => {
    const env = await campus();
    const versions = async () => Object.fromEntries((await publicCatalog(env)).courses.map((course) => [course.id, course.lessonsVersion]));
    const send = async (value, base, lessons) => storeState(env, ana, PROGRESS, JSON.stringify(value), JSON.stringify(base), lessons);
    const before = await versions();
    await send(['campo:1'], [], before);
    // Agregar una clase al final no cambia el número de las demás.
    await createLesson(env, 'campo', { title_es: 'x', title_en: 'x', summary_es: '', summary_en: '', is_preview: 0, duration_s: null });
    assert.deepEqual(await versions(), before);
    const order = ['c3', 'c1', 'c2', ...(await all(env, "SELECT id FROM lessons WHERE course_id = 'campo' AND position = 4")).map((row) => row.id)];
    await reorderLessons(env, 'campo', order);
    assert.deepEqual(await saved(env, PROGRESS), ['campo:2'], 'c2 sigue completada');
    // Esa página termina c1, que para ella todavía es la primera (ahora la primera es c3).
    await assert.rejects(send(['campo:1', 'campo:0'], ['campo:1'], before), { status: 409, code: 'lessons_changed', details: { courses: ['campo'] } });
    assert.deepEqual(await saved(env, PROGRESS), ['campo:2']);
    // Los demás cursos se guardan igual, y con el orden nuevo también este.
    assert.equal((await send(['campo:1', 'aves:0'], ['campo:1'], before)).value, '["campo:2","aves:0"]');
    assert.equal((await send(['campo:2', 'aves:0', 'campo:1'], ['campo:2', 'aves:0'], await versions())).value, '["campo:2","aves:0","campo:1"]');
    // Guardar el mismo orden otra vez no obliga a nadie a recargar.
    const now = await versions();
    await reorderLessons(env, 'campo', order);
    assert.deepEqual(await versions(), now);
    assert.deepEqual((await profile(env, { ...ana, email: 'ana@example.test' })).lessonVersions, { campo: now.campo, pronto: 0 });
});

test('la API devuelve el valor unido solo si cambió, y rechaza a la página de otra cuenta', async () => {
    const env = await campus();
    const cookie = (await createSession(env, new Request('https://solara.test/'), 'ana')).split(';')[0];
    const call = (body, headers = {}) => putState(new Request('https://solara.test/api/me/state/x', { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: JSON.stringify(body) }), env, { key: PROGRESS });
    assert.deepEqual(await (await call({ value: '["campo:0"]', base: null })).json(), { ok: true, earned: 10 });
    assert.deepEqual(await (await call({ value: '["campo:1"]', base: null }, { 'X-Solara-Account': 'ana' })).json(), { ok: true, earned: 10, value: '["campo:0","campo:1"]' });
    await assert.rejects(call({ value: '[]' }, { 'X-Solara-Account': 'beto' }), { status: 409, code: 'other_account' });
    assert.deepEqual(await saved(env, PROGRESS), ['campo:0', 'campo:1']);
    assert.throws(() => stateRequest({ value: '[]', base: 5 }), { status: 400 });
    assert.throws(() => stateRequest({ value: '{roto', base: '[]' }), { status: 400 });
});

test('calendario: un pendiente marcado en un dispositivo y movido de día en el otro sigue hecho', () => {
    const entry = (date, ...done) => JSON.stringify([{ id: 'a', kind: 'todo', title: 'Comprar botas', date, color: 'lilac', ...(done.length ? { done } : {}) }]);
    const merge = (base, mine, theirs) => JSON.parse(mergeState('solara-demo-calendar', { base, mine, theirs }))[0];
    const [open, ready, moved, both] = [entry('2027-01-10'), entry('2027-01-10', '2027-01-10'), entry('2027-01-12'), entry('2027-01-12', '2027-01-12')];
    for (const result of [merge(open, ready, moved), merge(open, moved, ready)]) assert.deepEqual([result.date, result.done], ['2027-01-12', ['2027-01-12']]);
    for (const result of [merge(ready, open, both), merge(ready, both, open)]) assert.deepEqual([result.date, result.done], ['2027-01-12', undefined], 'y si se desmarcó, queda sin hacer');
});
