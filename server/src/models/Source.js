// Modelo Source (tabla sources): biblioteca de fuentes del blog. Y PostPerformance (post_performance): lo que dice Google de cada artículo.
const FIELDS = ['title', 'author', 'year', 'url', 'origin', 'topic', 'supports', 'checks'];

export const Source = {
    async all(db) {
        return (await db.prepare(`SELECT s.id, ${FIELDS.map((name) => `s.${name}`).join(', ')}, s.updated_at, u.full_name AS author_name FROM sources s LEFT JOIN users u ON u.id = s.created_by ORDER BY s.title LIMIT 1000`).all()).results;
    },
    find: (db, id) => db.prepare('SELECT * FROM sources WHERE id = ?').bind(id).first(),
    findByUrl: (db, url) => db.prepare('SELECT id, title FROM sources WHERE url = ?').bind(url).first(),

    create: (db, id, data, userId, at) => db.prepare(`INSERT INTO sources (id, ${FIELDS.join(', ')}, created_by, created_at, updated_at) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?, ?)`)
        .bind(id, ...FIELDS.map((name) => data[name]), userId, at, at).run(),

    // `version`: igual que en Course.update.
    async update(db, id, data, at, version = null) {
        return (await db.prepare(`UPDATE sources SET ${FIELDS.map((name) => `${name} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)`)
            .bind(...FIELDS.map((name) => data[name]), at, id, version, version).run()).meta.changes;
    },
    delete: (db, id) => db.prepare('DELETE FROM sources WHERE id = ?').bind(id).run(),

    // Las fuentes escritas en cada artículo, para saber dónde se usa cada una.
    async citedIn(db) {
        return (await db.prepare("SELECT id, title_es, title_en, sources FROM posts WHERE sources <> '' LIMIT 1000").all()).results;
    }
};

export const PostPerformance = {
    async months(db) {
        return (await db.prepare('SELECT DISTINCT month FROM post_performance ORDER BY month DESC LIMIT 36').all()).results.map((row) => row.month);
    },
    // Cada artículo que ya salió, con lo de ese mes y los clics del mes anterior (`before`). Sin datos, sus cifras van en null.
    async of(db, month, before, now) {
        return (await db.prepare(`SELECT p.id, p.title_es, p.title_en, p.keyword, p.published_at, p.updated_at, m.clicks, m.impressions, m.position, b.clicks AS clicks_before
            FROM posts p LEFT JOIN post_performance m ON m.post_id = p.id AND m.month = ? LEFT JOIN post_performance b ON b.post_id = p.id AND b.month = ?
            WHERE p.status = 'published' AND (p.published_at IS NULL OR p.published_at <= ?) ORDER BY m.clicks IS NULL, m.clicks DESC, m.impressions DESC, p.published_at DESC LIMIT 500`).bind(month, before, now).all()).results;
    },
    // Lo del mes se cambia entero: cargar el archivo otra vez no suma dos veces.
    replace: (db, month, rows) => db.batch([
        db.prepare('DELETE FROM post_performance WHERE month = ?').bind(month),
        ...rows.map((row) => db.prepare('INSERT INTO post_performance (post_id, month, clicks, impressions, position) SELECT id, ?, ?, ?, ? FROM posts WHERE id = ?').bind(month, row.clicks, row.impressions, row.position, row.post_id))
    ])
};
