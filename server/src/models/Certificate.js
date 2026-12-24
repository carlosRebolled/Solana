// Modelo Certificate (tabla certificates): certificados de finalización con folio verificable.
import { randomBytes } from '../lib/crypto.js';

// Sin letras ni números que se confunden al copiarlos (0/O, 1/I/L).
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

// Folio nuevo, por ejemplo SFS-7K3Q-X9M2 (unos 40 bits al azar: no se puede adivinar).
export function newFolio() {
    const chars = [...randomBytes(8)].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
    return `SFS-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

// Acepta el folio con o sin guiones, en minúsculas o con espacios. Devuelve null si no tiene la forma.
export function normalizeFolio(value) {
    const plain = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^SFS[A-Z0-9]{8}$/.test(plain)) return null;
    return `SFS-${plain.slice(3, 7)}-${plain.slice(7)}`;
}

export const Certificate = {
    find: (db, id) => db.prepare('SELECT * FROM certificates WHERE id = ?').bind(id).first(),

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT * FROM certificates WHERE user_id = ? ORDER BY issued_at').bind(userId).all();
        return results;
    },

    // Cursos con acceso, todas sus clases completadas y sus exámenes (los quizzes publicados) aprobados, que todavía no tienen certificado.
    async pendingFor(db, userId) {
        const { results } = await db.prepare(`SELECT c.id, c.title_es, c.title_en, c.status, c.price_cents, c.early_price_cents, c.launch_date, COUNT(l.position) AS total,
                SUM(CASE WHEN p.position IS NULL THEN 0 ELSE 1 END) AS done
            FROM enrollments e
            JOIN courses c ON c.id = e.course_id
            JOIN lessons l ON l.course_id = c.id AND l.status = 'published'
            LEFT JOIN lesson_progress p ON p.user_id = e.user_id AND p.course_id = l.course_id AND p.position = l.position
            WHERE e.user_id = ? AND NOT EXISTS (SELECT 1 FROM certificates x WHERE x.user_id = e.user_id AND x.course_id = e.course_id)
                AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.course_id = c.id AND a.kind = 'quiz' AND a.status = 'published' AND NOT EXISTS (
                    SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.user_id = e.user_id AND s.status = 'graded' AND s.grade >= COALESCE(a.pass_grade, 0)))
            GROUP BY c.id, c.title_es, c.title_en
            HAVING total > 0 AND done = total`).bind(userId).all();
        return results;
    },

    // INSERT OR IGNORE: si dos pestañas terminan el curso a la vez, queda un solo certificado.
    createStatement: (db, row) => db.prepare(`INSERT OR IGNORE INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons, issued_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(row.id, row.userId, row.courseId, row.holderName, row.titleEs, row.titleEn, row.lessons, row.issuedAt),

    // Solo si cambia: anular dos veces no mueve la fecha.
    setRevokedStatement: (db, id, revokedAt) => db.prepare('UPDATE certificates SET revoked_at = ?1 WHERE id = ?2 AND (revoked_at IS NULL) = (?1 IS NOT NULL)').bind(revokedAt, id),

    // Lo que ve la propia persona y el panel.
    toPublic: (row) => ({
        folio: row.id, course: row.course_id, name: row.holder_name, titleEs: row.course_title_es, titleEn: row.course_title_en,
        lessons: row.lessons, issuedAt: row.issued_at, revoked: Boolean(row.revoked_at), revokedAt: row.revoked_at ?? null
    }),

    // Lo que ve cualquiera que verifica el folio: lo impreso en el certificado y el id del curso, para enlazar su ficha. Ni correo ni cuenta.
    toVerification: (row) => ({
        folio: row.id, course: row.course_id, name: row.holder_name, titleEs: row.course_title_es, titleEn: row.course_title_en,
        lessons: row.lessons, issuedAt: row.issued_at, valid: !row.revoked_at
    })
};
