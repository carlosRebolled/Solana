// Cursos y sus clases desde el panel.
import { json, readJson, isConfirmed, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { version } from '../../lib/validate.js';
import { authorize, abilities } from '../../policies/StaffPolicy.js';
import { CourseSurvey } from '../../models/CourseSurvey.js';
import { summarize } from '../../../../site/js/completion-rules.js';
import { Course } from '../../models/Course.js';
import { Lesson } from '../../models/Lesson.js';
import * as catalog from '../../services/CourseService.js';
import { courseDetail } from '../../services/AdminService.js';
import { coursePreview } from '../../services/CatalogService.js';
import { courseRequest, lessonRequest, lessonOrderRequest, identifier } from '../../requests/catalog.js';

export async function index(request, env) {
    await authorize(env, request, 'catalog');
    return json({ courses: (await Course.allWithCounts(env.DB)).map(Course.serialize) });
}

export async function show(request, env, { id }) {
    await authorize(env, request, 'catalog');
    return json(await courseDetail(env, id));
}

export async function preview(request, env, { id }) {
    await authorize(env, request, 'catalog');
    const found = await coursePreview(env, id);
    if (!found) throw notFound('Curso no encontrado.');
    return json(found);
}

export async function store(request, env) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const id = identifier(body);
    const data = await courseRequest(env.DB, body);
    // El colaborador crea el curso sin precio (no se vende) hasta que el administrador lo ponga.
    if (!abilities.pricing(user)) Object.assign(data, { price_cents: null, early_price_cents: null });
    if (!abilities.pricing(user)) catalog.ensurePriced(data);
    await catalog.createCourse(env, id, data);
    await audit(env, request, user, 'course.create', id, { title: data.title_es, status: data.status });
    return json({ id }, { status: 201 });
}

export async function duplicate(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const copy = await catalog.duplicateCourse(env, id, { user, pricing: abilities.pricing(user) });
    await audit(env, request, user, 'course.duplicate', copy.id, { title: copy.title, from: id });
    return json({ id: copy.id }, { status: 201 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const data = await courseRequest(env.DB, body);
    // El colaborador no cambia los precios (regular ni Early Bird): se conservan los que tenía.
    if (!abilities.pricing(user)) {
        const before = await Course.find(env.DB, id);
        data.price_cents = before?.price_cents ?? null;
        data.early_price_cents = data.presale ? before?.early_price_cents ?? null : null;
        if (before) catalog.ensurePriced(data, before);
    }
    const { changed, updated_at } = await catalog.updateCourse(env, id, data, { version: version(body.updated_at), confirmed: isConfirmed(request) });
    await audit(env, request, user, 'course.update', id, changed);
    return json({ ok: true, updated_at });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    await catalog.deleteCourse(env, id, { user, confirmed: isConfirmed(request) });
    await audit(env, request, user, 'course.delete', id);
    return json({ ok: true });
}

// Encuestas al terminar un curso: promedios por curso y comentarios, sin nombres.
export async function surveys(request, env) {
    await authorize(env, request, 'catalog');
    const rows = await CourseSurvey.all(env.DB);
    return json({ courses: summarize(rows), comments: rows.filter((row) => row.comment).slice(0, 200) });
}

// ---------- Clases ----------

export async function storeLesson(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const data = lessonRequest(await readJson(request));
    if (!abilities.pricing(user)) data.is_preview = 0;
    const lesson = await catalog.createLesson(env, id, data);
    await audit(env, request, user, 'lesson.create', id, { lesson: lesson.id, title: data.title_es });
    return json(lesson, { status: 201 });
}

export async function duplicateLesson(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const copy = await catalog.duplicateLesson(env, id, { pricing: abilities.pricing(user) });
    await audit(env, request, user, 'lesson.duplicate', copy.course, { lesson: copy.id, title: copy.title, from: id });
    return json({ id: copy.id }, { status: 201 });
}

export async function updateLesson(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const data = lessonRequest(body);
    // El colaborador no puede volver gratis una clase: se conserva lo que tenía.
    if (!abilities.pricing(user)) data.is_preview = (await Lesson.find(env.DB, id))?.is_preview ?? 0;
    const saved = await catalog.updateLesson(env, id, data, { version: version(body.updated_at), confirmed: isConfirmed(request) });
    await audit(env, request, user, 'lesson.update', id, { title: data.title_es });
    return json({ ok: true, ...saved });
}

export async function destroyLesson(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const lesson = await catalog.deleteLesson(env, id, { confirmed: isConfirmed(request) });
    await audit(env, request, user, 'lesson.delete', lesson.course_id, { lesson: id, title: lesson.title_es });
    return json({ ok: true });
}

export async function reorderLessons(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    if (!(await Course.exists(env.DB, id))) throw notFound('Curso no encontrado.');
    const body = await readJson(request);
    const order = lessonOrderRequest(body, await Lesson.idsForCourse(env.DB, id));
    await catalog.reorderLessons(env, id, order);
    await audit(env, request, user, 'lesson.reorder', id);
    return json({ ok: true });
}
