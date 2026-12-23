// Modelo Post (tabla posts): artículos del blog.
export const POST_STATUSES = ['draft', 'published'];
// Mismos temas que las píldoras de blog.html (site/js/posts.js).
export const POST_TOPICS = ['campo', 'biodiversidad', 'educacion'];

// Lo que muestra el sitio de cada artículo (además del id y la fecha).
const SHOWN = ['topic', 'image', 'course_id', 'title_es', 'title_en', 'excerpt_es', 'excerpt_en', 'body_es', 'body_en', 'seo_title_es', 'seo_title_en', 'seo_description_es', 'seo_description_en', 'image_alt_es', 'image_alt_en', 'sources'];
const FIELDS = ['status', ...SHOWN];
// Los textos opcionales que no vienen se guardan vacíos.
const valuesOf = (data) => FIELDS.map((field) => (data[field] === undefined ? '' : data[field]));

export const Post = {
    find: (db, id) => db.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first(),

    // Panel: todos, con el nombre de quien lo escribió (sin el texto completo). `missing_en` y `missing_es`: falta el título
    // o el texto en ese idioma.
    async all(db) {
        const { results } = await db.prepare(`SELECT p.id, p.status, p.topic, p.image, p.course_id, p.title_es, p.title_en, p.author_id, p.published_at, p.updated_at, u.full_name AS author_name,
                (trim(coalesce(p.title_en, '')) = '' OR trim(coalesce(p.body_en, '')) = '') AS missing_en,
                (trim(p.title_es) = '' OR trim(coalesce(p.body_es, '')) = '') AS missing_es
            FROM posts p LEFT JOIN users u ON u.id = p.author_id ORDER BY COALESCE(p.published_at, p.created_at) DESC`).all();
        return results;
    },

    // Sitio: solo los publicados, del más reciente al más antiguo. Lo que falte en español se lee en inglés (al revés lo hace
    // el sitio: editorial.js).
    async published(db) {
        const { results } = await db.prepare(`SELECT id, ${SHOWN.join(', ')}, published_at, updated_at FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 200`).all();
        return results.map((post) => ({ ...post, body_es: post.body_es || post.body_en, excerpt_es: post.excerpt_es || post.excerpt_en, image_alt_es: post.image_alt_es || post.image_alt_en }));
    },

    findPublished: (db, id) => db.prepare("SELECT * FROM posts WHERE id = ? AND status = 'published'").bind(id).first(),

    // Para el mapa del sitio.
    async publishedDates(db) {
        const { results } = await db.prepare("SELECT id, updated_at FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 5000").all();
        return results;
    },

    create: (db, id, data, authorId, publishedAt) => db.prepare(`INSERT INTO posts (id, ${FIELDS.join(', ')}, author_id, published_at) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?)`)
        .bind(id, ...valuesOf(data), authorId, publishedAt).run(),

    // `version`: igual que en Course.update.
    async update(db, id, data, publishedAt, version = null) {
        const now = new Date().toISOString();
        const result = await db.prepare(`UPDATE posts SET ${FIELDS.map((field) => `${field} = ?`).join(', ')}, published_at = ?, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)`)
            .bind(...valuesOf(data), publishedAt, now, id, version, version).run();
        return result.meta.changes ? now : null;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
