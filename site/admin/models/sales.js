// Modelo de ventas: pedidos, reembolsos y cupones.
import { request, id, query, paged } from './api.js';

export const Orders = {
    search: ({ q, status, page }) => paged((number) => request('GET', `/api/admin/orders${query({ q, status, page: number })}`), page),
    find: (orderId) => request('GET', `/api/admin/orders/${id(orderId)}`),
    refund: (orderId, data) => request('POST', `/api/admin/orders/${id(orderId)}/refund`, data)
};

// Pagos para el Excel de ingresos (fechas AAAA-MM-DD opcionales).
export const Income = {
    get: ({ from, to }) => request('GET', `/api/admin/income${query(Object.fromEntries(Object.entries({ from, to }).filter(([, value]) => value)))}`)
};

export const Coupons = {
    all: async () => (await request('GET', '/api/admin/coupons')).coupons,
    save: (coupon, data) => request(coupon ? 'PUT' : 'POST', coupon ? `/api/admin/coupons/${id(coupon.code)}` : '/api/admin/coupons', data),
    remove: (code) => request('DELETE', `/api/admin/coupons/${id(code)}`)
};

export const Agreements = {
    all: async () => (await request('GET', '/api/admin/agreements')).agreements,
    find: (agreementId) => request('GET', `/api/admin/agreements/${id(agreementId)}`),
    save: (agreement, data) => request(agreement ? 'PUT' : 'POST', agreement ? `/api/admin/agreements/${id(agreement.id)}` : '/api/admin/agreements', data),
    remove: (agreementId) => request('DELETE', `/api/admin/agreements/${id(agreementId)}`)
};

// Anular un certificado o volver a darlo por válido.
export const Certificates = {
    setRevoked: (folio, revoked) => request('PUT', `/api/admin/certificates/${id(folio)}`, { revoked })
};
