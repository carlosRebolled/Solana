// El equipo por puestos y sedes: los cursos que lleva cada puesto, el cupo por trimestre, los recordatorios automáticos, los repasos, el plan
// del año, los manuales y la temporada siguiente.
import { badRequest, conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { schoolToday } from '../lib/courseSale.js';
import { addDays } from '../../../site/js/coursework-rules.js';
import { refreshOn } from '../../../site/js/team-rules.js';
import { Organization } from '../models/Organization.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { OrganizationPlanning } from '../models/OrganizationPlanning.js';
import { OrganizationPosition } from '../models/OrganizationPosition.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { OrganizationConsent } from '../models/OrganizationConsent.js';
import { periods } from './AdviceService.js';
import { send, snapshot } from './TeamLifeService.js';
import { training } from './TeamTrainingService.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

const POSITIONS = 40;
const SITES = 40;
const GOALS = 80;
const MANUALS = 60;
const REMIND_BEFORE = [7, 1]; // días antes de la fecha de fin
const LATE_EVERY = 7; // después, una vez por semana
const LATE_WEEKS = 4; // y no más de un mes: luego le toca hablarle a quien dirige

const now = () => new Date().toISOString();
const unique = (error, text, field) => { if (/UNIQUE/i.test(String(error?.message))) throw conflict(text, { field }); throw error; };
const need = (done, text) => { if (!done) throw notFound(text); };

// ---------- Cupo de cursos ----------

/** Con cupo, nadie recibe más cursos nuevos de los que incluye el plan en el trimestre. `people`: a quiénes se les asignaría uno más. */
export async function ensureQuota(env, organization, people) {
    if (!organization.course_quota || !people.length) return;
    const used = await OrganizationPosition.assignedSince(env.DB, organization.id, periods(schoolToday()).quarter);
    const wanted = new Map();
    for (const user of people) wanted.set(user, (wanted.get(user) ?? 0) + 1);
    const over = [...wanted].filter(([user, more]) => (used.get(user) ?? 0) + more > organization.course_quota);
    if (over.length) throw conflict(`El plan incluye ${organization.course_quota} ${organization.course_quota === 1 ? 'curso' : 'cursos'} por persona en el trimestre y ${over.length} ${over.length === 1 ? 'persona ya los usó' : 'personas ya los usaron'}.`, { field: 'people' });
}

// ---------- Puestos ----------

// Asigna lo que le falta a la gente de cada puesto, abre sus clases y le avisa.
async function assignMissing(env, organization, by) {
    const rows = await OrganizationPosition.missing(env.DB, organization.id);
    if (!rows.length) return 0;
    await ensureQuota(env, organization, rows.map((row) => row.user_id));
    const at = now();
    await env.DB.batch([OrganizationPosition.assignStatement(env.DB, organization.id, rows, by?.id ?? null, at), ...OrganizationCourse.accessStatements(env.DB, organization.id, at)]);
    const track = new Map((await OrganizationCourse.track(env.DB, organization.id)).map((row) => [row.course_id, row]));
    await send(env, rows, ({ user_id: user, course_id: course }) => notice(env, { key: `team_course:${organization.id}:${user}:${course}:${at}`, user, course, at, ...say.teamCourse({ organization: organization.name, course: { ...track.get(course), id: course }, dueOn: track.get(course).due_on, opensOn: track.get(course).opens_on > schoolToday() ? track.get(course).opens_on : null }) }, ['enrolled', user, course]));
    return rows.length;
}
export async function savePosition(env, { organization, by, id = null, name, months, courses }) {
    const all = await OrganizationPosition.all(env.DB, organization.id);
    if (id) need(all.some((row) => row.id === id), 'Ese puesto ya no está.');
    else if (all.length >= POSITIONS) throw conflict(`Ya hay ${POSITIONS} puestos. Borra los que no uses.`);
    const track = new Set((await OrganizationCourse.track(env.DB, organization.id)).map((row) => row.course_id));
    if (courses.some((row) => !track.has(row.course))) throw notFound('Ese curso no está en la ruta de tu organización.');
    const key = id ?? newId();
    try { await env.DB.batch(OrganizationPosition.saveStatements(env.DB, { id: key, organizationId: organization.id, name, months, courses, at: now() })); } catch (error) { unique(error, 'Ya hay un puesto con ese nombre.', 'name'); }
    return { id: key, assigned: await assignMissing(env, organization, by) };
}
export async function deletePosition(env, id, position) { need(await OrganizationPosition.delete(env.DB, id, position), 'Ese puesto ya no está.'); }

/** El puesto, la sede o el último día de unas personas. Con el puesto reciben sus cursos obligatorios; los que ya tenían se quedan. */
export async function place(env, { organization, by, people, column, value }) {
    if (value && column === 'position') need((await OrganizationPosition.all(env.DB, organization.id)).some((row) => row.id === value), 'Ese puesto ya no está.');
    if (value && column === 'site') need((await OrganizationPosition.sites(env.DB, organization.id)).some((row) => row.id === value), 'Esa sede ya no está.');
    if (column === 'ends' && value && value < schoolToday()) throw badRequest('Elige hoy o un día que no haya pasado.', { field: 'value' });
    need((await OrganizationPosition.setStatement(env.DB, organization.id, column, value, people).run()).meta.changes, 'Esa persona ya no está en tu equipo.');
    return { assigned: column === 'position' && value ? await assignMissing(env, organization, by) : 0 };
}

// ---------- Sedes ----------

export async function addSite(env, id, name) {
    if ((await OrganizationPosition.sites(env.DB, id)).length >= SITES) throw conflict(`Ya hay ${SITES} sedes. Borra las que no uses.`);
    const site = newId();
    try { await OrganizationPosition.addSite(env.DB, site, id, name, now()); } catch (error) { unique(error, 'Ya hay una sede con ese nombre.', 'name'); }
    return { id: site };
}
export async function deleteSite(env, id, site) { need(await OrganizationPosition.deleteSite(env.DB, id, site), 'Esa sede ya no está.'); }

// ---------- Plan del año y manuales ----------

export async function addGoal(env, id, { quarter, title }) {
    if ((await OrganizationPlanning.goals(env.DB, id)).length >= GOALS) throw conflict(`Ya hay ${GOALS} metas. Borra las que ya no sirvan.`);
    const goal = newId();
    await OrganizationPlanning.addGoal(env.DB, { id: goal, organizationId: id, quarter, title, at: now() });
    return { id: goal };
}
export async function markGoal(env, id, goal, done) { need(await OrganizationPlanning.markGoal(env.DB, id, goal, done ? now() : null), 'Esa meta ya no está.'); }
export async function deleteGoal(env, id, goal) { need(await OrganizationPlanning.deleteGoal(env.DB, id, goal), 'Esa meta ya no está.'); }

// Publicado: el equipo ya lo ve. Los enlaces de antes no tienen día.
const isOut = (row, today = schoolToday()) => !row.publish_on || row.publish_on <= today;
const upcoming = (day) => { if (day && day <= schoolToday()) throw badRequest('Elige un día que todavía no haya llegado.', { field: 'publish_on' }); return day ?? schoolToday(); };

/** Guarda el PDF o el Word y lo publica hoy o el día `publishOn`. El archivo se anota antes de subirlo: si algo falla a medias, la limpieza diaria lo borra. */
export async function addManual(env, id, { title, publishOn, file }) {
    const day = upcoming(publishOn);
    if ((await OrganizationPlanning.manuals(env.DB, id)).length >= MANUALS) throw conflict(`Ya hay ${MANUALS} manuales. Borra los que ya no sirvan.`);
    const manual = newId();
    const key = `manuals/${id}/${manual}.${file.ext}`;
    await SubmissionFile.hold(env.DB, key, new Date(Date.now() + 36e5).toISOString());
    await env.FILES.put(key, file.bytes, { httpMetadata: { contentType: file.type } });
    await OrganizationPlanning.addManual(env.DB, { id: manual, organizationId: id, title, file: { ...file, key }, publishOn: day, at: now() });
    await OrganizationPlanning.keepManualFile(env.DB, key);
    if (!publishOn) await announceManuals(env, schoolToday(), manual);
    return { id: manual };
}
/** Lo publica ya (sin día) o lo deja para otro día. */
export async function publishManual(env, id, manual, publishOn) {
    need(await OrganizationPlanning.publishManual(env.DB, id, manual, upcoming(publishOn)), 'Ese manual ya no está.');
    if (!publishOn) await announceManuals(env, schoolToday(), manual);
}
/** Avisa al equipo, una sola vez por manual. Lo llama también la tarea diaria, que mira tres días atrás por si un día no corrió. */
export async function announceManuals(env, today = schoolToday(), id = null) {
    const rows = await OrganizationPlanning.manualsToAnnounce(env.DB, { from: addDays(today, -3), to: today, id, at: now() });
    return send(env, rows, (row) => notice(env, { key: `team_manual:${row.id}:${row.user_id}`, user: row.user_id, ...say.teamManual({ organization: row.name, id: row.organization_id, title: row.title }) }));
}
/** El archivo, si quien lo pide lo puede ver: el equipo, desde el día en que se publica. */
export async function manualFile(env, manual) {
    const file = await OrganizationPlanning.manualFile(env.DB, manual);
    return file && { file, out: isOut(file) };
}
export async function deleteManual(env, id, manual) { need(await OrganizationPlanning.deleteManual(env.DB, id, manual), 'Ese manual ya no está.'); }
export async function readManual(env, id, manual, user) { need(await OrganizationPlanning.readManual(env.DB, id, manual, user.id, now(), schoolToday()), 'Ese manual ya no está.'); }

// ---------- Temporada siguiente ----------

/** Corre las fechas a la temporada nueva y deja las tareas del calendario sin marcar. Los puestos, los cursos y los certificados se quedan. */
export async function nextSeason(env, organization, day) {
    if (day <= schoolToday()) throw badRequest('Elige un día que todavía no haya llegado.', { field: 'season_on' });
    if (organization.season_on && day <= organization.season_on) throw badRequest('Elige un día después del inicio de la temporada actual.', { field: 'season_on' });
    const shift = organization.season_on ? Math.round((Date.parse(day) - Date.parse(organization.season_on)) / 864e5) : 0;
    await env.DB.batch(OrganizationPlanning.nextSeasonStatements(env.DB, organization.id, day, shift));
    return { shift };
}

// ---------- Lo que se ve ----------

export async function forDirector(env, organization) {
    const { id } = organization;
    const [positions, sites, goals, manuals, used, former] = await Promise.all([OrganizationPosition.all(env.DB, id), OrganizationPosition.sites(env.DB, id), OrganizationPlanning.goals(env.DB, id), OrganizationPlanning.manuals(env.DB, id),
        organization.course_quota ? OrganizationPosition.assignedSince(env.DB, id, periods(schoolToday()).quarter) : new Map(), OrganizationPosition.former(env.DB, id)]);
    return {
        view: {
            positions: positions.map((row) => ({ id: row.id, name: row.name, months: row.refresh_months, courses: row.courses })), sites,
            goals: goals.map((row) => ({ id: row.id, quarter: row.quarter, title: row.title, doneAt: row.done_at })), manuals: manuals.map(manualView), former: former.map(({ left_at: leftAt, ...row }) => ({ ...row, leftAt })),
            autoRemind: Boolean(organization.auto_remind), quota: organization.course_quota
        },
        member: (row) => ({ position: row.position_id, site: row.site_id, endsOn: row.ends_on, returning: Boolean(row.returned), ...(organization.course_quota ? { quotaUsed: used.get(row.user_id) ?? 0 } : {}) })
    };
}
const manualView = (row) => ({ id: row.id, title: row.title, url: row.file_name ? `/api/manual-files/${row.id}` : row.url, file: row.file_name ? { name: row.file_name, size: row.file_size } : null, publishOn: row.publish_on, published: isOut(row), readers: row.readers });
export const manualsFor = async (env, id, userId) => (await OrganizationPlanning.manuals(env.DB, id)).filter((row) => isOut(row)).map(({ readers, ...row }) => ({ ...manualView(row), readers: undefined, read: readers.includes(userId) }));
export const setAutoRemind = (env, id, on) => Organization.setAutoRemind(env.DB, id, on);

// ---------- Cada día ----------

/** A quién le toca hoy un recordatorio: 7 días y 1 día antes, y después una vez por semana durante un mes. */
export function dueReminder({ state, dueOn, access = 'open' }, today) {
    if (state === 'finished' || !dueOn || access !== 'open') return false;
    const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / 864e5);
    return days >= 0 ? REMIND_BEFORE.includes(days) : -days % LATE_EVERY === 1 && -days <= LATE_EVERY * LATE_WEEKS;
}
/** Los recordatorios del día y los repasos que tocan, solo en organizaciones abiertas que no los apagaron. Usa la misma clave que «Recordarle»: nadie recibe dos el mismo día. */
export async function automaticReminders(env, today = schoolToday()) {
    let sent = 0;
    for (const organization of (await Organization.all(env.DB)).filter((row) => row.active && row.auto_remind && (!row.ends_at || row.ends_at >= now()))) {
        const [{ track, of }, members, positions] = await Promise.all([training(env, organization.id), Organization.members(env.DB, organization.id), OrganizationPosition.all(env.DB, organization.id)]);
        const pending = members.map(({ user_id: user }) => ({ user, courses: of(user).filter((row) => dueReminder(row, today)).map((row) => ({ ...track.find((course) => course.id === row.course), dueOn: row.dueOn })) })).filter((row) => row.courses.length);
        sent += await send(env, pending, ({ user, courses }) => notice(env, { key: `team_reminder:${organization.id}:${user}:${today}`, user, ...say.teamReminder({ organization: organization.name, id: organization.id, courses }) }));
        const opened = members.flatMap(({ user_id: user }) => of(user).filter((row) => row.opensOn === today && row.access === 'open').map((row) => ({ user, row })));
        sent += await send(env, opened, ({ user, row }) => notice(env, { key: `team_opened:${organization.id}:${user}:${row.course}:${today}`, user, course: row.course, ...say.teamOpened({ organization: organization.name, course: track.find((course) => course.id === row.course), dueOn: row.dueOn }) }));
        const again = members.flatMap((member) => of(member.user_id).map((row) => ({ user: member.user_id, row, on: refreshOn(row, positions.find((position) => position.id === member.position_id)?.refresh_months) }))).filter(({ on }) => on && on <= today && on > addDays(today, -30));
        sent += await send(env, again, ({ user, row, on }) => notice(env, { key: `team_refresh:${organization.id}:${user}:${row.course}:${on}`, user, course: row.course, ...say.teamRefresh({ organization: organization.name, course: track.find((course) => course.id === row.course) }) }));
    }
    return sent;
}
/** Quien tenía un último día y ya pasó sale del equipo: su asiento queda libre y conserva su cuenta y sus certificados. */
export async function finishStays(env, today = schoolToday()) {
    for (const { organization_id: id, user_id: user } of await OrganizationPosition.finishedStay(env.DB, today)) {
        const at = now();
        const records = await snapshot(env, id, user);
        await env.DB.batch([Organization.leaveStatement(env.DB, id, user, null, at), ...OrganizationCourse.accessStatements(env.DB, id, at), ...records, OrganizationConsent.cancelStatement(env.DB, id, user)]);
    }
}
