// Modelo OrganizationTask (tablas organization_tasks y organization_task_marks): el calendario de un equipo (tareas, notas, eventos y llamadas) y quién
// marcó cada tarea. A quién le toca: a quien está en el equipo sin dirigirlo y es de ese grupo, si es de uno; lo privado, solo a quien lo escribió.
const TAKERS = "m.organization_id = t.organization_id AND m.left_at IS NULL AND m.waiting = 0 AND ((t.private = 1 AND m.user_id = t.created_by) OR (t.private = 0 AND m.role = 'staff' AND (t.team_group IS NULL OR m.team_group = t.team_group)))";
// Lo privado de otra persona que también dirige no se ve ni se cambia.
const SEEN = '(t.private = 0 OR t.created_by = ?)';
const ORDER = "ORDER BY t.due_on IS NULL, t.due_on, t.starts_at IS NOT NULL, t.starts_at, t.created_at, t.id";

export const OrganizationTask = {
    // Falso si el calendario ya tiene `limit`: se cuenta en la misma consulta.
    async create(db, { id, organizationId, title, dueOn, group, checkedBy, kind, startsAt, endsAt, detail, link, isPrivate, by, at }, limit) {
        return (await db.prepare(`INSERT INTO organization_tasks (id, organization_id, title, due_on, team_group, created_by, created_at, checked_by, kind, starts_at, ends_at, detail, link, private) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?9, ?10, ?11, ?12, ?13, ?14, ?15
            WHERE (SELECT COUNT(*) FROM organization_tasks WHERE organization_id = ?2) < ?8`).bind(id, organizationId, title, dueOn, group, by, at, limit, checkedBy, kind, startsAt, endsAt, detail, link, isPrivate).run()).meta.changes > 0;
    },

    // Las marcas de quienes ya lo hicieron se quedan. Falso si ya no está.
    async update(db, organizationId, id, by, { title, dueOn, group, checkedBy, kind, startsAt, endsAt, detail, link, isPrivate }) {
        return (await db.prepare(`UPDATE organization_tasks AS t SET title = ?, due_on = ?, team_group = ?, checked_by = ?, kind = ?, starts_at = ?, ends_at = ?, detail = ?, link = ?, private = ?
            WHERE id = ? AND organization_id = ? AND ${SEEN}`).bind(title, dueOn, group, checkedBy, kind, startsAt, endsAt, detail, link, isPrivate, id, organizationId, by).run()).meta.changes > 0;
    },

    // Para quien dirige: cada cosa con las personas a las que les toca y cuándo la marcó cada una.
    async forDirector(db, organizationId, userId) {
        const { results } = await db.prepare(`SELECT t.*, (SELECT json_group_array(json_object('id', m.user_id, 'doneAt', k.done_at)) FROM organization_members m
                LEFT JOIN organization_task_marks k ON k.task_id = t.id AND k.user_id = m.user_id WHERE ${TAKERS}) AS people FROM organization_tasks t WHERE t.organization_id = ? AND ${SEEN} ${ORDER}`).bind(organizationId, userId).all();
        return results.map(({ people, ...row }) => ({ ...row, people: JSON.parse(people) }));
    },
    // Para una persona del equipo: las que le tocan, con su propia marca.
    async forMember(db, organizationId, userId) {
        return (await db.prepare(`SELECT t.*, k.done_at FROM organization_tasks t JOIN organization_members m ON ${TAKERS} AND m.user_id = ?2 LEFT JOIN organization_task_marks k ON k.task_id = t.id AND k.user_id = ?2
            WHERE t.organization_id = ?1 ${ORDER}`).bind(organizationId, userId).all()).results;
    },

    // `at`: null quita la marca. `by`: quien dirige, si lo comprobó en persona; vacío, la propia persona. Falso si no es de esa organización,
    // no le toca a esa persona o le corresponde marcarlo a alguien más.
    async mark(db, organizationId, id, userId, at, by = null) {
        const mine = await db.prepare(`SELECT 1 FROM organization_tasks t JOIN organization_members m ON ${TAKERS} AND m.user_id = ? WHERE t.id = ? AND t.organization_id = ? AND t.checked_by = ?`).bind(userId, id, organizationId, by ? 'director' : 'self').first();
        if (!mine) return false;
        await (at ? db.prepare('INSERT OR IGNORE INTO organization_task_marks (task_id, user_id, done_at, marked_by) VALUES (?, ?, ?, ?)').bind(id, userId, at, by)
            : db.prepare('DELETE FROM organization_task_marks WHERE task_id = ? AND user_id = ?').bind(id, userId)).run();
        return true;
    },
    async delete(db, organizationId, id, by) {
        return (await db.prepare(`DELETE FROM organization_tasks AS t WHERE id = ? AND organization_id = ? AND ${SEEN}`).bind(id, organizationId, by).run()).meta.changes > 0;
    }
};
