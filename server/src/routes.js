// Tabla de rutas de la API: conecta cada método y ruta con su controlador. Sin lógica aquí.
// GET consulta, POST crea o ejecuta una acción, PUT actualiza y DELETE borra.
import { Router } from './router.js';
import * as PublicController from './controllers/PublicController.js';
import * as AccountController from './controllers/AccountController.js';
import * as QuickSignInController from './controllers/QuickSignInController.js';
import * as AgreementController from './controllers/admin/AgreementController.js';
import * as OrganizationController from './controllers/OrganizationController.js';
import * as TeamTalkController from './controllers/TeamTalkController.js';
import * as OrganizationPlanController from './controllers/OrganizationPlanController.js';
import * as ProspectController from './controllers/admin/ProspectController.js';
import * as TeamOrganizationController from './controllers/admin/OrganizationController.js';
import * as CheckoutController from './controllers/CheckoutController.js';
import * as MediaController from './controllers/MediaController.js';
import * as LearningController from './controllers/LearningController.js';
import * as DashboardController from './controllers/admin/DashboardController.js';
import * as CourseController from './controllers/admin/CourseController.js';
import * as UploadController from './controllers/admin/UploadController.js';
import * as TeamLearningController from './controllers/admin/LearningController.js';
import * as SchoolController from './controllers/admin/SchoolController.js';
import * as SalesController from './controllers/admin/SalesController.js';
import * as UserController from './controllers/admin/UserController.js';
import * as SiteController from './controllers/admin/SiteController.js';
import * as PostController from './controllers/admin/PostController.js';
import * as SourceController from './controllers/admin/SourceController.js';
import * as StudentController from './controllers/admin/StudentController.js';
import * as LeadController from './controllers/admin/LeadController.js';
import * as NewsletterController from './controllers/admin/NewsletterController.js';
import * as SubscriberController from './controllers/admin/SubscriberController.js';
import * as MailController from './controllers/admin/MailController.js';
import * as NotificationController from './controllers/NotificationController.js';
import * as TeamNoticeController from './controllers/admin/NotificationController.js';
import * as CallController from './controllers/CallController.js';
import * as TeamCallController from './controllers/admin/CallController.js';
import * as ChatController from './controllers/ChatController.js';
import * as TeamChatController from './controllers/admin/ChatController.js';
import * as TeamController from './controllers/admin/TeamController.js';
import * as ReplyTemplateController from './controllers/admin/ReplyTemplateController.js';
import * as CourseWorkController from './controllers/CourseWorkController.js';
import * as TeamCourseWorkController from './controllers/admin/CourseWorkController.js';
import * as ReviewController from './controllers/admin/ReviewController.js';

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
    .post('/api/courses/:id/syllabus', PublicController.requestSyllabus)
    .get('/api/newsletter', PublicController.subscription)
    .post('/api/newsletter', PublicController.subscribe)
    .delete('/api/newsletter', PublicController.endSubscription)
    .post('/api/newsletter/leave', PublicController.unsubscribe)
    .get('/api/lesson-files/:id', MediaController.downloadLessonFile)
    .get('/api/courses/:id/lessons/:position/captions/:language', LearningController.captions)
    .get('/api/courses/:id/lessons/:position/questions', LearningController.questions)
    .post('/api/lesson-questions/:id/answer', LearningController.answer)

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
    .get('/api/me/completion', AccountController.completion)
    .put('/api/me/surveys/:course', AccountController.survey)
    .post('/api/me/scholarship', AccountController.redeemScholarship)
    .get('/api/organizations/invitations/:token', OrganizationController.invitation)
    .get('/api/consents/:token', OrganizationController.consent)
    .post('/api/consents/:token/signature', OrganizationController.signConsent)
    .post('/api/consents/:token/withdrawal', OrganizationController.withdrawConsent)
    .post('/api/me/organizations', OrganizationController.join)
    .get('/api/me/organizations/:id', OrganizationController.show)
    .delete('/api/me/organizations/:id', OrganizationController.leave)
    .put('/api/me/organizations/:id/consent', OrganizationController.askConsent)
    .post('/api/me/organizations/:id/members/:user/consent', OrganizationController.remindConsent)
    .post('/api/me/organizations/:id/link', OrganizationController.renewLink)
    .post('/api/me/organizations/:id/invitations', OrganizationController.invite)
    .delete('/api/me/organizations/:id/invitations/:invitation', OrganizationController.cancelInvitation)
    .put('/api/me/organizations/:id/courses/:course', OrganizationController.assignCourse)
    .put('/api/me/organizations/:id/courses/:course/due', OrganizationController.extendDue)
    .put('/api/me/organizations/:id/courses/:course/lessons', OrganizationController.saveLessonDates)
    .post('/api/me/organizations/:id/notes', OrganizationController.createNote)
    .put('/api/me/organizations/:id/notes/:note/read', OrganizationController.readNote)
    .delete('/api/me/organizations/:id/notes/:note', OrganizationController.deleteNote)
    .post('/api/me/organizations/:id/reminders', OrganizationController.remind)
    .post('/api/me/organizations/:id/congrats', OrganizationController.congratulate)
    .post('/api/me/organizations/:id/tasks', OrganizationController.createTask)
    .put('/api/me/organizations/:id/tasks/:task', OrganizationController.updateTask)
    .put('/api/me/organizations/:id/tasks/:task/done', OrganizationController.markTask)
    .put('/api/me/organizations/:id/tasks/:task/people/:user', OrganizationController.checkTask)
    .delete('/api/me/organizations/:id/tasks/:task', OrganizationController.deleteTask)
    .post('/api/me/organizations/:id/cases', OrganizationController.createCase)
    .put('/api/me/organizations/:id/cases/:case', OrganizationController.decideCase)
    .post('/api/me/organizations/:id/cases/:case/messages', OrganizationController.writeCase)
    .post('/api/me/organizations/:id/cases/:case/files', OrganizationPlanController.storeCaseFile)
    .get('/api/case-files/:message', OrganizationPlanController.caseFile)
    .post('/api/me/organizations/:id/positions', OrganizationPlanController.createPosition)
    .put('/api/me/organizations/:id/positions/:position', OrganizationPlanController.updatePosition)
    .delete('/api/me/organizations/:id/positions/:position', OrganizationPlanController.deletePosition)
    .put('/api/me/organizations/:id/places', OrganizationPlanController.place)
    .post('/api/me/organizations/:id/sites', OrganizationPlanController.createSite)
    .delete('/api/me/organizations/:id/sites/:site', OrganizationPlanController.deleteSite)
    .post('/api/me/organizations/:id/goals', OrganizationPlanController.createGoal)
    .put('/api/me/organizations/:id/goals/:goal', OrganizationPlanController.markGoal)
    .delete('/api/me/organizations/:id/goals/:goal', OrganizationPlanController.deleteGoal)
    .post('/api/me/organizations/:id/manuals', OrganizationPlanController.createManual)
    .get('/api/manual-files/:manual', OrganizationPlanController.manualFile)
    .put('/api/me/organizations/:id/manuals/:manual', OrganizationPlanController.publishManual)
    .put('/api/me/organizations/:id/manuals/:manual/read', OrganizationPlanController.readManual)
    .delete('/api/me/organizations/:id/manuals/:manual', OrganizationPlanController.deleteManual)
    .post('/api/me/organizations/:id/next-season', OrganizationPlanController.nextSeason)
    .put('/api/me/organizations/:id/auto-remind', OrganizationPlanController.autoRemind)
    .post('/api/me/organizations/:id/subscription', OrganizationPlanController.subscribe)
    .put('/api/me/organizations/:id/subscription', OrganizationPlanController.refreshSubscription)
    .delete('/api/me/organizations/:id/subscription', OrganizationPlanController.unsubscribe)
    .post('/api/me/organizations/:id/surveys', OrganizationPlanController.survey)
    .get('/api/me/organizations/:id/messages', TeamTalkController.threads)
    .get('/api/me/organizations/:id/messages/:person', TeamTalkController.messages)
    .post('/api/me/organizations/:id/messages/:person', TeamTalkController.write)
    .put('/api/me/organizations/:id/messages/:person/read', TeamTalkController.read)
    .get('/api/me/organizations/:id/ideas', TeamTalkController.ideas)
    .post('/api/me/organizations/:id/ideas', TeamTalkController.createIdea)
    .get('/api/me/organizations/:id/ideas/:idea', TeamTalkController.idea)
    .put('/api/me/organizations/:id/ideas/:idea', TeamTalkController.updateIdea)
    .delete('/api/me/organizations/:id/ideas/:idea', TeamTalkController.deleteIdea)
    .post('/api/me/organizations/:id/ideas/:idea/comments', TeamTalkController.comment)
    .put('/api/me/organizations/:id/ideas/:idea/comments/:comment', TeamTalkController.editComment)
    .delete('/api/me/organizations/:id/ideas/:idea/comments/:comment', TeamTalkController.deleteComment)
    .post('/api/me/organizations/:id/requests', OrganizationController.askForHelp)
    .put('/api/me/organizations/:id/requests/:request', OrganizationController.answerHelp)
    .put('/api/me/organizations/:id/groups', OrganizationController.setGroup)
    .put('/api/me/organizations/:id/season', OrganizationController.setSeason)
    .put('/api/me/organizations/:id/members/:user', OrganizationController.updateMember)
    .delete('/api/me/organizations/:id/members/:user', OrganizationController.removeMember)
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
    .post('/api/me/chat/files', ChatController.storeFile)
    .get('/api/chat-files/:id', ChatController.download)
    .post('/api/me/chat/sync', ChatController.sync)
    .get('/api/me/calls', CallController.show)
    .post('/api/me/calls', CallController.store)
    .put('/api/me/calls/:id', CallController.update)
    .delete('/api/me/calls/:id', CallController.destroy)
    .get('/api/me/assignments', CourseWorkController.index)
    .get('/api/me/assignments/:id', CourseWorkController.show)
    .put('/api/me/assignments/:id/draft', CourseWorkController.saveDraft)
    .post('/api/me/assignments/:id/files', CourseWorkController.uploadFile)
    .delete('/api/me/assignments/:id/files/:file', CourseWorkController.removeFile)
    .post('/api/me/assignments/:id/submit', CourseWorkController.submit)
    .get('/api/submission-files/:id', CourseWorkController.download)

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
    .get('/api/admin/courses/:id/preview', CourseController.preview)
    .put('/api/admin/courses/:id', CourseController.update)
    .delete('/api/admin/courses/:id', CourseController.destroy)
    .post('/api/admin/courses/:id/duplicate', CourseController.duplicate)
    .post('/api/admin/lessons/:id/duplicate', CourseController.duplicateLesson)
    .get('/api/admin/courses/:id/students', StudentController.index)
    .post('/api/admin/courses/:id/lessons', CourseController.storeLesson)
    .put('/api/admin/courses/:id/lessons/order', CourseController.reorderLessons)
    .put('/api/admin/lessons/:id', CourseController.updateLesson)
    .delete('/api/admin/lessons/:id', CourseController.destroyLesson)

    // Panel: tareas de los cursos y entregas
    .get('/api/admin/courses/:id/assignments', TeamCourseWorkController.index)
    .post('/api/admin/courses/:id/assignments', TeamCourseWorkController.store)
    .put('/api/admin/courses/:id/assignments/order', TeamCourseWorkController.reorder)
    .get('/api/admin/assignments/:id', TeamCourseWorkController.show)
    .put('/api/admin/assignments/:id', TeamCourseWorkController.update)
    .delete('/api/admin/assignments/:id', TeamCourseWorkController.destroy)
    .post('/api/admin/assignments/:id/duplicate', TeamCourseWorkController.duplicate)
    .get('/api/admin/submissions', TeamCourseWorkController.submissions)
    .get('/api/admin/submissions/:id', TeamCourseWorkController.submission)
    .put('/api/admin/submissions/:id/grade', TeamCourseWorkController.review)
    // Panel: subtítulos y preguntas de práctica de cada clase
    .get('/api/admin/lessons/:id/captions/:language', TeamLearningController.showCaptions)
    .put('/api/admin/lessons/:id/captions/:language', TeamLearningController.saveCaptions)
    .delete('/api/admin/lessons/:id/captions/:language', TeamLearningController.removeCaptions)
    .get('/api/admin/lessons/:id/questions', TeamLearningController.questions)
    .post('/api/admin/lessons/:id/questions', TeamLearningController.storeQuestion)
    .put('/api/admin/lessons/:id/questions/order', TeamLearningController.reorderQuestions)
    .put('/api/admin/questions/:id', TeamLearningController.updateQuestion)
    .delete('/api/admin/questions/:id', TeamLearningController.destroyQuestion)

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
    .post('/api/admin/posts/:id/duplicate', PostController.duplicate)

    // Panel: biblioteca de fuentes y rendimiento en Google
    .get('/api/admin/sources', SourceController.index)
    .post('/api/admin/sources', SourceController.store)
    .put('/api/admin/sources/:id', SourceController.update)
    .delete('/api/admin/sources/:id', SourceController.destroy)
    .get('/api/admin/performance', SourceController.performance)
    .put('/api/admin/performance', SourceController.storePerformance)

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
    .get('/api/admin/prospects', ProspectController.index)
    .post('/api/admin/prospects', ProspectController.store)
    .put('/api/admin/prospects/:id', ProspectController.update)
    .delete('/api/admin/prospects/:id', ProspectController.destroy)
    .get('/api/admin/organizations', TeamOrganizationController.index)
    .post('/api/admin/organizations', TeamOrganizationController.save)
    .get('/api/admin/organizations/business', TeamOrganizationController.business)
    .get('/api/admin/organizations/:id/pilot', TeamOrganizationController.pilot)
    .put('/api/admin/organizations/:id/pilot', TeamOrganizationController.markStep)
    .post('/api/admin/organizations/:id/payments', TeamOrganizationController.recordPayment)
    .delete('/api/admin/organizations/:id/payments/:payment', TeamOrganizationController.voidPayment)
    .get('/api/admin/organizations/:id', TeamOrganizationController.show)
    .put('/api/admin/organizations/:id', TeamOrganizationController.save)
    .post('/api/admin/organizations/:id/directors', TeamOrganizationController.inviteDirector)
    .get('/api/admin/organizations/:id/consents', TeamOrganizationController.listConsents)
    .put('/api/admin/organizations/:id/consents/:consent', TeamOrganizationController.reviewConsent)
    .post('/api/admin/organizations/:id/consents/:consent/send', TeamOrganizationController.sendConsent)
    .get('/api/admin/organizations/:id/cases', TeamOrganizationController.cases)
    .post('/api/admin/organizations/:id/cases/:case/messages', TeamOrganizationController.replyCase)
    .put('/api/admin/organizations/:id/support', TeamOrganizationController.saveSupport)
    .delete('/api/admin/organizations/:id', TeamOrganizationController.destroy)
    .get('/api/admin/surveys', CourseController.surveys)
    .put('/api/admin/certificates/:folio', UserController.setCertificate)
    .get('/api/admin/orders', SalesController.orders)
    .get('/api/admin/income', SalesController.income)
    .get('/api/admin/goals', SalesController.goals)
    .put('/api/admin/goals/:month', SalesController.saveGoals)
    .get('/api/admin/orders/:id', SalesController.showOrder)
    .post('/api/admin/orders/:id/refund', SalesController.refund)

    // Panel: interesados («Avísame»)
    .get('/api/admin/leads', LeadController.index)
    .put('/api/admin/leads', LeadController.updateMany)
    .put('/api/admin/leads/:id', LeadController.update)
    .delete('/api/admin/leads/:id', LeadController.destroy)
    .get('/api/admin/newsletter', NewsletterController.index)
    .post('/api/admin/newsletter', NewsletterController.store)
    .put('/api/admin/newsletter/auto', NewsletterController.automatic)
    .delete('/api/admin/newsletter/:id', NewsletterController.cancel)
    .get('/api/admin/subscribers', SubscriberController.index)
    .put('/api/admin/subscribers/:id', SubscriberController.update)
    .delete('/api/admin/subscribers/:id', SubscriberController.destroy)
    .delete('/api/admin/syllabus/:id', SubscriberController.destroySyllabus)

    // Panel: personas
    .get('/api/admin/users', UserController.index)
    .post('/api/admin/users', UserController.store)
    .get('/api/admin/users/:id', UserController.show)
    .put('/api/admin/users/:id', UserController.update)
    .delete('/api/admin/users/:id', UserController.destroy)
    .put('/api/admin/users/:id/password', UserController.setPassword)
    .post('/api/admin/users/:id/enrollments', UserController.grantEnrollment)
    .delete('/api/admin/users/:id/enrollments/:course', UserController.revokeEnrollment)
    .post('/api/admin/users/:id/sessions/revoke', UserController.revokeSessions)
    .post('/api/admin/users/:id/reset-link', UserController.createResetLink)
    .post('/api/admin/users/:id/credits', UserController.adjustCredits)
    .post('/api/admin/users/:id/notes', UserController.storeNote)
    .delete('/api/admin/users/:id/notes/:note', UserController.destroyNote)

    // Panel: tareas, agenda y notas del equipo
    .get('/api/admin/desk', TeamController.desk)
    .get('/api/admin/agenda', TeamController.calendar)
    .get('/api/admin/tasks', TeamController.tasks)
    .post('/api/admin/tasks', TeamController.storeTask)
    .put('/api/admin/tasks/:id', TeamController.updateTask)
    .put('/api/admin/tasks/:id/done', TeamController.finishTask)
    .delete('/api/admin/tasks/:id', TeamController.destroyTask)
    .get('/api/admin/notes', TeamController.notes)
    .post('/api/admin/notes', TeamController.storeNote)
    .delete('/api/admin/notes/:id', TeamController.destroyNote)
    .put('/api/admin/handoffs/:id/seen', TeamController.seeHandoff)
    // Panel: chat del campus y respuestas guardadas
    .get('/api/admin/chats', TeamChatController.index)
    .post('/api/admin/chats', TeamChatController.store)
    .post('/api/admin/chats/presence', TeamChatController.presence)
    .get('/api/admin/chats/:id', TeamChatController.show)
    .put('/api/admin/chats/:id', TeamChatController.update)
    .put('/api/admin/chats/:id/escalation', TeamChatController.escalate)
    .post('/api/admin/chats/:id/messages', TeamChatController.reply)
    .post('/api/admin/chats/:id/files', TeamChatController.replyFile)
    .post('/api/admin/chats/:id/sync', TeamChatController.sync)
    .post('/api/admin/feedback/:id/replies', TeamChatController.replyFeedback)
    .get('/api/admin/calls', TeamCallController.index)
    .post('/api/admin/calls', TeamCallController.store)
    .get('/api/admin/calls/hours', TeamCallController.hours)
    .put('/api/admin/calls/hours', TeamCallController.putHours)
    .put('/api/admin/calls/:id', TeamCallController.update)
    .get('/api/admin/reply-templates', ReplyTemplateController.index)
    .post('/api/admin/reply-templates', ReplyTemplateController.store)
    .put('/api/admin/reply-templates/:id', ReplyTemplateController.update)
    .delete('/api/admin/reply-templates/:id', ReplyTemplateController.destroy)

    // Panel: notificaciones del campus
    .get('/api/admin/notifications', TeamNoticeController.index)
    .post('/api/admin/notifications', TeamNoticeController.store)
    .get('/api/admin/notifications/audience', TeamNoticeController.audience)
    .get('/api/admin/notifications/scheduled', TeamNoticeController.scheduled)
    .put('/api/admin/notifications/scheduled/:id', TeamNoticeController.reschedule)
    .delete('/api/admin/notifications/scheduled/:id', TeamNoticeController.unschedule)
    .get('/api/admin/notifications/:id', TeamNoticeController.show)
    .delete('/api/admin/notifications/:id', TeamNoticeController.destroy)

    // Panel: mensajes, ajustes, registro y exportaciones
    .get('/api/admin/feedback', SiteController.feedback)
    .put('/api/admin/feedback/:id', SiteController.updateFeedback)
    .put('/api/admin/feedback/:id/escalation', SiteController.escalateFeedback)
    .delete('/api/admin/feedback/:id', SiteController.destroyFeedback)
    .get('/api/admin/reviews', ReviewController.index)
    .put('/api/admin/reviews/:id', ReviewController.update)
    .get('/api/admin/mails', MailController.index)
    .post('/api/admin/mails', MailController.store)
    .delete('/api/admin/mails/:id', MailController.destroy)
    .get('/api/admin/settings', SiteController.settings)
    .put('/api/admin/settings/:key', SiteController.putSetting)
    .get('/api/admin/audit', SiteController.auditLog)
    .get('/api/admin/export/:kind', SiteController.exportCsv);
