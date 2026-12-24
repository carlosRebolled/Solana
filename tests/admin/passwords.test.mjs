// Contraseñas dentro del panel: el generador, las vistas de cada caso y las reglas de la demostración, que son las del servidor.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html', href: 'https://demo.test/Solana/admin.html' };

const { newPassphrase, randomBelow, wordList } = await import('../../site/admin/core/passphrase.js');
const { checkPassword } = await import('../../site/js/password-rules.js');
const views = await import('../../site/admin/views/passwords.js');
const { newUserForm, userPage, USER_PARTS } = await import('../../site/admin/views/users.js');
const { accountBadge } = await import('../../site/admin/views/layout.js');
const { auditPhrase } = await import('../../site/admin/views/site.js');
const { demoRequest: call, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const NEW = 'faro-lago-pino-4827';
const evil = '<img src=x onerror=alert(1)>';
const rejects = (promise, status, field) => assert.rejects(promise, (error) => error.status === status && (!field || error.details?.field === field));
const detail = (user) => ({ user, enrollments: [], orders: [], sessions: [], progress: [], feedback: [] });

beforeEach(() => { store.reset(); store.endSession(); });

test('«Generar»: palabras cortas y cifras, siempre distinta y fuerte, con azar criptográfico', (t) => {
    assert.ok(wordList.length >= 256 && wordList.every((word) => /^[a-z]{3,8}$/.test(word)));
    const made = Array.from({ length: 300 }, newPassphrase);
    assert.equal(new Set(made).size, 300);
    for (const password of made) {
        assert.match(password, /^([a-z]{3,8}-){4}\d{4}$/);
        const { ok, score } = checkPassword(password);
        assert.ok(ok && score >= 3, password);
    }
    assert.ok(Array.from({ length: 500 }, () => randomBelow(7)).every((value) => Number.isInteger(value) && value >= 0 && value < 7));
    t.mock.method(Math, 'random', () => { throw new Error('no se usa Math.random'); });
    newPassphrase();
});

test('cuenta nueva: la contraseña se pone ahí mismo y el enlace queda como segunda opción', () => {
    const form = newUserForm('editor');
    assert.match(form, /name="access" value="password" checked/);
    assert.match(form, /name="access" value="link">/);
    assert.match(form, /name="password" type="password"/);
    for (const label of ['Mostrar', 'Generar', 'Copiar']) assert.match(form, new RegExp(`>${label}</button>`), label);
    assert.match(form, /canal de confianza/);
    assert.match(form, /Mi cuenta/);
    assert.doesNotMatch(form, /No escribas una contraseña/);
    assert.doesNotMatch(form, /demostración/);
    assert.match(newUserForm('student', { demo: true }), /aquí no hay contraseñas reales/);
});

test('ficha de otra persona: caja «Contraseña» con el enlace debajo; la propia lleva a «Mi cuenta»', () => {
    const user = { id: 'u', name: 'Ana', email: 'a@b.c', role: 'editor', status: 'active', hasPassword: true };
    const other = userPage({ data: detail(user), courses: [], self: false });
    assert.match(other, /id="user-password-form"[\s\S]*Guardar contraseña[\s\S]*data-reset-link/);
    assert.match(other, /id="reset-link"/, 'el enlace del menú se conserva');
    assert.match(other, /id="role-password" hidden/);
    const own = userPage({ data: detail({ ...user, role: 'admin' }), courses: [], self: true });
    assert.doesNotMatch(own, /user-password-form|role-password/);
    assert.match(own, /id="user-password"[\s\S]*data-account/);
    assert.ok(USER_PARTS.includes('#user-password'));
});

test('con un rol del equipo, la contraseña se pone junto al rol, y se dice qué pasa si se deja vacía', () => {
    const ana = { role: 'student', email: 'a@b.c', emailVerified: true, hasPassword: true };
    const why = (user, next) => views.passwordNeeded({ ...ana, ...user }, { role: 'student', email: 'a@b.c', ...next });
    assert.equal(why({}, {}), null);
    assert.equal(why({}, { role: 'editor' }), 'joins', 'confirmada y con contraseña: es opcional');
    assert.equal(why({ emailVerified: false }, { role: 'editor' }), 'team');
    assert.equal(why({ emailVerified: false }, {}), null);
    assert.equal(why({ hasPassword: false }, { role: 'admin' }), 'none');
    assert.equal(why({ hasPassword: false }, { email: 'otra@b.c' }), 'email');
    assert.equal(why({ hasPassword: false }, { role: 'admin', email: 'otra@b.c' }), 'email');
    assert.equal(why({ role: 'editor', emailVerified: false }, { role: 'admin' }), null);
    // Solo promete un enlace cuando el servidor lo entrega (needsResetLink).
    for (const [key, link] of [['team', true], ['email', true], ['none', false], ['joins', false]]) assert.equal(/sale un enlace/.test(views.roleWhy(key, ana)[1]), link, key);
});

test('con el correo sin confirmar, avisa que también se pierde la entrada con Google, Microsoft o Apple', () => {
    const user = { id: 'u', name: 'Ana', email: 'a@b.c', role: 'student', status: 'active', hasPassword: false, emailVerified: false };
    const identities = [{ provider: 'microsoft', email: 'a@b.c' }];
    const lost = /tampoco podrá entrar ya con Google/;
    assert.match(views.passwordSection(user, { identities }), lost);
    assert.match(views.roleWhy('team', { ...user, identities })[0], lost);
    assert.doesNotMatch(views.passwordSection({ ...user, emailVerified: true }, { identities }), lost);
    assert.doesNotMatch(views.passwordSection(user), lost);
});

test('la contraseña recién puesta se ve una vez, con el mensaje para la persona; todo texto se escapa', () => {
    const message = views.accessMessage({ firstName: 'Ana', role: 'editor', email: 'a@b.c', password: NEW, address: 'https://x.test/admin' });
    for (const part of ['Hola, Ana:', 'al panel de Solara', 'https://x.test/admin', 'a@b.c', NEW, '«Mi cuenta»']) assert.ok(message.includes(part), part);
    assert.match(views.accessMessage({ firstName: 'Ana', role: 'student', email: 'a@b.c', password: NEW, address: 'x', created: false }), /te puso una contraseña nueva[\s\S]*en tu perfil/);
    const html = views.passwordReady({ name: evil, password: evil, message: evil, role: 'editor', disabled: true });
    assert.equal(html.includes('<img src=x'), false);
    assert.match(html, /no se vuelve a ver/);
    assert.match(html, /desactivada: no podrá entrar/);
});

test('«Mi cuenta»: pide la actual, la nueva y repetirla; sin contraseña dice cómo crear una', () => {
    const user = { name: evil, email: 'a@b.c', role: 'editor', hasPassword: true };
    const html = views.accountPage({ user });
    for (const name of ['current', 'password', 'repeat']) assert.match(html, new RegExp(`name="${name}" type="password"`), name);
    assert.equal(html.includes('<img src=x'), false);
    const none = (way) => views.accountPage({ user: { ...user, hasPassword: false }, way });
    assert.doesNotMatch(none('ask'), /<form/);
    assert.match(none('ask'), /pídesela a una persona administradora/);
    assert.match(none('mail'), /data-own-mail/);
    assert.match(none('link'), /data-own-link/);
    assert.match(accountBadge({ name: 'Edi', role: 'editor' }), /<button[^>]*data-account[\s\S]*Mi cuenta/);
});

test('sesiones propias: la de este navegador no se cierra ahí; las demás, una por una o juntas', () => {
    const row = (id, current) => ({ id, current, browser: evil, system: 'Windows', createdAt: '2026-12-20T10:00:00Z', lastSeenAt: '2026-12-21T10:00:00Z' });
    const html = views.ownSessions([row('aqui', true), row('otra', false)]);
    assert.equal(html.match(/data-close-session/g).length, 1);
    assert.match(html, /data-close-others/);
    assert.equal(html.includes('<img src=x'), false);
    assert.doesNotMatch(views.ownSessions([row('aqui', true)]), /data-close/);
});

test('demostración: mismas reglas que el servidor y ninguna contraseña guardada', async () => {
    startSession('admin');
    const created = await call('POST', '/api/admin/users', { firstName: 'Nora', lastName: 'Vega', email: 'nora@ejemplo.test', role: 'editor', password: NEW });
    assert.equal(created.resetLink, null);
    assert.equal((await call('GET', `/api/admin/users/${created.id}`)).user.hasPassword, true);
    assert.deepEqual(await call('PUT', '/api/admin/users/demo-u1/password', { password: NEW }), { ok: true });
    await rejects(call('PUT', '/api/admin/users/demo-u1/password', { password: 'corta' }), 400, 'password');
    await rejects(call('PUT', '/api/admin/users/demo-admin/password', { password: NEW }), 403);
    await rejects(call('PUT', '/api/admin/users/demo-admin', { password: NEW }), 403);
    await rejects(call('PUT', '/api/admin/users/nadie/password', { password: NEW }), 404);
    // Al dar un rol del equipo con la contraseña en el mismo paso, no sale enlace.
    const { id } = await call('POST', '/api/admin/users', { firstName: 'Leo', lastName: 'Paz', email: 'leo@ejemplo.test' });
    await call('PUT', `/api/admin/users/${id}`, { email: 'leo2@ejemplo.test' });
    assert.deepEqual(await call('PUT', `/api/admin/users/${id}`, { role: 'editor', password: NEW }), { ok: true });
    const [entry] = store.load().audit;
    assert.deepEqual([entry.action, entry.target, entry.detail], ['user.password', id, null]);
    assert.match(auditPhrase({ ...entry, target_name: 'Leo Paz' }), /Cambió la contraseña de/);
    assert.ok(![...memory.values()].join().includes(NEW), 'no queda en el navegador');
    startSession('editor');
    await rejects(call('PUT', '/api/admin/users/demo-u1/password', { password: NEW }), 403);
    assert.deepEqual(await call('POST', '/api/me/password', { current: 'x', password: NEW }), { ok: true });
    await rejects(call('POST', '/api/me/password', { current: 'x', password: 'corta' }), 400, 'password');
    assert.deepEqual((await call('GET', '/api/me/sessions')).sessions.map((row) => row.current), [true]);
});
