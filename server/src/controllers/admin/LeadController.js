// Interesados («Avísame») desde el panel: lista, marca de «ya se le avisó» y borrado (por ejemplo, si la persona lo
// pide). La descarga en CSV va por /api/admin/export/leads.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { CourseLead } from '../../models/CourseLead.js';
import { integer } from '../../lib/validate.js';
import { leadUpdateRequest } from '../../requests/site.js';

export async function index(request, env) {
    await authorize(env, request, 'leads');
    return json({ leads: await CourseLead.all(env.DB) });
}

// El sitio todavía no envía el aviso: el equipo escribe a la persona y lo marca aquí.
export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    const leadId = integer(id, { field: 'id', min: 1 });
    const { notified } = leadUpdateRequest(await readJson(request));
    const notified_at = notified ? new Date().toISOString() : null;
    if (!(await CourseLead.setNotified(env.DB, leadId, notified_at))) throw notFound('Interesado no encontrado.');
    await audit(env, request, user, 'lead.update', String(leadId), { notified });
    return json({ ok: true, notified_at });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    const leadId = integer(id, { field: 'id', min: 1 });
    if (!(await CourseLead.delete(env.DB, leadId))) throw notFound('Interesado no encontrado.');
    await audit(env, request, user, 'lead.delete', String(leadId));
    return json({ ok: true });
}
