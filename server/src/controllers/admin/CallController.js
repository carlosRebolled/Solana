// Panel: llamadas con estudiantes y el horario en que se atienden. Administración y colaboración.
import { isConfirmed, json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { pageRequest } from '../../requests/site.js';
import { hoursRequest, proposalRequest, teamChangeRequest, viewRequest } from '../../requests/calls.js';
import { callCounts, changeCall, proposeCall, saveHours, teamCalls, teamHours } from '../../services/CallService.js';

export async function index(request, env) {
    const user = await authorize(env, request, 'calls');
    const url = new URL(request.url);
    const filters = viewRequest(url);
    if (filters.only) return json({ counts: await callCounts(env) });
    const { page, pageSize, limit, offset } = pageRequest(url);
    return json({ ...(await teamCalls(env, user, { ...filters, limit, offset })), page, pageSize });
}

const answer = async (env, user, id, status = 200) => json({ call: (await teamCalls(env, user, { id })).calls[0], counts: await callCounts(env) }, { status });

export async function store(request, env) {
    const user = await authorize(env, request, 'calls');
    const row = await proposeCall(env, user, proposalRequest(await readJson(request), Date.now()));
    await audit(env, request, user, 'call.propose', row.id);
    return answer(env, user, row.id, 201);
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'calls');
    const { action } = await changeCall(env, user, id, teamChangeRequest(await readJson(request)), { confirmed: isConfirmed(request) });
    await audit(env, request, user, action, id);
    return answer(env, user, id);
}

export async function hours(request, env) {
    await authorize(env, request, 'calls');
    return json(await teamHours(env));
}

export async function putHours(request, env) {
    const user = await authorize(env, request, 'calls');
    const data = hoursRequest(await readJson(request));
    const { outside } = await saveHours(env, user, data, { confirmed: isConfirmed(request) });
    await audit(env, request, user, 'call.hours', null);
    return json({ ...(await teamHours(env)), outside });
}
