// Validación de organizaciones: lo que escribe la administración y lo que manda quien dirige un equipo.
import { badRequest } from '../lib/http.js';
import { bool, email, integer, isoDate, numeric, oneOf, onOff, optionalText, text } from '../lib/validate.js';
import { PLANS } from '../../../site/js/organization-plans.js';

export const MAX_INVITES = 20;
const MAX_COURSES = 60;

// Una lista de identificadores, sin repetir.
function ids(value, field, max) {
    if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== 'string' || !item || item.length > 80)) throw badRequest(`El campo «${field}» no es válido.`, { field });
    return [...new Set(value)];
}

export function organizationRequest(body) {
    const seats = numeric(body.seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 5000) throw badRequest('Escribe cuántos empleados incluye (de 1 a 5000).', { field: 'seats' });
    return {
        name: text(body.name, { field: 'name', min: 2, max: 120, required: true }).replace(/\s+/g, ' '),
        contact: optionalText(body.contact, { field: 'contact', max: 200 }),
        plan: oneOf(body.plan, Object.keys(PLANS), { field: 'plan' }),
        seats,
        active: onOff(body.active, { field: 'active' }),
        ends_at: isoDate(body.ends_at, { field: 'ends_at' }),
        minors: body.minors === undefined ? 0 : onOff(body.minors, { field: 'minors' }),
        notes: optionalText(body.notes, { field: 'notes', max: 1000 }),
        ...(body.courses === undefined ? {} : { courses: ids(body.courses, 'courses', MAX_COURSES) })
    };
}

export const directorRequest = (body) => ({ emails: [email(body.email)], role: 'director' });

// Correos de una lista, sin repetir. Uno mal escrito se dice cuál es.
export function inviteRequest(body) {
    if (!Array.isArray(body.emails) || !body.emails.length) throw badRequest('Escribe al menos un correo.', { field: 'emails' });
    if (body.emails.length > MAX_INVITES) throw badRequest(`Invita hasta ${MAX_INVITES} personas a la vez.`, { field: 'emails' });
    const emails = body.emails.map((value) => {
        try { return email(value, { field: 'emails' }); } catch { throw badRequest(`Revisa este correo: ${String(value).slice(0, 80)}`, { field: 'emails' }); }
    });
    return { emails: [...new Set(emails)], role: oneOf(body.role, ['staff', 'director'], { field: 'role', fallback: 'staff' }) };
}

export function joinRequest(body) {
    const token = text(body.token, { field: 'token', max: 100, required: true });
    if (!bool(body.accept)) throw badRequest('Marca la casilla para unirte.', { field: 'accept' });
    return token;
}

// A quién le toca un curso de la ruta: a todo el equipo o a las personas elegidas, con fecha límite si la tiene.
export function assignRequest(body) {
    const everyone = bool(body.everyone) ? 1 : 0;
    const day = isoDate(body.due_on, { field: 'due_on' })?.slice(0, 10) ?? null;
    return { everyone, people: everyone ? [] : ids(body.people ?? [], 'people', 5000), due_on: day };
}

const group = (value) => optionalText(value, { field: 'group', max: 40 })?.replace(/\s+/g, ' ') ?? null;
const somePeople = (value) => { const people = ids(value ?? [], 'people', 5000); if (!people.length) throw badRequest('Elige al menos a una persona.', { field: 'people' }); return people; };
export const noteRequest = (body) => ({ title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), body: text(body.body, { field: 'body', max: 2000 }), group: group(body.group) });
export const groupRequest = (body) => ({ group: group(body.group), people: somePeople(body.people) });
export const remindRequest = (body) => ({ people: somePeople(body.people) });
export const helpRequest = (body) => ({ course: optionalText(body.course, { field: 'course', max: 100 }) || null, message: text(body.message, { field: 'message', min: 3, max: 1000, required: true }) });
export const answerRequest = (body) => text(body.reply, { field: 'reply', max: 1000 }) ?? '';
export const dueRequest = (body) => ({ person: text(body.person, { field: 'person', max: 100, required: true }), due_on: isoDate(body.due_on, { field: 'due_on' })?.slice(0, 10) ?? null });
export const taskRequest = (body) => ({ title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), due_on: isoDate(body.due_on, { field: 'due_on' })?.slice(0, 10) ?? null, group: group(body.group), checked_by: bool(body.in_person) ? 'director' : 'self' });
export const markRequest = (body) => bool(body.done);
const caseBody = (body) => text(body.body, { field: 'body', min: 2, max: 3000, required: true });
export const caseRequest = (body) => ({ title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), body: caseBody(body) });
export const caseMessageRequest = (body) => ({ body: caseBody(body) });
export const caseDecisionRequest = (body) => ({ action: oneOf(body.action, ['accept', 'decline', 'close'], { field: 'action' }) });
export const caseReplyRequest = (body) => ({ body: caseBody(body), minutes: integer(body.minutes, { field: 'minutes', min: 0, max: 600 }), action: oneOf(body.action, ['answer', 'propose', 'done'], { field: 'action' }) });
export const supportRequest = (body) => integer(body.minutes, { field: 'minutes', min: 1, max: 6000, nullable: true });
export const congratsRequest = (body) => ({ person: text(body.person, { field: 'person', max: 100, required: true }), course: text(body.course, { field: 'course', max: 100, required: true }) });
export const seasonRequest = (body) => isoDate(body.season_on, { field: 'season_on' })?.slice(0, 10) ?? null;

export const memberRequest = (body) => ({ role: oneOf(body.role, ['staff', 'director'], { field: 'role' }), seat: onOff(body.seat, { field: 'seat' }) });
