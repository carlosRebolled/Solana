// Subtítulos y preguntas de práctica en la demostración del panel: las mismas rutas y reglas que el servidor
// (controllers/admin/LearningController.js). Se guardan aparte (js/demo-learning.js) para que el campus de demostración los use.
import { load, newId } from './store.js';
import { parseCaptions, toVtt } from '../../../js/webvtt.js';
import { PRACTICE_LIMITS, readQuestion } from '../../../js/practice-rules.js';
import { demoCaption, demoCaptions, demoLessonOf, demoQuestions, editedQuestion, removeDemoCaption, saveDemoCaption, saveDemoQuestions } from '../../../js/demo-learning.js';

const now = () => new Date().toISOString();
const summary = ({ vtt, ...caption }) => caption;
// Las preguntas de una clase a su copia: con otra clave, las cuentas en cero y sin minuto, porque la copia no tiene video.
export function copyDemoQuestions(from, to) {
    const list = demoQuestions(from);
    if (list.length) saveDemoQuestions(to, list.map((question) => ({ ...question, id: newId('q'), lesson_id: to, at_s: null, answered: 0, first_right: 0, updated_at: now() })));
}
// Lo que la ficha del curso muestra de cada clase.
export const learningOf = (lessonId) => ({ captions: demoCaptions(lessonId).map(summary), questions: demoQuestions(lessonId).length });

export function learningRoutes({ route, authorize, fail, notFound, conflict, checkVersion, stale, commit }) {
    const lessonOf = (id) => load().lessons.find((lesson) => lesson.id === id) ?? notFound('Clase no encontrada.');
    const named = (question) => question.prompt_es || question.prompt_en;
    function languageOf(value) {
        if (!['es', 'en'].includes(value)) fail(400, 'El campo «language» no es válido.', 'language');
        return value;
    }
    const captionOf = (id, language) => demoCaption(id, languageOf(language)) ?? notFound('Esta clase no tiene subtítulos en ese idioma.');
    function questionOf(id) {
        const lessonId = demoLessonOf(id);
        const question = lessonId && demoQuestions(lessonId).find((item) => item.id === id);
        return question ? { lesson: lessonOf(lessonId), question } : notFound('Pregunta no encontrada.');
    }
    function checked(body) {
        const { data, message, field } = readQuestion(body);
        if (message) fail(400, message, field);
        return data;
    }

    route('GET', '/api/admin/lessons/:id/captions/:language', ({ id, language }) => { authorize('catalog'); lessonOf(id); return { caption: captionOf(id, language) }; });
    route('PUT', '/api/admin/lessons/:id/captions/:language', ({ id, language }, body) => {
        const user = authorize('catalog');
        const lesson = lessonOf(id);
        const before = demoCaption(id, languageOf(language));
        if (typeof body.text !== 'string') fail(400, 'Falta el texto de los subtítulos.', 'text');
        const { cues, problem } = parseCaptions(body.text);
        if (problem) fail(400, problem, 'text');
        const caption = { language, vtt: toVtt(cues), lines: cues.length, ends_at: Math.max(...cues.map((cue) => cue.end)), updated_at: now() };
        if ((body.updated_at ?? null) !== (before?.updated_at ?? null) && before?.vtt !== caption.vtt) stale();
        saveDemoCaption(id, caption);
        commit(user, 'lesson.captions', lesson.course_id, { title: lesson.title_es, language });
        return { caption: summary(caption) };
    });
    route('DELETE', '/api/admin/lessons/:id/captions/:language', ({ id, language }) => {
        const user = authorize('catalog');
        const lesson = lessonOf(id);
        captionOf(id, language);
        removeDemoCaption(id, language);
        commit(user, 'lesson.captions.remove', lesson.course_id, { title: lesson.title_es, language });
        return { ok: true };
    });

    route('GET', '/api/admin/lessons/:id/questions', ({ id }) => { authorize('catalog'); lessonOf(id); return { questions: demoQuestions(id) }; });
    route('POST', '/api/admin/lessons/:id/questions', ({ id }, body) => {
        const user = authorize('catalog');
        const lesson = lessonOf(id);
        const list = demoQuestions(id);
        const data = checked(body);
        if (list.length >= PRACTICE_LIMITS.questions) conflict(`Cada clase admite hasta ${PRACTICE_LIMITS.questions} preguntas. Quita una antes de agregar otra.`);
        const question = { id: newId('q'), lesson_id: id, position: (list.at(-1)?.position ?? 0) + 1, ...data, answered: 0, first_right: 0, updated_at: now() };
        saveDemoQuestions(id, [...list, question]);
        commit(user, 'lesson.question.create', lesson.course_id, { title: named(question) });
        return { question };
    });
    route('PUT', '/api/admin/lessons/:id/questions/order', ({ id }, body) => {
        const user = authorize('catalog');
        const lesson = lessonOf(id);
        const list = demoQuestions(id);
        const ids = [].concat(body.ids ?? []).map(String);
        if (ids.length !== list.length || new Set(ids).size !== ids.length || !list.every((question) => ids.includes(question.id))) fail(400, 'Las preguntas de esta clase cambiaron mientras tanto. Ya ves las actuales; vuelve a moverla.');
        saveDemoQuestions(id, list.map((question) => ({ ...question, position: ids.indexOf(question.id) + 1 })));
        commit(user, 'lesson.question.reorder', lesson.course_id, { title: lesson.title_es });
        return { ok: true };
    });
    route('PUT', '/api/admin/questions/:id', ({ id }, body) => {
        const user = authorize('catalog');
        const { lesson, question } = questionOf(id);
        const data = checked(body);
        checkVersion(question, body);
        const next = editedQuestion(question, data, now());
        saveDemoQuestions(lesson.id, demoQuestions(lesson.id).map((item) => (item.id === id ? next : item)));
        commit(user, 'lesson.question.update', lesson.course_id, { title: named(next) });
        return { question: next };
    });
    route('DELETE', '/api/admin/questions/:id', ({ id }) => {
        const user = authorize('catalog');
        const { lesson, question } = questionOf(id);
        saveDemoQuestions(lesson.id, demoQuestions(lesson.id).filter((item) => item.id !== id));
        commit(user, 'lesson.question.delete', lesson.course_id, { title: named(question) });
        return { ok: true };
    });
}
