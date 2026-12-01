// Worker de Solara. Recibe cada petición y la envía a su lugar:
//   /api/*    → middleware (mismo origen) → routes.js → controlador
//   /media/*  → MediaController (videos protegidos e imágenes)
//   lo demás  → PageController (sitio estático de site/)
// Estructura: models/ (datos), requests/ (validación), policies/ (permisos), services/ (reglas del
// negocio), controllers/ (coordinan y responden). Ver server/README.md.
import { json, errorResponse, notFound } from './lib/http.js';
import { verifySameOrigin } from './middleware/sameOrigin.js';
import { api, CROSS_ORIGIN_ALLOWED } from './routes.js';
import { serveMedia } from './controllers/MediaController.js';
import { servePage } from './controllers/PageController.js';
import { dailyCleanup } from './services/AdminService.js';

async function handleApi(request, env, url) {
    try {
        if (!CROSS_ORIGIN_ALLOWED.has(url.pathname)) verifySameOrigin(request);
        const found = api.match(request.method, url.pathname);
        if (!found) throw notFound('Ruta de la API no encontrada.');
        if (found.methodNotAllowed) return json({ error: { code: 'method_not_allowed', message: 'Método no permitido.' } }, { status: 405 });
        return await found.handler(request, env, found.params);
    } catch (error) {
        return errorResponse(error);
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname.startsWith('/api/')) return handleApi(request, env, url);
        if (url.pathname.startsWith('/media/')) {
            try {
                return await serveMedia(request, env, url);
            } catch (error) {
                return errorResponse(error);
            }
        }
        return servePage(request, env, url);
    },

    // Limpieza diaria (cron en wrangler.jsonc).
    async scheduled(event, env) {
        await dailyCleanup(env);
    }
};
