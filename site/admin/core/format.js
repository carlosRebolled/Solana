import { saleOf, schoolToday } from '../../js/course-sale.js';
import { tr, locale } from './language.js';

// Formato de datos para mostrar: escapar texto, dinero, fechas, duraciones y nombres de estados.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
export const money = (value, currency = 'USD') => (value === null || value === undefined ? '—' : `${value < 0 ? '−' : ''}$${new Intl.NumberFormat(locale(), { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(Math.abs(value))}\u00a0${currency}`);
export const day = (iso) => (iso ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(iso)) : '—');
export const when = (iso) => (iso ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
export const clock = (iso) => (iso ? new Intl.DateTimeFormat(locale(), { timeStyle: 'short' }).format(new Date(iso)) : '');
// «1 estudiante», «3 estudiantes»: plural(total, ...tr(['estudiante', 'estudiantes'], ['student', 'students'])).
export const plural = (total, one, many) => `${total} ${Number(total) === 1 ? one : many}`;

// Vencimiento de cupones y convenios: valen hasta el final del día elegido en Costa Rica (UTC−6). El
// servidor lo guarda en UTC, donde ya es el día siguiente; por eso para mostrarlo se vuelve a restar.
export const endOfDay = (date) => (date ? `${date}T23:59:59-06:00` : '');
export const schoolDay = (iso) => (iso ? schoolToday(new Date(iso)) : '');
// Aviso al guardar un código con una fecha que ya pasó: queda guardado, pero nadie lo puede usar.
export const expiryNote = (date) => (date && date < schoolToday() ? tr(' Ojo: la fecha de vencimiento ya pasó y el código no se puede usar.', ' Note: the expiry date has already passed, so the code can’t be used.') : '');
// Último día de un plazo en días hábiles (de lunes a viernes; los feriados no se descuentan), según el día en Costa Rica.
export function businessDaysAfter(iso, days) {
    const date = new Date(`${schoolDay(iso)}T00:00:00Z`);
    for (let left = days; left > 0;) {
        date.setUTCDate(date.getUTCDate() + 1);
        if (date.getUTCDay() % 6) left -= 1;
    }
    return date.toISOString().slice(0, 10);
}
// Fecha sin hora («2026-12-31») → «31 dic 2026», igual en cualquier zona horaria.
export const dateText = (date) => (date ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : '—');

export const duration = (seconds) => (seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—');
export const fileSize = (bytes) => (bytes > 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

// [texto, clase de color] de cada estado, rol o tipo.
export const STATUS = {
    draft: [tr('Borrador', 'Draft'), ''], coming_soon: [tr('Próximamente', 'Coming soon'), 'info'], presale: [tr('Early Bird (preventa)', 'Early Bird (presale)'), 'info'], published: [tr('Disponible', 'Available'), 'ok'], archived: [tr('Archivado', 'Archived'), 'warn'],
    pending: [tr('Pendiente', 'Pending'), 'warn'], paid: [tr('Pagado', 'Paid'), 'ok'], failed: [tr('Fallido', 'Failed'), 'bad'], refunded: [tr('Reembolsado', 'Refunded'), 'bad'], cancelled: [tr('Cancelado', 'Canceled'), ''],
    new: [tr('Nuevo', 'New'), 'warn'], read: [tr('Leído', 'Read'), 'info'], resolved: [tr('Resuelto', 'Resolved'), 'ok'],
    active: [tr('Activa', 'Active'), 'ok'], disabled: [tr('Desactivada', 'Deactivated'), 'bad'],
    // Los roles van sin color: no son un estado bueno ni malo.
    student: [tr('Estudiante', 'Student'), ''], editor: [tr('Colaborador', 'Collaborator'), ''], admin: [tr('Administrador', 'Administrator'), '']
};
export const COURSE_STATUSES = ['draft', 'coming_soon', 'presale', 'published', 'archived'].map((key) => [key, STATUS[key][0]]);

// Estado del curso tal como se ve en el sitio hoy: un Early Bird cuya fecha de lanzamiento llegó ya
// está «Disponible» (published), aunque en la base siga guardado como Próximamente con precio anticipado.
export function courseState(course, now = new Date()) {
    const sale = saleOf(course, now);
    if (sale.state === 'presale') return 'presale';
    if (course.status === 'coming_soon') return sale.state === 'available' ? 'published' : 'coming_soon';
    return course.status;
}
// La rebaja de un pedido (`discount`) junta lo del cupón y lo que se pagó con créditos: esta es la parte del cupón.
export const couponDiscount = (order) => Math.round(((Number(order.discount) || 0) - (Number(order.credits_value) || 0)) * 100) / 100;

export const PROVIDERS = { paypal: 'PayPal', demo: tr('Demostración', 'Demo'), manual: tr('Manual', 'Manual'), free: tr('Gratis (cupón)', 'Free (coupon)') };
export const SOURCES = { purchase: tr('Compra', 'Purchase'), admin: tr('Dado por admin', 'Given by the team'), scholarship: tr('Beca', 'Scholarship'), free: tr('Gratis', 'Free'), organization: tr('De su organización', 'From their organization') };
export const KINDS = { pregunta: tr('Pregunta', 'Question'), comentario: tr('Comentario', 'Comment'), queja: tr('Queja', 'Complaint'), ayuda: tr('Ayuda', 'Help') };

// Etiqueta de estado: un punto de color y su texto. `kind`: ok, warn, bad, info o nada (neutra).
export const pill = (text, kind = '') => `<span class="adm-badge${kind ? ` ${kind}` : ''}">${esc(text)}</span>`;
export const badge = (key) => pill(STATUS[key]?.[0] ?? key, STATUS[key]?.[1]);

// Estado de un pedido como hay que atenderlo: una devolución parcial sigue «pagada» en la base, y un pendiente puede ser un
// cobro que PayPal revisa o alguien que abrió la página de pago y no pagó (no es una venta ni una deuda: va sin color).
export function orderBadge(order) {
    if (order.status === 'paid' && order.refunded > 0) return pill(tr('Reembolso parcial', 'Partial refund'), 'warn');
    if (order.status !== 'pending') return badge(order.status);
    return order.provider_capture_id || order.capturing_at ? pill(tr('PayPal lo está revisando', 'PayPal is reviewing it'), 'info') : pill(tr('Sin terminar', 'Not finished'));
}

// Iniciales de una persona para su círculo.
export const initials = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean).map((part) => [...part][0]).slice(0, 2).join('').toUpperCase() || '?';
// Un correo largo se parte antes de la arroba y no a media palabra.
export const emailText = (email) => esc(email).replace('@', '<wbr>@');

// «Chrome en Windows» o «Chrome on Windows», a partir del texto técnico del navegador. El orden importa: Edge y Opera también dicen «Chrome».
const BROWSERS = [['Edg', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser', 'Samsung Internet'], ['Firefox', 'Firefox'], ['FxiOS', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Safari', 'Safari']];
const SYSTEMS = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['CrOS', 'Chromebook'], ['Mac OS X', 'Mac'], ['Linux', 'Linux']];
export function deviceName(agent) {
    const find = (list) => list.find(([mark]) => String(agent ?? '').includes(mark))?.[1];
    const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
    return browser && system ? tr(`${browser} en ${system}`, `${browser} on ${system}`) : browser ?? system ?? tr('Navegador desconocido', 'Unknown browser');
}

// Estado de un código (cupón o convenio): inactive, expired, full, expiring (vence en 7 días o menos) o active. Lo usan la
// etiqueta y los filtros de la lista, para que nunca digan cosas distintas.
export function codeState({ active, expires_at: expires, used = 0 }, limit, now = Date.now()) {
    if (!active) return 'inactive';
    const left = expires ? Date.parse(expires) - now : Infinity;
    if (left < 0) return 'expired';
    if (limit && used >= limit) return 'full';
    return left <= 7 * 864e5 ? 'expiring' : 'active';
}

// Etiqueta de un código. «Activo» solo si de verdad se puede usar hoy: `limit` son los
// usos o becas que da (vacío = sin límite) y `full`, lo que se dice cuando ya no quedan.
export function codeBadge(code, limit, full) {
    const [text, kind] = { inactive: [tr('Inactivo', 'Inactive'), ''], expired: [tr('Vencido', 'Expired'), 'warn'], full: [full, 'warn'], expiring: [tr('Activo, por vencer', 'Active, expiring soon'), 'warn'], active: [tr('Activo', 'Active'), 'ok'] }[codeState(code, limit)];
    return pill(text, kind);
}
