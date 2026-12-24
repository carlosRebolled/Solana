// Modelo de las tareas de los cursos y de lo que entregan los estudiantes. Los nombres, los límites y las reglas (qué falta para
// publicar, cuánto suman los puntos) están en js/coursework-rules.js.
import { request, id, query } from './api.js';
import { environment } from '../../js/environment.js';
import { demoFile, onDemoWork } from '../../js/demo-coursework.js';
import { saveFile, saveLink } from '../../js/save-file.js';

const task = (taskId, rest = '') => `/api/admin/assignments/${id(taskId)}${rest}`;
const inCourse = (courseId, rest = '') => `/api/admin/courses/${id(courseId)}/assignments${rest}`;
// Los filtros de la lista de entregas, sin los vacíos: { status, course, kind, assignment, q, page }.
export const submissionFilters = ({ status, course, kind, assignment, q, page } = {}) => Object.fromEntries(Object.entries({ status, course, kind, assignment, q, page }).filter(([, value]) => value));

export const Assignments = {
    inCourse: (courseId) => request('GET', inCourse(courseId)),
    find: (taskId) => request('GET', task(taskId)),
    // `announce`: avisar en la campana a quienes tienen el curso. Devuelve { id, updated_at, announced }.
    create: (courseId, data, { announce = false } = {}) => request('POST', inCourse(courseId), { ...data, announce }),
    // Lo que no va en `data` se conserva: para publicar o archivar basta { status, updated_at }.
    update: (taskId, data, { announce = false } = {}) => request('PUT', task(taskId), { ...data, announce }),
    remove: (taskId) => request('DELETE', task(taskId)),
    duplicate: (taskId) => request('POST', task(taskId, '/duplicate')),
    reorder: (courseId, ids) => request('PUT', inCourse(courseId, '/order'), { ids })
};

export const Submissions = {
    page: (filters) => request('GET', `/api/admin/submissions${query(submissionFilters(filters))}`),
    // { pending, oldest }: el número del menú y del inicio.
    waiting: () => request('GET', '/api/admin/submissions?only=counts'),
    // Con los filtros de la lista de donde se abrió, para saber cuál es la anterior y la siguiente.
    find: (submissionId, filters) => request('GET', `/api/admin/submissions/${id(submissionId)}${query(submissionFilters(filters))}`),
    // `points`: la nota del 0 al 100 o, en un quiz, { id de la pregunta abierta: puntos }. Devuelve la ficha ya actualizada.
    grade: (submissionId, { points, feedback, updated_at }, filters) => request('PUT', `/api/admin/submissions/${id(submissionId)}/grade${query(submissionFilters(filters))}`, { action: 'grade', points, feedback, updated_at }),
    giveBack: (submissionId, { feedback, updated_at }, filters) => request('PUT', `/api/admin/submissions/${id(submissionId)}/grade${query(submissionFilters(filters))}`, { action: 'return', feedback, updated_at }),
    // Descarga un archivo entregado. Falso si ya no está: en la demostración, los archivos viven en el navegador donde se subieron.
    async download({ id: fileId, name }) {
        if (!environment.backend) {
            const file = await demoFile(fileId);
            if (file) saveFile(file.blob, file.name);
            return Boolean(file);
        }
        saveLink(`/api/submission-files/${id(fileId)}`, name);
        return true;
    },
    // La dirección para ver una foto entregada (la misma ruta, que revisa el permiso), o null si ya no está.
    async photo({ id: fileId }) {
        if (environment.backend) return `/api/submission-files/${id(fileId)}`;
        const file = await demoFile(fileId);
        return file && URL.createObjectURL(file.blob);
    },
    // En la demostración, el campus abierto en otra pestaña entrega en este mismo navegador: avisa al momento.
    onOtherTab: (listener) => { if (!environment.backend) onDemoWork(listener); }
};
