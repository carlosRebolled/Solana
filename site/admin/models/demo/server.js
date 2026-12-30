// «Servidor» de demostración del panel: responde en el navegador las mismas rutas que la API real
// (server/src/routes.js) con los datos de store.js. Solo se usa en la versión de demostración (GitHub
// Pages). Repite los permisos por rol y las reglas principales para que la demostración se comporte
// como el panel real, pero no reemplaza al servidor: en desarrollo y producción nunca se carga.
//
// Los errores se escriben en español, como en el servidor: models/api.js los traduce con site/js/server-messages.js.
import { ApiError } from '../api.js';
import { saleOf, schoolToday } from '../../../js/course-sale.js';
import { courses as siteCourses, demoAccount } from '../../../js/data.js';
import { staticPosts } from '../../../js/posts.js';
import { editorialInput, publishBlock } from '../../../js/editorial-rules.js';
import { POST_AHEAD, ScheduleProblem, publishedAt, scheduleMoment } from '../../../js/schedule-rules.js';
import { copyId, copyTitles } from '../../../js/copy-rules.js';
import { mediaUses, usesOf } from '../../../js/media-uses.js';
import { slugify } from '../../../js/slug.js';
import { skillLines } from '../../../js/course-quality.js';
import { noteInEnglish } from '../../../js/server-messages.js';
import { changedMeanwhile, STALE_TEXT } from '../../../js/changed-meanwhile.js';
import { load, save, newId, isUnfinished, sessionUser, startSession, endSession, demoIp, DEMO_ACCOUNTS } from './store.js';
import { tr, lang, inLang, locale } from '../../core/language.js';
import { needsTranslation } from '../../core/course-missing.js';
import { callRoutes } from './calls.js';
import { organizationRoutes } from './organizations.js';
import { chatPerson, chatRoutes } from './chat.js';
import { courseworkRoutes } from './coursework.js';
import { feedbackCounts, feedbackRoutes } from './feedback.js';
import { blogLibraryRoutes } from './blog-library.js';
import { prospectRoutes } from './prospects.js';
import { surveyRoutes } from './surveys.js';
import { readDemoWork } from '../../../js/demo-coursework.js';
import { newsletterRoutes } from './newsletter.js';
import { noticeRoutes } from './notices.js';
import { listRoutes } from './lists.js';
import { copyDemoQuestions, learningOf, learningRoutes } from './learning.js';
import { teamRoutes } from './team.js';
import { passwordRoutes } from './passwords.js';
import { homeDetail, homeRoutes } from './home.js';
import { withoutFaqTexts } from '../../../js/home-content.js';

// ---------- Utilidades ----------

// Mismos códigos que server/src/lib/http.js.
const CODES = { 400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict' };
const reject = (status, code, message, details) => { throw new ApiError(status, { error: { code, message, ...(details ? { details } : {}) } }); };
const fail = (status, message, field) => reject(status, CODES[status], message, field ? { field } : null);
const notFound = (message) => fail(404, message);
const conflict = (message, field) => fail(409, message, field);
// La acción afecta a otras personas: models/api.js pregunta con este mensaje y, si aceptan, repite la petición.
const needsConfirmation = (message, details) => reject(409, 'needs_confirmation', message, details);
// `updated_at` es la fecha que tenía el formulario: si alguien guardó después, no se borra su cambio.
const stale = () => reject(409, 'stale', STALE_TEXT);
function checkVersion(row, body) {
    if (body.updated_at && body.updated_at !== row.updated_at) stale();
}
// Lo mismo para lo que no lleva esa fecha: `before` es lo que mostraba el formulario (ver changedMeanwhile).
function checkUnchanged(before, current, next) {
    if (changedMeanwhile(before, current, next, Object.keys(next))) stale();
}
const now = () => new Date().toISOString();
const PAGE_SIZE = 50;

// Mismos permisos que server/src/policies/StaffPolicy.js.
const ABILITIES = {
    catalog: (user) => ['admin', 'editor'].includes(user?.role),
    pricing: (user) => user?.role === 'admin',
    blog: (user) => ['admin', 'editor'].includes(user?.role),
    feedback: (user) => ['admin', 'editor'].includes(user?.role),
    chat: (user) => ['admin', 'editor'].includes(user?.role),
    calls: (user) => ['admin', 'editor'].includes(user?.role),
    sales: (user) => user?.role === 'admin',
    leads: (user) => user?.role === 'admin',
    users: (user) => user?.role === 'admin',
    mail: (user) => user?.role === 'admin',
    notify: (user) => ['admin', 'editor'].includes(user?.role),
    coursework: (user) => ['admin', 'editor'].includes(user?.role),
    team: (user) => ['admin', 'editor'].includes(user?.role),
    settings: (user) => user?.role === 'admin',
    audit: (user) => user?.role === 'admin'
};

function authorize(ability) {
    const user = sessionUser();
    if (!user) fail(401, 'Inicia sesión para continuar.');
    if (!ABILITIES[ability](user)) fail(403, 'No tienes permiso para esta acción.');
    return user;
}

function audit(user, action, target = null, detail = null) {
    load().audit.unshift({ id: newId('a'), at: now(), user_id: user.id, full_name: user.full_name, action, target, detail: detail ? JSON.stringify(detail) : null, ip: demoIp() });
}

// Guarda y deja registro en un solo paso.
const commit = (user, action, target, detail) => { audit(user, action, target, detail); save(); };

const text = (value, field, { min = 0, max = 500, required = false } = {}) => {
    const result = String(value ?? '').trim();
    if (required && !result) fail(400, `Falta el campo «${field}».`, field);
    if (result.length < min) fail(400, `«${field}» debe tener al menos ${min} caracteres.`, field);
    if (result.length > max) fail(400, `«${field}» admite como máximo ${max} caracteres.`, field);
    return result;
};
// Un texto en los dos idiomas (title_es y title_en). Basta con escribir uno: el que falte copia al otro.
const bilingual = (body, name, { required = false, min = 0, max }) => {
    const [en, es] = ['en', 'es'].map((language) => {
        const field = `${name}_${language}`;
        const value = text(body[field], field, { max });
        return value && text(value, field, { min });
    });
    if (required && !en && !es) text('', `${name}_en`, { required });
    return { [`${name}_es`]: es || en, [`${name}_en`]: en || es };
};
const slug = (value, field = 'id') => {
    const result = text(value, field, { required: true, min: 2, max: 60 }).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result)) fail(400, 'El identificador solo admite letras minúsculas, números y guiones.', field);
    return result;
};
// Identificador de un curso, una escuela, una ruta o un artículo nuevo. Si el formulario no trae uno, sale del título en inglés.
const identifier = (body) => slug(body.id || (typeof body.title_en === 'string' ? slugify(body.title_en).slice(0, 60).replace(/-$/, '') : body.id));
const empty = (value) => value === null || value === undefined || value === '';
// Un número, o un texto con un número como lo manda un formulario. Vacío no vale.
const numeric = (value) => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN);
const integer = (value, field, { min = 0, max = 10000, nullable = false } = {}) => {
    if (nullable && empty(value)) return null;
    const number = numeric(value);
    if (!Number.isInteger(number)) fail(400, `«${field}» debe ser un número entero.`, field);
    if (number < min || number > max) fail(400, `«${field}» debe estar entre ${min} y ${max}.`, field);
    return number;
};
const position = (value) => integer(value || 0, 'position');
const price = (value, field = 'price') => {
    if (empty(value)) return null;
    const number = numeric(value);
    if (!Number.isFinite(number) || number < 0 || number > 100000) fail(400, 'El precio no es válido.', field);
    return Math.round(number * 100) / 100;
};
const email = (value, field = 'email') => {
    const result = text(value, field, { required: true, max: 254 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result)) fail(400, 'El correo no tiene un formato válido.', field);
    return result;
};
const oneOf = (value, allowed, field, fallback) => {
    if (empty(value) && fallback !== undefined) return fallback;
    if (!allowed.includes(value)) fail(400, `«${field}» debe ser uno de: ${allowed.join(', ')}.`, field);
    return value;
};
// Encendido o apagado (1 o 0); sin valor queda encendido.
const onOff = (value, field) => {
    if (value !== undefined && typeof value !== 'boolean') fail(400, `«${field}» debe ser verdadero o falso.`, field);
    return value === false ? 0 : 1;
};
// Fecha con hora, guardada en UTC. El día debe existir (el 31 de febrero no se corre a marzo).
const isoDate = (value, field) => {
    if (empty(value)) return null;
    const chosen = String(value).slice(0, 10);
    const [date, midnight] = [new Date(value), new Date(`${chosen}T00:00:00Z`)];
    if (Number.isNaN(date.getTime()) || Number.isNaN(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== chosen) fail(400, `«${field}» no es una fecha válida.`, field);
    return date.toISOString();
};
const page = (params) => Math.max(1, Number(params.get('page')) || 1);
const paginate = (rows, number) => ({ rows: rows.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE), total: rows.length, page: number, pageSize: PAGE_SIZE });
const byDate = (field) => (a, b) => String(b[field]).localeCompare(String(a[field]));
const matches = (q, ...values) => !q || values.some((value) => String(value ?? '').toLowerCase().includes(q.toLowerCase()));

// ---------- Lecturas compartidas ----------

const courseRow = (data, course) => {
    const lessons = data.lessons.filter((lesson) => lesson.course_id === course.id);
    const open = lessons.filter((lesson) => lesson.status !== 'draft'); // las que ve quien estudia
    return { ...course, lesson_count: open.length, video_count: open.filter((lesson) => lesson.video_key).length, enrollment_count: studentsOf(data, course.id),
        lessons_no_english: lessons.filter((lesson) => needsTranslation(lesson, 'summary')).length };
};
const byTitle = (a, b) => inLang(a).localeCompare(inLang(b), locale());
const sortCourses = (a, b) => a.position - b.position || byTitle(a, b);
// Nombre de un curso como lo manda el servidor: en español y, al lado, en inglés. Con `name`, course_title y course_title_en.
const titles = (data, id, name = 'title') => { const course = data.courses.find((item) => item.id === id); return { [name]: course?.title_es ?? id, [`${name}_en`]: course?.title_en ?? id }; };
const lessonsOf = (data, courseId) => data.lessons.filter((lesson) => lesson.course_id === courseId).sort((a, b) => a.position - b.position);
// Las que ve quien estudia. Un borrador va siempre después de ellas y no cuenta para vender el curso ni para el avance.
const openLessonsOf = (data, courseId) => lessonsOf(data, courseId).filter((lesson) => lesson.status !== 'draft');
const settleDrafts = (data, courseId) => { const own = lessonsOf(data, courseId); renumber(data, courseId, [...own.filter((lesson) => lesson.status !== 'draft'), ...own.filter((lesson) => lesson.status === 'draft')].map((lesson) => lesson.id)); };
const renumber = (data, courseId, ids) => ids.forEach((id, index) => { data.lessons.find((lesson) => lesson.id === id).position = index + 1; });
// La cuenta con la que se entra al campus de demostración no tiene ficha entre las personas de ejemplo, pero se le puede escribir.
const CAMPUS = { id: demoAccount.id, email: demoAccount.email, get full_name() { return tr('Estudiante de demostración', 'Student Demo'); }, marketing_opt_in: 1 };
const userName = (data, id) => data.users.find((user) => user.id === id) ?? (id === CAMPUS.id ? CAMPUS : undefined);
// A quién se le responde en el campus un mensaje del formulario, con las reglas de feedbackPerson en el servidor.
function feedbackPerson(data, item) {
    const person = userName(data, item.user_id);
    if (!person) conflict('Este mensaje se envió sin iniciar sesión: no se puede responder en el campus.');
    if (person.status !== 'active') conflict('Esta cuenta está desactivada: la persona no vería tu respuesta.');
    if ((item.email ?? '').toLowerCase() !== person.email.toLowerCase()) conflict('Quien escribió dejó otro correo, así que puede ser otra persona. Responde a ese correo.');
    return person;
}
const people = (total) => (total === 1 ? '1 persona' : `${total} personas`);
const studentsOf = (data, courseId) => data.enrollments.filter((row) => row.course_id === courseId).length;
const onSale = (course) => ['available', 'presale'].includes(saleOf(course).state);
// Cuántas clases de un curso completó una persona.
const doneBy = (data, userId, courseId) => openLessonsOf(data, courseId).filter((lesson) => data.progress.some((row) => row.user_id === userId && row.lesson_id === lesson.id)).length;

// Igual que User.toAdmin del servidor.
const userRow = (data, user) => ({
    id: user.id, email: user.email, name: user.full_name, firstName: user.first_name ?? user.full_name, lastName: user.last_name ?? '', role: user.role, status: user.status,
    country: user.country ?? null, language: lang(), phone: user.phone ?? null, profession: user.profession ?? null, education: user.education_level ?? null,
    marketing: Boolean(user.marketing_opt_in), marketingUpdatedAt: user.marketing_updated_at ?? null, termsVersion: user.terms_version ?? null,
    termsAcceptedAt: user.terms_accepted_at ?? null, adultConfirmedAt: user.adult_confirmed_at ?? null,
    // Las cuentas de ejemplo tienen contraseña y el correo confirmado.
    hasPassword: user.has_password !== false, emailVerified: user.email_verified !== false,
    createdAt: user.created_at, lastLoginAt: user.last_login_at,
    courses: data.enrollments.filter((row) => row.user_id === user.id).length,
    spent: data.orders.filter((order) => order.user_id === user.id && order.status === 'paid').reduce((sum, order) => sum + order.total - (order.refunded ?? 0), 0)
});

// El título en español es el que tenía el curso al comprarlo.
const orderItems = (data, order) => order.items.map((item) => ({ ...item, title_en: data.courses.find((course) => course.id === item.course_id)?.title_en ?? item.title }));
const orderRow = (data, order) => {
    const buyer = userName(data, order.user_id);
    const items = orderItems(data, order);
    return { ...order, full_name: buyer?.full_name ?? '—', email: buyer?.email ?? '—', items: items.map((item) => item.title).join(' · '), items_en: items.map((item) => item.title_en).join(' · '), note_en: order.note ? noteInEnglish(order.note) : null };
};

// ---------- Rutas ----------

const routes = [];
const route = (method, pattern, handler) => {
    const keys = [];
    const regex = new RegExp(`^${pattern.replace(/:([a-zA-Z]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
    routes.push({ method, regex, keys, handler });
};

// Sesión
route('POST', '/api/auth/login', () => fail(403, 'En la versión de demostración se entra con los botones «Administrador» o «Colaborador».'));
route('POST', '/api/auth/logout', () => { endSession(); return { ok: true }; });
route('GET', '/api/admin/me', () => {
    const user = authorize('catalog');
    return { user: { id: user.id, name: user.full_name, email: user.email, role: user.role, hasPassword: true }, permissions: Object.fromEntries(Object.keys(ABILITIES).map((key) => [key, ABILITIES[key](user)])) };
});

// Servicio de correo de ejemplo: tres correos del sitio más los que se anoten aquí.
const mailStatus = (data) => ({ configured: true, provider: 'google', from: 'info@solarafieldschool.com', sent: 3 + data.mails.length, failed: 0, limit: 2000, remaining: 1997 - data.mails.length });

// Inicio
// Lo último que hizo esta persona o, con el permiso del registro, todo el equipo (como en AdminService).
const recentWork = (data, user) => data.audit.filter((entry) => ABILITIES.audit(user) || (entry.user_id === user.id && !['export', 'media.import'].includes(entry.action))).slice(0, 6)
    .map((entry) => { const { id, at, action, target, detail, full_name: author } = entry; return { id, at, action, target, ...lists.targetNames(data, entry), detail, ...(ABILITIES.audit(user) ? { author } : {}) }; });
route('GET', '/api/admin/stats', (params, body, query) => {
    const user = authorize('catalog');
    const days = [7, 90].find((value) => String(value) === query.get('days')) ?? 30;
    const data = load();
    const published = new Set(data.courses.filter((course) => course.status === 'published').map((course) => course.id));
    const publishedLessons = data.lessons.filter((lesson) => published.has(lesson.course_id));
    const counts = {};
    for (const course of data.courses) counts[course.status] = (counts[course.status] ?? 0) + 1;
    const base = { coursework: coursework.waiting(), courses: counts, lessons: { total: publishedLessons.length, withVideo: publishedLessons.filter((lesson) => lesson.video_key).length }, newFeedback: feedbackCounts(data.feedback, team.aside(user)).new, messages: feedbackCounts(data.feedback, team.aside(user)), completedLessons: data.progress.length, recent: recentWork(data, user) };
    if (!ABILITIES.sales(user)) return base;
    const [since, before] = [1, 2].map((times) => new Date(Date.now() - times * days * 864e5).toISOString());
    // Cuántas filas son de este periodo y cuántas del anterior, por su fecha.
    const split = (rows, field) => ({ recent: rows.filter((row) => row[field] > since).length, previous: rows.filter((row) => row[field] > before && row[field] <= since).length });
    const paid = data.orders.filter((order) => order.status === 'paid');
    const earlier = paid.filter((order) => order.paid_at > before && order.paid_at <= since);
    const daily = {};
    for (const order of paid.filter((item) => item.paid_at > since)) {
        const day = schoolToday(new Date(order.paid_at));
        daily[day] ??= { day, orders: 0, total: 0 };
        daily[day].orders += 1;
        daily[day].total += order.total;
    }
    const top = {};
    for (const row of data.enrollments) top[row.course_id] = (top[row.course_id] ?? 0) + 1;
    const students = data.users.filter((item) => item.role === 'student');
    const leads = leadRows(data);
    return {
        ...base,
        // Cuánto tarda el equipo en responder: cifras de ejemplo.
        response: { chat: { answered: 6, hours: 1.5 }, messages: { answered: 4, hours: 9 } },
        // Cursos que ya se pueden comprar y tienen interesados a los que todavía no se les avisó.
        paymentsOpen: true,
        pendingNotices: data.courses.filter((course) => onSale(course) && saleOf(course).price !== null).sort(byTitle)
            .map((course) => ({ course: course.id, ...titles(data, course.id), total: leads.filter((lead) => lead.course_id === course.id && !lead.notified_at && !lead.enrolled).length }))
            .filter((item) => item.total),
        // En la demostración no se envían correos: el contador muestra un ejemplo fijo.
        mail: mailStatus(data),
        days,
        students: { total: students.length, ...split(students, 'created_at') },
        // En la demostración todos los pedidos son de prueba: no cuentan como ingresos reales.
        revenue: { orders: 0, total: 0, recent: 0, recentOrders: 0, previous: 0, previousOrders: 0 },
        demoRevenue: { orders: paid.length, total: paid.reduce((sum, order) => sum + order.total, 0), previous: earlier.reduce((sum, order) => sum + order.total, 0), previousOrders: earlier.length },
        enrollments: data.enrollments.length,
        access: split(data.enrollments, 'granted_at'),
        daily: Object.values(daily).sort((a, b) => a.day.localeCompare(b.day)),
        topCourses: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, total]) => ({ id, ...titles(data, id), total })),
        recentOrders: data.orders.filter((order) => !isUnfinished(order)).sort(byDate('created_at')).slice(0, 6).map((order) => orderRow(data, order))
    };
});

// Blog (mismas reglas que server/src/controllers/admin/PostController.js)
// Sin título en español se usa el inglés; sin título en inglés se guarda vacío, porque el sitio ya usa el español donde falta.
const POST_TOPICS = ['campo', 'biodiversidad', 'educacion', 'habilidades', 'liderazgo', 'campamentos'];
const scheduled = (work) => { try { return work(); } catch (error) { if (error instanceof ScheduleProblem) fail(400, error.message, error.field); throw error; } };
function postInput(data, body) {
    const state = oneOf(body.status, ['draft', 'published', 'scheduled'], 'status', 'draft');
    const status = state === 'draft' ? 'draft' : 'published';
    const moment = state === 'scheduled' ? scheduled(() => scheduleMoment(body.publish_on, body.publish_time, { ahead: POST_AHEAD })) : null;
    const topic = oneOf(body.topic, POST_TOPICS, 'topic', 'educacion');
    const course_id = body.course_id || null;
    if (course_id && !data.courses.some((course) => course.id === course_id)) fail(400, 'El curso relacionado no existe.', 'course_id');
    const [body_en, body_es] = [text(body.body_en, 'body_en', { max: 20000 }), text(body.body_es, 'body_es', { max: 20000 })];
    if (status === 'published' && Math.max(body_en.length, body_es.length) < 20) fail(400, 'Para publicar, escribe el texto del artículo (al menos 20 caracteres).', 'body_en');
    return { state, moment, input: {
        status, topic, image: slug(body.image || 'field', 'image'), course_id,
        title_es: bilingual(body, 'title', { required: true, min: 3, max: 160 }).title_es, title_en: text(body.title_en, 'title_en', { max: 160 }),
        excerpt_es: text(body.excerpt_es, 'excerpt_es', { max: 400 }), excerpt_en: text(body.excerpt_en, 'excerpt_en', { max: 400 }),
        body_es, body_en,
        seo_title_es: text(body.seo_title_es, 'seo_title_es', { max: 70 }), seo_title_en: text(body.seo_title_en, 'seo_title_en', { max: 70 }),
        seo_description_es: text(body.seo_description_es, 'seo_description_es', { max: 170 }), seo_description_en: text(body.seo_description_en, 'seo_description_en', { max: 170 }),
        image_alt_es: text(body.image_alt_es, 'image_alt_es', { max: 200 }), image_alt_en: text(body.image_alt_en, 'image_alt_en', { max: 200 }),
        sources: text(body.sources, 'sources', { max: 4000 }),
        ...editorialInput(body, (value, field, max) => text(value, field, { max }), (value, keys, field) => (!value ? '' : keys.includes(value) ? value : fail(400, `El campo «${field}» no es válido.`, field)))
    } };
}
// Igual que `approval` en PostController del servidor.
function approval(data, user, id, input, body, post = null) {
    if (input.status === 'draft') return { approved_at: null, approved_by: null };
    if (post?.status === 'published') return {};
    const block = publishBlock(input, { approved: body.approved === true, others: data.posts.filter((item) => item.id !== id) });
    if (block) fail(400, block.message, block.field);
    return { approved_at: now(), approved_by: user.id };
}
// Falta el título o el texto en ese idioma (1 o 0).
const lacks = (post, language) => Number(!post[`title_${language}`]?.trim() || !post[`body_${language}`]?.trim());
const postSummary = (data, post) => ({ id: post.id, status: post.status, topic: post.topic, image: post.image, course_id: post.course_id, title_es: post.title_es, title_en: post.title_en, keyword: post.keyword ?? '', approved_at: post.approved_at ?? null, approved_name: post.approved_by ? userName(data, post.approved_by) : null, author_id: post.author_id, author_name: userName(data, post.author_id)?.full_name ?? null, published_at: post.published_at, updated_at: post.updated_at, missing_en: lacks(post, 'en'), missing_es: lacks(post, 'es'), notes: team.notesOf('post', post.id).length });
route('GET', '/api/admin/posts', () => {
    authorize('blog');
    const data = load();
    return { posts: [...data.posts].sort((a, b) => String(b.published_at ?? b.created_at).localeCompare(String(a.published_at ?? a.created_at))).map((post) => ({ ...postSummary(data, post), on_site: staticPosts.some((item) => item.id === post.id) })) };
});
route('GET', '/api/admin/posts/:id', ({ id }) => { authorize('blog'); return load().posts.find((post) => post.id === id) ?? notFound('Artículo no encontrado.'); });
route('POST', '/api/admin/posts', (params, body) => {
    const user = authorize('blog');
    const data = load();
    const id = identifier(body);
    const { state, moment, input } = postInput(data, body);
    if (data.posts.some((post) => post.id === id)) conflict('Ya existe un artículo con ese identificador.', 'id');
    const published_at = publishedAt(null, state, moment);
    data.posts.push({ id, ...input, ...approval(data, user, id, input, body), author_id: user.id, published_at, created_at: now(), updated_at: now() });
    commit(user, 'post.create', id, { title: input.title_es, status: state, ...(moment ? { publish_at: moment } : {}) });
    return { id, published_at };
});
route('PUT', '/api/admin/posts/:id', ({ id }, body) => {
    const user = authorize('blog');
    const data = load();
    const post = data.posts.find((item) => item.id === id) ?? notFound('Artículo no encontrado.');
    const { state, moment, input } = postInput(data, body);
    checkVersion(post, body);
    Object.assign(post, input, approval(data, user, id, input, body, post), { published_at: scheduled(() => publishedAt(post, state, moment)), updated_at: now() });
    commit(user, 'post.update', id, { title: input.title_es, status: state, ...(moment ? { publish_at: moment } : {}) });
    return { ok: true, updated_at: post.updated_at, published_at: post.published_at };
});
route('POST', '/api/admin/posts/:id/duplicate', ({ id }) => {
    const user = authorize('blog');
    const post = load().posts.find((item) => item.id === id) ?? notFound('Artículo no encontrado.');
    let turn = 1;
    while (load().posts.some((item) => item.id === copyId(id, turn))) turn += 1;
    const copy = copyId(id, turn);
    const names = copyTitles(post);
    load().posts.push({ ...post, ...names, id: copy, status: 'draft', approved_at: null, approved_by: null, author_id: user.id, published_at: null, created_at: now(), updated_at: now() });
    commit(user, 'post.duplicate', copy, { title: names.title_es, from: id });
    return { id: copy };
});
route('DELETE', '/api/admin/posts/:id', ({ id }) => {
    const user = authorize('blog');
    const data = load();
    const post = data.posts.find((item) => item.id === id) ?? notFound('Artículo no encontrado.');
    if (user.role !== 'admin' && post.author_id !== user.id) fail(403, 'Solo puedes borrar los artículos que escribiste.');
    data.posts = data.posts.filter((item) => item.id !== id);
    commit(user, 'post.delete', id, { title: post.title_es });
    return { ok: true };
});

// Cursos y clases
// Día año-mes-día, o null si viene vacío.
const day = (value, field) => {
    if (value === undefined || value === null || value === '') return null;
    const result = String(value).trim();
    const date = new Date(`${result}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== result) fail(400, 'Escribe la fecha como año-mes-día, por ejemplo 2027-01-30.', field);
    return result;
};

// Mismas reglas que el servidor (server/src/requests/catalog.js y CourseService.checkPresale): Early
// Bird se guarda como Próximamente con precio anticipado y fecha de lanzamiento.
function saleInput(body) {
    const chosen = oneOf(body.status, ['draft', 'coming_soon', 'published', 'archived', 'presale'], 'status', 'draft');
    const presale = chosen === 'presale';
    return {
        status: presale ? 'coming_soon' : chosen, presale,
        early_price: presale ? price(body.early_price, 'early_price') : null,
        launch_date: presale || chosen === 'coming_soon' ? day(body.launch_date, 'launch_date') : null
    };
}

function checkPresale(input, before, lessons) {
    const { presale } = input;
    delete input.presale;
    if (!presale) return;
    if (input.price === null) fail(400, 'Pon el precio regular: es el que tendrá el curso después del lanzamiento.', 'price');
    if (input.early_price === null) fail(400, 'Falta el precio Early Bird. Solo el administrador puede ponerlo.', 'early_price');
    if (input.early_price >= input.price) fail(400, 'El precio Early Bird debe ser menor que el precio regular.', 'early_price');
    if (!input.launch_date) fail(400, 'Elige la fecha de lanzamiento: hasta ese día vale el precio Early Bird.', 'launch_date');
    if (input.launch_date !== before?.launch_date && input.launch_date < schoolToday()) fail(400, 'La fecha de lanzamiento ya pasó. Si el curso ya está listo, ponlo como Disponible.', 'launch_date');
    if (!lessons) fail(400, 'Agrega al menos una clase antes de abrir la preventa: el curso se abre solo el día del lanzamiento.', 'status');
}

const checkLessons = (input, lessons) => { if (input.status === 'published' && !lessons) fail(400, 'Agrega al menos una clase antes de publicar el curso.', 'status'); };

// Qué ve en su campus quien ya tiene el curso: 2 = sus clases, 1 = que abre pronto (Early Bird), 0 = nada.
const accessLevel = (course) => (course.status === 'archived' || saleOf(course).state === 'available' ? 2 : Number(saleOf(course).state === 'presale'));

const skills = (value, field) => {
    const lines = skillLines(text(value, field, { max: 2000 }));
    if (lines.length > 12) fail(400, 'Escribe hasta 12 competencias, una por línea.', field);
    return lines.join('\n');
};

function courseInput(data, body) {
    return {
        ...bilingual(body, 'title', { required: true, min: 3, max: 160 }),
        description_es: text(body.description_es, 'description_es', { max: 2000 }), description_en: text(body.description_en, 'description_en', { max: 2000 }),
        audience_es: text(body.audience_es, 'audience_es', { max: 400 }), audience_en: text(body.audience_en, 'audience_en', { max: 400 }),
        skills_es: skills(body.skills_es, 'skills_es'), skills_en: skills(body.skills_en, 'skills_en'),
        topic: oneOf(body.topic, data.schools.map((school) => school.topic), 'topic'), ...saleInput(body),
        level: oneOf(body.level, ['Inicial', 'Intermedio', 'Avanzado'], 'level', null), price: price(body.price),
        image: slug(body.image || 'forest', 'image'), wave: oneOf(body.wave, ['A', 'B', 'C'], 'wave', null), position: position(body.position)
    };
}

route('GET', '/api/admin/courses', () => { authorize('catalog'); const data = load(); return { courses: [...data.courses].sort(sortCourses).map((course) => courseRow(data, course)) }; });
route('GET', '/api/admin/courses/:id', ({ id }) => {
    authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    // Aquí el video no cambia de nombre al mover la clase, y lo creado en este navegador no llega al sitio (`on_site`).
    const lessons = lessonsOf(data, id).map((lesson) => ({ ...lesson, video_language: lesson.video_language === undefined && lesson.video_key?.startsWith('static:') ? 'es' : lesson.video_language ?? null, files: lesson.files ?? [], ...learningOf(lesson.id), ...(lesson.video_key?.startsWith('static:') && { video_url: `./media/${lesson.video_key.slice(7)}` }) }));
    const completions = lessons.map((lesson) => ({ position: lesson.position, total: data.progress.filter((row) => row.lesson_id === lesson.id).length })).filter((row) => row.total);
    return { course: { ...course, on_site: siteCourses.some((item) => item.id === id) }, lessons, enrollments: studentsOf(data, id), completions };
});
// Lo mismo que CatalogService.coursePreview, con las clases de este navegador.
route('GET', '/api/admin/courses/:id/preview', ({ id }) => {
    authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    const lessons = openLessonsOf(data, id);
    const either = (a, b) => a || b || '';
    const status = ['draft', 'archived'].includes(course.status) ? (course.launch_date ? 'coming_soon' : 'published') : course.status;
    const sale = saleOf({ ...course, status });
    return {
        course: {
            id, topic: course.topic, level: course.level, wave: course.wave ?? undefined, image: course.image, preview: course.status,
            state: sale.state, price: sale.state === 'soon' ? null : sale.price ?? null, regularPrice: sale.regular !== sale.price ? sale.regular ?? undefined : undefined, launchDate: sale.launch ?? undefined, sample: sale.state === 'available',
            title: course.title_es, description: either(course.description_es, course.description_en), audience: course.audience_es || course.audience_en ? [either(course.audience_es, course.audience_en), either(course.audience_en, course.audience_es)] : undefined,
            lessons: lessons.map((lesson) => [lesson.title_es, either(lesson.summary_es, lesson.summary_en), either(lesson.guide_es, lesson.guide_en), either(lesson.exercise_es, lesson.exercise_en)]), files: lessons.map(() => []), captions: lessons.map(() => []),
            videoLanguages: lessons.map(() => null), sampleVideos: lessons.map((lesson) => Boolean(lesson.video_key?.startsWith('static:'))), durations: lessons.map((lesson) => lesson.duration_s ?? null),
            previews: lessons.map((lesson) => Boolean(lesson.is_preview && lesson.video_key))
        },
        english: [course.title_en, either(course.description_en, course.description_es), lessons.map((lesson) => [lesson.title_en, either(lesson.summary_en, lesson.summary_es), lesson.guide_en ?? '', lesson.exercise_en ?? ''])]
    };
});
route('POST', '/api/admin/courses', (params, body) => {
    const user = authorize('catalog');
    const data = load();
    const id = identifier(body);
    const input = courseInput(data, body);
    if (!ABILITIES.pricing(user)) Object.assign(input, { price: null, early_price: null });
    if (!ABILITIES.pricing(user) && input.status === 'published') fail(403, 'Este curso todavía no tiene precio. La administración tiene que ponerlo antes de publicarlo.');
    if (data.courses.some((course) => course.id === id)) conflict('Ya existe un curso con ese identificador.', 'id');
    checkPresale(input, null, 0);
    checkLessons(input, 0);
    data.courses.push({ id, ...input, updated_at: now() });
    commit(user, 'course.create', id, { title: input.title_es });
    return { id };
});
// Las mismas partes que copia CourseService en el servidor; las tareas las pasa coursework.js.
const copyLesson = (user, lesson, change) => {
    const copy = { ...structuredClone(lesson), id: newId('l'), video_key: null, duration_s: null, files: [], is_preview: ABILITIES.pricing(user) ? lesson.is_preview : 0, updated_at: now(), ...change };
    load().lessons.push(copy);
    copyDemoQuestions(lesson.id, copy.id);
    return copy;
};
route('POST', '/api/admin/courses/:id/duplicate', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    let turn = 1;
    while (data.courses.some((item) => item.id === copyId(id, turn))) turn += 1;
    const copy = copyId(id, turn);
    const titles = copyTitles(course);
    data.courses.push({ ...structuredClone(course), ...titles, id: copy, status: 'draft', price: ABILITIES.pricing(user) ? course.price : null, early_price: null, launch_date: null, updated_at: now() });
    coursework.copyCourse(user, id, copy, lessonsOf(data, id).map((lesson) => [lesson.id, copyLesson(user, lesson, { course_id: copy }).id]));
    commit(user, 'course.duplicate', copy, { title: titles.title_es, from: id });
    return { id: copy };
});
route('POST', '/api/admin/lessons/:id/duplicate', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    const lesson = data.lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    const copy = copyLesson(user, lesson, { ...copyTitles(lesson), position: lessonsOf(data, lesson.course_id).length + 1 });
    settleDrafts(data, lesson.course_id);
    commit(user, 'lesson.duplicate', lesson.course_id, { title: copy.title_es, from: id });
    return { id: copy.id };
});
route('PUT', '/api/admin/courses/:id', ({ id }, body, query, confirmed) => {
    const user = authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    const input = courseInput(data, body);
    if (!ABILITIES.pricing(user)) Object.assign(input, { price: course.price, early_price: input.presale ? course.early_price ?? null : null });
    if (!ABILITIES.pricing(user) && input.status === 'published' && input.price === null && course.status !== 'published') fail(403, 'Este curso todavía no tiene precio. La administración tiene que ponerlo antes de publicarlo.');
    const lessons = openLessonsOf(data, id).length;
    checkPresale(input, course, lessons);
    checkLessons(input, lessons);
    const unpriced = (item) => item.status === 'published' && (item.price ?? null) === null;
    if (!confirmed && unpriced(input) && !unpriced(course)) needsConfirmation('Este curso no tiene precio. En el sitio saldrá «Por confirmar» y nadie podrá comprarlo hasta que la administración lo ponga. ¿Publicarlo de todas formas?');
    const students = !confirmed && accessLevel(input) < accessLevel(course) ? studentsOf(data, id) : 0;
    if (students) needsConfirmation(`${people(students)} ${students === 1 ? 'tiene' : 'tienen'} este curso y no ${students === 1 ? 'podría' : 'podrían'} ver sus clases hasta que vuelva a abrir. Si solo quieres dejar de venderlo, archívalo. ¿Cambiarlo de todas formas?`, { students });
    checkVersion(course, body);
    Object.assign(course, input, { updated_at: now() });
    commit(user, 'course.update', id, { title: input.title_es });
    return { ok: true, updated_at: course.updated_at };
});
route('DELETE', '/api/admin/courses/:id', ({ id }, body, query, confirmed) => {
    const user = authorize('catalog');
    const data = load();
    if (data.enrollments.some((row) => row.course_id === id) || data.orders.some((order) => !isUnfinished(order) && order.items.some((item) => item.course_id === id))) conflict('Este curso tiene ventas o estudiantes. Archívalo en lugar de borrarlo.');
    if (coursework.delivered(id)) conflict('Este curso tiene tareas entregadas. Archívalo en lugar de borrarlo.');
    if (!data.courses.some((course) => course.id === id)) notFound('Curso no encontrado.');
    const planned = notices.waitingFor(id);
    if (planned) conflict(planned === 1 ? 'Este curso tiene 1 aviso programado. Cancélalo en Notificaciones antes de borrarlo.' : `Este curso tiene ${planned} avisos programados. Cancélalos en Notificaciones antes de borrarlo.`);
    const leads = data.leads.filter((lead) => lead.course_id === id).length;
    const waiting = `${people(leads)} ${leads === 1 ? 'espera' : 'esperan'} el aviso de este curso`;
    if (leads && !ABILITIES.leads(user)) fail(403, `${waiting}. Solo la administración puede borrarlo; tú puedes archivarlo.`);
    if (leads && !confirmed) needsConfirmation(`${waiting}. Si lo borras, también se borran sus datos de contacto y no se pueden recuperar. ¿Borrarlo de todas formas?`, { leads });
    data.leads = data.leads.filter((lead) => lead.course_id !== id);
    data.orders = data.orders.filter((order) => !order.items.some((item) => item.course_id === id)); // solo quedaban pagos sin terminar
    data.courses = data.courses.filter((course) => course.id !== id);
    data.lessons = data.lessons.filter((lesson) => lesson.course_id !== id);
    coursework.forgetCourse(id);
    commit(user, 'course.delete', id);
    return { ok: true };
});

// Guía para practicar: un paso por línea, sin líneas vacías (como el servidor).
const guideText = (value, field) => text(String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n'), field, { max: 3000 });
const lessonInput = (body) => ({
    ...bilingual(body, 'title', { required: true, min: 2, max: 160 }), summary_es: text(body.summary_es, 'summary_es', { max: 1000 }), summary_en: text(body.summary_en, 'summary_en', { max: 1000 }),
    guide_es: guideText(body.guide_es, 'guide_es'), guide_en: guideText(body.guide_en, 'guide_en'),
    ...(body.exercise_es !== undefined && { exercise_es: text(body.exercise_es, 'exercise_es', { max: 2000 }) }), ...(body.exercise_en !== undefined && { exercise_en: text(body.exercise_en, 'exercise_en', { max: 2000 }) }),
    ...(body.status !== undefined && { status: oneOf(body.status, ['published', 'draft'], 'status') }), is_preview: body.is_preview ? 1 : 0,
    ...(body.video_language !== undefined && { video_language: body.video_language ? oneOf(body.video_language, ['es', 'en'], 'video_language') : null })
});
route('POST', '/api/admin/courses/:id/lessons', ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    if (!data.courses.some((course) => course.id === id)) notFound('Curso no encontrado.');
    const lesson = { id: newId('l'), course_id: id, position: lessonsOf(data, id).length + 1, video_key: null, duration_s: null, files: [], ...lessonInput(body), updated_at: now() };
    if (!ABILITIES.pricing(user)) lesson.is_preview = 0;
    data.lessons.push(lesson);
    settleDrafts(data, id);
    commit(user, 'lesson.create', id, { title: lesson.title_es });
    return { id: lesson.id, position: lesson.position };
});
route('PUT', '/api/admin/courses/:id/lessons/order', ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    if (!data.courses.some((course) => course.id === id)) notFound('Curso no encontrado.');
    const current = lessonsOf(data, id).map((lesson) => lesson.id);
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some((item) => !current.includes(item))) fail(400, 'La lista de clases no coincide con las del curso: alguien la cambió mientras tanto. Ya ves la actual; vuelve a mover la clase.');
    renumber(data, id, ids);
    settleDrafts(data, id);
    commit(user, 'lesson.reorder', id);
    return { ok: true };
});
route('PUT', '/api/admin/lessons/:id', ({ id }, body, query, confirmed) => {
    const user = authorize('catalog');
    const data = load();
    const lesson = data.lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    const input = lessonInput(body);
    if (!ABILITIES.pricing(user)) input.is_preview = lesson.is_preview;
    checkVersion(lesson, body);
    if (input.status === 'draft' && lesson.status !== 'draft') {
        if (onSale(data.courses.find((course) => course.id === lesson.course_id)) && openLessonsOf(data, lesson.course_id).length < 2) conflict('Un curso a la venta necesita al menos una clase publicada.');
        const students = confirmed ? 0 : data.progress.filter((row) => row.lesson_id === id).length;
        if (students) needsConfirmation(`${people(students)} ya ${students === 1 ? 'completó' : 'completaron'} esta clase. En borrador deja de verse y de contar en su avance hasta que la publiques otra vez. ¿Pasarla a borrador?`, { students });
    }
    Object.assign(lesson, input, { updated_at: now() });
    settleDrafts(data, lesson.course_id);
    commit(user, 'lesson.update', id, { title: lesson.title_es });
    return { ok: true, updated_at: lesson.updated_at };
});
// El avance se guarda por clase, así que al reordenar o borrar cada persona conserva el de las demás.
route('DELETE', '/api/admin/lessons/:id', ({ id }, body, query, confirmed) => {
    const user = authorize('catalog');
    const data = load();
    const lesson = data.lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    const rest = lessonsOf(data, lesson.course_id).filter((item) => item.id !== id).map((item) => item.id);
    if ((lesson.status === 'draft' ? 1 : openLessonsOf(data, lesson.course_id).length) < 2 && lesson.status !== 'draft' && onSale(data.courses.find((course) => course.id === lesson.course_id))) conflict('Un curso a la venta necesita al menos una clase.');
    const students = confirmed ? 0 : data.progress.filter((row) => row.lesson_id === id).length;
    if (students) needsConfirmation(`${people(students)} ya ${students === 1 ? 'completó' : 'completaron'} esta clase. Si la borras, se quita de su avance junto con las marcas que hicieron en el video. ¿Borrarla de todas formas?`, { students });
    data.progress = data.progress.filter((row) => row.lesson_id !== id);
    data.lessons = data.lessons.filter((item) => item.id !== id);
    renumber(data, lesson.course_id, rest);
    commit(user, 'lesson.delete', lesson.course_id, { title: lesson.title_es });
    return { ok: true };
});
route('DELETE', '/api/admin/lessons/:id/video', ({ id }) => {
    const user = authorize('catalog');
    const lesson = load().lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    lesson.video_key = null;
    commit(user, 'media.video.remove', lesson.course_id);
    return { ok: true };
});

// Archivos: en la demostración no se sube ni se borra nada (no hay dónde guardarlo).
const NO_UPLOADS = 'En la versión de demostración no se suben archivos. Con el servidor local o en producción, sí.';
const NO_DELETES = 'En la versión de demostración no se borran archivos. Con el servidor local o en producción, sí.';
// Carpetas de Imágenes y Logos, como en el servidor (tabla media_folders): existen aunque estén vacías.
// La primera vez se arman con las carpetas que ya usan los archivos de ejemplo.
function mediaFolders(data) {
    data.mediaFolders ??= [...new Map(data.media.filter((item) => item.section !== 'video' && item.folder).map((item) => [`${item.section}/${item.folder}`, { section: item.section, name: item.folder }])).values()];
    return data.mediaFolders;
}
function folderList(data) {
    const counts = new Map(mediaFolders(data).map((folder) => [`${folder.section}/${folder.name}`, { ...folder, count: 0 }]));
    for (const item of data.media) {
        if (item.section === 'video' || !item.folder) continue;
        const id = `${item.section}/${item.folder}`;
        counts.set(id, { section: item.section, name: item.folder, count: (counts.get(id)?.count ?? 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => a.section.localeCompare(b.section) || a.name.localeCompare(b.name, locale()));
}
const folderName = (value, field = 'folder') => {
    const name = text(value, field, { max: 40 }).replace(/\s+/g, ' ');
    if (name && !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) fail(400, 'La carpeta solo admite letras, números, espacios y guiones, y debe empezar con letra o número.', field);
    return name;
};
const folderSection = (value) => oneOf(value, ['image', 'logo'], 'section');

// De qué curso y de qué clase es un video, con sus nombres de hoy.
function videoNames(data, item) {
    const lesson = data.lessons.find((entry) => entry.video_key === item.key);
    const course = titles(data, lesson.course_id, 'course_title');
    return { ...course, folder: course.course_title, lesson_title: lesson.title_es, lesson_title_en: lesson.title_en };
}
// En la demostración los archivos del sitio ya vienen en la lista de ejemplo. Los videos, solo los que tiene una clase.
route('GET', '/api/admin/media', () => {
    authorize('catalog');
    const data = load();
    const uses = mediaUses(data);
    const shown = data.media.filter((item) => item.section !== 'video' || data.lessons.some((lesson) => lesson.video_key === item.key));
    return { media: shown.map((item) => (item.section === 'video' ? { ...item, ...videoNames(data, item) } : { ...item, uses: usesOf(item.key, uses, (name) => data.media.some((other) => other.key === `images/${name}.jpg`)) })), hidden: 0, folders: folderList(data) };
});
route('DELETE', '/api/admin/media', () => { authorize('catalog'); return fail(400, NO_DELETES); });
// Como aquí no se reemplaza nada, «Volver a la original» siempre encuentra la original.
route('POST', '/api/admin/media/restore', (params, body) => {
    const user = authorize('catalog');
    const item = load().media.find((entry) => entry.key === body.key && entry.section !== 'video');
    if (!item?.site) fail(400, 'Este archivo no viene con el sitio, así que no tiene una versión original.', 'key');
    item.replaced = false;
    commit(user, 'media.restore', item.key);
    return { key: item.key, url: item.url };
});
route('POST', '/api/admin/uploads/image', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('POST', '/api/admin/uploads/video', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('POST', '/api/admin/uploads/video/abort', () => { authorize('catalog'); return { ok: true }; });
route('POST', '/api/admin/uploads/logo', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
// Las carpetas sí funcionan en la demostración (se guardan en este navegador): mover uno o varios
// archivos, crear una carpeta vacía y borrarla (sus archivos quedan en «Sin carpeta»).
route('PUT', '/api/admin/media/folder', (params, body) => {
    const user = authorize('catalog');
    const folder = folderName(body.folder);
    const keys = [...new Set(Array.isArray(body.keys) ? body.keys : [body.key])];
    if (!keys.length || keys.length > 200) fail(400, 'Elige entre 1 y 200 archivos para mover.', 'keys');
    const data = load();
    const items = keys.map((key) => data.media.find((entry) => entry.key === key && entry.section !== 'video'));
    if (items.some((item) => !item)) notFound(keys.length === 1 ? 'Archivo no encontrado.' : 'Alguno de los archivos ya no existe. Recarga la página.');
    const folders = mediaFolders(data);
    for (const item of items) {
        item.folder = folder;
        if (folder && !folders.some((entry) => entry.section === item.section && entry.name === folder)) folders.push({ section: item.section, name: folder });
    }
    commit(user, 'media.folder', keys.length === 1 ? keys[0] : `${keys.length} archivos`, { folder, keys });
    return { ok: true, moved: keys.length };
});
route('POST', '/api/admin/media/folders', (params, body) => {
    const user = authorize('catalog');
    const name = folderName(body.name, 'name');
    if (!name) fail(400, 'Escribe el nombre de la carpeta.', 'name');
    const section = folderSection(body.section);
    const data = load();
    const taken = folderList(data).find((folder) => folder.section === section && folder.name.toLowerCase() === name.toLowerCase());
    if (taken) conflict(`Ya hay una carpeta «${taken.name}».`);
    mediaFolders(data).push({ section, name });
    commit(user, 'media.folder.create', name, { section });
    return { folder: { section, name, count: 0 } };
});
route('DELETE', '/api/admin/media/folders', (params, body, query) => {
    const user = authorize('catalog');
    const name = folderName(query.get('name'), 'name');
    if (!name) fail(400, 'Falta el nombre de la carpeta.', 'name');
    const section = folderSection(query.get('section'));
    const data = load();
    const folder = folderList(data).find((item) => item.section === section && item.name === name) ?? notFound('Carpeta no encontrada.');
    for (const item of data.media) if (item.section === section && item.folder === name) item.folder = '';
    data.mediaFolders = mediaFolders(data).filter((item) => !(item.section === section && item.name === name));
    commit(user, 'media.folder.delete', name, { section, moved: folder.count });
    return { ok: true, moved: folder.count };
});
route('POST', '/api/admin/lessons/:id/files', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('DELETE', '/api/admin/lessons/:id/files/:fileId', () => { authorize('catalog'); return fail(400, NO_DELETES); });

// Escuelas y rutas
route('GET', '/api/admin/schools', () => {
    authorize('catalog');
    const data = load();
    return { schools: [...data.schools].sort(sortCourses).map((school) => ({ ...school, course_count: data.courses.filter((course) => course.topic === school.topic).length })), paths: [...data.paths].sort(sortCourses), finals: finals() };
});
// Ícono de la escuela: una de las formas de siempre o un logo de «Logos» (logo:<archivo>).
const schoolIcon = (data, value) => {
    const icon = String(value ?? '');
    if (!icon.startsWith('logo:')) return oneOf(icon, ['compass', 'leaf', 'mountain', 'sun', 'people', 'tent'], 'shape', 'compass');
    if (!data.media.some((item) => item.key === `logos/${icon.slice(5)}`)) fail(400, 'Ese logo no existe. Súbelo en «Logos» o elige otro.', 'shape');
    return icon;
};
const schoolInput = (data, body) => {
    return { topic: slug(body.topic, 'topic'), ...bilingual(body, 'title', { required: true, min: 3, max: 160 }), description_es: text(body.description_es, 'description_es', { max: 1000 }), description_en: text(body.description_en, 'description_en', { max: 1000 }), image: slug(body.image || 'forest', 'image'), color: oneOf(body.color, ['lime', 'leaf', 'sky', 'sun', 'clay', 'moss'], 'color', 'lime'), shape: schoolIcon(data, body.shape), position: position(body.position) };
};
const saveSchool = ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    const input = schoolInput(data, body);
    if (id) {
        const school = data.schools.find((item) => item.id === id) ?? notFound('Escuela no encontrada.');
        checkUnchanged(body.before, school, input);
        if (data.schools.some((item) => item.topic === input.topic && item.id !== id)) conflict('Otra escuela ya usa ese tema.', 'topic');
        for (const course of data.courses) if (course.topic === school.topic) course.topic = input.topic;
        Object.assign(school, input);
        commit(user, 'school.update', id, { title: input.title_es });
        return { ok: true };
    }
    const newSchool = identifier(body);
    if (data.schools.some((item) => item.id === newSchool || item.topic === input.topic)) conflict('Ya existe una escuela con ese identificador o tema.', data.schools.some((item) => item.id === newSchool) ? 'id' : 'topic');
    data.schools.push({ id: newSchool, ...input });
    commit(user, 'school.create', newSchool, { title: input.title_es });
    return { id: newSchool };
};
route('POST', '/api/admin/schools', saveSchool);
route('PUT', '/api/admin/schools/:id', saveSchool);
route('DELETE', '/api/admin/schools/:id', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    const school = data.schools.find((item) => item.id === id) ?? notFound('Escuela no encontrada.');
    if (data.courses.some((course) => course.topic === school.topic)) conflict('La escuela tiene cursos. Muévelos a otra escuela antes de borrarla.');
    data.schools = data.schools.filter((item) => item.id !== id);
    for (const path of data.paths) if (path.school_id === id) path.school_id = null;
    commit(user, 'school.delete', id);
    return { ok: true };
});
const finals = () => readDemoWork().assignments.filter((row) => row.kind !== 'questionnaire' && row.status === 'published').map(({ id, course_id, kind, title_es, title_en }) => ({ id, course_id, kind, title_es, title_en }));
const savePath = ({ id: existing }, body) => {
    const user = authorize('catalog');
    const data = load();
    const id = existing ?? identifier(body);
    const title = bilingual(body, 'title', { required: true, min: 3, max: 160 });
    const list = (value) => (Array.isArray(value) ? [...new Set(value.map(String))] : []);
    const course_ids = list(body.course_ids);
    const requires = list(body.requires);
    if (course_ids.some((item) => !data.courses.some((course) => course.id === item))) fail(400, 'La ruta incluye un curso que no existe.', 'course_ids');
    if (requires.some((item) => item === id || !data.paths.some((path) => path.id === item))) fail(400, 'La ruta requiere otra ruta que no existe.', 'requires');
    if (body.school_id && !data.schools.some((school) => school.id === body.school_id)) fail(400, 'La escuela no existe.', 'school_id');
    const final_assignment_id = body.final_assignment_id || null;
    if (final_assignment_id && !finals().some((item) => item.id === final_assignment_id && course_ids.includes(item.course_id))) fail(400, 'La evaluación final debe ser una tarea con nota de uno de los cursos de la ruta.', 'final_assignment_id');
    const input = { school_id: body.school_id || null, final_assignment_id, ...title, description_es: text(body.description_es, 'description_es', { max: 1000 }), description_en: text(body.description_en, 'description_en', { max: 1000 }), requires, course_ids, position: position(body.position) };
    if (existing) {
        const path = data.paths.find((item) => item.id === id) ?? notFound('Ruta no encontrada.');
        checkUnchanged(body.before, path, input);
        Object.assign(path, input);
        commit(user, 'path.update', id, { title: title.title_es });
        return { ok: true };
    }
    if (data.paths.some((item) => item.id === id)) conflict('Ya existe una ruta con ese identificador.', 'id');
    data.paths.push({ id, ...input });
    commit(user, 'path.create', id, { title: title.title_es });
    return { id };
};
route('POST', '/api/admin/paths', savePath);
route('PUT', '/api/admin/paths/:id', savePath);
route('DELETE', '/api/admin/paths/:id', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    if (data.settings.salesPage?.path === id) conflict('Esta ruta se muestra en la portada. Elige otra en Ajustes antes de borrarla.');
    if (!data.paths.some((item) => item.id === id)) notFound('Ruta no encontrada.');
    data.paths = data.paths.filter((item) => item.id !== id);
    for (const path of data.paths) path.requires = path.requires.filter((item) => item !== id);
    commit(user, 'path.delete', id);
    return { ok: true };
});

// Interesados («Avísame»)
const leadRows = (data) => [...data.leads].sort(byDate('created_at')).map((lead) => ({
    ...lead,
    ...titles(data, lead.course_id, 'course_title'),
    enrolled: data.enrollments.some((row) => row.course_id === lead.course_id && (row.user_id === lead.user_id || data.users.find((user) => user.id === row.user_id)?.email === lead.email))
}));
route('PUT', '/api/admin/leads/:id', ({ id }, body) => {
    const user = authorize('leads');
    if (typeof body.notified !== 'boolean') fail(400, 'Indica si ya se avisó a esta persona.', 'notified');
    const lead = load().leads.find((item) => String(item.id) === id) ?? notFound('Interesado no encontrado.');
    lead.notified_at = body.notified ? now() : null;
    commit(user, 'lead.update', id, { notified: body.notified });
    return { ok: true, notified_at: lead.notified_at };
});
route('DELETE', '/api/admin/leads/:id', ({ id }) => {
    const user = authorize('leads');
    const data = load();
    if (!data.leads.some((lead) => String(lead.id) === id)) notFound('Interesado no encontrado.');
    data.leads = data.leads.filter((lead) => String(lead.id) !== id);
    commit(user, 'lead.delete', id);
    return { ok: true };
});

// Cupones
const couponInput = (body) => {
    oneOf(body.kind, ['percent', 'amount'], 'kind');
    const value = body.kind === 'percent' ? integer(body.value, 'value', { min: 1, max: 100 }) : price(body.value, 'value');
    if (!value) fail(400, 'El descuento debe ser mayor que cero.', 'value');
    // Sin el texto en español se usa el de inglés. Sin el de inglés queda vacío: el pago ya muestra el español.
    const label_en = text(body.label_en, 'label_en', { max: 120 });
    return { kind: body.kind, value, label_es: text(body.label_es, 'label_es', { max: 120 }) || label_en, label_en, active: onOff(body.active, 'active'), max_uses: integer(body.max_uses, 'max_uses', { min: 1, max: 1000000, nullable: true }), expires_at: isoDate(body.expires_at, 'expires_at') };
};
const saveCoupon = ({ code }, body) => {
    const user = authorize('sales');
    const data = load();
    const input = couponInput(body);
    if (code) {
        const coupon = data.coupons.find((item) => item.code === code) ?? notFound('Cupón no encontrado.');
        checkUnchanged(body.before, coupon, input);
        Object.assign(coupon, input);
        commit(user, 'coupon.update', code, input);
        return { ok: true };
    }
    const newCode = text(body.code, 'code', { required: true, min: 3, max: 40 }).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]+$/.test(newCode)) fail(400, 'El código solo admite letras, números, guiones y guion bajo.', 'code');
    if (data.coupons.some((item) => item.code === newCode)) conflict('Ese código ya existe.', 'code');
    data.coupons.push({ code: newCode, used: 0, created_at: now(), ...input });
    commit(user, 'coupon.create', newCode, input);
    return { code: newCode };
};
route('POST', '/api/admin/coupons', saveCoupon);
route('PUT', '/api/admin/coupons/:code', saveCoupon);
route('DELETE', '/api/admin/coupons/:code', ({ code }) => {
    const user = authorize('sales');
    const data = load();
    const coupon = data.coupons.find((item) => item.code === code) ?? notFound('Cupón no encontrado.');
    if (data.orders.some((order) => order.coupon_code === code && !(order.status === 'cancelled' && isUnfinished(order)))) {
        coupon.active = 0;
        commit(user, 'coupon.disable', code);
        return { ok: true, disabled: true };
    }
    data.coupons = data.coupons.filter((item) => item.code !== code);
    commit(user, 'coupon.delete', code);
    return { ok: true };
});

// Convenios de becas (mismas reglas que server/src/requests/sales.js → agreementRequest).
const agreementRow = (data, agreement) => ({ ...agreement, active: Boolean(agreement.active), used: data.agreement_redemptions.filter((row) => row.agreement_id === agreement.id).length });
// `before`: el convenio que se edita. Un curso que ya tenía se acepta aunque se haya borrado, para no abrirlo a
// todos los cursos por error.
const agreementInput = (data, body, before) => {
    if (body.courses && !Array.isArray(body.courses)) fail(400, 'La lista de cursos no es válida.', 'courses');
    const courses = [...new Set((body.courses ?? []).map(String))];
    if (courses.some((id) => !before?.courses.includes(id) && !data.courses.some((course) => course.id === id))) fail(400, 'Uno de los cursos elegidos ya no existe. Vuelve a cargar la página.', 'courses');
    const seats = numeric(body.seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 10000) fail(400, 'Escribe cuántas becas da el convenio (de 1 a 10 000).', 'seats');
    return { institution: text(body.institution, 'institution', { required: true, min: 2, max: 120 }), contact: text(body.contact, 'contact', { max: 200 }) || null, courses, seats, active: onOff(body.active, 'active'), expires_at: isoDate(body.expires_at, 'expires_at'), notes: text(body.notes, 'notes', { max: 1000 }) || null };
};
route('GET', '/api/admin/agreements', () => { authorize('sales'); const data = load(); return { agreements: [...data.agreements].sort(byDate('created_at')).map((item) => agreementRow(data, item)) }; });
const saveAgreement = ({ id }, body) => {
    const user = authorize('sales');
    const data = load();
    const before = id ? data.agreements.find((item) => item.id === id) ?? notFound('Convenio no encontrado.') : null;
    const input = agreementInput(data, body, before);
    if (before) {
        checkUnchanged(body.before, agreementRow(data, before), { ...input, active: Boolean(input.active) });
        Object.assign(before, input);
        commit(user, 'agreement.update', id, input);
        return { ok: true };
    }
    let code = text(body.code, 'code', { max: 40 }).toUpperCase().replace(/\s+/g, '');
    if (code && (code.length < 4 || !/^[A-Z0-9_-]+$/.test(code))) fail(400, 'El código debe tener al menos 4 letras o números (se admiten guiones).', 'code');
    if (code && data.agreements.some((item) => item.code === code)) conflict('Ese código ya existe.', 'code');
    while (!code || data.agreements.some((item) => item.code === code)) code = `BECA-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const newId = `demo-a${Date.now()}`;
    data.agreements.push({ id: newId, code, created_by: user.id, created_at: now(), ...input });
    commit(user, 'agreement.create', newId, { ...input, code });
    return { id: newId, code };
};
route('POST', '/api/admin/agreements', saveAgreement);
route('PUT', '/api/admin/agreements/:id', saveAgreement);
route('DELETE', '/api/admin/agreements/:id', ({ id }) => {
    const user = authorize('sales');
    const data = load();
    const agreement = data.agreements.find((item) => item.id === id) ?? notFound('Convenio no encontrado.');
    const name = { institution: agreement.institution, code: agreement.code };
    if (agreementRow(data, agreement).used) {
        agreement.active = 0;
        commit(user, 'agreement.disable', id, name);
        return { ok: true, disabled: true };
    }
    data.agreements = data.agreements.filter((item) => item.id !== id);
    commit(user, 'agreement.delete', id, name);
    return { ok: true };
});
organizationRoutes({ route, authorize, fail, notFound, conflict, checkUnchanged, commit, text, email, oneOf, onOff, isoDate, numeric, now, userName });

route('PUT', '/api/admin/certificates/:folio', () => { authorize('users'); notFound('Certificado no encontrado.'); });

// Pedidos
// Ingresos para el Excel (mismas reglas que SalesController.income en el servidor).
route('GET', '/api/admin/income', (params, body, query) => {
    const user = authorize('sales');
    const data = load();
    const read = (name) => {
        const value = (query.get(name) ?? '').trim();
        if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) fail(400, 'Escribe la fecha como año-mes-día, por ejemplo 2026-01-31.', name);
        return value || null;
    };
    const from = read('from');
    const to = read('to');
    if (from && to && from > to) fail(400, 'La fecha «desde» no puede ser después de «hasta».', 'from');
    const before = to && new Date(Date.parse(`${to}T06:00:00Z`) + 86400000).toISOString();
    // También los que se pagaron antes y se reembolsaron en estas fechas.
    const inRange = (iso) => Boolean(iso) && (!from || iso >= `${from}T06:00:00.000Z`) && (!before || iso < before);
    const orders = data.orders
        .filter((order) => ['paid', 'refunded'].includes(order.status) && order.paid_at && (inRange(order.paid_at) || inRange(order.refunded_at)))
        .sort((a, b) => a.paid_at.localeCompare(b.paid_at) || a.id.localeCompare(b.id))
        .map((order) => {
            const buyer = userName(data, order.user_id);
            return { id: order.id, status: order.status, provider: order.provider, currency: order.currency, created_at: order.created_at, paid_at: order.paid_at, refunded_at: order.refunded_at, coupon_code: order.coupon_code,
                full_name: buyer?.full_name ?? '—', email: buyer?.email ?? '—', buyer_country: buyer?.country ?? null, subtotal: order.subtotal, discount: order.discount, credits_used: order.credits_used, credits_value: order.credits_value, total: order.total, refunded: order.refunded ?? 0,
                items: orderItems(data, order).map(({ course_id, title, title_en, price }) => ({ course_id, title, title_en, price })) };
        });
    commit(user, 'export', 'income', { rows: orders.length, from, to });
    return { from, to, orders };
});
route('GET', '/api/admin/orders/:id', ({ id }) => {
    authorize('sales');
    const data = load();
    const order = data.orders.find((item) => item.id === id) ?? notFound('Pedido no encontrado.');
    const buyer = userName(data, order.user_id);
    // Con las clases de cada curso y cuántas completó quien compró, para decidir un reembolso.
    const items = orderItems(data, order).map((item) => ({ ...item, lessons: openLessonsOf(data, item.course_id).length, done: doneBy(data, order.user_id, item.course_id) }));
    return { order: { ...orderRow(data, order), buyer_name: buyer?.full_name, buyer_email: buyer?.email }, items };
});
route('POST', '/api/admin/orders/:id/refund', ({ id }, body) => {
    const user = authorize('sales');
    const data = load();
    const order = data.orders.find((item) => item.id === id) ?? notFound('Pedido no encontrado.');
    if (order.status !== 'paid') conflict('Solo se pueden reembolsar pedidos pagados.');
    // La misma regla que ensureRefundable en OrderService.
    if (!body.recordOnly && order.total > 0) for (const { course_id } of orderItems(data, order)) {
        const [total, done] = [openLessonsOf(data, course_id).length, doneBy(data, order.user_id, course_id)];
        if (total && done === total) conflict('Esta persona ya tiene el certificado de un curso de este pedido, así que no se puede reembolsar. Si corresponde devolverlo por ley, por un cobro doble o por una falla, devuelve el dinero por fuera y marca «Solo registrar».');
        if (done * 2 > total) conflict('Esta persona ya completó más de la mitad de un curso de este pedido, así que no se puede reembolsar. Si corresponde devolverlo por ley, por un cobro doble o por una falla, devuelve el dinero por fuera y marca «Solo registrar».');
    }
    order.status = 'refunded';
    order.refunded_at = now();
    if (body.note) order.note = text(body.note, 'note', { max: 500 });
    if (body.revoke !== false) data.enrollments = data.enrollments.filter((row) => !(row.order_id === id && row.source === 'purchase'));
    // Vuelven los créditos que usó y se quitan los que ganó con esta compra (como refundStatements del servidor).
    const earned = data.credits.filter((row) => row.order_id === id && row.amount > 0 && row.reason === 'purchase');
    if (order.credits_used) addCredits(data, { user_id: order.user_id, amount: order.credits_used, reason: 'return', reference: id, order_id: id });
    for (const row of earned) addCredits(data, { user_id: row.user_id, amount: -row.amount, reason: 'reversal', reference: row.id, order_id: id });
    commit(user, 'order.refund', id, { revoke: body.revoke !== false });
    return { ok: true, paypalRefund: null };
});

// Personas
const otherActiveAdmins = (data, id) => data.users.filter((user) => user.role === 'admin' && user.status === 'active' && user.id !== id).length;
const demoLink = () => `${location.origin}${location.pathname.replace(/admin(\.html)?$/, '')}login.html?reset=enlace-de-demostracion`;

route('GET', '/api/admin/users/:id', ({ id }) => {
    authorize('users');
    const data = load();
    const user = data.users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
    return {
        user: userRow(data, user),
        enrollments: data.enrollments.filter((row) => row.user_id === id).map((row) => ({ ...row, ...titles(data, row.course_id), granted_by_name: userName(data, row.granted_by)?.full_name ?? null })),
        orders: data.orders.filter((order) => order.user_id === id && !(order.status === 'cancelled' && isUnfinished(order))).sort(byDate('created_at')).map((order) => ({ ...order, items: orderItems(data, order) })),
        sessions: [],
        feedback: data.feedback.filter((item) => item.user_id === id).map((item) => ({ ...item, message: item.message.slice(0, 140) })),
        credits: creditsOf(data, id),
        // En la demostración nadie entra con Google, Microsoft o Apple.
        identities: [],
        // Los certificados de la demostración viven en el navegador de cada estudiante, no aquí.
        certificates: [],
        scholarships: data.agreement_redemptions.filter((row) => row.user_id === id).map((row) => {
            const agreement = data.agreements.find((item) => item.id === row.agreement_id);
            return { ...row, institution: agreement?.institution ?? '', code: agreement?.code ?? '', ...titles(data, row.course_id, 'course_title') };
        }),
        // Avance, correos, cursos que pidió y trabajo en el panel (lists.js).
        ...lists.personExtras(data, user),
        notes: personNotes(data, id)
    };
});
// Notas internas sobre una persona: las lee el equipo, nunca la persona.
const personNotes = (data, id) => (data.personNotes ?? []).filter((note) => note.user_id === id).sort((a, b) => b.id - a.id).map((note) => ({ ...note, author: userName(data, note.author_id)?.full_name ?? null }));
route('POST', '/api/admin/users/:id/notes', ({ id }, body) => {
    const user = authorize('users');
    const data = load();
    if (!data.users.some((item) => item.id === id)) notFound('Persona no encontrada.');
    const note = text(body.body, 'note', { max: 1000 }) || fail(400, 'Escribe la nota.', 'note');
    data.personNotes = [...(data.personNotes ?? []), { id: Math.max(0, ...(data.personNotes ?? []).map((item) => item.id)) + 1, user_id: id, body: note, author_id: user.id, created_at: now() }];
    commit(user, 'person.note', id);
    return { notes: personNotes(data, id) };
});
route('DELETE', '/api/admin/users/:id/notes/:note', ({ id, note }) => {
    const user = authorize('users');
    const data = load();
    if (!(data.personNotes ?? []).some((item) => String(item.id) === note && item.user_id === id)) notFound('Esa nota ya no existe.');
    data.personNotes = data.personNotes.filter((item) => String(item.id) !== note);
    commit(user, 'person.unnote', id);
    return { notes: personNotes(data, id) };
});
// Créditos (igual que RewardService.adminSummary y adjustCredits del servidor).
const addCredits = (data, row) => data.credits.push({ id: newId('c'), order_id: null, note: null, created_at: now(), ...row });
function creditsOf(data, id) {
    const rows = data.credits.filter((row) => row.user_id === id);
    return {
        balance: rows.reduce((sum, row) => sum + row.amount, 0), code: null, invited: 0, rewarded: 0, referredBy: null,
        history: [...rows].sort(byDate('created_at')).slice(0, 50).map((row) => ({ id: row.id, amount: row.amount, reason: row.reason, reference: row.reference, order: row.order_id ?? null, note: row.note, date: row.created_at }))
    };
}
route('POST', '/api/admin/users/:id/credits', ({ id }, body) => {
    const admin = authorize('users');
    const data = load();
    if (!data.users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    const amount = integer(body.amount, 'amount', { min: -100000, max: 100000 });
    if (amount === 0) fail(400, 'Escribe cuántos créditos sumar o restar.', 'amount');
    const note = text(body.note, 'note', { required: true, min: 3, max: 200 });
    addCredits(data, { user_id: id, amount, reason: 'admin', reference: newId('r'), note, created_by: admin.id });
    commit(admin, 'credits.adjust', id, { amount, note });
    return { balance: creditsOf(data, id).balance };
});
// Datos de la cuenta (igual que requests/people.js del servidor).
const ROLES = ['student', 'editor', 'admin'];
const EDUCATION_LEVELS = ['primaria', 'secundaria', 'tecnico', 'universitario', 'posgrado', 'otro'];
function countryCode(value) {
    const code = String(value ?? '').trim().toUpperCase();
    if (code && !/^[A-Z]{2}$/.test(code)) fail(400, 'El país debe ser un código de 2 letras.', 'country');
    return code || null;
}
function phoneNumber(value) {
    const result = String(value ?? '').trim();
    if (!result) return null;
    const digits = result.replace(/\D/g, '').length;
    if (result.length > 25 || !/^\+?[\d\s().-]+$/.test(result) || digits < 7 || digits > 15) fail(400, 'Escribe el teléfono solo con números, por ejemplo +506 8888 8888.', 'phone');
    return result;
}
const educationLevel = (value) => oneOf(value, EDUCATION_LEVELS, 'education', null);
const personName = (first, last) => `${first} ${last}`.trim();
// Contraseñas y «Mi cuenta» (passwords.js).
const passwords = passwordRoutes({ route, authorize, fail, notFound, commit, now });

route('POST', '/api/admin/users', (params, body) => {
    const admin = authorize('users');
    const data = load();
    const address = email(body.email);
    const first = text(body.firstName, 'firstName', { required: true, min: 2, max: 60 });
    const last = text(body.lastName, 'lastName', { required: true, min: 2, max: 80 });
    const user = {
        id: newId('u'), email: address, full_name: personName(first, last), first_name: first, last_name: last, role: oneOf(body.role, ROLES, 'role', 'student'),
        status: 'active', country: countryCode(body.country), phone: phoneNumber(body.phone), profession: text(body.profession, 'profession', { max: 80 }) || null,
        education_level: educationLevel(body.education), marketing_opt_in: 0, created_at: now(), last_login_at: null, has_password: passwords.optional(body.password), email_verified: true
    };
    const taken = data.users.find((item) => item.email === address);
    if (taken) reject(409, 'conflict', 'Ya existe una cuenta con ese correo.', { field: 'email', user: taken.id, role: taken.role });
    data.users.push(user);
    commit(admin, 'user.create', user.id, { email: address, role: user.role });
    return { id: user.id, resetLink: user.has_password ? null : demoLink() };
});
route('PUT', '/api/admin/users/:id', ({ id }, body) => {
    const admin = authorize('users');
    const data = load();
    const user = data.users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
    const keep = (key, current, check) => (body[key] === undefined ? current ?? null : check(body[key]));
    const first = keep('firstName', user.first_name ?? user.full_name, (value) => text(value, 'firstName', { required: true, min: 2, max: 60 }));
    const last = keep('lastName', user.last_name ?? '', (value) => text(value, 'lastName', { required: true, min: 2, max: 80 }));
    const marketing = body.marketing === undefined ? (user.marketing_opt_in ? 1 : 0) : (body.marketing === true ? 1 : 0);
    const next = {
        full_name: personName(first, last), first_name: first, last_name: last, email: email(body.email ?? user.email), role: oneOf(body.role, ROLES, 'role', user.role), status: oneOf(body.status, ['active', 'disabled'], 'status', user.status),
        country: keep('country', user.country, countryCode), phone: keep('phone', user.phone, phoneNumber),
        profession: keep('profession', user.profession, (value) => text(value, 'profession', { max: 80 }) || null), education_level: keep('education', user.education_level, educationLevel),
        marketing_opt_in: marketing, ...(marketing !== (user.marketing_opt_in ? 1 : 0) ? { marketing_updated_at: now() } : {})
    };
    const withPassword = passwords.optional(body.password);
    if (id === admin.id && (next.role !== 'admin' || next.status !== 'active')) fail(403, 'No puedes quitarte el rol de administrador ni desactivar tu propia cuenta.');
    if (withPassword) passwords.notOwn(admin, id);
    if (user.role === 'admin' && (next.role !== 'admin' || next.status !== 'active') && !otherActiveAdmins(data, id)) conflict('Debe quedar al menos un administrador activo.');
    if (data.users.some((item) => item.email === next.email && item.id !== id)) conflict('Otra cuenta ya usa ese correo.', 'email');
    // Igual que needsResetLink del servidor: por qué hay que entregar un enlace para elegir contraseña.
    const newEmail = next.email !== user.email;
    const joinsTeam = user.role === 'student' && next.role !== 'student' && user.email_verified === false;
    const reason = withPassword ? null : joinsTeam ? 'team' : newEmail && user.has_password === false ? 'email' : null;
    Object.assign(user, next, newEmail ? { email_verified: false } : {}, withPassword ? { has_password: true } : joinsTeam ? { has_password: false } : {});
    commit(admin, 'user.update', id, next);
    if (withPassword) commit(admin, 'user.password', id);
    return { ok: true, ...(reason ? { resetLink: demoLink(), reason, email: next.email, expiresInHours: 72 } : {}) };
});
route('DELETE', '/api/admin/users/:id', ({ id }) => {
    const admin = authorize('users');
    const data = load();
    if (id === admin.id) fail(403, 'No puedes borrar tu propia cuenta.');
    const user = data.users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
    if (Object.values(DEMO_ACCOUNTS).some((account) => account.id === id)) fail(403, 'Las cuentas de demostración del panel no se borran.');
    if (user.role === 'admin' && !otherActiveAdmins(data, id)) conflict('Debe quedar al menos un administrador activo.');
    if (data.orders.some((order) => order.user_id === id && !isUnfinished(order))) conflict('Esta persona tiene pedidos registrados. Desactiva la cuenta en lugar de borrarla.');
    data.users = data.users.filter((item) => item.id !== id);
    for (const list of ['orders', 'enrollments', 'progress', 'credits', 'agreement_redemptions']) data[list] = data[list].filter((row) => row.user_id !== id);
    data.notifications = data.notifications.filter((row) => row.user_id !== id);
    for (const row of data.notifications) row.recipients = row.recipients.filter((person) => person.user_id !== id);
    coursework.forgetPerson(id);
    commit(admin, 'user.delete', id, { email: user.email });
    // Los mensajes y los avisos que pidió con su correo no son parte de la cuenta: siguen guardados.
    const own = (row) => row.user_id === id || row.email === user.email;
    return { ok: true, remaining: { feedback: data.feedback.filter(own).length, leads: data.leads.filter((row) => row.email === user.email).length, newsletter: [...data.subscribers, ...data.syllabus].filter((row) => row.email === user.email).length, mails: data.mails.filter((row) => row.to_email === user.email).length } };
});
route('POST', '/api/admin/users/:id/enrollments', ({ id }, body) => {
    const admin = authorize('users');
    const data = load();
    if (!data.courses.some((course) => course.id === body.course)) notFound('Curso no encontrado.');
    if (!data.users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    if (data.enrollments.some((row) => row.user_id === id && row.course_id === body.course)) conflict('Esta persona ya tiene acceso a ese curso.');
    const source = oneOf(body.source, ['admin', 'scholarship', 'free'], 'source', 'admin');
    data.enrollments.push({ user_id: id, course_id: body.course, source, order_id: null, granted_by: admin.id, granted_at: now() });
    commit(admin, 'enrollment.grant', id, { course: body.course, source });
    return { ok: true };
});
route('DELETE', '/api/admin/users/:id/enrollments/:course', ({ id, course }) => {
    const admin = authorize('users');
    const data = load();
    if (!data.enrollments.some((row) => row.user_id === id && row.course_id === course)) notFound('Esa persona no tenía acceso a ese curso.');
    data.enrollments = data.enrollments.filter((row) => !(row.user_id === id && row.course_id === course));
    commit(admin, 'enrollment.revoke', id, { course });
    return { ok: true };
});
route('POST', '/api/admin/users/:id/sessions/revoke', ({ id }) => {
    const admin = authorize('users');
    if (!load().users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    commit(admin, 'user.sessions.revoke', id);
    return { ok: true };
});
route('POST', '/api/admin/users/:id/reset-link', ({ id }) => {
    const admin = authorize('users');
    if (!load().users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    commit(admin, 'user.reset_link', id);
    return { resetLink: demoLink(), expiresInHours: 72 };
});

// Tareas, agenda, notas y lo que se pasa a la administración (team.js). Lo usan los mensajes, el chat y el blog.
const team = teamRoutes({ route, authorize, fail, notFound, checkVersion, commit, text, oneOf, paginate, page, userName, chatPerson, isStaff: (user) => ABILITIES.team(user), ABILITIES });

// Mensajes de «Escríbenos» (feedback.js).
const feedbackRows = feedbackRoutes({ route, authorize, notFound, reject, needsConfirmation, commit, text, oneOf, paginate, page, matches, userName, team, ABILITIES });

// Chat con los estudiantes y respuestas guardadas (chat.js).
chatRoutes({ route, authorize, fail, notFound, conflict, checkUnchanged, commit, text, oneOf, paginate, page, matches, userName, feedbackPerson, titles, lessonsOf: openLessonsOf, doneBy, team, ABILITIES });

// Llamadas con estudiantes y el horario en que se atienden (calls.js).
callRoutes({ route, authorize, fail, reject, notFound, conflict, needsConfirmation, stale, commit, text, oneOf, paginate, page, matches, ABILITIES });

// Boletín del blog (newsletter.js).
surveyRoutes({ route, authorize });
prospectRoutes({ route, authorize, fail, notFound, conflict, commit, text, email, oneOf, integer, isoDate, checkVersion, orderItems });
blogLibraryRoutes({ route, authorize, fail, notFound, conflict, commit, text, oneOf, integer, checkVersion });
newsletterRoutes({ route, authorize, fail, notFound, conflict, needsConfirmation, commit, text, oneOf, people });

// Tareas de los cursos y entregas (coursework.js).
const coursework = courseworkRoutes({ route, authorize, fail, reject, notFound, conflict, needsConfirmation, stale, checkVersion, commit, newId, text, bilingual, integer, oneOf, onOff, paginate, page, matches, userName, titles, lessonsOf, studentsOf, ABILITIES });
// Subtítulos y preguntas de práctica de cada clase (learning.js).
learningRoutes({ route, authorize, fail, notFound, conflict, checkVersion, stale, commit });
// Opiniones, preguntas y testimonios de la portada (home.js).
const homeInput = homeRoutes({ route, authorize, fail, notFound, conflict, stale, commit, now, text, paginate, page, matches, userName, titles, ABILITIES });

route('POST', '/api/admin/mails', (params, body) => {
    const user = authorize('mail');
    const data = load();
    const item = body.feedback ? data.feedback.find((entry) => entry.id === body.feedback) ?? notFound('Mensaje no encontrado.') : null;
    const lead = !item && body.lead ? data.leads.find((entry) => String(entry.id) === String(body.lead)) ?? notFound('Interesado no encontrado.') : null;
    if (item && !item.email) conflict('Este mensaje se envió sin correo: no hay a dónde responder.');
    const person = item ?? lead;
    // El mismo aviso a varias personas: a nadie le llega dos veces.
    if (lead && body.once) {
        const course = data.courses.find((entry) => entry.id === lead.course_id);
        if (!onSale(course) || saleOf(course).price === null) conflict('Este curso todavía no se puede comprar, así que no se envió el aviso.');
        if (leadRows(data).find((entry) => entry.id === lead.id).enrolled || lead.notified_at) reject(409, 'already_notified', 'A esta persona ya se le avisó o ya tiene el curso.');
    }
    const mail = {
        id: newId('m'), user_id: user.id, sender: user.full_name, feedback_id: item?.id ?? null, to_email: person?.email ?? email(body.to, 'to'), to_name: person?.name ?? (text(body.name, 'name', { max: 160 }) || null),
        subject: text(body.subject, 'subject', { required: true, min: 2, max: 160 }), body: text(body.body, 'body', { required: true, min: 2, max: 10000 }), created_at: now()
    };
    data.mails.unshift(mail);
    if (body.done && item) team.resolve(user, item);
    if ((body.done || body.once) && lead) lead.notified_at = now();
    commit(user, 'mail.send', mail.id, { title: mail.subject });
    return { ok: true, id: mail.id };
});
route('DELETE', '/api/admin/mails/:id', ({ id }) => {
    const user = authorize('mail');
    const data = load();
    if (!data.mails.some((mail) => mail.id === id)) notFound('Correo no encontrado.');
    data.mails = data.mails.filter((mail) => mail.id !== id);
    commit(user, 'mail.delete', id);
    return { ok: true };
});

// Notificaciones del campus (igual que NotificationController del servidor). La más nueva, primero.
const NOTICE_LINKS = {
    none: () => null, courses: () => './campus.html#courses', course: (course) => `./campus.html#catalog/${course}`, catalog: () => './campus.html#catalog',
    certificates: () => './campus.html#certificates', credits: () => './campus.html#credits', profile: () => './campus.html#profile', blog: () => './blog.html'
};
function noticePeople(data, { audience, course, news }) {
    const active = data.users.filter((user) => user.status === 'active' && (!news || user.marketing_opt_in));
    if (audience === 'all') return active.filter((user) => user.role === 'student');
    return active.filter((user) => data.enrollments.some((row) => row.user_id === user.id && row.course_id === course));
}
const noticeRow = (data, row, user) => ({
    ...row, user_id: row.user_id === CAMPUS.id ? null : row.user_id, recipients: undefined, ...(data.courses.some((course) => course.id === row.course_id) ? titles(data, row.course_id, 'course_title') : { course_title: null, course_title_en: null }), author: userName(data, row.created_by)?.full_name ?? null,
    person: ABILITIES.users(user) ? userName(data, row.user_id)?.full_name ?? null : null, person_email: ABILITIES.users(user) || !row.feedback_id ? userName(data, row.user_id)?.email ?? null : null, people: row.recipients.length, reads: row.recipients.filter((person) => person.read_at).length, mine: row.created_by === user.id
});
function noticeFor(user, id) {
    const row = load().notifications.find((item) => item.id === id);
    if (!row || (user.role !== 'admin' && row.audience === 'user' && row.created_by !== user.id)) notFound('Notificación no encontrada.');
    return row;
}
const notices = noticeRoutes({ route, authorize, fail, notFound, conflict, needsConfirmation, commit, oneOf, onDate: scheduled, people, peopleOf: noticePeople, rowOf: noticeRow, lessonsOf: openLessonsOf, userName });
route('GET', '/api/admin/notifications', (params, body, query) => {
    const user = authorize('notify');
    notices.sendDue();
    const data = load();
    const [audience, status] = [query.get('audience') ?? '', query.get('status') ?? ''];
    const origin = query.get('origin') ?? '';
    // La demostración solo tiene las que escribió el equipo.
    const rows = origin === 'automatic' && user.role === 'admin' ? [] : data.notifications.filter((row) => (origin !== 'mine' || row.created_by === user.id) && (origin !== 'others' || row.created_by !== user.id) && (user.role === 'admin' || row.audience !== 'user' || row.created_by === user.id)
        && (!audience || row.audience === audience) && (!status || Boolean(row.withdrawn_at) === (status === 'withdrawn')) && matches(query.get('q') ?? '', row.title_es, row.body_es, row.title_en, row.body_en));
    const result = paginate(rows, page(query));
    return { notifications: result.rows.map((row) => noticeRow(data, row, user)), total: result.total, page: result.page, pageSize: result.pageSize };
});
route('GET', '/api/admin/notifications/audience', (params, body, query) => {
    authorize('notify');
    const audience = oneOf(query.get('audience'), ['all', 'course'], 'audience');
    const { list, skipped } = notices.recipients({ audience, course: query.get('course'), kind: query.get('kind'), ...notices.segmentOf(audience, (name) => query.get(name)) });
    return { people: list.length, skipped };
});
route('POST', '/api/admin/notifications', (params, body, query, isConfirmed) => {
    const user = authorize('notify');
    const data = load();
    const item = body.feedback ? data.feedback.find((entry) => entry.id === body.feedback) ?? notFound('Mensaje no encontrado.') : null;
    const writer = item && feedbackPerson(data, item);
    const audience = item ? 'user' : oneOf(body.audience, ['all', 'course', 'user'], 'audience');
    const kind = item ? 'answer' : oneOf(body.kind, ['notice', 'news'], 'kind', 'notice');
    const course = audience === 'course' || body.link === 'course' ? slug(body.course, 'course') : null;
    const link = NOTICE_LINKS[oneOf(body.link, Object.keys(NOTICE_LINKS), 'link', 'none')](course);
    const says = { ...bilingual(body, 'title', { required: true, min: 3, max: 120 }), ...bilingual(body, 'body', { required: true, min: 3, max: 1000 }) };
    const event_on = text(body.event_on, 'event_on', { max: 10 }) || null;
    const event_time = text(body.event_time, 'event_time', { max: 5 }) || null;
    if (event_on && (!/^\d{4}-\d{2}-\d{2}$/.test(event_on) || event_on < schoolToday())) fail(400, 'Esa fecha ya pasó.', 'event_on');
    if (event_time && !event_on) fail(400, 'Elige también el día.', 'event_on');
    const part = notices.segmentOf(audience, (name) => body[name]);
    const moment = body.when === 'later' && !item ? notices.sendAt(body, event_on) : null;
    const repeated = data.notifications.find((row) => row.key === body.key);
    if (repeated) return { ok: true, id: repeated.id, people: repeated.recipients.length };
    if (course && !data.courses.some((row) => row.id === course)) fail(400, 'Ese curso ya no existe. Vuelve a cargar la página.', 'course');
    notices.ensureOpen(course, part.segment, moment ?? undefined);
    let list;
    if (audience === 'user') {
        const person = writer ?? data.users.find((row) => row.email === email(body.email) && row.status === 'active') ?? (email(body.email) === CAMPUS.email ? CAMPUS : null);
        if (!person) fail(400, 'No hay una cuenta activa con ese correo.', 'email');
        if (kind === 'news' && !person.marketing_opt_in) fail(400, 'Esta persona no aceptó recibir novedades. Mándalo como aviso solo si es sobre su cuenta o sus cursos.', 'kind');
        list = [person];
    } else {
        const found = notices.recipients({ audience, course, kind, ...part });
        list = found.list;
        if (!moment && !list.length && found.skipped) fail(400, 'A todas esas personas ya se les recordó este curso en los últimos 7 días.', 'segment');
        if (!moment && !list.length) fail(400, 'Nadie recibiría esta notificación: elige otro destino.', 'audience');
        if (!moment && !isConfirmed) needsConfirmation(`La van a recibir ${people(list.length)}. ¿Enviarla?`, { people: list.length });
    }
    const row = {
        id: newId('n'), key: body.key, kind, audience, course_id: course, user_id: audience === 'user' ? list[0].id : null, feedback_id: item?.id ?? null, ...part,
        ...says, link, event_on, event_time, created_by: user.id, created_at: now(), withdrawn_at: null, recipients: list.map((person) => ({ user_id: person.id, read_at: null }))
    };
    if (moment) return notices.schedule(user, row, moment, list, isConfirmed);
    data.notifications.unshift(row);
    if (body.done && item) team.resolve(user, item);
    commit(user, 'notification.send', row.id, { audience, course, kind, people: list.length, title: says.title_es });
    return { ok: true, id: row.id, people: list.length };
});
route('GET', '/api/admin/notifications/:id', ({ id }) => {
    const user = authorize('notify');
    const data = load();
    const row = noticeFor(user, id);
    const recipients = row.recipients.map((person) => ({ id: person.user_id, name: userName(data, person.user_id)?.full_name ?? '—', email: userName(data, person.user_id)?.email ?? '—', read_at: person.read_at }));
    return { notification: noticeRow(data, row, user), ...(ABILITIES.users(user) ? { recipients, page: 1, pageSize: PAGE_SIZE } : {}) };
});
route('DELETE', '/api/admin/notifications/:id', ({ id }) => {
    const user = authorize('notify');
    const row = noticeFor(user, id);
    if (user.role !== 'admin' && row.created_by !== user.id) fail(403, 'Solo puedes retirar las notificaciones que enviaste.');
    if (row.withdrawn_at) conflict('Esta notificación ya se había retirado.');
    row.withdrawn_at = now();
    commit(user, 'notification.withdraw', id, { title: row.title_es });
    return { ok: true };
});

// Ajustes
route('GET', '/api/admin/settings', () => {
    authorize('settings');
    return { settings: { faq: null, testimonials: null, ...load().settings }, defaults: {}, paypal: { enabled: false, env: 'sandbox', webhook: false, missing: ['client', 'secret', 'webhook'] }, demoPayments: false, environment: 'demo' };
});
// Forma de cada ajuste, igual que settingRequests del servidor (server/src/requests/site.js).
const optionalText = (value, field, max) => text(value, field, { max }) || null;
// [español, inglés] del pie. Sin el español se usa el inglés.
const pair = (value, field, max) => { const [es, en] = [0, 1].map((index) => text(value?.[index], field, { max })); return [es || en, en]; };
// Red social del pie: vacía o la dirección completa en el sitio de esa red.
const socialUrl = (value, field, name, host) => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    let url = null;
    try { url = new URL(raw); } catch { /* no es una dirección */ }
    if (!url || url.protocol !== 'https:' || url.hostname.replace(/^(www|m)\./, '') !== host || url.pathname.length < 2 || raw.length > 200) {
        fail(400, `Escribe la dirección completa de ${name}, por ejemplo https://www.${host}/solarafieldschool, o déjala vacía.`, field);
    }
    return url.href;
};
const rating = (value) => {
    const number = numeric(value);
    if (!Number.isFinite(number)) fail(400, 'Escribe la calificación (puede ser 0).', 'rating');
    return Math.min(5, Math.max(0, Math.round(number * 10) / 10));
};
const settingInput = {
    ...homeInput,
    texts: (value) => {
        const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : null;
        if (!entries || entries.length > 400 || entries.some(([key]) => !key || key.length > 1000)) fail(400, 'Los textos del sitio no son válidos.', 'texts');
        return Object.fromEntries(entries.map(([key, item]) => {
            const [en, es] = ['en', 'es'].map((field) => text(item?.[field], field, { max: 1000 }));
            if (!en && !es) text('', 'en', { required: true });
            return [key, { es: es || en, en: en || es }];
        }));
    },
    rewards: (value) => ({
        enabled: value?.enabled === true,
        creditCents: integer(value?.creditCents, 'creditCents', { min: 1, max: 100 }),
        maxPercent: integer(value?.maxPercent, 'maxPercent', { max: 100 }),
        ...Object.fromEntries(['profile', 'lesson', 'course', 'streak', 'review', 'referrer', 'referred'].map((name) => [name, integer(value?.[name], name, { max: 100000 })])),
        purchasePercent: integer(value?.purchasePercent, 'purchasePercent', { max: 50 })
    }),
    access: (value) => ({ freePreviewLessons: integer(value?.freePreviewLessons, 'freePreviewLessons', { max: 50 }) }),
    discountContactEmail: (value) => (value ? email(value, 'discountContactEmail') : ''),
    contactInfo: (value) => ({
        email: value?.email ? email(value.email, 'contactEmail') : null,
        phone: optionalText(value?.phone, 'phone', 40),
        whatsapp: optionalText(value?.whatsapp, 'whatsapp', 40),
        location: pair(value?.location, 'location', 80),
        hours: value?.hours?.[0] || value?.hours?.[1] ? pair(value.hours, 'hours', 120) : null,
        instagram: socialUrl(value?.instagram, 'instagram', 'Instagram', 'instagram.com'),
        facebook: socialUrl(value?.facebook, 'facebook', 'Facebook', 'facebook.com'),
        tiktok: socialUrl(value?.tiktok, 'tiktok', 'TikTok', 'tiktok.com'),
        linkedin: socialUrl(value?.linkedin, 'linkedin', 'LinkedIn', 'linkedin.com')
    }),
    salesPage: (value) => {
        // El video de presentación es público y nunca puede ser una clase de pago.
        const video = String(value?.introVideo ?? '').trim();
        if (video && !/^\.\/media\/[a-z]+(?:-[a-z]+)*\.mp4$/.test(video)) fail(400, 'El video de presentación debe ser ./media/ y un nombre con solo letras y guiones, por ejemplo ./media/presentacion-solara.mp4. Déjalo vacío si todavía no está.', 'introVideo');
        if (!load().paths.some((path) => path.id === value?.path)) fail(400, 'La ruta de la portada no existe.', 'path');
        const total = (number, field) => integer(number ?? 0, field, { max: 10000000 });
        return {
            path: value.path, introVideo: video,
            students: { value: total(value.students?.value, 'students'), demo: value.students?.demo === true },
            rating: { value: rating(value.rating?.value ?? 0), reviews: total(value.rating?.reviews, 'reviews'), demo: value.rating?.demo === true },
            guarantee: { days: integer(value.guarantee?.days ?? 0, 'guarantee', { max: 365 }), demo: value.guarantee?.demo === true }
        };
    }
};
route('PUT', '/api/admin/settings/:key', ({ key }, body) => {
    const user = authorize('settings');
    if (!settingInput[key]) notFound('Ajuste no encontrado.');
    const value = settingInput[key](body.value);
    if (changedMeanwhile(body.before, load().settings[key], value)) stale();
    load().settings[key] = value;
    // Igual que saveSetting del servidor: los textos sueltos de las preguntas dejan de contar.
    if (key === 'faq') load().settings.texts = withoutFaqTexts(load().settings.texts);
    commit(user, 'settings.update', key, homeInput[key] ? homeDetail(key, value) : key === 'texts' ? { texts: Object.keys(value).length } : value);
    return { ok: true, value };
});

// Listas con filtros, descargas y estudiantes de un curso (lists.js).
const lists = listRoutes({ route, authorize, fail, notFound, commit, paginate, page, userName, userRow, orderRow, leadRows, titles, lessonsOf: openLessonsOf, doneBy, mailStatus, agreementRow, feedbackRows, coursework, team, ABILITIES });

// ---------- Entrada ----------

// `confirmed`: la persona ya aceptó lo que se pidió confirmar (ver needsConfirmation).
export async function demoRequest(method, path, body, { confirmed = false } = {}) {
    const url = new URL(path, location.origin);
    for (const item of routes) {
        if (item.method !== method) continue;
        const found = item.regex.exec(url.pathname);
        if (!found) continue;
        const params = Object.fromEntries(item.keys.map((key, index) => [key, decodeURIComponent(found[index + 1])]));
        // Copia: así la vista nunca modifica los datos guardados por accidente.
        return structuredClone(item.handler(params, body ?? {}, url.searchParams, confirmed));
    }
    return fail(404, 'Ruta no disponible en la versión de demostración.');
}

// Exportaciones CSV en la demostración: se arman en el navegador con los mismos datos de ejemplo (lists.js), en el idioma del panel.
export const demoCsv = (kind, filters) => lists.csv(kind, filters);

export { startSession };
