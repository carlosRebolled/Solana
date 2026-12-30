// Modelo Order (tablas orders y order_items). Todo el dinero va en centavos.
import { availableCredits } from './Credit.js';
import { between, matchesWords, where, words } from './search.js';

// Pedido sin cobro: quien abrió la página de pago y no pagó. La tarjeta se abre sola, así que hay muchos y no son ventas ni
// deudas: no salen en «Últimos pedidos» ni en la lista sin filtros, y no impiden borrar una cuenta o un curso.
const unfinished = (o = '') => `${o}status IN ('pending', 'cancelled') AND ${o}provider_capture_id IS NULL AND ${o}capturing_at IS NULL`;

export const ORDER_STATUSES = ['pending', 'paid', 'failed', 'refunded', 'cancelled'];

// `discount` es la rebaja completa; `credits_value`, la parte que salió de créditos (el resto es del cupón). `refunded`
// es lo que PayPal devolvió de un pedido que sigue pagado.
const money = (row) => ({ ...row, total: row.total_cents / 100, subtotal: row.subtotal_cents / 100, discount: row.discount_cents / 100, credits_value: (row.credits_value_cents ?? 0) / 100, refunded: (row.refunded_cents ?? 0) / 100 });

// Un pedido pendiente con cobro en PayPal: lo está revisando (provider_capture_id) o se pidió y no se sabe cómo quedó
// (capturing_at). No se cancela solo ni se cobra otro con sus cursos.
const CHARGING = "status = 'pending' AND (provider_capture_id IS NOT NULL OR capturing_at IS NOT NULL)";
const NOT_CHARGING = "status = 'pending' AND provider_capture_id IS NULL AND capturing_at IS NULL";

// Estados de la lista que no están guardados como tales (con alias, porque users también tiene `status`).
const SPECIAL = { review: "o.status = 'pending' AND (o.provider_capture_id IS NOT NULL OR o.capturing_at IS NOT NULL)", partial: "o.status = 'paid' AND o.refunded_cents > 0", unfinished: "o.status = 'pending' AND o.provider_capture_id IS NULL AND o.capturing_at IS NULL" };
// El estado como se dice en las descargas: separa el pago sin terminar del que PayPal está revisando.
export const ORDER_STATE = `CASE WHEN ${SPECIAL.unfinished} THEN 'unfinished' WHEN ${SPECIAL.review} THEN 'review' ELSE o.status END`;
const SEARCHED = ['o.id', 'u.email', 'u.full_name', 'o.buyer_name', 'o.buyer_email', 'o.coupon_code', 'o.provider_order_id', 'o.provider_capture_id'];
const DATES = { created: 'o.created_at', paid: 'o.paid_at', refunded: 'o.refunded_at' };
const SORTS = { recent: 'o.created_at DESC', oldest: 'o.created_at', total: 'o.total_cents DESC, o.created_at DESC' };

// El pedido guarda el título en español con el que se vendió; en inglés se muestra el que tiene hoy el curso (i: el renglón; c: su curso).
const TITLE_EN = "coalesce(nullif(c.title_en, ''), i.title)";

export const Order = {
    find: (db, id) => db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first(),
    findByCapture: (db, captureId) => db.prepare('SELECT * FROM orders WHERE provider_capture_id = ?').bind(captureId).first(),
    findWithBuyer: (db, id) => db.prepare('SELECT o.*, u.full_name, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?').bind(id).first(),

    async items(db, id) {
        const { results } = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(id).all();
        return results;
    },

    // Con las clases de cada curso y cuántas completó quien compró (para decidir un reembolso).
    async itemsWithProgress(db, id) {
        const { results } = await db.prepare(`SELECT i.*, ${TITLE_EN} AS title_en, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = i.course_id AND l.status = 'published') AS lessons,
                (SELECT COUNT(*) FROM lesson_progress p JOIN lessons l ON l.course_id = p.course_id AND l.position = p.position AND l.status = 'published' WHERE p.user_id = o.user_id AND p.course_id = i.course_id) AS done
            FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN courses c ON c.id = i.course_id WHERE i.order_id = ?`).bind(id).all();
        return results;
    },

    // Los que obligan a conservar la cuenta: con un cobro, un intento de cobro o un reembolso.
    async countForUser(db, userId) {
        const row = await db.prepare(`SELECT COUNT(*) AS total FROM orders WHERE user_id = ? AND NOT (${unfinished()})`).bind(userId).first();
        return row.total;
    },

    // Uno cancelado sin cobrar no cuenta como uso del cupón.
    async countWithCoupon(db, code) {
        const row = await db.prepare(`SELECT COUNT(*) AS total FROM orders WHERE coupon_code = ? AND NOT (status = 'cancelled' AND ${unfinished()})`).bind(code).first();
        return row.total;
    },

    countForCourseStatement: (db, courseId) => db.prepare(`SELECT COUNT(*) AS total FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.course_id = ? AND NOT (${unfinished('o.')})`).bind(courseId),
    // Para borrar una cuenta o un curso: se van con él sus pedidos sin cobro.
    deleteUnfinishedForUserStatement: (db, userId) => db.prepare(`DELETE FROM orders WHERE user_id = ? AND ${unfinished()}`).bind(userId),
    deleteUnfinishedForCourseStatement: (db, courseId) => db.prepare(`DELETE FROM orders WHERE id IN (SELECT order_id FROM order_items WHERE course_id = ?) AND ${unfinished()}`).bind(courseId),

    // En la ficha de la persona, los cancelados sin cobro no salen: se encuentran en Pedidos con su correo.
    async forUser(db, userId) {
        const { results } = await db.prepare(`SELECT id, status, total_cents, currency, provider, provider_capture_id, capturing_at, created_at, paid_at FROM orders
            WHERE user_id = ? AND NOT (status = 'cancelled' AND ${unfinished()}) ORDER BY created_at DESC`).bind(userId).all();
        return results;
    },

    // Una fila por curso de los pedidos pagados o reembolsados de una persona.
    async purchaseLines(db, userId) {
        const { results } = await db.prepare(`SELECT o.id AS order_id, o.status, o.provider, o.paid_at, o.created_at, o.subtotal_cents, o.discount_cents, o.currency,
                i.course_id, i.price_cents
            FROM orders o JOIN order_items i ON i.order_id = o.id
            WHERE o.user_id = ? AND o.status IN ('paid', 'refunded') ORDER BY o.created_at, o.id, i.course_id`).bind(userId).all();
        return results;
    },

    // Filtros de Pedidos y de su descarga (orderListRequest en requests/lists.js). Sin estado, sin buscar y sin pedir los que
    // tienen notas, no salen los pagos sin terminar.
    filter: (data) => where([
        [!data.status && !data.q && !data.note, `NOT (${unfinished('o.')})`],
        [data.q, matchesWords(SEARCHED), words(data.q)], [SPECIAL[data.status], SPECIAL[data.status]], [data.status && !SPECIAL[data.status], 'o.status = ?', data.status],
        [data.provider, 'o.provider = ?', data.provider], [data.course, 'EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.course_id = ?)', data.course],
        [data.coupon, 'o.coupon_code = ?', data.coupon], [data.note, "coalesce(o.note, '') <> ''"], ...between(DATES[data.date] ?? DATES.created, data)
    ]),

    // `sums`: lo cobrado de verdad en todo lo que coincide (no solo en la página), por moneda.
    async search(db, { sort = 'recent', limit, offset, ...data }) {
        const { where: filter, binds } = Order.filter(data);
        const [rows, sums] = await db.batch([
            db.prepare(`SELECT o.*, u.full_name, u.email, (SELECT group_concat(title, ' · ') FROM order_items i WHERE i.order_id = o.id) AS items,
                    (SELECT group_concat(${TITLE_EN}, ' · ') FROM order_items i LEFT JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id) AS items_en
                FROM orders o JOIN users u ON u.id = o.user_id ${filter} ORDER BY ${SORTS[sort]}, o.id LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT o.currency, COUNT(*) AS orders, SUM(CASE WHEN o.status = 'paid' AND o.provider <> 'demo' THEN o.total_cents - o.refunded_cents ELSE 0 END) AS paid_cents
                FROM orders o JOIN users u ON u.id = o.user_id ${filter} GROUP BY o.currency`).bind(...binds)
        ]);
        return { rows: rows.results, total: sums.results.reduce((sum, row) => sum + row.orders, 0), sums: sums.results.map((row) => ({ currency: row.currency, orders: row.orders, paid: row.paid_cents / 100 })) };
    },

    // Ventas reales y de demostración, por separado (cifras del panel). A las reales se les resta lo devuelto en parte. `recent`: desde
    // `since`; `previous`: entre `before` y `since`, el periodo anterior con el que se compara.
    salesStatements: (db, since, before = since) => [
        db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents - refunded_cents), 0) AS total, COALESCE(SUM(CASE WHEN paid_at > ?1 THEN total_cents - refunded_cents ELSE 0 END), 0) AS recent,
                COUNT(CASE WHEN paid_at > ?1 THEN 1 END) AS recent_orders, COALESCE(SUM(CASE WHEN paid_at > ?2 AND paid_at <= ?1 THEN total_cents - refunded_cents ELSE 0 END), 0) AS previous,
                COUNT(CASE WHEN paid_at > ?2 AND paid_at <= ?1 THEN 1 END) AS previous_orders
            FROM orders WHERE status = 'paid' AND provider != 'demo'`).bind(since, before),
        db.prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS total FROM orders WHERE status = 'paid' AND provider = 'demo'")
    ],
    // Avance de quien compró en cada curso del pedido, y si ya tiene su certificado: decide si se puede reembolsar.
    async itemProgress(db, id) {
        const { results } = await db.prepare(`SELECT i.course_id, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = i.course_id AND l.status = 'published') AS lessons,
                (SELECT COUNT(*) FROM lesson_progress p JOIN lessons l ON l.course_id = p.course_id AND l.position = p.position AND l.status = 'published' WHERE p.user_id = o.user_id AND p.course_id = i.course_id) AS done,
                EXISTS (SELECT 1 FROM certificates c WHERE c.user_id = o.user_id AND c.course_id = i.course_id AND c.revoked_at IS NULL) AS certified
            FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.order_id = ?`).bind(id).all();
        return results;
    },

    // Por día de Costa Rica (UTC−6).
    dailyStatement: (db, since) => db.prepare("SELECT date(paid_at, '-6 hours') AS day, COUNT(*) AS orders, SUM(total_cents - refunded_cents) AS total FROM orders WHERE status = 'paid' AND provider != 'demo' AND paid_at > ? GROUP BY day ORDER BY day").bind(since),
    recentStatement: (db) => db.prepare(`SELECT o.id, o.user_id, o.status, o.total_cents, o.refunded_cents, o.currency, o.provider, o.provider_capture_id, o.capturing_at, o.created_at, u.full_name, u.email
        FROM orders o JOIN users u ON u.id = o.user_id WHERE NOT (${unfinished('o.')}) ORDER BY o.created_at DESC LIMIT 6`),

    // El pedido y sus líneas se guardan juntos (lote atómico). Con créditos, solo si el saldo alcanza en ese mismo
    // momento: dos pagos empezados a la vez no gastan los mismos. Tampoco se guarda si la persona ya tiene abierto otro con alguno de estos
    // cursos. Devuelve false si no se guardó.
    async create(db, order, buyer, items) {
        const [saved] = await db.batch([
            db.prepare(`INSERT INTO orders (id, user_id, subtotal_cents, discount_cents, total_cents, currency, coupon_code, provider, buyer_name, buyer_email, buyer_country,
                    credits_used, credits_value_cents, terms_version, terms_accepted_at)
                SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15 WHERE (?12 = 0 OR ${availableCredits('?2')} >= ?12)
                    AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = ?2 AND ${NOT_CHARGING} AND id IN (SELECT order_id FROM order_items WHERE course_id IN (SELECT value FROM json_each(?16))))`)
                .bind(order.id, order.user_id, order.subtotal_cents, order.discount_cents, order.total_cents, order.currency, order.coupon_code, order.provider, buyer.name, buyer.email, buyer.country,
                    order.credits_used ?? 0, order.credits_value_cents ?? 0, order.terms_version ?? null, order.terms_accepted_at ?? null, JSON.stringify(items.map((item) => item.course_id))),
            ...items.map((item) => db.prepare('INSERT INTO order_items (order_id, course_id, title, price_cents, extension) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?1)')
                .bind(order.id, item.course_id, item.title, item.price_cents, item.extension ? 1 : 0))
        ]);
        return saved.meta.changes > 0;
    },

    // Devuelve false si el pedido se canceló mientras PayPal creaba su orden (por ejemplo, desde otra pestaña).
    async setProviderOrder(db, id, providerOrderId) {
        const result = await db.prepare("UPDATE orders SET provider_order_id = ? WHERE id = ? AND status = 'pending'").bind(providerOrderId, id).run();
        return result.meta.changes > 0;
    },
    // Agrega una línea a la nota sin borrar lo que ya decía. Si esa línea ya está (PayPal repite sus avisos), no hace nada.
    addNote: (db, id, line) => db.prepare(`UPDATE orders SET note = CASE WHEN COALESCE(note, '') = '' THEN ?2 ELSE note || char(10) || ?2 END
        WHERE id = ?1 AND instr(COALESCE(note, ''), ?2) = 0`).bind(id, line).run(),

    // Los cambios de estado solo valen desde el estado esperado, así dos avisos simultáneos no se pisan.
    markFailedStatement: (db, id, note) => db.prepare("UPDATE orders SET status = 'failed', note = ? WHERE id = ? AND status = 'pending'").bind(note, id),
    markFailed: (db, id, note) => Order.markFailedStatement(db, id, note).run(),
    markInReview: (db, id, captureId, note) => db.prepare("UPDATE orders SET provider_capture_id = ?, note = ? WHERE id = ? AND status = 'pending'").bind(captureId, note, id).run(),
    cancelIfPending: (db, id) => db.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND ${NOT_CHARGING}`).bind(id).run(),
    // Se anota justo antes de pedir el cobro. Devuelve false si el pedido ya no está pendiente o si la persona tiene otro
    // cobro sin respuesta final con alguno de estos cursos: así dos pestañas no lo cobran dos veces.
    async claimCapture(db, id) {
        const result = await db.prepare(`UPDATE orders SET capturing_at = ?2 WHERE id = ?1 AND status = 'pending' AND NOT EXISTS (
            SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.user_id = orders.user_id AND o.id <> ?1 AND ${CHARGING}
                AND i.course_id IN (SELECT course_id FROM order_items WHERE order_id = ?1))`).bind(id, new Date().toISOString()).run();
        return result.meta.changes > 0;
    },
    // PayPal no cobró: el pedido se puede volver a intentar o cancelar.
    releaseCapture: (db, id) => db.prepare("UPDATE orders SET capturing_at = NULL WHERE id = ? AND status = 'pending'").bind(id).run(),
    // PayPal devolvió el dinero de un pedido sin entregar. Queda cerrado: un aviso de cobro atrasado ya no lo entrega.
    markReturnedStatement: (db, id, captureId, note) => db.prepare(`UPDATE orders SET status = 'refunded', refunded_at = ?2, provider_capture_id = COALESCE(?3, provider_capture_id), note = ?4
        WHERE id = ?1 AND status IN ('pending', 'cancelled', 'failed')`).bind(id, new Date().toISOString(), captureId, note),
    // Pasa el pedido a pagado solo desde el estado que se leyó (si otra llamada ya lo cambió, no hace nada).
    // Un pedido gratis con cupón, además, solo si al cupón le quedan usos.
    markPaidStatement: (db, id, from, paidAt, captureId) => db.prepare(`UPDATE orders SET status = 'paid', paid_at = ?, provider_capture_id = COALESCE(?, provider_capture_id)
        WHERE id = ? AND status = ? AND (provider <> 'free' OR coupon_code IS NULL
            OR EXISTS (SELECT 1 FROM coupons c WHERE c.code = orders.coupon_code AND (c.max_uses IS NULL OR c.used < c.max_uses)))`).bind(paidAt, captureId, id, from),
    // Pedidos abiertos de la persona con alguno de estos cursos, con la lista de sus cursos en orden.
    async openWithCourses(db, userId, courseIds) {
        const { results } = await db.prepare(`SELECT o.*, (SELECT json_group_array(course_id) FROM order_items WHERE order_id = o.id) AS courses,
            (SELECT json_group_array(course_id || ':' || price_cents) FROM order_items WHERE order_id = o.id) AS prices FROM orders o WHERE o.user_id = ? AND ${NOT_CHARGING}
            AND o.id IN (SELECT order_id FROM order_items WHERE course_id IN (${courseIds.map(() => '?').join(',')})) ORDER BY o.created_at DESC`).bind(userId, ...courseIds).all();
        return results.map((row) => ({ ...row, courses: JSON.parse(row.courses).sort().join(' '), prices: JSON.parse(row.prices).sort().join(' ') }));
    },
    // Al empezar otro pago se cancelan los que incluyen alguno de estos cursos y los que quedaron abiertos desde antes de
    // `before`, menos `keep` (el que se va a seguir usando). Con `credits`, también los que apartaron créditos para otros cursos.
    cancelPendingStatement: (db, userId, courseIds, { keep = '', before, credits = false }) => db.prepare(`UPDATE orders SET status = 'cancelled' WHERE user_id = ? AND id <> ? AND ${NOT_CHARGING}
        AND (created_at < ? OR (? AND credits_used > 0) OR id IN (SELECT order_id FROM order_items WHERE course_id IN (${courseIds.map(() => '?').join(',')})))`).bind(userId, keep, before, credits ? 1 : 0, ...courseIds),
    // Cobros de la persona sin respuesta final de PayPal que incluyen alguno de estos cursos.
    async chargesWithCourses(db, userId, courseIds) {
        const { results } = await db.prepare(`SELECT * FROM orders WHERE user_id = ? AND ${CHARGING}
            AND id IN (SELECT order_id FROM order_items WHERE course_id IN (${courseIds.map(() => '?').join(',')}))`).bind(userId, ...courseIds).all();
        return results;
    },
    // Los que llevan esperando desde antes de `before`, para preguntarle a PayPal. Pocos cada vez, porque cada uno son dos
    // consultas a PayPal, y al azar para que ninguno se quede siempre fuera.
    async staleCharges(db, before) {
        const { results } = await db.prepare(`SELECT * FROM orders WHERE provider = 'paypal' AND ${CHARGING} AND created_at < ? ORDER BY random() LIMIT 5`).bind(before).all();
        return results;
    },
    // Lo que PayPal lleva devuelto de un pedido que sigue pagado. Un aviso atrasado, con un monto menor, no lo baja.
    setPartialRefund: (db, id, cents) => db.prepare('UPDATE orders SET refunded_cents = MAX(refunded_cents, ?) WHERE id = ?').bind(cents, id).run(),
    // Al reembolsar desde el panel, si se decidió conservar el acceso (se guarda antes de avisar a PayPal).
    setKeepAccess: (db, id, keep) => db.prepare('UPDATE orders SET keep_access = ? WHERE id = ?').bind(keep ? 1 : 0, id).run(),
    markRefundedStatement: (db, id) => db.prepare("UPDATE orders SET status = 'refunded', refunded_at = ? WHERE id = ? AND status = 'paid'").bind(new Date().toISOString(), id),
    cancelAbandonedStatement: (db, before) => db.prepare(`UPDATE orders SET status = 'cancelled' WHERE ${NOT_CHARGING} AND created_at < ?`).bind(before),

    // Ingresos: una fila por curso de cada pedido pagado o reembolsado. Entran los que se pagaron en el rango y los que
    // se reembolsaron en él aunque se hubieran pagado antes: cada movimiento se cuenta en su propia fecha.
    async incomeLines(db, { fromIso, beforeIso }) {
        const { results } = await db.prepare(`SELECT o.id, o.status, o.provider, o.currency, o.created_at, o.paid_at, o.refunded_at, o.coupon_code,
                o.subtotal_cents, o.discount_cents, o.credits_value_cents, o.total_cents, o.refunded_cents, o.buyer_name, o.buyer_country, u.full_name, u.email,
                i.course_id, i.title, ${TITLE_EN} AS title_en, i.price_cents
            FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN order_items i ON i.order_id = o.id LEFT JOIN courses c ON c.id = i.course_id
            WHERE o.status IN ('paid', 'refunded') AND o.paid_at IS NOT NULL
                AND (((?1 IS NULL OR o.paid_at >= ?1) AND (?2 IS NULL OR o.paid_at < ?2))
                    OR ((?1 IS NULL OR o.refunded_at >= ?1) AND (?2 IS NULL OR o.refunded_at < ?2)))
            ORDER BY o.paid_at, o.id, i.course_id`).bind(fromIso, beforeIso).all();
        const orders = new Map();
        for (const row of results) {
            if (!orders.has(row.id)) {
                orders.set(row.id, {
                    id: row.id, status: row.status, provider: row.provider, currency: row.currency,
                    created_at: row.created_at, paid_at: row.paid_at, refunded_at: row.refunded_at, coupon_code: row.coupon_code,
                    full_name: row.buyer_name || row.full_name, email: row.email, buyer_country: row.buyer_country,
                    subtotal: row.subtotal_cents / 100, discount: row.discount_cents / 100, credits_value: row.credits_value_cents / 100, total: row.total_cents / 100, refunded: row.refunded_cents / 100, items: []
                });
            }
            if (row.course_id) orders.get(row.id).items.push({ course_id: row.course_id, title: row.title, title_en: row.title_en, price: row.price_cents / 100 });
        }
        return [...orders.values()];
    },

    serialize: money,
    serializeItem: (item) => ({ ...item, price: item.price_cents / 100 })
};
