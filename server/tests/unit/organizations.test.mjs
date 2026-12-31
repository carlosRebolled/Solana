// Organizaciones: crear la de un campamento, invitar, entrar, asientos, permisos y salida.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { organizationInviteMail } from '../../src/views/mail/organizationInvite.js';
import { inviteRequest, organizationRequest } from '../../src/requests/organizations.js';

const PLAN = { name: 'Campamento Roble', plan: 'pilot', seats: 2, contact: '', notes: 'Solo para el equipo' };

async function setup(vars) {
    const env = createEnv(vars);
    await seed(env, { users: [{ id: 'admin', role: 'admin' }, { id: 'edi', role: 'editor' }, ...['dora', 'ana', 'beto', 'caro'].map((id) => ({ id, name: `Persona ${id}` }))] });
    const cookies = {};
    const call = async (who, method, path, body) => {
        if (who) cookies[who] ??= (await createSession(env, new Request('http://localhost/'), who)).split(';')[0];
        const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Solara': '1', ...(who ? { Cookie: cookies[who] } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }) }), env, { waitUntil() {} });
        return { status: response.status, ...(await response.json()) };
    };
    return { env, call };
}
const tokenOf = (link) => link.split('#organization/')[1];
const accept = (link) => ({ token: tokenOf(link), accept: true });

// Un campamento con Dora como directora.
async function camp(call, data = {}) {
    const { id } = await call('admin', 'POST', '/api/admin/organizations', { ...PLAN, ...data });
    const { invited: [{ link }] } = await call('admin', 'POST', `/api/admin/organizations/${id}/directors`, { email: 'dora@example.test' });
    assert.equal((await call('dora', 'POST', '/api/me/organizations', accept(link))).status, 201);
    const mine = async (who = 'dora') => (await call(who, 'GET', `/api/me/organizations/${id}`)).organization;
    return { id, link, mine, path: `/api/me/organizations/${id}` };
}

test('la administración crea la organización e invita a quien la dirige, que no gasta asiento', async () => {
    const { call } = await setup();
    const { mine, link, id } = await camp(call);
    const own = await mine();
    assert.deepEqual([own.name, own.role, own.plan, own.seats, own.used], ['Campamento Roble', 'director', 'pilot', 2, 0]);
    assert.equal('notes' in own, false, 'las notas internas no salen del panel');
    assert.deepEqual((await call('dora', 'GET', '/api/me')).organizations, [{ id, name: 'Campamento Roble', role: 'director', courses: [], windows: [] }]);
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(link))).status, 404, 'la invitación por correo sirve una sola vez');
    assert.equal((await call('dora', 'POST', '/api/me/organizations', accept(link))).already, true, 'a quien ya entró no le da error');
    for (const who of ['edi', 'ana']) assert.equal((await call(who, 'GET', '/api/admin/organizations')).status, 403);
    assert.equal((await call('admin', 'POST', '/api/admin/organizations', { ...PLAN, plan: 'otro' })).status, 400);
});

test('el equipo entra con el enlace hasta llenar los asientos; antes se ve de quién es, sin cuenta', async () => {
    const { call } = await setup();
    const { mine, path } = await camp(call);
    const { link } = await mine();
    assert.deepEqual((await call(null, 'GET', `/api/organizations/invitations/${tokenOf(link)}`)).invitation, { name: 'Campamento Roble', role: 'staff', open: true, full: false, minors: false });
    assert.equal((await call(null, 'GET', '/api/organizations/invitations/no-existe')).status, 404);
    assert.equal((await call(null, 'POST', '/api/me/organizations', accept(link))).status, 401);
    assert.equal((await call('ana', 'POST', '/api/me/organizations', { token: tokenOf(link) })).status, 400, 'hay que aceptar lo que verá el director');
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(link))).status, 201);
    assert.equal((await call('beto', 'POST', '/api/me/organizations', accept(link))).status, 201);
    assert.equal((await call('caro', 'POST', '/api/me/organizations', accept(link))).status, 409, 'no quedan asientos');
    assert.equal((await mine()).used, 2);
    // Quien dirige tampoco puede ocupar un asiento que no hay.
    assert.equal((await call('dora', 'PUT', `${path}/members/dora`, { role: 'director', seat: true })).status, 409);
    // Al salir una persona, su asiento queda libre.
    assert.equal((await call('ana', 'DELETE', path)).status, 200);
    assert.equal((await call('caro', 'POST', '/api/me/organizations', accept(link))).status, 201);
    assert.deepEqual((await mine()).members.map((row) => row.id), ['dora', 'beto', 'caro']);
});

test('cada quien ve lo suyo: el equipo no ve correos ni administra, y otra persona no la ve', async () => {
    const { call } = await setup();
    const { mine, path } = await camp(call);
    const { link } = await mine();
    await call('ana', 'POST', '/api/me/organizations', accept(link));
    const seen = await mine('ana');
    assert.deepEqual(Object.keys(seen).sort(), ['courses', 'crowd', 'directors', 'endsOn', 'group', 'id', 'joinedAt', 'manuals', 'name', 'notices', 'open', 'pausesAt', 'requests', 'role', 'seasonOn', 'tasks', 'track', 'unread']);
    for (const [method, route, body] of [['POST', '/link'], ['POST', '/invitations', { emails: ['x@example.test'] }], ['PUT', '/members/ana', { role: 'director', seat: true }], ['DELETE', '/members/dora'], ['DELETE', '/invitations/1']]) {
        assert.equal((await call('ana', method, path + route, body)).status, 403, `${method} ${route}`);
        assert.equal((await call('beto', method, path + route, body)).status, 404, `${method} ${route}`);
    }
    assert.equal((await call('beto', 'GET', path)).status, 404);
});

test('a quien sacaron no vuelve con el enlace del equipo, pero sí con una invitación por correo', async () => {
    const { env, call } = await setup();
    const { mine, path } = await camp(call);
    const { link } = await mine();
    await call('ana', 'POST', '/api/me/organizations', accept(link));
    assert.equal((await call('dora', 'DELETE', `${path}/members/ana`)).status, 200);
    assert.equal((await call('ana', 'GET', path)).status, 404);
    assert.ok((await env.DB.prepare("SELECT left_at FROM organization_members WHERE user_id = 'ana'").first()).left_at, 'el historial queda');
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(link))).status, 409);
    const { invited: [again] } = await call('dora', 'POST', `${path}/invitations`, { emails: ['ana@example.test'] });
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(again.link))).status, 201);
    // Un enlace nuevo deja sin efecto el anterior.
    await call('dora', 'POST', `${path}/link`);
    assert.equal((await call('beto', 'POST', '/api/me/organizations', accept(link))).status, 404);
    assert.equal((await call('beto', 'POST', '/api/me/organizations', accept((await mine()).link))).status, 201);
});

test('siempre queda alguien que dirige', async () => {
    const { call } = await setup();
    const { mine, path } = await camp(call);
    assert.equal((await call('dora', 'DELETE', path)).status, 409);
    assert.equal((await call('dora', 'PUT', `${path}/members/dora`, { role: 'staff', seat: true })).status, 409);
    await call('ana', 'POST', '/api/me/organizations', accept((await mine()).link));
    assert.equal((await call('dora', 'PUT', `${path}/members/ana`, { role: 'director', seat: false })).status, 200);
    assert.equal((await mine()).used, 0, 'quien dirige sin tomar cursos libera su asiento');
    assert.equal((await call('dora', 'DELETE', path)).status, 200);
    assert.equal((await mine('ana')).role, 'director');
});

test('invitaciones por correo: sin repetir, vencen, se cancelan y volver a invitar cambia el enlace', async () => {
    const { env, call } = await setup();
    const { mine, path } = await camp(call);
    const first = await call('dora', 'POST', `${path}/invitations`, { emails: ['ANA@example.test', 'ana@example.test', 'dora@example.test'] });
    assert.deepEqual([first.invited.map((row) => [row.email, row.sent]), first.already], [[['ana@example.test', false]], ['dora@example.test']]);
    const second = await call('dora', 'POST', `${path}/invitations`, { emails: ['ana@example.test'] });
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(first.invited[0].link))).status, 404);
    assert.equal((await mine()).invitations.length, 1);
    await env.DB.prepare("UPDATE organization_invitations SET expires_at = '2020-01-01T00:00:00.000Z' WHERE email = 'ana@example.test'").run();
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(second.invited[0].link))).status, 404);
    const [{ id, expired }] = (await mine()).invitations;
    assert.equal(expired, true);
    assert.equal((await call('dora', 'DELETE', `${path}/invitations/${id}`)).status, 200);
    assert.equal((await mine()).invitations.length, 0);
    assert.throws(() => inviteRequest({ emails: ['bien@example.test', 'mal'] }), /mal/);
    assert.throws(() => inviteRequest({ emails: Array.from({ length: 21 }, (_, index) => `p${index}@example.test`) }), /20/);
});

test('plan vencido o apagado: nadie entra ni se invita, y el equipo se sigue viendo', async () => {
    const { env, call } = await setup();
    const { id, mine, path } = await camp(call);
    const { link } = await mine();
    await env.DB.prepare("UPDATE organizations SET ends_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(id).run();
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept(link))).status, 409);
    assert.equal((await call('dora', 'POST', `${path}/invitations`, { emails: ['ana@example.test'] })).status, 409);
    assert.equal((await mine()).open, false);
});

test('panel: no baja los asientos por debajo del equipo ni borra una organización con historial', async () => {
    const { call } = await setup();
    const { id, mine } = await camp(call);
    const { link } = await mine();
    for (const who of ['ana', 'beto']) await call(who, 'POST', '/api/me/organizations', accept(link));
    const { organization, members } = await call('admin', 'GET', `/api/admin/organizations/${id}`);
    assert.deepEqual([organization.used, organization.people, organization.directors, members.length, 'join_code' in organization], [2, 3, 1, 3, false]);
    assert.equal((await call('admin', 'PUT', `/api/admin/organizations/${id}`, { ...PLAN, seats: 1 })).status, 409);
    assert.equal((await call('admin', 'PUT', `/api/admin/organizations/${id}`, { ...PLAN, plan: 'essential', seats: 10 })).status, 200);
    assert.equal((await call('admin', 'DELETE', `/api/admin/organizations/${id}`)).disabled, true);
    const { id: other } = await call('admin', 'POST', '/api/admin/organizations', PLAN);
    assert.equal((await call('admin', 'DELETE', `/api/admin/organizations/${other}`)).disabled, undefined);
    assert.equal((await call('admin', 'GET', '/api/admin/organizations')).organizations.length, 1);
    assert.equal(organizationRequest({ ...PLAN, seats: '12' }).seats, 12);
});

test('correo de invitación: en los dos idiomas y sin HTML ajeno', () => {
    for (const language of ['es', 'en']) {
        const mail = organizationInviteMail({ organization: 'Roble <b>', role: 'staff', link: 'https://solara.test/campus.html#organization/x', days: 14, language });
        assert.doesNotMatch(mail.html, /<b>/);
        assert.match(mail.text, /#organization\/x/);
    }
});

test('el panel vuelve a mostrar los enlaces: el de quien dirige hasta que se usa o vence, y el del equipo; el campus no los recibe', async () => {
    const { env, call } = await setup();
    const { id } = await call('admin', 'POST', '/api/admin/organizations', PLAN);
    const listed = async () => (await call('admin', 'GET', '/api/admin/organizations')).organizations[0];
    const detail = () => call('admin', 'GET', `/api/admin/organizations/${id}`);
    assert.equal((await listed()).director_link, null);
    const { invited: [{ link }] } = await call('admin', 'POST', `/api/admin/organizations/${id}/directors`, { email: 'dora@example.test' });
    const row = await listed();
    assert.equal(row.director_link, link);
    for (const code of ['join_code', 'director_token']) assert.equal(code in row, false);
    const [invitation] = (await detail()).invitations;
    assert.equal(invitation.link, link);
    assert.equal('token' in invitation, false);
    await env.DB.prepare("UPDATE organization_invitations SET expires_at = '2020-01-01T00:00:00.000Z'").run();
    assert.equal((await listed()).director_link, null);
    assert.equal((await detail()).invitations[0].link, null);
    const { invited: [again] } = await call('admin', 'POST', `/api/admin/organizations/${id}/directors`, { email: 'dora@example.test' });
    assert.equal((await call('dora', 'POST', '/api/me/organizations', accept(again.link))).status, 201);
    assert.equal((await listed()).director_link, null);
    assert.equal((await env.DB.prepare('SELECT token FROM organization_invitations').first()).token, null, 'un enlace usado no se guarda');
    assert.equal((await call('ana', 'POST', '/api/me/organizations', accept((await listed()).join_link))).status, 201);
    await call('dora', 'POST', `/api/me/organizations/${id}/invitations`, { emails: ['beto@example.test'] });
    const own = await call('dora', 'GET', `/api/me/organizations/${id}`);
    assert.equal(['token', 'link'].some((key) => key in own.organization.invitations[0]), false);
});
