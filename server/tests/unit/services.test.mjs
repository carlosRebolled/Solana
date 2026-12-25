// Reglas del negocio (services/) contra una base en memoria con las migraciones reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { couponDiscount, findValidCoupon, priceCart, fulfillOrder, refundOrder, purchasesFor } from '../../src/services/OrderService.js';
import { startCheckout, captureCheckout, handlePaypalEvent } from '../../src/services/CheckoutService.js';
import * as catalog from '../../src/services/CourseService.js';
import * as users from '../../src/services/UserService.js';
import { progressEntries, saveState, resetPassword } from '../../src/services/AccountService.js';
import { csvCell, toCsv } from '../../../site/js/csv.js';
import { publicCatalog, archivedCoursesFor } from '../../src/services/CatalogService.js';
import { hashPassword, verifyPassword } from '../../src/lib/crypto.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();

async function shop(vars) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [
            { id: 'campo', topic: 'campo', price_cents: 3900 }, { id: 'aves', topic: 'campo', price_cents: 3900 },
            { id: 'pronto', topic: 'campo', status: 'coming_soon' }, { id: 'borrador', topic: 'campo', status: 'draft' }
        ],
        lessons: [{ id: 'c1', course: 'campo', position: 1 }, { id: 'c2', course: 'campo', position: 2 }, { id: 'a1', course: 'aves', position: 1 }],
        users: [{ id: 'ana' }, { id: 'admin', role: 'admin' }]
    });
    await env.DB.prepare("INSERT INTO coupons (code, kind, value) VALUES ('DIEZ', 'percent', 10), ('MIL', 'amount', 100000)").run();
    return env;
}

// ---------- Cupones y precios ----------

test('el descuento nunca supera el subtotal ni baja de cero', () => {
    assert.equal(couponDiscount({ kind: 'percent', value: 10 }, 7800), 780);
    assert.equal(couponDiscount({ kind: 'percent', value: 500 }, 7800), 7800);
    assert.equal(couponDiscount({ kind: 'amount', value: 100000 }, 3900), 3900);
    assert.equal(couponDiscount(null, 3900), 0);
});

test('cupones vencidos, agotados o inactivos no sirven', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value, expires_at) VALUES ('VIEJO', 'percent', 5, '2000-01-01T00:00:00Z')").run();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value, max_uses, used) VALUES ('AGOTADO', 'percent', 5, 1, 1)").run();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value, active) VALUES ('APAGADO', 'percent', 5, 0)").run();
    assert.equal((await findValidCoupon(env, ' diez '))?.code, 'DIEZ');
    for (const code of ['VIEJO', 'AGOTADO', 'APAGADO', 'NOEXISTE']) assert.equal(await findValidCoupon(env, code), null);
});

test('el carrito usa los precios de la base y rechaza lo que no está a la venta', async () => {
    const env = await shop();
    const cart = await priceCart(env, { id: 'ana' }, ['campo', 'aves'], 'DIEZ');
    assert.deepEqual([cart.subtotal, cart.discount, cart.total], [7800, 780, 7020]);
    await assert.rejects(priceCart(env, { id: 'ana' }, ['pronto'], null), /no está a la venta/);
    await assert.rejects(priceCart(env, { id: 'ana' }, ['borrador'], null), /no está a la venta/);
    await assert.rejects(priceCart(env, { id: 'ana' }, ['campo'], 'FALSO'), /no es válido/);
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'admin')").run();
    await assert.rejects(priceCart(env, { id: 'ana' }, ['campo'], null), { status: 409 });
});

test('los códigos equivocados en el pago cuentan como intentos: no se pueden adivinar', async () => {
    const env = await shop();
    for (let i = 0; i < 8; i += 1) await assert.rejects(priceCart(env, { id: 'ana' }, ['campo'], `FALSO${i}`, '1.2.3.4'), { status: 400 });
    await assert.rejects(priceCart(env, { id: 'ana' }, ['campo'], 'DIEZ', '1.2.3.4'), { status: 429 });
    await assert.rejects(priceCart(env, { id: 'ana' }, ['campo'], 'DIEZ', '5.6.7.8'), { status: 429 }, 'el límite también va por cuenta');
});

test('un cupón con límite de usos no se pasa del límite aunque se usen dos pedidos a la vez', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value, max_uses) VALUES ('GRATIS', 'percent', 100, 1)").run();
    await env.DB.prepare("INSERT INTO users (id, email, password_hash, full_name) VALUES ('luis', 'luis@example.com', 'x', 'Luis')").run();
    for (const [id, user] of [['SOL-A', 'ana'], ['SOL-B', 'luis']]) {
        await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, discount_cents, total_cents, provider, coupon_code) VALUES (?, ?, 3900, 3900, 0, 'free', 'GRATIS')").bind(id, user).run();
        await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES (?, 'campo', 'Campo', 3900)").bind(id).run();
    }
    await fulfillOrder(env, 'SOL-A');
    await assert.rejects(fulfillOrder(env, 'SOL-B'), { status: 409 });
    assert.equal((await one(env, "SELECT used FROM coupons WHERE code = 'GRATIS'")).used, 1);
    assert.equal((await one(env, "SELECT status FROM orders WHERE id = 'SOL-B'")).status, 'failed');
    assert.equal(await one(env, "SELECT 1 AS ok FROM enrollments WHERE user_id = 'luis'"), null, 'sin acceso');
});

test('un pago de PayPal que llega para un pedido cancelado igual da acceso; uno repetido queda anotado', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, status) VALUES ('SOL-C', 'ana', 3900, 3900, 'paypal', 'cancelled')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-C', 'campo', 'Campo', 3900)").run();
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-C', custom_id: 'SOL-C', amount: { value: '39.00', currency_code: 'USD' } } });
    assert.equal((await one(env, "SELECT status FROM orders WHERE id = 'SOL-C'")).status, 'paid');
    assert.ok(await one(env, "SELECT 1 AS ok FROM enrollments WHERE user_id = 'ana' AND course_id = 'campo'"));
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider) VALUES ('SOL-D', 'ana', 3900, 3900, 'paypal')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-D', 'campo', 'Campo', 3900)").run();
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-D', custom_id: 'SOL-D', amount: { value: '39.00', currency_code: 'USD' } } });
    assert.match((await one(env, "SELECT note FROM orders WHERE id = 'SOL-D'")).note, /Pago repetido/);
});

test('empezar otro pago cancela el pedido pendiente con los mismos cursos', async () => {
    const env = await shop({ APP_ENV: 'development', DEMO_PAYMENTS: 'true' });
    const first = await startCheckout(env, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'] });
    const second = await startCheckout(env, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo', 'aves'] });
    assert.equal((await one(env, 'SELECT status FROM orders WHERE id = ?', first.order)).status, 'cancelled');
    assert.equal((await one(env, 'SELECT status FROM orders WHERE id = ?', second.order)).status, 'pending');
});

// ---------- Compra completa ----------

const buyer = { name: 'Ana', email: 'ana@example.test', country: 'CR' };

test('pago de demostración: solo con DEMO_PAYMENTS y da acceso una sola vez', async () => {
    const off = await shop();
    await assert.rejects(startCheckout(off, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'], coupon: 'DIEZ' }), { status: 403 });

    const env = await shop({ DEMO_PAYMENTS: 'true' });
    const summary = await startCheckout(env, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'], coupon: 'DIEZ' });
    assert.equal(summary.total, 35.1);
    const order = await one(env, 'SELECT * FROM orders WHERE id = ?', summary.order);
    await captureCheckout(env, order);
    // Un segundo aviso del mismo pago no repite el acceso ni cuenta otra vez el cupón.
    await fulfillOrder(env, summary.order);
    assert.equal((await one(env, "SELECT used FROM coupons WHERE code = 'DIEZ'")).used, 1);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM enrollments WHERE user_id = 'ana'")).n, 1);
    assert.deepEqual((await purchasesFor(env, 'ana')).map((row) => [row.course, row.amount, row.method]), [['campo', 35.1, 'PayPal (demostración)']]);
});

test('un pedido gratis (cupón del 100 %) se entrega sin pasar por PayPal', async () => {
    const env = await shop();
    const summary = await startCheckout(env, { id: 'ana' }, { method: 'paypal', buyer, courses: ['campo'], coupon: 'MIL' });
    assert.deepEqual([summary.provider, summary.status, summary.total], ['free', 'paid', 0]);
});

test('PayPal sin configurar no deja crear pedidos, y un aviso con otro monto no da acceso', async () => {
    const env = await shop();
    await assert.rejects(startCheckout(env, { id: 'ana' }, { method: 'paypal', buyer, courses: ['campo'] }), { status: 503 });
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider) VALUES ('SOL-P', 'ana', 3900, 3900, 'paypal')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-P', 'campo', 'Campo', 3900)").run();
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP', custom_id: 'SOL-P', amount: { value: '1.00', currency_code: 'USD' } } });
    assert.equal((await one(env, "SELECT status FROM orders WHERE id = 'SOL-P'")).status, 'pending');
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP', custom_id: 'SOL-P', amount: { value: '39.00', currency_code: 'USD' } } });
    assert.equal((await one(env, "SELECT status FROM orders WHERE id = 'SOL-P'")).status, 'paid');
});

test('el reembolso quita solo el acceso que dio ese pedido', async () => {
    const env = await shop({ DEMO_PAYMENTS: 'true' });
    const summary = await startCheckout(env, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'] });
    await fulfillOrder(env, summary.order);
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'aves', 'scholarship')").run();
    await refundOrder(env, summary.order, { revoke: true });
    const { results } = await env.DB.prepare("SELECT course_id FROM enrollments WHERE user_id = 'ana'").all();
    assert.deepEqual(results.map((row) => row.course_id), ['aves']);
    assert.equal((await one(env, 'SELECT status FROM orders WHERE id = ?', summary.order)).status, 'refunded');
});

// ---------- Catálogo ----------

test('publicar exige al menos una clase y un curso publicado no se queda sin clases', async () => {
    const env = await shop();
    await assert.rejects(catalog.updateCourse(env, 'pronto', { ...(await one(env, "SELECT * FROM courses WHERE id = 'pronto'")), status: 'published' }), /al menos una clase/);
    await catalog.deleteLesson(env, 'c1');
    await assert.rejects(catalog.deleteLesson(env, 'c2'), { status: 409 });
});

test('al borrar una clase las demás se renumeran sin huecos', async () => {
    const env = await shop();
    await catalog.createLesson(env, 'campo', { title_es: 'Tres', title_en: 'Three', summary_es: '', summary_en: '', is_preview: 0, duration_s: null });
    await catalog.deleteLesson(env, 'c1');
    const { results } = await env.DB.prepare("SELECT position, title_es FROM lessons WHERE course_id = 'campo' ORDER BY position").all();
    assert.deepEqual(results.map((row) => [row.position, row.title_es]), [[1, 'c2'], [2, 'Tres']]);
    await catalog.reorderLessons(env, 'campo', (await env.DB.prepare("SELECT id FROM lessons WHERE course_id = 'campo' ORDER BY position DESC").all()).results.map((row) => row.id));
    assert.equal((await one(env, "SELECT title_es FROM lessons WHERE course_id = 'campo' AND position = 1")).title_es, 'Tres');
});

test('un curso con ventas no se borra y uno sin ventas borra también sus videos', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'admin')").run();
    await assert.rejects(catalog.deleteCourse(env, 'campo'), /Archívalo/);
    await env.DB.prepare("UPDATE lessons SET video_key = 'videos/aves/a1-1.mp4' WHERE id = 'a1'").run();
    env.FILES.objects.set('videos/aves/a1-1.mp4', 'bytes');
    await catalog.deleteCourse(env, 'aves');
    assert.equal(env.FILES.objects.size, 0);
    assert.equal(await one(env, "SELECT 1 FROM lessons WHERE id = 'a1'"), null);
});

test('si una escuela cambia de tema sus cursos se mueven con ella; con cursos no se borra', async () => {
    const env = await shop();
    const school = await one(env, "SELECT * FROM schools WHERE id = 'campo'");
    await catalog.updateSchool(env, 'campo', { ...school, topic: 'naturaleza' });
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM courses WHERE topic = 'naturaleza'")).n, 4);
    await assert.rejects(catalog.deleteSchool(env, 'campo'), /tiene cursos/);
});

test('la ruta de la portada no se borra y las demás dejan de requerir la borrada', async () => {
    const env = await shop();
    await env.DB.prepare(`INSERT INTO paths (id, title_es, title_en, requires) VALUES ('observador-de-campo', 'A', 'A', '[]'), ('base', 'B', 'B', '[]'), ('siguiente', 'C', 'C', '["base"]')`).run();
    await assert.rejects(catalog.deletePath(env, 'observador-de-campo'), /portada/);
    await catalog.deletePath(env, 'base');
    assert.equal((await one(env, "SELECT requires FROM paths WHERE id = 'siguiente'")).requires, '[]');
});

test('el catálogo público oculta borradores y numera solo los cursos de una ola', async () => {
    const env = await shop();
    await env.DB.prepare("UPDATE courses SET wave = 'A' WHERE id = 'aves'").run();
    const data = await publicCatalog(env);
    assert.deepEqual(data.courses.map((course) => course.id).sort(), ['aves', 'campo', 'pronto']);
    assert.equal(data.courses.find((course) => course.id === 'aves').number, 1);
    assert.equal(data.courses.find((course) => course.id === 'campo').number, undefined);
    assert.deepEqual(data.courses.find((course) => course.id === 'campo').previews, [false, false], 'sin pago, todo bloqueado');
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('access', '{\"freePreviewLessons\":1}')").run();
    assert.deepEqual((await publicCatalog(env)).courses.find((course) => course.id === 'campo').previews, [true, false]);
});

test('un curso archivado sale del catálogo pero sigue en el campus de quien lo compró', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'aves', 'purchase')").run();
    await env.DB.prepare("UPDATE courses SET status = 'archived' WHERE id = 'aves'").run();
    assert.ok(!(await publicCatalog(env)).courses.some((course) => course.id === 'aves'));
    const archived = await archivedCoursesFor(env, 'ana');
    assert.deepEqual(archived.courses.map((course) => [course.id, course.archived]), [['aves', true]]);
    assert.deepEqual((await archivedCoursesFor(env, 'admin')).courses, []);
});

// ---------- Personas ----------

test('siempre queda un administrador activo', async () => {
    const env = await shop();
    const admin = await one(env, "SELECT * FROM users WHERE id = 'admin'");
    await assert.rejects(users.updateUser(env, 'admin', admin, { ...admin, status: 'disabled' }), /al menos un administrador/);
    await assert.rejects(users.deleteUser(env, 'admin'), /al menos un administrador/);
});

test('cambiar el rol cierra las sesiones de esa cuenta', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('h', 'ana', '2999-01-01')").run();
    const ana = await one(env, "SELECT * FROM users WHERE id = 'ana'");
    const changed = await users.updateUser(env, 'ana', ana, { ...ana, role: 'editor' });
    assert.deepEqual(changed, { role: 'editor' });
    assert.equal(await one(env, "SELECT 1 FROM sessions WHERE user_id = 'ana'"), null);
});

test('una cuenta con pedidos no se borra; el correo no se repite', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider) VALUES ('SOL-2', 'ana', 1, 1, 'demo')").run();
    // Pagado, reembolsado, rechazado o con un cobro sin respuesta de PayPal.
    for (const change of ["status = 'paid'", "status = 'refunded'", "status = 'failed'", "status = 'pending', provider_capture_id = 'CAP-1'", "status = 'pending', provider_capture_id = NULL, capturing_at = '2026-12-01T00:00:00Z'"]) {
        await env.DB.prepare(`UPDATE orders SET ${change}`).run();
        await assert.rejects(users.deleteUser(env, 'ana'), /Desactiva la cuenta/, change);
    }
    await assert.rejects(users.createUser(env, 'https://x.test', { id: 'admin' }, { email: 'ANA@example.test', firstName: 'Ana', lastName: 'Mora', role: 'student' }), { status: 409 });
});

test('enlace para elegir contraseña: sirve una sola vez y cierra las sesiones', async () => {
    const env = await shop();
    const created = await users.createUser(env, 'https://x.test', { id: 'admin' }, { email: 'nueva@example.test', firstName: 'Nueva', lastName: 'Persona', role: 'student', password: null });
    const token = new URL(created.resetLink).searchParams.get('restablecer');
    await resetPassword(env, { token, password: 'otra-clave-123' });
    const row = await one(env, 'SELECT password_hash FROM users WHERE id = ?', created.id);
    assert.equal(await verifyPassword('otra-clave-123', row.password_hash), true);
    await assert.rejects(resetPassword(env, { token, password: 'otra-clave-456' }), /ya se usó/);
});

test('el primer administrador solo se crea si no hay ninguno', async () => {
    const env = createEnv();
    await users.createFirstAdmin(env, { email: 'jefa@example.test', name: 'Jefa', password: 'clave-segura-1' });
    await assert.rejects(users.createFirstAdmin(env, { email: 'otra@example.test', name: 'Otra', password: 'clave-segura-1' }), { status: 409 });
});

// ---------- Cuenta y exportaciones ----------

test('el progreso del campus se guarda también como clases completadas', async () => {
    assert.deepEqual(progressEntries('["campo:0","campo:1","basura","../x:1"]'), [['campo', 1], ['campo', 2]]);
    assert.deepEqual(progressEntries('{roto'), []);
    const env = await shop();
    await saveState(env, { id: 'ana' }, 'solara-demo-progress', '["campo:0"]');
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM lesson_progress WHERE user_id = 'ana'")).n, 1);
});

test('CSV: las fórmulas se escapan para que una hoja de cálculo no las ejecute', () => {
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell('+1'), "'+1");
    assert.equal(csvCell(null), '');
    assert.equal(toCsv([{ a: 1, b: 'x,y' }]), '﻿a,b\r\n1,"x,y"');
});

test('las contraseñas se guardan con PBKDF2 y sal distinta cada vez', async () => {
    const [first, second] = [await hashPassword('clave-segura-1'), await hashPassword('clave-segura-1')];
    assert.notEqual(first, second);
    assert.match(first, /^pbkdf2\$100000\$/);
    assert.equal(await verifyPassword('clave-incorrecta', first), false);
});

test('blog: el sitio solo recibe artículos publicados, sin autor y sin guardarlos en caché', async () => {
    const { posts } = await import('../../src/controllers/PublicController.js');
    const { Post } = await import('../../src/models/Post.js');
    const env = createEnv();
    await seed(env, { users: [{ id: 'ana' }] });
    const data = (title, status) => ({ title_es: title, title_en: '', excerpt_es: '', excerpt_en: '', body_es: 'x'.repeat(30), body_en: '', topic: 'campo', image: 'field', course_id: null, status });
    await Post.create(env.DB, 'publicado', data('Publicado', 'published'), 'ana', '2026-12-01T00:00:00Z');
    await Post.create(env.DB, 'borrador', data('Borrador', 'draft'), 'ana', null);
    const response = await posts(new Request('http://localhost/api/posts'), env);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache');
    const list = (await response.json()).posts;
    assert.deepEqual(list.map((post) => post.id), ['publicado']);
    assert.equal(list[0].author_id, undefined);
});

test('ingresos para el Excel: solo pagados y reembolsados, por fecha de pago, y solo para el administrador', async () => {
    const env = await shop();
    const { income } = await import('../../src/controllers/admin/SalesController.js');
    const { incomeRequest } = await import('../../src/requests/sales.js');
    const { createSession } = await import('../../src/lib/auth.js');
    const add = async (id, status, paidAt, items) => {
        await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, discount_cents, total_cents, provider, status, paid_at, coupon_code, buyer_country) VALUES (?, 'ana', 7800, 780, 7020, 'paypal', ?, ?, 'DIEZ', 'CR')").bind(id, status, paidAt).run();
        for (const course of items) await env.DB.prepare('INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES (?, ?, ?, 3900)').bind(id, course, course.toUpperCase()).run();
    };
    await add('SOL-E1', 'paid', '2026-02-01T05:59:00.000Z', ['campo', 'aves']);
    await add('SOL-E2', 'refunded', '2026-02-01T06:00:00.000Z', ['campo']);
    await add('SOL-E3', 'pending', null, ['aves']);
    await add('SOL-E4', 'failed', null, ['aves']);
    const call = async (path, user) => {
        const cookie = user ? (await createSession(env, new Request('http://localhost/'), user)).split(';')[0] : null;
        return income(new Request(`http://localhost${path}`, { headers: cookie ? { Cookie: cookie, 'X-Solara': '1' } : {} }), env);
    };
    await assert.rejects(call('/api/admin/income'), { status: 401 });
    await assert.rejects(call('/api/admin/income', 'ana'), { status: 403 });

    const all = await (await call('/api/admin/income', 'admin')).json();
    assert.deepEqual(all.orders.map((order) => order.id), ['SOL-E1', 'SOL-E2']);
    const first = all.orders[0];
    assert.deepEqual([first.subtotal, first.discount, first.total, first.coupon_code, first.buyer_country], [78, 7.8, 70.2, 'DIEZ', 'CR']);
    assert.deepEqual(first.items.map((item) => [item.course_id, item.price]), [['aves', 39], ['campo', 39]]);
    assert.equal(first.email.includes('@'), true);

    // «Hasta» incluye todo ese día; «desde» empieza a medianoche en Costa Rica (6 a. m. UTC).
    assert.deepEqual((await (await call('/api/admin/income?to=2026-01-31', 'admin')).json()).orders.map((order) => order.id), ['SOL-E1']);
    assert.deepEqual((await (await call('/api/admin/income?from=2026-02-01', 'admin')).json()).orders.map((order) => order.id), ['SOL-E2']);
    assert.equal((await one(env, "SELECT action, target FROM audit_log WHERE target = 'income' ORDER BY rowid DESC")).action, 'export');

    assert.throws(() => incomeRequest(new URL('http://x/?from=31-01-2026')), /año-mes-día/);
    assert.throws(() => incomeRequest(new URL('http://x/?from=2026-13-40')), /año-mes-día/);
    assert.throws(() => incomeRequest(new URL('http://x/?from=2026-02-01&to=2026-01-01')), /desde/);
    assert.deepEqual(incomeRequest(new URL('http://x/')), { from: null, to: null, fromIso: null, beforeIso: null });
});

test('simulación de pedidos: carga en el esquema real, es repetible y se borra sin tocar lo demás', async () => {
    const { simulationSql, SIMULATION_CLEANUP } = await import('../../scripts/simulate-orders.mjs');
    const env = await shop();
    const courses = [{ id: 'campo', title_es: 'Campo', price_cents: 3900 }, { id: 'aves', title_es: 'Aves', price_cents: 3900 }];
    const now = new Date('2026-12-16T12:00:00.000Z');
    const first = simulationSql(courses, { now });
    assert.equal(first.sql, simulationSql(courses, { now }).sql, 'misma semilla, misma simulación');
    env.DB.sqlite.exec(first.sql);
    env.DB.sqlite.exec(first.sql); // volver a cargarla reemplaza la anterior, no la duplica
    const count = async (sql) => (await one(env, sql)).n;
    assert.equal(await count("SELECT COUNT(*) AS n FROM users WHERE id LIKE 'sim-%'"), 25);
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders WHERE id LIKE 'SIM-%'"), first.orders);
    assert.ok(first.orders >= 30, `pedidos: ${first.orders}`);
    const statuses = (await env.DB.prepare("SELECT DISTINCT status FROM orders WHERE id LIKE 'SIM-%'").all()).results.map((row) => row.status).sort();
    assert.deepEqual(statuses, ['cancelled', 'failed', 'paid', 'pending', 'refunded']);
    // Montos coherentes, fechas en orden y acceso solo con pedido pagado.
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders o WHERE id LIKE 'SIM-%' AND (total_cents != subtotal_cents - discount_cents OR subtotal_cents != (SELECT SUM(price_cents) FROM order_items i WHERE i.order_id = o.id))"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders WHERE id LIKE 'SIM-%' AND (status IN ('paid','refunded')) != (paid_at IS NOT NULL)"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders WHERE id LIKE 'SIM-%' AND (paid_at < created_at OR refunded_at < paid_at OR refunded_at > '2026-12-16T12:00:00.000Z')"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM enrollments e JOIN orders o ON o.id = e.order_id WHERE o.status != 'paid'"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM enrollments WHERE order_id LIKE 'SIM-%'"), await count("SELECT COUNT(*) AS n FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.id LIKE 'SIM-%' AND o.status = 'paid'"));
    // Nadie simulado puede iniciar sesión.
    assert.equal(await verifyPassword('simulacion-sin-clave', (await one(env, "SELECT password_hash FROM users WHERE id = 'sim-u01'")).password_hash), false);
    // Borrar deja intactas las cuentas y pedidos reales.
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, status) VALUES ('SOL-REAL', 'ana', 3900, 3900, 'paypal', 'paid')").run();
    env.DB.sqlite.exec(SIMULATION_CLEANUP);
    assert.equal(await count("SELECT COUNT(*) AS n FROM users WHERE id LIKE 'sim-%'"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders WHERE id LIKE 'SIM-%'"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM orders WHERE id = 'SOL-REAL'"), 1);
    assert.equal(await count("SELECT COUNT(*) AS n FROM users WHERE id IN ('ana', 'admin')"), 2);
    assert.throws(() => simulationSql([]), /cursos publicados/);
});
