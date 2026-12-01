// Archivos en R2: portadas, videos de clase (subida por partes) y su registro en la tabla media.
import { badRequest, conflict, notFound } from '../lib/http.js';
import { Lesson } from '../models/Lesson.js';
import { Media } from '../models/Media.js';
import { PART_SIZE } from '../requests/uploads.js';

// Borra del bucket y del registro los archivos subidos. Los videos originales del sitio
// («static:…») no están en R2 y no se tocan.
export async function deleteObjects(env, keys) {
    const owned = keys.filter((key) => key && !key.startsWith('static:'));
    if (!owned.length) return;
    await env.FILES.delete(owned);
    await Media.deleteMany(env.DB, owned);
}

// La portada se guarda como images/<nombre>.jpg para que el sitio la encuentre en ./media/<nombre>.jpg
// aunque sea PNG o WebP (el tipo real va en los metadatos).
export async function storeImage(env, user, { name, type, bytes, filename }) {
    const key = `images/${name}.jpg`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=86400' } });
    await Media.saveImage(env.DB, { key, contentType: type, size: bytes.byteLength, originalName: filename, userId: user.id });
    return { key, name, url: `/media/${name}.jpg`, size: bytes.byteLength };
}

export async function deleteImage(env, key) {
    if (await Media.imageUsage(env.DB, key.slice(7, -4))) throw conflict('La imagen está en uso por un curso o una escuela.');
    await deleteObjects(env, [key]);
}

export async function startVideo(env, user, { lessonId, contentType, size }) {
    const lesson = await Lesson.find(env.DB, lessonId);
    if (!lesson) throw notFound('Clase no encontrada.');
    const key = `videos/${lesson.course_id}/${lesson.id}-${Date.now().toString(36)}.mp4`;
    const upload = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType }, customMetadata: { lesson: lesson.id, by: user.id } });
    return { key, uploadId: upload.uploadId, partSize: PART_SIZE, size };
}

export async function uploadVideoPart(env, { key, uploadId, part, body }) {
    const uploaded = await env.FILES.resumeMultipartUpload(key, uploadId).uploadPart(part, body);
    return { partNumber: uploaded.partNumber, etag: uploaded.etag };
}

// Cierra la subida, asigna el video a la clase y borra el video anterior si lo había.
export async function completeVideo(env, user, { key, lessonId, parts, uploadId, duration, filename }) {
    const lesson = await Lesson.find(env.DB, lessonId);
    if (!lesson || !key.startsWith(`videos/${lesson.course_id}/${lesson.id}-`)) throw badRequest('El video no corresponde a esta clase.');
    const object = await env.FILES.resumeMultipartUpload(key, uploadId).complete(parts);
    await env.DB.batch([
        Lesson.setVideoStatement(env.DB, lesson.id, key, duration),
        Media.saveVideoStatement(env.DB, { key, size: object.size, originalName: filename, userId: user.id })
    ]);
    if (lesson.video_key && lesson.video_key !== key) await deleteObjects(env, [lesson.video_key]);
    return { lesson, key, size: object.size };
}

export async function abortVideo(env, key, uploadId) {
    try { await env.FILES.resumeMultipartUpload(key, uploadId).abort(); } catch { /* ya no existe */ }
}

export async function removeVideo(env, lessonId) {
    const lesson = await Lesson.find(env.DB, lessonId);
    if (!lesson) throw notFound('Clase no encontrada.');
    await Lesson.clearVideo(env.DB, lessonId);
    await deleteObjects(env, [lesson.video_key]);
    return lesson;
}
