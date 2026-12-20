// Archivos del panel: portadas, videos de clase (subida por partes) y la lista de archivos.
import { json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Media } from '../../models/Media.js';
import * as media from '../../services/MediaService.js';
import { mediaLibrary } from '../../services/SiteMediaService.js';
import { imageUploadRequest, logoUploadRequest, mediaKey, folderRequest, videoKey, videoStartRequest, videoPartRequest, videoCompleteRequest, lessonFileRequest } from '../../requests/uploads.js';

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

// Mueve una imagen o un logo a otra carpeta (vacía = «Sin carpeta»).
export async function moveMedia(request, env) {
    const user = await authorize(env, request, 'catalog');
    const data = folderRequest(await readJson(request));
    await media.moveToFolder(env, data);
    await audit(env, request, user, 'media.folder', data.key, { folder: data.folder });
    return json({ ok: true });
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
    const { media: list, imported } = await mediaLibrary(env, new URL(request.url).origin, user);
    if (imported) await audit(env, request, user, 'media.import', 'sitio', { imported });
    return json({ media: list });
}

// Solo imágenes y logos: los videos se quitan desde su clase.
export async function destroy(request, env) {
    const user = await authorize(env, request, 'catalog');
    const key = mediaKey(new URL(request.url).searchParams.get('key'));
    await media.deleteMedia(env, key);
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

