// Decisiones del equipo de diciembre de 2026: clases en borrador, ejercicio de cuaderno, archivos del chat, notas de una persona, tiempo de
// respuesta, correos automáticos y a nombre de quién sale un aviso programado.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { all, api, one, run, school, send, PDF } from '../support/coursework.mjs';
import { sendNoticeMails } from '../../src/services/NoticeMailService.js';
import { sweepFiles } from '../../src/services/CourseWorkService.js';
import { resetMailCache } from '../../src/lib/mail.js';

const YES = { 'X-Solara-Confirm': '1' };
const lesson = (changes = {}) => ({ title_es: 'Clase', title_en: 'Lesson', summary_es: 'Resumen', summary_en: 'Summary', ...changes });
const order = async (env) => (await all(env, "SELECT id FROM lessons WHERE course_id = 'campo' ORDER BY position")).map((row) => row.id);

test('clase en borrador: no la ve quien estudia, va al final y no cuenta en el avance', async () => {
    const env = await school();
    const draft = await api(env, 'jefa', 'POST', '/api/admin/courses/campo/lessons', lesson({ title_en: 'Secret', status: 'draft' }));
    assert.deepEqual([draft.status, draft.position], [201, 3]);
    const open = await api(env, 'jefa', 'POST', '/api/admin/courses/campo/lessons', lesson());
    assert.deepEqual([open.position, (await order(env)).at(-1)], [3, draft.id], 'la publicada queda antes del borrador');
    const page = JSON.stringify(await api(env, null, 'GET', '/api/site-data'));
    assert.ok(page.includes('Lesson') && !page.includes('Secret'));
    assert.equal((await send(env, 'ana', 'GET', '/api/media/campo/4')).status, 404);
    // Al publicarla sigue al final y ya se ve.
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/lessons/${draft.id}`, lesson({ title_en: 'Secret', status: 'published' }))).status, 200);
    assert.ok(JSON.stringify(await api(env, null, 'GET', '/api/site-data')).includes('Secret'));
});

test('pasar una clase a borrador avisa si alguien la completó, y un curso a la venta conserva una', async () => {
    const env = await school();
    await run(env, "UPDATE courses SET price_cents = 3900 WHERE id IN ('campo', 'otro')");
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES ('ana', 'campo', 1, '2026-12-01T00:00:00Z')");
    const hide = (id, headers) => api(env, 'jefa', 'PUT', `/api/admin/lessons/${id}`, lesson({ status: 'draft' }), headers);
    const asked = await hide('c1');
    assert.deepEqual([asked.status, asked.error, asked.details.students], [409, 'needs_confirmation', 1]);
    assert.equal((await hide('c1', YES)).status, 200);
    assert.deepEqual(await order(env), ['c2', 'c1']);
    assert.equal((await one(env, "SELECT position FROM lesson_progress WHERE user_id = 'ana'")).position, 2, 'el avance sigue a su clase');
    const last = await hide('c2', YES);
    assert.deepEqual([last.status, last.message], [409, 'Un curso a la venta necesita al menos una clase publicada.']);
});

test('ejercicio de cuaderno: lo recibe quien tiene el curso, no el catálogo público', async () => {
    const env = await school();
    await api(env, 'jefa', 'PUT', '/api/admin/lessons/c1', lesson({ exercise_en: 'Draw one leaf' }));
    assert.ok(!JSON.stringify(await api(env, null, 'GET', '/api/site-data')).includes('Draw one leaf'));
    const me = JSON.stringify(await api(env, 'ana', 'GET', '/api/me'));
    assert.ok(me.includes('Draw one leaf'));
    // Guardar la clase desde una pantalla que no manda el ejercicio no lo borra.
    await api(env, 'jefa', 'PUT', '/api/admin/lessons/c1', lesson());
    assert.equal((await one(env, "SELECT exercise_en FROM lessons WHERE id = 'c1'")).exercise_en, 'Draw one leaf');
});

test('archivos del chat: los dos lados los mandan, los baja solo quien corresponde y se borran con la conversación', async () => {
    const env = await school();
    const path = '/api/me/chat/files?filename=notas.pdf&clientId=archivo-0001';
    const sent = await api(env, 'ana', 'POST', path, PDF);
    assert.deepEqual([sent.status, sent.message.body, sent.message.file.name, sent.message.file.size], [201, 'notas.pdf', 'notas.pdf', PDF.length]);
    assert.equal((await api(env, 'ana', 'POST', path, PDF)).status, 200, 'repetir el envío no lo duplica');
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM chat_files')).n, 1);
    const file = `/api/chat-files/${sent.message.file.id}`;
    const [own, team, other, nobody] = await Promise.all(['ana', 'edi', 'beto', null].map((user) => send(env, user, 'GET', file)));
    assert.deepEqual([own.status, team.status, other.status, nobody.status], [200, 200, 404, 401]);
    assert.match(own.headers.get('Content-Disposition'), /^attachment/);
    const chat = (await one(env, 'SELECT id FROM chats')).id;
    const reply = await api(env, 'edi', 'POST', `/api/admin/chats/${chat}/files?filename=guia.pdf&clientId=archivo-0002`, PDF);
    assert.deepEqual([reply.status, reply.message.file.name], [201, 'guia.pdf']);
    assert.equal((await api(env, 'ana', 'POST', '/api/me/chat/files?filename=virus.exe&clientId=archivo-0003', PDF)).status, 400);
    const keys = (await all(env, 'SELECT storage_key FROM chat_files')).map((row) => row.storage_key);
    await sweepFiles(env);
    assert.ok(await env.FILES.get(keys[0]), 'la limpieza no toca lo que está en uso');
    await run(env, 'DELETE FROM chats WHERE id = ?', chat);
    await sweepFiles(env);
    for (const key of keys) assert.equal(await env.FILES.get(key), null);
});

test('notas de una persona: las lee la administración, nunca la persona', async () => {
    const env = await school();
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/users/ana/notes', { body: 'x' })).status, 403);
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/users/ana/notes', { body: ' ' })).status, 400);
    const { notes } = await api(env, 'jefa', 'POST', '/api/admin/users/ana/notes', { body: 'Prefiere que le escriban' });
    assert.deepEqual([notes[0].body, notes[0].author], ['Prefiere que le escriban', 'Marta Jefa']);
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/users/ana')).notes.length, 1);
    assert.equal((await one(env, "SELECT detail FROM audit_log WHERE action = 'person.note'")).detail ?? '', '', 'el registro no copia lo que dice');
    assert.equal((await api(env, 'jefa', 'DELETE', `/api/admin/users/beto/notes/${notes[0].id}`)).status, 404);
    assert.deepEqual((await api(env, 'jefa', 'DELETE', `/api/admin/users/ana/notes/${notes[0].id}`)).notes, []);
});

test('tiempo de respuesta: cuenta desde el primer mensaje sin contestar, y solo lo ve la administración', async () => {
    const env = await school();
    const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
    await run(env, "INSERT INTO chats (id, user_id) VALUES ('ch', 'ana')");
    for (const [hours, team] of [[10, 0], [9, 0], [8, 1], [7, 1], [5, 0], [1, 1]]) await run(env, "INSERT INTO chat_messages (chat_id, user_id, from_team, body, created_at, client_id) VALUES ('ch', ?1, ?2, 'x', ?3, 'k' || ?3)", team ? 'jefa' : 'ana', team, ago(hours));
    const { response } = await api(env, 'jefa', 'GET', '/api/admin/stats');
    assert.deepEqual([response.chat.answered, Math.round(response.chat.hours), response.messages], [2, 3, { answered: 0, hours: null }]);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/stats')).response, undefined);
});

test('un colaborador no publica un curso sin precio; administración decide', async () => {
    const env = await school();
    await run(env, "UPDATE courses SET status = 'draft', price_cents = NULL WHERE id = 'otro'");
    const { course } = await api(env, 'jefa', 'GET', '/api/admin/courses/otro');
    const publish = (user) => api(env, user, 'PUT', '/api/admin/courses/otro', { ...course, status: 'published' }, YES);
    assert.equal((await publish('edi')).status, 403);
    assert.equal((await publish('jefa')).status, 200);
});

test('publicar una opinión deja resuelto el mensaje con el que llegó, y la firma lleva la profesión', async () => {
    const env = await school();
    await run(env, "UPDATE users SET profession = 'Bióloga' WHERE id = 'ana'");
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES ('ana', 'campo', 1, '2026-12-01T00:00:00Z'), ('ana', 'campo', 2, '2026-12-01T00:00:00Z')");
    assert.equal((await api(env, 'ana', 'POST', '/api/me/reviews', { course: 'campo', rating: 5, text: 'Muy bueno y claro', publish: true, signature: 'full' })).status, 201);
    const [review] = (await api(env, 'jefa', 'GET', '/api/admin/reviews')).reviews;
    assert.equal(review.signed_as, 'Ana Mora, Bióloga');
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published', updated_at: review.updated_at })).status, 200);
    assert.equal((await one(env, "SELECT status FROM feedback WHERE topic = 'opinion'")).status, 'resolved');
});

test('aviso programado: sale a nombre de quien lo escribió aunque su cuenta ya no esté', async () => {
    const env = await school();
    await run(env, "INSERT INTO notifications (id, event_key, audience, kind, title_es, title_en, sender_name, created_at) VALUES ('p1', 'p1', 'all', 'general', 'Hola', 'Hi', 'Edi Colabora', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
    await run(env, "INSERT INTO notification_recipients (notification_id, user_id) SELECT id, 'ana' FROM notifications");
    const { notifications } = await api(env, 'ana', 'GET', '/api/me/notifications');
    assert.equal(notifications[0].sender, 'Edi Colabora');
});

// ---------- Correos automáticos ----------
// Google se imita reemplazando fetch: no sale nada a internet.
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const MAIL = { APP_ENV: 'production', MAIL_PROVIDER: 'google', MAIL_FROM: 'info@example.test', GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', client_email: 'c@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
const realFetch = globalThis.fetch;
let mails;
let works;
beforeEach(() => {
    [mails, works] = [0, true];
    resetMailCache();
    globalThis.fetch = async (url) => {
        if (String(url).includes('oauth2')) return Response.json({ access_token: 'x', expires_in: 3600 });
        mails += 1;
        return works ? Response.json({ id: 'm' }) : new Response('{}', { status: 500 });
    };
});
afterEach(() => { globalThis.fetch = realFetch; });

test('correos automáticos: uno por persona, solo de los cuatro avisos, se reintentan y en desarrollo no salen', async () => {
    const env = await school();
    const notice = async (kind) => { await run(env, `INSERT INTO notifications (id, event_key, audience, user_id, kind, title_es, title_en, created_at) VALUES ('${kind}', '${kind}', 'user', 'ana', '${kind}', 'Listo', 'Ready', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`); await run(env, "INSERT INTO notification_recipients (notification_id, user_id) VALUES (?, 'ana')", kind); };
    await notice('purchase');
    await notice('work_graded');
    assert.deepEqual([await sendNoticeMails(env), mails], [0, 0], 'en desarrollo nunca');
    Object.assign(env, MAIL);
    works = false;
    const { error } = console; console.error = () => {};
    assert.equal(await sendNoticeMails(env), 0);
    console.error = error;
    works = true;
    assert.equal(await sendNoticeMails(env), 1, 'lo que falló se intenta otra vez');
    mails = 0;
    assert.deepEqual([await sendNoticeMails(env), mails], [0, 0], 'no se repite');
});
