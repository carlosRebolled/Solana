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
const { demoAccount } = await import('../../site/js/data.js');

const call = (method, path, body, options) => demoRequest(method, path, body, options);
// La misma llamada después de aceptar lo que se pide confirmar.
const confirmed = (method, path, body) => demoRequest(method, path, body, { confirmed: true });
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
    assert.equal(before.length, 7, 'artículos de ejemplo: seis publicados y un borrador');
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
    await confirmed('DELETE', `/api/admin/lessons/${before[0].id}`);
    const after = (await call('GET', '/api/admin/courses/campo')).lessons;
    assert.deepEqual(after.map((lesson) => lesson.position), before.slice(1).map((_, index) => index + 1));
    const paid = (await call('GET', '/api/admin/orders?status=paid')).orders[0];
    await call('POST', `/api/admin/orders/${paid.id}/refund`, { revoke: true });
    const user = await call('GET', `/api/admin/users/${paid.user_id}`);
    assert.equal(user.enrollments.some((row) => row.order_id === paid.id), false);
});

test('cursos: no se publica sin clases, no se vacía uno a la venta y se confirma lo que afecta a personas', async () => {
    startSession('admin');
    const base = { title_es: 'Curso nuevo', topic: 'field-studies' };
    await assert.rejects(call('POST', '/api/admin/courses', { ...base, id: 'nuevo', status: 'published', price: 20 }), (error) => error.status === 400 && error.details.field === 'status' && /al menos una clase/.test(error.message));

    // Borrar la única clase: no se puede ni publicado ni en Early Bird.
    await call('POST', '/api/admin/courses', { ...base, id: 'nuevo' });
    const lesson = await call('POST', '/api/admin/courses/nuevo/lessons', { title_es: 'Única' });
    await call('PUT', '/api/admin/courses/nuevo', { ...base, status: 'presale', price: 30, early_price: 20, launch_date: '2099-03-01' });
    await rejects(confirmed('DELETE', `/api/admin/lessons/${lesson.id}`), 409, /al menos una clase/);
    await call('PUT', '/api/admin/courses/nuevo', { ...base, status: 'published', price: 30 });
    await rejects(confirmed('DELETE', `/api/admin/lessons/${lesson.id}`), 409, /al menos una clase/);

    // Con estudiantes, pasar a borrador pide confirmar; sin aceptar no cambia nada. Archivar no hace falta confirmarlo.
    const { course, enrollments } = await call('GET', '/api/admin/courses/campo');
    assert.ok(enrollments > 0);
    await assert.rejects(call('PUT', '/api/admin/courses/campo', { ...course, status: 'draft' }), (error) => error.status === 409 && error.code === 'needs_confirmation' && error.details.students === enrollments);
    assert.equal((await call('GET', '/api/admin/courses/campo')).course.status, course.status);
    const archived = await call('PUT', '/api/admin/courses/campo', { ...course, status: 'archived' });
    await confirmed('PUT', '/api/admin/courses/campo', { ...course, status: 'draft', updated_at: archived.updated_at });
    assert.equal((await call('GET', '/api/admin/courses/campo')).course.status, 'draft');
});

test('borrar un curso con interesados: solo la administración y después de confirmar', async () => {
    startSession('admin');
    const { leads } = await call('GET', '/api/admin/leads');
    const { courses } = await call('GET', '/api/admin/courses');
    const course = courses.find((item) => !item.enrollment_count && leads.some((lead) => lead.course_id === item.id)) ?? null;
    assert.ok(course, 'los datos de ejemplo traen un curso sin estudiantes y con interesados');
    const waiting = leads.filter((lead) => lead.course_id === course.id).length;
    startSession('editor');
    await rejects(confirmed('DELETE', `/api/admin/courses/${course.id}`), 403, /Solo la administración/);
    startSession('admin');
    await assert.rejects(call('DELETE', `/api/admin/courses/${course.id}`), (error) => error.code === 'needs_confirmation' && error.details.leads === waiting);
    await confirmed('DELETE', `/api/admin/courses/${course.id}`);
    assert.equal((await call('GET', '/api/admin/leads')).leads.length, leads.length - waiting);
});

test('dos personas editando lo mismo: la segunda recibe el aviso y no borra el cambio de la primera', async () => {
    startSession('admin');
    const { course, lessons } = await call('GET', '/api/admin/courses/biodiversidad');
    const [post] = (await call('GET', '/api/admin/posts')).posts;
    const full = await call('GET', `/api/admin/posts/${post.id}`);
    const cases = [[`/api/admin/courses/campo`, { ...course, status: 'archived' }], [`/api/admin/lessons/${lessons[0].id}`, lessons[0]], [`/api/admin/posts/${post.id}`, full]];
    for (const [path, before] of cases) {
        const first = await call('PUT', path, { ...before, title_es: 'Lo cambió Ana' });
        assert.notEqual(first.updated_at, before.updated_at, path);
        await assert.rejects(call('PUT', path, { ...before, title_es: 'Lo cambió Luis' }), (error) => error.status === 409 && error.code === 'stale' && /sigue aquí/.test(error.message), path);
        await call('PUT', path, { ...before, title_es: 'Lo cambió Luis', updated_at: first.updated_at });
    }
    assert.equal((await call('GET', '/api/admin/courses/campo')).course.title_es, 'Lo cambió Luis');
});

test('pedidos de ejemplo: con cursos, con la cuenta hecha y con lo necesario para decidir un reembolso', async () => {
    startSession('admin');
    const { orders } = await call('GET', '/api/admin/orders');
    for (const order of orders) {
        assert.ok(order.items && order.subtotal > 0, order.id);
        assert.equal(order.total, Math.round((order.subtotal - order.discount) * 100) / 100, order.id);
        assert.equal(order.credits_value, order.credits_used / 100, order.id);
    }
    const used = orders.find((order) => order.credits_used);
    const { order, items } = await call('GET', `/api/admin/orders/${used.id}`);
    assert.ok(order.terms_version && order.terms_accepted_at);
    assert.ok(items.every((item) => Number.isInteger(item.lessons) && Number.isInteger(item.done)));

    // Al reembolsar vuelven los créditos que usó y se quitan los que ganó con ese pedido.
    const balance = async () => (await call('GET', `/api/admin/users/${used.user_id}`)).credits;
    const before = await balance();
    const earned = before.history.filter((row) => row.order === used.id && row.amount > 0).reduce((sum, row) => sum + row.amount, 0);
    await call('POST', `/api/admin/orders/${used.id}/refund`, { revoke: true });
    assert.equal((await balance()).balance, before.balance + used.credits_used - earned);
});

test('archivos del sitio: vienen marcados y «Volver a la original» solo vale para ellos', async () => {
    startSession('admin');
    const { media } = await call('GET', '/api/admin/media');
    assert.ok(media.every((item) => item.site === true && item.replaced === false));
    const image = media.find((item) => item.section === 'image');
    assert.deepEqual(await call('POST', '/api/admin/media/restore', { key: image.key }), { key: image.key, url: image.url });
    assert.equal((await call('GET', '/api/admin/audit')).entries[0].action, 'media.restore');
    await rejects(call('POST', '/api/admin/media/restore', { key: 'images/no-existe.jpg' }), 400, /no tiene una versión original/);
    await rejects(call('DELETE', '/api/admin/media?key=x'), 400, /no se borran archivos/);
});

test('borrar una cuenta: dice cuántos mensajes y avisos quedan con su correo', async () => {
    startSession('admin');
    const { id } = await call('POST', '/api/admin/users', { email: 'valeria.solis@ejemplo.test', firstName: 'Valeria', lastName: 'Solís' });
    assert.deepEqual(await call('DELETE', `/api/admin/users/${id}`), { ok: true, remaining: { feedback: 0, leads: 1, mails: 0 } });
});

test('ajustes: las mismas reglas que el servidor para correos, redes y números', async () => {
    startSession('admin');
    const field = (name) => (error) => error.status === 400 && error.details.field === name;
    const save = (key, value) => call('PUT', `/api/admin/settings/${key}`, { value });
    await assert.rejects(save('contactInfo', { email: 'malo' }), field('contactEmail'));
    await assert.rejects(save('contactInfo', { instagram: 'solara' }), field('instagram'));
    await assert.rejects(save('discountContactEmail', 'malo'), field('discountContactEmail'));
    const { settings, paypal } = await call('GET', '/api/admin/settings');
    await assert.rejects(save('rewards', { ...settings.rewards, course: '' }), field('course'));
    assert.deepEqual(paypal.missing, ['client', 'secret', 'webhook']);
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

test('datos guardados con la versión anterior: se conserva lo que la persona cambió y se puede seguir editando', async () => {
    startSession('admin');
    const old = structuredClone(store.load());
    Object.assign(old, { version: 11 });
    delete old.progress;
    for (const row of [...old.courses, ...old.lessons]) delete row.updated_at;
    old.courses[0].title_es = 'Título cambiado por mí';
    localStorage.setItem('solara-demo-admin-data', JSON.stringify(old));
    const fresh = await import('../../site/admin/models/demo/store.js?version-anterior');
    const data = fresh.load();
    assert.equal(data.courses[0].title_es, 'Título cambiado por mí');
    assert.deepEqual([data.version, Array.isArray(data.progress)], [15, true]);
    // Datos de una versión más vieja: vuelven los de ejemplo.
    localStorage.setItem('solara-demo-admin-data', JSON.stringify({ ...old, version: 10 }));
    const older = await import('../../site/admin/models/demo/store.js?version-mas-vieja');
    assert.notEqual(older.load().courses[0].title_es, 'Título cambiado por mí');
    store.reset();
});

test('notificaciones: administración y colaboradores envían; el colaborador no ve nombres ni retira lo ajeno; un doble clic no repite', async () => {
    startSession('admin');
    const [course] = (await call('GET', '/api/admin/notifications')).notifications.map((row) => row.course_id);
    const notice = (extra) => ({ key: 'k1', audience: 'course', course, title_es: 'Aviso', body_es: 'Texto <img src=x>', link: 'course', ...extra });
    startSession('editor');
    await rejects(call('POST', '/api/admin/notifications', notice()), 409, /La van a recibir \d+ personas?\. ¿Enviarla\?/);
    const sent = await confirmed('POST', '/api/admin/notifications', notice());
    assert.equal((await confirmed('POST', '/api/admin/notifications', notice())).id, sent.id);
    assert.equal((await call('GET', `/api/admin/notifications/${sent.id}`)).recipients, undefined);
    await rejects(call('POST', '/api/admin/notifications', notice({ key: 'k2', link: 'https://malo.test' })), 400);
    await rejects(call('POST', '/api/admin/notifications', notice({ key: 'k3', audience: 'user', email: 'luis.vargas@ejemplo.test', kind: 'news' })), 400, /no aceptó recibir novedades/);
    startSession('admin');
    const own = await call('POST', '/api/admin/notifications', notice({ key: 'k4', audience: 'user', email: 'ana.mora@ejemplo.test', link: 'none' }));
    assert.equal((await call('GET', `/api/admin/notifications/${own.id}`)).recipients[0].name, 'Ana Mora Jiménez');
    startSession('editor');
    await rejects(call('GET', `/api/admin/notifications/${own.id}`), 404);
    await rejects(call('DELETE', `/api/admin/notifications/${own.id}`), 404);
    await call('DELETE', `/api/admin/notifications/${sent.id}`);
    assert.equal((await call('GET', '/api/admin/notifications?status=withdrawn')).total, 1);
    store.reset();
});

test('notificación para la cuenta del campus de demostración: se envía aunque no esté entre las personas de ejemplo', async () => {
    startSession('editor');
    const people = store.load().users.length;
    const { id } = await call('POST', '/api/admin/notifications', { key: 'c1', audience: 'user', email: demoAccount.email.toUpperCase(), kind: 'news', title_es: 'Hola', body_es: 'Ya está tu material.', link: 'none' });
    const { notification } = await call('GET', `/api/admin/notifications/${id}`);
    assert.deepEqual([notification.person_email, notification.people, notification.user_id], [demoAccount.email, 1, null]);
    // A quien administra tampoco se le ofrece una ficha que no existe.
    startSession('admin');
    const seen = await call('GET', `/api/admin/notifications/${id}`);
    assert.deepEqual([seen.notification.person, seen.notification.user_id, seen.recipients[0].name], ['Estudiante de demostración', null, 'Estudiante de demostración']);
    assert.equal(store.load().users.length, people);
    store.reset();
});

test('responder un mensaje con una notificación: no va a otra persona ni a una cuenta desactivada; si se retira, vuelve a «sin responder»', async () => {
    startSession('editor');
    const item = store.load().feedback.find((entry) => entry.id === 'demo-f2');
    const ana = store.load().users.find((user) => user.id === 'demo-u1');
    const answer = (key) => call('POST', '/api/admin/notifications', { key, feedback: 'demo-f2', title_es: 'Sobre tu mensaje', body_es: 'Pronto te contamos.', link: 'none' });
    const unanswered = async () => (await call('GET', '/api/admin/feedback?answered=no')).feedback.some((row) => row.id === 'demo-f2');
    item.email = 'prima@ejemplo.test';
    await rejects(answer('r1'), 409, /otro correo/);
    Object.assign(item, { email: 'Ana.Mora@ejemplo.test' });
    ana.status = 'disabled';
    await rejects(answer('r2'), 409, /desactivada/);
    ana.status = 'active';
    const { id } = await answer('r3');
    assert.equal(await unanswered(), false);
    await call('DELETE', `/api/admin/notifications/${id}`);
    assert.equal(await unanswered(), true);
    store.reset();
});

test('demostración: el video sigue a su clase, lo nuevo no enlaza al sitio y el registro se filtra', async () => {
    startSession('admin');
    store.reset();
    await call('DELETE', '/api/admin/lessons/biodiversidad-1');
    const { course, lessons } = await call('GET', '/api/admin/courses/biodiversidad');
    assert.deepEqual([course.on_site, lessons[0].position, lessons[0].video_url], [true, 1, './media/biodiversidad-2.mp4']);
    await call('POST', '/api/admin/coupons', { code: 'filtro', kind: 'amount', value: 3 });
    const audit = async (search) => (await call('GET', `/api/admin/audit?${search}`)).entries.map((entry) => entry.action);
    assert.deepEqual(await audit('area=coupon'), ['coupon.create']);
    assert.deepEqual(await audit('q=filtro&area=course'), []);
    store.reset();
});

test('las respuestas son copias: cambiar lo que devuelve no modifica los datos guardados', async () => {
    startSession('admin');
    const { courses } = await call('GET', '/api/admin/courses');
    courses[0].title_es = 'cambiado a mano';
    assert.notEqual((await call('GET', '/api/admin/courses')).courses[0].title_es, 'cambiado a mano');
});

test('con los datos del sitio bloqueados se entra igual, hasta recargar', async () => {
    const real = globalThis.localStorage;
    const blocked = () => { throw new Error('bloqueado'); };
    globalThis.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    try {
        startSession('editor');
        assert.equal((await call('GET', '/api/admin/me')).user.role, 'editor');
        store.endSession();
        await rejects(call('GET', '/api/admin/me'), 401);
    } finally { globalThis.localStorage = real; }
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
