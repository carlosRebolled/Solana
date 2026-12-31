// Modelo Notification (tablas notifications y notification_recipients): avisos de la bandeja del campus. El texto se
// guarda una vez; cada persona a la que le llega tiene su fila, con cuándo la leyó y cuándo la borró.
import { matchesWords, where, words } from './search.js';
import { progressColumns } from './Account.js';
import { stateSql } from './Enrollment.js';

// Las que escribe el equipo: aviso del servicio, novedad o promoción (solo a quien las aceptó) y respuesta a un mensaje.
export const TEAM_KINDS = ['notice', 'news', 'answer'];
export const AUDIENCES = ['all', 'course', 'user'];
// Filtros de la bandeja. Lo que no está en ninguno (compras, créditos, contraseña…) es de la cuenta.
export const GROUPS = {
    team: [...TEAM_KINDS, 'reply', 'chat', 'call_confirmed', 'call_changed', 'call_proposed', 'call_cancelled', 'call_today'],
    courses: ['course_open', 'course_date', 'course_available', 'lessons', 'access', 'access_removed', 'scholarship', 'certificate', 'certificate_revoked', 'certificate_restored', 'assignment', 'assignment_due', 'assignment_graded', 'assignment_returned']
};
const listed = (kinds) => kinds.map((kind) => `'${kind}'`).join(', ');
const GROUP_SQL = { team: `n.kind IN (${listed(GROUPS.team)})`, courses: `n.kind IN (${listed(GROUPS.courses)})`, account: `n.kind NOT IN (${listed([...GROUPS.team, ...GROUPS.courses])})` };
export const FILTERS = ['unread', ...Object.keys(GROUP_SQL)];

const FIELDS = ['id', 'event_key', 'kind', 'audience', 'user_id', 'course_id', 'feedback_id', 'title_es', 'title_en', 'body_es', 'body_en', 'link', 'event_on', 'event_time', 'created_by', 'created_at', 'segment', 'idle_days', 'sender_name'];

// El aviso se guarda solo si el hecho quedó guardado en ese mismo lote. Los datos de cada condición van en `values`.
const WHEN = {
    order: 'EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = ?)',
    enrolled: 'EXISTS (SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?)',
    granted: 'EXISTS (SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND granted_at = ?)',
    redeemed: 'EXISTS (SELECT 1 FROM agreement_redemptions WHERE agreement_id = ? AND user_id = ? AND course_id = ? AND redeemed_at = ?)',
    certificate: 'EXISTS (SELECT 1 FROM certificates WHERE id = ? AND revoked_at IS ?)',
    credited: 'EXISTS (SELECT 1 FROM credit_ledger WHERE user_id = ? AND reason = ? AND reference = ? AND order_id = ?)',
    opened: 'EXISTS (SELECT 1 FROM courses WHERE id = ? AND open_notice_at = ?)',
    called: 'EXISTS (SELECT 1 FROM calls WHERE id = ? AND status = ? AND updated_at = ?)',
    scheduled: 'EXISTS (SELECT 1 FROM scheduled_notices WHERE id = ? AND sent_at = ?)',
    published: "EXISTS (SELECT 1 FROM assignments WHERE id = ? AND status = 'published')",
    // Quien ya no tiene el curso no podría abrir la tarea: no se le avisa.
    reviewed: 'EXISTS (SELECT 1 FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN enrollments e ON e.user_id = s.user_id AND e.course_id = a.course_id WHERE s.id = ? AND s.graded_at = ?)'
};

// A quién le llega. Las cuentas desactivadas no cuentan; las novedades van solo a quien las aceptó.
const ACCEPTS = "u.status = 'active' AND (n.kind <> 'news' OR u.marketing_opt_in = 1)";
// A quien tiene el curso (`e`) la tarea le vence ese día y no la ha entregado. Con «N días» (`days`), que cuentan desde que obtuvo el
// curso y nunca antes de `start`: la misma cuenta de dueOn en site/js/coursework-rules.js.
const dueSql = ({ id, start, days, day }) => `(${days} IS NULL OR date(max(date(e.granted_at, '-6 hours'), ${start}), '+' || ${days} || ' days') = ${day})
            AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = ${id} AND s.user_id = e.user_id AND s.status <> 'draft')`;
// Quienes van así en un curso, y si ya se les recordó hace poco (`recent` = desde cuándo). Los tres son «?N» o columnas de la consulta.
const inSegment = ({ course, since }) => `(SELECT s.user_id, ${stateSql(since)} AS state FROM (SELECT e.user_id, ${progressColumns('e.user_id', 'e.course_id')} FROM enrollments e WHERE e.course_id = ${course}) s)`;
const reminded = ({ course, recent }) => `EXISTS (SELECT 1 FROM notifications o JOIN notification_recipients r ON r.notification_id = o.id
    WHERE o.course_id = ${course} AND o.created_at >= ${recent} AND o.segment IN ('not_started', 'stalled') AND o.withdrawn_at IS NULL AND r.user_id = u.id)`;
const PEOPLE = {
    user: 'SELECT n.id, n.user_id FROM notifications n WHERE n.id = ?1',
    // Una persona, si al salir el aviso todavía puede recibirlo.
    one: `SELECT n.id, u.id FROM notifications n JOIN users u ON u.id = n.user_id AND ${ACCEPTS} WHERE n.id = ?1`,
    // ?2: cómo van; ?3: desde cuándo cuenta como «avanzando»; ?4: a quien ya se le recordó desde esa fecha no se le repite (null = no importa).
    segment: `SELECT n.id, u.id FROM notifications n JOIN ${inSegment({ course: '(SELECT course_id FROM notifications WHERE id = ?1)', since: '?3' })} g ON g.state = ?2
        JOIN users u ON u.id = g.user_id AND ${ACCEPTS} WHERE n.id = ?1 AND (?4 IS NULL OR NOT ${reminded({ course: 'n.course_id', recent: '?4' })})`,
    all: `SELECT n.id, u.id FROM notifications n JOIN users u ON u.role = 'student' AND ${ACCEPTS} WHERE n.id = ?1`,
    // ?2: solo quien ya tenía el curso antes de esa fecha (null = todos).
    course: `SELECT n.id, u.id FROM notifications n JOIN enrollments e ON e.course_id = n.course_id AND (?2 IS NULL OR e.granted_at < ?2)
        JOIN users u ON u.id = e.user_id AND ${ACCEPTS} WHERE n.id = ?1`,
    // Quien pidió «Avísame» con su cuenta (o con su correo ya confirmado) y todavía no tiene el curso.
    leads: `SELECT DISTINCT n.id, u.id FROM notifications n JOIN course_leads l ON l.course_id = n.course_id
        JOIN users u ON (u.id = l.user_id OR (u.email = l.email AND u.email_verified = 1)) AND ${ACCEPTS}
        WHERE n.id = ?1 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = u.id AND e.course_id = n.course_id)`,
    // De ellos, a quienes todavía no se les ha dicho (ni aquí ni por correo) que ese curso ya se puede comprar.
    untold: `SELECT DISTINCT n.id, u.id FROM notifications n JOIN course_leads l ON l.course_id = n.course_id AND l.notified_at IS NULL
        JOIN users u ON (u.id = l.user_id OR (u.email = l.email AND u.email_verified = 1)) AND ${ACCEPTS}
        WHERE n.id = ?1 AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = u.id AND e.course_id = n.course_id)
            AND NOT EXISTS (SELECT 1 FROM notification_recipients r JOIN notifications o ON o.id = r.notification_id WHERE r.user_id = u.id AND o.id <> n.id AND o.course_id = n.course_id AND o.kind = 'course_available')`,
    // Quienes no han entregado la tarea ?2 y les vence el día ?5.
    due: `SELECT n.id, u.id FROM notifications n JOIN open_enrollments e ON e.course_id = n.course_id JOIN users u ON u.id = e.user_id AND ${ACCEPTS}
        WHERE n.id = ?1 AND ${dueSql({ id: '?2', start: '?3', days: '?4', day: '?5' })}`
};

const VISIBLE = 'user_id = ? AND hidden_at IS NULL';

// Lo que muestra el panel de cada una: curso, quién la envió, a quién y cuántas personas la recibieron y la leyeron.
const LISTED = `SELECT n.*, c.title_es AS course_title, c.title_en AS course_title_en, coalesce(a.full_name, n.sender_name) AS author, p.full_name AS person, p.email AS person_email,
        (SELECT COUNT(*) FROM notification_recipients r WHERE r.notification_id = n.id) AS people,
        (SELECT COUNT(read_at) FROM notification_recipients r WHERE r.notification_id = n.id) AS reads
    FROM notifications n LEFT JOIN courses c ON c.id = n.course_id LEFT JOIN users a ON a.id = n.created_by LEFT JOIN users p ON p.id = n.user_id`;

export const Notification = {
    // Sentencias para sumar al lote del hecho: el aviso (si el hecho quedó guardado y no se avisó antes) y a quién le llega.
    // Como `id` es nuevo en cada llamada, si el aviso ya existía no se agrega a nadie. Uno sin destinatarios no se guarda.
    // `only`: [nombre en PEOPLE, ...datos] si le llega solo a una parte de `audience`.
    statements(db, data, { when = null, values = [], before = null, only = null } = {}) {
        const row = { user_id: null, course_id: null, feedback_id: null, link: null, event_on: null, event_time: null, created_by: null, segment: null, idle_days: null, sender_name: null, ...data };
        return [
            db.prepare(`INSERT OR IGNORE INTO notifications (${FIELDS.join(', ')}) SELECT ${FIELDS.map(() => '?').join(', ')} WHERE ${when ? WHEN[when] : '1'}`)
                .bind(...FIELDS.map((field) => row[field]), ...values),
            db.prepare(`INSERT INTO notification_recipients (notification_id, user_id) ${PEOPLE[only?.[0] ?? row.audience]}`).bind(row.id, ...(only ? only.slice(1) : row.audience === 'course' ? [before] : [])),
            ...(row.audience === 'user' && !only ? [] : [db.prepare('DELETE FROM notifications WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM notification_recipients WHERE notification_id = ?1)').bind(row.id)])
        ];
    },

    // De estas tareas ([{ id, course, start, days }]), las que a alguien le vencen el día `day`: solo para ellas se arma un aviso, y la
    // tarea diaria no hace más consultas con cada tarea que se publica.
    async dueOn(db, tasks, day) {
        const task = (field) => `json_extract(t.value, '$.${field}')`;
        const { results } = await db.prepare(`SELECT ${task('id')} AS id FROM json_each(?1) t WHERE EXISTS (SELECT 1 FROM open_enrollments e JOIN users u ON u.id = e.user_id AND u.status = 'active'
            WHERE e.course_id = ${task('course')} AND ${dueSql({ id: task('id'), start: task('start'), days: task('days'), day: '?2' })})`).bind(JSON.stringify(tasks), day).all();
        return new Set(results.map((row) => row.id));
    },

    // ---------- Bandeja de cada persona: siempre con su user_id ----------

    async unread(db, userId) {
        return (await db.prepare(`SELECT COUNT(*) AS total FROM notification_recipients WHERE ${VISIBLE} AND read_at IS NULL`).bind(userId).first()).total;
    },

    // De la más nueva a la más vieja. `before`: el id de la última que ya se mostró. `filter`: uno de FILTERS.
    async inbox(db, userId, { filter = null, before = null, limit }) {
        const only = filter === 'unread' ? 'AND r.read_at IS NULL' : filter ? `AND ${GROUP_SQL[filter]}` : '';
        const { results } = await db.prepare(`SELECT n.*, r.read_at FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id
            WHERE r.user_id = ? AND r.hidden_at IS NULL ${only} AND (? IS NULL OR r.notification_id < ?) ORDER BY r.notification_id DESC LIMIT ?`).bind(userId, before, before, limit).all();
        return results;
    },

    // Cuántas hay en cada filtro, para no ofrecer uno vacío.
    counts: (db, userId) => db.prepare(`SELECT COUNT(*) AS total, COUNT(*) - COUNT(r.read_at) AS unread, ${Object.entries(GROUP_SQL).map(([name, sql]) => `COUNT(CASE WHEN ${sql} THEN 1 END) AS ${name}`).join(', ')}
        FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id WHERE r.user_id = ? AND r.hidden_at IS NULL`).bind(userId).first(),

    // Las que tienen fecha, para el calendario del campus. También las que la persona borró de la bandeja: la fecha sigue en pie.
    async dated(db, userId, from) {
        const { results } = await db.prepare(`SELECT n.*, r.read_at FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id
            WHERE r.user_id = ? AND n.event_on >= ? AND n.withdrawn_at IS NULL ORDER BY n.event_on, n.event_time, n.id LIMIT 100`).bind(userId, from).all();
        return results;
    },

    // Devuelven false si no es de esa persona. Marcar dos veces no cambia la primera fecha.
    async setRead(db, userId, id, read) {
        const at = read ? new Date().toISOString() : null;
        const result = await db.prepare(`UPDATE notification_recipients SET read_at = CASE WHEN ?1 IS NULL THEN NULL ELSE COALESCE(read_at, ?1) END
            WHERE notification_id = ?2 AND user_id = ?3 AND hidden_at IS NULL`).bind(at, id, userId).run();
        return result.meta.changes > 0;
    },

    // Hasta la última que la persona tenía a la vista: una que llegue en ese momento sigue sin leer.
    markAllRead: (db, userId, until) => db.prepare(`UPDATE notification_recipients SET read_at = ? WHERE ${VISIBLE} AND read_at IS NULL AND notification_id <= ?`)
        .bind(new Date().toISOString(), userId, until).run(),

    async hide(db, userId, id) {
        const at = new Date().toISOString();
        const result = await db.prepare('UPDATE notification_recipients SET hidden_at = ?1, read_at = COALESCE(read_at, ?1) WHERE notification_id = ?2 AND user_id = ?3 AND hidden_at IS NULL')
            .bind(at, id, userId).run();
        return result.meta.changes > 0;
    },

    // Deshacer un borrado. Una que el equipo retiró no vuelve.
    async restore(db, userId, id, read) {
        const result = await db.prepare(`UPDATE notification_recipients SET hidden_at = NULL, read_at = CASE WHEN ?1 THEN read_at END WHERE notification_id = ?2 AND user_id = ?3
            AND hidden_at IS NOT NULL AND EXISTS (SELECT 1 FROM notifications WHERE id = ?2 AND withdrawn_at IS NULL)`).bind(read ? 1 : 0, id, userId).run();
        return result.meta.changes > 0;
    },

    // Un aviso que se renueva (hay respuestas nuevas en el chat): se quita el anterior en el mismo lote que guarda el nuevo,
    // que así sube al principio y vuelve a estar sin leer.
    // `only`: la misma condición del aviso nuevo, para no perder el anterior si el hecho no quedó guardado.
    forgetStatement: (db, key, only = []) => db.prepare(`DELETE FROM notifications WHERE event_key = ?${only.length ? ` AND ${WHEN[only[0]]}` : ''}`).bind(key, ...only.slice(1)),
    // Marcarlo como leído cuando la persona ya vio lo que avisaba.
    readByKeyStatement: (db, userId, key) => db.prepare(`UPDATE notification_recipients SET read_at = ? WHERE ${VISIBLE} AND read_at IS NULL
        AND notification_id = (SELECT id FROM notifications WHERE event_key = ?)`).bind(new Date().toISOString(), userId, key),

    // ---------- Panel ----------

    find: (db, id) => db.prepare(`${LISTED} WHERE n.id = ?`).bind(id).first(),
    findByKey: (db, key) => db.prepare('SELECT * FROM notifications WHERE event_key = ?').bind(key).first(),

    // Cuántas personas recibirían un envío, con las mismas reglas de PEOPLE.
    async audienceCount(db, { audience, course = null, news = false }) {
        const accepts = `u.status = 'active'${news ? ' AND u.marketing_opt_in = 1' : ''}`;
        const row = audience === 'all'
            ? await db.prepare(`SELECT COUNT(*) AS total FROM users u WHERE u.role = 'student' AND ${accepts}`).first()
            : await db.prepare(`SELECT COUNT(*) AS total FROM enrollments e JOIN users u ON u.id = e.user_id AND ${accepts} WHERE e.course_id = ?`).bind(course).first();
        return row.total;
    },

    // Lo mismo para una parte del curso: a cuántas les llegaría y a cuántas no, porque ya se les recordó hace poco.
    async segmentCount(db, { course, news = false, segment, since, recent = null }) {
        const row = await db.prepare(`SELECT COUNT(*) AS total, COUNT(CASE WHEN ?4 IS NOT NULL AND ${reminded({ course: '?1', recent: '?4' })} THEN 1 END) AS skipped
            FROM ${inSegment({ course: '?1', since: '?3' })} g JOIN users u ON u.id = g.user_id AND u.status = 'active'${news ? ' AND u.marketing_opt_in = 1' : ''} WHERE g.state = ?2`).bind(course, segment, since, recent).first();
        return { people: row.total - row.skipped, skipped: row.skipped };
    },

    // Historial. `team`: las que escribió el equipo (false = las automáticas, null = todas); `by`: solo las de esa persona o las
    // que fueron para un grupo. `author` y `notAuthor`: las que envió esa persona, o las de las demás.
    async history(db, { q = '', team = true, audience = null, withdrawn = null, by = null, author = null, notAuthor = null, limit, offset }) {
        const { where: filter, binds } = where([
            [team !== null, `n.kind ${team ? '' : 'NOT '}IN (${listed(TEAM_KINDS)})`], [audience, 'n.audience = ?', audience], [by, "(n.audience <> 'user' OR n.created_by = ?)", by],
            [author, 'n.created_by = ?', author], [notAuthor, 'n.created_by IS NOT ?', notAuthor], [withdrawn !== null, `n.withdrawn_at IS ${withdrawn ? 'NOT ' : ''}NULL`],
            [q, matchesWords(['n.title_es', 'n.body_es', 'n.title_en', 'n.body_en']), words(q)]
        ]);
        const [rows, total] = await db.batch([
            db.prepare(`${LISTED} ${filter} ORDER BY n.id DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM notifications n ${filter}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    async recipients(db, id, { limit, offset }) {
        const { results } = await db.prepare(`SELECT u.id, u.full_name AS name, u.email, r.read_at FROM notification_recipients r JOIN users u ON u.id = r.user_id
            WHERE r.notification_id = ? ORDER BY r.read_at IS NULL, u.full_name LIMIT ${limit} OFFSET ${offset}`).bind(id).all();
        return results;
    },

    // Retirar: desaparece de todas las bandejas y queda en el historial con quién la retiró.
    withdrawStatements: (db, id, userId, at) => [
        db.prepare('UPDATE notifications SET withdrawn_at = ?, withdrawn_by = ? WHERE id = ? AND withdrawn_at IS NULL').bind(at, userId, id),
        db.prepare('UPDATE notification_recipients SET hidden_at = ? WHERE notification_id = ? AND hidden_at IS NULL').bind(at, id)
    ],

    deleteOlderStatement: (db, before) => db.prepare('DELETE FROM notifications WHERE created_at < ?').bind(before),

    // Lo que ve la persona: nunca la clave interna. `sender`: quién firma un aviso del equipo (los automáticos no llevan).
    toPublic: (row) => ({
        id: row.id, kind: row.kind, titleEs: row.title_es, titleEn: row.title_en, bodyEs: row.body_es, bodyEn: row.body_en, ...(row.sender_name ? { sender: row.sender_name } : {}),
        group: Object.keys(GROUPS).find((name) => GROUPS[name].includes(row.kind)) ?? 'account',
        link: row.link, course: row.course_id, eventOn: row.event_on, eventTime: row.event_time, date: row.created_at, read: Boolean(row.read_at)
    })
};
