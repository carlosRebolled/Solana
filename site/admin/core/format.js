import { saleOf, schoolToday } from '../../js/course-sale.js';

// Formato de datos para mostrar: escapar texto, dinero, fechas, duraciones y nombres de estados.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
export const money = (value, currency = 'USD') => (value === null || value === undefined ? '—' : `${currency} ${new Intl.NumberFormat('es', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)}`);
export const day = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(new Date(iso)) : '—');
export const when = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
export const clock = (iso) => (iso ? new Intl.DateTimeFormat('es', { timeStyle: 'short' }).format(new Date(iso)) : '');
// «1 estudiante», «3 estudiantes».
export const plural = (total, one, many) => `${total} ${Number(total) === 1 ? one : many}`;

// Vencimiento de cupones y convenios: valen hasta el final del día elegido en Costa Rica (UTC−6). El
// servidor lo guarda en UTC, donde ya es el día siguiente; por eso para mostrarlo se vuelve a restar.
export const endOfDay = (date) => (date ? `${date}T23:59:59-06:00` : '');
export const schoolDay = (iso) => (iso ? schoolToday(new Date(iso)) : '');
// Aviso al guardar un código con una fecha que ya pasó: queda guardado, pero nadie lo puede usar.
export const expiryNote = (date) => (date && date < schoolToday() ? ' Ojo: la fecha de vencimiento ya pasó y el código no se puede usar.' : '');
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
export const dateText = (date) => (date ? new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : '—');

export const duration = (seconds) => (seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—');
export const fileSize = (bytes) => (bytes > 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

// [texto, clase de color] de cada estado, rol o tipo.
export const STATUS = {
    draft: ['Borrador', ''], coming_soon: ['Próximamente', 'info'], presale: ['Early Bird (preventa)', 'info'], published: ['Disponible', 'ok'], archived: ['Archivado', 'warn'],
    pending: ['Pendiente', 'warn'], paid: ['Pagado', 'ok'], failed: ['Fallido', 'bad'], refunded: ['Reembolsado', 'bad'], cancelled: ['Cancelado', ''],
    new: ['Nuevo', 'warn'], read: ['Leído', 'info'], resolved: ['Resuelto', 'ok'],
    active: ['Activa', 'ok'], disabled: ['Desactivada', 'bad'],
    // Los roles van sin color: no son un estado bueno ni malo.
    student: ['Estudiante', ''], editor: ['Colaborador', ''], admin: ['Administrador', '']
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

export const PROVIDERS = { paypal: 'PayPal', demo: 'Demostración', manual: 'Manual', free: 'Gratis (cupón)' };
export const SOURCES = { purchase: 'Compra', admin: 'Dado por admin', scholarship: 'Beca', free: 'Gratis' };
export const KINDS = { pregunta: 'Pregunta', comentario: 'Comentario', queja: 'Queja', ayuda: 'Ayuda' };

// Etiqueta de estado: un punto de color y su texto. `kind`: ok, warn, bad, info o nada (neutra).
export const pill = (text, kind = '') => `<span class="adm-badge${kind ? ` ${kind}` : ''}">${esc(text)}</span>`;
export const badge = (key) => pill(STATUS[key]?.[0] ?? key, STATUS[key]?.[1]);

// Estado de un pedido como hay que atenderlo: una devolución parcial sigue «pagada» en la base, y un pendiente puede ser un
// cobro que PayPal revisa o alguien que no terminó de pagar.
export function orderBadge(order) {
    if (order.status === 'paid' && order.refunded > 0) return pill('Reembolso parcial', 'warn');
    if (order.status !== 'pending') return badge(order.status);
    return order.provider_capture_id || order.capturing_at ? pill('PayPal lo está revisando', 'info') : pill('Pago sin terminar', 'warn');
}

// Iniciales de una persona para su círculo.
export const initials = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean).map((part) => [...part][0]).slice(0, 2).join('').toUpperCase() || '?';
// Un correo largo se parte antes de la arroba y no a media palabra.
export const emailText = (email) => esc(email).replace('@', '<wbr>@');

// «Chrome en Windows» a partir del texto técnico del navegador. El orden importa: Edge y Opera también dicen «Chrome».
const BROWSERS = [['Edg', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser', 'Samsung Internet'], ['Firefox', 'Firefox'], ['FxiOS', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Safari', 'Safari']];
const SYSTEMS = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['CrOS', 'Chromebook'], ['Mac OS X', 'Mac'], ['Linux', 'Linux']];
export function deviceName(agent) {
    const find = (list) => list.find(([mark]) => String(agent ?? '').includes(mark))?.[1];
    const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
    return browser && system ? `${browser} en ${system}` : browser ?? system ?? 'Navegador desconocido';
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
    const [text, kind] = { inactive: ['Inactivo', ''], expired: ['Vencido', 'warn'], full: [full, 'warn'], expiring: ['Activo, por vencer', 'warn'], active: ['Activo', 'ok'] }[codeState(code, limit)];
    return pill(text, kind);
}
