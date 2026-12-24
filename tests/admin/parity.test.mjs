// La demostración debe parecerse al servidor: mismas direcciones y mismas columnas en los CSV.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EXPORTS } from '../../server/src/models/Report.js';
import { useLanguage } from '../../site/admin/core/language.js';
import worker from '../../server/src/index.js';
import { createSession } from '../../server/src/lib/auth.js';
import { createEnv, seed } from '../../server/tests/support/fakes.mjs';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { demoCsv, demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const { endSession } = await import('../../site/admin/models/demo/store.js');

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('cada dirección del panel en el servidor existe en la demostración', () => {
    const shape = (method, path) => `${method.toUpperCase()} ${path.replace(/:[a-zA-Z]+/g, ':x')}`;
    const server = [...read('server/src/routes.js').matchAll(/\.(get|post|put|delete)\('(\/api\/admin\/[^']+)'/g)].map((found) => shape(found[1], found[2]));
    // Las rutas de la demostración están en server.js y en los archivos que él carga (chat.js…).
    const files = readdirSync(new URL('../../site/admin/models/demo/', import.meta.url)).map((file) => read(`site/admin/models/demo/${file}`)).join('\n');
    const demo = new Set([...files.matchAll(/route\('([A-Z]+)', '([^']+)'/g)].map((found) => shape(found[1], found[2])));
    assert.ok(server.length > 60);
    // Los CSV se arman aparte (demoCsv) y sin servidor nunca empieza una subida de video por partes.
    const apart = ['GET /api/admin/export/:x', 'PUT /api/admin/uploads/video/part', 'POST /api/admin/uploads/video/complete'];
    assert.deepEqual(server.filter((route) => !demo.has(route) && !apart.includes(route)), []);
});

test('los CSV de la demostración traen las mismas columnas, en el mismo orden y en los dos idiomas', (t) => {
    t.after(() => useLanguage('es'));
    for (const language of ['es', 'en']) {
        useLanguage(language);
        startSession('admin');
        for (const kind of Object.keys(EXPORTS)) {
            const csv = decodeURIComponent(demoCsv(kind).split(',').slice(1).join(','));
            assert.deepEqual(csv.replace(/^\uFEFF/, '').split('\r\n')[0].split(','), EXPORTS[kind][language].columns, `${kind} (${language})`);
        }
    }
});

test('cada dirección pide en la demostración el mismo permiso que en el servidor', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'edi', role: 'editor' }] });
    const cookie = (await createSession(env, new Request('http://localhost/'), 'edi')).split(';')[0];
    const server = async (method, path, signedIn) => (await worker.fetch(new Request(`http://localhost${path}`, {
        method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', ...(signedIn ? { Cookie: cookie } : {}) }, ...(method === 'GET' ? {} : { body: '{}' })
    }), env, { waitUntil() {} })).status;
    const demo = async (method, path) => { try { await demoRequest(method, path, {}); return 200; } catch (error) { return error.status; } };
    const denied = (status) => ([401, 403].includes(status) ? status : 'pasa');
    const routes = [...read('server/src/routes.js').matchAll(/\.(get|post|put|delete)\('(\/api\/admin\/[^']+)'/g)].map((found) => [found[1].toUpperCase(), found[2].replace(':kind', 'users').replace(':language', 'es').replace(/:[a-zA-Z]+/g, 'no-existe')]);
    const different = [];
    for (const [method, path] of routes) {
        if (/uploads\/video\/(part|complete)$/.test(path)) continue; // sin servidor nunca empieza una subida por partes
        for (const signedIn of [false, true]) {
            if (signedIn) startSession('editor'); else endSession();
            const [real, sample] = [denied(await server(method, path, signedIn)), denied(await demo(method, path))];
            if (real !== sample) different.push(`${method} ${path} ${signedIn ? 'colaborador' : 'sin sesión'}: ${real} en el servidor, ${sample} en la demostración`);
        }
    }
    assert.deepEqual(different, []);
});
