// Textos de las tareas: leer varias preguntas pegadas de una vez y llevar la cuenta de lo que falta en cada idioma. Sin pantalla.
import { LIMITS, QUESTION_TYPES, typesFor } from '../../js/coursework-rules.js';

export const freshId = (prefix = 'q') => `${prefix}${[...crypto.getRandomValues(new Uint8Array(6))].map((byte) => (byte % 36).toString(36)).join('')}`;

// ---------- Idiomas ----------

const WORDS = { es: /(?:^|[^\p{L}])(?:el|la|los|las|de|del|que|qué|una?|por|para|con|se|es|y|en|cuál|cómo|más|sin)(?![\p{L}])|[¿¡ñáéíóú]/giu, en: /(?:^|[^\p{L}])(?:the|of|and|to|is|are|what|which|you|your|in|on|with|for|do|does|an?|it|that|how|when)(?![\p{L}])/giu };
// En qué idioma parece estar un texto. Solo decide en qué campo se muestra: si se equivoca, no se pierde nada.
export const looksSpanish = (text) => (String(text).match(WORDS.es) ?? []).length > (String(text).match(WORDS.en) ?? []).length;

const FIELDS = ['text', 'explain', 'low', 'high'];
// Los textos de una tarea, uno por uno: { row, name } (cada uno tiene `name_es` y `name_en`).
function* texts(work) {
    yield { row: work, name: 'title' };
    yield { row: work, name: 'instructions' };
    for (const question of work.questions ?? []) yield* questionTexts(question);
}
export function* questionTexts(question) {
    for (const name of FIELDS) if (name === 'text' || name === 'explain' || question.type === 'scale') yield { row: question, name };
    if (question.type === 'single' || question.type === 'multiple') for (const option of question.options ?? []) yield { row: option, name: 'text' };
}
const pair = ({ row, name }) => [String(row[`${name}_es`] ?? '').trim(), String(row[`${name}_en`] ?? '').trim()];
// «1492» o «3,5 km» se leen igual en los dos idiomas.
const needsWords = (text) => /\p{L}{3}/u.test(text);

// Al guardar, el idioma que falta copia al otro. Aquí se deshace esa copia para que el campo salga vacío y se vea que falta
// traducirlo: se vacía el español o, si todo parece escrito en español, el inglés. Cambia `work` y lo devuelve.
export function splitCopies(work) {
    const copies = [...texts(work)].filter((item) => { const [es, en] = pair(item); return es && es === en && needsWords(es); });
    const empty = looksSpanish(copies.map((item) => pair(item)[0]).join(' ')) ? 'en' : 'es';
    for (const { row, name } of copies) row[`${name}_${empty}`] = '';
    return work;
}
// Cuántos textos están en un solo idioma: { es: los que faltan en español, en: los que faltan en inglés }.
export function untranslated(items) {
    const missing = { es: 0, en: 0 };
    for (const item of items) {
        const [es, en] = pair(item);
        if (es && !en && needsWords(es)) missing.en += 1;
        if (en && !es && needsWords(en)) missing.es += 1;
    }
    return missing;
}
export const workTexts = texts;

// ---------- Preguntas pegadas ----------
// Una pregunta por bloque. Cada renglón de abajo empieza con un signo:
//   * opción correcta     - otra opción     = respuesta válida (o verdadero, falso)     > explicación     1-5 escala
// Los puntos van al final de la pregunta, entre paréntesis: «(2)» o «(2 puntos)». Para los dos idiomas, inglés | español.
// También se entienden las listas de un documento: «a) …», «B. …», «[x] …» y «Answer: b» o «Respuesta: b».

const NUMBER = /^\s*(?:\d{1,2}\s*[.)]|(?:q(?:uestion)?|p(?:regunta)?)\s*\d{1,2}\s*[:.)])\s*(?=\S)/i;
const POINTS = /\s*[([]\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:pts?\.?|points?|puntos?)?\s*[)\]]\s*$/i;
const LETTER = /^\s*(\*?)\s*([a-j])\s*[).]\s+(?=\S)/i;
const BOX = /^\s*[-*]?\s*\[\s*([x✓✔]?)\s*\]\s*(?=\S)/i;
const ANSWER = /^\s*(?:answers?|respuestas?|correct[ao]?s?)\s*:\s*(.+)$/i;
const WHY = /^\s*(?:>|(?:explanation|why|explicaci[oó]n|por qu[eé])\s*:)\s*/i;
const SCALE = /^\s*1\s*(?:-|–|a|to)\s*5\s*(?::\s*(.*))?$/i;
const RIGHT = /\s*(?:\((?:correct[ao]?|right)\)|[✓✔])\s*$/i;
const YES = /^(?:true|verdadero|t|v|cierto)$/i;
const NO = /^(?:false|falso|f)$/i;

// El texto en su idioma. Con « | » va primero el inglés; sin él, todo queda en `language`.
function spoken(name, text, language) {
    const [first, ...rest] = text.split(/\s+\|\s+|\s*\t\s*/);
    const other = rest.join(' ').trim();
    if (other) return { [`${name}_en`]: first.trim(), [`${name}_es`]: other };
    return { [`${name}_en`]: language === 'en' ? first.trim() : '', [`${name}_es`]: language === 'en' ? '' : first.trim() };
}

// `language`: el idioma de lo que no trae los dos. Devuelve las preguntas con la forma que usa el editor.
export function readQuestions(source, kind, language = 'en') {
    const found = [];
    let now = null;
    let gap = true;
    const open = (line) => {
        now = { prompt: [], options: [], accepted: [], why: [], letters: '', bool: null, scale: null, points: null, body: false };
        found.push(now);
        if (line) addPrompt(line);
    };
    const addPrompt = (line) => {
        const worth = line.match(POINTS);
        if (worth) now.points = Math.min(LIMITS.points, Number(worth[1].replace(',', '.')));
        const text = (worth ? line.slice(0, worth.index) : line).trim();
        if (text) now.prompt.push(text);
    };
    const option = (text, correct) => { now.options.push({ text: text.replace(RIGHT, '').trim(), correct: correct || RIGHT.test(text) }); now.body = true; };
    for (const raw of String(source ?? '').replace(/\r\n?/g, '\n').split('\n')) {
        const line = raw.replace(/\u00a0/g, ' ').trim();
        if (!line) { gap = true; continue; }
        const [box, letter, answer, why, scale] = [line.match(BOX), line.match(LETTER), line.match(ANSWER), line.match(WHY), line.match(SCALE)];
        const sign = line.match(/^([*•\-–=])\s*(?=\S)/);
        const isBody = box || letter || answer || why || scale || sign;
        if (NUMBER.test(line)) open(line.replace(NUMBER, ''));
        else if (!isBody && (!now || now.body || (gap && now.prompt.length))) open(line);
        else if (!isBody) addPrompt(line);
        else {
            if (!now) open('');
            now.body = true;
            if (why) now.why.push(line.slice(why[0].length).trim());
            else if (scale) now.scale = (scale[1] ?? '').split(/\s*[,/–]\s*/).map((label) => label.trim());
            else if (answer) {
                const value = answer[1].trim();
                if (now.options.length && /^[a-j](?:\s*(?:,|y|and|&)\s*[a-j])*$/i.test(value)) for (const key of value.toLowerCase().match(/\b[a-j]\b/g)) { const chosen = now.options[now.letters.indexOf(key)]; if (chosen) chosen.correct = true; }
                else if (YES.test(value) || NO.test(value)) now.bool = YES.test(value);
                else now.accepted.push(...value.split(/\s*[|;]\s*/));
            } else if (box) option(line.slice(box[0].length), Boolean(box[1]));
            else if (letter) { now.letters += letter[2].toLowerCase(); option(line.slice(letter[0].length), Boolean(letter[1])); }
            else if (sign[1] === '=') {
                const value = line.slice(sign[0].length).trim();
                if (YES.test(value) || NO.test(value)) now.bool = YES.test(value); else now.accepted.push(...value.split(/\s+\|\s+/));
            } else option(line.slice(sign[0].length), sign[1] === '*');
        }
        gap = false;
    }
    return found.map((item) => shape(item, kind, language));
}

function shape({ prompt, options, accepted, why, bool, scale, points }, kind, language) {
    const allowed = typesFor(kind);
    const right = options.filter((option) => option.correct).length;
    const type = options.length ? (right > 1 ? 'multiple' : 'single') : scale && allowed.includes('scale') ? 'scale' : bool !== null ? 'boolean' : accepted.length ? 'short' : 'open';
    return {
        ...blankQuestion(type, kind), ...spoken('text', prompt.join(' '), language), ...(points === null || kind !== 'quiz' ? {} : { points }), ...spoken('explain', why.join(' '), language),
        ...(options.length ? { options: options.map(({ text, correct }) => ({ id: freshId('o'), ...spoken('text', text, language), correct: kind === 'quiz' && correct })) } : {}),
        answer: kind === 'quiz' ? bool : null, accepted: [...new Set(accepted.map((text) => text.trim()).filter(Boolean))], ...(scale ? { ...spoken('low', scale[0] ?? '', language), ...spoken('high', scale[1] ?? '', language) } : {})
    };
}

// Una pregunta nueva. Guarda todo lo que puede necesitar cualquier tipo: así, al cambiarlo, no se pierde lo escrito.
export function blankQuestion(type = 'single', kind = 'quiz') {
    const option = () => ({ id: freshId('o'), text_es: '', text_en: '', correct: false });
    return { id: freshId(), type: QUESTION_TYPES.includes(type) ? type : 'single', text_es: '', text_en: '', points: kind === 'quiz' ? 1 : 0, required: kind === 'questionnaire', explain_es: '', explain_en: '', options: [option(), option(), option()], answer: null, accepted: [], low_es: '', low_en: '', high_es: '', high_en: '' };
}
// La copia de una pregunta, con identificadores propios: las respuestas ya guardadas son de la otra.
export const copyQuestion = (question) => ({ ...structuredClone(question), id: freshId(), options: question.options.map((option) => ({ ...option, id: freshId('o') })) });
