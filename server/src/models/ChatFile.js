// Modelo ChatFile (tabla chat_files): el archivo de un mensaje del chat. Vive en R2 y se borra con la conversación.
export const ChatFile = {
    // Con de quién es la conversación, para saber quién lo puede descargar.
    find: (db, id) => db.prepare('SELECT f.id, f.name, f.content_type, f.size, f.storage_key AS key, c.user_id FROM chat_files f JOIN chats c ON c.id = f.chat_id WHERE f.id = ?').bind(id).first(),
    // Va después de guardar el mensaje, en el mismo lote: se une a él por la clave que puso el navegador.
    createStatement: (db, { id, chatId, clientId, fromTeam, name, type, size, key, at }) => db.prepare(`INSERT OR IGNORE INTO chat_files (id, message_id, chat_id, name, content_type, size, storage_key, created_at)
        SELECT ?1, m.id, m.chat_id, ?5, ?6, ?7, ?8, ?9 FROM chat_messages m WHERE m.chat_id = ?2 AND m.client_id = ?3 AND m.from_team = ?4`).bind(id, chatId, clientId, fromTeam ? 1 : 0, name, type, size, key, at),
    keepStatement: (db, key) => db.prepare('DELETE FROM file_trash WHERE key = ?1 AND EXISTS (SELECT 1 FROM chat_files WHERE storage_key = ?1)').bind(key)
};
