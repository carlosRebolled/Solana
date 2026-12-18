// Pedidos SIMULADOS para probar el panel (Pedidos, Resumen, Personas y el Excel de ingresos) con datos.
// Solo en la base LOCAL de tu computadora: nunca en Cloudflare.
//
//   npm.cmd run server:simulate            crea (o vuelve a crear) la simulación
//   npm.cmd run server:simulate -- --clean borra todo lo simulado
//
// Todo lo simulado se reconoce fácil y se borra sin tocar lo demás:
//   · personas con id «sim-…» y correo «…@simulacion.test» (no pueden iniciar sesión: no tienen contraseña);
//   · pedidos «SIM-0001»… con la nota «Pedido simulado» y su acceso a los cursos.
// Los pedidos usan «PayPal» como medio para que se sumen en los totales del panel, pero no hubo cobro.
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FIRST = ['Ana', 'Luis', 'Sofía', 'Diego', 'Valeria', 'Mateo', 'Camila', 'Andrés', 'Lucía', 'Gabriel', 'María', 'José', 'Daniela', 'Pablo', 'Isabel', 'Tomás', 'Paula', 'Felipe', 'Elena', 'Ricardo', 'Natalia', 'Javier', 'Laura', 'Sebastián', 'Carmen'];
const LAST = ['Mora', 'Vargas', 'Rojas', 'Solís', 'Jiménez', 'Castro', 'Herrera', 'Chaves', 'Araya', 'Quesada', 'Brenes', 'Salas', 'Méndez', 'Navarro', 'Cordero'];
const COUNTRIES = ['CR', 'CR', 'CR', 'CR', 'MX', 'CO', 'PA', 'GT', 'ES', 'US'];
// Reparto aproximado de estados: casi todos pagados, algunos reembolsados, pendientes, fallidos o cancelados.
const STATUSES = [['paid', 70], ['refunded', 8], ['pending', 7], ['failed', 5], ['cancelled', 10]];
const COUPONS = { BIENVENIDA10: { kind: 'percent', value: 10 }, CAMPO5: { kind: 'amount', value: 500 } };

export const SIMULATION_CLEANUP = [
    "DELETE FROM enrollments WHERE user_id LIKE 'sim-%' OR order_id LIKE 'SIM-%';",
    "DELETE FROM order_items WHERE order_id LIKE 'SIM-%';",
    "DELETE FROM orders WHERE id LIKE 'SIM-%';",
    "DELETE FROM users WHERE id LIKE 'sim-%' AND email LIKE '%@simulacion.test';"
].join('\n');

// Números al azar que se repiten igual cada vez (la misma semilla da la misma simulación).
function random(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const sql = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
const plain = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Devuelve el SQL de la simulación: primero borra la anterior y luego crea personas, pedidos y accesos.
// `courses`: [{ id, title_es, price_cents }] de los cursos publicados.
export function simulationSql(courses, { people = 25, orders = 60, days = 180, seed = 2026, now = new Date() } = {}) {
    if (!courses.length) throw new Error('No hay cursos publicados para simular pedidos.');
    const pick = random(seed);
    const one = (list) => list[Math.floor(pick() * list.length)];
    const iso = (date) => date.toISOString();
    const lines = [SIMULATION_CLEANUP];

    const users = Array.from({ length: people }, (_, index) => {
        const first = FIRST[index % FIRST.length];
        const last = one(LAST);
        const id = `sim-u${String(index + 1).padStart(2, '0')}`;
        const created = new Date(now.getTime() - (days + 10 - Math.floor(pick() * 10)) * 86400000 + index * 3600000);
        return { id, name: `${first} ${last}`, email: `${plain(first)}.${plain(last)}.${index + 1}@simulacion.test`, country: one(COUNTRIES), created };
    });
    for (const user of users) {
        lines.push(`INSERT INTO users (id, email, password_hash, full_name, role, status, country, language, email_verified, created_at, updated_at) VALUES (${[user.id, user.email, 'simulacion-sin-clave', user.name, 'student', 'active', user.country, 'es', 1, iso(user.created), iso(user.created)].map(sql).join(', ')});`);
    }

    const owned = new Map(users.map((user) => [user.id, new Set()]));
    const totalWeight = STATUSES.reduce((sum, [, weight]) => sum + weight, 0);
    const status = () => {
        let roll = pick() * totalWeight;
        for (const [name, weight] of STATUSES) if ((roll -= weight) < 0) return name;
        return 'paid';
    };
    let created = 0;
    for (let attempt = 0; created < orders && attempt < orders * 5; attempt++) {
        const user = one(users);
        const available = courses.filter((course) => !owned.get(user.id).has(course.id));
        if (!available.length) continue;
        const count = Math.min(available.length, pick() < 0.65 ? 1 : pick() < 0.7 ? 2 : 3);
        const items = [...available].sort(() => pick() - 0.5).slice(0, count);
        const state = status();
        // Fechas repartidas en los últimos `days` días, con más pedidos en los meses recientes.
        const when = new Date(now.getTime() - Math.floor(days * Math.pow(pick(), 1.4) * 86400000) - Math.floor(pick() * 86400000));
        const subtotal = items.reduce((sum, course) => sum + course.price_cents, 0);
        const code = pick() < 0.25 ? one(Object.keys(COUPONS)) : null;
        const coupon = code && COUPONS[code];
        const discount = !coupon ? 0 : coupon.kind === 'percent' ? Math.round(subtotal * coupon.value / 100) : Math.min(subtotal, coupon.value);
        const id = `SIM-${String(created + 1).padStart(4, '0')}`;
        const done = ['paid', 'refunded'].includes(state);
        const paidAt = done ? new Date(when.getTime() + (2 + Math.floor(pick() * 10)) * 60000) : null;
        const refundedAt = state === 'refunded' ? new Date(Math.max(paidAt.getTime() + 3600000, Math.min(now.getTime() - 60000, paidAt.getTime() + (1 + Math.floor(pick() * 12)) * 86400000))) : null;
        const notes = { paid: 'Pedido simulado', refunded: 'Pedido simulado · reembolsado', pending: 'Pedido simulado · sin terminar el pago', failed: 'Pedido simulado · PayPal rechazó el pago', cancelled: 'Pedido simulado · abandonado' };
        lines.push(`INSERT INTO orders (id, user_id, status, subtotal_cents, discount_cents, total_cents, currency, coupon_code, provider, provider_order_id, provider_capture_id, buyer_name, buyer_email, buyer_country, note, created_at, paid_at, refunded_at) VALUES (${[
            id, user.id, state, subtotal, discount, subtotal - discount, 'USD', code, 'paypal', `SIM-PP-${String(created + 1).padStart(4, '0')}`, done ? `SIM-CAP-${String(created + 1).padStart(4, '0')}` : null,
            user.name, user.email, user.country, notes[state], iso(when), paidAt && iso(paidAt), refundedAt && iso(refundedAt)
        ].map(sql).join(', ')});`);
        for (const course of items) lines.push(`INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES (${[id, course.id, course.title_es, course.price_cents].map(sql).join(', ')});`);
        // Solo un pedido pagado da acceso (un reembolso lo quita). Así nadie compra dos veces el mismo curso.
        if (state === 'paid') {
            for (const course of items) {
                owned.get(user.id).add(course.id);
                lines.push(`INSERT INTO enrollments (user_id, course_id, source, order_id, granted_at) VALUES (${[user.id, course.id, 'purchase', id, iso(paidAt)].map(sql).join(', ')});`);
            }
        }
        created += 1;
    }
    return { sql: lines.join('\n'), people: users.length, orders: created };
}

async function main() {
    if (process.argv.includes('--remote')) {
        console.error('La simulación es solo para la base local. Nunca se carga en Cloudflare.');
        process.exit(1);
    }
    const { runWrangler } = await import('./wrangler.mjs');
    // El SQL va en un archivo: en Windows la terminal partiría una consulta escrita en la línea de comandos.
    const execute = (text, extra = []) => {
        const file = join(tmpdir(), `solara-simulacion-${process.pid}.sql`);
        writeFileSync(file, text);
        try { return runWrangler(['d1', 'execute', 'solara', '--local', ...extra, '--file', file], { quiet: true }); } finally { rmSync(file, { force: true }); }
    };
    if (process.argv.includes('--clean')) {
        execute(SIMULATION_CLEANUP);
        console.log('Listo: se borraron las personas y los pedidos simulados de la base local.');
        return;
    }
    const output = execute("SELECT id, title_es, price_cents FROM courses WHERE status = 'published' AND price_cents > 0 ORDER BY position, id;", ['--json']);
    const courses = JSON.parse(output.slice(output.indexOf('[')))[0].results;
    const result = simulationSql(courses);
    execute(result.sql);
    console.log(`Listo: ${result.people} personas y ${result.orders} pedidos simulados en la base local (cursos: ${courses.map((course) => course.id).join(', ')}).`);
    console.log('Míralos en http://localhost:8787/admin.html#/pedidos. Para borrarlos: npm.cmd run server:simulate -- --clean');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
