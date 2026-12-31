// Validación de organizaciones: lo que escribe la administración y lo que manda quien dirige un equipo.
import { badRequest } from '../lib/http.js';
import { STAGES } from '../../../site/js/prospect-rules.js';
import { bool, email, integer, isoDate, numeric, oneOf, onOff, optionalText, text } from '../lib/validate.js';
import { PILOT_STEPS } from '../../../site/js/team-rules.js';
import { windowProblem } from '../../../site/js/course-window.js';
import { workFileRequest } from './coursework.js';
import { MANUAL_TYPES } from '../../../site/js/team-rules.js';
import { ITEM_KINDS, itemProblem } from '../../../site/js/team-items.js';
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
        course_quota: integer(body.course_quota ?? null, { field: 'course_quota', min: 1, max: 50, nullable: true }),
        monthly_cents: integer(body.monthly_cents ?? null, { field: 'monthly_cents', min: 0, max: 10000000, nullable: true }),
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

// A quién le toca un curso de la ruta: a todo el equipo o a las personas elegidas; con fecha de inicio y de fin, si las tiene.
export function assignRequest(body) {
    const everyone = bool(body.everyone) ? 1 : 0;
    const [due_on, opens_on] = ['due_on', 'opens_on'].map((field) => isoDate(body[field], { field })?.slice(0, 10) ?? null);
    const problem = windowProblem({ dueOn: due_on, opensOn: opens_on });
    if (problem) throw badRequest(problem[0], { field: 'due_on' });
    return { everyone, people: everyone ? [] : ids(body.people ?? [], 'people', 5000), due_on, opens_on };
}

const group = (value) => optionalText(value, { field: 'group', max: 40 })?.replace(/\s+/g, ' ') ?? null;
const somePeople = (value) => { const people = ids(value ?? [], 'people', 5000); if (!people.length) throw badRequest('Elige al menos a una persona.', { field: 'people' }); return people; };
export const noteRequest = (body) => ({ title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), body: text(body.body, { field: 'body', max: 2000 }), group: group(body.group) });
export const groupRequest = (body) => ({ group: group(body.group), people: somePeople(body.people) });
export const remindRequest = (body) => ({ people: somePeople(body.people) });
export const helpRequest = (body) => ({ course: optionalText(body.course, { field: 'course', max: 100 }) || null, message: text(body.message, { field: 'message', min: 3, max: 1000, required: true }) });
export const answerRequest = (body) => text(body.reply, { field: 'reply', max: 1000 }) ?? '';
// Institución interesada. El próximo paso lleva su fecha.
export function prospectRequest(body) {
    const next_step = text(body.next_step, { field: 'next_step', max: 200 });
    const next_on = isoDate(body.next_on, { field: 'next_on' })?.slice(0, 10) ?? null;
    if (next_step && !next_on) throw badRequest('Escribe la fecha del próximo paso.', { field: 'next_on' });
    return {
        name: text(body.name, { field: 'name', min: 2, max: 160, required: true }), contact: text(body.contact, { field: 'contact', max: 160 }), email: body.email ? email(body.email) : '',
        people: integer(body.people, { field: 'people', min: 1, max: 100000, nullable: true }), stage: oneOf(body.stage, STAGES.map(([key]) => key), { field: 'stage', fallback: 'new' }),
        owner_id: body.owner_id ? String(body.owner_id) : null, next_step, next_on, note: text(body.note, { field: 'note', max: 2000 })
    };
}

export const dueRequest = (body) => ({ person: text(body.person, { field: 'person', max: 100, required: true }), due_on: isoDate(body.due_on, { field: 'due_on' })?.slice(0, 10) ?? null });
// El día de una o varias clases de un curso; sin día, se quita el que tenía.
const MAX_LESSONS = 200;
export function lessonDatesRequest(body) {
    if (!Array.isArray(body.dates) || !body.dates.length || body.dates.length > MAX_LESSONS) throw badRequest('Elige al menos una clase.', { field: 'dates' });
    return [...new Map(body.dates.map((row) => { const lesson = text(row?.lesson, { field: 'lesson', max: 100, required: true }); return [lesson, { lesson, due_on: isoDate(row.due_on, { field: 'due_on' })?.slice(0, 10) ?? null }]; })).values()];
}
// Algo del calendario del equipo. Lo privado no tiene grupo ni lo comprueba nadie más; solo una llamada lleva enlace.
export function taskRequest(body) {
    const kind = oneOf(body.kind, ITEM_KINDS, { field: 'kind', fallback: 'task' });
    const isPrivate = bool(body.private);
    const item = {
        kind, isPrivate: isPrivate ? 1 : 0,
        title: text(body.title, { field: 'title', min: 3, max: 120, required: true }),
        dueOn: isoDate(body.due_on, { field: 'due_on' })?.slice(0, 10) ?? null,
        startsAt: optionalText(body.starts_at, { field: 'starts_at', max: 5 }), endsAt: optionalText(body.ends_at, { field: 'ends_at', max: 5 }),
        detail: optionalText(body.detail, { field: 'detail', max: 500 }),
        link: kind === 'call' ? optionalText(body.link, { field: 'link', max: 500 }) : null,
        group: isPrivate ? null : group(body.group),
        checkedBy: kind === 'task' && !isPrivate && bool(body.in_person) ? 'director' : 'self'
    };
    const problem = itemProblem(item);
    if (problem) throw badRequest(problem.text[0], { field: problem.field });
    return item;
}
export const markRequest = (body) => bool(body.done);
const caseBody = (body) => text(body.body, { field: 'body', min: 2, max: 3000, required: true });
export const caseRequest = (body) => ({ category: oneOf(body.category, ['platform', 'courses', 'program', 'other'], { field: 'category', fallback: 'other' }), title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), body: caseBody(body) });
export const caseMessageRequest = (body) => ({ body: caseBody(body) });
export const caseDecisionRequest = (body) => ({ action: oneOf(body.action, ['accept', 'decline', 'close'], { field: 'action' }) });
export const caseReplyRequest = (body) => ({ body: caseBody(body), minutes: integer(body.minutes, { field: 'minutes', min: 0, max: 600 }), action: oneOf(body.action, ['answer', 'propose', 'done'], { field: 'action' }) });
export const supportRequest = (body) => integer(body.minutes, { field: 'minutes', min: 1, max: 6000, nullable: true });
export const congratsRequest = (body) => ({ person: text(body.person, { field: 'person', max: 100, required: true }), course: text(body.course, { field: 'course', max: 100, required: true }) });
export const seasonRequest = (body) => isoDate(body.season_on, { field: 'season_on' })?.slice(0, 10) ?? null;

export const memberRequest = (body) => ({ role: oneOf(body.role, ['staff', 'director'], { field: 'role' }), seat: onOff(body.seat, { field: 'seat' }) });

// ---------- Puestos, sedes, plan del año, manuales y pilotos ----------
const named = (body) => text(body.name, { field: 'name', min: 2, max: 60, required: true }).replace(/\s+/g, ' ');
export function positionRequest(body) {
    if (!Array.isArray(body.courses) || body.courses.length > MAX_COURSES) throw badRequest('El campo «courses» no es válido.', { field: 'courses' });
    const courses = body.courses.map((row) => ({ course: text(row?.course, { field: 'courses', max: 80, required: true }), who: oneOf(row.who, ['all', 'new', 'returning'], { field: 'who', fallback: 'all' }) }));
    return { name: named(body), months: integer(body.months ?? null, { field: 'months', min: 1, max: 60, nullable: true }), courses: [...new Map(courses.map((row) => [row.course, row])).values()] };
}
export function placeRequest(body) {
    const column = oneOf(body.column, ['position', 'site', 'ends'], { field: 'column' });
    return { people: somePeople(body.people), column, value: column === 'ends' ? isoDate(body.value, { field: 'value' })?.slice(0, 10) ?? null : optionalText(body.value, { field: 'value', max: 80 }) };
}
export const siteRequest = named;
export function goalRequest(body) {
    const quarter = text(body.quarter, { field: 'quarter', max: 6, required: true });
    if (!/^20\d\d-[1-4]$/.test(quarter)) throw badRequest('Elige el trimestre.', { field: 'quarter' });
    return { quarter, title: text(body.title, { field: 'title', min: 3, max: 160, required: true }) };
}
const publishDay = (value) => isoDate(value, { field: 'publish_on' })?.slice(0, 10) ?? null;
// Un manual: el archivo va en el cuerpo; su título y su día, en la dirección. Solo PDF o Word.
export async function manualRequest(request) {
    const query = new URL(request.url).searchParams;
    const title = text(query.get('title'), { field: 'title', min: 3, max: 120, required: true });
    const publishOn = publishDay(query.get('publish_on') || null);
    const file = await workFileRequest(request);
    if (!MANUAL_TYPES.includes(file.ext)) throw badRequest('Sube el manual en PDF o en Word.', { field: 'file' });
    return { title, publishOn, file };
}
export const publishRequest = (body) => publishDay(body.publish_on);
export function nextSeasonRequest(body) {
    const day = isoDate(body.season_on, { field: 'season_on' })?.slice(0, 10);
    if (!day) throw badRequest('Elige el día en que empieza la temporada.', { field: 'season_on' });
    return day;
}
export const switchRequest = (body) => bool(body.on);
export function surveyRequest(body) {
    const moment = oneOf(body.moment, ['start', 'end'], { field: 'moment' });
    const score = (field) => (moment === 'end' ? integer(body[field], { field, min: 1, max: 5 }) : null);
    return { moment, hours: integer(body.hours, { field: 'hours', min: 0, max: 400 }), reports: score('reports'), satisfaction: score('satisfaction'), renew: moment === 'end' ? oneOf(body.renew, ['yes', 'maybe', 'no'], { field: 'renew' }) : null, comment: text(body.comment, { field: 'comment', max: 1000 }) ?? '' };
}
export const stepRequest = (body) => ({ step: oneOf(body.step, PILOT_STEPS.map(([id]) => id), { field: 'step' }), done: bool(body.done) });
export function paymentRequest(body) {
    const date = (field) => isoDate(body[field], { field })?.slice(0, 10) ?? (() => { throw badRequest('Escribe las tres fechas del pago.', { field }); })();
    const [paidOn, from, to] = ['paid_on', 'period_from', 'period_to'].map(date);
    if (to < from) throw badRequest('El período termina antes de empezar.', { field: 'period_to' });
    return { cents: integer(body.amount_cents, { field: 'amount_cents', min: 1, max: 10000000 }), method: oneOf(body.method, ['paypal', 'transfer', 'other'], { field: 'method' }), reference: text(body.reference, { field: 'reference', max: 80 }) ?? '', paidOn, from, to };
}
export const subscriptionRequest = (body) => ({ plan: oneOf(body.plan, Object.keys(PLANS).filter((plan) => PLANS[plan].quarter), { field: 'plan' }), every: oneOf(body.every, ['quarter', 'year'], { field: 'every' }) });
