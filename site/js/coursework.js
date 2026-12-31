// Tareas de los cursos en el campus: la lista, la tarea abierta con su borrador, los archivos y la entrega. No dibuja nada: las
// pantallas leen `work` y la tarea que devuelve `openTask`, y se enteran de cada cambio con `onWork`. Con servidor usa
// /api/me/assignments; en la demostración, demo-coursework.js, con las mismas respuestas.
import { backend, account, demoAccount, findCourse, englishCourses, saleState } from './data.js';
import { api, beforeLogout, WORK_DRAFTS } from './backend.js';
import { ownedIds, purchases } from './entitlements.js';
import { campCourses } from './campus-space.js';
import { addDates, datesChanged } from './campus-dates.js';
import { saveFile, saveLink } from './save-file.js';
import { demoStudentWork, onDemoWork } from './demo-coursework.js';
import { KINDS, byDue, countWords, fileProblem, problemText } from './coursework-rules.js';

const tr = (es, en) => (document.documentElement.lang === 'en' ? en : es);
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const work = {
    phase: 'idle', // idle, loading, ready, failed
    problem: '',   // por qué no se pudo cargar
    list: [],      // todas las tareas de sus cursos, primero la que vence antes (summaryView en coursework-rules.js)
    staff: false   // es del equipo: ve las tareas, pero no entrega
};

// `run({ id })`: cambió esa tarea abierta o, con `id` null, la lista. Devuelve la función que deja de escuchar.
const listeners = new Set();
export function onWork(run) { listeners.add(run); return () => listeners.delete(run); }
const tell = (id = null) => { for (const run of [...listeners]) run({ id }); };

// ---------- De dónde salen ----------

const path = (id, rest = '') => `/api/me/assignments/${encodeURIComponent(id)}${rest}`;
const offline = () => tr('No hay conexión. Revisa tu internet e inténtalo de nuevo.', 'You are offline. Check your internet and try again.');
const failure = (message, details) => Object.assign(new Error(message), details);

// `fetch` no dice cuánto va de una subida: por eso XMLHttpRequest. `signal` la cancela.
const send = (id, file, { onProgress, signal }) => new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    request.open('POST', path(id, `/files?filename=${encodeURIComponent(file.name)}`));
    request.responseType = 'json';
    for (const [name, value] of Object.entries({ 'X-Solara': '1', 'X-Solara-Language': tr('es', 'en'), ...(account.user ? { 'X-Solara-Account': account.user.id } : {}), 'Content-Type': 'application/octet-stream' })) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
        const { error } = request.response ?? {};
        if (request.status >= 200 && request.status < 300 && request.response) resolve(request.response);
        else reject(failure(error?.message ?? tr('No pudimos subir el archivo. Inténtalo de nuevo.', 'We couldn’t upload the file. Please try again.'), { status: request.status, code: error?.code, details: error?.details }));
    };
    request.onerror = () => reject(failure(offline(), { status: 0 }));
    request.onabort = () => reject(failure('', { cancelled: true }));
    request.onloadend = () => signal.removeEventListener('abort', stop);
    signal.addEventListener('abort', stop);
    request.send(file);
});
const server = {
    list: () => api('GET', '/api/me/assignments', undefined, { timeout: 15_000 }),
    detail: (id) => api('GET', path(id), undefined, { timeout: 15_000 }),
    saveDraft: (id, body, options) => api('PUT', path(id, '/draft'), body, { timeout: 20_000, ...options }),
    addFile: send,
    removeFile: (id, file) => api('DELETE', path(id, `/files/${encodeURIComponent(file)}`), undefined, { timeout: 20_000 }),
    submit: (id, body) => api('POST', path(id, '/submit'), body, { timeout: 30_000 })
};

// Quién es en la demostración y qué cursos tiene abiertos: el mismo acceso que ve el resto del campus (entitlements.js).
export function demoStudent() {
    const bought = new Map(purchases().map((row) => [row.course, row.date]));
    const open = [...ownedIds()].filter((id) => findCourse(id) && saleState(findCourse(id)) !== 'presale');
    return { id: demoAccount.id, courses: new Map(open.map((id) => [id, { granted: `${bought.get(id) ?? demoAccount.memberSince}T18:00:00.000Z`, opens: null }])) };
}
const demo = {
    list: () => demoStudentWork.list(demoStudent()),
    detail: (id) => demoStudentWork.detail(demoStudent(), id),
    saveDraft: (id, body) => demoStudentWork.saveDraft(demoStudent(), id, body),
    async addFile(id, file, { onProgress, signal }) {
        const result = await demoStudentWork.addFile(demoStudent(), id, file);
        onProgress(1);
        if (!signal.aborted) return result;
        await demoStudentWork.removeFile(demoStudent(), id, result.file.id);
        throw failure('', { cancelled: true });
    },
    removeFile: (id, file) => demoStudentWork.removeFile(demoStudent(), id, file),
    submit: (id, body) => demoStudentWork.submit(demoStudent(), id, body)
};
const source = backend ? server : demo;

// ---------- La lista ----------

let loading = null;
let loadedAt = 0;
export function loadWork() {
    if (backend && (!account.user || account.user.waiting)) return Promise.resolve();
    loading ??= (async () => {
        if (work.phase !== 'ready') { work.phase = 'loading'; tell(); }
        try {
            const { assignments, staff = false } = await source.list();
            Object.assign(work, { phase: 'ready', problem: '', list: assignments ?? [], staff });
            loadedAt = Date.now();
        } catch (error) {
            // Con una lista ya a la vista, una falla de un momento no la quita.
            if (work.phase !== 'ready') Object.assign(work, { phase: 'failed', problem: error.message });
        }
        loading = null;
        tell();
        datesChanged();
    })();
    return loading;
}
function keep(item) {
    if (JSON.stringify(work.list.find((row) => row.id === item.id)) === JSON.stringify(item)) return;
    work.list = [...work.list.filter((row) => row.id !== item.id), item].sort(byDue);
    tell();
    datesChanged();
}

// En el campus de un equipo, solo las de los cursos que asignó la organización; en el personal, todas.
export const workHere = () => { const own = campCourses(); return own ? work.list.filter((item) => own.includes(item.course)) : work.list; };
export const pendingWork = () => workHere().filter((item) => item.pending);
// Las de un curso, en el orden del curso. `lesson`: las que van después de esa clase; null, las que no van con ninguna.
export const courseWork = (course, lesson) => work.list.filter((item) => item.course === course && (lesson === undefined || item.lesson === lesson)).sort((a, b) => a.position - b.position);
// Cuántas hay de cada tipo en un curso y cuántas ya entregó: [{ kind, total, done }], solo los tipos que tiene.
export const courseSections = (course) => KINDS.map((kind) => { const own = courseWork(course).filter((item) => item.kind === kind); return { kind, total: own.length, done: own.filter((item) => item.submittedAt).length }; }).filter((section) => section.total);
// Exámenes: los quizzes publicados. Hay que aprobarlos todos (o entregarlos calificados, si no piden nota mínima) para el certificado.
export const examsLeft = (course) => courseWork(course).filter((item) => item.kind === 'quiz' && (item.state !== 'graded' || item.passed === false));
export const titleOf = (item) => tr(item.titleEs, item.titleEn);
export const courseTitle = (id) => { const course = findCourse(id); return tr(course?.title, englishCourses[id]?.[0] ?? course?.title) ?? id; };

// ---------- Copia de lo escrito ----------
// Cada cambio se guarda al momento en este navegador y, un poco después, en la cuenta. La copia se borra cuando la cuenta lo
// confirmó: sin conexión, con la sesión vencida o si se cierra la página, sigue aquí. Es de una sola persona.

const owner = () => account.user?.id ?? 'demo';
let unsaved = {}; // sin almacenamiento, dura lo que la página
function copies() {
    try {
        const saved = JSON.parse(localStorage.getItem(WORK_DRAFTS));
        return saved?.owner === owner() ? saved.items : {};
    } catch { return unsaved; }
}
function keepCopy(id, copy) {
    if (backend && !account.user) return; // con la sesión cerrada no se vuelve a dejar el texto
    const items = { ...copies() };
    if (copy) items[id] = copy; else delete items[id];
    unsaved = items;
    try {
        if (Object.keys(items).length) localStorage.setItem(WORK_DRAFTS, JSON.stringify({ owner: owner(), items })); else localStorage.removeItem(WORK_DRAFTS);
    } catch { /* lleno o sin almacenamiento: queda en la cuenta al guardar */ }
}

// ---------- La tarea abierta ----------

const tasks = new Map();
export const taskOf = (id) => tasks.get(id) ?? null;

// Pone lo que mandó el servidor. Lo que la persona escribió y todavía no se guarda no se toca.
function receive(task, { assignment, draft, submissions, preview }) {
    const last = submissions[0] ?? null;
    // Al cambiar algo entregado que no es un quiz se parte de lo que ya tenía.
    const start = draft ?? (assignment.kind !== 'quiz' && last ? last : null);
    Object.assign(task, { assignment, draft, submissions, preview, files: start?.files ?? [], attempt: draft?.attempt ?? (last?.attempt ?? 0) + 1, savedAt: draft?.updatedAt ?? null });
    if (!task.dirty) Object.assign(task, { answers: { ...start?.answers }, text: start?.text ?? '' });
}

// Abre una tarea y la deja en memoria. Si falla, lanza el error con `message` listo para mostrar (404: ya no existe).
export async function openTask(id) {
    const detail = await source.detail(id);
    let task = tasks.get(id);
    if (!task) {
        task = {
            id, assignment: null, draft: null, submissions: [], preview: false, attempt: 1,
            answers: {}, text: '', files: [],           // lo que está a la vista para editar
            uploads: [],                                 // subiéndose o que no se pudieron subir: { id, name, size, state: 'sending' | 'failed', progress, error }
            state: 'saved', problem: '', savedAt: null,  // borrador: saved, waiting (falta guardar), saving, failed (se reintenta solo), stopped (no se puede guardar)
            submitting: false, dirty: false
        };
        tasks.set(id, task);
        receive(task, detail);
        const copy = copies()[id];
        // Lo de este navegador vale si es del mismo intento y nadie guardó algo más nuevo desde otro dispositivo.
        if (copy && detail.assignment.canWork && !detail.preview && copy.attempt === task.attempt && !(task.savedAt > copy.at)) {
            Object.assign(task, { answers: copy.answers, text: copy.text, clientId: copy.clientId, dirty: true, state: 'waiting' });
            later(task, 0);
        } else if (copy) keepCopy(id, null);
    } else receive(task, detail);
    if (!detail.preview) keep(summary(detail.assignment));
    tell(id);
    return task;
}
// La ficha trae todo lo de la lista y algo más: en la lista se guarda solo lo suyo.
const summary = ({ instructionsEs, instructionsEn, allowText, allowFiles, fileTypes, maxFiles, maxFileSize, showAnswers, questionsVersion, questionList, ...item }) => item;

// Al salir de la pantalla: guarda lo que falte y la suelta. Si no se pudo guardar o algo sigue subiendo, continúa por su cuenta.
export async function closeTask(id) {
    const task = tasks.get(id);
    if (!task) return;
    await flushTask(task);
    if (!task.uploads.some((item) => item.state === 'sending') && !task.dirty && !task.submitting && tasks.get(id) === task) tasks.delete(id);
}

// Lo que se escribe o se marca. `answers`: { id de la pregunta: respuesta }, solo las que cambian; undefined o '' la quita.
export function write(id, { answers, text }) {
    const task = tasks.get(id);
    if (!task || task.submitting || task.preview || !task.assignment.canWork) return;
    if (answers) for (const [question, answer] of Object.entries(answers)) { if (answer === undefined || answer === '' || (Array.isArray(answer) && !answer.length)) delete task.answers[question]; else task.answers[question] = answer; }
    if (text !== undefined) task.text = text;
    Object.assign(task, { dirty: true, state: 'waiting', turn: (task.turn ?? 0) + 1 });
    copyOf(task);
    later(task);
    tell(id);
}
const copyOf = (task) => keepCopy(task.id, { answers: task.answers, text: task.text, attempt: task.attempt, clientId: task.clientId, at: new Date().toISOString() });
export const words = (task) => countWords(task.text);

const WAITS = [5_000, 15_000, 30_000, 60_000];
function later(task, delay = 1500) {
    clearTimeout(task.timer);
    task.timer = setTimeout(() => save(task), delay);
}
// De uno en uno. Verdadero si todo lo escrito quedó en la cuenta.
function save(task, options) {
    clearTimeout(task.timer);
    if (!task.dirty) return Promise.resolve(true);
    task.saving ??= (async () => {
        const turn = task.turn;
        Object.assign(task, { state: 'saving' });
        tell(task.id);
        try {
            const { assignment, draft } = await source.saveDraft(task.id, { answers: task.answers, text: task.text, attempt: task.attempt }, options);
            Object.assign(task, { failures: 0, problem: '', draft, attempt: draft.attempt, savedAt: draft.updatedAt, files: draft.files });
            Object.assign(task.assignment, assignment);
            keep(assignment);
            if (task.turn === turn) { Object.assign(task, { dirty: false, state: 'saved' }); keepCopy(task.id, null); } else { task.state = 'waiting'; later(task); }
        } catch (error) {
            Object.assign(task, { problem: error.message, problemStatus: error.status ?? 0 });
            // Ya no se recibe (se entregó en otra pestaña, se calificó, cerró) o el texto no es válido: insistir no cambia nada.
            const stopped = error.status >= 400 && error.status < 500 && ![401, 429].includes(error.status);
            task.state = stopped ? 'stopped' : 'failed';
            if (!stopped) { task.failures = (task.failures ?? 0) + 1; later(task, WAITS[Math.min(task.failures, WAITS.length) - 1]); }
        }
        task.saving = null;
        tell(task.id);
        return !task.dirty;
    })();
    return task.saving;
}
// Espera lo que se está guardando y guarda lo que se escribió mientras tanto.
async function flushTask(task) {
    if (task.submitting) return false;
    if (task.saving) await task.saving;
    return task.dirty ? save(task) : true;
}
export const retrySave = (id) => { const task = tasks.get(id); return task ? flushTask(task) : Promise.resolve(true); };
const flushAll = async () => (await Promise.all([...tasks.values()].map(flushTask))).every(Boolean) && !Object.keys(copies()).length;

// ---------- Archivos ----------

// Empieza a subir varios, de uno en uno. Los que no se pueden subir quedan en `uploads` con su motivo.
export function addFiles(id, files) {
    const task = tasks.get(id);
    if (!task || task.submitting || !task.assignment.canWork || !task.assignment.allowFiles) return;
    for (const file of files) {
        const count = task.files.length + task.uploads.filter((item) => item.state === 'sending').length;
        const problem = fileProblem(file, { file_types: task.assignment.fileTypes }, count);
        const item = { id: newId(), name: file.name, size: file.size, state: problem ? 'failed' : 'sending', progress: 0, error: problem ? problemText(problem, tr('es', 'en')) : '', canRetry: false, file };
        task.uploads.push(item);
        if (!problem) upload(task, item);
    }
    tell(id);
}
function upload(task, item) {
    item.control = new AbortController();
    task.queue = (task.queue ?? Promise.resolve()).then(async () => {
        try {
            if (item.control.signal.aborted) return;
            // Primero lo escrito: así el borrador que crea el archivo ya lo tiene.
            await flushTask(task);
            const { assignment, draft } = await source.addFile(task.id, item.file, { signal: item.control.signal, onProgress: (part) => { item.progress = part; tell(task.id); } });
            Object.assign(task, { draft, attempt: draft.attempt, files: draft.files, savedAt: draft.updatedAt });
            Object.assign(task.assignment, assignment);
            task.uploads = task.uploads.filter((entry) => entry !== item);
            keep(assignment);
        } catch (error) {
            if (error.cancelled) task.uploads = task.uploads.filter((entry) => entry !== item);
            // Lo que rechazó el servidor por el archivo no cambia al repetirlo.
            else Object.assign(item, { state: 'failed', error: error.message, canRetry: error.status !== 400 && error.status !== 413 });
        }
        tell(task.id);
    });
}
// Cancela una subida o quita de la lista una que falló.
export function cancelUpload(id, uploadId) {
    const task = tasks.get(id);
    const item = task?.uploads.find((entry) => entry.id === uploadId);
    if (!item) return;
    item.control?.abort();
    task.uploads = task.uploads.filter((entry) => entry !== item);
    tell(id);
}
export function retryUpload(id, uploadId) {
    const task = tasks.get(id);
    const item = task?.uploads.find((entry) => entry.id === uploadId);
    if (item?.state !== 'failed' || !item.canRetry) return;
    Object.assign(item, { state: 'sending', progress: 0, error: '' });
    upload(task, item);
    tell(id);
}
export async function removeFile(id, fileId) {
    const task = tasks.get(id);
    if (!task) return;
    await flushTask(task);
    const { assignment, draft } = await source.removeFile(id, fileId);
    Object.assign(task, { draft, attempt: draft.attempt, files: draft.files, savedAt: draft.updatedAt });
    Object.assign(task.assignment, assignment);
    keep(assignment);
    tell(id);
}
// Un archivo suyo, del borrador o ya entregado: { id, name }. Falso si ya no está (en la demostración vive en este navegador).
export async function downloadFile({ id, name }) {
    if (backend) { saveLink(`/api/submission-files/${encodeURIComponent(id)}`, name); return true; }
    const file = await demoStudentWork.file(id);
    if (file) saveFile(file.blob, file.name);
    return Boolean(file);
}

// Dirección para mostrar una foto suya. Lanza un error si ya no está.
export async function fileUrl(id) {
    if (backend) return `/api/submission-files/${encodeURIComponent(id)}`;
    const file = await demoStudentWork.file(id);
    if (!file) throw failure('', { status: 404 });
    return URL.createObjectURL(file.blob);
}

// ---------- Entregar ----------

// Entrega lo que está a la vista. Un doble clic devuelve la misma promesa; repetir después de una falla de conexión no entrega dos
// veces, porque el envío lleva siempre la misma clave. Devuelve la entrega ({ number, submittedAt, grade… }) o lanza el error:
// `details.reason` es un código de PROBLEMS y `details.questions`, las preguntas que faltan.
export function submitTask(id) {
    const task = tasks.get(id);
    if (!task) return Promise.reject(failure(tr('Vuelve a abrir la tarea.', 'Open the assignment again.'), { status: 404 }));
    task.sending ??= deliver(task).finally(() => { task.sending = null; });
    return task.sending;
}
async function deliver(task) {
    if (task.uploads.some((item) => item.state === 'sending')) throw failure(tr('Espera a que terminen de subir tus archivos.', 'Wait for your files to finish uploading.'), { status: 0, code: 'uploading' });
    clearTimeout(task.timer);
    task.submitting = true;
    task.clientId ??= newId();
    copyOf(task);
    tell(task.id);
    try {
        // Un guardado que llegara después de entregar dejaría un borrador que nadie empezó.
        if (task.saving) await task.saving;
        clearTimeout(task.timer);
        const { assignment } = task;
        const result = await source.submit(task.id, { client_id: task.clientId, answers: task.answers, text: task.text, attempt: task.attempt, questions_version: assignment.questionsVersion });
        Object.assign(task, { dirty: false, state: 'saved', problem: '', clientId: undefined, failures: 0 });
        keepCopy(task.id, null);
        receive(task, result);
        keep(summary(result.assignment));
        task.uploads = [];
        return result.submissions.find((item) => item.id === result.submission);
    } catch (error) {
        if (task.dirty) { copyOf(task); if (error.status !== 409) later(task, WAITS[0]); } else keepCopy(task.id, null);
        // Cambió algo del otro lado: se pone al día sin perder lo escrito.
        if (error.status === 409) await source.detail(task.id).then((detail) => { receive(task, detail); keep(summary(detail.assignment)); }).catch(() => { /* se ve al volver a abrirla */ });
        throw error;
    } finally {
        task.submitting = false;
        tell(task.id);
    }
}

// ---------- Arranque ----------

// Lo que vence, en el calendario del campus. La fecha es la de Costa Rica: el último día para entregar.
const dates = () => workHere().filter((item) => item.dueOn && (item.pending || item.submittedAt || (item.closed && !work.staff))).map((item) => ({
    id: `assignment:${item.id}`, date: item.dueOn, at: null, end: null, kind: 'assignment', title: titleOf(item), text: courseTitle(item.course), href: `#assignment/${item.id}`, done: Boolean(item.submittedAt) && !item.pending, late: item.late && !item.submittedAt, link: null
}));

let started = false;
// Una vez, al abrir el campus. Carga la lista y la mantiene al día: al volver a la pestaña, al llegar un aviso, si cambia la cuenta
// y, en la demostración, cuando el panel califica en otra pestaña.
export function startCoursework() {
    if (started) return;
    started = true;
    addDates('assignments', dates);
    loadWork();
    const again = () => { loadWork(); for (const task of tasks.values()) if (!task.dirty && !task.submitting && !task.uploads.length) openTask(task.id).catch(() => { /* se ve al volver a abrirla */ }); };
    for (const event of ['solara:account', 'solara:notifications']) addEventListener(event, () => { loadWork(); });
    addEventListener('online', () => { for (const task of tasks.values()) if (task.state === 'failed') save(task); if (work.phase === 'failed') loadWork(); });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { for (const task of tasks.values()) if (task.dirty && !task.submitting) save(task, { keepalive: true }); } else if (Date.now() - loadedAt > 60_000) again();
    });
    addEventListener('pagehide', () => { for (const task of tasks.values()) if (task.dirty && !task.submitting && !task.saving) save(task, { keepalive: true }); });
    if (backend) beforeLogout(flushAll); else onDemoWork(again);
}
