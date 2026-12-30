// El panel en inglés: cada nombre que llega en español trae su par en inglés, se busca en los dos idiomas, las descargas salen
// en el idioma que se pide y en los formularios basta con escribir uno de los dos.
import { READY } from '../support/editorial.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { languageOf } from '../../src/lib/http.js';
import { courseRequest, identifier, lessonRequest, pathRequest, schoolRequest } from '../../src/requests/catalog.js';
import { postRequest } from '../../src/requests/blog.js';
import { noticeRequest } from '../../src/requests/notifications.js';
import { couponRequest } from '../../src/requests/sales.js';
import { feedbackRequest, leadRequest, mailRequest, settingRequests } from '../../src/requests/site.js';
import { quickStartRequest, storeUserRequest } from '../../src/requests/people.js';
import { User } from '../../src/models/User.js';
import { articleHead } from '../../src/views/pageHead.js';
import { passwordResetMail } from '../../src/views/mail/passwordReset.js';
import { staffMessageMail } from '../../src/views/mail/staffMessage.js';
import { mediaUses } from '../../../site/js/media-uses.js';
import { EXPORTS } from '../../src/models/Report.js';
import { inEnglish, noteInEnglish } from '../../src/views/messages.js';

const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();

// Una escuela con sus títulos distintos en cada idioma; `aves` no tiene inglés.
async function school() {
    // Sin archivos del sitio fijo: aquí solo cuentan los de la base.
    const env = createEnv({ ASSETS: { fetch: async () => new Response('', { status: 404 }) } });
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', title: 'Diseño de campo', image: 'bosque' }, { id: 'aves', topic: 'campo', title: 'Aves' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, title: 'Medir', video_key: 'videos/campo/l1.mp4' }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }]
    });
    await run(env, "UPDATE courses SET title_en = 'Field design' WHERE id = 'campo'");
    await run(env, "UPDATE courses SET title_en = '' WHERE id = 'aves'");
    await run(env, "UPDATE lessons SET title_en = 'Measuring' WHERE id = 'l1'");
    await run(env, "INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'scholarship'), ('ana', 'aves', 'admin')");
    await run(env, "INSERT INTO agreements (id, institution, code, seats) VALUES ('c1', 'Liceo', 'BECA-1', 5)");
    await run(env, "INSERT INTO agreement_redemptions (agreement_id, user_id, course_id) VALUES ('c1', 'ana', 'campo')");
    await run(env, `INSERT INTO course_leads (id, course_id, name, email, phone, language, consent_at, marketing_opt_in) VALUES
        (1, 'campo', 'Luz', 'luz@x.test', '', 'en', '2026-12-01', 1), (2, 'aves', 'Leo', 'leo@x.test', '', 'es', '2026-12-02', 0), (3, 'campo', 'Ana', 'ana@example.test', '', 'es', '2026-12-03', 0)`);
    await run(env, "INSERT INTO orders (id, user_id, status, provider, currency, subtotal_cents, total_cents, paid_at, note) VALUES ('P1', 'ana', 'paid', 'paypal', 'USD', 7800, 7800, '2026-12-05T00:00:00Z', ?)", 'PayPal confirmó el cobro.\nLlamó el lunes.');
    await run(env, "INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('P1', 'aves', 'Aves', 3900), ('P1', 'campo', 'Diseño de campo', 3900)");
    return env;
}

const cookies = new WeakMap();
async function raw(env, user, method, path, body, headers = {}) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    return worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: known[user], ...headers }, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
}
const api = async (...args) => { const response = await raw(...args); return { status: response.status, ...(await response.json()) }; };
const get = (env, path, user = 'jefa') => api(env, user, 'GET', `/api/admin/${path}`);
const pick = (row, ...keys) => keys.map((key) => row[key]);

// ---------- Datos en los dos idiomas ----------

test('personas, interesados, convenios y estudiantes: el curso llega con su título en inglés al lado', async () => {
    const env = await school();
    const person = await get(env, 'users/ana');
    assert.deepEqual(person.enrollments.map((row) => pick(row, 'title', 'title_en')).sort(), [['Aves', ''], ['Diseño de campo', 'Field design']]);
    assert.deepEqual(pick(person.scholarships[0], 'course_title', 'course_title_en'), ['Diseño de campo', 'Field design']);
    assert.deepEqual(pick(person.leads[0], 'course_title', 'course_title_en'), ['Diseño de campo', 'Field design']);
    const { leads } = await get(env, 'leads');
    assert.deepEqual(pick(leads.find((row) => row.id === 1), 'course_title', 'course_title_en'), ['Diseño de campo', 'Field design']);
    const agreement = await get(env, 'agreements/c1');
    assert.match(JSON.stringify(agreement), /"course_title":"Diseño de campo","course_title_en":"Field design"/);
    assert.deepEqual((await get(env, 'courses/campo/students')).course, { id: 'campo', title: 'Diseño de campo', title_en: 'Field design' });
});

test('inicio: los cursos con más estudiantes y los avisos por enviar traen los dos títulos', async () => {
    const stats = await get(await school(), 'stats');
    assert.deepEqual(pick(stats.topCourses.find((row) => row.id === 'campo'), 'title', 'title_en'), ['Diseño de campo', 'Field design']);
    assert.deepEqual(stats.pendingNotices.find((row) => row.course === 'campo'), { course: 'campo', title: 'Diseño de campo', title_en: 'Field design', total: 1 });
});

test('pedidos: los cursos y las notas del servidor van en los dos idiomas; sin inglés vale el título en español', async () => {
    const env = await school();
    const [row] = (await get(env, 'orders')).orders;
    assert.deepEqual(row.items.split(' · ').sort(), ['Aves', 'Diseño de campo']);
    assert.deepEqual(row.items_en, row.items.replace('Diseño de campo', 'Field design'), 'en el mismo orden');
    assert.deepEqual(pick(row, 'note', 'note_en'), ['PayPal confirmó el cobro.\nLlamó el lunes.', 'PayPal confirmed the charge.\nLlamó el lunes.'], 'lo que escribió el equipo no se toca');
    const detail = await get(env, 'orders/P1');
    assert.deepEqual(detail.items.map((item) => pick(item, 'title', 'title_en')), [['Aves', 'Aves'], ['Diseño de campo', 'Field design']]);
    assert.equal(detail.order.note_en, row.note_en);
    // Un curso que ya no existe conserva el título con el que se vendió.
    await run(env, 'PRAGMA foreign_keys = OFF');
    await run(env, "DELETE FROM courses WHERE id = 'campo'");
    assert.equal((await get(env, 'orders/P1')).items.find((item) => item.course_id === 'campo').title_en, 'Diseño de campo');
    await run(env, "UPDATE orders SET note = NULL WHERE id = 'P1'");
    assert.equal((await get(env, 'orders/P1')).order.note_en, null);
});

test('ingresos: cada renglón trae el título en inglés para el archivo de Excel', async () => {
    const { orders } = await get(await school(), 'income');
    assert.deepEqual(orders[0].items.map((item) => pick(item, 'title', 'title_en')), [['Aves', 'Aves'], ['Diseño de campo', 'Field design']]);
});

test('imágenes y videos: la clase, el curso y cada uso traen su título en inglés', async () => {
    const env = await school();
    await run(env, "INSERT INTO media (key, kind, content_type, size) VALUES ('videos/campo/l1.mp4', 'video', 'video/mp4', 10), ('images/bosque.jpg', 'image', 'image/jpeg', 10)");
    const { media } = await get(env, 'media');
    const item = (key) => media.find((row) => row.key === key);
    assert.deepEqual(pick(item('videos/campo/l1.mp4'), 'lesson_title', 'lesson_title_en', 'course_title', 'course_title_en', 'folder'), ['Medir', 'Measuring', 'Diseño de campo', 'Field design', 'Diseño de campo']);
    assert.deepEqual(item('images/bosque.jpg').uses, [{ kind: 'course', id: 'campo', title: 'Diseño de campo', title_en: 'Field design', image: 'bosque' }]);
    const uses = mediaUses({ schools: [{ id: 's', title_es: 'Escuela', title_en: 'School', image: 'a', shape: 'logo:b.png' }], posts: [{ id: 'p', title_es: 'Nota', title_en: 'Note', image: 'c', body_es: '[imagen: d]' }] });
    assert.deepEqual(uses.map((use) => pick(use, 'kind', 'title_en')), [['school', 'School'], ['post', 'Note'], ['body', 'Note'], ['icon', 'School']]);
});

test('notificaciones: el curso al que se avisó, en los dos idiomas', async () => {
    const env = await school();
    const sent = await api(env, 'jefa', 'POST', '/api/admin/notifications', { key: '00000000-0000-4000-8000-000000000001', audience: 'course', course: 'campo', title_en: 'Live session', body_en: 'See you on Friday.' }, { 'X-Solara-Confirm': '1' });
    assert.equal(sent.status, 201, JSON.stringify(sent));
    const [row] = (await get(env, 'notifications')).notifications;
    assert.deepEqual(pick(row, 'course_title', 'course_title_en', 'title_es', 'title_en', 'body_es'), ['Diseño de campo', 'Field design', 'Live session', 'Live session', 'See you on Friday.']);
});

test('registro: el nombre de lo que cambió va en los dos idiomas, también en el inicio, y se encuentra por cualquiera', async () => {
    const env = await school();
    await run(env, "INSERT INTO feedback (id, kind, message) VALUES ('m1', 'pregunta', 'Hola')");
    await run(env, "INSERT INTO posts (id, title_es) VALUES ('nota', 'Una nota')");
    for (const [action, target] of [['course.update', 'campo'], ['lesson.update', 'l1'], ['lead.update', '1'], ['feedback.update', 'm1'], ['user.update', 'ana'], ['post.update', 'nota'], ['lead.update', '3 personas']]) await run(env, "INSERT INTO audit_log (user_id, action, target) VALUES ('edi', ?, ?)", action, target);
    const names = (rows) => Object.fromEntries(rows.map((row) => [row.target, pick(row, 'target_name', 'target_name_en')]));
    const expected = {
        campo: ['Diseño de campo', 'Field design'], l1: ['Diseño de campo · Medir', 'Field design · Measuring'], 1: ['Luz · Diseño de campo', 'Luz · Field design'],
        m1: ['Sin nombre', 'No name'], ana: ['Ana Mora', 'Ana Mora'], nota: ['Una nota', 'Una nota'], '3 personas': [null, null]
    };
    assert.deepEqual(names((await get(env, 'audit')).entries), expected);
    const search = async (q) => (await get(env, `audit?q=${encodeURIComponent(q)}`)).entries.map((row) => row.target).sort();
    assert.deepEqual([await search('field design'), await search('diseño de campo')], [['1', 'campo', 'l1'], ['1', 'campo', 'l1']]);
    const { campo: _, ...latest } = expected;
    assert.deepEqual(names((await get(env, 'stats')).recent), latest, 'administración: lo del equipo');
    assert.deepEqual(names((await get(env, 'stats', 'edi')).recent), latest, 'cada colaborador: lo suyo');
    assert.deepEqual(names((await get(env, 'users/edi')).work.recent), expected);
});

test('chat del equipo: los cursos y las clases salen en el idioma de la página, también en cada consulta de mensajes nuevos', async () => {
    const env = await school();
    const key = (n) => `prueba-${n}`;
    await api(env, 'ana', 'POST', '/api/me/chat/messages', { body: 'Hola', clientId: key(1), context: 'lesson:campo:1' });
    await run(env, "INSERT INTO feedback (id, kind, message, email, user_id) VALUES ('f1', 'pregunta', '¿Cuándo abre?', 'ana@example.test', 'ana')");
    const { id } = await env.DB.prepare('SELECT id FROM chats').first();
    const themes = async (language) => {
        const headers = language ? { 'X-Solara-Language': language } : {};
        const shown = await api(env, 'edi', 'GET', `/api/admin/chats/${id}`, undefined, headers);
        const synced = await api(env, 'edi', 'POST', `/api/admin/chats/${id}/sync`, { after: 0 }, headers);
        assert.deepEqual(shown.messages[0].context, synced.messages[0].context);
        return pick(shown.messages[0].context, 'title', 'lessonTitle');
    };
    assert.deepEqual([await themes('es'), await themes('en'), await themes()], [['Diseño de campo', 'Medir'], ['Field design', 'Measuring'], ['Field design', 'Measuring']]);
    const { student } = await get(env, `chats/${id}`, 'edi');
    assert.deepEqual(student.courses.map((course) => pick(course, 'title', 'title_en')).sort(), [['Aves', ''], ['Diseño de campo', 'Field design']]);
    assert.deepEqual([languageOf(new Request('http://x/')), languageOf(new Request('http://x/', { headers: { 'X-Solara-Language': 'es' } }))], ['en', 'es']);
});

// ---------- Descargas ----------

test('descargas: con lang=en van en inglés los encabezados, los valores y el nombre del archivo; sin él, como siempre', async () => {
    const env = await school();
    const csv = async (kind, query = '') => {
        const response = await raw(env, 'jefa', 'GET', `/api/admin/export/${kind}?${query}`);
        return { file: response.headers.get('Content-Disposition').match(/solara-([a-z]+)-/)[1], lines: (await response.text()).replace('\ufeff', '').split('\r\n') };
    };
    const spanish = await csv('leads');
    assert.deepEqual(await csv('leads', 'lang=es'), spanish);
    assert.equal(spanish.file, 'interesados');
    assert.equal(spanish.lines[0], 'Fecha,Nombre,Correo,Teléfono,Curso,Identificador del curso,Idioma,Tiene cuenta,Aceptó que lo contacten,Acepta novedades,Avisado,Antes escribió como,Ya tiene el curso');
    assert.match(spanish.lines[1], /,Luz,luz@x\.test,,Diseño de campo,campo,Inglés,No,2026-12-01,Sí,,,No$/);
    const english = await csv('leads', 'lang=en');
    assert.equal(english.file, 'waitlist');
    assert.equal(english.lines[0], 'Date,Name,Email,Phone,Course,Course ID,Language,Has an account,Agreed to be contacted,Opted in to news,Notified,Previously signed up as,Already has the course');
    assert.match(english.lines[1], /,Luz,luz@x\.test,,Field design,campo,English,No,2026-12-01,Yes,,,No$/);
    assert.match(english.lines[2], /,Leo,leo@x\.test,,Aves,aves,Spanish,No,2026-12-02,No,,,No$/, 'sin título en inglés vale el español');
    assert.match(english.lines[3], /,Yes$/);

    const students = await csv('students', 'course=campo&lang=en');
    assert.deepEqual([students.file, students.lines[0]], ['students', 'Name,Email,Lessons completed,Lessons in the course,Last lesson,Access since,Source,Certificate']);
    assert.match(students.lines[1], /^Ana Mora,ana@example\.test,0,1,.*,Scholarship,$/);
    const grants = await csv('scholarships', 'agreement=c1&lang=en');
    assert.deepEqual([grants.file, grants.lines[0]], ['scholarships', 'Institution,Code,Name,Email,Course,Scholarship used,Lessons completed,Lessons in the course,Last lesson,Certificate']);
    assert.match(grants.lines[1], /^Liceo,BECA-1,Ana Mora,ana@example\.test,Field design,/);
    // El idioma no cambia qué filas salen ni queda como filtro en el registro.
    assert.equal((await csv('leads', 'status=pending&lang=en')).lines.length, (await csv('leads', 'status=pending')).lines.length);
    const { detail } = await env.DB.prepare("SELECT detail FROM audit_log WHERE action = 'export' ORDER BY id DESC LIMIT 1 OFFSET 1").first();
    assert.deepEqual(JSON.parse(detail), { rows: 2, status: 'pending' });
    for (const [kind, spec] of Object.entries(EXPORTS)) assert.equal(spec.en.columns.length, spec.columns.length, kind);
    assert.ok(Object.values(EXPORTS).every((spec) => spec.en.columns.every((column) => !/[áéíóúñ]/i.test(column))));
});

test('interesados: su descarga se busca por el título del curso en cualquiera de los dos idiomas', async () => {
    const env = await school();
    const total = async (q) => (await (await raw(env, 'jefa', 'GET', `/api/admin/export/leads?q=${encodeURIComponent(q)}`)).text()).split('\r\n').length - 1;
    assert.deepEqual([await total('field design'), await total('diseño de campo'), await total('nada')], [2, 2, 0]);
});

// ---------- El inglés primero ----------

const status400 = (field) => (error) => error.status === 400 && error.details?.field === field;

test('cursos, clases, escuelas y rutas: basta con el título en un idioma; el que falta copia al otro', async () => {
    const env = await school();
    const forms = {
        course: (data) => courseRequest(env.DB, { topic: 'campo', ...data }), lesson: async (data) => lessonRequest(data),
        school: (data) => schoolRequest(env.DB, { topic: 'mar', ...data }), path: (data) => pathRequest(env.DB, data, null)
    };
    for (const [name, save] of Object.entries(forms)) {
        const titles = async (data) => pick(await save(data), 'title_es', 'title_en');
        assert.deepEqual(await titles({ title_en: ' The sea ' }), ['The sea', 'The sea'], name);
        assert.deepEqual(await titles({ title_es: 'El mar' }), ['El mar', 'El mar'], name);
        assert.deepEqual(await titles({ title_es: 'El mar', title_en: 'The sea' }), ['El mar', 'The sea'], name);
        await assert.rejects(save({ title_es: ' ', title_en: '' }), status400('title_en'), name);
        await assert.rejects(save({ title_en: 'x' }), status400('title_en'), name);
        await assert.rejects(save({ title_es: 'x' }), status400('title_es'), name);
    }
    const spanish = await forms.course({ title_es: 'El mar', description_es: 'Texto' });
    assert.deepEqual(pick(spanish, 'description_es', 'description_en', 'audience_en'), ['Texto', '', ''], 'un envío solo en español da lo mismo que antes');
});

test('identificador: el del formulario o, si no trae, el título en inglés', () => {
    assert.equal(identifier({ id: 'mar', title_en: 'The sea' }), 'mar');
    assert.equal(identifier({ title_en: 'Birds & the Sea: Día 1' }), 'birds-and-the-sea-dia-1');
    const long = identifier({ title_en: 'Field notes '.repeat(12) });
    assert.ok(long.length <= 60 && !long.endsWith('-'), long);
    assert.throws(() => identifier({ title_es: 'El mar' }), status400('id'), 'solo en español, el identificador sigue siendo obligatorio');
    assert.throws(() => identifier({}), status400('id'));
});

test('curso creado solo en inglés: el sitio en español lo muestra completo, con el texto en inglés', async () => {
    const env = await school();
    const created = await api(env, 'jefa', 'POST', '/api/admin/courses', { title_en: 'Night birds', description_en: 'Owls and more.', audience_en: 'Beginners', topic: 'campo', price: 10, status: 'draft' });
    assert.deepEqual([created.status, created.id], [201, 'night-birds'], JSON.stringify(created));
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/courses/night-birds/lessons', { title_en: 'Listen', summary_en: 'At dusk.', guide_en: 'Go outside.', is_preview: true })).status, 201);
    await run(env, "UPDATE courses SET status = 'published' WHERE id = 'night-birds'");
    const site = await (await worker.fetch(new Request('http://localhost/api/site-data'), env, {})).json();
    const course = site.courses.find((item) => item.id === 'night-birds');
    assert.deepEqual([course.title, course.description, course.audience, course.lessons], ['Night birds', 'Owls and more.', ['Beginners', 'Beginners'], [['Listen', 'At dusk.', 'Go outside.', '']]]);
    assert.deepEqual(site.englishCourses['night-birds'], ['Night birds', 'Owls and more.', [['Listen', 'At dusk.', 'Go outside.', '']]]);
});

test('curso, clase, escuela y ruta escritos solo en español: el sitio en inglés los muestra con el texto en español', async () => {
    const env = await school();
    await run(env, "UPDATE courses SET description_es = 'Para empezar.', audience_es = 'Principiantes', description_en = '', audience_en = '' WHERE id = 'campo'");
    await run(env, "UPDATE lessons SET summary_es = 'Con cinta.', summary_en = '' WHERE id = 'l1'");
    await run(env, "UPDATE schools SET description_es = 'Trabajo afuera.', description_en = '' WHERE id = 'campo'");
    await run(env, "INSERT INTO paths (id, school_id, title_es, title_en, description_es) VALUES ('r1', 'campo', 'Ruta', 'Path', 'Paso a paso.')");
    const site = await (await worker.fetch(new Request('http://localhost/api/site-data'), env, {})).json();
    assert.deepEqual(site.englishCourses.campo, ['Field design', 'Para empezar.', [['Measuring', 'Con cinta.', '', '']]]);
    assert.deepEqual(site.courses.find((item) => item.id === 'campo').audience, ['Principiantes', 'Principiantes']);
    assert.deepEqual([site.schools[0].description, site.paths[0].description], [['Trabajo afuera.', 'Trabajo afuera.'], ['Paso a paso.', 'Paso a paso.']]);
});

test('clases con la traducción por revisar: cuenta que falte cualquiera de los dos idiomas', async () => {
    const env = await school();
    const lacking = async (columns) => {
        await run(env, "UPDATE lessons SET title_es = 'Medir', title_en = 'Measuring', summary_es = '', summary_en = '' WHERE id = 'l1'");
        if (columns) await run(env, `UPDATE lessons SET ${columns} WHERE id = 'l1'`);
        return (await get(env, 'courses')).courses.find((course) => course.id === 'campo').lessons_no_english;
    };
    assert.equal(await lacking(), 0);
    assert.equal(await lacking("summary_es = 'Uno', summary_en = 'One'"), 0);
    for (const columns of ["title_en = 'Medir'", "title_en = ''", "title_es = ''", "summary_es = 'Uno'", "summary_en = 'One'"]) assert.equal(await lacking(columns), 1, columns);
});

test('blog: un artículo solo en inglés se publica, se lee en las dos versiones y el panel dice que falta el español', async () => {
    const env = await school();
    const text = 'Owls hunt at night, in silence.';
    await assert.rejects(postRequest(env.DB, { title_en: 'Owls', status: 'published', body_en: 'short' }), status400('body_en'));
    const created = await api(env, 'edi', 'POST', '/api/admin/posts', { ...READY, title_en: 'Owls', excerpt_en: 'About owls', body_en: text, image_alt_en: 'An owl', status: 'published' });
    assert.deepEqual([created.status, created.id], [201, 'owls']);
    const [post] = (await (await worker.fetch(new Request('http://localhost/api/posts'), env, {})).json()).posts;
    assert.deepEqual(pick(post, 'title_es', 'title_en', 'excerpt_es', 'body_es', 'body_en', 'image_alt_es'), ['Owls', 'Owls', 'About owls', text, text, 'An owl']);
    await run(env, "INSERT INTO posts (id, title_es, body_es) VALUES ('buhos', 'Búhos', 'Texto')");
    const { posts } = await get(env, 'posts', 'edi');
    assert.deepEqual(Object.fromEntries(posts.map((row) => [row.id, pick(row, 'title_en', 'missing_en', 'missing_es')])), { owls: ['Owls', 0, 1], buhos: ['', 1, 0] });
    // Solo en español: se guarda y se lee como antes, sin copiarlo al inglés (el sitio ya usa el español donde falta).
    const spanish = await postRequest(env.DB, { title_es: 'Búhos', seo_title_es: 'Búhos de noche', body_es: 'Los búhos cazan de noche.', status: 'published' });
    assert.deepEqual(pick(spanish, 'title_es', 'title_en', 'body_en'), ['Búhos', '', '']);
    assert.equal(articleHead({ id: 'buhos', image: 'field', ...spanish }).title, 'Búhos de noche | Solara');
});

test('blog: con el texto en los dos idiomas, el resumen o la descripción de la foto que falte en español se lee en inglés', async () => {
    const env = await school();
    await run(env, "INSERT INTO posts (id, status, title_es, title_en, excerpt_en, body_es, body_en, image_alt_en, published_at) VALUES ('aves', 'published', 'Aves', 'Birds', 'Sum', 'Texto', 'Text', 'A bird', '2026-12-01')");
    const [post] = (await (await worker.fetch(new Request('http://localhost/api/posts'), env, {})).json()).posts;
    assert.deepEqual(pick(post, 'title_es', 'excerpt_es', 'body_es', 'image_alt_es'), ['Aves', 'Sum', 'Texto', 'A bird']);
});

test('borrar una imagen que está dentro de un artículo: el aviso lo nombra en el idioma de la página', async () => {
    const env = await school();
    await run(env, "INSERT INTO posts (id, title_es, title_en, body_en) VALUES ('buhos', 'Búhos', 'Owls', '[image: noche]')");
    const refused = async (language) => { const { status, error } = await api(env, 'jefa', 'DELETE', '/api/admin/media?key=images/noche.jpg', undefined, { 'X-Solara-Language': language }); return [status, error.message]; };
    assert.deepEqual(await refused('en'), [409, 'This file is inside the post “Owls”. Remove it from the text before deleting it.']);
    assert.deepEqual(await refused('es'), [409, 'Este archivo está dentro del artículo «Búhos». Quítalo del texto antes de borrarlo.']);
});

test('nota de un pedido: se traducen las líneas del servidor; las del equipo quedan como están aunque se parezcan a otro mensaje', () => {
    const team = 'No se pudo conectar con el banco.\nPedido no encontrado.';
    assert.notEqual(inEnglish(team.split('\n')[1]), team.split('\n')[1], 'como mensaje de error sí tiene traducción');
    assert.equal(noteInEnglish(`PayPal rechazó el cobro.\n${team}\nReembolso parcial en PayPal: USD 5.00 de USD 39.00.`), `PayPal declined the charge.\n${team}\nPartial refund in PayPal: USD 5.00 of USD 39.00.`);
});

test('notificaciones, cupones, ajustes y textos: también valen escritos solo en inglés', () => {
    const notice = (data) => noticeRequest({ key: '00000000-0000-4000-8000-000000000001', audience: 'all', ...data });
    assert.deepEqual(pick(notice({ title_en: 'New  lessons', body_en: 'Come\r\nand see.' }), 'title_es', 'title_en', 'body_es', 'body_en'), ['New lessons', 'New lessons', 'Come\nand see.', 'Come\nand see.']);
    assert.deepEqual(pick(notice({ title_es: 'Clases nuevas', body_es: 'Míralas.' }), 'title_en', 'body_en'), ['Clases nuevas', 'Míralas.']);
    assert.throws(() => notice({ body_en: 'Come and see.' }), status400('title_en'));
    assert.throws(() => notice({ title_en: 'New lessons' }), status400('body_en'));
    const coupon = (data) => pick(couponRequest({ kind: 'percent', value: 10, ...data }), 'label_es', 'label_en');
    assert.deepEqual([coupon({ label_en: 'Summer' }), coupon({ label_es: 'Verano' }), coupon({})], [['Summer', 'Summer'], ['Verano', ''], ['', '']]);
    assert.deepEqual(settingRequests.contactInfo({ location: ['', 'Costa Rica, online'], hours: ['Lunes', ''] }).location, ['Costa Rica, online', 'Costa Rica, online']);
    assert.deepEqual(settingRequests.contactInfo({ hours: ['Lunes', ''] }).hours, ['Lunes', '']);
    assert.deepEqual(settingRequests.texts({ Go: { en: 'Start' }, Stop: { es: 'Alto', en: '' } }), { Go: { es: 'Start', en: 'Start' }, Stop: { es: 'Alto', en: 'Alto' } });
    assert.throws(() => settingRequests.texts({ Go: { es: '', en: ' ' } }), status400('en'));
});

// ---------- Idioma cuando nadie lo dice ----------

test('cuentas, interesados, mensajes y correos: sin idioma, inglés; con idioma, el suyo', async () => {
    const lead = { name: 'Luz', email: 'luz@x.test', consent: true };
    const staff = { firstName: 'Eva', lastName: 'Mora', email: 'eva@x.test' };
    const quick = (query) => quickStartRequest('google', new URL(`https://x.test/?${query}`)).language;
    assert.deepEqual([leadRequest(lead).language, leadRequest({ ...lead, language: 'es' }).language], ['en', 'es']);
    assert.deepEqual([storeUserRequest(staff).language, storeUserRequest({ ...staff, language: 'es' }).language], ['en', 'es']);
    assert.deepEqual([feedbackRequest({ message: 'Hello there', email: 'a@x.test' }).language, mailRequest({ to: 'a@x.test', subject: 'Hi', body: 'Hello' }).language], ['en', 'en']);
    assert.deepEqual([quick(''), quick('lang=en'), quick('lang=es')], ['en', 'en', 'es']);
    const env = createEnv();
    await User.createStatement(env.DB, { id: 'u1', email: 'u1@x.test', password_hash: 'x', first_name: 'Eva', last_name: 'Mora' }).run();
    assert.equal((await env.DB.prepare("SELECT language FROM users WHERE id = 'u1'").first()).language, 'en');
    const reset = (language) => passwordResetMail({ name: '', link: 'https://x.test', hours: 1, language });
    assert.match(reset().html, /<html lang="en">/);
    assert.match(reset().text, /^(Hi|Hello) there/);
    assert.match(reset('es').html, /<html lang="es">/);
    assert.match(staffMessageMail({ body: 'Hi', quote: 'Q' }).text, /Your message:/);
    assert.match(staffMessageMail({ body: 'Hola', quote: 'Q', language: 'es' }).text, /Tu mensaje:/);
});

test('las notas de los pedidos simulados (solo en desarrollo) también tienen su versión en inglés', () => {
    const script = readFileSync(new URL('../../scripts/simulate-orders.mjs', import.meta.url), 'utf8');
    const notes = [...script.matchAll(/'(Pedido simulado[^']*)'/g)].map((match) => match[1]);
    assert.equal(notes.length, 5);
    for (const note of notes) assert.match(inEnglish(note), /^Simulated order/, note);
});
