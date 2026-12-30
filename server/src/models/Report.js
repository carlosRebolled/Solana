// Descargas del panel (CSV y Excel): qué permiso exige cada una, el nombre de su archivo, sus columnas, sus tablas, su orden y sus
// filtros (los mismos de la lista). Una columna es su nombre, o [encabezado, de dónde sale, encabezado en inglés, de dónde sale
// en inglés]; lo que no trae versión en inglés es igual en los dos idiomas. Los encabezados, las palabras y el tipo de cada
// columna están en site/js/export-columns.js, que también usa la demostración.
import { User } from './User.js';
import { Order, ORDER_STATE } from './Order.js';
import { CourseLead, ENROLLED } from './CourseLead.js';
import { Enrollment, STUDENTS } from './Enrollment.js';
import { Agreement, REDEMPTIONS } from './Agreement.js';
import { Submission } from './Submission.js';
import { Feedback } from './Feedback.js';
import { Subscriber, SyllabusRequest } from './Subscriber.js';
import { where } from './search.js';
import { notesText } from './TeamNote.js';
import { COLUMNS, TYPES, WORDS } from '../../../site/js/export-columns.js';

function report({ ability, files, columns, tables, order, filter = () => where([]) }) {
    const version = (file, pick) => {
        const list = columns.map((column) => pick(...(Array.isArray(column) ? column : [column, column])));
        return { file, columns: list.map(([name]) => name), sql: `SELECT ${list.map(([name, value]) => `${value} AS "${name}"`).join(', ')} FROM ${tables}` };
    };
    const es = version(files[0], (name, value) => [name, value]);
    const en = version(files[1], (name, value, english = name, valueEn = value) => [english, valueEn]);
    return { ability, order, filter, columns: es.columns, types: columns.map((column) => column[4] ?? TYPES[column[0]] ?? 'text'), es, en };
}
// Columnas de una lista de export-columns.js. Salen de la tabla `alias` con su mismo nombre, menos las de `special` (que puede dar
// una para cada idioma). Lo que en la base es una palabra interna («paid») sale como se dice en cada idioma.
const from = (kind, alias, special = {}) => Object.entries(COLUMNS[kind]).map(([name, [title, english, type]]) => {
    const value = special[name] ?? `${alias}.${name}`;
    const words = Object.entries(WORDS[kind][name] ?? {});
    const say = (index) => {
        if (Array.isArray(value)) return value[index];
        return words.length ? `CASE ${value} ${words.map(([key, names]) => `WHEN '${key}' THEN '${names[index].replaceAll("'", "''")}'`).join(' ')} ELSE ${value} END` : value;
    };
    return [title, say(0), english, say(1), type];
});
const dollars = (...names) => Object.fromEntries(names.map((name) => [name, `o.${name}_cents / 100.0`]));
const source = (purchase, admin, scholarship, free) => `CASE s.source WHEN 'purchase' THEN '${purchase}' WHEN 'admin' THEN '${admin}' WHEN 'scholarship' THEN '${scholarship}' WHEN 'free' THEN '${free}' ELSE s.source END`;
// Columna de sí o no: encabezado en español, condición y encabezado en inglés.
const yesNo = (name, condition, english) => [name, `CASE WHEN ${condition} THEN 'Sí' ELSE 'No' END`, english, `CASE WHEN ${condition} THEN 'Yes' ELSE 'No' END`];
// Avance en el curso y certificado (vacío si no tiene o si se anuló).
const PROGRESS = [['Clases completadas', 's.done', 'Lessons completed'], ['Clases del curso', 's.lessons', 'Lessons in the course'], ['Última clase', 's.last_at', 'Last lesson'],
    ['Certificado', 'CASE WHEN s.revoked_at IS NULL THEN s.folio END', 'Certificate']];

export const EXPORTS = {
    users: report({ ability: 'users', files: ['personas', 'people'], tables: 'users u', order: 'u.created_at', filter: User.filter,
        columns: from('users', 'u', { marketing_opt_in: ["CASE WHEN u.marketing_opt_in THEN 'Sí' ELSE 'No' END", "CASE WHEN u.marketing_opt_in THEN 'Yes' ELSE 'No' END"] }) }),
    orders: report({ ability: 'sales', files: ['pedidos', 'orders'], tables: 'orders o JOIN users u ON u.id = o.user_id', order: 'o.created_at', filter: Order.filter,
        columns: from('orders', 'o', { status: ORDER_STATE, ...dollars('subtotal', 'discount', 'total', 'credits_value', 'refunded'), email: 'u.email', courses: "(SELECT group_concat(course_id, ' ') FROM order_items i WHERE i.order_id = o.id)",
            course_names: ["(SELECT group_concat(i.title, ' · ') FROM order_items i WHERE i.order_id = o.id)",
                "(SELECT group_concat(coalesce(nullif(c.title_en, ''), i.title), ' · ') FROM order_items i LEFT JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id)"] }) }),
    // Los accesos de las personas que coinciden con los filtros de Personas.
    enrollments: report({ ability: 'users', files: ['accesos', 'access'], tables: 'enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN courses c ON c.id = e.course_id', order: 'e.granted_at', filter: User.filter,
        columns: from('enrollments', 'e', { source: "CASE WHEN e.organization_id IS NULL THEN e.source ELSE 'organization' END", email: 'u.email', full_name: 'u.full_name', course_name: ['c.title_es', "coalesce(nullif(c.title_en, ''), c.title_es)"] }) }),
    // Interesados («Avísame»), con encabezados claros para importarlos en otra herramienta (por ejemplo, un CRM). Solo
    // quien aceptó novedades puede recibir otros mensajes además del aviso de su curso.
    leads: report({ ability: 'leads', files: ['interesados', 'waitlist'], tables: 'course_leads l JOIN courses c ON c.id = l.course_id', order: 'l.created_at', filter: CourseLead.filter,
        columns: [['Fecha', 'l.created_at', 'Date'], ['Nombre', 'l.name', 'Name'], ['Correo', 'l.email', 'Email'], ['Teléfono', 'l.phone', 'Phone'],
            ['Curso', 'c.title_es', 'Course', "coalesce(nullif(c.title_en, ''), c.title_es)"], ['Identificador del curso', 'l.course_id', 'Course ID'],
            ['Idioma', "CASE l.language WHEN 'en' THEN 'Inglés' ELSE 'Español' END", 'Language', "CASE l.language WHEN 'en' THEN 'English' ELSE 'Spanish' END"], yesNo('Tiene cuenta', 'l.user_id IS NOT NULL', 'Has an account'),
            ['Aceptó que lo contacten', 'l.consent_at', 'Agreed to be contacted'], yesNo('Acepta novedades', 'l.marketing_opt_in', 'Opted in to news'), ['Avisado', 'l.notified_at', 'Notified'],
            ['Antes escribió como', 'l.previous_contact', 'Previously signed up as'], yesNo('Ya tiene el curso', ENROLLED, 'Already has the course')] }),
    // Boletín del blog y programas pedidos: listos para subirlos a la herramienta con que se envía el boletín.
    subscribers: report({ ability: 'leads', files: ['boletin', 'newsletter'], tables: 'subscribers s', order: 's.created_at', filter: Subscriber.filter, columns: from('subscribers', 's') }),
    sources: report({ ability: 'blog', files: ['fuentes', 'sources'], tables: "sources b", order: 'b.title',
        columns: from('sources', 'b') }),
    surveys: report({ ability: 'catalog', files: ['encuestas', 'surveys'], tables: "course_surveys s JOIN courses c ON c.id = s.course_id", order: 's.created_at',
        columns: from('surveys', 's', { course_name: ['c.title_es', "coalesce(nullif(c.title_en, ''), c.title_es)"], day: ['substr(s.created_at, 1, 10)', 'substr(s.created_at, 1, 10)'] }) }),
    prospects: report({ ability: 'sales', files: ['instituciones-interesadas', 'interested-institutions'], tables: "prospects p LEFT JOIN users u ON u.id = p.owner_id", order: 'p.created_at DESC',
        columns: from('prospects', 'p', { owner_name: ['u.full_name', 'u.full_name'] }) }),
    syllabus: report({ ability: 'leads', files: ['programas', 'syllabus-requests'], tables: 'syllabus_requests r JOIN courses c ON c.id = r.course_id', order: 'r.created_at', filter: SyllabusRequest.filter,
        columns: from('syllabus', 'r', { course_name: ['c.title_es', "coalesce(nullif(c.title_en, ''), c.title_es)"], marketing: ["CASE WHEN r.marketing THEN 'Sí' ELSE 'No' END", "CASE WHEN r.marketing THEN 'Yes' ELSE 'No' END"] }) }),
    feedback: report({ ability: 'feedback', files: ['mensajes', 'messages'], tables: 'feedback', order: 'created_at', filter: Feedback.filter, columns: from('feedback', 'feedback', { team_notes: notesText('feedback', 'feedback') }) }),
    // Estudiantes de un curso (`course`), con su avance.
    students: report({ ability: 'users', files: ['estudiantes', 'students'], tables: STUDENTS, order: 's.granted_at', columns: [['Nombre', 's.full_name', 'Name'], ['Correo', 's.email', 'Email'], ...PROGRESS.slice(0, 3), ['Acceso desde', 's.granted_at', 'Access since'],
            ['Origen', source('Compra', 'Dado por el equipo', 'Beca', 'Gratis'), 'Source', source('Purchase', 'Given by the team', 'Scholarship', 'Free')], PROGRESS[3]],
        filter(data) { const { where: filter, binds } = Enrollment.studentFilter(data); return { where: filter, binds: [data.course, ...binds] }; } }),
    // Becas usadas: todas, o las de un convenio (`agreement`).
    scholarships: report({ ability: 'sales', files: ['becas', 'scholarships'], tables: REDEMPTIONS, order: 's.redeemed_at', filter: Agreement.redemptionFilter,
        columns: [['Institución', 's.institution', 'Institution'], ['Código', 's.code', 'Code'], ['Nombre', 's.full_name', 'Name'], ['Correo', 's.email', 'Email'],
            ['Curso', 'coalesce(s.course_title, s.course_id)', 'Course', "coalesce(nullif(s.course_title_en, ''), s.course_title, s.course_id)"], ['Beca usada', 's.redeemed_at', 'Scholarship used'], ...PROGRESS] }),
    // Lo que entregaron los estudiantes en las tareas. Sin correos: también lo descarga el colaborador.
    submissions: report({ ability: 'coursework', files: ['entregas', 'submissions'], tables: Submission.from, order: 's.submitted_at',
        filter(data) { const { where: filter, binds } = Submission.filter(data); return { where: `${filter ? `${filter} AND` : 'WHERE'} ${Submission.inQueue(data.status ?? 'all')}`, binds }; },
        columns: [['Número', 's.number', 'Number'], ['Entregada', 's.submitted_at', 'Submitted'], ['Nombre', 'u.full_name', 'Name'], ['Curso', 'c.title_es', 'Course', "coalesce(nullif(c.title_en, ''), c.title_es)"], ['Tarea', 'a.title_es', 'Assignment', 'a.title_en'],
            ['Tipo', "CASE a.kind WHEN 'quiz' THEN 'Quiz' WHEN 'questionnaire' THEN 'Cuestionario' WHEN 'written' THEN 'Trabajo escrito' ELSE 'Actividad de campo' END", 'Type', "CASE a.kind WHEN 'quiz' THEN 'Quiz' WHEN 'questionnaire' THEN 'Questionnaire' WHEN 'written' THEN 'Written work' ELSE 'Field activity' END"],
            ['Intento', 's.attempt', 'Attempt'], ['Estado', "CASE s.status WHEN 'submitted' THEN 'Por revisar' WHEN 'returned' THEN 'Devuelta' ELSE CASE a.kind WHEN 'questionnaire' THEN 'Leída' ELSE 'Calificada' END END", 'Status', "CASE s.status WHEN 'submitted' THEN 'To review' WHEN 'returned' THEN 'Returned' ELSE CASE a.kind WHEN 'questionnaire' THEN 'Read' ELSE 'Graded' END END"],
            yesNo('Fuera de fecha', 's.late', 'Late'), ['Nota', 's.grade', 'Grade'], ['Archivos', '(SELECT COUNT(*) FROM submission_files f WHERE f.submission_id = s.id)', 'Files'], ['Revisada', 's.graded_at', 'Reviewed'], ['Comentario del equipo', 's.feedback', 'Team comment']] })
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
