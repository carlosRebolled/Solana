// Boletín en el panel: suscriptores, mensajes, aviso automático y las mismas reglas en la demostración.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const { issueForm, newsletterPage } = await import('../../site/admin/views/newsletter.js');

const ana = { id: 's1', name: 'Ana <b>', email: 'ana@ejemplo.test', country: 'CR', profession: '', interest: 'biodiversidad', language: 'es', source: 'blog', status: 'active', user_id: 'u1', created_at: '2026-12-01T12:00:00Z' };
const issue = { id: 'i1', kind: 'message', topic: '', subject_es: 'Salidas <i>', subject_en: 'Outings', body_es: 'x', body_en: 'x', created_at: '2026-12-02T12:00:00Z', sent: 3, failed: 1, waiting: 2 };

test('la lista dice quién tiene cuenta, qué se envió y si los artículos se avisan solos', () => {
    const html = newsletterPage({ subscribers: [ana, { ...ana, id: 's2', user_id: null }], issues: [issue], auto: true, ready: true, exportUrl: '#' });
    assert.equal(html.match(/Con cuenta/g).length, 1);
    assert.match(html, /href="#\/personas\/u1"/);
    assert.match(html, /data-auto="false"[^>]*>Apagar/);
    assert.match(html, /Enviando: faltan 2/);
    assert.match(html, /3 enviados · 1 sin enviar/);
    assert.match(html, /<strong>Salidas &lt;i&gt;<\/strong>/);
    assert.match(html, /data-write-all/);
    assert.doesNotMatch(html, /<b>|<i>/);
    assert.doesNotMatch(html, /no envía correos automáticos/);
});

test('sin suscritos no se puede escribir, y se dice si este servidor no envía', () => {
    const html = newsletterPage({ subscribers: [], issues: [], auto: false, ready: false, exportUrl: '#' });
    assert.doesNotMatch(html, /data-write-all/);
    assert.match(html, /data-auto="true"[^>]*>Encender/);
    assert.match(html, /no envía correos automáticos/);
    assert.match(html, /Todavía no se ha enviado nada/);
});

test('el formulario cuenta solo a quien sigue suscrito, por tema', () => {
    const html = issueForm({ subscribers: [ana, { ...ana, id: 's2', status: 'left' }] });
    assert.match(html, /Todos los suscritos \(1\)/);
    assert.equal(html.match(/Le interesa: /g).length, 1);
});

test('demostración: pregunta antes de enviar, no repite y guarda el aviso automático', async () => {
    startSession('admin');
    const values = { key: 'k', topic: '', subject_en: 'News', body_en: 'Hi', subject_es: '', body_es: '' };
    await assert.rejects(demoRequest('POST', '/api/admin/newsletter', values), (error) => (error.code ?? error.data?.error?.code) === 'needs_confirmation');
    const first = await demoRequest('POST', '/api/admin/newsletter', values, { confirmed: true });
    assert.equal(first.people, 2);
    assert.equal((await demoRequest('POST', '/api/admin/newsletter', values, { confirmed: true })).id, first.id);
    await demoRequest('PUT', '/api/admin/newsletter/auto', { enabled: false });
    const { issues, auto } = await demoRequest('GET', '/api/admin/newsletter');
    assert.deepEqual([issues[0].subject_es, issues.length, auto], ['News', 2, false]);
});
