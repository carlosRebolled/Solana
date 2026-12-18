// Venta de cursos en el panel: Early Bird (preventa) en el formulario y la lista de cursos, la regla de
// fechas compartida (site/js/course-sale.js) y la sección «Interesados» (vista, Excel y demostración).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key)
};
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { saleOf, schoolToday, launchText } = await import('../../site/js/course-sale.js');
const { courseState } = await import('../../site/admin/core/format.js');
const { coursesPage, coursePage } = await import('../../site/admin/views/courses.js');
const { leadsPage, leadsSheets, leadsFileName } = await import('../../site/admin/views/leads.js');
const { demoRequest, demoCsv, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const call = (method, path, body) => demoRequest(method, path, body);
const rejects = (promise, status, pattern) => assert.rejects(promise, (error) => error.status === status && (!pattern || pattern.test(error.message)));
// 18:00 UTC = mediodía en Costa Rica.
const at = (day) => new Date(`${day}T18:00:00Z`);
const presale = { status: 'coming_soon', price: 79, early_price: 49, launch_date: '2027-01-30' };

beforeEach(() => {
    store.reset();
    store.endSession();
});

test('regla de fechas: Early Bird hasta el día del lanzamiento, al día siguiente el precio regular', () => {
    assert.equal(schoolToday(new Date('2027-01-31T05:59:00Z')), '2027-01-30', 'antes de las 6 a. m. UTC sigue siendo el día anterior en Costa Rica');
    assert.deepEqual(saleOf(presale, at('2027-01-29')), { state: 'presale', price: 49, regular: 79, launch: '2027-01-30' });
    assert.deepEqual(saleOf(presale, at('2027-01-30')), { state: 'available', price: 49, regular: 79, launch: '2027-01-30' });
    assert.deepEqual(saleOf(presale, at('2027-02-01')), { state: 'available', price: 79, regular: 79, launch: '2027-01-30' });
    assert.equal(saleOf({ status: 'coming_soon', price: 79, early_price: null, launch_date: '2027-03-01' }).state, 'soon');
    assert.equal(saleOf({ status: 'coming_soon', price: 79 }).price, null, 'Próximamente no publica precio');
    assert.equal(saleOf({ status: 'published', price: 39 }).state, 'available');
    assert.equal(saleOf({ status: 'draft', price: 39 }).state, 'hidden');
    assert.equal(launchText('2027-01-30'), '30 de enero de 2027');
    assert.equal(launchText('2027-01-30', 'en'), 'January 30, 2027');
});

test('cursos del panel: estado calculado, precio anticipado y aviso de videos faltantes', () => {
    const future = { ...presale, launch_date: '2099-01-30' };
    const past = { ...presale, launch_date: '2000-01-30' };
    assert.equal(courseState(future), 'presale');
    assert.equal(courseState(past), 'published', 'un Early Bird lanzado ya está Disponible');
    assert.equal(courseState({ status: 'coming_soon', price: 79 }), 'coming_soon');

    const row = (course) => ({ id: 'x', title_es: 'Curso X', topic: 'field-studies', position: 1, lesson_count: 2, video_count: 1, enrollment_count: 0, ...course });
    const list = coursesPage({ courses: [row(future), row({ id: 'y', status: 'coming_soon', price: 79, launch_date: '2099-05-01' })], filter: '' });
    assert.match(list, /Early Bird \(preventa\)/);
    assert.match(list, /USD\s?49|49/);
    assert.match(list, /Sin publicar/, 'Próximamente no muestra precio');
    assert.match(list, /Fecha estimada: 1 de mayo de 2099/);
    assert.equal((coursesPage({ courses: [row(future), row({ id: 'y', status: 'coming_soon' })], filter: 'presale' }).match(/<tr><td data-label="Imagen"/g) ?? []).length, 1);

    const detail = { course: row(future), lessons: [{ id: 'l1', position: 1, title_es: 'Uno', video_key: 'a.mp4' }, { id: 'l2', position: 2, title_es: 'Dos', video_key: null }], enrollments: 0, completions: [] };
    const page = coursePage(detail, { schools: [], images: [], canPrice: true });
    assert.match(page, /Faltan videos en 1 clase/);
    assert.match(page, /<option value="presale" selected/);
    assert.match(page, /name="early_price"[^>]*value="49"/);
    assert.match(page, /name="launch_date"[^>]*type="date"|type="date"[^>]*name="launch_date"/);
    const editor = coursePage(detail, { schools: [], images: [], canPrice: false });
    assert.match(editor, /name="early_price"[^>]*disabled|disabled[^>]*name="early_price"/, 'el colaborador no cambia precios');
});

test('interesados: tabla, filtro por curso, Excel con todo como texto y nombre del archivo', () => {
    const leads = [
        { id: 1, course_id: 'sendero', course_title: 'Lectura del paisaje', name: '<b>Ana</b>', email: 'ana@ejemplo.test', phone: '+506 8888-0000', language: 'es', user_id: null, enrolled: false, created_at: '2026-12-10T15:00:00.000Z' },
        { id: 2, course_id: 'campo', course_title: 'Trabajo de campo', name: 'Luis', email: 'luis@ejemplo.test', phone: '', language: 'en', user_id: 'u1', enrolled: true, created_at: '2026-12-11T15:00:00.000Z' }
    ];
    const html = leadsPage({ leads, exportUrl: '/api/admin/export/leads' });
    assert.doesNotMatch(html, /<b>Ana<\/b>/, 'escapa el texto');
    assert.match(html, /Ya compró/);
    assert.match(html, /href="\/api\/admin\/export\/leads" download/);
    assert.match(html, /Todos \(2\)/);
    assert.equal((leadsPage({ leads, course: 'campo', exportUrl: '#' }).match(/<tr data-lead/g) ?? []).length, 1);
    assert.match(leadsPage({ leads: [], exportUrl: '#' }), /Todavía no hay interesados/);

    const [sheet] = leadsSheets([{ ...leads[0], name: '=HYPERLINK("x")' }], '2026-12-17T12:00:00.000Z');
    assert.equal(sheet.columns[0].type, 'date');
    assert.deepEqual(sheet.rows[0].slice(1, 3), ['=HYPERLINK("x")', 'ana@ejemplo.test']);
    assert.match(sheet.note, /2026-12-17 12:00/);
    assert.equal(leadsFileName('2026-12-17'), 'solara-interesados-2026-12-17.xlsx');
});

test('demostración: interesados solo para el administrador, con borrar y CSV', async () => {
    startSession('editor');
    await rejects(call('GET', '/api/admin/leads'), 403);
    assert.equal(demoCsv('leads'), '#');

    startSession('admin');
    const { leads } = await call('GET', '/api/admin/leads');
    assert.equal(leads.length, 3);
    assert.ok(leads.every((lead) => lead.course_title && typeof lead.enrolled === 'boolean'));
    const csv = decodeURIComponent(demoCsv('leads').replace('data:text/csv;charset=utf-8,', ''));
    assert.match(csv, /^\uFEFF?Fecha,Nombre,Correo,Teléfono,Curso/);
    await call('DELETE', `/api/admin/leads/${leads[0].id}`);
    assert.equal((await call('GET', '/api/admin/leads')).leads.length, 2);
    await rejects(call('DELETE', '/api/admin/leads/999'), 404);
});

test('demostración: Early Bird con las mismas reglas que el servidor', async () => {
    startSession('admin');
    const { courses } = await call('GET', '/api/admin/courses');
    const id = courses[0].id;
    const base = { ...courses[0], status: 'presale', price: 79, early_price: 49, launch_date: '2099-01-30' };
    await rejects(call('PUT', `/api/admin/courses/${id}`, { ...base, early_price: 90 }), 400, /menor que el precio regular/);
    await rejects(call('PUT', `/api/admin/courses/${id}`, { ...base, launch_date: '' }), 400, /fecha de lanzamiento/);
    await rejects(call('PUT', `/api/admin/courses/${id}`, { ...base, launch_date: '2001-01-01' }), 400, /ya pasó/);
    await rejects(call('PUT', `/api/admin/courses/${id}`, { ...base, launch_date: '2099-02-30' }), 400, /año-mes-día/);
    await call('PUT', `/api/admin/courses/${id}`, base);
    const saved = (await call('GET', '/api/admin/courses')).courses.find((course) => course.id === id);
    assert.equal(saved.status, 'coming_soon');
    assert.equal(saved.early_price, 49);
    assert.equal(saved.launch_date, '2099-01-30');
    assert.equal(courseState(saved), 'presale');

    // Al pasarlo a Disponible se borran el precio anticipado y la fecha.
    await call('PUT', `/api/admin/courses/${id}`, { ...base, status: 'published' });
    const back = (await call('GET', '/api/admin/courses')).courses.find((course) => course.id === id);
    assert.deepEqual([back.status, back.early_price, back.launch_date], ['published', null, null]);

    // El colaborador no puede abrir una preventa sin precio anticipado puesto por el administrador.
    startSession('editor');
    await rejects(call('PUT', `/api/admin/courses/${id}`, base), 400, /Solo el administrador/);
});
