// Asesoría de una organización: consultas con su plazo y trabajos a la medida que Solara propone y quien dirige confirma. El canal nunca
// se cierra: si las consultas del mes pasaron el tiempo previsto, el plazo crece hasta el mes siguiente.
import { conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { schoolToday } from '../lib/courseSale.js';
import { Organization } from '../models/Organization.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { OrganizationCase } from '../models/OrganizationCase.js';
import { notice } from './NotificationService.js';
import { PLANS } from '../../../site/js/organization-plans.js';
import * as say from '../views/notifications.js';

const [SOON, LATER] = [1, 3]; // días hábiles para responder
const AT_ONCE = 10; // consultas sin responder a la vez
const SHOWN = 100;
const CLOSED = 'Esa consulta ya se cerró. Escribe una nueva.';
const GONE = 'Consulta no encontrada.';

/** El último día de un plazo, de lunes a viernes. */
export function workdaysAfter(day, count) {
    const date = new Date(`${day}T12:00:00.000Z`);
    for (let left = count; left > 0;) { date.setUTCDate(date.getUTCDate() + 1); if (date.getUTCDay() % 6) left -= 1; }
    return date.toISOString().slice(0, 10);
}
const startOf = (month) => `${month}-01T06:00:00.000Z`; // medianoche en Costa Rica
export function periods(today) {
    const [year, month] = today.split('-').map(Number);
    const first = (number) => new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
    return { month: startOf(today.slice(0, 7)), quarter: startOf(first(Math.floor((month - 1) / 3) * 3).slice(0, 7)), nextMonth: first(month), nextQuarter: first(Math.floor((month - 1) / 3) * 3 + 3) };
}
const projectsOf = (plan) => PLANS[plan]?.projects ?? null;

async function usage(env, organization, now = new Date()) {
    const today = schoolToday(now);
    const dates = periods(today);
    const [minutes, projects] = await Promise.all([OrganizationCase.minutesSince(env.DB, organization.id, dates.month), OrganizationCase.acceptedSince(env.DB, organization.id, dates.quarter)]);
    const limit = organization.support_minutes;
    return { today, ...dates, minutes, limit, slow: limit !== null && minutes >= limit, projects, projectLimit: projectsOf(organization.plan) };
}
async function settle(env, organization) {
    const { today, slow } = await usage(env, organization);
    await OrganizationCase.settle(env.DB, organization.id, workdaysAfter(today, slow ? LATER : SOON));
}
const found = async (env, id, caseId) => (await OrganizationCase.find(env.DB, id, caseId)) ?? (() => { throw notFound(GONE); })();
async function tellDirectors(env, organization, key, text) {
    const directors = (await Organization.members(env.DB, organization.id)).filter((row) => row.role === 'director');
    if (directors.length) await env.DB.batch(directors.flatMap(({ user_id: user }) => notice(env, { key: `team_advice:${key}:${user}`, user, ...text })));
}

// ---------- Quien dirige ----------

export async function ask(env, { organization, by, title, category, body }) {
    const id = newId();
    if (!(await OrganizationCase.create(env.DB, { id, messageId: newId(), organizationId: organization.id, title, category, body, by: by.id, at: new Date().toISOString() }, AT_ONCE))) throw conflict(`Ya tienes ${AT_ONCE} consultas sin responder. Espera la respuesta antes de escribir otra.`);
    await settle(env, organization);
    return { id };
}
export async function write(env, { organization, by, id, body }) {
    await found(env, organization.id, id);
    if (!(await OrganizationCase.write(env.DB, { id: newId(), caseId: id, by: by.id, solara: false, body, at: new Date().toISOString(), waiting: true, state: null }))) throw conflict(CLOSED);
    await settle(env, organization);
}
/** Un documento en una consulta abierta. Se guarda primero el archivo; si el mensaje no queda, la limpieza diaria lo borra. */
export async function attach(env, { organization, by, id, file }) {
    await found(env, organization.id, id);
    const key = `cases/${organization.id}/${newId()}.${file.ext}`;
    await SubmissionFile.hold(env.DB, key, new Date(Date.now() + 36e5).toISOString());
    await env.FILES.put(key, file.bytes, { httpMetadata: { contentType: file.type } });
    if (!(await OrganizationCase.write(env.DB, { id: newId(), caseId: id, by: by.id, solara: false, body: file.name, at: new Date().toISOString(), waiting: true, state: null, file: { ...file, key } }))) throw conflict(CLOSED);
    await OrganizationCase.keepFileStatement(env.DB, key).run();
    await settle(env, organization);
}
/** Confirma o no un trabajo a la medida, o da por resuelta una consulta. */
export async function decide(env, { organization, id, action }) {
    await found(env, organization.id, id);
    const at = new Date().toISOString();
    if (action === 'accept') {
        const { quarter, projects, projectLimit } = await usage(env, organization);
        if (await OrganizationCase.accept(env.DB, organization.id, id, { at, since: quarter, limit: projectLimit })) return;
        throw conflict(projectLimit !== null && projects >= projectLimit ? 'Ya usaste los trabajos a la medida de este trimestre. Escríbenos aquí si necesitas otro.' : 'Esa propuesta ya no está pendiente.');
    }
    const change = action === 'decline' ? { from: ['proposed'], to: 'question' } : { from: ['question', 'proposed'], to: 'done' };
    if (!(await OrganizationCase.move(env.DB, organization.id, id, { ...change, at }))) throw conflict(action === 'decline' ? 'Esa propuesta ya no está pendiente.' : CLOSED);
    await settle(env, organization);
}

const fileOf = (entry) => (entry.file_key ? { file: { id: entry.id, name: entry.file_name, size: entry.file_size } } : {});
const caseView = (row) => ({ id: row.id, title: row.title, category: row.category, state: row.state, waiting: Boolean(row.waiting), dueOn: row.due_on, at: row.created_at, acceptedAt: row.accepted_at });
/** Lo que ve quien dirige: sus consultas y el plazo. Los minutos no salen de Solara. */
export async function forDirector(env, organization) {
    const [cases, use] = await Promise.all([OrganizationCase.all(env.DB, organization.id, SHOWN), usage(env, organization)]);
    return {
        cases: cases.map((row) => ({ ...caseView(row), messages: row.messages.map((entry) => ({ solara: Boolean(entry.from_solara), name: entry.from_solara ? 'Solara' : entry.full_name, body: entry.body, at: entry.created_at, ...fileOf(entry) })) })),
        days: use.slow ? LATER : SOON, backOn: use.slow ? use.nextMonth : null, projects: { used: use.projects, limit: use.projectLimit, renewsOn: use.nextQuarter }
    };
}

// ---------- El equipo de Solara ----------

export async function forTeam(env, organization) {
    const [cases, use] = await Promise.all([OrganizationCase.all(env.DB, organization.id, SHOWN), usage(env, organization)]);
    return {
        cases: cases.map((row) => ({ ...caseView(row), messages: row.messages.map((entry) => ({ solara: Boolean(entry.from_solara), name: entry.full_name, body: entry.body, at: entry.created_at, minutes: entry.minutes, ...fileOf(entry) })) })),
        minutes: use.minutes, limit: use.limit, projects: { used: use.projects, limit: use.projectLimit }
    };
}
const MOVES = { answer: null, propose: 'proposed', done: 'done' };
/** Responde y anota lo que tomó. «propose» la vuelve un trabajo a la medida por confirmar; «done» la cierra. */
export async function reply(env, { organization, by, id, body, minutes, action }) {
    const row = await found(env, organization.id, id);
    if (action === 'propose' && row.state !== 'question') throw conflict('Ya es un trabajo a la medida.');
    const messageId = newId();
    if (!(await OrganizationCase.write(env.DB, { id: messageId, caseId: id, by: by.id, solara: true, body, minutes, at: new Date().toISOString(), waiting: false, state: MOVES[action] }))) throw conflict('Esa consulta ya se cerró.');
    await settle(env, organization);
    await tellDirectors(env, organization, messageId, say.teamAdvice({ id: organization.id, title: row.title, body, proposed: action === 'propose' }));
}
export const setMinutes = (env, id, minutes) => OrganizationCase.setMinutes(env.DB, id, minutes);
