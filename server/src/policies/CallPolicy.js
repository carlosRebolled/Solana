// Quién ve y cambia una llamada: quien la pidió, y el equipo con el permiso `calls` (StaffPolicy). La de otra persona cuenta como
// inexistente, para que nadie averigüe cuáles hay.
import { forbidden, notFound } from '../lib/http.js';
import { Call } from '../models/Call.js';
import { isStaff } from './StaffPolicy.js';

const missing = () => notFound('Llamada no encontrada.');

export function ensureStudent(user) {
    if (isStaff(user)) throw forbidden('Tu cuenta es del equipo: las llamadas se atienden desde el panel.');
}
export async function findOwnCall(env, user, id) {
    const row = await Call.find(env.DB, id);
    if (!row || row.user_id !== user.id) throw missing();
    return row;
}
export const findCall = async (env, id) => (await Call.find(env.DB, id)) ?? (() => { throw missing(); })();
