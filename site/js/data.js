// Datos locales de Solara. Cada texto visible tiene su pareja [español, inglés].
// Tres cursos de ejemplo con video real en `site/media/`, con los mismos estados de venta que la base
// local (`sale`). Los demás se crean desde el panel.

import { backend, account, loadBackend } from './backend.js';
import { saleOf } from './course-sale.js';
import { previewing, loadPreview } from './course-preview.js';
import { slugify } from './slug.js';

export { backend, account };
export const courses = [
    {
        id: 'campo', topic: 'field-studies', title: 'Fundamentos de trabajo de campo', level: 'Inicial', image: 'gente-cuaderno',
        sale: { status: 'published', price: 39 },
        description: 'Convierte una salida en una observación organizada con un registro que puedas consultar después.',
        lessons: [
            ['Antes de salir', 'Define una pregunta que puedas responder con una observación corta.'],
            ['Tu cuaderno de campo', 'Registra fecha, lugar y condiciones antes de anotar lo que observas.']
        ],
        skills: ['Plantear una pregunta que se pueda responder con una observación corta\nRegistrar fecha, lugar y condiciones antes de observar\nSeparar lo que se ve de lo que se interpreta', 'Ask a question that a short observation can answer\nRecord date, place and conditions before observing\nSeparate what you see from what you interpret']
    },
    {
        id: 'biodiversidad', topic: 'biodiversity', title: 'Observación de biodiversidad', level: 'Intermedio', image: 'gente-lupa',
        sale: { status: 'coming_soon', price: 39, early_price: 29, launch_date: '2027-01-30' },
        description: 'Aprende a describir la diversidad de un lugar y a comparar lo que encuentras en distintos recorridos.',
        lessons: [
            ['Mirar a distintas escalas', 'Compara lo que ves en el suelo con lo que encuentras en el dosel.'],
            ['Comparar observaciones', 'Usa el mismo recorrido y tiempo de observación al comparar dos visitas.']
        ],
        skills: ['Describir la diversidad de un lugar a distintas escalas\nComparar dos visitas con el mismo recorrido y tiempo', 'Describe the diversity of a place at different scales\nCompare two visits with the same route and time']
    },
    {
        id: 'sendero', topic: 'field-studies', title: 'Lectura del paisaje', level: 'Inicial', image: 'gente-mapa',
        sale: { status: 'coming_soon', price: 39 },
        description: 'Interpreta las señales del terreno para reconocer cómo cambian el agua, la luz y la vegetación.',
        lessons: [
            ['Las pistas del terreno', 'Identifica pendientes y puntos bajos para seguir el recorrido del agua.'],
            ['Luz y vegetación', 'Compara una zona abierta con otra bajo sombra y anota sus diferencias.']
        ]
    }
];

// Cursos anunciados sin fecha, del catálogo del equipo (Documento Maestro, sección 06). Todavía no tienen clases, precio ni
// fecha: salen como «Próximamente» y se completan en el panel. Uno por cada escuela que estaba vacía.
const planned = [
    {
        id: 'leave-no-trace', topic: 'outdoor-skills', image: 'gente-limpieza',
        es: ['Leave No Trace y ética outdoor', 'Impacto ambiental, ética outdoor, gestión responsable de residuos, campamentos de bajo impacto y prácticas de conservación.', 'Educadores y operadores de actividades al aire libre'],
        en: ['Leave No Trace & Outdoor Ethics', 'Environmental impact, outdoor ethics, responsible waste management, low-impact camping and conservation practices.', 'Educators and outdoor activity operators']
    },
    {
        id: 'forest-school', topic: 'experiential-education', image: 'gente-aprendizaje',
        es: ['Introducción a Forest School y al aprendizaje basado en la naturaleza', 'Principios de Forest School, aprendizaje dirigido por el estudiante, juego en la naturaleza, exploración y observación. Es un curso introductorio, no una cualificación oficial Level 3.', 'Docentes, educadores de primera infancia y familias'],
        en: ['Introduction to Forest School & Nature-Based Learning', 'Forest School principles, learner-led learning, nature play, exploration and observation. An introductory course, not an official Level 3 qualification.', 'Teachers, early childhood educators and parents']
    },
    {
        id: 'liderazgo-outdoor', topic: 'youth-leadership', image: 'gente-liderazgo',
        es: ['Liderazgo al aire libre y facilitación de team building', 'Dinámicas grupales, comunicación, construcción de confianza, resolución colaborativa de problemas y facilitación de experiencias formativas.', 'Facilitadores y líderes de grupos'],
        en: ['Outdoor Leadership & Team Building Facilitation', 'Group dynamics, communication, trust building, collaborative problem solving and facilitating learning experiences.', 'Facilitators and group leaders']
    },
    {
        id: 'gestion-riesgos', topic: 'camp-management', image: 'gente-rescate',
        es: ['Gestión de riesgos outdoor para escuelas, campamentos y programas juveniles', 'Evaluación de riesgos, diseño de protocolos, gestión de incidentes, procedimientos de emergencia y documentación de seguridad.', 'Directores de campamento, administradores escolares y coordinadores de programas al aire libre'],
        en: ['Outdoor Risk Management for Schools, Camps & Youth Programs', 'Risk assessment, protocol design, incident management, emergency procedures and safety documentation.', 'Camp directors, school administrators and outdoor program coordinators']
    }
];
const unpriced = { status: 'coming_soon' };
for (const { id, topic, image, es, en } of planned) {
    courses.push({ id, topic, image, level: null, title: es[0], description: es[1], audience: [es[2], en[2]], lessons: [], sale: unpriced });
}

// Estado de venta de la demostración, igual que lo arma el servidor (CatalogService.saleFields) a partir
// de `sale`: los mismos estados, precios e imágenes que los cursos de la base local.
for (const course of courses) {
    const sale = saleOf(course.sale);
    Object.assign(course, {
        state: sale.state,
        price: sale.state === 'soon' ? null : sale.price,
        regularPrice: sale.regular !== null && sale.regular !== sale.price ? sale.regular : undefined,
        launchDate: sale.launch ?? undefined,
        sample: sale.state === 'available'
    });
}

export const englishCourses = {
    campo: ['Fieldwork fundamentals', 'Turn an outing into a structured observation you can refer back to later.', [
        ['Before you head out', 'Define a specific question. Choose a place and a time to observe.'],
        ['Your field notebook', 'Write down the date, place and weather. Separate what you see from your interpretations.']
    ]],
    biodiversidad: ['Observing biodiversity', 'Describe local diversity and compare what you find on different walks.', [
        ['Looking at different scales', 'Observe the ground, understory and canopy. Describe one difference between each layer.'],
        ['Comparing observations', 'Repeat the same route and observation period. Note what changes between two visits.']
    ]],
    sendero: ['Reading the landscape', 'Read the terrain to understand how water, light and vegetation change.', [
        ['Clues in the terrain', 'Look for slopes, channels and low areas. Draw the likely path of the water.'],
        ['Light and vegetation', 'Choose a sunny spot and a shaded one. Compare moisture and vegetation.']
    ]]
};

for (const { id, en } of planned) englishCourses[id] = [en[0], en[1], []];

export const waves = {
    A: ['Lanzamiento prioritario', 'Priority launch'],
    B: ['Segunda ola', 'Second wave'],
    C: ['Expansión del catálogo', 'Catalog expansion']
};

// Escuelas: las seis áreas principales de conocimiento (sección 05). `topic` coincide con `course.topic`.
export const schools = [
    {
        id: 'campo', topic: 'field-studies', image: 'gente-sendero', color: 'lime', shape: 'compass',
        title: ['Estudios de campo y exploración natural', 'Field Studies & Nature Exploration'],
        description: ['Trabajo de campo, exploración, observación, investigación, orientación, cartografía y expediciones.', 'Fieldwork, exploration, observation, research, orientation, mapping and expeditions.']
    },
    {
        id: 'biodiversidad', topic: 'biodiversity', image: 'gente-binoculares', color: 'leaf', shape: 'leaf',
        title: ['Naturaleza, biodiversidad y educación ambiental', 'Nature, Biodiversity & Environmental Education'],
        description: ['Biodiversidad, flora, fauna, ecosistemas, conservación, sostenibilidad, cambio climático y recursos naturales.', 'Biodiversity, flora, fauna, ecosystems, conservation, sustainability, climate change and natural resources.']
    },
    {
        id: 'aire-libre', topic: 'outdoor-skills', image: 'gente-voluntarios', color: 'sky', shape: 'mountain',
        title: ['Habilidades al aire libre y educación de aventura', 'Outdoor Skills & Adventure Education'],
        description: ['Camping, senderismo, supervivencia básica, bushcraft, navegación, seguridad outdoor y actividades de aventura.', 'Camping, hiking, basic survival, bushcraft, navigation, outdoor safety and adventure activities.']
    },
    {
        id: 'experiencial', topic: 'experiential-education', image: 'gente-estudiantes', color: 'sun', shape: 'sun',
        title: ['Educación experiencial y alternativa', 'Experiential & Alternative Education'],
        description: ['Aprendizaje práctico, aprendizaje basado en proyectos, Forest School, aprendizaje al aire libre y diseño de experiencias educativas.', 'Hands-on learning, project-based learning, Forest School, outdoor learning and educational experience design.']
    },
    {
        id: 'liderazgo', topic: 'youth-leadership', image: 'gente-guias', color: 'clay', shape: 'people',
        title: ['Desarrollo juvenil y liderazgo', 'Youth Development & Leadership'],
        description: ['Liderazgo, trabajo en equipo, comunicación, resolución de problemas, habilidades para la vida y desarrollo personal.', 'Leadership, teamwork, communication, problem solving, life skills and personal development.']
    },
    {
        id: 'campamentos', topic: 'camp-management', image: 'gente-campamento', color: 'moss', shape: 'tent',
        title: ['Gestión de campamentos y educación recreativa', 'Camp Management & Recreation Education'],
        description: ['Administración de campamentos, formación de consejeros, programación de actividades, gestión de grupos, recreación educativa y operaciones.', 'Camp administration, counselor training, activity programming, group management, recreation education and operations.']
    }
];

// Identificadores antiguos que deben seguir funcionando en `escuelas.html?area=`.
export const schoolAliases = { paisaje: 'campo' };

// Rutas de aprendizaje: propuestas que agrupan cursos del catálogo según el comprador indicado en el documento.
export const paths = [
    {
        id: 'observador-de-campo', school: 'campo', requires: [],
        title: ['Primeros pasos en el campo', 'First steps in the field'],
        description: ['Tres cursos para empezar: preparar una salida, observar la biodiversidad y leer el paisaje.', 'Three courses to get started: prepare an outing, observe biodiversity and read the landscape.'],
        courses: ['campo', 'biodiversidad', 'sendero'],
        // Solo en la demostración: la tarea de ejemplo que hace de evaluación final. Con servidor se elige en el panel.
        final: 'demo-w2'
    }
];

// Sin perfiles confirmados todavía: se muestran las funciones del equipo, no personas.
export const teachers = [
    { id: 'guia-campo', initials: 'GC', name: ['Guía de campo', 'Field guide'], role: ['Perfil por publicar', 'Profile coming soon'], courses: ['campo', 'sendero'] },
    { id: 'naturalista', initials: 'EA', name: ['Educación ambiental', 'Environmental education'], role: ['Perfil por publicar', 'Profile coming soon'], courses: ['biodiversidad'] }
];

// Testimonios de EJEMPLO: están en home-content.js, que también usa el panel.
export { testimonials } from './home-content.js';

export const goals = [
    ['Observar mejor', 'Observe more closely'], ['Liderar un grupo', 'Lead a group'], ['Diseñar salidas', 'Design outings'],
    ['Cuidar el entorno', 'Care for nature'], ['Trabajar en equipo', 'Work as a team'], ['Registrar hallazgos', 'Record findings'],
    ['Leer el paisaje', 'Read the landscape']
];

// Campaña promocional. Sin campaña real: `active: false`.
// Para revisar el diseño se puede abrir `/?promo=preview`; muestra una vista previa sin precio.
export const promotion = {
    active: false,
    title: ['', ''],
    subtitle: ['', ''],
    price: null,
    previousPrice: null,
    endsAt: null,
    href: './catalog.html'
};

// Cuenta de DEMOSTRACIÓN para mostrar el panel de un cliente que ya compró cursos.
// No es una persona real y los pagos no ocurrieron: se muestran con la etiqueta «Demostración».
// El progreso de las lecciones sí es el real de este navegador (clave `solara-demo-progress`).
// Las tablas de la versión real con servidor están en `server/migrations/`.
export const demoAccount = {
    id: 'demo',
    name: ['Cuenta de demostración', 'Demo account'],
    email: 'cuenta.demo@example.com',
    memberSince: '2026-11-02',
    country: 'CR',
    purchases: [
        { order: 'DEMO-0001', course: 'campo', date: '2026-11-04', amount: 39, method: 'PayPal', status: 'paid' }
    ],
    // Cursos con acceso gratuito (sin compra). Vacío: «Observación de biodiversidad» (Early Bird) queda
    // para probar una reserva con un pago de demostración.
    freeAccess: [],
    // Cursos que la persona guardó para después.
    wishlist: []
};

// Medios de pago. PayPal está en vista previa: sin cuenta ni Client ID no se abre ni se cobra nada.
// Para activarlo: cuenta de PayPal Business, Client ID público aquí y un Worker que cree y capture
// la orden con la clave secreta (guardada con `wrangler secret put`, nunca en este archivo).
// Códigos de descuento. `percent` o `amount` (USD). Son de DEMOSTRACIÓN mientras no haya pagos reales:
// la versión real debe validar el código y recalcular el total en el servidor.
// Correos de Solara por tema. Son alias de info@ en Google Workspace: todo llega a la misma bandeja.
export const mailboxes = {
    support: 'support@solarafieldschool.com', // ayuda con la cuenta, los cursos, los pagos y los descuentos
    legal: 'legal@solarafieldschool.com', // condiciones de uso y asuntos legales
    privacy: 'privacy@solarafieldschool.com' // datos personales: verlos, corregirlos o borrarlos
};

// Correo para ayudar con un código de descuento (se muestra en la página de pago cuando un código no funciona).
export let discountContactEmail = mailboxes.support;

export const discountCodes = [
    { code: 'BIENVENIDA10', percent: 10, label: ['10 % de bienvenida', '10% welcome discount'] },
    { code: 'CAMPO5', amount: 5, label: ['$5 USD de descuento', '$5 USD off'] }
];

// Portada (index.html): presentación de la ruta «Primeros pasos en el campo».
// Los datos marcados `demo: true` son de EJEMPLO y se muestran con la etiqueta «Dato de ejemplo»:
// cámbialos por los reales (alumnos, calificación y garantía) y pon `demo: false`.
export const salesPage = {
    path: 'observador-de-campo',
    // Video de presentación «¿Qué es Solara?» (público). Vacío = todavía no está: se ve «próximamente».
    introVideo: '',
    students: { value: 2000, demo: true },
    rating: { value: 4.8, reviews: 120, demo: true },
    // Los mismos 7 días de las condiciones de uso (legal.js); con servidor se cambia en el panel.
    guarantee: { days: 7, demo: true }
};

// Datos de contacto que se muestran en el pie de todas las páginas (con servidor se cambian en el panel:
// Ajustes → Contacto). Mientras un dato sea null no se muestra. El correo es el de ayuda (support@). No inventes datos: pon los reales
// (correo, teléfono o WhatsApp con código de país, horario, redes) cuando estén listos.
export const contactInfo = {
    email: mailboxes.support,
    phone: null,
    whatsapp: null,
    location: ['Costa Rica', 'Costa Rica'],
    hours: null,
    instagram: null,
    facebook: null,
    tiktok: null,
    linkedin: null
};

// Mensajes del formulario «Escríbenos» (preguntas, comentarios, quejas y ayuda).
// Sin canal real todavía: con `endpoint: null` el formulario es de DEMOSTRACIÓN y no envía nada.
// Para activarlo: una dirección propia que reciba POST con JSON (por ejemplo, un Worker con su
// propio almacenamiento o correo). No pongas aquí claves ni contraseñas.
export const feedback = { endpoint: null };
// Funciones de las cuentas que dependen del servidor (las anuncia /api/site-data).
// quickSignIn: servicios de inicio rápido activos en el servidor ('google', 'microsoft', 'apple').
// Textos fijos cambiados en el panel (ver texts.js). En la demostración, ninguno.
export const siteTexts = {};
// Testimonios cambiados en el panel (null: los de ejemplo de arriba) y opiniones publicadas, para la portada. Los pone backend.js.
export const homeQuotes = { testimonials: null, reviews: [] };
export const accountFeatures = { passwordRecovery: false, quickSignIn: [] };

// Acceso a las clases: sin pago solo se ven las primeras `freePreviewLessons` clases de cada curso
// (vista previa). Con 0 todas quedan bloqueadas hasta pagar. Ver entitlements.js.
export const access = { freePreviewLessons: 0 };

export const payments = {
    paypal: { enabled: false, clientId: null, currency: 'USD' }
};

// Créditos (no se pueden pasar a otra persona). Son los mismos valores predeterminados del servidor
// (server/src/models/Setting.js → rewards); con servidor los reemplaza /api/site-data y se cambian en
// el panel → Ajustes → Créditos. creditCents: cuánto vale 1 crédito al pagar, en centavos.
export const rewardRules = {
    enabled: true, creditCents: 1, maxPercent: 50,
    profile: 50, lesson: 10, course: 200, streak: 100, review: 100, purchasePercent: 5,
    referrer: 500, referred: 500
};

// Columnas de enlaces del pie de página. Solo páginas y secciones que existen; `courses: true` pone
// primero los cursos publicados (hasta 3), con su página.
export const footerColumns = [
    {
        title: ['Cursos', 'Courses'],
        courses: true,
        links: [[['Todos los cursos', 'All courses'], './catalog.html']]
    },
    {
        title: ['Solara', 'Solara'],
        links: [
            [['Cómo funciona', 'How it works'], './#how-it-works'],
            [['Para quién es', 'Who it is for'], './#who-its-for'],
            [['Organizaciones', 'Organizations'], './organizations.html'],
            [['El campus por dentro', 'Inside the campus'], './#campus-virtual'],
            [['Blog', 'Blog'], './blog.html']
        ]
    },
    {
        title: ['Ayuda', 'Help'],
        links: [
            [['Preguntas frecuentes', 'Questions'], './#questions'],
            [['Escríbenos', 'Write to us'], './#write-to-us'],
            [['Verificar un certificado', 'Verify a certificate'], './certificate.html'],
            [['Mi campus', 'My campus'], './campus.html'],
            [['Iniciar sesión', 'Sign in'], './login.html']
        ]
    }
];

export const findCourse = (id) => courses.find((course) => course.id === id);
// Estado comercial de cada curso (lo calcula el servidor; ver server/src/lib/courseSale.js):
//   soon       Próximamente: sin precio publicado; solo «Avísame».
//   presale    Early Bird: se compra a precio anticipado (`price`; el regular va en `regularPrice`) y
//              las clases se abren el día del lanzamiento (`launchDate`).
//   available  Disponible: se compra y se ve de inmediato (`sample` = true).
export const saleState = (course) => course?.state ?? (course?.sample ? 'available' : 'soon');
// A la venta: Early Bird o Disponible, con precio.
export const isForSale = (course) => Boolean(course) && !course.archived && course.price !== null && course.price !== undefined && ['presale', 'available'].includes(saleState(course));
export const findSchool = (id) => schools.find((school) => school.id === (schoolAliases[id] ?? id));
export const findPath = (id) => paths.find((path) => path.id === id);
export const pathsForCourse = (id) => paths.filter((path) => path.courses.includes(id));
export const teachersForCourse = (id) => teachers.filter((teacher) => teacher.courses.includes(id));

// Direcciones limpias para buscadores. Cada curso tiene una página estática en español
// (es/courses/<nombre>.html) y otra en inglés (courses/<nombre>.html), con las palabras clave del título en inglés.
// Se generan con `npm run seo:build`; se sirven sin «.html» (por ejemplo /courses/fieldwork-fundamentals).
export const siteUrl = 'https://solarafieldschool.com';
// Nombre del archivo en inglés de cada curso que tiene página estática. Se fija aquí, con los títulos de
// este archivo y antes de leer la base de datos: así, si el título cambia en el panel, los enlaces siguen
// llevando al archivo que existe.
const staticPages = new Map(courses.map(({ id }) => [id, slugify(englishCourses[id][0])]));

export function pageFile(kind, id, lang = 'es') {
    if (kind === 'course') {
        const slug = staticPages.get(id);
        // Un curso creado en el panel todavía no tiene página estática: su ficha se abre en course.html.
        if (!slug) return `course.html?course=${encodeURIComponent(id)}`;
        return lang === 'en' ? `courses/${slug}.html` : `es/courses/${slug}.html`;
    }
    if (kind === 'school') return lang === 'en' ? `school-${slugify(findSchool(id).title[1])}.html` : `escuela-${id}.html`;
    return lang === 'en' ? `path-${slugify(findPath(id).title[1])}.html` : `ruta-${id}.html`;
}
export const pageHref = (kind, id, lang = 'es') => `./${pageFile(kind, id, lang)}`;
export const pageUrl = (kind, id, lang = 'es') => `${siteUrl}/${pageFile(kind, id, lang).replace(/\.html(?=$|\?)/, '')}`;
// Agrega la ruta de aprendizaje a la dirección de un curso: con «&» si la dirección ya trae parámetros.
export const withPath = (href, pathId) => (pathId ? `${href}${href.includes('?') ? '&' : '?'}path=${encodeURIComponent(pathId)}` : href);

// Con servidor: el catálogo, los ajustes y la cuenta salen de la base de datos (ver backend.js).
// Los módulos que importan data.js esperan a que esto termine, así nunca ven los datos fijos.
if (backend) {
    const result = await loadBackend({ courses, englishCourses, schools, paths, salesPage, contactInfo, access, payments, discountCodes, feedback, demoAccount, teachers, accountFeatures, rewardRules, siteTexts, homeQuotes });
    if (result.discountEmail !== null) discountContactEmail = result.discountEmail;
}
if (previewing) await loadPreview({ courses, englishCourses });
