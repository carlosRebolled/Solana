// Vistas de «Notificaciones»: lo enviado a la bandeja del campus, el detalle de cada una y la ventana para enviar otra.
import { esc, plural, when, day, dateText, pill } from '../core/format.js';
import { field, select, formFoot, head, empty, noMatches, pager, person, rowMenu, factRow } from '../core/html.js';
import { filterBar, filterSummary, filterSelect, listUrl, hasFilters, searchLabel } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { icon } from '../core/icons.js';
import { launchText, schoolToday } from '../../js/course-sale.js';

export const TITLE_MAX = 120;
export const BODY_MAX = 1000;

// Quién la escribió: [dirección, origen en el servidor, nombre]. Los avisos automáticos dicen qué compró o terminó cada
// persona: el servidor solo se los muestra a la administración.
const ORIGINS = [['', 'all', 'Todas'], ['mias', 'mine', 'Mías'], ['equipo', 'others', 'Del resto del equipo'], ['automaticas', 'automatic', 'Automáticas']];
export const originsFor = (isAdmin) => ORIGINS.filter(([, origin]) => isAdmin || origin !== 'automatic');
export const originOf = (slug, isAdmin) => originsFor(isAdmin).find(([key]) => key === slug)?.[1] ?? 'all';

const TO = { todos: ['all', 'Todos los estudiantes'], curso: ['course', 'Un curso'], persona: ['user', 'Una persona'] };
const STATE = { activas: ['active', 'En la bandeja'], retiradas: ['withdrawn', 'Retiradas'] };
export const audienceOf = (slug) => TO[slug]?.[0] ?? '';
export const statusOf = (slug) => STATE[slug]?.[0] ?? '';

// Nombre de cada tipo. Los primeros los escribe el equipo; los demás los manda el sitio cuando pasa algo.
const KIND_NAMES = {
    notice: 'Aviso', news: 'Novedad', answer: 'Respuesta a un mensaje', reply: 'Respuesta por correo', chat: 'Respuesta en el chat', welcome: 'Bienvenida', purchase: 'Compra', payment_failed: 'Pago no completado',
    refund: 'Reembolso', access: 'Acceso a un curso', access_removed: 'Acceso retirado', scholarship: 'Beca', certificate: 'Certificado', certificate_revoked: 'Certificado anulado', certificate_restored: 'Certificado restablecido',
    credits: 'Créditos', referral: 'Créditos por invitar', password: 'Cambio de contraseña', course_open: 'Curso abierto', course_date: 'Cambio de fecha', course_available: 'Curso disponible', lessons: 'Clases nuevas'
};
export const kindName = (kind) => KIND_NAMES[kind] ?? 'Aviso del sitio';
const byTeam = (row) => ['notice', 'news', 'answer'].includes(row.kind);
export const canRepeat = (row) => ['notice', 'news'].includes(row.kind);

export function audienceText(row) {
    if (row.audience === 'all') return 'Todos los estudiantes';
    if (row.audience === 'course') return row.course_title ? `Estudiantes de «${row.course_title}»` : 'Estudiantes de un curso que ya no existe';
    if (row.audience === 'leads') return row.course_title ? `Interesados en «${row.course_title}»` : 'Interesados en un curso que ya no existe';
    return row.person || row.person_email || 'Una persona';
}

// Adónde lleva al tocarla: [valor, texto, en inglés, dirección]. El servidor tiene la misma lista: nadie escribe una dirección.
const LINKS = [
    ['none', 'A ningún lado, solo se lee', '', null], ['courses', 'Mis cursos', 'My courses', './campus.html#cursos'], ['course', 'La página de un curso', 'The course page', './campus.html#catalogo/'],
    ['catalog', 'El catálogo de cursos', 'The course catalog', './campus.html#catalogo'], ['certificates', 'Sus certificados', 'Certificates', './campus.html#certificados'], ['credits', 'Sus créditos', 'Credits', './campus.html#creditos'],
    ['profile', 'Su perfil', 'Profile', './campus.html#perfil'], ['blog', 'El blog', 'The blog', './blog.html']
];
export function linkKey(address) {
    if (!address) return 'none';
    return LINKS.find(([, , , to]) => to === address)?.[0] ?? (address.startsWith('./campus.html#catalogo/') ? 'course' : 'none');
}
export const linkName = (key) => LINKS.find(([value]) => value === key)?.[1] ?? LINKS[0][1];

// ---------- Vista previa ----------

const clock = (date, time, language) => new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CR', { hour: 'numeric', minute: '2-digit' }).format(new Date(`${date}T${time}`));
export function eventText({ event_on: date, event_time: time }, language = 'es') {
    if (!date) return '';
    const text = launchText(date, language);
    if (!time) return text;
    return `${text}, ${clock(date, time, language)} ${language === 'en' ? '(Costa Rica time)' : '(hora de Costa Rica)'}`;
}

// La notificación como sale en la bandeja del campus (inboxRow en site/js/campus-inbox.js). Sin inglés escrito, quien usa
// el campus en inglés la lee en español.
export function noticePreview(data, language = 'es', date = '') {
    const english = language === 'en';
    const title = (english && data.title_en?.trim()) || data.title_es?.trim();
    const body = (english && data.body_en?.trim()) || data.body_es?.trim();
    const event = eventText(data, language);
    return `<div class="adm-notice" lang="${english && data.title_en?.trim() ? 'en' : 'es'}"><span class="adm-notice-icon" aria-hidden="true">${icon('megafono')}</span><div>
        <p class="adm-notice-title">${title ? esc(title) : '<span class="adm-notice-blank">Aquí sale el título</span>'}</p>
        <p class="adm-notice-body">${body ? esc(body) : '<span class="adm-notice-blank">Aquí sale el texto</span>'}</p>
        ${event ? `<p class="adm-notice-event">${icon('calendario')}<span>${esc(event)}</span></p>` : ''}
        <p class="adm-notice-meta"><strong>${english ? 'Solara team' : 'Equipo Solara'}</strong> <span aria-hidden="true">·</span> ${date ? esc(day(date)) : english ? 'now' : 'ahora'}</p></div></div>`;
}

const languages = (now) => `<div class="adm-switch" role="group" aria-label="Idioma de la vista previa">${[['es', 'Español'], ['en', 'Inglés']].map(([key, text]) => `<button type="button" data-lang="${key}" aria-pressed="${key === now}">${text}</button>`).join('')}</div>`;

// ---------- Lista ----------

const readText = (row) => (row.audience === 'user' ? (row.reads ? 'Ya la leyó' : 'Sin leer') : `${row.reads} de ${row.people}`);
const reads = (row) => (row.audience === 'user' ? `<span class="adm-small">${readText(row)}</span>` : meter({ value: row.reads, max: row.people, label: readText(row) }));
const canWithdraw = (row, isAdmin) => !row.withdrawn_at && (isAdmin || row.mine);
const authorOf = (row) => (row.mine ? 'Tú' : row.author ?? (byTeam(row) ? 'Una cuenta borrada' : 'Automática'));

function noticeRow(row, isAdmin) {
    const actions = `${canRepeat(row) ? '<button class="adm-btn ghost sm" type="button" data-repeat>Enviar otra igual</button>' : ''}${canWithdraw(row, isAdmin) ? '<button class="adm-btn danger sm" type="button" data-withdraw>Retirar</button>' : ''}`;
    return `<tr data-id="${esc(row.id)}"${row.withdrawn_at ? ' class="is-off"' : ''}>
        <td class="is-main" data-label="Notificación"><a href="#/notificaciones/${esc(row.id)}"><strong>${esc(row.title_es)}</strong></a><span class="adm-clip adm-muted adm-small">${esc(row.body_es)}</span>${row.withdrawn_at ? pill('Retirada') : ''}</td>
        <td data-label="Para">${esc(audienceText(row))}<br><span class="adm-muted adm-small">${esc(kindName(row.kind))}</span></td>
        <td data-label="Leída por">${reads(row)}</td>
        <td data-label="Enviada"><time class="nowrap" datetime="${esc(row.created_at)}">${when(row.created_at)}</time><br><span class="adm-muted adm-small">${esc(authorOf(row))}</span></td>
        <td data-label="Acciones" class="is-actions"><div class="adm-actions">${actions ? rowMenu(row.id, row.title_es, actions) : ''}</div></td></tr>`;
}

const NONE = {
    '': 'Todavía no se ha enviado ninguna. Las notificaciones llegan a la campana del campus: sirven para avisar de una sesión en vivo, una fecha o algo nuevo.',
    mias: 'Todavía no has enviado ninguna.', equipo: 'Nadie más del equipo ha enviado notificaciones.', automaticas: 'El sitio todavía no ha enviado ninguna por su cuenta. Lo hace cuando alguien compra, termina un curso o recibe una beca.'
};

export function noticesPage({ data, filters, isAdmin = false, demo = false }) {
    const link = (extra) => listUrl('notificaciones', { ...filters, ...extra });
    const rows = data.notifications;
    const other = hasFilters({ ...filters, ver: '' });
    const newButton = '<button class="adm-btn" type="button" id="new-notice">Nueva notificación</button>';
    return `${head('Notificaciones', `Avisos que llegan a la campana del campus de cada estudiante. No se envían por correo.${demo ? ' En la demostración, solo se ven en este navegador.' : ''}`, newButton)}
        ${filterBar({ label: 'Buscar en las notificaciones', hint: 'Título o texto', q: filters.q, chips: originsFor(isAdmin).map(([slug, , text]) => ({ href: link({ ver: slug }), text, on: filters.ver === slug })), hidden: { ver: filters.ver },
        selects: filterSelect('para', 'Para', [['', 'Cualquiera'], ...Object.entries(TO).map(([key, [, text]]) => [key, text])], filters.para) + filterSelect('estado', 'Estado', [['', 'Todas'], ...Object.entries(STATE).map(([key, [, text]]) => [key, text])], filters.estado) })}
        ${filterSummary({ section: 'notificaciones', filters, total: data.total, page: data.page, pageSize: data.pageSize, one: 'notificación', many: 'notificaciones',
        labels: { q: searchLabel, para: (value) => TO[value]?.[1], estado: (value) => STATE[value]?.[1] } })}
        <div class="adm-table-wrap"><table class="adm-table stack adm-notices"><thead><tr><th>Notificación</th><th>Para</th><th>Leída por</th><th>Enviada</th><th><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${rows.map((row) => noticeRow(row, isAdmin)).join('') || (other ? noMatches(5, listUrl('notificaciones', { ver: filters.ver })) : empty(NONE[filters.ver] ?? NONE[''], 5, { name: 'notificaciones', action: filters.ver === 'automaticas' ? '' : '<button class="adm-btn ghost sm" type="button" data-new>Escribir una</button>' }))}</tbody></table></div>
        ${pager(data, listUrl('notificaciones', filters))}`;
}

// ---------- Detalle ----------

const recipientRow = (row) => `<tr><td class="is-main" data-label="Persona">${person({ name: row.name, email: row.email, href: `#/personas/${encodeURIComponent(row.id)}` })}</td><td class="is-state" data-label="Leída">${row.read_at ? when(row.read_at) : pill('Sin leer')}</td></tr>`;

export function noticePage({ notification: row, recipients, page = 1, pageSize = 50 }, { isAdmin = false, back = '#/notificaciones', language = 'es' } = {}) {
    const same = row.title_en === row.title_es && row.body_en === row.body_es;
    const actions = `${canRepeat(row) ? '<button class="adm-btn ghost" type="button" data-repeat>Enviar otra igual</button>' : ''}${canWithdraw(row, isAdmin) ? '<button class="adm-btn danger" type="button" data-withdraw>Retirar</button>' : ''}`;
    const link = linkKey(row.link);
    const facts = [['Para', esc(audienceText(row))], ['Tipo', esc(kindName(row.kind))], ['Leída por', esc(row.audience === 'user' ? readText(row) : `${readText(row)} personas`)], ['Enviada', when(row.created_at)], ['La envió', esc(byTeam(row) ? authorOf(row) : 'El sitio, de forma automática')],
        ...(byTeam(row) ? [['Al tocarla se abre', esc(link === 'none' && row.link ? 'Una página del campus' : linkName(link))]] : [])];
    return `<div data-id="${esc(row.id)}">${head(row.title_es, row.withdrawn_at ? `${pill('Retirada')} Se retiró el ${when(row.withdrawn_at)}: ya no está en la bandeja de nadie.` : '', actions, `<a href="${esc(back)}">← Notificaciones</a>`)}
        ${factRow(facts)}
        <section class="adm-card"><div class="adm-row-between"><h2>Así la ve el estudiante</h2>${same ? '' : languages(language)}</div>
            <div data-preview>${noticePreview(row, language, row.created_at)}</div>${same && byTeam(row) ? '<p class="adm-muted adm-small">Solo está en español: quien usa el campus en inglés la lee así.</p>' : ''}</section>
        ${recipients && row.audience !== 'user' ? `<section class="adm-card"><h2>Quién la recibió</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>Leída</th></tr></thead>
            <tbody>${recipients.map(recipientRow).join('') || empty('Ninguna de las cuentas que la recibieron sigue abierta.', 2)}</tbody></table></div>${pager({ total: row.people, page, pageSize }, `#/notificaciones/${esc(row.id)}`)}</section>`
        : row.audience === 'user' && row.user_id ? `<p><a class="adm-link" href="#/personas/${encodeURIComponent(row.user_id)}">Ver la cuenta de ${esc(audienceText(row))}</a></p>`
        : !recipients && row.audience !== 'user' ? '<p class="adm-muted adm-small">Los nombres de quienes la recibieron los ve la administración.</p>' : ''}</div>`;
}

// ---------- Ventana para enviar ----------

const count = (max) => `<small class="adm-letters" data-letters="${max}" aria-hidden="true"></small>`;
const words = (name, label, value, max, { area = false, required = false, help = '' } = {}) => `<label class="adm-field wide"><span>${esc(label)}</span>${area
    ? `<textarea name="${name}" rows="4" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea>` : `<input name="${name}" maxlength="${max}" value="${esc(value)}" autocomplete="off" ${required ? 'required' : ''}>`}${count(max)}${help ? `<small>${esc(help)}</small>` : ''}</label>`;

// `data`: con qué empieza (otra notificación, un curso o una persona). `courses`: los que se pueden elegir.
// `demo`: en la demostración, el correo de la cuenta con la que se entra al campus.
export function noticeForm({ data, courses, demo = '' }) {
    const list = courses.map((course) => [course.id, course.title_es]);
    const english = Boolean(data.title_en || data.body_en);
    return `<form novalidate><h2>Nueva notificación</h2>
        <p class="adm-muted">Llega a la campana del campus. No se envía por correo${demo ? ' y, en la demostración, solo se ve en este navegador' : ''}.</p>
        <div class="adm-compose"><div class="adm-form">
            <fieldset class="adm-audience wide"><legend>¿A quién?</legend><div>${[['all', 'Todos los estudiantes'], ['course', 'Un curso'], ['user', 'Una persona']].map(([key, text]) => `<label class="adm-choice"><input type="radio" name="audience" value="${key}"${data.audience === key ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>
            <div class="wide" data-when="course">${select('course', 'Curso', [['', 'Elige un curso'], ...list], data.course)}</div>
            <div class="wide" data-when="user">${field('email', 'Correo de su cuenta', data.email, { type: 'email', attrs: 'autocomplete="off" inputmode="email"', help: demo ? `La cuenta del campus de demostración es ${demo}.` : 'El correo con el que entra al campus. Si no hay una cuenta activa con él, te lo diremos al enviar.' })}</div>
            <p class="adm-reach wide" data-reach role="status"></p>
            ${select('kind', '¿Qué es?', [['notice', 'Aviso: algo de sus cursos o su cuenta'], ['news', 'Novedad: promoción o noticia']], data.kind, { wide: true, help: 'Las novedades solo les llegan a quienes aceptaron recibirlas.' })}
            ${words('title_es', 'Título', data.title_es, TITLE_MAX, { required: true })}
            ${words('body_es', 'Texto', data.body_es, BODY_MAX, { area: true, required: true })}
            <details class="adm-optional wide"${english ? ' open' : ''}><summary>También en inglés (opcional)</summary><div class="adm-form">
                <p class="adm-muted adm-small wide">Lo lee quien usa el campus en inglés. Si lo dejas vacío, esa persona lee el texto en español.</p>
                ${words('title_en', 'Título en inglés', data.title_en, TITLE_MAX)}${words('body_en', 'Texto en inglés', data.body_en, BODY_MAX, { area: true })}</div></details>
            <details class="adm-optional wide"${data.event_on ? ' open' : ''}><summary>Tiene fecha: ponerla en su calendario (opcional)</summary><div class="adm-form">
                <p class="adm-muted adm-small wide">Para una sesión en vivo o una entrega. Sale en el calendario de quienes la reciben, con la hora de Costa Rica.</p>
                ${field('event_on', 'Día', data.event_on, { type: 'date', attrs: `min="${schoolToday()}"` })}${field('event_time', 'Hora (opcional)', data.event_time, { type: 'time' })}</div></details>
            ${select('link', 'Al tocarla se abre', LINKS.map(([key, text]) => [key, text]), data.link, { wide: true })}
            <div class="wide" data-when="link-course">${select('link_course', '¿Qué curso?', [['', 'Elige un curso'], ...list], data.course)}</div>
        </div>
        <section class="adm-compose-preview" aria-label="Vista previa"><div class="adm-row-between"><h3>Así la verá</h3>${languages('es')}</div><div data-preview></div><p class="adm-muted adm-small" data-preview-note></p></section></div>
        ${formFoot('Enviar notificación')}</form>`;
}
