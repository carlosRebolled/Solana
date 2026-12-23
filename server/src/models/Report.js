// Exportaciones CSV del panel: qué permiso exige cada una, el nombre de su archivo, sus columnas, sus tablas, su orden y sus
// filtros (los mismos de la lista). Una columna es su nombre, o [encabezado, de dónde sale, encabezado en inglés, de dónde sale
// en inglés]; lo que no trae versión en inglés es igual en los dos idiomas.
import { User } from './User.js';
import { Order } from './Order.js';
import { CourseLead, ENROLLED } from './CourseLead.js';
import { Enrollment, STUDENTS } from './Enrollment.js';
import { Agreement, REDEMPTIONS } from './Agreement.js';
import { where } from './search.js';

function report({ ability, files, columns, tables, order, filter = () => where([]) }) {
    const version = (file, pick) => {
        const list = columns.map((column) => pick(...(Array.isArray(column) ? column : [column, column])));
        return { file, columns: list.map(([name]) => name), sql: `SELECT ${list.map(([name, value]) => `${value} AS "${name}"`).join(', ')} FROM ${tables}` };
    };
    const es = version(files[0], (name, value) => [name, value]);
    const en = version(files[1], (name, value, english = name, valueEn = value) => [english, valueEn]);
    return { ability, order, filter, columns: es.columns, es, en };
}
// Columnas de la tabla `alias`, con su mismo nombre.
const from = (alias, ...names) => names.map((name) => [name, `${alias}.${name}`]);
const dollars = (name) => [name, `o.${name}_cents / 100.0`];
const source = (purchase, admin, scholarship, free) => `CASE s.source WHEN 'purchase' THEN '${purchase}' WHEN 'admin' THEN '${admin}' WHEN 'scholarship' THEN '${scholarship}' WHEN 'free' THEN '${free}' ELSE s.source END`;
// Columna de sí o no: encabezado en español, condición y encabezado en inglés.
const yesNo = (name, condition, english) => [name, `CASE WHEN ${condition} THEN 'Sí' ELSE 'No' END`, english, `CASE WHEN ${condition} THEN 'Yes' ELSE 'No' END`];
// Avance en el curso y certificado (vacío si no tiene o si se anuló).
const PROGRESS = [['Clases completadas', 's.done', 'Lessons completed'], ['Clases del curso', 's.lessons', 'Lessons in the course'], ['Última clase', 's.last_at', 'Last lesson'],
    ['Certificado', 'CASE WHEN s.revoked_at IS NULL THEN s.folio END', 'Certificate']];

export const EXPORTS = {
    users: report({ ability: 'users', files: ['personas', 'people'], tables: 'users u', order: 'u.created_at', filter: User.filter,
        columns: from('u', 'id', 'email', 'full_name', 'first_name', 'last_name', 'role', 'status', 'country', 'phone', 'profession', 'education_level', 'language', 'marketing_opt_in',
            'terms_version', 'terms_accepted_at', 'adult_confirmed_at', 'created_at', 'last_login_at') }),
    orders: report({ ability: 'sales', files: ['pedidos', 'orders'], tables: 'orders o JOIN users u ON u.id = o.user_id', order: 'o.created_at', filter: Order.filter,
        columns: [...from('o', 'id', 'status', 'provider'), ['email', 'u.email'], ...from('o', 'buyer_name', 'buyer_country'), dollars('subtotal'), dollars('discount'), dollars('total'),
            ...from('o', 'currency', 'coupon_code', 'provider_capture_id', 'created_at', 'paid_at', 'refunded_at'), ['courses', "(SELECT group_concat(course_id, ' ') FROM order_items i WHERE i.order_id = o.id)"],
            ...from('o', 'credits_used'), dollars('credits_value'), dollars('refunded'), ...from('o', 'terms_version', 'terms_accepted_at')] }),
    // Los accesos de las personas que coinciden con los filtros de Personas.
    enrollments: report({ ability: 'users', files: ['accesos', 'access'], tables: 'enrollments e JOIN users u ON u.id = e.user_id', order: 'e.granted_at', filter: User.filter,
        columns: [...from('u', 'email', 'full_name'), ...from('e', 'course_id', 'source', 'order_id', 'granted_at')] }),
    // Interesados («Avísame»), con encabezados claros para importarlos en otra herramienta (por ejemplo, un CRM). Solo
    // quien aceptó novedades puede recibir otros mensajes además del aviso de su curso.
    leads: report({ ability: 'leads', files: ['interesados', 'waitlist'], tables: 'course_leads l JOIN courses c ON c.id = l.course_id', order: 'l.created_at', filter: CourseLead.filter,
        columns: [['Fecha', 'l.created_at', 'Date'], ['Nombre', 'l.name', 'Name'], ['Correo', 'l.email', 'Email'], ['Teléfono', 'l.phone', 'Phone'],
            ['Curso', 'c.title_es', 'Course', "coalesce(nullif(c.title_en, ''), c.title_es)"], ['Identificador del curso', 'l.course_id', 'Course ID'],
            ['Idioma', "CASE l.language WHEN 'en' THEN 'Inglés' ELSE 'Español' END", 'Language', "CASE l.language WHEN 'en' THEN 'English' ELSE 'Spanish' END"], yesNo('Tiene cuenta', 'l.user_id IS NOT NULL', 'Has an account'),
            ['Aceptó que lo contacten', 'l.consent_at', 'Agreed to be contacted'], yesNo('Acepta novedades', 'l.marketing_opt_in', 'Opted in to news'), ['Avisado', 'l.notified_at', 'Notified'],
            ['Antes escribió como', 'l.previous_contact', 'Previously signed up as'], yesNo('Ya tiene el curso', ENROLLED, 'Already has the course')] }),
    // Los filtros de los mensajes los aplica su modelo (ver exportRows).
    feedback: report({ ability: 'feedback', files: ['mensajes', 'messages'], tables: 'feedback', order: 'created_at', columns: ['created_at', 'kind', 'status', 'topic', 'reference', 'name', 'email', 'page', 'message', 'admin_note'] }),
    // Estudiantes de un curso (`course`), con su avance.
    students: report({ ability: 'users', files: ['estudiantes', 'students'], tables: STUDENTS, order: 's.granted_at', columns: [['Nombre', 's.full_name', 'Name'], ['Correo', 's.email', 'Email'], ...PROGRESS.slice(0, 3), ['Acceso desde', 's.granted_at', 'Access since'],
            ['Origen', source('Compra', 'Dado por el equipo', 'Beca', 'Gratis'), 'Source', source('Purchase', 'Given by the team', 'Scholarship', 'Free')], PROGRESS[3]],
        filter(data) { const { where: filter, binds } = Enrollment.studentFilter(data); return { where: filter, binds: [data.course, ...binds] }; } }),
    // Becas usadas: todas, o las de un convenio (`agreement`).
    scholarships: report({ ability: 'sales', files: ['becas', 'scholarships'], tables: REDEMPTIONS, order: 's.redeemed_at', filter: Agreement.redemptionFilter,
        columns: [['Institución', 's.institution', 'Institution'], ['Código', 's.code', 'Code'], ['Nombre', 's.full_name', 'Name'], ['Correo', 's.email', 'Email'],
            ['Curso', 'coalesce(s.course_title, s.course_id)', 'Course', "coalesce(nullif(s.course_title_en, ''), s.course_title, s.course_id)"], ['Beca usada', 's.redeemed_at', 'Scholarship used'], ...PROGRESS] })
};

export const Report = {
    // `language`: 'es' o 'en', el idioma de los encabezados y de los valores.
    async rows(db, kind, filters = {}, language = 'es') {
        const { order, filter, [language]: { sql } } = EXPORTS[kind];
        const { where: used, binds } = filter(filters);
        const { results } = await db.prepare(`${sql} ${used} ORDER BY ${order}`).bind(...binds).all();
        return results;
    }
};
