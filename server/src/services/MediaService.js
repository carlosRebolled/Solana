// Archivos en R2: portadas, videos de clase (subida por partes) y su registro en la tabla media;
// también los archivos de cada clase (tabla lesson_files).
import { badRequest, conflict, HttpError, notFound } from '../lib/http.js';
import { Lesson } from '../models/Lesson.js';
import { Media, describe } from '../models/Media.js';
import { MediaFolder } from '../models/MediaFolder.js';
import { School } from '../models/School.js';
import { LessonFile, MAX_FILES_PER_LESSON } from '../models/LessonFile.js';
import { newId } from '../lib/crypto.js';
import { PART_SIZE } from '../requests/uploads.js';
import { SITE_MEDIA } from '../config/siteMedia.js';
import { usesOf } from '../../../site/js/media-uses.js';
import { looksLikeMp4 } from '../../../site/js/mp4.js';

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
    if (folder) await MediaFolder.ensureStatement(env.DB, 'image', folder).run();
    return { key, name, url: `/media/${name}.jpg`, size: bytes.byteLength, folder };
}

// Logo: logos/<nombre>.<ext>. Si había uno con el mismo nombre y otra extensión, se reemplaza.
export async function storeLogo(env, user, { name, type, ext, bytes, filename, folder = '' }) {
    const key = `logos/${name}.${ext}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=86400' } });
    await Media.saveImage(env.DB, { key, contentType: type, size: bytes.byteLength, originalName: filename, userId: user.id, folder });
    if (folder) await MediaFolder.ensureStatement(env.DB, 'logo', folder).run();
    const twins = await Media.logoTwins(env.DB, name, key);
    for (const old of twins) await School.replaceLogo(env.DB, old.slice(6), key.slice(6));
    await deleteObjects(env, twins);
    return { key, name, url: `/media/${key}`, size: bytes.byteLength, folder };
}

// Un logo también puede ser la portada de algo: el sitio lo entrega cuando no hay una imagen con ese mismo nombre.
async function hasImageNamed(env, name) {
    const image = `${name}.jpg`;
    return SITE_MEDIA.some(([file]) => file === image) || Boolean(await Media.find(env.DB, `images/${image}`));
}

// Las imágenes y los logos en uso no se borran: ni la portada de algo, ni el ícono de una escuela, ni una imagen puesta dentro
// de un artículo.
// `language`: el del mensaje de error, para nombrar en ese idioma el artículo que usa el archivo.
export async function deleteMedia(env, key, language = 'es') {
    const isLogo = key.startsWith('logos/');
    const covered = isLogo && await hasImageNamed(env, key.slice(6).replace(/\.[^.]+$/, ''));
    const used = new Map(usesOf(key, await Media.uses(env.DB), () => covered).map((use) => [use.kind, use]));
    if (used.has('icon')) throw conflict('El logo es el ícono de una escuela. Cámbiale el ícono antes de borrarlo.');
    if (['course', 'school', 'post'].some((kind) => used.has(kind))) throw conflict(`Este ${isLogo ? 'logo' : 'archivo'} es la portada de un curso, una escuela o un artículo. Cámbiala antes de borrarlo.`);
    const post = used.get('body');
    if (post) throw conflict(`Este archivo está dentro del artículo «${language === 'en' ? post.title_en || post.title : post.title}». Quítalo del texto antes de borrarlo.`);
    if (!(await Media.find(env.DB, key))) throw notFound('Archivo no encontrado.');
    await deleteObjects(env, [key]);
}

// Mueve una o varias imágenes o logos a una carpeta (vacía = «Sin carpeta»). Si la carpeta no estaba en
// la lista, se agrega. Todo o nada: si falta un archivo, no se mueve ninguno.
export async function moveToFolder(env, { keys, folder }) {
    const found = await Media.imageKeys(env.DB, keys);
    if (found.length !== keys.length) throw notFound(keys.length === 1 ? 'Archivo no encontrado.' : 'Alguno de los archivos ya no existe. Recarga la página.');
    const sections = new Set(keys.map((key) => describe({ key }).section));
    await env.DB.batch([
        ...keys.map((key) => Media.setFolderStatement(env.DB, key, folder)),
        ...(folder ? [...sections].map((section) => MediaFolder.ensureStatement(env.DB, section, folder)) : [])
    ]);
}

// Carpeta nueva y vacía en Imágenes o en Logos. No se repite un nombre (sin importar mayúsculas).
export async function createFolder(env, { section, name }) {
    const taken = (await MediaFolder.all(env.DB)).find((folder) => folder.section === section && folder.name.toLowerCase() === name.toLowerCase());
    if (taken) throw conflict(`Ya hay una carpeta «${taken.name}».`);
    await MediaFolder.ensureStatement(env.DB, section, name).run();
    return { section, name, count: 0 };
}

// Borra la carpeta, no sus archivos: quedan en «Sin carpeta». Devuelve cuántos archivos tenía.
export async function deleteFolder(env, { section, name }) {
    const folder = (await MediaFolder.all(env.DB)).find((item) => item.section === section && item.name === name);
    if (!folder) throw notFound('Carpeta no encontrada.');
    await env.DB.batch([Media.clearFolderStatement(env.DB, section, name), MediaFolder.deleteStatement(env.DB, section, name)]);
    return { moved: folder.count };
}

export async function startVideo(env, user, { lessonId, contentType, size }) {
    const lesson = await Lesson.find(env.DB, lessonId);
    if (!lesson) throw notFound('Clase no encontrada.');
    const key = `videos/${lesson.course_id}/${lesson.id}-${Date.now().toString(36)}.mp4`;
    const upload = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType }, customMetadata: { lesson: lesson.id, by: user.id } });
    return { key, uploadId: upload.uploadId, partSize: PART_SIZE, size };
}

// R2 olvida una subida cancelada o abierta hace días (error 10024). Los demás fallos siguen como error del servidor.
function uploadGone(error) {
    if (/\(10024\)/.test(error?.message ?? '')) return new HttpError(409, 'upload_expired', 'La subida venció o se canceló. Vuelve a subir el video.');
    return error;
}

export async function uploadVideoPart(env, { key, uploadId, part, body }) {
    const uploaded = await env.FILES.resumeMultipartUpload(key, uploadId).uploadPart(part, body).catch((error) => { throw uploadGone(error); });
    return { partNumber: uploaded.partNumber, etag: uploaded.etag };
}

// Cierra la subida, asigna el video a la clase y borra el video anterior si lo había.
export async function completeVideo(env, user, { key, lessonId, parts, uploadId, duration, filename }) {
    const lesson = await Lesson.find(env.DB, lessonId);
    if (!lesson || !key.startsWith(`videos/${lesson.course_id}/${lesson.id}-`)) throw badRequest('El video no corresponde a esta clase.');
    const object = await env.FILES.resumeMultipartUpload(key, uploadId).complete(parts).catch((error) => { throw uploadGone(error); });
    // Se revisa lo que llegó antes de cambiar el video de la clase: el anterior se borra para siempre.
    const start = await env.FILES.get(key, { range: { offset: 0, length: 12 } });
    if (!looksLikeMp4(new Uint8Array(await start.arrayBuffer()))) {
        await env.FILES.delete(key);
        throw badRequest('Este archivo no es un video MP4. La clase sigue como estaba.');
    }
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
