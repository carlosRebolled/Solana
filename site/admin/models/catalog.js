// Modelo del catálogo: cursos, clases, escuelas, rutas, archivos y subida de videos.
import { request, id, query } from './api.js';
import { SITE_COVERS, mediaThumb, siteTitle } from '../core/site-media.js';
import { preparePhoto } from '../core/photo-file.js';
import { tr, locale } from '../core/language.js';
import { thumbUrl } from '../../js/photos.js';
import { looksLikeMp4 } from '../../js/mp4.js';

export const Courses = {
    all: async () => (await request('GET', '/api/admin/courses')).courses,
    find: (courseId) => request('GET', `/api/admin/courses/${id(courseId)}`),
    surveys: () => request('GET', '/api/admin/surveys'),
    preview: (courseId) => request('GET', `/api/admin/courses/${id(courseId)}/preview`),
    create: (data) => request('POST', '/api/admin/courses', data),
    update: (courseId, data) => request('PUT', `/api/admin/courses/${id(courseId)}`, data),
    // Copia en borrador: devuelve { id }.
    duplicate: (courseId) => request('POST', `/api/admin/courses/${id(courseId)}/duplicate`),
    remove: (courseId) => request('DELETE', `/api/admin/courses/${id(courseId)}`)
};

export const Lessons = {
    create: (courseId, data) => request('POST', `/api/admin/courses/${id(courseId)}/lessons`, data),
    update: (lessonId, data) => request('PUT', `/api/admin/lessons/${id(lessonId)}`, data),
    duplicate: (lessonId) => request('POST', `/api/admin/lessons/${id(lessonId)}/duplicate`),
    remove: (lessonId) => request('DELETE', `/api/admin/lessons/${id(lessonId)}`),
    reorder: (courseId, ids) => request('PUT', `/api/admin/courses/${id(courseId)}/lessons/order`, { ids }),
    removeVideo: (lessonId) => request('DELETE', `/api/admin/lessons/${id(lessonId)}/video`),
    // El archivo va tal cual en el cuerpo; el nombre, en la dirección.
    uploadFile: (lessonId, file) => request('POST', `/api/admin/lessons/${id(lessonId)}/files${query({ filename: file.name.slice(0, 200) })}`, undefined, { raw: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } }),
    removeFile: (lessonId, fileId) => request('DELETE', `/api/admin/lessons/${id(lessonId)}/files/${id(fileId)}`)
};

// Escuelas y rutas llegan juntas. Se guardan en memoria porque varios formularios las usan.
let schoolsCache = null;
export const Schools = {
    async all({ refresh = false } = {}) {
        if (!schoolsCache || refresh) schoolsCache = await request('GET', '/api/admin/schools');
        return schoolsCache;
    },
    // `before`: lo que mostraba el formulario. Si otra persona lo cambió mientras tanto, el servidor avisa y no guarda encima.
    save: (school, data) => (school ? request('PUT', `/api/admin/schools/${id(school.id)}`, { ...data, before: school }) : request('POST', '/api/admin/schools', data)),
    remove: (schoolId) => request('DELETE', `/api/admin/schools/${id(schoolId)}`)
};

export const Paths = {
    save: (path, data) => (path ? request('PUT', `/api/admin/paths/${id(path.id)}`, { ...data, before: path }) : request('POST', '/api/admin/paths', data)),
    remove: (pathId) => request('DELETE', `/api/admin/paths/${id(pathId)}`)
};

export const Media = {
    // { media, folders }: los archivos y las carpetas de Imágenes y Logos (también las vacías).
    library: () => request('GET', '/api/admin/media'),
    all: async () => (await Media.library()).media,
    // Imágenes y logos (los videos se quitan desde su clase).
    remove: (key) => request('DELETE', `/api/admin/media${query({ key })}`),
    // Imagen o logo que vino con el sitio y se reemplazó: vuelve a verse la versión original.
    restore: (key) => request('POST', '/api/admin/media/restore', { key }),
    // Uno o varios archivos a una carpeta (vacía = «Sin carpeta»).
    move: (keys, folder) => request('PUT', '/api/admin/media/folder', { keys: [].concat(keys), folder }),
    // Carpetas de una sección (image o logo): crear una vacía o borrarla (sus archivos quedan sin carpeta).
    createFolder: (section, name) => request('POST', '/api/admin/media/folders', { section, name }),
    deleteFolder: (section, name) => request('DELETE', `/api/admin/media/folders${query({ section, name })}`),
    // Una foto muy grande se reduce antes de enviarla (core/photo-file.js); su nombre original se conserva.
    async uploadImage(name, file, folder = '') {
        const photo = await preparePhoto(file);
        return request('POST', `/api/admin/uploads/image${query({ name, folder, filename: file.name.slice(0, 200) })}`, undefined, { raw: photo, headers: { 'Content-Type': photo.type } });
    },
    uploadLogo: (name, file, folder = '') => request('POST', `/api/admin/uploads/logo${query({ name, folder, filename: file.name.slice(0, 200) })}`, undefined, { raw: file, headers: { 'Content-Type': file.type } }),

    // Portadas disponibles, las del sitio más las subidas: [{ name, src, label }].
    async images() {
        const own = SITE_COVERS.map((name) => ({ name, src: thumbUrl(name) }));
        try {
            const found = (await Media.all()).filter((item) => item.section === 'image').map((item) => ({ name: item.key.slice(7, -4), src: mediaThumb(item), label: siteTitle(item.key, item.replaced) || item.key.slice(7, -4) }));
            return [...new Map([...own, ...found].map((image) => [image.name, image])).values()].sort((a, b) => a.name.localeCompare(b.name));
        } catch {
            return own;
        }
    },

    // Logos subidos, para el ícono de las escuelas: { value: 'logo:<archivo>', label, src, name }.
    async logos() {
        try {
            return (await Media.all()).filter((item) => item.section === 'logo').map((item) => {
                const file = item.key.slice(6);
                return { value: `logo:${file}`, label: siteTitle(item.key) || file, src: mediaThumb(item), name: file.replace(/\.[^.]+$/, '') };
            }).sort((a, b) => a.label.localeCompare(b.label, locale()));
        } catch {
            return [];
        }
    },

    // Sube un video por partes. `onProgress` recibe de 0 a 1. Si algo falla, se cancela la subida.
    async uploadVideo(lessonId, file, onProgress) {
        if (file.type && file.type !== 'video/mp4') throw new Error(tr('El video debe estar en formato MP4.', 'The video must be in MP4 format.'));
        if (file.size > 5 * 1024 ** 3) throw new Error(tr('El video debe pesar menos de 5 GB.', 'The video must be smaller than 5 GB.'));
        // El servidor lo revisa otra vez al terminar; aquí se evita subir algo pesado que no va a servir.
        if (!looksLikeMp4(new Uint8Array(await file.slice(0, 12).arrayBuffer()))) throw new Error(tr('Este archivo no es un video MP4, aunque su nombre lo diga. La clase sigue como estaba.', 'This file is not an MP4 video, even though its name says so. The lesson has not changed.'));
        const seconds = await videoDuration(file);
        const start = await request('POST', '/api/admin/uploads/video', { lessonId, contentType: 'video/mp4', size: file.size });
        const parts = [];
        try {
            for (let offset = 0, number = 1; offset < file.size; offset += start.partSize, number += 1) {
                const path = `/api/admin/uploads/video/part${query({ key: start.key, uploadId: start.uploadId, part: number })}`;
                parts.push(await request('PUT', path, undefined, { raw: file.slice(offset, offset + start.partSize), headers: { 'Content-Type': 'application/octet-stream' } }));
                onProgress(Math.min(1, (offset + start.partSize) / file.size));
            }
            await request('POST', '/api/admin/uploads/video/complete', { key: start.key, uploadId: start.uploadId, lessonId, parts, duration: seconds, filename: file.name.slice(0, 200) });
        } catch (error) {
            await request('POST', '/api/admin/uploads/video/abort', { key: start.key, uploadId: start.uploadId }).catch(() => {});
            throw error;
        }
    }
};

// Duración en segundos leída por el navegador antes de subir (null si no se puede leer).
function videoDuration(file) {
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        const url = URL.createObjectURL(file);
        const done = (value) => { URL.revokeObjectURL(url); resolve(value); };
        video.addEventListener('loadedmetadata', () => done(Number.isFinite(video.duration) ? Math.round(video.duration) : null), { once: true });
        video.addEventListener('error', () => done(null), { once: true });
        setTimeout(() => done(null), 15000);
        video.src = url;
    });
}
