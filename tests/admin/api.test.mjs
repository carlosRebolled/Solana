// Conexión del panel con el servidor (site/admin/models/api.js), con un servidor simulado: errores con su código,
// confirmaciones que pide el servidor, falta de internet y páginas que ya no existen.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// La marca que pone el servidor en la página: sin ella, el panel usaría los datos de demostración.
globalThis.document = { querySelector: () => ({ content: 'production' }) };
const { request, paged } = await import('../../site/admin/models/api.js');

let calls;
let answers;
let asked;
let accept;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
globalThis.fetch = async (path, options) => {
    calls.push({ path, ...options });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
};
globalThis.confirm = (message) => { asked.push(message); return accept; };
beforeEach(() => { calls = []; answers = []; asked = []; accept = true; });

const needs = () => json(409, { error: { code: 'needs_confirmation', message: '3 personas tienen este curso. ¿Cambiarlo?', details: { students: 3 } } });

test('un error trae su estado, su código y sus detalles', async () => {
    answers = [json(400, { error: { code: 'bad_request', message: 'Falta el título.', details: { field: 'title_es' } } })];
    await assert.rejects(request('PUT', '/api/admin/courses/a', {}), (error) => error.status === 400 && error.code === 'bad_request' && error.details.field === 'title_es' && error.message === 'Falta el título.');
    answers = [new Response('<h1>Error</h1>', { status: 502 })];
    await assert.rejects(request('GET', '/api/admin/courses'), (error) => error.status === 502 && /error 502/.test(error.message));
});

test('si el servidor pide confirmar, pregunta con su mensaje y repite la misma llamada', async () => {
    answers = [needs(), json(200, { ok: true })];
    assert.deepEqual(await request('PUT', '/api/admin/courses/a', { status: 'draft' }), { ok: true });
    assert.deepEqual(asked, ['3 personas tienen este curso. ¿Cambiarlo?']);
    assert.equal(calls.length, 2);
    assert.deepEqual([calls[1].method, calls[1].path, calls[1].body], [calls[0].method, calls[0].path, calls[0].body]);
    assert.equal(calls[0].headers['X-Solara-Confirm'], undefined);
    assert.equal(calls[1].headers['X-Solara-Confirm'], '1');
});

test('si la persona dice que no, no se repite y se avisa que no cambió nada', async () => {
    accept = false;
    answers = [needs()];
    await assert.rejects(request('DELETE', '/api/admin/courses/a'), (error) => error.code === 'cancelled' && error.message === 'No se hizo ningún cambio.');
    assert.equal(calls.length, 1);
});

test('otros conflictos no preguntan nada (por ejemplo, alguien más cambió lo mismo)', async () => {
    answers = [json(409, { error: { code: 'stale', message: 'Alguien cambió esto mientras lo editabas.' } })];
    await assert.rejects(request('PUT', '/api/admin/courses/a', {}), (error) => error.code === 'stale');
    assert.deepEqual([asked.length, calls.length], [0, 1]);
});

test('sin internet: mensaje en español, y al guardar no asegura que no se guardó', async () => {
    answers = [new TypeError('Failed to fetch'), new TypeError('Failed to fetch')];
    await assert.rejects(request('GET', '/api/admin/orders'), (error) => error.status === 0 && /No hay conexión con el servidor/.test(error.message));
    await assert.rejects(request('POST', '/api/admin/coupons', {}), (error) => error.status === 0 && /No pudimos confirmar el cambio/.test(error.message));
});

test('una página que ya no existe lleva a la última que hay', async () => {
    const pages = [];
    const load = async (page) => { pages.push(page); return { page, pageSize: 50, total: 60 }; };
    assert.equal((await paged(load, 9)).page, 2);
    assert.deepEqual(pages, [9, 2]);
    assert.equal((await paged(load, 1)).page, 1);
    assert.equal((await paged(async (page) => ({ page, pageSize: 50, total: 0 }), 3)).page, 1);
});
