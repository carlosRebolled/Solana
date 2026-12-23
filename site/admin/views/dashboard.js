// Vista del inicio. Primero lo que hay por hacer (chats, mensajes, cursos y artículos) y después, para la administración, las
// cifras, las ventas y los últimos pedidos. Quien colabora termina con lo que puede hacer en el panel.
import { esc, money, when, day, orderBadge, pill, plural, dateText, PROVIDERS } from '../core/format.js';
import { head, empty, avatar } from '../core/html.js';
import { icon } from '../core/icons.js';
import { bars, rankBars, sparkline } from '../core/charts.js';
import { MISSING } from '../core/course-missing.js';
import { actionText, authorLabel, namelessText } from './site.js';
import { shortTime } from './chat.js';
import { tr, inLang, named, locale } from '../core/language.js';

// Avisos de lo que falta antes de abrir el sitio: texto y, si se resuelve en el panel, a dónde ir.
export function warnings(stats, settings) {
    const list = [];
    const add = (text, href = '', label = '') => list.push({ text, href, label });
    if (settings) {
        if (stats.messages?.escalated) add(tr(`${plural(stats.messages.escalated, 'mensaje espera', 'mensajes esperan')} a la administración.`, `${plural(stats.messages.escalated, 'message is', 'messages are')} waiting for an administrator.`), '#/mensajes?estado=administracion', tr('Ver mensajes', 'View messages'));
        if (!settings.paypal.enabled) add(tr('PayPal está apagado hasta tener la cuenta oficial de la escuela, así que todavía no se puede pagar con dinero real. Los pasos que faltan están en Ajustes, en «Pagos».', 'PayPal is off until the school has its official account, so nobody can pay with real money yet. The remaining steps are in Settings, under “Payments”.'), '#/ajustes?seccion=pagos', tr('Ver los pasos', 'View the steps'));
        else if (settings.paypal.env !== 'live') add(tr('PayPal está en modo de pruebas (sandbox): los pagos no son reales.', 'PayPal is in test mode (sandbox): payments are not real.'));
        if (settings.demoPayments) add(tr('Los pagos de demostración están activos: cualquiera puede desbloquear cursos sin pagar. Hay que apagarlos antes de abrir el sitio.', 'Demo payments are on: anyone can unlock courses without paying. They must be turned off before the site opens.'), '#/ajustes?seccion=pagos', tr('Ver en Ajustes', 'View in Settings'));
        if (!settings.settings.contactInfo?.email) add(tr('Falta el correo de contacto del pie de página.', 'The contact email in the footer is missing.'), '#/ajustes?seccion=contacto', tr('Agregarlo', 'Add it'));
    }
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) add(tr(`${plural(stats.lessons.total - stats.lessons.withVideo, 'clase todavía no tiene', 'clases todavía no tienen')} video.`, `${plural(stats.lessons.total - stats.lessons.withVideo, 'lesson has', 'lessons have')} no video yet.`), '#/cursos?falta=video', tr('Ver cuáles', 'See which'));
    return list;
}

// Cursos que ya se pueden comprar y tienen interesados sin avisar.
const noticesCard = (notices) => (notices?.length ? `<section class="adm-card" id="pending-notices"><h2>${tr('Avisos por enviar', 'Notices to send')}</h2>
        <p>${tr('Estos cursos ya se pueden comprar y hay personas que pidieron que les avisaran. El sitio todavía no envía ese correo solo: escríbeles y márcalas como avisadas en «Interesados».', 'These courses are now on sale and some people asked to be told. The site doesn’t send that email on its own yet: write to them and mark them as notified in “Waitlist”.')}</p>
        <ul class="adm-list">${notices.map((notice) => `<li><a href="#/interesados?curso=${encodeURIComponent(notice.course)}">${esc(named(notice))}</a><strong>${plural(notice.total, ...tr(['persona', 'personas'], ['person', 'people']))}</strong></li>`).join('')}</ul></section>` : '');

// Los últimos 30 días en orden, también los que no tuvieron ventas. Son días UTC, como los agrupa el
// servidor; el día en que empieza el periodo solo se cuenta en parte y sale únicamente si tuvo ventas.
export function lastDays(daily, now = Date.now()) {
    const found = new Map(daily.map((row) => [row.day, row]));
    return Array.from({ length: 31 }, (_, index) => new Date(now - (30 - index) * 86400000).toISOString().slice(0, 10))
        .filter((date, index) => index || found.has(date))
        .map((date) => found.get(date) ?? { day: date, orders: 0, total: 0 });
}

const shortDay = (date) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

// Gráfica de ventas por día, con una tabla debajo que dice lo mismo.
export function salesChart(daily, now = Date.now()) {
    const days = lastDays(daily, now);
    const best = days.reduce((top, row) => (row.total > top.total ? row : top));
    if (!best.total) return `<p class="adm-muted">${tr('Todavía no hay ventas en este periodo.', 'There are no sales in this period yet.')}</p>`;
    const sum = (key) => days.reduce((total, row) => total + row[key], 0);
    const orders = (total) => plural(total, ...tr(['pedido', 'pedidos'], ['order', 'orders']));
    const total = money(Math.round(sum('total') * 100) / 100);
    return `<p class="adm-muted adm-small">${tr(`${total} en ${orders(sum('orders'))}. El día más alto fue el ${dateText(best.day)}, con ${money(best.total)}.`, `${total} in ${orders(sum('orders'))}. The best day was ${dateText(best.day)}, with ${money(best.total)}.`)}</p>
            ${bars({ id: 'sales-plot', label: tr('Ventas por día. Con las flechas se lee cada día.', 'Sales per day. Use the arrow keys to read each day.'), format: money, rows: days.map((row) => ({ label: shortDay(row.day), value: row.total, text: `${dateText(row.day)}: ${money(row.total)}${row.orders ? ` ${tr('en', 'in')} ${orders(row.orders)}` : ''}` })) })}
            <details class="adm-chart-data"><summary>${tr('Ver las ventas por día en una tabla', 'View the sales per day in a table')}</summary>
                <table class="adm-table"><thead><tr><th>${tr('Día', 'Day')}</th><th class="num">${tr('Pedidos', 'Orders')}</th><th class="num">${tr('Ventas', 'Sales')}</th></tr></thead><tbody>
                ${days.filter((row) => row.orders).map((row) => `<tr><td>${dateText(row.day)}</td><td class="num">${row.orders}</td><td class="num">${money(row.total)}</td></tr>`).join('')}
                </tbody></table><p class="adm-muted adm-small">${tr('Los días que no salen no tuvieron ventas. Cada día empieza a las 6 p. m. del día anterior en Costa Rica (hora UTC).', 'Days that aren’t listed had no sales. Each day starts at 6 PM on the previous day in Costa Rica (UTC time).')}</p></details>`;
}

// ---------- Lo que hay por hacer ----------

const workCard = (id, name, title, { total = 0, link, linkText, body }) => `<section class="adm-card adm-work-card" id="work-${id}"><div class="adm-row-between"><h2>${icon(name)}${title}${total ? ` <span class="adm-count-soft">${total}</span>` : ''}</h2><a class="adm-link adm-small" href="${link}">${linkText}</a></div>${body}</section>`;
const rowList = (rows) => `<ul class="adm-todo">${rows.join('')}</ul>`;
const done = (text) => `<p class="adm-muted">${text}</p>`;

const chatsCard = ({ chats, total }) => workCard('chats', 'chat', tr('Chats sin responder', 'Unanswered chats'), { total, link: '#/chat', linkText: tr('Abrir el chat', 'Open the chat'), body: chats.length
    ? rowList(chats.slice(0, 4).map((chat) => `<li>${avatar(chat.name)}<a href="#/chat/${encodeURIComponent(chat.id)}"><strong>${esc(chat.name)}</strong><span class="adm-muted adm-small">${esc(chat.lastBody)}</span></a><time class="adm-muted adm-small" datetime="${esc(chat.lastAt)}">${shortTime(chat.lastAt)}</time></li>`))
    : done(tr('Nadie espera respuesta en el chat.', 'Nobody is waiting for a reply in the chat.')) });

const messagesCard = ({ feedback, counts }) => workCard('messages', 'mensajes', tr('Mensajes por atender', 'Messages to handle'), { total: counts.open, link: '#/mensajes', linkText: tr('Ver mensajes', 'View messages'), body: feedback.length
    ? `${counts.open > 1 && counts.oldest ? `<p class="adm-muted adm-small">${tr('El más antiguo espera desde el', 'The oldest has been waiting since')} ${day(counts.oldest)}${counts.privacy ? `. ${tr(`${plural(counts.privacy, 'es una solicitud', 'son solicitudes')} sobre datos personales, con plazo`, `${plural(counts.privacy, 'is a request', 'are requests')} about personal data, with a deadline`)}` : ''}.</p>` : ''}${rowList(feedback.slice(0, 4).map((item) => `<li>${avatar(item.name || tr('Sin nombre', 'No name'))}<a href="#/mensajes?abrir=${encodeURIComponent(item.id)}"><strong>${esc(item.name || tr('Sin nombre', 'No name'))}</strong><span class="adm-muted adm-small">${esc(item.message)}</span></a>${item.topic === 'datos personales' ? pill(tr('Con plazo', 'Has a deadline'), 'warn') : `<time class="adm-muted adm-small" datetime="${esc(item.created_at)}">${shortTime(item.created_at)}</time>`}</li>`))}`
    : done(tr('No hay mensajes por atender.', 'There are no messages to handle.')) });

// `courses`: solo los que tienen algo pendiente, con `missing` (ver core/course-missing.js).
const coursesCard = (courses) => workCard('courses', 'cursos', tr('Cursos por completar', 'Courses to complete'), { total: courses.length, link: courses.length ? '#/cursos?falta=algo' : '#/cursos', linkText: courses.length ? tr('Ver todos', 'View all') : tr('Ver cursos', 'View courses'), body: courses.length
    ? rowList(courses.slice(0, 5).map((course) => `<li><a href="#/cursos/${encodeURIComponent(course.id)}"><strong>${esc(inLang(course))}</strong><span class="adm-todo-marks">${course.missing.map((key) => pill(MISSING[key], 'warn')).join('')}</span></a></li>`)) + (courses.length > 5 ? `<p class="adm-muted adm-small">${tr('Y', 'And')} ${plural(courses.length - 5, ...tr(['curso más', 'cursos más'], ['more course', 'more courses']))}.</p>` : '')
    : done(tr('Todos los cursos tienen clases, video, los dos idiomas y portada.', 'Every course has lessons, video, both languages and a cover.')) });

const postsCard = (posts) => workCard('posts', 'blog', tr('Tus artículos', 'Your posts'), { link: posts.length ? '#/blog?autor=yo' : '#/blog?nuevo=1', linkText: posts.length ? tr('Ver el blog', 'View the blog') : tr('Nuevo artículo', 'New post'), body: posts.length
    ? rowList(posts.slice(0, 4).map((post) => `<li><a href="#/blog?editar=${encodeURIComponent(post.id)}"><strong>${esc(inLang(post))}</strong><span class="adm-muted adm-small">${post.status === 'draft' ? tr('Falta publicarlo', 'Not published yet') : tr(`Publicado el ${day(post.published_at)}`, `Published on ${day(post.published_at)}`)}</span></a>${post.status === 'draft' ? pill(tr('Borrador', 'Draft'), 'warn') : ''}</li>`))
    : done(tr('Todavía no has escrito artículos.', 'You haven’t written any posts yet.')) });

// Una línea del registro como se diría: «Editó el curso «Aves»». Sin nombre guardado no se muestra un código interno.
const NAMELESS = { export: tr('Descargó datos', 'Downloaded data'), 'media.import': tr('Trajo archivos al panel', 'Brought files into the panel'), 'settings.update': tr('Cambió los ajustes del sitio', 'Changed the site settings') };
export function workText({ action, target, target_name: current, target_name_en: english, detail }, titles = new Map()) {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    if (NAMELESS[action]) return NAMELESS[action];
    const detailed = ['title', 'title_es', 'institution', 'full_name', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string');
    // El nombre del detalle es el de la cosa misma; el de hoy y el del curso dicen de quién o de dónde es (ver actionText). Al agregar o
    // borrar una clase, el de hoy es el del curso: en español la frase pide el de la clase («Agregó la clase «Clima»»).
    const known = tr(/^lesson\.(create|delete)$/.test(action) ? detailed ?? current : current, english || current);
    const own = known ? null : detailed;
    const name = known || own || titles.get(target);
    return name ? `${actionText(action, !own) ?? tr('Hizo un cambio', 'Made a change')} ${tr(`«${name}»`, `“${name}”`)}` : namelessText(action);
}
const recentCard = (recent, titles, everyone) => `<section class="adm-card" id="recent-work"><div class="adm-row-between"><h2>${everyone ? tr('Lo último en el panel', 'Latest in the panel') : tr('Lo último que hiciste', 'Your latest changes')}</h2>${everyone ? `<a class="adm-link adm-small" href="#/registro">${tr('Ver el registro', 'View the log')}</a>` : ''}</div>${recent.length
    ? `<ol class="adm-log">${recent.slice(0, everyone ? 4 : 6).map((entry) => `<li><span>${everyone ? `<strong>${esc(authorLabel(entry.author) ?? tr('El sitio', 'The site'))}</strong> · ` : ''}${esc(workText(entry, titles))}</span><time class="adm-muted adm-small" datetime="${esc(entry.at)}" title="${esc(when(entry.at))}">${shortTime(entry.at)}</time></li>`).join('')}</ol>`
    : done(everyone ? tr('Todavía no hay cambios.', 'There are no changes yet.') : tr('Aquí sale lo que vayas haciendo en el panel.', 'What you do in the panel will show up here.'))}</section>`;

// ---------- Qué puede hacer esta cuenta ----------

// Salen de los permisos y no del nombre del rol: si un permiso cambia, el texto cambia solo.
const CAN = [
    ['catalog', tr('Crear y editar cursos, clases, escuelas y rutas.', 'Create and edit courses, lessons, schools and paths.')], ['catalog', tr('Subir imágenes, videos y logos, y ordenarlos en carpetas.', 'Upload images, videos and logos, and sort them into folders.')],
    ['blog', tr('Escribir y publicar artículos del blog. Solo borras los que escribiste tú.', 'Write and publish blog posts. You can only delete the ones you wrote.')], ['chat', tr('Responder a los estudiantes en el chat.', 'Reply to students in the chat.')],
    ['feedback', tr('Leer y atender los mensajes de «Escríbenos».', 'Read and handle the messages from “Write to us”.')], ['notify', tr('Enviar notificaciones a los estudiantes y retirar las tuyas.', 'Send notifications to students and withdraw your own.')]
];
const CANNOT = [
    ['pricing', tr('Poner precios, abrir un Early Bird y marcar clases gratis.', 'Set prices, open an Early Bird and mark lessons as free.')], ['users', tr('Ver las cuentas de las personas y dar acceso a un curso.', 'See people’s accounts and give access to a course.')],
    ['sales', tr('Ver pedidos, cupones y convenios, y hacer reembolsos.', 'See orders, coupons and agreements, and make refunds.')], ['leads', tr('Ver a los interesados.', 'See the waitlist.')],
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

// `demo`: versión de demostración, donde los pedidos de la gráfica son de ejemplo.
const salesBlock = (stats, demo, recent) => `<div class="adm-two is-wide">
        <section class="adm-card" id="daily-sales"><h2>${tr('Ventas por día', 'Sales per day')}</h2>${demo ? `<p class="adm-muted adm-small">${tr('Son los pedidos de ejemplo de la demostración: no cuentan como ingresos.', 'These are the demo’s sample orders: they don’t count as income.')}</p>` : ''}${salesChart(stats.daily)}
            ${!demo && stats.demoRevenue.orders ? `<p class="adm-muted adm-small">${tr(`Además hay ${plural(stats.demoRevenue.orders, 'pedido de prueba que no cuenta', 'pedidos de prueba que no cuentan')} como ingresos`, `There ${stats.demoRevenue.orders === 1 ? 'is' : 'are'} also ${plural(stats.demoRevenue.orders, 'test order that doesn’t count', 'test orders that don’t count')} as income`)} (${money(stats.demoRevenue.total)}).</p>` : ''}</section>
        <div class="adm-stack"><section class="adm-card"><h2>${tr('Cursos con más estudiantes', 'Courses with the most students')}</h2>${stats.topCourses.length ? rankBars(stats.topCourses.map((row) => ({ href: `#/cursos/${encodeURIComponent(row.id)}`, label: named(row), value: row.total }))) : `<p class="adm-muted">${tr('Aún no hay matrículas.', 'There are no enrollments yet.')}</p>`}</section>${recent}</div>
    </div>
    <section class="adm-card"><div class="adm-head"><h2>${tr('Últimos pedidos', 'Latest orders')}</h2><a class="adm-btn ghost sm" href="#/pedidos">${tr('Ver todos', 'View all')}</a></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Pedido', 'Order')}</th><th>${tr('Persona', 'Person')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Medio de pago', 'Payment method')}</th><th class="num">Total</th><th>${tr('Fecha', 'Date')}</th></tr></thead><tbody>
        ${stats.recentOrders.length ? stats.recentOrders.map((row) => `<tr><td data-label="${tr('Pedido', 'Order')}"><a class="nowrap" href="#/pedidos?q=${encodeURIComponent(row.id)}">${esc(row.id)}</a></td><td data-label="${tr('Persona', 'Person')}">${row.user_id ? `<a href="#/personas/${encodeURIComponent(row.user_id)}">${esc(row.full_name)}</a>` : esc(row.full_name)}<br><span class="adm-muted adm-small">${esc(row.email)}</span></td><td data-label="${tr('Estado', 'Status')}">${orderBadge(row)}</td><td data-label="${tr('Medio de pago', 'Payment method')}">${esc(PROVIDERS[row.provider])}</td><td class="num" data-label="Total"><span class="nowrap">${money(row.total, row.currency)}</span></td><td data-label="${tr('Fecha', 'Date')}">${when(row.created_at)}</td></tr>`).join('') : empty(tr('Todavía no hay pedidos.', 'There are no orders yet.'), 6)}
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
    const title = tr('Correos enviados (24 h)', 'Emails sent (24 h)');
    if (!mail.configured) return stat('correos', title, '—', tr('El correo saliente no está configurado: «¿Olvidaste tu contraseña?» no envía nada.', 'Outgoing email is not set up: “Forgot your password?” sends nothing.'), { href: '#/correos' });
    const failed = mail.failed ? tr(` · ${count(mail.failed)} no se ${mail.failed === 1 ? 'pudo' : 'pudieron'} enviar`, ` · ${count(mail.failed)} could not be sent`) : '';
    if (!mail.limit) return stat('correos', title, count(mail.sent), `${tr('Desde', 'From')} ${esc(mail.from)}${failed}`, { href: '#/correos' });
    const low = mail.remaining < mail.limit * 0.1;
    return stat('correos', title, `${count(mail.sent)} ${tr('de', 'of')} ${count(mail.limit)}`, `${tr(`Quedan ${count(mail.remaining)} · desde`, `${count(mail.remaining)} left · from`)} ${esc(mail.from)}${failed}`, { warn: low, href: '#/correos' });
}

// `actions`: accesos rápidos que esta cuenta puede usar (ver core/actions.js). `work`: lo que hay por hacer, sin lo que esta cuenta
// no puede ver. `permissions` y `guideOpen`: para «Qué puedes hacer aquí».
export function dashboardPage({ name, stats, pending, actions = [], demo = false, work = {}, permissions = {}, guideOpen = false }) {
    const courses = stats.courses;
    const sales = Boolean(stats.revenue);
    const cards = [work.chats && chatsCard(work.chats), work.messages && messagesCard(work.messages), work.courses && coursesCard(work.courses), work.posts && postsCard(work.posts)].filter(Boolean).join('');
    const recent = stats.recent ? recentCard(stats.recent, work.titles, Boolean(permissions.audit)) : '';
    return `${head(`${tr('Hola', 'Hi')}, ${name.split(' ')[0]}`, sales ? tr('Lo que hay por hacer y cómo va la escuela en los últimos 30 días.', 'What needs attention and how the school has done over the last 30 days.') : tr('Lo que está en tus manos: chats y mensajes que esperan respuesta, cursos por completar y tus artículos.', 'Your to-do list: chats and messages waiting for a reply, courses to complete and your posts.'))}
        ${actions.length ? `<nav class="adm-quick" aria-label="${tr('Accesos rápidos', 'Quick actions')}">${actions.map((action) => `<a class="adm-btn ghost" href="${action.href}">${icon(action.icon ?? 'nuevo')}${esc(action.label)}</a>`).join('')}</nav>` : ''}
        ${pending.length ? `<section class="adm-card adm-pending"><h2>${tr('Pendientes', 'To do')} <span class="adm-count-soft">${pending.length}</span></h2><ul>${pending.map(({ text, href, label }) => `<li>${icon('aviso')}<span>${esc(text)}</span>${href ? `<a class="adm-btn ghost sm" href="${href}">${esc(label)}</a>` : ''}</li>`).join('')}</ul></section>` : ''}
        ${noticesCard(stats.pendingNotices)}
        ${cards ? `<div class="adm-work">${cards}</div>` : ''}
        <div class="adm-grid${sales ? ' is-four' : ''}">
            ${sales ? `${stat('pedidos', tr('Ingresos (30 días)', 'Income (30 days)'), money(stats.revenue.recent), `${tr('Total histórico', 'All-time total')} ${money(stats.revenue.total)} · ${plural(stats.revenue.orders, ...tr(['pedido', 'pedidos'], ['order', 'orders']))}`, { href: '#/pedidos', wide: true, extra: stats.revenue.recent && stats.daily ? sparkline(lastDays(stats.daily).map((row) => row.total)) : '' })}
            ${stat('personas', tr('Estudiantes', 'Students'), stats.students.total, tr(`${plural(stats.students.recent ?? 0, 'nuevo', 'nuevos')} en 30 días`, `${stats.students.recent ?? 0} new in 30 days`), { href: '#/personas?rol=student' })}
            ${stat('escuelas', tr('Matrículas', 'Enrollments'), stats.enrollments, tr('Accesos a cursos activos', 'Active course access'))}` : ''}
            ${stat('cursos', tr('Cursos publicados', 'Published courses'), courses.published ?? 0, `${courses.coming_soon ?? 0} ${tr('próximamente', 'coming soon')} · ${plural(courses.draft ?? 0, ...tr(['borrador', 'borradores'], ['draft', 'drafts']))}`, { href: '#/cursos' })}
            ${stat('archivos', tr('Clases con video', 'Lessons with video'), `${stats.lessons.withVideo ?? 0} ${tr('de', 'of')} ${stats.lessons.total}`, `${plural(stats.completedLessons, ...tr(['clase completada', 'clases completadas'], ['lesson completed', 'lessons completed']))} ${tr('por estudiantes', 'by students')}`)}
            ${stat('mensajes', tr('Mensajes nuevos', 'New messages'), stats.newFeedback, tr('Ver los nuevos', 'View the new ones'), { href: '#/mensajes?estado=new' })}
            ${mailStat(stats.mail)}
        </div>
        ${sales ? salesBlock(stats, demo, recent) : `${recent}${guide(permissions, guideOpen)}`}`;
}
