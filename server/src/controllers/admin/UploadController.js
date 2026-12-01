// Archivos del panel: portadas, videos de clase (subida por partes) y la lista de archivos.
import { json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Media } from '../../models/Media.js';
import * as media from '../../services/MediaService.js';
import { imageUploadRequest, imageKey, videoKey, videoStartRequest, videoPartRequest, videoCompleteRequest } from '../../requests/uploads.js';

export async function uploadImage(request, env) {
    const user = await authorize(env, request, 'catalog');
    const image = await media.storeImage(env, user, await imageUploadRequest(request));
    await audit(env, request, user, 'media.image', image.key, { size: image.size });
    return json({ key: image.key, name: image.name, url: image.url }, { status: 201 });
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
    await authorize(env, request, 'catalog');
    return json({ media: await Media.all(env.DB) });
}

// Solo imágenes: los videos se quitan desde su clase.
export async function destroy(request, env) {
    const user = await authorize(env, request, 'catalog');
    const key = imageKey(new URL(request.url).searchParams.get('key'));
    await media.deleteImage(env, key);
    await audit(env, request, user, 'media.delete', key);
    return json({ ok: true });
}
