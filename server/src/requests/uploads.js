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
    return { name, type, bytes, filename: text(url.searchParams.get('filename'), { field: 'filename', max: 200 }) || null, folder: folderName(url.searchParams.get('folder')) };
}

// Carpeta del panel: letras (con tildes), números, espacios, guiones y guiones bajos; vacía = «Sin carpeta».
export function folderName(value, field = 'folder') {
    const result = text(value ?? '', { field, max: 40 }).replace(/\s+/g, ' ');
    if (result && !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(result)) throw badRequest('La carpeta solo admite letras, números, espacios y guiones, y debe empezar con letra o número.', { field });
    return result;
}

// Sección de una carpeta: la pestaña Imágenes o la pestaña Logos (los videos no usan carpetas).
const folderSection = (value) => oneOf(value, ['image', 'logo'], { field: 'section' });

// Carpeta nueva: su sección y un nombre que no puede quedar vacío.
export function folderCreateRequest(body) {
    const name = folderName(body?.name, 'name');
    if (!name) throw badRequest('Escribe el nombre de la carpeta.', { field: 'name' });
    return { section: folderSection(body?.section), name };
}

// Carpeta que se borra (?section=image|logo&name=…). Sus archivos quedan en «Sin carpeta».
export function folderDeleteRequest(params) {
    const name = folderName(params.get('name'), 'name');
    if (!name) throw badRequest('Falta el nombre de la carpeta.', { field: 'name' });
    return { section: folderSection(params.get('section')), name };
}

// Logos: PNG (con fondo transparente), WebP o JPG de hasta 5 MB. Se guardan con su extensión real.
export const LOGO_TYPES = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
export const MAX_LOGO = 5 * 1024 * 1024;

export async function logoUploadRequest(request) {
    const url = new URL(request.url);
    const name = slug(url.searchParams.get('name'), { field: 'name' });
    const type = (request.headers.get('Content-Type') ?? '').split(';')[0].trim();
    if (!LOGO_TYPES[type]) throw badRequest('El logo debe ser PNG, WebP o JPG.');
    const length = declaredLength(request);
    if (!length || length > MAX_LOGO) throw tooLarge('El logo debe pesar menos de 5 MB.');
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_LOGO) throw tooLarge('El logo debe pesar menos de 5 MB.');
    if (!looksLikeImage(new Uint8Array(bytes.slice(0, 12)), type)) throw badRequest('El archivo no parece una imagen válida.');
    return { name, type, ext: LOGO_TYPES[type], bytes, filename: text(url.searchParams.get('filename'), { field: 'filename', max: 200 }) || null, folder: folderName(url.searchParams.get('folder')) };
}

// Clave de una portada o un logo (lo que se puede borrar o mover de carpeta desde «Archivos»).
export function mediaKey(value) {
    const key = String(value ?? '');
    if (!/^images\/[a-z0-9-]+\.jpg$/.test(key) && !/^logos\/[a-z0-9-]+\.(?:png|jpg|webp)$/.test(key)) throw badRequest('Solo se pueden borrar o mover imágenes y logos desde aquí. Los videos se quitan desde su clase.');
    return key;
}

// Mover a una carpeta: uno ({ key }) o varios archivos a la vez ({ keys: [...] }, hasta 200).
export function folderRequest(body) {
    const keys = Array.isArray(body?.keys) ? body.keys : [body?.key];
    if (!keys.length || keys.length > 200) throw badRequest('Elige entre 1 y 200 archivos para mover.', { field: 'keys' });
    return { keys: [...new Set(keys.map(mediaKey))], folder: folderName(body?.folder) };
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


// ---------- Archivos de clase ----------
// Tipos permitidos por extensión. El tipo que se guarda (y con el que se entrega) sale de esta lista,
// no de lo que diga el navegador. Los que tienen firma conocida se revisan por sus primeros bytes.
export const LESSON_FILE_TYPES = {
    pdf: { type: 'application/pdf', magic: 'pdf' },
    doc: { type: 'application/msword', magic: 'ole' },
    docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: 'zip' },
    xls: { type: 'application/vnd.ms-excel', magic: 'ole' },
    xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: 'zip' },
    ppt: { type: 'application/vnd.ms-powerpoint', magic: 'ole' },
    pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: 'zip' },
    odt: { type: 'application/vnd.oasis.opendocument.text', magic: 'zip' },
    ods: { type: 'application/vnd.oasis.opendocument.spreadsheet', magic: 'zip' },
    zip: { type: 'application/zip', magic: 'zip' },
    jpg: { type: 'image/jpeg', magic: 'jpeg' },
    jpeg: { type: 'image/jpeg', magic: 'jpeg' },
    png: { type: 'image/png', magic: 'png' },
    txt: { type: 'text/plain; charset=utf-8', magic: 'text' },
    csv: { type: 'text/csv; charset=utf-8', magic: 'text' }
};
export const MAX_LESSON_FILE = 20 * 1024 * 1024;
export const LESSON_FILE_ACCEPT = Object.keys(LESSON_FILE_TYPES).map((ext) => `.${ext}`).join(',');

export function looksLikeFile(head, magic) {
    const ascii = String.fromCharCode(...head.slice(0, 4));
    if (magic === 'pdf') return ascii === '%PDF';
    if (magic === 'zip') return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
    if (magic === 'ole') return head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
    if (magic === 'jpeg') return looksLikeImage(head, 'image/jpeg');
    if (magic === 'png') return looksLikeImage(head, 'image/png');
    // Texto: sin bytes nulos al principio.
    return !head.includes(0);
}

// Nombre que ve el estudiante: sin rutas ni caracteres raros, con su extensión.
export function lessonFileName(value) {
    const raw = String(value ?? '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').replace(/\s+/g, ' ').trim();
    const match = raw.match(/^(.*?)\.([A-Za-z0-9]{2,5})$/);
    if (!match || !match[1].trim()) throw badRequest('El archivo necesita un nombre con su extensión, por ejemplo guia.pdf.');
    const ext = match[2].toLowerCase();
    if (!LESSON_FILE_TYPES[ext]) throw badRequest('Ese tipo de archivo no se admite. Usa PDF, Word, Excel, PowerPoint, OpenDocument, ZIP, JPG, PNG, TXT o CSV.');
    return { name: `${match[1].trim().slice(0, 120)}.${ext}`, ext };
}

export async function lessonFileRequest(request) {
    const url = new URL(request.url);
    const { name, ext } = lessonFileName(url.searchParams.get('filename'));
    const length = declaredLength(request);
    if (!length || length > MAX_LESSON_FILE) throw tooLarge('Cada archivo debe pesar menos de 20 MB.');
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) throw badRequest('El archivo está vacío.');
    if (bytes.byteLength > MAX_LESSON_FILE) throw tooLarge('Cada archivo debe pesar menos de 20 MB.');
    const { type, magic } = LESSON_FILE_TYPES[ext];
    if (!looksLikeFile(new Uint8Array(bytes.slice(0, 16)), magic)) throw badRequest('El contenido del archivo no coincide con su extensión.');
    return { name, ext, type, bytes };
}
