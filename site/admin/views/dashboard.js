// Vista del inicio. Abre como una página del cuaderno de campo: el día, qué espera respuesta y el sello de hoy. Después, lo que hay
// por hacer (chats, mensajes, cursos y artículos) y, para la administración, las cifras, las ventas y los últimos pedidos. Quien
// colabora termina con lo que puede hacer en el panel.
import { esc, money, when, day, pill, plural, dateText, PROVIDERS } from '../core/format.js';
import { empty, avatar } from '../core/html.js';
import { stamp, stampOfDay } from '../core/stamp.js';
import { schoolToday } from '../../js/course-sale.js';
import { schoolDay } from '../../js/school-time.js';
import { orderCells } from './sales.js';
import { icon } from '../core/icons.js';
import { bars, rankBars, sparkline } from '../core/charts.js';
import { MISSING } from '../core/course-missing.js';
import { actionText, authorLabel, namelessText, EXPORT_NAMES } from './site.js';
import { shortTime } from './chat.js';
import { scheduleShort } from './schedule.js';
import { teamCards } from './team.js';
import { toReview } from './consents.js';
import { fieldLog } from './dashboard-team.js';
import { waitingLine } from './submissions.js';
import { tr, inLang, named, locale } from '../core/language.js';

const listed = (items) => new Intl.ListFormat(locale()).format(items);

// Avisos de lo que falta antes de abrir el sitio: texto y, si se resuelve en el panel, a dónde ir. `calls`: las llamadas, para
// quien las atiende.
export function warnings(stats, settings, calls = null) {
    const list = [];
    const add = (text, href = '', label = '') => list.push({ text, href, label });
    if (settings) {
        if (stats.messages?.escalated) add(tr(`${plural(stats.messages.escalated, 'mensaje espera', 'mensajes esperan')} a la administración.`, `${plural(stats.messages.escalated, 'message is', 'messages are')} waiting for an administrator.`), '#/messages?status=administrators', tr('Ver mensajes', 'View messages'));
        if (!settings.paypal.enabled) add(tr('PayPal está apagado hasta conectar la cuenta de la escuela con sus claves reales, así que todavía no se puede pagar con dinero real. Los pasos que faltan están en Ajustes, en «Pagos».', 'PayPal is off until the school’s account is connected with its live keys, so nobody can pay with real money yet. The remaining steps are in Settings, under “Payments”.'), '#/settings?section=payments', tr('Ver los pasos', 'View the steps'));
        else if (settings.paypal.env !== 'live') add(tr('PayPal está en modo de pruebas (sandbox): los pagos no son reales.', 'PayPal is in test mode (sandbox): payments are not real.'));
        if (settings.demoPayments) add(tr('Los pagos de demostración están activos: cualquiera puede desbloquear cursos sin pagar. Hay que apagarlos antes de abrir el sitio.', 'Demo payments are on: anyone can unlock courses without paying. They must be turned off before the site opens.'), '#/settings?section=payments', tr('Ver en Ajustes', 'View in Settings'));
        if (!settings.settings.contactInfo?.email) add(tr('Falta el correo de contacto del pie de página.', 'The contact email in the footer is missing.'), '#/settings?section=contact', tr('Agregarlo', 'Add it'));
    }
    if (calls && !calls.open) add(tr('El horario de llamadas no está publicado: los estudiantes no pueden elegir una hora, solo proponerla.', 'Your call hours aren’t published, so students can suggest a time but can’t choose one.'), '#/calls?view=hours', tr('Publicar el horario', 'Publish your hours'));
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) add(tr(`${plural(stats.lessons.total - stats.lessons.withVideo, 'clase todavía no tiene', 'clases todavía no tienen')} video.`, `${plural(stats.lessons.total - stats.lessons.withVideo, 'lesson has', 'lessons have')} no video yet.`), '#/courses?missing=video', tr('Ver cuáles', 'See which'));
    return list;
}

// Cursos que ya se pueden comprar y tienen interesados sin avisar.
// Con los pagos apagados nadie puede comprar todavía: no hay que avisarles, sino saber cuánta gente espera.
const noticesCard = (notices, paymentsOpen = true) => (notices?.length ? `<section class="adm-card" id="pending-notices"><h2>${paymentsOpen ? tr('Avisos por enviar', 'Notices to send') : tr('Esperan a que se abran los pagos', 'Waiting for payments to open')}</h2>
        <p>${paymentsOpen ? tr('Estos cursos ya se pueden comprar y hay personas que pidieron que les avisaran. El sitio todavía no envía ese correo solo: envíalo a todas de una vez desde «Interesados».', 'These courses are now on sale and some people asked to be told. The site doesn’t send that email on its own yet: send it to all of them at once from “Waitlist”.') : tr('Estas personas quieren comprar y dejaron su correo. Avísales cuando enciendas los pagos.', 'These people want to buy and left their email. Notify them once you turn payments on.')}</p>
        <ul class="adm-list">${notices.map((notice) => `<li><a href="#/waitlist?course=${encodeURIComponent(notice.course)}">${esc(named(notice))}</a><strong>${plural(notice.total, ...tr(['persona', 'personas'], ['person', 'people']))}</strong>${paymentsOpen ? `<a class="adm-btn ghost sm" href="#/waitlist?course=${encodeURIComponent(notice.course)}&notify=1">${tr('Avisar a todos', 'Notify everyone')}</a>` : ''}</li>`).join('')}</ul></section>` : '');

// Los últimos 7, 30 o 90 días en orden, también los que no tuvieron ventas. Son días de Costa Rica, como los agrupa el
// servidor; el día en que empieza el periodo solo se cuenta en parte y sale únicamente si tuvo ventas.
export function lastDays(daily, now = Date.now(), length = 30) {
    const found = new Map(daily.map((row) => [row.day, row]));
    return Array.from({ length: length + 1 }, (_, index) => schoolDay(new Date(now - (length - index) * 86400000)))
        .filter((date, index) => index || found.has(date))
        .map((date) => found.get(date) ?? { day: date, orders: 0, total: 0 });
}

const shortDay = (date) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

// Días juntos de a siete, de hoy hacia atrás: con 90 días, una columna por semana se lee mejor que 90 rayas.
const byWeek = (days) => Array.from({ length: Math.ceil(days.length / 7) }, (_, index) => days.slice(Math.max(0, days.length - (index + 1) * 7), days.length - index * 7)).reverse()
    .map((week) => ({ day: week[0].day, last: week.at(-1).day, orders: week.reduce((sum, row) => sum + row.orders, 0), total: Math.round(week.reduce((sum, row) => sum + row.total, 0) * 100) / 100 }));

// Gráfica de ventas por día (con 90 días, por semana), con una tabla debajo que dice lo mismo. Debajo va una fecha por semana y hoy.
export function salesChart(daily, now = Date.now(), length = 30) {
    const days = lastDays(daily, now, length);
    const best = days.reduce((top, row) => (row.total > top.total ? row : top));
    const weekly = length > 30;
    const bar = (row) => ({ label: shortDay(row.day), value: row.total, text: `${row.last ? tr(`Del ${dateText(row.day)} al ${dateText(row.last)}`, `${dateText(row.day)} to ${dateText(row.last)}`) : dateText(row.day)}: ${money(row.total)}${row.orders ? ` ${tr('en', 'in')} ${orders(row.orders)}` : ''}` });
    const marks = (rows, every) => rows.map((row, index) => { const back = rows.length - 1 - index; return { ...row, label: back ? row.label : weekly ? tr('Esta semana', 'This week') : tr('Hoy', 'Today'), tick: back % every === 0 }; });
    const plot = (none = '') => bars({ id: 'sales-plot', none, label: weekly ? tr('Ventas por semana. Con las flechas se lee cada semana.', 'Sales per week. Use the arrow keys to read each week.') : tr('Ventas por día. Con las flechas se lee cada día.', 'Sales per day. Use the arrow keys to read each day.'), format: money, rows: marks((weekly ? byWeek(days) : days).map(bar), weekly ? 4 : length > 7 ? 7 : 1) });
    if (!best.total) return plot(tr('Todavía no hay ventas en este periodo.', 'There are no sales in this period yet.'));
    const sum = (key) => days.reduce((total, row) => total + row[key], 0);
    const orders = (total) => plural(total, ...tr(['pedido', 'pedidos'], ['order', 'orders']));
    const total = money(Math.round(sum('total') * 100) / 100);
    return `<p class="adm-muted adm-small">${tr(`${total} en ${orders(sum('orders'))}. El día más alto fue el ${dateText(best.day)}, con ${money(best.total)}.`, `${total} in ${orders(sum('orders'))}. The best day was ${dateText(best.day)}, with ${money(best.total)}.`)}</p>
            ${plot()}
            <details class="adm-chart-data"><summary>${tr('Ver las ventas por día en una tabla', 'View the sales per day in a table')}</summary>
                <table class="adm-table"><thead><tr><th>${tr('Día', 'Day')}</th><th class="num">${tr('Pedidos', 'Orders')}</th><th class="num">${tr('Ventas', 'Sales')}</th></tr></thead><tbody>
                ${days.filter((row) => row.orders).map((row) => `<tr><td>${dateText(row.day)}</td><td class="num">${row.orders}</td><td class="num">${money(row.total)}</td></tr>`).join('')}
                </tbody></table><p class="adm-muted adm-small">${tr('Los días que no salen no tuvieron ventas. Los días son los de Costa Rica.', 'Days that aren’t listed had no sales. Days follow Costa Rica time.')}</p></details>`;
}

// ---------- Lo que hay por hacer ----------

// Una tarjeta de trabajo con su título, su cuenta y su enlace. «Te esperan» junta lo que ya había; otra tarjeta de trabajo (las
// tareas del equipo) se hace con esta y va en `side`, en dashboardPage.
export const workCard = (id, name, title, { total = 0, link, linkText, body }) => `<section class="adm-card adm-work-card" id="work-${id}"><div class="adm-row-between"><h2>${icon(name)}${title}${total ? ` <span class="adm-count-soft">${total}</span>` : ''}</h2>${link ? `<a class="adm-link adm-small" href="${link}">${linkText}</a>` : ''}</div>${body}</section>`;
// Un asunto de «Te esperan»: su nombre, cuántos hay y su enlace, y las filas que aporta a la lista. Lo que está al día no ocupa una
// caja: va en un renglón al pie (`calm`).
const waiting = (id, name, title, { total, detail = '', link, linkText, note = '', rows }) => ({ total, note, rows, html: `<li id="work-${id}">${icon(name)}<strong>${title}</strong> <span class="adm-count-soft">${total}</span> ${detail ? `<small class="adm-muted">${detail}</small> ` : ''}<a href="${link}">${linkText}</a></li>` });
const calm = (id, text, link, linkText) => ({ total: 0, calm: `<li id="work-${id}">${icon('listo')}<span>${text} <a href="${link}">${linkText}</a></span></li>` });
const rowIcon = (name) => `<span class="adm-row-icon">${icon(name)}</span>`;
const rowList = (rows) => `<ul class="adm-todo">${rows.join('')}</ul>`;

const chatsWaiting = ({ chats, total }) => (chats.length ? waiting('chats', 'chat', tr('Chats sin responder', 'Unanswered chats'), { total, link: '#/chat', linkText: tr('Abrir el chat', 'Open the chat'),
    rows: chats.slice(0, 4).map((chat) => `<li>${avatar(chat.name)}<a href="#/chat/${encodeURIComponent(chat.id)}"><strong>${esc(chat.name)}</strong><span class="adm-muted adm-small">${esc(chat.lastBody)}</span></a><small>Chat<time datetime="${esc(chat.lastAt)}">${shortTime(chat.lastAt)}</time></small></li>`) })
    : calm('chats', tr('Nadie espera respuesta en el chat.', 'Nobody is waiting for a reply in the chat.'), '#/chat', tr('Abrir el chat', 'Open the chat')));

const messagesWaiting = ({ feedback, counts }) => (feedback.length ? waiting('messages', 'mensajes', tr('Mensajes por atender', 'Messages to handle'), { total: counts.open, link: '#/messages',
    // El menú cuenta solo los nuevos; aquí se dice cuántos de estos lo son, para que los dos números se entiendan.
    detail: counts.new < counts.open ? (counts.new ? tr(`${plural(counts.new, 'nuevo', 'nuevos')}; el resto, leídos sin resolver`, `${counts.new} new; the rest are read but not resolved`) : tr('ya leídos, sin resolver', 'already read, not resolved')) : '', linkText: tr('Ver mensajes', 'View messages'),
    note: counts.open > 1 && counts.oldest ? `${tr('El mensaje más antiguo espera desde el', 'The oldest message has been waiting since')} ${day(counts.oldest)}${counts.privacy ? `. ${tr(`${plural(counts.privacy, 'es una solicitud', 'son solicitudes')} sobre datos personales, con plazo`, `${plural(counts.privacy, 'is a request', 'are requests')} about personal data, with a deadline`)}` : ''}.` : '',
    rows: feedback.slice(0, 4).map((item) => `<li>${avatar(item.name || tr('Sin nombre', 'No name'))}<a href="#/messages?open=${encodeURIComponent(item.id)}"><strong>${esc(item.name || tr('Sin nombre', 'No name'))}</strong><span class="adm-muted adm-small">${esc(item.message)}</span></a>${item.topic === 'datos personales' ? pill(tr('Con plazo', 'Has a deadline'), 'warn') : `<small>${tr('Mensaje', 'Message')}<time datetime="${esc(item.created_at)}">${shortTime(item.created_at)}</time></small>`}</li>`) })
    : calm('messages', tr('No hay mensajes por atender.', 'There are no messages to handle.'), '#/messages', tr('Ver mensajes', 'View messages')));

// Las llamadas que falta confirmar: quién la pide y para cuándo, en hora de Costa Rica.
const askedFor = (call) => (call.start ? scheduleShort(call.start) : tr(`Propone ${plural(call.options.length, 'hora', 'horas')}`, `Suggests ${plural(call.options.length, 'time', 'times')}`));
const callsWaiting = ({ calls, counts }) => (counts.waiting ? waiting('calls', 'llamadas', tr('Llamadas por confirmar', 'Calls to confirm'), { total: counts.waiting, link: '#/calls', linkText: tr('Ver llamadas', 'View calls'),
    rows: calls.filter((call) => call.status === 'requested').slice(0, 3).map((call) => `<li>${avatar(call.name)}<a href="#/calls/${encodeURIComponent(call.id)}"><strong>${esc(call.name)}</strong><span class="adm-muted adm-small">${esc(askedFor(call))}</span></a><small>${tr('Llamada', 'Call')}</small></li>`) })
    : calm('calls', tr('No hay llamadas por confirmar.', 'There are no calls to confirm.'), '#/calls', tr('Ver llamadas', 'View calls')));

// Las consultas de las organizaciones. Sin ninguna no ocupa lugar: la mayoría de los días no hay.
const adviceWaiting = (rows) => waiting('advice', 'organizaciones', tr('Organizaciones por atender', 'Organizations to attend to'), { total: rows.reduce((sum, row) => sum + (row.cases_waiting ?? 0) + (row.consents_waiting ?? 0), 0), link: '#/organizations', linkText: tr('Ver organizaciones', 'View organizations'),
    rows: rows.slice(0, 3).map((row) => `<li>${rowIcon('organizaciones')}<a href="#/organizations"><strong>${esc(row.name)}</strong><span class="adm-muted adm-small">${[row.cases_waiting && plural(row.cases_waiting, tr('consulta por responder', 'question to answer'), tr('consultas por responder', 'questions to answer')), row.consents_waiting && toReview(row.consents_waiting)].filter(Boolean).join(' · ')}</span></a></li>`) });

// Las entregas: un solo renglón, con cuántas son y desde cuándo espera la primera. Se califican en su sección.
const worksWaiting = (works) => (works.pending ? waiting('submissions', 'entregas', tr('Entregas por revisar', 'Submissions to review'), { total: works.pending, link: '#/submissions', linkText: tr('Calificar', 'Grade them'),
    rows: [`<li>${rowIcon('entregas')}<a href="#/submissions">${waitingLine(works)}</a></li>`] })
    : calm('submissions', tr('No hay entregas por revisar.', 'There are no submissions to review.'), '#/submissions', tr('Ver entregas', 'View submissions')));

// `courses`: solo los que tienen algo pendiente, con `missing` (ver core/course-missing.js).
const coursesWaiting = (courses) => (courses.length ? waiting('courses', 'cursos', tr('Cursos por completar', 'Courses to complete'), { total: courses.length, link: '#/courses?missing=any', linkText: tr('Ver todos', 'View all'),
    rows: courses.slice(0, 5).map((course) => `<li>${rowIcon('cursos')}<a href="#/courses/${encodeURIComponent(course.id)}"><strong>${esc(inLang(course))}</strong><span class="adm-todo-marks">${course.missing.map((key) => pill(MISSING[key], 'warn')).join('')}</span></a></li>`) })
    : calm('courses', tr('Todos los cursos tienen clases, video, los dos idiomas y portada.', 'Every course has lessons, video, both languages and a cover.'), '#/courses', tr('Ver cursos', 'View courses')));

// Todo lo que espera respuesta o trabajo, en una sola tarjeta: arriba cada asunto con su enlace y debajo las filas, repartidas en
// dos columnas parejas. Así no queda una caja casi vacía al lado de una larga.
function waitingCard(work) {
    const parts = [work.chats && chatsWaiting(work.chats), work.messages && messagesWaiting(work.messages), work.calls && callsWaiting(work.calls), work.advice?.length && adviceWaiting(work.advice), work.submissions && worksWaiting(work.submissions), work.courses && coursesWaiting(work.courses),
        work.posts && !work.posts.length && calm('posts', tr('Todavía no has escrito artículos.', 'You haven’t written any posts yet.'), '#/blog?new=1', tr('Nuevo artículo', 'New post'))].filter(Boolean);
    if (!parts.length) return '';
    const total = parts.reduce((sum, part) => sum + part.total, 0);
    const [busy, quiet] = [parts.filter((part) => part.rows), parts.filter((part) => part.calm)];
    return `<section class="adm-card" id="work-waiting"><h2>${total ? tr('Te esperan', 'Waiting for you') : tr('Estás al día', 'You’re all caught up')}</h2>${busy.length ? `<ul class="adm-kinds">${busy.map((part) => part.html).join('')}</ul>${busy.map((part) => part.note && `<p class="adm-muted adm-small">${part.note}</p>`).join('')}${rowList(busy.flatMap((part) => part.rows))}` : ''}${quiet.length ? `<ul class="adm-calm">${quiet.map((part) => part.calm).join('')}</ul>` : ''}</section>`;
}

const postsCard = (posts) => workCard('posts', 'blog', tr('Tus artículos', 'Your posts'), { total: posts.filter((post) => post.status === 'draft').length, link: '#/blog?author=me', linkText: tr('Ver el blog', 'View the blog'),
    body: rowList(posts.slice(0, 4).map((post) => `<li>${rowIcon('blog')}<a href="#/blog?edit=${encodeURIComponent(post.id)}"><strong>${esc(inLang(post))}</strong><span class="adm-muted adm-small">${post.status === 'draft' ? tr('Falta publicarlo', 'Not published yet') : tr(`Publicado el ${day(post.published_at)}`, `Published on ${day(post.published_at)}`)}</span></a>${post.status === 'draft' ? pill(tr('Borrador', 'Draft')) : ''}</li>`)) });


const note = (text) => `<p class="adm-muted">${text}</p>`;
// Una línea del registro como se diría: «Editó el curso «Aves»». Sin nombre guardado no se muestra un código interno.
const NAMELESS = { 'media.import': tr('Trajo archivos al panel', 'Brought files into the panel'), 'settings.update': tr('Cambió los ajustes del sitio', 'Changed the site settings') };
export function workText({ action, target, target_name: current, target_name_en: english, detail }, titles = new Map()) {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    if (NAMELESS[action]) return NAMELESS[action];
    if (action === 'export') return EXPORT_NAMES[target] ? `${tr('Descargó', 'Downloaded')} ${EXPORT_NAMES[target]}` : tr('Descargó datos', 'Downloaded data');
    const detailed = ['title', 'title_es', 'institution', 'full_name', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string');
    // El nombre del detalle es el de la cosa misma; el de hoy y el del curso dicen de quién o de dónde es (ver actionText). Al agregar o
    // borrar una clase, el de hoy es el del curso: en español la frase pide el de la clase («Agregó la clase «Clima»»).
    const known = tr(/^lesson\.(create|delete)$/.test(action) ? detailed ?? current : current, english || current);
    const own = known ? null : detailed;
    const name = known || own || titles.get(target);
    return name ? `${actionText(action, !own) ?? tr('Hizo un cambio', 'Made a change')} ${tr(`«${name}»`, `“${name}”`)}` : namelessText(action);
}
// Lo último de todo el panel, para quien puede ver el registro. Quien no, ve lo suyo por día (fieldLog, en dashboard-team.js).
const recentCard = (recent, titles) => `<section class="adm-card" id="recent-work"><div class="adm-row-between"><h2>${icon('registro')}${tr('Lo último en el panel', 'Latest in the panel')}</h2><a class="adm-link adm-small" href="#/activity">${tr('Ver el registro', 'View the log')}</a></div>${recent.length
    ? `<ol class="adm-log">${recent.slice(0, 6).map((entry) => `<li><span><strong>${esc(authorLabel(entry.author) ?? tr('El sitio', 'The site'))}</strong> · ${esc(workText(entry, titles))}</span><time class="adm-muted adm-small" datetime="${esc(entry.at)}" title="${esc(when(entry.at))}">${shortTime(entry.at)}</time></li>`).join('')}</ol>`
    : note(tr('Todavía no hay cambios.', 'There are no changes yet.'))}</section>`;

// ---------- Qué puede hacer esta cuenta ----------

// Salen de los permisos y no del nombre del rol: si un permiso cambia, el texto cambia solo.
const CAN = [
    ['catalog', tr('Crear y editar cursos, clases, escuelas y rutas.', 'Create and edit courses, lessons, schools and paths.')], ['catalog', tr('Subir imágenes, videos y logos, y ordenarlos en carpetas.', 'Upload images, videos and logos, and sort them into folders.')],
    ['coursework', tr('Crear las tareas de los cursos y calificar lo que entregan los estudiantes.', 'Create course assignments and grade what students hand in.')],
    ['blog', tr('Escribir y publicar artículos del blog. Solo borras los que escribiste tú.', 'Write and publish blog posts. You can only delete the ones you wrote.')], ['chat', tr('Responder a los estudiantes en el chat.', 'Reply to students in the chat.')],
    ['calls', tr('Confirmar las llamadas que piden y publicar el horario en que se atienden.', 'Confirm the calls they request and publish the hours when you take them.')],
    ['feedback', tr('Leer y atender los mensajes de «Escríbenos».', 'Read and handle the messages from “Write to us”.')], ['notify', tr('Enviar notificaciones a los estudiantes y retirar las tuyas.', 'Send notifications to students and withdraw your own.')],
    ['team', tr('Anotar pendientes, dejar notas para el equipo y pasar un chat o un mensaje a la administración.', 'Create to-dos, leave notes for the team and pass a chat or a message to administrators.')]
];
const CANNOT = [
    ['pricing', tr('Poner precios, abrir un Early Bird y marcar clases gratis.', 'Set prices, open an Early Bird and mark lessons as free.')], ['users', tr('Ver las cuentas de las personas y dar acceso a un curso.', 'See people’s accounts and give access to a course.')],
    ['sales', tr('Ver pedidos, cupones, convenios y organizaciones, y hacer reembolsos.', 'See orders, coupons, agreements and organizations, and make refunds.')], ['leads', tr('Ver a los interesados.', 'See the waitlist.')],
    ['mail', tr('Enviar correos.', 'Send emails.')], ['settings', tr('Cambiar los textos y los ajustes del sitio.', 'Change the site’s texts and settings.')]
];
export function guide(permissions, open = false) {
    const can = CAN.filter(([key]) => permissions[key]);
    const cannot = CANNOT.filter(([key]) => !permissions[key]);
    if (!cannot.length) return '';
    const list = (items) => `<ul>${items.map(([, text]) => `<li>${text}</li>`).join('')}</ul>`;
    return `<details class="adm-card adm-guide" id="role-guide"${open ? ' open' : ''}><summary><h2>${tr('Qué puedes hacer aquí', 'What you can do here')}</h2></summary>
        <div class="adm-guide-body"><section><h3>${tr('Puedes', 'You can')}</h3>${list(can)}</section><section><h3>${tr('Lo hace la administración', 'Done by administrators')}</h3>${list(cannot)}</section></div>
        <p class="adm-muted adm-small">${tr('Si necesitas algo de la segunda lista, pídeselo a una persona administradora. Lo que haces en el panel queda en el registro de cambios, con tu nombre y la fecha.', 'If you need something from the second list, ask an administrator. What you do in the panel is kept in the activity log, with your name and the date.')}</p></details>`;
}

// ---------- Cifras y ventas ----------

// Frente al periodo anterior, en dólares o en personas: con pocas ventas un porcentaje engaña, y si antes no hubo nada se dice.
// `unit(n)`: la cantidad como se lee; `none`: «ventas», «cuentas nuevas»…
export function compared(recent, previous, days, unit, none) {
    const before = tr(`los ${days} días anteriores`, `the previous ${days} days`);
    if (!previous) return `<span class="adm-trend">${recent ? tr(`En ${before} no hubo ${none}`, `No ${none} in ${before}`) : tr(`Tampoco hubo ${none} en ${before}`, `No ${none} in ${before} either`)}</span>`;
    const gap = Math.round((recent - previous) * 100) / 100;
    if (!gap) return `<span class="adm-trend">${tr(`Igual que en ${before}`, `Same as ${before}`)}</span>`;
    return `<span class="adm-trend ${gap > 0 ? 'is-up' : 'is-down'}">${TREND}${gap > 0 ? tr(`${unit(gap)} más que en ${before}`, `${unit(gap)} more than ${before}`) : tr(`${unit(-gap)} menos que en ${before}`, `${unit(-gap)} less than ${before}`)}</span>`;
}
const TREND = '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9.5 9.5 2M4 2h5.5v5.5"/></svg>';
const salesWord = tr('ventas', 'sales');

// Qué periodo cuentan las cifras. Lo elegido se recuerda en este navegador (controllers/dashboard.js).
const periodBar = (days) => `<div class="adm-period" id="school-period"><h2>${tr('Cómo va la escuela', 'How the school is doing')}</h2><div class="adm-switch" role="group" aria-label="${tr('Periodo de las cifras', 'Period for the figures')}">${[7, 30, 90].map((option) => `<button type="button" data-days="${option}" aria-pressed="${option === days}">${option} ${tr('días', 'days')}</button>`).join('')}</div></div>`;

// `demo`: versión de demostración, donde los pedidos de la gráfica son de ejemplo.
const salesBlock = (stats, demo, recent, days) => `<div class="adm-two is-wide">
        <section class="adm-card" id="daily-sales"><h2>${days > 30 ? tr('Ventas por semana', 'Sales per week') : tr('Ventas por día', 'Sales per day')}</h2>${demo ? `<p class="adm-muted adm-small">${tr('Son los pedidos de ejemplo de la demostración: no cuentan como ingresos.', 'These are the demo’s sample orders: they don’t count as income.')}${stats.demoRevenue?.previousOrders === undefined ? '' : ` ${compared(stats.daily.reduce((sum, row) => sum + row.total, 0), stats.demoRevenue.previous, days, money, salesWord)}.`}</p>` : ''}${salesChart(stats.daily, Date.now(), days)}
            ${!demo && stats.demoRevenue.orders ? `<p class="adm-muted adm-small">${tr(`Además hay ${plural(stats.demoRevenue.orders, 'pedido de prueba que no cuenta', 'pedidos de prueba que no cuentan')} como ingresos`, `There ${stats.demoRevenue.orders === 1 ? 'is' : 'are'} also ${plural(stats.demoRevenue.orders, 'test order that doesn’t count', 'test orders that don’t count')} as income`)} (${money(stats.demoRevenue.total)}).</p>` : ''}</section>
        <div class="adm-stack"><section class="adm-card"><h2>${tr('Cursos con más estudiantes', 'Courses with the most students')}</h2>${stats.topCourses.length ? rankBars(stats.topCourses.map((row) => ({ href: `#/courses/${encodeURIComponent(row.id)}`, label: named(row), value: row.total }))) : `<p class="adm-muted">${tr('Aún no hay matrículas.', 'There are no enrollments yet.')}</p>`}</section>${recent}</div>
    </div>
    <section class="adm-card"><div class="adm-head"><h2>${tr('Últimos pedidos', 'Latest orders')}</h2><a class="adm-btn ghost sm" href="#/orders">${tr('Ver todos', 'View all')}</a></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Pedido', 'Order')}</th><th>${tr('Medio de pago', 'Payment method')}</th><th>${tr('Estado', 'Status')}</th><th class="num">Total</th><th>${tr('Fecha', 'Date')}</th></tr></thead><tbody>
        ${stats.recentOrders.length ? stats.recentOrders.map((row) => { const cells = orderCells(row); return `<tr>${cells.person}<td data-label="${tr('Pedido', 'Order')}"><a class="nowrap" href="#/orders?q=${encodeURIComponent(row.id)}">${esc(row.id)}</a></td><td data-label="${tr('Medio de pago', 'Payment method')}">${esc(PROVIDERS[row.provider])}</td>${cells.state}<td class="num" data-label="Total">${cells.total}</td>${cells.date}</tr>`; }).join('') : empty(tr('Todavía no hay pedidos.', 'There are no orders yet.'), 6)}
        </tbody></table></div></section>`;

// Una cifra. Con `href`, toda la tarjeta lleva a su sección.
function stat(name, label, value, note, { href = '', warn = false, wide = false, extra = '' } = {}) {
    const tag = href ? 'a' : 'div';
    return `<${tag} class="adm-stat${warn ? ' is-warn' : ''}${wide ? ' is-wide' : ''}" ${href ? `href="${href}"` : ''}><span class="adm-stat-label">${icon(name)}${label}</span><strong>${value}</strong><small>${note}</small>${extra}</${tag}>`;
}

// «2.000» y no «2000»: en español los números de 4 cifras no se agrupan si no se pide.
const count = (value) => Number(value ?? 0).toLocaleString(locale(), { useGrouping: 'always' });

// Correos que envió el sitio en las últimas 24 horas frente al límite diario del servicio.
export function mailStat(mail) {
    if (!mail) return '';
    // En el celular la dirección se parte después de la arroba o antes de «.com», nunca en la última letra.
    const from = esc(mail.from).replace('@', '@<wbr>').replace(/\./g, '<wbr>.');
    const title = tr('Correos enviados (24\u00a0h)', 'Emails sent (24\u00a0h)');
    if (!mail.configured) return stat('correos', title, '—', tr('El correo saliente no está configurado: «¿Olvidaste tu contraseña?» no envía nada.', 'Outgoing email is not set up: “Forgot your password?” sends nothing.'), { href: '#/emails' });
    const failed = mail.failed ? tr(` · ${count(mail.failed)} no se ${mail.failed === 1 ? 'pudo' : 'pudieron'} enviar`, ` · ${count(mail.failed)} could not be sent`) : '';
    if (!mail.limit) return stat('correos', title, count(mail.sent), `${tr('Desde', 'From')} ${from}${failed}`, { href: '#/emails' });
    const low = mail.remaining < mail.limit * 0.1;
    return stat('correos', title, `${count(mail.sent)} ${tr('de', 'of')} ${count(mail.limit)}`, `${tr(`Quedan ${count(mail.remaining)} · desde`, `${count(mail.remaining)} left · from`)} ${from}${failed}`, { warn: low, href: '#/emails' });
}

// Cuánto tarda el equipo: la mitad de las respuestas salió en ese tiempo o menos (server/src/models/ResponseTime.js).
const lapse = (hours) => (hours < 1 ? tr(`${Math.max(1, Math.round(hours * 60))} min`, `${Math.max(1, Math.round(hours * 60))} min`) : hours < 48 ? `${count(Math.round(hours * 10) / 10)} h` : plural(Math.round(hours / 24), ...tr(['día', 'días'], ['day', 'days'])));
export function responseStat(response, days) {
    if (!response) return '';
    const { chat, messages } = response;
    const line = (name, part) => (part.answered ? `${name}: ${lapse(part.hours)} (${part.answered})` : `${name}: ${tr('sin respuestas', 'no replies')}`);
    const first = chat.answered ? chat : messages;
    return stat('chat', tr(`Tiempo de respuesta (${days} días)`, `Response time (${days} days)`), first.answered ? lapse(first.hours) : '—', `${line(tr('Chat', 'Chat'), chat)}<br>${line(tr('Mensajes', 'Messages'), messages)}`);
}

// Una frase con lo que de verdad hay hoy, en lugar de explicar para qué sirve la página.
export function todayLine({ work = {}, stats, days = 30 }) {
    const [chats, messages, calls] = [work.chats?.total ?? 0, work.messages?.counts.open ?? 0, work.calls?.counts.waiting ?? 0];
    const parts = [chats ? plural(chats, 'chat', 'chats') : '', messages ? plural(messages, ...tr(['mensaje', 'mensajes'], ['message', 'messages'])) : '', calls ? plural(calls, ...tr(['llamada', 'llamadas'], ['call', 'calls'])) : ''].filter(Boolean);
    const alone = chats + messages + calls === 1;
    const lines = [parts.length ? tr(`${listed(parts)} ${alone ? 'espera' : 'esperan'} respuesta.`, `${listed(parts)} ${alone ? 'is' : 'are'} waiting for a reply.`) : work.chats || work.messages || work.calls ? tr('Nadie está esperando respuesta.', 'Nobody is waiting for a reply.') : ''];
    if (stats.revenue) lines.push(stats.students.recent ? tr(`${plural(stats.students.recent, 'cuenta nueva', 'cuentas nuevas')} de estudiante en ${days} días.`, `${plural(stats.students.recent, 'new student account', 'new student accounts')} in ${days} days.`) : tr(`Ninguna cuenta nueva de estudiante en ${days} días.`, `No new student accounts in ${days} days.`));
    else if (work.courses?.length) lines.push(tr(`${plural(work.courses.length, 'curso tiene algo', 'cursos tienen algo')} por completar.`, `${plural(work.courses.length, 'course still needs', 'courses still need')} something.`));
    return lines.filter(Boolean).join(' ');
}

// La primera hoja del día: fecha de Costa Rica, saludo, la frase y el sello de hoy sobre las curvas de nivel de la marca.
const todayPage = (name, line, today) => `<header class="adm-today"><div><p class="adm-today-date">${esc(new Intl.DateTimeFormat(locale(), { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${today}T00:00:00Z`)))}</p>
        <h1 tabindex="-1">${tr('Hola', 'Hi')}, ${esc(name.split(' ')[0])}</h1><p id="today-line">${line}</p></div>${stamp(stampOfDay(today))}</header>`;

// `actions`: accesos rápidos que esta cuenta puede usar (ver core/actions.js). `work`: lo que hay por hacer, sin lo que esta cuenta
// no puede ver. `permissions` y `guideOpen`: para «Qué puedes hacer aquí». `today`: el día de Costa Rica.
export function dashboardPage({ name, stats, pending, actions = [], demo = false, work = {}, permissions = {}, guideOpen = false, today = schoolToday() }) {
    const courses = stats.courses;
    const sales = Boolean(stats.revenue);
    const days = stats.days ?? 30;
    const recent = !stats.recent ? '' : permissions.audit ? recentCard(stats.recent, work.titles) : fieldLog({ recent: stats.recent, titles: work.titles, week: work.team?.week });
    // Tarjetas de trabajo que van debajo de «Te esperan», cada una hecha con workCard: se reparten la fila sin dejar huecos, sean una,
    // dos o tres (ver .adm-work en css/admin-resumen.css). Sin ventas, lo último que hizo esta persona es una de ellas.
    const side = [work.posts?.length && postsCard(work.posts), !sales && recent].filter(Boolean);
    const cards = [waitingCard(work), ...side].filter(Boolean).join('');
    return `${todayPage(name, todayLine({ work, stats, days }), today)}
        ${actions.length ? `<nav class="adm-quick" aria-label="${tr('Accesos rápidos', 'Quick actions')}">${actions.map((action) => `<a href="${action.href}">${icon(action.icon ?? 'nuevo')}<span>${esc(action.label)}</span></a>`).join('')}</nav>` : ''}
        ${pending.length || stats.pendingNotices?.length ? '<div class="adm-alerts">' : ''}${pending.length ? `<section class="adm-card adm-pending"><h2>${tr('Por revisar', 'Needs your attention')} <span class="adm-count-soft">${pending.length}</span></h2><ul>${pending.map(({ text, href, label }) => `<li>${icon('aviso')}<span>${esc(text)}</span>${href ? `<a class="adm-btn ghost sm" href="${href}">${esc(label)}</a>` : ''}</li>`).join('')}</ul></section>` : ''}
        ${noticesCard(stats.pendingNotices, stats.paymentsOpen)}${pending.length || stats.pendingNotices?.length ? '</div>' : ''}
        ${cards || work.team ? `<div class="adm-work">${[waitingCard(work), work.team && `<div id="team-cards">${teamCards(work.team)}</div>`, ...side].filter(Boolean).join('')}</div>` : ''}
        ${sales ? periodBar(days) : ''}
        <div class="adm-grid${sales ? ' is-four' : ''}" id="school-numbers">
            ${sales ? `${stat('pedidos', tr(`Ingresos (${days} días)`, `Income (${days} days)`), money(stats.revenue.recent), `${demo ? `${tr(`Pedidos de ejemplo: ${stats.demoRevenue.orders}, por ${money(stats.demoRevenue.total)}. No cuentan.`, `Sample orders: ${stats.demoRevenue.orders}, worth ${money(stats.demoRevenue.total)}. They don’t count.`)}<br>` : stats.revenue.previous === undefined ? '' : `${compared(stats.revenue.recent, stats.revenue.previous, days, money, salesWord)}<br>`}${tr('Total histórico', 'All-time total')} ${money(stats.revenue.total)} · ${plural(stats.revenue.orders, ...tr(['pedido', 'pedidos'], ['order', 'orders']))}`, { href: '#/orders', wide: true, extra: stats.revenue.recent && stats.daily ? sparkline(lastDays(stats.daily, Date.now(), days).map((row) => row.total)) : '' })}
            ${stat('personas', tr('Estudiantes', 'Students'), stats.students.total, `${tr(`${plural(stats.students.recent ?? 0, 'nuevo', 'nuevos')} en ${days} días`, `${stats.students.recent ?? 0} new in ${days} days`)}${stats.students.previous === undefined ? '' : `<br>${compared(stats.students.recent, stats.students.previous, days, String, tr('cuentas nuevas', 'new accounts'))}`}`, { href: '#/people?role=student' })}
            ${stat('escuelas', tr('Matrículas', 'Enrollments'), stats.enrollments, stats.access ? `${tr(`${plural(stats.access.recent, 'nueva', 'nuevas')} en ${days} días`, `${stats.access.recent} new in ${days} days`)}<br>${compared(stats.access.recent, stats.access.previous, days, String, tr('matrículas', 'enrollments'))}` : tr('Accesos a cursos activos', 'Active course access'))}` : ''}
            ${stat('cursos', tr('Cursos publicados', 'Published courses'), courses.published ?? 0, `${courses.coming_soon ?? 0} ${tr('próximamente', 'coming soon')} · ${plural(courses.draft ?? 0, ...tr(['borrador', 'borradores'], ['draft', 'drafts']))}`, { href: '#/courses' })}
            ${stat('archivos', tr('Clases con video', 'Lessons with video'), `${stats.lessons.withVideo ?? 0} ${tr('de', 'of')} ${stats.lessons.total}`, `${plural(stats.completedLessons, ...tr(['clase completada', 'clases completadas'], ['lesson completed', 'lessons completed']))} ${tr('por estudiantes', 'by students')}`)}
            ${stat('mensajes', tr('Mensajes nuevos', 'New messages'), stats.newFeedback, tr('Ver los nuevos', 'View the new ones'), { href: '#/messages?status=new' })}
            ${mailStat(stats.mail)}
            ${responseStat(stats.response, days)}
        </div>
        ${sales ? salesBlock(stats, demo, recent, days) : guide(permissions, guideOpen)}`;
}
