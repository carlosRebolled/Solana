// Boletín del blog y programa de un curso en PDF: quién queda guardado y qué ve el equipo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createSession } from '../../src/lib/auth.js';
import { createEnv, seed } from '../support/fakes.mjs';

const call = async (env, method, path, body, cookie) => {
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} });
    const type = response.headers.get('Content-Type') ?? '';
    return { status: response.status, data: type.includes('json') ? await response.json() : await response.text() };
};
const person = { name: 'Emma Clarke', email: 'Emma@example.test', country: 'US', profession: 'Teacher', interest: 'liderazgo', consent: true, language: 'en' };

test('boletín: guarda a quien acepta, una vez por correo, y no a los robots', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'adm', role: 'admin' }, { id: 'edi', role: 'editor' }] });
    const cookie = async (id) => (await createSession(env, new Request('http://localhost/'), id)).split(';')[0];
    assert.equal((await call(env, 'POST', '/api/newsletter', { ...person, consent: false })).data.error.details.field, 'consent');
    assert.equal((await call(env, 'POST', '/api/newsletter', { ...person, interest: 'cocina' })).status, 400);
    assert.equal((await call(env, 'POST', '/api/newsletter', { ...person, website: 'x' })).status, 202);
    assert.equal((await call(env, 'POST', '/api/newsletter', person)).status, 201);
    // Otra vez, sin país: conserva el que había y no se duplica.
    assert.equal((await call(env, 'POST', '/api/newsletter', { ...person, name: 'Emma C.', country: '' })).status, 201);
    const admin = await cookie('adm');
    const { subscribers } = (await call(env, 'GET', '/api/admin/subscribers', null, admin)).data;
    assert.equal(subscribers.length, 1);
    assert.deepEqual([subscribers[0].name, subscribers[0].country, subscribers[0].interest, subscribers[0].status], ['Emma C.', 'US', 'liderazgo', 'active']);
    // Son datos personales: el colaborador no los ve.
    assert.equal((await call(env, 'GET', '/api/admin/subscribers', null, await cookie('edi'))).status, 403);
    assert.equal((await call(env, 'PUT', `/api/admin/subscribers/${subscribers[0].id}`, { status: 'left' }, admin)).status, 200);
    assert.match((await call(env, 'GET', '/api/admin/export/subscribers?lang=en&status=left', null, admin)).data, /Emma C\.,United States,Teacher,Youth leadership/);
    // Quien se dio de baja y vuelve a suscribirse queda activo.
    await call(env, 'POST', '/api/newsletter', person);
    assert.equal((await call(env, 'GET', '/api/admin/subscribers', null, admin)).data.subscribers[0].status, 'active');
    assert.equal((await call(env, 'DELETE', `/api/admin/subscribers/${subscribers[0].id}`, null, admin)).status, 200);
    assert.equal((await call(env, 'DELETE', `/api/admin/subscribers/${subscribers[0].id}`, null, admin)).status, 404);
});

test('programa en PDF: pedirlo no suscribe al boletín, salvo que la persona lo marque', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'adm', role: 'admin' }], schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'aves', topic: 'campo', status: 'published' }, { id: 'oculto', topic: 'campo', status: 'draft' }] });
    const admin = (await createSession(env, new Request('http://localhost/'), 'adm')).split(';')[0];
    assert.equal((await call(env, 'POST', '/api/courses/oculto/syllabus', person)).status, 404);
    assert.equal((await call(env, 'POST', '/api/courses/aves/syllabus', { name: 'Luis', email: 'luis@example.test' })).status, 201);
    let list = (await call(env, 'GET', '/api/admin/subscribers', null, admin)).data;
    assert.deepEqual([list.syllabus.length, list.syllabus[0].marketing, list.subscribers.length], [1, false, 0]);
    await call(env, 'POST', '/api/courses/aves/syllabus', { name: 'Luis', email: 'luis@example.test', marketing: true, phone: '+506 8888 8888', profession: 'Docente', interest: 'high' });
    list = (await call(env, 'GET', '/api/admin/subscribers', null, admin)).data;
    assert.deepEqual([list.syllabus.length, list.syllabus[0].marketing, list.subscribers[0].source], [1, true, 'syllabus']);
    // Teléfono, profesión y grado de interés. En el boletín, «interés» es un tema del blog: no se mezclan.
    assert.deepEqual([list.syllabus[0].phone, list.syllabus[0].profession, list.syllabus[0].interest, list.subscribers[0].interest], ['+506 8888 8888', 'Docente', 'high', '']);
    assert.equal((await call(env, 'POST', '/api/courses/aves/syllabus', { name: 'Luis', email: 'luis@example.test', phone: '123' })).status, 400);
    assert.equal((await call(env, 'POST', '/api/courses/aves/syllabus', { name: 'Luis', email: 'luis@example.test', interest: 'mucho' })).status, 400);
    assert.equal((await call(env, 'DELETE', `/api/admin/syllabus/${list.syllabus[0].id}`, null, admin)).status, 200);
});
