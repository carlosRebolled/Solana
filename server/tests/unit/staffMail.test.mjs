// Correos que el equipo escribe desde el panel. El servicio de correo es de mentira: no sale nada a internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { staffMessageMail } from '../../src/views/mail/staffMessage.js';
import * as MailController from '../../src/controllers/admin/MailController.js';
import * as SiteController from '../../src/controllers/admin/SiteController.js';

async function panel(extra = {}) {
    const sent = [];
    const env = Object.assign(createEnv(), { MAIL_PROVIDER: 'cloudflare', MAIL_FROM: 'info@x.test', EMAIL: { send: async (mail) => { sent.push(mail); } }, ...extra });
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }],
        users: [{ id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor' }]
    });
    await env.DB.prepare("INSERT INTO feedback (id, kind, message, name, email, language) VALUES ('f1', 'pregunta', 'When <b>is</b> it?', 'Eva', 'eva@x.test', 'en'), ('f2', 'queja', 'Sin correo', NULL, NULL, 'es')").run();
    await env.DB.prepare("INSERT INTO course_leads (id, course_id, name, email, consent_at) VALUES (7, 'campo', 'Luis', 'luis@x.test', '2026-01-01')").run();
    return { env, sent };
}
async function call(env, handler, { method = 'GET', path = '/', body, params = {}, user = 'jefa' } = {}) {
    const cookie = (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    return (await handler(new Request(`http://localhost${path}`, { method, headers: { 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: body && JSON.stringify(body) }), env, params)).json();
}
const post = (env, body, user) => call(env, MailController.store, { method: 'POST', body, user });
const status = (code) => (error) => { assert.equal(error.status, code, error.message); return true; };
const total = async (env) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM sent_mails').first()).n;

test('responder un mensaje: va al correo guardado, lo resuelve y queda en el historial', async () => {
    const { env, sent } = await panel();
    await post(env, { feedback: 'f1', to: 'otra@x.test', subject: 'Re:\nhola', body: 'Soon.', done: true });
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].to, sent[0].subject], ['eva@x.test', 'Re: hola']);
    assert.match(sent[0].text, /Your message:\n> When/);
    assert.doesNotMatch(sent[0].html, /<b>is/);
    const { feedback } = await call(env, SiteController.feedback, { path: '/?status=resolved' });
    assert.deepEqual([feedback[0].id, Boolean(feedback[0].replied_at)], ['f1', true]);
    const list = await call(env, MailController.index, { path: '/?q=EVA' });
    assert.deepEqual([list.total, list.mails[0].sender, list.status.sent], [1, 'Jefa', 1]);
    assert.equal((await call(env, MailController.index, { path: '/?q=nadie' })).total, 0);
    await call(env, SiteController.destroyFeedback, { method: 'DELETE', params: { id: 'f1' } });
    assert.equal(await total(env), 0, 'al borrar el mensaje se van sus respuestas');
});

test('avisar a un interesado lo marca solo si se pide; un correo nuevo va a quien se escribe', async () => {
    const { env, sent } = await panel();
    const lead = () => env.DB.prepare('SELECT notified_at FROM course_leads WHERE id = 7').first();
    await post(env, { lead: 7, subject: 'Aviso', body: 'Hola' });
    assert.equal((await lead()).notified_at, null);
    await post(env, { lead: 7, subject: 'Aviso', body: 'Hola', done: true });
    assert.ok((await lead()).notified_at);
    await post(env, { to: 'Nueva@X.test', subject: 'Hola', body: 'Texto' });
    assert.deepEqual(sent.map((mail) => mail.to), ['luis@x.test', 'luis@x.test', 'nueva@x.test']);
});

test('no se envía ni se guarda: sin permiso, sin destinatario, sin servicio, al límite o si el servicio falla', async () => {
    const { env, sent } = await panel();
    const mail = { to: 'a@x.test', subject: 'Hola', body: 'Texto' };
    await assert.rejects(post(env, mail, 'edi'), status(403));
    await assert.rejects(post(env, { ...mail, to: 'no-es-correo' }), status(400));
    await assert.rejects(post(env, { ...mail, body: ' ' }), status(400));
    await assert.rejects(post(env, { ...mail, feedback: 'f2' }), status(409));
    await assert.rejects(post(env, { ...mail, feedback: 'nada' }), status(404));
    await assert.rejects(post({ ...env, EMAIL: null }, mail), status(409));
    await post(env, mail);
    await assert.rejects(post({ ...env, MAIL_DAILY_LIMIT: '1' }, mail), status(429));
    const original = console.error;
    console.error = () => {};
    try { await assert.rejects(post({ ...env, EMAIL: { send: async () => { throw new Error('caído'); } } }, { ...mail, feedback: 'f1', done: true }), status(502)); } finally { console.error = original; }
    assert.deepEqual([sent.length, await total(env)], [1, 1]);
    assert.equal((await env.DB.prepare("SELECT status FROM feedback WHERE id = 'f1'").first()).status, 'new');
});

test('textos del sitio: se guardan completos, con sus dos idiomas, y llegan al catálogo público', async () => {
    const { env } = await panel();
    const put = (value, user) => call(env, SiteController.putSetting, { method: 'PUT', params: { key: 'texts' }, body: { value }, user });
    await put({ 'See the courses': { es: ' Mira los cursos ', en: 'Browse' } });
    const { settings } = await call(env, SiteController.settings);
    assert.deepEqual(settings.texts, { 'See the courses': { es: 'Mira los cursos', en: 'Browse' } });
    await assert.rejects(put({ Hola: { es: 'Hola', en: ' ' } }), status(400));
    await assert.rejects(put(['x']), status(400));
    await assert.rejects(put({}, 'edi'), status(403));
    await put({});
    assert.deepEqual((await call(env, SiteController.settings)).settings.texts, {});
});

test('el correo escapa el texto y enlaza las direcciones completas', () => {
    const { html, text } = staffMessageMail({ body: '<script>\nMira https://x.test/a?b=1&c=2.\n\nChao' });
    assert.match(html, /&lt;script&gt;<br>Mira <a href="https:\/\/x\.test\/a\?b=1&amp;c=2"[^>]*>https:\/\/x\.test\/a\?b=1&amp;c=2<\/a>\./);
    assert.match(text, /Chao\n\n—\nSolara Field School$/);
});
