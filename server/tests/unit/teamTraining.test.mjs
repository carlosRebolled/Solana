// Formación de un equipo: la ruta de una organización, asignar cursos, el acceso que dan y lo que ve quien dirige.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, one, run, school } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';
import { courseProgress } from '../../src/services/TeamTrainingService.js';
import { automaticReminders } from '../../src/services/TeamGrowthService.js';
import { schoolDay } from '../../../site/js/school-time.js';
import { lessonAccess } from '../../src/policies/LessonPolicy.js';

const PLAN = { name: 'Campamento Roble', plan: 'pilot', seats: 5, contact: '', notes: '' };
const PANEL = '/api/admin/organizations';

// «campo» (dos clases) y «otro» (una) en la ruta. Dora dirige; Luz y Teo son del equipo y no tenían ningún curso.
async function camp({ join = ['luz', 'teo'], courses = ['campo', 'otro'] } = {}) {
    const env = await school();
    await seed(env, { users: [{ id: 'dora', name: 'Dora' }, { id: 'luz', name: 'Luz' }, { id: 'teo', name: 'Teo' }] });
    const call = (who, method, path, body, headers) => api(env, who, method, path, body, headers);
    const created = await call('jefa', 'POST', PANEL, { ...PLAN, courses });
    assert.equal(created.status, 201, created.message);
    const { id } = created;
    const path = `/api/me/organizations/${id}`;
    const mine = async (who = 'dora') => (await call(who, 'GET', path)).organization;
    const enter = (who, link) => call(who, 'POST', '/api/me/organizations', { token: link.split('#organization/')[1], accept: true });
    const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: 'dora@example.test' });
    await enter('dora', link);
    const team = (await mine()).link;
    for (const who of join) assert.equal((await enter(who, team)).status, 201);
    return {
        env, id, path, call, mine, team, enter,
        assign: (course, body, who = 'dora') => call(who, 'PUT', `${path}/courses/${course}`, body),
        courses: async (who) => (await call(who, 'GET', '/api/me')).enrollments.map((row) => [row.course, row.source]).sort(),
        person: async (who) => (await mine()).members.find((row) => row.id === who),
        dates: (ends) => run(env, 'UPDATE organizations SET ends_at = ? WHERE id = ?', ends, id)
    };
}
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();

test('la ruta la pone Solara y solo lleva cursos abiertos', async () => {
    const { call, id, mine, env } = await camp();
    assert.deepEqual((await mine()).track.map((row) => [row.id, row.lessons, row.everyone, row.dueOn]), [['campo', 2, false, null], ['otro', 1, false, null]]);
    assert.equal((await call('jefa', 'POST', PANEL, { ...PLAN, courses: ['pronto'] })).status, 409, 'un curso por abrir no se promete');
    assert.equal((await call('jefa', 'POST', PANEL, { ...PLAN, courses: ['no-existe'] })).status, 404);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM organizations')).n, 1, 'si la ruta no vale, no se crea nada');
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}`, { ...PLAN, courses: ['otro', 'campo'] })).status, 200);
    assert.deepEqual((await mine()).track.map((row) => row.id), ['otro', 'campo'], 'conserva el orden elegido');
    await call('jefa', 'PUT', `${PANEL}/${id}`, PLAN);
    assert.equal((await mine()).track.length, 2, 'sin mandar la ruta, queda igual');
    // Un curso que se archiva después sigue en la ruta de quien ya lo tenía.
    await run(env, "UPDATE courses SET status = 'archived' WHERE id = 'otro'");
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}`, { ...PLAN, courses: ['otro', 'campo'] })).status, 200);
});

test('un curso abre y cierra en los días que pone quien dirige: fuera de ellos nadie del equipo lo ve', async () => {
    const { env, call, path, assign, courses, person, mine } = await camp();
    const day = (days) => schoolDay(Date.now() + days * 864e5);
    const lesson = async (who) => { const { allowed, reason } = await lessonAccess(env, { id: who, role: 'student' }, 'campo', 2); return reason ?? allowed; };
    const give = (dates) => assign('campo', { everyone: true, ...dates });
    const windows = async (who) => (await call(who, 'GET', '/api/me')).organizations[0].windows;

    // Todavía no abre.
    assert.equal((await give({ opens_on: day(10), due_on: day(20) })).status, 200);
    assert.deepEqual([await courses('luz'), await lesson('luz')], [[], 'payment']);
    assert.deepEqual(await windows('luz'), [{ course: 'campo', opensOn: day(10), dueOn: day(20) }]);
    assert.equal((await person('luz')).courses[0].access, 'soon');
    const [own] = (await mine('luz')).track;
    assert.deepEqual([own.id, own.opensOn, own.dueOn], ['campo', day(10), day(20)], 'sabe cuándo podrá verlo');
    assert.match((await one(env, "SELECT body_es FROM notifications WHERE user_id = 'luz' AND event_key LIKE 'team_course:%'")).body_es, /abre el .* Fecha de fin: /);

    // Abre hoy, y el último día todavía se ve. Se avisa el cambio.
    assert.equal((await give({ opens_on: day(0), due_on: day(0) })).status, 200);
    assert.deepEqual([await courses('luz'), await lesson('luz')], [[['campo', 'organization']], true]);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM notifications WHERE event_key LIKE 'team_window:%'")).n, 2, 'uno por persona');

    // Ya cerró: nadie lo ve, y lo asignado se conserva.
    assert.equal((await give({ due_on: day(-1) })).status, 200);
    assert.deepEqual([await courses('teo'), await lesson('teo'), (await person('teo')).courses[0].access], [[], 'payment', 'closed']);
    // A quien le dan más días se le abre hasta esa fecha; a las demás personas, no.
    assert.equal((await call('dora', 'PUT', `${path}/courses/campo/due`, { person: 'luz', due_on: day(3) })).status, 200);
    assert.deepEqual([await lesson('luz'), await lesson('teo'), (await windows('luz'))[0].dueOn], [true, 'payment', day(3)]);

    // Un curso propio no depende de la organización.
    await run(env, "UPDATE enrollments SET organization_id = NULL WHERE user_id = 'teo'");
    assert.equal(await lesson('teo'), true);

    assert.equal((await give({})).status, 200);
    assert.equal(await lesson('luz'), true, 'sin fechas, siempre abierto');
    assert.equal((await give({ opens_on: day(5), due_on: day(4) })).status, 400);
});

test('el día en que abre un curso, el equipo recibe un aviso una sola vez', async () => {
    const { env, assign } = await camp();
    const today = schoolDay();
    await assign('campo', { everyone: true, opens_on: today });
    await automaticReminders(env, today);
    await automaticReminders(env, today);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM notifications WHERE event_key LIKE 'team_opened:%'")).n, 2);
});

test('asignar a una persona le abre el curso y le avisa; quitárselo lo cierra y conserva su avance', async () => {
    const { env, assign, courses, person } = await camp();
    const lesson = async (who) => { const { allowed, reason } = await lessonAccess(env, { id: who, role: 'student' }, 'campo', 2); return reason ?? allowed; };
    assert.deepEqual(await courses('luz'), []);
    assert.equal(await lesson('luz'), 'payment');
    assert.deepEqual(await assign('campo', { people: ['luz'], due_on: '2099-05-01' }), { status: 200, ok: true, people: 1, added: 1 });
    assert.deepEqual([await courses('luz'), await courses('teo')], [[['campo', 'organization']], []]);
    assert.deepEqual([await lesson('luz'), await lesson('teo')], [true, 'payment']);
    const notice = await one(env, "SELECT title_es, body_es FROM notifications WHERE user_id = 'luz' AND event_key LIKE 'team_course:%'");
    assert.match(notice.title_es, /Campamento Roble te asignó un curso/);
    assert.match(notice.body_es, /2099/);
    assert.equal((await assign('campo', { people: ['luz'], due_on: '2099-06-01' })).added, 0, 'cambiar la fecha no avisa otra vez');
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position) VALUES ('luz', 'campo', 1)");
    assert.deepEqual((await person('luz')).courses.map((row) => [row.course, row.done, row.lessons, row.state]), [['campo', 1, 2, 'started']]);
    await assign('campo', { people: [] });
    assert.deepEqual(await courses('luz'), []);
    assert.equal(await lesson('luz'), 'payment');
    await assign('campo', { people: ['luz'] });
    assert.equal((await person('luz')).courses[0].done, 1, 'al volver a asignarlo sigue donde iba');
});

test('a todo el equipo incluye a quien entra después; quien dirige sin asiento no recibe cursos', async () => {
    const { assign, courses, enter, team, call, path } = await camp({ join: ['luz'] });
    assert.equal((await assign('otro', { everyone: true })).people, 1);
    assert.deepEqual(await courses('dora'), []);
    await enter('teo', team);
    assert.deepEqual(await courses('teo'), [['otro', 'organization']]);
    await call('dora', 'PUT', `${path}/members/dora`, { role: 'director', seat: true });
    assert.deepEqual(await courses('dora'), [['otro', 'organization']]);
    await call('dora', 'PUT', `${path}/members/dora`, { role: 'director', seat: false });
    assert.deepEqual(await courses('dora'), []);
});

test('al salir se pierde solo lo que daba la organización; lo propio y el certificado quedan', async () => {
    const { env, assign, courses, call, path, mine, enter, team } = await camp({ join: ['ana', 'luz'] });
    // Ana ya había comprado «campo» y «pronto».
    await assign('campo', { everyone: true });
    await assign('otro', { everyone: true });
    assert.deepEqual((await courses('ana')).find(([course]) => course === 'campo'), ['campo', 'purchase']);
    await run(env, "INSERT INTO certificates (id, user_id, course_id, holder_name, course_title_es, course_title_en, lessons, issued_at) VALUES ('SFS-1', 'luz', 'campo', 'Luz', 'Campo', 'Field', 2, '2026-12-01')");
    assert.deepEqual((await mine()).members.find((row) => row.id === 'luz').courses[0].folio, 'SFS-1');
    for (const who of ['ana', 'luz']) assert.equal((await call('dora', 'DELETE', `${path}/members/${who}`)).status, 200);
    assert.deepEqual(await courses('ana'), [['campo', 'purchase'], ['pronto', 'purchase']]);
    assert.deepEqual(await courses('luz'), []);
    assert.ok(await one(env, "SELECT 1 AS ok FROM certificates WHERE user_id = 'luz'"));
    assert.equal((await mine()).members.length, 1);
    await call('dora', 'POST', `${path}/invitations`, { emails: ['luz@example.test'] }).then(({ invited: [{ link }] }) => enter('luz', link));
    assert.equal((await courses('luz')).length, 2, 'si vuelve, retoma lo asignado');
    assert.equal((await enter('ana', team)).status, 409);
});

test('comprar o recibir el curso por su cuenta lo hace propio; quitar lo propio devuelve el de la organización', async () => {
    const { assign, courses, call, path } = await camp();
    await assign('campo', { everyone: true });
    const refused = await call('jefa', 'DELETE', '/api/admin/users/luz/enrollments/campo');
    assert.equal(refused.status, 409);
    assert.match(refused.message, /Campamento Roble/);
    assert.equal((await call('jefa', 'POST', '/api/admin/users/luz/enrollments', { course: 'campo', source: 'scholarship' })).status, 201);
    assert.deepEqual(await courses('luz'), [['campo', 'scholarship']]);
    assert.equal((await call('jefa', 'DELETE', '/api/admin/users/luz/enrollments/campo')).status, 200);
    assert.deepEqual(await courses('luz'), [['campo', 'organization']]);
    await call('jefa', 'POST', '/api/admin/users/luz/enrollments', { course: 'campo', source: 'scholarship' });
    await call('luz', 'DELETE', path);
    assert.deepEqual(await courses('luz'), [['campo', 'scholarship']]);
});

test('en dos organizaciones con el mismo curso, salir de una no lo quita', async () => {
    const { env, id, assign, courses, call, path } = await camp();
    await assign('campo', { people: ['luz'] });
    const other = (await call('jefa', 'POST', PANEL, { ...PLAN, name: 'Cedro', courses: ['campo'] })).id;
    await run(env, "INSERT INTO organization_members (organization_id, user_id, role, seat, joined_at) VALUES (?, 'luz', 'director', 1, '2026-12-01')", other);
    assert.equal((await call('luz', 'PUT', `/api/me/organizations/${other}/courses/campo`, { everyone: true })).status, 200);
    assert.equal((await one(env, "SELECT organization_id FROM enrollments WHERE user_id = 'luz'")).organization_id, id);
    await call('luz', 'DELETE', path);
    assert.deepEqual(await courses('luz'), [['campo', 'organization']]);
    assert.equal((await one(env, "SELECT organization_id FROM enrollments WHERE user_id = 'luz'")).organization_id, other);
});

test('al terminar el plan hay 14 días; después se pausan las clases, y quien dirige sigue viendo el avance', async () => {
    const { env, assign, courses, mine, dates, id } = await camp();
    await assign('campo', { everyone: true });
    await dates(ago(13));
    assert.equal((await courses('luz')).length, 1);
    const grace = await mine();
    assert.deepEqual([grace.open, new Date(grace.pausesAt) > new Date()], [false, true]);
    await dates(ago(15));
    assert.deepEqual(await courses('luz'), []);
    assert.equal((await mine()).members.find((row) => row.id === 'luz').courses.length, 1);
    await dates(null);
    assert.equal((await courses('luz')).length, 1, 'al renovar vuelve sin asignar de nuevo');
    await run(env, 'UPDATE organizations SET active = 0 WHERE id = ?', id);
    assert.deepEqual(await courses('luz'), []);
    assert.equal((await mine()).pausesAt, null);
});

test('quitar de la ruta un curso asignado pide confirmarlo y no guarda nada antes', async () => {
    const { assign, courses, call, id, mine } = await camp();
    await assign('campo', { people: ['luz'] });
    const change = { ...PLAN, name: 'Roble Alto', courses: ['otro'] };
    const asked = await call('jefa', 'PUT', `${PANEL}/${id}`, change);
    assert.deepEqual([asked.status, asked.error, asked.details], [409, 'needs_confirmation', { people: 1 }]);
    assert.equal((await mine()).name, 'Campamento Roble');
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}`, change, { 'X-Solara-Confirm': '1' })).status, 200);
    assert.deepEqual([(await mine()).name, await courses('luz')], ['Roble Alto', []]);
    // Con menos asientos que personas no se guarda ni la ruta.
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}`, { ...change, seats: 1, courses: ['campo'] })).status, 409);
    assert.deepEqual((await mine()).track.map((row) => row.id), ['otro']);
});

test('quién puede: solo quien dirige asigna, y solo cursos de su ruta a gente de su equipo', async () => {
    const { assign, courses } = await camp({ courses: ['campo'] });
    assert.equal((await assign('campo', { everyone: true }, 'luz')).status, 403);
    assert.equal((await assign('campo', { everyone: true }, 'beto')).status, 404);
    assert.equal((await assign('campo', { everyone: true }, null)).status, 401);
    assert.equal((await assign('otro', { everyone: true })).status, 404, 'no está en la ruta');
    assert.equal((await assign('campo', { people: ['luz', 'nadie'] })).people, 1, 'a quien no es del equipo no se le asigna');
    assert.deepEqual(await courses('nadie'), [['otro', 'purchase']]);
    assert.equal((await assign('campo', { people: 'luz' })).status, 400);
    assert.equal((await assign('campo', { people: ['luz'], due_on: '2026-02-31' })).status, 400);
});

test('quien dirige ve notas y temas por reforzar, pero nunca respuestas, textos ni cursos ajenos', async () => {
    const { env, assign, mine, call, path } = await camp({ join: ['ana', 'luz'], courses: ['campo'] });
    await assign('campo', { everyone: true });
    const add = (id, course, kind, lesson, pass) => run(env, "INSERT INTO assignments (id, course_id, lesson_id, kind, status, title_es, title_en, pass_grade, created_at, updated_at) VALUES (?, ?, ?, ?, 'published', ?, ?, ?, '2026', '2026')", id, course, lesson, kind, `Tarea ${id}`, `Work ${id}`, pass);
    await add('q1', 'campo', 'quiz', 'c1', 70);
    await add('w1', 'campo', 'written', null, null);
    await add('x1', 'otro', 'quiz', null, 70);
    const deliver = (id, work, attempt, status, grade) => run(env, "INSERT INTO submissions (id, assignment_id, user_id, attempt, status, answers, body, grade, feedback, submitted_at, created_at, updated_at) VALUES (?, ?, 'ana', ?, ?, '{\"q\":\"secreto\"}', 'texto secreto', ?, 'comentario secreto', '2026-12-01', '2026', '2026')", id, work, attempt, status, grade);
    await deliver('s1', 'q1', 1, 'graded', 50);
    await deliver('s2', 'q1', 2, 'graded', 72);
    await deliver('s3', 'w1', 1, 'submitted', null);
    await deliver('s4', 'x1', 1, 'graded', 10);
    const seen = await mine();
    const ana = seen.members.find((row) => row.id === 'ana');
    assert.deepEqual(ana.courses.map((row) => row.course), ['campo'], 'lo que tiene por su cuenta no sale');
    assert.deepEqual(ana.courses[0].works.map((row) => [row.titleEs, row.status, row.grade]), [['Tarea q1', 'graded', 72], ['Tarea w1', 'submitted', null]]);
    assert.equal(ana.courses[0].grade, 72);
    assert.equal(ana.courses[0].topics.length, 1);
    assert.doesNotMatch(JSON.stringify(seen), /secreto|Tarea x1|"s1"/);
    // Cada quien ve lo suyo, no lo de los demás.
    const own = await mine('luz');
    assert.deepEqual([own.courses.length, own.courses[0].state, 'members' in own, 'everyone' in own.track[0]], [1, 'new', false, false]);
    assert.doesNotMatch(JSON.stringify(own), /ana@|Persona ana|"grade":72/);
    assert.equal((await call('dora', 'GET', path)).status, 200);
});

test('el informe recibe los días de Costa Rica en que cada persona vio clases, sin repetir', async () => {
    const { env, assign, person } = await camp();
    await assign('campo', { everyone: false, people: ['luz', 'teo'] });
    assert.deepEqual((await person('luz')).courses[0].studied, []);
    const watched = (who, position, at) => run(env, "INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES (?, 'campo', ?, ?)", who, position, at);
    await watched('luz', 2, '2026-12-20T15:00:00Z');
    await watched('luz', 1, '2026-12-11T03:00:00Z'); // la noche del 10 en Costa Rica
    await watched('teo', 1, '2026-12-20T15:00:00Z');
    await watched('teo', 2, '2026-12-20T16:00:00Z');
    assert.deepEqual((await person('luz')).courses[0].studied, ['2026-12-10', '2026-12-20']);
    assert.deepEqual((await person('teo')).courses[0].studied, ['2026-12-20']);
});

test('avance de un curso: atraso, terminado y examen sin aprobar', () => {
    const row = { course_id: 'campo', done: 2, lessons: 2, last_at: null, assigned_at: '2026-12-01T12:00:00Z', folio: null, issued_at: null };
    const quiz = { id: 'q', kind: 'quiz', title_es: 'Examen', title_en: 'Exam', pass_grade: 70, lesson_es: null, lesson_en: null };
    const sent = (grade) => [{ assignment_id: 'q', status: 'graded', grade, submitted_at: '2026-12-02' }];
    const see = (extra, due, works = [], done = []) => courseProgress({ ...row, ...extra }, { due_on: due }, works, done, '2026-12-20');
    assert.deepEqual([see({}, '2026-12-10').state, see({}, '2026-12-10').late], ['finished', false]);
    assert.equal(see({}, null, [quiz], sent(60)).state, 'started');
    assert.equal(see({}, null, [quiz], sent(70)).state, 'finished');
    assert.deepEqual(see({}, null, [quiz], sent(70)).topics, [{ titleEs: 'Examen', titleEn: 'Exam' }]);
    assert.deepEqual(see({}, null, [quiz], sent(80)).topics, []);
    assert.deepEqual([see({ done: 0 }, '2026-12-19').late, see({ done: 0 }, '2026-12-20').late, see({ done: 0 }, null).late], [true, false, false]);
    assert.equal(see({ done: 0, assigned_at: '2026-12-15T12:00:00Z' }, '2026-12-10').late, false, 'a quien llegó después no se le cuenta atraso');
    assert.equal(see({ done: 0, lessons: 0 }, null).state, 'new');
});

test('quien dirige pone el día de cada clase: lo ve todo el equipo, se avisa una vez y corre con la temporada', async () => {
    const { env, path, call, mine, assign, id } = await camp();
    await assign('campo', { everyone: true });
    const plan = async (who) => (await mine(who)).track.find((row) => row.id === 'campo').plan.map((row) => row.dueOn);
    const [first, second] = (await mine()).track.find((row) => row.id === 'campo').plan;
    const save = (dates, who = 'dora', course = 'campo') => call(who, 'PUT', `${path}/courses/${course}/lessons`, { dates });
    assert.deepEqual(await plan('luz'), [null, null]);
    assert.deepEqual(await save([{ lesson: first.id, due_on: '2099-12-01' }, { lesson: second.id, due_on: '2099-12-08' }]), { status: 200, ok: true, changed: 2, people: 2 });
    for (const who of ['luz', 'teo', 'dora']) assert.deepEqual(await plan(who), ['2099-12-01', '2099-12-08'], who);
    // Mover una deja las demás; el mismo día no se repite el aviso.
    assert.equal((await save([{ lesson: second.id, due_on: '2099-12-10' }])).changed, 1);
    assert.deepEqual(await plan('teo'), ['2099-12-01', '2099-12-10']);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM notifications WHERE event_key LIKE 'team_lessons:%'")).n, 2, 'un aviso por persona');
    assert.deepEqual(await save([{ lesson: second.id, due_on: '2099-12-10' }]), { status: 200, ok: true, changed: 0, people: 0 });
    // Solo quien dirige, con clases de ese curso y días de verdad.
    assert.equal((await save([{ lesson: first.id, due_on: null }], 'luz')).status, 403);
    assert.equal((await save([{ lesson: 'otra', due_on: '2099-12-01' }])).status, 404);
    assert.equal((await save([{ lesson: first.id, due_on: '2099-12-01' }], 'dora', 'otro')).status, 404);
    assert.equal((await save([{ lesson: first.id, due_on: '2099-02-31' }])).status, 400);
    assert.equal((await save([])).status, 400);
    await call('dora', 'PUT', `${path}/season`, { season_on: '2099-06-01' });
    assert.equal((await call('dora', 'POST', `${path}/next-season`, { season_on: '2099-06-11' })).status, 200);
    assert.deepEqual(await plan('luz'), ['2099-12-11', '2099-12-20']);
    await save([{ lesson: first.id, due_on: null }]);
    assert.deepEqual(await plan('luz'), [null, '2099-12-20'], 'sin día, se quita');
    // La cuenta dice qué cursos son del equipo; al sacar el curso de la ruta, sus fechas se borran.
    assert.deepEqual((await call('luz', 'GET', '/api/me')).organizations[0].courses, ['campo']);
    assert.equal((await call('jefa', 'PUT', `${PANEL}/${id}`, { ...PLAN, courses: ['otro'] }, { 'X-Solara-Confirm': '1' })).status, 200);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM organization_lesson_dates')).n, 0);
});
