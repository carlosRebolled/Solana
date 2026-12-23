// Ventas desde el panel: cupones, pedidos y reembolsos. Solo administradores.
import { json, readJson, notFound, conflict } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { ensureUnchanged } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Coupon } from '../../models/Coupon.js';
import { Order } from '../../models/Order.js';
import { refundFromPanel } from '../../services/OrderService.js';
import { couponRequest, couponCodeRequest, refundRequest, incomeRequest } from '../../requests/sales.js';
import { pageRequest } from '../../requests/site.js';
import { orderListRequest } from '../../requests/lists.js';
import { noteInEnglish } from '../../views/messages.js';

// ---------- Cupones ----------

export async function coupons(request, env) {
    await authorize(env, request, 'sales');
    return json({ coupons: (await Coupon.all(env.DB)).map(Coupon.serialize) });
}

// POST crea (el código va en el cuerpo); PUT /:code edita. El código no cambia.
export async function saveCoupon(request, env, params) {
    const user = await authorize(env, request, 'sales');
    const body = await readJson(request);
    const data = couponRequest(body);
    if (params.code) {
        const current = await Coupon.find(env.DB, params.code);
        if (current) ensureUnchanged(body.before, Coupon.serialize(current), Coupon.serialize(data), Object.keys(data));
        if (!(await Coupon.update(env.DB, params.code, data))) throw notFound('Cupón no encontrado.');
        await audit(env, request, user, 'coupon.update', params.code, data);
        return json({ ok: true });
    }
    const code = couponCodeRequest(body);
    if (await Coupon.exists(env.DB, code)) throw conflict('Ese código ya existe.', { field: 'code' });
    await Coupon.create(env.DB, code, data);
    await audit(env, request, user, 'coupon.create', code, data);
    return json({ code }, { status: 201 });
}

// Un cupón que ya se usó no se borra (los pedidos lo nombran): se desactiva.
export async function destroyCoupon(request, env, { code }) {
    const user = await authorize(env, request, 'sales');
    if (!(await Coupon.exists(env.DB, code))) throw notFound('Cupón no encontrado.');
    if (await Order.countWithCoupon(env.DB, code)) {
        await Coupon.disable(env.DB, code);
        await audit(env, request, user, 'coupon.disable', code);
        return json({ ok: true, disabled: true });
    }
    await Coupon.delete(env.DB, code);
    await audit(env, request, user, 'coupon.delete', code);
    return json({ ok: true });
}

// ---------- Pedidos ----------

// Un pedido como lo muestra el panel. La nota trae lo que anotó el servidor, en español, y lo que escribió el equipo: en
// `note_en`, las líneas del servidor van en inglés y las demás quedan como están.
const shown = (order) => ({ ...Order.serialize(order), note_en: order.note ? noteInEnglish(order.note) : null });

export async function orders(request, env) {
    await authorize(env, request, 'sales');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, total, sums } = await Order.search(env.DB, { ...orderListRequest(url), ...page });
    return json({ orders: rows.map(shown), total, sums, page: page.page, pageSize: page.pageSize });
}

// Datos para el Excel de ingresos (el archivo se arma en el navegador). Solo administradores.
export async function income(request, env) {
    const user = await authorize(env, request, 'sales');
    const range = incomeRequest(new URL(request.url));
    const orders = await Order.incomeLines(env.DB, range);
    await audit(env, request, user, 'export', 'income', { rows: orders.length, from: range.from, to: range.to });
    return json({ from: range.from, to: range.to, orders });
}

export async function showOrder(request, env, { id }) {
    await authorize(env, request, 'sales');
    const order = await Order.findWithBuyer(env.DB, id);
    if (!order) throw notFound('Pedido no encontrado.');
    return json({ order: shown(order), items: (await Order.itemsWithProgress(env.DB, id)).map(Order.serializeItem) });
}

export async function refund(request, env, { id }) {
    const admin = await authorize(env, request, 'sales');
    const data = refundRequest(await readJson(request));
    const { paypalRefundId } = await refundFromPanel(env, id, data);
    await audit(env, request, admin, 'order.refund', id, { revoke: data.revoke, paypal: paypalRefundId, recordOnly: data.recordOnly });
    return json({ ok: true, paypalRefund: paypalRefundId });
}
