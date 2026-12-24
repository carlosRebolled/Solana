// Subtítulos y práctica de la versión de demostración, guardados en este navegador. El panel y el campus de demostración usan lo
// mismo: lo que se agrega en la ventana de una clase se ve en el aula, y las respuestas suman en las cuentas del panel.
//
// Las clases de «campo» traen preguntas de EJEMPLO, sacadas de sus textos (data.js) y de los artículos «Cómo empezar un cuaderno
// de campo» y «Cómo preparar una gira educativa» (posts.js). No traen subtítulos: sus videos de muestra no tienen voz.
import { answerChanged, publicQuestion, remembered, solution } from './practice-rules.js';

export const DEMO_LEARNING_KEY = 'solara-demo-learning';

const example = (id, position, data) => ({
    id, position, kind: 'choice', options: [], answer: null, answer_es: '', answer_en: '', why_es: '', why_en: '', at_s: null, ...data,
    answered: 0, first_right: 0, example: true, updated_at: '2026-12-01T12:00:00.000Z'
});
const EXAMPLES = {
    'campo-1': [
        example('demo-q1', 1, {
            prompt_en: 'Which question could you answer with a short observation?', prompt_es: '¿Cuál de estas preguntas puedes responder con una observación corta?',
            options: [
                { en: 'What is the tallest tree in the country?', es: '¿Cuál es el árbol más alto del país?' },
                { en: 'Are there puddles in the low part of the trail?', es: '¿Hay charcos en la parte baja del sendero?' },
                { en: 'Why do forests matter?', es: '¿Por qué importan los bosques?' }
            ],
            answer: 1, why_en: 'You answer it by looking at the place. The tallest tree is something you look up, and the last one is too broad for one visit.', why_es: 'Se responde mirando el lugar. El árbol más alto se busca en internet, y la última es demasiado amplia para una visita.'
        }),
        example('demo-q2', 2, {
            prompt_en: 'You already have your question. What do you choose next?', prompt_es: 'Ya tienes tu pregunta. ¿Qué eliges después?',
            options: [
                { en: 'A place and a time to observe', es: 'Un lugar y un tiempo para observar' },
                { en: 'The answer you expect to find', es: 'La respuesta que esperas encontrar' },
                { en: 'The photos you are going to share', es: 'Las fotos que vas a compartir' }
            ],
            answer: 0, why_en: 'With a place and a time decided, two visits can be compared.', why_es: 'Con el lugar y el tiempo definidos, dos visitas se pueden comparar.'
        }),
        example('demo-q3', 3, {
            kind: 'open', prompt_en: 'Write a question for your next outing. How do you know it’s a good one?', prompt_es: 'Escribe una pregunta para tu próxima salida. ¿Cómo sabes que es buena?',
            answer_en: 'You can answer it with what you see there, it fits the time you have, and the answer isn’t obvious.', answer_es: 'Se puede responder con lo que se ve en el lugar, cabe en el tiempo que tienes y su respuesta no es obvia.'
        })
    ],
    'campo-2': [
        example('demo-q4', 1, {
            prompt_en: 'Which of these notes is an observation?', prompt_es: '¿Cuál de estas notas es una observación?',
            options: [
                { en: 'It rained overnight.', es: 'Llovió durante la noche.' },
                { en: 'The ground was damp and there were puddles in the low part.', es: 'El suelo estaba húmedo y había charcos en la parte baja.' },
                { en: 'This trail floods every year.', es: 'Este sendero se inunda todos los años.' }
            ],
            answer: 1, why_en: 'Anyone who was there could confirm it. The other two are ideas you still need to check.', why_es: 'Cualquiera que estuviera ahí podría confirmarlo. Las otras dos son ideas que todavía hay que comprobar.'
        }),
        example('demo-q5', 2, {
            prompt_en: 'What goes at the top of the page, before any finding?', prompt_es: '¿Qué va al inicio de la página, antes de cualquier hallazgo?',
            options: [
                { en: 'Your conclusions', es: 'Tus conclusiones' },
                { en: 'A finished drawing', es: 'Un dibujo terminado' },
                { en: 'The date, the place and the weather', es: 'La fecha, el lugar y el clima' }
            ],
            answer: 2, why_en: 'Without that header, a month from now you won’t be able to compare one visit with another.', why_es: 'Sin ese encabezado, dentro de un mes no podrás comparar una visita con otra.'
        }),
        example('demo-q6', 3, {
            kind: 'open', prompt_en: 'Why is it worth ending each page with a question?', prompt_es: '¿Por qué conviene cerrar cada página con una pregunta?',
            answer_en: 'It gives you something to look for on your next visit, and turns a one-off outing into a series of observations you can compare.', answer_es: 'Te deja algo que buscar en la próxima visita y convierte una salida suelta en una serie de observaciones que se pueden comparar.'
        })
    ]
};

const clone = (value) => JSON.parse(JSON.stringify(value));
let memory = null; // sin almacenamiento, dura lo que la página
function read() {
    try { const saved = JSON.parse(localStorage.getItem(DEMO_LEARNING_KEY)); if (saved) return { captions: {}, questions: {}, ...saved }; } catch { /* dañado: se empieza de nuevo */ }
    return memory ?? { captions: {}, questions: {} };
}
// Cambia lo guardado con `change(data)`, siempre a partir de lo último: la otra pestaña pudo escribir hace un momento.
function write(change) {
    const data = read();
    const result = change(data);
    memory = data;
    try { localStorage.setItem(DEMO_LEARNING_KEY, JSON.stringify(data)); } catch { /* sin almacenamiento */ }
    return result;
}
export function clearDemoLearning() {
    memory = null;
    try { localStorage.removeItem(DEMO_LEARNING_KEY); } catch { /* sin almacenamiento */ }
}

// ---------- Subtítulos: { language, vtt, lines, ends_at, updated_at } ----------

export const demoCaptions = (lessonId) => Object.values(read().captions[lessonId] ?? {}).sort((a, b) => a.language.localeCompare(b.language));
export const demoCaption = (lessonId, language) => read().captions[lessonId]?.[language] ?? null;
export const saveDemoCaption = (lessonId, caption) => write((data) => { (data.captions[lessonId] ??= {})[caption.language] = caption; });
export const removeDemoCaption = (lessonId, language) => write((data) => { delete data.captions[lessonId]?.[language]; });

// ---------- Preguntas, con las mismas columnas que la tabla del servidor ----------

export const demoQuestions = (lessonId) => clone(read().questions[lessonId] ?? EXAMPLES[lessonId] ?? []).sort((a, b) => a.position - b.position);
export const saveDemoQuestions = (lessonId, questions) => write((data) => { data.questions[lessonId] = questions; });
export const demoLessonOf = (questionId) => Object.keys({ ...EXAMPLES, ...read().questions }).find((lessonId) => demoQuestions(lessonId).some((question) => question.id === questionId)) ?? null;
// Una pregunta corregida: deja de ser de ejemplo y, si cambió lo que se responde, sus cuentas vuelven a cero.
export const editedQuestion = (before, data, at) => ({ ...before, ...data, ...(answerChanged(before, data) ? { answered: 0, first_right: 0 } : {}), example: false, updated_at: at });

// ---------- Desde el campus ----------

export const demoPractice = (lessonId) => demoQuestions(lessonId).map((question) => ({ ...publicQuestion(question), example: Boolean(question.example) }));

// Responde como lo haría el servidor. `before`: lo que el campus recuerda de esa pregunta.
export function answerDemo(id, { choice, right }, before, { course, lesson }) {
    const lessonId = demoLessonOf(id);
    const question = lessonId && demoQuestions(lessonId).find((item) => item.id === id);
    if (!question) return null;
    const correct = question.kind === 'choice' ? choice === question.answer : right;
    if (correct === undefined) return solution(question);
    const entry = remembered(before, { course, lesson, right: correct });
    if (!before) saveDemoQuestions(lessonId, demoQuestions(lessonId).map((item) => (item.id === id ? { ...item, answered: item.answered + 1, first_right: item.first_right + Number(correct) } : item)));
    return { right: correct, ...solution(question), entry };
}
