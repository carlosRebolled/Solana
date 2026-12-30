// Modelo CourseSurvey (tabla course_surveys): la encuesta que contesta quien termina un curso. Al equipo le llega sin nombre.
export const CourseSurvey = {
    async forUser(db, userId) {
        return (await db.prepare('SELECT course_id AS course, clarity, useful, recommend, comment FROM course_surveys WHERE user_id = ?').bind(userId).all()).results;
    },
    save: (db, userId, courseId, data, at) => db.prepare(`INSERT INTO course_surveys (user_id, course_id, clarity, useful, recommend, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, course_id) DO UPDATE SET clarity = excluded.clarity, useful = excluded.useful, recommend = excluded.recommend, comment = excluded.comment, created_at = excluded.created_at`)
        .bind(userId, courseId, data.clarity, data.useful, data.recommend, data.comment, at).run(),
    // Sin la persona ni la hora exacta.
    async all(db) {
        return (await db.prepare(`SELECT s.course_id, c.title_es AS course_title, c.title_en AS course_title_en, s.clarity, s.useful, s.recommend, s.comment, substr(s.created_at, 1, 10) AS day
            FROM course_surveys s JOIN courses c ON c.id = s.course_id ORDER BY s.created_at DESC`).all()).results;
    }
};
