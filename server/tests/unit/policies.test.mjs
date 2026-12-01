// Permisos (policies/): roles, acceso a clases y pedidos ajenos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { abilities, permissionsOf } from '../../src/policies/StaffPolicy.js';
import { ensureCanUpdate, ensureCanDelete } from '../../src/policies/UserPolicy.js';
import { lessonAccess } from '../../src/policies/LessonPolicy.js';
import { findOwnOrder } from '../../src/policies/OrderPolicy.js';

test('roles: el editor gestiona catálogo y mensajes, solo el admin ve ventas, personas y ajustes', () => {
    assert.deepEqual(permissionsOf({ role: 'admin' }), { catalog: true, feedback: true, sales: true, users: true, settings: true, audit: true });
    assert.deepEqual(permissionsOf({ role: 'editor' }), { catalog: true, feedback: true, sales: false, users: false, settings: false, audit: false });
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

test('clases: vista previa libre, el resto exige sesión y compra', async () => {
    const env = await catalogEnv();
    assert.equal((await lessonAccess(env, null, 'campo', 1)).preview, true);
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
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('access', '{\"freePreviewLessons\":0}')").run();
    assert.equal((await lessonAccess(env, null, 'campo', 1)).reason, 'login');
});

test('pedidos: uno ajeno responde igual que uno que no existe', async () => {
    const env = await catalogEnv();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider) VALUES ('SOL-1', 'ana', 3900, 3900, 'demo')").run();
    assert.equal((await findOwnOrder(env, { id: 'ana' }, 'SOL-1')).id, 'SOL-1');
    await assert.rejects(findOwnOrder(env, { id: 'luis' }, 'SOL-1'), { status: 404, message: 'Pedido no encontrado.' });
    await assert.rejects(findOwnOrder(env, { id: 'luis' }, 'SOL-9'), { status: 404, message: 'Pedido no encontrado.' });
});
