// Correos del equipo desde el panel: enviados, escribir y borrar del historial.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { mailStatus } from '../../lib/mail.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { SentMail } from '../../models/SentMail.js';
import { sendStaffMail } from '../../services/MailService.js';
import { auditFilterRequest, mailRequest, pageRequest } from '../../requests/site.js';

export async function index(request, env) {
    await authorize(env, request, 'mail');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, total } = await SentMail.page(env.DB, { q: auditFilterRequest(url).q, ...page });
    return json({ mails: rows, total, page: page.page, pageSize: page.pageSize, status: await mailStatus(env) });
}

export async function store(request, env) {
    const user = await authorize(env, request, 'mail');
    const mail = await sendStaffMail(env, user, mailRequest(await readJson(request)));
    await audit(env, request, user, 'mail.send', mail.id, { title: mail.subject });
    return json({ ok: true, id: mail.id }, { status: 201 });
}

// Solo lo quita del historial del panel: el correo ya enviado no se puede retirar.
export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'mail');
    if (!(await SentMail.delete(env.DB, id))) throw notFound('Correo no encontrado.');
    await audit(env, request, user, 'mail.delete', id);
    return json({ ok: true });
}
