// Modelo de ventas: pedidos, reembolsos y cupones.
import { request, id, query } from './api.js';

export const Orders = {
    search: ({ q, status, page }) => request('GET', `/api/admin/orders${query({ q, status, page })}`),
    find: (orderId) => request('GET', `/api/admin/orders/${id(orderId)}`),
    refund: (orderId, data) => request('POST', `/api/admin/orders/${id(orderId)}/refund`, data)
};

export const Coupons = {
    all: async () => (await request('GET', '/api/admin/coupons')).coupons,
    save: (coupon, data) => request(coupon ? 'PUT' : 'POST', coupon ? `/api/admin/coupons/${id(coupon.code)}` : '/api/admin/coupons', data),
    remove: (code) => request('DELETE', `/api/admin/coupons/${id(code)}`)
};
