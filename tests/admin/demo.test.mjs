// Servidor de demostración del panel (site/admin/models/demo/): mismas rutas y permisos que la API
// real, con datos de ejemplo en el navegador. Aquí se simula el navegador con un localStorage en memoria.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key)
};
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { demoRequest, demoCsv, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const call = (method, path, body) => demoRequest(method, path, body);
const rejects = (promise, status, pattern) => assert.rejects(promise, (error) => error.status === status && (!pattern || pattern.test(error.message)));

beforeEach(() => {
    store.reset();
    store.endSession();
});

test('sin entrar con una cuenta de demostración, todo responde 401', async () => {
    await rejects(call('GET', '/api/admin/me'), 401);
    await rejects(call('GET', '/api/admin/courses'), 401);
});

test('la demostración no acepta contraseñas: se entra con los botones', async () => {
    await rejects(call('POST', '/api/auth/login', { email: 'admin@demo.solara', password: 'x' }), 403, /botones/);
});

test('administrador: todos los permisos y datos de ejemplo del catálogo del sitio', async () => {
    startSession('admin');
    const me = await call('GET', '/api/admin/me');
    assert.equal(me.user.email, 'admin@demo.solara');
    assert.ok(Object.values(me.permissions).every(Boolean));
    const { courses } = await call('GET', '/api/admin/courses');
    assert.equal(courses.length, 23);
    assert.ok(courses.some((course) => course.id === 'campo' && course.price === 39));
    const stats = await call('GET', '/api/admin/stats');
    assert.equal(stats.revenue.total, 0, 'los pedidos de ejemplo no cuentan como ingresos reales');
    assert.ok(stats.demoRevenue.orders > 0);
    assert.equal(stats.mail.limit, 2000, 'el contador de correos también existe en la demostración');
});

test('colaborador: catálogo y mensajes sí; ventas, personas, ajustes y registro no', async () => {
    startSession('editor');
    assert.equal((await call('GET', '/api/admin/me')).user.role, 'editor');
    await call('GET', '/api/admin/courses');
    await call('GET', '/api/admin/feedback');
    for (const path of ['/api/admin/users', '/api/admin/orders', '/api/admin/coupons', '/api/admin/settings', '/api/admin/audit']) await rejects(call('GET', path), 403);
    assert.equal(demoCsv('users'), '#', 'tampoco puede exportar personas');
});

test('las reglas del panel real también aplican en la demostración', async () => {
    startSession('admin');
    await call('POST', '/api/admin/courses', { id: 'nuevo', title_es: 'Curso nuevo', topic: 'field-studies' });
    await rejects(call('PUT', '/api/admin/courses/nuevo', { title_es: 'Curso nuevo', topic: 'field-studies', status: 'published' }), 400, /al menos una clase/);
    await rejects(call('POST', '/api/admin/courses', { id: 'nuevo', title_es: 'Otro', topic: 'field-studies' }), 409);
    await rejects(call('DELETE', '/api/admin/courses/campo'), 409, /Archívalo/);
    await rejects(call('PUT', '/api/admin/users/demo-admin', { role: 'editor' }), 403, /quitarte el rol/);
    await rejects(call('DELETE', '/api/admin/users/demo-admin'), 403);
    await rejects(call('POST', '/api/admin/coupons', { code: 'CERO', kind: 'percent', value: 0 }), 400);
    await rejects(call('DELETE', '/api/admin/paths/observador-de-campo'), 409, /portada/);
});

test('borrar una clase renumera las demás y reembolsar quita el acceso del pedido', async () => {
    startSession('admin');
    const before = (await call('GET', '/api/admin/courses/campo')).lessons;
    await call('DELETE', `/api/admin/lessons/${before[0].id}`);
    const after = (await call('GET', '/api/admin/courses/campo')).lessons;
    assert.deepEqual(after.map((lesson) => lesson.position), before.slice(1).map((_, index) => index + 1));
    const paid = (await call('GET', '/api/admin/orders?status=paid')).orders[0];
    await call('POST', `/api/admin/orders/${paid.id}/refund`, { revoke: true });
    const user = await call('GET', `/api/admin/users/${paid.user_id}`);
    assert.equal(user.enrollments.some((row) => row.order_id === paid.id), false);
});

test('los cambios se guardan en el navegador, quedan en el registro y se pueden deshacer todos', async () => {
    startSession('admin');
    await call('POST', '/api/admin/coupons', { code: 'guardado', kind: 'amount', value: 3 });
    const saved = JSON.parse(localStorage.getItem('solara-demo-admin-data'));
    assert.ok(saved.coupons.some((coupon) => coupon.code === 'GUARDADO'));
    assert.equal((await call('GET', '/api/admin/audit')).entries[0].action, 'coupon.create');
    store.reset();
    assert.equal((await call('GET', '/api/admin/coupons')).coupons.some((coupon) => coupon.code === 'GUARDADO'), false);
});

test('las respuestas son copias: cambiar lo que devuelve no modifica los datos guardados', async () => {
    startSession('admin');
    const { courses } = await call('GET', '/api/admin/courses');
    courses[0].title_es = 'cambiado a mano';
    assert.notEqual((await call('GET', '/api/admin/courses')).courses[0].title_es, 'cambiado a mano');
});

test('archivos: en la demostración no se suben y lo explica', async () => {
    startSession('admin');
    await rejects(call('POST', '/api/admin/uploads/image'), 400, /no se suben archivos/);
    await rejects(call('POST', '/api/admin/uploads/video', { lessonId: 'campo-1' }), 400, /no se suben archivos/);
});

test('CSV de demostración: se arma en el navegador y escapa fórmulas', async () => {
    startSession('admin');
    await call('PUT', '/api/admin/feedback/demo-f1', { status: 'read', admin_note: '=HYPERLINK("x")' });
    const csv = decodeURIComponent(demoCsv('feedback').replace('data:text/csv;charset=utf-8,', ''));
    assert.match(csv, /^﻿created_at,/);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
});
