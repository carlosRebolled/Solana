// Opiniones con permiso para publicarse, preguntas y testimonios de la portada, y el aviso a todos los pendientes de un curso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { User } from '../../src/models/User.js';
import { saveState } from '../../src/services/AccountService.js';
import { homePage } from '../../src/services/SeoService.js';
import { FAQ, currentFaq, faqData, faqHtml, homeQuotes, richTitle, signName, withoutFaqTexts } from '../../../site/js/home-content.js';

const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const PAYMENTS = { PAYPAL_CLIENT_ID: 'id', PAYPAL_SECRET: 'clave', PAYPAL_ENV: 'live' };

async function school(extra = {}) {
    const env = Object.assign(createEnv(), extra);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', title: 'Campo' }, { id: 'aves', topic: 'campo', title: 'Aves' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1 }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto', name: 'Beto Ruiz' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }]
    });
    for (const user of ['ana', 'beto']) {
        await run(env, "INSERT INTO enrollments (user_id, course_id, source) VALUES (?, 'campo', 'purchase')", user);
        await saveState(env, await User.find(env.DB, user), 'solara-demo-progress', JSON.stringify(['campo:0']));
    }
    return env;
}
const cookies = new WeakMap();
async function api(env, user, method, path, body) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    if (user) known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', ...(user ? { Cookie: known[user] } : {}) }, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
    return { ...(await response.json()), status: response.status };
}
const opinion = { course: 'campo', rating: 4, text: 'Muy práctico y <b>claro</b>.', language: 'es' };
const onHome = async (env) => (await api(env, null, 'GET', '/api/site-data')).reviews;
const list = async (env, query = '', user = 'jefa') => api(env, user, 'GET', `/api/admin/reviews${query}`);

// ---------- Opiniones ----------

test('opinión: sin marcar la casilla es solo para el equipo y nadie puede publicarla', async () => {
    const env = await school();
    assert.equal((await api(env, 'ana', 'POST', '/api/me/reviews', opinion)).status, 201);
    const [review] = (await list(env)).reviews;
    assert.deepEqual([review.publish_ok, review.signature, review.signed_as, review.status], [false, 'none', '', 'new']);
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published', updated_at: review.updated_at })).status, 409);
    assert.deepEqual(await onHome(env), []);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM feedback WHERE topic = 'opinion'")).n, 1, 'el mensaje al equipo sigue llegando');
});

test('opinión: con permiso y revisada sale en la portada con la firma elegida, y se retira', async () => {
    const env = await school();
    const { earned } = await api(env, 'ana', 'POST', '/api/me/reviews', { ...opinion, publish: true, signature: 'short' });
    assert.ok(earned > 0);
    const [review] = (await list(env, '?view=pending')).reviews;
    const decide = (status, user = 'jefa') => api(env, user, 'PUT', `/api/admin/reviews/${review.id}`, { status, updated_at: review.updated_at });
    assert.equal((await decide('published', 'edi')).status, 403, 'un colaborador la lee, pero no la publica');
    assert.equal((await list(env, '', 'edi')).reviews.length, 1);
    assert.equal('user_id' in (await list(env, '', 'edi')).reviews[0], false);
    assert.equal((await list(env, '', 'ana')).status, 403);
    assert.deepEqual(await onHome(env), []);
    assert.equal((await decide('published')).status, 200);
    assert.deepEqual(await onHome(env), [{ rating: 4, text: opinion.text, language: 'es', name: 'Ana M.', course: ['Campo', 'Campo'], rewarded: true }], 'nada más de su cuenta');
    assert.deepEqual((await list(env)).counts, { total: 1, pending: 0, published: 1, hidden: 0, private: 0 });
    assert.equal((await decide('hidden')).status, 200);
    assert.deepEqual(await onHome(env), []);
    const actions = (await env.DB.prepare("SELECT action FROM audit_log WHERE action LIKE 'review.%' ORDER BY id").all()).results.map((row) => row.action);
    assert.deepEqual(actions, ['review.publish', 'review.hide']);
});

test('opinión: cambiar solo la firma no la despublica; cambiar el texto o quitar el permiso, sí', async () => {
    const env = await school();
    const send = (change) => api(env, 'ana', 'POST', '/api/me/reviews', { ...opinion, publish: true, signature: 'full', ...change });
    const publish = async () => { const [review] = (await list(env)).reviews; return api(env, 'jefa', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published', updated_at: review.updated_at }); };
    await send();
    const [first] = (await list(env)).reviews;
    await publish();
    assert.equal((await send({ signature: 'none' })).earned, 0, 'los créditos se dan una sola vez');
    assert.deepEqual((await onHome(env)).map((review) => review.name), ['']);
    await send({ text: 'Lo pensé mejor y le bajo la nota.', rating: 2 });
    assert.deepEqual(await onHome(env), [], 'la versión nueva no se publica sin revisarla');
    await run(env, "UPDATE course_reviews SET updated_at = '2030-01-01T00:00:00.000Z'");
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/reviews/${first.id}`, { status: 'published', updated_at: first.updated_at })).error.code, 'stale', 'quien la leyó antes no publica otra sin verla');
    assert.equal((await publish()).status, 200);
    // Sin el curso ya no puede escribir otra, pero sí quitar el permiso.
    await run(env, "DELETE FROM enrollments WHERE user_id = 'ana'");
    assert.equal((await send({ text: 'Otra opinión distinta.' })).status, 403);
    assert.equal((await send({ text: 'Lo pensé mejor y le bajo la nota.', rating: 2, publish: false })).status, 201);
    assert.deepEqual(await onHome(env), []);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM feedback WHERE topic = 'opinion'")).n, 2, 'cambiar la firma o el permiso no repite el mensaje');
    const { rewards } = await api(env, 'ana', 'GET', '/api/me');
    assert.deepEqual(rewards.reviews, [{ course: 'campo', rating: 2, text: 'Lo pensé mejor y le bajo la nota.', signature: 'none', status: 'new', publish: false }]);
});

test('opinión: una firma nueva se revisa antes de salir en la portada, y hay un límite de versiones', async () => {
    const env = await school();
    const send = (change) => api(env, 'ana', 'POST', '/api/me/reviews', { ...opinion, publish: true, signature: 'none', ...change });
    const publish = async () => { const [review] = (await list(env)).reviews; return api(env, 'jefa', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published', updated_at: review.updated_at }); };
    await send();
    await publish();
    await run(env, "UPDATE users SET first_name = 'Compra en', last_name = 'otro-sitio.com', full_name = 'Compra en otro-sitio.com' WHERE id = 'ana'");
    await send({ signature: 'full' });
    assert.deepEqual(await onHome(env), [], 'nadie del equipo ha leído ese nombre');
    await publish();
    await send({ signature: 'full' });
    assert.equal((await onHome(env)).length, 1, 'la misma firma no se revisa dos veces');
    await send({ signature: 'none' });
    assert.deepEqual((await onHome(env)).map((review) => review.name), [''], 'quitar el nombre se atiende en el momento');
    const statuses = [];
    for (let index = 0; index < 10; index += 1) statuses.push((await send({ text: `Otra versión, número ${index}` })).status);
    assert.deepEqual([statuses.filter((status) => status === 201).length, statuses.at(-1)], [9, 429]);
    assert.equal((await send({ text: 'Otra versión, número 8', publish: false })).status, 201, 'quitar el permiso siempre se puede');
});

test('opinión: al borrar o desactivar la cuenta deja de verse, y no sale en la ficha del curso', async () => {
    const env = await school();
    await api(env, 'ana', 'POST', '/api/me/reviews', { ...opinion, publish: true, signature: 'full' });
    await run(env, "UPDATE course_reviews SET status = 'published'");
    assert.equal((await onHome(env)).length, 1);
    const { courses } = await api(env, null, 'GET', '/api/site-data');
    assert.equal(JSON.stringify(courses).includes('Muy práctico'), false);
    await run(env, "UPDATE users SET status = 'disabled' WHERE id = 'ana'");
    assert.deepEqual(await onHome(env), []);
    await run(env, "DELETE FROM users WHERE id = 'ana'");
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM course_reviews')).n, 0);
});

test('firma: nombre completo, nombre e inicial o nada', () => {
    const name = { first: 'Ana Lucía', last: 'mora Solís', full: 'Ana Lucía Mora Solís' };
    assert.deepEqual(['full', 'short', 'none'].map((kind) => signName(name, kind)), ['Ana Lucía Mora Solís', 'Ana Lucía M.', '']);
    assert.equal(signName({ first: 'Ana Mora', last: '', full: 'Ana Mora' }, 'short'), 'Ana M.');
    assert.equal(signName({ full: 'Ana' }, 'short'), 'Ana');
});

// ---------- Portada ----------

const question = (q, a, soon) => ({ q: { es: q, en: q }, a: { es: a, en: a }, ...(soon ? { soon: { es: soon, en: soon } } : {}) });

test('preguntas: las originales son las de la página, y los datos para buscadores también', () => {
    const page = readFileSync(new URL('../../../site/index.html', import.meta.url), 'utf8');
    assert.ok(page.includes(`id="faq-data">${faqData(FAQ)}</script>`));
    const block = page.split('id="faq">')[1].split('</div>')[0];
    for (const { q, a, soon, note } of FAQ) {
        for (const value of [q, a, soon, note].filter(Boolean)) for (const text of [value.es, value.en]) assert.ok(block.includes(`"${text}"`), text);
    }
    assert.equal(block.split('<details').length - 1, FAQ.length);
});

test('preguntas: se guardan, se escriben en la página según los pagos y no cierran su bloque de datos', async () => {
    const env = await school();
    const evil = '</script><img src=x onerror=alert(1)>';
    const saved = await api(env, 'jefa', 'PUT', '/api/admin/settings/faq', { value: [question('¿Cuánto dura?', evil, 'Todavía no abre.'), { q: { en: 'Only English?' }, a: { en: 'Yes, copied.' } }] });
    assert.equal(saved.status, 200);
    const off = (await homePage(env)).blocks;
    assert.ok(off.faq.includes('Todavía no abre.</p>') && off['faq-data'].includes('Todavía no abre.'));
    Object.assign(env, PAYMENTS);
    const on = (await homePage(env)).blocks;
    assert.equal(on.faq.includes('<img'), false);
    assert.equal(on['faq-data'].includes('</script'), false);
    assert.deepEqual(JSON.parse(on['faq-data']).mainEntity.map((item) => item.acceptedAnswer.text), [evil, 'Yes, copied.']);
    assert.equal((await one(env, "SELECT detail FROM audit_log WHERE action = 'settings.update' OR target = 'faq' ORDER BY id DESC")).detail, '{"questions":2}');
    assert.equal((await api(env, 'jefa', 'PUT', '/api/admin/settings/faq', { value: [] })).status, 400, 'siempre queda una');
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/settings/faq', { value: null })).status, 403);
});

test('preguntas: los textos que ya se habían cambiado se respetan y se limpian al volver a las originales', async () => {
    const env = await school(PAYMENTS);
    await api(env, 'jefa', 'PUT', '/api/admin/settings/texts', { value: { [FAQ[0].q.en]: { es: '¿Hay diploma?', en: 'Is there a diploma?' }, Courses: { es: 'Clases', en: 'Classes' } } });
    assert.equal(currentFaq({ texts: { [FAQ[0].q.en]: { es: 'a', en: 'b' } } })[0].q.en, 'b');
    assert.match((await homePage(env)).blocks.faq, /Is there a diploma\?/);
    await api(env, 'jefa', 'PUT', '/api/admin/settings/faq', { value: null });
    const { settings } = await api(env, 'jefa', 'GET', '/api/admin/settings');
    assert.deepEqual(Object.keys(settings.texts), ['Courses']);
    assert.match((await homePage(env)).blocks.faq, /Do the courses give a certificate\?/);
    assert.deepEqual(withoutFaqTexts({ [FAQ[3].note.en]: {}, X: {} }), { X: {} });
});

test('preguntas: HTML con la primera abierta y los dos idiomas a mano', () => {
    const html = faqHtml([question('Uno', 'A'), question('Dos', 'B', 'C')], { paySoon: true });
    assert.match(html, /^<details open><summary data-en="Uno" data-es="Uno">Uno<\/summary>/);
    assert.match(html, /<p data-en="B" data-es="B" data-soon-en="C" data-soon-es="C">C<\/p>/);
});

test('testimonios: son de ejemplo mientras no se diga lo contrario; lo real quita los ejemplos', async () => {
    const env = await school();
    const item = (quote, extra) => ({ quote: { en: quote }, who: { en: 'Lucía' }, ...extra });
    assert.equal((await api(env, 'jefa', 'PUT', '/api/admin/settings/testimonials', { value: [item('A sample testimonial'), item('A real testimonial', { example: false })] })).status, 200);
    const { settings } = await api(env, null, 'GET', '/api/site-data');
    assert.deepEqual(settings.testimonials.map((row) => row.example), [true, false]);
    assert.equal((await one(env, "SELECT detail FROM audit_log WHERE target = 'testimonials'")).detail, '{"testimonials":2,"examples":1}', 'el registro no guarda nombres');
    const samples = [{ quote: ['«Hola»', '“Hi”'], role: ['A', 'B'], context: ['', ''] }];
    assert.deepEqual(homeQuotes({ samples }).items[0].quote, { es: 'Hola', en: 'Hi' });
    assert.deepEqual([homeQuotes({ samples, testimonials: settings.testimonials }).items.length, homeQuotes({ samples, testimonials: [] }).items.length], [1, 0]);
    assert.deepEqual(homeQuotes({ samples, reviews: [{ rewarded: true }] }), { real: true, rewarded: true, items: [{ review: { rewarded: true } }] });
});

test('títulos con resaltado: escapan el HTML y quedan como los de la página', () => {
    assert.equal(richTitle('Learn.\nExperience.\nGrow.'), 'Learn.<br>Experience.<br>Grow.');
    assert.equal(richTitle('Our educational *opportunities*\nand *experiences*', { band: true }), 'Our educational <em>opportunities</em> <span>and <em>experiences</em></span>');
    assert.equal(richTitle('<b>*x*'), '&lt;b&gt;<em>x</em>');
});

// ---------- Aviso a todos los pendientes ----------

async function waiting(extra = {}) {
    const sent = [];
    const env = await school({ MAIL_PROVIDER: 'cloudflare', MAIL_FROM: 'info@x.test', EMAIL: { send: async (mail) => { if (mail.to === 'falla@x.test') throw new Error('rechazado'); sent.push(mail); } }, ...PAYMENTS, ...extra });
    await run(env, "INSERT INTO course_leads (id, course_id, name, email, language, consent_at) VALUES (1, 'campo', 'Luz', 'luz@x.test', 'en', '2026-01-01'), (2, 'campo', 'Teo', 'falla@x.test', 'es', '2026-01-01'), (3, 'campo', 'Ana', 'ana@example.test', 'es', '2026-01-01')");
    const notify = (lead) => api(env, 'jefa', 'POST', '/api/admin/mails', { lead, subject: 'Aviso', body: 'Hola', once: true });
    const state = async (id) => Boolean((await one(env, 'SELECT notified_at FROM course_leads WHERE id = ?', id)).notified_at);
    return { env, sent, notify, state };
}

test('aviso a pendientes: un correo por persona, nunca dos veces ni a quien ya tiene el curso', async () => {
    const { env, sent, notify, state } = await waiting();
    const results = await Promise.all([notify(1), notify(1)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409], 'dos ventanas a la vez');
    assert.equal((await notify(1)).error.code, 'already_notified');
    assert.deepEqual(sent.map((mail) => mail.to), ['luz@x.test']);
    assert.equal((await run(env, "UPDATE users SET email = 'ana@example.test' WHERE id = 'ana'")).meta.changes, 1);
    assert.equal((await notify(3)).status, 409);
    assert.equal((await notify(2)).error.code, 'mail_failed');
    assert.equal(await state(2), false, 'si el correo no sale, sigue pendiente');
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'mail.send'")).n, 1);
});

test('aviso a pendientes: con los pagos apagados no sale, y la lista lo dice', async () => {
    const { env, sent, notify, state } = await waiting({ PAYPAL_SECRET: '' });
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/leads')).paymentsOpen, false);
    assert.equal((await notify(1)).status, 409);
    assert.deepEqual([sent.length, await state(1)], [0, false]);
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/mails', { lead: 1, subject: 'Aviso', body: 'Hola', once: true })).status, 403);
});
