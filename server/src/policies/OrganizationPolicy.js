// Quién puede ver y administrar una organización: su equipo la ve y solo sus directores la administran.
import { forbidden, notFound } from '../lib/http.js';
import { Organization } from '../models/Organization.js';

// `waiting`: también quien espera el permiso de su madre, padre o tutor.
export async function memberOf(env, user, id, { waiting = false } = {}) {
    const [organization, member] = await Promise.all([Organization.find(env.DB, id), Organization.member(env.DB, id, user.id)]);
    // La misma respuesta si no existe o si es de otras personas: no revela qué organizaciones hay.
    if (!organization || !member || member.left_at) throw notFound('Organización no encontrada.');
    if (member.waiting && !waiting) throw forbidden('Tu cuenta espera el permiso de tu madre, padre o tutor.');
    return { organization, member };
}

export async function directorOf(env, user, id) {
    const found = await memberOf(env, user, id);
    if (found.member.role !== 'director') throw forbidden('Solo quienes dirigen la organización pueden hacer esto.');
    return found;
}
