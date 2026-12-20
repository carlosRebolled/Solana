// Archivos en R2: portadas, videos de clase (subida por partes) y su registro en la tabla media;
// también los archivos de cada clase (tabla lesson_files).
import { badRequest, conflict, notFound } from '../lib/http.js';
import { Lesson } from '../models/Lesson.js';
import { Media } from '../models/Media.js';
import { School } from '../models/School.js';
import { LessonFile, MAX_FILES_PER_LESSON } from '../models/LessonFile.js';
import { newId } from '../lib/crypto.js';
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
export async function storeImage(env, user, { name, type, bytes, filename, folder = '' }) {
    const key = `images/${name}.jpg`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=86400' } });
    await Media.saveImage(env.DB, { key, contentType: type, size: bytes.byteLength, originalName: filename, userId: user.id, folder });
    return { key, name, url: `/media/${name}.jpg`, size: bytes.byteLength, folder };
}

// Logo: logos/<nombre>.<ext>. Si había uno con el mismo nombre y otra extensión, se reemplaza.
export async function storeLogo(env, user, { name, type, ext, bytes, filename, folder = '' }) {
    const key = `logos/${name}.${ext}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=86400' } });
    await Media.saveImage(env.DB, { key, contentType: type, size: bytes.byteLength, originalName: filename, userId: user.id, folder });
    const twins = await Media.logoTwins(env.DB, name, key);
    for (const old of twins) await School.replaceLogo(env.DB, old.slice(6), key.slice(6));
    await deleteObjects(env, twins);
    return { key, name, url: `/media/${key}`, size: bytes.byteLength, folder };
}

// Las portadas y los logos en uso por un curso o una escuela no se borran.
export async function deleteMedia(env, key) {
    if (await Media.imageUsage(env.DB, key.split('/').pop().replace(/\.[^.]+$/, ''))) throw conflict('Este archivo es la portada de un curso o una escuela. Cámbiala antes de borrarlo.');
    if (key.startsWith('logos/') && await School.logoUsage(env.DB, key.slice(6))) throw conflict('El logo es el ícono de una escuela. Cámbiale el ícono antes de borrarlo.');
    if (!(await Media.find(env.DB, key))) throw notFound('Archivo no encontrado.');
    await deleteObjects(env, [key]);
}

export async function moveToFolder(env, { key, folder }) {
    const result = await Media.setFolder(env.DB, key, folder);
    if (!result.meta?.changes) throw notFound('Archivo no encontrado.');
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

// ---------- Archivos de clase ----------

// Guarda un archivo de clase en R2 y su registro. Máximo MAX_FILES_PER_LESSON por clase.
export async function storeLessonFile(env, lessonId, { name, ext, type, bytes }) {
    if (!(await Lesson.find(env.DB, lessonId))) throw notFound('Clase no encontrada.');
    if ((await LessonFile.countForLesson(env.DB, lessonId)) >= MAX_FILES_PER_LESSON) throw conflict(`Cada clase admite hasta ${MAX_FILES_PER_LESSON} archivos. Quita uno antes de subir otro.`);
    const id = newId();
    const key = `files/${lessonId}/${id}.${ext}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
    try {
        await LessonFile.create(env.DB, { id, lesson_id: lessonId, key, name, content_type: type, size: bytes.byteLength });
    } catch (error) {
        await env.FILES.delete(key);
        throw error;
    }
    return { id, name, content_type: type, size: bytes.byteLength };
}

export async function deleteLessonFile(env, lessonId, fileId) {
    const file = await LessonFile.find(env.DB, fileId);
    if (!file || file.lesson_id !== lessonId) throw notFound('Archivo no encontrado.');
    await LessonFile.delete(env.DB, fileId);
    await env.FILES.delete(file.key);
    return file;
}
