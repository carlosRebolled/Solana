// Archivos del panel: portadas, videos de clase (subida por partes) y la lista de archivos.
import { errorLanguage, json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Media } from '../../models/Media.js';
import { MediaFolder } from '../../models/MediaFolder.js';
import * as media from '../../services/MediaService.js';
import { mediaLibrary, restoreSiteMedia } from '../../services/SiteMediaService.js';
import { imageUploadRequest, logoUploadRequest, mediaKey, folderRequest, folderCreateRequest, folderDeleteRequest, videoKey, videoStartRequest, videoPartRequest, videoCompleteRequest, lessonFileRequest } from '../../requests/uploads.js';

export async function uploadImage(request, env) {
    const user = await authorize(env, request, 'catalog');
    const image = await media.storeImage(env, user, await imageUploadRequest(request));
    await audit(env, request, user, 'media.image', image.key, { size: image.size, folder: image.folder });
    return json({ key: image.key, name: image.name, url: image.url }, { status: 201 });
}

export async function uploadLogo(request, env) {
    const user = await authorize(env, request, 'catalog');
    const logo = await media.storeLogo(env, user, await logoUploadRequest(request));
    await audit(env, request, user, 'media.logo', logo.key, { size: logo.size, folder: logo.folder });
    return json({ key: logo.key, name: logo.name, url: logo.url }, { status: 201 });
}

// Mueve una o varias imágenes o logos a otra carpeta (vacía = «Sin carpeta»).
export async function moveMedia(request, env) {
    const user = await authorize(env, request, 'catalog');
    const data = folderRequest(await readJson(request));
    await media.moveToFolder(env, data);
    await audit(env, request, user, 'media.folder', data.keys.length === 1 ? data.keys[0] : `${data.keys.length} archivos`, { folder: data.folder, keys: data.keys });
    return json({ ok: true, moved: data.keys.length });
}

// Carpeta nueva y vacía en Imágenes o en Logos.
export async function createFolder(request, env) {
    const user = await authorize(env, request, 'catalog');
    const folder = await media.createFolder(env, folderCreateRequest(await readJson(request)));
    await audit(env, request, user, 'media.folder.create', folder.name, { section: folder.section });
    return json({ folder }, { status: 201 });
}

// Borra una carpeta; sus archivos no se borran, quedan en «Sin carpeta».
export async function deleteFolder(request, env) {
    const user = await authorize(env, request, 'catalog');
    const data = folderDeleteRequest(new URL(request.url).searchParams);
    const { moved } = await media.deleteFolder(env, data);
    await audit(env, request, user, 'media.folder.delete', data.name, { section: data.section, moved });
    return json({ ok: true, moved });
}

export async function startVideo(request, env) {
    const user = await authorize(env, request, 'catalog');
    return json(await media.startVideo(env, user, videoStartRequest(await readJson(request))), { status: 201 });
}

export async function uploadVideoPart(request, env) {
    await authorize(env, request, 'catalog');
    return json(await media.uploadVideoPart(env, videoPartRequest(request)));
}

export async function completeVideo(request, env) {
    const user = await authorize(env, request, 'catalog');
    const { lesson, key, size } = await media.completeVideo(env, user, videoCompleteRequest(await readJson(request)));
    await audit(env, request, user, 'media.video', lesson.course_id, { lesson: lesson.id, key, size });
    return json({ key, size });
}

export async function abortVideo(request, env) {
    await authorize(env, request, 'catalog');
    const body = await readJson(request);
    await media.abortVideo(env, videoKey(body.key), String(body.uploadId ?? ''));
    return json({ ok: true });
}

export async function removeVideo(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const lesson = await media.removeVideo(env, id);
    await audit(env, request, user, 'media.video.remove', lesson.course_id, { lesson: id });
    return json({ ok: true });
}

export async function index(request, env) {
    const user = await authorize(env, request, 'catalog');
    const { media: list, imported, hidden } = await mediaLibrary(env, new URL(request.url).origin, user);
    if (imported) await audit(env, request, user, 'media.import', 'sitio', { imported });
    return json({ media: list, hidden, folders: await MediaFolder.all(env.DB) });
}

// Una imagen o un logo del sitio vuelve a su versión original.
export async function restoreMedia(request, env) {
    const user = await authorize(env, request, 'catalog');
    const key = mediaKey((await readJson(request)).key);
    const restored = await restoreSiteMedia(env, new URL(request.url).origin, user, key);
    await audit(env, request, user, 'media.restore', restored.key);
    return json({ key: restored.key, url: restored.url });
}

// Solo imágenes y logos: los videos se quitan desde su clase.
export async function destroy(request, env) {
    const user = await authorize(env, request, 'catalog');
    const key = mediaKey(new URL(request.url).searchParams.get('key'));
    await media.deleteMedia(env, key, errorLanguage(request));
    await audit(env, request, user, 'media.delete', key);
    return json({ ok: true });
}

// Archivos de una clase (guías, hojas de trabajo…): se suben de a uno y se quitan desde la clase.
export async function uploadLessonFile(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const file = await media.storeLessonFile(env, id, await lessonFileRequest(request));
    await audit(env, request, user, 'lesson.file', id, { file: file.id, name: file.name, size: file.size });
    return json(file, { status: 201 });
}

export async function removeLessonFile(request, env, { id, fileId }) {
    const user = await authorize(env, request, 'catalog');
    const file = await media.deleteLessonFile(env, id, fileId);
    await audit(env, request, user, 'lesson.file.remove', id, { file: fileId, name: file.name });
    return json({ ok: true });
}

