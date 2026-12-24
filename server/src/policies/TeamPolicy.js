// Tareas y notas del equipo: cada quien cambia y borra lo que escribió; la administración, todo.
import { forbidden } from '../lib/http.js';
import { abilities } from './StaffPolicy.js';

export const canChange = (user, authorId) => user.role === 'admin' || authorId === user.id;

// Lo que se anota o se enlaza es de otra sección: hace falta también su permiso.
const SECTION = { feedback: 'feedback', chat: 'chat', course: 'catalog', post: 'blog' };
export function ensureCanOpen(user, type) {
    if (!abilities[SECTION[type]](user)) throw forbidden();
}

export function ensureCanChangeTask(user, task) {
    if (!canChange(user, task.created_by)) throw forbidden('Solo puedes cambiar los pendientes que creaste. Sí puedes marcarlo como hecho.');
}
export function ensureCanDeleteNote(user, note) {
    if (!canChange(user, note.author_id)) throw forbidden('Solo puedes borrar las notas que escribiste.');
}
