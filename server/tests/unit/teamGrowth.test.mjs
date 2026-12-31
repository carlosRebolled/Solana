// El equipo por puestos y sedes: cursos de cada puesto, cupo, recordatorios, repasos, plan del año, manuales, temporada siguiente, archivos en
// las consultas y medidas de los pilotos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announceManuals, automaticReminders, dueReminder, finishStays } from '../../src/services/TeamGrowthService.js';
import { changeOf } from '../../src/services/PilotService.js';
import { lowUse, refreshOn } from '../../../site/js/team-rules.js';
import { addDays } from '../../../site/js/coursework-rules.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { all, api, inbox, one, run, school, send, PDF, PNG } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';

const PANEL = '/api/admin/organizations';
const today = schoolToday();

async function camp(extra = {}) {
    const env = await school();
    await seed(env, { users: ['dora', 'luz', 'leo', 'eva'].map((id) => ({ id, name: id })) });
    const call = (who, method, path, body) => api(env, who, method, path, body);
    const open = async (director) => {
        const data = { name: `Campamento de ${director}`, plan: 'pilot', seats: 8, contact: '', notes: '', courses: ['campo'], ...extra };
        const { id } = await call('jefa', 'POST', PANEL, data);
        const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: `${director}@example.test` });
        await call(director, 'POST', '/api/me/organizations', { token: link.split('#organization/')[1], accept: true });
        return id;
    };
    const [id, other] = [await open('dora'), await open('eva')];
    const path = `/api/me/organizations/${id}`;
    const seen = async (who = 'dora') => (await call(who, 'GET', path)).organization;
    const enter = async (who) => call(who, 'POST', '/api/me/organizations', { token: (await seen()).link.split('#organization/')[1], accept: true });
    await enter('luz'); await enter('leo');
    const member = async (who) => (await seen()).members.find((row) => row.id === who);
    return { env, call, id, other, path, seen, enter, member, dora: (method, rest, body) => call('dora', method, path + rest, body) };
}
const guard = (courses = [{ course: 'campo', who: 'all' }], more = {}) => ({ name: 'Consejero', months: null, courses, ...more });

test('puestos: al dar el puesto se asignan sus cursos, se abren las clases y llega el aviso; cambiarlo no quita lo que ya tenía', async () => {
    const { env, dora, member, seen } = await camp();
    const { id } = await dora('POST', '/positions', guard());
    assert.deepEqual((await member('luz')).courses, []);
    assert.equal((await dora('PUT', '/places', { people: ['luz'], column: 'position', value: id })).assigned, 1);
    assert.equal((await member('luz')).position, id);
    assert.equal((await member('luz')).courses[0].course, 'campo');
    assert.ok(await one(env, "SELECT 1 FROM enrollments WHERE user_id = 'luz' AND course_id = 'campo'"));
    assert.equal((await inbox(env, 'luz')).filter((row) => /asignó un curso/.test(row.title_es)).length, 1);
    assert.deepEqual((await member('leo')).courses, [], 'solo a quien tiene el puesto');
    // Un curso agregado después al puesto le llega a su gente; otra vez, no repite.
    assert.equal((await dora('PUT', `/positions/${id}`, guard())).assigned, 0);
    await dora('PUT', '/places', { people: ['luz'], column: 'position', value: null });
    assert.equal((await member('luz')).courses.length, 1);
    await dora('PUT', '/places', { people: ['luz'], column: 'position', value: id });
    await dora('DELETE', `/positions/${id}`);
    assert.equal((await member('luz')).position, null);
    assert.deepEqual((await seen()).positions, []);
});

test('puestos: nombre repetido, curso fuera de la ruta y puestos de otra organización no se aceptan', async () => {
    const { call, dora, other } = await camp();
    await dora('POST', '/positions', guard());
    assert.equal((await dora('POST', '/positions', guard())).status, 409);
    assert.equal((await dora('POST', '/positions', guard([{ course: 'sendero', who: 'all' }], { name: 'Guía' }))).status, 404);
    const theirs = await call('eva', 'POST', `/api/me/organizations/${other}/positions`, guard());
    assert.equal((await dora('PUT', '/places', { people: ['luz'], column: 'position', value: theirs.id })).status, 404);
    assert.equal((await dora('PUT', `/positions/${theirs.id}`, guard())).status, 404);
    assert.equal((await dora('DELETE', `/positions/${theirs.id}`)).status, 404);
});

test('solo quien dirige planea: el equipo y otras organizaciones no pueden', async () => {
    const { call, path } = await camp();
    const tries = [['POST', '/positions', guard()], ['PUT', '/places', { people: ['luz'], column: 'site', value: null }], ['POST', '/sites', { name: 'Norte' }], ['POST', '/goals', { quarter: '2027-1', title: 'Meta' }], ['POST', '/manuals', { title: 'Manual', url: 'https://a.test' }],
        ['POST', '/next-season', { season_on: addDays(today, 90) }], ['PUT', '/auto-remind', { on: false }], ['POST', '/surveys', { moment: 'start', hours: 2 }]];
    for (const [method, rest, body] of tries) {
        assert.equal((await call('luz', method, path + rest, body)).status, 403, rest);
        assert.equal((await call('eva', method, path + rest, body)).status, 404, rest);
    }
});

test('personal nuevo y que regresa: cada quien recibe lo suyo', async () => {
    const { env, dora, member, call, path, enter } = await camp();
    await dora('PUT', '/courses/campo', { everyone: false, people: ['luz'] });
    await call('luz', 'DELETE', path);
    await enter('luz');
    assert.equal((await member('luz')).returning, true);
    assert.equal((await member('leo')).returning, false);
    await run(env, "DELETE FROM organization_assignments WHERE user_id = 'luz'");
    const { id } = await dora('POST', '/positions', guard([{ course: 'campo', who: 'new' }]));
    await dora('PUT', '/places', { people: ['luz', 'leo'], column: 'position', value: id });
    assert.deepEqual([(await member('luz')).courses.length, (await member('leo')).courses.length], [0, 1]);
    await dora('PUT', `/positions/${id}`, guard([{ course: 'campo', who: 'returning' }]));
    assert.equal((await member('luz')).courses.length, 1);
});

test('cupo: vacío no se cuenta; con cupo, no se pasa del número por trimestre', async () => {
    const free = await camp();
    assert.equal((await free.seen()).quota, null);
    const { dora, member } = await camp({ courses: ['campo'], course_quota: 1 });
    await dora('PUT', '/courses/campo', { everyone: false, people: ['luz'] });
    assert.equal((await member('luz')).quotaUsed, 1);
    assert.equal((await dora('PUT', '/courses/campo', { everyone: false, people: ['luz', 'leo'] })).people, 2, 'quien ya lo tenía no cuenta otra vez');
});
test('cupo: un curso más de lo incluido se rechaza y no se asigna', async () => {
    const { env, dora, member } = await camp({ course_quota: 1 });
    await run(env, "INSERT INTO organization_assignments (organization_id, user_id, course_id, assigned_at) SELECT id, 'luz', 'otro', ? FROM organizations WHERE name = 'Campamento de dora'", new Date().toISOString());
    const refused = await dora('PUT', '/courses/campo', { everyone: false, people: ['luz'] });
    assert.equal(refused.status, 409);
    assert.deepEqual((await member('luz')).courses.filter((row) => row.course === 'campo'), []);
});

test('recordatorios: 7 días y 1 día antes, y después cada semana por un mes', () => {
    const at = (days) => dueReminder({ state: 'started', dueOn: addDays('2027-03-10', days) }, '2027-03-10');
    assert.deepEqual([8, 7, 2, 1, 0, -1, -2, -8, -22, -29].map(at), [false, true, false, true, false, true, false, true, true, false]);
    assert.equal(dueReminder({ state: 'finished', dueOn: '2027-03-11' }, '2027-03-10'), false);
    assert.equal(dueReminder({ state: 'new', dueOn: null }, '2027-03-10'), false);
});
test('recordatorios automáticos: una vez al día, solo a quien le falta, y se pueden apagar', async () => {
    const { env, dora } = await camp();
    await dora('PUT', '/courses/campo', { everyone: false, people: ['luz'], due_on: addDays(today, 7) });
    assert.equal(await automaticReminders(env, today), 1);
    assert.equal(await automaticReminders(env, today), 0);
    assert.ok((await inbox(env, 'luz')).some((row) => /te recuerda/.test(row.title_es)));
    await dora('PUT', '/auto-remind', { on: false });
    assert.equal(await automaticReminders(env, addDays(today, 6)), 0);
});

test('repasos: el día sale de los meses del puesto y se avisa una sola vez', async () => {
    assert.equal(refreshOn({ state: 'finished', finishedAt: '2027-01-31T10:00:00Z' }, 1), '2027-02-28');
    assert.equal(refreshOn({ state: 'finished', finishedAt: '2027-01-31T10:00:00Z' }, null), null);
    assert.equal(refreshOn({ state: 'started', finishedAt: null }, 6), null);
    const { env, dora } = await camp();
    const { id } = await dora('POST', '/positions', guard(undefined, { months: 6 }));
    await dora('PUT', '/places', { people: ['luz'], column: 'position', value: id });
    await run(env, "INSERT INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons, issued_at) VALUES ('SFS-REPASO', 'luz', 'campo', 'Luz', 'Diseño de campo', 'Field design', 2, '2026-06-10T12:00:00Z')");
    assert.equal(await automaticReminders(env, '2026-12-10'), 1);
    assert.equal(await automaticReminders(env, '2026-12-11'), 0);
    assert.ok((await inbox(env, 'luz')).some((row) => /pide un repaso/.test(row.title_es)));
});

test('sedes y último día: se asignan, y al pasar el día la persona sale y conserva su cuenta', async () => {
    const { env, dora, member, seen } = await camp();
    const { id } = await dora('POST', '/sites', { name: 'Norte' });
    assert.equal((await dora('POST', '/sites', { name: 'norte' })).status, 409);
    await dora('PUT', '/places', { people: ['luz'], column: 'site', value: id });
    assert.equal((await member('luz')).site, id);
    assert.equal((await dora('PUT', '/places', { people: ['luz'], column: 'ends', value: addDays(today, -1) })).status, 400);
    await dora('PUT', '/places', { people: ['luz'], column: 'ends', value: today });
    await finishStays(env, today);
    assert.ok(await member('luz'), 'su último día todavía está');
    await finishStays(env, addDays(today, 1));
    assert.equal(await member('luz'), undefined);
    assert.ok(await one(env, "SELECT 1 FROM users WHERE id = 'luz'"));
    assert.deepEqual((await seen()).former.map((row) => row.email), ['luz@example.test']);
    await dora('DELETE', `/sites/${id}`);
    assert.deepEqual((await seen()).sites, []);
});

test('plan del año: metas por trimestre', async () => {
    const { dora, seen, call, path } = await camp();
    const { id } = await dora('POST', '/goals', { quarter: '2027-1', title: 'Preparar a consejeros nuevos' });
    assert.equal((await dora('POST', '/goals', { quarter: '2027-5', title: 'No existe' })).status, 400);
    await dora('PUT', `/goals/${id}`, { done: true });
    assert.ok((await seen()).goals[0].doneAt);
    await dora('DELETE', `/goals/${id}`);
    assert.deepEqual((await seen()).goals, []);
});

test('manuales: se suben en PDF o Word, se publican hoy o un día, y el equipo solo ve y descarga los publicados', async () => {
    const { env, dora, seen, call, path, other } = await camp();
    const add = (title, name, body = PDF, more = '') => dora('POST', `/manuals?title=${encodeURIComponent(title)}&filename=${encodeURIComponent(name)}${more}`, body);
    const notices = async () => (await inbox(env, 'luz')).filter((row) => /publicó un manual/.test(row.title_es));
    assert.equal((await add('Hoja', 'hoja.xlsx')).status, 400, 'no es PDF ni Word');
    assert.equal((await add('Foto', 'foto.pdf', PNG)).status, 400, 'el contenido no es de un PDF');
    assert.equal((await add('x', 'x.pdf')).status, 400);
    assert.equal((await add('Viejo', 'viejo.pdf', PDF, `&publish_on=${today}`)).status, 400, 'el día ya llegó');
    assert.equal((await call('luz', 'POST', `${path}/manuals?title=Manual&filename=a.pdf`, PDF)).status, 403);
    // Publicado hoy: se ve, se avisa una vez y se descarga.
    const { id } = await add('Manual del personal', 'manual personal.pdf');
    const [own] = (await seen('luz')).manuals;
    assert.deepEqual([own.title, own.file.name, own.read, own.readers], ['Manual del personal', 'manual personal.pdf', false, undefined], 'el equipo no ve quién leyó');
    assert.equal((await notices()).length, 1);
    const file = await send(env, 'luz', 'GET', own.url);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('Content-Disposition'), /^attachment/);
    assert.equal((await send(env, 'eva', 'GET', own.url)).status, 404, 'otra organización');
    await call('luz', 'PUT', `${path}/manuals/${id}/read`, {});
    assert.equal((await seen('luz')).manuals[0].read, true);
    assert.deepEqual((await seen()).manuals[0].readers, ['luz']);
    // Programado: solo quien dirige.
    const soon = addDays(today, 5);
    const later = await add('Manual de cocina', 'cocina.pdf', PDF, `&publish_on=${soon}`);
    const url = `/api/manual-files/${later.id}`;
    assert.deepEqual((await seen()).manuals.map((row) => [row.title, row.published, row.publishOn]), [['Manual de cocina', false, soon], ['Manual del personal', true, today]]);
    assert.equal((await seen('luz')).manuals.length, 1);
    assert.equal((await send(env, 'luz', 'GET', url)).status, 404);
    assert.equal((await send(env, 'dora', 'GET', url)).status, 200);
    assert.equal((await call('luz', 'PUT', `${path}/manuals/${later.id}/read`, {})).status, 404);
    // La vista previa: el mismo permiso, solo dentro del sitio, y solo en PDF.
    assert.equal((await send(env, 'luz', 'GET', `${url}?view=1`)).status, 404);
    const look = await send(env, 'dora', 'GET', `${url}?view=1`);
    assert.deepEqual(['Content-Type', 'Content-Disposition', 'X-Frame-Options', 'Content-Security-Policy'].map((name) => look.headers.get(name)), ['application/pdf', 'inline', 'SAMEORIGIN', "frame-ancestors 'self'"]);
    assert.match((await send(env, 'dora', 'GET', url)).headers.get('Content-Disposition'), /^attachment/);
    await announceManuals(env);
    assert.equal((await notices()).length, 1, 'todavía no toca');
    await announceManuals(env, soon); await announceManuals(env, soon);
    assert.equal((await notices()).length, 2, 'el día en que se publica, una sola vez');
    // Se publica antes, y se deja para después.
    assert.equal((await dora('PUT', `/manuals/${later.id}`, { publish_on: null })).ok, true);
    assert.equal((await seen('luz')).manuals.length, 2);
    await dora('PUT', `/manuals/${later.id}`, { publish_on: soon });
    assert.equal((await seen('luz')).manuals.length, 1);
    assert.equal((await call('eva', 'PUT', `/api/me/organizations/${other}/manuals/${id}`, { publish_on: null })).status, 404);
    // Al borrarlo, su archivo queda por borrar; el que se conserva, no.
    const trash = async () => (await all(env, 'SELECT key FROM file_trash')).map((row) => row.key).filter((key) => key.startsWith('manuals/'));
    assert.deepEqual(await trash(), []);
    await dora('DELETE', `/manuals/${id}`);
    assert.equal((await trash()).length, 1);
    // Un enlace de antes sigue sirviendo.
    await run(env, "INSERT INTO organization_manuals (id, organization_id, title, url, created_at) SELECT 'viejo', id, 'De antes', 'https://a.test/m.pdf', '2026-01-01' FROM organizations WHERE id = ?", path.split('/').pop());
    assert.deepEqual((await seen('luz')).manuals.map((row) => [row.url, row.file]), [['https://a.test/m.pdf', null]]);
});

test('temporada siguiente: corre las fechas los mismos días y deja la lista sin marcar', async () => {
    const { dora, seen, call, path } = await camp();
    const start = addDays(today, 10);
    await dora('PUT', '/season', { season_on: start });
    await dora('PUT', '/courses/campo', { everyone: true, due_on: addDays(today, 5) });
    const task = await dora('POST', '/tasks', { title: 'Leer el manual', due_on: addDays(today, 6) });
    await call('luz', 'PUT', `${path}/tasks/${task.id ?? (await seen()).tasks[0].id}/done`, { done: true });
    assert.equal((await dora('POST', '/next-season', { season_on: start })).status, 400);
    assert.equal((await dora('POST', '/next-season', { season_on: addDays(start, 365) })).shift, 365);
    const after = await seen();
    assert.equal(after.seasonOn, addDays(start, 365));
    assert.equal(after.track[0].dueOn, addDays(today, 370));
    assert.equal(after.tasks[0].dueOn, addDays(today, 371));
    assert.ok(after.tasks[0].people.every((row) => !row.doneAt));
    assert.equal(after.members.length, 3, 'el equipo sigue igual');
});

test('consultas: con categoría y un archivo que solo descargan quien dirige y Solara', async () => {
    const { env, call, dora, path, seen } = await camp();
    const { id } = await dora('POST', '/cases', { title: 'Revisar el programa', body: 'Va adjunto', category: 'program' });
    assert.equal((await dora('POST', '/cases', { title: 'Otra cosa', body: 'Hola', category: 'nada' })).status, 400);
    const stored = await api(env, 'dora', 'POST', `${path}/cases/${id}/files?filename=programa.pdf`, PDF);
    assert.equal(stored.status, 201);
    const found = (await seen()).advice.cases.find((row) => row.id === id);
    assert.equal(found.category, 'program');
    const { file } = found.messages.at(-1);
    assert.equal(file.name, 'programa.pdf');
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM file_trash')).n, 0);
    const get = async (who) => (await send(env, who, 'GET', `/api/case-files/${file.id}`)).status;
    assert.deepEqual([await get('dora'), await get('jefa'), await get('luz'), await get('eva')], [200, 200, 403, 404]);
    assert.equal((await api(env, 'luz', 'POST', `${path}/cases/${id}/files?filename=a.pdf`, PDF)).status, 403);
    assert.equal((await call('dora', 'POST', `${path}/cases/${id}/files?filename=a.exe`, PDF)).status, 400);
});

test('piloto: pasos y encuestas, cada una una sola vez', async () => {
    const { call, dora, id, seen } = await camp();
    await call('jefa', 'PUT', `${PANEL}/${id}/pilot`, { step: 'kickoff', done: true });
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}/pilot`, { step: 'otro', done: true })).status, 400);
    assert.equal((await dora('POST', '/surveys', { moment: 'start', hours: 12 })).status, 201);
    assert.equal((await dora('POST', '/surveys', { moment: 'start', hours: 1 })).status, 409);
    assert.equal((await dora('POST', '/surveys', { moment: 'end', hours: 3 })).status, 400, 'la del cierre lleva sus notas');
    await dora('POST', '/surveys', { moment: 'end', hours: 3, reports: 5, satisfaction: 4, renew: 'yes', comment: 'Bien' });
    const { pilot } = await call('jefa', 'GET', `${PANEL}/${id}/pilot`);
    assert.deepEqual(Object.keys(pilot.steps).sort(), ['kickoff', 'survey']);
    assert.equal(pilot.surveys.find((row) => row.moment === 'end').renew, 'yes');
    assert.equal((await seen()).surveys.length, 2);
    await call('jefa', 'PUT', `${PANEL}/${id}/pilot`, { step: 'kickoff', done: false });
    assert.deepEqual(Object.keys((await call('jefa', 'GET', `${PANEL}/${id}/pilot`)).pilot.steps), ['survey']);
    assert.equal((await call('luz', 'GET', `${PANEL}/${id}/pilot`)).status, 403);
});

test('tablero: uso, conversión de pilotos e ingreso solo de lo acordado', async () => {
    const { call, dora, id } = await camp();
    await dora('PUT', '/courses/campo', { everyone: true });
    const row = (await call('jefa', 'GET', PANEL)).organizations.find((item) => item.id === id);
    const data = { name: row.name, plan: 'professional', seats: 25, active: true, contact: '', notes: '', monthly_cents: 8900 };
    await call('jefa', 'PUT', `${PANEL}/${id}`, data);
    const board = await call('jefa', 'GET', `${PANEL}/business`);
    assert.deepEqual([board.totals.active, board.totals.paying, board.totals.pilots, board.totals.mrr, board.totals.arr, board.totals.conversion], [2, 1, 1, 8900, 106800, 50]);
    const mine = board.organizations.find((item) => item.id === id);
    assert.deepEqual([mine.people, mine.assigned, mine.started, mine.finished], [2, 2, 0, 0]);
    assert.equal(board.plans[0].plan, 'professional');
    assert.equal((await call('edi', 'GET', `${PANEL}/business`)).status, 403);
});

test('tablero: qué cuenta como paso a un plan, renovación o salida, y cuándo casi no se usa', () => {
    const pilot = { active: 1, plan: 'pilot', ends_at: '2027-03-01T00:00:00Z' };
    assert.equal(changeOf(pilot, { ...pilot, plan: 'essential' }), 'converted');
    assert.equal(changeOf({ ...pilot, plan: 'essential' }, { ...pilot, plan: 'essential', ends_at: '2027-06-01T00:00:00Z' }), 'renewed');
    assert.equal(changeOf(pilot, { ...pilot, active: 0 }), 'ended');
    assert.equal(changeOf(pilot, pilot), null);
    const now = new Date('2027-02-01T00:00:00Z');
    const base = { active: 1, ends_at: null, created_at: '2027-01-01T00:00:00Z', first_assigned: '2027-01-05T00:00:00Z', assigned: 10, started: 2, finished: 0, people: 10, invited: 0 };
    assert.equal(lowUse(base, now), true);
    assert.equal(lowUse({ ...base, started: 6 }, now), false);
    assert.equal(lowUse({ ...base, first_assigned: '2027-01-28T00:00:00Z' }, now), false);
    assert.equal(lowUse({ ...base, first_assigned: null }, now), true);
});
