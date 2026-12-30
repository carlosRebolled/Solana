// Modelo LearningPath (tabla paths): rutas de aprendizaje. `requires` y `course_ids` se guardan como
// listas JSON y se convierten aquí.
export function safeArray(value) {
    try {
        const parsed = JSON.parse(value ?? '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

const FIELDS = ['school_id', 'title_es', 'title_en', 'description_es', 'description_en', 'requires', 'course_ids', 'position', 'final_assignment_id'];
const cast = (row) => ({ ...row, requires: safeArray(row.requires), course_ids: safeArray(row.course_ids) });

export const LearningPath = {
    cast,
    async exists(db, id) {
        return Boolean(await db.prepare('SELECT 1 FROM paths WHERE id = ?').bind(id).first());
    },

    async ids(db) {
        const { results } = await db.prepare('SELECT id FROM paths').all();
        return results.map((row) => row.id);
    },

    // Con las listas ya convertidas.
    async all(db) {
        const { results } = await db.prepare('SELECT * FROM paths ORDER BY position, title_es').all();
        return results.map(cast);
    },

    create: (db, id, data) => db.prepare(`INSERT INTO paths (id, ${FIELDS.join(', ')}) VALUES (?, ${FIELDS.map(() => '?').join(', ')})`)
        .bind(id, ...FIELDS.map((field) => data[field])).run(),

    async update(db, id, data) {
        const result = await db.prepare(`UPDATE paths SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`)
            .bind(...FIELDS.map((field) => data[field]), id).run();
        return result.meta.changes;
    },

    // Las tareas con nota que pueden ser la evaluación final de una ruta.
    async finals(db) {
        return (await db.prepare("SELECT id, course_id, kind, title_es, title_en FROM assignments WHERE kind <> 'questionnaire' AND status = 'published' ORDER BY course_id, position").all()).results;
    },

    deleteStatement: (db, id) => db.prepare('DELETE FROM paths WHERE id = ?').bind(id),
    setRequiresStatement: (db, id, requires) => db.prepare('UPDATE paths SET requires = ? WHERE id = ?').bind(JSON.stringify(requires), id),
    detachSchoolStatement: (db, schoolId) => db.prepare('UPDATE paths SET school_id = NULL WHERE school_id = ?').bind(schoolId)
};
