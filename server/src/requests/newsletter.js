// Validación del boletín del blog y del formulario para descargar el programa de un curso.
import { badRequest } from '../lib/http.js';
import { text, email, oneOf, bool } from '../lib/validate.js';
import { countries } from '../../../site/js/account-fields.js';
import { INTEREST_LEVELS } from '../../../site/js/interest-levels.js';
import { POST_TOPICS } from '../models/Post.js';
import { phone } from './people.js';

function contact(body) {
    const name = text(body.name, { field: 'name', max: 100 });
    if (name.length < 2) throw badRequest('Escribe tu nombre.', { field: 'name' });
    return { name, email: email(body.email), language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' }) };
}

export function newsletterRequest(body) {
    const person = contact(body);
    if (!bool(body.consent)) throw badRequest('Marca la casilla para que podamos escribirte.', { field: 'consent' });
    return {
        ...person,
        country: oneOf(body.country, countries.map(([code]) => code), { field: 'country', fallback: '' }),
        profession: text(body.profession, { field: 'profession', max: 80 }),
        interest: oneOf(body.interest, POST_TOPICS, { field: 'interest', fallback: '' })
    };
}

// `marketing`: además quiere el boletín. No hace falta para recibir el programa.
export const syllabusRequest = (body) => ({
    ...contact(body), marketing: bool(body.marketing), phone: phone(body.phone) ?? '', profession: text(body.profession, { field: 'profession', max: 80 }),
    level: oneOf(body.interest, INTEREST_LEVELS.map(([key]) => key), { field: 'interest', fallback: '' })
});

// Mensaje del equipo a los suscritos. Lo que falte en un idioma sale en el otro. `topic`: solo a quien le interesa ese tema.
export function issueRequest(body) {
    const line = (name) => text(body[name], { field: name, max: 160 }).replace(/\s+/g, ' ');
    const long = (name) => text(String(body[name] ?? '').replace(/\r\n?/g, '\n'), { field: name, max: 10000 });
    const [subject_es, subject_en, body_es, body_en] = [line('subject_es'), line('subject_en'), long('body_es'), long('body_en')];
    if (!subject_es && !subject_en) throw badRequest('Escribe el asunto.', { field: 'subject_en' });
    if (!body_es && !body_en) throw badRequest('Escribe el mensaje.', { field: 'body_en' });
    // Un asunto en un idioma con el mensaje solo en el otro llegaría mezclado.
    for (const lang of ['es', 'en']) {
        const [subject, message] = lang === 'es' ? [subject_es, body_es] : [subject_en, body_en];
        if (Boolean(subject) !== Boolean(message)) throw badRequest('Escribe el asunto y el mensaje en el mismo idioma.', { field: subject ? `body_${lang}` : `subject_${lang}` });
    }
    return {
        key: text(body.key, { field: 'key', max: 80, required: true }), topic: oneOf(body.topic, POST_TOPICS, { field: 'topic', fallback: '' }),
        subject_es: subject_es || subject_en, subject_en: subject_en || subject_es, body_es: body_es || body_en, body_en: body_en || body_es
    };
}

export function automaticRequest(body) {
    if (typeof body.enabled !== 'boolean') throw badRequest('Indica si se enciende o se apaga.', { field: 'enabled' });
    return { enabled: body.enabled };
}

export const leaveRequest = (body) => ({ id: text(body.id, { field: 'id', max: 80, required: true }) });

export const subscriberUpdateRequest = (body) => ({ status: oneOf(body.status, ['active', 'left'], { field: 'status' }) });
