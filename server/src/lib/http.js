// Respuestas, errores y cabeceras de seguridad comunes a toda la API.
import { inEnglish } from '../views/messages.js';
import { STALE_TEXT } from '../../../site/js/changed-meanwhile.js';

export class HttpError extends Error {
    constructor(status, code, message, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export const badRequest = (message, details) => new HttpError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Inicia sesión para continuar.', details) => new HttpError(401, 'unauthorized', message, details);
export const forbidden = (message = 'No tienes permiso para esta acción.') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'No encontrado.') => new HttpError(404, 'not_found', message);
export const conflict = (message, details) => new HttpError(409, 'conflict', message, details);
// La acción afecta a otras personas: el panel muestra `message` y, si aceptan, repite la llamada con la cabecera
// X-Solara-Confirm: 1.
export const needsConfirmation = (message, details) => new HttpError(409, 'needs_confirmation', message, details);
export const isConfirmed = (request) => request.headers.get('X-Solara-Confirm') === '1';
// Otra persona guardó lo mismo después de que se abrió el formulario.
export const stale = () => new HttpError(409, 'stale', STALE_TEXT);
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
    "frame-src 'self' https://*.paypal.com", // lo propio: la vista previa de un manual en PDF
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
].join('; ');

// Los estilos, scripts, íconos y fuentes no pasan por el Worker: site/_headers les pone estas mismas cabeceras (una
// prueba revisa que coincidan).
export function securityHeaders(headers = new Headers(), { html = false } = {}) {
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self "https://www.paypal.com" "https://www.sandbox.paypal.com")');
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

// Idioma de la página que hizo la petición. Si no lo dice, inglés.
export const languageOf = (request) => (request.headers.get('X-Solara-Language') === 'es' ? 'es' : 'en');

// Idioma de los mensajes de error: el código los escribe en español y van en inglés solo si la página lo pide.
export const errorLanguage = (request) => (request?.headers.get('X-Solara-Language') === 'en' ? 'en' : 'es');

// El mensaje va listo para mostrarse, en el idioma de la página que hizo la petición.
export function errorResponse(error, request) {
    const known = error instanceof HttpError;
    if (!known) console.error('Error inesperado', error?.stack ?? error);
    const { status, code, message, details } = known ? error : new HttpError(500, 'server_error', 'Ocurrió un error en el servidor. Inténtalo de nuevo.');
    return json({ error: { code, message: errorLanguage(request) === 'en' ? inEnglish(message) : message, ...(details ? { details } : {}) } }, { status });
}

// Lee un cuerpo JSON con límite de tamaño.
export async function readJson(request, maxBytes = 64 * 1024) {
    const type = request.headers.get('Content-Type') ?? '';
    if (!type.includes('application/json')) throw badRequest('Se esperaba un cuerpo JSON.');
    const length = Number(request.headers.get('Content-Length') ?? 0);
    if (length > maxBytes) throw new HttpError(413, 'payload_too_large', 'El contenido es demasiado grande.');
    const text = await request.text();
    if (text.length > maxBytes) throw new HttpError(413, 'payload_too_large', 'El contenido es demasiado grande.');
    let body = {};
    // Sin «toString» ni «valueOf»: con uno que no es función, convertir ese objeto a texto o a número daría un error del servidor.
    const plain = (key, value) => (key === 'toString' || key === 'valueOf' ? undefined : value);
    try { if (text) body = JSON.parse(text, plain); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('El JSON no es válido.');
    return body;
}

export const clientIp = (request) => request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? '0.0.0.0';

// Red de una dirección, para limitar intentos: la IPv4 completa o los primeros 64 bits de una IPv6, porque una
// sola conexión de internet puede usar todas las demás direcciones de esa red.
export function networkOf(ip) {
    const v4 = ip.match(/\d+\.\d+\.\d+\.\d+$/);
    if (v4 || !ip.includes(':')) return v4?.[0] ?? ip;
    const [start, end] = ip.split('::').map((part) => (part ? part.split(':') : []));
    const groups = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start;
    return `${groups.slice(0, 4).map((group) => (parseInt(group, 16) || 0).toString(16)).join(':')}::/64`;
}
export const clientNetwork = (request) => networkOf(clientIp(request));
