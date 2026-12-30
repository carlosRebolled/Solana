// Encuestas de cursos en la demostración: las de ejemplo y las que se contestan en el campus de este navegador.
import { load } from './store.js';
import { tr } from '../../core/language.js';
import { summarize } from '../../../js/completion-rules.js';

const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
const written = () => { try { return JSON.parse(localStorage.getItem('solara-demo-surveys')) ?? []; } catch { return []; } };
export function demoSurveys() {
    const examples = [
        { course_id: 'campo', clarity: 5, useful: 4, recommend: 5, comment: tr('Ejemplo: me gustaría ver más páginas de cuaderno ya llenas', 'Example: I’d like to see more finished notebook pages'), day: daysAgo(3) },
        { course_id: 'campo', clarity: 4, useful: 5, recommend: 5, comment: '', day: daysAgo(9) }
    ];
    return [...written(), ...examples].flatMap((row) => { const course = load().courses.find((item) => item.id === row.course_id); return course ? [{ ...row, course_title: course.title_es, course_title_en: course.title_en }] : []; });
}

export function surveyRoutes({ route, authorize }) {
    route('GET', '/api/admin/surveys', () => { authorize('catalog'); const rows = demoSurveys(); return { courses: summarize(rows), comments: rows.filter((row) => row.comment) }; });
}
