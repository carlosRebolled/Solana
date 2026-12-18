// Modelo Post (tabla posts): artículos del blog.
export const POST_STATUSES = ['draft', 'published'];
// Mismos temas que las píldoras de blog.html (site/js/posts.js).
export const POST_TOPICS = ['campo', 'biodiversidad', 'educacion'];

const FIELDS = ['status', 'topic', 'image', 'course_id', 'title_es', 'title_en', 'excerpt_es', 'excerpt_en', 'body_es', 'body_en'];

export const Post = {
    find: (db, id) => db.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first(),

    // Panel: todos, con el nombre de quien lo escribió (sin el texto completo).
    async all(db) {
        const { results } = await db.prepare(`SELECT p.id, p.status, p.topic, p.image, p.course_id, p.title_es, p.author_id, p.published_at, p.updated_at, u.full_name AS author_name
            FROM posts p LEFT JOIN users u ON u.id = p.author_id ORDER BY COALESCE(p.published_at, p.created_at) DESC`).all();
        return results;
    },

    // Sitio: solo los publicados, del más reciente al más antiguo.
    async published(db) {
        const { results } = await db.prepare(`SELECT id, topic, image, course_id, title_es, title_en, excerpt_es, excerpt_en, body_es, body_en, published_at
            FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 200`).all();
        return results;
    },

    create: (db, id, data, authorId, publishedAt) => db.prepare(`INSERT INTO posts (id, ${FIELDS.join(', ')}, author_id, published_at) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?)`)
        .bind(id, ...FIELDS.map((field) => data[field]), authorId, publishedAt).run(),

    async update(db, id, data, publishedAt) {
        const result = await db.prepare(`UPDATE posts SET ${FIELDS.map((field) => `${field} = ?`).join(', ')}, published_at = ?, updated_at = ? WHERE id = ?`)
            .bind(...FIELDS.map((field) => data[field]), publishedAt, new Date().toISOString(), id).run();
        return result.meta.changes;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
