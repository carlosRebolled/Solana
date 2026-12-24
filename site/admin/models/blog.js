// Modelo del blog: artículos que escriben el administrador y los colaboradores.
import { request, id } from './api.js';

export const Posts = {
    all: async () => (await request('GET', '/api/admin/posts')).posts,
    find: (postId) => request('GET', `/api/admin/posts/${id(postId)}`),
    save: (post, data) => request(post ? 'PUT' : 'POST', post ? `/api/admin/posts/${id(post.id)}` : '/api/admin/posts', data),
    // Copia en borrador: devuelve { id }.
    duplicate: (postId) => request('POST', `/api/admin/posts/${id(postId)}/duplicate`),
    remove: (postId) => request('DELETE', `/api/admin/posts/${id(postId)}`)
};
