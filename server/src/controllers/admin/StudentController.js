// Estudiantes de un curso, con su avance. Todo el equipo ve los totales; los nombres, solo quien puede ver Personas.
import { json, notFound } from '../../lib/http.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { Course } from '../../models/Course.js';
import { Enrollment } from '../../models/Enrollment.js';
import { studentListRequest } from '../../requests/lists.js';
import { pageRequest } from '../../requests/site.js';

export async function index(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const url = new URL(request.url);
    const course = await Course.find(env.DB, id);
    if (!course) throw notFound('Curso no encontrado.');
    const filters = { ...studentListRequest(url), course: id };
    const [totals, lessons] = await Promise.all([Enrollment.studentTotals(env.DB, id, filters.since), Enrollment.lessonReach(env.DB, id, filters.since)]);
    const body = { course: { id, title: course.title_es, title_en: course.title_en }, totals, lessons, days: filters.days };
    if (!abilities.users(user)) return json(body);
    const page = pageRequest(url);
    const { rows, total } = await Enrollment.students(env.DB, { ...filters, ...page });
    return json({ ...body, students: rows, total, page: page.page, pageSize: page.pageSize });
}
