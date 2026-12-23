// Archivos de /media/. Los videos de clase (<curso>-<n>.mp4) solo se entregan a quien tiene acceso a
// esa clase; las imágenes subidas desde el panel salen de R2 y las demás del sitio estático.
import { json } from '../lib/http.js';
import { currentUser } from '../lib/auth.js';
import { fromBucket, fromAssets } from '../lib/streaming.js';
import { lessonAccess } from '../policies/LessonPolicy.js';
import { LessonFile } from '../models/LessonFile.js';
import { siteImageReplaced, siteFileReplaced } from '../services/SiteMediaService.js';
import { securityHeaders } from '../lib/http.js';

const IMAGE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|jpeg|png|webp|svg)$/;
// Copias livianas de las fotos del sitio (site/js/photos.js): /media/480/field.webp, /media/1400/field.webp, y la que sale
// al compartir un enlace, /media/compartir/field.jpg. Las .jpg de 480, 960 y 1280 las pide quien dejó abierta una página de antes.
const PHOTO_COPY = /^(?:(?:480|960|1280|1400|1920)\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(?:webp|jpg)|compartir\/([a-z0-9]+(?:-[a-z0-9]+)*)\.jpg)$/;
// Logos subidos desde el panel («Logos»): solo están en R2.
const LOGO = /^logos\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpg|webp)$/;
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
    if (LOGO.test(name)) {
        return (await fromBucket(env, request, name, 'public, max-age=300')) ?? error(404, 'not_found', 'No encontrado.');
    }
    const copy = name.match(PHOTO_COPY);
    if (copy) {
        // Si esa foto se cambió en el panel, sus copias son de la anterior: se entrega la nueva.
        const key = `images/${copy[1] ?? copy[2]}.jpg`;
        const changed = await siteImageReplaced(env, key) && await fromBucket(env, request, key, 'public, max-age=300');
        return changed || fromAssets(env, request, `/media/${name}`, 'public, max-age=300');
    }
    if (IMAGE.test(name)) {
        // Un archivo que viene con el sitio y no se cambió en el panel sale siempre del sitio: la copia que «Imágenes»
        // guarda en R2 es de cuando se abrió por primera vez y puede ser anterior a la de hoy.
        if (await siteFileReplaced(env, name) === false) return fromAssets(env, request, `/media/${name}`, 'public, max-age=300');
        // Primero la versión del panel (portada en images/ o logo en logos/, con cualquier formato), si
        // no, el archivo del sitio. Caché corta: si se cambia en el panel, el sitio la muestra pronto.
        const base = name.replace(/\.[a-z]+$/, '');
        const keys = [`images/${name}`, ...(name.endsWith('.svg') ? [] : [`logos/${base}.png`, `logos/${base}.webp`, `logos/${base}.jpg`])];
        for (const key of keys) {
            const found = await fromBucket(env, request, key, 'public, max-age=300');
            if (found) return found;
        }
        return fromAssets(env, request, `/media/${name}`, 'public, max-age=86400');
    }
    return error(404, 'not_found', 'No encontrado.');
}

// Archivo de una clase (/api/lesson-files/<id>): solo para quien puede ver esa clase, siempre como descarga.
export async function downloadLessonFile(request, env, { id }) {
    const file = await LessonFile.find(env.DB, id);
    if (!file) return error(404, 'not_found', 'Archivo no encontrado.');
    const user = await currentUser(env, request);
    const { allowed, reason } = await lessonAccess(env, user, file.course_id, file.position);
    if (!allowed) return denied(reason);
    const object = await env.FILES.get(file.key);
    if (!object) return error(404, 'not_found', 'No se encontró el archivo.');
    const headers = securityHeaders(new Headers());
    headers.set('Content-Type', file.content_type);
    headers.set('Content-Length', String(file.size));
    headers.set('Content-Disposition', `attachment; filename="${file.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    return new Response(object.body, { headers });
}
