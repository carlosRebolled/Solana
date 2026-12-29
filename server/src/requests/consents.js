// Validación del permiso de 16 y 17 años: la edad, los datos de quien lo da, la firma y la revisión.
import { badRequest } from '../lib/http.js';
import { bool, email, isoDate, oneOf, text } from '../lib/validate.js';
import { schoolToday } from '../lib/courseSale.js';
import { yearsAfter } from '../lib/age.js';
import { RELATIONS } from '../../../site/js/consent-text.js';

const fullName = (value, field) => text(value, { field, min: 5, max: 140, required: true }).replace(/\s+/g, ' ');

/** El día de nacimiento; null si no se mandó. */
export function birthRequest(value) {
    const day = isoDate(value, { field: 'birthDate' })?.slice(0, 10) ?? null;
    if (day && (day > schoolToday() || yearsAfter(day, 110) < schoolToday())) throw badRequest('Revisa tu fecha de nacimiento.', { field: 'birthDate' });
    return day;
}
export const guardianRequest = (body) => ({ name: fullName(body.guardian_name, 'guardian_name'), email: email(body.guardian_email, { field: 'guardian_email' }) });

export function signatureRequest(body) {
    const name = fullName(body.name, 'name');
    if (!name.includes(' ')) throw badRequest('Escribe tu nombre y tus apellidos.', { field: 'name' });
    if (!bool(body.adult)) throw badRequest('Confirma que tienes 18 años o más y que puedes dar este permiso.', { field: 'adult' });
    if (!bool(body.accept)) throw badRequest('Marca que leíste el permiso y lo autorizas.', { field: 'accept' });
    return { name, relation: oneOf(body.relation, Object.keys(RELATIONS), { field: 'relation' }), language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' }) };
}
export function reviewRequest(body) {
    const action = oneOf(body.action, ['approve', 'reject'], { field: 'action' });
    return { action, reason: action === 'reject' ? text(body.reason, { field: 'reason', min: 5, max: 500, required: true }) : null };
}
