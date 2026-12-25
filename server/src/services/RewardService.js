// Créditos de Solara. Se ganan con tareas del campus, invitando amigos y comprando, y se usan como
// descuento al pagar, con un tope. No se pueden pasar a otra persona. Las cantidades se cambian en el
// panel → Ajustes → Créditos (ajuste `rewards`). Todo se calcula aquí, nunca en el navegador.
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';
import { badRequest, forbidden, notFound } from '../lib/http.js';
import { takeAttempt } from '../lib/auth.js';
import { newId, randomBytes } from '../lib/crypto.js';
import { progressEntries } from '../lib/progress.js';
import { Credit } from '../models/Credit.js';
import { Setting, SETTING_DEFAULTS } from '../models/Setting.js';
import { Enrollment } from '../models/Enrollment.js';
import { Lesson } from '../models/Lesson.js';
import { Course } from '../models/Course.js';
import { lessonsOpen } from '../lib/courseSale.js';
import { User } from '../models/User.js';
import { Feedback } from '../models/Feedback.js';
import { CourseReview } from '../models/CourseReview.js';
import { signName } from '../../../site/js/home-content.js';

export const rulesOf = (settings) => ({ ...SETTING_DEFAULTS.rewards, ...(settings?.rewards ?? {}) });
export const rewardRules = async (env) => rulesOf(await Setting.all(env.DB));

// Cuántos créditos se pueden usar en un monto (en centavos): lo que tenga la persona, sin pasar del tope.
export function creditsAllowed(rules, balance, amountCents) {
    if (!rules.enabled || balance <= 0 || amountCents <= 0 || rules.creditCents <= 0) return 0;
    const cap = Math.floor((amountCents * Math.min(100, Math.max(0, rules.maxPercent))) / 100 / rules.creditCents);
    return Math.max(0, Math.min(balance, cap));
}

// Créditos que devuelve una compra pagada (porcentaje de lo pagado).
export const purchaseCredits = (rules, totalCents) => (rules.enabled && totalCents > 0 && rules.creditCents > 0
    ? Math.floor((totalCents * Math.max(0, rules.purchasePercent)) / 100 / rules.creditCents)
    : 0);

// ---------- Tareas del campus ----------

// Perfil completo: nombre, cómo se describe, país, «Sobre ti» y al menos un interés.
export function profileComplete(value) {
    let profile = null;
    try { profile = JSON.parse(value); } catch { return false; }
    const filled = (field) => typeof profile?.[field] === 'string' && profile[field].trim().length > 0;
    return ['name', 'role', 'country', 'bio'].every(filled) && Array.isArray(profile.interests) && profile.interests.length > 0;
}

const DAY = 864e5;
const isDay = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key);

// Cada 7 días seguidos de estudio dan un premio. La referencia es el día 7, 14, 21… de cada racha, así
// el mismo tramo nunca se premia dos veces. No se cuentan días futuros (con un día de margen por la zona horaria)
// ni anteriores a `since`.
export function streakRewards(value, now = new Date(), since = '') {
    let activity = {};
    try { activity = JSON.parse(value) ?? {}; } catch { return []; }
    if (typeof activity !== 'object' || Array.isArray(activity)) return [];
    const limit = new Date(now.getTime() + DAY).toISOString().slice(0, 10);
    const days = Object.keys(activity)
        .filter((key) => isDay(key) && key <= limit && key >= since && (Number(activity[key]?.lessons) > 0 || Number(activity[key]?.seconds) >= 30))
        .sort();
    const rewards = [];
    let run = 0;
    let previous = null;
    for (const key of days) {
        const date = Date.parse(`${key}T12:00:00Z`);
        run = previous !== null && Math.round((date - previous) / DAY) === 1 ? run + 1 : 1;
        if (run % 7 === 0) rewards.push(key);
        previous = date;
    }
    return rewards;
}

// Los días de estudio los anota el navegador, así que una lista inventada no puede valer más que estudiar: cuentan solo
// los días desde que existe la cuenta (con un día de margen por la zona horaria) y entre un premio y el siguiente pasan
// al menos 7 días. Lo que se guardó tarde también se premia, si es de las últimas cuatro semanas.
async function newStreaks(env, user, value, now = new Date()) {
    const day = (time) => new Date(time).toISOString().slice(0, 10);
    const last = (await Credit.references(env.DB, user.id, 'streak')).sort().at(-1);
    return streakRewards(value, now, day(Date.parse(user.created_at) - DAY))
        .filter((key) => key > day(now.getTime() - 28 * DAY) && (!last || Date.parse(key) - Date.parse(last) >= 7 * DAY));
}

// Revisa el estado que guardó el campus y premia lo nuevo. Devuelve cuántos créditos se ganaron.
export async function awardForState(env, user, key, value) {
    const rules = await rewardRules(env);
    if (!rules.enabled || value === null) return 0;
    const entries = [];
    const add = (reason, reference, amount) => { if (amount > 0) entries.push({ userId: user.id, reason, reference, amount }); };

    if (key === 'solara-demo-profile' && profileComplete(value)) add('profile', '', rules.profile);
    if (key === 'solara-demo-activity') for (const day of await newStreaks(env, user, value)) add('streak', day, rules.streak);
    if (key === 'solara-demo-progress') {
        // Solo clases que existen, de cursos con acceso y ya abiertos; el curso completo cuando están todas.
        const owned = await Course.findForSale(env.DB, [...(await Enrollment.courseIds(env.DB, user.id))]);
        const positions = await Lesson.positionsFor(env.DB, owned.filter((course) => lessonsOpen(course)).map((course) => course.id));
        const done = new Set(progressEntries(value).map(([course, position]) => `${course}:${position}`));
        for (const [course, list] of positions) {
            const finished = list.filter((position) => done.has(`${course}:${position}`));
            for (const position of finished) add('lesson', `${course}:${position}`, rules.lesson);
            if (list.length && finished.length === list.length) add('course', course, rules.course);
        }
    }
    return grant(env, entries);
}

// Guarda los premios nuevos en un lote y suma solo los que de verdad se agregaron.
async function grant(env, entries) {
    if (!entries.length) return 0;
    const results = await env.DB.batch(entries.map((entry) => Credit.addStatement(env.DB, entry)));
    return results.reduce((sum, result, index) => sum + (result.meta.changes > 0 ? entries[index].amount : 0), 0);
}

// Opinión de un curso terminado: queda en «Mensajes» del panel y da créditos una vez por curso. Con el permiso de la persona
// (`publish`) y su firma, administración puede publicarla en la portada. Se puede enviar otra vez para cambiarla o para quitar el
// permiso: eso se atiende siempre, aunque ya no tenga el curso o se hayan sumado clases.
export async function reviewCourse(env, user, { course, rating, text, publish = false, signature = 'none', language = user.language }) {
    const before = await CourseReview.find(env.DB, user.id, course);
    const same = before?.rating === rating && before.body === text;
    if (!same) {
        await ensureFinished(env, user, course);
        // Cada versión nueva le llega al equipo como un mensaje más.
        await takeAttempt(env, { [`review:${user.id}`]: 10 });
    }
    const signed = publish ? signature : 'none';
    const name = { first: user.first_name, last: user.last_name, full: user.full_name, profession: user.profession };
    await env.DB.batch([
        CourseReview.saveStatement(env.DB, { id: newId(), user_id: user.id, course_id: course, rating, body: text, language, publish, signature: signed, signed_as: signName(name, signed), at: new Date().toISOString() }),
        // Si solo cambió el permiso o la firma, el equipo ya tiene ese mensaje.
        ...(same ? [] : [Feedback.createStatement(env.DB, {
            id: newId(), kind: 'comentario', topic: 'opinion', reference: course,
            message: `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} ${text}`,
            name: user.full_name, email: user.email, page: 'campus', language, user_id: user.id
        })])
    ]);
    const rules = await rewardRules(env);
    return { earned: rules.enabled ? await grant(env, [{ userId: user.id, reason: 'review', reference: course, amount: rules.review }]) : 0 };
}

async function ensureFinished(env, user, course) {
    if (!(await Enrollment.exists(env.DB, user.id, course))) throw forbidden('Solo puedes opinar sobre tus cursos.');
    if (!lessonsOpen(await Course.find(env.DB, course))) throw badRequest('Podrás opinar cuando el curso abra y termines sus clases.', { field: 'course' });
    const [positions, progress] = await Promise.all([Lesson.positionsFor(env.DB, [course]), Lesson.completedFor(env.DB, user.id, course)]);
    const total = positions.get(course)?.length ?? 0;
    if (!total || progress < total) throw badRequest('Termina todas las clases del curso para dejar tu opinión.', { field: 'course' });
}

// ---------- Referidos ----------

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I, que se confunden
export const normalizeReferral = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

// Código de invitación de la persona (se crea la primera vez que lo pide).
export async function referralCode(env, user) {
    if (user.referral_code) return user.referral_code;
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = [...randomBytes(8)].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
        try {
            await Credit.setCode(env.DB, user.id, code);
        } catch { continue; /* código repetido: se prueba otro */ }
        const row = await User.find(env.DB, user.id);
        if (row?.referral_code) return row.referral_code;
    }
    return null;
}

// Al crear la cuenta con un enlace de invitación. Un código que no existe se ignora sin error.
// Nadie se invita a sí mismo con otra cuenta: el mismo teléfono, o el mismo correo escrito de otra forma (Gmail no distingue los
// puntos, y lo que va después de «+» llega al mismo buzón).
function mailbox(email) {
    const [name, domain] = String(email ?? '').toLowerCase().split('@');
    const plain = name.split('+')[0];
    return ['gmail.com', 'googlemail.com'].includes(domain) ? `${plain.replaceAll('.', '')}@gmail.com` : `${plain}@${domain}`;
}
const digits = (phone) => String(phone ?? '').replace(/\D/g, '');
export const samePerson = (a, b) => mailbox(a?.email) === mailbox(b?.email) || (digits(a?.phone).length >= 7 && digits(a?.phone) === digits(b?.phone));

export async function linkReferrer(env, userId, code) {
    const clean = normalizeReferral(code);
    if (!clean) return;
    const [referrer, person] = await Promise.all([Credit.findByCode(env.DB, clean), User.find(env.DB, userId)]);
    if (referrer && referrer.status === 'active' && referrer.id !== userId && !samePerson(referrer, person)) await Credit.setReferrer(env.DB, userId, referrer.id);
}

// ---------- Pedidos ----------

// Al pagar un pedido: se descuentan los créditos usados, se devuelve el porcentaje de la compra y, si
// la persona llegó invitada, las dos reciben su premio con su primera compra pagada. Van en el mismo lote
// que marca el pedido como pagado y solo valen si quedó pagado.
export async function paidOrderStatements(env, order) {
    const db = env.DB;
    const statements = [];
    const add = (movement) => statements.push(Credit.addStatement(db, { ...movement, orderId: order.id, orderStatus: 'paid' }));
    if (order.credits_used > 0) add({ userId: order.user_id, amount: -order.credits_used, reason: 'spend', reference: order.id });
    const rules = await rewardRules(env);
    if (!rules.enabled || order.total_cents <= 0) return statements;
    const cashback = purchaseCredits(rules, order.total_cents);
    if (cashback > 0) add({ userId: order.user_id, amount: cashback, reason: 'purchase', reference: order.id });
    const buyer = await User.find(db, order.user_id);
    if (buyer?.referred_by) {
        if (rules.referrer > 0) {
            add({ userId: buyer.referred_by, amount: rules.referrer, reason: 'referrer', reference: buyer.id });
            // Solo si ese pedido es el que dio el premio. No dice quién compró.
            statements.push(...notice(env, { key: `referral:${buyer.id}`, user: buyer.referred_by, ...say.referral(rules.referrer) }, ['credited', buyer.referred_by, 'referrer', buyer.id, order.id]));
        }
        if (rules.referred > 0) add({ userId: buyer.id, amount: rules.referred, reason: 'referred', reference: 'first' });
    }
    return statements;
}

// Al reembolsar: vuelven los créditos usados y se quitan los que se ganaron con ese pedido.
export async function refundStatements(env, order) {
    const db = env.DB;
    const statements = [];
    if (order.credits_used > 0) statements.push(Credit.addStatement(db, { userId: order.user_id, amount: order.credits_used, reason: 'return', reference: order.id, orderId: order.id }));
    for (const row of await Credit.earnedWithOrder(db, order.id)) {
        statements.push(Credit.addStatement(db, { userId: row.user_id, amount: -row.amount, reason: 'reversal', reference: row.id, orderId: order.id }));
    }
    return statements;
}

// ---------- Resúmenes ----------

const entry = (row) => ({ id: row.id, amount: row.amount, reason: row.reason, reference: row.reference, order: row.order_id, note: row.note, date: row.created_at });

// Lo que ve la persona en su campus.
export async function summaryFor(env, user) {
    const [rules, balance, history, earned, stats, code, reviewed, held, reviews] = await Promise.all([
        rewardRules(env), Credit.balance(env.DB, user.id), Credit.history(env.DB, user.id, 30),
        Credit.earnedByReason(env.DB, user.id), Credit.referralStats(env.DB, user.id), referralCode(env, user),
        Credit.references(env.DB, user.id, 'review'), Credit.held(env.DB, user.id), CourseReview.forUser(env.DB, user.id)
    ]);
    // `held`: apartados en pagos sin terminar. Al volver a pagar con créditos se liberan todos, así que la página los cuenta.
    return { rules, balance: Math.max(0, balance), held, code, invited: stats.invited, rewarded: stats.rewarded, earned, reviewed: [...new Set([...reviewed, ...reviews.map((review) => review.course)])], reviews, history: history.map(entry) };
}

// Lo que ve el panel en la ficha de una persona.
export async function adminSummary(env, userId) {
    const user = await User.find(env.DB, userId);
    if (!user) throw notFound('Persona no encontrada.');
    const [balance, history, stats, referrer] = await Promise.all([
        Credit.balance(env.DB, userId), Credit.history(env.DB, userId, 50), Credit.referralStats(env.DB, userId),
        user.referred_by ? User.find(env.DB, user.referred_by) : null
    ]);
    return {
        balance, code: user.referral_code, invited: stats.invited, rewarded: stats.rewarded,
        referredBy: referrer ? { id: referrer.id, name: referrer.full_name, email: referrer.email } : null,
        history: history.map(entry)
    };
}

// Ajuste a mano desde el panel (por ejemplo, para compensar un error). Queda con su nota y quién lo hizo.
export async function adjustCredits(env, admin, userId, { amount, note }) {
    if (!(await User.exists(env.DB, userId))) throw notFound('Persona no encontrada.');
    const reference = newId();
    await env.DB.batch([
        Credit.addStatement(env.DB, { userId, amount, reason: 'admin', reference, note, createdBy: admin.id }),
        ...notice(env, { key: `credits:${reference}`, user: userId, ...say.credits(amount, note) })
    ]);
    return { balance: await Credit.balance(env.DB, userId) };
}
