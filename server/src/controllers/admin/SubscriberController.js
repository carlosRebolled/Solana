// Boletín del blog y programas pedidos, desde el panel (sección «Interesados»). Las descargas van por /api/admin/export/.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Subscriber, SyllabusRequest } from '../../models/Subscriber.js';
import { subscriberUpdateRequest } from '../../requests/newsletter.js';

export async function index(request, env) {
    await authorize(env, request, 'leads');
    const [subscribers, syllabus] = await Promise.all([Subscriber.all(env.DB), SyllabusRequest.all(env.DB)]);
    return json({ subscribers, syllabus });
}

// Dar de baja (o reactivar) a quien lo pide por correo.
export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    const { status } = subscriberUpdateRequest(await readJson(request));
    if (!(await Subscriber.setStatus(env.DB, id, status, new Date().toISOString()))) throw notFound('Suscripción no encontrada.');
    await audit(env, request, user, 'subscriber.update', id, { status });
    return json({ ok: true, status });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    if (!(await Subscriber.delete(env.DB, id))) throw notFound('Suscripción no encontrada.');
    await audit(env, request, user, 'subscriber.delete', id);
    return json({ ok: true });
}

export async function destroySyllabus(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    if (!(await SyllabusRequest.delete(env.DB, id))) throw notFound('Solicitud no encontrada.');
    await audit(env, request, user, 'syllabus.delete', id);
    return json({ ok: true });
}
