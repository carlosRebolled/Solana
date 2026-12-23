// Becas por convenio: la persona escribe el código que le dio su colegio y elige un curso.
import { badRequest, conflict } from '../lib/http.js';
import { takeAttempt, undoAttempt } from '../lib/auth.js';
import { saleOf } from '../lib/courseSale.js';
import { Agreement } from '../models/Agreement.js';
import { Course } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { notice, withOpening } from './NotificationService.js';
import * as say from '../views/notifications.js';

// Mismo mensaje si el código no existe, está apagado o venció: no revela qué códigos hay.
const INVALID = 'Ese código de beca no existe o ya no está vigente. Revísalo con tu colegio.';

// Los cursos del convenio deben existir. Uno que ya tenía se acepta aunque se haya borrado, para no abrirlo a todos los
// cursos por error al editarlo.
export async function checkCourses(env, courses, before = null) {
    const known = new Set([...(await Course.ids(env.DB)), ...JSON.parse(before?.courses || '[]')]);
    if (JSON.parse(courses).some((id) => !known.has(id))) throw badRequest('Uno de los cursos elegidos ya no existe. Vuelve a cargar la página.', { field: 'courses' });
}

export const isOpen = (agreement, now = new Date()) => Boolean(agreement?.active) && (!agreement.expires_at || agreement.expires_at >= now.toISOString());

export async function redeemScholarship(env, user, { code, course: courseId }) {
    // Los intentos fallidos cuentan como los del inicio de sesión: así no se pueden probar códigos al azar.
    const limits = { [`beca:${user.id}`]: null };
    await takeAttempt(env, limits);
    const agreement = await Agreement.findByCode(env.DB, code);
    if (!isOpen(agreement)) throw badRequest(INVALID, { field: 'code' });
    await undoAttempt(env, limits);
    const allowed = JSON.parse(agreement.courses || '[]');
    const course = await Course.find(env.DB, courseId);
    if (!course || !['available', 'presale'].includes(saleOf(course).state) || (allowed.length && !allowed.includes(course.id))) {
        throw badRequest('Esta beca no incluye este curso. Pregunta en tu colegio qué cursos cubre.', { field: 'course' });
    }
    if (await Enrollment.exists(env.DB, user.id, course.id)) throw conflict('Ya tienes acceso a este curso.');
    const now = new Date().toISOString();
    const [saved] = await env.DB.batch([
        ...Agreement.redeemStatements(env.DB, { agreementId: agreement.id, userId: user.id, courseId: course.id, now }),
        ...notice(env, { key: `scholarship:${agreement.id}:${user.id}`, user: user.id, course: course.id, at: now, ...say.scholarship(withOpening(course), agreement.institution) }, ['redeemed', agreement.id, user.id, course.id, now])
    ]);
    if (!saved.meta.changes) {
        const mine = (await Agreement.forUser(env.DB, user.id)).some((row) => row.agreement_id === agreement.id);
        throw conflict(mine ? 'Ya usaste una beca de este convenio.' : 'Las becas de este convenio ya se usaron todas. Pregunta en tu colegio.');
    }
    return { course: course.id, institution: agreement.institution };
}
