// Validación de las subidas de imágenes y videos (tipo, tamaño y claves de R2).
import { badRequest, HttpError } from '../lib/http.js';
import { text, oneOf, integer, slug } from '../lib/validate.js';

export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_IMAGE = 8 * 1024 * 1024;
export const MAX_VIDEO = 5 * 1024 * 1024 * 1024;
export const MAX_PART = 95 * 1024 * 1024;
export const PART_SIZE = 50 * 1024 * 1024;

const tooLarge = (message) => new HttpError(413, 'payload_too_large', message);
const declaredLength = (request) => Number(request.headers.get('Content-Length') ?? 0);

// Las imágenes se revisan por sus primeros bytes, no por la extensión ni por lo que diga el navegador.
export function looksLikeImage(head, type) {
    if (type === 'image/jpeg') return head[0] === 0xff && head[1] === 0xd8;
    if (type === 'image/png') return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    if (type === 'image/webp') return String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8, 12)) === 'WEBP';
    return false;
}

export async function imageUploadRequest(request) {
    const url = new URL(request.url);
    const name = slug(url.searchParams.get('name'), { field: 'name' });
    const type = (request.headers.get('Content-Type') ?? '').split(';')[0].trim();
    if (!IMAGE_TYPES[type]) throw badRequest('La imagen debe ser JPG, PNG o WebP.');
    const length = declaredLength(request);
    if (!length || length > MAX_IMAGE) throw tooLarge('La imagen debe pesar menos de 8 MB.');
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_IMAGE) throw tooLarge('La imagen debe pesar menos de 8 MB.');
    if (!looksLikeImage(new Uint8Array(bytes.slice(0, 12)), type)) throw badRequest('El archivo no parece una imagen válida.');
    return { name, type, bytes, filename: text(url.searchParams.get('filename'), { field: 'filename', max: 200 }) || null };
}

export function videoKey(value) {
    const key = String(value ?? '');
    if (!/^videos\/[a-z0-9-]+\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(key)) throw badRequest('Clave de video no válida.');
    return key;
}

export function videoStartRequest(body) {
    return {
        lessonId: String(body.lessonId ?? ''),
        contentType: oneOf(body.contentType, ['video/mp4'], { field: 'contentType' }),
        size: integer(body.size, { field: 'size', min: 1, max: MAX_VIDEO })
    };
}

export function videoPartRequest(request) {
    const url = new URL(request.url);
    const key = videoKey(url.searchParams.get('key'));
    const uploadId = text(url.searchParams.get('uploadId'), { field: 'uploadId', max: 1000, required: true });
    const part = integer(url.searchParams.get('part'), { field: 'part', min: 1, max: 10000 });
    const length = declaredLength(request);
    if (!length || length > MAX_PART) throw tooLarge('Cada parte debe pesar menos de 95 MB.');
    return { key, uploadId, part, body: request.body };
}

export function videoCompleteRequest(body) {
    const key = videoKey(body.key);
    const parts = Array.isArray(body.parts)
        ? body.parts.map((part) => ({ partNumber: integer(part.partNumber, { field: 'partNumber', min: 1, max: 10000 }), etag: text(part.etag, { field: 'etag', max: 200, required: true }) }))
        : [];
    if (!parts.length) throw badRequest('Faltan las partes del video.');
    return {
        key,
        lessonId: String(body.lessonId ?? ''),
        parts,
        uploadId: text(body.uploadId, { field: 'uploadId', max: 1000, required: true }),
        duration: integer(body.duration ?? null, { field: 'duration', min: 0, max: 86400, nullable: true }),
        filename: text(body.filename, { field: 'filename', max: 200 }) || null
    };
}

export function imageKey(value) {
    const key = String(value ?? '');
    if (!/^images\/[a-z0-9-]+\.jpg$/.test(key)) throw badRequest('Solo se pueden borrar imágenes desde aquí. Los videos se quitan desde su clase.');
    return key;
}
