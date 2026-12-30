// Tareas de los cursos: qué ve y entrega cada estudiante, cómo se guardan sus archivos y cómo califica el equipo. La nota, la fecha
// y el estado salen de site/js/coursework-rules.js, igual que en la demostración.
import { HttpError, badRequest, conflict, forbidden, needsConfirmation, notFound, stale } from '../lib/http.js';
import { takeAttempt, undoAttempt } from '../lib/auth.js';
import { newId, randomBytes } from '../lib/crypto.js';
import { alreadySaved } from '../lib/validate.js';
import { schoolToday } from '../lib/courseSale.js';
import { abilities } from '../policies/StaffPolicy.js';
import { ensureCanWork, isOpen, opensOn, studentAccess } from '../policies/CourseWorkPolicy.js';
import { Assignment } from '../models/Assignment.js';
import { Course } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { Lesson } from '../models/Lesson.js';
import { Notification } from '../models/Notification.js';
import { Submission } from '../models/Submission.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { assignmentRequest, gradeRequest } from '../requests/coursework.js';
import { LIMITS, PROBLEMS, byDue, cleanAnswers, cleanMarks, cleanText, deliveryProblem, detailView, draftView, fileProblem, fileView, gradeAnswers, gradeRubric, hasQuestions, isPast, maxPoints, progressOf, summaryView } from '../../../site/js/coursework-rules.js';
import { User } from '../models/User.js';
import { notice } from './NotificationService.js';
import { issuePathRecords } from './CompletionService.js';
import { issueCertificates } from './CertificateService.js';
import * as say from '../views/notifications.js';

const HOUR = 36e5;
const at = () => new Date().toISOString();

// ---------- Estudiantes ----------

export async function studentList(env, user) {
    const [own, rows] = await Promise.all([Assignment.forStudent(env.DB, user.id), Submission.progressOf(env.DB, user.id)]);
    const byAssignment = Map.groupBy(rows, (row) => row.assignment_id);
    const view = (assignment, dates) => summaryView(assignment, progressOf(assignment, byAssignment.get(assignment.id) ?? [], dates), { lesson: assignment.lesson });
    const assignments = own.filter(isOpen).map((assignment) => view(assignment, { granted: assignment.granted_at, opens: opensOn(assignment) })).sort(byDue);
    // Quien trabaja en la escuela ve también las de los demás cursos, sin que cuenten como pendientes suyas.
    const staff = abilities.coursework(user);
    const known = new Set(assignments.map((item) => item.id));
    const others = staff ? (await Assignment.published(env.DB)).filter((assignment) => isOpen(assignment) && !known.has(assignment.id)).map((assignment) => ({ ...view(assignment, {}), pending: false, canWork: false })) : [];
    return { assignments: [...assignments, ...others], pending: assignments.filter((item) => item.pending).length, staff };
}

// La tarea, lo que la persona tiene en ella y cómo va. Con `work`, además exige que pueda entregar ahora.
async function open(env, user, id, { work = false } = {}) {
    const [assignment, rows] = await Promise.all([Assignment.find(env.DB, id), Submission.forPerson(env.DB, user.id, id)]);
    const access = await studentAccess(env, user, assignment, rows);
    const progress = progressOf(assignment, rows, access);
    if (work) ensureCanWork(access, progress);
    return { assignment, rows, access, progress };
}

export async function studentDetail(env, user, id) {
    const { assignment, rows, access, progress } = await open(env, user, id);
    const files = await SubmissionFile.forSubmissions(env.DB, rows.map((row) => row.id));
    return detailView(assignment, progress, { lesson: assignment.lesson, filesOf: (row) => files.get(row) ?? [], preview: access.preview });
}

// El borrador de la persona, que se crea si no lo tenía. `id` solo si lo creó esta petición.
async function startDraft(env, user, { assignment, progress }) {
    if (progress.draft) return { draft: progress.draft, created: false };
    const id = newId();
    await env.DB.batch(Submission.startStatements(env.DB, { id, assignment, userId: user.id, at: at() }));
    const rows = await Submission.forPerson(env.DB, user.id, assignment.id);
    const draft = rows.find((row) => row.status === 'draft');
    // Entre leer y guardar, el equipo la calificó o se usó el último intento en otra pestaña.
    if (!draft) throw conflict(PROBLEMS[assignment.kind === 'quiz' ? 'attempts' : 'reviewed'][0], { reason: assignment.kind === 'quiz' ? 'attempts' : 'reviewed' });
    return { draft, created: draft.id === id };
}

// Lo que se devuelve después de cambiar un borrador: cómo quedó, con sus archivos.
async function draftAnswer(env, user, id) {
    const { assignment, progress } = await open(env, user, id);
    const files = progress.draft ? (await SubmissionFile.forSubmissions(env.DB, [progress.draft.id])).get(progress.draft.id) : [];
    return { assignment: summaryView(assignment, progress, { lesson: assignment.lesson }), draft: draftView(progress.draft, files) };
}
// En qué intento o versión está trabajando la persona.
const workingOn = (progress) => progress.draft?.attempt ?? (progress.last?.attempt ?? 0) + 1;
const alreadyDelivered = () => conflict('Esta tarea ya se entregó desde otra pestaña u otro dispositivo. Vuelve a abrirla para ver cómo quedó.', { reason: 'delivered' });

export async function saveDraft(env, user, id, { answers, text, attempt }) {
    const work = await open(env, user, id, { work: true });
    // Una pestaña que se quedó atrás no empieza otro borrador con lo que ya se entregó.
    if (attempt && attempt !== workingOn(work.progress)) throw alreadyDelivered();
    const { draft } = await startDraft(env, user, work);
    const saved = await Submission.saveDraft(env.DB, draft.id, {
        answers: answers === null ? draft.answers : cleanAnswers(work.assignment.questions, answers), body: text === null || !work.assignment.allow_text ? draft.body : cleanText(text), at: at()
    });
    if (!saved) throw alreadyDelivered();
    return draftAnswer(env, user, id);
}

// Hacen falta dos cosas en dos lugares (el archivo en R2 y su fila en la base). La clave se anota antes de subir como «por
// borrar»: si algo se corta, la tarea diaria la encuentra; si todo sale bien, deja de estarlo en el mismo lote que crea la fila.
export async function addFile(env, user, id, file) {
    const work = await open(env, user, id, { work: true });
    if (!work.assignment.allow_files) throw badRequest(PROBLEMS.file_type[0], { field: 'file', reason: 'file_type' });
    const { draft } = await startDraft(env, user, work);
    const known = (await SubmissionFile.forSubmissions(env.DB, [draft.id])).get(draft.id);
    const problem = fileProblem(file, work.assignment, known.length);
    if (problem) throw badRequest(PROBLEMS[problem][0], { field: 'file', reason: problem });
    const row = { id: newId(), submission_id: draft.id, key: `submissions/${id}/${newId()}.${file.ext}`, name: file.name, content_type: file.type, size: file.size, at: at() };
    await SubmissionFile.hold(env.DB, row.key, new Date(Date.now() + HOUR).toISOString());
    try {
        await env.FILES.put(row.key, file.bytes, { httpMetadata: { contentType: file.type } });
        const [saved] = await env.DB.batch([SubmissionFile.createStatement(env.DB, row, LIMITS.files), SubmissionFile.keepStatement(env.DB, row.key)]);
        if (!saved.meta.changes) throw conflict(PROBLEMS.file_count[0], { field: 'file', reason: 'file_count' });
    } catch (error) {
        await SubmissionFile.release(env.DB, row.key).catch(() => { /* la tarea diaria la borra al vencer */ });
        await sweepFiles(env);
        throw error;
    }
    return { ...(await draftAnswer(env, user, id)), file: fileView({ ...row, created_at: row.at }) };
}

export async function removeFile(env, user, id, fileId) {
    const file = await SubmissionFile.find(env.DB, fileId);
    if (!file || file.user_id !== user.id || file.assignment_id !== id) throw notFound('Archivo no encontrado.');
    const work = await open(env, user, id, { work: true });
    const { draft } = await startDraft(env, user, work);
    if (!(await SubmissionFile.deleteFromDraft(env.DB, draft.id, file.key))) throw notFound('Archivo no encontrado.');
    await sweepFiles(env);
    return draftAnswer(env, user, id);
}

// Sin letras ni números que se confundan al dictarlo.
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const receipt = () => `SW-${schoolToday().replaceAll('-', '')}-${[...randomBytes(6)].map((byte) => LETTERS[byte % LETTERS.length]).join('')}`;

export async function submitWork(env, user, id, data) {
    const work = await open(env, user, id);
    const answer = async (submission, repeated) => ({ ...(await studentDetail(env, user, id)), submission, repeated });
    const same = (rows) => rows.find((row) => row.client_id === data.clientId);
    if (same(work.rows)) return answer(same(work.rows).id, true);
    ensureCanWork(work.access, work.progress);
    const { assignment, progress } = work;
    if (data.attempt && data.attempt !== workingOn(progress)) throw alreadyDelivered();
    const changed = () => new HttpError(409, 'questions_changed', 'El equipo cambió las preguntas mientras respondías. Revisa tus respuestas y entrega otra vez.');
    if (hasQuestions(assignment.kind) && data.questionsVersion && data.questionsVersion !== assignment.questions_version) throw changed();

    const limit = { [`work:${user.id}`]: 30 };
    await takeAttempt(env, limit);
    const { draft, created } = await startDraft(env, user, work);
    // Si no se entrega, no queda un borrador que la persona no empezó.
    const undo = async () => { if (created) { await Submission.discardStatement(env.DB, draft.id).run(); await sweepFiles(env); } };
    const answers = data.answers === null ? draft.answers : cleanAnswers(assignment.questions, data.answers);
    const body = data.text === null || !assignment.allow_text ? draft.body : cleanText(data.text);
    const files = (await SubmissionFile.forSubmissions(env.DB, [draft.id])).get(draft.id).length;
    const problem = deliveryProblem(assignment, { answers, body, files });
    if (problem) { await undo(); await undoAttempt(env, limit); throw badRequest(PROBLEMS[problem.code][0], { reason: problem.code, questions: problem.questions }); }

    const result = assignment.kind === 'quiz' ? gradeAnswers(assignment.questions, answers) : null;
    // Corregir algo devuelto no lo vuelve tardío: cuenta cuándo se entregó la primera vez.
    const late = progress.last?.status === 'returned' ? progress.last.late : Number(isPast(progress.due_on));
    const row = {
        id: draft.id, assignment_id: id, user_id: user.id, kind: assignment.kind, status: result && !result.pending.length ? 'graded' : 'submitted', answers, body, questions: assignment.questions, questions_version: assignment.questions_version,
        points: result && !result.pending.length ? result.points : null, max_points: maxPoints(assignment), grade: result?.grade ?? null, number: receipt(), client_id: data.clientId, late, at: at(), needs_file: !hasQuestions(assignment.kind) && !(assignment.allow_text && body.trim())
    };
    let saved = false;
    try {
        const [delivered] = await env.DB.batch([Submission.deliverStatement(env.DB, row), ...(assignment.kind === 'quiz' ? [] : [Submission.replaceStatement(env.DB, row)])]);
        saved = delivered.meta.changes > 0;
    } catch (error) {
        // El mismo envío llegó dos veces y el otro ganó: el navegador puso el mismo `client_id`.
        if (!/UNIQUE/i.test(String(error?.message))) throw error;
    }
    if (saved) {
        // Aprobar el último examen puede dar el certificado.
        if (row.status === 'graded') await issueCertificates(env, user);
        await sweepFiles(env);
        return answer(row.id, false);
    }

    await undo();
    const now = await open(env, user, id);
    if (same(now.rows)) { await undoAttempt(env, limit); return answer(same(now.rows).id, true); }
    ensureCanWork(now.access, now.progress);
    throw now.assignment.questions_version === assignment.questions_version ? alreadyDelivered() : changed();
}

// ---------- Archivos por borrar ----------

// Borra de R2 lo que ya no usa ninguna entrega. Se llama después de cada borrado y en la tarea diaria. Si R2 falla, las claves
// siguen anotadas y se intenta al día siguiente: nunca tumba la acción que lo pidió.
export async function sweepFiles(env) {
    try {
        for (let turn = 0; turn < 10; turn += 1) {
            const keys = await SubmissionFile.trash(env.DB, at(), 500);
            if (!keys.length) return;
            await env.FILES.delete(keys);
            await SubmissionFile.forget(env.DB, keys);
        }
    } catch (error) {
        console.error('Archivos de entregas por borrar', error);
    }
}

// ---------- Equipo: tareas ----------

const noAssignment = () => notFound('Tarea no encontrada.');
const lessonIds = (env, course) => Lesson.idsForCourse(env.DB, course);
// Lo que ve el panel de cada tarea, sin los datos del curso que solo sirven para saber si está abierto.
const teamView = ({ course_status, launch_date, price_cents, early_price_cents, created_by, ...row }) => ({ ...row, accept_late: Boolean(row.accept_late), allow_text: Boolean(row.allow_text), allow_files: Boolean(row.allow_files), points: maxPoints(row) });

export async function courseAssignments(env, course) {
    if (!(await Course.exists(env.DB, course))) throw notFound('Curso no encontrado.');
    const [rows, students] = await Promise.all([Assignment.forCourse(env.DB, course), Enrollment.countForCourse(env.DB, course)]);
    return { assignments: rows.map((row) => { const { questions, instructions_es, instructions_en, ...item } = teamView(row); return { ...item, question_count: questions.length }; }), students };
}

export async function teamAssignment(env, id) {
    const row = await Assignment.find(env.DB, id);
    if (!row) throw noAssignment();
    const [counts, lessons] = await Promise.all([Submission.countDelivered(env.DB, id), Lesson.forCourse(env.DB, row.course_id)]);
    return { assignment: { ...teamView(row), delivered: counts.delivered, drafts: counts.drafts }, lessons: lessons.map(({ id: lesson, position, title_es, title_en }) => ({ id: lesson, position, title_es, title_en })) };
}

// Avisa a quienes tienen el curso, una sola vez por tarea. Devuelve a cuántas personas.
async function announce(env, staff, row) {
    if (row.status !== 'published' || !isOpen(row)) return 0;
    const [added, people] = await env.DB.batch(notice(env, { key: `assignment_new:${row.id}`, audience: 'course', course: row.course_id, by: staff.id, ...say.assignmentNew(row) }, ['published', row.id]));
    return added.meta.changes ? people.meta.changes : 0;
}

export async function createAssignment(env, staff, course, body, { announce: tell }) {
    if (!(await Course.exists(env.DB, course))) throw notFound('Curso no encontrado.');
    const data = assignmentRequest(body, { lessons: await lessonIds(env, course) });
    const id = newId();
    await Assignment.create(env.DB, { id, course_id: course, created_by: staff.id, ...data }, at());
    const row = await Assignment.find(env.DB, id);
    return { row, announced: tell ? await announce(env, staff, row) : 0 };
}

export async function updateAssignment(env, staff, id, body, { version, announce: tell }) {
    const before = await Assignment.find(env.DB, id);
    if (!before) throw noAssignment();
    const data = assignmentRequest(body, { current: before, lessons: await lessonIds(env, before.course_id) });
    if (data.kind !== before.kind && Object.values(await Submission.countDelivered(env.DB, id)).some(Boolean)) throw conflict('Ya hay personas trabajando en esta tarea: no se puede cambiar su tipo. Crea otra.', { field: 'kind' });
    if (!(await Assignment.update(env.DB, id, data, { version, at: at() }))) {
        const now = await Assignment.find(env.DB, id);
        if (!now) throw noAssignment();
        const comparable = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value) : value]));
        if (!alreadySaved(comparable(now), comparable(data))) throw stale();
    }
    const row = await Assignment.find(env.DB, id);
    return { before, row, announced: tell ? await announce(env, staff, row) : 0 };
}

export async function duplicateAssignment(env, staff, id) {
    const row = await Assignment.find(env.DB, id);
    if (!row) throw noAssignment();
    const cut = (title, tail) => `${[...title].slice(0, LIMITS.title - tail.length).join('')}${tail}`;
    const copy = { ...row, id: newId(), status: 'draft', created_by: staff.id, title_es: cut(row.title_es, ' (copia)'), title_en: cut(row.title_en, ' (copy)') };
    await Assignment.create(env.DB, copy, at());
    return Assignment.find(env.DB, copy.id);
}

export async function deleteAssignment(env, id, { confirmed = false } = {}) {
    const row = await Assignment.find(env.DB, id);
    if (!row) throw noAssignment();
    const { delivered, drafts } = await Submission.countDelivered(env.DB, id);
    const keep = () => conflict('Esta tarea ya tiene entregas. Archívala en lugar de borrarla.');
    if (delivered) throw keep();
    const people = (total) => (total === 1 ? '1 persona' : `${total} personas`);
    if (drafts && !confirmed) throw needsConfirmation(`${people(drafts)} ${drafts === 1 ? 'empezó' : 'empezaron'} esta tarea y todavía no la ${drafts === 1 ? 'entrega' : 'entregan'}. Si la borras, se pierde lo que ${drafts === 1 ? 'escribió' : 'escribieron'}. ¿Borrarla de todas formas?`, { drafts });
    if (!(await Assignment.delete(env.DB, id))) throw (await Assignment.find(env.DB, id)) ? keep() : noAssignment();
    await sweepFiles(env);
    return row;
}

export const reorderAssignments = (env, ids) => Assignment.reorder(env.DB, ids);

// ---------- Equipo: entregas ----------

// Quien no puede ver Personas ve nombres, no correos.
const visibleTo = (staff, { email, user_id, ...row }) => ({ ...row, late: Boolean(row.late), ...(abilities.users(staff) ? { email, user_id } : {}) });

export async function queue(env, staff, filters, page) {
    const { rows, totals } = await Submission.page(env.DB, { ...filters, email: abilities.users(staff), limit: page.limit, offset: page.offset });
    return { submissions: rows.map((row) => visibleTo(staff, row)), total: totals[filters.status], totals, page: page.page, pageSize: page.pageSize };
}

export async function teamSubmission(env, staff, id, filters = { status: 'pending' }) {
    const [listed, row] = await Promise.all([Submission.listed(env.DB, id), Submission.find(env.DB, id)]);
    if (!listed) throw notFound('Entrega no encontrada. Quizá la persona entregó una versión nueva.');
    const [assignment, all, around] = await Promise.all([Assignment.find(env.DB, row.assignment_id), Submission.forPerson(env.DB, row.user_id, row.assignment_id), Submission.neighbors(env.DB, row, { ...filters, email: abilities.users(staff) })]);
    const files = (await SubmissionFile.forSubmissions(env.DB, [id])).get(id);
    const sent = all.filter((item) => item.status !== 'draft');
    const quiz = assignment.kind === 'quiz';
    return {
        submission: { ...visibleTo(staff, listed), text: row.body, answers: row.answers, questions: row.questions ?? [], marks: row.marks, feedback: row.feedback, results: quiz ? gradeAnswers(row.questions, row.answers, row.marks).results : null, files: files.map(fileView) },
        assignment: { id: assignment.id, status: assignment.status, instructions_es: assignment.instructions_es, instructions_en: assignment.instructions_en, pass_grade: assignment.pass_grade, rubric: assignment.rubric, lesson: assignment.lesson },
        // Las demás entregas de la persona en esta tarea, de la más nueva a la más vieja.
        history: sent.filter((item) => item.id !== id).reverse().map(({ id: other, number, attempt, status, submitted_at, graded_at, grade, late, feedback }) => ({ id: other, number, attempt, status, submitted_at, graded_at, grade, late: Boolean(late), feedback })),
        can_review: quiz || sent.at(-1).id === id, can_return: !quiz && sent.at(-1).id === id, ...around
    };
}

export async function reviewSubmission(env, staff, id, { action, points, feedback, version }) {
    const row = await Submission.find(env.DB, id);
    if (!row || row.status === 'draft') throw notFound('Entrega no encontrada. Quizá la persona entregó una versión nueva.');
    // Nadie se califica a sí mismo: pudo entregarla antes de ser parte del equipo.
    if (row.user_id === staff.id) throw forbidden('No puedes calificar tu propia entrega.');
    const assignment = await Assignment.find(env.DB, row.assignment_id);
    const quiz = assignment.kind === 'quiz';
    if (quiz && action === 'return') throw badRequest('Un quiz no se devuelve: califícalo y, si hace falta, dale más intentos.', { field: 'action' });
    const review = { status: action === 'return' ? 'returned' : 'graded', marks: row.marks, points: null, grade: null, feedback };
    if (action === 'grade' && quiz) {
        review.marks = cleanMarks(row.questions, { ...row.marks, ...(points && typeof points === 'object' ? points : {}) });
        const result = gradeAnswers(row.questions, row.answers, review.marks);
        if (result.pending.length) throw badRequest('Falta poner los puntos de alguna pregunta abierta.', { field: 'points', reason: 'marks', questions: result.pending });
        Object.assign(review, { points: result.points, grade: result.grade });
    } else if (action === 'grade' && assignment.rubric.length) {
        const result = gradeRubric(assignment.rubric, points);
        if (result.pending.length) throw badRequest('Falta poner los puntos de algún criterio.', { field: 'points', reason: 'marks', questions: result.pending });
        Object.assign(review, { marks: { rubric: result.rows }, points: result.grade, grade: result.grade });
    } else if (action === 'grade' && assignment.kind !== 'questionnaire') {
        const grade = gradeRequest(points);
        Object.assign(review, { points: grade, grade });
    }
    // Siempre después de la anterior: el aviso se reconoce por esta hora.
    const when = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
    const only = ['reviewed', id, when];
    const key = `assignment_review:${id}`;
    const [saved] = await env.DB.batch([
        Submission.reviewStatement(env.DB, id, { ...review, by: staff.id, at: when, version: version ?? row.updated_at }),
        // Si ya se había calificado, el aviso de antes se renueva en lugar de repetirse.
        Notification.forgetStatement(env.DB, key, only),
        ...notice(env, { key, user: row.user_id, course: assignment.course_id, at: when, ...(action === 'return' ? say.assignmentReturned(assignment) : say.assignmentGraded(assignment, review)) }, only)
    ]);
    if (!saved.meta.changes) {
        const now = await Submission.find(env.DB, id);
        if (!now) throw notFound('Entrega no encontrada. Quizá la persona entregó una versión nueva.');
        if (now.updated_at !== (version ?? row.updated_at)) throw stale();
        throw conflict('La persona ya entregó una versión nueva de este trabajo. Revisa esa.');
    }
    if (quiz && review.status === 'graded') await issueCertificates(env, await User.find(env.DB, row.user_id));
    // Aprobar la evaluación final de una ruta emite su constancia.
    if (review.status === 'graded') await issuePathRecords(env, await User.find(env.DB, row.user_id));
    return { row, assignment, review };
}
