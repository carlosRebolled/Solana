// Listas del panel en la demostración, con los mismos filtros, órdenes y descargas que el servidor
// (server/src/requests/lists.js y server/src/models/).
import { callPerson } from './calls.js';
import { reviewName } from './home.js';
import { unusedSince } from '../../../js/access-period.js';
import { demoSurveys } from './surveys.js';
import { load, sessionUser, isUnfinished, withExamples } from './store.js';
import { toCsv } from '../../../js/csv.js';
import { matchesText } from '../../core/text.js';
import { tr, lang, named, locale, pick } from '../../core/language.js';
import { COLUMNS, TYPES, WORDS } from '../../../js/export-columns.js';

const DAY = 864e5;
const newest = (field) => (a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? ''));
const byName = (a, b) => a.full_name.localeCompare(b.full_name, locale());
const paidNet = (order) => (order.status === 'paid' ? order.total - (order.refunded ?? 0) : 0);
const sum = (rows, value) => Math.round(rows.reduce((total, row) => total + value(row), 0) * 100) / 100;
// Teléfono también sin espacios ni guiones, para encontrarlo escrito de las dos formas.
const phoneText = (phone) => `${phone ?? ''} ${String(phone ?? '').replace(/[\s()-]/g, '')}`;

// Días de Costa Rica (UTC−6), con el último incluido. Si vienen al revés, se cambian.
function between(get, value) {
    const days = [get('from'), get('to')].map((day) => (/^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : ''));
    const [from, to] = days[0] && days[1] && days[0] > days[1] ? days.reverse() : days;
    if (!from && !to) return true;
    return Boolean(value) && (!from || value >= `${from}T06:00:00.000Z`) && (!to || value < new Date(Date.parse(`${to}T06:00:00Z`) + DAY).toISOString());
}

// `tools`: las utilidades de server.js (permisos, páginas, filas).
export function listRoutes({ route, authorize, fail, notFound, commit, paginate, page, userName, userRow, orderRow, leadRows, titles, lessonsOf, doneBy, mailStatus, agreementRow, feedbackRows, coursework, team, ABILITIES }) {
    const progressOf = (data, userId, courseId) => {
        const ids = new Set(lessonsOf(data, courseId).map((lesson) => lesson.id));
        const dates = data.progress.filter((row) => row.user_id === userId && ids.has(row.lesson_id)).map((row) => row.completed_at).filter(Boolean);
        return { done: doneBy(data, userId, courseId), lessons: ids.size, last_at: dates.sort().at(-1) ?? null };
    };
    const reader = (query) => (name) => (query.get(name) ?? '').trim();
    const list = (rows, query, key) => { const result = paginate(rows, page(query)); return { [key]: result.rows, total: result.total, page: result.page, pageSize: result.pageSize }; };

    // ---------- Filas que coinciden ----------

    function orders(data, get) {
        // Como en el servidor: sin estado, sin buscar y sin pedir los que tienen notas, no salen los pagos sin terminar.
        const hidden = !get('status') && !get('q') && get('note') !== '1';
        const special = { review: (order) => order.status === 'pending' && order.provider_capture_id, partial: (order) => order.status === 'paid' && order.refunded > 0, unfinished: (order) => order.status === 'pending' && isUnfinished(order) };
        const status = get('status');
        const date = { paid: 'paid_at', refunded: 'refunded_at' }[get('date')] ?? 'created_at';
        const rows = data.orders.filter((order) => !(hidden && isUnfinished(order)) && (!status || (special[status] ? special[status](order) : order.status === status)) && (!get('provider') || order.provider === get('provider'))
            && (!get('course') || order.items.some((item) => item.course_id === get('course'))) && (!get('coupon') || order.coupon_code === get('coupon').toUpperCase()) && (get('note') !== '1' || order.note) && between(get, order[date]))
            .map((order) => orderRow(data, order)).filter((order) => matchesText([order.id, order.email, order.full_name, order.items, order.items_en, order.coupon_code, order.note, order.provider_capture_id].join(' '), get('q')));
        const sorts = { oldest: (a, b) => newest('created_at')(b, a), total: (a, b) => b.total - a.total };
        return rows.sort(sorts[get('sort')] ?? newest('created_at'));
    }

    const seenOf = (user) => user.last_login_at ?? null;
    // Lo que hizo en el panel una persona del equipo, en los últimos 30 días.
    function workOf(data, id) {
        const since = new Date(Date.now() - 30 * DAY).toISOString();
        const posts = data.posts.filter((post) => post.author_id === id);
        return { changes: data.audit.filter((entry) => entry.user_id === id && entry.at >= since && entry.action !== 'export').length, posts: posts.filter((post) => post.status === 'published').length, drafts: posts.filter((post) => post.status === 'draft').length };
    }
    function users(data, get) {
        const [role, course, access] = [get('role'), get('course'), get('access')];
        const has = (user, id) => data.enrollments.some((row) => row.user_id === user.id && (!id || row.course_id === id));
        const before = ['30', '90'].includes(access) ? new Date(Date.now() - Number(access) * DAY).toISOString() : '';
        const rows = data.users.filter((user) => (!role || (role === 'team' ? user.role !== 'student' : user.role === role)) && (!get('status') || user.status === get('status')) && (!get('country') || user.country === get('country'))
            && (!course || (course === 'none' ? !has(user) : has(user, course))) && (access !== 'never' || !seenOf(user)) && (access !== 'unused' || (user.role === 'student' && (seenOf(user) || user.created_at) < unusedSince())) && (!before || (seenOf(user) && seenOf(user) < before)) && (get('marketing') !== '1' || user.marketing_opt_in)
            && between(get, user.created_at) && matchesText([user.email, user.full_name, phoneText(user.phone)].join(' '), get('q')));
        const spent = (user) => sum(data.orders.filter((order) => order.user_id === user.id), paidNet);
        const count = (user) => data.enrollments.filter((row) => row.user_id === user.id).length;
        const sorts = { name: byName, seen: newest('last_login_at'), spent: (a, b) => spent(b) - spent(a), courses: (a, b) => count(b) - count(a) };
        return rows.sort(sorts[get('sort')] ?? newest('created_at'));
    }

    const leads = (data, get) => leadRows(data).filter((lead) => (!get('course') || lead.course_id === get('course')) && (!get('language') || lead.language === get('language')) && (get('marketing') !== '1' || lead.marketing_opt_in)
        && (!get('status') || get('status') === (lead.enrolled ? 'enrolled' : lead.notified_at ? 'notified' : 'pending')) && matchesText([lead.name, lead.email, phoneText(lead.phone), lead.course_title, lead.course_title_en].join(' '), get('q')));

    // Avance de cada estudiante de un curso, igual que Enrollment.students del servidor.
    function students(data, get, id) {
        const days = ['7', '30'].includes(get('days')) ? Number(get('days')) : 14;
        const since = new Date(Date.now() - days * DAY).toISOString();
        const rows = data.enrollments.filter((row) => row.course_id === id).map((row) => {
            const user = userName(data, row.user_id);
            const progress = progressOf(data, row.user_id, id);
            const state = !progress.done ? 'not_started' : progress.done >= progress.lessons ? 'finished' : progress.last_at >= since ? 'active' : 'stalled';
            return { id: row.user_id, full_name: user?.full_name ?? '', email: user?.email ?? '', status: user?.status, source: row.source, granted_at: row.granted_at, ...progress, folio: null, revoked_at: null, state, next_position: lessonsOf(data, id).find((lesson) => !data.progress.some((item) => item.user_id === row.user_id && item.lesson_id === lesson.id))?.position ?? null };
        });
        const lessons = lessonsOf(data, id).map(({ id: lesson, position, title_es, title_en }) => ({ id: lesson, position, title_es, title_en, done: data.progress.filter((item) => item.lesson_id === lesson && rows.some((row) => row.id === item.user_id)).length, waiting: rows.filter((row) => row.state === 'stalled' && row.next_position === position).length }));
        const totals = { total: rows.length, not_started: 0, active: 0, stalled: 0, finished: 0 };
        for (const row of rows) totals[row.state] += 1;
        const sorts = { name: byName, progress: (a, b) => b.done - a.done, last: newest('last_at') };
        return { days, totals, lessons, rows: rows.filter((row) => (!get('state') || row.state === get('state')) && matchesText(`${row.full_name} ${row.email}`, get('q'))).sort(sorts[get('sort')] ?? newest('granted_at')) };
    }

    const redemptions = (data, id) => data.agreement_redemptions.filter((row) => !id || row.agreement_id === id).map((row) => {
        const agreement = data.agreements.find((item) => item.id === row.agreement_id);
        const user = userName(data, row.user_id);
        return { ...row, institution: agreement?.institution ?? '', code: agreement?.code ?? '', full_name: user?.full_name ?? '', email: user?.email ?? '', ...titles(data, row.course_id, 'course_title'), ...progressOf(data, row.user_id, row.course_id), folio: null, revoked_at: null };
    }).sort(newest('redeemed_at'));

    // Nombre de hoy de lo que se cambió, en los dos idiomas (AuditLog.TARGET_NAME del servidor). Sin título en inglés, el español.
    const targetNames = (data, entry) => { const name = targetName(data, entry, 'es'); return { target_name: name, target_name_en: targetName(data, entry, 'en') || name }; };
    function targetName(data, { action, target }, language) {
        const area = action.split('.')[0];
        const title = `title_${language}`;
        const find = (rows, field) => rows?.find((row) => String(row.id) === String(target))?.[field] ?? null;
        // Una clase va con su curso: «Curso · Clase».
        const lessonName = () => { const lesson = data.lessons.find((row) => row.id === target); return lesson ? `${data.courses.find((course) => course.id === lesson.course_id)?.[title]} · ${lesson[title]}` : null; };
        const names = {
            user: () => find(data.users, 'full_name'), course: () => find(data.courses, title), lesson: () => find(data.courses, title) ?? lessonName(), school: () => find(data.schools, title), path: () => find(data.paths, title),
            post: () => find(data.posts, title), lead: () => find(data.leads, 'name'), subscriber: () => find(data.subscribers, 'name'), source: () => find(withExamples('library_sources'), 'title'), prospect: () => find(withExamples('prospects'), 'name'), syllabus: () => find(data.syllabus, 'name'), feedback: () => find(data.feedback, 'name'), mail: () => find(data.mails, 'to_name') ?? find(data.mails, 'to_email'), agreement: () => find(data.agreements, 'institution'), organization: () => find(data.organizations, 'name'),
            notification: () => find(data.notifications, title), call: () => callPerson(target), chat: () => userName(data, data.chats?.find((chat) => chat.id === target)?.userId)?.full_name ?? null, task: () => find(data.tasks, 'title'), review: () => reviewName(data, target, language)
        };
        if (['assignment', 'submission'].includes(area)) return names.course() ?? coursework.targetName(area, target, language);
        return ({ ...names, enrollment: names.user, credits: names.user, media: names.course }[area])?.() ?? null;
    }

    // ---------- Rutas ----------

    route('GET', '/api/admin/orders', (params, body, query) => {
        authorize('sales');
        const rows = orders(load(), reader(query));
        const sums = [...new Set(rows.map((order) => order.currency))].map((currency) => { const own = rows.filter((order) => order.currency === currency); return { currency, orders: own.length, paid: sum(own.filter((order) => order.provider !== 'demo'), paidNet) }; });
        return { ...list(rows, query, 'orders'), sums };
    });
    route('GET', '/api/admin/users', (params, body, query) => {
        authorize('users');
        const data = load();
        const get = reader(query);
        const rows = users(data, get).map((user) => ({ ...userRow(data, user), seenAt: seenOf(user), ...(get('role') === 'team' ? { work: workOf(data, user.id) } : {}) }));
        return { ...list(rows, query, 'users'), accounts: data.users.length, countries: [...new Set(data.users.map((user) => user.country).filter(Boolean))].sort() };
    });
    // Boletín del blog y programas pedidos.
    const syllabusRows = (data) => data.syllabus.map((row) => ({ ...row, ...titles(data, row.course_id, 'course_title') }));
    route('GET', '/api/admin/subscribers', () => { authorize('leads'); const data = load(); return { subscribers: data.subscribers.map((row) => ({ ...row, user_id: data.users.find((user) => user.email === row.email)?.id ?? null })), syllabus: syllabusRows(data) }; });
    route('PUT', '/api/admin/subscribers/:id', ({ id }, body) => {
        const user = authorize('leads');
        if (!['active', 'left'].includes(body.status)) fail(400, '«status» debe ser uno de: active, left.', 'status');
        const row = load().subscribers.find((item) => item.id === id) ?? notFound('Suscripción no encontrada.');
        row.status = body.status;
        commit(user, 'subscriber.update', id, { status: body.status });
        return { ok: true, status: body.status };
    });
    for (const [path, list, missing] of [['subscribers', 'subscribers', 'Suscripción no encontrada.'], ['syllabus', 'syllabus', 'Solicitud no encontrada.']]) {
        const drop = ({ id }) => {
            const user = authorize('leads');
            const data = load();
            if (!data[list].some((row) => row.id === id)) notFound(missing);
            data[list] = data[list].filter((row) => row.id !== id);
            commit(user, path === 'syllabus' ? 'syllabus.delete' : 'subscriber.delete', id);
            return { ok: true };
        };
        if (path === 'syllabus') route('DELETE', '/api/admin/syllabus/:id', drop);
        else route('DELETE', '/api/admin/subscribers/:id', drop);
    }
    route('GET', '/api/admin/leads', () => { authorize('leads'); const rows = leadRows(load()); return { leads: rows, total: rows.length, paymentsOpen: true }; });
    route('PUT', '/api/admin/leads', (params, body) => {
        const user = authorize('leads');
        const { ids, notified } = body;
        if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((id) => Number.isInteger(id) && id > 0)) fail(400, 'Marca de 1 a 200 personas de la lista.', 'ids');
        if (typeof notified !== 'boolean') fail(400, 'Indica si ya se avisó a estas personas.', 'notified');
        const at = notified ? new Date().toISOString() : null;
        const rows = load().leads.filter((lead) => ids.includes(lead.id) && Boolean(lead.notified_at) !== notified);
        for (const lead of rows) lead.notified_at = at;
        if (rows.length) commit(user, 'lead.update', rows.length === 1 ? '1 persona' : `${rows.length} personas`, { notified });
        return { ok: true, changed: rows.length, notified_at: at };
    });
    route('GET', '/api/admin/coupons', () => {
        authorize('sales');
        const data = load();
        return { coupons: [...data.coupons].sort(newest('created_at')).map((coupon) => { 
            // Como en el servidor, solo los pedidos pagados. Aquí todos son de ejemplo, así que ninguno se aparta por ser de prueba.
            const own = data.orders.filter((order) => order.coupon_code === coupon.code && order.status === 'paid');
            return { ...coupon, orders: own.length, sold: sum(own, paidNet) };
        }) };
    });
    route('GET', '/api/admin/agreements/:id', ({ id }) => {
        authorize('sales');
        const data = load();
        return { agreement: agreementRow(data, data.agreements.find((item) => item.id === id) ?? notFound('Convenio no encontrado.')), redemptions: redemptions(data, id) };
    });
    // Correos: aquí no sale ninguno, solo quedan anotados (el más nuevo, primero).
    route('GET', '/api/admin/mails', (params, body, query) => {
        authorize('mail');
        const data = load();
        const get = reader(query);
        if (get('only') === 'status') return { status: mailStatus(data) };
        const rows = data.mails.filter((mail) => (!get('type') || Boolean(mail.feedback_id) === (get('type') === 'reply')) && (!get('sender') || mail.user_id === get('sender')) && between(get, mail.created_at) && matchesText([mail.to_email, mail.to_name, mail.subject, mail.body].join(' '), get('q')));
        const senders = data.users.filter((user) => data.mails.some((mail) => mail.user_id === user.id)).sort(byName).map(({ id, full_name: name }) => ({ id, name }));
        return { ...list(rows, query, 'mails'), senders, status: mailStatus(data) };
    });
    route('GET', '/api/admin/audit', (params, body, query) => {
        authorize('audit');
        const data = load();
        const get = reader(query);
        const areas = get('area').split(',').filter(Boolean);
        const rows = data.audit.filter((entry) => (!areas.length || areas.includes(entry.action.split('.')[0])) && (!get('user') || entry.user_id === get('user')) && between(get, entry.at))
            .map((entry) => ({ ...entry, ...targetNames(data, entry) })).filter((entry) => matchesText([entry.full_name, entry.target, entry.target_name, entry.target_name_en, entry.detail].join(' '), get('q')));
        return { ...list(rows, query, 'entries'), people: data.users.filter((user) => data.audit.some((entry) => entry.user_id === user.id)).sort(byName).map(({ id, full_name: name }) => ({ id, name })) };
    });
    route('GET', '/api/admin/courses/:id/students', ({ id }, body, query) => {
        const user = authorize('catalog');
        const data = load();
        const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
        const { days, totals, lessons, rows } = students(data, reader(query), id);
        return { course: { id, title: course.title_es, title_en: course.title_en }, totals, lessons, days, ...(ABILITIES.users(user) ? list(rows, query, 'students') : list(rows.filter((row) => matchesText(row.full_name, query.get('q') ?? '')).map(({ email, ...row }) => row), query, 'students')) };
    });

    // ---------- Descargas ----------

    // Permiso y columnas, iguales y en el mismo orden que en server/src/models/Report.js. Las de export-columns.js usan su nombre
    // como clave; en las demás, la clave es el encabezado en español, que en inglés cambia al escribir el archivo.
    const shared = (kind) => Object.keys(COLUMNS[kind]);
    const said = (kind, row) => ({ ...row, ...Object.fromEntries(Object.entries(WORDS[kind]).map(([name, words]) => [name, words[row[name]] ? pick(words[row[name]]) : row[name]])) });
    const ENGLISH_HEADERS = {
        Fecha: 'Date', Nombre: 'Name', Correo: 'Email', 'Teléfono': 'Phone', Curso: 'Course', 'Identificador del curso': 'Course ID', Idioma: 'Language', 'Tiene cuenta': 'Has an account',
        'Aceptó que lo contacten': 'Agreed to be contacted', 'Acepta novedades': 'Opted in to news', Avisado: 'Notified', 'Antes escribió como': 'Previously signed up as', 'Ya tiene el curso': 'Already has the course',
        'Clases completadas': 'Lessons completed', 'Clases del curso': 'Lessons in the course', 'Última clase': 'Last lesson', Certificado: 'Certificate', 'Acceso desde': 'Access since', Origen: 'Source',
        'Institución': 'Institution', 'Código': 'Code', 'Beca usada': 'Scholarship used',
        'Número': 'Number', Entregada: 'Submitted', Tarea: 'Assignment', Tipo: 'Type', Intento: 'Attempt', Estado: 'Status', 'Fuera de fecha': 'Late', Nota: 'Grade', Archivos: 'Files', Revisada: 'Reviewed', 'Comentario del equipo': 'Team comment'
    };
    const yesNo = (value) => (value ? tr('Sí', 'Yes') : 'No');
    const SOURCES = () => ({ purchase: tr('Compra', 'Purchase'), admin: tr('Dado por el equipo', 'Given by the team'), scholarship: tr('Beca', 'Scholarship'), free: tr('Gratis', 'Free') });
    const PROGRESS = ['Clases completadas', 'Clases del curso', 'Última clase'];
    const progressCells = (row) => ({ 'Clases completadas': row.done, 'Clases del curso': row.lessons, 'Última clase': row.last_at, Certificado: row.folio });
    const EXPORTS = {
        users: ['users', shared('users'), (data, get) => users(data, get).map((user) => said('users', { language: lang(), ...user, marketing_opt_in: yesNo(user.marketing_opt_in) }))],
        orders: ['sales', shared('orders'), (data, get) => orders(data, get).map((order) => said('orders', {
            ...order, status: order.status !== 'pending' ? order.status : isUnfinished(order) ? 'unfinished' : 'review', buyer_name: order.full_name, buyer_country: userName(data, order.user_id)?.country, course_names: named(order, 'items'), courses: data.orders.find((row) => row.id === order.id).items.map((item) => item.course_id).join(' ')
        }))],
        enrollments: ['users', shared('enrollments'), (data, get) => {
            const found = new Map(users(data, get).map((user) => [user.id, user]));
            return data.enrollments.filter((row) => found.has(row.user_id)).map((row) => said('enrollments', { ...row, email: found.get(row.user_id).email, full_name: found.get(row.user_id).full_name, course_name: named(titles(data, row.course_id, 'course_title'), 'course_title') }));
        }],
        leads: ['leads', ['Fecha', 'Nombre', 'Correo', 'Teléfono', 'Curso', 'Identificador del curso', 'Idioma', 'Tiene cuenta', 'Aceptó que lo contacten', 'Acepta novedades', 'Avisado', 'Antes escribió como', 'Ya tiene el curso'],
            (data, get) => leads(data, get).map((lead) => ({
                Fecha: lead.created_at, Nombre: lead.name, Correo: lead.email, 'Teléfono': lead.phone, Curso: named(lead, 'course_title'), 'Identificador del curso': lead.course_id, Idioma: lead.language === 'en' ? tr('Inglés', 'English') : tr('Español', 'Spanish'), 'Tiene cuenta': yesNo(lead.user_id),
                'Aceptó que lo contacten': lead.consent_at, 'Acepta novedades': yesNo(lead.marketing_opt_in), Avisado: lead.notified_at, 'Antes escribió como': lead.previous_contact, 'Ya tiene el curso': yesNo(lead.enrolled)
            }))],
        subscribers: ['leads', shared('subscribers'), (data, get) => data.subscribers.filter((row) => (!get('status') || row.status === get('status')) && (!get('interest') || row.interest === get('interest')) && matchesText([row.name, row.email, row.profession].join(' '), get('q')))
            .map((row) => said('subscribers', row))],
        sources: ['blog', shared('sources'), (data) => withExamples('library_sources').map((row) => said('sources', row))],
        surveys: ['catalog', shared('surveys'), (data) => demoSurveys().map((row) => ({ ...row, course_name: tr(row.course_title, row.course_title_en) })).map((row) => said('surveys', row))],
        prospects: ['sales', shared('prospects'), (data) => withExamples('prospects').map((row) => said('prospects', row))],
        syllabus: ['leads', shared('syllabus'), (data, get) => syllabusRows(data).filter((row) => (!get('course') || row.course_id === get('course')) && matchesText([row.name, row.email].join(' '), get('q')))
            .map((row) => said('syllabus', { ...row, course_name: named(row, 'course_title'), marketing: yesNo(row.marketing) }))],
        feedback: ['feedback', shared('feedback'), (data, get) => feedbackRows(data, sessionUser(), get).map((item) => said('feedback', { ...item, team_notes: team.notesText('feedback', item.id) }))],
        students: ['users', ['Nombre', 'Correo', ...PROGRESS, 'Acceso desde', 'Origen', 'Certificado'],
            (data, get) => students(data, get, get('course')).rows.map((row) => ({ Nombre: row.full_name, Correo: row.email, ...progressCells(row), 'Acceso desde': row.granted_at, Origen: SOURCES()[row.source] ?? row.source }))],
        scholarships: ['sales', ['Institución', 'Código', 'Nombre', 'Correo', 'Curso', 'Beca usada', ...PROGRESS, 'Certificado'],
            (data, get) => redemptions(data, get('agreement')).map((row) => ({ 'Institución': row.institution, 'Código': row.code, Nombre: row.full_name, Correo: row.email, Curso: named(row, 'course_title'), 'Beca usada': row.redeemed_at, ...progressCells(row) }))],
        submissions: ['coursework', ['Número', 'Entregada', 'Nombre', 'Curso', 'Tarea', 'Tipo', 'Intento', 'Estado', 'Fuera de fecha', 'Nota', 'Archivos', 'Revisada', 'Comentario del equipo'], (data, get) => coursework.exported(sessionUser(), get)]
    };
    // Las descargas van de la fila más vieja a la más nueva, como en el servidor.
    const FILES = { users: ['personas', 'people'], orders: ['pedidos', 'orders'], enrollments: ['accesos', 'access'], leads: ['interesados', 'waitlist'], subscribers: ['boletin', 'newsletter'], sources: ['fuentes', 'sources'], surveys: ['encuestas', 'surveys'], prospects: ['instituciones-interesadas', 'interested-institutions'], syllabus: ['programas', 'syllabus-requests'], feedback: ['mensajes', 'messages'], students: ['estudiantes', 'students'], scholarships: ['becas', 'scholarships'], submissions: ['entregas', 'submissions'] };
    const DATES = { users: 'created_at', orders: 'created_at', enrollments: 'granted_at', leads: 'Fecha', subscribers: 'created_at', syllabus: 'created_at', surveys: 'day', prospects: 'created_at', sources: 'updated_at', feedback: 'created_at', students: 'Acceso desde', scholarships: 'Beca usada', submissions: 'Entregada' };
    // Las columnas, con su encabezado en el idioma del panel y su tipo, y las filas. `get(nombre)` lee cada filtro.
    function table(kind, get) {
        const [, names, rows] = EXPORTS[kind];
        const found = [...rows(load(), get)].sort((a, b) => newest(DATES[kind])(b, a));
        const columns = names.map((name) => { const [es, en, type] = COLUMNS[kind]?.[name] ?? [name, ENGLISH_HEADERS[name] ?? name, TYPES[name]]; return { title: tr(es, en), type: type ?? 'text' }; });
        return { file: pick(FILES[kind]), columns, rows: found.map((row) => names.map((name) => row[name] ?? null)) };
    }
    function csv(kind, filters = {}) {
        if (!ABILITIES[EXPORTS[kind][0]](sessionUser())) return '#';
        const { columns, rows } = table(kind, (name) => String(filters[name] === true ? '1' : filters[name] ?? ''));
        const headers = columns.map(({ title }) => title);
        return `data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(rows.map((row) => Object.fromEntries(headers.map((title, index) => [title, row[index]]))), headers))}`;
    }
    // Para el Excel (?format=rows), igual que en el servidor: mismo permiso y también queda en el registro.
    route('GET', '/api/admin/export/:kind', ({ kind }, body, query) => {
        const [ability] = EXPORTS[kind] ?? notFound('Exportación no encontrada.');
        const user = authorize(ability);
        const found = table(kind, reader(query));
        const filters = Object.fromEntries([...query].filter(([name]) => !['format', 'lang'].includes(name)));
        commit(user, 'export', kind, { rows: found.rows.length, ...filters, format: 'xlsx' });
        return found;
    });

    // Lo que agrega la ficha de una persona: su avance, sus correos, los cursos que pidió y, si es del equipo, su trabajo.
    const personExtras = (data, user) => ({
        progress: data.courses.map((course) => ({ course_id: course.id, ...progressOf(data, user.id, course.id) })).filter((row) => row.done || data.enrollments.some((item) => item.user_id === user.id && item.course_id === row.course_id)),
        mails: data.mails.filter((mail) => mail.to_email.toLowerCase() === user.email.toLowerCase()).slice(0, 20),
        leads: leadRows(data).filter((lead) => lead.user_id === user.id || lead.email.toLowerCase() === user.email.toLowerCase()).slice(0, 20),
        ...(user.role === 'student' ? {} : { work: { ...workOf(data, user.id), recent: data.audit.filter((entry) => entry.user_id === user.id).slice(0, 10).map((entry) => ({ ...entry, ...targetNames(data, entry) })) } })
    });
    return { csv, personExtras, targetNames };
}
