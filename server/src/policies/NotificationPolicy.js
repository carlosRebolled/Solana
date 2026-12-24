// Notificaciones del historial. El administrador ve y retira todas. El colaborador ve las que fueron para un grupo y las
// suyas, y retira solo las suyas; lo ajeno cuenta como inexistente, para no revelar a quién se le escribió.
import { forbidden, notFound } from '../lib/http.js';
import { TEAM_KINDS } from '../models/Notification.js';

export const seesAll = (user) => user.role === 'admin';

export function ensureCanSee(user, row) {
    if (!row) throw notFound('Notificación no encontrada.');
    if (seesAll(user) || row.created_by === user.id) return;
    if (!TEAM_KINDS.includes(row.kind) || row.audience === 'user') throw notFound('Notificación no encontrada.');
}

// Un aviso programado: cualquiera del equipo ve los de grupo; lo cambia o lo cancela quien lo programó o la administración.
export function ensureCanChangeScheduled(user, row) {
    if (!row || (!seesAll(user) && row.audience === 'user' && row.created_by !== user.id)) throw notFound('Notificación no encontrada.');
    if (!seesAll(user) && row.created_by !== user.id) throw forbidden('Solo puedes cambiar los avisos que programaste.');
}

export function ensureCanWithdraw(user, row) {
    ensureCanSee(user, row);
    if (!seesAll(user) && row.created_by !== user.id) throw forbidden('Solo puedes retirar las notificaciones que enviaste.');
}
