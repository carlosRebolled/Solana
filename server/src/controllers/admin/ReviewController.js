// Opiniones de cursos terminados: las lee quien atiende los mensajes; publicarlas en la portada o retirarlas es de administración.
import { conflict, json, notFound, readJson, stale } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { CourseReview } from '../../models/CourseReview.js';
import { Feedback } from '../../models/Feedback.js';
import { reviewDecisionRequest, pageRequest } from '../../requests/site.js';
import { reviewListRequest } from '../../requests/lists.js';

export async function index(request, env) {
    const user = await authorize(env, request, 'feedback');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, ...data } = await CourseReview.page(env.DB, { ...reviewListRequest(url), ...page });
    // El identificador de la cuenta solo sirve para abrir su ficha: va con el permiso de personas.
    const reviews = rows.map(({ user_id, decided_by, ...row }) => ({ ...row, ...(abilities.users(user) ? { user_id } : {}) }));
    return json({ reviews, ...data, page: page.page, pageSize: page.pageSize });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'settings');
    const { status, updated_at } = reviewDecisionRequest(await readJson(request));
    const review = await CourseReview.byId(env.DB, id);
    if (!review) throw notFound('Opinión no encontrada.');
    if (status === 'published' && !review.publish_ok) throw conflict('Esta persona no dio permiso para publicar su opinión.');
    const at = new Date().toISOString();
    if (!(await CourseReview.decide(env.DB, id, { status, updatedAt: updated_at, userId: user.id, at }))) throw stale();
    // Publicarla es la respuesta: el mensaje con el que llegó al equipo queda resuelto.
    if (status === 'published') for (const message of await Feedback.openReviews(env.DB, review)) await env.DB.batch(Feedback.resolveStatements(env.DB, message, user.id));
    await audit(env, request, user, status === 'published' ? 'review.publish' : 'review.hide', id, { course: review.course_id });
    return json({ ok: true, status, decided_at: at });
}
