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

// Biblioteca de fuentes y lo que dice Google de cada artículo.
export const Sources = {
    all: async () => (await request('GET', '/api/admin/sources')).sources,
    save: (source, data) => request(source ? 'PUT' : 'POST', source ? `/api/admin/sources/${id(source.id)}` : '/api/admin/sources', data),
    remove: (sourceId) => request('DELETE', `/api/admin/sources/${id(sourceId)}`)
};
export const Performance = {
    of: (month) => request('GET', `/api/admin/performance${month ? `?month=${id(month)}` : ''}`),
    save: (data) => request('PUT', '/api/admin/performance', data)
};
