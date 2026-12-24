// Modelo TeamNote (tabla team_notes): notas del equipo sobre un mensaje, una conversación, un curso o un artículo. Las de
// una persona van aparte (PersonNote.js), y ninguna sale hacia el campus.
const COLUMN = { feedback: 'feedback_id', chat: 'chat_id', course: 'course_id', post: 'post_id' };
export const NOTE_TYPES = Object.keys(COLUMN);

// Notas de una fila, para buscar en ellas y contarlas. `alias`: la tabla de la que es la fila.
export const notesOf = (type, row, select) => `(SELECT ${select} FROM team_notes WHERE team_notes.${COLUMN[type]} = ${row}.id)`;

// Todas las notas de una fila en un solo texto, para el archivo CSV.
export const notesText = (type, row) => `(SELECT group_concat(line, ' | ') FROM (SELECT substr(n.created_at, 1, 10) || coalesce(' ' || u.full_name, '') || ': ' || n.body AS line FROM team_notes n LEFT JOIN users u ON u.id = n.author_id
    WHERE n.${COLUMN[type]} = ${row}.id ORDER BY n.id))`;

export const TeamNote = {
    // De la más vieja a la más nueva, con el nombre de quien la escribió. `target`: de cuál es.
    listStatement: (db, type, ids) => db.prepare(`SELECT n.id, n.${COLUMN[type]} AS target, n.body, n.author_id, n.created_at, u.full_name AS author FROM team_notes n LEFT JOIN users u ON u.id = n.author_id
        WHERE n.${COLUMN[type]} IN (SELECT value FROM json_each(?)) ORDER BY n.id`).bind(JSON.stringify(ids)),
    async find(db, id) {
        const row = await db.prepare('SELECT * FROM team_notes WHERE id = ?').bind(id).first();
        const type = row && NOTE_TYPES.find((key) => row[COLUMN[key]] !== null);
        return row && { id: row.id, author_id: row.author_id, type, target: row[COLUMN[type]] };
    },
    create: (db, type, target, body, userId) => db.prepare(`INSERT INTO team_notes (${COLUMN[type]}, body, author_id, created_at) VALUES (?, ?, ?, ?)`).bind(target, body, userId, new Date().toISOString()).run(),
    delete: async (db, id) => (await db.prepare('DELETE FROM team_notes WHERE id = ?').bind(id).run()).meta.changes > 0
};
