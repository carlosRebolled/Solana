// Lo que planea quien dirige: puestos, sedes, plan del año, manuales, temporada siguiente y la encuesta del piloto; y los archivos de sus consultas.
import { json, notFound, readJson } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requireUser, takeAttempt } from '../lib/auth.js';
import { asDownload, asPreview } from '../lib/streaming.js';
import { directorOf, memberOf } from '../policies/OrganizationPolicy.js';
import { abilities } from '../policies/StaffPolicy.js';
import { OrganizationCase } from '../models/OrganizationCase.js';
import * as growth from '../services/TeamGrowthService.js';
import { attach } from '../services/AdviceService.js';
import { refreshSubscription as refresh, startSubscription, stopSubscription } from '../services/SubscriptionService.js';
import { answerSurvey } from '../services/PilotService.js';
import { workFileRequest } from '../requests/coursework.js';
import { goalRequest, manualRequest, markRequest, nextSeasonRequest, placeRequest, positionRequest, publishRequest, siteRequest, subscriptionRequest, surveyRequest, switchRequest } from '../requests/organizations.js';

// Una acción de quien dirige: permiso, trabajo y registro. `read` valida lo que mandó.
const directed = (action, read, work, status = 200) => async (request, env, params) => {
    const by = await requireUser(env, request);
    const { organization } = await directorOf(env, by, params.id);
    const data = read ? read(await readJson(request)) : null;
    const result = await work(env, { organization, by, data, params, origin: new URL(request.url).origin });
    if (action) await audit(env, request, by, `organization.${action}`, params.id);
    return json(result ?? { ok: true }, { status });
};

export const createPosition = directed('position', positionRequest, (env, { organization, by, data }) => growth.savePosition(env, { organization, by, ...data }), 201);
export const updatePosition = directed('position', positionRequest, (env, { organization, by, data, params }) => growth.savePosition(env, { organization, by, id: params.position, ...data }));
export const deletePosition = directed('position_delete', null, (env, { params }) => growth.deletePosition(env, params.id, params.position));
export const place = directed('place', placeRequest, (env, { organization, by, data }) => growth.place(env, { organization, by, ...data }));
export const createSite = directed('site', siteRequest, (env, { params, data }) => growth.addSite(env, params.id, data), 201);
export const deleteSite = directed('site_delete', null, (env, { params }) => growth.deleteSite(env, params.id, params.site));
export const createGoal = directed('goal', goalRequest, (env, { params, data }) => growth.addGoal(env, params.id, data), 201);
export const markGoal = directed(null, markRequest, (env, { params, data }) => growth.markGoal(env, params.id, params.goal, data));
export const deleteGoal = directed('goal_delete', null, (env, { params }) => growth.deleteGoal(env, params.id, params.goal));
export async function createManual(request, env, { id }) {
    const by = await requireUser(env, request);
    await directorOf(env, by, id);
    await takeAttempt(env, { [`manual:${id}`]: 30 });
    const result = await growth.addManual(env, id, await manualRequest(request));
    await audit(env, request, by, 'organization.manual', id);
    return json(result, { status: 201 });
}
export const publishManual = directed('manual_publish', publishRequest, async (env, { params, data }) => { await growth.publishManual(env, params.id, params.manual, data); });
export const deleteManual = directed('manual_delete', null, (env, { params }) => growth.deleteManual(env, params.id, params.manual));
export const nextSeason = directed('next_season', nextSeasonRequest, (env, { organization, data }) => growth.nextSeason(env, organization, data));
export const autoRemind = directed('auto_remind', switchRequest, async (env, { params, data }) => { await growth.setAutoRemind(env, params.id, data); });
export const survey = directed('survey', surveyRequest, (env, { params, by, data }) => answerSurvey(env, params.id, data, by), 201);

export const subscribe = directed('subscribe', subscriptionRequest, (env, { organization, by, data, origin }) => startSubscription(env, { organization, by, origin, ...data }), 201);
export const refreshSubscription = directed(null, null, (env, { params }) => refresh(env, params.id));
export const unsubscribe = directed('unsubscribe', null, async (env, { params }) => { await stopSubscription(env, params.id); });

export async function readManual(request, env, { id, manual }) {
    const user = await requireUser(env, request);
    await memberOf(env, user, id);
    await growth.readManual(env, id, manual, user);
    return json({ ok: true });
}

// Lo descarga quien está en esa organización; su equipo, desde que se publica. Para los demás no existe.
export async function manualFile(request, env, { manual }) {
    const user = await requireUser(env, request);
    const found = await growth.manualFile(env, manual);
    if (!found) throw notFound('Archivo no encontrado.');
    const { member } = await memberOf(env, user, found.file.organization_id);
    const object = found.out || member.role === 'director' ? await env.FILES.get(found.file.key) : null;
    if (!object) throw notFound('Archivo no encontrado.');
    return new URL(request.url).searchParams.has('view') ? asPreview(object, found.file) : asDownload(object, found.file);
}

export async function storeCaseFile(request, env, { id, case: caseId }) {
    const by = await requireUser(env, request);
    const { organization } = await directorOf(env, by, id);
    await takeAttempt(env, { [`casefile:${id}`]: 20 });
    await attach(env, { organization, by, id: caseId, file: await workFileRequest(request) });
    return json({ ok: true }, { status: 201 });
}
// Lo descargan quienes dirigen esa organización y el equipo de Solara que las atiende. Para los demás no existe.
export async function caseFile(request, env, { message }) {
    const user = await requireUser(env, request);
    const file = await OrganizationCase.file(env.DB, message);
    if (!file) throw notFound('Archivo no encontrado.');
    if (!abilities.sales(user)) await directorOf(env, user, file.organization_id);
    const object = await env.FILES.get(file.key);
    if (!object) throw notFound('Archivo no encontrado.');
    return asDownload(object, file);
}
