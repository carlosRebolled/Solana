// El negocio con organizaciones en el panel: tablero, seguimiento, pagos y propuesta (vistas y demostración).
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { boardView, followView, marginRows, priceOf, proposalForm } = await import('../../site/admin/views/organization-board.js');
const { organizationForm, organizationsPage } = await import('../../site/admin/views/organizations.js');
const { organizationAdvice } = await import('../../site/admin/views/advice.js');
const { planPaper, proposalPaper, receiptPaper } = await import('../../site/js/organization-papers.js');
const { boardOf } = await import('../../site/js/team-rules.js');
const { demoRequest: call, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const evil = '<img src=x onerror=alert(1)>';
const PATH = '/api/admin/organizations';
const status = (code) => (error) => error.status === code;
const usage = (extra) => ({ id: 'a', name: 'A', plan: 'essential', seats: 10, active: 1, ends_at: null, created_at: '2026-01-01T00:00:00Z', monthly_cents: 4900, people: 4, invited: 0, assigned: 4, started: 4, finished: 2, first_assigned: '2026-01-02T00:00:00Z', minutes: 30, ...extra });
beforeEach(() => { store.reset(); store.endSession(); });

test('tablero: solo suma lo acordado, aparte lo que no tiene monto y lo cerrado', () => {
    const board = boardOf([usage(), usage({ id: 'b', plan: 'professional', monthly_cents: null, minutes: 0 }), usage({ id: 'c', plan: 'pilot', monthly_cents: null }), usage({ id: 'd', active: 0 })],
        [{ organization_id: 'a', kind: 'started', plan: 'pilot' }, { organization_id: 'a', kind: 'converted', plan: 'essential' }, { organization_id: 'c', kind: 'started', plan: 'pilot' }, { organization_id: 'a', kind: 'renewed', plan: 'essential' }]);
    assert.deepEqual([board.totals.active, board.totals.paying, board.totals.pilots, board.totals.unpriced], [3, 2, 1, 1]);
    assert.deepEqual([board.totals.mrr, board.totals.arr, board.totals.average], [4900, 58800, 4900]);
    assert.deepEqual([board.totals.conversion, board.totals.renewal], [50, 50]);
    const html = boardView(board, 20);
    assert.match(html, /1 plan sin su pago acordado/);
    assert.deepEqual(marginRows(board.plans, 20).map((row) => row.left), [3900, 0]);
});
test('tablero vacío: sin porcentajes inventados', () => {
    const html = boardView(boardOf([], []));
    assert.match(html, /Todavía no hay organizaciones/);
    assert.doesNotMatch(html, /NaN|undefined|null/);
});
test('nada de lo escrito por otras personas entra como HTML', () => {
    const follow = { steps: {}, surveys: [{ moment: 'end', hours: 3, reports: 4, satisfaction: 5, renew: 'yes', comment: evil }], payments: [{ id: 'SOL-1', cents: 14700, method: 'transfer', reference: evil, paidOn: '2027-01-01', from: '2027-01-01', to: '2027-03-31', voided: false }] };
    const html = followView({ name: evil }, follow) + boardView(boardOf([usage({ name: evil })], [])) + proposalForm({ name: evil, plan: 'pilot', seats: 5 }, []) + organizationsPage({ organizations: [{ id: 'o1', name: evil, plan: 'pilot', seats: 5, used: 1, directors: 1, active: true, quiet: true }] })
        + organizationAdvice({ name: 'x' }, { cases: [{ id: 'c1', title: 'Consulta', category: 'courses', state: 'question', waiting: true, dueOn: '2027-01-04', at: '2027-01-01T00:00:00Z', messages: [{ solara: false, name: 'Ana', body: '', at: '2027-01-01T00:00:00Z', minutes: 0, file: { id: 'm1', name: evil, size: 2048 } }] }], minutes: 10, limit: 60, projects: { used: 0, limit: 1 } });
    assert.doesNotMatch(html, /<img/);
    for (const text of ['Poco uso', 'Los cursos', '/api/case-files/m1', '\\$147 USD', 'Sí quiere seguir']) assert.match(html, new RegExp(text));
});
test('el formulario deja apagado el cupo de cursos y guarda el pago al mes', async () => {
    assert.match(organizationForm(), /name="course_quota"[^>]*value=""|value=""[^>]*name="course_quota"/);
    startSession('admin');
    const { id } = await call('POST', PATH, { name: 'Cedro', plan: 'essential', seats: 10, course_quota: 2, monthly_cents: 4900 });
    const { organization } = await call('GET', `${PATH}/${id}`);
    assert.deepEqual([organization.course_quota, organization.monthly_cents], [2, 4900]);
    assert.equal((await call('GET', `${PATH}/business`)).totals.mrr, 4900);
});
test('demostración: pasos del piloto y pagos, con las reglas de la API', async () => {
    startSession('admin');
    const [{ id }] = (await call('GET', PATH)).organizations;
    await call('PUT', `${PATH}/${id}/pilot`, { step: 'middle', done: true });
    assert.ok((await call('GET', `${PATH}/${id}/pilot`)).pilot.steps.middle);
    await assert.rejects(call('PUT', `${PATH}/${id}/pilot`, { step: 'otro', done: true }), status(400));
    const pay = { amount_cents: 14700, method: 'paypal', reference: '', paid_on: '2027-01-02', period_from: '2027-01-02', period_to: '2027-04-01' };
    const { id: receipt } = await call('POST', `${PATH}/${id}/payments`, pay);
    await assert.rejects(call('POST', `${PATH}/${id}/payments`, { ...pay, period_to: '2026-01-01' }), status(400));
    await call('DELETE', `${PATH}/${id}/payments/${receipt}`);
    await assert.rejects(call('DELETE', `${PATH}/${id}/payments/${receipt}`), status(404));
    assert.equal((await call('GET', `${PATH}/${id}/pilot`)).pilot.payments.find((row) => row.id === receipt).voided, true);
    startSession('editor');
    await assert.rejects(call('GET', `${PATH}/business`), status(403));
});
test('hojas en PDF: precios publicados, recibo anulado y propuesta sin promesas de acreditación', () => {
    assert.deepEqual([priceOf('essential'), priceOf('professional', 'year'), priceOf('pilot')], [147, 909, '']);
    assert.match(JSON.stringify(planPaper('institutional', 'year')), /\$1,519 USD/);
    assert.equal(receiptPaper('Cedro', { id: 'SOL-1', plan: 'essential', seats: 10, cents: 14700, method: 'other', reference: '', paidOn: '2027-01-01', from: '2027-01-01', to: '2027-03-31', voided: true }).stamp, 'ANULADO');
    assert.match(JSON.stringify(proposalPaper({ camp: 'Cedro', contact: '', plan: 'essential', seats: 10, cents: 14700, every: 'quarter', starts: '', courses: ['Campo'], note: '' })), /no son una acreditación oficial/);
});
