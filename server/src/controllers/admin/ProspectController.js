// Panel → Organizaciones → Interesadas: instituciones que preguntaron y qué sigue con cada una.
import { json, readJson, badRequest, conflict, notFound, stale } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { newId } from '../../lib/crypto.js';
import { version } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Prospect } from '../../models/Prospect.js';
import { TeamDesk } from '../../models/TeamDesk.js';
import { prospectRequest } from '../../requests/organizations.js';

export async function index(request, env) {
    await authorize(env, request, 'sales');
    const [prospects, waiting, team] = await Promise.all([Prospect.all(env.DB), Prospect.waiting(env.DB), TeamDesk.members(env.DB)]);
    return json({ prospects, waiting, team });
}

async function input(env, body) {
    const data = prospectRequest(body);
    if (data.owner_id && !(await TeamDesk.isMember(env.DB, data.owner_id))) throw badRequest('Elige a alguien del equipo.', { field: 'owner_id' });
    return data;
}

export async function store(request, env) {
    const user = await authorize(env, request, 'sales');
    const body = await readJson(request);
    const data = await input(env, body);
    const message = body.feedback_id ? String(body.feedback_id) : null;
    if (message && !(await Prospect.isMessage(env.DB, message))) throw notFound('Mensaje no encontrado.');
    if (message && (await Prospect.fromFeedback(env.DB, message))) throw conflict('Ese mensaje ya tiene seguimiento.');
    const id = newId();
    await Prospect.create(env.DB, id, data, message, new Date().toISOString());
    await audit(env, request, user, 'prospect.create', id, { name: data.name });
    return json({ id }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const before = await Prospect.find(env.DB, id);
    if (!before) throw notFound('Institución no encontrada.');
    const body = await readJson(request);
    const data = await input(env, body);
    if (!(await Prospect.update(env.DB, id, data, new Date().toISOString(), version(body.updated_at)))) throw stale();
    await audit(env, request, user, 'prospect.update', id, { name: data.name, ...(before.stage === data.stage ? {} : { stage: data.stage }) });
    return json({ ok: true });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const row = await Prospect.find(env.DB, id);
    if (!row) throw notFound('Institución no encontrada.');
    await Prospect.delete(env.DB, id);
    await audit(env, request, user, 'prospect.delete', id, { name: row.name });
    return json({ ok: true });
}
