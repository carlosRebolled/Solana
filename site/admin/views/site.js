// Vistas de mensajes, ajustes del sitio y registro de cambios.
import { esc, when, badge, KINDS } from '../core/format.js';
import { field, select, check, head, empty, pager } from '../core/html.js';

// ---------- Mensajes ----------

const FEEDBACK_FILTERS = [['new', 'Nuevos'], ['read', 'Leídos'], ['resolved', 'Resueltos'], ['todos', 'Todos']];

const feedbackCard = (item) => `<article class="adm-card" data-id="${esc(item.id)}">
    <div class="adm-head"><div><h2>${esc(KINDS[item.kind])}${item.topic ? ` · ${esc(item.topic)}` : ''}</h2><p class="adm-muted adm-small">${when(item.created_at)} · ${esc(item.name ?? 'Sin nombre')}${item.email ? ` · <a href="mailto:${esc(item.email)}?subject=${encodeURIComponent('Re: tu mensaje a Solara Field School')}">${esc(item.email)}</a>` : ' · sin correo'}${item.page ? ` · desde ${esc(item.page)}` : ''}${item.reference ? ` · ref. ${esc(item.reference)}` : ''}</p></div>${badge(item.status)}</div>
    <p class="adm-pre">${esc(item.message)}</p>
    <form class="adm-form" style="margin-top:12px">${select('status', 'Estado', [['new', 'Nuevo'], ['read', 'Leído'], ['resolved', 'Resuelto']], item.status === 'new' ? 'read' : item.status)}${field('admin_note', 'Nota interna', item.admin_note ?? '', { attrs: 'maxlength="2000"' })}
    <div class="adm-form-foot wide"><button class="adm-btn danger sm" type="button" data-delete>Borrar</button><button class="adm-btn sm" type="submit">Guardar</button></div></form></article>`;

export const feedbackPage = ({ data, status, exportUrl }) => `${head('Mensajes', 'Preguntas, comentarios, quejas y pedidos de ayuda del formulario «Escríbenos».', `<a class="adm-btn ghost" href="${exportUrl}" download>Exportar CSV</a>`)}
    <div class="adm-toolbar" role="group" aria-label="Filtrar">${FEEDBACK_FILTERS.map(([key, text]) => `<a class="adm-btn ${status === key ? '' : 'ghost'} sm" href="#/mensajes?estado=${key}" ${status === key ? 'aria-current="true"' : ''}>${text}</a>`).join('')}</div>
    <div id="feedback-list">${data.feedback.length ? data.feedback.map(feedbackCard).join('') : '<div class="adm-card adm-empty">No hay mensajes aquí.</div>'}</div>${pager(data, `#/mensajes?estado=${status}`)}`;

// ---------- Ajustes ----------

const saveButton = '<div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div>';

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

export function settingsPage({ settings, paypal, demoPayments, paths }) {
    const { access, contactInfo: contact, salesPage: sales, discountContactEmail } = settings;
    return `${head('Ajustes del sitio', 'Lo que cambies aquí se ve en el sitio en menos de un minuto.')}
        <section class="adm-card"><h2>Pagos</h2><ul class="adm-list">
            <li><span>PayPal</span>${paypal.enabled ? `<span class="adm-badge ok">Conectado · ${paypal.env === 'live' ? 'pagos reales' : 'modo de pruebas'}</span>` : '<span class="adm-badge warn">Sin configurar</span>'}</li>
            <li><span>Aviso automático de PayPal (webhook)</span>${paypal.webhook ? '<span class="adm-badge ok">Configurado</span>' : '<span class="adm-badge warn">Sin configurar</span>'}</li>
            <li><span>Pagos de demostración</span>${demoPayments ? '<span class="adm-badge bad">Activos: desactivar antes de abrir</span>' : '<span class="adm-badge ok">Desactivados</span>'}</li></ul>
            <p class="adm-muted adm-small">Las claves de PayPal no se guardan en el panel ni en el código: se configuran como secretos del servidor (ver server/README.md).</p></section>
        <section class="adm-card"><h2>Acceso a las clases</h2><form data-key="access" class="adm-form" novalidate>
            ${field('freePreviewLessons', 'Clases de vista previa por curso', access.freePreviewLessons, { type: 'number', attrs: 'min="0" max="50" step="1"', help: 'Las primeras N clases de cada curso publicado se ven gratis. Con 0, todo queda bloqueado hasta pagar.' })}
            ${saveButton}</form></section>
        <section class="adm-card"><h2>Contacto (pie de página)</h2><form data-key="contactInfo" class="adm-form" novalidate>
            ${field('email', 'Correo', contact.email ?? '', { type: 'email' })}${field('phone', 'Teléfono', contact.phone ?? '', { attrs: 'maxlength="40"', help: 'Con código de país, por ejemplo +506 2222 2222.' })}
            ${field('whatsapp', 'WhatsApp', contact.whatsapp ?? '', { attrs: 'maxlength="40"' })}${field('instagram', 'Instagram', contact.instagram ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.instagram.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}${field('facebook', 'Facebook', contact.facebook ?? '', { type: 'url', attrs: 'maxlength="200"', help: 'Dirección completa, por ejemplo https://www.facebook.com/solarafieldschool. Vacío: el pie no muestra el ícono.' })}${field('location_es', 'Ubicación (español)', contact.location?.[0] ?? '')}${field('location_en', 'Ubicación (inglés)', contact.location?.[1] ?? '')}
            ${field('hours_es', 'Horario (español)', contact.hours?.[0] ?? '')}${field('hours_en', 'Horario (inglés)', contact.hours?.[1] ?? '')}
            ${saveButton}</form></section>
        <section class="adm-card"><h2>Portada</h2><form data-key="salesPage" class="adm-form" novalidate>
            ${select('path', 'Ruta que se presenta', paths.map((path) => [path.id, path.title_es]), sales.path)}${field('introVideo', 'Video de presentación («¿Qué es Solara?»)', sales.introVideo ?? '', { help: 'Déjalo vacío mientras no esté listo: la portada muestra «próximamente». Cuando lo tengas, súbelo como videos/<nombre>.mp4 en R2 (o en site/media/) y escribe ./media/<nombre>.mp4, con solo letras y guiones.' })}
            ${field('students', 'Estudiantes', sales.students?.value ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('rating', 'Calificación (0 a 5)', sales.rating?.value ?? 0, { type: 'number', attrs: 'min="0" max="5" step="0.1"' })}
            ${field('reviews', 'Cantidad de opiniones', sales.rating?.reviews ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('guarantee', 'Días de garantía', sales.guarantee?.days ?? 0, { type: 'number', attrs: 'min="0" max="365" step="1"' })}
            <div class="wide">${check('demo', 'Estas cifras son de ejemplo (el sitio las marca como «Dato de ejemplo»)', sales.students?.demo || sales.rating?.demo || sales.guarantee?.demo)}<small class="adm-muted">Desmárcalo solo cuando las cifras sean reales.</small></div>
            ${saveButton}</form></section>
        ${rewardsSection(settings.rewards)}
        <section class="adm-card"><h2>Descuentos</h2><form data-key="discountContactEmail" class="adm-form" novalidate>
            ${field('email', 'Correo para pedir un código', discountContactEmail ?? '', { type: 'email', help: 'Se muestra en la página de pago. Vacío = no se muestra.' })}
            ${saveButton}</form></section>`;
}

// ---------- Registro ----------

const ACTIONS = {
    'course.create': 'Creó el curso', 'course.update': 'Editó el curso', 'course.delete': 'Borró el curso', 'lesson.create': 'Agregó una clase a', 'lesson.update': 'Editó una clase',
    'lesson.delete': 'Borró una clase de', 'lesson.reorder': 'Reordenó las clases de', 'media.image': 'Subió la imagen', 'media.video': 'Subió un video a', 'media.video.remove': 'Quitó un video de',
    'media.delete': 'Borró el archivo', 'school.create': 'Creó la escuela', 'school.update': 'Editó la escuela', 'school.delete': 'Borró la escuela', 'path.create': 'Creó la ruta',
    'path.update': 'Editó la ruta', 'path.delete': 'Borró la ruta', 'coupon.create': 'Creó el cupón', 'coupon.update': 'Editó el cupón', 'coupon.delete': 'Borró el cupón', 'coupon.disable': 'Desactivó el cupón',
    'user.create': 'Creó la cuenta', 'user.update': 'Editó la cuenta', 'user.delete': 'Borró la cuenta', 'user.sessions.revoke': 'Cerró las sesiones de', 'user.reset_link': 'Generó un enlace de contraseña para',
    'enrollment.grant': 'Dio acceso a', 'enrollment.revoke': 'Quitó acceso a', 'order.refund': 'Reembolsó el pedido', 'feedback.update': 'Actualizó el mensaje', 'feedback.delete': 'Borró el mensaje',
    'settings.update': 'Cambió el ajuste', 'credits.adjust': 'Ajustó los créditos de', export: 'Exportó', 'setup.admin': 'Instaló el primer administrador'
};

export const auditPage = ({ data, page }) => `${head('Registro de cambios', 'Quién cambió qué en el panel. No se puede editar ni borrar desde aquí.')}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Persona</th><th>Acción</th><th>Detalle</th><th>IP</th></tr></thead><tbody>
    ${data.entries.length ? data.entries.map((entry) => `<tr><td data-label="Fecha">${when(entry.at)}</td><td data-label="Persona">${esc(entry.full_name ?? '—')}</td><td data-label="Acción">${esc(ACTIONS[entry.action] ?? entry.action)} <strong>${esc(entry.target ?? '')}</strong></td>
        <td data-label="Detalle"><span class="adm-small adm-muted">${esc((entry.detail ?? '').slice(0, 220))}</span></td><td data-label="IP">${esc(entry.ip ?? '')}</td></tr>`).join('') : empty('Sin cambios registrados.', 5)}
    </tbody></table></div>
    <nav class="adm-pager">${page > 1 ? `<a class="adm-btn ghost sm" href="#/registro?page=${page - 1}">← Más recientes</a>` : ''}${data.entries.length === data.pageSize ? `<a class="adm-btn ghost sm" href="#/registro?page=${page + 1}">Más antiguos →</a>` : ''}</nav>`;
