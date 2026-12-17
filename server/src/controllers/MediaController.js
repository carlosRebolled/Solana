// Archivos de /media/. Los videos de clase (<curso>-<n>.mp4) solo se entregan a quien tiene acceso a
// esa clase; las imágenes subidas desde el panel salen de R2 y las demás del sitio estático.
import { json } from '../lib/http.js';
import { currentUser } from '../lib/auth.js';
import { fromBucket, fromAssets } from '../lib/streaming.js';
import { lessonAccess } from '../policies/LessonPolicy.js';

const IMAGE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|jpeg|png|webp|svg)$/;
const VIDEO = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d{1,3})\.mp4$/;
// Video público de la portada («¿Qué es Solara?»): solo letras y guiones, así nunca es una clase.
const PUBLIC_VIDEO = /^[a-z]+(?:-[a-z]+)*\.mp4$/;
const DENIED = { login: 'Inicia sesión para ver esta clase.', payment: 'Compra el curso para ver esta clase.' };

const error = (status, code, message) => json({ error: { code, message } }, { status });
const denied = (reason) => error(reason === 'login' ? 401 : 403, reason, DENIED[reason] ?? 'Clase no disponible.');

async function serveVideo(request, env, courseId, position) {
    const user = await currentUser(env, request);
    const { lesson, allowed, reason, preview } = await lessonAccess(env, user, courseId, position);
    if (!lesson) return error(404, 'not_found', 'Clase no encontrada.');
    if (!allowed) return denied(reason);
    if (!lesson.video_key) return error(404, 'no_video', 'Esta clase todavía no tiene video.');
    // Las clases pagadas no se guardan en cachés compartidas.
    // Pagado: el navegador debe volver a preguntar cada vez (si cerró sesión, ya no lo ve desde su caché).
    const cache = preview ? 'public, max-age=3600' : 'private, no-cache';
    // Videos originales del sitio: primero la copia en R2 (scripts/upload-videos.mjs), si no, el archivo estático.
    if (lesson.video_key.startsWith('static:')) {
        const file = lesson.video_key.slice(7);
        return (await fromBucket(env, request, `videos/${file}`, cache)) ?? fromAssets(env, request, `/media/${file}`, cache);
    }
    return (await fromBucket(env, request, lesson.video_key, cache)) ?? error(404, 'not_found', 'No se encontró el video.');
}

export async function serveMedia(request, env, url) {
    if (!['GET', 'HEAD'].includes(request.method)) return error(405, 'method_not_allowed', 'Método no permitido.');
    let name;
    try { name = decodeURIComponent(url.pathname.slice('/media/'.length)); } catch { return error(404, 'not_found', 'No encontrado.'); }
    if (PUBLIC_VIDEO.test(name)) {
        return (await fromBucket(env, request, `videos/${name}`, 'public, max-age=3600')) ?? fromAssets(env, request, `/media/${name}`, 'public, max-age=3600');
    }
    if (name.endsWith('.mp4')) {
        const video = name.match(VIDEO);
        return video ? serveVideo(request, env, video[1], Number(video[2])) : error(404, 'not_found', 'No encontrado.');
    }
    if (IMAGE.test(name)) {
        return (await fromBucket(env, request, `images/${name}`, 'public, max-age=86400')) ?? fromAssets(env, request, `/media/${name}`, 'public, max-age=86400');
    }
    return error(404, 'not_found', 'No encontrado.');
}
