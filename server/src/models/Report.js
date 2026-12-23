// Exportaciones CSV del panel: qué permiso exige cada una, el nombre de su archivo, sus columnas y sus tablas. Una columna es su nombre, o
// [encabezado, de dónde sale].
function report(ability, file, columns, from) {
    const list = columns.map((column) => (Array.isArray(column) ? column : [column, column]));
    return { ability, file, columns: list.map(([name]) => name), sql: `SELECT ${list.map(([name, value]) => `${value} AS "${name}"`).join(', ')} FROM ${from}` };
}
// Columnas de la tabla `alias`, con su mismo nombre.
const from = (alias, ...names) => names.map((name) => [name, `${alias}.${name}`]);
const dollars = (name) => [name, `o.${name}_cents / 100.0`];

export const EXPORTS = {
    users: report('users', 'personas', ['id', 'email', 'full_name', 'first_name', 'last_name', 'role', 'status', 'country', 'phone', 'profession', 'education_level', 'language', 'marketing_opt_in',
        'terms_version', 'terms_accepted_at', 'adult_confirmed_at', 'created_at', 'last_login_at'], 'users ORDER BY created_at'),
    orders: report('sales', 'pedidos', [...from('o', 'id', 'status', 'provider'), ['email', 'u.email'], ...from('o', 'buyer_name', 'buyer_country'), dollars('subtotal'), dollars('discount'), dollars('total'),
        ...from('o', 'currency', 'coupon_code', 'provider_capture_id', 'created_at', 'paid_at', 'refunded_at'), ['courses', "(SELECT group_concat(course_id, ' ') FROM order_items i WHERE i.order_id = o.id)"],
        ...from('o', 'credits_used'), dollars('credits_value'), dollars('refunded'), ...from('o', 'terms_version', 'terms_accepted_at')], 'orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at'),
    enrollments: report('users', 'accesos', [...from('u', 'email', 'full_name'), ...from('e', 'course_id', 'source', 'order_id', 'granted_at')], 'enrollments e JOIN users u ON u.id = e.user_id ORDER BY e.granted_at'),
    // Interesados («Avísame»), con encabezados claros para importarlos en otra herramienta (por ejemplo, un CRM). Solo
    // quien aceptó novedades puede recibir otros mensajes además del aviso de su curso.
    leads: report('leads', 'interesados', [['Fecha', 'l.created_at'], ['Nombre', 'l.name'], ['Correo', 'l.email'], ['Teléfono', 'l.phone'], ['Curso', 'c.title_es'], ['Identificador del curso', 'l.course_id'],
        ['Idioma', "CASE l.language WHEN 'en' THEN 'Inglés' ELSE 'Español' END"], ['Tiene cuenta', "CASE WHEN l.user_id IS NULL THEN 'No' ELSE 'Sí' END"], ['Aceptó que lo contacten', 'l.consent_at'],
        ['Acepta novedades', "CASE WHEN l.marketing_opt_in THEN 'Sí' ELSE 'No' END"], ['Avisado', 'l.notified_at'], ['Antes escribió como', 'l.previous_contact']],
    'course_leads l JOIN courses c ON c.id = l.course_id ORDER BY l.created_at'),
    feedback: report('feedback', 'mensajes', ['created_at', 'kind', 'status', 'topic', 'reference', 'name', 'email', 'page', 'message', 'admin_note'], 'feedback ORDER BY created_at')
};

export const Report = {
    async rows(db, kind) {
        const { results } = await db.prepare(EXPORTS[kind].sql).all();
        return results;
    }
};
