// Boletín: el equipo escribe a los suscritos y cada artículo nuevo se avisa solo. Los correos salen por tandas, después de cada cambio y cada
// 15 minutos (index.js), hasta terminar.
import { environmentOf } from '../config/environment.js';
import { conflict, needsConfirmation } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { takeAttempt } from '../lib/auth.js';
import { mailStatus, sendMail } from '../lib/mail.js';
import { Newsletter } from '../models/Newsletter.js';
import { Subscriber } from '../models/Subscriber.js';
import { Setting } from '../models/Setting.js';
import { newsletterMail, welcomeMail } from '../views/mail/newsletter.js';
import { SITE } from '../views/pageHead.js';

// La tarea de cada 15 minutos (wrangler.jsonc). No va en index.js: Cloudflare solo admite ahí funciones y manejadores.
export const MAILS_CRON = '*/15 * * * *';
const MINUTE = 6e4;
const DAY = 864e5;
const BATCH = 40;
// Siempre queda lugar para los correos que escribe el equipo, los de una compra y los de contraseña.
const KEEP = 100;
// Un artículo recién publicado espera un momento: da tiempo de corregirlo o quitarlo.
const POST_WAIT = 10 * MINUTE;
const POST_WINDOW = 2 * DAY;
// Con muchos suscritos un envío puede tardar varios días por el límite diario. Después de una semana ya no se intenta.
const ISSUE_WINDOW = 7 * DAY;
// Tantas fallas seguidas son del servicio, no de una dirección: se sigue en la próxima tanda.
const MAX_FAILS = 3;

const ago = (time) => new Date(Date.now() - time).toISOString();
const people = (total) => `${total} ${total === 1 ? 'persona' : 'personas'}`;

export const newsletterReady = (env) => environmentOf(env).autoMails;

export async function newsletterOverview(env) {
    const [issues, settings, status] = await Promise.all([Newsletter.list(env.DB, { since: ago(ISSUE_WINDOW) }), Setting.all(env.DB), mailStatus(env)]);
    return { issues, auto: settings.newsletterAuto.enabled, ready: newsletterReady(env), remaining: status.remaining };
}

// Confirma la suscripción y trae el enlace para darse de baja. Uno por correo cada 15 minutos: así el formulario no sirve para llenarle el
// buzón a otra persona.
export async function sendWelcome(env, email) {
    if (!newsletterReady(env)) return false;
    try { await takeAttempt(env, { [`newsletter-mail:${email.toLowerCase()}`]: 1 }); } catch { return false; }
    const row = await Subscriber.findByEmail(env.DB, email);
    if (row?.status !== 'active') return false;
    return sendMail(env, { to: row.email, kind: 'boletin', ...welcomeMail(row, SITE) });
}

// Mensaje del equipo. Devuelve { id, people, repeated }.
export async function sendIssue(env, user, data, { confirmed = false } = {}) {
    if (!newsletterReady(env)) throw conflict('El boletín no se puede enviar desde este servidor: los correos automáticos están apagados.');
    const before = await Newsletter.findByKey(env.DB, data.key);
    if (before) return { id: before.id, repeated: true };
    const total = await Newsletter.countAudience(env.DB, data.topic);
    if (!total) throw conflict('No hay suscritos a quienes enviarlo.');
    if (!confirmed) throw needsConfirmation(`Le llegará por correo a ${people(total)}. Un correo enviado no se puede retirar. ¿Enviarlo?`, { people: total });
    const id = newId();
    const { topic, subject_es, subject_en, body_es, body_en } = data;
    const created = await Newsletter.create(env.DB, { id, form_key: data.key, kind: 'message', topic, subject_es, subject_en, body_es, body_en, created_by: user.id, created_at: new Date().toISOString() });
    return { id, people: total, repeated: !created };
}

// Al encenderlo cuentan los artículos de ahora en adelante, no los que salieron mientras estaba apagado.
export const setAutomatic = (env, user, enabled) => Setting.save(env.DB, 'newsletterAuto', { enabled, since: enabled ? new Date().toISOString() : null }, user.id);

async function announcePosts(env) {
    const { enabled, since } = (await Setting.all(env.DB)).newsletterAuto;
    if (!enabled) return;
    const oldest = ago(POST_WINDOW);
    for (const post of await Newsletter.newPosts(env.DB, { from: since && since > oldest ? since : oldest, to: ago(POST_WAIT) })) {
        const [es, en] = [post.title_es || post.title_en, post.title_en || post.title_es];
        await Newsletter.create(env.DB, { id: newId(), form_key: `post:${post.id}`, kind: 'post', post_id: post.id, subject_es: es, subject_en: en, body_es: post.excerpt_es || post.excerpt_en || '', body_en: post.excerpt_en || post.excerpt_es || '', created_at: new Date().toISOString() });
    }
}

export async function sendNewsletters(env, { limit = BATCH } = {}) {
    if (limit <= 0 || !newsletterReady(env)) return 0;
    await announcePosts(env);
    const rows = await Newsletter.pending(env.DB, { since: ago(ISSUE_WINDOW), limit });
    if (!rows.length) return 0;
    const { remaining } = await mailStatus(env);
    const room = remaining === null ? rows.length : Math.max(0, remaining - KEEP);
    let sent = 0;
    let fails = 0;
    for (const row of rows.slice(0, room)) {
        if (!(await Newsletter.claim(env.DB, row.id, row.subscriber_id, new Date().toISOString()))) continue;
        if (await sendMail(env, { to: row.email, kind: 'boletin', ...newsletterMail(row, SITE) })) { sent += 1; fails = 0; continue; }
        await Newsletter.markFailed(env.DB, row.id, row.subscriber_id);
        if ((fails += 1) >= MAX_FAILS) break;
    }
    return sent;
}
