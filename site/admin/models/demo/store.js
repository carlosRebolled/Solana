// Datos del panel en la versión de demostración (GitHub Pages, sin servidor). Se arman a partir del
// catálogo de site/js/data.js más algunas personas, pedidos y mensajes de ejemplo, y se guardan SOLO en
// este navegador (localStorage). Nunca se envían a ningún lado ni tocan datos reales.
//
// Los textos de ejemplo están en los dos idiomas del panel. Al cambiar de idioma cambian los que siguen tal como venían; lo
// que la persona escribió o cambió se conserva (ver `translate`).
import * as site from '../../../js/data.js';
import { staticPosts } from '../../../js/posts.js';
import { saleOf, schoolToday } from '../../../js/course-sale.js';
import { resetDemoWork } from '../../../js/demo-coursework.js';
import { resetDemoCalls } from '../../../js/demo-calls.js';
import { clearDemoLearning } from '../../../js/demo-learning.js';
import { lang } from '../../core/language.js';
import { SITE_FOLDERS } from '../../core/site-media.js';
import { plusDays, schoolMoment } from '../../../js/call-rules.js';

const DATA_KEY = 'solara-demo-admin-data';
const SESSION_KEY = 'solara-demo-admin-session';
// Subir la versión vuelve a crear los datos de ejemplo guardados en el navegador.
const VERSION = 17;

// Elige entre los dos textos de cada ejemplo. Los ejemplos se arman con esto y no con `tr` de core/language.js porque, al
// cambiar de idioma, hacen falta los dos juegos a la vez.
const speak = (language) => (es, en) => (language === 'en' ? en : es);

// Cuentas de demostración del panel. No tienen contraseña: se entra con los botones de la página
// de acceso, y solo existen en la versión de demostración.
export const DEMO_ACCOUNTS = {
    admin: { id: 'demo-admin', email: 'admin@demo.solara', role: 'admin' },
    editor: { id: 'demo-editor', email: 'colaborador@demo.solara', role: 'editor' }
};
const accountNames = (tr) => ({ admin: tr('Administración de demostración', 'Administrator Demo'), editor: tr('Colaboración de demostración', 'Collaborator Demo') });
// Lo que queda anotado como dirección de donde se hizo cada cambio.
const demoPlace = (tr) => tr('demostración', 'demo');
export const demoIp = () => demoPlace(speak(lang()));

const now = () => new Date().toISOString();
// Las fechas de ejemplo salen todas de la misma hora: así dos cosas creadas «el mismo día» no cambian de orden entre una carga y otra.
const LOADED = Date.now();
const daysAgo = (days) => new Date(LOADED - days * 864e5).toISOString();

// Estudiante de ejemplo registrado con las condiciones 1.0.
function student(id, email, first, last, country, { phone = null, profession = null, education = null, marketing = false, days, login }) {
    return {
        id, email, full_name: `${first} ${last}`, first_name: first, last_name: last, role: 'student', status: 'active', country, phone, profession, education_level: education,
        terms_version: '1.0', terms_accepted_at: daysAgo(days), adult_confirmed_at: daysAgo(days), marketing_opt_in: marketing ? 1 : 0, marketing_updated_at: daysAgo(days),
        created_at: daysAgo(days), last_login_at: daysAgo(login)
    };
}

function seed(tr) {
    const names = accountNames(tr);
    const courses = site.courses.map((course, index) => {
        const english = site.englishCourses[course.id] ?? [course.title, course.description];
        return {
            // Early Bird: precio anticipado (el de hoy) y regular; ver site/js/course-sale.js.
            id: course.id, topic: course.topic, status: course.sale?.status ?? (course.sample ? 'published' : 'coming_soon'),
            level: course.level ?? null, price: course.sale?.price ?? course.regularPrice ?? course.price ?? null, image: course.image,
            early_price: course.sale ? course.sale.early_price ?? null : course.state === 'presale' ? course.price : null,
            launch_date: course.sale ? course.sale.launch_date ?? null : course.launchDate ?? null,
            title_es: course.title, title_en: english[0], description_es: course.description, description_en: english[1],
            audience_es: course.audience?.[0] ?? '', audience_en: course.audience?.[1] ?? '', skills_es: course.skills?.[0] ?? '', skills_en: course.skills?.[1] ?? '',
            wave: course.wave ?? null, position: course.sale || course.sample ? index : 100 + (course.number ?? index), updated_at: daysAgo(30)
        };
    });
    const lessons = site.courses.flatMap((course) => course.lessons.map(([title, summary, guide = ''], index) => {
        const english = site.englishCourses[course.id]?.[2]?.[index] ?? [title, summary, ''];
        return {
            id: `${course.id}-${index + 1}`, course_id: course.id, position: index + 1,
            title_es: title, title_en: english[0], summary_es: summary, summary_en: english[1], guide_es: guide, guide_en: english[2] ?? '', files: [],
            video_key: course.sale || course.sample ? `static:${course.id}-${index + 1}.mp4` : null, duration_s: course.sale || course.sample ? 12 : null, is_preview: 0, updated_at: daysAgo(30)
        };
    }));
    const published = courses.filter((course) => course.status === 'published').map((course) => course.id);
    const first = courses.find((course) => course.id === published[0]);
    const users = [
        { ...DEMO_ACCOUNTS.admin, full_name: names.admin, status: 'active', country: 'CR', created_at: daysAgo(90), last_login_at: now() },
        { ...DEMO_ACCOUNTS.editor, full_name: names.editor, status: 'active', country: 'CR', created_at: daysAgo(60), last_login_at: daysAgo(2) },
        // Datos de ejemplo (correos .test y teléfonos inventados), con lo que se pide al registrarse.
        student('demo-u1', 'ana.mora@ejemplo.test', 'Ana', 'Mora Jiménez', 'CR', { phone: '+506 8000 0001', profession: tr('Bióloga', 'Biologist'), education: 'universitario', marketing: true, days: 21, login: 1 }),
        student('demo-u2', 'luis.vargas@ejemplo.test', 'Luis', 'Vargas', 'MX', { profession: tr('Guía de turismo', 'Tour guide'), education: 'tecnico', days: 14, login: 3 }),
        student('demo-u3', 'sofia.rojas@ejemplo.test', 'Sofía', 'Rojas', 'CO', { phone: '+57 300 000 0003', education: 'secundaria', marketing: true, days: 6, login: 6 }),
        { ...student('demo-u4', 'diego.solis@ejemplo.test', 'Diego', 'Solís', 'CR', { days: 40, login: 30 }), status: 'disabled' }
    ];
    // Pedidos de ejemplo, solo con cursos que hoy tienen precio y con la cuenta hecha: el cupón primero y después los
    // créditos, como al pagar.
    const priced = courses.filter((course) => saleOf(course).price);
    const cents = (value) => Math.round(value * 100) / 100;
    const order = (id, userId, list, { status = 'paid', coupon = null, credits = 0, days }) => {
        const items = list.map((course) => ({ course_id: course.id, title: course.title_es, price: saleOf(course).price }));
        const subtotal = items.reduce((sum, item) => sum + item.price, 0);
        const creditsValue = (credits * site.rewardRules.creditCents) / 100;
        const discount = cents((subtotal * (coupon?.percent ?? 0)) / 100 + creditsValue);
        return {
            id, user_id: userId, status, provider: 'demo', currency: 'USD', coupon_code: coupon?.code ?? null, subtotal, discount, credits_used: credits, credits_value: creditsValue, total: cents(subtotal - discount),
            created_at: daysAgo(days), paid_at: status === 'pending' ? null : daysAgo(days), refunded_at: null, note: null, terms_version: '1.0', terms_accepted_at: daysAgo(days), items
        };
    };
    const orders = [
        order('DEMO-1001', 'demo-u1', priced.slice(0, 2), { coupon: site.discountCodes.find((item) => item.code === 'BIENVENIDA10'), credits: 200, days: 20 }),
        order('DEMO-1002', 'demo-u2', priced.slice(0, 1), { days: 12 }),
        order('DEMO-1003', 'demo-u3', priced.slice(-1), { status: 'pending', days: 5 })
    ];
    const enrollments = orders.filter((item) => item.status === 'paid').flatMap((item) => item.items.map((line) => ({ user_id: item.user_id, course_id: line.course_id, source: 'purchase', order_id: item.id, granted_by: null, granted_at: item.paid_at })));
    enrollments.push({ user_id: 'demo-u3', course_id: published[2] ?? published[0], source: 'scholarship', order_id: null, granted_by: 'demo-admin', granted_at: daysAgo(4) });
    const draftTitle = tr('Qué anotar en una libreta de campo', 'What to write down in a field notebook');
    return {
        version: VERSION, language: tr('es', 'en'),
        courses, lessons, users, orders, enrollments,
        // Clases completadas de ejemplo: una persona ya vio la primera clase de su curso.
        progress: [{ user_id: 'demo-u2', lesson_id: `${priced[0]?.id}-1`, completed_at: daysAgo(3) }],
        // Convenio de ejemplo: la beca de «demo-u3» salió de aquí.
        agreements: [{ id: 'demo-a1', institution: tr('Colegio Humanístico (ejemplo)', 'Humanities High School (example)'), contact: null, code: 'BECA-DEMO24', courses: [], seats: 10, active: 1, expires_at: null, notes: tr('Convenio de ejemplo de la demostración.', 'Sample agreement for the demo.'), created_by: 'demo-admin', created_at: daysAgo(10) }],
        agreement_redemptions: [{ agreement_id: 'demo-a1', user_id: 'demo-u3', course_id: published[2] ?? published[0], redeemed_at: daysAgo(4) }],
        schools: site.schools.map((school, position) => ({ id: school.id, topic: school.topic, title_es: school.title[0], title_en: school.title[1], description_es: school.description[0], description_en: school.description[1], image: school.image, color: school.color, shape: school.shape, position })),
        paths: site.paths.map((path, position) => ({ id: path.id, school_id: path.school ?? null, title_es: path.title[0], title_en: path.title[1], description_es: path.description[0], description_en: path.description[1], final_assignment_id: path.final ?? null, requires: [...(path.requires ?? [])], course_ids: [...path.courses], position })),
        coupons: site.discountCodes.map((coupon) => ({ code: coupon.code, kind: coupon.percent ? 'percent' : 'amount', value: coupon.percent ?? coupon.amount, label_es: coupon.label[0], label_en: coupon.label[1], active: 1, max_uses: null, used: coupon.code === 'BIENVENIDA10' ? 1 : 0, expires_at: null, created_at: daysAgo(30) })),
        feedback: [
            { id: 'demo-f1', kind: 'pregunta', topic: tr('Pagos', 'Payments'), reference: null, message: tr('¿Puedo pagar un curso para todo mi equipo de guías?', 'Can I pay for a course for my whole team of guides?'), name: 'Laura Pérez', email: 'laura@ejemplo.test', page: '/checkout.html', status: 'new', admin_note: null, user_id: null, created_at: daysAgo(1) },
            { id: 'demo-f2', kind: 'comentario', topic: tr('Clases', 'Lessons'), reference: published[0], message: tr('Me gustó mucho la primera clase. ¿Cuándo salen las demás?', 'I really liked the first lesson. When will the others come out?'), name: 'Ana Mora', email: 'ana.mora@ejemplo.test', page: '/lesson.html', status: 'read', admin_note: tr('Responder cuando haya fecha de la ola B.', 'Reply once there is a date for wave B.'), user_id: 'demo-u1', created_at: daysAgo(3) },
            { id: 'demo-f3', kind: 'ayuda', topic: tr('Acceso', 'Access'), reference: null, message: tr('No me llega el correo para cambiar la contraseña.', 'I’m not getting the email to change my password.'), name: 'Luis Vargas', email: 'luis.vargas@ejemplo.test', page: '/login.html', status: 'resolved', admin_note: tr('Se le generó un enlace desde Personas.', 'A link was created for him from People.'), user_id: 'demo-u2', created_at: daysAgo(9) },
            { id: 'demo-f4', kind: 'pregunta', topic: tr('Certificado', 'Certificate'), reference: null, message: tr('¿El certificado dice cuántas horas tiene el curso? Me lo piden en el trabajo.', 'Does the certificate say how many hours the course takes? I need it for work.'), name: 'Sofía Rojas', email: 'sofia.rojas@ejemplo.test', page: '/campus.html', status: 'new', admin_note: null, user_id: 'demo-u3', created_at: daysAgo(2) }
        ].map((item) => ({ ...item, language: tr('es', 'en') })),
        posts: [...staticPosts.map((post, index) => ({
            id: post.id, status: 'published', topic: post.topic, image: post.image, course_id: post.course ?? null,
            title_es: post.es[0], title_en: post.en[0], excerpt_es: post.es[1], excerpt_en: post.en[1],
            body_es: post.es[2], body_en: post.en[2],
            image_alt_es: post.alt?.[0] ?? '', image_alt_en: post.alt?.[1] ?? '', sources: '', seo_title_es: '', seo_title_en: '', seo_description_es: '', seo_description_en: '',
            author_id: index % 2 ? 'demo-editor' : 'demo-admin', published_at: `${post.date}T14:00:00.000Z`, created_at: `${post.date}T14:00:00.000Z`, updated_at: `${post.date}T14:00:00.000Z`
        })), {
            // Un borrador a medias, para que se vea en «Tus artículos» del inicio: escrito en el idioma del panel y sin traducir.
            id: 'libreta-de-campo', status: 'draft', topic: 'campo', image: 'field', course_id: null, title_es: draftTitle, title_en: draftTitle, excerpt_es: '', excerpt_en: '',
            body_es: tr('Una libreta sirve si otra persona la puede leer después. Anota la fecha, el lugar y la hora antes que nada.', ''), body_en: tr('', 'A field notebook is useful if someone else can read it later. Write down the date, the place and the time before anything else.'),
            image_alt_es: '', image_alt_en: '', sources: '', seo_title_es: '', seo_title_en: '', seo_description_es: '', seo_description_en: '',
            author_id: 'demo-editor', published_at: null, created_at: daysAgo(4), updated_at: daysAgo(1)
        }],
        // Interesados de ejemplo («Avísame»): uno escribe en el idioma del panel y los otros dos, uno en cada idioma.
        leads: [
            { id: 1, course_id: 'sendero', name: 'Valeria Solís', email: 'valeria.solis@ejemplo.test', phone: '+506 8800-1234', language: 'es', user_id: null, consent_at: daysAgo(2), created_at: daysAgo(2), updated_at: daysAgo(2), previous_contact: null, marketing_opt_in: true, notified_at: null },
            { id: 2, course_id: 'biodiversidad', name: 'Luis Vargas', email: 'luis.vargas@ejemplo.test', phone: '', language: tr('es', 'en'), user_id: 'demo-u2', consent_at: daysAgo(6), created_at: daysAgo(6), updated_at: daysAgo(6), previous_contact: null, marketing_opt_in: false, notified_at: null },
            { id: 3, course_id: 'sendero', name: 'Emma Clarke', email: 'emma.clarke@example.test', phone: '+1 555 010 2000', language: 'en', user_id: null, consent_at: daysAgo(9), created_at: daysAgo(11), updated_at: daysAgo(9), previous_contact: 'Emma Clark · +1 555 010 1999', marketing_opt_in: false, notified_at: null }
        ],
        // Boletín del blog y programas pedidos, de ejemplo.
        subscribers: [
            { id: 'demo-s1', email: 'emma.clarke@example.test', name: 'Emma Clarke', country: 'US', profession: tr('Docente', 'Teacher'), interest: 'educacion', language: 'en', source: 'blog', status: 'active', consent_at: daysAgo(3), created_at: daysAgo(3) },
            { id: 'demo-s2', email: 'luis.vargas@ejemplo.test', name: 'Luis Vargas', country: 'CR', profession: '', interest: 'biodiversidad', language: tr('es', 'en'), source: 'syllabus', status: 'active', consent_at: daysAgo(6), created_at: daysAgo(6) }
        ],
        syllabus: [{ id: 'demo-p1', course_id: 'biodiversidad', name: 'Luis Vargas', email: 'luis.vargas@ejemplo.test', phone: '+506 8888 0000', profession: tr('Docente', 'Teacher'), interest: 'high', language: tr('es', 'en'), marketing: true, created_at: daysAgo(6) }],
        media: demoMedia(tr, courses, lessons),
        settings: { salesPage: structuredClone(site.salesPage), contactInfo: structuredClone(site.contactInfo), access: structuredClone(site.access), texts: {}, discountContactEmail: site.discountContactEmail, rewards: structuredClone(site.rewardRules) },
        // Movimientos de créditos de ejemplo (credit_ledger): los que usó y ganó Ana con su pedido.
        credits: demoCredits(tr, orders[0]),
        mails: [],
        // Notificación de ejemplo a quienes tienen el primer curso publicado: una persona ya la leyó.
        notifications: [{
            id: 'demo-n1', kind: 'notice', audience: 'course', course_id: published[0], user_id: null, feedback_id: null, title_es: 'Material nuevo en la primera clase', title_en: 'New material in the first lesson',
            body_es: 'Agregamos una guía para imprimir. La encuentras en la primera clase.', body_en: 'We added a printable guide. You will find it in the first lesson.', link: `./campus.html#catalog/${published[0]}`,
            created_by: 'demo-editor', created_at: daysAgo(3), withdrawn_at: null, recipients: enrollments.filter((row) => row.course_id === published[0]).map((row, index) => ({ user_id: row.user_id, read_at: index ? null : daysAgo(2) }))
        }],
        // Lo último que hizo el equipo, del más nuevo al más viejo.
        audit: [
            ['editor', 1, 'post.create', 'libreta-de-campo', { title: draftTitle }], ['admin', 2, 'course.update', published[0], { title: tr(first.title_es, first.title_en) }],
            ['editor', 3, 'notification.send', 'demo-n1', { audience: 'course', title: tr('Material nuevo en la primera clase', 'New material in the first lesson') }], ['editor', 5, 'media.image', 'images/field.jpg', null]
        ].map(([role, days, action, target, detail], index) => ({ id: `demo-log${index}`, at: daysAgo(days), user_id: DEMO_ACCOUNTS[role].id, full_name: names[role], action, target, detail: detail && JSON.stringify(detail), ip: demoPlace(tr) })),
        nextId: 1
    };
}

// Créditos de la persona que pagó una parte de este pedido con ellos.
function demoCredits(tr, order) {
    const move = (id, amount, reason, days, extra = {}) => ({ id: `demo-c${id}`, user_id: order.user_id, amount, reason, reference: '', order_id: null, note: null, created_at: daysAgo(days), ...extra });
    const byOrder = { reference: order.id, order_id: order.id };
    return [
        move(1, site.rewardRules.profile, 'profile', 21),
        move(2, 200, 'admin', 21, { note: tr('Ajuste de ejemplo', 'Sample adjustment') }),
        move(3, -order.credits_used, 'spend', 20, byOrder),
        move(4, Math.floor((order.total * site.rewardRules.purchasePercent) / site.rewardRules.creditCents), 'purchase', 20, byOrder)
    ];
}

let cache = null;

// Archivos de ejemplo para «Imágenes y videos» y «Logos»: son los que ya vienen con el sitio, ordenados
// en carpetas de muestra. Los tamaños son los reales de site/media/.
const demoFolders = (tr) => Object.fromEntries(Object.entries(SITE_FOLDERS).map(([key, names]) => [key, tr(...names)]));
const SITE_IMAGES = [['field', 353513, 'home'], ['forest', 674367, 'courses'], ['trail', 774836, 'courses'], ['biodiversity', 293637, 'courses'], ['cartago-grabado', 180711, 'home'], ['pie-paisaje', 185605, 'footer'], ['paisaje-manuel-antonio', 709671, 'landscapes'], ['paisaje-arenal', 625350, 'landscapes'], ['paisaje-playa-el-jobo', 947245, 'landscapes'], ['paisaje-monteverde', 615613, 'landscapes'], ['paisaje-corcovado', 573821, 'landscapes'], ['paisaje-irazu', 964048, 'landscapes'], ['grabado-manuel-antonio', 141305, 'signIn'], ['grabado-arenal', 148435, 'signIn'], ['grabado-playa-el-jobo', 151247, 'signIn'], ['grabado-monteverde', 227423, 'signIn'], ['grabado-corcovado', 153618, 'signIn'], ['grabado-irazu', 174718, 'signIn'], ['grabado-flor', 170309, 'signIn'], ['equipo-1', 12591, 'people'], ['equipo-2', 10150, 'people'], ['equipo-3', 8851, 'people'], ['equipo-4', 10784, 'people'], ['equipo-5', 8075, 'people'], ['gente-aprendizaje', 107979, 'people'], ['gente-apuntes', 96547, 'people'], ['gente-binoculares', 105864, 'people'], ['gente-campamento', 245680, 'people'], ['gente-cuaderno', 133318, 'people'], ['gente-docentes', 139140, 'people'], ['gente-equipo', 149179, 'people'], ['gente-estudiantes', 254956, 'people'], ['gente-guias', 198543, 'people'], ['gente-jovenes', 185862, 'people'], ['gente-liderazgo', 163177, 'people'], ['gente-limpieza', 138830, 'people'], ['gente-lupa', 163461, 'people'], ['gente-mapa', 108310, 'people'], ['gente-mirador', 77552, 'people'], ['gente-naturaleza', 140420, 'people'], ['gente-rescate', 274851, 'people'], ['gente-sendero', 365689, 'people'], ['gente-voluntarios', 159225, 'people'], ['equipo-6', 9956, 'people'], ['equipo-7', 12484, 'people'], ['equipo-8', 7250, 'people'], ['equipo-9', 6782, 'people'], ['equipo-10', 8351, 'people'], ['equipo-11', 8650, 'people'], ['equipo-12', 7091, 'people'], ['equipo-13', 10580, 'people'], ['equipo-14', 10179, 'people'], ['equipo-15', 8768, 'people'], ['equipo-16', 12321, 'people'], ['equipo-17', 10999, 'people'], ['equipo-18', 7076, 'people'], ['equipo-19', 8835, 'people'], ['equipo-20', 7936, 'people'], ['equipo-21', 8470, 'people'], ['equipo-22', 8444, 'people'], ['equipo-23', 9280, 'people'], ['equipo-24', 7094, 'people'], ['equipo-25', 9722, 'people'], ['equipo-26', 7127, 'people'], ['equipo-27', 10365, 'people'], ['equipo-28', 8605, 'people'], ['equipo-29', 8463, 'people'], ['equipo-30', 7422, 'people']];
const SITE_VIDEOS = { 'campo-1': 223245, 'campo-2': 225121, 'biodiversidad-1': 201411, 'biodiversidad-2': 200825, 'sendero-1': 248430, 'sendero-2': 248327 };
function demoMedia(tr, courses, lessons) {
    const folders = demoFolders(tr);
    // Igual que lo manda el servidor: la vista lo muestra en el idioma del panel.
    const original = (file) => `Del sitio: ${file}`;
    // Todos vienen con el sitio (`site`); `replaced` sería verdadero si se hubieran cambiado desde el panel.
    const item = (key, extra) => ({ key, kind: 'image', content_type: 'image/jpeg', original_name: original(key.replace(/^(images\/|static:)/, '')), site: true, replaced: false, uploader: accountNames(tr).admin, created_at: daysAgo(10), ...extra });
    return [
        ...SITE_IMAGES.map(([name, size, folder], index) => item(`images/${name}.jpg`, { section: 'image', url: `/media/${name}.jpg`, size, folder: folders[folder], created_at: daysAgo(30 - index) })),
        item('logos/solara-flor.png', { section: 'logo', url: '/media/solara-flor.png', content_type: 'image/png', size: 15664, folder: folders.brand, original_name: original('solara-flor.png'), created_at: daysAgo(40) }),
        ...[['carrera', 9254], ['equipo', 13185], ['juego', 16271]].map(([name, size]) => item(`logos/oportunidad-${name}.png`, { section: 'logo', url: `/media/oportunidad-${name}.png`, content_type: 'image/png', size, folder: folders.homeIcons, original_name: original(`oportunidad-${name}.png`), created_at: daysAgo(40) })),
        ...[['compass', 'brujula', 10917], ['leaf', 'hoja', 7943], ['mountain', 'montana', 8056], ['sun', 'sol', 8921], ['people', 'personas', 8270], ['tent', 'carpa', 7405]].map(([shape, name, size]) => item(`logos/icono-${name}.png`, { section: 'logo', url: `/media/iconos/${shape}.png`, content_type: 'image/png', size, folder: folders.schoolIcons, original_name: original(`iconos/${shape}.png`), created_at: daysAgo(40) })),
        ...lessons.filter((lesson) => SITE_VIDEOS[lesson.video_key?.slice(7, -4)]).map((lesson, index) => {
            const course = courses.find((entry) => entry.id === lesson.course_id);
            return item(lesson.video_key, { kind: 'video', section: 'video', content_type: 'video/mp4', url: `/media/${lesson.course_id}-${lesson.position}.mp4`, size: SITE_VIDEOS[lesson.video_key.slice(7, -4)], folder: course?.title_es ?? '', course_id: lesson.course_id, course_title: course?.title_es, lesson_title: lesson.title_es, lesson_position: lesson.position, created_at: daysAgo(20 - index) });
        })
    ];
}

// ---------- Cambio de idioma ----------

// Ejemplos que otro archivo arma cuando hacen falta (los chats, en chat.js): { nombre: (tr, data) => ejemplos }.
const lazy = {};
export const lazyExamples = (examples) => Object.assign(lazy, examples);
export function withExamples(name) {
    const data = load();
    data[name] ??= lazy[name](speak(lang()), data);
    return data[name];
}

const keyOf = (item) => item?.id ?? item?.key ?? item?.code;
// Cambia en `saved` los textos que siguen siendo los de ejemplo (`before`) por los del otro idioma (`after`). Las listas se
// comparan por identificador, así que da igual si se agregaron, borraron o movieron filas.
function swapTexts(saved, before, after) {
    if (Array.isArray(saved)) {
        for (const item of saved) {
            const index = before.findIndex((example) => keyOf(example) !== undefined && keyOf(example) === keyOf(item));
            if (index >= 0) swapTexts(item, before[index], after[index]);
        }
        return;
    }
    const changing = Object.keys(before).filter((key) => typeof before[key] === 'string' && typeof after[key] === 'string' && before[key] !== after[key]);
    // Lo que se lee junto cambia entero o no cambia: los textos en los dos idiomas (title_es, title_en, body_es…) y una respuesta
    // guardada (nombre, idioma y texto). Si la persona ya tocó una parte, o publicó el artículo, no se le mezclan pedazos del
    // ejemplo en otro idioma.
    const reply = 'language' in before && 'body' in before;
    const together = (key) => reply || /_(es|en)$/.test(key);
    const touched = Object.keys(before).some((key) => (together(key) || key === 'status') && (saved[key] ?? '') !== (before[key] ?? ''));
    for (const key of changing) if (saved[key] === before[key] && !(touched && together(key))) saved[key] = after[key];
    for (const [key, value] of Object.entries(before)) if (value && typeof value === 'object' && saved[key] && after[key]) swapTexts(saved[key], value, after[key]);
}

// Pasa los datos guardados al idioma del panel.
function translate(data, language) {
    const [from, to] = [speak(data.language), speak(language)];
    const [before, after] = [seed(from), seed(to)];
    for (const [name, make] of Object.entries(lazy)) if (data[name]) { before[name] = make(from, before); after[name] = make(to, after); }
    swapTexts(data, before, after);
    // Nombres de ejemplo que también quedan en lo que la persona hizo: quién lo hizo y en qué carpeta.
    const change = (examples) => { const [old, fresh] = [Object.values(examples(from)), Object.values(examples(to))]; return (row, key) => { const index = old.indexOf(row?.[key]); if (index >= 0) row[key] = fresh[index]; }; };
    const [account, folder, place] = [change(accountNames), change(demoFolders), change((tr) => [demoPlace(tr)])];
    for (const entry of data.audit) { account(entry, 'full_name'); place(entry, 'ip'); }
    for (const mail of data.mails) account(mail, 'sender');
    for (const chat of data.chats ?? []) { account(chat.assignedTo, 'name'); for (const message of chat.messages) account(message, 'author'); }
    for (const item of data.media) folder(item, 'folder');
    for (const item of data.mediaFolders ?? []) folder(item, 'name');
    data.language = language;
}

// El chat del campus de demostración se guarda aparte (js/demo-chat.js), con el nombre que tenía la cuenta al escribir.
export function accountName(name) {
    const role = ['es', 'en'].flatMap((language) => Object.entries(accountNames(speak(language)))).find(([, value]) => value === name)?.[0];
    return role ? accountNames(speak(lang()))[role] : name;
}

// Lo guardado en este navegador, en el idioma del panel; null si no hay nada que sirva.
function stored() {
    try {
        const saved = JSON.parse(localStorage.getItem(DATA_KEY));
        // Desde la 11 solo se agregaron datos: lo que la persona ya cambió se conserva. Hasta la 15 todo estaba en español.
        const older = [11, 12, 13, 14, 15].includes(saved?.version) && Array.isArray(saved.courses);
        if (!older && saved?.version !== VERSION) return null;
        const data = older ? { ...seed(speak('es')), ...saved, version: VERSION, language: 'es' } : saved;
        if (older) for (const item of data.feedback) item.language ??= 'es';
        if (data.language !== lang()) translate(data, lang());
        return data;
    } catch { return null; /* datos dañados: se vuelven a crear */ }
}

export function load() {
    // Al cambiar de idioma la página se vuelve a cargar; la comparación es para las pruebas, que lo cambian sin recargar.
    if (cache?.language !== lang()) cache = stored() ?? seed(speak(lang()));
    return cache;
}

export function save() {
    try { localStorage.setItem(DATA_KEY, JSON.stringify(cache)); } catch { /* sin almacenamiento: los cambios duran hasta recargar */ }
}

// Vuelve a los datos de ejemplo del principio.
export function reset() {
    resetDemoWork(); // las tareas y las entregas se guardan aparte
    clearDemoLearning();
    resetDemoCalls();
    cache = seed(speak(lang()));
    save();
}

// Quien abrió la página de pago y no pagó: no es una venta (la misma regla que en server/src/models/Order.js).
export const isUnfinished = (order) => ['pending', 'cancelled'].includes(order.status) && !order.provider_capture_id && !order.capturing_at;

export const newId = (prefix) => {
    const data = load();
    data.nextId += 1;
    return `${prefix}-${Date.now().toString(36)}${data.nextId}`;
};

// ---------- Sesión de demostración ----------

// Sin almacenamiento (los datos del sitio están bloqueados), la sesión dura hasta recargar.
let unsaved = null;
const savedRole = () => { try { return localStorage.getItem(SESSION_KEY); } catch { return unsaved; } };

export function sessionUser() {
    const account = DEMO_ACCOUNTS[savedRole()];
    return account ? load().users.find((user) => user.id === account.id && user.status === 'active') ?? null : null;
}

export function startSession(role) {
    if (!DEMO_ACCOUNTS[role]) return;
    unsaved = role;
    try { localStorage.setItem(SESSION_KEY, role); } catch { /* sin almacenamiento */ }
}

export function endSession() {
    unsaved = null;
    try { localStorage.removeItem(SESSION_KEY); } catch { /* sin almacenamiento */ }
}

// Opiniones de ejemplo de quienes terminaron un curso (home.js).
lazyExamples({
    // Un envío del boletín, de ejemplo.
    newsletter_issues: (tr) => [{
        id: 'demo-n1', key: 'demo-n1', kind: 'message', post_id: null, topic: '', subject_es: 'Ejemplo: salidas de enero', subject_en: 'Example: January outings',
        body_es: 'Ya están las fechas de enero, {nombre}.', body_en: 'The January dates are ready, {name}.', author_name: tr('Administrador de ejemplo', 'Example administrator'), created_at: daysAgo(2), canceled_at: null, sent: 2, failed: 0, waiting: 0
    }],
    // Un aviso de ejemplo que espera su fecha.
    scheduled_notices: (tr, data) => {
        const course = data.courses.find((item) => item.status === 'published')?.id ?? null;
        return !course ? [] : [{
            id: 'demo-s1', key: 'demo-s1', kind: 'notice', audience: 'course', course_id: course, user_id: null, segment: 'not_started', idle_days: null,
            title_es: 'Ejemplo: tu curso te espera', title_en: 'Example: your course is waiting', body_es: 'Todavía no has empezado. La primera clase ya está abierta.', body_en: 'You haven’t started yet. The first lesson is already open.',
            link: `./campus.html#catalog/${course}`, event_on: null, event_time: null, send_at: schoolMoment(plusDays(schoolToday(), 4), '08:00'), created_by: 'demo-editor', created_at: daysAgo(1), updated_at: daysAgo(1), sent_at: null, notification_id: null, canceled_at: null
        }];
    },
    reviews: (tr, data) => {
        const [one, two = one] = data.courses.filter((course) => course.status === 'published').map((course) => course.id);
        const review = (id, user_id, course_id, rating, body, extra) => ({ id, user_id, course_id, rating, body, language: tr('es', 'en'), publish_ok: true, signature: 'short', status: 'new', decided_by: null, decided_at: null, rewarded: true, ...extra });
        return [
            review('demo-r1', 'demo-u1', one, 5, tr('Ejemplo: ahora sé qué anotar en cada salida y por qué. La guía para imprimir me acompaña siempre.', 'Example: I now know what to write down on every outing, and why. The printable guide always comes with me.'), { signed_as: 'Ana M.', created_at: daysAgo(3), updated_at: daysAgo(3) }),
            review('demo-r2', 'demo-u2', two, 4, tr('Ejemplo: muy claro y al grano. Me habría gustado una clase más sobre aves.', 'Example: very clear and to the point. I would have liked one more lesson about birds.'), { signature: 'full', signed_as: 'Luis Vargas', status: 'published', decided_by: 'demo-admin', decided_at: daysAgo(5), created_at: daysAgo(6), updated_at: daysAgo(6) }),
            review('demo-r3', 'demo-u3', one, 3, tr('Ejemplo: el contenido es bueno, pero el audio de la segunda clase se oye bajo.', 'Example: the content is good, but the audio in the second lesson is quiet.'), { publish_ok: false, signature: 'none', signed_as: '', created_at: daysAgo(1), updated_at: daysAgo(1) })
        ];
    }
});
