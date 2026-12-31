// La vida de un equipo: avisos con «Enterado», recordatorios, grupos, inicio de temporada y el registro de quien salió.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlySummary } from '../../src/services/TeamLifeService.js';
import { all, api, one, run, school } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';

const PANEL = '/api/admin/organizations';
const TEAM = ['luz', 'teo', 'noa', 'sol', 'rio'];

// Dora dirige y cinco personas están en el equipo; «campo» tiene dos clases y «otro», una. Eva dirige otra organización.
async function camp() {
    const env = await school();
    await seed(env, { users: ['dora', 'eva', ...TEAM].map((id) => ({ id, name: id })) });
    const call = (who, method, path, body) => api(env, who, method, path, body);
    const open = async (director) => {
        const { id } = await call('jefa', 'POST', PANEL, { name: `Campamento de ${director}`, plan: 'pilot', seats: 8, contact: '', notes: '', courses: ['campo', 'otro'] });
        const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: `${director}@example.test` });
        await call(director, 'POST', '/api/me/organizations', { token: link.split('#organization/')[1], accept: true });
        return `/api/me/organizations/${id}`;
    };
    const [path, other] = [await open('dora'), await open('eva')];
    const seen = async (who) => (await call(who, 'GET', path)).organization;
    const token = (await seen('dora')).link.split('#organization/')[1];
    for (const who of TEAM) assert.equal((await call(who, 'POST', '/api/me/organizations', { token, accept: true })).status, 201);
    return {
        env, call, path, other, seen,
        assign: (course, body) => call('dora', 'PUT', `${path}/courses/${course}`, body),
        lesson: (who, course, position) => run(env, 'INSERT INTO lesson_progress (user_id, course_id, position) VALUES (?, ?, ?)', who, course, position),
        inbox: (who, key) => all(env, 'SELECT title_es, body_es FROM notifications WHERE user_id = ? AND event_key LIKE ?', who, `${key}:%`)
    };
}

test('un aviso llega al equipo y quien dirige ve quién marcó «Enterado»', async () => {
    const { call, path, seen, inbox } = await camp();
    const sent = await call('dora', 'POST', `${path}/notes`, { title: 'Reunión el lunes', body: 'A las 8 en el comedor.' });
    assert.deepEqual([sent.status, sent.people], [201, 5]);
    assert.equal((await inbox('luz', 'team_note'))[0].body_es, 'Reunión el lunes');
    assert.equal((await inbox('dora', 'team_note')).length, 0, 'a quien lo escribió no se le avisa');
    const [note] = (await seen('luz')).notices;
    assert.deepEqual([note.title, note.body, note.author, note.readAt], ['Reunión el lunes', 'A las 8 en el comedor.', 'dora', null]);
    assert.equal(note.people, undefined, 'el equipo no ve quién lo leyó');
    assert.equal((await call('luz', 'PUT', `${path}/notes/${sent.id}/read`)).status, 200);
    const first = (await seen('luz')).notices[0].readAt;
    await call('luz', 'PUT', `${path}/notes/${sent.id}/read`);
    assert.equal((await seen('luz')).notices[0].readAt, first, 'marcarlo otra vez conserva la primera fecha');
    const people = (await seen('dora')).notices[0].people;
    assert.deepEqual([people.length, people.filter((row) => row.readAt).map((row) => row.id)], [5, ['luz']]);
    assert.equal((await call('dora', 'DELETE', `${path}/notes/${sent.id}`)).status, 200);
    assert.deepEqual((await seen('luz')).notices, []);
});

test('los grupos: un aviso para uno solo lo ve ese grupo', async () => {
    const { call, path, seen } = await camp();
    assert.equal((await call('dora', 'PUT', `${path}/groups`, { group: '  Cabaña   Norte ', people: ['luz', 'teo'] })).status, 200);
    assert.deepEqual((await seen('dora')).members.filter((row) => row.group).map((row) => [row.id, row.group]), [['luz', 'Cabaña Norte'], ['teo', 'Cabaña Norte']]);
    const sent = await call('dora', 'POST', `${path}/notes`, { title: 'Solo cabaña', group: 'Cabaña Norte' });
    assert.equal(sent.people, 2);
    assert.deepEqual([(await seen('luz')).notices.length, (await seen('noa')).notices.length], [1, 0]);
    assert.equal((await call('noa', 'PUT', `${path}/notes/${sent.id}/read`)).status, 404, 'no es para esa persona');
    await call('dora', 'PUT', `${path}/groups`, { group: '', people: ['teo'] });
    assert.equal((await seen('teo')).group, null);
    assert.equal((await call('dora', 'PUT', `${path}/groups`, { group: 'X', people: [] })).status, 400);
    assert.equal((await call('dora', 'PUT', `${path}/groups`, { group: 'X', people: ['eva'] })).status, 404, 'no es de este equipo');
});

test('recordar: solo a quien le falta algo y una vez al día', async () => {
    const { call, path, assign, lesson, inbox } = await camp();
    await assign('otro', { people: ['luz', 'teo'], due_on: '2099-05-01' });
    await lesson('teo', 'otro', 1);
    const remind = (people) => call('dora', 'POST', `${path}/reminders`, { people });
    assert.deepEqual(await remind(['luz', 'teo', 'noa']), { status: 200, sent: 1, already: 0, done: 2, closed: 0 });
    assert.match((await inbox('luz', 'team_reminder'))[0].body_es, /Te falta terminar: «.+» \(.*2099\)/);
    assert.equal((await inbox('teo', 'team_reminder')).length, 0);
    assert.deepEqual(await remind(['luz']), { status: 200, sent: 0, already: 1, done: 0, closed: 0 });
    assert.equal((await inbox('luz', 'team_reminder')).length, 1);
});

test('solo quien dirige esa organización puede hacerlo', async () => {
    const { call, path, other } = await camp();
    const { id } = await call('dora', 'POST', `${path}/notes`, { title: 'Un aviso' });
    const tries = [['POST', '/notes', { title: 'Hola equipo' }], ['DELETE', `/notes/${id}`], ['POST', '/reminders', { people: ['teo'] }], ['PUT', '/groups', { group: 'X', people: ['teo'] }], ['PUT', '/season', { season_on: '2099-06-01' }]];
    for (const [method, end, body] of tries) {
        assert.equal((await call('luz', method, path + end, body)).status, 403, `equipo ${method} ${end}`);
        assert.equal((await call('eva', method, path + end, body)).status, 404, `otra organización ${method} ${end}`);
    }
    assert.equal((await call('eva', 'DELETE', `${other}/notes/${id}`)).status, 404, 'ni por la ruta de la suya');
    assert.equal((await call('eva', 'PUT', `${other}/notes/${id}/read`)).status, 404);
});

test('el inicio de temporada lo ven todas las personas y se puede quitar', async () => {
    const { call, path, seen } = await camp();
    const season = (day) => call('dora', 'PUT', `${path}/season`, { season_on: day });
    assert.equal((await season('2099-06-01')).status, 200);
    assert.deepEqual([(await seen('dora')).seasonOn, (await seen('luz')).seasonOn], ['2099-06-01', '2099-06-01']);
    assert.equal((await season('2099-02-31')).status, 400);
    await season(null);
    assert.equal((await seen('luz')).seasonOn, null);
});

test('al salir alguien queda cómo iba ese día; lo que haga después no se ve', async () => {
    const { env, call, path, seen, assign, lesson } = await camp();
    await assign('campo', { everyone: true });
    await lesson('luz', 'campo', 1);
    assert.deepEqual((await seen('dora')).records, []);
    await call('dora', 'DELETE', `${path}/members/luz`);
    await call('dora', 'DELETE', `${path}/members/teo`);
    await lesson('luz', 'campo', 2);
    const { records } = await seen('dora');
    assert.deepEqual(records.map((row) => [row.person, row.course, row.done, row.lessons, row.state, row.here]), [['luz', 'campo', 1, 2, 'started', false]], 'quien no había empezado no deja registro');
    assert.equal((await seen('noa')).records, undefined, 'el equipo no lo ve');
    await run(env, "DELETE FROM users WHERE id = 'luz'");
    assert.deepEqual((await seen('dora')).records, [], 'se borra con su cuenta');
});

test('quitar un curso empezado deja registro; al devolverlo se ve el avance de ahora', async () => {
    const { seen, assign, lesson } = await camp();
    await assign('campo', { people: ['luz', 'teo'] });
    await lesson('luz', 'campo', 1);
    await assign('campo', { people: ['teo'] });
    assert.deepEqual((await seen('dora')).records.map((row) => [row.person, row.done, row.here]), [['luz', 1, true]]);
    await assign('campo', { people: ['luz', 'teo'] });
    assert.deepEqual((await seen('dora')).records, []);
});

test('el equipo ve cuántas personas terminaron, sin nombres y solo si son cinco o más', async () => {
    const { seen, assign, lesson } = await camp();
    await assign('otro', { everyone: true });
    await assign('campo', { people: ['luz', 'teo'] });
    await lesson('teo', 'otro', 1);
    assert.deepEqual((await seen('luz')).crowd, { otro: { people: 5, finished: 1 } });
    assert.equal((await seen('luz')).members, undefined);
});

test('a principios de mes, quien dirige recibe el resumen del mes anterior una sola vez', async () => {
    const { env, assign, lesson, inbox, path } = await camp();
    await run(env, "UPDATE organizations SET created_at = '2020-01-01T12:00:00.000Z'");
    await assign('otro', { people: ['luz', 'teo'], due_on: null });
    await lesson('teo', 'otro', 1);
    await run(env, "INSERT INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons, issued_at) VALUES ('SFS-1', 'teo', 'otro', 'Teo', 'Otro', 'Other', 1, '2098-06-01T03:00:00.000Z')");
    // El 1 de junio a las 3 en UTC todavía es 31 de mayo en Costa Rica.
    const next = '2098-06-';
    assert.equal(await monthlySummary(env, `${next}04`), 0, 'pasados los primeros días ya no sale');
    assert.equal(await monthlySummary(env, `${next}01`), 1, 'la otra organización no tiene cursos asignados');
    assert.equal(await monthlySummary(env, `${next}02`), 0, 'no se repite');
    const [row] = await all(env, "SELECT body_es, link FROM notifications WHERE user_id = 'dora' AND event_key LIKE 'team_month:%'");
    assert.match(row.body_es, /^1 curso terminado en el mes\. 1 de 2 personas ya terminaron todo\./);
    assert.equal(row.link, `./campus.html#report/${path.split('/').at(-1)}`);
    assert.equal((await inbox('luz', 'team_month')).length, 0);
    await run(env, 'UPDATE organizations SET active = 0');
    assert.equal(await monthlySummary(env, '2098-02-01'), 0, 'con el plan cerrado no sale');
});

test('más días para una persona: cambia su fecha y su atraso, no los de las demás', async () => {
    const { env, call, path, seen, assign, inbox } = await camp();
    await assign('otro', { people: ['luz', 'teo'], due_on: '2026-01-10' });
    await run(env, "UPDATE organization_assignments SET assigned_at = '2026-01-01T12:00:00.000Z'");
    const give = (body, who = 'dora', course = 'otro') => call(who, 'PUT', `${path}/courses/${course}/due`, body);
    const row = async (id) => (await seen('dora')).members.find((member) => member.id === id).courses[0];
    assert.equal((await row('luz')).late, true);
    assert.equal((await give({ person: 'luz', due_on: '2026-01-09' })).status, 400, 'antes de la del curso no');
    assert.equal((await give({ person: 'noa', due_on: '2099-02-01' })).status, 404, 'no lo tiene asignado');
    assert.equal((await give({ person: 'luz', due_on: '2099-02-01' }, 'luz')).status, 403);
    assert.equal((await give({ person: 'luz', due_on: '2099-02-01' })).status, 200);
    const [luz, teo] = [await row('luz'), await row('teo')];
    assert.deepEqual([luz.dueOn, luz.extended, luz.late], ['2099-02-01', true, false]);
    assert.deepEqual([teo.dueOn, teo.extended, teo.late], ['2026-01-10', false, true]);
    assert.equal((await seen('luz')).track[0].dueOn, '2099-02-01', 'la persona ve su fecha');
    assert.match((await inbox('luz', 'team_due'))[0].body_es, /2099/);
    await assign('otro', { people: ['luz', 'teo'], due_on: '2099-03-01' });
    assert.deepEqual([(await row('luz')).dueOn, (await row('luz')).extended], ['2099-03-01', false], 'si la del curso es después, vale esa');
    await assign('otro', { people: ['luz', 'teo'], due_on: '2026-01-10' });
    assert.equal((await row('luz')).dueOn, '2099-02-01');
    await give({ person: 'luz', due_on: null });
    assert.equal((await row('luz')).dueOn, '2026-01-10');
    await assign('campo', { people: ['luz'], due_on: null });
    assert.equal((await give({ person: 'luz', due_on: '2099-02-01' }, 'dora', 'campo')).status, 409, 'sin fecha del curso no hay qué alargar');
});

test('las tareas del calendario: cada quien marca lo suyo y quien dirige ve quién falta', async () => {
    const { call, path, other, seen } = await camp();
    await call('dora', 'PUT', `${path}/groups`, { group: 'Cocina', people: ['luz'] });
    const add = (body, who = 'dora') => call(who, 'POST', `${path}/tasks`, body);
    const later = await add({ title: 'Traer botas' });
    const first = await add({ title: 'Leer el manual', due_on: '2099-05-01' });
    await add({ title: 'Curso de alimentos', group: 'Cocina' });
    assert.equal((await add({ title: 'No' })).status, 400);
    assert.equal((await add({ title: 'Otra cosa' }, 'luz')).status, 403);
    assert.deepEqual((await seen('luz')).tasks.map((row) => row.title), ['Leer el manual', 'Traer botas', 'Curso de alimentos'], 'lo que tiene fecha va primero');
    assert.equal((await seen('teo')).tasks.length, 2);
    const mark = (who, id, done, base = path) => call(who, 'PUT', `${base}/tasks/${id}/done`, { done });
    assert.equal((await mark('luz', first.id, true)).status, 200);
    assert.equal((await mark('dora', first.id, true)).status, 404, 'a quien dirige no le toca');
    assert.equal((await mark('eva', first.id, true, other)).status, 404, 'es de otra organización');
    assert.ok((await seen('luz')).tasks[0].doneAt);
    assert.equal((await seen('teo')).tasks[0].doneAt, null);
    const people = async () => (await seen('dora')).tasks[0].people;
    assert.deepEqual([(await people()).length, (await people()).filter((row) => row.doneAt).map((row) => row.id)], [5, ['luz']]);
    await mark('luz', first.id, false);
    assert.equal((await people()).filter((row) => row.doneAt).length, 0, 'se puede quitar la marca');
    assert.equal((await call('eva', 'DELETE', `${other}/tasks/${later.id}`)).status, 404);
    assert.equal((await call('dora', 'DELETE', `${path}/tasks/${later.id}`)).status, 200);
    assert.equal((await seen('teo')).tasks.length, 1);
});

test('el calendario del equipo: notas, eventos y llamadas con hora, se cambian, y lo privado solo lo ve quien lo escribió', async () => {
    const { call, path, other, seen } = await camp();
    const add = (body) => call('dora', 'POST', `${path}/tasks`, body);
    const talk = { kind: 'call', title: 'Llamada con el equipo', due_on: '2099-05-02', starts_at: '09:00', ends_at: '09:30', link: 'https://meet.example.com/abc', detail: 'Traer dudas' };
    const { id } = await add(talk);
    const own = (await seen('luz')).tasks[0];
    assert.deepEqual([own.kind, own.startsAt, own.endsAt, own.link, own.detail, own.private], ['call', '09:00', '09:30', talk.link, 'Traer dudas', false]);
    for (const wrong of [{ due_on: null }, { starts_at: '25:00' }, { starts_at: null }, { ends_at: '08:00' }, { link: 'javascript:alert(1)' }, { link: 'http://meet.example.com' }, { kind: 'fiesta' }]) assert.equal((await add({ ...talk, ...wrong })).status, 400, JSON.stringify(wrong));
    const change = (who, task, body, base = path) => call(who, 'PUT', `${base}/tasks/${task}`, body);
    assert.equal((await change('dora', id, { kind: 'event', title: 'Fogata', due_on: '2099-05-03', link: talk.link })).status, 200);
    assert.deepEqual((await seen('luz')).tasks.map((row) => [row.title, row.dueOn, row.startsAt, row.link]), [['Fogata', '2099-05-03', null, null]], 'solo una llamada lleva enlace');
    assert.equal((await change('luz', id, talk)).status, 403);
    assert.equal((await change('eva', id, talk, other)).status, 404, 'es de otra organización');
    // Lo privado: ni el equipo ni otra persona que dirige.
    const mine = await add({ title: 'Pensar los grupos', private: true, group: 'Cocina', in_person: true });
    assert.equal((await seen('luz')).tasks.length, 1);
    const [row] = (await seen('dora')).tasks.filter((task) => task.private);
    assert.deepEqual([row.group, row.inPerson, row.people.map((person) => person.id)], [null, false, ['dora']]);
    assert.equal((await call('dora', 'PUT', `${path}/tasks/${mine.id}/done`, { done: true })).status, 200, 'la marca quien la escribió');
    assert.equal((await call('dora', 'PUT', `${path}/members/luz`, { role: 'director' })).status, 200);
    assert.ok(!(await seen('luz')).tasks.some((task) => task.private));
    assert.equal((await change('luz', mine.id, { title: 'Cambiada' })).status, 404);
    assert.equal((await call('luz', 'DELETE', `${path}/tasks/${mine.id}`)).status, 404);
});

test('felicitar: solo por un curso terminado y una vez', async () => {
    const { env, call, path, assign, lesson, inbox } = await camp();
    await assign('campo', { everyone: true, people: [], due_on: null });
    const congrats = (who = 'dora', person = 'luz') => call(who, 'POST', `${path}/congrats`, { person, course: 'campo' });
    assert.equal((await congrats()).status, 409);
    for (const position of [1, 2]) await lesson('luz', 'campo', position);
    assert.equal((await congrats('teo')).status, 403);
    assert.equal((await congrats('dora', 'eva')).status, 409, 'no es de su equipo');
    assert.equal((await congrats()).sent, true);
    assert.equal((await congrats()).sent, false);
    assert.match((await inbox('luz', 'team_kudos'))[0].body_es, /^dora vio tu avance/);
});

test('lo que se comprueba en persona lo marca quien dirige, no cada quien', async () => {
    const { env, call, path, other, seen } = await camp();
    const { id } = await call('dora', 'POST', `${path}/tasks`, { title: 'Guiar una caminata corta', in_person: true });
    const own = await call('dora', 'POST', `${path}/tasks`, { title: 'Leer el manual' });
    assert.equal((await seen('luz')).tasks.find((row) => row.id === id).inPerson, true);
    assert.equal((await call('luz', 'PUT', `${path}/tasks/${id}/done`, { done: true })).status, 404, 'no se lo puede poner a sí misma');
    const check = (who, task, person, done = true, base = path) => call(who, 'PUT', `${base}/tasks/${task}/people/${person}`, { done });
    assert.equal((await check('luz', id, 'luz')).status, 403);
    assert.equal((await check('eva', id, 'luz', true, other)).status, 404);
    assert.equal((await check('dora', id, 'eva')).status, 404, 'no es de su equipo');
    assert.equal((await check('dora', own.id, 'luz')).status, 404, 'lo propio lo marca cada quien');
    assert.equal((await check('dora', id, 'luz')).status, 200);
    assert.ok((await seen('luz')).tasks.find((row) => row.id === id).doneAt);
    assert.equal((await one(env, 'SELECT marked_by FROM organization_task_marks WHERE task_id = ?', id)).marked_by, 'dora');
    await check('dora', id, 'luz', false);
    assert.equal((await seen('luz')).tasks.find((row) => row.id === id).doneAt, null);
});

test('pedir ayuda: llega a quien dirige, se responde una vez y la persona ve la respuesta', async () => {
    const { env, call, path, other, seen, assign, inbox } = await camp();
    await assign('otro', { people: ['luz'], due_on: null });
    const ask = (who, body, base = path) => call(who, 'POST', `${base}/requests`, body);
    const sent = await ask('luz', { course: 'otro', message: 'No entiendo la segunda parte.' });
    assert.equal(sent.status, 201);
    assert.match((await inbox('dora', 'team_request'))[0].title_es, /^luz te pide ayuda con «.+»$/);
    const [pending] = (await seen('dora')).requests;
    assert.deepEqual([pending.person, pending.course, pending.message], ['luz', 'otro', 'No entiendo la segunda parte.']);
    assert.deepEqual((await seen('teo')).requests, [], 'nadie más del equipo lo ve');
    assert.equal((await ask('teo', { course: 'otro', message: 'Hola' })).status, 404, 'solo de sus cursos');
    assert.equal((await ask('teo', { message: ' ' })).status, 400);
    assert.equal((await ask('dora', { message: 'Hola' })).status, 409);
    assert.equal((await ask('eva', { message: 'Hola' })).status, 404);
    const answer = (who, id, base = path) => call(who, 'PUT', `${base}/requests/${id}`, { reply: 'La vemos hoy a las 4.' });
    assert.equal((await answer('luz', sent.id)).status, 403);
    assert.equal((await answer('eva', sent.id, other)).status, 404, 'es de otra organización');
    assert.equal((await answer('dora', sent.id)).status, 200);
    assert.equal((await answer('dora', sent.id)).status, 404, 'ya tiene respuesta');
    const [mine] = (await seen('luz')).requests;
    assert.deepEqual([mine.reply, mine.answeredBy, Boolean(mine.answeredAt)], ['La vemos hoy a las 4.', 'dora', true]);
    assert.equal((await inbox('luz', 'team_answer')).length || (await all(env, "SELECT 1 FROM notifications WHERE event_key = ?", `team_answer:${sent.id}`)).length, 1);
    assert.deepEqual((await seen('dora')).requests, []);
    for (const text of ['Uno más', 'Dos más', 'Tres más']) assert.equal((await ask('teo', { message: text })).status, 201);
    assert.equal((await ask('teo', { message: 'Cuatro más' })).status, 409, 'hasta tres sin responder');
    await call('dora', 'DELETE', `${path}/members/teo`);
    assert.deepEqual((await seen('dora')).requests, [], 'lo de quien salió ya no aparece');
});
