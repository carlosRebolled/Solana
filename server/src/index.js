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
import { sendNoticeMails } from './services/NoticeMailService.js';
import { MAILS_CRON, sendNewsletters } from './services/NewsletterService.js';
import { announceTodayCalls } from './services/CallService.js';
import { releaseAdults } from './services/ConsentService.js';
import { monthlySummary } from './services/TeamLifeService.js';
import { reviewSubscriptions } from './services/SubscriptionService.js';
import { announceRenewals } from './services/PilotService.js';
import { announceManuals, automaticReminders, finishStays } from './services/TeamGrowthService.js';

// Correos que salen solos. Los de una compra o un curso van primero; el boletín usa lo que quede de la tanda (40): el plan gratuito de
// Workers admite 50 peticiones hacia afuera por vez.
const MAIL_BATCH = 40;
async function sendAutomaticMails(env) {
    const sent = await sendNoticeMails(env, { limit: MAIL_BATCH });
    await sendNewsletters(env, { limit: MAIL_BATCH - sent });
}

// `ctx` permite terminar un trabajo después de responder (ctx.waitUntil).
async function handleApi(request, env, url, ctx) {
    try {
        if (!CROSS_ORIGIN_ALLOWED.has(url.pathname)) verifySameOrigin(request);
        const found = api.match(request.method, url.pathname);
        if (!found) throw notFound('Ruta de la API no encontrada.');
        if (found.methodNotAllowed) throw new HttpError(405, 'method_not_allowed', 'Método no permitido.');
        const response = await found.handler(request, env, found.params, ctx);
        // Lo que se acaba de guardar pudo dejar un correo por enviar: sale después de responder.
        if (request.method !== 'GET' && response.ok) ctx?.waitUntil?.(sendAutomaticMails(env).catch((error) => console.error('Correos automáticos', error)));
        return response;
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

    // Tareas programadas (crons en wrangler.jsonc): cada 15 minutos, los correos que faltan; una vez al día, todo lo demás. Si una parte falla,
    // la otra se hace igual y el error queda en los registros.
    async scheduled(event, env) {
        if (event?.cron === MAILS_CRON) return sendAutomaticMails(env).catch((error) => console.error('Correos automáticos', error));
        for (const work of [dailyCleanup, releaseAdults, dailyNotices, reviewSubscriptions, finishStays, automaticReminders, announceManuals, announceRenewals, monthlySummary, sendDueNotices, sweepFiles, announceTodayCalls, sendAutomaticMails]) await work(env).catch((error) => console.error('Tarea diaria', work.name, error));
    }
};
