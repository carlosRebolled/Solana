// Respuestas guardadas del equipo: las usan y las cambian administración y colaboradores.
import { json, readJson, notFound } from '../../lib/http.js';
import { newId } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { ensureUnchanged } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { ReplyTemplate } from '../../models/ReplyTemplate.js';
import { templateRequest } from '../../requests/chat.js';

const missing = () => notFound('Esa respuesta guardada ya no existe.');

export async function index(request, env) {
    await authorize(env, request, 'chat');
    return json({ templates: await ReplyTemplate.all(env.DB) });
}

export async function store(request, env) {
    const user = await authorize(env, request, 'chat');
    const data = templateRequest(await readJson(request));
    const id = newId();
    await ReplyTemplate.create(env.DB, id, data, user.id);
    return json({ ok: true, id }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const body = await readJson(request);
    const data = templateRequest(body);
    const row = await ReplyTemplate.find(env.DB, id);
    if (!row) throw missing();
    ensureUnchanged(body.before, row, data, Object.keys(data));
    await ReplyTemplate.update(env.DB, id, data, user.id);
    await audit(env, request, user, 'template.update', id, { title: data.title });
    return json({ ok: true });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const row = await ReplyTemplate.find(env.DB, id);
    if (!row || !(await ReplyTemplate.delete(env.DB, id))) throw missing();
    await audit(env, request, user, 'template.delete', id, { title: row.title });
    return json({ ok: true });
}
