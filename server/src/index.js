// Worker de Solara. Recibe cada petición y la envía a su lugar:
//   /api/*    → middleware (mismo origen) → routes.js → controlador
//   /media/*  → MediaController (videos protegidos e imágenes)
//   lo demás  → PageController (sitio estático de site/)
// Estructura: models/ (datos), requests/ (validación), policies/ (permisos), services/ (reglas del
// negocio), controllers/ (coordinan y responden). Ver server/README.md.
import { errorResponse, HttpError, notFound } from './lib/http.js';
import { verifySameOrigin } from './middleware/sameOrigin.js';
import { requireHttps } from './middleware/secureTransport.js';
import { api, CROSS_ORIGIN_ALLOWED } from './routes.js';
import { serveMedia } from './controllers/MediaController.js';
import { servePage } from './controllers/PageController.js';
import { dailyCleanup } from './services/AdminService.js';
import { dailyNotices } from './services/NotificationService.js';
import { sendDueNotices } from './services/ScheduledNoticeService.js';
import { sweepFiles } from './services/CourseWorkService.js';
import { announceTodayCalls } from './services/CallService.js';

// `ctx` permite terminar un trabajo después de responder (ctx.waitUntil).
async function handleApi(request, env, url, ctx) {
    try {
        if (!CROSS_ORIGIN_ALLOWED.has(url.pathname)) verifySameOrigin(request);
        const found = api.match(request.method, url.pathname);
        if (!found) throw notFound('Ruta de la API no encontrada.');
        if (found.methodNotAllowed) throw new HttpError(405, 'method_not_allowed', 'Método no permitido.');
        return await found.handler(request, env, found.params, ctx);
    } catch (error) {
        return errorResponse(error, request);
    }
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const insecure = requireHttps(request, env, url);
        if (insecure) return insecure;
        if (url.pathname.startsWith('/api/')) return handleApi(request, env, url, ctx);
        if (url.pathname.startsWith('/media/')) {
            try {
                return await serveMedia(request, env, url);
            } catch (error) {
                return errorResponse(error, request);
            }
        }
        return servePage(request, env, url);
    },

    // Tarea diaria (cron en wrangler.jsonc). Si una parte falla, la otra se hace igual y el error queda en los registros.
    async scheduled(event, env) {
        for (const work of [dailyCleanup, dailyNotices, sendDueNotices, sweepFiles, announceTodayCalls]) await work(env).catch((error) => console.error('Tarea diaria', work.name, error));
    }
};
