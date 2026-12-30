// Columnas y palabras de las descargas del panel que comparten el servidor (server/src/models/Report.js) y la demostración
// (site/admin/models/demo/lists.js). Así un archivo dice lo mismo en los dos lados.
//
// Cada columna: [encabezado en español, encabezado en inglés, tipo]. El tipo lo usa el Excel (site/admin/core/xlsx.js): date,
// money, int o, sin nada, texto.
import { countries, educationLevels } from './account-fields.js';
import { topics } from './posts.js';
import { ORIGINS } from './source-rules.js';
import { STAGES } from './prospect-rules.js';
import { INTEREST_LEVELS } from './interest-levels.js';

export const COLUMNS = {
    users: {
        id: ['Identificador', 'ID'], email: ['Correo', 'Email'], full_name: ['Nombre completo', 'Full name'], first_name: ['Nombre', 'First name'], last_name: ['Apellidos', 'Last name'],
        role: ['Rol', 'Role'], status: ['Estado de la cuenta', 'Account status'], country: ['País', 'Country'], phone: ['Teléfono', 'Phone'], profession: ['Profesión u ocupación', 'Profession or occupation'],
        education_level: ['Nivel de estudios', 'Education level'], language: ['Idioma', 'Language'], marketing_opt_in: ['Acepta novedades', 'Opted in to news'], terms_version: ['Versión de las condiciones', 'Terms version'],
        terms_accepted_at: ['Aceptó las condiciones', 'Accepted the terms', 'date'], adult_confirmed_at: ['Confirmó ser mayor de edad', 'Confirmed being an adult', 'date'], created_at: ['Cuenta desde', 'Joined', 'date'], last_login_at: ['Último inicio de sesión', 'Last sign-in', 'date']
    },
    orders: {
        id: ['Pedido', 'Order'], status: ['Estado', 'Status'], provider: ['Medio de pago', 'Payment method'], email: ['Correo', 'Email'], buyer_name: ['Comprador', 'Buyer'], buyer_country: ['País', 'Country'],
        subtotal: ['Subtotal', 'Subtotal', 'money'], discount: ['Descuento', 'Discount', 'money'], total: ['Total', 'Total', 'money'], currency: ['Moneda', 'Currency'], coupon_code: ['Cupón', 'Coupon'],
        provider_capture_id: ['Número de cobro', 'Charge number'], created_at: ['Fecha del pedido', 'Order date', 'date'], paid_at: ['Fecha de pago', 'Payment date', 'date'], refunded_at: ['Fecha de reembolso', 'Refund date', 'date'],
        course_names: ['Cursos', 'Courses'], courses: ['Identificadores de los cursos', 'Course IDs'], credits_used: ['Créditos usados', 'Credits used', 'int'], credits_value: ['Pagado con créditos', 'Paid with credits', 'money'],
        refunded: ['Devuelto', 'Refunded', 'money'], terms_version: ['Versión de las condiciones', 'Terms version'], terms_accepted_at: ['Aceptó las condiciones', 'Accepted the terms', 'date']
    },
    enrollments: {
        email: ['Correo', 'Email'], full_name: ['Nombre', 'Name'], course_name: ['Curso', 'Course'], course_id: ['Identificador del curso', 'Course ID'], source: ['Origen', 'Source'], order_id: ['Pedido', 'Order'], granted_at: ['Acceso desde', 'Access since', 'date']
    },
    subscribers: {
        email: ['Correo', 'Email'], name: ['Nombre', 'Name'], country: ['País', 'Country'], profession: ['Profesión u ocupación', 'Profession or occupation'], interest: ['Tema que le interesa', 'Topic of interest'],
        language: ['Idioma', 'Language'], source: ['Dónde se suscribió', 'Signed up on'], status: ['Estado', 'Status'], consent_at: ['Aceptó recibirlo', 'Agreed to receive it', 'date'], created_at: ['Fecha', 'Date', 'date']
    },
    syllabus: {
        created_at: ['Fecha', 'Date', 'date'], name: ['Nombre', 'Name'], email: ['Correo', 'Email'], course_name: ['Curso', 'Course'], course_id: ['Identificador del curso', 'Course ID'],
        phone: ['Teléfono', 'Phone'], profession: ['Profesión u ocupación', 'Profession or occupation'], interest: ['Grado de interés', 'Level of interest'], language: ['Idioma', 'Language'], marketing: ['Pidió el boletín', 'Asked for the newsletter']
    },
    sources: {
        title: ['Título', 'Title'], author: ['Autor o institución', 'Author or institution'], year: ['Año', 'Year', 'int'], url: ['Dirección', 'Address'], origin: ['Clase de fuente', 'Kind of source'], topic: ['Tema', 'Topic'], supports: ['Qué respalda', 'What it supports'],
        checks: ['Criterios que cumple', 'Checks it passes'], updated_at: ['Actualizada', 'Updated', 'date']
    },
    surveys: {
        day: ['Fecha', 'Date'], course_name: ['Curso', 'Course'], clarity: ['Clases claras (1 a 5)', 'Clear lessons (1 to 5)', 'int'], useful: ['Útil (1 a 5)', 'Useful (1 to 5)', 'int'], recommend: ['Lo recomienda (1 a 5)', 'Would recommend (1 to 5)', 'int'], comment: ['Comentario', 'Comment']
    },
    prospects: {
        name: ['Institución', 'Institution'], contact: ['Contacto', 'Contact'], email: ['Correo', 'Email address'], people: ['Personas', 'People', 'int'], stage: ['Etapa', 'Stage'], owner_name: ['Responsable', 'Owner'], next_step: ['Próximo paso', 'Next step'], next_on: ['Fecha del próximo paso', 'Next step date'], note: ['Notas', 'Notes'], created_at: ['Desde', 'Since']
    },
    feedback: {
        created_at: ['Fecha', 'Date', 'date'], kind: ['Tipo', 'Type'], status: ['Estado', 'Status'], topic: ['Tema', 'Topic'], reference: ['Referencia', 'Reference'], name: ['Nombre', 'Name'], email: ['Correo', 'Email'],
        page: ['Página', 'Page'], message: ['Mensaje', 'Message'], admin_note: ['Nota fija', 'Pinned note'], team_notes: ['Notas del equipo', 'Team notes']
    }
};

// Tipo de las columnas de Interesados, Estudiantes, Becas y Entregas, por su encabezado en español. Las demás son texto.
export const TYPES = {
    Fecha: 'date', 'Aceptó que lo contacten': 'date', Avisado: 'date', 'Clases completadas': 'int', 'Clases del curso': 'int', 'Última clase': 'date', 'Acceso desde': 'date', 'Beca usada': 'date',
    Entregada: 'date', Revisada: 'date', Intento: 'int', Nota: 'int', Archivos: 'int'
};

// Cómo se dice cada valor que en la base es una palabra interna: [español, inglés].
const words = (list) => Object.fromEntries(list.map(([key, ...names]) => [key, names]));
const LANGUAGES = { es: ['Español', 'Spanish'], en: ['Inglés', 'English'] };
export const WORDS = {
    users: {
        role: { student: ['Estudiante', 'Student'], editor: ['Colaborador', 'Collaborator'], admin: ['Administrador', 'Administrator'] }, status: { active: ['Activa', 'Active'], disabled: ['Desactivada', 'Deactivated'] }, language: LANGUAGES,
        education_level: words(educationLevels), country: words(countries)
    },
    orders: {
        buyer_country: words(countries), status: { unfinished: ['Sin terminar', 'Not finished'], review: ['En revisión de PayPal', 'Under review by PayPal'], paid: ['Pagado', 'Paid'], failed: ['Fallido', 'Failed'], refunded: ['Reembolsado', 'Refunded'], cancelled: ['Cancelado', 'Canceled'] },
        provider: { paypal: ['PayPal', 'PayPal'], demo: ['Demostración', 'Demo'], manual: ['Manual', 'Manual'], free: ['Gratis (cupón)', 'Free (coupon)'] }
    },
    enrollments: { source: { organization: ['Su organización', 'Their organization'], purchase: ['Compra', 'Purchase'], admin: ['Dado por el equipo', 'Given by the team'], scholarship: ['Beca', 'Scholarship'], free: ['Gratis', 'Free'] } },
    subscribers: {
        country: words(countries), language: LANGUAGES, interest: topics, source: { blog: ['Blog', 'Blog'], syllabus: ['Al pedir un programa', 'Syllabus request'] }, status: { active: ['Suscrito', 'Subscribed'], left: ['De baja', 'Unsubscribed'] }
    },
    syllabus: { language: LANGUAGES, interest: words(INTEREST_LEVELS) },
    sources: { origin: words(ORIGINS), topic: topics },
    surveys: {},
    prospects: { stage: words(STAGES) },
    feedback: {
        kind: { pregunta: ['Pregunta', 'Question'], comentario: ['Comentario', 'Comment'], queja: ['Queja', 'Complaint'], ayuda: ['Ayuda', 'Help'] }, status: { new: ['Nuevo', 'New'], read: ['Leído', 'Read'], resolved: ['Resuelto', 'Resolved'] },
        topic: { cursos: ['Cursos y clases', 'Courses and lessons'], campus: ['Cuenta y campus', 'Account and campus'], pagos: ['Pagos y precios', 'Payments and pricing'], programas: ['Programas de campo', 'Field programs'], instituciones: ['Escuelas e instituciones', 'Schools and institutions'], 'datos personales': ['Datos personales', 'Personal data'], opinion: ['Opinión de un curso', 'Course review'], otro: ['Otro', 'Other'] }
    }
};
