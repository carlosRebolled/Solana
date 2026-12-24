// Modelo CourseLead (tabla course_leads): interesados en un curso Próximamente («Avísame»).
import { matchesWords, where, words } from './search.js';

// La persona ya tiene ese curso (por su cuenta o por el correo que escribió).
export const ENROLLED = 'EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = l.course_id AND e.user_id IN (l.user_id, (SELECT u.id FROM users u WHERE u.email = l.email)))';

const STATES = { pending: `l.notified_at IS NULL AND NOT ${ENROLLED}`, notified: `l.notified_at IS NOT NULL AND NOT ${ENROLLED}`, enrolled: ENROLLED };

const CONTACT = "trim(course_leads.name || ' · ' || course_leads.phone, ' ·')";

export const CourseLead = {
    // Un correo por curso: si ya estaba, se actualiza sin duplicarlo. No hace falta cuenta, así que alguien podría
    // escribir un correo ajeno: cada nombre y teléfono que había antes se suma a `previous_contact`, los más antiguos
    // primero y hasta 500 letras, para que repetirlo no borre los verdaderos. Las novedades
    // solo se activan aquí (no marcar la casilla no quita un permiso anterior); la cuenta se guarda solo si es la dueña del correo.
    // Quien se vuelve a anotar espera un aviso nuevo.
    save: (db, lead) => db.prepare(`INSERT INTO course_leads (course_id, name, email, phone, language, user_id, consent_at, marketing_opt_in)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
            ON CONFLICT (course_id, email) DO UPDATE SET
                previous_contact = CASE WHEN (course_leads.name <> excluded.name OR (excluded.phone <> '' AND course_leads.phone <> '' AND course_leads.phone <> excluded.phone))
                        AND instr(COALESCE(course_leads.previous_contact, ''), ${CONTACT}) = 0
                    THEN substr(COALESCE(course_leads.previous_contact || ' | ', '') || ${CONTACT}, 1, 500) ELSE course_leads.previous_contact END,
                name = excluded.name, phone = CASE WHEN excluded.phone = '' THEN course_leads.phone ELSE excluded.phone END, language = excluded.language,
                user_id = COALESCE(excluded.user_id, course_leads.user_id), consent_at = excluded.consent_at, updated_at = excluded.consent_at,
                marketing_opt_in = MAX(course_leads.marketing_opt_in, excluded.marketing_opt_in), notified_at = NULL`)
        .bind(lead.course_id, lead.name, lead.email, lead.phone, lead.language, lead.user_id, lead.consent_at, lead.marketing ? 1 : 0).run(),

    // Los filtros de la lista, para su descarga (leadListRequest en requests/lists.js). `status`: por avisar, avisado o ya
    // tiene el curso.
    filter: (data) => where([
        [data.q, matchesWords(['l.name', 'l.email', 'l.phone', 'c.title_es', 'c.title_en']), words(data.q)], [data.course, 'l.course_id = ?', data.course], [STATES[data.status], STATES[data.status]],
        [data.language, 'l.language = ?', data.language], [data.marketing, 'l.marketing_opt_in = 1']
    ]),

    async count(db) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM course_leads').first()).total;
    },

    // Los avisos que pidió una persona con su cuenta o con ese correo, para su ficha.
    async forPerson(db, userId, email) {
        const { results } = await db.prepare(`SELECT l.id, l.course_id, c.title_es AS course_title, c.title_en AS course_title_en, l.created_at, l.notified_at, ${ENROLLED} AS enrolled FROM course_leads l JOIN courses c ON c.id = l.course_id
            WHERE l.user_id = ? OR lower(l.email) = lower(?) ORDER BY l.created_at DESC LIMIT 20`).bind(userId, email).all();
        return results.map((row) => ({ ...row, enrolled: Boolean(row.enrolled) }));
    },

    // Panel: todos, con el título del curso y si la persona ya tiene ese curso.
    async all(db) {
        const { results } = await db.prepare(`SELECT l.id, l.course_id, c.title_es AS course_title, c.title_en AS course_title_en, l.name, l.email, l.phone, l.language, l.user_id,
                l.consent_at, l.created_at, l.updated_at, l.previous_contact, l.marketing_opt_in, l.notified_at, ${ENROLLED} AS enrolled
            FROM course_leads l JOIN courses c ON c.id = l.course_id ORDER BY l.created_at DESC, l.id DESC LIMIT 5000`).all();
        return results.map((row) => ({ ...row, enrolled: Boolean(row.enrolled), marketing_opt_in: Boolean(row.marketing_opt_in) }));
    },

    // Cursos con interesados sin avisar (sin contar a quienes ya lo tienen), con los datos para saber si está a la venta.
    async pending(db) {
        const { results } = await db.prepare(`SELECT c.id, c.title_es, c.title_en, c.status, c.price_cents, c.early_price_cents, c.launch_date, COUNT(*) AS total
            FROM course_leads l JOIN courses c ON c.id = l.course_id WHERE l.notified_at IS NULL AND NOT ${ENROLLED} GROUP BY c.id ORDER BY c.title_es`).all();
        return results;
    },

    find: (db, id) => db.prepare('SELECT * FROM course_leads WHERE id = ?').bind(id).first(),

    // `at`: cuándo se le avisó, o null si todavía no.
    async setNotified(db, id, at) {
        const result = await db.prepare('UPDATE course_leads SET notified_at = ? WHERE id = ?').bind(at, id).run();
        return result.meta.changes;
    },

    // Aparta a una persona antes de escribirle: si otra sesión ya le avisó, o ya tiene el curso, devuelve false y no se le escribe.
    async claim(db, id, at) {
        const result = await db.prepare(`UPDATE course_leads AS l SET notified_at = ? WHERE l.id = ? AND l.notified_at IS NULL AND NOT ${ENROLLED}`).bind(at, id).run();
        return result.meta.changes > 0;
    },

    // Varios a la vez. Quien ya tenía la marca conserva su fecha. Devuelve cuántos cambiaron.
    async setManyNotified(db, ids, at) {
        const result = await db.prepare('UPDATE course_leads SET notified_at = ?1 WHERE id IN (SELECT value FROM json_each(?2)) AND (notified_at IS NULL) = ?3').bind(at, JSON.stringify(ids), at ? 1 : 0).run();
        return result.meta.changes;
    },

    async countForEmail(db, email) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM course_leads WHERE lower(email) = lower(?)').bind(email).first();
        return row.total;
    },

    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM course_leads WHERE course_id = ?').bind(courseId).first();
        return row.total;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM course_leads WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
