// Borradores que se guardan solos en el navegador (site/admin/core/drafts.js): qué se guarda, por cuánto y qué se vuelve a poner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './es.mjs';

const { DRAFT_DAYS, clearDrafts, draftBox, mergeDraft } = await import('../../site/admin/core/drafts.js');
const { forgetAdminDrafts } = await import('../../site/js/admin-drafts.js');
const { addressOf } = await import('../../site/admin/core/address.js');

function storage() {
    const data = new Map();
    return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key), key: (index) => [...data.keys()][index], get length() { return data.size; } };
}
const at = '2026-12-01T12:00:00.000Z';
const now = () => Date.parse(at);
const draft = (title, when = at) => ({ at: when, start: { title: '' }, values: { title } });

test('borradores: uno por cuenta y formulario; se guardan los tres últimos', () => {
    const store = storage();
    const mine = draftBox(store, 'ana', 'post:new', now);
    assert.deepEqual(mine.read(), []);
    assert.equal(mine.write([draft('d'), draft('c'), draft('b'), draft('a')]), true);
    assert.deepEqual(mine.read().map((item) => item.values.title), ['d', 'c', 'b']);
    assert.deepEqual(draftBox(store, 'luis', 'post:new', now).read(), [], 'otra cuenta no lo ve');
    assert.deepEqual(draftBox(store, 'ana', 'post:otro', now).read(), []);
    mine.write([]);
    assert.equal(store.length, 0);
});

test('borradores: a los 14 días dejan de ofrecerse, y un dato dañado no rompe el formulario', () => {
    const store = storage();
    const box = draftBox(store, 'ana', 'post:new', now);
    box.write([draft('viejo', new Date(now() - DRAFT_DAYS * 864e5).toISOString())]);
    assert.deepEqual(box.read(), []);
    store.setItem('solara-admin-draft:ana:post:new', '{no es');
    assert.deepEqual(box.read(), []);
});

test('borradores: sin espacio en el navegador no se dice que quedó guardado', () => {
    const full = { ...storage(), setItem() { throw new Error('QuotaExceededError'); } };
    assert.equal(draftBox(full, 'ana', 'post:new', now).write([draft('a')]), false);
});

test('borradores: al cerrar la sesión se borran los de esa cuenta; al entrar, solo los vencidos', () => {
    const store = storage();
    const old = new Date(now() - 20 * 864e5).toISOString();
    draftBox(store, 'ana', 'post:new', now).write([draft('a')]);
    draftBox(store, 'ana', 'course:campo', now).write([draft('b')]);
    draftBox(store, 'luis', 'post:new', now).write([draft('c')]);
    draftBox(store, 'luis', 'lesson:new:campo', now).write([draft('d', old)]);
    store.setItem('otra-cosa', '1');
    clearDrafts(store, 'luis', { expired: true, now });
    assert.equal(store.length, 4, 'solo se fue la vencida');
    clearDrafts(store, 'ana', { now });
    assert.deepEqual([draftBox(store, 'ana', 'post:new', now).read().length, draftBox(store, 'luis', 'post:new', now).read().length, store.getItem('otra-cosa')], [0, 1, '1']);
});

test('borradores: solo se vuelve a poner lo que se escribió, y se avisa de lo que otra persona cambió', () => {
    const start = { title: 'Uno', body: 'Texto', status: 'draft' };
    const values = { title: 'Uno mejor', body: 'Texto', status: 'draft' };
    assert.deepEqual(mergeDraft({ start, values }, start), { apply: { title: 'Uno mejor' }, clash: [] });
    assert.deepEqual(mergeDraft({ start, values }, { ...start, body: 'Texto de Luis' }), { apply: { title: 'Uno mejor' }, clash: [] }, 'lo de Luis se queda');
    assert.deepEqual(mergeDraft({ start, values }, { ...start, title: 'Título de Luis' }), { apply: { title: 'Uno mejor' }, clash: ['title'] });
    assert.deepEqual(mergeDraft({ start, values }, { ...start, title: 'Uno mejor' }), { apply: {}, clash: [] }, 'ya estaba guardado');
});

test('borradores: algo nuevo vuelve completo, también lo que ya venía puesto al abrirlo', () => {
    const start = { title: '', audience: 'course', course: 'campo', segment: 'stalled' };
    const values = { ...start, title: 'Sigue' };
    assert.deepEqual(mergeDraft({ start, values }, { title: '', audience: 'all', course: '', segment: '' }, true), { apply: values, clash: [] }, 'no se convierte en un aviso para todos');
    assert.deepEqual(mergeDraft({ start, values }, values, true), { apply: {}, clash: [] });
});

test('borradores: cerrar la sesión desde el campus también los borra, solo los de esa cuenta', () => {
    const store = storage();
    draftBox(store, 'ana', 'post:new', now).write([draft('a')]);
    draftBox(store, 'ana', 'notice:new', now).write([draft('b')]);
    draftBox(store, 'luis', 'post:new', now).write([draft('c')]);
    forgetAdminDrafts(store, 'ana');
    assert.equal(store.length, 1);
    assert.equal(draftBox(store, 'luis', 'post:new', now).read().length, 1);
});

test('dirección: sale del título como la arma el servidor', () => {
    assert.equal(addressOf('Cómo leer un río'), 'como-leer-un-rio');
    assert.equal(addressOf('  How to read a tide pool? '), 'how-to-read-a-tide-pool');
    assert.ok(addressOf('palabra '.repeat(20)).length <= 60);
    assert.equal(addressOf('¿?'), '');
});
