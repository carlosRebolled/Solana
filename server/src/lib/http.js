// Respuestas, errores y cabeceras de seguridad comunes a toda la API.

export class HttpError extends Error {
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export const badRequest = (message, details) => new HttpError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Inicia sesión para continuar.') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = 'No tienes permiso para esta acción.') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'No encontrado.') => new HttpError(404, 'not_found', message);
export const conflict = (message) => new HttpError(409, 'conflict', message);
export const tooMany = (message = 'Demasiados intentos. Espera unos minutos.') => new HttpError(429, 'too_many_requests', message);

// Política de contenido: solo scripts propios (y PayPal cuando se activa). Los estilos en línea
// se permiten porque el sitio usa atributos style en algunas páginas.
export const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self' https://*.paypal.com https://*.paypalobjects.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.paypal.com https://*.paypalobjects.com",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://*.paypal.com https://*.paypalobjects.com",
    "frame-src https://*.paypal.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
].join('; ');

export function securityHeaders(headers = new Headers(), { html = false } = {}) {
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self "https://www.paypal.com")');
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (html) headers.set('Content-Security-Policy', contentSecurityPolicy);
    return headers;
}

export function json(data, init = {}) {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json; charset=utf-8');
    if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
    securityHeaders(headers);
    return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function errorResponse(error) {
    if (error instanceof HttpError) {
        return json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } }, { status: error.status });
    }
    console.error('Error inesperado', error?.stack ?? error);
    return json({ error: { code: 'server_error', message: 'Ocurrió un error en el servidor. Inténtalo de nuevo.' } }, { status: 500 });
}

// Lee un cuerpo JSON con límite de tamaño.
export async function readJson(request, maxBytes = 64 * 1024) {
    const type = request.headers.get('Content-Type') ?? '';
    if (!type.includes('application/json')) throw badRequest('Se esperaba un cuerpo JSON.');
    const length = Number(request.headers.get('Content-Length') ?? 0);
    if (length > maxBytes) throw new HttpError(413, 'payload_too_large', 'El contenido es demasiado grande.');
    const text = await request.text();
    if (text.length > maxBytes) throw new HttpError(413, 'payload_too_large', 'El contenido es demasiado grande.');
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        throw badRequest('El JSON no es válido.');
    }
}

export const clientIp = (request) => request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? '0.0.0.0';
