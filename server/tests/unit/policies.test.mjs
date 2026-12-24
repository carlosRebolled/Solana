// Permisos (policies/): roles, acceso a clases y pedidos ajenos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { abilities, permissionsOf } from '../../src/policies/StaffPolicy.js';
import { ensureCanUpdate, ensureCanDelete } from '../../src/policies/UserPolicy.js';
import { lessonAccess } from '../../src/policies/LessonPolicy.js';
import { findOwnOrder } from '../../src/policies/OrderPolicy.js';

test('roles: el editor gestiona catálogo y mensajes, solo el admin ve ventas, personas y ajustes', () => {
    assert.deepEqual(permissionsOf({ role: 'admin' }), { catalog: true, pricing: true, blog: true, feedback: true, chat: true, sales: true, leads: true, users: true, mail: true, notify: true, coursework: true, team: true, calls: true, settings: true, audit: true });
    assert.deepEqual(permissionsOf({ role: 'editor' }), { catalog: true, pricing: false, blog: true, feedback: true, chat: true, sales: false, leads: false, users: false, mail: false, notify: true, coursework: true, team: true, calls: true, settings: false, audit: false });
    for (const ability of Object.values(abilities)) {
        assert.equal(ability({ role: 'student' }), false);
        assert.equal(ability(null), false);
    }
});

test('el administrador no puede quitarse el rol, desactivarse ni borrarse', () => {
    const admin = { id: 'a1', role: 'admin' };
    assert.throws(() => ensureCanUpdate(admin, 'a1', { role: 'editor', status: 'active' }), { status: 403 });
    assert.throws(() => ensureCanUpdate(admin, 'a1', { role: 'admin', status: 'disabled' }), { status: 403 });
    assert.doesNotThrow(() => ensureCanUpdate(admin, 'a1', { role: 'admin', status: 'active' }));
    assert.doesNotThrow(() => ensureCanUpdate(admin, 'otra', { role: 'student', status: 'disabled' }));
    assert.throws(() => ensureCanDelete(admin, 'a1'), { status: 403 });
});

async function catalogEnv() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo' }, { id: 'borrador', topic: 'campo', status: 'draft' }],
        lessons: [
            { id: 'l1', course: 'campo', position: 1 }, { id: 'l2', course: 'campo', position: 2 },
            { id: 'l3', course: 'campo', position: 3, is_preview: 1 }, { id: 'b1', course: 'borrador', position: 1 }
        ],
        users: [{ id: 'ana' }, { id: 'luis' }]
    });
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'purchase')").run();
    return env;
}

test('clases: sin pago todo queda bloqueado, salvo la clase marcada como vista previa', async () => {
    const env = await catalogEnv();
    assert.equal((await lessonAccess(env, null, 'campo', 1)).reason, 'login', 'por defecto no hay clases gratis');
    assert.equal((await lessonAccess(env, { id: 'luis', role: 'student' }, 'campo', 1)).reason, 'payment');
    assert.equal((await lessonAccess(env, null, 'campo', 3)).preview, true, 'clase marcada como vista previa');
    assert.equal((await lessonAccess(env, null, 'campo', 2)).reason, 'login');
    assert.equal((await lessonAccess(env, { id: 'luis', role: 'student' }, 'campo', 2)).reason, 'payment');
    assert.equal((await lessonAccess(env, { id: 'ana', role: 'student' }, 'campo', 2)).allowed, true);
    assert.equal((await lessonAccess(env, null, 'campo', 9)).reason, 'not_found');
});

test('clases: un curso sin publicar solo lo ve el personal', async () => {
    const env = await catalogEnv();
    assert.equal((await lessonAccess(env, { id: 'ana', role: 'student' }, 'borrador', 1)).reason, 'not_published');
    assert.equal((await lessonAccess(env, { id: 'e', role: 'editor' }, 'borrador', 1)).allowed, true);
});

test('clases: el número de vistas previas sale de los ajustes', async () => {
    const env = await catalogEnv();
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('access', '{\"freePreviewLessons\":1}')").run();
    assert.equal((await lessonAccess(env, null, 'campo', 1)).preview, true);
    assert.equal((await lessonAccess(env, null, 'campo', 2)).reason, 'login');
});

test('clases: quien compró un curso archivado lo sigue viendo; los demás no', async () => {
    const env = await catalogEnv();
    await env.DB.prepare("UPDATE courses SET status = 'archived' WHERE id = 'campo'").run();
    assert.equal((await lessonAccess(env, { id: 'ana', role: 'student' }, 'campo', 2)).allowed, true);
    assert.equal((await lessonAccess(env, { id: 'luis', role: 'student' }, 'campo', 2)).reason, 'not_published');
    assert.equal((await lessonAccess(env, null, 'campo', 3)).reason, 'not_published', 'archivado: sin vista previa');
});

test('pedidos: uno ajeno responde igual que uno que no existe', async () => {
    const env = await catalogEnv();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider) VALUES ('SOL-1', 'ana', 3900, 3900, 'demo')").run();
    assert.equal((await findOwnOrder(env, { id: 'ana' }, 'SOL-1')).id, 'SOL-1');
    await assert.rejects(findOwnOrder(env, { id: 'luis' }, 'SOL-1'), { status: 404, message: 'Pedido no encontrado.' });
    await assert.rejects(findOwnOrder(env, { id: 'luis' }, 'SOL-9'), { status: 404, message: 'Pedido no encontrado.' });
});

test('blog: el colaborador solo borra sus artículos; el administrador, cualquiera', async () => {
    const { ensureCanDeletePost } = await import('../../src/policies/PostPolicy.js');
    assert.doesNotThrow(() => ensureCanDeletePost({ id: 'ed', role: 'editor' }, { author_id: 'ed' }));
    assert.throws(() => ensureCanDeletePost({ id: 'ed', role: 'editor' }, { author_id: 'otra' }), { status: 403 });
    assert.doesNotThrow(() => ensureCanDeletePost({ id: 'ad', role: 'admin' }, { author_id: 'otra' }));
});

test('videos: sin pago se rechazan; el pagado no se queda en la caché del navegador', async () => {
    const { serveMedia } = await import('../../src/controllers/MediaController.js');
    const { createSession } = await import('../../src/lib/auth.js');
    const env = createEnv({ ASSETS: { fetch: async () => new Response('video', { headers: { 'Content-Type': 'video/mp4' } }) } });
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, video_key: 'static:campo-1.mp4' }, { id: 'l2', course: 'campo', position: 2, video_key: 'static:campo-2.mp4', is_preview: 1 }],
        users: [{ id: 'ana' }]
    });
    const get = (path, cookie) => serveMedia(new Request(`http://localhost${path}`, { headers: cookie ? { Cookie: cookie } : {} }), env, new URL(`http://localhost${path}`));
    assert.equal((await get('/media/campo-1.mp4')).status, 401);
    assert.equal((await get('/media/%E0%A4%A.mp4')).status, 404, 'una dirección mal escrita no rompe el servidor');
    assert.equal((await get('/media/campo-2.mp4')).headers.get('Cache-Control'), 'public, max-age=3600', 'la vista previa gratis sí se guarda');
    const cookie = (await createSession(env, new Request('http://localhost/'), 'ana')).split(';')[0];
    assert.equal((await get('/media/campo-1.mp4', cookie)).status, 403, 'con sesión pero sin pagar');
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'purchase')").run();
    const paid = await get('/media/campo-1.mp4', cookie);
    assert.equal(paid.status, 200);
    assert.equal(paid.headers.get('Cache-Control'), 'private, no-cache');
});

test('video de presentación: es público, pero un nombre de clase sigue pidiendo pago', async () => {
    const { serveMedia } = await import('../../src/controllers/MediaController.js');
    const env = createEnv({ ASSETS: { fetch: async () => new Response('video', { headers: { 'Content-Type': 'video/mp4' } }) } });
    await seed(env, { schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }], lessons: [{ id: 'l1', course: 'campo', position: 1, video_key: 'static:campo-1.mp4' }] });
    const get = (path) => serveMedia(new Request(`http://localhost${path}`), env, new URL(`http://localhost${path}`));
    const intro = await get('/media/presentacion-solara.mp4');
    assert.equal(intro.status, 200, 'sin iniciar sesión');
    assert.equal(intro.headers.get('Cache-Control'), 'public, max-age=3600');
    assert.equal((await get('/media/campo-1.mp4')).status, 401, 'la clase sigue bloqueada');
    assert.equal((await get('/media/videos%2Fcampo%2Fl1.mp4')).status, 404, 'no se puede pedir un video subido desde el panel por su ruta en R2');
});
