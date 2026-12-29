// Vistas de «Notificaciones»: lo enviado a la bandeja del campus, el detalle de cada una y la ventana para enviar otra.
import { linkAddress } from '../../js/addresses.js';
import { esc, when, pill, plural } from '../core/format.js';
import { field, select, formFoot, head, empty, noMatches, pager, person, rowMenu, factRow } from '../core/html.js';
import { filterBar, filterSummary, filterSelect, listUrl, hasFilters, searchLabel } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { icon } from '../core/icons.js';
import { launchText, schoolToday } from '../../js/course-sale.js';
import { tr, lang, inLang, named } from '../core/language.js';
import { IDLE_DAYS, NOTICE_AHEAD } from '../../js/schedule-rules.js';
import { postmark, scheduleFields, scheduleShort, untilText } from './schedule.js';

export const TITLE_MAX = 120;
export const BODY_MAX = 1000;

// Quién la escribió: [dirección, origen en el servidor, nombre]. Los avisos automáticos dicen qué compró o terminó cada
// persona: el servidor solo se los muestra a la administración.
const ORIGINS = [['', 'all', tr('Todas', 'All')], ['mias', 'mine', tr('Mías', 'Mine')], ['equipo', 'others', tr('Del resto del equipo', 'From the rest of the team')], ['automaticas', 'automatic', tr('Automáticas', 'Automatic')]];
export const originsFor = (isAdmin) => ORIGINS.filter(([, origin]) => isAdmin || origin !== 'automatic');
export const originOf = (slug, isAdmin) => originsFor(isAdmin).find(([key]) => key === slug)?.[1] ?? 'all';

const TO = { todos: ['all', tr('Todos los estudiantes', 'All students')], curso: ['course', tr('Un curso', 'One course')], persona: ['user', tr('Una persona', 'One person')] };
const STATE = { activas: ['active', tr('En la bandeja', 'In the inbox')], retiradas: ['withdrawn', tr('Retiradas', 'Withdrawn')] };
export const audienceOf = (slug) => TO[slug]?.[0] ?? '';
export const statusOf = (slug) => STATE[slug]?.[0] ?? '';

// Nombre de cada tipo. Los primeros los escribe el equipo; los demás los manda el sitio cuando pasa algo.
const KIND_NAMES = {
    notice: tr('Aviso', 'Notice'), news: tr('Novedad', 'News'), answer: tr('Respuesta a un mensaje', 'Reply to a message'), reply: tr('Respuesta por correo', 'Email reply'), chat: tr('Respuesta en el chat', 'Chat reply'), welcome: tr('Bienvenida', 'Welcome'),
    purchase: tr('Compra', 'Purchase'), payment_failed: tr('Pago no completado', 'Payment not completed'), refund: tr('Reembolso', 'Refund'), access: tr('Acceso a un curso', 'Access to a course'), access_removed: tr('Acceso retirado', 'Access removed'),
    scholarship: tr('Beca', 'Scholarship'), certificate: tr('Certificado', 'Certificate'), certificate_revoked: tr('Certificado anulado', 'Certificate revoked'), certificate_restored: tr('Certificado restablecido', 'Certificate restored'),
    credits: tr('Créditos', 'Credits'), referral: tr('Créditos por invitar', 'Referral credits'), password: tr('Cambio de contraseña', 'Password change'), course_open: tr('Curso abierto', 'Course open'), course_date: tr('Cambio de fecha', 'Date change'),
    course_available: tr('Curso disponible', 'Course available'), lessons: tr('Clases nuevas', 'New lessons'),
    assignment: tr('Tarea nueva', 'New assignment'), assignment_due: tr('Tarea que vence mañana', 'Assignment due tomorrow'), assignment_graded: tr('Tarea calificada', 'Assignment graded'), assignment_returned: tr('Tarea devuelta', 'Assignment returned')
};
export const kindName = (kind) => KIND_NAMES[kind] ?? tr('Aviso del sitio', 'Site notice');
const byTeam = (row) => ['notice', 'news', 'answer'].includes(row.kind);
export const canRepeat = (row) => ['notice', 'news'].includes(row.kind);

// A qué parte del curso, como se lee en una frase: «Estudiantes de «X» que no han empezado».
export const segmentText = (segment, days) => ({
    not_started: tr('que no han empezado', 'who haven’t started'), active: tr(`que avanzaron en los últimos ${days} días`, `who made progress in the last ${days} days`),
    stalled: tr(`sin avanzar hace ${days} días`, `with no progress in ${days} days`), finished: tr('que ya lo terminaron', 'who have finished')
}[segment] ?? '');

export function audienceText(row) {
    const course = named(row, 'course_title');
    if (row.audience === 'course' && course && row.segment) return tr(`Estudiantes de «${course}» ${segmentText(row.segment, row.idle_days)}`, `Students in “${course}” ${segmentText(row.segment, row.idle_days)}`);
    if (row.audience === 'all') return tr('Todos los estudiantes', 'All students');
    if (row.audience === 'course') return course ? tr(`Estudiantes de «${course}»`, `Students in “${course}”`) : tr('Estudiantes de un curso que ya no existe', 'Students in a course that no longer exists');
    if (row.audience === 'leads') return course ? tr(`Interesados en «${course}»`, `Waitlist for “${course}”`) : tr('Interesados en un curso que ya no existe', 'Waitlist for a course that no longer exists');
    return row.person || row.person_email || tr('Una persona', 'One person');
}

// Adónde lleva al tocarla: [valor, texto, dirección]. El servidor tiene la misma lista: nadie escribe una dirección.
const LINKS = [
    ['none', tr('A ningún lado, solo se lee', 'Nothing, it’s only for reading'), null], ['courses', tr('Mis cursos', 'My courses'), './campus.html#courses'], ['course', tr('La página de un curso', 'A course page'), './campus.html#catalog/'],
    ['catalog', tr('El catálogo de cursos', 'The course catalog'), './campus.html#catalog'], ['certificates', tr('Sus certificados', 'Their certificates'), './campus.html#certificates'], ['credits', tr('Sus créditos', 'Their credits'), './campus.html#credits'],
    ['profile', tr('Su perfil', 'Their profile'), './campus.html#profile'], ['blog', tr('El blog', 'The blog'), './blog.html']
];
export function linkKey(saved) {
    if (!saved) return 'none';
    const address = linkAddress(saved); // las de antes estaban en español
    return LINKS.find(([, , to]) => to === address)?.[0] ?? (address.startsWith('./campus.html#catalog/') ? 'course' : 'none');
}
export const linkName = (key) => LINKS.find(([value]) => value === key)?.[1] ?? LINKS[0][1];

// ---------- Vista previa ----------

// Todo lo de la vista previa sale en el idioma del campus que se está viendo (`language`), que puede no ser el del panel.
const clock = (date, time, language) => new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CR', { hour: 'numeric', minute: '2-digit' }).format(new Date(`${date}T${time}`));
const sentOn = (iso, language) => new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es', { dateStyle: 'medium' }).format(new Date(iso));
export function eventText({ event_on: date, event_time: time }, language = 'es') {
    if (!date) return '';
    const text = launchText(date, language);
    if (!time) return text;
    return `${text}, ${clock(date, time, language)} ${language === 'en' ? '(Costa Rica time)' : '(hora de Costa Rica)'}`;
}

// La notificación como sale en la bandeja del campus (inboxRow en site/js/campus-inbox.js). Si falta un idioma, quien usa
// el campus en ese idioma la lee en el otro.
export function noticePreview(data, language = 'en', date = '') {
    const english = language === 'en';
    const other = english ? 'es' : 'en';
    const written = (field, key) => data[`${field}_${key}`]?.trim();
    const title = written('title', language) || written('title', other);
    const body = written('body', language) || written('body', other);
    const event = eventText(data, language);
    const blank = (text) => `<span class="adm-notice-blank" lang="${lang()}">${text}</span>`;
    return `<div class="adm-notice" lang="${title && !written('title', language) ? other : language}"><span class="adm-notice-icon" aria-hidden="true">${icon('megafono')}</span><div>
        <p class="adm-notice-title">${title ? esc(title) : blank(tr('Aquí sale el título', 'The title goes here'))}</p>
        <p class="adm-notice-body">${body ? esc(body) : blank(tr('Aquí sale el texto', 'The text goes here'))}</p>
        ${event ? `<p class="adm-notice-event">${icon('calendario')}<span>${esc(event)}</span></p>` : ''}
        <p class="adm-notice-meta"><strong>${english ? 'Solara team' : 'Equipo Solara'}</strong> <span aria-hidden="true">·</span> ${date ? esc(sentOn(date, language)) : english ? 'now' : 'ahora'}</p></div></div>`;
}

const languages = (now) => `<div class="adm-switch" role="group" aria-label="${tr('Idioma de la vista previa', 'Preview language')}">${[['en', tr('Inglés', 'English')], ['es', tr('Español', 'Spanish')]].map(([key, text]) => `<button type="button" data-lang="${key}" aria-pressed="${key === now}">${text}</button>`).join('')}</div>`;

// ---------- Lista ----------

const readText = (row) => (row.audience === 'user' ? (row.reads ? tr('Ya la leyó', 'They’ve read it') : tr('Sin leer', 'Not read yet')) : tr(`${row.reads} de ${row.people}`, `${row.reads} of ${row.people}`));
const reads = (row) => (row.audience === 'user' ? `<span class="adm-small">${readText(row)}</span>` : meter({ value: row.reads, max: row.people, label: readText(row) }));
const canWithdraw = (row, isAdmin) => !row.withdrawn_at && (isAdmin || row.mine);
const authorOf = (row) => (row.mine ? tr('Tú', 'You') : row.author ?? (byTeam(row) ? tr('Una cuenta borrada', 'A deleted account') : tr('Automática', 'Automatic')));
// Los mismos botones en la lista y en el detalle.
const repeatText = tr('Enviar otra igual', 'Send another like it');
const withdrawText = tr('Retirar', 'Withdraw');

function noticeRow(row, isAdmin) {
    const actions = `${canRepeat(row) ? `<button class="adm-btn ghost sm" type="button" data-repeat>${repeatText}</button>` : ''}${canWithdraw(row, isAdmin) ? `<button class="adm-btn danger sm" type="button" data-withdraw>${withdrawText}</button>` : ''}`;
    return `<tr data-id="${esc(row.id)}"${row.withdrawn_at ? ' class="is-off"' : ''}>
        <td class="is-main" data-label="${tr('Notificación', 'Notification')}"><a href="#/notifications/${esc(row.id)}"><strong>${esc(inLang(row))}</strong></a><span class="adm-clip adm-muted adm-small">${esc(inLang(row, 'body'))}</span>${row.withdrawn_at ? pill(tr('Retirada', 'Withdrawn')) : ''}</td>
        <td class="is-audience" data-label="${tr('Para', 'To')}">${esc(audienceText(row))}<br><span class="adm-muted adm-small">${esc(kindName(row.kind))}</span></td>
        <td data-label="${tr('Leída por', 'Read by')}">${reads(row)}</td>
        <td data-label="${tr('Enviada', 'Sent')}"><time class="nowrap" datetime="${esc(row.created_at)}">${when(row.created_at)}</time><br><span class="adm-muted adm-small">${esc(authorOf(row))}</span></td>
        <td data-label="${tr('Acciones', 'Actions')}" class="is-actions"><div class="adm-actions">${actions ? rowMenu(row.id, inLang(row), actions) : ''}</div></td></tr>`;
}

const NONE = {
    '': tr('Todavía no se ha enviado ninguna. Las notificaciones llegan a la campana del campus: sirven para avisar de una sesión en vivo, una fecha o algo nuevo.', 'None have been sent yet. Notifications show up under the bell in the campus: use them to announce a live session, a date or something new.'),
    mias: tr('Todavía no has enviado ninguna.', 'You haven’t sent any yet.'), equipo: tr('Nadie más del equipo ha enviado notificaciones.', 'Nobody else on the team has sent notifications.'),
    automaticas: tr('El sitio todavía no ha enviado ninguna por su cuenta. Lo hace cuando alguien compra, termina un curso o recibe una beca.', 'The site hasn’t sent any on its own yet. It does so when someone makes a purchase, finishes a course or receives a scholarship.')
};

// ---------- Los que esperan su fecha ----------

// Cada uno con su matasellos de borde punteado: el mismo que confirma que quedó programado.
function scheduledCard(row, isAdmin) {
    const title = esc(inLang(row));
    const nobody = Boolean(row.sent_at);
    const mine = isAdmin || row.mine;
    const actions = nobody || !mine ? '' : `<button class="adm-btn ghost sm" type="button" data-move aria-label="${tr(`Cambiar la fecha de «${title}»`, `Change the date of “${title}”`)}">${tr('Cambiar la fecha', 'Change the date')}</button>`;
    const more = [canRepeat(row) ? `<button class="adm-btn ghost sm" type="button" data-repeat>${repeatText}</button>` : '', nobody || !mine ? '' : `<button class="adm-btn danger sm" type="button" data-cancel>${tr('Cancelar el envío', 'Cancel it')}</button>`].join('');
    return `<li class="sched-card${nobody ? ' is-none' : ''}" data-scheduled="${esc(row.id)}">${postmark(row.send_at, { ahead: !nobody })}
        <div><strong>${title}</strong><p>${nobody ? tr('Llegó su hora, pero ya no había a quién enviarla.', 'Its time came, but there was no one left to send it to.') : `<time datetime="${esc(row.send_at)}">${esc(scheduleShort(row.send_at))}</time> · ${esc(untilText(row.send_at))}`}</p>
        <p class="adm-muted adm-small">${esc(audienceText(row))} · ${esc(authorOf(row))}</p></div>
        <div class="adm-actions">${actions}${more ? rowMenu(`programada-${row.id}`, inLang(row), more) : ''}</div></li>`;
}
export const scheduledList = (rows, isAdmin) => (rows.length ? `<section class="adm-card sched-list" aria-labelledby="sched-title"><div class="adm-head"><div><h2 id="sched-title">${tr('Programadas', 'Scheduled')}</h2>
    <p class="adm-muted adm-small">${tr('Salen solas, a la hora de Costa Rica. A quién le llega cada una se decide en ese momento.', 'They go out on their own, in Costa Rica time. Who gets each one is decided at that moment.')}</p></div></div><ul>${rows.map((row) => scheduledCard(row, isAdmin)).join('')}</ul></section>` : '');

export function noticesPage({ data, filters, scheduled = [], isAdmin = false, demo = false }) {
    const link = (extra) => listUrl('notificaciones', { ...filters, ...extra });
    const rows = data.notifications;
    const other = hasFilters({ ...filters, ver: '' });
    const newButton = `<button class="adm-btn" type="button" id="new-notice">${tr('Nueva notificación', 'New notification')}</button>`;
    return `${head(tr('Notificaciones', 'Notifications'), `${tr('Avisos que llegan a la campana del campus de cada estudiante. No se envían por correo.', 'Notices that show up under the bell in each student’s campus. They aren’t sent by email.')}${demo ? ` ${tr('En la demostración, solo se ven en este navegador.', 'In the demo, they can only be seen in this browser.')}` : ''}`, newButton)}
        ${scheduledList(scheduled, isAdmin)}
        ${filterBar({ label: tr('Buscar en las notificaciones', 'Search notifications'), hint: tr('Título o texto', 'Title or text'), q: filters.q, chips: originsFor(isAdmin).map(([slug, , text]) => ({ href: link({ ver: slug }), text, on: filters.ver === slug })), hidden: { ver: filters.ver },
        selects: filterSelect('para', tr('Para', 'To'), [['', tr('Cualquiera', 'Anyone')], ...Object.entries(TO).map(([key, [, text]]) => [key, text])], filters.para) + filterSelect('estado', tr('Estado', 'Status'), [['', tr('Todas', 'All')], ...Object.entries(STATE).map(([key, [, text]]) => [key, text])], filters.estado) })}
        ${filterSummary({ section: 'notificaciones', filters, total: data.total, page: data.page, pageSize: data.pageSize, one: tr('notificación', 'notification'), many: tr('notificaciones', 'notifications'),
        labels: { q: searchLabel, para: (value) => TO[value]?.[1], estado: (value) => STATE[value]?.[1] } })}
        <div class="adm-table-wrap"><table class="adm-table stack adm-notices"><thead><tr><th>${tr('Notificación', 'Notification')}</th><th>${tr('Para', 'To')}</th><th>${tr('Leída por', 'Read by')}</th><th>${tr('Enviada', 'Sent')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead>
        <tbody>${rows.map((row) => noticeRow(row, isAdmin)).join('') || (other ? noMatches(5, listUrl('notificaciones', { ver: filters.ver })) : empty(NONE[filters.ver] ?? NONE[''], 5, { name: 'notificaciones', action: filters.ver === 'automaticas' ? '' : `<button class="adm-btn ghost sm" type="button" data-new>${tr('Escribir una', 'Write one')}</button>` }))}</tbody></table></div>
        ${pager(data, listUrl('notificaciones', filters))}`;
}

// ---------- Detalle ----------

const recipientRow = (row) => `<tr><td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: row.name, email: row.email, href: `#/people/${encodeURIComponent(row.id)}` })}</td><td class="is-state" data-label="${tr('Leída', 'Read')}">${row.read_at ? when(row.read_at) : pill(tr('Sin leer', 'Unread'))}</td></tr>`;

export function noticePage({ notification: row, recipients, page = 1, pageSize = 50 }, { isAdmin = false, back = '#/notifications', language = 'en' } = {}) {
    const same = row.title_en === row.title_es && row.body_en === row.body_es;
    const actions = `${canRepeat(row) ? `<button class="adm-btn ghost" type="button" data-repeat>${repeatText}</button>` : ''}${canWithdraw(row, isAdmin) ? `<button class="adm-btn danger" type="button" data-withdraw>${withdrawText}</button>` : ''}`;
    const link = linkKey(row.link);
    const facts = [[tr('Para', 'To'), esc(audienceText(row))], [tr('Tipo', 'Type'), esc(kindName(row.kind))], [tr('Leída por', 'Read by'), esc(row.audience === 'user' ? readText(row) : `${readText(row)} ${tr('personas', row.people === 1 ? 'person' : 'people')}`)],
        [tr('Enviada', 'Sent'), when(row.created_at)], [tr('La envió', 'Sent by'), esc(byTeam(row) ? authorOf(row) : tr('El sitio, de forma automática', 'The site, automatically'))],
        ...(byTeam(row) ? [[tr('Al tocarla se abre', 'Tapping it opens'), esc(link === 'none' && row.link ? tr('Una página del campus', 'A campus page') : linkName(link))]] : [])];
    return `<div data-id="${esc(row.id)}">${head(inLang(row), row.withdrawn_at ? `${pill(tr('Retirada', 'Withdrawn'))} ${tr(`Se retiró el ${when(row.withdrawn_at)}: ya no está en la bandeja de nadie.`, `It was withdrawn on ${when(row.withdrawn_at)}: it’s no longer in anyone’s inbox.`)}` : '', actions, `<a href="${esc(back)}">← ${tr('Notificaciones', 'Notifications')}</a>`)}
        ${factRow(facts)}
        <section class="adm-card"><div class="adm-row-between"><h2>${tr('Así la ve el estudiante', 'What the student sees')}</h2>${same ? '' : languages(language)}</div>
            <div data-preview>${noticePreview(row, language, row.created_at)}</div>${same && byTeam(row) ? `<p class="adm-muted adm-small">${tr('Está en un solo idioma: quien usa el campus en el otro la lee así.', 'It’s in one language only: people who use the campus in the other one read it like this.')}</p>` : ''}</section>
        ${recipients && row.audience !== 'user' ? `<section class="adm-card"><h2>${tr('Quién la recibió', 'Who received it')}</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Leída', 'Read')}</th></tr></thead>
            <tbody>${recipients.map(recipientRow).join('') || empty(tr('Ninguna de las cuentas que la recibieron sigue abierta.', 'None of the accounts that received it are still open.'), 2)}</tbody></table></div>${pager({ total: row.people, page, pageSize }, `#/notifications/${esc(row.id)}`)}</section>`
        : row.audience === 'user' && row.user_id ? `<p><a class="adm-link" href="#/people/${encodeURIComponent(row.user_id)}">${tr(`Ver la cuenta de ${esc(audienceText(row))}`, `View ${esc(audienceText(row))}’s account`)}</a></p>`
        : !recipients && row.audience !== 'user' ? `<p class="adm-muted adm-small">${tr('Los nombres de quienes la recibieron los ve la administración.', 'Only administrators can see the names of the people who received it.')}</p>` : ''}</div>`;
}

// ---------- Ventana para enviar ----------

const count = (max) => `<small class="adm-letters" data-letters="${max}" aria-hidden="true"></small>`;
const words = (name, label, value, max, { area = false, required = false, help = '' } = {}) => `<label class="adm-field wide"><span>${esc(label)}</span>${area
    ? `<textarea name="${name}" rows="4" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea>` : `<input name="${name}" maxlength="${max}" value="${esc(value)}" autocomplete="off" ${required ? 'required' : ''}>`}${count(max)}${help ? `<small>${esc(help)}</small>` : ''}</label>`;

// `data`: con qué empieza (otra notificación, un curso o una persona). `courses`: los que se pueden elegir.
// `demo`: en la demostración, el correo de la cuenta con la que se entra al campus.
export function noticeForm({ data, courses, demo = '' }) {
    const list = courses.map((course) => [course.id, inLang(course)]);
    const spanish = Boolean(data.title_es || data.body_es);
    const pickCourse = ['', tr('Elige un curso', 'Choose a course')];
    return `<form novalidate><h2>${tr('Nueva notificación', 'New notification')}</h2>
        <p class="adm-muted">${tr(`Llega a la campana del campus. No se envía por correo${demo ? ' y, en la demostración, solo se ve en este navegador' : ''}.`, `It shows up under the bell in the campus. It isn’t sent by email${demo ? ' and, in the demo, it can only be seen in this browser' : ''}.`)}</p>
        <div class="adm-compose"><div class="adm-form">
            <fieldset class="adm-audience wide"><legend>${tr('¿A quién?', 'Who is it for?')}</legend><div>${Object.values(TO).map(([key, text]) => `<label class="adm-choice"><input type="radio" name="audience" value="${key}"${data.audience === key ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>
            <div class="wide notice-part" data-when="course">${select('course', tr('Curso', 'Course'), [pickCourse, ...list], data.course)}
                ${select('segment', tr('¿A quiénes del curso?', 'Which of its students?'), [['', tr('A todos', 'All of them')], ['not_started', tr('Los que no han empezado', 'Those who haven’t started')], ['active', tr('Los que van avanzando', 'Those making progress')], ['stalled', tr('Los que se detuvieron', 'Those who stopped')], ['finished', tr('Los que ya terminaron', 'Those who have finished')]], data.segment)}
                <div data-when="days">${select('days', tr('¿En cuánto tiempo?', 'Over how long?'), IDLE_DAYS.map((days) => [String(days), plural(days, ...tr(['día', 'días'], ['day', 'days']))]), String(data.days || 14))}</div></div>
            <div class="wide" data-when="user">${field('email', tr('Correo de su cuenta', 'Their account email address'), data.email, { type: 'email', attrs: 'autocomplete="off" inputmode="email"', help: demo ? tr(`La cuenta del campus de demostración es ${demo}.`, `The demo campus account is ${demo}.`) : tr('El correo con el que entra al campus. Si no hay una cuenta activa con él, te lo diremos al enviar.', 'The email address they use to sign in to the campus. If no active account uses it, we’ll tell you when you send.') })}</div>
            <p class="adm-reach wide" data-reach role="status"></p>
            <p class="wide notice-help" data-when="help"><button class="adm-btn ghost sm" type="button" data-suggest>${tr('Escribir un texto de ejemplo', 'Write a sample text')}</button> <span class="adm-muted adm-small">${tr('Un punto de partida en los dos idiomas: cámbialo como quieras.', 'A starting point in both languages: change it as you like.')}</span></p>
            ${select('kind', tr('¿Qué es?', 'What is it?'), [['notice', tr('Aviso: algo de sus cursos o su cuenta', 'Notice: about their courses or their account')], ['news', tr('Novedad: promoción o noticia', 'News: a promotion or an announcement')]], data.kind, { wide: true, help: tr('Las novedades solo les llegan a quienes aceptaron recibirlas.', 'News only reaches people who agreed to receive it.') })}
            ${words('title_en', tr('Título en inglés', 'Title in English'), data.title_en, TITLE_MAX, { required: true })}
            ${words('body_en', tr('Texto en inglés', 'Text in English'), data.body_en, BODY_MAX, { area: true, required: true })}
            <details class="adm-optional wide"${spanish ? ' open' : ''}><summary>${tr('También en español (opcional)', 'Also in Spanish (optional)')}</summary><div class="adm-form">
                <p class="adm-muted adm-small wide">${tr('Lo lee quien usa el campus en español. Si lo dejas vacío, esa persona lee el texto en inglés.', 'For people who use the campus in Spanish. If you leave it empty, they read the English text.')}</p>
                ${words('title_es', tr('Título en español', 'Title in Spanish'), data.title_es, TITLE_MAX)}${words('body_es', tr('Texto en español', 'Text in Spanish'), data.body_es, BODY_MAX, { area: true })}</div></details>
            <details class="adm-optional wide"${data.event_on ? ' open' : ''}><summary>${tr('Tiene fecha: ponerla en su calendario (opcional)', 'It has a date: add it to their calendar (optional)')}</summary><div class="adm-form">
                <p class="adm-muted adm-small wide">${tr('Para una sesión en vivo o una entrega. Sale en el calendario de quienes la reciben, con la hora de Costa Rica.', 'For a live session or a due date. It shows on the calendar of everyone who receives it, in Costa Rica time.')}</p>
                ${field('event_on', tr('Día', 'Day'), data.event_on, { type: 'date', attrs: `min="${schoolToday()}"` })}${field('event_time', tr('Hora (opcional)', 'Time (optional)'), data.event_time, { type: 'time' })}</div></details>
            ${select('link', tr('Al tocarla se abre', 'Tapping it opens'), LINKS.map(([key, text]) => [key, text]), data.link, { wide: true })}
            <div class="wide" data-when="link-course">${select('link_course', tr('¿Qué curso?', 'Which course?'), [pickCourse, ...list], data.course)}</div>
            <fieldset class="adm-audience wide"><legend>${tr('¿Cuándo sale?', 'When does it go out?')}</legend><div>${[['now', tr('Ahora', 'Now')], ['later', tr('En una fecha', 'On a date')]].map(([key, text]) => `<label class="adm-choice"><input type="radio" name="when" value="${key}"${(data.when || 'now') === key ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>
            <div class="wide sched-when" data-when="later">${scheduleFields('', ['publish_on', 'publish_time'], { ahead: NOTICE_AHEAD })}</div><p class="sched-says wide" data-says role="status" hidden></p>
        </div>
        <section class="adm-compose-preview" aria-label="${tr('Vista previa', 'Preview')}"><div class="adm-row-between"><h3>${tr('Así la verá', 'What they’ll see')}</h3>${languages('en')}</div><div data-preview></div><p class="adm-muted adm-small" data-preview-note></p></section></div>
        ${formFoot(tr('Enviar notificación', 'Send notification'))}</form>`;
}
