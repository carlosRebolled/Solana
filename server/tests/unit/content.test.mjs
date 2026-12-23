// Contenido en el panel: lo que le falta a cada curso, publicar sin precio, artículos sin inglés y dónde se usa cada imagen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', image: 'bosque' }, { id: 'sin-precio', topic: 'campo', title: 'Aves', status: 'draft', price_cents: null }],
        lessons: [{ id: 'l1', course: 'campo', position: 1 }, { id: 'l2', course: 'campo', position: 2 }, { id: 'l3', course: 'sin-precio', position: 1 }],
        users: [{ id: 'ana', name: 'Ana' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }]
    });
    return env;
}

const cookies = new WeakMap();
async function api(env, user, method, path, body, headers = {}) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: known[user], ...headers }, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: response.status, ...(await response.json()) };
}

test('cursos: la lista dice cuántas clases no tienen su texto en inglés', async () => {
    const env = await school();
    const lacking = async () => Object.fromEntries((await api(env, 'edi', 'GET', '/api/admin/courses')).courses.map((course) => [course.id, course.lessons_no_english]));
    assert.deepEqual(await lacking(), { campo: 2, 'sin-precio': 1 }, 'el título es igual en los dos idiomas');
    await run(env, "UPDATE lessons SET title_en = 'One' WHERE id = 'l1'");
    assert.equal((await lacking()).campo, 1);
    await run(env, "UPDATE lessons SET summary_es = 'Resumen' WHERE id = 'l1'");
    assert.equal((await lacking()).campo, 2, 'con resumen solo en español también falta');
});

test('cursos: publicar sin precio pide confirmarlo; en Early Bird no se puede', async () => {
    const env = await school();
    const course = { title_es: 'Aves', title_en: 'Birds', topic: 'campo', image: 'forest', price: null, status: 'published' };
    const save = (body, headers) => api(env, 'jefa', 'PUT', '/api/admin/courses/sin-precio', { ...course, ...body }, headers);
    const status = async () => (await env.DB.prepare("SELECT status FROM courses WHERE id = 'sin-precio'").first()).status;
    const asked = await save({});
    assert.equal(asked.status, 409);
    assert.match(asked.error.message, /no tiene precio.*¿Publicarlo de todas formas\?/);
    assert.equal(await status(), 'draft', 'sin confirmar no cambia nada');
    assert.equal((await save({}, { 'X-Solara-Confirm': '1' })).status, 200);
    assert.equal(await status(), 'published');
    // Ya estaba publicado sin precio: guardar otra cosa no vuelve a preguntar.
    assert.equal((await save({ title_es: 'Aves del bosque' })).status, 200);
    const presale = await save({ status: 'presale', launch_date: '2099-01-30', early_price: 20 }, { 'X-Solara-Confirm': '1' });
    assert.equal(presale.status, 400, 'confirmar no salta la regla del Early Bird');
});

test('inicio: un curso sin precio no pide avisar a sus interesados, porque todavía no se puede comprar', async () => {
    const env = await school();
    await run(env, "UPDATE courses SET status = 'published' WHERE id = 'sin-precio'");
    await run(env, "INSERT INTO course_leads (course_id, name, email, phone, language, consent_at) VALUES ('sin-precio', 'Luz', 'luz@example.test', '', 'es', '2026-12-01')");
    const pending = async () => (await api(env, 'jefa', 'GET', '/api/admin/stats')).pendingNotices;
    assert.deepEqual(await pending(), []);
    await run(env, "UPDATE courses SET price_cents = 3900 WHERE id = 'sin-precio'");
    assert.equal((await pending()).length, 1);
});

test('blog: la lista marca los artículos que no tienen inglés', async () => {
    const env = await school();
    const add = (id, title_en, body_en) => run(env, "INSERT INTO posts (id, status, title_es, title_en, body_es, body_en) VALUES (?, 'draft', 'Nota', ?, 'Texto', ?)", id, title_en, body_en);
    await add('completo', 'Note', 'Text');
    await add('sin-texto', 'Note', ' ');
    await add('sin-titulo', '', 'Text');
    const { posts } = await api(env, 'edi', 'GET', '/api/admin/posts');
    assert.deepEqual(Object.fromEntries(posts.map((post) => [post.id, Boolean(post.missing_en)])), { completo: false, 'sin-texto': true, 'sin-titulo': true });
});

test('imágenes: cada una dice dónde se usa y no se borra si está en un curso o dentro de un artículo', async () => {
    const env = await school();
    for (const name of ['bosque', 'rio', 'libre']) await run(env, "INSERT INTO media (key, kind, content_type, size) VALUES (?, 'image', 'image/jpeg', 10)", `images/${name}.jpg`);
    await run(env, "INSERT INTO posts (id, status, image, title_es, title_en, body_es, body_en) VALUES ('nota', 'draft', 'forest', 'Una nota', 'A note', ?, '')", 'Antes\n\n[imagen: rio | El río]\n\nDespués');
    env.ASSETS = { fetch: async () => new Response('foto', { headers: { 'Content-Type': 'image/jpeg' } }) };
    const { media } = await api(env, 'edi', 'GET', '/api/admin/media');
    const uses = (name) => media.find((item) => item.key === `images/${name}.jpg`).uses.map((use) => [use.kind, use.id]);
    assert.deepEqual([uses('bosque'), uses('rio'), uses('libre')], [[['course', 'campo']], [['body', 'nota']], []]);

    const remove = (name) => api(env, 'edi', 'DELETE', `/api/admin/media?key=images/${name}.jpg`);
    const cover = await remove('bosque');
    assert.equal(cover.status, 409);
    assert.match(cover.error.message, /es la portada/);
    const inside = await remove('rio');
    assert.equal(inside.status, 409);
    assert.match(inside.error.message, /dentro del artículo «Una nota»/);
    assert.equal((await remove('libre')).status, 200);
    await run(env, "UPDATE posts SET body_es = 'Sin fotos' WHERE id = 'nota'");
    assert.equal((await remove('rio')).status, 200, 'al quitarla del texto ya se puede borrar');
});
