// Créditos en el panel: sección de Ajustes y ficha de la persona (vistas puras, sin navegador).
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewardsSection, REWARD_DEFAULTS, settingsPage } from '../../site/admin/views/site.js';
import { creditsSection, CREDIT_REASONS } from '../../site/admin/views/users.js';

const evil = '<img src=x onerror=alert(1)>';

test('Ajustes → Créditos y referidos: muestra cada regla con su valor y los predeterminados si faltan', () => {
    const html = rewardsSection({ referrer: 750, enabled: false });
    assert.match(html, /data-key="rewards"/);
    assert.match(html, /name="referrer"[^>]*value="750"|value="750"[^>]*name="referrer"/);
    assert.match(html, new RegExp(`name="lesson"[^>]*value="${REWARD_DEFAULTS.lesson}"|value="${REWARD_DEFAULTS.lesson}"[^>]*name="lesson"`));
    assert.equal(/name="enabled"[^>]*checked/.test(html), false);
    for (const name of ['creditCents', 'maxPercent', 'purchasePercent', 'profile', 'course', 'streak', 'review', 'referred']) assert.match(html, new RegExp(`name="${name}"`));
    assert.match(rewardsSection(), /name="enabled" checked/);
    // La página de ajustes la incluye aunque el ajuste no exista todavía.
    const settings = { access: { freePreviewLessons: 0 }, contactInfo: {}, salesPage: {}, discountContactEmail: '' };
    assert.match(settingsPage({ settings, paypal: { enabled: false }, demoPayments: false, paths: [] }), /Créditos y referidos/);
});

test('ficha de la persona: saldo, código, quién la invitó, movimientos escapados y formulario para ajustar', () => {
    const html = creditsSection({
        balance: 320, code: 'ABCD2345', invited: 3, rewarded: 1, referredBy: { id: 'u9', name: evil, email: 'x@y.z' },
        history: [
            { id: 1, amount: 500, reason: 'referrer', reference: 'u2', order: 'SOL-1', note: null, date: '2026-12-01T10:00:00Z' },
            { id: 2, amount: -180, reason: 'admin', reference: 'r', order: null, note: evil, date: '2026-12-02T10:00:00Z' }
        ]
    });
    assert.match(html, /id="credits-balance">320</);
    assert.match(html, /ABCD2345/);
    assert.match(html, /3 se registraron · 1 compraron/);
    assert.match(html, new RegExp(CREDIT_REASONS.referrer));
    assert.match(html, /Pedido SOL-1/);
    assert.match(html, />\+500</);
    assert.match(html, />-180</);
    assert.match(html, /id="credits-form"/);
    assert.equal(html.includes('<img src=x'), false);
});

test('ficha sin créditos: no falla y lo dice', () => {
    const html = creditsSection(undefined);
    assert.match(html, /Todavía no tiene movimientos/);
    assert.match(html, /Se crea cuando abre su campus/);
});
