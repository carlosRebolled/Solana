// Validación de las tareas de un curso: lo que arma el equipo, lo que entrega cada estudiante, sus archivos y la calificación.
import { badRequest, HttpError } from '../lib/http.js';
import { bilingual, integer, oneOf, onOff, text, version } from '../lib/validate.js';
import { QUEUE_STATUSES } from '../models/Submission.js';
import { ASSIGNMENT_STATUSES, DUE_KINDS, FILE_TYPES, KINDS, LIMITS, PROBLEMS, SHOW_ANSWERS, assignmentProblems, cleanFileName, cleanQuestions, cleanRubric, hasQuestions } from '../../../site/js/coursework-rules.js';
import { looksLikeFile, looksLikeImage } from './uploads.js';

export const MAX_ASSIGNMENT_BODY = 512 * 1024;
export const MAX_WORK_BODY = 512 * 1024;
const CLIENT_ID = /^[\w-]{8,64}$/;

// ---------- Equipo ----------

function day(value, field) {
    if (value === null || value === undefined || value === '') return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw badRequest('Escribe la fecha como año-mes-día, por ejemplo 2027-01-30.', { field });
    return value;
}

const FIELD_OF = { delivery_none: 'allow_text', due_missing: 'due_on', days_missing: 'due_days', answers_never: 'show_answers' };
export function ensurePublishable(data) {
    const [problem] = assignmentProblems(data);
    if (!problem) return;
    const message = PROBLEMS[problem.code][0];
    throw badRequest(problem.question ? `Pregunta ${problem.question}: ${message}` : message, { field: FIELD_OF[problem.code] ?? 'questions', reason: problem.code, question: problem.question });
}

// `current`: la tarea guardada (null si es nueva). Lo que no viene se conserva, así la lista puede mandar solo { status }.
// `lessons`: los ids de las clases del curso. Un borrador se guarda a medias; para publicar tiene que estar completa.
export function assignmentRequest(body, { current = null, lessons = [] } = {}) {
    const kind = oneOf(body.kind ?? current?.kind, KINDS, { field: 'kind' });
    const all = { due_kind: 'none', accept_late: 1, show_answers: (body.attempts ?? current?.attempts) ? 'exhausted' : 'never', allow_text: 1, allow_files: 1, file_types: [], questions: [], ...current, ...body };
    const lesson = all.lesson_id || null;
    if (lesson && !lessons.includes(lesson)) throw badRequest('Esa clase ya no está en el curso. Elige otra.', { field: 'lesson_id' });
    const due_kind = oneOf(all.due_kind, DUE_KINDS, { field: 'due_kind' });
    const work = !hasQuestions(kind);
    if (body.questions !== undefined && !Array.isArray(body.questions)) throw badRequest('Las preguntas no son válidas. Vuelve a cargar la página.', { field: 'questions' });
    if (!Array.isArray(all.file_types)) throw badRequest('Los tipos de archivo no son válidos.', { field: 'file_types' });
    const data = {
        kind, lesson_id: lesson, status: oneOf(all.status, ASSIGNMENT_STATUSES, { field: 'status', fallback: 'draft' }),
        ...bilingual(all, 'title', { min: 3, max: LIMITS.title, required: true }), ...bilingual(all, 'instructions', { max: LIMITS.instructions }),
        due_kind, due_on: due_kind === 'date' ? day(all.due_on, 'due_on') : null, due_days: due_kind === 'days' ? integer(all.due_days, { field: 'due_days', min: 1, max: 365, nullable: true }) : null, accept_late: onOff(all.accept_late, { field: 'accept_late' }),
        attempts: kind === 'quiz' ? integer(all.attempts, { field: 'attempts', min: 1, max: LIMITS.attempts, nullable: true }) : null,
        pass_grade: kind === 'questionnaire' ? null : integer(all.pass_grade, { field: 'pass_grade', min: 1, max: 100, nullable: true }),
        show_answers: kind === 'quiz' ? oneOf(all.show_answers, SHOW_ANSWERS, { field: 'show_answers' }) : 'submit',
        allow_text: work ? onOff(all.allow_text, { field: 'allow_text' }) : 0, allow_files: work ? onOff(all.allow_files, { field: 'allow_files' }) : 0,
        file_types: work ? Object.keys(FILE_TYPES).filter((ext) => all.file_types.includes(ext)) : [], questions: cleanQuestions(all.questions, kind), rubric: cleanRubric(all.rubric, kind)
    };
    if (data.questions.length > LIMITS.questions) throw badRequest(PROBLEMS.questions_many[0], { field: 'questions' });
    if (data.status === 'published') ensurePublishable(data);
    return data;
}
export const saveOptions = (body) => ({ announce: body.announce === true, version: version(body.updated_at) });

export function orderRequest(body, current) {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))] : [];
    if (ids.length !== current.length || current.some((id) => !ids.includes(id))) throw badRequest('La lista de tareas no coincide con las del curso: alguien la cambió mientras tanto. Vuelve a cargar la página.', { field: 'ids' });
    return ids;
}

// { action, points, feedback, version }. `points`: la nota del 0 al 100 o, en un quiz, { id de la pregunta abierta: puntos }; con
// rúbrica, { id del criterio: puntos }.
export function reviewRequest(body) {
    const action = oneOf(body.action, ['grade', 'return'], { field: 'action' });
    const feedback = text(body.feedback, { field: 'feedback', max: LIMITS.feedback }).replace(/\r\n?/g, '\n');
    if (action === 'return' && !feedback) throw badRequest('Escribe qué hay que corregir.', { field: 'feedback' });
    return { action, feedback, points: body.points ?? null, version: version(body.updated_at) };
}
export function gradeRequest(value) {
    if (value === null || value === undefined || value === '' || typeof value === 'object') throw badRequest('Escribe la nota, del 0 al 100.', { field: 'points' });
    return integer(value, { field: 'points', min: 0, max: 100 });
}

export function queueRequest(url) {
    const read = (name) => (url.searchParams.get(name) ?? '').trim().slice(0, 120);
    const code = (name) => (/^[A-Za-z0-9_-]{1,80}$/.test(read(name)) ? read(name) : null);
    return { status: QUEUE_STATUSES.includes(read('status')) ? read('status') : 'pending', course: code('course'), kind: KINDS.includes(read('kind')) ? read('kind') : null, assignment: code('assignment'), q: read('q') };
}

// ---------- Estudiantes ----------

// Solo la forma: qué respuestas valen lo dicen las preguntas (cleanAnswers). Lo que no viene (null) no cambia. `attempt`: en cuál
// trabajaba la página; si otra pestaña ya lo entregó, se avisa.
export function draftRequest(body) {
    if (body.answers !== undefined && body.answers !== null && (typeof body.answers !== 'object' || Array.isArray(body.answers))) throw badRequest('Las respuestas no son válidas. Vuelve a cargar la página.', { field: 'answers' });
    if (body.text !== undefined && body.text !== null && typeof body.text !== 'string') throw badRequest('El texto no es válido. Vuelve a cargar la página.', { field: 'text' });
    if (body.text?.length > LIMITS.text) throw badRequest('Tu texto puede tener hasta 60 000 letras. Si es más largo, súbelo como archivo.', { field: 'text' });
    return { answers: body.answers ?? null, text: body.text ?? null, attempt: integer(body.attempt, { field: 'attempt', min: 1, nullable: true }) };
}

// `client_id` lo pone el navegador: repetir un envío no entrega dos veces. `questions_version`, las que la página tenía a la vista:
// si el equipo las cambió, se avisa en lugar de entregar otra cosa.
export function submitRequest(body) {
    if (typeof body.client_id !== 'string' || !CLIENT_ID.test(body.client_id)) throw badRequest('Vuelve a cargar la página e inténtalo de nuevo.', { field: 'client_id' });
    return { ...draftRequest(body), clientId: body.client_id, questionsVersion: integer(body.questions_version, { field: 'questions_version', min: 1, nullable: true }) };
}

// Nombres de lo que trae un ZIP (Word, Excel, PowerPoint y OpenDocument son un ZIP por dentro), leídos de su índice; null si no lo es.
export function zipNames(bytes) {
    const view = new DataView(bytes);
    const last = Math.max(0, view.byteLength - 22 - 0xffff);
    let end = view.byteLength - 22;
    while (end >= last && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < last || end < 0) return null;
    const names = [];
    let at = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
        if (at + 46 > view.byteLength || view.getUint32(at, true) !== 0x02014b50) return null;
        const length = view.getUint16(at + 28, true);
        if (at + 46 + length > view.byteLength) return null;
        names.push(new TextDecoder().decode(new Uint8Array(bytes, at + 46, length)));
        at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return names;
}

// Lo de adentro corresponde a la extensión. Así un HTML o un programa con nombre de PDF, de foto o de Word no entra.
export function matchesType(bytes, ext) {
    const { check, inside } = FILE_TYPES[ext];
    const head = new Uint8Array(bytes.slice(0, 4096));
    if (check === 'webp') return looksLikeImage(head, 'image/webp');
    if (!looksLikeFile(head, check)) return false;
    return !inside || Boolean(zipNames(bytes)?.some((name) => name.startsWith(inside)));
}

// Un archivo en el cuerpo de la petición, con su nombre en ?filename=.
export async function workFileRequest(request) {
    const problem = (code) => badRequest(PROBLEMS[code][0], { field: 'file', reason: code });
    const tooLarge = () => new HttpError(413, 'payload_too_large', PROBLEMS.file_size[0], { field: 'file', reason: 'file_size' });
    const clean = cleanFileName(new URL(request.url).searchParams.get('filename'));
    if (!clean) throw problem('file_name');
    const type = FILE_TYPES[clean.ext];
    if (!type) throw problem('file_type');
    const length = Number(request.headers.get('Content-Length') ?? NaN);
    if (length === 0) throw problem('file_empty');
    if (!(length <= LIMITS.fileSize)) throw tooLarge();
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) throw problem('file_empty');
    if (bytes.byteLength > LIMITS.fileSize) throw tooLarge();
    if (!matchesType(bytes, clean.ext)) throw problem('file_content');
    return { ...clean, type: type.type, size: bytes.byteLength, bytes };
}
