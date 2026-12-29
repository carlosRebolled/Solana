// Boletín desde el panel: lo enviado, escribir a los suscritos, detener un envío y el aviso automático de artículos nuevos.
import { json, readJson, notFound, isConfirmed } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Newsletter } from '../../models/Newsletter.js';
import { newsletterOverview, sendIssue, setAutomatic } from '../../services/NewsletterService.js';
import { automaticRequest, issueRequest } from '../../requests/newsletter.js';

export async function index(request, env) {
    await authorize(env, request, 'leads');
    return json(await newsletterOverview(env));
}

// Los correos salen después de responder (index.js).
export async function store(request, env) {
    const user = await authorize(env, request, 'mail');
    const data = issueRequest(await readJson(request, 64 * 1024));
    const { id, people, repeated } = await sendIssue(env, user, data, { confirmed: isConfirmed(request) });
    if (!repeated) await audit(env, request, user, 'newsletter.send', id, { title: data.subject_es, people });
    return json({ ok: true, id, people }, { status: repeated ? 200 : 201 });
}

// Lo que ya salió no se puede retirar: solo deja de enviarse a quienes faltan.
export async function cancel(request, env, { id }) {
    const user = await authorize(env, request, 'mail');
    if (!(await Newsletter.cancel(env.DB, id, new Date().toISOString()))) throw notFound('Ese envío no existe o ya se detuvo.');
    await audit(env, request, user, 'newsletter.cancel', id);
    return json({ ok: true });
}

export async function automatic(request, env) {
    const user = await authorize(env, request, 'mail');
    const { enabled } = automaticRequest(await readJson(request));
    await setAutomatic(env, user, enabled);
    await audit(env, request, user, 'newsletter.auto', null, { enabled });
    return json({ ok: true, enabled });
}
