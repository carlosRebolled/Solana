// Quién ve y entrega cada tarea de un curso, y quién descarga los archivos de una entrega. Lo que no le toca a una persona cuenta
// como inexistente: así nadie averigua qué tareas o qué archivos hay.
import { conflict, forbidden, notFound } from '../lib/http.js';
import { lessonsOpen } from '../lib/courseSale.js';
import { Enrollment } from '../models/Enrollment.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { PROBLEMS } from '../../../site/js/coursework-rules.js';
import { abilities } from './StaffPolicy.js';

const missing = () => notFound('Tarea no encontrada.');
const courseOf = (row) => ({ status: row.course_status, price_cents: row.price_cents, early_price_cents: row.early_price_cents, launch_date: row.launch_date });
// El curso está abierto: sus clases se pueden ver, así que sus tareas también.
export const isOpen = (assignment) => lessonsOpen(courseOf(assignment));
// El día en que abrieron sus clases, si abrió por fecha: los «N días para entregar» no corren antes.
export const opensOn = (assignment) => (assignment.course_status === 'coming_soon' ? assignment.launch_date : null);

// Datos para site/js/coursework-rules.js → progressOf. `rows`: lo que la persona tiene en esa tarea.
export async function studentAccess(env, user, assignment, rows) {
    if (!assignment) throw missing();
    const granted = await Enrollment.grantedAt(env.DB, user.id, assignment.course_id);
    if (granted && isOpen(assignment) && (assignment.status === 'published' || (assignment.status === 'archived' && rows.some((row) => row.status !== 'draft')))) return { granted, opens: opensOn(assignment), preview: false };
    // El equipo la mira como la ve quien estudia, también en borrador, pero no entrega.
    if (abilities.coursework(user)) return { granted: null, opens: null, preview: true };
    throw missing();
}

export function ensureCanWork(access, progress) {
    if (access.preview) throw forbidden('Eres parte del equipo: puedes ver la tarea, pero no entregarla.');
    if (!progress.can) throw conflict(PROBLEMS[progress.reason][0], { reason: progress.reason });
}

// Un archivo lo descarga quien lo subió y, cuando ya lo entregó, el equipo. Un borrador es privado.
export async function findOwnFile(env, user, id) {
    const file = await SubmissionFile.find(env.DB, id);
    if (file && (file.user_id === user.id || (abilities.coursework(user) && file.status !== 'draft'))) return file;
    throw notFound('Archivo no encontrado.');
}
