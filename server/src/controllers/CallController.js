// Llamadas con el equipo, del lado de quien estudia: las horas libres y la suya. Nunca se manda de quién es: siempre es la persona
// de la sesión. Cada respuesta trae todo puesto al día, para que la pantalla no pregunte otra vez.
import { json, readJson } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { callRequest, ownChangeRequest } from '../requests/calls.js';
import { cancelOwnCall, changeOwnCall, requestCall, studentCalls } from '../services/CallService.js';

export async function show(request, env) {
    return json(await studentCalls(env, await requireUser(env, request)));
}

export async function store(request, env) {
    const user = await requireUser(env, request);
    const body = await readJson(request);
    const { repeated } = await requestCall(env, user, (hours, now) => callRequest(body, hours, now));
    return json(await studentCalls(env, user), { status: repeated ? 200 : 201 });
}

export async function update(request, env, { id }) {
    const user = await requireUser(env, request);
    const body = await readJson(request);
    await changeOwnCall(env, user, id, ownChangeRequest(body), body, (hours, now) => callRequest(body, hours, now));
    return json(await studentCalls(env, user));
}

export async function destroy(request, env, { id }) {
    const user = await requireUser(env, request);
    await cancelOwnCall(env, user, id);
    return json(await studentCalls(env, user));
}
