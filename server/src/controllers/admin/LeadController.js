// Interesados («Avísame») desde el panel: lista, marca de «ya se le avisó» y borrado (por ejemplo, si la persona lo
// pide). La descarga en CSV va por /api/admin/export/leads.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { CourseLead } from '../../models/CourseLead.js';
import { canPay } from '../../lib/buyable.js';
import { integer } from '../../lib/validate.js';
import { leadUpdateRequest } from '../../requests/site.js';
import { leadsUpdateRequest } from '../../requests/lists.js';

export async function index(request, env) {
    await authorize(env, request, 'leads');
    const [leads, total] = await Promise.all([CourseLead.all(env.DB), CourseLead.count(env.DB)]);
    // Con los pagos apagados, a nadie se le puede decir que ya puede comprar.
    return json({ leads, total, paymentsOpen: canPay(env) });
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

// Varios a la vez, después de escribirles.
export async function updateMany(request, env) {
    const user = await authorize(env, request, 'leads');
    const { ids, notified } = leadsUpdateRequest(await readJson(request));
    const notified_at = notified ? new Date().toISOString() : null;
    const changed = await CourseLead.setManyNotified(env.DB, ids, notified_at);
    if (changed) await audit(env, request, user, 'lead.update', changed === 1 ? '1 persona' : `${changed} personas`, { notified });
    return json({ ok: true, changed, notified_at });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'leads');
    const leadId = integer(id, { field: 'id', min: 1 });
    if (!(await CourseLead.delete(env.DB, leadId))) throw notFound('Interesado no encontrado.');
    await audit(env, request, user, 'lead.delete', String(leadId));
    return json({ ok: true });
}
