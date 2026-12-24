// Límites sobre la propia cuenta del administrador: no puede quitarse el rol, desactivarse ni
// borrarse (otro administrador tendría que hacerlo).
import { forbidden } from '../lib/http.js';

export function ensureCanUpdate(actor, targetId, data) {
    if (targetId === actor.id && (data.role !== 'admin' || data.status !== 'active')) throw forbidden('No puedes quitarte el rol de administrador ni desactivar tu propia cuenta.');
}

// La propia contraseña se cambia con la actual (POST /api/me/password), también para administración.
export function ensureCanSetPassword(actor, targetId) {
    if (targetId === actor.id) throw forbidden('Tu propia contraseña se cambia en «Mi cuenta», con la contraseña actual.');
}

export function ensureCanDelete(actor, targetId) {
    if (targetId === actor.id) throw forbidden('No puedes borrar tu propia cuenta.');
}
