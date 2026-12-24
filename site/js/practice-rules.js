// Reglas de una pregunta de práctica. Las comparten el servidor (server/src/requests/learning.js) y la demostración del panel,
// para que las dos acepten y rechacen lo mismo. Los mensajes van en español; su traducción, en server-messages.js.
export const PRACTICE_LIMITS = { questions: 10, options: 4, prompt: 300, option: 160, answer: 800, why: 500 };

class Problem extends Error {
    constructor(message, field) { super(message); this.field = field; }
}

function clean(value, field, max) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') throw new Problem(`El campo «${field}» no es válido.`, field);
    const text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
    if (text.length > max) throw new Problem(`«${field}» admite como máximo ${max} caracteres.`, field);
    return text;
}
const pair = (body, name, max) => ({ [`${name}_es`]: clean(body[`${name}_es`], `${name}_es`, max), [`${name}_en`]: clean(body[`${name}_en`], `${name}_en`, max) });

function second(value) {
    if (value === undefined || value === null || value === '') return null;
    const number = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(number) || number < 0 || number > 86_400) throw new Problem('El minuto del video no es válido. Escríbelo como 2:14.', 'at_s');
    return number;
}

function choice(body) {
    if (!Array.isArray(body.options) || body.options.length > PRACTICE_LIMITS.options) throw new Problem('Una pregunta lleva de 2 a 4 opciones.', 'options');
    const options = body.options.map((option, index) => ({ es: clean(option?.es, `option_${index}_es`, PRACTICE_LIMITS.option), en: clean(option?.en, `option_${index}_en`, PRACTICE_LIMITS.option) }));
    const blank = options.findIndex((option) => !option.es && !option.en);
    if (options.length < 2) throw new Problem('Una pregunta lleva de 2 a 4 opciones.', 'options');
    if (blank >= 0) throw new Problem('Escribe el texto de cada opción, o quita la que sobra.', `option_${blank}_en`);
    for (const language of ['en', 'es']) {
        const texts = options.map((option) => (option[language] || option.en || option.es).toLowerCase());
        const twin = texts.findIndex((text, index) => texts.indexOf(text) !== index);
        if (twin >= 0) throw new Problem('Dos opciones dicen lo mismo.', `option_${twin}_${language}`);
    }
    if (!Number.isInteger(body.answer) || body.answer < 0 || body.answer >= options.length) throw new Problem('Marca cuál es la opción correcta.', 'answer');
    return { options, answer: body.answer, answer_es: '', answer_en: '' };
}

function open(body) {
    const answer = pair(body, 'answer', PRACTICE_LIMITS.answer);
    if (!answer.answer_es && !answer.answer_en) throw new Problem('Escribe la respuesta para comparar.', 'answer_en');
    return { options: [], answer: null, ...answer };
}

// Devuelve { data } con la pregunta lista para guardar, o { message, field } con lo que hay que corregir.
export function readQuestion(body) {
    try {
        if (!['choice', 'open'].includes(body.kind)) throw new Problem('Elige el tipo de pregunta.', 'kind');
        const prompt = pair(body, 'prompt', PRACTICE_LIMITS.prompt);
        if (!prompt.prompt_es && !prompt.prompt_en) throw new Problem('Escribe la pregunta.', 'prompt_en');
        return { data: { kind: body.kind, ...prompt, ...(body.kind === 'choice' ? choice(body) : open(body)), ...pair(body, 'why', PRACTICE_LIMITS.why), at_s: second(body.at_s) } };
    } catch (error) {
        if (!(error instanceof Problem)) throw error;
        return { message: error.message, field: error.field };
    }
}

// Si cambia lo que se responde, las cuentas de antes ya no dicen nada de la pregunta nueva.
export const answerChanged = (before, now) => before.kind !== now.kind || before.answer !== now.answer || before.options.length !== now.options.length;

// Un texto escrito en un solo idioma vale en los dos.
const both = (es, en) => [es || en, en || es];
// Lo que ve quien estudia antes de contestar: sin la respuesta.
export const publicQuestion = (question) => ({ id: question.id, kind: question.kind, prompt: both(question.prompt_es, question.prompt_en), options: question.options.map((option) => both(option.es, option.en)), at: question.at_s ?? null });
// Y lo que se agrega al contestar.
export const solution = (question) => ({ ...(question.kind === 'choice' ? { correct: question.answer } : { answer: both(question.answer_es, question.answer_en) }), why: both(question.why_es, question.why_en) });

// Lo que recuerda el campus de una pregunta: si acertó la primera vez, si acertó la última y si quiere repasarla.
export const remembered = (before, { course, lesson, right }) => ({ course, lesson, first: before?.first ?? right, last: right, review: !right, at: Date.now() });
