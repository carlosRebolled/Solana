// Modelo School (tabla schools). Cada escuela agrupa los cursos de un tema (courses.topic).
export const SCHOOL_COLORS = ['lime', 'leaf', 'sky', 'sun', 'clay', 'moss'];
export const SCHOOL_SHAPES = ['compass', 'leaf', 'mountain', 'sun', 'people', 'tent'];

const FIELDS = ['topic', 'title_es', 'title_en', 'description_es', 'description_en', 'image', 'color', 'shape', 'position'];

export const School = {
    find: (db, id) => db.prepare('SELECT * FROM schools WHERE id = ?').bind(id).first(),

    async ids(db) {
        const { results } = await db.prepare('SELECT id FROM schools').all();
        return results.map((row) => row.id);
    },

    async topics(db) {
        const { results } = await db.prepare('SELECT topic FROM schools').all();
        return results.map((row) => row.topic);
    },

    async all(db) {
        const { results } = await db.prepare('SELECT * FROM schools ORDER BY position, title_es').all();
        return results;
    },

    async allWithCounts(db) {
        const { results } = await db.prepare('SELECT s.*, (SELECT COUNT(*) FROM courses c WHERE c.topic = s.topic) AS course_count FROM schools s ORDER BY position, title_es').all();
        return results;
    },

    async topicTaken(db, topic, { except = null } = {}) {
        const row = except
            ? await db.prepare('SELECT 1 FROM schools WHERE topic = ? AND id != ?').bind(topic, except).first()
            : await db.prepare('SELECT 1 FROM schools WHERE topic = ?').bind(topic).first();
        return Boolean(row);
    },

    async exists(db, id) {
        return Boolean(await db.prepare('SELECT 1 FROM schools WHERE id = ?').bind(id).first());
    },

    create: (db, id, data) => db.prepare(`INSERT INTO schools (id, ${FIELDS.join(', ')}) VALUES (?, ${FIELDS.map(() => '?').join(', ')})`)
        .bind(id, ...FIELDS.map((field) => data[field])).run(),

    updateStatement: (db, id, data) => db.prepare(`UPDATE schools SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`)
        .bind(...FIELDS.map((field) => data[field]), id),

    deleteStatement: (db, id) => db.prepare('DELETE FROM schools WHERE id = ?').bind(id),

    // Escuelas cuyo ícono es un logo (shape = 'logo:<archivo>').
    async logoUsage(db, file) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM schools WHERE shape = ?').bind(`logo:${file}`).first();
        return row.total;
    },

    // Las escuelas con una de las formas del sitio pasan a usar ese logo.
    useLogoForShapeStatement: (db, shape, file) => db.prepare('UPDATE schools SET shape = ? WHERE shape = ?').bind(`logo:${file}`, shape),

    // Un logo subido de nuevo con otra extensión: las escuelas que lo usaban pasan al nuevo archivo.
    replaceLogo: (db, from, to) => db.prepare('UPDATE schools SET shape = ? WHERE shape = ?').bind(`logo:${to}`, `logo:${from}`).run()
};
