// Artículos del blog desde el panel. El administrador y los colaboradores los escriben y publican.
import { json, readJson, notFound, conflict, stale } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { version, alreadySaved } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { ensureCanDeletePost } from '../../policies/PostPolicy.js';
import { Post } from '../../models/Post.js';
import { postRequest } from '../../requests/blog.js';
import { identifier } from '../../requests/catalog.js';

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

// La fecha de publicación se pone la primera vez que se publica y se conserva después.
export async function store(request, env) {
    const user = await authorize(env, request, 'blog');
    const body = await readJson(request, 128 * 1024);
    const id = identifier(body);
    const data = await postRequest(env.DB, body);
    if (await Post.find(env.DB, id)) throw conflict('Ya existe un artículo con ese identificador.', { field: 'id' });
    await Post.create(env.DB, id, data, user.id, data.status === 'published' ? new Date().toISOString() : null);
    await audit(env, request, user, 'post.create', id, { title: data.title_es, status: data.status });
    return json({ id }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'blog');
    const post = await Post.find(env.DB, id);
    if (!post) throw notFound('Artículo no encontrado.');
    const body = await readJson(request, 128 * 1024);
    const data = await postRequest(env.DB, body);
    const publishedAt = data.status === 'published' ? (post.published_at ?? new Date().toISOString()) : post.published_at;
    const updated_at = await Post.update(env.DB, id, data, publishedAt, version(body.updated_at));
    if (!updated_at && !alreadySaved(post, data)) throw stale();
    await audit(env, request, user, 'post.update', id, { title: data.title_es, status: data.status });
    return json({ ok: true, updated_at: updated_at ?? post.updated_at });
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
