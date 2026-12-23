// Conexión con la API del servidor. Todas las llamadas del panel pasan por aquí.
// En la versión de demostración (sin servidor) las mismas llamadas las responde models/demo/, con
// datos de ejemplo guardados en este navegador. Controladores y vistas no notan la diferencia.
import { environment } from '../../js/environment.js';

// `status` 0 = no hubo respuesta (sin internet). `code` y `details` son los del servidor; por ejemplo
// `details.field` dice qué campo tiene el problema.
export class ApiError extends Error {
    constructor(status, payload) {
        super(payload?.error?.message ?? `El servidor no pudo responder (error ${status}). Inténtalo de nuevo en un momento.`);
        this.status = status;
        this.code = payload?.error?.code;
        this.details = payload?.error?.details;
    }
}

const apiError = (status, code, message) => new ApiError(status, { error: { code, message } });

// `confirmed`: la persona ya aceptó lo que el servidor pidió confirmar.
async function send(method, path, body, { raw, headers = {} }, confirmed = false) {
    if (!environment.backend) {
        const { demoRequest } = await import('./demo/server.js');
        return demoRequest(method, path, body, { confirmed });
    }
    let response;
    let data = null;
    try {
        response = await fetch(path, {
            method,
            credentials: 'same-origin',
            headers: { 'X-Solara': '1', ...(confirmed ? { 'X-Solara-Confirm': '1' } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
            body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
        });
        if ((response.headers.get('Content-Type') ?? '').includes('json')) data = await response.json();
    } catch {
        // Sin respuesta completa. En un cambio no se puede asegurar que no se guardó: solo que no se supo.
        throw apiError(0, 'offline', method === 'GET' || path.startsWith('/api/auth/')
            ? 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'
            : 'No pudimos confirmar el cambio. Revisa tu conexión e inténtalo de nuevo.');
    }
    if (!response.ok) throw new ApiError(response.status, data);
    return data;
}

// Si un cambio afecta a personas (por ejemplo, estudiantes que dejarían de ver sus clases), el servidor
// responde «needs_confirmation» con el mensaje para preguntar. Se resuelve aquí para todas las
// pantallas, con confirm() del navegador: confirmAction reemplazaría la ventana que esté abierta.
export async function request(method, path, body, options = {}) {
    try {
        return await send(method, path, body, options);
    } catch (error) {
        if (error.code !== 'needs_confirmation') throw error;
        if (!confirm(error.message)) throw apiError(error.status, 'cancelled', 'No se hizo ningún cambio.');
        return send(method, path, body, options, true);
    }
}

export const id = (value) => encodeURIComponent(value);

// Arma «?a=1&b=2» con los valores codificados.
export const query = (params) => `?${new URLSearchParams(params)}`;

// Pide una página de una lista con `load(página)`. Si esa página ya no existe (se borró lo que tenía),
// devuelve la última que hay.
export async function paged(load, page = 1) {
    const data = await load(page);
    const last = Math.max(1, Math.ceil((data.total ?? 0) / data.pageSize));
    return page > last ? load(last) : data;
}
