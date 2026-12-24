// Validación del boletín del blog y del formulario para descargar el programa de un curso.
import { badRequest } from '../lib/http.js';
import { text, email, oneOf, bool } from '../lib/validate.js';
import { countries } from '../../../site/js/account-fields.js';
import { POST_TOPICS } from '../models/Post.js';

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
export const syllabusRequest = (body) => ({ ...contact(body), marketing: bool(body.marketing) });

export const subscriberUpdateRequest = (body) => ({ status: oneOf(body.status, ['active', 'left'], { field: 'status' }) });
