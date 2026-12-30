// Blog: ficha editorial, aprobación antes de publicar y artículos demasiado parecidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { READY } from '../support/editorial.mjs';
import { createSession } from '../../src/lib/auth.js';
import { publishingProblems, similarity, tooSimilar } from '../../../site/js/editorial-rules.js';
import { inEnglish } from '../../../site/js/server-messages.js';

const words = (from, count) => Array.from({ length: count }, (_, index) => `w${from + index}`).join(' ');

async function blog() {
    const env = createEnv();
    await seed(env, { users: [{ id: 'ed', role: 'editor', name: 'Edi' }] });
    const cookie = (await createSession(env, new Request('http://localhost/'), 'ed')).split(';')[0];
    const call = async (method, path, body) => {
        const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: body && JSON.stringify(body) }), env, {});
        const data = await response.json();
        return { code: response.status, data, field: data.error?.details?.field ?? data.error?.field, message: data.error?.message };
    };
    return { env, call, post: (extra) => call('POST', '/api/admin/posts', { ...READY, title_en: 'Tide pools', body_en: words(0, 80), status: 'published', ...extra }) };
}

test('para publicar hacen falta la ficha, las fuentes, los textos de buscadores y la aprobación; un borrador no pide nada', async () => {
    const { env, call, post } = await blog();
    for (const field of ['keyword', 'sources', 'evidence', 'seo_title_en', 'seo_description_en', 'image_alt_en']) {
        const answer = await post({ [field]: '' });
        assert.deepEqual([answer.code, answer.field], [400, field]);
        assert.notEqual(inEnglish(answer.message), answer.message, 'el mensaje también está en inglés');
    }
    assert.equal((await post({ approved: false })).field, 'approved');
    assert.equal((await post({ audience: 'nadie' })).field, 'audience');
    assert.equal((await call('POST', '/api/admin/posts', { title_en: 'Draft', status: 'draft' })).code, 201);
    assert.equal((await post({ audience: 'leaders', stage: 'discover', kind: 'guide', cta: 'See the course', problem: 'No plan' })).code, 201);
    const row = await env.DB.prepare("SELECT * FROM posts WHERE id = 'tide-pools'").first();
    assert.deepEqual([row.keyword, row.audience, row.stage, row.kind, row.cta, row.problem, row.approved_by, Boolean(row.approved_at)], ['campo', 'leaders', 'discover', 'guide', 'See the course', 'No plan', 'ed', true]);
    // La ficha es del equipo: el sitio no la recibe.
    const site = (await call('GET', '/api/posts')).data.posts[0];
    assert.ok(!('keyword' in site) && !('approved_by' in site));
});

test('un artículo que ya salió se corrige sin aprobarlo otra vez; al volver a borrador pierde la aprobación', async () => {
    const { env, call, post } = await blog();
    await post();
    const put = (extra) => call('PUT', '/api/admin/posts/tide-pools', { title_en: 'Tide pools', body_en: words(0, 80), ...extra });
    assert.equal((await put({ status: 'published' })).code, 200);
    assert.equal((await put({ status: 'draft' })).code, 200);
    assert.equal((await env.DB.prepare("SELECT approved_by FROM posts WHERE id = 'tide-pools'").first()).approved_by, null);
    assert.equal((await put({ status: 'published' })).code, 400);
});

test('con 60 % o más de parecido no sale, y dice con cuál', async () => {
    const { post } = await blog();
    await post();
    const copy = await post({ title_en: 'Rock pools', body_en: `${words(0, 70)} ${words(500, 10)}` });
    assert.deepEqual([copy.code, copy.field], [400, 'body_en']);
    assert.match(copy.message, /se parece un \d+ % a «Tide pools»/);
    assert.match(inEnglish(copy.message), /similar to “Tide pools”/);
    assert.equal((await post({ title_en: 'Rock pools', body_en: `${words(0, 20)} ${words(500, 60)}` })).code, 201);
    assert.equal((await post({ title_en: 'Third', body_en: words(0, 70), status: 'draft' })).code, 201, 'como borrador sí se guarda');
});

test('parecido: compara frases de tres palabras y no cuenta textos muy cortos', () => {
    assert.equal(similarity({ body_en: words(0, 60) }, { body_en: words(0, 60) }), 100);
    assert.equal(similarity({ body_en: words(0, 60) }, { body_en: words(100, 60) }), 0);
    assert.equal(similarity({ body_en: 'one two three' }, { body_en: 'one two three' }), 0);
    assert.equal(tooSimilar({ body_en: words(0, 60) }, []), null);
    assert.equal(publishingProblems({ ...READY }).length, 0);
});
