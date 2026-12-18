// Interesados («Avísame») desde el panel: lista y borrado (por ejemplo, si la persona lo pide).
// La descarga en CSV va por /api/admin/export/leads.
import { json, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { CourseLead } from '../../models/CourseLead.js';
import { integer } from '../../lib/validate.js';

export async function index(request, env) {
    await authorize(env, request, 'leads');
    return json({ leads: await CourseLead.all(env.DB) });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    const leadId = integer(id, { field: 'id', min: 1 });
    if (!(await CourseLead.delete(env.DB, leadId))) throw notFound('Interesado no encontrado.');
    await audit(env, request, user, 'lead.delete', String(leadId));
    return json({ ok: true });
}
