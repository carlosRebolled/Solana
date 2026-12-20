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
    assert.equal(courses.length, 3, 'solo los tres cursos de ejemplo');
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

test('colaborador: no cambia precios ni vuelve gratis una clase (solo el administrador)', async () => {
    startSession('editor');
    assert.equal((await call('GET', '/api/admin/me')).permissions.pricing, false);
    await call('PUT', '/api/admin/courses/campo', { title_es: 'Campo', topic: 'field-studies', status: 'published', price: 0 });
    const { courses } = await call('GET', '/api/admin/courses');
    assert.equal(courses.find((course) => course.id === 'campo').price, 39, 'el precio no cambió');
    await call('PUT', '/api/admin/lessons/campo-2', { title_es: 'Clase', is_preview: true });
    assert.equal((await call('GET', '/api/admin/courses/campo')).lessons.find((lesson) => lesson.id === 'campo-2').is_preview, 0);
});

test('clase: la guía se guarda en la demostración; los archivos no se suben', async () => {
    startSession('admin');
    await call('PUT', '/api/admin/lessons/campo-2', { title_es: 'Clase', guide_es: '  Mira el video\n\nAnota  ' });
    const lesson = (await call('GET', '/api/admin/courses/campo')).lessons.find((item) => item.id === 'campo-2');
    assert.equal(lesson.guide_es, 'Mira el video\nAnota');
    assert.deepEqual(lesson.files, []);
    await assert.rejects(call('POST', '/api/admin/lessons/campo-2/files', {}), /demostración/);
    await assert.rejects(call('DELETE', '/api/admin/lessons/campo-2/files/x'), /demostración/);
});

test('archivos: la demostración trae ejemplos en carpetas y deja moverlos (pero no subir)', async () => {
    startSession('admin');
    const { media } = await call('GET', '/api/admin/media');
    assert.ok(media.some((item) => item.section === 'logo' && item.folder === 'Marca'));
    assert.ok(media.some((item) => item.section === 'video' && item.folder));
    await call('PUT', '/api/admin/media/folder', { key: 'images/field.jpg', folder: '  Portada   principal ' });
    assert.equal((await call('GET', '/api/admin/media')).media.find((item) => item.key === 'images/field.jpg').folder, 'Portada principal');
    await assert.rejects(call('PUT', '/api/admin/media/folder', { key: 'images/field.jpg', folder: '../x' }), /carpeta/);
    await assert.rejects(call('POST', '/api/admin/uploads/logo', {}), /demostración/);
});

test('archivos: en la demostración las carpetas se crean vacías, se llenan de una vez y se borran', async () => {
    startSession('admin');
    const folders = async (section) => (await call('GET', '/api/admin/media')).folders.filter((item) => item.section === section);
    const folderOf = async (key) => (await call('GET', '/api/admin/media')).media.find((item) => item.key === key).folder;
    assert.ok((await folders('logo')).some((item) => item.name === 'Marca' && item.count > 0), 'las carpetas de ejemplo ya están');

    // Nueva y vacía; no se repite el nombre.
    assert.deepEqual((await call('POST', '/api/admin/media/folders', { section: 'image', name: ' Para   revisar ' })).folder, { section: 'image', name: 'Para revisar', count: 0 });
    assert.ok((await folders('image')).some((item) => item.name === 'Para revisar' && item.count === 0));
    await assert.rejects(call('POST', '/api/admin/media/folders', { section: 'image', name: 'para revisar' }), /Ya hay una carpeta «Para revisar»/);
    await assert.rejects(call('POST', '/api/admin/media/folders', { section: 'video', name: 'Clases' }), /section/);

    // Varias imágenes a la carpeta de una vez; si falta una, no se mueve ninguna.
    await assert.rejects(call('PUT', '/api/admin/media/folder', { keys: ['images/forest.jpg', 'images/nada.jpg'], folder: 'Para revisar' }), /ya no existe/);
    assert.notEqual(await folderOf('images/forest.jpg'), 'Para revisar');
    assert.equal((await call('PUT', '/api/admin/media/folder', { keys: ['images/forest.jpg', 'images/field.jpg'], folder: 'Para revisar' })).moved, 2);
    assert.equal((await folders('image')).find((item) => item.name === 'Para revisar').count, 2);

    // Al borrarla, sus imágenes quedan en «Sin carpeta» y la carpeta desaparece.
    assert.equal((await call('DELETE', '/api/admin/media/folders?section=image&name=Para%20revisar')).moved, 2);
    assert.deepEqual([await folderOf('images/forest.jpg'), await folderOf('images/field.jpg')], ['', '']);
    assert.equal((await folders('image')).some((item) => item.name === 'Para revisar'), false);
    await assert.rejects(call('DELETE', '/api/admin/media/folders?section=image&name=Para%20revisar'), /no encontrada/);
});

test('blog: el colaborador escribe y publica, pero solo borra sus artículos', async () => {
    startSession('editor');
    const before = (await call('GET', '/api/admin/posts')).posts;
    assert.equal(before.length, 6, 'artículos de ejemplo');
    await rejects(call('POST', '/api/admin/posts', { id: 'nota', title_es: 'Nota nueva', status: 'published', body_es: 'corto' }), 400, /al menos 20/);
    await call('POST', '/api/admin/posts', { id: 'nota', title_es: 'Nota nueva', status: 'published', topic: 'campo', body_es: 'Un párrafo con suficiente texto.\n\n## Subtítulo\n\nOtro párrafo.' });
    const created = await call('GET', '/api/admin/posts/nota');
    assert.equal(created.author_id, 'demo-editor');
    assert.ok(created.published_at);
    await rejects(call('POST', '/api/admin/posts', { id: 'nota', title_es: 'Repetida' }), 409);
    const foreign = before.find((post) => post.author_id === 'demo-admin');
    await rejects(call('DELETE', `/api/admin/posts/${foreign.id}`), 403, /que escribiste/);
    await call('DELETE', '/api/admin/posts/nota');
    startSession('admin');
    await call('DELETE', `/api/admin/posts/${before.find((post) => post.author_id === 'demo-editor').id}`);
    assert.equal((await call('GET', '/api/admin/posts')).posts.length, before.length - 1);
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

test('archivos: en la demostración ya vienen las fotos, el logo, los íconos de la portada y los de las escuelas', async () => {
    startSession('admin');
    const { media } = await call('GET', '/api/admin/media');
    const logos = media.filter((item) => item.section === 'logo').map((item) => item.key);
    for (const key of ['logos/solara-flor.png', 'logos/oportunidad-equipo.png', 'logos/icono-carpa.png']) assert.ok(logos.includes(key), key);
});
