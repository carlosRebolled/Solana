// Vistas de ajustes del sitio y registro de cambios.
import { esc, when, money, fileSize, dateText, plural } from '../core/format.js';
import { filterBar, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { field, fieldGroup, select, check, head, empty, noMatches, pager, factRow, sections } from '../core/html.js';

// ---------- Ajustes ----------

// Partes de la página, con la clave que lleva «#/ajustes?seccion=…».
const SETTING_PARTS = [['pagos', 'Pagos'], ['acceso', 'Acceso a las clases'], ['contacto', 'Contacto'], ['portada', 'Portada'], ['creditos', 'Créditos y referidos'], ['descuentos', 'Descuentos']];
// Qué cambia en el sitio cada tema.
const effect = (text) => `<p class="adm-muted adm-small"><strong>En el sitio:</strong> ${text}</p>`;

const saveButton = '<div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">Guardar</button></div>';

// Créditos por tarea (ajuste `rewards`). Los valores predeterminados son los de server/src/models/Setting.js.
export const REWARD_DEFAULTS = { enabled: true, creditCents: 1, maxPercent: 50, profile: 50, lesson: 10, course: 200, streak: 100, review: 100, purchasePercent: 5, referrer: 500, referred: 500 };
const REWARD_FIELDS = [
    ['referrer', 'Quien invita, cuando su amigo compra por primera vez'], ['referred', 'Amigo invitado, con su primera compra'],
    ['profile', 'Completar el perfil (una vez)'], ['lesson', 'Cada clase terminada'], ['course', 'Cada curso terminado'],
    ['streak', 'Cada 7 días seguidos de estudio'], ['review', 'Opinión de un curso terminado (una vez por curso)']
];

export function rewardsSection(value = {}) {
    const rewards = { ...REWARD_DEFAULTS, ...value };
    const number = (name, label, help, attrs = 'min="0" max="100000" step="1"') => field(name, label, rewards[name], { type: 'number', attrs, help });
    return `<section class="adm-card" id="rewards-settings" data-part="creditos"><h2>Créditos y referidos</h2>
        ${effect('lo que cada estudiante gana al avanzar o invitar, el descuento que puede usar al pagar y el bloque «Invita y gana» de la portada.')}
        <p class="adm-muted adm-small">Los créditos son descuentos en cursos de Solara: no se pueden pasar a otra persona ni cambiar por dinero. Se ganan con estas tareas y se usan al pagar, hasta el tope que elijas. El servidor revisa cada tarea y nunca la premia dos veces.</p>
        <form data-key="rewards" class="adm-form" novalidate>
            <div class="wide">${check('enabled', 'Programa activo: se ganan y se usan créditos, y la portada muestra «Invita y gana»', rewards.enabled)}</div>
            ${number('creditCents', 'Valor de 1 crédito al pagar (centavos de dólar)', 'Con 1, 100 créditos = USD 1.', 'min="1" max="100" step="1"')}
            ${number('maxPercent', 'Parte máxima de un pedido que se paga con créditos (%)', 'Con 50, un curso de USD 40 se puede pagar hasta USD 20 con créditos.', 'min="0" max="100" step="1"')}
            ${number('purchasePercent', 'Parte de cada compra que vuelve en créditos (%)', 'Se calcula sobre lo pagado, sin contar los créditos usados. Con 0 no se devuelve nada.', 'min="0" max="50" step="1"')}
            ${REWARD_FIELDS.map(([name, label]) => number(name, `Créditos: ${label}`, '')).join('')}
            ${saveButton}</form></section>`;
}

// PayPal se queda apagado a propósito hasta tener la cuenta oficial de la escuela: no es una falla. Se dice
// con calma y con los pasos que faltan. `missing` (lo que falta en el servidor): client, secret, live (las
// claves cargadas son de prueba) y webhook.
const PAYPAL_KEYS = { client: 'el identificador de la app (Client ID)', secret: 'la clave secreta (Secret)', webhook: 'el número del aviso automático (Webhook ID)' };
const sentence = (items) => items.join(', ').replace(/, ([^,]*)$/, ' y $1');

export function paymentsSection(paypal, demoPayments) {
    const missing = paypal.missing ?? (paypal.enabled ? [] : ['client', 'secret', 'webhook']);
    const keys = Object.keys(PAYPAL_KEYS).filter((key) => missing.includes(key)).map((key) => PAYPAL_KEYS[key]);
    const account = missing.includes('client') || missing.includes('secret');
    const steps = [
        account ? 'Crear la cuenta de PayPal Business de la escuela.' : '',
        missing.includes('live') ? 'Cambiar las claves de prueba por las de la cuenta real: pídeselo a quien da soporte técnico.' : '',
        keys.length ? `${account ? 'Cargar las claves de esa cuenta' : 'Conectar el aviso automático de PayPal'}: pídeselo a quien da soporte técnico.` : ''
    ].filter(Boolean);
    // Los pasos con el comando, para quien los hace.
    const technical = steps.length ? `<details class="adm-optional"><summary>Para soporte técnico</summary><p>En la computadora del proyecto: <code class="adm-code">npm.cmd run server:paypal-keys</code>.${missing.includes('live') ? ' Las claves cargadas son de prueba: van las de la cuenta real (Live).' : ''}${keys.length ? ` Falta ${sentence(keys)}.` : ''}</p><p>Quedan como secretos del servidor, nunca en el panel ni en el código. El detalle está en server/README.md.</p></details>` : '';
    const webhook = paypal.webhook ? '<span class="adm-badge ok">Configurado</span>' : `<span class="adm-badge${paypal.enabled ? ' warn' : ''}">${paypal.enabled ? 'Sin configurar' : 'Pendiente'}</span>`;
    return `<section class="adm-card" id="payments" data-part="pagos"><h2>Pagos</h2>
            ${effect('si la gente puede pagar un curso con dinero.')}<ul class="adm-list">
            <li><span>PayPal</span>${paypal.enabled ? `<span class="adm-badge ok">Conectado · ${paypal.env === 'live' ? 'pagos reales' : 'modo de pruebas'}</span>` : '<span class="adm-badge">Apagado</span>'}</li>
            <li><span>Aviso automático de PayPal</span>${webhook}</li>
            <li><span>Pagos de demostración</span>${demoPayments ? '<span class="adm-badge bad">Activos: desactivar antes de abrir</span>' : '<span class="adm-badge ok">Desactivados</span>'}</li></ul>
            ${paypal.enabled ? '' : '<p>PayPal está apagado a propósito mientras no exista la cuenta oficial de la escuela. No es una falla: los pedidos gratis, las becas y los accesos que das en «Personas» funcionan igual.</p>'}
            ${steps.length ? `<h3>${paypal.enabled ? 'Lo que falta' : 'Para encenderlo'}</h3><ol class="adm-steps">${steps.map((step) => `<li>${step}</li>`).join('')}${paypal.enabled ? '' : '<li>Listo: los pagos se activan solos y aquí dirá «Conectado».</li>'}</ol>` : ''}
            ${technical}<p class="adm-muted adm-small">Por seguridad, las claves de PayPal no se escriben ni se ven en el panel.</p></section>`;
}

// `demo`: versión de demostración, donde los cambios no llegan al sitio.
export function settingsPage({ settings, paypal, demoPayments, paths, demo = false }) {
    const { access, contactInfo: contact, salesPage: sales, discountContactEmail } = settings;
    const rewards = { ...REWARD_DEFAULTS, ...settings.rewards };
    const preview = Number(access.freePreviewLessons) || 0;
    const missing = [['email', 'Correo'], ['phone', 'Teléfono'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['facebook', 'Facebook']].filter(([key]) => !contact[key]).map(([, name]) => name);
    const go = (key, text) => `<a href="#/ajustes?seccion=${key}" data-goto="${key}">${text}</a>`;
    // Cómo está cada cosa hoy: lo apagado se dice sin alarma y lleva a su tema.
    const facts = [
        ['Pagos con PayPal', go('pagos', paypal.enabled ? paypal.env === 'live' ? 'Encendidos' : 'En pruebas' : 'Apagados')],
        ['Vista previa', go('acceso', preview ? `${plural(preview, 'clase gratis', 'clases gratis')} por curso` : 'Sin clases gratis')],
        ['Créditos y referidos', go('creditos', rewards.enabled ? 'Encendidos' : 'Apagados')],
        ['No sale en el pie', go('contacto', missing.length ? sentence(missing) : 'Nada: está completo')]
    ];
    const soft = (text) => `<span class="adm-count-soft">${text}</span>`;
    const marks = { pagos: paypal.enabled ? '' : soft('Apagado'), creditos: rewards.enabled ? '' : soft('Apagado'), contacto: contact.email ? '' : '<span class="adm-index-warn"></span><span class="sr-only">Falta el correo</span>' };
    return `${head('Ajustes del sitio', demo ? 'Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.' : 'Lo que cambies aquí se ve en el sitio en menos de un minuto.')}
        ${factRow(facts)}
        ${sections('Temas de los ajustes', '#/ajustes', SETTING_PARTS.map(([key, name]) => [key, name, marks[key]]), `${paymentsSection(paypal, demoPayments)}
        <section class="adm-card" data-part="acceso"><h2>Acceso a las clases</h2>${effect('cuántas clases de cada curso se pueden ver sin comprarlo.')}<form data-key="access" class="adm-form" novalidate>
            ${field('freePreviewLessons', 'Clases de vista previa por curso', access.freePreviewLessons, { type: 'number', attrs: 'min="0" max="50" step="1"', help: 'Las primeras N clases de cada curso publicado se ven gratis. Con 0, todo queda bloqueado hasta pagar.' })}
            ${saveButton}</form></section>
        <section class="adm-card" data-part="contacto"><h2>Contacto (pie de página)</h2>${effect('los datos que salen al final de todas las páginas. Lo que dejes vacío no se muestra.')}<form data-key="contactInfo" class="adm-form" novalidate>
            ${fieldGroup('Para escribir o llamar', `${field('email', 'Correo', contact.email ?? '', { type: 'email' })}${field('phone', 'Teléfono', contact.phone ?? '', { attrs: 'maxlength="40"', help: 'Con código de país, por ejemplo +506 2222 2222.' })}
            ${field('whatsapp', 'WhatsApp', contact.whatsapp ?? '', { attrs: 'maxlength="40"', help: 'Con código de país, como el teléfono.' })}`)}
            ${fieldGroup('Redes', `${field('instagram', 'Instagram', contact.instagram ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.instagram.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}${field('facebook', 'Facebook', contact.facebook ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.facebook.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}`)}
            ${fieldGroup('Lugar y horario', `${field('location_es', 'Ubicación (español)', contact.location?.[0] ?? '')}${field('location_en', 'Ubicación (inglés)', contact.location?.[1] ?? '')}
            ${field('hours_es', 'Horario (español)', contact.hours?.[0] ?? '')}${field('hours_en', 'Horario (inglés)', contact.hours?.[1] ?? '')}`)}
            ${saveButton}</form></section>
        <section class="adm-card" data-part="portada"><h2>Portada</h2>${effect('la ruta de aprendizaje que se presenta en la página de inicio.')}<form data-key="salesPage" class="adm-form" novalidate>
            ${select('path', 'Ruta que se presenta', paths.map((path) => [path.id, path.title_es]), sales.path)}
            <div class="adm-note wide" id="sales-page-note"><h3>Todavía no se muestran en el sitio</h3><p class="adm-muted adm-small">Puedes dejar listos estos datos, pero por ahora la portada no los usa: el video, los estudiantes, la calificación, las opiniones y los días de garantía se guardan y no se ven en ninguna página.</p></div>
            ${field('introVideo', 'Video de presentación («¿Qué es Solara?»)', sales.introVideo ?? '', { wide: true, help: 'Déjalo vacío mientras no esté listo. Cuando lo tengas, pide a quien da soporte técnico que lo suba y escribe aquí la dirección que te dé, por ejemplo ./media/presentacion.mp4.' })}
            ${field('students', 'Estudiantes', sales.students?.value ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('rating', 'Calificación (0 a 5)', sales.rating?.value ?? 0, { type: 'number', attrs: 'min="0" max="5" step="0.1"' })}
            ${field('reviews', 'Cantidad de opiniones', sales.rating?.reviews ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('guarantee', 'Días de garantía', sales.guarantee?.days ?? 0, { type: 'number', attrs: 'min="0" max="365" step="1"' })}
            <div class="wide">${check('demo', 'Estas cifras son de ejemplo', sales.students?.demo || sales.rating?.demo || sales.guarantee?.demo)}<small class="adm-muted">Desmárcalo solo cuando las cifras sean reales.</small></div>
            ${saveButton}</form></section>
        ${rewardsSection(settings.rewards)}
        <section class="adm-card" data-part="descuentos"><h2>Descuentos</h2>${effect('el correo que ve quien quiere pedir un código al pagar.')}<form data-key="discountContactEmail" class="adm-form" novalidate>
            ${field('email', 'Correo para pedir un código', discountContactEmail ?? '', { type: 'email', help: 'Se muestra en la página de pago. Vacío = no se muestra.' })}
            ${saveButton}</form></section>`)}`;
}

// ---------- Registro ----------

export const ACTIONS = {
    'course.create': 'Creó el curso', 'course.update': 'Editó el curso', 'course.delete': 'Borró el curso', 'lesson.create': 'Agregó la clase', 'lesson.update': 'Editó la clase',
    'lesson.delete': 'Borró la clase', 'lesson.reorder': 'Reordenó las clases de', 'lesson.file': 'Adjuntó a una clase el archivo', 'lesson.file.remove': 'Quitó de una clase el archivo',
    'media.image': 'Subió la imagen', 'media.logo': 'Subió el logo', 'media.video': 'Subió un video a', 'media.video.remove': 'Quitó un video de', 'media.import': 'Trajo al panel los archivos del',
    'media.delete': 'Borró el archivo', 'media.restore': 'Volvió a la versión original de', 'media.folder': 'Cambió de carpeta', 'media.folder.create': 'Creó la carpeta', 'media.folder.delete': 'Borró la carpeta', 'school.create': 'Creó la escuela', 'school.update': 'Editó la escuela', 'school.delete': 'Borró la escuela', 'path.create': 'Creó la ruta',
    'path.update': 'Editó la ruta', 'path.delete': 'Borró la ruta', 'post.create': 'Escribió el artículo', 'post.update': 'Editó el artículo', 'post.delete': 'Borró el artículo', 'coupon.create': 'Creó el cupón', 'coupon.update': 'Editó el cupón', 'coupon.delete': 'Borró el cupón', 'coupon.disable': 'Desactivó el cupón',
    'agreement.create': 'Creó el convenio', 'agreement.update': 'Editó el convenio', 'agreement.disable': 'Desactivó el convenio', 'agreement.delete': 'Borró el convenio',
    'certificate.revoke': 'Anuló el certificado', 'certificate.restore': 'Volvió a validar el certificado', 'lead.update': 'Cambió la marca de avisado del interesado', 'lead.delete': 'Borró al interesado',
    'user.create': 'Creó la cuenta', 'user.update': 'Editó la cuenta', 'user.delete': 'Borró la cuenta', 'user.sessions.revoke': 'Cerró las sesiones de', 'user.reset_link': 'Generó un enlace de contraseña para',
    'enrollment.grant': 'Dio acceso a', 'enrollment.revoke': 'Quitó acceso a', 'order.refund': 'Reembolsó el pedido', 'feedback.update': 'Actualizó el mensaje', 'feedback.delete': 'Borró el mensaje', 'feedback.escalate': 'Pasó a la administración el mensaje', 'feedback.release': 'Quitó de la administración el mensaje',
    'notification.send': 'Envió la notificación', 'notification.withdraw': 'Retiró la notificación',
    'chat.close': 'Cerró el chat con', 'chat.reopen': 'Reabrió el chat con', 'chat.assign': 'Empezó a atender el chat con', 'chat.release': 'Dejó de atender el chat con', 'template.update': 'Editó la respuesta guardada', 'template.delete': 'Borró la respuesta guardada',
    'mail.send': 'Envió el correo', 'mail.delete': 'Borró del historial el correo', 'settings.update': 'Cambió el ajuste', 'credits.adjust': 'Ajustó los créditos de', export: 'Exportó', 'setup.admin': 'Instaló el primer administrador'
};

// Qué se cambió: primero su nombre, si quedó en el detalle, y en pequeño el identificador interno.
// `target_name`: su nombre de hoy, que pone el servidor si todavía existe. Lo que tiene ficha o lista propia lleva enlace.
const LINKS = {
    user: (id) => `#/personas/${encodeURIComponent(id)}`, enrollment: (id) => `#/personas/${encodeURIComponent(id)}`, credits: (id) => `#/personas/${encodeURIComponent(id)}`, course: (id) => `#/cursos/${encodeURIComponent(id)}`,
    chat: (id) => `#/chat/${encodeURIComponent(id)}`, order: (id) => listUrl('pedidos', { q: id }), coupon: (id) => listUrl('cupones', { q: id }), agreement: (id, name) => listUrl('convenios', { q: name })
};
const EXPORT_NAMES = { users: 'las personas', orders: 'los pedidos', enrollments: 'los accesos', leads: 'los interesados', feedback: 'los mensajes', students: 'los estudiantes de un curso', scholarships: 'las becas usadas', income: 'los ingresos (Excel)' };
const SETTING_NAMES = { texts: 'Textos del sitio', rewards: 'Créditos y referidos', access: 'Acceso a las clases', contactInfo: 'Contacto', discountContactEmail: 'Correo de descuentos', salesPage: 'Portada' };

const CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]+$/i;
function auditTarget({ action, target, target_name: current, detail }) {
    if (action === 'export') return `<strong>${esc(EXPORT_NAMES[target] ?? target ?? '')}</strong>`;
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    const name = action === 'settings.update' ? SETTING_NAMES[target] : current ?? ['title', 'institution', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string');
    const [area, verb] = action.split('.');
    // Sin nombre de hoy, lo que tenía ficha ya no existe: no se enlaza.
    const link = target && verb !== 'delete' && (current || ['order', 'coupon'].includes(area)) ? LINKS[area]?.(target, current) : '';
    const code = CODE.test(target ?? '');
    if (!name && code) return null;
    const strong = `<strong>${esc(name || target || '')}</strong>`;
    return `${link ? `<a href="${esc(link)}">${strong}</a>` : strong}${name && name !== target && action !== 'settings.update' && !current && !code ? `<br><span class="adm-muted adm-small">${esc(target ?? '')}</span>` : ''}`;
}

// Lo mismo sin nombre: «Borró un mensaje», «Dio acceso a una cuenta».
export function namelessText(action) {
    const label = ACTIONS[action] ?? 'Hizo un cambio';
    if (/ (a|de|para|con)$/.test(label)) return `${label} ${/^(course|lesson|media)/.test(action) ? 'un curso' : action.startsWith('chat') ? 'un estudiante' : 'una cuenta'}`;
    return label.replace(/ el (?=[^ ]+$)/, ' un ').replace(/ la (?=[^ ]+$)/, ' una ').replace(' el correo', ' un correo');
}
// Qué se hizo y sobre qué. Si de eso ya solo queda un código interno, no se muestra: va en el «title», por si hace falta.
export function auditPhrase(entry) {
    const target = auditTarget(entry);
    return target === null ? `<span title="${esc(entry.target)}">${esc(namelessText(entry.action))}</span>` : `${esc(ACTIONS[entry.action] ?? entry.action)} ${target}`;
}

// El detalle se guarda como datos ({"price_cents":4900}) y se lee como «Precio: USD 49». Lo que no está en la lista
// sale con su nombre interno, para no ocultar nada.
const DETAIL_NAMES = {
    title: 'Nombre', title_es: 'Título', title_en: 'Título en inglés', status: 'Estado', price_cents: 'Precio', early_price_cents: 'Precio Early Bird', launch_date: 'Lanzamiento', position: 'Orden', level: 'Nivel', image: 'Imagen', topic: 'Tema', wave: 'Ola',
    email: 'Correo', full_name: 'Nombre', first_name: 'Nombre', last_name: 'Apellidos', role: 'Permiso', phone: 'Teléfono', country: 'País', course: 'Curso', courses: 'Cursos', source: 'Origen', amount: 'Cantidad', note: 'Nota', notified: 'Avisado', active: 'Activo', code: 'Código', kind: 'Tipo', value: 'Valor', audience: 'Para quién', people: 'Personas',
    label_es: 'Texto', max_uses: 'Usos máximos', expires_at: 'Vence', institution: 'Institución', contact: 'Contacto', seats: 'Cupos', notes: 'Notas', rows: 'Filas', from: 'Desde', to: 'Hasta', size: 'Tamaño', folder: 'Carpeta', section: 'Sección', moved: 'Archivos movidos',
    texts: 'Textos cambiados', imported: 'Archivos', name: 'Nombre', revoke: 'Quitó el acceso', recordOnly: 'Solo registro', paypal: 'Reembolso de PayPal', days: 'Días', enabled: 'Activo', q: 'Buscó', provider: 'Medio', access: 'Última visita', sort: 'Orden', coupon: 'Cupón', date: 'Fecha usada', state: 'Avance', marketing: 'Acepta novedades', language: 'Idioma', agreement: 'Convenio', lessons: 'Clases', reason: 'Motivo', received: 'Recibido', location: 'Lugar', hours: 'Horario', guarantee: 'Garantía',
    description_es: 'Descripción', description_en: 'Descripción en inglés', audience_es: 'Para quién es', audience_en: 'Para quién es, en inglés', label_en: 'Texto en inglés', profession: 'Profesión', education_level: 'Estudios', marketing_opt_in: 'Acepta novedades',
    keys: 'Archivos', type: 'Tipo', sender: 'Lo envió', user: 'Persona', answered: 'Respondidos', escalated: 'Para la administración', areas: 'Partes del panel', es: 'Español', en: 'Inglés',
    whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', path: 'Ruta', introVideo: 'Video de presentación', students: 'Estudiantes', demo: 'De ejemplo', rating: 'Calificación', reviews: 'Opiniones', freePreviewLessons: 'Clases gratis por curso',
    creditCents: 'Valor de un crédito, en centavos', maxPercent: 'Tope por pedido (%)', purchasePercent: 'Parte de la compra que vuelve (%)', referrer: 'Quien invita', referred: 'Amigo invitado', profile: 'Completar el perfil', lesson: 'Clase terminada', streak: '7 días seguidos', review: 'Opinión'
};
const DETAIL_VALUES = { published: 'Publicado', coming_soon: 'Próximamente', draft: 'Borrador', archived: 'Archivado', admin: 'Administrador', editor: 'Colaborador', student: 'Estudiante', new: 'Nuevo', read: 'Leído', resolved: 'Resuelto', percent: 'Porcentaje', scholarship: 'Beca', active: 'Activa', disabled: 'Desactivada', team: 'Equipo', paid: 'Pagado', pending: 'Pendiente', refunded: 'Reembolsado', notified: 'Avisado', enrolled: 'Ya tiene el curso', not_started: 'Sin empezar', stalled: 'Se detuvo', finished: 'Terminó', none: 'Ninguno', never: 'Nunca', course: 'Un curso', all: 'Todos los estudiantes', user: 'Una persona', notice: 'Aviso', news: 'Novedad', answer: 'Respuesta', reply: 'Respuesta', other: 'Otros', yes: 'Sí', no: 'No', open: 'Por atender', leads: 'Interesados', es: 'Español', en: 'Inglés', purchase: 'Compra', free: 'Gratis', pregunta: 'Pregunta', comentario: 'Comentario', queja: 'Queja', ayuda: 'Ayuda' };
// Datos de sí o no que la base de datos guarda como 1 o 0.
const FLAGS = ['active', 'is_preview', 'marketing_opt_in'];
function detailValue(key, value) {
    if (value === null || value === '') return 'vacío';
    if (typeof value === 'boolean') return value ? 'sí' : 'no';
    if (FLAGS.includes(key) && (value === 0 || value === 1)) return value ? 'sí' : 'no';
    if (/_at$|_date$/.test(key) && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.length > 10 ? when(value) : dateText(value);
    // Una lista guardada como texto ('["aves"]') se lee como lista.
    if (typeof value === 'string' && /^\[.*\]$/.test(value)) { try { return detailValue(key, JSON.parse(value)); } catch { /* era un texto entre corchetes */ } }
    if (key.endsWith('_cents')) return money(Number(value) / 100);
    if (key === 'size') return fileSize(Number(value));
    if (Array.isArray(value)) return value.length ? value.map((item) => detailValue('', item)).join(', ') : 'ninguno';
    if (typeof value === 'object') return `(${detailText(value)})`;
    return DETAIL_VALUES[value] ?? String(value);
}
const detailText = (data) => Object.entries(data).map(([key, value]) => `${DETAIL_NAMES[key] ?? key}: ${detailValue(key, value)}`).join(' · ');
// Al crear, enviar o descargar, un dato vacío solo dice que no se llenó. Al editar, que alguien lo borró: ahí sí se muestra.
const FIRST_TIME = /\.(create|send|grant)$|^export$/;
// `known`: el nombre que ya se lee al lado; no se repite.
export function auditDetail(detail, known = null, action = '') {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* cortado por largo: se muestra tal cual */ }
    if (typeof data === 'string') return data;
    if (!data || typeof data !== 'object') return detail ?? '';
    const shown = Array.isArray(data) ? { valores: data } : { ...data };
    // Los códigos internos de la clase y del archivo no le dicen nada a quien lee. (En los créditos, `lesson` es un número.)
    if (typeof shown.lesson === 'string') delete shown.lesson;
    delete shown.file;
    delete shown.key;
    if (FIRST_TIME.test(action)) for (const [key, value] of Object.entries(shown)) if (value === null || value === '') delete shown[key];
    for (const key of ['title', 'name', 'email']) if (known && shown[key] === known) delete shown[key];
    return detailText(shown);
}

// Partes del panel por las que se filtra el registro: con qué empieza la acción de cada una (ver ACTIONS).
export const AUDIT_AREAS = [['', 'Todo'], ['course,lesson', 'Cursos y clases'], ['school,path', 'Escuelas y rutas'], ['media', 'Archivos'], ['post', 'Blog'], ['user,enrollment,credits,certificate,setup', 'Personas'], ['order,coupon', 'Pedidos y cupones'], ['agreement', 'Convenios'], ['lead', 'Interesados'], ['chat,template', 'Chat'], ['feedback', 'Mensajes'], ['mail', 'Correos'], ['notification', 'Notificaciones'], ['settings', 'Ajustes'], ['export', 'Descargas']];

// Filtros del registro, con el nombre que llevan en la dirección. `auditQuery` los pasa a los del servidor.
export const AUDIT_FILTERS = ['q', 'area', 'persona', 'desde', 'hasta'];
export const auditQuery = (filters) => ({ q: filters.q, area: filters.area, user: filters.persona, from: filters.desde, to: filters.hasta });

// `user_label`: correo de quien hizo el cambio, si su cuenta ya se borró.
export const auditPage = ({ data, filters: given = {} }) => {
    const filters = { q: '', area: '', persona: '', desde: '', hasta: '', ...given };
    const people = data.people ?? [];
    const more = `${filterDate('desde', 'Desde', filters.desde)}${filterDate('hasta', 'Hasta', filters.hasta)}<button class="adm-btn ghost sm" type="submit">Aplicar</button>`;
    return `${head('Registro de cambios', 'Quién cambió qué en el panel. No se puede editar ni borrar desde aquí.')}
    ${filterBar({ id: 'audit-search', label: 'Buscar en el registro', hint: 'Persona, nombre o detalle', q: filters.q, selects: filterSelect('area', 'Sección', AUDIT_AREAS, filters.area) + filterSelect('persona', 'Quién', [['', 'Todo el equipo'], ...people.map((row) => [row.id, row.name])], filters.persona), more: moreFilters(filters, ['desde', 'hasta'], more) })}
    ${filterSummary({ section: 'registro', filters, ...data, one: 'cambio', many: 'cambios', labels: { q: searchLabel, area: (value) => AUDIT_AREAS.find(([key]) => key === value)?.[1], persona: (value) => `Lo hizo ${people.find((row) => row.id === value)?.name ?? 'una cuenta borrada'}`, desde: (value) => `Desde ${dateText(value)}`, hasta: (value) => `Hasta ${dateText(value)}` } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Acción</th><th>Persona</th><th>Detalle</th><th>Fecha</th><th>IP</th></tr></thead><tbody>
    ${data.entries.length ? data.entries.map((entry) => `<tr><td class="is-main" data-label="Acción">${auditPhrase(entry)}</td><td data-label="Persona">${esc(entry.full_name ?? entry.user_label ?? '—')}</td>
        <td data-label="Detalle">${auditDetail(entry.detail, entry.target_name, entry.action) ? `<span class="adm-small adm-muted adm-clip" title="${esc(auditDetail(entry.detail, entry.target_name, entry.action).slice(0, 1000))}">${esc(auditDetail(entry.detail, entry.target_name, entry.action).slice(0, 300))}</span>` : '<span class="adm-muted adm-none">—</span>'}</td><td data-label="Fecha"><span class="nowrap">${when(entry.at)}</span></td><td data-label="IP">${esc(entry.ip ?? '')}</td></tr>`).join('') : hasFilters(filters) ? noMatches(5, '#/registro') : empty('Sin cambios registrados.', 5, { name: 'registro' })}
    </tbody></table></div>${pager(data, listUrl('registro', filters))}`;
};
