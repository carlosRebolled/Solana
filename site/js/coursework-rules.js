// Reglas de las tareas de un curso (quizzes, cuestionarios, trabajos escritos y actividades de campo). Solo cuentas: sin
// pantalla, sin red y sin guardar nada. Las usan el servidor (server/src/services/CourseWorkService.js), la demostración
// (demo-coursework.js) y las pantallas del campus y del panel: así la nota, la fecha y el estado son iguales en todos lados.
//
// Las tareas y las entregas llegan con los nombres de las tablas `assignments` y `submissions` (server/migrations/
// 0020_course_work.sql), con sus listas ya leídas (`questions`, `answers`, `marks` y `file_types` son objetos, no texto).

import { SCHOOL_OFFSET, plusDays, schoolDay } from './school-time.js';

export const KINDS = ['quiz', 'questionnaire', 'written', 'field'];
export const KIND_NAMES = { quiz: ['Quiz', 'Quiz'], questionnaire: ['Cuestionario', 'Questionnaire'], written: ['Trabajo escrito', 'Written work'], field: ['Actividad de campo', 'Field activity'] };
export const ASSIGNMENT_STATUSES = ['draft', 'published', 'archived'];
// Cómo va una persona con una tarea.
export const STATES = ['todo', 'draft', 'submitted', 'returned', 'graded'];
export const DUE_KINDS = ['none', 'date', 'days'];
export const SHOW_ANSWERS = ['exhausted', 'never'];
export const hasQuestions = (kind) => kind === 'quiz' || kind === 'questionnaire';

export const LIMITS = {
    questions: 40, criteria: 8, criterion: 160, options: 10, accepted: 20, points: 100, attempts: 10,
    title: 160, instructions: 8000, question: 600, option: 300, explain: 1000, scaleLabel: 60,
    short: 200, open: 6000, text: 60_000, feedback: 4000,
    files: 5, fileSize: 20 * 1024 * 1024, fileName: 120
};
// La nota de un trabajo escrito o una actividad de campo se pone directamente del 0 al 100.
export const WORK_POINTS = 100;

const DAY = 864e5;

// ---------- Archivos ----------

// Tipos admitidos por extensión, con el tipo con que se entregan. `check`: qué se revisa por dentro (requests/coursework.js).
export const FILE_TYPES = {
    pdf: { type: 'application/pdf', check: 'pdf' },
    doc: { type: 'application/msword', check: 'ole' },
    docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', check: 'zip', inside: 'word/' },
    odt: { type: 'application/vnd.oasis.opendocument.text', check: 'zip', inside: 'content.xml' },
    xls: { type: 'application/vnd.ms-excel', check: 'ole' },
    xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', check: 'zip', inside: 'xl/' },
    ods: { type: 'application/vnd.oasis.opendocument.spreadsheet', check: 'zip', inside: 'content.xml' },
    ppt: { type: 'application/vnd.ms-powerpoint', check: 'ole' },
    pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', check: 'zip', inside: 'ppt/' },
    txt: { type: 'text/plain; charset=utf-8', check: 'text' },
    csv: { type: 'text/csv; charset=utf-8', check: 'text' },
    jpg: { type: 'image/jpeg', check: 'jpeg' },
    jpeg: { type: 'image/jpeg', check: 'jpeg' },
    png: { type: 'image/png', check: 'png' },
    webp: { type: 'image/webp', check: 'webp' }
};
export const FILE_EXTENSIONS = Object.keys(FILE_TYPES);
export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
// Los que acepta una tarea (`file_types` vacío = todos).
export const allowedTypes = (assignment) => { const own = (assignment.file_types ?? []).filter((ext) => FILE_TYPES[ext]); return own.length ? own : FILE_EXTENSIONS; };

// { name, ext } sin rutas ni caracteres que molestan al descargar, o null si le falta el nombre o la extensión. También se quitan
// las marcas que cambian el sentido de la lectura: con ellas un nombre puede aparentar otra extensión.
export function cleanFileName(value) {
    const raw = String(value ?? '').split(/[\\/]/).pop().normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff"<>|:*?]/g, '').replace(/\s+/g, ' ').trim();
    const match = raw.match(/^(.*?)\.([A-Za-z0-9]{2,5})$/);
    const base = match?.[1].replace(/^[. ]+|[. ]+$/g, '');
    if (!base) return null;
    const ext = match[2].toLowerCase();
    return { name: `${[...base].slice(0, LIMITS.fileName).join('').trimEnd()}.${ext}`, ext };
}

// ---------- Mensajes ----------

// Por qué no se acepta algo, en los dos idiomas. El servidor manda el de español y site/js/server-messages.js lo traduce con esta
// misma lista; las pantallas pueden mostrarlo antes de enviar.
export const PROBLEMS = {
    questions_none: ['Agrega al menos una pregunta.', 'Add at least one question.'],
    questions_many: ['Una tarea admite hasta 40 preguntas.', 'An assignment can have up to 40 questions.'],
    text: ['Escribe la pregunta.', 'Write the question.'],
    options_few: ['Escribe al menos dos opciones.', 'Write at least two options.'],
    options_many: ['Cada pregunta admite hasta 10 opciones.', 'Each question can have up to 10 options.'],
    options_same: ['Hay dos opciones iguales.', 'Two options are the same.'],
    correct_none: ['Marca cuál es la respuesta correcta.', 'Mark the correct answer.'],
    correct_many: ['Marca una sola respuesta correcta o cambia el tipo a «varias correctas».', 'Mark only one correct answer or change the type to “several correct”.'],
    accepted_none: ['Escribe al menos una respuesta válida.', 'Write at least one accepted answer.'],
    type: ['Ese tipo de pregunta no se usa en esta tarea.', 'That question type isn’t used in this assignment.'],
    points_none: ['Un quiz necesita al menos una pregunta con puntos.', 'A quiz needs at least one question worth points.'],
    answers_never: ['Sin límite de intentos no hay un último intento: pon un límite o elige no mostrar las respuestas.', 'With unlimited attempts there is no last attempt: set a limit or choose not to show the answers.'],
    delivery_none: ['Elige qué se entrega: un texto, archivos o las dos cosas.', 'Choose what to hand in: text, files or both.'],
    due_missing: ['Elige la fecha de entrega.', 'Choose the due date.'],
    days_missing: ['Escribe cuántos días hay para entregar.', 'Enter how many days there are to hand it in.'],
    file_name: ['El archivo necesita un nombre con su extensión, por ejemplo informe.pdf.', 'The file needs a name with its extension, for example report.pdf.'],
    file_type: ['Esta tarea no acepta ese tipo de archivo.', 'This assignment doesn’t accept that type of file.'],
    file_size: ['Cada archivo debe pesar menos de 20 MB.', 'Each file must be smaller than 20 MB.'],
    file_empty: ['El archivo está vacío.', 'The file is empty.'],
    file_content: ['El contenido del archivo no coincide con su extensión.', 'The file’s contents don’t match its extension.'],
    file_count: ['Puedes entregar hasta 5 archivos. Quita uno antes de subir otro.', 'You can hand in up to 5 files. Remove one before uploading another.'],
    answer_none: ['Responde al menos una pregunta antes de entregar.', 'Answer at least one question before submitting.'],
    answer_missing: ['Faltan preguntas obligatorias por responder.', 'Some required questions are not answered yet.'],
    work_none: ['Escribe tu trabajo o sube un archivo antes de entregar.', 'Write your work or upload a file before submitting.'],
    work_text: ['Escribe tu trabajo antes de entregar.', 'Write your work before submitting.'],
    work_file: ['Sube al menos un archivo antes de entregar.', 'Upload at least one file before submitting.'],
    late: ['La fecha de entrega ya pasó y esta tarea no recibe entregas tardías.', 'The due date has passed and this assignment doesn’t accept late work.'],
    attempts: ['Ya usaste todos los intentos.', 'You have used all your attempts.'],
    reviewed: ['El equipo ya calificó esta tarea: no se puede cambiar.', 'The team has already graded this assignment: it can’t be changed.'],
    closed: ['Esta tarea ya no recibe entregas.', 'This assignment no longer accepts submissions.']
};
export const problemText = (code, language = 'en') => PROBLEMS[code]?.[language === 'es' ? 0 : 1] ?? '';

// Antes de subir: el código del problema (ver PROBLEMS) o null. `file`: { name, size }; `count`: cuántos tiene ya la entrega.
export function fileProblem(file, assignment, count = 0) {
    const clean = cleanFileName(file.name);
    if (!clean) return 'file_name';
    if (!allowedTypes(assignment).includes(clean.ext)) return 'file_type';
    if (!file.size) return 'file_empty';
    if (file.size > LIMITS.fileSize) return 'file_size';
    return count >= LIMITS.files ? 'file_count' : null;
}

// ---------- Preguntas ----------

export const QUESTION_TYPES = ['single', 'multiple', 'boolean', 'short', 'open', 'scale'];
export const QUESTION_NAMES = { single: ['Opción única', 'Single choice'], multiple: ['Varias correctas', 'Several correct'], boolean: ['Verdadero o falso', 'True or false'], short: ['Respuesta corta', 'Short answer'], open: ['Respuesta abierta', 'Open answer'], scale: ['Escala del 1 al 5', 'Scale from 1 to 5'] };
// La escala solo tiene sentido en un cuestionario, que no lleva nota.
export const typesFor = (kind) => (kind === 'questionnaire' ? QUESTION_TYPES : kind === 'quiz' ? QUESTION_TYPES.filter((type) => type !== 'scale') : []);
const choice = (type) => type === 'single' || type === 'multiple';
// Las que se califican solas.
export const isAutomatic = (question) => ['single', 'multiple', 'boolean', 'short'].includes(question.type);

const clip = (value, max) => (typeof value === 'string' || typeof value === 'number' ? [...String(value).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')].slice(0, max).join('').trim() : '');
// En los dos idiomas: basta con escribir uno, el que falte copia al otro.
const both = (source, name, max) => {
    const [es, en] = [clip(source?.[`${name}_es`], max), clip(source?.[`${name}_en`], max)];
    return { [`${name}_es`]: es || en, [`${name}_en`]: en || es };
};
const ID = /^[A-Za-z0-9_-]{1,24}$/;
// Un identificador por elemento. Se conserva el que traía: las respuestas guardadas apuntan a él. Los nuevos no dicen nada de cuál es la correcta.
function withIds(items, prefix) {
    const used = new Set();
    const wanted = items.map(({ id }) => { const own = typeof id === 'string' && ID.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id) && !used.has(id) ? id : null; if (own) used.add(own); return own; });
    let next = 0;
    return items.map((item, index) => {
        let id = wanted[index];
        while (!id) { next += 1; if (!used.has(`${prefix}${next}`)) { id = `${prefix}${next}`; used.add(id); } }
        return { ...item, id };
    });
}
const pointsOf = (value, fallback) => { const number = Number(value); return value === '' || value === null || value === undefined || !Number.isFinite(number) ? fallback : Math.min(LIMITS.points, Math.max(0, Math.round(number * 100) / 100)); };

// Deja la lista de preguntas con la forma en que se guarda y nada más: lo que no se conoce se descarta. No exige que estén
// completas (un borrador se guarda a medias); eso lo revisa `questionProblems`.
export function cleanQuestions(value, kind) {
    if (!hasQuestions(kind) || !Array.isArray(value)) return [];
    const quiz = kind === 'quiz';
    // Una de más basta para que `questionProblems` avise.
    return withIds(value.slice(0, LIMITS.questions + 1).filter((item) => item && typeof item === 'object').map((item) => {
        const type = QUESTION_TYPES.includes(item.type) ? item.type : 'single';
        const question = { id: item.id, type, ...both(item, 'text', LIMITS.question), points: quiz ? pointsOf(item.points, 1) : 0, required: quiz ? false : item.required !== false, ...both(item, 'explain', LIMITS.explain) };
        if (choice(type)) question.options = withIds((Array.isArray(item.options) ? item.options : []).slice(0, LIMITS.options + 1).filter((option) => option && typeof option === 'object').map((option) => ({ id: option.id, ...both(option, 'text', LIMITS.option), correct: quiz && option.correct === true })).filter((option) => option.text_es), 'o');
        if (type === 'boolean') question.answer = quiz && typeof item.answer === 'boolean' ? item.answer : null;
        if (type === 'short') question.accepted = quiz ? [...new Set((Array.isArray(item.accepted) ? item.accepted : []).map((text) => clip(text, LIMITS.short)).filter(Boolean))].slice(0, LIMITS.accepted) : [];
        if (type === 'scale') Object.assign(question, both(item, 'low', LIMITS.scaleLabel), both(item, 'high', LIMITS.scaleLabel));
        return question;
    }), 'q');
}

// Lo que impide publicar: [{ code, question }], con `question` en 1, 2, 3… (null si es de toda la tarea). Vacía = todo bien.
export function questionProblems(questions, kind) {
    if (!hasQuestions(kind)) return [];
    if (!questions.length) return [{ code: 'questions_none', question: null }];
    const quiz = kind === 'quiz';
    const problems = questions.length > LIMITS.questions ? [{ code: 'questions_many', question: null }] : [];
    questions.forEach((item, index) => {
        const add = (code) => problems.push({ code, question: index + 1 });
        if (!item.text_es) add('text');
        if (!typesFor(kind).includes(item.type)) add('type');
        if (choice(item.type)) {
            const correct = item.options.filter((option) => option.correct).length;
            if (item.options.length < 2) add('options_few');
            else if (item.options.length > LIMITS.options) add('options_many');
            else if (['es', 'en'].some((language) => new Set(item.options.map((option) => normal(option[`text_${language}`]) || option[`text_${language}`])).size < item.options.length)) add('options_same');
            if (quiz && !correct) add('correct_none');
            if (quiz && item.type === 'single' && correct > 1) add('correct_many');
        }
        if (quiz && item.type === 'boolean' && item.answer === null) add('correct_none');
        if (quiz && item.type === 'short' && !item.accepted.some((text) => normal(text))) add('accepted_none');
    });
    if (quiz && !problems.length && !totalPoints(questions)) problems.push({ code: 'points_none', question: null });
    return problems;
}

// Lo que impide publicar la tarea entera.
export function assignmentProblems(assignment) {
    const problems = questionProblems(assignment.questions, assignment.kind);
    const add = (code) => problems.push({ code, question: null });
    if (!hasQuestions(assignment.kind) && !assignment.allow_text && !assignment.allow_files) add('delivery_none');
    if (assignment.due_kind === 'date' && !assignment.due_on) add('due_missing');
    if (assignment.due_kind === 'days' && !assignment.due_days) add('days_missing');
    if (assignment.kind === 'quiz' && assignment.show_answers === 'exhausted' && !assignment.attempts) add('answers_never');
    return problems;
}

const round = (value) => Math.round(value * 100) / 100;
export const totalPoints = (questions) => round(questions.reduce((sum, question) => sum + (question.points || 0), 0));
// Cuánto vale una tarea; null si no lleva nota.
export const maxPoints = (assignment) => (assignment.kind === 'quiz' ? totalPoints(assignment.questions) : assignment.kind === 'questionnaire' ? null : WORK_POINTS);

// Lo que puede ver quien todavía no entrega. Se arma con una lista de lo permitido: un dato nuevo no se filtra por olvido.
export const publicQuestions = (questions) => questions.map((question) => ({
    id: question.id, type: question.type, text_es: question.text_es, text_en: question.text_en, points: question.points, required: Boolean(question.required),
    ...(choice(question.type) ? { options: question.options.map(({ id, text_es, text_en }) => ({ id, text_es, text_en })) } : {}),
    ...(question.type === 'scale' ? { low_es: question.low_es, low_en: question.low_en, high_es: question.high_es, high_en: question.high_en } : {})
}));

// ---------- Respuestas ----------

// { id de la pregunta: respuesta }. Solo quedan las que corresponden a una pregunta y tienen la forma de su tipo: `single`, el id
// de la opción; `multiple`, una lista de ids; `boolean`, true o false; `short` y `open`, un texto; `scale`, del 1 al 5.
export function cleanAnswers(questions, value) {
    const given = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const answers = {};
    for (const question of questions) {
        const answer = Object.hasOwn(given, question.id) ? given[question.id] : undefined;
        const ids = question.options?.map((option) => option.id) ?? [];
        if (question.type === 'single' && ids.includes(answer)) answers[question.id] = answer;
        if (question.type === 'multiple' && Array.isArray(answer)) { const chosen = ids.filter((id) => answer.includes(id)); if (chosen.length) answers[question.id] = chosen; }
        if (question.type === 'boolean' && typeof answer === 'boolean') answers[question.id] = answer;
        if (question.type === 'scale' && Number.isInteger(answer) && answer >= 1 && answer <= 5) answers[question.id] = answer;
        if (question.type === 'short' || question.type === 'open') { const text = clip(answer, LIMITS[question.type]); if (text) answers[question.id] = text; }
    }
    return answers;
}
export const cleanText = (value) => clip(value, LIMITS.text);
export const isAnswered = (answers, question) => Object.hasOwn(answers, question.id);

// Para comparar una respuesta corta: sin mayúsculas, acentos, signos al principio o al final ni espacios de más.
export function normal(text) {
    return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').replace(/^[\s.,;:!?¿¡"'«»“”()]+|[\s.,;:!?¿¡"'«»“”()]+$/g, '');
}

// true, false, o null si la califica una persona. En «varias correctas» hay que marcar todas las correctas y ninguna otra.
function isCorrect(question, answer) {
    if (question.type === 'single') return question.options.some((option) => option.correct && option.id === answer);
    if (question.type === 'multiple') { const right = question.options.filter((option) => option.correct).map((option) => option.id); return Array.isArray(answer) && answer.length === right.length && right.every((id) => answer.includes(id)); }
    if (question.type === 'boolean') return answer === question.answer;
    if (question.type === 'short') return Boolean(normal(answer)) && question.accepted.some((text) => normal(text) === normal(answer));
    return null;
}

const mark = (value, max) => { const number = Number(value); return value === null || value === undefined || value === '' || !Number.isFinite(number) ? null : round(Math.min(max, Math.max(0, number))); };

// Califica un quiz. `marks`: los puntos que puso el equipo en las abiertas, { id: puntos }.
// → { points, max, grade, pending, results: { id: { correct, points, max } } }. `grade` (0 a 100) es null mientras falte calificar
// alguna abierta (`pending`, sus ids). Una abierta sin responder o que no vale puntos no espera a nadie.
export function gradeAnswers(questions, answers, marks = {}) {
    const results = {};
    const pending = [];
    for (const question of questions) {
        const max = question.points || 0;
        const correct = isCorrect(question, answers[question.id]);
        let points = correct ? max : 0;
        if (correct === null) {
            points = mark(marks[question.id], max);
            if (points === null && (!max || !isAnswered(answers, question))) points = 0;
            if (points === null) pending.push(question.id);
        }
        results[question.id] = { correct, points, max };
    }
    const max = totalPoints(questions);
    const points = round(Object.values(results).reduce((sum, result) => sum + (result.points ?? 0), 0));
    return { points, max, grade: pending.length || !max ? null : gradeOf(points, max), pending, results };
}
// ---------- Rúbrica (trabajo escrito y actividad de campo) ----------

// Los criterios con que se califica: { id, text_es, text_en, points }. Uno sin texto se descarta. Sin rúbrica, la nota se pone directa.
export const cleanRubric = (value, kind) => (hasQuestions(kind) || !Array.isArray(value) ? [] : withIds(value.filter((item) => item && typeof item === 'object')
    .map((item) => ({ id: item.id, ...both(item, 'text', LIMITS.criterion), points: Math.max(1, pointsOf(item.points, 10)) })).filter((item) => item.text_es).slice(0, LIMITS.criteria), 'c'));
// Los puntos que puso una persona del equipo, con una copia de cada criterio: { rows, points, max, grade, pending }. La nota va del 0 al 100.
export function gradeRubric(rubric, given = {}) {
    const rows = rubric.map((item) => ({ ...item, got: mark(given?.[item.id], item.points) ?? null }));
    const pending = rows.filter((row) => row.got === null).map((row) => row.id);
    const points = round(rows.reduce((sum, row) => sum + (row.got ?? 0), 0));
    const max = totalPoints(rows);
    return { rows, points, max, pending, grade: pending.length ? null : gradeOf(points, max) };
}

export const gradeOf = (points, max) => Math.min(100, Math.max(0, Math.round((points / max) * 100)));
export const cleanMarks = (questions, marks) => Object.fromEntries(questions.filter((question) => !isAutomatic(question)).map((question) => [question.id, mark(marks?.[question.id], question.points || 0)]).filter(([, value]) => value !== null));

// La respuesta correcta de cada pregunta y su explicación. Solo se manda cuando `revealed` lo permite.
export const solutions = (questions) => Object.fromEntries(questions.map((question) => [question.id, {
    ...(choice(question.type) ? { answer: question.options.filter((option) => option.correct).map((option) => option.id) } : {}),
    ...(question.type === 'boolean' ? { answer: question.answer } : {}), ...(question.type === 'short' ? { answer: question.accepted } : {}),
    explain_es: question.explain_es, explain_en: question.explain_en
}]));

// Lo que falta para poder entregar: { code, questions } o null. En un quiz se puede dejar preguntas en blanco (valen 0).
export function deliveryProblem(assignment, { answers = {}, body = '', files = 0 }) {
    const { kind, questions } = assignment;
    if (hasQuestions(kind)) {
        const missing = questions.filter((question) => question.required && !isAnswered(answers, question)).map((question) => question.id);
        if (missing.length) return { code: 'answer_missing', questions: missing };
        return questions.some((question) => isAnswered(answers, question)) ? null : { code: 'answer_none', questions: [] };
    }
    const [text, file] = [Boolean(assignment.allow_text && body.trim()), Boolean(assignment.allow_files && files)];
    if (text || file) return null;
    return { code: assignment.allow_text && assignment.allow_files ? 'work_none' : assignment.allow_text ? 'work_text' : 'work_file', questions: [] };
}

export const countWords = (text) => (String(text ?? '').match(/[\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*/gu) ?? []).length;

// ---------- Fechas ----------

export { schoolDay, plusDays as addDays } from './school-time.js';

// Desde qué día corren los «N días»: el último entre obtener el curso, que se publicara la tarea y que abrieran las clases. Si no,
// una tarea nueva le llegaría ya vencida a quien compró el curso hace meses.
const startDay = (assignment, { granted, opens }) => [granted && schoolDay(granted), assignment.published_at && schoolDay(assignment.published_at), opens].filter(Boolean).sort().at(-1) ?? null;

// Último día para entregar (AAAA-MM-DD, en Costa Rica) o null. `granted`: cuándo obtuvo el curso; `opens`: el día en que abrieron sus clases, si fue por fecha.
export function dueOn(assignment, { granted = null, opens = null } = {}) {
    if (assignment.due_kind === 'date') return assignment.due_on ?? null;
    if (assignment.due_kind !== 'days' || !assignment.due_days) return null;
    const start = startDay(assignment, { granted, opens });
    return start && plusDays(start, assignment.due_days);
}
// El momento en que vence: cuando termina ese día en Costa Rica.
export const dueAt = (day) => (day ? new Date(Date.parse(`${day}T00:00:00Z`) + DAY + SCHOOL_OFFSET).toISOString() : null);
export const isPast = (day, now = Date.now()) => Boolean(day) && new Date(now).getTime() >= Date.parse(dueAt(day));

// ---------- Cómo va una persona ----------

const delivered = (rows) => rows.filter((row) => row.status !== 'draft').sort((a, b) => a.attempt - b.attempt);
const best = (rows) => rows.filter((row) => row.status === 'graded' && row.grade !== null).reduce((top, row) => (top === null || row.grade > top.grade ? row : top), null);

// Todo lo que se sabe de una tarea y una persona. `rows`: sus filas de `submissions` en esa tarea.
// - state: todo, draft, submitted, returned o graded. En un quiz, con un intento ya calificado es `graded` aunque haga otro.
// - late: se entregó tarde o, si no se ha entregado, la fecha ya pasó. closed: la fecha pasó y no se recibe tarde.
// - can: si puede escribir o entregar ahora; reason: por qué no (código de PROBLEMS).
// - pending: si le falta hacer algo; es lo que se cuenta en el menú.
export function progressOf(assignment, rows, { granted = null, opens = null, now = Date.now() } = {}) {
    const quiz = assignment.kind === 'quiz';
    const sent = delivered(rows);
    const draft = rows.find((row) => row.status === 'draft') ?? null;
    const last = sent.at(-1) ?? null;
    const top = quiz ? best(sent) : null;
    const shown = top ?? last;
    const state = top ? 'graded' : last?.status ?? (draft ? 'draft' : 'todo');
    const due = dueOn(assignment, { granted, opens });
    const past = isPast(due, now);
    // Una devuelta se puede volver a entregar aunque la fecha ya pasara: la persona ya había cumplido.
    const closed = past && !assignment.accept_late && last?.status !== 'returned';
    const left = quiz && assignment.attempts ? Math.max(0, assignment.attempts - sent.length) : null;
    let reason = null;
    if (assignment.status !== 'published') reason = 'closed';
    else if (!quiz && last?.status === 'graded') reason = 'reviewed';
    // Quien ya empezó un intento lo puede terminar aunque después se bajara el límite.
    else if (left === 0 && !draft) reason = 'attempts';
    else if (closed) reason = 'late';
    const grade = state === 'graded' ? shown.grade : null;
    return {
        state, due_on: due, due_at: dueAt(due), closed, late: sent.length ? Boolean(shown.late) : past, can: !reason, reason,
        used: sent.length, left, grade, points: state === 'graded' ? shown.points : null, passed: grade === null || !assignment.pass_grade ? null : grade >= assignment.pass_grade,
        submitted_at: last?.submitted_at ?? null, graded_at: state === 'graded' || state === 'returned' ? shown.graded_at : null, has_draft: Boolean(draft),
        pending: !reason && ['todo', 'draft', 'returned'].includes(state), draft, last, sent
    };
}

// Si ya se pueden mostrar las respuestas correctas de lo entregado.
export function revealed(assignment, progress) {
    if (assignment.kind !== 'quiz' || !progress.used || assignment.show_answers === 'never') return false;
    // Solo al final: ya no le queda ninguno, o la fecha pasó y no se reciben más.
    return progress.reason === 'attempts' || progress.reason === 'late';
}

// ---------- Lo que ve quien estudia ----------
// Se arma campo por campo con lo que se permite: las filas traen datos del equipo y las respuestas correctas.

// Una tarea en la lista. `lesson`: el número de la clase después de la que va, o null.
export function summaryView(assignment, progress, { lesson = null } = {}) {
    return {
        id: assignment.id, course: assignment.course_id, lesson, kind: assignment.kind, position: assignment.position, titleEs: assignment.title_es, titleEn: assignment.title_en,
        questions: assignment.questions.length, points: maxPoints(assignment), attempts: assignment.kind === 'quiz' ? assignment.attempts : null, passGrade: assignment.pass_grade, acceptLate: Boolean(assignment.accept_late),
        dueOn: progress.due_on, dueAt: progress.due_at, state: progress.state, late: progress.late, closed: progress.closed, pending: progress.pending, canWork: progress.can, reason: progress.reason,
        used: progress.used, left: progress.left, hasDraft: progress.has_draft, grade: progress.grade, earned: progress.points, passed: progress.passed,
        submittedAt: progress.submitted_at, gradedAt: progress.graded_at, publishedAt: assignment.published_at
    };
}
export const fileView = (file) => ({ id: file.id, name: file.name, size: file.size, type: file.content_type, at: file.created_at });
export const draftView = (row, files = []) => (row ? { attempt: row.attempt, answers: row.answers, text: row.body, files: files.map(fileView), updatedAt: row.updated_at } : null);

// Una entrega hecha. `show`: si ya se muestran las respuestas correctas.
export function deliveredView(assignment, row, files, show) {
    const quiz = assignment.kind === 'quiz';
    const graded = row.status === 'graded';
    const questions = row.questions ?? [];
    return {
        id: row.id, number: row.number, attempt: row.attempt, status: row.status, submittedAt: row.submitted_at, late: Boolean(row.late),
        grade: graded ? row.grade : null, rubric: graded ? row.marks?.rubric ?? [] : [], points: graded ? row.points : null, maxPoints: row.max_points, passed: graded && row.grade !== null && assignment.pass_grade ? row.grade >= assignment.pass_grade : null,
        feedback: row.status === 'submitted' ? '' : row.feedback, gradedAt: row.graded_at, text: row.body, answers: row.answers, files: files.map(fileView), questions: publicQuestions(questions),
        results: quiz && show ? gradeAnswers(questions, row.answers, row.marks).results : null, solutions: quiz && show ? solutions(questions) : null
    };
}

// La página de una tarea. `filesOf(id)`: los archivos de una entrega. `preview`: la mira alguien del equipo.
export function detailView(assignment, progress, { lesson = null, filesOf = () => [], preview = false } = {}) {
    const show = revealed(assignment, progress);
    return {
        assignment: {
            ...summaryView(assignment, progress, { lesson }), ...(preview ? { pending: false, canWork: false } : {}), instructionsEs: assignment.instructions_es, instructionsEn: assignment.instructions_en, rubric: assignment.rubric ?? [], allowText: Boolean(assignment.allow_text), allowFiles: Boolean(assignment.allow_files),
            fileTypes: allowedTypes(assignment), maxFiles: LIMITS.files, maxFileSize: LIMITS.fileSize, showAnswers: assignment.show_answers, questionsVersion: assignment.questions_version, questionList: publicQuestions(assignment.questions)
        },
        // Un cambio a medias de algo que el equipo ya calificó no se muestra: ya no se puede entregar.
        draft: progress.reason === 'reviewed' ? null : draftView(progress.draft, progress.draft ? filesOf(progress.draft.id) : []),
        submissions: [...progress.sent].reverse().map((row) => deliveredView(assignment, row, filesOf(row.id), show)),
        preview
    };
}

// Primero lo que vence antes; lo que no tiene fecha, al final y en el orden del curso.
export const byDue = (a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9') || a.course.localeCompare(b.course) || a.position - b.position || (a.id < b.id ? -1 : 1);
