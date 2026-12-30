// Validación de compras, cupones y reembolsos.
import { badRequest } from '../lib/http.js';
import { text, optionalText, email, oneOf, integer, numeric, bool, onOff, priceToCents, isoDate } from '../lib/validate.js';
import { GOALS } from '../../../site/js/income-goals.js';
import { isMonth } from '../../../site/js/months.js';
import { TERMS_VERSION } from '../config/legal.js';
import { COUPON_KINDS, normalizeCode } from '../models/Coupon.js';

// Las condiciones se aceptan una vez: si la cuenta ya tiene las vigentes no hace falta la casilla, y el pedido guarda la versión y
// la fecha de la cuenta (startCheckout). Si no las tiene, la casilla es obligatoria.
export function checkoutRequest(body, user) {
    const acceptTerms = body.acceptTerms === true;
    if (!acceptTerms && user.terms_version !== TERMS_VERSION) throw badRequest('Debes aceptar las condiciones de uso para pagar.', { field: 'acceptTerms' });
    return {
        method: oneOf(body.method, ['paypal', 'demo'], { field: 'method', fallback: 'paypal' }),
        buyer: {
            name: text(body.buyer?.name ?? user.full_name, { field: 'name', min: 2, max: 100, required: true }),
            email: email(body.buyer?.email ?? user.email),
            country: optionalText(body.buyer?.country, { field: 'country', max: 2 })?.toUpperCase() ?? user.country ?? null
        },
        courses: body.courses,
        coupon: body.coupon,
        // Usar los créditos de la cuenta (el servidor decide cuántos, con el tope del panel).
        useCredits: bool(body.useCredits),
        acceptTerms,
        // Pide un pedido nuevo aunque haya uno igual abierto (el formulario de PayPal no se pudo volver a abrir).
        fresh: body.fresh === true,
        // Total que la persona vio en la página, en centavos (opcional): si ya no es ese, no se cobra.
        expectedTotal: priceToCents(body.expectedTotal, { field: 'expectedTotal' })
    };
}

// Lista de cursos del carrito: sin repetidos y como máximo 25.
export function cartIds(courseIds) {
    const ids = Array.isArray(courseIds) ? [...new Set(courseIds.filter((id) => typeof id === 'string').map((id) => id.trim()).filter(Boolean))].slice(0, 25) : [];
    if (!ids.length) throw badRequest('El carrito está vacío.');
    return ids;
}

export function couponCheckRequest(body) {
    const code = text(body.code, { field: 'code', max: 40 });
    if (!code) throw badRequest('Escribe un código.', { field: 'code' });
    return code;
}

// Sin el texto en español se usa el de inglés. Sin el de inglés queda vacío: el pago ya muestra el español (site/js/pago.js).
export function couponRequest(body) {
    const kind = oneOf(body.kind, COUPON_KINDS, { field: 'kind' });
    const value = kind === 'percent' ? integer(body.value, { field: 'value', min: 1, max: 100 }) : priceToCents(body.value, { field: 'value' });
    if (!value) throw badRequest('El descuento debe ser mayor que cero.', { field: 'value' });
    const label_en = text(body.label_en, { field: 'label_en', max: 120 });
    return {
        kind, value,
        label_es: text(body.label_es, { field: 'label_es', max: 120 }) || label_en,
        label_en,
        active: onOff(body.active, { field: 'active' }),
        max_uses: integer(body.max_uses, { field: 'max_uses', min: 1, max: 1000000, nullable: true }),
        expires_at: isoDate(body.expires_at, { field: 'expires_at' })
    };
}

export function couponCodeRequest(body) {
    const code = normalizeCode(text(body.code, { field: 'code', min: 3, max: 40, required: true }));
    if (!/^[A-Z0-9_-]+$/.test(code)) throw badRequest('El código solo admite letras, números, guiones y guion bajo.', { field: 'code' });
    return code;
}

export const refundRequest = (body) => ({
    recordOnly: bool(body.recordOnly),
    revoke: body.revoke !== false,
    note: optionalText(body.note, { field: 'note', max: 500 })
});

// Rango del reporte de ingresos: fechas AAAA-MM-DD opcionales; «hasta» incluye ese día completo. Son días de Costa Rica (UTC−6).
// Sin fechas se entregan todos los pagos.
// Metas del mes, en dólares. Vacía, ese renglón no tiene meta.
export const goalsRequest = (body) => Object.fromEntries(GOALS.map(([key]) => [key, body[key] === '' || body[key] === null || body[key] === undefined ? null : priceToCents(body[key], { field: key })]));
export function monthParam(value) {
    if (!isMonth(value)) throw badRequest('Ese mes no es válido.', { field: 'month' });
    return value;
}

export function incomeRequest(url) {
    const read = (name) => {
        const value = (url.searchParams.get(name) ?? '').trim();
        if (!value) return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw badRequest('Escribe la fecha como año-mes-día, por ejemplo 2026-01-31.', { field: name });
        return value;
    };
    const from = read('from');
    const to = read('to');
    if (from && to && from > to) throw badRequest('La fecha «desde» no puede ser después de «hasta».', { field: 'from' });
    const nextDay = to && new Date(Date.parse(`${to}T06:00:00Z`) + 86400000).toISOString();
    return { from, to, fromIso: from ? `${from}T06:00:00.000Z` : null, beforeIso: nextDay };
}

// ---------- Convenios de becas ----------

// Código de beca: como los cupones (mayúsculas, sin espacios). Vacío al crear = se genera uno.
export function agreementCodeRequest(body) {
    const raw = text(body.code, { field: 'code', max: 40 });
    if (!raw) return null;
    const code = normalizeCode(raw);
    if (code.length < 4 || !/^[A-Z0-9_-]+$/.test(code)) throw badRequest('El código debe tener al menos 4 letras o números (se admiten guiones).', { field: 'code' });
    return code;
}

function seatsOf(value) {
    const seats = numeric(value);
    if (!Number.isInteger(seats) || seats < 1 || seats > 10000) throw badRequest('Escribe cuántas becas da el convenio (de 1 a 10 000).', { field: 'seats' });
    return seats;
}

export function agreementRequest(body) {
    const courses = body.courses === undefined || body.courses === null ? [] : body.courses;
    if (!Array.isArray(courses) || courses.length > 100 || !courses.every((id) => typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id))) {
        throw badRequest('La lista de cursos no es válida.', { field: 'courses' });
    }
    return {
        institution: text(body.institution, { field: 'institution', min: 2, max: 120, required: true }),
        contact: optionalText(body.contact, { field: 'contact', max: 200 }),
        courses: JSON.stringify([...new Set(courses)]),
        seats: seatsOf(body.seats),
        active: onOff(body.active, { field: 'active' }),
        expires_at: isoDate(body.expires_at, { field: 'expires_at' }),
        notes: optionalText(body.notes, { field: 'notes', max: 1000 })
    };
}

// Lo que manda la persona para usar su beca.
export function scholarshipRequest(body) {
    const code = normalizeCode(text(body.code, { field: 'code', max: 40 }));
    if (!code) throw badRequest('Escribe el código de beca que te dio tu colegio.', { field: 'code' });
    const course = text(body.course, { field: 'course', max: 80 });
    if (!course) throw badRequest('Elige el curso.', { field: 'course' });
    return { code, course };
}
