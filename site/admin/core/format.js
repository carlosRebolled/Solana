import { saleOf } from '../../js/course-sale.js';

// Formato de datos para mostrar: escapar texto, dinero, fechas, duraciones y nombres de estados.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
export const money = (value, currency = 'USD') => (value === null || value === undefined ? '—' : `${currency} ${new Intl.NumberFormat('es', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)}`);
export const day = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(new Date(iso)) : '—');
export const when = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
export const duration = (seconds) => (seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—');
export const fileSize = (bytes) => (bytes > 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

// [texto, clase de color] de cada estado, rol o tipo.
export const STATUS = {
    draft: ['Borrador', ''], coming_soon: ['Próximamente', 'info'], presale: ['Early Bird (preventa)', 'info'], published: ['Disponible', 'ok'], archived: ['Archivado', 'warn'],
    pending: ['Pendiente', 'warn'], paid: ['Pagado', 'ok'], failed: ['Fallido', 'bad'], refunded: ['Reembolsado', 'bad'], cancelled: ['Cancelado', ''],
    new: ['Nuevo', 'warn'], read: ['Leído', 'info'], resolved: ['Resuelto', 'ok'],
    active: ['Activa', 'ok'], disabled: ['Desactivada', 'bad'],
    student: ['Estudiante', ''], editor: ['Editor', 'info'], admin: ['Administrador', 'ok']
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
export const PROVIDERS = { paypal: 'PayPal', demo: 'Demostración', manual: 'Manual', free: 'Gratis (cupón)' };
export const SOURCES = { purchase: 'Compra', admin: 'Dado por admin', scholarship: 'Beca', free: 'Gratis' };
export const KINDS = { pregunta: 'Pregunta', comentario: 'Comentario', queja: 'Queja', ayuda: 'Ayuda' };

export const badge = (key) => `<span class="adm-badge ${STATUS[key]?.[1] ?? ''}">${esc(STATUS[key]?.[0] ?? key)}</span>`;
