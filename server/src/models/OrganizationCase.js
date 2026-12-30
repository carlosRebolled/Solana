// Modelo OrganizationCase (tablas organization_cases y organization_case_messages): consultas y trabajos a la medida de una organización.
const message = (db, { id, caseId, by, solara, body, minutes = 0, at, file = null }, when = '1') => db.prepare(`INSERT INTO organization_case_messages (id, case_id, author_id, from_solara, body, minutes, created_at, file_key, file_name, file_type, file_size) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 WHERE ${when}`)
    .bind(id, caseId, by, solara ? 1 : 0, body, minutes, at, file?.key ?? null, file?.name ?? null, file?.type ?? null, file?.size ?? null);

export const OrganizationCase = {
    find: (db, organizationId, id) => db.prepare('SELECT * FROM organization_cases WHERE id = ? AND organization_id = ?').bind(id, organizationId).first(),

    // Falso si ya hay `limit` sin responder: se cuenta en la misma consulta.
    async create(db, { id, messageId, organizationId, title, category, body, by, at }, limit) {
        const [saved] = await db.batch([
            db.prepare(`INSERT INTO organization_cases (id, organization_id, title, created_by, created_at, updated_at, category) SELECT ?1, ?2, ?3, ?4, ?5, ?5, ?7
                WHERE (SELECT COUNT(*) FROM organization_cases WHERE organization_id = ?2 AND waiting = 1) < ?6`).bind(id, organizationId, title, by, at, limit, category),
            message(db, { id: messageId, caseId: id, by, solara: false, body, at }, 'EXISTS (SELECT 1 FROM organization_cases WHERE id = ?2)')
        ]);
        return saved.meta.changes > 0;
    },

    // Escribe en una abierta y dice a quién le toca. Una que ya esperaba conserva su turno y su plazo. Falso si ya se cerró.
    async write(db, { caseId, state, waiting, ...entry }) {
        const [saved, moved] = await db.batch([
            message(db, { ...entry, caseId }, "EXISTS (SELECT 1 FROM organization_cases WHERE id = ?2 AND state <> 'done')"),
            db.prepare(`UPDATE organization_cases SET updated_at = CASE WHEN waiting = 1 AND ?2 = 1 THEN updated_at ELSE ?3 END, due_on = CASE WHEN ?2 = 1 THEN due_on END, waiting = ?2, state = COALESCE(?4, state)
                WHERE id = ?1 AND state <> 'done'`).bind(caseId, waiting ? 1 : 0, entry.at, state)
        ]);
        return saved.meta.changes > 0 && moved.meta.changes > 0;
    },

    // Confirma una propuesta si quedan trabajos en el trimestre (`limit` vacío: sin número fijo). Se cuenta en la misma consulta.
    async accept(db, organizationId, id, { at, since, limit }) {
        return (await db.prepare(`UPDATE organization_cases SET state = 'accepted', accepted_at = ?3, updated_at = ?3 WHERE id = ?1 AND organization_id = ?2 AND state = 'proposed'
            AND (?5 IS NULL OR (SELECT COUNT(*) FROM organization_cases c WHERE c.organization_id = ?2 AND c.accepted_at >= ?4) < ?5)`).bind(id, organizationId, at, since, limit).run()).meta.changes > 0;
    },
    async move(db, organizationId, id, { from, to, at }) {
        return (await db.prepare(`UPDATE organization_cases SET state = ?, waiting = 0, due_on = NULL, updated_at = ? WHERE id = ? AND organization_id = ? AND state IN (${from.map(() => '?').join(', ')})`).bind(to, at, id, organizationId, ...from).run()).meta.changes > 0;
    },

    // Se atiende una a la vez: si ninguna tiene plazo, se lo pone a la que lleva más tiempo esperando.
    settle: (db, organizationId, dueOn) => db.prepare(`UPDATE organization_cases SET due_on = ?2 WHERE NOT EXISTS (SELECT 1 FROM organization_cases WHERE organization_id = ?1 AND waiting = 1 AND due_on IS NOT NULL)
        AND id = (SELECT id FROM organization_cases WHERE organization_id = ?1 AND waiting = 1 ORDER BY updated_at, id LIMIT 1)`).bind(organizationId, dueOn).run(),

    // Los minutos de consulta desde un momento: los de un trabajo a la medida ya confirmado no cuentan.
    minutesSince: async (db, organizationId, since) => (await db.prepare(`SELECT COALESCE(SUM(m.minutes), 0) AS n FROM organization_case_messages m JOIN organization_cases c ON c.id = m.case_id
        WHERE c.organization_id = ? AND m.created_at >= ? AND (c.accepted_at IS NULL OR m.created_at < c.accepted_at)`).bind(organizationId, since).first()).n,
    acceptedSince: async (db, organizationId, since) => (await db.prepare('SELECT COUNT(*) AS n FROM organization_cases WHERE organization_id = ? AND accepted_at >= ?').bind(organizationId, since).first()).n,

    // Primero lo que espera respuesta, en su orden; después, lo más reciente.
    async all(db, organizationId, limit) {
        const [cases, messages] = await db.batch([
            db.prepare(`SELECT * FROM organization_cases WHERE organization_id = ? ORDER BY waiting DESC, CASE WHEN waiting = 1 THEN updated_at END, updated_at DESC, id LIMIT ?`).bind(organizationId, limit),
            db.prepare('SELECT m.*, u.full_name FROM organization_case_messages m JOIN organization_cases c ON c.id = m.case_id LEFT JOIN users u ON u.id = m.author_id WHERE c.organization_id = ? ORDER BY m.created_at, m.rowid').bind(organizationId)
        ]);
        return cases.results.map((row) => ({ ...row, messages: messages.results.filter((entry) => entry.case_id === row.id) }));
    },

    // El archivo de un mensaje, con la organización a la que pertenece.
    file: (db, id) => db.prepare('SELECT m.file_key AS key, m.file_name AS name, m.file_type AS content_type, m.file_size AS size, c.organization_id FROM organization_case_messages m JOIN organization_cases c ON c.id = m.case_id WHERE m.id = ? AND m.file_key IS NOT NULL').bind(id).first(),
    keepFileStatement: (db, key) => db.prepare('DELETE FROM file_trash WHERE key = ?1 AND EXISTS (SELECT 1 FROM organization_case_messages WHERE file_key = ?1)').bind(key),

    setMinutes: (db, organizationId, minutes) => db.prepare('UPDATE organizations SET support_minutes = ? WHERE id = ?').bind(minutes, organizationId).run()
};
