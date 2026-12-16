// Datos locales de Solara. Cada texto visible tiene su pareja [español, inglés].
// Tres cursos de ejemplo con video real en `site/media/`. Los demás se crean desde el panel.

import { backend, account, loadBackend } from './backend.js';

export { backend, account };
export const courses = [
    {
        id: 'campo', topic: 'field-studies', title: 'Fundamentos de trabajo de campo', level: 'Inicial', price: 39, image: 'field', sample: true,
        description: 'Convierte una salida en una observación organizada con un registro que puedas consultar después.',
        lessons: [
            ['Antes de salir', 'Define una pregunta que puedas responder con una observación corta.'],
            ['Tu cuaderno de campo', 'Registra fecha, lugar y condiciones antes de anotar lo que observas.']
        ]
    },
    {
        id: 'biodiversidad', topic: 'biodiversity', title: 'Observación de biodiversidad', level: 'Intermedio', price: 39, image: 'biodiversity', sample: true,
        description: 'Aprende a describir la diversidad de un lugar y a comparar lo que encuentras en distintos recorridos.',
        lessons: [
            ['Mirar a distintas escalas', 'Compara lo que ves en el suelo con lo que encuentras en el dosel.'],
            ['Comparar observaciones', 'Usa el mismo recorrido y tiempo de observación al comparar dos visitas.']
        ]
    },
    {
        id: 'sendero', topic: 'field-studies', title: 'Lectura del paisaje', level: 'Inicial', price: 39, image: 'trail', sample: true,
        description: 'Interpreta las señales del terreno para reconocer cómo cambian el agua, la luz y la vegetación.',
        lessons: [
            ['Las pistas del terreno', 'Identifica pendientes y puntos bajos para seguir el recorrido del agua.'],
            ['Luz y vegetación', 'Compara una zona abierta con otra bajo sombra y anota sus diferencias.']
        ]
    }
];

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

export const waves = {
    A: ['Lanzamiento prioritario', 'Priority launch'],
    B: ['Segunda ola', 'Second wave'],
    C: ['Expansión del catálogo', 'Catalog expansion']
};

// Escuelas: las seis áreas principales de conocimiento (sección 05). `topic` coincide con `course.topic`.
export const schools = [
    {
        id: 'campo', topic: 'field-studies', image: 'field', color: 'lime', shape: 'compass',
        title: ['Estudios de campo y exploración natural', 'Field Studies & Nature Exploration'],
        description: ['Trabajo de campo, exploración, observación, investigación, orientación, cartografía y expediciones.', 'Fieldwork, exploration, observation, research, orientation, mapping and expeditions.']
    },
    {
        id: 'biodiversidad', topic: 'biodiversity', image: 'biodiversity', color: 'leaf', shape: 'leaf',
        title: ['Naturaleza, biodiversidad y educación ambiental', 'Nature, Biodiversity & Environmental Education'],
        description: ['Biodiversidad, flora, fauna, ecosistemas, conservación, sostenibilidad, cambio climático y recursos naturales.', 'Biodiversity, flora, fauna, ecosystems, conservation, sustainability, climate change and natural resources.']
    },
    {
        id: 'aire-libre', topic: 'outdoor-skills', image: 'trail', color: 'sky', shape: 'mountain',
        title: ['Habilidades al aire libre y educación de aventura', 'Outdoor Skills & Adventure Education'],
        description: ['Camping, senderismo, supervivencia básica, bushcraft, navegación, seguridad outdoor y actividades de aventura.', 'Camping, hiking, basic survival, bushcraft, navigation, outdoor safety and adventure activities.']
    },
    {
        id: 'experiencial', topic: 'experiential-education', image: 'forest', color: 'sun', shape: 'sun',
        title: ['Educación experiencial y alternativa', 'Experiential & Alternative Education'],
        description: ['Aprendizaje práctico, aprendizaje basado en proyectos, Forest School, aprendizaje al aire libre y diseño de experiencias educativas.', 'Hands-on learning, project-based learning, Forest School, outdoor learning and educational experience design.']
    },
    {
        id: 'liderazgo', topic: 'youth-leadership', image: 'field', color: 'clay', shape: 'people',
        title: ['Desarrollo juvenil y liderazgo', 'Youth Development & Leadership'],
        description: ['Liderazgo, trabajo en equipo, comunicación, resolución de problemas, habilidades para la vida y desarrollo personal.', 'Leadership, teamwork, communication, problem solving, life skills and personal development.']
    },
    {
        id: 'campamentos', topic: 'camp-management', image: 'forest', color: 'moss', shape: 'tent',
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
        courses: ['campo', 'biodiversidad', 'sendero']
    }
];

// Sin perfiles confirmados todavía: se muestran las funciones del equipo, no personas.
export const teachers = [
    { id: 'guia-campo', initials: 'GC', name: ['Guía de campo', 'Field guide'], role: ['Perfil por publicar', 'Profile coming soon'], courses: ['campo', 'sendero'] },
    { id: 'naturalista', initials: 'EA', name: ['Educación ambiental', 'Environmental education'], role: ['Perfil por publicar', 'Profile coming soon'], courses: ['biodiversidad'] }
];

// Testimonios de EJEMPLO: no son personas reales. Se muestran con la etiqueta «Ejemplo».
export const testimonials = [
    {
        role: ['Coordinación académica', 'Academic coordinator'], context: ['Colegio de secundaria', 'Secondary school'], image: 'field',
        quote: ['«El grupo volvió con preguntas propias y un cuaderno que pudimos revisar en clase.»', '“The group came back with their own questions and a notebook we could review in class.”'],
        label: ['Resultado', 'Outcome'], result: ['Gira educativa', 'Field trip']
    },
    {
        role: ['Estudiante', 'Student'], context: ['Curso de biodiversidad', 'Biodiversity course'], image: 'biodiversity',
        quote: ['«Aprendí a comparar dos recorridos sin quedarme solo con la primera impresión.»', '“I learned to compare two walks instead of sticking to my first impression.”'],
        label: ['Aprendió a', 'Learned to'], result: ['Comparar observaciones', 'Compare observations']
    },
    {
        role: ['Familia', 'Family'], context: ['Programa vacacional', 'Holiday program'], image: 'forest',
        quote: ['«Sabíamos en todo momento quién acompañaba al grupo y qué actividad tocaba.»', '“We always knew who was with the group and what activity came next.”'],
        label: ['Valoró', 'Valued'], result: ['Supervisión clara', 'Clear supervision']
    },
    {
        role: ['Joven CIT', 'CIT participant'], context: ['Ruta de liderazgo', 'Leadership pathway'], image: 'trail',
        quote: ['«Coordinar un tramo del sendero me ayudó a escuchar más al equipo.»', '“Leading part of the trail helped me listen more to the team.”'],
        label: ['Practicó', 'Practiced'], result: ['Liderazgo de grupo', 'Group leadership']
    }
];

// Formatos de entrega del portafolio (sección 4.4), presentados en la sección de comunidad.
export const events = [
    {
        color: 'sky', image: 'field', href: './programas.html',
        title: ['Experiencias de campo', 'Field learning experiences'],
        text: ['Aprendizaje aplicado directamente en entornos reales y naturales.', 'Learning applied directly in real, natural settings.']
    },
    {
        color: 'sun', image: 'forest', href: './programas.html',
        title: ['Talleres y webinars', 'Workshops and webinars'],
        text: ['Espacios prácticos y concentrados, y sesiones en línea en vivo.', 'Focused hands-on sessions and live online sessions.']
    },
    {
        color: 'lime', image: 'trail', href: './publico.html',
        title: ['Capacitación institucional', 'Institutional training'],
        text: ['Formación diseñada para equipos internos de escuelas, campamentos y organizaciones.', 'Training designed for the teams of schools, camps and organizations.']
    }
];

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
    href: './catalogo.html'
};

// Planes de Solara. `price: null` se muestra como «Por confirmar». Precios en USD de muestra.
export const plans = {
    personas: [
        {
            id: 'curso', name: ['Curso individual', 'Single course'], period: ['Pago único de ejemplo', 'Sample one-time price'],
            seats: ['Para 1 estudiante', 'For 1 student'], price: 39, from: true, highlight: true, cta: ['Elegir un curso', 'Choose a course'], href: './catalogo.html',
            features: { samples: true, syllabus: true, progress: true, full: true, group: false, guide: false }
        }
    ],
    instituciones: [
        {
            id: 'gira', name: ['Programas a medida', 'Custom programs'], period: ['Por proyecto', 'Per project'],
            seats: ['Escuelas, campamentos, ONG y entidades públicas', 'Schools, camps, NGOs and public bodies'], price: null, cta: ['Ver soluciones', 'View solutions'], href: './programas.html',
            features: { samples: true, syllabus: true, progress: true, full: true, group: true, guide: true }
        },
        {
            id: 'grupo', name: ['Capacitación institucional', 'Institutional training'], period: ['Por participante', 'Per participant'],
            seats: ['De 5 a 40 estudiantes', '5 to 40 students'], price: null, group: { min: 5, max: 40, step: 1, start: 10 }, highlight: true,
            cta: ['Consultar disponibilidad', 'Ask about availability'], href: './#escribenos',
            features: { samples: true, syllabus: true, progress: true, full: true, group: true, guide: false }
        }
    ],
    features: [
        ['syllabus', ['Temario completo de cada curso', 'Full syllabus for each course']],
        ['progress', ['Progreso guardado en este navegador', 'Progress saved in this browser']],
        ['full', ['Todas las lecciones del curso', 'Every lesson in the course']],
        ['group', ['Seguimiento por grupo', 'Group follow-up']],
        ['guide', ['Acompañamiento de guías en el campo', 'Guides in the field']]
    ]
};

// Cuenta de DEMOSTRACIÓN para mostrar el panel de un cliente que ya compró cursos.
// No es una persona real y los pagos no ocurrieron: se muestran con la etiqueta «Demostración».
// El progreso de las lecciones sí es el real de este navegador (clave `solara-demo-progress`).
// Las tablas de la versión real con servidor están en `cloudflare/schema.sql`.
export const demoAccount = {
    id: 'demo',
    name: ['Cuenta de demostración', 'Demo account'],
    email: 'cuenta.demo@example.com',
    memberSince: '2026-11-02',
    country: 'CR',
    purchases: [
        { order: 'DEMO-0001', course: 'campo', date: '2026-11-04', amount: 39, method: 'PayPal', status: 'paid' },
        { order: 'DEMO-0002', course: 'biodiversidad', date: '2026-11-12', amount: 39, method: 'PayPal', status: 'paid' }
    ],
    // Cursos con acceso gratuito (sin compra). Vacío: «Lectura del paisaje» queda bloqueado para
    // poder probar el desbloqueo con un pago de demostración.
    freeAccess: [],
    // Cursos que la persona guardó para después.
    wishlist: []
};

// Medios de pago. PayPal está en vista previa: sin cuenta ni Client ID no se abre ni se cobra nada.
// Para activarlo: cuenta de PayPal Business, Client ID público aquí y un Worker que cree y capture
// la orden con la clave secreta (guardada con `wrangler secret put`, nunca en este archivo).
// Códigos de descuento. `percent` o `amount` (USD). Son de DEMOSTRACIÓN mientras no haya pagos reales:
// la versión real debe validar el código y recalcular el total en el servidor.
// Correo para pedir un código de descuento (se muestra debajo del campo en la página de pago).
export let discountContactEmail = 'prueba@prueba.com';

export const discountCodes = [
    { code: 'BIENVENIDA10', percent: 10, label: ['10 % de bienvenida', '10% welcome discount'] },
    { code: 'CAMPO5', amount: 5, label: ['USD 5 de descuento', 'USD 5 off'] }
];

// Portada (index.html): presentación de la ruta «Primeros pasos en el campo».
// Los datos marcados `demo: true` son de EJEMPLO y se muestran con la etiqueta «Dato de ejemplo»:
// cámbialos por los reales (alumnos, calificación y garantía) y pon `demo: false`.
export const salesPage = {
    path: 'observador-de-campo',
    previewVideo: './media/campo-1.mp4',
    students: { value: 2000, demo: true },
    rating: { value: 4.8, reviews: 120, demo: true },
    guarantee: { days: 14, demo: true }
};

// Datos de contacto que se muestran en el pie de todas las páginas.
// POR CONFIRMAR: mientras un dato sea null se muestra «Por confirmar». No inventes datos: pon los
// reales (correo, teléfono o WhatsApp con código de país, horario) cuando estén listos.
export const contactInfo = {
    email: null,
    phone: null,
    whatsapp: null,
    location: ['Costa Rica', 'Costa Rica'],
    hours: null
};

// Mensajes del formulario «Escríbenos» (preguntas, comentarios, quejas y ayuda).
// Sin canal real todavía: con `endpoint: null` el formulario es de DEMOSTRACIÓN y no envía nada.
// Para activarlo: una dirección propia que reciba POST con JSON (por ejemplo, un Worker con su
// propio almacenamiento o correo). No pongas aquí claves ni contraseñas.
export const feedback = { endpoint: null };
// Funciones de las cuentas que dependen del servidor (las anuncia /api/site-data).
export const accountFeatures = { passwordRecovery: false };

// Acceso a las clases: sin pago solo se ven las primeras `freePreviewLessons` clases de cada curso
// (vista previa). Con 0 todas quedan bloqueadas hasta pagar. Ver entitlements.js.
export const access = { freePreviewLessons: 0 };

export const payments = {
    paypal: { enabled: false, clientId: null, currency: 'USD' }
};

export const footerColumns = [
    {
        title: ['Aprender', 'Learn'],
        links: [
            [['Catálogo de cursos', 'Course catalog'], './catalogo.html'],
            [['Campus virtual', 'Virtual campus'], './campus.html']
        ]
    },
    {
        title: ['Solara', 'Solara'],
        links: [
            [['Programas', 'Programs'], './programas.html'],
            [['Becas', 'Scholarships'], './programas.html#becas'],
            [['Público', 'Who it’s for'], './publico.html'],
            [['Blog', 'Blog'], './blog.html']
        ]
    },
    {
        title: ['Ayuda', 'Help'],
        links: [
            [['Escríbenos', 'Write to us'], 'help:'],
            [['Mi campus', 'My campus'], './campus.html#inicio']
        ]
    }
];

export const findCourse = (id) => courses.find((course) => course.id === id);
// A la venta: tiene precio y ya tiene sus clases en video. Los «Próximamente» muestran el precio
// pero no se pueden comprar hasta que se publiquen sus clases.
export const isForSale = (course) => Boolean(course) && course.price !== null && course.sample === true;
export const findSchool = (id) => schools.find((school) => school.id === (schoolAliases[id] ?? id));
export const findPath = (id) => paths.find((path) => path.id === id);
export const coursesForSchool = (school) => courses.filter((course) => course.topic === school.topic);
export const pathsForSchool = (school) => paths.filter((path) => path.school === school.id || path.courses.some((id) => findCourse(id)?.topic === school.topic));
export const pathsForCourse = (id) => paths.filter((path) => path.courses.includes(id));
export const teachersForCourse = (id) => teachers.filter((teacher) => teacher.courses.includes(id));

// Direcciones limpias para buscadores. Cada curso tiene una página estática en español
// (cursos/<id>.html) y otra en inglés con las palabras clave del título (courses/<slug>.html).
// Se generan con `npm run seo:build`; se sirven sin «.html» (por ejemplo /cursos/campo).
export const siteUrl = 'https://solarafieldschool.com';
const slugify = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-[^-]*$/, (rest) => (rest.length > 1 ? rest : ''));
const englishTitle = (id) => englishCourses[id]?.[0] ?? id;

export function pageFile(kind, id, lang = 'es') {
    if (kind === 'course') return lang === 'en' ? `courses/${slugify(englishTitle(id))}.html` : `cursos/${id}.html`;
    if (kind === 'school') return lang === 'en' ? `school-${slugify(findSchool(id).title[1])}.html` : `escuela-${id}.html`;
    return lang === 'en' ? `path-${slugify(findPath(id).title[1])}.html` : `ruta-${id}.html`;
}
export const pageHref = (kind, id, lang = 'es') => `./${pageFile(kind, id, lang)}`;
export const pageUrl = (kind, id, lang = 'es') => `${siteUrl}/${pageFile(kind, id, lang).replace(/\.html$/, '')}`;

// Con servidor: el catálogo, los ajustes y la cuenta salen de la base de datos (ver backend.js).
// Los módulos que importan data.js esperan a que esto termine, así nunca ven los datos fijos.
if (backend) {
    const result = await loadBackend({ courses, englishCourses, schools, paths, salesPage, contactInfo, access, payments, discountCodes, feedback, demoAccount, teachers, accountFeatures });
    if (result.discountEmail !== null) discountContactEmail = result.discountEmail;
}
