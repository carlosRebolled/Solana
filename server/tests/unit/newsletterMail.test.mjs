// Envíos del boletín: mensajes del equipo, aviso de artículos nuevos y baja desde el correo. Ningún correo sale de verdad.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import worker, * as entry from '../../src/index.js';
import { createSession } from '../../src/lib/auth.js';
import { resetMailCache } from '../../src/lib/mail.js';
import { MAILS_CRON, sendNewsletters } from '../../src/services/NewsletterService.js';
import { newsletterMail } from '../../src/views/mail/newsletter.js';
import { createEnv, seed } from '../support/fakes.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const MAIL = { APP_ENV: 'production', MAIL_PROVIDER: 'google', MAIL_FROM: 'info@example.test', GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', client_email: 'c@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
const realFetch = globalThis.fetch;
let mails;
let works;
beforeEach(() => {
    [mails, works] = [[], true];
    resetMailCache();
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('oauth2')) return Response.json({ access_token: 'x', expires_in: 3600 });
        if (!works) return new Response('{}', { status: 500 });
        mails.push(String(init.body));
        return Response.json({ id: 'm' });
    };
});
afterEach(() => { globalThis.fetch = realFetch; });

const ago = (minutes) => new Date(Date.now() - minutes * 6e4).toISOString();
const run = (env, sql, ...values) => env.DB.prepare(sql).bind(...values).run();
const HOST = 'https://solara.test';
async function school(vars = MAIL) {
    const env = createEnv(vars);
    await seed(env, { users: [{ id: 'adm', role: 'admin' }, { id: 'edi', role: 'editor' }] });
    for (const [id, language, interest, status] of [['s1', 'es', 'biodiversidad', 'active'], ['s2', 'en', '', 'active'], ['s3', 'en', '', 'left']]) {
        await run(env, "INSERT INTO subscribers (id, email, name, interest, language, source, status, consent_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'blog', ?, ?, ?, ?)", id, `${id}@example.test`, `Persona ${id}`, interest, language, status, ago(60), ago(60), ago(60));
    }
    const cookies = {};
    for (const id of ['adm', 'edi']) cookies[id] = (await createSession(env, new Request(`${HOST}/`), id)).split(';')[0];
    const call = async (method, path, body, { as = 'adm', confirm = false } = {}) => {
        const jobs = [];
        const response = await worker.fetch(new Request(HOST + path, { method, headers: { Origin: HOST, 'X-Solara': '1', 'Content-Type': 'application/json', ...(as ? { Cookie: cookies[as] } : {}), ...(confirm ? { 'X-Solara-Confirm': '1' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: (job) => jobs.push(job) });
        await Promise.all(jobs);
        return { status: response.status, data: await response.json() };
    };
    return { env, call };
}
const message = { key: 'k1', topic: '', subject_en: 'News', body_en: 'Hi {name}' };

test('mensaje del equipo: pregunta antes, llega una vez a cada persona activa y queda en el historial', async () => {
    const { env, call } = await school();
    const asked = await call('POST', '/api/admin/newsletter', message);
    assert.deepEqual([asked.status, asked.data.error.code, asked.data.error.details.people, mails.length], [409, 'needs_confirmation', 2, 0]);
    assert.equal((await call('POST', '/api/admin/newsletter', message, { confirm: true })).status, 201);
    assert.equal(mails.length, 2);
    // Un doble clic no lo repite.
    assert.equal((await call('POST', '/api/admin/newsletter', message, { confirm: true })).status, 200);
    assert.deepEqual([await sendNewsletters(env), mails.length], [0, 2]);
    const { issues, ready } = (await call('GET', '/api/admin/newsletter')).data;
    assert.deepEqual([issues.length, issues[0].sent, issues[0].waiting, issues[0].failed, ready], [1, 2, 0, 0, true]);
    // Quien se suscribe después no recibe lo anterior.
    await run(env, "INSERT INTO subscribers (id, email, name, language, source, consent_at, created_at, updated_at) VALUES ('s4', 's4@example.test', 'Nueva', 'en', 'blog', ?1, ?1, ?1)", ago(-1));
    assert.equal(await sendNewsletters(env), 0);
});

test('mensaje por tema, y lo que no se puede enviar', async () => {
    const { call } = await school();
    assert.equal((await call('POST', '/api/admin/newsletter', { ...message, topic: 'biodiversidad' }, { confirm: true })).data.people, 1);
    assert.equal(mails.length, 1);
    assert.equal((await call('POST', '/api/admin/newsletter', { ...message, key: 'k2', topic: 'liderazgo' }, { confirm: true })).status, 409);
    for (const [wrong, field] of [[{ subject_en: '' }, 'subject_en'], [{ body_en: '' }, 'body_en'], [{ subject_es: 'Hola' }, 'body_es'], [{ topic: 'cocina' }, 'topic']]) {
        assert.equal((await call('POST', '/api/admin/newsletter', { ...message, key: 'k3', ...wrong }, { confirm: true })).data.error.details.field, field);
    }
    for (const [method, path, body] of [['GET', '/api/admin/newsletter'], ['POST', '/api/admin/newsletter', message], ['PUT', '/api/admin/newsletter/auto', { enabled: false }], ['DELETE', '/api/admin/newsletter/x']]) assert.equal((await call(method, path, body, { as: 'edi' })).status, 403);
});

test('en desarrollo no sale nada, ni a mano ni solo', async () => {
    const { env, call } = await school({ ...MAIL, APP_ENV: 'development' });
    assert.equal((await call('POST', '/api/admin/newsletter', message, { confirm: true })).status, 409);
    assert.equal(await sendNewsletters(env), 0);
    assert.equal((await call('GET', '/api/admin/newsletter')).data.ready, false);
    assert.equal(mails.length, 0);
});

const post = (env, id, published, status = 'published') => run(env, "INSERT INTO posts (id, title_es, title_en, excerpt_es, excerpt_en, body_es, body_en, image, status, published_at) VALUES (?, ?, ?, 'Resumen', 'Summary', 'x', 'x', '', ?, ?)", id, `Artículo ${id}`, `Article ${id}`, status, published);

test('artículo nuevo: se avisa una vez, no los viejos, ni borradores, ni los de fecha futura', async () => {
    const { env } = await school();
    await env.DB.prepare('DELETE FROM posts').run();
    await post(env, 'nuevo', ago(30));
    await post(env, 'recien', ago(2));
    await post(env, 'viejo', ago(60 * 24 * 5));
    await post(env, 'futuro', ago(-600));
    await post(env, 'borrador', ago(30), 'draft');
    await worker.scheduled({ cron: MAILS_CRON }, env);
    assert.equal(mails.length, 2);
    assert.deepEqual([await sendNewsletters(env), mails.length], [0, 2]);
    const { results } = await env.DB.prepare('SELECT form_key FROM newsletter_issues').all();
    assert.deepEqual(results.map((row) => row.form_key), ['post:nuevo']);
});

test('aviso automático apagado: no avisa, y al encenderlo no manda lo de antes', async () => {
    const { env, call } = await school();
    await env.DB.prepare('DELETE FROM posts').run();
    assert.equal((await call('PUT', '/api/admin/newsletter/auto', { enabled: 'no' })).status, 400);
    await call('PUT', '/api/admin/newsletter/auto', { enabled: false });
    await post(env, 'nuevo', ago(30));
    assert.equal(await sendNewsletters(env), 0);
    await call('PUT', '/api/admin/newsletter/auto', { enabled: true });
    assert.equal(await sendNewsletters(env), 0);
    assert.equal(mails.length, 0);
});

test('lo que falla se intenta tres veces, y un envío se puede detener', async () => {
    const { env, call } = await school();
    works = false;
    const { error } = console; console.error = () => {};
    await call('POST', '/api/admin/newsletter', message, { confirm: true });
    await sendNewsletters(env); await sendNewsletters(env); await sendNewsletters(env);
    console.error = error;
    const { issues } = (await call('GET', '/api/admin/newsletter')).data;
    assert.deepEqual([issues[0].sent, issues[0].failed, issues[0].waiting], [0, 2, 0]);
    works = true;
    assert.equal(await sendNewsletters(env), 0, 'después de tres veces no insiste');
    const now = ago(0);
    await run(env, "INSERT INTO newsletter_issues (id, form_key, kind, subject_es, subject_en, body_es, body_en, created_at) VALUES ('i2', 'i2', 'message', 'a', 'a', 'b', 'b', ?)", now);
    assert.equal((await call('DELETE', '/api/admin/newsletter/i2')).status, 200);
    assert.deepEqual([await sendNewsletters(env), mails.length], [0, 0]);
    assert.equal((await call('DELETE', '/api/admin/newsletter/i2')).status, 404);
});

test('la baja desde el correo no pide cuenta y no dice si existe', async () => {
    const { env, call } = await school();
    assert.deepEqual((await call('POST', '/api/newsletter/leave', { id: 's1' }, { as: null })).data, { ok: true });
    assert.deepEqual((await call('POST', '/api/newsletter/leave', { id: 'nadie' }, { as: null })).data, { ok: true });
    assert.equal((await env.DB.prepare("SELECT status FROM subscribers WHERE id = 's1'").first()).status, 'left');
});

test('al suscribirse llega un correo con la baja, una sola vez aunque se insista', async () => {
    const { env, call } = await school();
    const person = { name: 'Eva Mora', email: 'eva@example.test', consent: true, language: 'es' };
    const first = await call('POST', '/api/newsletter', person, { as: null });
    assert.deepEqual([first.status, first.data.mail, mails.length], [201, true, 1]);
    await call('POST', '/api/newsletter', person, { as: null });
    assert.equal(mails.length, 1);
    const local = await school({ ...MAIL, APP_ENV: 'development' });
    assert.equal((await local.call('POST', '/api/newsletter', person, { as: null })).data.mail, false);
    assert.equal(mails.length, 1);
});

test('con la sesión abierta se ve la suscripción propia y se quita; sin sesión no se dice nada', async () => {
    const { env, call } = await school();
    const mine = async (as = 'adm') => (await call('GET', '/api/newsletter', null, { as })).data.subscribed;
    assert.equal(await mine(), false);
    await call('POST', '/api/newsletter', { name: 'Adm', email: 'ADM@example.test', consent: true, language: 'en' });
    assert.deepEqual([await mine(), await mine('edi'), await mine(null)], [true, false, false]);
    assert.equal((await call('DELETE', '/api/newsletter', null, { as: null })).status, 401);
    assert.equal((await call('DELETE', '/api/newsletter')).status, 200);
    assert.equal(await mine(), false);
    assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE status = 'active'").first()).n, 2, 'a los demás no los toca');
});

test('el archivo principal solo exporta lo que Cloudflare admite, y las dos tareas están programadas', () => {
    assert.ok(Object.values(entry).every((item) => ['function', 'object'].includes(typeof item)));
    assert.ok(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8').includes(`"${MAILS_CRON}"`));
});

test('correo: idioma, nombre, enlace para darse de baja y texto escapado', () => {
    const row = { kind: 'message', language: 'es', name: 'Ana <b>', subscriber_id: 'abc', subject_es: 'Hola {nombre}', subject_en: 'x', body_es: '{nombre}, mira https://solara.test/a?b=1&c=2.', body_en: 'x' };
    const mail = newsletterMail(row, 'https://sitio.test');
    assert.equal(mail.subject, 'Hola Ana');
    assert.match(mail.text, /Darme de baja: https:\/\/sitio\.test\/blog\?unsubscribe=abc/);
    assert.match(mail.html, /href="https:\/\/solara\.test\/a\?b=1&amp;c=2"/);
    assert.doesNotMatch(mail.html, /<b>/);
    assert.equal(mail.headers['List-Unsubscribe'], '<https://sitio.test/blog?unsubscribe=abc>');
    const post = newsletterMail({ ...row, kind: 'post', post_id: 'p1', language: 'en', subject_en: 'Ticks', body_en: 'Summary' }, 'https://sitio.test');
    assert.equal(post.subject, 'New on the blog: Ticks');
    assert.match(post.text, /Read the article: https:\/\/sitio\.test\/article\?post=p1/);
});
