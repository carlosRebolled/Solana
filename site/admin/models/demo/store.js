// Datos del panel en la versión de demostración (GitHub Pages, sin servidor). Se arman a partir del
// catálogo de site/js/data.js más algunas personas, pedidos y mensajes de ejemplo, y se guardan SOLO en
// este navegador (localStorage). Nunca se envían a ningún lado ni tocan datos reales.
import * as site from '../../../js/data.js';
import { staticPosts } from '../../../js/posts.js';

const DATA_KEY = 'solara-demo-admin-data';
const SESSION_KEY = 'solara-demo-admin-session';
// Subir la versión vuelve a crear los datos de ejemplo guardados en el navegador.
const VERSION = 4;

// Cuentas de demostración del panel. No tienen contraseña: se entra con los botones de la página
// de acceso, y solo existen en la versión de demostración.
export const DEMO_ACCOUNTS = {
    admin: { id: 'demo-admin', email: 'admin@demo.solara', full_name: 'Administración de demostración', role: 'admin' },
    editor: { id: 'demo-editor', email: 'colaborador@demo.solara', full_name: 'Colaboración de demostración', role: 'editor' }
};

const now = () => new Date().toISOString();
const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();

function seed() {
    const courses = site.courses.map((course, index) => {
        const english = site.englishCourses[course.id] ?? [course.title, course.description];
        return {
            // Early Bird: precio anticipado (el de hoy) y regular; ver site/js/course-sale.js.
            id: course.id, topic: course.topic, status: course.sale?.status ?? (course.sample ? 'published' : 'coming_soon'),
            level: course.level ?? null, price: course.sale?.price ?? course.regularPrice ?? course.price ?? null, image: course.image,
            early_price: course.sale ? course.sale.early_price ?? null : course.state === 'presale' ? course.price : null,
            launch_date: course.sale ? course.sale.launch_date ?? null : course.launchDate ?? null,
            title_es: course.title, title_en: english[0], description_es: course.description, description_en: english[1],
            audience_es: course.audience?.[0] ?? '', audience_en: course.audience?.[1] ?? '',
            wave: course.wave ?? null, position: course.sale || course.sample ? index : 100 + (course.number ?? index)
        };
    });
    const lessons = site.courses.flatMap((course) => course.lessons.map(([title, summary], index) => {
        const english = site.englishCourses[course.id]?.[2]?.[index] ?? [title, summary];
        return {
            id: `${course.id}-${index + 1}`, course_id: course.id, position: index + 1,
            title_es: title, title_en: english[0], summary_es: summary, summary_en: english[1],
            video_key: course.sale || course.sample ? `static:${course.id}-${index + 1}.mp4` : null, duration_s: course.sale || course.sample ? 12 : null, is_preview: 0
        };
    }));
    const published = courses.filter((course) => course.status === 'published').map((course) => course.id);
    const users = [
        { ...DEMO_ACCOUNTS.admin, status: 'active', country: 'CR', created_at: daysAgo(90), last_login_at: now() },
        { ...DEMO_ACCOUNTS.editor, status: 'active', country: 'CR', created_at: daysAgo(60), last_login_at: daysAgo(2) },
        { id: 'demo-u1', email: 'ana.mora@ejemplo.test', full_name: 'Ana Mora', role: 'student', status: 'active', country: 'CR', created_at: daysAgo(21), last_login_at: daysAgo(1) },
        { id: 'demo-u2', email: 'luis.vargas@ejemplo.test', full_name: 'Luis Vargas', role: 'student', status: 'active', country: 'MX', created_at: daysAgo(14), last_login_at: daysAgo(3) },
        { id: 'demo-u3', email: 'sofia.rojas@ejemplo.test', full_name: 'Sofía Rojas', role: 'student', status: 'active', country: 'CO', created_at: daysAgo(6), last_login_at: daysAgo(6) },
        { id: 'demo-u4', email: 'diego.solis@ejemplo.test', full_name: 'Diego Solís', role: 'student', status: 'disabled', country: 'CR', created_at: daysAgo(40), last_login_at: daysAgo(30) }
    ];
    const course = (id) => courses.find((item) => item.id === id);
    const order = (id, userId, ids, { status = 'paid', coupon = null, discount = 0, days }) => {
        const subtotal = ids.reduce((sum, courseId) => sum + course(courseId).price, 0);
        return {
            id, user_id: userId, status, provider: 'demo', currency: 'USD', coupon_code: coupon, subtotal, discount, total: subtotal - discount,
            created_at: daysAgo(days), paid_at: status === 'pending' ? null : daysAgo(days), refunded_at: null, note: null,
            items: ids.map((courseId) => ({ course_id: courseId, title: course(courseId).title_es, price: course(courseId).price }))
        };
    };
    const orders = [
        order('DEMO-1001', 'demo-u1', published.slice(0, 2), { coupon: 'BIENVENIDA10', discount: 7.8, days: 20 }),
        order('DEMO-1002', 'demo-u2', published.slice(0, 1), { days: 12 }),
        order('DEMO-1003', 'demo-u3', published.slice(1, 2), { status: 'pending', days: 5 })
    ];
    const enrollments = orders.filter((item) => item.status === 'paid').flatMap((item) => item.items.map((line) => ({ user_id: item.user_id, course_id: line.course_id, source: 'purchase', order_id: item.id, granted_by: null, granted_at: item.paid_at })));
    enrollments.push({ user_id: 'demo-u3', course_id: published[2] ?? published[0], source: 'scholarship', order_id: null, granted_by: 'demo-admin', granted_at: daysAgo(4) });
    return {
        version: VERSION,
        courses, lessons, users, orders, enrollments,
        schools: site.schools.map((school, position) => ({ id: school.id, topic: school.topic, title_es: school.title[0], title_en: school.title[1], description_es: school.description[0], description_en: school.description[1], image: school.image, color: school.color, shape: school.shape, position })),
        paths: site.paths.map((path, position) => ({ id: path.id, school_id: path.school ?? null, title_es: path.title[0], title_en: path.title[1], description_es: path.description[0], description_en: path.description[1], requires: [...(path.requires ?? [])], course_ids: [...path.courses], position })),
        coupons: site.discountCodes.map((coupon) => ({ code: coupon.code, kind: coupon.percent ? 'percent' : 'amount', value: coupon.percent ?? coupon.amount, label_es: coupon.label[0], label_en: coupon.label[1], active: 1, max_uses: null, used: coupon.code === 'BIENVENIDA10' ? 1 : 0, expires_at: null, created_at: daysAgo(30) })),
        feedback: [
            { id: 'demo-f1', kind: 'pregunta', topic: 'Pagos', reference: null, message: '¿Puedo pagar un curso para todo mi equipo de guías?', name: 'Laura Pérez', email: 'laura@ejemplo.test', page: '/pago.html', status: 'new', admin_note: null, user_id: null, created_at: daysAgo(1) },
            { id: 'demo-f2', kind: 'comentario', topic: 'Clases', reference: published[0], message: 'Me gustó mucho la primera clase. ¿Cuándo salen las demás?', name: 'Ana Mora', email: 'ana.mora@ejemplo.test', page: '/clase.html', status: 'read', admin_note: 'Responder cuando haya fecha de la ola B.', user_id: 'demo-u1', created_at: daysAgo(3) },
            { id: 'demo-f3', kind: 'ayuda', topic: 'Acceso', reference: null, message: 'No me llega el correo para cambiar la contraseña.', name: 'Luis Vargas', email: 'luis.vargas@ejemplo.test', page: '/login.html', status: 'resolved', admin_note: 'Se le generó un enlace desde Personas.', user_id: 'demo-u2', created_at: daysAgo(9) }
        ],
        posts: staticPosts.map((post, index) => ({
            id: post.id, status: 'published', topic: post.topic, image: post.image, course_id: post.course ?? null,
            title_es: post.es[0], title_en: post.en[0], excerpt_es: post.es[1], excerpt_en: post.en[1],
            body_es: post.es[2], body_en: post.en[2],
            author_id: index % 2 ? 'demo-editor' : 'demo-admin', published_at: `${post.date}T14:00:00.000Z`, created_at: `${post.date}T14:00:00.000Z`, updated_at: `${post.date}T14:00:00.000Z`
        })),
        // Interesados de ejemplo («Avísame»).
        leads: [
            { id: 1, course_id: 'sendero', name: 'Valeria Solís', email: 'valeria.solis@ejemplo.test', phone: '+506 8800-1234', language: 'es', user_id: null, consent_at: daysAgo(2), created_at: daysAgo(2), updated_at: daysAgo(2) },
            { id: 2, course_id: 'biodiversidad', name: 'Luis Vargas', email: 'luis.vargas@ejemplo.test', phone: '', language: 'es', user_id: 'demo-u2', consent_at: daysAgo(6), created_at: daysAgo(6), updated_at: daysAgo(6) },
            { id: 3, course_id: 'sendero', name: 'Emma Clarke', email: 'emma.clarke@example.test', phone: '+1 555 010 2000', language: 'en', user_id: null, consent_at: daysAgo(11), created_at: daysAgo(11), updated_at: daysAgo(11) }
        ],
        media: [],
        settings: { salesPage: structuredClone(site.salesPage), contactInfo: structuredClone(site.contactInfo), access: structuredClone(site.access), discountContactEmail: '' },
        audit: [],
        nextId: 1
    };
}

let cache = null;

export function load() {
    if (cache) return cache;
    try {
        const saved = JSON.parse(localStorage.getItem(DATA_KEY));
        if (saved?.version === VERSION) cache = saved;
    } catch { /* datos dañados: se vuelven a crear */ }
    cache ??= seed();
    return cache;
}

export function save() {
    try { localStorage.setItem(DATA_KEY, JSON.stringify(cache)); } catch { /* sin almacenamiento: los cambios duran hasta recargar */ }
}

// Vuelve a los datos de ejemplo del principio.
export function reset() {
    cache = seed();
    save();
}

export const newId = (prefix) => {
    const data = load();
    data.nextId += 1;
    return `${prefix}-${Date.now().toString(36)}${data.nextId}`;
};

// ---------- Sesión de demostración ----------

export function sessionUser() {
    try {
        const role = localStorage.getItem(SESSION_KEY);
        return DEMO_ACCOUNTS[role] ? load().users.find((user) => user.id === DEMO_ACCOUNTS[role].id && user.status === 'active') ?? null : null;
    } catch {
        return null;
    }
}

export function startSession(role) {
    if (!DEMO_ACCOUNTS[role]) return;
    localStorage.setItem(SESSION_KEY, role);
}

export function endSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch { /* sin almacenamiento */ }
}
