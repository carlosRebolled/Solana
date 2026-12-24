// Validación de los subtítulos y de las preguntas de práctica de una clase. Las reglas están en site/js porque la
// demostración del panel usa las mismas.
import { badRequest } from '../lib/http.js';
import { oneOf } from '../lib/validate.js';
import { CAPTION_LIMITS, parseCaptions, toVtt } from '../../../site/js/webvtt.js';
import { readQuestion } from '../../../site/js/practice-rules.js';

export const LANGUAGES = ['es', 'en'];
export const MAX_CAPTIONS_BODY = CAPTION_LIMITS.size * 3; // escrito como texto JSON ocupa más

export const captionLanguage = (value) => oneOf(value, LANGUAGES, { field: 'language' });

// Acepta .vtt o .srt y guarda siempre WebVTT limpio, sin etiquetas.
export function captionRequest(body) {
    if (typeof body.text !== 'string') throw badRequest('Falta el texto de los subtítulos.', { field: 'text' });
    const { cues, problem } = parseCaptions(body.text);
    if (problem) throw badRequest(problem, { field: 'text' });
    return { vtt: toVtt(cues), lines: cues.length, ends_at: Math.max(...cues.map((cue) => cue.end)) };
}

export function questionRequest(body) {
    const { data, message, field } = readQuestion(body);
    if (message) throw badRequest(message, { field });
    return data;
}

// Debe nombrar todas las preguntas de la clase, una vez cada una.
export function questionOrderRequest(body, currentIds) {
    const order = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (order.length !== currentIds.length || new Set(order).size !== order.length || order.some((id) => !currentIds.includes(id))) throw badRequest('Las preguntas de esta clase cambiaron mientras tanto. Ya ves las actuales; vuelve a moverla.');
    return order;
}

// Respuesta de quien estudia: { choice: 0… } en una de opciones; en una abierta, { reveal: true } para ver la respuesta y
// después { right } con lo que la persona decidió al comparar.
export function answerRequest(body, question) {
    if (question.kind === 'choice') {
        if (!Number.isInteger(body.choice) || body.choice < 0 || body.choice >= question.options.length) throw badRequest('Elige una de las opciones.', { field: 'choice' });
        return { right: body.choice === question.answer };
    }
    if (typeof body.right === 'boolean') return { right: body.right };
    if (body.reveal === true) return { right: null };
    throw badRequest('Di si la sabías o si quieres repasarla.', { field: 'right' });
}
