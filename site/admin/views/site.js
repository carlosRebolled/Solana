// Vistas de mensajes, ajustes del sitio y registro de cambios.
import { esc, when, money, fileSize, badge, dateText, businessDaysAfter, KINDS } from '../core/format.js';
import { schoolToday } from '../../js/course-sale.js';
import { field, select, check, head, empty, pager, csvLink } from '../core/html.js';

// ---------- Mensajes ----------

const FEEDBACK_FILTERS = [['new', 'Nuevos'], ['read', 'Leídos'], ['resolved', 'Resueltos'], ['todos', 'Todos'], ['datos', 'Datos personales']];

// Quien pide ver, corregir o borrar sus datos debe tener respuesta en cinco días hábiles (política de privacidad y Ley 8968).
function privacyDeadline(item) {
    if (item.topic !== 'datos personales' || item.status === 'resolved') return '';
    const last = businessDaysAfter(item.created_at, 5);
    const late = last < schoolToday();
    return `<p class="adm-small"><span class="adm-badge ${late ? 'bad' : 'warn'}">${late ? 'Plazo vencido' : 'Con plazo'}</span> ${late ? 'Había que responder' : 'Responde'} a más tardar el ${dateText(last)}: cinco días hábiles, sin descontar feriados.</p>`;
}

// `canMail`: esta cuenta puede escribir correos desde el panel.
const feedbackCard = (item, canMail) => `<article class="adm-card" data-id="${esc(item.id)}">
    <div class="adm-head"><div><h2>${esc(KINDS[item.kind])}${item.topic ? ` · ${esc(item.topic)}` : ''}</h2><p class="adm-muted adm-small">${when(item.created_at)} · ${esc(item.name ?? 'Sin nombre')}${item.email ? ` · <a href="mailto:${esc(item.email)}?subject=${encodeURIComponent('Re: tu mensaje a Solara Field School')}">${esc(item.email)}</a>` : ' · sin correo'}${item.page ? ` · desde ${esc(item.page)}` : ''}${item.reference ? ` · ref. ${esc(item.reference)}` : ''}</p></div>${badge(item.status)}</div>
    ${privacyDeadline(item)}<p class="adm-pre">${esc(item.message)}</p>
    ${canMail && item.email ? `<div class="adm-actions" style="margin-top:12px"><button class="adm-btn" type="button" data-reply>Responder por correo</button>${item.replied_at ? `<span class="adm-muted adm-small">Respondido el ${when(item.replied_at)}</span>` : ''}</div>` : ''}
    <form class="adm-form" style="margin-top:12px">${select('status', 'Estado', [['new', 'Nuevo'], ['read', 'Leído'], ['resolved', 'Resuelto']], item.status === 'new' ? 'read' : item.status)}${field('admin_note', 'Nota interna', item.admin_note ?? '', { attrs: 'maxlength="2000"' })}
    <div class="adm-form-foot wide"><button class="adm-btn danger sm" type="button" data-delete>Borrar</button><button class="adm-btn sm" type="submit">Guardar</button></div></form></article>`;

export const feedbackPage = ({ data, status, exportUrl, canMail = false }) => `${head('Mensajes', 'Preguntas, comentarios, quejas y pedidos de ayuda del formulario «Escríbenos».', csvLink(exportUrl, 'mensajes'))}
    <div class="adm-toolbar" role="group" aria-label="Filtrar">${FEEDBACK_FILTERS.map(([key, text]) => `<a class="adm-btn ${status === key ? '' : 'ghost'} sm" href="#/mensajes?estado=${key}" ${status === key ? 'aria-current="true"' : ''}>${text}</a>`).join('')}</div>
    <div id="feedback-list">${data.feedback.length ? data.feedback.map((item) => feedbackCard(item, canMail)).join('') : '<div class="adm-card adm-empty">No hay mensajes aquí.</div>'}</div>${pager(data, `#/mensajes?estado=${status}`)}`;

// ---------- Ajustes ----------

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
    return `<section class="adm-card" id="rewards-settings"><h2>Créditos y referidos</h2>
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
    const command = 'en la computadora del proyecto, con <code class="adm-code">npm.cmd run server:paypal-keys</code>';
    const steps = [
        missing.includes('client') || missing.includes('secret') ? 'Crear la cuenta de PayPal Business de la escuela.' : '',
        missing.includes('live') ? `Cambiar las claves de prueba por las de la cuenta real (Live), ${command}.` : '',
        keys.length ? `Cargar las claves ${command}. Falta ${sentence(keys)}.` : ''
    ].filter(Boolean);
    const webhook = paypal.webhook ? '<span class="adm-badge ok">Configurado</span>' : `<span class="adm-badge${paypal.enabled ? ' warn' : ''}">${paypal.enabled ? 'Sin configurar' : 'Pendiente'}</span>`;
    return `<section class="adm-card" id="payments"><h2>Pagos</h2><ul class="adm-list">
            <li><span>PayPal</span>${paypal.enabled ? `<span class="adm-badge ok">Conectado · ${paypal.env === 'live' ? 'pagos reales' : 'modo de pruebas'}</span>` : '<span class="adm-badge">Apagado</span>'}</li>
            <li><span>Aviso automático de PayPal (webhook)</span>${webhook}</li>
            <li><span>Pagos de demostración</span>${demoPayments ? '<span class="adm-badge bad">Activos: desactivar antes de abrir</span>' : '<span class="adm-badge ok">Desactivados</span>'}</li></ul>
            ${paypal.enabled ? '' : '<p>PayPal está apagado a propósito mientras no exista la cuenta oficial de la escuela. No es una falla: los pedidos gratis, las becas y los accesos que das en «Personas» funcionan igual.</p>'}
            ${steps.length ? `<h3>${paypal.enabled ? 'Lo que falta' : 'Para encenderlo'}</h3><ol class="adm-steps">${steps.map((step) => `<li>${step}</li>`).join('')}${paypal.enabled ? '' : '<li>Listo: los pagos se activan solos y aquí dirá «Conectado».</li>'}</ol>` : ''}
            <p class="adm-muted adm-small">Las claves de PayPal no se guardan en el panel ni en el código: se configuran como secretos del servidor (ver server/README.md).</p></section>`;
}

// `demo`: versión de demostración, donde los cambios no llegan al sitio.
export function settingsPage({ settings, paypal, demoPayments, paths, demo = false }) {
    const { access, contactInfo: contact, salesPage: sales, discountContactEmail } = settings;
    return `${head('Ajustes del sitio', demo ? 'Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.' : 'Lo que cambies aquí se ve en el sitio en menos de un minuto.')}
        ${paymentsSection(paypal, demoPayments)}
        <section class="adm-card"><h2>Acceso a las clases</h2><form data-key="access" class="adm-form" novalidate>
            ${field('freePreviewLessons', 'Clases de vista previa por curso', access.freePreviewLessons, { type: 'number', attrs: 'min="0" max="50" step="1"', help: 'Las primeras N clases de cada curso publicado se ven gratis. Con 0, todo queda bloqueado hasta pagar.' })}
            ${saveButton}</form></section>
        <section class="adm-card"><h2>Contacto (pie de página)</h2><form data-key="contactInfo" class="adm-form" novalidate>
            ${field('email', 'Correo', contact.email ?? '', { type: 'email' })}${field('phone', 'Teléfono', contact.phone ?? '', { attrs: 'maxlength="40"', help: 'Con código de país, por ejemplo +506 2222 2222.' })}
            ${field('whatsapp', 'WhatsApp', contact.whatsapp ?? '', { attrs: 'maxlength="40"' })}${field('instagram', 'Instagram', contact.instagram ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.instagram.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}${field('facebook', 'Facebook', contact.facebook ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.facebook.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}${field('location_es', 'Ubicación (español)', contact.location?.[0] ?? '')}${field('location_en', 'Ubicación (inglés)', contact.location?.[1] ?? '')}
            ${field('hours_es', 'Horario (español)', contact.hours?.[0] ?? '')}${field('hours_en', 'Horario (inglés)', contact.hours?.[1] ?? '')}
            ${saveButton}</form></section>
        <section class="adm-card"><h2>Portada</h2><form data-key="salesPage" class="adm-form" novalidate>
            ${select('path', 'Ruta que se presenta', paths.map((path) => [path.id, path.title_es]), sales.path)}
            <div class="adm-note wide" id="sales-page-note"><h3>Todavía no se muestran en el sitio</h3><p class="adm-muted adm-small">Puedes dejar listos estos datos, pero por ahora la portada no los usa: el video, los estudiantes, la calificación, las opiniones y los días de garantía se guardan y no se ven en ninguna página.</p></div>
            ${field('introVideo', 'Video de presentación («¿Qué es Solara?»)', sales.introVideo ?? '', { wide: true, help: 'Déjalo vacío mientras no esté listo. Cuando lo tengas, súbelo como videos/<nombre>.mp4 en R2 (o en site/media/) y escribe ./media/<nombre>.mp4, con solo letras y guiones.' })}
            ${field('students', 'Estudiantes', sales.students?.value ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('rating', 'Calificación (0 a 5)', sales.rating?.value ?? 0, { type: 'number', attrs: 'min="0" max="5" step="0.1"' })}
            ${field('reviews', 'Cantidad de opiniones', sales.rating?.reviews ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('guarantee', 'Días de garantía', sales.guarantee?.days ?? 0, { type: 'number', attrs: 'min="0" max="365" step="1"' })}
            <div class="wide">${check('demo', 'Estas cifras son de ejemplo', sales.students?.demo || sales.rating?.demo || sales.guarantee?.demo)}<small class="adm-muted">Desmárcalo solo cuando las cifras sean reales.</small></div>
            ${saveButton}</form></section>
        ${rewardsSection(settings.rewards)}
        <section class="adm-card"><h2>Descuentos</h2><form data-key="discountContactEmail" class="adm-form" novalidate>
            ${field('email', 'Correo para pedir un código', discountContactEmail ?? '', { type: 'email', help: 'Se muestra en la página de pago. Vacío = no se muestra.' })}
            ${saveButton}</form></section>`;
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
    'enrollment.grant': 'Dio acceso a', 'enrollment.revoke': 'Quitó acceso a', 'order.refund': 'Reembolsó el pedido', 'feedback.update': 'Actualizó el mensaje', 'feedback.delete': 'Borró el mensaje',
    'mail.send': 'Envió el correo', 'mail.delete': 'Borró del historial el correo', 'settings.update': 'Cambió el ajuste', 'credits.adjust': 'Ajustó los créditos de', export: 'Exportó', 'setup.admin': 'Instaló el primer administrador'
};

// Qué se cambió: primero su nombre, si quedó en el detalle, y en pequeño el identificador interno.
function auditTarget({ action, target, detail }) {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    const name = action === 'settings.update' ? null : ['title', 'institution', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string');
    return name && name !== target ? `<strong>${esc(name)}</strong><br><span class="adm-muted adm-small">${esc(target ?? '')}</span>` : `<strong>${esc(target ?? '')}</strong>`;
}

// El detalle se guarda como datos ({"price_cents":4900}) y se lee como «Precio: USD 49». Lo que no está en la lista
// sale con su nombre interno, para no ocultar nada.
const DETAIL_NAMES = {
    title: 'Nombre', title_es: 'Título', title_en: 'Título en inglés', status: 'Estado', price_cents: 'Precio', early_price_cents: 'Precio Early Bird', launch_date: 'Lanzamiento', position: 'Orden', level: 'Nivel', image: 'Imagen', topic: 'Tema', wave: 'Ola',
    email: 'Correo', full_name: 'Nombre', role: 'Permiso', phone: 'Teléfono', country: 'País', course: 'Curso', courses: 'Cursos', source: 'Origen', amount: 'Cantidad', note: 'Nota', notified: 'Avisado', active: 'Activo', code: 'Código', kind: 'Tipo', value: 'Valor',
    label_es: 'Texto', max_uses: 'Usos máximos', expires_at: 'Vence', institution: 'Institución', contact: 'Contacto', seats: 'Cupos', notes: 'Notas', rows: 'Filas', from: 'Desde', to: 'Hasta', size: 'Tamaño', folder: 'Carpeta', section: 'Sección', moved: 'Archivos movidos',
    texts: 'Textos cambiados', imported: 'Archivos', name: 'Nombre', revoke: 'Quitó el acceso', recordOnly: 'Solo registro', paypal: 'Reembolso de PayPal', days: 'Días', enabled: 'Activo', location: 'Lugar', hours: 'Horario', guarantee: 'Garantía'
};
const DETAIL_VALUES = { published: 'Publicado', coming_soon: 'Próximamente', draft: 'Borrador', archived: 'Archivado', admin: 'Administrador', editor: 'Colaborador', student: 'Estudiante', new: 'Nuevo', read: 'Leído', resolved: 'Resuelto', percent: 'Porcentaje', scholarship: 'Beca' };
function detailValue(key, value) {
    if (value === null || value === '') return 'vacío';
    if (typeof value === 'boolean') return value ? 'sí' : 'no';
    if (key.endsWith('_cents')) return money(Number(value) / 100);
    if (key === 'size') return fileSize(Number(value));
    if (Array.isArray(value)) return value.length ? value.map((item) => detailValue('', item)).join(', ') : 'ninguno';
    if (typeof value === 'object') return `(${detailText(value)})`;
    return DETAIL_VALUES[value] ?? String(value);
}
const detailText = (data) => Object.entries(data).map(([key, value]) => `${DETAIL_NAMES[key] ?? key}: ${detailValue(key, value)}`).join(' · ');
export function auditDetail(detail) {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* cortado por largo: se muestra tal cual */ }
    if (!data || typeof data !== 'object') return detail ?? '';
    // Los números internos de la clase y del archivo no le dicen nada a quien lee.
    const { lesson, file, ...shown } = Array.isArray(data) ? { valores: data } : data;
    return detailText(shown);
}

// Partes del panel por las que se filtra el registro: con qué empieza la acción de cada una (ver ACTIONS).
export const AUDIT_AREAS = [['', 'Todo'], ['course,lesson', 'Cursos y clases'], ['school,path', 'Escuelas y rutas'], ['media', 'Archivos'], ['post', 'Blog'], ['user,enrollment,credits,certificate,setup', 'Personas'], ['order,coupon', 'Pedidos y cupones'], ['agreement', 'Convenios'], ['lead', 'Interesados'], ['feedback', 'Mensajes'], ['mail', 'Correos'], ['settings', 'Ajustes'], ['export', 'Descargas']];

// «Más recientes» y «Más antiguos» solo si hay adónde ir.
function auditPager(data, page, q, area) {
    const base = `#/registro?q=${encodeURIComponent(q)}&area=${encodeURIComponent(area)}`;
    const links = [
        page > 1 ? `<a class="adm-btn ghost sm" href="${base}&page=${page - 1}">← Más recientes</a>` : '',
        data.entries.length === data.pageSize ? `<a class="adm-btn ghost sm" href="${base}&page=${page + 1}">Más antiguos →</a>` : ''
    ].join('');
    return links ? `<nav class="adm-pager" aria-label="Páginas">${links}</nav>` : '';
}

// `user_label`: correo de quien hizo el cambio, si su cuenta ya se borró.
export const auditPage = ({ data, page, q = '', area = '' }) => `${head('Registro de cambios', 'Quién cambió qué en el panel. No se puede editar ni borrar desde aquí.')}
    <form class="adm-toolbar" id="audit-search" role="search">${field('q', 'Buscar por persona, nombre o detalle', q, { type: 'search', attrs: 'maxlength="120"' })}${select('area', 'Sección', AUDIT_AREAS, area)}<button class="adm-btn" type="submit">Buscar</button></form>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Persona</th><th>Acción</th><th>Detalle</th><th>IP</th></tr></thead><tbody>
    ${data.entries.length ? data.entries.map((entry) => `<tr><td data-label="Fecha">${when(entry.at)}</td><td data-label="Persona">${esc(entry.full_name ?? entry.user_label ?? '—')}</td><td data-label="Acción">${esc(ACTIONS[entry.action] ?? entry.action)} ${auditTarget(entry)}</td>
        <td data-label="Detalle"><span class="adm-small adm-muted">${esc(auditDetail(entry.detail).slice(0, 300))}</span></td><td data-label="IP">${esc(entry.ip ?? '')}</td></tr>`).join('') : empty(q || area ? 'Ningún cambio coincide con la búsqueda.' : 'Sin cambios registrados.', 5)}
    </tbody></table></div>${auditPager(data, page, q, area)}`;
