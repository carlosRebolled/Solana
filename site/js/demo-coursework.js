// Tareas de los cursos en la versión de demostración, guardadas en este navegador. El campus y el panel de demostración leen y
// escriben lo mismo: lo que entrega el estudiante de ejemplo aparece en el panel, y la nota que se le pone, en el campus. Las filas
// tienen la forma de la base de datos y las cuentas son las de coursework-rules.js, igual que en el servidor.
// Los archivos tampoco salen de aquí: sus datos van con lo demás y su contenido, en la base de archivos del navegador (IndexedDB).
import {
    PROBLEMS, addDays, byDue, cleanAnswers, cleanFileName, cleanText, deliveryProblem, detailView, draftView, fileProblem, fileView, gradeAnswers, hasQuestions, isPast,
    maxPoints, progressOf, schoolDay, summaryView, FILE_TYPES
} from './coursework-rules.js';

export const DEMO_WORK_KEY = 'solara-demo-coursework';
const COURSE = 'campo';
const english = () => document.documentElement.lang === 'en';
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// ---------- Ejemplos ----------
// Preguntas y consignas salen de las clases de «Fundamentos de trabajo de campo» y de los artículos «Cómo empezar un cuaderno de
// campo» y «Lista para una salida de campo segura» (posts.js). Las personas son las de ejemplo del panel (admin/models/demo/store.js).

const option = (id, es, en, correct = false) => ({ id, text_es: es, text_en: en, correct });
const question = (id, type, es, en, extra) => ({ id, type, text_es: es, text_en: en, points: 1, required: false, explain_es: '', explain_en: '', ...extra });
const QUIZ = [
    question('contexto', 'single', '¿Qué se escribe primero en la página?', 'What do you write first on the page?', {
        options: [option('a', 'El contexto: fecha, lugar y clima', 'The context: date, place and weather', true), option('b', 'La lista de lo que más te gustó', 'A list of what you liked most'), option('c', 'Las conclusiones de la salida', 'The conclusions of the outing')],
        explain_es: 'Sin ese encabezado, en un mes no podrás comparar una visita con otra.', explain_en: 'Without that header, a month from now you won’t be able to compare one visit with another.'
    }),
    question('lluvia', 'boolean', 'Ves charcos y escribes «Llovió durante la noche». Eso es una observación.', 'You see puddles and write “It rained overnight”. That is an observation.', {
        answer: false, explain_es: 'Es una interpretación: puede ser cierta, pero la estás deduciendo. La observación son los charcos.', explain_en: 'It is an interpretation: it may be true, but you are inferring it. The observation is the puddles.'
    }),
    question('mochila', 'multiple', '¿Qué llevas a una salida de campo? Marca todas las que correspondan.', 'What do you bring on a field outing? Select all that apply.', {
        points: 2, options: [option('a', 'Agua suficiente para todo el recorrido', 'Enough water for the whole route', true), option('b', 'Comida para los animales', 'Food for the animals'), option('c', 'Ropa para la lluvia', 'Rain gear', true), option('d', 'Un botiquín básico', 'A basic first-aid kit', true)],
        explain_es: 'A los animales se les observa desde lejos y no se les da comida.', explain_en: 'Animals are observed from a distance and are never fed.'
    }),
    question('lapiz', 'short', '¿Con qué escribes para que las notas no se corran si se mojan?', 'What do you write with so your notes don’t run if they get wet?', {
        accepted: ['lápiz', 'pencil', 'un lápiz', 'con lápiz', 'lápiz de grafito', 'grafito', 'a pencil', 'graphite pencil', 'a graphite pencil', 'graphite'],
        explain_es: 'El lápiz de grafito no se corre si se moja, a diferencia de muchas tintas.', explain_en: 'A graphite pencil doesn’t run when it gets wet, unlike many inks.'
    }),
    question('tormenta', 'single', 'Empieza una tormenta eléctrica a mitad del recorrido. ¿Qué haces?', 'A thunderstorm starts halfway along the route. What do you do?', {
        options: [option('a', 'Terminar rápido lo que falta', 'Quickly finish what’s left'), option('b', 'Regresar', 'Turn back', true), option('c', 'Esperar a que pase y seguir', 'Wait for it to pass and carry on')],
        explain_es: 'La observación puede esperar a otro día.', explain_en: 'The observation can wait for another day.'
    })
];
const SURVEY = [
    question('seguridad', 'scale', '¿Qué tanta seguridad sientes para empezar tu cuaderno de campo?', 'How confident do you feel about starting your field notebook?', { points: 0, required: true, low_es: 'Poca', low_en: 'Not very', high_es: 'Mucha', high_en: 'Very' }),
    question('dificil', 'single', '¿Qué parte te cuesta más?', 'Which part is hardest for you?', {
        points: 0, required: true, options: [option('a', 'Escribir el contexto', 'Writing the context'), option('b', 'Separar lo que veo de lo que supongo', 'Separating what I see from what I assume'), option('c', 'Dibujar un croquis', 'Drawing a sketch'), option('d', 'Hacerme una pregunta', 'Coming up with a question')]
    }),
    question('pregunta', 'open', 'Escribe una pregunta que puedas responder con una observación corta.', 'Write a question you can answer with a short observation.', { points: 0, required: true })
];
const assignment = (id, position, days, extra) => ({
    id, course_id: COURSE, lesson_id: null, lesson: null, position, status: 'published', instructions_es: '', instructions_en: '', due_kind: 'none', due_on: null, due_days: null, accept_late: 1, attempts: null, pass_grade: null,
    show_answers: 'exhausted', allow_text: 0, allow_files: 0, file_types: [], questions: [], rubric: [], questions_version: 1, sample: { published: 8, due: days }, ...extra
});
// Los puntos de Luis salen de calificar sus respuestas, como en una entrega de verdad.
const LUIS = { contexto: 'a', lluvia: true, mochila: ['a', 'c', 'd'], lapiz: 'lápiz', tormenta: 'b' };
const examples = () => ({
    assignments: [
        assignment('demo-w1', 1, 3, {
            kind: 'quiz', lesson_id: `${COURSE}-2`, lesson: 2, attempts: 3, pass_grade: 70, questions: QUIZ, title_es: 'Ejemplo: quiz del cuaderno de campo', title_en: 'Example: field notebook quiz',
            instructions_es: 'Cinco preguntas sobre las dos clases. Si dudas en alguna, vuelve a la clase antes de responder.', instructions_en: 'Five questions about the two lessons. If you’re unsure about one, go back to the lesson before you answer.'
        }),
        assignment('demo-w2', 2, 6, {
            kind: 'written', lesson_id: `${COURSE}-2`, lesson: 2, allow_text: 1, allow_files: 1, title_es: 'Ejemplo: tu primera página', title_en: 'Example: your first page',
            instructions_es: 'Haz una salida corta cerca de tu casa y llena la primera página de tu cuaderno.\n\n1. Empieza por el contexto: fecha, hora, lugar y clima.\n2. Separa lo que ves de lo que supones.\n3. Agrega un croquis, aunque sea sencillo.\n4. Cierra con una pregunta para la próxima visita.\n\nEscríbela aquí o sube una foto de la página.',
            instructions_en: 'Take a short outing near your home and fill the first page of your notebook.\n\n1. Start with the context: date, time, place and weather.\n2. Separate what you see from what you assume.\n3. Add a sketch, even a simple one.\n4. End with a question for your next visit.\n\nWrite it here or upload a photo of the page.'
        }),
        assignment('demo-w3', 3, null, {
            kind: 'questionnaire', questions: SURVEY, title_es: 'Ejemplo: cómo te sientes con tu cuaderno', title_en: 'Example: how you feel about your notebook',
            instructions_es: 'No lleva nota. Tus respuestas nos ayudan a saber qué explicar mejor.', instructions_en: 'It isn’t graded. Your answers help us know what to explain better.'
        })
    ],
    submissions: [
        { id: 'demo-s1', assignment_id: 'demo-w1', user_id: 'demo-u2', number: 'SW-EJEMPLO-1', status: 'graded', answers: LUIS, questions: QUIZ, points: gradeAnswers(QUIZ, LUIS).points, max_points: 6, grade: gradeAnswers(QUIZ, LUIS).grade, sample: { submitted: 3 } },
        {
            id: 'demo-s2', assignment_id: 'demo-w2', user_id: 'demo-u1', number: 'SW-EJEMPLO-2', status: 'submitted', answers: {}, questions: [], max_points: 100, sample: { submitted: 2 },
            body: 'Contexto: sábado, 7:15 a. m., en el jardín de mi casa. Nublado y sin viento. Salí sin compañía, para practicar.\n\nLo que veo: el suelo está húmedo y hay charcos en la parte baja. Hay hojas caídas junto al muro.\n\nLo que supongo: llovió durante la noche.\n\nMi pregunta: ¿siguen los charcos en la parte baja si no llueve en tres días?',
            body_en: 'Context: Saturday, 7:15 a.m., in my garden. Cloudy, no wind. I went on my own, to practice.\n\nWhat I see: the ground is damp and there are puddles in the low part. There are fallen leaves next to the wall.\n\nWhat I assume: it rained overnight.\n\nMy question: are the puddles in the low part still there after three days without rain?'
        },
        {
            id: 'demo-s3', assignment_id: 'demo-w3', user_id: 'demo-u2', number: 'SW-EJEMPLO-3', status: 'submitted', questions: SURVEY, max_points: null, sample: { submitted: 1 },
            answers: { seguridad: 4, dificil: 'b', pregunta: '¿A qué hora llega el sol a la entrada del sendero?' }, answers_en: { seguridad: 4, dificil: 'b', pregunta: 'What time does the sun reach the start of the trail?' }
        }
    ].map((row) => ({ attempt: 1, body: '', marks: {}, points: null, grade: null, feedback: '', client_id: null, late: 0, graded_at: null, graded_by: null, ...row })),
    files: []
});

// Las fechas de los ejemplos cuentan desde hoy, para que nunca se vean vencidos. Al cambiar uno (`settle`) sus fechas quedan fijas.
function dated(data) {
    const today = schoolDay(new Date().toISOString());
    const at = (days, hour) => `${addDays(today, -days)}T${hour}:00.000Z`;
    for (const row of data.assignments) if (row.sample) Object.assign(row, { published_at: at(row.sample.published, '16:00'), created_at: at(row.sample.published, '16:00'), updated_at: at(row.sample.published, '16:00'), ...(row.sample.due ? { due_kind: 'date', due_on: addDays(today, row.sample.due) } : {}) });
    for (const row of data.submissions) if (row.sample) { const sent = at(row.sample.submitted, '15:20'); Object.assign(row, { submitted_at: sent, created_at: sent, updated_at: sent, graded_at: row.status === 'graded' ? sent : null }); }
    return data;
}
export const settle = (row) => { delete row.sample; return row; };

// ---------- Lo guardado ----------

let memory = null; // solo si el navegador no deja guardar (lleno o sin almacenamiento): dura lo que la página
export function readDemoWork() {
    let data = memory && structuredClone(memory);
    try { data ??= JSON.parse(localStorage.getItem(DEMO_WORK_KEY)); } catch { /* sin almacenamiento */ }
    data ??= examples();
    data.assignments ??= [];
    data.submissions ??= [];
    data.files ??= [];
    return dated(data);
}

// Cambia lo guardado con `edit(data)` y devuelve su respuesta. Siempre parte de lo último: la otra pestaña pudo escribir hace un
// momento. Los archivos que ya no usa ninguna entrega se borran.
export function changeDemoWork(edit) {
    const data = readDemoWork();
    const before = new Set(data.files.map((file) => file.key));
    const result = edit(data);
    const submissions = new Set(data.submissions.map((row) => row.id));
    data.files = data.files.filter((file) => submissions.has(file.submission_id));
    for (const file of data.files) before.delete(file.key);
    try { localStorage.setItem(DEMO_WORK_KEY, JSON.stringify(data)); memory = null; } catch { memory = structuredClone(data); }
    for (const key of before) blobs.remove(key);
    return result;
}
// Vuelve a los ejemplos del principio y borra los archivos.
export function resetDemoWork() {
    changeDemoWork((data) => Object.assign(data, examples()));
    try { localStorage.removeItem(DEMO_WORK_KEY); } catch { /* sin almacenamiento */ }
}
export const onDemoWork = (listener) => addEventListener('storage', ({ key }) => { if (key === DEMO_WORK_KEY || key === null) listener(); });

// Contenido de los archivos. Si el navegador no deja guardarlos, duran lo que la página.
const opened = new Map();
const database = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('solara-demo-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});
async function files(mode, act) {
    const db = await database();
    try {
        return await new Promise((resolve, reject) => {
            const turn = db.transaction('files', mode);
            const request = act(turn.objectStore('files'));
            turn.oncomplete = () => resolve(request.result);
            turn.onerror = turn.onabort = () => reject(turn.error);
        });
    } finally { db.close(); }
}
const blobs = {
    async save(key, blob) { opened.set(key, blob); try { await files('readwrite', (store) => store.put(blob, key)); } catch { /* queda en esta página */ } },
    async find(key) { try { return opened.get(key) ?? await files('readonly', (store) => store.get(key)); } catch { return null; } },
    async remove(key) { opened.delete(key); try { await files('readwrite', (store) => store.delete(key)); } catch { /* no estaba */ } }
};
// { name, blob }, o null si el archivo ya no está en este navegador.
export async function demoFile(id) {
    const file = readDemoWork().files.find((item) => item.id === id);
    const blob = file && await blobs.find(file.key);
    return blob ? { name: file.name, blob } : null;
}

// ---------- Lo que hace quien estudia ----------
// Las mismas respuestas que server/src/services/CourseWorkService.js. `who`: { id, courses: Map(curso → { granted, opens }) }, con los
// cursos que tiene y ya abrieron.

function fail(status, [es, en], { code, ...details } = {}) {
    throw Object.assign(new Error(english() ? en : es), { status, code: code ?? { 400: 'bad_request', 404: 'not_found', 409: 'conflict' }[status], details });
}
const because = (status, code, details) => fail(status, PROBLEMS[code], { reason: code, ...details });
const rowsOf = (data, id, user) => data.submissions.filter((row) => row.assignment_id === id && row.user_id === user).sort((a, b) => a.attempt - b.attempt);
const filesOf = (data) => (id) => data.files.filter((file) => file.submission_id === id);

function open(data, who, id, work = false) {
    const row = data.assignments.find((item) => item.id === id);
    const course = who.courses.get(row?.course_id);
    const rows = rowsOf(data, id, who.id);
    if (!course || !(row.status === 'published' || (row.status === 'archived' && rows.some((item) => item.status !== 'draft')))) fail(404, ['Tarea no encontrada.', 'Assignment not found.']);
    const progress = progressOf(row, rows, course);
    if (work && !progress.can) because(409, progress.reason);
    return { row, rows, progress };
}
const detail = (data, who, id) => { const { row, progress } = open(data, who, id); return detailView(row, progress, { lesson: row.lesson, filesOf: filesOf(data) }); };
function draftOf(data, who, { row, rows, progress }) {
    if (progress.draft) return progress.draft;
    const now = new Date().toISOString();
    // Cambiar algo entregado empieza con lo que ya tenía; un quiz, en blanco.
    const last = row.kind === 'quiz' ? null : progress.last;
    const draft = {
        id: newId(), assignment_id: row.id, user_id: who.id, attempt: (rows.at(-1)?.attempt ?? 0) + 1, status: 'draft', answers: { ...last?.answers }, body: last?.body ?? '', questions: null, marks: {}, points: null, max_points: null, grade: null,
        feedback: '', number: null, client_id: null, late: 0, submitted_at: null, graded_at: null, graded_by: null, created_at: now, updated_at: now
    };
    data.submissions.push(draft);
    if (last) data.files.push(...filesOf(data)(last.id).map((file) => ({ ...file, id: newId(), submission_id: draft.id })));
    return draft;
}
function draftAnswer(data, who, id) {
    const { row, progress } = open(data, who, id);
    return { assignment: summaryView(row, progress, { lesson: row.lesson }), draft: draftView(progress.draft, progress.draft ? filesOf(data)(progress.draft.id) : []) };
}
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const workingOn = (progress) => progress.draft?.attempt ?? (progress.last?.attempt ?? 0) + 1;
const delivered = () => fail(409, ['Esta tarea ya se entregó desde otra pestaña u otro dispositivo. Vuelve a abrirla para ver cómo quedó.', 'This assignment was already submitted from another tab or device. Open it again to see how it looks.'], { reason: 'delivered' });
const receipt = () => `SW-DEMO-${[...crypto.getRandomValues(new Uint8Array(6))].map((byte) => LETTERS[byte % LETTERS.length]).join('')}`;

export const demoStudentWork = {
    async list(who) {
        const data = readDemoWork();
        const assignments = data.assignments.filter((row) => who.courses.has(row.course_id) && (row.status === 'published' || (row.status === 'archived' && rowsOf(data, row.id, who.id).some((item) => item.status !== 'draft'))))
            .map((row) => summaryView(row, progressOf(row, rowsOf(data, row.id, who.id), who.courses.get(row.course_id)), { lesson: row.lesson })).sort(byDue);
        return { assignments, pending: assignments.filter((item) => item.pending).length, staff: false };
    },
    async detail(who, id) { return detail(readDemoWork(), who, id); },
    async saveDraft(who, id, { answers = null, text = null, attempt = null }) {
        return changeDemoWork((data) => {
            const work = open(data, who, id, true);
            if (attempt && attempt !== workingOn(work.progress)) delivered();
            const draft = draftOf(data, who, work);
            if (answers) draft.answers = cleanAnswers(work.row.questions, answers);
            if (text !== null && work.row.allow_text) draft.body = cleanText(text);
            draft.updated_at = new Date().toISOString();
            return draftAnswer(data, who, id);
        });
    },
    async addFile(who, id, file) {
        const { row } = open(readDemoWork(), who, id, true);
        const known = cleanFileName(file.name);
        const check = (count) => { const problem = row.allow_files ? fileProblem(file, row, count) : 'file_type'; if (problem) because(400, problem, { field: 'file' }); };
        check(0);
        const key = newId();
        await blobs.save(key, file);
        try {
            return changeDemoWork((data) => {
                const draft = draftOf(data, who, open(data, who, id, true));
                check(filesOf(data)(draft.id).length);
                const saved = { id: newId(), submission_id: draft.id, key, name: known.name, content_type: FILE_TYPES[known.ext].type, size: file.size, created_at: new Date().toISOString() };
                data.files.push(saved);
                return { ...draftAnswer(data, who, id), file: fileView(saved) };
            });
        } catch (error) { blobs.remove(key); throw error; }
    },
    async removeFile(who, id, fileId) {
        return changeDemoWork((data) => {
            const file = data.files.find((item) => item.id === fileId);
            const draft = draftOf(data, who, open(data, who, id, true));
            if (!file || !data.files.some((item) => item.submission_id === draft.id && item.key === file.key)) fail(404, ['Archivo no encontrado.', 'File not found.']);
            data.files = data.files.filter((item) => !(item.submission_id === draft.id && item.key === file.key));
            return draftAnswer(data, who, id);
        });
    },
    async submit(who, id, { answers = null, text = null, client_id: clientId, attempt = null, questions_version: version = null }) {
        return changeDemoWork((data) => {
            const work = open(data, who, id);
            const repeated = work.rows.find((row) => row.client_id === clientId);
            if (repeated) return { ...detail(data, who, id), submission: repeated.id, repeated: true };
            if (!work.progress.can) because(409, work.progress.reason);
            const { row, progress } = work;
            if (attempt && attempt !== workingOn(progress)) delivered();
            if (hasQuestions(row.kind) && version && version !== row.questions_version) fail(409, ['El equipo cambió las preguntas mientras respondías. Revisa tus respuestas y entrega otra vez.', 'The team changed the questions while you were answering. Check your answers and submit again.'], { code: 'questions_changed' });
            const draft = draftOf(data, who, work);
            const next = { answers: answers ? cleanAnswers(row.questions, answers) : draft.answers, body: text === null || !row.allow_text ? draft.body : cleanText(text) };
            const problem = deliveryProblem(row, { ...next, files: filesOf(data)(draft.id).length });
            if (problem) because(400, problem.code, problem.questions ? { questions: problem.questions } : {});
            const now = new Date().toISOString();
            const result = row.kind === 'quiz' ? gradeAnswers(row.questions, next.answers) : null;
            const graded = Boolean(result) && !result.pending.length;
            Object.assign(draft, next, {
                status: graded ? 'graded' : 'submitted', questions: row.questions, points: graded ? result.points : null, max_points: maxPoints(row), grade: result?.grade ?? null, number: receipt(), client_id: clientId,
                late: progress.last?.status === 'returned' ? progress.last.late : Number(isPast(progress.due_on)), submitted_at: now, graded_at: graded ? now : null, updated_at: now
            });
            if (row.kind !== 'quiz') data.submissions = data.submissions.filter((item) => item === draft || !(item.assignment_id === id && item.user_id === who.id && item.status === 'submitted'));
            return { ...detail(data, who, id), submission: draft.id, repeated: false };
        });
    },
    file: demoFile
};

// Lo que la campana de la demostración avisa de las tareas (campus-inbox-demo.js), con los mismos textos que el servidor.
// `titles(id)`: { es, en } del curso.
export function demoWorkNotices(who, titles) {
    const data = readDemoWork();
    const tomorrow = addDays(schoolDay(new Date().toISOString()), 1);
    const link = (row) => `#assignment/${row.id}`;
    return data.assignments.filter((row) => row.status === 'published' && who.courses.has(row.course_id)).flatMap((row) => {
        const rows = rowsOf(data, row.id, who.id);
        const notices = [];
        const base = { link: link(row), course: row.course_id };
        if (row.announced_at) notices.push({ ...base, id: `tarea:${row.id}`, kind: 'assignment', date: row.announced_at, titleEs: `Tarea nueva en «${titles(row.course_id).es}»`, titleEn: `New assignment in “${titles(row.course_id).en}”`, bodyEs: row.title_es, bodyEn: row.title_en });
        const progress = progressOf(row, rows, who.courses.get(row.course_id));
        if (progress.due_on === tomorrow && !progress.used) notices.push({ ...base, id: `vence:${row.id}:${tomorrow}`, kind: 'assignment_due', date: null, titleEs: `«${row.title_es}» vence mañana`, titleEn: `“${row.title_en}” is due tomorrow`, bodyEs: 'Todavía no la entregas.', bodyEn: 'You have not submitted it yet.' });
        // Lo que revisó el equipo; un quiz que se calificó solo no avisa.
        for (const sent of rows.filter((item) => item.graded_by)) {
            const back = sent.status === 'returned';
            const scored = sent.grade !== null;
            notices.push({
                ...base, id: `revision:${sent.id}:${sent.graded_at}`, kind: back ? 'assignment_returned' : 'assignment_graded', date: sent.graded_at,
                titleEs: back ? `Te devolvimos «${row.title_es}» para corregir` : scored ? `Calificamos «${row.title_es}»` : `Leímos «${row.title_es}»`, titleEn: back ? `“${row.title_en}” was returned for changes` : scored ? `“${row.title_en}” has been graded` : `We read “${row.title_en}”`,
                bodyEs: back ? 'Lee el comentario del equipo, haz los cambios y entrégala de nuevo.' : [scored && `Nota: ${sent.grade} de 100.`, sent.feedback && 'El equipo te dejó un comentario.'].filter(Boolean).join(' ') || 'Gracias por tus respuestas.',
                bodyEn: back ? 'Read the team’s comment, make the changes and submit it again.' : [scored && `Grade: ${sent.grade} out of 100.`, sent.feedback && 'The team left you a comment.'].filter(Boolean).join(' ') || 'Thank you for your answers.'
            });
        }
        return notices;
    });
}
