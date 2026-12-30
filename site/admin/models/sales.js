// Modelo de ventas: pedidos, reembolsos y cupones.
import { request, id, query, paged } from './api.js';
import { used } from '../core/filters.js';

export const Orders = {
    // Los filtros están en orderListRequest (server/src/requests/lists.js). Trae también `sums`: lo cobrado, por moneda.
    search: ({ page, ...filters }) => paged((number) => request('GET', `/api/admin/orders${query({ ...used(filters), page: number })}`), page),
    find: (orderId) => request('GET', `/api/admin/orders/${id(orderId)}`),
    refund: (orderId, data) => request('POST', `/api/admin/orders/${id(orderId)}/refund`, data)
};

// Pagos para el Excel de ingresos (fechas AAAA-MM-DD opcionales).
export const Income = {
    get: ({ from, to }) => request('GET', `/api/admin/income${query(Object.fromEntries(Object.entries({ from, to }).filter(([, value]) => value)))}`)
};

// Ingresos de un mes («2026-12») contra sus metas.
export const Goals = {
    of: (month) => request('GET', `/api/admin/goals${query({ month })}`),
    save: (month, data) => request('PUT', `/api/admin/goals/${id(month)}`, data)
};

export const Coupons = {
    all: async () => (await request('GET', '/api/admin/coupons')).coupons,
    // `before`: lo que mostraba el formulario. Si otra persona lo cambió mientras tanto, el servidor avisa y no guarda encima.
    save: (coupon, data) => (coupon ? request('PUT', `/api/admin/coupons/${id(coupon.code)}`, { ...data, before: coupon }) : request('POST', '/api/admin/coupons', data)),
    remove: (code) => request('DELETE', `/api/admin/coupons/${id(code)}`)
};

export const Agreements = {
    all: async () => (await request('GET', '/api/admin/agreements')).agreements,
    find: (agreementId) => request('GET', `/api/admin/agreements/${id(agreementId)}`),
    save: (agreement, data) => (agreement ? request('PUT', `/api/admin/agreements/${id(agreement.id)}`, { ...data, before: agreement }) : request('POST', '/api/admin/agreements', data)),
    remove: (agreementId) => request('DELETE', `/api/admin/agreements/${id(agreementId)}`)
};

// Anular un certificado o volver a darlo por válido.
export const Certificates = {
    setRevoked: (folio, revoked) => request('PUT', `/api/admin/certificates/${id(folio)}`, { revoked })
};
