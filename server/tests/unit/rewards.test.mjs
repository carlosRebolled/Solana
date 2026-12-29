// Créditos y referidos (RewardService) contra una base en memoria con las migraciones reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import * as rewards from '../../src/services/RewardService.js';
import { startCheckout, captureCheckout } from '../../src/services/CheckoutService.js';
import { refundOrder } from '../../src/services/OrderService.js';
import { register, saveState, profile } from '../../src/services/AccountService.js';
import { settingRequests } from '../../src/requests/site.js';
import { creditAdjustRequest } from '../../src/requests/people.js';
import { SETTING_DEFAULTS } from '../../src/models/Setting.js';
import { Credit } from '../../src/models/Credit.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const buyer = { name: 'Ana', email: 'ana@example.test', country: 'CR' };
const rules = SETTING_DEFAULTS.rewards;

async function school(vars = { DEMO_PAYMENTS: 'true' }) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', price_cents: 4000 }, { id: 'aves', topic: 'campo', price_cents: 2000 }],
        lessons: [{ id: 'c1', course: 'campo', position: 1 }, { id: 'c2', course: 'campo', position: 2 }, { id: 'a1', course: 'aves', position: 1 }],
        users: [{ id: 'ana' }, { id: 'beto' }, { id: 'admin', role: 'admin' }]
    });
    return env;
}
const enroll = (env, user, course) => env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES (?, ?, 'admin')").bind(user, course).run();
const give = (env, user, amount) => env.DB.prepare("INSERT INTO credit_ledger (user_id, amount, reason, reference) VALUES (?, ?, 'admin', ?)").bind(user, amount, String(Math.random())).run();
const user = (env, id) => one(env, 'SELECT * FROM users WHERE id = ?', id);
async function pay(env, id, courses, extra = {}) {
    const summary = await startCheckout(env, await user(env, id), { method: 'demo', buyer, courses, ...extra });
    if (summary.status !== 'paid') await captureCheckout(env, await one(env, 'SELECT * FROM orders WHERE id = ?', summary.order));
    return summary;
}

// ---------- Reglas puras ----------

test('el tope: nunca más créditos de los que tiene ni más del porcentaje del precio', () => {
    assert.equal(rewards.creditsAllowed(rules, 300, 4000), 300);
    assert.equal(rewards.creditsAllowed(rules, 5000, 4000), 2000); // 50 % de $40 USD = 2000 créditos de 1 centavo
    assert.equal(rewards.creditsAllowed({ ...rules, creditCents: 2 }, 5000, 4000), 1000);
    assert.equal(rewards.creditsAllowed({ ...rules, enabled: false }, 5000, 4000), 0);
    assert.equal(rewards.creditsAllowed(rules, -10, 4000), 0);
    assert.equal(rewards.purchaseCredits(rules, 3900), 195);
    assert.equal(rewards.purchaseCredits(rules, 0), 0);
});

test('perfil completo: nombre, descripción, país, «Sobre ti» y un interés', () => {
    const full = { name: 'Ana', role: 'Bióloga', country: 'CR', bio: 'Trabajo en campo', interests: ['campo'] };
    assert.equal(rewards.profileComplete(JSON.stringify(full)), true);
    assert.equal(rewards.profileComplete(JSON.stringify({ ...full, bio: '  ' })), false);
    assert.equal(rewards.profileComplete(JSON.stringify({ ...full, interests: [] })), false);
    assert.equal(rewards.profileComplete('no es json'), false);
});

test('racha: un premio por cada 7 días seguidos y nunca por días futuros', () => {
    const days = (start, count, extra = {}) => Object.fromEntries(Array.from({ length: count }, (_, index) => {
        const date = new Date(Date.parse(`${start}T12:00:00Z`) + index * 864e5).toISOString().slice(0, 10);
        return [date, { lessons: 1, seconds: 0, ...extra }];
    }));
    const now = new Date('2026-03-31T12:00:00Z');
    assert.deepEqual(rewards.streakRewards(JSON.stringify(days('2026-03-01', 6)), now), []);
    assert.deepEqual(rewards.streakRewards(JSON.stringify(days('2026-03-01', 15)), now), ['2026-03-07', '2026-03-14']);
    assert.deepEqual(rewards.streakRewards(JSON.stringify(days('2026-03-01', 7, { lessons: 0, seconds: 10 })), now), []);
    assert.deepEqual(rewards.streakRewards(JSON.stringify(days('2026-04-10', 7)), now), []);
});

test('ajustes: las reglas se validan y el ajuste a mano pide nota', () => {
    assert.deepEqual(settingRequests.rewards({ ...rules, enabled: 'true' }), rules);
    assert.throws(() => settingRequests.rewards({ ...rules, maxPercent: 150 }), { status: 400 });
    assert.throws(() => settingRequests.rewards({ ...rules, lesson: -5 }), { status: 400 });
    assert.deepEqual(creditAdjustRequest({ amount: '-50', note: 'Corrección' }), { amount: -50, note: 'Corrección' });
    assert.throws(() => creditAdjustRequest({ amount: 0, note: 'Nada' }), { status: 400 });
    assert.throws(() => creditAdjustRequest({ amount: 10 }), { status: 400 });
});

// ---------- Tareas del campus ----------

test('clases y cursos: solo de cursos con acceso y una sola vez', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    await enroll(env, 'ana', 'campo');
    // aves:0 no cuenta (sin acceso) y campo:7 no existe.
    assert.equal(await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'aves:0', 'campo:7'])), rules.lesson);
    assert.equal(await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])), rules.lesson + rules.course);
    // Desmarcar y volver a marcar no da más.
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify([]));
    assert.equal(await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1'])), 0);
    assert.equal(await Credit.balance(env.DB, 'ana'), 2 * rules.lesson + rules.course);
});

test('perfil y racha dan créditos una vez; con el programa apagado no se gana nada', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    const full = JSON.stringify({ name: 'Ana', role: 'Guía', country: 'CR', bio: 'Hola', interests: ['campo'] });
    assert.equal(await saveState(env, ana, 'solara-demo-profile', full), rules.profile);
    assert.equal(await saveState(env, ana, 'solara-demo-profile', full), 0);

    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rewards', ?)").bind(JSON.stringify({ ...rules, enabled: false })).run();
    const beto = await user(env, 'beto');
    assert.equal(await saveState(env, beto, 'solara-demo-profile', full), 0);
});

test('opinión: solo de un curso terminado y da créditos una vez', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    const opinion = { course: 'campo', rating: 5, text: 'Muy práctico y claro.' };
    await assert.rejects(rewards.reviewCourse(env, ana, opinion), { status: 403 });
    await enroll(env, 'ana', 'campo');
    await assert.rejects(rewards.reviewCourse(env, ana, opinion), { status: 400 });
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1']));
    assert.deepEqual(await rewards.reviewCourse(env, ana, opinion), { earned: rules.review });
    assert.deepEqual(await rewards.reviewCourse(env, ana, opinion), { earned: 0 });
    const message = await one(env, "SELECT * FROM feedback WHERE topic = 'opinion'");
    assert.equal(message.reference, 'campo');
    assert.match(message.message, /^★★★★★ Muy práctico/);
});

// ---------- Pagos ----------

test('pagar con créditos: se apartan, se descuentan al pagar y respetan el tope', async () => {
    const env = await school();
    await give(env, 'ana', 3000);
    const summary = await startCheckout(env, await user(env, 'ana'), { method: 'demo', buyer, courses: ['campo'], useCredits: true });
    assert.equal(summary.credits, 2000);
    assert.equal(summary.total, 20);
    // Mientras está pendiente, los créditos quedan apartados.
    assert.equal(await Credit.balance(env.DB, 'ana'), 1000);
    await captureCheckout(env, await one(env, 'SELECT * FROM orders WHERE id = ?', summary.order));
    // 3000 − 2000 usados + 5 % de $20 USD pagados (100 créditos).
    assert.equal(await Credit.balance(env.DB, 'ana'), 1100);

    // Un pedido cancelado devuelve lo apartado.
    const other = await startCheckout(env, await user(env, 'ana'), { method: 'demo', buyer, courses: ['aves'], useCredits: true });
    assert.equal(other.credits, 1000);
    assert.equal(await Credit.balance(env.DB, 'ana'), 100);
    await env.DB.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").bind(other.order).run();
    assert.equal(await Credit.balance(env.DB, 'ana'), 1100);
});

test('sin pedir créditos no se usan, y sin créditos no hay descuento', async () => {
    const env = await school();
    await give(env, 'ana', 500);
    const summary = await startCheckout(env, await user(env, 'ana'), { method: 'demo', buyer, courses: ['campo'] });
    assert.equal(summary.credits, 0);
    assert.equal(summary.total, 40);
    const beto = await startCheckout(env, await user(env, 'beto'), { method: 'demo', buyer, courses: ['campo'], useCredits: true });
    assert.equal(beto.credits, 0);
});

test('referidos: el enlace se guarda al registrarse y las dos personas ganan con la primera compra pagada', async () => {
    const env = await school();
    const code = await rewards.referralCode(env, await user(env, 'ana'));
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.equal(await rewards.referralCode(env, await user(env, 'ana')), code);

    const friend = await register(env, '1.1.1.1', { firstName: 'Carla', lastName: 'Prueba', email: 'carla@example.test', password: 'contraseña-larga', country: 'CR', language: 'es', ref: code.toLowerCase() });
    assert.equal(friend.referred_by, 'ana');
    const stranger = await register(env, '1.1.1.2', { firstName: 'Dani', lastName: 'Prueba', email: 'dani@example.test', password: 'contraseña-larga', country: 'CR', language: 'es', ref: 'NOEXISTE' });
    assert.equal(stranger.referred_by, null);

    const summary = await pay(env, friend.id, ['campo']);
    assert.equal(await Credit.balance(env.DB, 'ana'), rules.referrer);
    assert.equal(await Credit.balance(env.DB, friend.id), rules.referred + rewards.purchaseCredits(rules, 4000));
    // La segunda compra ya no da premio de referido.
    await pay(env, friend.id, ['aves']);
    assert.equal(await Credit.balance(env.DB, 'ana'), rules.referrer);
    const stats = await Credit.referralStats(env.DB, 'ana');
    assert.deepEqual(stats, { invited: 1, rewarded: 1 });

    // Reembolso: se quitan los créditos ganados con ese pedido (también los de quien invitó).
    await refundOrder(env, summary.order);
    assert.equal(await Credit.balance(env.DB, 'ana'), 0);
    assert.equal(await Credit.balance(env.DB, friend.id), rewards.purchaseCredits(rules, 2000));
});

test('una compra gratis (cupón del 100 %) no da premio de referido ni devolución', async () => {
    const env = await school();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value) VALUES ('GRATIS', 'percent', 100)").run();
    await env.DB.prepare("UPDATE users SET referred_by = 'ana' WHERE id = 'beto'").run();
    await pay(env, 'beto', ['campo'], { coupon: 'GRATIS' });
    assert.equal(await Credit.balance(env.DB, 'ana'), 0);
    assert.equal(await Credit.balance(env.DB, 'beto'), 0);
});

test('reembolso de un pedido pagado con créditos los devuelve', async () => {
    const env = await school();
    await give(env, 'ana', 1000);
    const summary = await pay(env, 'ana', ['aves'], { useCredits: true });
    assert.equal(summary.credits, 1000);
    await refundOrder(env, summary.order);
    assert.equal(await Credit.balance(env.DB, 'ana'), 1000);
    // Repetir el reembolso no cambia nada.
    await refundOrder(env, summary.order);
    assert.equal(await Credit.balance(env.DB, 'ana'), 1000);
});

test('la cuenta muestra saldo, código y movimientos; el panel puede ajustar', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    await rewards.adjustCredits(env, { id: 'admin' }, 'ana', { amount: 250, note: 'Bienvenida' });
    const me = await profile(env, ana);
    assert.equal(me.rewards.balance, 250);
    assert.ok(me.rewards.code);
    assert.equal(me.rewards.history[0].reason, 'admin');
    assert.equal(me.rewards.rules.referrer, rules.referrer);
    await rewards.adjustCredits(env, { id: 'admin' }, 'ana', { amount: -400, note: 'Corrección' });
    assert.equal((await profile(env, ana)).rewards.balance, 0);
    const detail = await rewards.adminSummary(env, 'ana');
    assert.equal(detail.balance, -150);
    assert.equal(detail.history.length, 2);
    await assert.rejects(rewards.adjustCredits(env, { id: 'admin' }, 'nadie', { amount: 5, note: 'x' }), { status: 404 });
});

// ---------- Que nadie gane créditos sin estudiar ----------

const dayKey = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const studied = (from, to) => JSON.stringify(Object.fromEntries(Array.from({ length: to - from + 1 }, (_, index) => [dayKey(from + index), { lessons: 1, seconds: 60 }])));

test('racha inventada: los días anteriores a la cuenta no cuentan y no se cobra más que estudiando', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    // Una lista escrita a mano con tres años de estudio, en una cuenta de hoy.
    assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(-1000, 0)), 0);
    assert.equal(await Credit.balance(env.DB, 'ana'), 0);

    // La misma lista en una cuenta vieja paga solo lo de las últimas cuatro semanas, y nada más al mover los días.
    await env.DB.prepare("UPDATE users SET created_at = '2020-01-01T00:00:00Z' WHERE id = 'beto'").run();
    const beto = await user(env, 'beto');
    assert.equal(await saveState(env, beto, 'solara-demo-activity', studied(-1000, 0)), 4 * rules.streak);
    for (const start of [-999, -998, -997, -8, -7]) assert.equal(await saveState(env, beto, 'solara-demo-activity', studied(start, 0)), 0, `lista desde ${start}`);
    assert.equal(await Credit.balance(env.DB, 'beto'), 4 * rules.streak);
});

test('racha guardada tarde: se dan los premios que faltaban, si son de las últimas cuatro semanas', async () => {
    for (const [from, to, prizes] of [[-13, 0, 2], [-15, -9, 1], [-40, -34, 0]]) {
        const env = await school();
        await env.DB.prepare("UPDATE users SET created_at = '2020-01-01T00:00:00Z' WHERE id = 'ana'").run();
        const ana = await user(env, 'ana');
        assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(from, to)), prizes * rules.streak, `días ${from} a ${to}`);
        assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(from, to)), 0, 'una sola vez');
    }
});

test('racha de verdad: siete días seguidos desde que existe la cuenta dan su premio', async () => {
    const env = await school();
    await env.DB.prepare('UPDATE users SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - 6 * 864e5).toISOString(), 'ana').run();
    const ana = await user(env, 'ana');
    assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(-5, 0)), 0, 'seis días');
    assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(-6, 0)), rules.streak);
    assert.equal(await saveState(env, ana, 'solara-demo-activity', studied(-6, 0)), 0, 'una sola vez');
});

test('un curso en Early Bird no da créditos, certificado ni opinión hasta que abre', async () => {
    const env = await school();
    const ana = await user(env, 'ana');
    await enroll(env, 'ana', 'aves');
    const launch = (date) => env.DB.prepare("UPDATE courses SET status = 'coming_soon', early_price_cents = 1000, launch_date = ? WHERE id = 'aves'").bind(date).run();
    const done = JSON.stringify(['aves:0']);
    const certificates = async () => (await one(env, 'SELECT COUNT(*) AS n FROM certificates')).n;
    await launch(dayKey(30));
    assert.equal(await saveState(env, ana, 'solara-demo-progress', done), 0);
    assert.equal(await certificates(), 0);
    await assert.rejects(rewards.reviewCourse(env, ana, { course: 'aves', rating: 5, text: 'Excelente' }), { status: 400, message: /cuando el curso abra/ });
    // Ya abrió: la misma clase vale.
    await launch(dayKey(-2));
    assert.equal(await saveState(env, ana, 'solara-demo-progress', done), rules.lesson + rules.course);
    assert.equal(await certificates(), 1);
    assert.deepEqual(await rewards.reviewCourse(env, ana, { course: 'aves', rating: 5, text: 'Excelente' }), { earned: rules.review });
});

test('los créditos apartados en un pago sin terminar se informan con sus cursos', async () => {
    const env = await school();
    await give(env, 'ana', 1500);
    const ana = await user(env, 'ana');
    assert.deepEqual((await profile(env, ana)).rewards.held, []);
    await startCheckout(env, ana, { method: 'demo', buyer, courses: ['aves'], useCredits: true });
    const { balance, held } = (await profile(env, ana)).rewards;
    assert.deepEqual([balance, held], [500, [{ credits: 1000, courses: ['aves'] }]]);
    // Al volver a pagar ese curso, los apartados vuelven y se usan otra vez.
    assert.equal((await startCheckout(env, ana, { method: 'demo', buyer, courses: ['aves'], useCredits: true })).credits, 1000);
    assert.equal(await Credit.balance(env.DB, 'ana'), 500);
});
