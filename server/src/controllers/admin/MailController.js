// Correos del equipo desde el panel: enviados, escribir y borrar del historial.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { mailStatus } from '../../lib/mail.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { SentMail } from '../../models/SentMail.js';
import { sendStaffMail } from '../../services/MailService.js';
import { mailRequest, pageRequest } from '../../requests/site.js';
import { mailListRequest } from '../../requests/lists.js';

// Con «only=status», solo si el servicio está listo (la ventana de escribir no necesita la lista).
export async function index(request, env) {
    await authorize(env, request, 'mail');
    const url = new URL(request.url);
    if (url.searchParams.get('only') === 'status') return json({ status: await mailStatus(env) });
    const page = pageRequest(url);
    const [{ rows, total }, senders, status] = await Promise.all([SentMail.page(env.DB, { ...mailListRequest(url), ...page }), SentMail.senders(env.DB), mailStatus(env)]);
    return json({ mails: rows, total, senders, page: page.page, pageSize: page.pageSize, status });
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
