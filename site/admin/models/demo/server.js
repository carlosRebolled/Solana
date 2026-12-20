// «Servidor» de demostración del panel: responde en el navegador las mismas rutas que la API real
// (server/src/routes.js) con los datos de store.js. Solo se usa en la versión de demostración (GitHub
// Pages). Repite los permisos por rol y las reglas principales para que la demostración se comporte
// como el panel real, pero no reemplaza al servidor: en desarrollo y producción nunca se carga.
import { ApiError } from '../api.js';
import { schoolToday } from '../../../js/course-sale.js';
import { load, save, newId, sessionUser, startSession, endSession, DEMO_ACCOUNTS } from './store.js';

// ---------- Utilidades ----------

const fail = (status, message, field) => { throw new ApiError(status, { error: { message, ...(field ? { details: { field } } : {}) } }); };
const notFound = (message) => fail(404, message);
const conflict = (message) => fail(409, message);
const now = () => new Date().toISOString();
const PAGE_SIZE = 50;

// Mismos permisos que server/src/policies/StaffPolicy.js.
const ABILITIES = {
    catalog: (user) => ['admin', 'editor'].includes(user?.role),
    pricing: (user) => user?.role === 'admin',
    blog: (user) => ['admin', 'editor'].includes(user?.role),
    feedback: (user) => ['admin', 'editor'].includes(user?.role),
    sales: (user) => user?.role === 'admin',
    leads: (user) => user?.role === 'admin',
    users: (user) => user?.role === 'admin',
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
    load().audit.unshift({ id: newId('a'), at: now(), user_id: user.id, full_name: user.full_name, action, target, detail: detail ? JSON.stringify(detail) : null, ip: 'demostración' });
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
const slug = (value, field = 'id') => {
    const result = text(value, field, { required: true, min: 2, max: 60 }).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result)) fail(400, 'El identificador solo admite letras minúsculas, números y guiones.', field);
    return result;
};
const integer = (value, field, { min = 0, max = 10000, nullable = false } = {}) => {
    if (nullable && (value === null || value === undefined || value === '')) return null;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) fail(400, `«${field}» debe estar entre ${min} y ${max}.`, field);
    return number;
};
const price = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 100000) fail(400, 'El precio no es válido.', 'price');
    return Math.round(number * 100) / 100;
};
const email = (value) => {
    const result = text(value, 'email', { required: true, max: 254 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result)) fail(400, 'El correo no tiene un formato válido.', 'email');
    return result;
};
const page = (params) => Math.max(1, Number(params.get('page')) || 1);
const paginate = (rows, number) => ({ rows: rows.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE), total: rows.length, page: number, pageSize: PAGE_SIZE });
const byDate = (field) => (a, b) => String(b[field]).localeCompare(String(a[field]));
const matches = (q, ...values) => !q || values.some((value) => String(value ?? '').toLowerCase().includes(q.toLowerCase()));

// ---------- Lecturas compartidas ----------

const courseRow = (data, course) => {
    const lessons = data.lessons.filter((lesson) => lesson.course_id === course.id);
    return { ...course, lesson_count: lessons.length, video_count: lessons.filter((lesson) => lesson.video_key).length, enrollment_count: data.enrollments.filter((row) => row.course_id === course.id).length };
};
const sortCourses = (a, b) => a.position - b.position || a.title_es.localeCompare(b.title_es);
const lessonsOf = (data, courseId) => data.lessons.filter((lesson) => lesson.course_id === courseId).sort((a, b) => a.position - b.position);
const renumber = (data, courseId, ids) => ids.forEach((id, index) => { data.lessons.find((lesson) => lesson.id === id).position = index + 1; });
const userName = (data, id) => data.users.find((user) => user.id === id);

// Igual que User.toAdmin del servidor.
const userRow = (data, user) => ({
    id: user.id, email: user.email, name: user.full_name, firstName: user.first_name ?? user.full_name, lastName: user.last_name ?? '', role: user.role, status: user.status,
    country: user.country ?? null, language: 'es', phone: user.phone ?? null, profession: user.profession ?? null, education: user.education_level ?? null,
    marketing: Boolean(user.marketing_opt_in), marketingUpdatedAt: user.marketing_updated_at ?? null, termsVersion: user.terms_version ?? null,
    termsAcceptedAt: user.terms_accepted_at ?? null, adultConfirmedAt: user.adult_confirmed_at ?? null,
    createdAt: user.created_at, lastLoginAt: user.last_login_at,
    courses: data.enrollments.filter((row) => row.user_id === user.id).length,
    spent: data.orders.filter((order) => order.user_id === user.id && order.status === 'paid').reduce((sum, order) => sum + order.total, 0)
});

const orderRow = (data, order) => {
    const buyer = userName(data, order.user_id);
    return { ...order, full_name: buyer?.full_name ?? '—', email: buyer?.email ?? '—', items: order.items.map((item) => item.title).join(' · ') };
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
    return { user: { id: user.id, name: user.full_name, email: user.email, role: user.role }, permissions: Object.fromEntries(Object.keys(ABILITIES).map((key) => [key, ABILITIES[key](user)])) };
});

// Inicio
route('GET', '/api/admin/stats', () => {
    const user = authorize('catalog');
    const data = load();
    const published = new Set(data.courses.filter((course) => course.status === 'published').map((course) => course.id));
    const publishedLessons = data.lessons.filter((lesson) => published.has(lesson.course_id));
    const counts = {};
    for (const course of data.courses) counts[course.status] = (counts[course.status] ?? 0) + 1;
    const base = { courses: counts, lessons: { total: publishedLessons.length, withVideo: publishedLessons.filter((lesson) => lesson.video_key).length }, newFeedback: data.feedback.filter((item) => item.status === 'new').length, completedLessons: 0 };
    if (!ABILITIES.sales(user)) return base;
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const paid = data.orders.filter((order) => order.status === 'paid');
    const daily = {};
    for (const order of paid.filter((item) => item.paid_at > since)) {
        const day = order.paid_at.slice(0, 10);
        daily[day] ??= { day, orders: 0, total: 0 };
        daily[day].orders += 1;
        daily[day].total += order.total;
    }
    const top = {};
    for (const row of data.enrollments) top[row.course_id] = (top[row.course_id] ?? 0) + 1;
    const students = data.users.filter((item) => item.role === 'student');
    return {
        ...base,
        // En la demostración no se envían correos: el contador muestra un ejemplo fijo.
        mail: { configured: true, provider: 'google', from: 'info@solarafieldschool.com', sent: 3, failed: 0, limit: 2000, remaining: 1997 },
        students: { total: students.length, recent: students.filter((item) => item.created_at > since).length },
        // En la demostración todos los pedidos son de prueba: no cuentan como ingresos reales.
        revenue: { orders: 0, total: 0, recent: 0 },
        demoRevenue: { orders: paid.length, total: paid.reduce((sum, order) => sum + order.total, 0) },
        enrollments: data.enrollments.length,
        daily: Object.values(daily).sort((a, b) => a.day.localeCompare(b.day)),
        topCourses: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, total]) => ({ id, title: data.courses.find((course) => course.id === id)?.title_es ?? id, total })),
        recentOrders: [...data.orders].sort(byDate('created_at')).slice(0, 6).map((order) => orderRow(data, order))
    };
});

// Blog (mismas reglas que server/src/controllers/admin/PostController.js)
const POST_TOPICS = ['campo', 'biodiversidad', 'educacion'];
function postInput(data, body) {
    const status = body.status === 'published' ? 'published' : 'draft';
    if (body.status && !['draft', 'published'].includes(body.status)) fail(400, '«status» no es válido.', 'status');
    const topic = body.topic || 'educacion';
    if (!POST_TOPICS.includes(topic)) fail(400, `«topic» debe ser uno de: ${POST_TOPICS.join(', ')}.`, 'topic');
    const course_id = body.course_id || null;
    if (course_id && !data.courses.some((course) => course.id === course_id)) fail(400, 'El curso relacionado no existe.', 'course_id');
    const body_es = text(body.body_es, 'body_es', { max: 20000 });
    if (status === 'published' && body_es.length < 20) fail(400, 'Para publicar, escribe el texto del artículo (al menos 20 caracteres).', 'body_es');
    return {
        status, topic, image: slug(body.image || 'field', 'image'), course_id,
        title_es: text(body.title_es, 'title_es', { required: true, min: 3, max: 160 }), title_en: text(body.title_en, 'title_en', { max: 160 }),
        excerpt_es: text(body.excerpt_es, 'excerpt_es', { max: 400 }), excerpt_en: text(body.excerpt_en, 'excerpt_en', { max: 400 }),
        body_es, body_en: text(body.body_en, 'body_en', { max: 20000 })
    };
}
const postSummary = (data, post) => ({ id: post.id, status: post.status, topic: post.topic, image: post.image, course_id: post.course_id, title_es: post.title_es, author_id: post.author_id, author_name: userName(data, post.author_id)?.full_name ?? null, published_at: post.published_at, updated_at: post.updated_at });
route('GET', '/api/admin/posts', () => {
    authorize('blog');
    const data = load();
    return { posts: [...data.posts].sort((a, b) => String(b.published_at ?? b.created_at).localeCompare(String(a.published_at ?? a.created_at))).map((post) => postSummary(data, post)) };
});
route('GET', '/api/admin/posts/:id', ({ id }) => { authorize('blog'); return load().posts.find((post) => post.id === id) ?? notFound('Artículo no encontrado.'); });
route('POST', '/api/admin/posts', (params, body) => {
    const user = authorize('blog');
    const data = load();
    const id = slug(body.id);
    const input = postInput(data, body);
    if (data.posts.some((post) => post.id === id)) conflict('Ya existe un artículo con ese identificador.');
    data.posts.push({ id, ...input, author_id: user.id, published_at: input.status === 'published' ? now() : null, created_at: now(), updated_at: now() });
    commit(user, 'post.create', id, { title: input.title_es, status: input.status });
    return { id };
});
route('PUT', '/api/admin/posts/:id', ({ id }, body) => {
    const user = authorize('blog');
    const data = load();
    const post = data.posts.find((item) => item.id === id) ?? notFound('Artículo no encontrado.');
    const input = postInput(data, body);
    Object.assign(post, input, { published_at: input.status === 'published' ? (post.published_at ?? now()) : post.published_at, updated_at: now() });
    commit(user, 'post.update', id, { title: input.title_es, status: input.status });
    return { ok: true };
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
    const chosen = body.status || 'draft';
    if (!['draft', 'coming_soon', 'presale', 'published', 'archived'].includes(chosen)) fail(400, '«status» no es válido.', 'status');
    const presale = chosen === 'presale';
    return {
        status: presale ? 'coming_soon' : chosen, presale,
        early_price: presale ? price(body.early_price) : null,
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

function courseInput(data, body) {
    const title_es = text(body.title_es, 'title_es', { required: true, min: 3, max: 160 });
    const topics = data.schools.map((school) => school.topic);
    if (!topics.includes(body.topic)) fail(400, `«topic» debe ser uno de: ${topics.join(', ')}.`, 'topic');
    return {
        title_es, title_en: text(body.title_en, 'title_en', { max: 160 }) || title_es,
        description_es: text(body.description_es, 'description_es', { max: 2000 }), description_en: text(body.description_en, 'description_en', { max: 2000 }),
        audience_es: text(body.audience_es, 'audience_es', { max: 400 }), audience_en: text(body.audience_en, 'audience_en', { max: 400 }),
        topic: body.topic, ...saleInput(body), level: body.level || null, price: price(body.price),
        image: body.image || 'forest', wave: body.wave || null, position: integer(body.position ?? 0, 'position')
    };
}

route('GET', '/api/admin/courses', () => { authorize('catalog'); const data = load(); return { courses: [...data.courses].sort(sortCourses).map((course) => courseRow(data, course)) }; });
route('GET', '/api/admin/courses/:id', ({ id }) => {
    authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    return { course, lessons: lessonsOf(data, id).map((lesson) => ({ ...lesson, files: lesson.files ?? [] })), enrollments: data.enrollments.filter((row) => row.course_id === id).length, completions: [] };
});
route('POST', '/api/admin/courses', (params, body) => {
    const user = authorize('catalog');
    const data = load();
    const id = slug(body.id);
    const input = courseInput(data, body);
    if (!ABILITIES.pricing(user)) Object.assign(input, { price: null, early_price: null });
    if (data.courses.some((course) => course.id === id)) conflict('Ya existe un curso con ese identificador.');
    checkPresale(input, null, 0);
    data.courses.push({ id, ...input });
    commit(user, 'course.create', id, { title: input.title_es });
    return { id };
});
route('PUT', '/api/admin/courses/:id', ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    const course = data.courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    const input = courseInput(data, body);
    if (!ABILITIES.pricing(user)) Object.assign(input, { price: course.price, early_price: input.presale ? course.early_price ?? null : null });
    checkPresale(input, course, lessonsOf(data, id).length);
    if (input.status === 'published' && !lessonsOf(data, id).length) fail(400, 'Agrega al menos una clase antes de publicar el curso.', 'status');
    Object.assign(course, input);
    commit(user, 'course.update', id, { title: input.title_es });
    return { ok: true };
});
route('DELETE', '/api/admin/courses/:id', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    if (data.enrollments.some((row) => row.course_id === id) || data.orders.some((order) => order.items.some((item) => item.course_id === id))) conflict('Este curso tiene ventas o estudiantes. Archívalo en lugar de borrarlo.');
    if (!data.courses.some((course) => course.id === id)) notFound('Curso no encontrado.');
    data.courses = data.courses.filter((course) => course.id !== id);
    data.lessons = data.lessons.filter((lesson) => lesson.course_id !== id);
    commit(user, 'course.delete', id);
    return { ok: true };
});

// Guía para practicar: un paso por línea, sin líneas vacías (como el servidor).
const guideText = (value, field) => text(String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n'), field, { max: 3000 });
const lessonInput = (body) => {
    const title_es = text(body.title_es, 'title_es', { required: true, min: 2, max: 160 });
    return { title_es, title_en: text(body.title_en, 'title_en', { max: 160 }) || title_es, summary_es: text(body.summary_es, 'summary_es', { max: 1000 }), summary_en: text(body.summary_en, 'summary_en', { max: 1000 }), guide_es: guideText(body.guide_es, 'guide_es'), guide_en: guideText(body.guide_en, 'guide_en'), is_preview: body.is_preview ? 1 : 0 };
};
route('POST', '/api/admin/courses/:id/lessons', ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    if (!data.courses.some((course) => course.id === id)) notFound('Curso no encontrado.');
    const lesson = { id: newId('l'), course_id: id, position: lessonsOf(data, id).length + 1, video_key: null, duration_s: null, files: [], ...lessonInput(body) };
    if (!ABILITIES.pricing(user)) lesson.is_preview = 0;
    data.lessons.push(lesson);
    commit(user, 'lesson.create', id, { title: lesson.title_es });
    return { id: lesson.id, position: lesson.position };
});
route('PUT', '/api/admin/courses/:id/lessons/order', ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    const current = lessonsOf(data, id).map((lesson) => lesson.id);
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some((item) => !current.includes(item))) fail(400, 'La lista de clases no coincide con las del curso.');
    renumber(data, id, ids);
    commit(user, 'lesson.reorder', id);
    return { ok: true };
});
route('PUT', '/api/admin/lessons/:id', ({ id }, body) => {
    const user = authorize('catalog');
    const lesson = load().lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    Object.assign(lesson, { ...lessonInput(body), is_preview: ABILITIES.pricing(user) ? lessonInput(body).is_preview : lesson.is_preview });
    commit(user, 'lesson.update', id, { title: lesson.title_es });
    return { ok: true };
});
route('DELETE', '/api/admin/lessons/:id', ({ id }) => {
    const user = authorize('catalog');
    const data = load();
    const lesson = data.lessons.find((item) => item.id === id) ?? notFound('Clase no encontrada.');
    const rest = lessonsOf(data, lesson.course_id).filter((item) => item.id !== id).map((item) => item.id);
    if (data.courses.find((course) => course.id === lesson.course_id)?.status === 'published' && !rest.length) conflict('Un curso publicado necesita al menos una clase.');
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

// Archivos: en la demostración no se sube nada (no hay dónde guardarlo).
const NO_UPLOADS = 'En la versión de demostración no se suben archivos. Con el servidor local o en producción, sí.';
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
    return [...counts.values()].sort((a, b) => a.section.localeCompare(b.section) || a.name.localeCompare(b.name, 'es'));
}
const folderName = (value, field = 'folder') => {
    const name = text(value, field, { max: 40 }).replace(/\s+/g, ' ');
    if (name && !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) fail(400, 'La carpeta solo admite letras, números, espacios y guiones, y debe empezar con letra o número.', field);
    return name;
};
const folderSection = (value) => (['image', 'logo'].includes(value) ? value : fail(400, '«section» debe ser uno de: image, logo.', 'section'));

// En la demostración los archivos del sitio ya vienen en la lista de ejemplo.
route('GET', '/api/admin/media', () => { authorize('catalog'); const data = load(); return { media: data.media, folders: folderList(data) }; });
route('DELETE', '/api/admin/media', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('POST', '/api/admin/uploads/image', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('POST', '/api/admin/uploads/video', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });
route('POST', '/api/admin/uploads/video/abort', () => ({ ok: true }));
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
route('DELETE', '/api/admin/lessons/:id/files/:fileId', () => { authorize('catalog'); return fail(400, NO_UPLOADS); });

// Escuelas y rutas
route('GET', '/api/admin/schools', () => {
    authorize('catalog');
    const data = load();
    const order = (a, b) => a.position - b.position || a.title_es.localeCompare(b.title_es);
    return { schools: [...data.schools].sort(order).map((school) => ({ ...school, course_count: data.courses.filter((course) => course.topic === school.topic).length })), paths: [...data.paths].sort(order) };
});
const schoolInput = (body) => {
    const title_es = text(body.title_es, 'title_es', { required: true, min: 3, max: 160 });
    return { topic: slug(body.topic, 'topic'), title_es, title_en: text(body.title_en, 'title_en') || title_es, description_es: text(body.description_es, 'description_es', { max: 1000 }), description_en: text(body.description_en, 'description_en', { max: 1000 }), image: body.image || 'forest', color: body.color || 'lime', shape: body.shape || 'compass', position: integer(body.position ?? 0, 'position') };
};
const saveSchool = ({ id }, body) => {
    const user = authorize('catalog');
    const data = load();
    const input = schoolInput(body);
    if (id) {
        const school = data.schools.find((item) => item.id === id) ?? notFound('Escuela no encontrada.');
        if (data.schools.some((item) => item.topic === input.topic && item.id !== id)) conflict('Otra escuela ya usa ese tema.');
        for (const course of data.courses) if (course.topic === school.topic) course.topic = input.topic;
        Object.assign(school, input);
        commit(user, 'school.update', id, { title: input.title_es });
        return { ok: true };
    }
    const newSchool = slug(body.id);
    if (data.schools.some((item) => item.id === newSchool || item.topic === input.topic)) conflict('Ya existe una escuela con ese identificador o tema.');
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
const savePath = ({ id: existing }, body) => {
    const user = authorize('catalog');
    const data = load();
    const id = existing ?? slug(body.id);
    const title_es = text(body.title_es, 'title_es', { required: true, min: 3, max: 160 });
    const list = (value) => (Array.isArray(value) ? [...new Set(value.map(String))] : []);
    const input = { school_id: body.school_id || null, title_es, title_en: text(body.title_en, 'title_en') || title_es, description_es: text(body.description_es, 'description_es', { max: 1000 }), description_en: text(body.description_en, 'description_en', { max: 1000 }), requires: list(body.requires).filter((item) => item !== id), course_ids: list(body.course_ids), position: integer(body.position ?? 0, 'position') };
    if (existing) {
        Object.assign(data.paths.find((item) => item.id === id) ?? notFound('Ruta no encontrada.'), input);
        commit(user, 'path.update', id, { title: title_es });
        return { ok: true };
    }
    if (data.paths.some((item) => item.id === id)) conflict('Ya existe una ruta con ese identificador.');
    data.paths.push({ id, ...input });
    commit(user, 'path.create', id, { title: title_es });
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

// Cupones
// Interesados («Avísame»)
const leadRows = (data) => [...(data.leads ?? [])].sort(byDate('created_at')).map((lead) => ({
    ...lead,
    course_title: data.courses.find((course) => course.id === lead.course_id)?.title_es ?? lead.course_id,
    enrolled: data.enrollments.some((row) => row.course_id === lead.course_id && (row.user_id === lead.user_id || data.users.find((user) => user.id === row.user_id)?.email === lead.email))
}));
route('GET', '/api/admin/leads', () => { authorize('leads'); return { leads: leadRows(load()) }; });
route('DELETE', '/api/admin/leads/:id', ({ id }) => {
    const user = authorize('leads');
    const data = load();
    if (!(data.leads ?? []).some((lead) => String(lead.id) === id)) notFound('Interesado no encontrado.');
    data.leads = data.leads.filter((lead) => String(lead.id) !== id);
    commit(user, 'lead.delete', id);
    return { ok: true };
});

route('GET', '/api/admin/coupons', () => { authorize('sales'); return { coupons: [...load().coupons].sort(byDate('created_at')) }; });
const couponInput = (body) => {
    if (!['percent', 'amount'].includes(body.kind)) fail(400, '«kind» debe ser percent o amount.', 'kind');
    const value = body.kind === 'percent' ? integer(body.value, 'value', { min: 1, max: 100 }) : price(body.value);
    if (!value) fail(400, 'El descuento debe ser mayor que cero.', 'value');
    return { kind: body.kind, value, label_es: text(body.label_es, 'label_es', { max: 120 }), label_en: text(body.label_en, 'label_en', { max: 120 }), active: body.active === false ? 0 : 1, max_uses: integer(body.max_uses, 'max_uses', { min: 1, max: 1000000, nullable: true }), expires_at: body.expires_at || null };
};
const saveCoupon = ({ code }, body) => {
    const user = authorize('sales');
    const data = load();
    const input = couponInput(body);
    if (code) {
        Object.assign(data.coupons.find((item) => item.code === code) ?? notFound('Cupón no encontrado.'), input);
        commit(user, 'coupon.update', code, input);
        return { ok: true };
    }
    const newCode = text(body.code, 'code', { required: true, min: 3, max: 40 }).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]+$/.test(newCode)) fail(400, 'El código solo admite letras, números, guiones y guion bajo.', 'code');
    if (data.coupons.some((item) => item.code === newCode)) conflict('Ese código ya existe.');
    data.coupons.push({ code: newCode, used: 0, created_at: now(), ...input });
    commit(user, 'coupon.create', newCode, input);
    return { code: newCode };
};
route('POST', '/api/admin/coupons', saveCoupon);
route('PUT', '/api/admin/coupons/:code', saveCoupon);
route('DELETE', '/api/admin/coupons/:code', ({ code }) => {
    const user = authorize('sales');
    const data = load();
    if (data.orders.some((order) => order.coupon_code === code)) {
        const coupon = data.coupons.find((item) => item.code === code);
        if (coupon) coupon.active = 0;
        commit(user, 'coupon.disable', code);
        return { ok: true, disabled: true };
    }
    data.coupons = data.coupons.filter((item) => item.code !== code);
    commit(user, 'coupon.delete', code);
    return { ok: true };
});

// Convenios de becas (mismas reglas que server/src/requests/sales.js → agreementRequest).
const agreementRow = (data, agreement) => ({ ...agreement, active: Boolean(agreement.active), used: (data.agreement_redemptions ?? []).filter((row) => row.agreement_id === agreement.id).length });
const agreementInput = (data, body) => {
    const courses = Array.isArray(body.courses) ? [...new Set(body.courses.map(String))] : [];
    if (courses.some((id) => !data.courses.some((course) => course.id === id))) fail(400, 'La lista de cursos no es válida.', 'courses');
    const seats = Number(body.seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 10000) fail(400, 'Escribe cuántas becas da el convenio (de 1 a 10 000).', 'seats');
    return { institution: text(body.institution, 'institution', { required: true, min: 2, max: 120 }), contact: text(body.contact, 'contact', { max: 200 }) || null, courses, seats, active: body.active === false ? 0 : 1, expires_at: body.expires_at || null, notes: text(body.notes, 'notes', { max: 1000 }) || null };
};
route('GET', '/api/admin/agreements', () => { authorize('sales'); const data = load(); return { agreements: [...(data.agreements ?? [])].sort(byDate('created_at')).map((item) => agreementRow(data, item)) }; });
route('GET', '/api/admin/agreements/:id', ({ id }) => {
    authorize('sales');
    const data = load();
    const agreement = (data.agreements ?? []).find((item) => item.id === id) ?? notFound('Convenio no encontrado.');
    const redemptions = (data.agreement_redemptions ?? []).filter((row) => row.agreement_id === id).map((row) => {
        const person = userName(data, row.user_id);
        return { ...row, full_name: person?.full_name ?? '', email: person?.email ?? '', course_title: data.courses.find((course) => course.id === row.course_id)?.title_es ?? row.course_id };
    });
    return { agreement: agreementRow(data, agreement), redemptions };
});
const saveAgreement = ({ id }, body) => {
    const user = authorize('sales');
    const data = load();
    data.agreements ??= [];
    const input = agreementInput(data, body);
    if (id) {
        Object.assign(data.agreements.find((item) => item.id === id) ?? notFound('Convenio no encontrado.'), input);
        commit(user, 'agreement.update', id, input);
        return { ok: true };
    }
    let code = text(body.code, 'code', { max: 40 }).toUpperCase().replace(/\s+/g, '');
    if (code && (code.length < 4 || !/^[A-Z0-9_-]+$/.test(code))) fail(400, 'El código debe tener al menos 4 letras o números (se admiten guiones).', 'code');
    if (code && data.agreements.some((item) => item.code === code)) conflict('Ese código ya existe.');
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
    const agreement = (data.agreements ?? []).find((item) => item.id === id) ?? notFound('Convenio no encontrado.');
    if (agreementRow(data, agreement).used) {
        agreement.active = 0;
        commit(user, 'agreement.disable', id);
        return { ok: true, disabled: true };
    }
    data.agreements = data.agreements.filter((item) => item.id !== id);
    commit(user, 'agreement.delete', id);
    return { ok: true };
});
route('PUT', '/api/admin/certificates/:folio', () => { authorize('users'); notFound('Certificado no encontrado.'); });

// Pedidos
route('GET', '/api/admin/orders', (params, body, query) => {
    authorize('sales');
    const data = load();
    const q = query.get('q') ?? '';
    const status = query.get('status') ?? '';
    const rows = [...data.orders].sort(byDate('created_at')).map((order) => orderRow(data, order)).filter((order) => (!status || order.status === status) && matches(q, order.id, order.email, order.full_name));
    const result = paginate(rows, page(query));
    return { orders: result.rows, total: result.total, page: result.page, pageSize: result.pageSize };
});
// Ingresos para el Excel (mismas reglas que SalesController.income en el servidor).
route('GET', '/api/admin/income', (params, body, query) => {
    const user = authorize('sales');
    const data = load();
    const read = (name) => {
        const value = (query.get(name) ?? '').trim();
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, 'Escribe la fecha como año-mes-día, por ejemplo 2026-01-31.', name);
        return value || null;
    };
    const from = read('from');
    const to = read('to');
    if (from && to && from > to) fail(400, 'La fecha «desde» no puede ser después de «hasta».', 'from');
    const before = to && new Date(Date.parse(`${to}T00:00:00Z`) + 86400000).toISOString();
    const orders = data.orders
        .filter((order) => ['paid', 'refunded'].includes(order.status) && order.paid_at && (!from || order.paid_at >= `${from}T00:00:00.000Z`) && (!before || order.paid_at < before))
        .sort((a, b) => a.paid_at.localeCompare(b.paid_at) || a.id.localeCompare(b.id))
        .map((order) => {
            const buyer = userName(data, order.user_id);
            return { id: order.id, status: order.status, provider: order.provider, currency: order.currency, created_at: order.created_at, paid_at: order.paid_at, refunded_at: order.refunded_at, coupon_code: order.coupon_code,
                full_name: buyer?.full_name ?? '—', email: buyer?.email ?? '—', buyer_country: buyer?.country ?? null, subtotal: order.subtotal, discount: order.discount, total: order.total,
                items: order.items.map(({ course_id, title, price }) => ({ course_id, title, price })) };
        });
    commit(user, 'export', 'income', { rows: orders.length, from, to });
    return { from, to, orders };
});
route('GET', '/api/admin/orders/:id', ({ id }) => {
    authorize('sales');
    const data = load();
    const order = data.orders.find((item) => item.id === id) ?? notFound('Pedido no encontrado.');
    const buyer = userName(data, order.user_id);
    return { order: { ...orderRow(data, order), buyer_name: buyer?.full_name, buyer_email: buyer?.email }, items: order.items };
});
route('POST', '/api/admin/orders/:id/refund', ({ id }, body) => {
    const user = authorize('sales');
    const data = load();
    const order = data.orders.find((item) => item.id === id) ?? notFound('Pedido no encontrado.');
    if (order.status !== 'paid') conflict('Solo se pueden reembolsar pedidos pagados.');
    order.status = 'refunded';
    order.refunded_at = now();
    if (body.note) order.note = text(body.note, 'note', { max: 500 });
    if (body.revoke !== false) data.enrollments = data.enrollments.filter((row) => !(row.order_id === id && row.source === 'purchase'));
    commit(user, 'order.refund', id, { revoke: body.revoke !== false });
    return { ok: true, paypalRefund: null };
});

// Personas
const otherActiveAdmins = (data, id) => data.users.filter((user) => user.role === 'admin' && user.status === 'active' && user.id !== id).length;
const demoLink = () => `${location.origin}${location.pathname.replace(/admin(\.html)?$/, '')}login.html?restablecer=enlace-de-demostracion`;

route('GET', '/api/admin/users', (params, body, query) => {
    authorize('users');
    const data = load();
    const q = query.get('q') ?? '';
    const role = query.get('role') ?? '';
    const rows = [...data.users].sort(byDate('created_at')).filter((user) => (!role || user.role === role) && matches(q, user.email, user.full_name, user.phone ?? '')).map((user) => userRow(data, user));
    const result = paginate(rows, page(query));
    return { users: result.rows, total: result.total, page: result.page, pageSize: result.pageSize };
});
route('GET', '/api/admin/users/:id', ({ id }) => {
    authorize('users');
    const data = load();
    const user = data.users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
    return {
        user: userRow(data, user),
        enrollments: data.enrollments.filter((row) => row.user_id === id).map((row) => ({ ...row, title: data.courses.find((course) => course.id === row.course_id)?.title_es ?? row.course_id, granted_by_name: userName(data, row.granted_by)?.full_name ?? null })),
        orders: data.orders.filter((order) => order.user_id === id).sort(byDate('created_at')),
        sessions: [], progress: [],
        feedback: data.feedback.filter((item) => item.user_id === id).map((item) => ({ ...item, message: item.message.slice(0, 140) })),
        credits: creditsOf(data, id),
        // En la demostración nadie entra con Google, Microsoft o Apple.
        identities: [],
        // Los certificados de la demostración viven en el navegador de cada estudiante, no aquí.
        certificates: [],
        scholarships: (data.agreement_redemptions ?? []).filter((row) => row.user_id === id).map((row) => {
            const agreement = data.agreements.find((item) => item.id === row.agreement_id);
            return { ...row, institution: agreement?.institution ?? '', code: agreement?.code ?? '' };
        })
    };
});
// Créditos (igual que RewardService.adminSummary y adjustCredits del servidor).
function creditsOf(data, id) {
    const rows = (data.credits ?? []).filter((row) => row.user_id === id);
    return {
        balance: rows.reduce((sum, row) => sum + row.amount, 0), code: null, invited: 0, rewarded: 0, referredBy: null,
        history: [...rows].sort(byDate('created_at')).slice(0, 50).map((row) => ({ id: row.id, amount: row.amount, reason: row.reason, reference: row.reference, order: null, note: row.note, date: row.created_at }))
    };
}
route('POST', '/api/admin/users/:id/credits', ({ id }, body) => {
    const admin = authorize('users');
    const data = load();
    if (!data.users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    const amount = integer(body.amount, 'amount', { min: -100000, max: 100000 });
    if (amount === 0) fail(400, 'Escribe cuántos créditos sumar o restar.', 'amount');
    const note = text(body.note, 'note', { required: true, min: 3, max: 200 });
    data.credits ??= [];
    data.credits.push({ id: newId('c'), user_id: id, amount, reason: 'admin', reference: newId('r'), note, created_by: admin.id, created_at: now() });
    commit(admin, 'credits.adjust', id, { amount, note });
    return { balance: creditsOf(data, id).balance };
});
// Datos de la cuenta (igual que requests/people.js del servidor).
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
function educationLevel(value) {
    if (value === undefined || value === null || value === '') return null;
    if (!EDUCATION_LEVELS.includes(value)) fail(400, `«education» debe ser uno de: ${EDUCATION_LEVELS.join(', ')}.`, 'education');
    return value;
}
const personName = (first, last) => `${first} ${last}`.trim();

route('POST', '/api/admin/users', (params, body) => {
    const admin = authorize('users');
    const data = load();
    const address = email(body.email);
    if (data.users.some((user) => user.email === address)) conflict('Ya existe una cuenta con ese correo.');
    const first = text(body.firstName, 'firstName', { required: true, min: 2, max: 60 });
    const last = text(body.lastName, 'lastName', { required: true, min: 2, max: 80 });
    const user = {
        id: newId('u'), email: address, full_name: personName(first, last), first_name: first, last_name: last, role: ['student', 'editor', 'admin'].includes(body.role) ? body.role : 'student',
        status: 'active', country: countryCode(body.country), phone: phoneNumber(body.phone), profession: text(body.profession, 'profession', { max: 80 }) || null,
        education_level: educationLevel(body.education), marketing_opt_in: 0, created_at: now(), last_login_at: null
    };
    data.users.push(user);
    commit(admin, 'user.create', user.id, { email: address, role: user.role });
    return { id: user.id, resetLink: demoLink() };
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
        full_name: personName(first, last), first_name: first, last_name: last, email: email(body.email ?? user.email), role: body.role ?? user.role, status: body.status ?? user.status,
        country: keep('country', user.country, countryCode), phone: keep('phone', user.phone, phoneNumber),
        profession: keep('profession', user.profession, (value) => text(value, 'profession', { max: 80 }) || null), education_level: keep('education', user.education_level, educationLevel),
        marketing_opt_in: marketing, ...(marketing !== (user.marketing_opt_in ? 1 : 0) ? { marketing_updated_at: now() } : {})
    };
    if (id === admin.id && (next.role !== 'admin' || next.status !== 'active')) fail(403, 'No puedes quitarte el rol de administrador ni desactivar tu propia cuenta.');
    if (user.role === 'admin' && (next.role !== 'admin' || next.status !== 'active') && !otherActiveAdmins(data, id)) conflict('Debe quedar al menos un administrador activo.');
    if (data.users.some((item) => item.email === next.email && item.id !== id)) conflict('Otra cuenta ya usa ese correo.');
    Object.assign(user, next);
    commit(admin, 'user.update', id, next);
    return { ok: true };
});
route('DELETE', '/api/admin/users/:id', ({ id }) => {
    const admin = authorize('users');
    const data = load();
    if (id === admin.id) fail(403, 'No puedes borrar tu propia cuenta.');
    const user = data.users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
    if (Object.values(DEMO_ACCOUNTS).some((account) => account.id === id)) fail(403, 'Las cuentas de demostración del panel no se borran.');
    if (user.role === 'admin' && !otherActiveAdmins(data, id)) conflict('Debe quedar al menos un administrador activo.');
    if (data.orders.some((order) => order.user_id === id)) conflict('Esta persona tiene pedidos registrados. Desactiva la cuenta en lugar de borrarla.');
    data.users = data.users.filter((item) => item.id !== id);
    data.enrollments = data.enrollments.filter((row) => row.user_id !== id);
    commit(admin, 'user.delete', id, { email: user.email });
    return { ok: true };
});
route('POST', '/api/admin/users/:id/enrollments', ({ id }, body) => {
    const admin = authorize('users');
    const data = load();
    if (!data.courses.some((course) => course.id === body.course)) notFound('Curso no encontrado.');
    if (!data.users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    if (data.enrollments.some((row) => row.user_id === id && row.course_id === body.course)) conflict('Esta persona ya tiene acceso a ese curso.');
    const source = ['admin', 'scholarship', 'free'].includes(body.source) ? body.source : 'admin';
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
route('POST', '/api/admin/users/:id/sessions/revoke', ({ id }) => { const admin = authorize('users'); commit(admin, 'user.sessions.revoke', id); return { ok: true }; });
route('POST', '/api/admin/users/:id/reset-link', ({ id }) => {
    const admin = authorize('users');
    if (!load().users.some((user) => user.id === id)) notFound('Persona no encontrada.');
    commit(admin, 'user.reset_link', id);
    return { resetLink: demoLink(), expiresInHours: 72 };
});

// Mensajes
route('GET', '/api/admin/feedback', (params, body, query) => {
    authorize('feedback');
    const status = query.get('status') ?? '';
    const rows = [...load().feedback].sort(byDate('created_at')).filter((item) => !status || item.status === status);
    const result = paginate(rows, page(query));
    return { feedback: result.rows, total: result.total, page: result.page, pageSize: result.pageSize };
});
route('PUT', '/api/admin/feedback/:id', ({ id }, body) => {
    const user = authorize('feedback');
    const item = load().feedback.find((entry) => entry.id === id) ?? notFound('Mensaje no encontrado.');
    if (!['new', 'read', 'resolved'].includes(body.status)) fail(400, '«status» no es válido.', 'status');
    Object.assign(item, { status: body.status, admin_note: text(body.admin_note, 'admin_note', { max: 2000 }) || null });
    commit(user, 'feedback.update', id, { status: body.status });
    return { ok: true };
});
route('DELETE', '/api/admin/feedback/:id', ({ id }) => {
    const user = authorize('feedback');
    const data = load();
    if (!data.feedback.some((entry) => entry.id === id)) notFound('Mensaje no encontrado.');
    data.feedback = data.feedback.filter((entry) => entry.id !== id);
    commit(user, 'feedback.delete', id);
    return { ok: true };
});

// Ajustes
route('GET', '/api/admin/settings', () => {
    authorize('settings');
    return { settings: load().settings, defaults: {}, paypal: { enabled: false, env: 'sandbox', webhook: false }, demoPayments: false, environment: 'demo' };
});
route('PUT', '/api/admin/settings/:key', ({ key }, body) => {
    const user = authorize('settings');
    const data = load();
    if (!(key in data.settings) && key !== 'rewards') notFound('Ajuste no encontrado.');
    if (key === 'rewards') {
        // Igual que settingRequests.rewards del servidor.
        const value = body.value ?? {};
        body.value = { enabled: value.enabled === true, creditCents: integer(value.creditCents, 'creditCents', { min: 1, max: 100 }), maxPercent: integer(value.maxPercent, 'maxPercent', { min: 0, max: 100 }) };
        for (const name of ['profile', 'lesson', 'course', 'streak', 'review', 'referrer', 'referred']) body.value[name] = integer(value[name], name, { min: 0, max: 100000 });
        body.value.purchasePercent = integer(value.purchasePercent, 'purchasePercent', { min: 0, max: 50 });
    }
    if (key === 'access') body.value = { freePreviewLessons: integer(body.value?.freePreviewLessons, 'freePreviewLessons', { min: 0, max: 50 }) };
    if (key === 'salesPage' && !data.paths.some((path) => path.id === body.value?.path)) fail(400, 'La ruta de la portada no existe.', 'path');
    if (key === 'salesPage') {
        // Igual que el servidor: el video de presentación es público y nunca puede ser una clase de pago.
        const video = String(body.value?.introVideo ?? '').trim();
        if (video && !/^\.\/media\/[a-z]+(?:-[a-z]+)*\.mp4$/.test(video)) fail(400, 'El video de presentación debe ser ./media/ y un nombre con solo letras y guiones, por ejemplo ./media/presentacion-solara.mp4. Déjalo vacío si todavía no está.', 'introVideo');
        body.value = { ...body.value, introVideo: video };
    }
    data.settings[key] = body.value;
    commit(user, 'settings.update', key, body.value);
    return { ok: true, value: body.value };
});

// Registro
route('GET', '/api/admin/audit', (params, body, query) => {
    authorize('audit');
    const result = paginate(load().audit, page(query));
    return { entries: result.rows, page: result.page, pageSize: result.pageSize };
});

// ---------- Entrada ----------

export async function demoRequest(method, path, body) {
    const url = new URL(path, location.origin);
    for (const item of routes) {
        if (item.method !== method) continue;
        const found = item.regex.exec(url.pathname);
        if (!found) continue;
        const params = Object.fromEntries(item.keys.map((key, index) => [key, decodeURIComponent(found[index + 1])]));
        // Copia: así la vista nunca modifica los datos guardados por accidente.
        return structuredClone(item.handler(params, body ?? {}, url.searchParams));
    }
    return fail(404, 'Ruta no disponible en la versión de demostración.');
}

// Exportaciones CSV en la demostración: se arman en el navegador con los mismos datos de ejemplo.
export function demoCsv(kind) {
    const user = sessionUser();
    const data = load();
    const tables = {
        users: ['users', () => data.users.map((user) => ({
            id: user.id, email: user.email, full_name: user.full_name, first_name: user.first_name ?? null, last_name: user.last_name ?? null, role: user.role, status: user.status,
            country: user.country, phone: user.phone ?? null, profession: user.profession ?? null, education_level: user.education_level ?? null, marketing_opt_in: user.marketing_opt_in ?? 0,
            terms_version: user.terms_version ?? null, terms_accepted_at: user.terms_accepted_at ?? null, adult_confirmed_at: user.adult_confirmed_at ?? null,
            created_at: user.created_at, last_login_at: user.last_login_at
        }))],
        orders: ['sales', () => data.orders.map((order) => ({ id: order.id, status: order.status, provider: order.provider, email: userName(data, order.user_id)?.email, subtotal: order.subtotal, discount: order.discount, total: order.total, currency: order.currency, coupon_code: order.coupon_code, created_at: order.created_at, paid_at: order.paid_at, courses: order.items.map((item) => item.course_id).join(' ') }))],
        leads: ['leads', () => leadRows(data).map((lead) => ({ Fecha: lead.created_at, Nombre: lead.name, Correo: lead.email, 'Teléfono': lead.phone, Curso: lead.course_title, 'Identificador del curso': lead.course_id, Idioma: lead.language === 'en' ? 'Inglés' : 'Español', 'Tiene cuenta': lead.user_id ? 'Sí' : 'No', 'Aceptó que lo contacten': lead.consent_at }))],
        feedback: ['feedback', () => data.feedback.map(({ created_at, kind: type, status, topic, name, email: mail, page: from, message, admin_note }) => ({ created_at, kind: type, status, topic, name, email: mail, page: from, message, admin_note }))]
    };
    const [ability, rows] = tables[kind];
    if (!ABILITIES[ability](user)) return '#';
    const list = rows();
    const cell = (value) => {
        let result = value === null || value === undefined ? '' : String(value);
        if (/^[=+\-@\t\r]/.test(result)) result = `'${result}`;
        return /[",\n\r;]/.test(result) ? `"${result.replace(/"/g, '""')}"` : result;
    };
    const columns = list.length ? Object.keys(list[0]) : [];
    const csv = `﻿${[columns.join(','), ...list.map((row) => columns.map((column) => cell(row[column])).join(','))].join('\r\n')}`;
    return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
}

export { startSession };
