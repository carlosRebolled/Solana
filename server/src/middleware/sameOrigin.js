// Protección contra peticiones de otros sitios (CSRF): todo cambio debe venir del mismo origen y con
// la cabecera X-Solara, que un formulario de otro sitio no puede enviar sin permiso CORS.
import { forbidden } from '../lib/http.js';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

export function verifySameOrigin(request) {
    if (SAFE_METHODS.includes(request.method)) return;
    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin) throw forbidden('Origen no permitido.');
    if (request.headers.get('X-Solara') !== '1') throw forbidden('Falta la cabecera de seguridad.');
}
