// Listas del panel: filtros, fichas y acciones que se ven, y las mismas reglas en la demostración.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { demoRequest: call, demoCsv, startSession } = await import('../../site/admin/models/demo/server.js');
const { usersPage, userPage, userQuery, invitation, accountExists, newUserForm, courseProgress } = await import('../../site/admin/views/users.js');
const { leadsPage, leadsBulk, leadsShown, leadQuery } = await import('../../site/admin/views/leads.js');
const { mailsPage, mailQuery } = await import('../../site/admin/views/mails.js');
const { auditPage, auditPhrase, auditQuery, auditDetail } = await import('../../site/admin/views/site.js');
const { studentsPage, studentQuery } = await import('../../site/admin/views/students.js');
const { ordersPage, couponsPage } = await import('../../site/admin/views/sales.js');
const { agreementsPage, agreementDetail } = await import('../../site/admin/views/agreements.js');

const EVIL = '<img src=x onerror=alert(1)>';
const page = (rows, extra = {}) => ({ total: rows.length, page: 1, pageSize: 50, ...extra });
const person = { id: 'u1', email: 'ana@b.c', name: 'Ana Mora', role: 'student', status: 'active', courses: 1, spent: 20, createdAt: '2026-12-01T15:00:00.000Z', lastLoginAt: null };

test('personas: los filtros de la dirección pasan al servidor con su nombre', () => {
    assert.deepEqual(userQuery({ q: 'ana', rol: 'team', curso: 'none', acceso: 'never', estado: 'active', pais: 'CR', novedades: '1', desde: '2026-01-01', hasta: '', orden: 'seen' }),
        { q: 'ana', role: 'team', course: 'none', access: 'never', status: 'active', country: 'CR', marketing: '1', from: '2026-01-01', to: '', sort: 'seen' });
});

test('personas: filtros puestos, cuentas en total y nadie que coincida', () => {
    const html = usersPage({ data: { users: [], ...page([]), accounts: 30, countries: ['CR'] }, filters: { q: EVIL, curso: 'campo' }, courses: [{ id: 'campo', title_es: 'Campo' }], exportUrl: '/x' });
    assert.match(html, /30 cuentas de estudiantes y del equipo/);
    assert.match(html, /Quitar filtros/);
    assert.match(html, /<option value="campo" selected>Campo/);
    assert.doesNotMatch(html, /<img src=x/);
});

test('personas: en «Equipo» se ve lo que hizo cada quien, no lo que pagó', () => {
    const editor = { ...person, id: 'e1', role: 'editor', work: { changes: 4, posts: 2, drafts: 1 } };
    const html = usersPage({ data: { users: [editor], ...page([editor]) }, filters: { rol: 'team' }, exportUrl: '/x' });
    assert.match(html, /Cambios \(30 días\)/);
    assert.match(html, /href="#\/registro\?persona=e1">4</);
    assert.match(html, /\+ 1 borrador/);
    assert.doesNotMatch(html, /Pagado/);
    // La palabra clave «nuevo» del menú abre el primer botón cuyo id empieza por «new-».
    assert.equal(html.match(/id="new-[^"]+"/g).join(), 'id="new-user"');
});

test('cuenta nueva: rol elegido, invitación por rol y cuenta que ya existe', () => {
    assert.match(newUserForm('editor'), /<option value="editor" selected>Colaborador/);
    const team = invitation({ firstName: 'Ana', role: 'editor', resetLink: 'https://x/enlace', panel: 'https://x/admin' });
    assert.match(team.body, /equipo de colaboración/);
    assert.match(team.body, /https:\/\/x\/enlace/);
    assert.match(team.body, /https:\/\/x\/admin/);
    assert.doesNotMatch(invitation({ firstName: 'Ana', role: 'student', resetLink: 'x', panel: 'https://x/admin' }).body, /panel/);
    assert.match(accountExists({ user: 'u1', role: 'student' }), /href="#\/personas\/u1"/);
});

const detail = (user, extra = {}) => ({ user: { ...person, ...user }, enrollments: [], orders: [], sessions: [], progress: [], feedback: [], credits: { balance: 0, entries: [], referrals: 0 }, identities: [], certificates: [], scholarships: [], mails: [], leads: [], ...extra });

test('ficha: chat y notificación solo para estudiantes activos; nadie se suspende a sí mismo', () => {
    const options = { courses: [], self: false, canChat: true, canNotify: true };
    const student = userPage({ data: detail({}), ...options });
    assert.match(student, /id="open-chat"/);
    assert.match(student, /href="#\/notificaciones\?nuevo=1&amp;persona=ana%40b.c"/);
    assert.match(student, /Suspender acceso/);
    assert.doesNotMatch(student, /Trabajo en el panel/);
    assert.doesNotMatch(userPage({ data: detail({}), ...options, canChat: false, canNotify: false }), /open-chat|persona=ana/);
    const off = userPage({ data: detail({ status: 'disabled' }), ...options });
    assert.doesNotMatch(off, /open-chat/);
    assert.match(off, /Devolver acceso/);
    assert.doesNotMatch(userPage({ data: detail({ role: 'admin' }), ...options, self: true }), /id="toggle-access"|id="delete-user"/);
});

test('ficha: trabajo en el panel, correos, cursos pedidos y avance, con todo escapado', () => {
    const html = userPage({ data: detail({ role: 'editor' }, {
        work: { changes: 3, posts: 1, drafts: 0, recent: [{ id: 1, at: '2026-12-01T15:00:00.000Z', action: 'course.update', target: 'campo', target_name: EVIL, detail: null }] },
        mails: [{ id: 'm1', subject: EVIL, created_at: '2026-12-01T15:00:00.000Z' }], leads: [{ id: 1, course_id: 'sendero', course_title: EVIL, created_at: '2026-12-01T15:00:00.000Z' }]
    }), courses: [], self: false });
    assert.match(html, /Trabajo en el panel/);
    assert.match(html, /href="#\/registro\?persona=u1"/);
    assert.match(html, /Por avisar/);
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(courseProgress({ done: 6, lessons: 8, last_at: '2026-12-01T15:00:00.000Z' }), /6 de 8 clases/);
    assert.match(courseProgress({ done: 0, lessons: 0 }), /todavía no tiene clases/);
});

const leads = [
    { id: 1, course_id: 'a', course_title: 'A', name: 'Ana', email: 'a@x.c', phone: '', language: 'es', created_at: '2026-12-01T15:00:00.000Z', marketing_opt_in: true },
    { id: 2, course_id: 'a', course_title: 'A', name: 'Eva', email: 'e@x.c', phone: '', language: 'en', created_at: '2026-12-01T15:00:00.000Z', notified_at: '2026-12-02T15:00:00.000Z' },
    { id: 3, course_id: 'b', course_title: 'B', name: 'Leo', email: 'l@x.c', phone: '', language: 'es', created_at: '2026-12-01T15:00:00.000Z', enrolled: true }
];
test('interesados: estados, cuentas de cada ficha con los demás filtros y acciones a varios', () => {
    const ids = (filters) => leadsShown(leads, filters).map((lead) => lead.id);
    assert.deepEqual([ids({ estado: 'por-avisar' }), ids({ estado: 'avisados' }), ids({ estado: 'compraron' }), ids({ curso: 'a', idioma: 'es' }), ids({ novedades: '1' })], [[1], [2], [3], [1], [1]]);
    assert.equal(leadQuery({ estado: 'compraron' }).status, 'enrolled');
    const html = leadsPage({ leads, filters: { curso: 'a' }, exportUrl: '#', picked: new Set(['2']) });
    assert.match(html, /Todos \(2\)/);
    assert.match(html, /Ya tienen el curso \(0\)/);
    assert.match(html, /aria-label="Marcar a Eva, A" checked/);
    assert.match(html, /1 persona marcada/);
    assert.match(leadsBulk({ shown: 3, pending: 0, copied: 2 }), /marcar a estas 2 como avisadas/);
    assert.match(leadsPage({ leads, total: 9000, exportUrl: '#' }), /3 más recientes de 9000/);
});

test('correos: filtros, respuestas y escribir otra vez', () => {
    assert.equal(mailQuery({ tipo: 'respuestas' }).type, 'reply');
    const mail = { id: 'm1', to_email: 'a@b.c', to_name: EVIL, subject: 'Hola', sender: 'Eva', feedback_id: 'f1', created_at: '2026-12-01T15:00:00.000Z' };
    const html = mailsPage({ data: { mails: [mail], ...page([mail]), senders: [{ id: 's1', name: 'Eva' }, { id: 's2', name: 'Leo' }], status: { configured: true, provider: 'google', from: 'x@y.z', sent: 0, failed: 0, limit: 10, remaining: 10 } }, filters: { de: 's1' } });
    assert.match(html, /Lo envió Eva/);
    assert.match(html, /data-again/);
    assert.match(html, />Respuesta</);
    assert.doesNotMatch(html, /<img src=x/);
});

test('registro: nombre de hoy con su enlace, listas y fechas legibles', () => {
    assert.deepEqual(auditQuery({ q: '', area: 'user', persona: 'u1', desde: '', hasta: '' }), { q: '', area: 'user', user: 'u1', from: '', to: '' });
    assert.match(auditPhrase({ action: 'user.update', target: 'u1', target_name: 'Ana' }), /href="#\/personas\/u1"><strong>Ana</);
    assert.doesNotMatch(auditPhrase({ action: 'user.delete', target: 'u1', detail: '{"email":"a@b.c"}' }), /href/);
    assert.match(auditPhrase({ action: 'export', target: 'orders' }), /los pedidos/);
    assert.match(auditDetail('{"active":1}'), /sí/);
    assert.doesNotMatch(auditDetail('{"requires":"[\\"aves\\",\\"campo\\"]"}'), /\[/);
    const html = auditPage({ data: { entries: [], ...page([]), people: [{ id: 'u1', name: EVIL }] }, filters: { persona: 'u1' } });
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /Quitar filtros/);
});

const totals = { total: 2, not_started: 1, active: 1, stalled: 0, finished: 0 };
test('estudiantes de un curso: con permiso, sus nombres; sin él, solo los totales', () => {
    const students = [{ id: 'u1', full_name: EVIL, email: 'a@b.c', status: 'active', source: 'purchase', granted_at: '2026-12-01T15:00:00.000Z', done: 1, lessons: 4, last_at: '2026-12-02T15:00:00.000Z', folio: 'SOL-1', state: 'active' }];
    const base = { course: { id: 'campo', title: 'Campo' }, totals, days: 14 };
    const full = studentsPage({ data: { ...base, students, ...page(students) }, filters: { avance: 'avanzando' }, exportUrl: '/x', canMail: true, canNotify: true });
    assert.match(full, /href="#\/notificaciones\?nuevo=1&amp;curso=campo&amp;parte=active&amp;dias=14"/);
    assert.match(full, /1 de 4 clases/);
    assert.match(full, /Sin avanzar hace 14 días \(0\)/);
    assert.doesNotMatch(full, /<img src=x/);
    const totalsOnly = studentsPage({ data: base, canNotify: true });
    assert.match(totalsOnly, /solo los ve la administración/);
    assert.doesNotMatch(totalsOnly, /<table|download/);
    assert.equal(studentQuery({ avance: 'detenidos' }).state, 'stalled');
});

test('pedidos, cupones y convenios: estados con cuenta y acciones en el menú', () => {
    const order = { id: 'SOL-1', user_id: 'u1', full_name: 'Ana', email: 'a@b.c', items: 'Campo', status: 'paid', provider: 'paypal', subtotal: 20, discount: 0, credits_value: 0, refunded: 5, total: 20, currency: 'USD', created_at: '2026-12-01T15:00:00.000Z' };
    const html = ordersPage({ data: { orders: [order], ...page([order]), sums: [{ currency: 'USD', orders: 1, paid: 15 }] }, filters: { curso: 'campo' }, courses: [{ id: 'campo', title_es: 'Campo' }], exportUrl: '/x' });
    assert.match(html, /data-refund/);
    assert.match(html, /\$15\sUSD/);
    const coupon = { code: 'A', kind: 'percent', value: 10, active: 1, used: 0, orders: 2, sold: 30, created_at: '2026-12-01T15:00:00.000Z' };
    assert.match(couponsPage({ coupons: [coupon, { ...coupon, code: 'B', active: 0 }], state: 'inactive' }), /1 cupón/);
    const agreement = { id: 'a1', institution: 'Liceo', code: 'BECA-1', courses: [], seats: 2, used: 2, active: true };
    assert.match(agreementsPage({ agreements: [agreement], courses: [], state: 'full' }), /data-agreement="a1"/);
    assert.match(agreementDetail({ agreement, redemptions: [{ user_id: 'u1', full_name: 'Ana', email: 'a@b.c', course_id: 'campo', course_title: 'Campo', redeemed_at: '2026-12-01T15:00:00.000Z', done: 4, lessons: 4 }], exportUrl: '/x' }), /1 persona terminó su curso/);
});

test('demostración: filtra, ordena y descarga como el servidor', async () => {
    startSession('admin');
    const ids = async (path) => (await call('GET', `/api/admin/${path}`));
    assert.deepEqual((await ids('orders?q=SOFIA')).orders.map((row) => row.id), ['DEMO-1003'], 'sin tildes ni mayúsculas');
    assert.ok(!(await ids('orders')).orders.some((row) => row.id === 'DEMO-1003'), 'un pago sin terminar no sale entre las compras');
    assert.deepEqual((await ids('orders?status=unfinished')).orders.map((row) => row.id), ['DEMO-1003']);
    assert.ok(!(await ids('stats')).recentOrders.some((row) => row.id === 'DEMO-1003'));
    assert.match(decodeURIComponent(demoCsv('orders', { status: 'unfinished' })), /DEMO-1003,Sin terminar/);
    assert.equal((await ids('orders?status=paid&sort=oldest')).orders[0].id, 'DEMO-1001');
    assert.equal((await ids('users?q=5730000')).total, 1, 'el teléfono, también sin espacios');
    assert.ok((await ids('users?role=team')).users.every((user) => user.work && user.role !== 'student'));
    assert.equal((await ids('users?course=none&role=student')).users.every((user) => !user.courses), true);
    assert.deepEqual((await ids('audit?area=post')).entries.map((entry) => entry.target_name), ['Qué anotar en una libreta de campo']);
    assert.equal((await call('PUT', '/api/admin/leads', { ids: [1, 2, 3], notified: true })).changed, 3);
    await assert.rejects(call('PUT', '/api/admin/leads', { ids: [], notified: true }), (error) => error.status === 400);
    assert.equal(decodeURIComponent(demoCsv('orders', { status: 'pending' })).split('\r\n').length, 2, 'encabezado y un pedido');
    await assert.rejects(call('POST', '/api/admin/users', { email: 'ana.mora@ejemplo.test', firstName: 'Ana', lastName: 'Mora' }), (error) => error.status === 409 && error.details.user === 'demo-u1');
});

test('demostración: se busca por el título en los dos idiomas y la descarga sale en el del panel', async () => {
    const { useLanguage } = await import('../../site/admin/core/language.js');
    startSession('admin');
    const find = async (path, key) => (await call('GET', `/api/admin/${path}`))[key].map((row) => row.id);
    assert.deepEqual(await find('orders?q=fieldwork', 'orders'), await find('orders?q=fundamentos', 'orders'));
    assert.ok((await find('orders?q=fieldwork', 'orders')).length);
    assert.equal((await call('GET', '/api/admin/audit?q=new%20material')).entries[0].target_name_en, 'New material in the first lesson');
    const [order] = (await call('GET', '/api/admin/orders?q=DEMO-1002')).orders;
    assert.deepEqual([order.items, order.items_en], ['Fundamentos de trabajo de campo', 'Fieldwork fundamentals']);
    const csv = (kind, filters) => decodeURIComponent(demoCsv(kind, filters)).split('\r\n');
    assert.match(csv('leads', { q: 'reading the landscape' })[1], /Lectura del paisaje,sendero,(Inglés|Español),No/);
    const [spanish, rows] = [csv('students', { course: 'campo' })[0], csv('leads').length];
    useLanguage('en');
    try {
        assert.match(csv('leads')[0], /Date,Name,Email,Phone,Course,/);
        assert.match(csv('leads', { q: 'lectura' })[1], /Reading the landscape,sendero,(English|Spanish),No/);
        assert.match(csv('students', { course: 'campo' }).join(), /,Purchase,/);
        assert.equal(csv('leads').length, rows);
        assert.doesNotMatch(csv('students', { course: 'campo' }).concat(csv('scholarships'), csv('leads')).join().replace(/Sofía|Jiménez|Solís/g, ''), /[áéíóúñ]/);
        assert.equal(csv('students', { course: 'campo' })[0].split(',').length, spanish.split(',').length);
    } finally { useLanguage('es'); }
});

test('demostración: colaboración ve quién estudia un curso y su avance, sin correos ni descarga', async () => {
    startSession('editor');
    const data = await call('GET', '/api/admin/courses/campo/students');
    assert.ok(data.totals.total > 0);
    assert.ok(data.students.length && data.students.every((row) => row.full_name && row.email === undefined));
    assert.equal(demoCsv('students', { course: 'campo' }), '#');
});

test('registro: se lee en español, sin códigos internos ni datos que nadie llenó', async () => {
    const id = '3e87ad12-d558-4c1b-9d2e-0a1b2c3d4e5f';
    const said = (entry) => auditPhrase({ target: id, ...entry }).replace(/<[^>]+>/g, '');
    assert.equal(said({ action: 'user.update' }), 'Editó una cuenta');
    assert.equal(said({ action: 'enrollment.grant', detail: '{"course":"campo"}' }), 'Dio acceso a una cuenta');
    assert.equal(said({ action: 'feedback.delete' }), 'Borró un mensaje');
    assert.equal(said({ action: 'user.delete', detail: '{"email":"a@b.c"}' }), 'Borró la cuenta a@b.c', 'el nombre guardado, sin el código debajo');
    assert.match(auditPhrase({ action: 'user.update', target: id }), new RegExp(`title="${id}"`), 'el código queda para quien lo necesite');
    assert.match(auditPhrase({ action: 'post.delete', target: 'mi-articulo', detail: '{"title":"Aves"}' }), /<strong>Aves<\/strong><br><span class="adm-muted adm-small">mi-articulo</);

    // Al crear, lo vacío es que no se llenó. Al editar, es que alguien lo borró.
    const coupon = JSON.stringify({ kind: 'percent', value: 10, label_en: '', max_uses: null, active: true });
    assert.equal(auditDetail(coupon, null, 'coupon.create'), 'Tipo: Porcentaje · Valor: 10 · Activo: sí');
    assert.equal(auditDetail('{"profession":null}', null, 'user.update'), 'Profesión: vacío');
    assert.equal(auditDetail(JSON.stringify({ lesson: id, key: 'videos/campo/x.mp4', size: 2048 })), 'Tamaño: 2 KB');
    assert.equal(auditDetail('{"lesson":5,"streak":20}'), 'Clase terminada: 5 · 7 días seguidos: 20', 'en los créditos, «lesson» es un número');
});

test('registro: todo lo que el servidor anota tiene nombre en español', async () => {
    const { readFileSync } = await import('node:fs');
    const { SETTING_DEFAULTS } = await import('../../server/src/models/Setting.js');
    const course = readFileSync(new URL('../../server/src/models/Course.js', import.meta.url), 'utf8').match(/const FIELDS = \[([^\]]+)\]/)[1].match(/[a-z_]+/g);
    const inside = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).flatMap(([name, item]) => [name, ...inside(item)]) : []);
    const people = ['full_name', 'email', 'phone', 'role', 'status', 'country', 'profession', 'education_level', 'marketing_opt_in'];
    const filters = ['q', 'role', 'course', 'access', 'status', 'country', 'marketing', 'from', 'to', 'type', 'sender', 'topic', 'kind', 'answered', 'escalated', 'agreement', 'state', 'days', 'sort', 'keys'];
    const keys = [...new Set([...course, ...Object.values(SETTING_DEFAULTS).flatMap(inside), ...people, ...filters, 'label_en', 'label_es', 'max_uses', 'expires_at', 'seats', 'institution', 'contact', 'notes', 'courses'])];
    assert.ok(keys.length > 45, `se revisan ${keys.length} datos`);
    const raw = keys.filter((key) => auditDetail(JSON.stringify({ [key]: 'x' })).startsWith(`${key}:`));
    assert.deepEqual(raw, [], 'sin nombre en DETAIL_NAMES (site/admin/views/site.js)');
});

test('interesados: su correo se puede escribir desde el correo propio y se ve la hora en que lo pidió', () => {
    const lead = { id: 1, name: 'Eva', email: 'eva@b.c', phone: '', course_id: 'a', course_title: 'Aves', language: 'es', notified_at: null, created_at: '2026-12-21T21:43:00.000Z' };
    const html = leadsPage({ leads: [lead], exportUrl: '#' });
    assert.match(html, /href="mailto:eva@b\.c">eva<wbr>@b\.c</);
    assert.match(html, /data-label="Lo pidió"><span class="nowrap">[^<]+<\/span> <span class="adm-muted adm-small nowrap">\d{1,2}:43/);
    assert.doesNotMatch(leadsPage({ leads: [{ ...lead, email: EVIL }], exportUrl: '#' }), /<img src=x/);
});

test('demostración: no se guarda encima de lo que otra persona cambió, y lo repetido dice en qué campo está', async () => {
    startSession('admin');
    const stale = (error) => error.status === 409 && error.code === 'stale';
    const [coupon] = (await call('GET', '/api/admin/coupons')).coupons;
    const save = (changes, before) => call('PUT', `/api/admin/coupons/${coupon.code}`, { ...coupon, active: Boolean(coupon.active), ...changes, before });
    await save({ label_es: 'Uno' }, coupon);
    await assert.rejects(save({ label_es: 'Dos' }, coupon), stale);
    await save({ label_es: 'Uno' }, coupon);
    const [agreement] = (await call('GET', '/api/admin/agreements')).agreements;
    const saveAgreement = (changes, before) => call('PUT', `/api/admin/agreements/${agreement.id}`, { ...agreement, ...changes, before });
    await saveAgreement({ active: !agreement.active }, agreement);
    await assert.rejects(saveAgreement({ contact: 'Laura' }, agreement), stale);
    const { schools: [school], paths: [path] } = await call('GET', '/api/admin/schools');
    await call('PUT', `/api/admin/schools/${school.id}`, { ...school, title_es: 'Otro nombre', before: school });
    await assert.rejects(call('PUT', `/api/admin/schools/${school.id}`, { ...school, title_es: 'Y otro', before: school }), stale);
    await call('PUT', `/api/admin/paths/${path.id}`, { ...path, title_es: 'Otra ruta', before: path });
    await assert.rejects(call('PUT', `/api/admin/paths/${path.id}`, { ...path, title_es: 'Y otra', before: path }), stale);
    const { settings } = await call('GET', '/api/admin/settings');
    const setting = (days, before) => call('PUT', '/api/admin/settings/access', { value: { freePreviewLessons: days }, before });
    await setting(2, settings.access);
    await assert.rejects(setting(3, settings.access), stale);
    await setting(3, { freePreviewLessons: 2 });
    // La nota de un mensaje: resolverlo no la toca, y una distinta avisa y la muestra.
    const note = (body) => call('PUT', '/api/admin/feedback/demo-f1', body);
    await note({ admin_note: 'Ya la llamé', before: { admin_note: null } });
    await note({ status: 'resolved' });
    await assert.rejects(note({ admin_note: 'Otra', before: { admin_note: null } }), (error) => error.status === 409 && error.details.current.admin_note === 'Ya la llamé' && error.message.includes('«Ya la llamé»'));
    await assert.rejects(note({}), (error) => error.status === 400);
    const [template] = (await call('GET', '/api/admin/reply-templates')).templates;
    const saveTemplate = (title) => call('PUT', `/api/admin/reply-templates/${template.id}`, { ...template, title, before: template });
    await saveTemplate('Uno');
    await assert.rejects(saveTemplate('Dos'), stale);

    await assert.rejects(call('POST', '/api/admin/coupons', { ...coupon, active: true }), (error) => error.status === 409 && error.details.field === 'code');
    await assert.rejects(call('POST', '/api/admin/schools', { ...school, topic: 'otro-tema' }), (error) => error.status === 409 && error.details.field === 'id');
    await assert.rejects(call('POST', '/api/admin/schools', { ...school, id: 'otra-escuela' }), (error) => error.status === 409 && error.details.field === 'topic');
});
