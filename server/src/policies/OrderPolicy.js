// Una persona solo puede ver, pagar o cancelar sus propios pedidos. Un pedido ajeno responde igual
// que uno inexistente para no revelar qué números existen.
import { notFound } from '../lib/http.js';
import { Order } from '../models/Order.js';

export async function findOwnOrder(env, user, id) {
    const order = await Order.find(env.DB, id);
    if (!order || order.user_id !== user.id) throw notFound('Pedido no encontrado.');
    return order;
}
