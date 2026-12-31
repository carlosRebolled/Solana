// Entrega de archivos por partes (cabecera Range) desde R2 o desde el sitio estático.
import { securityHeaders } from './http.js';

// Un archivo de R2 como descarga (materiales de una clase, entregas): el navegador nunca lo abre como página del sitio.
// `file`: { name, content_type, size }.
export function asDownload(object, file) {
    const headers = securityHeaders(new Headers());
    headers.set('Content-Type', file.content_type);
    headers.set('Content-Length', String(file.size));
    headers.set('Content-Disposition', `attachment; filename="${file.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    return new Response(object.body, { headers });
}

// Un PDF para verlo dentro de una página del sitio (la vista previa de un manual). Solo PDF: lo demás se descarga. Sin `sandbox` ni
// `object-src`, que apagan el lector de PDF del navegador; ninguna otra página puede enmarcarlo.
export function asPreview(object, file) {
    const response = asDownload(object, file);
    if (file.content_type !== 'application/pdf') return response;
    response.headers.set('Content-Disposition', 'inline');
    response.headers.set('X-Frame-Options', 'SAMEORIGIN');
    response.headers.set('Content-Security-Policy', "frame-ancestors 'self'");
    return response;
}

// Respuesta desde R2 con soporte de rangos (los reproductores piden el video por partes).
export async function fromBucket(env, request, key, cacheControl) {
    const object = request.method === 'HEAD'
        ? await env.FILES.head(key)
        : await env.FILES.get(key, { range: request.headers, onlyIf: request.headers });
    if (!object) return null;
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('ETag', object.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', cacheControl);
    securityHeaders(headers);
    if (!('body' in object) && request.method !== 'HEAD') return new Response(null, { status: 304, headers });
    let status = 200;
    if (object.range && request.headers.has('Range')) {
        const offset = object.range.offset ?? 0;
        const length = object.range.length ?? object.size - offset;
        headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
        headers.set('Content-Length', String(length));
        status = 206;
    } else {
        headers.set('Content-Length', String(object.size));
    }
    return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
}

export async function fromAssets(env, request, path, cacheControl) {
    const url = new URL(request.url);
    url.pathname = path;
    const response = await env.ASSETS.fetch(new Request(url, { method: request.method, headers: request.headers }));
    const headers = new Headers(response.headers);
    if (response.ok) headers.set('Cache-Control', cacheControl);
    securityHeaders(headers);
    // Si el sitio estático no respondió por partes, se corta aquí (Safari exige 206 para los videos).
    const range = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/);
    // El tamaño no siempre llega en las cabeceras del sitio estático; los videos de muestra son pequeños.
    const size = Number(response.headers.get('Content-Length') ?? 0);
    if (response.status === 200 && range && request.method === 'GET' && size <= 100 * 1024 * 1024) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        headers.delete('Content-Length');
        let start = range[1] === '' ? Math.max(0, bytes.length - Number(range[2])) : Number(range[1]);
        let end = range[1] === '' || range[2] === '' ? bytes.length - 1 : Math.min(Number(range[2]), bytes.length - 1);
        if (start >= bytes.length || start > end) {
            headers.set('Content-Range', `bytes */${bytes.length}`);
            return new Response(null, { status: 416, headers });
        }
        headers.set('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
        headers.set('Content-Length', String(end - start + 1));
        headers.set('Accept-Ranges', 'bytes');
        return new Response(bytes.slice(start, end + 1), { status: 206, headers });
    }
    if (response.ok) headers.set('Accept-Ranges', 'bytes');
    return new Response(response.body, { status: response.status, headers });
}
