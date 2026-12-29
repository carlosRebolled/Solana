// La asesoría de una organización: consultas con su plazo, de una en una, y trabajos a la medida que quien dirige confirma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periods, workdaysAfter } from '../../src/services/AdviceService.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { all, api, run, school } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';

const PANEL = '/api/admin/organizations';
const today = schoolToday();

async function camp(plan = 'essential') {
    const env = await school();
    await seed(env, { users: ['dora', 'luz', 'eva'].map((id) => ({ id, name: id })) });
    const call = (who, method, path, body) => api(env, who, method, path, body);
    const open = async (director) => {
        const { id } = await call('jefa', 'POST', PANEL, { name: `Campamento de ${director}`, plan, seats: 8, contact: '', notes: '', courses: ['campo'] });
        const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: `${director}@example.test` });
        await call(director, 'POST', '/api/me/organizations', { token: link.split('#organizacion/')[1], accept: true });
        return id;
    };
    const [id, other] = [await open('dora'), await open('eva')];
    const path = `/api/me/organizations/${id}`;
    const seen = async (who = 'dora') => (await call(who, 'GET', path)).organization;
    await call('luz', 'POST', '/api/me/organizations', { token: (await seen()).link.split('#organizacion/')[1], accept: true });
    return {
        env, call, id, path, seen, other,
        ask: (title, who = 'dora') => call(who, 'POST', `${path}/cases`, { title, body: `Pregunta: ${title}` }),
        reply: (caseId, body, organization = id) => call('jefa', 'POST', `${PANEL}/${organization}/cases/${caseId}/messages`, { body: 'Respuesta de Solara', minutes: 0, action: 'answer', ...body }),
        decide: (caseId, action) => call('dora', 'PUT', `${path}/cases/${caseId}`, { action }),
        find: async (caseId) => (await seen()).advice.cases.find((row) => row.id === caseId)
    };
}

test('los plazos se cuentan de lunes a viernes y los periodos empiezan a medianoche de Costa Rica', () => {
    assert.equal(workdaysAfter('2027-01-08', 1), '2027-01-11', 'el viernes pasa al lunes');
    assert.equal(workdaysAfter('2027-01-07', 3), '2027-01-12');
    assert.deepEqual(periods('2026-12-29'), { month: '2026-12-01T06:00:00.000Z', quarter: '2026-10-01T06:00:00.000Z', nextMonth: '2027-01-01', nextQuarter: '2027-01-01' });
    assert.equal(periods('2027-05-10').quarter, '2027-04-01T06:00:00.000Z');
});

test('una consulta a la vez: la segunda espera y recibe su plazo al llegar su turno', async () => {
    const { env, call, ask, reply, find, path, seen, id } = await camp();
    const [first, second] = [await ask('Primera duda'), await ask('Segunda duda')];
    assert.equal(first.status, 201);
    assert.equal((await find(first.id)).dueOn, workdaysAfter(today, 1));
    assert.equal((await find(second.id)).dueOn, null);
    assert.equal((await call('jefa', 'GET', PANEL)).organizations.find((row) => row.id === id).cases_waiting, 2);
    // Agregar algo a la que espera no la manda al final ni cambia su plazo.
    await call('dora', 'POST', `${path}/cases/${first.id}/messages`, { body: 'Otro detalle' });
    assert.equal((await find(first.id)).dueOn, workdaysAfter(today, 1));
    assert.equal((await reply(first.id, { minutes: 12 })).status, 201);
    const [answered, next] = [await find(first.id), await find(second.id)];
    assert.deepEqual([answered.waiting, answered.dueOn, answered.messages.length], [false, null, 3]);
    assert.equal(next.dueOn, workdaysAfter(today, 1));
    assert.deepEqual([answered.messages[2].name, answered.messages[2].minutes], ['Solara', undefined], 'quien dirige no ve los minutos ni quién respondió');
    assert.equal((await all(env, "SELECT 1 FROM notifications WHERE user_id = 'dora' AND event_key LIKE 'team_advice:%'")).length, 1);
    assert.equal((await seen('luz')).advice, undefined, 'el equipo no ve la asesoría');
});

test('pasado el tiempo del mes el plazo sube a 3 días y el canal sigue abierto', async () => {
    const { env, call, ask, reply, find, seen, id } = await camp();
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}/support`, { minutes: 30 })).status, 200);
    const first = await ask('Duda larga');
    await reply(first.id, { minutes: 30 });
    const { advice } = await seen();
    assert.deepEqual([advice.days, advice.backOn, advice.minutes, advice.limit], [3, periods(today).nextMonth, undefined, undefined]);
    const second = await ask('Otra duda');
    assert.equal((await find(second.id)).dueOn, workdaysAfter(today, 3));
    const team = await call('jefa', 'GET', `${PANEL}/${id}/cases`);
    assert.deepEqual([team.minutes, team.limit, team.cases.length], [30, 30, 2]);
    // Lo del mes pasado no cuenta.
    await run(env, "UPDATE organization_case_messages SET created_at = '2020-01-01T00:00:00.000Z'");
    assert.deepEqual([(await seen()).advice.days, (await seen()).advice.backOn], [1, null]);
    await call('jefa', 'PUT', `${PANEL}/${id}/support`, { minutes: null });
    assert.equal((await call('jefa', 'GET', `${PANEL}/${id}/cases`)).limit, null);
});

test('un trabajo a la medida empieza cuando quien dirige lo confirma, sin pasar de los de su plan', async () => {
    const { call, ask, reply, decide, find, seen, id } = await camp();
    const [one, two] = [await ask('Revisar el manual'), await ask('Diseñar una ruta')];
    assert.equal((await decide(one.id, 'accept')).status, 409, 'nadie lo ha propuesto');
    await reply(one.id, { action: 'propose', minutes: 5 });
    assert.equal((await reply(one.id, { action: 'propose' })).status, 409);
    assert.equal((await decide(one.id, 'accept')).status, 200);
    assert.equal((await find(one.id)).state, 'accepted');
    assert.deepEqual((await seen()).advice.projects.used, 1);
    // El tiempo del trabajo confirmado no gasta el de las consultas.
    await new Promise((done) => setTimeout(done, 5));
    await reply(one.id, { action: 'done', minutes: 200 });
    assert.equal((await call('jefa', 'GET', `${PANEL}/${id}/cases`)).minutes, 5);
    assert.equal((await find(one.id)).state, 'done');
    await reply(two.id, { action: 'propose' });
    const full = await decide(two.id, 'accept');
    assert.equal(full.status, 409);
    assert.match(full.message, /trimestre/);
    assert.equal((await decide(two.id, 'decline')).status, 200);
    assert.equal((await find(two.id)).state, 'question');
    assert.equal((await decide(two.id, 'close')).status, 200);
    assert.equal((await reply(two.id)).status, 409, 'ya se cerró');
});

test('cada organización ve solo lo suyo y el equipo no escribe consultas', async () => {
    const { call, ask, path, other, reply } = await camp();
    const { id } = await ask('Solo de Dora');
    assert.equal((await ask('No puedo', 'luz')).status, 403);
    assert.equal((await ask('No soy de aquí', 'eva')).status, 404);
    assert.equal((await call('eva', 'POST', `/api/me/organizations/${other}/cases/${id}/messages`, { body: 'Hola' })).status, 404);
    assert.equal((await reply(id, {}, other)).status, 404);
    assert.equal((await call('dora', 'GET', path.replace('/me/', '/admin/') + '/cases')).status, 403);
    assert.equal((await reply(id, { minutes: -1 })).status, 400);
    for (let n = 0; n < 9; n += 1) assert.equal((await ask(`Duda ${n}`)).status, 201);
    assert.equal((await ask('La once')).status, 409);
});
