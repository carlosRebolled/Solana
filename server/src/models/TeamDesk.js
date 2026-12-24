// Lecturas del trabajo en equipo que salen de varias tablas: quiénes son, lo que hizo cada quien en la semana y lo que tiene fecha.
import { TEAM_KINDS } from './Notification.js';

const STAFF = "role IN ('admin', 'editor') AND status = 'active'";

export const TeamDesk = {
    // Nombres del equipo, sin sus correos: los ve cualquiera que use el panel.
    members: async (db) => (await db.prepare(`SELECT id, full_name AS name, role FROM users WHERE ${STAFF} ORDER BY full_name, id`).all()).results,
    isMember: async (db, id) => Boolean(await db.prepare(`SELECT 1 FROM users WHERE id = ? AND ${STAFF}`).bind(id).first()),

    // Lo que hizo esta persona desde una fecha. Solo lo ve ella.
    weekStatement: (db, userId, since) => db.prepare(`SELECT (SELECT COUNT(DISTINCT chat_id) FROM chat_messages WHERE user_id = ?1 AND from_team = 1 AND created_at >= ?2) AS chats,
        (SELECT COUNT(DISTINCT target) FROM audit_log WHERE user_id = ?1 AND at >= ?2 AND action IN ('lesson.create', 'lesson.update', 'media.video')) AS lessons,
        (SELECT COUNT(DISTINCT target) FROM audit_log WHERE user_id = ?1 AND at >= ?2 AND action IN ('post.create', 'post.update')) AS posts,
        (SELECT COUNT(*) FROM team_tasks WHERE done_by = ?1 AND done_at >= ?2) AS tasks`).bind(userId, since),

    // Aperturas de cursos, avisos del equipo con fecha (no los de una sola persona) y artículos. Los días son de Costa Rica (UTC−6):
    // lo publicado se busca con un día de margen y quien llama lo ajusta.
    async dated(db, from, to) {
        const edge = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 864e5).toISOString();
        const [courses, notices, posts, drafts, waiting] = await db.batch([
            db.prepare("SELECT id, title_es, title_en, status, launch_date FROM courses WHERE launch_date BETWEEN ? AND ? AND status <> 'archived' ORDER BY launch_date, id").bind(from, to),
            db.prepare(`SELECT id, title_es, title_en, event_on, event_time FROM notifications WHERE event_on BETWEEN ? AND ? AND withdrawn_at IS NULL AND audience <> 'user' AND kind IN (${TEAM_KINDS.map((kind) => `'${kind}'`).join(', ')}) ORDER BY event_on LIMIT 300`).bind(from, to),
            db.prepare("SELECT id, title_es, title_en, published_at FROM posts WHERE status = 'published' AND published_at >= ? AND published_at < ? ORDER BY published_at LIMIT 300").bind(edge(from, 0), edge(to, 2)),
            db.prepare("SELECT p.id, p.title_es, p.title_en, p.updated_at, u.full_name AS author FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.status = 'draft' ORDER BY p.updated_at DESC LIMIT 20"),
            db.prepare("SELECT id, title_es, title_en, send_at FROM scheduled_notices WHERE sent_at IS NULL AND canceled_at IS NULL AND audience <> 'user' AND send_at >= ? AND send_at < ? ORDER BY send_at").bind(edge(from, 0), edge(to, 2))
        ]);
        return { courses: courses.results, notices: notices.results, posts: posts.results, drafts: drafts.results, waiting: waiting.results };
    }
};
