// Artículos del blog desde el panel. El administrador y los colaboradores los escriben y publican.
import { json, readJson, badRequest, notFound, conflict, stale } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { version, alreadySaved } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { ensureCanDeletePost } from '../../policies/PostPolicy.js';
import { Post } from '../../models/Post.js';
import { postRequest, publishingRequest, scheduled } from '../../requests/blog.js';
import { publishedAt } from '../../../../site/js/schedule-rules.js';
import { publishBlock } from '../../../../site/js/editorial-rules.js';
import { copyId, copyTitles } from '../../../../site/js/copy-rules.js';
import { identifier } from '../../requests/catalog.js';

// Quién lo aprobó y cuándo. Se pide al pasar de borrador a publicado o programado; un artículo que ya salió se corrige sin aprobarlo
// otra vez, y uno que vuelve a borrador pierde la aprobación.
async function approval(env, user, id, data, body, post = null) {
    if (data.status === 'draft') return { approved_at: null, approved_by: null };
    if (post?.status === 'published') return { approved_at: post.approved_at, approved_by: post.approved_by };
    const block = publishBlock(data, { approved: body.approved === true, others: await Post.others(env.DB, id) });
    if (block) throw badRequest(block.message, { field: block.field, ...(block.similar ? { similar: block.similar } : {}) });
    return { approved_at: new Date().toISOString(), approved_by: user.id };
}

export async function index(request, env) {
    await authorize(env, request, 'blog');
    return json({ posts: await Post.all(env.DB) });
}

export async function show(request, env, { id }) {
    await authorize(env, request, 'blog');
    const post = await Post.find(env.DB, id);
    if (!post) throw notFound('Artículo no encontrado.');
    return json(post);
}

// La fecha de publicación se pone la primera vez que se publica y se conserva después. Un artículo programado lleva la suya por
// delante: el sitio no lo muestra hasta que llega (Post.published). Las reglas están en site/js/schedule-rules.js.
export async function store(request, env) {
    const user = await authorize(env, request, 'blog');
    const body = await readJson(request, 128 * 1024);
    const id = identifier(body);
    const data = await postRequest(env.DB, body);
    const { state, moment } = publishingRequest(body);
    if (await Post.find(env.DB, id)) throw conflict('Ya existe un artículo con ese identificador.', { field: 'id' });
    const published_at = publishedAt(null, state, moment);
    await Post.create(env.DB, id, { ...data, ...await approval(env, user, id, data, body) }, user.id, published_at);
    await audit(env, request, user, 'post.create', id, { title: data.title_es, status: state, ...(moment ? { publish_at: moment } : {}) });
    return json({ id, published_at }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    const post = await Post.find(env.DB, id);
    if (!post) throw notFound('Artículo no encontrado.');
    const body = await readJson(request, 128 * 1024);
    const data = await postRequest(env.DB, body);
    const { state, moment } = publishingRequest(body);
    const published_at = scheduled(() => publishedAt(post, state, moment));
    const updated_at = await Post.update(env.DB, id, { ...data, ...await approval(env, user, id, data, body, post) }, published_at, version(body.updated_at));
    if (!updated_at && !alreadySaved(post, state === 'scheduled' ? { ...data, published_at } : data)) throw stale();
    await audit(env, request, user, 'post.update', id, { title: data.title_es, status: state, ...(moment ? { publish_at: moment } : {}) });
    return json({ ok: true, updated_at: updated_at ?? post.updated_at, published_at });
}

// Copia en borrador con los mismos textos, portada, tema y curso. Es de quien la hace y no lleva fecha ni notas del equipo.
export async function duplicate(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    const post = await Post.find(env.DB, id);
    if (!post) throw notFound('Artículo no encontrado.');
    let turn = 1;
    while (await Post.find(env.DB, copyId(id, turn))) turn += 1;
    const copy = copyId(id, turn);
    const titles = copyTitles(post);
    await Post.create(env.DB, copy, { ...post, ...titles, status: 'draft', approved_at: null, approved_by: null }, user.id, null);
    await audit(env, request, user, 'post.duplicate', copy, { title: titles.title_es, from: id });
    return json({ id: copy }, { status: 201 });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    const post = await Post.find(env.DB, id);
    if (!post) throw notFound('Artículo no encontrado.');
    ensureCanDeletePost(user, post);
    await Post.delete(env.DB, id);
    await audit(env, request, user, 'post.delete', id, { title: post.title_es });
    return json({ ok: true });
}
