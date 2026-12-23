// Exportaciones CSV del panel: qué permiso exige cada una, el nombre de su archivo, sus columnas, sus tablas, su orden y sus
// filtros (los mismos de la lista). Una columna es su nombre, o [encabezado, de dónde sale].
import { User } from './User.js';
import { Order } from './Order.js';
import { CourseLead, ENROLLED } from './CourseLead.js';
import { Enrollment, STUDENTS } from './Enrollment.js';
import { Agreement, REDEMPTIONS } from './Agreement.js';
import { where } from './search.js';

function report({ ability, file, columns, tables, order, filter = () => where([]) }) {
    const list = columns.map((column) => (Array.isArray(column) ? column : [column, column]));
    return { ability, file, columns: list.map(([name]) => name), sql: `SELECT ${list.map(([name, value]) => `${value} AS "${name}"`).join(', ')} FROM ${tables}`, order, filter };
}
// Columnas de la tabla `alias`, con su mismo nombre.
const from = (alias, ...names) => names.map((name) => [name, `${alias}.${name}`]);
const dollars = (name) => [name, `o.${name}_cents / 100.0`];
const SOURCE = "CASE s.source WHEN 'purchase' THEN 'Compra' WHEN 'admin' THEN 'Dado por el equipo' WHEN 'scholarship' THEN 'Beca' WHEN 'free' THEN 'Gratis' ELSE s.source END";
// Avance en el curso y certificado (vacío si no tiene o si se anuló).
const PROGRESS = [['Clases completadas', 's.done'], ['Clases del curso', 's.lessons'], ['Última clase', 's.last_at'], ['Certificado', 'CASE WHEN s.revoked_at IS NULL THEN s.folio END']];

export const EXPORTS = {
    users: report({ ability: 'users', file: 'personas', tables: 'users u', order: 'u.created_at', filter: User.filter,
        columns: from('u', 'id', 'email', 'full_name', 'first_name', 'last_name', 'role', 'status', 'country', 'phone', 'profession', 'education_level', 'language', 'marketing_opt_in',
            'terms_version', 'terms_accepted_at', 'adult_confirmed_at', 'created_at', 'last_login_at') }),
    orders: report({ ability: 'sales', file: 'pedidos', tables: 'orders o JOIN users u ON u.id = o.user_id', order: 'o.created_at', filter: Order.filter,
        columns: [...from('o', 'id', 'status', 'provider'), ['email', 'u.email'], ...from('o', 'buyer_name', 'buyer_country'), dollars('subtotal'), dollars('discount'), dollars('total'),
            ...from('o', 'currency', 'coupon_code', 'provider_capture_id', 'created_at', 'paid_at', 'refunded_at'), ['courses', "(SELECT group_concat(course_id, ' ') FROM order_items i WHERE i.order_id = o.id)"],
            ...from('o', 'credits_used'), dollars('credits_value'), dollars('refunded'), ...from('o', 'terms_version', 'terms_accepted_at')] }),
    // Los accesos de las personas que coinciden con los filtros de Personas.
    enrollments: report({ ability: 'users', file: 'accesos', tables: 'enrollments e JOIN users u ON u.id = e.user_id', order: 'e.granted_at', filter: User.filter,
        columns: [...from('u', 'email', 'full_name'), ...from('e', 'course_id', 'source', 'order_id', 'granted_at')] }),
    // Interesados («Avísame»), con encabezados claros para importarlos en otra herramienta (por ejemplo, un CRM). Solo
    // quien aceptó novedades puede recibir otros mensajes además del aviso de su curso.
    leads: report({ ability: 'leads', file: 'interesados', tables: 'course_leads l JOIN courses c ON c.id = l.course_id', order: 'l.created_at', filter: CourseLead.filter,
        columns: [['Fecha', 'l.created_at'], ['Nombre', 'l.name'], ['Correo', 'l.email'], ['Teléfono', 'l.phone'], ['Curso', 'c.title_es'], ['Identificador del curso', 'l.course_id'],
            ['Idioma', "CASE l.language WHEN 'en' THEN 'Inglés' ELSE 'Español' END"], ['Tiene cuenta', "CASE WHEN l.user_id IS NULL THEN 'No' ELSE 'Sí' END"], ['Aceptó que lo contacten', 'l.consent_at'],
            ['Acepta novedades', "CASE WHEN l.marketing_opt_in THEN 'Sí' ELSE 'No' END"], ['Avisado', 'l.notified_at'], ['Antes escribió como', 'l.previous_contact'],
            ['Ya tiene el curso', `CASE WHEN ${ENROLLED} THEN 'Sí' ELSE 'No' END`]] }),
    // Los filtros de los mensajes los aplica su modelo (ver exportRows).
    feedback: report({ ability: 'feedback', file: 'mensajes', tables: 'feedback', order: 'created_at', columns: ['created_at', 'kind', 'status', 'topic', 'reference', 'name', 'email', 'page', 'message', 'admin_note'] }),
    // Estudiantes de un curso (`course`), con su avance.
    students: report({ ability: 'users', file: 'estudiantes', tables: STUDENTS, order: 's.granted_at', columns: [['Nombre', 's.full_name'], ['Correo', 's.email'], ...PROGRESS.slice(0, 3), ['Acceso desde', 's.granted_at'], ['Origen', SOURCE], PROGRESS[3]],
        filter(data) { const { where: filter, binds } = Enrollment.studentFilter(data); return { where: filter, binds: [data.course, ...binds] }; } }),
    // Becas usadas: todas, o las de un convenio (`agreement`).
    scholarships: report({ ability: 'sales', file: 'becas', tables: REDEMPTIONS, order: 's.redeemed_at', filter: Agreement.redemptionFilter,
        columns: [['Institución', 's.institution'], ['Código', 's.code'], ['Nombre', 's.full_name'], ['Correo', 's.email'], ['Curso', 'coalesce(s.course_title, s.course_id)'], ['Beca usada', 's.redeemed_at'], ...PROGRESS] })
};

export const Report = {
    async rows(db, kind, filters = {}) {
        const { sql, order, filter } = EXPORTS[kind];
        const { where: used, binds } = filter(filters);
        const { results } = await db.prepare(`${sql} ${used} ORDER BY ${order}`).bind(...binds).all();
        return results;
    }
};
