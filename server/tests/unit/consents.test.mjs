// Personal de 16 y 17 años: la cuenta con invitación, el permiso que se pide y se firma, la revisión de Solara y lo que cada quien puede ver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, one, run, all, school } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';
import { yearsAfter, isMinor, isWaiting } from '../../src/lib/age.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { releaseAdults } from '../../src/services/ConsentService.js';
import { sha256 } from '../../src/lib/crypto.js';
import { consentCopyMail, consentRequestMail } from '../../src/views/mail/guardianConsent.js';
import { CONSENT_VERSION, consentPlain } from '../../../site/js/consent-text.js';

const PLAN = { name: 'Campamento Roble', plan: 'pilot', seats: 3, contact: '', notes: '' };
const PANEL = '/api/admin/organizations';
const born = (years, days = 0) => { const day = new Date(`${yearsAfter(schoolToday(), -years)}T00:00:00Z`); day.setUTCDate(day.getUTCDate() + days); return day.toISOString().slice(0, 10); };
const PERSON = { firstName: 'Mia', lastName: 'Solano', password: 'prueba-larga-1', country: 'US', acceptTerms: true, language: 'es' };
const GUARDIAN = { guardian_name: 'Rosa Solano', guardian_email: 'rosa@example.test' };
const SIGNATURE = { name: 'Rosa Solano Mora', relation: 'mother', adult: true, accept: true, language: 'es' };

async function camp({ minors = true } = {}) {
    const env = await school();
    await seed(env, { users: [{ id: 'dora', name: 'Dora' }, { id: 'luz', name: 'Luz' }] });
    const call = (who, method, path, body) => api(env, who, method, path, body);
    const { id } = await call('jefa', 'POST', PANEL, { ...PLAN, minors, courses: ['campo', 'otro'] });
    const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: 'dora@example.test' });
    const token = (url) => url.split('#organization/')[1];
    await call('dora', 'POST', '/api/me/organizations', { token: token(link), accept: true });
    const path = `/api/me/organizations/${id}`;
    const mine = async (who = 'dora') => (await call(who, 'GET', path)).organization;
    const team = token((await mine()).link);
    const register = (email, birthDate, extra = {}) => call(null, 'POST', '/api/auth/register', { ...PERSON, email, birthDate, invitation: team, ...extra });
    // Mia tiene 16 años: crea su cuenta con la invitación y entra al equipo.
    const mia = async () => {
        const { user } = await register('mia@example.test', born(16));
        const joined = await call(user.id, 'POST', '/api/me/organizations', { token: team, accept: true, ...GUARDIAN });
        assert.equal(joined.status, 201, joined.message);
        return user.id;
    };
    const consents = async () => (await call('jefa', 'GET', `${PANEL}/${id}/consents`)).consents;
    const key = async () => (await consents())[0].link.split('#')[1];
    const sign = async (body = {}) => { const token = await key(); return { token, ...await call(null, 'POST', `/api/consents/${token}/signature`, { ...SIGNATURE, ...body }) }; };
    const review = async (body) => call('jefa', 'PUT', `${PANEL}/${id}/consents/${(await consents())[0].id}`, body);
    return { env, id, path, call, mine, team, register, mia, consents, key, sign, review, person: async (who) => (await mine()).members.find((row) => row.id === who) };
}

test('la edad: se guarda solo el día en que se cumplen 18', () => {
    assert.equal(yearsAfter('2010-05-04', 18), '2028-05-04');
    assert.equal(yearsAfter('2008-02-29', 18), '2026-03-01');
    assert.equal(isMinor({ adult_on: '2028-05-04' }, '2028-05-03'), true);
    assert.equal(isMinor({ adult_on: '2028-05-04' }, '2028-05-04'), false);
    assert.equal(isMinor({ adult_on: null }), false);
    assert.equal(isWaiting({ adult_on: '2999-01-01', permitted: 1 }), false);
});

test('una cuenta de 16 o 17 años solo se crea con la invitación de una organización que los recibe', async () => {
    const { env, register } = await camp();
    const closed = await camp({ minors: false });
    assert.match((await closed.register('mia@example.test', born(16))).message, /todavía no recibe a menores/);
    assert.equal((await register('mia@example.test', born(16), { invitation: '' })).message, 'Para crear una cuenta debes ser mayor de 18 años.');
    assert.equal((await register('mia@example.test', born(16), { invitation: 'inventada' })).status, 404);
    assert.match((await register('mia@example.test', born(16, 1))).message, /16 años o más/, 'cumple 16 mañana');
    for (const day of ['2999-01-01', '1800-01-01']) assert.equal((await register('mia@example.test', day)).status, 400);
    assert.equal((await register('mia@example.test', undefined)).status, 400, 'sin fecha y sin confirmar la edad');
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM users WHERE email = 'mia@example.test'")).n, 0);

    const minor = await register('mia@example.test', born(16));
    assert.equal(minor.status, 201);
    assert.deepEqual([minor.user.minor, minor.user.missing], [true, []]);
    assert.deepEqual(await one(env, "SELECT adult_on, adult_confirmed_at FROM users WHERE email = 'mia@example.test'"), { adult_on: yearsAfter(born(16), 18), adult_confirmed_at: null });
    const adult = await register('leo@example.test', born(18));
    assert.equal(adult.user.minor, undefined);
    const saved = await one(env, "SELECT adult_on, adult_confirmed_at FROM users WHERE email = 'leo@example.test'");
    assert.equal(saved.adult_on, null, 'de una persona adulta no se guarda la fecha');
    assert.ok(saved.adult_confirmed_at);
});

test('mientras espera el permiso, la cuenta solo ve en qué va: nada del campus ni de la tienda', async () => {
    const { call, mia, path, id, mine } = await camp();
    const user = await mia();
    const me = await call(user, 'GET', '/api/me');
    assert.equal(me.user.waiting, true);
    assert.deepEqual(me.enrollments, []);
    const own = await mine(user);
    assert.deepEqual(Object.keys(own).sort(), ['id', 'name', 'open', 'role', 'waiting']);
    assert.deepEqual([own.waiting.state, own.waiting.guardian, own.waiting.guardianEmail], ['sent', 'Rosa Solano', 'rosa@example.test']);
    assert.doesNotMatch(JSON.stringify(own), /permission\.html|token/, 'el enlace para firmar nunca se le muestra');
    for (const [method, where] of [['GET', '/api/me/notifications'], ['GET', '/api/me/chat'], ['POST', '/api/checkout'], ['POST', '/api/me/scholarship'], ['POST', `${path}/requests`]]) {
        assert.equal((await call(user, method, where, method === 'POST' ? {} : undefined)).status, 403, where);
    }
    assert.equal((await call('dora', 'PUT', `${path}/courses/campo`, { people: [user] })).people, 0, 'todavía no se le asignan cursos');
    assert.equal(id, own.id);
});

test('al entrar pide a quién escribirle, y no puede ser su propio correo ni dirigir', async () => {
    const { call, register, team, path, id } = await camp();
    const { user } = await register('mia@example.test', born(17));
    const join = (body) => call(user.id, 'POST', '/api/me/organizations', { token: team, accept: true, ...body });
    assert.equal((await join({})).details.field, 'guardian_name');
    assert.equal((await join({ ...GUARDIAN, guardian_email: 'MIA@example.test' })).details.field, 'guardian_email');
    assert.equal((await join({ ...GUARDIAN, guardian_email: 'nada' })).status, 400);
    assert.equal((await join(GUARDIAN)).status, 201);
    assert.match((await call('dora', 'PUT', `${path}/members/${user.id}`, { role: 'director', seat: false })).message, /18 años/);
    const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: 'otra@example.test' });
    assert.match((await join({ ...GUARDIAN, token: link.split('#organization/')[1] })).message, /18 años|ya/);
});

test('el camino completo: se firma, Solara lo aprueba y los cursos se abren', async () => {
    const { env, call, mia, mine, person, consents, sign, review, path } = await camp();
    const user = await mia();
    await call('dora', 'PUT', `${path}/courses/campo`, { everyone: true });
    assert.equal((await person(user)).permission, 'sent');
    assert.doesNotMatch(JSON.stringify(await mine()), /rosa@example|permission\.html/, 'quien dirige ve el estado, no el enlace ni el correo');
    assert.deepEqual((await call(user, 'GET', '/api/me')).enrollments, []);
    assert.equal((await review({ action: 'approve' })).status, 409, 'sin firma no se aprueba');

    const { token, status, consent } = await sign();
    assert.equal(status, 201);
    assert.deepEqual([consent.state, consent.signedName, consent.relation, consent.version], ['signed', 'Rosa Solano Mora', 'mother', CONSENT_VERSION]);
    assert.equal(consent.document, consentPlain({ person: 'Mia Solano', organization: 'Campamento Roble', language: 'es' }));
    assert.equal((await call(null, 'POST', `/api/consents/${token}/signature`, SIGNATURE)).status, 409, 'no se firma dos veces');
    assert.equal((await person(user)).permission, 'signed');
    assert.deepEqual((await call(user, 'GET', '/api/me')).enrollments, [], 'firmado todavía no abre nada');
    assert.equal((await call('jefa', 'GET', PANEL)).organizations[0].consents_waiting, 1);
    const [row] = await consents();
    assert.deepEqual([row.link, row.here, row.name], [null, true, 'Mia Solano'], 'ya firmado no hay enlace que copiar');

    assert.equal((await review({ action: 'approve' })).status, 200);
    assert.equal((await call('jefa', 'GET', PANEL)).organizations[0].consents_waiting, 0);
    const me = await call(user, 'GET', '/api/me');
    assert.equal(me.user.waiting, false);
    assert.deepEqual(me.enrollments.map((item) => item.course), ['campo']);
    assert.equal((await person(user)).permission, undefined);
    assert.equal((await call(user, 'GET', '/api/me/notifications')).status, 200);
    assert.equal((await call(user, 'POST', '/api/checkout', {})).message, 'Para comprar hay que tener 18 años o más.');
    const told = await all(env, "SELECT user_id, title_es FROM notifications WHERE event_key LIKE 'consent:%:approved:%' ORDER BY title_es");
    assert.deepEqual(told.map((item) => [item.user_id, item.title_es]), [['dora', 'Mia Solano ya puede empezar'], [user, 'Tu permiso está aprobado']]);
});

test('quien firma puede negarse o retirarlo después, y todo se pausa sin perder el avance', async () => {
    const { env, call, mia, person, key, sign, review, path, mine } = await camp();
    const user = await mia();
    await call('dora', 'PUT', `${path}/courses/campo`, { everyone: true });
    const first = await key();
    assert.equal((await call(null, 'POST', `/api/consents/${first}/withdrawal`)).consent.state, 'declined');
    assert.equal((await call('dora', 'POST', `${path}/members/${user}/consent`)).status, 409, 'nadie más insiste a quien dijo que no');
    // La persona puede pedírselo otra vez, y a otro correo.
    assert.equal((await call(user, 'PUT', `${path}/consent`, { ...GUARDIAN, guardian_email: 'papa@example.test' })).status, 200);
    assert.equal((await mine(user)).waiting.guardianEmail, 'papa@example.test');
    const { token } = await sign();
    await review({ action: 'approve' });
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position) VALUES (?, 'campo', 1)", user);
    assert.equal((await call(user, 'GET', '/api/me')).enrollments.length, 1);
    assert.equal((await call(null, 'POST', `/api/consents/${token}/withdrawal`)).consent.state, 'revoked');
    assert.equal((await person(user)).permission, 'revoked');
    assert.equal((await call(user, 'GET', '/api/me')).user.waiting, true);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ?', user)).n, 0);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM lesson_progress WHERE user_id = ?', user)).n, 1, 'el avance se conserva');
    assert.equal((await call(null, 'POST', `/api/consents/${token}/withdrawal`)).status, 409);
    assert.equal((await call('jefa', 'GET', `${PANEL}/${(await mine()).id}/consents`)).consents.length, 2, 'queda la historia');
});

test('Solara no lo aprueba con un motivo, también uno ya aprobado; el motivo lo lee solo la persona', async () => {
    const { call, mia, mine, person, sign, review } = await camp();
    const user = await mia();
    await sign();
    assert.equal((await review({ action: 'reject' })).status, 400, 'hay que decir por qué');
    assert.equal((await review({ action: 'reject', reason: 'El nombre no coincide.' })).status, 200);
    assert.deepEqual([(await mine(user)).waiting.state, (await mine(user)).waiting.reason], ['rejected', 'El nombre no coincide.']);
    assert.equal((await person(user)).permission, 'rejected');
    assert.doesNotMatch(JSON.stringify(await mine()), /no coincide/);
    assert.equal((await call(user, 'PUT', `/api/me/organizations/${(await mine()).id}/consent`, GUARDIAN)).status, 200);
    await sign();
    await review({ action: 'approve' });
    await review({ action: 'reject', reason: 'La familia avisó por teléfono.' });
    assert.equal((await call(user, 'GET', '/api/me')).user.waiting, true);
});

test('un enlace nuevo deja sin efecto el anterior; vencido no se firma, y hay un límite de envíos', async () => {
    const { env, call, mia, path, key, mine, consents } = await camp();
    const user = await mia();
    const old = await key();
    assert.equal((await call('dora', 'POST', `${path}/members/${user}/consent`)).sent, false, 'sin correo configurado, lo dice');
    const now = await key();
    assert.notEqual(old, now);
    assert.equal((await call(null, 'GET', `/api/consents/${old}`)).status, 404);
    assert.equal((await call(null, 'GET', `/api/consents/${now}`)).consent.person, 'Mia Solano');
    await run(env, "UPDATE organization_consents SET expires_at = '2020-01-01T00:00:00.000Z'");
    assert.equal((await call(null, 'GET', `/api/consents/${now}`)).consent.state, 'expired');
    assert.match((await call(null, 'POST', `/api/consents/${now}/signature`, SIGNATURE)).message, /venció/);
    assert.deepEqual([(await mine(user)).waiting.state, (await consents())[0].link], ['expired', null]);
    const more = [];
    for (let index = 0; index < 4; index += 1) more.push((await call('dora', 'POST', `${path}/members/${user}/consent`)).status);
    assert.deepEqual(more, [200, 200, 200, 429]);
    assert.equal((await one(env, 'SELECT token_hash FROM organization_consents')).token_hash, await sha256(await key()));
});

test('la firma exige nombre completo, relación, ser mayor de edad y aceptar', async () => {
    const { mia, sign } = await camp();
    await mia();
    for (const [body, field] of [[{ name: 'Rosalinda' }, 'name'], [{ relation: 'friend' }, 'relation'], [{ adult: false }, 'adult'], [{ accept: false }, 'accept']]) {
        const answer = await sign(body);
        assert.deepEqual([answer.status, answer.details.field], [400, field]);
    }
});

test('al salir, el enlace deja de servir; al volver hace falta otro permiso', async () => {
    const { call, mia, key, path, team, person, sign, review } = await camp();
    const user = await mia();
    const token = await key();
    assert.equal((await call(user, 'DELETE', `${path}`)).status, 200);
    assert.equal((await call(null, 'GET', `/api/consents/${token}`)).status, 404);
    assert.equal((await call(user, 'POST', '/api/me/organizations', { token: team, accept: true, ...GUARDIAN })).waiting, true);
    await sign();
    await call('dora', 'DELETE', `${path}/members/${user}`);
    assert.equal((await review({ action: 'approve' })).status, 409, 'no se aprueba a quien ya salió');
    assert.equal(await person(user), undefined);
});

test('al cumplir 18 deja de necesitarlo', async () => {
    const { env, call, mia, path, person } = await camp();
    const user = await mia();
    await call('dora', 'PUT', `${path}/courses/campo`, { everyone: true });
    assert.equal(await releaseAdults(env), 0);
    assert.equal(await releaseAdults(env, yearsAfter(schoolToday(), 2)), 1);
    assert.equal((await person(user)).permission, undefined);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ?', user)).n, 1);
    await run(env, 'UPDATE users SET adult_on = ? WHERE id = ?', schoolToday(), user);
    assert.deepEqual((await call(user, 'GET', '/api/me')).user.missing, ['adult'], 'ese día confirma que ya es mayor de edad');
    assert.equal((await call(user, 'PUT', '/api/me/details', { ...PERSON, adult: true })).status, 200);
});

test('una cuenta creada con Google da su fecha en «Completa tus datos», una sola vez', async () => {
    const { env, call, team } = await camp();
    await run(env, "UPDATE users SET adult_confirmed_at = NULL, terms_version = NULL WHERE id = 'luz'");
    const body = { ...PERSON, birthDate: born(16) };
    assert.equal((await call('luz', 'PUT', '/api/me/details', body)).status, 403, 'sin invitación');
    assert.equal((await call('luz', 'PUT', '/api/me/details', { ...body, invitation: team })).status, 200);
    assert.equal((await call('luz', 'GET', '/api/me')).user.minor, true);
    await run(env, "UPDATE users SET terms_version = NULL WHERE id = 'luz'");
    assert.equal((await call('luz', 'PUT', '/api/me/details', { ...body, birthDate: born(30) })).status, 200);
    assert.equal((await call('luz', 'GET', '/api/me')).user.minor, true, 'no deja de ser menor cambiando la fecha');
});

test('cada quien con su permiso, y los avisos y tareas no llegan a quien espera', async () => {
    const { call, mia, path, id, consents, mine } = await camp();
    const user = await mia();
    const [{ id: consent }] = await consents();
    for (const who of ['edi', 'dora', user, null]) for (const [method, where] of [['GET', `${PANEL}/${id}/consents`], ['PUT', `${PANEL}/${id}/consents/${consent}`], ['POST', `${PANEL}/${id}/consents/${consent}/send`]]) {
        assert.ok([401, 403].includes((await call(who, method, where, method === 'GET' ? undefined : { action: 'approve' })).status), `${who} ${where}`);
    }
    assert.ok([403, 404].includes((await call('luz', 'POST', `${path}/members/${user}/consent`)).status));
    assert.equal((await call('dora', 'POST', `${path}/members/dora/consent`)).status, 404);
    assert.equal((await call('dora', 'POST', `${path}/notes`, { title: 'Reunión el lunes', body: '' })).status, 201);
    assert.deepEqual((await mine()).notices[0].people, []);
    assert.equal((await call('jefa', 'POST', `${PANEL}/${id}/consents/${consent}/send`)).status, 200);
});

test('los correos a la familia: en su idioma, con el texto escapado y sin saltos en el asunto', () => {
    const data = { guardian: 'Rosa <b>', person: 'Mia\nSolano', organization: 'Roble & Río', link: 'https://x.test/permission.html#abc', days: 14, language: 'en', document: 'Línea 1\n- Línea 2' };
    for (const mail of [consentRequestMail(data), consentCopyMail(data), consentRequestMail({ ...data, language: 'es' })]) {
        assert.doesNotMatch(mail.subject, /\n/);
        assert.doesNotMatch(mail.html, /<b>/);
        assert.match(mail.html, /Roble &amp; Río/);
        assert.ok(mail.text.includes(data.link));
    }
    assert.match(consentRequestMail(data).subject, /needs your permission/);
    assert.match(consentCopyMail(data).html, /Línea 1<br>- Línea 2/);
});
