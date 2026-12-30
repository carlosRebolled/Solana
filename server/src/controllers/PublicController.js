// Rutas públicas: estado del servidor, catálogo para el sitio, mensajes «Escríbenos», «Avísame» y cupones.
import { json, readJson, badRequest, conflict, notFound, clientNetwork } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { bool } from '../lib/validate.js';
import { currentUser, requireUser, takeAttempt, undoAttempt } from '../lib/auth.js';
import { paypalEnabled } from '../lib/paypal.js';
import { configuredProviders } from '../lib/oauth.js';
import { Certificate, normalizeFolio } from '../models/Certificate.js';
import { PathRecord } from '../models/PathRecord.js';
import { User } from '../models/User.js';
import { Coupon } from '../models/Coupon.js';
import { Feedback } from '../models/Feedback.js';
import { Post } from '../models/Post.js';
import { Course } from '../models/Course.js';
import { CourseLead } from '../models/CourseLead.js';
import { Subscriber, SyllabusRequest } from '../models/Subscriber.js';
import { CourseReview } from '../models/CourseReview.js';
import { saleOf } from '../lib/courseSale.js';
import { isBuyable } from '../lib/buyable.js';
import { publicCatalog } from '../services/CatalogService.js';
import { findValidCoupon } from '../services/OrderService.js';
import { newsletterReady, sendWelcome } from '../services/NewsletterService.js';
import { rulesOf } from '../services/RewardService.js';
import { environmentOf } from '../config/environment.js';
import { feedbackRequest, leadRequest } from '../requests/site.js';
import { leaveRequest, newsletterRequest, syllabusRequest } from '../requests/newsletter.js';
import { couponCheckRequest } from '../requests/sales.js';

export async function health(request, env) {
    return json({ ok: true, needsSetup: (await User.count(env.DB)) === 0 });
}

// Catálogo y ajustes que el sitio usa en lugar de los datos fijos de data.js.
export async function siteData(request, env) {
    const [catalog, couponsAvailable, reviews] = await Promise.all([publicCatalog(env), Coupon.anyActive(env.DB), CourseReview.published(env.DB)]);
    const paypal = paypalEnabled(env);
    const environment = environmentOf(env);
    return json({
        ...catalog,
        payments: {
            paypal: { enabled: paypal, clientId: paypal ? env.PAYPAL_CLIENT_ID : null, currency: 'USD', env: env.PAYPAL_ENV === 'live' ? 'live' : 'sandbox' },
            demo: environment.demoPayments
        },
        couponsAvailable,
        // Opiniones con permiso y revisadas, para la portada. No salen en la ficha del curso.
        reviews,
        // Reglas de los créditos (para la ventana de invitación y el pago). No incluye datos de nadie.
        rewards: rulesOf(catalog.settings),
        environment: environment.name,
        // El sitio muestra «¿Olvidaste tu contraseña?» solo si el enlace puede llegar.
        passwordRecovery: Boolean(environment.passwordRecovery),
        // Servicios de inicio rápido con sus claves puestas (los demás salen como «Próximamente»).
        quickSignIn: configuredProviders(env)
    }, { headers: { 'Cache-Control': 'public, max-age=30' } });
}

// Artículos publicados del blog (los borradores nunca salen de aquí).
export async function posts(request, env) {
    return json({ posts: await Post.published(env.DB) }, { headers: { 'Cache-Control': 'no-cache' } });
}

export async function sendFeedback(request, env) {
    const body = await readJson(request, 16 * 1024);
    // Campo trampa: los robots suelen llenarlo; las personas no lo ven.
    if (body.website) return json({ ok: true }, { status: 202 });
    const user = await currentUser(env, request);
    const entry = { id: newId(), ...feedbackRequest(body, user) };
    // Cada mensaje cuenta como «intento» para limitar el envío masivo (8 cada 15 minutos por red).
    await takeAttempt(env, { [`feedback:${clientNetwork(request)}`]: null });
    await Feedback.create(env.DB, entry);
    return json({ ok: true, id: entry.id }, { status: 201 });
}

// «Avísame»: guarda los datos de contacto de alguien interesado en un curso que todavía no se puede comprar (Próximamente, o a la
// venta con los pagos apagados), tenga o no cuenta. Responde igual si el correo ya estaba (no revela quién se anotó antes).
export async function notifyCourse(request, env, { id }) {
    const body = await readJson(request, 8 * 1024);
    if (body.website) return json({ ok: true }, { status: 202 });
    const course = await Course.find(env.DB, id);
    if (!course || saleOf(course).state === 'hidden') throw notFound('Curso no encontrado.');
    if (isBuyable(env, course)) throw conflict('Este curso ya se puede comprar.');
    const user = await currentUser(env, request);
    const data = leadRequest(body, user);
    // Cuenta como intento para limitar los envíos masivos (8 cada 15 minutos por red).
    await takeAttempt(env, { [`lead:${clientNetwork(request)}`]: null });
    await CourseLead.save(env.DB, { ...data, marketing: bool(body.marketing), course_id: id, user_id: user?.email === data.email ? user.id : null, consent_at: new Date().toISOString() });
    return json({ ok: true }, { status: 201 });
}

// Boletín del blog: guarda los datos de quien se suscribe. Responde igual si el correo ya estaba (no revela quién está suscrito).
// Después le llega un correo con el enlace para darse de baja. `mail`: si este servidor puede enviarlo.
export async function subscribe(request, env, params, ctx) {
    const body = await readJson(request, 8 * 1024);
    if (body.website) return json({ ok: true }, { status: 202 });
    const data = newsletterRequest(body);
    await takeAttempt(env, { [`newsletter:${clientNetwork(request)}`]: null });
    await Subscriber.saveStatement(env.DB, { ...data, id: newId(), source: 'blog', at: new Date().toISOString() }).run();
    ctx?.waitUntil?.(sendWelcome(env, data.email).catch((error) => console.error('Correo de bienvenida del boletín', error)));
    return json({ ok: true, mail: newsletterReady(env) }, { status: 201 });
}

// Con la sesión abierta: si el correo de la cuenta está suscrito, y quitarlo. Sin sesión no se dice nada de ningún correo.
export async function subscription(request, env) {
    const user = await currentUser(env, request);
    const row = user && await Subscriber.findByEmail(env.DB, user.email);
    return json({ subscribed: row?.status === 'active' });
}
export async function endSubscription(request, env) {
    const user = await requireUser(env, request);
    const row = await Subscriber.findByEmail(env.DB, user.email);
    if (row) await Subscriber.setStatus(env.DB, row.id, 'left', new Date().toISOString());
    return json({ ok: true });
}

// Baja desde el enlace de cada correo: el identificador es largo y al azar, y solo lo tiene quien recibió el correo. Responde igual si ya
// se había dado de baja o si no existe.
export async function unsubscribe(request, env) {
    const { id } = leaveRequest(await readJson(request, 1024));
    await Subscriber.setStatus(env.DB, id, 'left', new Date().toISOString());
    return json({ ok: true });
}

// Programa de un curso en PDF: guarda quién lo pidió; el archivo lo arma el navegador (site/js/syllabus.js).
export async function requestSyllabus(request, env, { id }) {
    const body = await readJson(request, 8 * 1024);
    if (body.website) return json({ ok: true }, { status: 202 });
    const course = await Course.find(env.DB, id);
    if (!course || saleOf(course).state === 'hidden') throw notFound('Curso no encontrado.');
    const data = syllabusRequest(body);
    await takeAttempt(env, { [`syllabus:${clientNetwork(request)}`]: null });
    const at = new Date().toISOString();
    await env.DB.batch([
        SyllabusRequest.saveStatement(env.DB, { ...data, id: newId(), course_id: id, at }),
        ...(data.marketing ? [Subscriber.saveStatement(env.DB, { ...data, id: newId(), source: 'syllabus', at })] : [])
    ]);
    return json({ ok: true }, { status: 201 });
}

// Revisa un código sin revelar cuáles existen: solo dice si sirve y cuánto descuenta.
export async function checkCoupon(request, env) {
    const body = await readJson(request);
    const code = couponCheckRequest(body);
    const limits = { [`coupon:${clientNetwork(request)}`]: null };
    await takeAttempt(env, limits);
    const coupon = await findValidCoupon(env, code);
    if (!coupon) throw badRequest('El código de descuento no es válido o ya venció.', { field: 'code' });
    await undoAttempt(env, limits);
    return json({ code: coupon.code, kind: coupon.kind, value: Coupon.serialize(coupon).value, label: [coupon.label_es, coupon.label_en] });
}

// Verificar un certificado por su folio: solo lo impreso en él (nombre, curso, clases y fecha).
export async function verifyCertificate(request, env, { folio }) {
    const id = normalizeFolio(folio);
    const row = id && (await Certificate.find(env.DB, id));
    const record = id && !row && (await PathRecord.find(env.DB, id));
    if (record) return json({ certificate: PathRecord.toVerification(record) });
    if (!row) throw notFound('No encontramos un certificado con ese folio. Revisa que esté bien escrito.');
    return json({ certificate: Certificate.toVerification(row) });
}
