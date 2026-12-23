// Convenios de becas y certificados en el panel: vistas (con todo el texto escapado) y el servidor de
// demostración, que valida lo mismo que la API real.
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

const { agreementsPage, agreementForm, agreementDetail } = await import('../../site/admin/views/agreements.js');
const { endOfDay, expiryNote } = await import('../../site/admin/core/format.js');
const { certificatesSection } = await import('../../site/admin/views/users.js');
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const evil = '<img src=x onerror=alert(1)>';
const call = (method, path, body) => demoRequest(method, path, body);
const courses = [{ id: 'campo', title_es: 'Trabajo de campo', status: 'published' }, { id: 'aves', title_es: `Aves ${evil}`, status: 'published' }];
const agreement = (extra = {}) => ({ id: 'a1', institution: `Colegio ${evil}`, contact: evil, code: 'BECA-X', courses: ['aves'], seats: 3, used: 1, active: true, expires_at: null, notes: null, ...extra });

beforeEach(() => {
    store.reset();
    store.endSession();
});

test('lista de convenios: código, cursos, becas usadas y estado, sin HTML ajeno', () => {
    const html = agreementsPage({ agreements: [agreement(), agreement({ id: 'a2', courses: [], used: 3 }), agreement({ id: 'a3', active: false }), agreement({ id: 'a4', expires_at: '2020-01-01T00:00:00Z' })], courses });
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /BECA-X/);
    assert.match(html, /1 \/ 3/);
    assert.match(html, /Cualquier curso a la venta/);
    for (const label of ['Sin cupos', 'Inactivo', 'Vencido']) assert.match(html, new RegExp(label));
    assert.match(agreementsPage({ agreements: [], courses }), /Todavía no hay convenios/);
});

test('editar un convenio conserva sus cursos aunque estén archivados, en borrador o borrados', () => {
    const list = [...courses, { id: 'viejo', title_es: 'Curso viejo', status: 'archived' }, { id: 'otro', title_es: 'Otro archivado', status: 'archived' }];
    const form = agreementForm(agreement({ courses: ['viejo', 'ya-no-existe'] }), list);
    assert.match(form, /value="viejo" checked><span>Curso viejo <small class="adm-muted">\(Archivado\)/);
    assert.match(form, /value="ya-no-existe" checked><span>ya-no-existe <small class="adm-muted">\(Curso borrado\)/);
    assert.doesNotMatch(form, /value="otro"/, 'los demás archivados no se ofrecen');
    assert.doesNotMatch(agreementForm(null, list), /value="viejo"/);
});

test('vencimiento: vale hasta el final del día elegido en Costa Rica y se muestra ese mismo día', () => {
    const expires_at = new Date(endOfDay('2026-12-31')).toISOString();
    assert.equal(expires_at, '2027-01-01T05:59:59.000Z');
    assert.match(agreementForm(agreement({ expires_at }), courses), /name="expires_at" type="date" value="2026-12-31"/);
    assert.match(agreementsPage({ agreements: [agreement({ expires_at })], courses }), /31 dic 2026/);
    assert.equal(endOfDay(''), '');
    assert.match(expiryNote('2020-01-01'), /ya pasó/);
    assert.equal(expiryNote('2099-01-01') + expiryNote(''), '');
});

test('formulario y detalle del convenio', () => {
    const form = agreementForm(agreement(), courses);
    assert.doesNotMatch(form, /<img/);
    assert.match(form, /value="aves" checked/);
    assert.doesNotMatch(form, /value="campo" checked/);
    assert.doesNotMatch(form, /name="code"/, 'el código no cambia al editar');
    assert.match(agreementForm(null, courses), /name="code"/);
    const detail = agreementDetail({ agreement: agreement(), redemptions: [{ user_id: 'u1', full_name: evil, email: 'a@b.c', course_title: 'Aves', redeemed_at: '2026-12-19T10:00:00Z' }] });
    assert.doesNotMatch(detail, /<img/);
    assert.match(detail, /1 de 3 becas usadas/);
});

test('certificados en la ficha: folio, verificar y anular o volver a validar', () => {
    const html = certificatesSection([
        { folio: 'SFS-AAAA-BBBB', titleEs: evil, issuedAt: '2026-12-19T10:00:00Z', revoked: false },
        { folio: 'SFS-CCCC-DDDD', titleEs: 'Aves', issuedAt: '2026-12-19T10:00:00Z', revoked: true, revokedAt: '2026-12-20T10:00:00Z' }
    ], [{ institution: 'Colegio', code: 'BECA-X', course_id: 'aves', redeemed_at: '2026-12-19T10:00:00Z' }]);
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /certificado\.html\?folio=SFS-AAAA-BBBB/);
    assert.match(html, /data-cancel/);
    assert.match(html, /data-restore/);
    assert.match(html, /Becas de convenios/);
    assert.match(certificatesSection([], []), /Se emiten solos/);
});

test('demostración: crear, validar, editar y borrar (o desactivar si ya tiene becas usadas)', async () => {
    startSession('admin');
    await assert.rejects(call('POST', '/api/admin/agreements', { institution: 'Colegio', seats: 0 }), (error) => error.status === 400);
    await assert.rejects(call('POST', '/api/admin/agreements', { institution: 'Colegio', seats: 2, courses: ['no-existe'] }), (error) => error.status === 400);
    await assert.rejects(call('POST', '/api/admin/agreements', { institution: 'Colegio', seats: 2, code: 'ab' }), (error) => error.status === 400);
    const created = await call('POST', '/api/admin/agreements', { institution: 'Colegio Nuevo', seats: 2 });
    assert.match(created.code, /^BECA-[A-Z0-9]{6}$/);
    await assert.rejects(call('POST', '/api/admin/agreements', { institution: 'Otro', seats: 2, code: created.code }), (error) => error.status === 409);
    await call('PUT', `/api/admin/agreements/${created.id}`, { institution: 'Colegio Editado', seats: 5 });
    const { agreements } = await call('GET', '/api/admin/agreements');
    assert.equal(agreements.find((item) => item.id === created.id).institution, 'Colegio Editado');
    assert.deepEqual(await call('DELETE', `/api/admin/agreements/${created.id}`), { ok: true });
    // El de ejemplo ya tiene una beca usada: solo se desactiva.
    assert.deepEqual(await call('DELETE', '/api/admin/agreements/demo-a1'), { ok: true, disabled: true });
    const { agreement: sample, redemptions } = await call('GET', '/api/admin/agreements/demo-a1');
    assert.deepEqual([sample.active, sample.used, redemptions.length], [false, 1, 1]);
    const user = await call('GET', '/api/admin/users/demo-u3');
    assert.equal(user.scholarships[0].code, 'BECA-DEMO24');
});

test('demostración: el colaborador no ve los convenios', async () => {
    startSession('editor');
    await assert.rejects(call('GET', '/api/admin/agreements'), (error) => error.status === 403);
});
