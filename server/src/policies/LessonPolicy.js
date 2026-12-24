// Quién puede ver cada clase. El navegador nunca decide: se revisa la sesión y la matrícula.
import { Lesson } from '../models/Lesson.js';
import { Enrollment } from '../models/Enrollment.js';
import { Setting, previewCount } from '../models/Setting.js';
import { isStaff } from './StaffPolicy.js';
import { saleOf } from '../lib/courseSale.js';

// Revisa la clase `position` (1, 2, 3…) del curso. `reason` explica el rechazo: not_found,
// not_published (también un Early Bird antes de su lanzamiento, aunque ya esté pagado), login o payment. `preview` indica que es una clase de muestra gratuita.
export async function lessonAccess(env, user, courseId, position) {
    const lesson = await Lesson.findByPosition(env.DB, courseId, position);
    if (!lesson) return { lesson: null, allowed: false, reason: 'not_found' };
    if (isStaff(user)) return { lesson, allowed: true };
    // Una clase en borrador no existe para quien estudia.
    if (lesson.status === 'draft') return { lesson: null, allowed: false, reason: 'not_found' };
    // Un curso archivado ya no se vende, pero quien lo compró conserva el acceso.
    if (lesson.course_status === 'archived' && user && await Enrollment.exists(env.DB, user.id, courseId)) return { lesson, allowed: true };
    const sale = saleOf({ status: lesson.course_status, price_cents: lesson.course_price_cents, early_price_cents: lesson.course_early_price_cents, launch_date: lesson.course_launch_date });
    if (sale.state !== 'available') return { lesson, allowed: false, reason: 'not_published' };
    const settings = await Setting.all(env.DB);
    if (lesson.is_preview || position <= previewCount(settings)) return { lesson, allowed: true, preview: true };
    if (!user) return { lesson, allowed: false, reason: 'login' };
    if (await Enrollment.exists(env.DB, user.id, courseId)) return { lesson, allowed: true };
    return { lesson, allowed: false, reason: 'payment' };
}
