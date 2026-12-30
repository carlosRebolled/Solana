// Panel → Blog: biblioteca de fuentes y rendimiento de los artículos en Google.
import { json, readJson, badRequest, conflict, notFound, stale } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { newId } from '../../lib/crypto.js';
import { version } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { PostPerformance, Source } from '../../models/Source.js';
import { performanceRequest, sourceRequest } from '../../requests/blog.js';
import { cites, readPerformance } from '../../../../site/js/source-rules.js';
import { monthBefore, pastMonth } from '../../../../site/js/months.js';

export async function index(request, env) {
    await authorize(env, request, 'blog');
    const [sources, posts] = await Promise.all([Source.all(env.DB), Source.citedIn(env.DB)]);
    return json({ sources: sources.map((source) => ({ ...source, posts: posts.filter((post) => cites(post, source)).map(({ id, title_es, title_en }) => ({ id, title_es, title_en })) })) });
}

// La misma dirección no se guarda dos veces: así todos usan la fuente que ya se revisó.
async function ensureNew(env, url, id = null) {
    const same = url && await Source.findByUrl(env.DB, url);
    if (same && same.id !== id) throw conflict(`Esa dirección ya está en la biblioteca: «${same.title}».`, { field: 'url' });
}

export async function store(request, env) {
    const user = await authorize(env, request, 'blog');
    const data = sourceRequest(await readJson(request));
    await ensureNew(env, data.url);
    const id = newId();
    await Source.create(env.DB, id, data, user.id, new Date().toISOString());
    await audit(env, request, user, 'source.create', id, { title: data.title });
    return json({ id }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    if (!(await Source.find(env.DB, id))) throw notFound('Fuente no encontrada.');
    const body = await readJson(request);
    const data = sourceRequest(body);
    await ensureNew(env, data.url, id);
    if (!(await Source.update(env.DB, id, data, new Date().toISOString(), version(body.updated_at)))) throw stale();
    await audit(env, request, user, 'source.update', id, { title: data.title });
    return json({ ok: true });
}

// Los artículos que ya la citan conservan su texto.
export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    const source = await Source.find(env.DB, id);
    if (!source) throw notFound('Fuente no encontrada.');
    await Source.delete(env.DB, id);
    await audit(env, request, user, 'source.delete', id, { title: source.title });
    return json({ ok: true });
}

export async function performance(request, env) {
    await authorize(env, request, 'blog');
    const months = await PostPerformance.months(env.DB);
    const asked = new URL(request.url).searchParams.get('month');
    const month = months.includes(asked) ? asked : months[0] ?? pastMonth();
    return json({ month, months, posts: await PostPerformance.of(env.DB, month, monthBefore(month), new Date().toISOString()) });
}

export async function storePerformance(request, env) {
    const user = await authorize(env, request, 'blog');
    const { month, file } = performanceRequest(await readJson(request, 1024 * 1024));
    const rows = readPerformance(file);
    if (!rows) throw badRequest('Ese archivo no es el de páginas de Search Console. Debe traer clics, impresiones y posición.', { field: 'file' });
    if (!rows.length) throw badRequest('El archivo no trae ningún artículo del blog.', { field: 'file' });
    await PostPerformance.replace(env.DB, month, rows.slice(0, 500));
    await audit(env, request, user, 'post.performance', month, { rows: rows.length });
    return json({ ok: true, month, rows: rows.length });
}
