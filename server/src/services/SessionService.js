// Sesiones abiertas de la propia persona: dónde tiene la cuenta abierta, y cerrarlas. El navegador nunca recibe el token ni
// su hash: cada sesión se nombra con un id que sale del hash y no sirve para entrar.
import { badRequest, notFound } from '../lib/http.js';
import { readCookie, cookieName } from '../lib/auth.js';
import { sha256 } from '../lib/crypto.js';
import { describeDevice } from '../lib/device.js';
import { Session } from '../models/Session.js';

const publicId = async (tokenHash) => (await sha256(`sesion:${tokenHash}`)).slice(0, 24);
const currentHash = (request) => sha256(readCookie(request, cookieName(request)));

// Las vigentes, con la de este navegador primero y las demás de la más reciente a la más vieja.
async function openSessions(env, request, user) {
    const [current, rows] = await Promise.all([currentHash(request), Session.openForUser(env.DB, user.id, new Date().toISOString())]);
    const list = await Promise.all(rows.map(async (row) => ({ ...row, id: await publicId(row.token_hash), current: row.token_hash === current })));
    return list.sort((a, b) => Number(b.current) - Number(a.current));
}

export async function listSessions(env, request, user) {
    return (await openSessions(env, request, user)).map((row) => ({
        id: row.id, current: row.current, ...describeDevice(row.user_agent), createdAt: row.created_at, lastSeenAt: row.last_seen_at ?? row.created_at
    }));
}

export async function closeSession(env, request, user, id) {
    const session = (await openSessions(env, request, user)).find((row) => row.id === id);
    if (!session) throw notFound('Esa sesión ya no está abierta.');
    if (session.current) throw badRequest('Para salir de este navegador usa «Cerrar sesión».');
    await Session.deleteOwn(env.DB, user.id, session.token_hash);
}

export const closeOtherSessions = async (env, request, user) => Session.deleteOthers(env.DB, user.id, await currentHash(request));
