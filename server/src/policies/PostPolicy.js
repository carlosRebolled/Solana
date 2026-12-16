// Quién puede borrar un artículo: el administrador, o el colaborador que lo escribió.
import { forbidden } from '../lib/http.js';

export function ensureCanDeletePost(user, post) {
    if (user.role !== 'admin' && post.author_id !== user.id) throw forbidden('Solo puedes borrar los artículos que escribiste.');
}
