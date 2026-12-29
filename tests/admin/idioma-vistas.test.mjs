// El panel en inglés, que es como abre: ninguna sección muestra textos en español. (La comunidad tiene la suya en
// idioma-comunidad.test.mjs; las demás pruebas de esta carpeta usan el panel en español, ver es.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/admin.html', hash: '' };

const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const { useLanguage } = await import('../../site/admin/core/language.js');
const views = Object.fromEntries(await Promise.all(['agreements', 'organizations', 'blog', 'courses', 'coursework', 'dashboard', 'income', 'layout', 'leads', 'media', 'sales', 'schools', 'site', 'students', 'submissions', 'users']
    .map(async (name) => [name, await import(`../../site/admin/views/${name}.js`)])));
const get = (path) => demoRequest('GET', `/api/admin/${path}`);

// Lo que se lee: el texto y lo que dicen en voz alta los lectores de pantalla. Lo escrito en los campos es un dato y puede ir en español;
// El Jobo y El Salvador son nombres propios.
const read = (html) => html.replace(/<textarea[^>]*>[\s\S]*?<\/textarea>/g, ' ').replace(/ lang="es"[^>]*>[^<]*/g, '>')
    .replace(/<[^>]+>/g, (tag) => ` ${[...tag.matchAll(/ (?:aria-label|title|placeholder)="([^"]*)"/g)].map((match) => match[1]).join(' ')} `).replace(/\bEl (?=Jobo|Salvador)/g, '');
const SPANISH = /[«»¿¡]|(?<![\p{L}/-])(?:el|los|las|del|para|sin|con|una|más|está|están|todavía|también|aquí|curso|cursos|clase|clases|precio|correo|persona|personas|ninguno|guardar|borrar|editar)(?![\p{L}-])/iu;
function inEnglish(name, html) {
    assert.ok(html.length > 40, name);
    const text = read(html);
    const found = text.match(SPANISH);
    assert.equal(found && `${name}: …${text.slice(Math.max(0, found.index - 40), found.index + 60)}…`, null);
    assert.doesNotMatch(text, /undefined|\[object|NaN/, name);
}

test('en inglés: tareas del curso y entregas', async () => {
    startSession('admin');
    const { coursework, submissions } = views;
    const data = await get('courses/campo/assignments');
    inEnglish('bloque de tareas', coursework.courseWorkBlock(data, 'campo'));
    inEnglish('curso sin tareas', coursework.courseWorkBlock({ assignments: [], students: 0 }, 'campo'));
    const context = { course: { id: 'campo', title_es: 'Fundamentos', title_en: 'Fundamentals' }, lessons: [], students: 2, open: true, mode: 'en' };
    for (const kind of ['quiz', 'questionnaire', 'written', 'field']) inEnglish(`editor vacío: ${kind}`, coursework.editorPage(coursework.blankWork(kind), context));
    for (const { id } of data.assignments) {
        const { assignment } = await get(`assignments/${id}`);
        const opened = new Set(assignment.questions.map((question) => question.id));
        inEnglish(`editor: ${id}`, coursework.editorPage(assignment, { ...context, opened }).replace(/data-accepted[^<]*/g, ''));
        inEnglish(`vista previa: ${id}`, coursework.previewSheet(assignment, { language: 'en' }));
        if (assignment.questions.length) inEnglish(`pegar: ${id}`, coursework.pasteResult(assignment.questions.map((question) => ({ options: [], accepted: [], ...question })), assignment.kind, 40).replace(/lápiz[^<]*/g, ''));
    }
    inEnglish('pegar', coursework.pasteForm('quiz') + coursework.previewBox(coursework.blankWork('quiz')));
    const queue = await get('submissions?status=all');
    inEnglish('entregas', submissions.queuePage({ data: queue }));
    inEnglish('entregas vacías', submissions.queuePage({ data: { ...queue, submissions: [], total: 0, totals: { pending: 0, returned: 0, graded: 0, all: 0 } } }));
    for (const { id } of queue.submissions) inEnglish(`entrega: ${id}`, submissions.reviewPage(await get(`submissions/${id}`), { demo: true }).replace(/lápiz[^<]*/g, ''));
});

test('en inglés: cursos, escuelas, archivos y blog', async () => {
    startSession('admin');
    const { courses } = await get('courses');
    const { schools, paths } = await get('schools');
    const options = { schools, images: [], logos: [], courses };
    inEnglish('cursos', views.courses.coursesPage({ courses, schools, canNotify: true }));
    inEnglish('curso nuevo', views.courses.newCourseForm(options));
    const detail = await get(`courses/${courses[0].id}`);
    inEnglish('curso', views.courses.coursePage(detail, { ...options, canNotify: true, back: '#/cursos' }));
    inEnglish('clase', views.courses.lessonForm(detail.lessons[0]));
    inEnglish('escuelas', views.schools.schoolsPage({ schools, paths, courses }));
    inEnglish('ruta', views.schools.pathForm(paths[0], { schools, paths, courses }));
    inEnglish('archivos', views.media.mediaPage({ ...await get('media'), section: 'image', filters: {} }));
    const { posts } = await get('posts');
    inEnglish('blog', views.blog.blogPage({ posts, me: { id: 'demo-admin' }, demo: true, filters: {} }));
    inEnglish('artículo', views.blog.postForm(null, { images: [], courses }));
});

test('en inglés: ventas, personas, ajustes y registro', async () => {
    startSession('admin');
    const { courses } = await get('courses');
    inEnglish('pedidos', views.sales.ordersPage({ data: await get('orders'), filters: {}, courses, exportUrl: '#' }));
    const order = await get('orders/DEMO-1001');
    inEnglish('pedido', views.sales.orderDetail(order));
    inEnglish('reembolso', views.sales.refundForm(order.order, order.items));
    const removing = { course: { ...order.items[0], id: order.items[0].course_id }, person: { name: 'Ana' }, detail: order };
    inEnglish('quitar un curso', views.sales.removeAccessForm(removing));
    for (const choice of ['refund', 'record', 'only']) inEnglish('confirmar que se quita', Object.values(views.sales.removeAccessQuestion(choice, removing)).join(' '));
    inEnglish('cupones', views.sales.couponsPage(await get('coupons')));
    inEnglish('cupón', views.sales.couponForm(null));
    inEnglish('ingresos', JSON.stringify(views.income.incomeSheets(await get('income'), { includeTests: true })));
    inEnglish('convenios', views.agreements.agreementsPage({ ...await get('agreements'), courses }));
    inEnglish('organizaciones', views.organizations.organizationsPage(await get('organizations')));
    inEnglish('organización', views.organizations.organizationForm() + views.organizations.organizationDetail(await get('organizations/demo-org1')) + views.organizations.inviteResult({ email: 'a@b.co', sent: false, link: 'x' }));
    inEnglish('convenio', views.agreements.agreementForm(null, courses));
    inEnglish('interesados', views.leads.leadsPage({ ...await get('leads'), filters: {}, exportUrl: '#', canMail: true, picked: new Set() }));
    inEnglish('personas', views.users.usersPage({ data: await get('users'), filters: {}, courses, exportUrl: '#' }));
    inEnglish('ficha', views.users.userPage({ data: await get('users/demo-u1'), courses, self: false, canChat: true, canNotify: true }));
    inEnglish('estudiantes', views.students.studentsPage({ data: await get('courses/campo/students'), canMail: true, canNotify: true }));
    inEnglish('ajustes', views.site.settingsPage({ ...await get('settings'), paths: (await get('schools')).paths, demo: true }));
    inEnglish('registro', views.site.auditPage({ data: await get('audit'), filters: {} }));
    inEnglish('entrada', views.layout.demoLogin());
    inEnglish('error', views.layout.loadError());
});

test('en inglés: el registro dice de quién o de dónde es, y no repite el nombre al lado', () => {
    const { workText } = views.dashboard;
    const { auditPhrase, auditDetail, auditPage } = views.site;
    const lesson = { action: 'lesson.create', target: 'aves', target_name: 'Aves', target_name_en: 'Birds', detail: '{"title":"Clima"}' };
    assert.equal(workText(lesson), 'Added a lesson to “Birds”');
    assert.equal(workText({ ...lesson, target_name: null, target_name_en: null }), 'Added the lesson “Clima”');
    assert.equal(workText({ action: 'lesson.reorder', target: 'aves' }, new Map([['aves', 'Birds']])), 'Reordered the lessons in “Birds”');
    assert.equal(workText({ action: 'feedback.release', target: 'f-1' }), 'Took administrators off a message');
    assert.match(auditPhrase({ action: 'course.update', target: 'aves', target_name: 'Aves', target_name_en: 'Birds', detail: '{}' }), /^Edited the course .*Birds/);
    assert.equal(auditDetail('{"title":"Birds"}', ['Aves', 'Birds'], 'course.update'), '');
    // Quien hizo el cambio y ya no tiene cuenta.
    const entry = { id: 1, at: '2026-12-10T15:00:00.000Z', action: 'course.update', target: 'x', detail: null, user_label: 'eva@x.test (cuenta borrada)' };
    assert.match(auditPage({ data: { entries: [entry], total: 1, page: 1, pages: 1 } }), /eva@x\.test \(deleted account\)/);
});

test('en inglés: las notas del servidor en un pedido y el correo a un interesado', () => {
    const order = { id: 'P-1', status: 'paid', provider: 'paypal', currency: 'USD', total: 10, subtotal: 10, discount: 0, note: 'PayPal confirmó el cobro.\nLlamó <b>Eva</b>', note_en: 'PayPal confirmed the charge.\nLlamó <b>Eva</b>', created_at: '2026-12-10T15:00:00.000Z' };
    const html = views.sales.orderDetail({ order, items: [] });
    assert.match(html, /PayPal confirmed the charge\.\nLlamó &lt;b&gt;Eva/);
    assert.doesNotMatch(html, /confirmó/);
    const mail = views.leads.leadMail({ name: 'Emma Clarke', language: 'en', course_title: 'Aves', course_title_en: 'Birds' }, { onSale: true, link: 'https://x.test/c' });
    assert.equal(mail.subject, 'About “Birds”');
    assert.match(mail.body, /when “Birds” was available/);
});

test('una carpeta del equipo se lee como la escribió, aunque se llame como una del sitio en el otro idioma', async () => {
    const { folderLabel, folderNames } = await import('../../site/admin/core/site-media.js');
    assert.deepEqual(['Marca', 'Brand', 'Selva norte'].map(folderNames), [['Marca', 'Brand'], ['Marca', 'Brand'], ['Selva norte']]);
    useLanguage('es');
    try { assert.deepEqual(['Marca', 'Brand'].map(folderLabel), ['Marca', 'Brand']); } finally { useLanguage('en'); }
});

test('en inglés: las carpetas del sitio, que el servidor guarda en español, se leen en inglés', async () => {
    const { SITE_MEDIA } = await import('../../server/src/config/siteMedia.js');
    const { SITE_FOLDERS, folderLabel } = await import('../../site/admin/core/site-media.js');
    assert.deepEqual(Object.values(SITE_FOLDERS).map(([name]) => name).sort(), [...new Set(SITE_MEDIA.map(([, , folder]) => folder))].sort(), 'cada carpeta del servidor tiene su nombre en inglés');
    assert.deepEqual(['Portadas de cursos', 'Course covers', 'Selva norte', ''].map(folderLabel), ['Course covers', 'Course covers', 'Selva norte', '']);
    const media = SITE_MEDIA.map(([file, key, folder]) => ({ key, folder, section: key.startsWith('logos/') ? 'logo' : 'image', original_name: file, size: 1000, uses: [], created_at: '2026-12-01T00:00:00.000Z' }));
    for (const section of ['image', 'logo']) inEnglish(section, views.media.mediaPage({ media, section, filters: {} }));
    const page = views.media.mediaPage({ media, section: 'image', filters: { folder: 'Portadas de cursos' } });
    assert.match(page, /Folder “Course covers”/);
    assert.match(page, /carpeta=Portadas(?:\+|%20)de(?:\+|%20)cursos/, 'la dirección lleva el nombre guardado');
    assert.match(page, /data-folder-delete="Portadas de cursos"/);
    inEnglish('subir', views.media.uploadForm('image', views.media.foldersOf(media, 'image')));
    inEnglish('agregar', views.media.addToFolderForm('image', 'Marca', media));
    for (const q of ['course covers', 'portadas de cursos']) assert.equal(views.media.filterMedia(media, { section: 'image', q }).length, 3, q);
    inEnglish('registro', views.site.auditPhrase({ action: 'media.folder.create', target: 'Pie de página', detail: '{"section":"image"}' }) + views.site.auditDetail('{"folder":"Portadas de cursos"}', null, 'media.folder'));
});
