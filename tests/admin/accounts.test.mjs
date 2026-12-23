// Datos de la cuenta según las políticas 1.0 en el panel: la ficha muestra y edita nombre,
// apellidos, país, teléfono, profesión, nivel educativo y novedades, y lo que la persona aceptó;
// el servidor de demostración valida lo mismo que la API real.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key)
};
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { usersPage, userPage, newUserForm, consentList, signInMethods } = await import('../../site/admin/views/users.js');
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const evil = '<img src=x onerror=alert(1)>';
const call = (method, path, body) => demoRequest(method, path, body);
const rejects = (promise, status, field) => assert.rejects(promise, (error) => error.status === status && (!field || error.details?.field === field || error.body?.error?.details?.field === field));
const detail = (user) => ({ user, enrollments: [], orders: [], sessions: [], progress: [], feedback: [] });

beforeEach(() => {
    store.reset();
    store.endSession();
});

test('ficha: muestra y deja editar los datos que piden las políticas', () => {
    const user = {
        id: 'u', name: 'Ana Mora', firstName: 'Ana', lastName: 'Mora', email: 'a@b.c', role: 'student', status: 'active', country: 'CR',
        phone: '+506 8888 8888', profession: 'Bióloga', education: 'universitario', marketing: true, marketingUpdatedAt: '2026-12-19T10:00:00Z',
        termsVersion: '1.0', termsAcceptedAt: '2026-12-19T10:00:00Z', adultConfirmedAt: '2026-12-19T10:00:00Z'
    };
    const html = userPage({ data: detail(user), courses: [], self: false });
    for (const name of ['firstName', 'lastName', 'email', 'country', 'phone', 'profession', 'education', 'marketing']) assert.match(html, new RegExp(`name="${name}"`), name);
    assert.match(html, /<option value="CR" selected>Costa Rica<\/option>/);
    assert.match(html, /<option value="universitario" selected>/);
    assert.match(html, /name="marketing" checked/);
    assert.match(html, /value="\+506 8888 8888"/);
    assert.match(html, /Versión 1\.0/);
    assert.match(html, /Confirmó ser mayor de 18 años<\/span><span>Sí/);
});

test('ficha: una cuenta anterior a la versión 1.0 dice que no hay registro; un país fuera de la lista se conserva', () => {
    const html = consentList({ marketing: false });
    assert.match(html, /Sin registro \(cuenta creada antes/);
    assert.match(html, /novedades y promociones<\/span><span>No/);
    const old = userPage({ data: detail({ id: 'u', name: 'Jefa', email: 'a@b.c', role: 'admin', status: 'active', country: 'BR' }), courses: [], self: true });
    assert.match(old, /name="firstName" type="text" value="Jefa"/);
    assert.match(old, /<option value="BR" selected>BR<\/option>/);
});

test('lista y alta: país, teléfono y búsqueda; todo texto se escapa', () => {
    const list = usersPage({ data: { users: [{ id: 'u', name: evil, email: 'a@b.c', phone: evil, country: 'MX', role: 'student', status: 'active', courses: 0, spent: 0 }], total: 1, page: 1, pageSize: 50 }, q: '', role: '', exportUrl: '/x' });
    assert.equal(list.includes('<img src=x'), false);
    assert.match(list, /<td data-label="País">México<\/td>/);
    assert.match(list, /Nombre, correo o teléfono/);
    const form = newUserForm();
    for (const name of ['firstName', 'lastName', 'email', 'country', 'role', 'phone', 'profession', 'education']) assert.match(form, new RegExp(`name="${name}"`), name);
    const page = userPage({ data: detail({ id: 'u', name: evil, firstName: evil, lastName: evil, email: 'a@b.c', role: 'student', status: 'active', profession: evil, phone: evil, termsVersion: evil }), courses: [], self: false });
    assert.equal(page.includes('<img src=x'), false);
});

test('demostración: crea y edita cuentas con los mismos datos y reglas que la API', async () => {
    startSession('admin');
    const created = await call('POST', '/api/admin/users', { email: 'nueva@ejemplo.test', firstName: 'Nueva', lastName: 'Persona', country: 'pe', phone: '+51 900 000 000', education: 'posgrado' });
    let user = (await call('GET', `/api/admin/users/${created.id}`)).user;
    assert.deepEqual([user.name, user.country, user.phone, user.education, user.marketing, user.termsVersion], ['Nueva Persona', 'PE', '+51 900 000 000', 'posgrado', false, null]);

    await call('PUT', `/api/admin/users/${created.id}`, { lastName: 'Persona Ruiz', profession: 'Docente', marketing: true, phone: '' });
    user = (await call('GET', `/api/admin/users/${created.id}`)).user;
    assert.deepEqual([user.name, user.profession, user.marketing, user.phone], ['Nueva Persona Ruiz', 'Docente', true, null]);
    assert.ok(user.marketingUpdatedAt);

    await rejects(call('POST', '/api/admin/users', { email: 'sin@ejemplo.test', firstName: 'Sin' }), 400, 'lastName');
    await rejects(call('PUT', `/api/admin/users/${created.id}`, { phone: 'abc' }), 400, 'phone');
    await rejects(call('PUT', `/api/admin/users/${created.id}`, { education: 'kinder' }), 400, 'education');
    await rejects(call('PUT', `/api/admin/users/${created.id}`, { country: 'Perú' }), 400, 'country');

    // Los estudiantes de ejemplo vienen con lo que aceptaron al registrarse.
    const ana = (await call('GET', '/api/admin/users/demo-u1')).user;
    assert.deepEqual([ana.firstName, ana.lastName, ana.termsVersion, ana.marketing], ['Ana', 'Mora Jiménez', '1.0', true]);
    const found = await call('GET', '/api/admin/users?q=8000%200001');
    assert.deepEqual(found.users.map((row) => row.id), ['demo-u1'], 'se busca también por teléfono');
});

test('demostración: una cuenta sin contraseña recibe un enlace al cambiar de correo o al pasar al equipo', async () => {
    startSession('admin');
    const { id } = await call('POST', '/api/admin/users', { email: 'sinclave@ejemplo.test', firstName: 'Sofía', lastName: 'Rojas' });
    const show = async () => (await call('GET', `/api/admin/users/${id}`)).user;
    assert.equal((await show()).hasPassword, false);
    assert.match(signInMethods(await show()), /Todavía no eligió contraseña/);
    assert.deepEqual(await call('PUT', `/api/admin/users/${id}`, { phone: '+506 8888 8888' }), { ok: true });
    const moved = await call('PUT', `/api/admin/users/${id}`, { email: 'sofia@ejemplo.test' });
    assert.deepEqual([moved.reason, moved.expiresInHours], ['email', 72]);
    assert.match(moved.resetLink, /restablecer=/);
    assert.equal((await show()).emailVerified, false);
    assert.equal((await call('PUT', `/api/admin/users/${id}`, { role: 'editor' })).reason, 'team');
    // Las cuentas de ejemplo tienen contraseña y el correo confirmado: solo se guarda el cambio.
    assert.deepEqual(await call('PUT', '/api/admin/users/demo-u1', { email: 'ana.otra@ejemplo.test' }), { ok: true });
});

test('la ficha dice cómo entra: contraseña, Google, Microsoft o Apple (con el correo escapado)', () => {
    const both = signInMethods({ hasPassword: true }, [{ provider: 'google', email: 'ana@gmail.test', last_used_at: '2026-12-19T10:00:00Z' }, { provider: 'apple', email: '<b>x@privaterelay.test</b>' }]);
    assert.match(both, /Correo y contraseña/);
    assert.match(both, /Google<\/span><span>ana@gmail\.test · último uso/);
    assert.match(both, /&lt;b&gt;x@privaterelay\.test/);
    assert.doesNotMatch(both, /<b>x@/);
    const quickOnly = signInMethods({ hasPassword: false }, [{ provider: 'microsoft', email: 'luis@outlook.test' }]);
    assert.doesNotMatch(quickOnly, /contraseña<\/span><span>Sí/);
    assert.match(quickOnly, /Microsoft/);
    assert.match(signInMethods({ hasPassword: false }, []), /Todavía no eligió contraseña/);
});
