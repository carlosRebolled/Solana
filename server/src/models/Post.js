// Modelo Post (tabla posts): artículos del blog.
import { notesOf } from './TeamNote.js';

export const POST_STATUSES = ['draft', 'published'];
// Mismos temas que las píldoras de blog.html (site/js/posts.js).
export const POST_TOPICS = ['campo', 'biodiversidad', 'educacion', 'habilidades', 'liderazgo', 'campamentos'];

// Lo que muestra el sitio de cada artículo (además del id y la fecha).
const SHOWN = ['topic', 'image', 'course_id', 'title_es', 'title_en', 'excerpt_es', 'excerpt_en', 'body_es', 'body_en', 'seo_title_es', 'seo_title_en', 'seo_description_es', 'seo_description_en', 'image_alt_es', 'image_alt_en', 'sources'];
// La ficha editorial y quién lo aprobó: solo para el equipo.
const EDITORIAL = ['keyword', 'keywords', 'audience', 'problem', 'stage', 'kind', 'cta', 'evidence', 'approved_at', 'approved_by'];
const FIELDS = ['status', ...SHOWN, ...EDITORIAL];
// Los textos opcionales que no vienen se guardan vacíos.
const valuesOf = (data) => FIELDS.map((field) => (data[field] === undefined ? '' : data[field]));

// Lo que ya se puede leer: publicado y con su fecha cumplida. Un artículo programado sale solo cuando llega su hora, sin tarea diaria.
const LIVE = "status = 'published' AND (published_at IS NULL OR published_at <= ?)";
const now = () => new Date().toISOString();

export const Post = {
    find: (db, id) => db.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first(),

    // Panel: todos, con el nombre de quien lo escribió (sin el texto completo). `missing_en` y `missing_es`: falta el título
    // o el texto en ese idioma.
    async all(db) {
        const { results } = await db.prepare(`SELECT p.id, p.status, p.topic, p.image, p.course_id, p.title_es, p.title_en, p.author_id, p.published_at, p.updated_at, p.keyword, p.approved_at, (SELECT a.full_name FROM users a WHERE a.id = p.approved_by) AS approved_name, u.full_name AS author_name, ${notesOf('post', 'p', 'COUNT(*)')} AS notes,
                (trim(coalesce(p.title_en, '')) = '' OR trim(coalesce(p.body_en, '')) = '') AS missing_en,
                (trim(p.title_es) = '' OR trim(coalesce(p.body_es, '')) = '') AS missing_es
            FROM posts p LEFT JOIN users u ON u.id = p.author_id ORDER BY COALESCE(p.published_at, p.created_at) DESC`).all();
        return results;
    },

    // Sitio: solo los publicados, del más reciente al más antiguo. Lo que falte en español se lee en inglés (al revés lo hace
    // el sitio: editorial.js).
    async published(db) {
        const { results } = await db.prepare(`SELECT id, ${SHOWN.join(', ')}, published_at, updated_at FROM posts WHERE ${LIVE} ORDER BY published_at DESC LIMIT 200`).bind(now()).all();
        return results.map((post) => ({ ...post, body_es: post.body_es || post.body_en, excerpt_es: post.excerpt_es || post.excerpt_en, image_alt_es: post.image_alt_es || post.image_alt_en }));
    },

    // Los textos de los demás artículos, para compararlos antes de publicar uno.
    async others(db, id) {
        return (await db.prepare('SELECT id, title_es, title_en, body_es, body_en FROM posts WHERE id <> ? ORDER BY updated_at DESC LIMIT 500').bind(id).all()).results;
    },

    findPublished: (db, id) => db.prepare(`SELECT * FROM posts WHERE id = ? AND ${LIVE}`).bind(id, now()).first(),

    // Para el mapa del sitio.
    async publishedDates(db) {
        const { results } = await db.prepare(`SELECT id, max(updated_at, coalesce(published_at, '')) AS updated_at FROM posts WHERE ${LIVE} ORDER BY published_at DESC LIMIT 5000`).bind(now()).all();
        return results;
    },

    create: (db, id, data, authorId, publishedAt) => db.prepare(`INSERT INTO posts (id, ${FIELDS.join(', ')}, author_id, published_at) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?)`)
        .bind(id, ...valuesOf(data), authorId, publishedAt).run(),

    // `version`: igual que en Course.update.
    async update(db, id, data, publishedAt, version = null) {
        const at = now();
        const result = await db.prepare(`UPDATE posts SET ${FIELDS.map((field) => `${field} = ?`).join(', ')}, published_at = ?, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)`)
            .bind(...valuesOf(data), publishedAt, at, id, version, version).run();
        return result.meta.changes ? at : null;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
