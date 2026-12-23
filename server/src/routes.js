// Tabla de rutas de la API: conecta cada método y ruta con su controlador. Sin lógica aquí.
// GET consulta, POST crea o ejecuta una acción, PUT actualiza y DELETE borra.
import { Router } from './router.js';
import * as PublicController from './controllers/PublicController.js';
import * as AccountController from './controllers/AccountController.js';
import * as QuickSignInController from './controllers/QuickSignInController.js';
import * as AgreementController from './controllers/admin/AgreementController.js';
import * as CheckoutController from './controllers/CheckoutController.js';
import * as MediaController from './controllers/MediaController.js';
import * as DashboardController from './controllers/admin/DashboardController.js';
import * as CourseController from './controllers/admin/CourseController.js';
import * as UploadController from './controllers/admin/UploadController.js';
import * as SchoolController from './controllers/admin/SchoolController.js';
import * as SalesController from './controllers/admin/SalesController.js';
import * as UserController from './controllers/admin/UserController.js';
import * as SiteController from './controllers/admin/SiteController.js';
import * as PostController from './controllers/admin/PostController.js';
import * as StudentController from './controllers/admin/StudentController.js';
import * as LeadController from './controllers/admin/LeadController.js';
import * as MailController from './controllers/admin/MailController.js';
import * as NotificationController from './controllers/NotificationController.js';
import * as TeamNoticeController from './controllers/admin/NotificationController.js';
import * as ChatController from './controllers/ChatController.js';
import * as TeamChatController from './controllers/admin/ChatController.js';
import * as ReplyTemplateController from './controllers/admin/ReplyTemplateController.js';

// PayPal llama al webhook desde sus servidores: no lleva la cabecera X-Solara y se valida por firma.
// Apple vuelve del inicio rápido con un formulario desde su sitio: se valida con el «state» y su cookie.
export const CROSS_ORIGIN_ALLOWED = new Set(['/api/paypal/webhook', '/api/auth/oauth/apple/callback']);

export const api = new Router()
    // Público
    .get('/api/health', PublicController.health)
    .get('/api/site-data', PublicController.siteData)
    .post('/api/feedback', PublicController.sendFeedback)
    .post('/api/coupons/check', PublicController.checkCoupon)
    .get('/api/certificates/:folio', PublicController.verifyCertificate)
    .get('/api/posts', PublicController.posts)
    .post('/api/courses/:id/notify', PublicController.notifyCourse)
    .get('/api/lesson-files/:id', MediaController.downloadLessonFile)

    // Cuenta propia
    .post('/api/auth/register', AccountController.register)
    .post('/api/auth/login', AccountController.login)
    .post('/api/auth/logout', AccountController.logout)
    .post('/api/auth/forgot', AccountController.forgotPassword)
    .post('/api/auth/reset', AccountController.resetPassword)
    .get('/api/auth/oauth/:provider', QuickSignInController.start)
    .get('/api/auth/oauth/:provider/callback', QuickSignInController.callback)
    .post('/api/auth/oauth/:provider/callback', QuickSignInController.callback)
    .get('/api/me', AccountController.me)
    .put('/api/me/details', AccountController.saveDetails)
    .get('/api/me/certificates', AccountController.certificates)
    .post('/api/me/scholarship', AccountController.redeemScholarship)
    .put('/api/me/state/:key', AccountController.putState)
    .post('/api/me/password', AccountController.changePassword)
    .post('/api/me/reviews', AccountController.review)
    .get('/api/me/sessions', AccountController.sessions)
    .delete('/api/me/sessions', AccountController.destroyOtherSessions)
    .delete('/api/me/sessions/:id', AccountController.destroyOneSession)
    .get('/api/me/notifications', NotificationController.index)
    .post('/api/me/notifications/read', NotificationController.readAll)
    .put('/api/me/notifications/:id', NotificationController.update)
    .delete('/api/me/notifications/:id', NotificationController.destroy)
    .get('/api/me/chat', ChatController.show)
    .post('/api/me/chat/messages', ChatController.store)
    .post('/api/me/chat/sync', ChatController.sync)

    // Pagos
    .post('/api/checkout', CheckoutController.createCheckout)
    .post('/api/checkout/:id/capture', CheckoutController.captureCheckout)
    .post('/api/checkout/:id/cancel', CheckoutController.cancelCheckout)
    .post('/api/paypal/webhook', CheckoutController.paypalWebhook)

    // Panel: inicio
    .post('/api/setup', SiteController.setup)
    .get('/api/admin/me', DashboardController.me)
    .get('/api/admin/stats', DashboardController.stats)

    // Panel: cursos y clases
    .get('/api/admin/courses', CourseController.index)
    .post('/api/admin/courses', CourseController.store)
    .get('/api/admin/courses/:id', CourseController.show)
    .put('/api/admin/courses/:id', CourseController.update)
    .delete('/api/admin/courses/:id', CourseController.destroy)
    .get('/api/admin/courses/:id/students', StudentController.index)
    .post('/api/admin/courses/:id/lessons', CourseController.storeLesson)
    .put('/api/admin/courses/:id/lessons/order', CourseController.reorderLessons)
    .put('/api/admin/lessons/:id', CourseController.updateLesson)
    .delete('/api/admin/lessons/:id', CourseController.destroyLesson)

    // Panel: archivos
    .delete('/api/admin/lessons/:id/video', UploadController.removeVideo)
    .post('/api/admin/lessons/:id/files', UploadController.uploadLessonFile)
    .delete('/api/admin/lessons/:id/files/:fileId', UploadController.removeLessonFile)
    .post('/api/admin/uploads/image', UploadController.uploadImage)
    .post('/api/admin/uploads/video', UploadController.startVideo)
    .put('/api/admin/uploads/video/part', UploadController.uploadVideoPart)
    .post('/api/admin/uploads/video/complete', UploadController.completeVideo)
    .post('/api/admin/uploads/video/abort', UploadController.abortVideo)
    .get('/api/admin/media', UploadController.index)
    .delete('/api/admin/media', UploadController.destroy)
    .post('/api/admin/media/restore', UploadController.restoreMedia)
    .put('/api/admin/media/folder', UploadController.moveMedia)
    .post('/api/admin/media/folders', UploadController.createFolder)
    .delete('/api/admin/media/folders', UploadController.deleteFolder)
    .post('/api/admin/uploads/logo', UploadController.uploadLogo)

    // Panel: escuelas y rutas
    .get('/api/admin/schools', SchoolController.index)
    .post('/api/admin/schools', SchoolController.save)
    .put('/api/admin/schools/:id', SchoolController.save)
    .delete('/api/admin/schools/:id', SchoolController.destroy)
    .post('/api/admin/paths', SchoolController.savePath)
    .put('/api/admin/paths/:id', SchoolController.savePath)
    .delete('/api/admin/paths/:id', SchoolController.destroyPath)

    // Panel: blog
    .get('/api/admin/posts', PostController.index)
    .post('/api/admin/posts', PostController.store)
    .get('/api/admin/posts/:id', PostController.show)
    .put('/api/admin/posts/:id', PostController.update)
    .delete('/api/admin/posts/:id', PostController.destroy)

    // Panel: cupones y pedidos
    .get('/api/admin/coupons', SalesController.coupons)
    .post('/api/admin/coupons', SalesController.saveCoupon)
    .put('/api/admin/coupons/:code', SalesController.saveCoupon)
    .delete('/api/admin/coupons/:code', SalesController.destroyCoupon)
    .get('/api/admin/agreements', AgreementController.index)
    .post('/api/admin/agreements', AgreementController.save)
    .get('/api/admin/agreements/:id', AgreementController.show)
    .put('/api/admin/agreements/:id', AgreementController.save)
    .delete('/api/admin/agreements/:id', AgreementController.destroy)
    .put('/api/admin/certificates/:folio', UserController.setCertificate)
    .get('/api/admin/orders', SalesController.orders)
    .get('/api/admin/income', SalesController.income)
    .get('/api/admin/orders/:id', SalesController.showOrder)
    .post('/api/admin/orders/:id/refund', SalesController.refund)

    // Panel: interesados («Avísame»)
    .get('/api/admin/leads', LeadController.index)
    .put('/api/admin/leads', LeadController.updateMany)
    .put('/api/admin/leads/:id', LeadController.update)
    .delete('/api/admin/leads/:id', LeadController.destroy)

    // Panel: personas
    .get('/api/admin/users', UserController.index)
    .post('/api/admin/users', UserController.store)
    .get('/api/admin/users/:id', UserController.show)
    .put('/api/admin/users/:id', UserController.update)
    .delete('/api/admin/users/:id', UserController.destroy)
    .post('/api/admin/users/:id/enrollments', UserController.grantEnrollment)
    .delete('/api/admin/users/:id/enrollments/:course', UserController.revokeEnrollment)
    .post('/api/admin/users/:id/sessions/revoke', UserController.revokeSessions)
    .post('/api/admin/users/:id/reset-link', UserController.createResetLink)
    .post('/api/admin/users/:id/credits', UserController.adjustCredits)

    // Panel: chat del campus y respuestas guardadas
    .get('/api/admin/chats', TeamChatController.index)
    .post('/api/admin/chats', TeamChatController.store)
    .post('/api/admin/chats/presence', TeamChatController.presence)
    .get('/api/admin/chats/:id', TeamChatController.show)
    .put('/api/admin/chats/:id', TeamChatController.update)
    .post('/api/admin/chats/:id/messages', TeamChatController.reply)
    .post('/api/admin/chats/:id/sync', TeamChatController.sync)
    .post('/api/admin/feedback/:id/replies', TeamChatController.replyFeedback)
    .get('/api/admin/reply-templates', ReplyTemplateController.index)
    .post('/api/admin/reply-templates', ReplyTemplateController.store)
    .put('/api/admin/reply-templates/:id', ReplyTemplateController.update)
    .delete('/api/admin/reply-templates/:id', ReplyTemplateController.destroy)

    // Panel: notificaciones del campus
    .get('/api/admin/notifications', TeamNoticeController.index)
    .post('/api/admin/notifications', TeamNoticeController.store)
    .get('/api/admin/notifications/audience', TeamNoticeController.audience)
    .get('/api/admin/notifications/:id', TeamNoticeController.show)
    .delete('/api/admin/notifications/:id', TeamNoticeController.destroy)

    // Panel: mensajes, ajustes, registro y exportaciones
    .get('/api/admin/feedback', SiteController.feedback)
    .put('/api/admin/feedback/:id', SiteController.updateFeedback)
    .put('/api/admin/feedback/:id/escalation', SiteController.escalateFeedback)
    .delete('/api/admin/feedback/:id', SiteController.destroyFeedback)
    .get('/api/admin/mails', MailController.index)
    .post('/api/admin/mails', MailController.store)
    .delete('/api/admin/mails/:id', MailController.destroy)
    .get('/api/admin/settings', SiteController.settings)
    .put('/api/admin/settings/:key', SiteController.putSetting)
    .get('/api/admin/audit', SiteController.auditLog)
    .get('/api/admin/export/:kind', SiteController.exportCsv);
