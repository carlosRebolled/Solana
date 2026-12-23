// Vista del inicio. Primero lo que hay por hacer (chats, mensajes, cursos y artículos) y después, para la administración, las
// cifras, las ventas y los últimos pedidos. Quien colabora termina con lo que puede hacer en el panel.
import { esc, money, when, day, orderBadge, pill, plural, dateText, PROVIDERS } from '../core/format.js';
import { head, empty, avatar } from '../core/html.js';
import { icon } from '../core/icons.js';
import { bars, rankBars, sparkline } from '../core/charts.js';
import { MISSING } from '../core/course-missing.js';
import { ACTIONS, namelessText } from './site.js';
import { shortTime } from './chat.js';

// Avisos de lo que falta antes de abrir el sitio: texto y, si se resuelve en el panel, a dónde ir.
export function warnings(stats, settings) {
    const list = [];
    const add = (text, href = '', label = '') => list.push({ text, href, label });
    if (settings) {
        if (stats.messages?.escalated) add(`${plural(stats.messages.escalated, 'mensaje espera', 'mensajes esperan')} a la administración.`, '#/mensajes?estado=administracion', 'Ver mensajes');
        if (!settings.paypal.enabled) add('PayPal está apagado hasta tener la cuenta oficial de la escuela, así que todavía no se puede pagar con dinero real. Los pasos que faltan están en Ajustes, en «Pagos».', '#/ajustes?seccion=pagos', 'Ver los pasos');
        else if (settings.paypal.env !== 'live') add('PayPal está en modo de pruebas (sandbox): los pagos no son reales.');
        if (settings.demoPayments) add('Los pagos de demostración están activos: cualquiera puede desbloquear cursos sin pagar. Hay que apagarlos antes de abrir el sitio.', '#/ajustes?seccion=pagos', 'Ver en Ajustes');
        if (!settings.settings.contactInfo?.email) add('Falta el correo de contacto del pie de página.', '#/ajustes?seccion=contacto', 'Agregarlo');
    }
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) add(`${plural(stats.lessons.total - stats.lessons.withVideo, 'clase todavía no tiene', 'clases todavía no tienen')} video.`, '#/cursos?falta=video', 'Ver cuáles');
    return list;
}

// Cursos que ya se pueden comprar y tienen interesados sin avisar.
const noticesCard = (notices) => (notices?.length ? `<section class="adm-card" id="pending-notices"><h2>Avisos por enviar</h2>
        <p>Estos cursos ya se pueden comprar y hay personas que pidieron que les avisaran. El sitio todavía no envía ese correo solo: escríbeles y márcalas como avisadas en «Interesados».</p>
        <ul class="adm-list">${notices.map((notice) => `<li><a href="#/interesados?curso=${encodeURIComponent(notice.course)}">${esc(notice.title)}</a><strong>${plural(notice.total, 'persona', 'personas')}</strong></li>`).join('')}</ul></section>` : '');

// Los últimos 30 días en orden, también los que no tuvieron ventas. Son días UTC, como los agrupa el
// servidor; el día en que empieza el periodo solo se cuenta en parte y sale únicamente si tuvo ventas.
export function lastDays(daily, now = Date.now()) {
    const found = new Map(daily.map((row) => [row.day, row]));
    return Array.from({ length: 31 }, (_, index) => new Date(now - (30 - index) * 86400000).toISOString().slice(0, 10))
        .filter((date, index) => index || found.has(date))
        .map((date) => found.get(date) ?? { day: date, orders: 0, total: 0 });
}

const shortDay = (date) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

// Gráfica de ventas por día, con una tabla debajo que dice lo mismo.
export function salesChart(daily, now = Date.now()) {
    const days = lastDays(daily, now);
    const best = days.reduce((top, row) => (row.total > top.total ? row : top));
    if (!best.total) return '<p class="adm-muted">Todavía no hay ventas en este periodo.</p>';
    const sum = (key) => days.reduce((total, row) => total + row[key], 0);
    return `<p class="adm-muted adm-small">${money(Math.round(sum('total') * 100) / 100)} en ${plural(sum('orders'), 'pedido', 'pedidos')}. El día más alto fue el ${dateText(best.day)}, con ${money(best.total)}.</p>
            ${bars({ id: 'sales-plot', label: 'Ventas por día. Con las flechas se lee cada día.', format: money, rows: days.map((row) => ({ label: shortDay(row.day), value: row.total, text: `${dateText(row.day)}: ${money(row.total)}${row.orders ? ` en ${plural(row.orders, 'pedido', 'pedidos')}` : ''}` })) })}
            <details class="adm-chart-data"><summary>Ver las ventas por día en una tabla</summary>
                <table class="adm-table"><thead><tr><th>Día</th><th class="num">Pedidos</th><th class="num">Ventas</th></tr></thead><tbody>
                ${days.filter((row) => row.orders).map((row) => `<tr><td>${dateText(row.day)}</td><td class="num">${row.orders}</td><td class="num">${money(row.total)}</td></tr>`).join('')}
                </tbody></table><p class="adm-muted adm-small">Los días que no salen no tuvieron ventas. Cada día empieza a las 6 p. m. del día anterior en Costa Rica (hora UTC).</p></details>`;
}

// ---------- Lo que hay por hacer ----------

const workCard = (id, name, title, { total = 0, link, linkText, body }) => `<section class="adm-card adm-work-card" id="work-${id}"><div class="adm-row-between"><h2>${icon(name)}${title}${total ? ` <span class="adm-count-soft">${total}</span>` : ''}</h2><a class="adm-link adm-small" href="${link}">${linkText}</a></div>${body}</section>`;
const rowList = (rows) => `<ul class="adm-todo">${rows.join('')}</ul>`;
const done = (text) => `<p class="adm-muted">${text}</p>`;

const chatsCard = ({ chats, total }) => workCard('chats', 'chat', 'Chats sin responder', { total, link: '#/chat', linkText: 'Abrir el chat', body: chats.length
    ? rowList(chats.slice(0, 4).map((chat) => `<li>${avatar(chat.name)}<a href="#/chat/${encodeURIComponent(chat.id)}"><strong>${esc(chat.name)}</strong><span class="adm-muted adm-small">${esc(chat.lastBody)}</span></a><time class="adm-muted adm-small" datetime="${esc(chat.lastAt)}">${shortTime(chat.lastAt)}</time></li>`))
    : done('Nadie espera respuesta en el chat.') });

const messagesCard = ({ feedback, counts }) => workCard('messages', 'mensajes', 'Mensajes por atender', { total: counts.open, link: '#/mensajes', linkText: 'Ver mensajes', body: feedback.length
    ? `${counts.open > 1 && counts.oldest ? `<p class="adm-muted adm-small">El más antiguo espera desde el ${day(counts.oldest)}${counts.privacy ? `. ${plural(counts.privacy, 'es una solicitud', 'son solicitudes')} sobre datos personales, con plazo` : ''}.</p>` : ''}${rowList(feedback.slice(0, 4).map((item) => `<li>${avatar(item.name || 'Sin nombre')}<a href="#/mensajes?abrir=${encodeURIComponent(item.id)}"><strong>${esc(item.name || 'Sin nombre')}</strong><span class="adm-muted adm-small">${esc(item.message)}</span></a>${item.topic === 'datos personales' ? pill('Con plazo', 'warn') : `<time class="adm-muted adm-small" datetime="${esc(item.created_at)}">${shortTime(item.created_at)}</time>`}</li>`))}`
    : done('No hay mensajes por atender.') });

// `courses`: solo los que tienen algo pendiente, con `missing` (ver core/course-missing.js).
const coursesCard = (courses) => workCard('courses', 'cursos', 'Cursos por completar', { total: courses.length, link: courses.length ? '#/cursos?falta=algo' : '#/cursos', linkText: courses.length ? 'Ver todos' : 'Ver cursos', body: courses.length
    ? rowList(courses.slice(0, 5).map((course) => `<li><a href="#/cursos/${encodeURIComponent(course.id)}"><strong>${esc(course.title_es)}</strong><span class="adm-todo-marks">${course.missing.map((key) => pill(MISSING[key], 'warn')).join('')}</span></a></li>`)) + (courses.length > 5 ? `<p class="adm-muted adm-small">Y ${plural(courses.length - 5, 'curso más', 'cursos más')}.</p>` : '')
    : done('Todos los cursos tienen clases, video, inglés y portada.') });

const postsCard = (posts) => workCard('posts', 'blog', 'Tus artículos', { link: posts.length ? '#/blog?autor=yo' : '#/blog?nuevo=1', linkText: posts.length ? 'Ver el blog' : 'Nuevo artículo', body: posts.length
    ? rowList(posts.slice(0, 4).map((post) => `<li><a href="#/blog?editar=${encodeURIComponent(post.id)}"><strong>${esc(post.title_es)}</strong><span class="adm-muted adm-small">${post.status === 'draft' ? 'Falta publicarlo' : `Publicado el ${day(post.published_at)}`}</span></a>${post.status === 'draft' ? pill('Borrador', 'warn') : ''}</li>`))
    : done('Todavía no has escrito artículos.') });

// Una línea del registro como se diría: «Editó el curso «Aves»». Sin nombre guardado no se muestra un código interno.
const NAMELESS = { export: 'Descargó datos', 'media.import': 'Trajo archivos al panel', 'settings.update': 'Cambió los ajustes del sitio' };
export function workText({ action, target, target_name: current, detail }, titles = new Map()) {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    if (NAMELESS[action]) return NAMELESS[action];
    const name = current ?? ['title', 'title_es', 'institution', 'full_name', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string') ?? titles.get(target);
    return name ? `${ACTIONS[action] ?? 'Hizo un cambio'} «${name}»` : namelessText(action);
}
const recentCard = (recent, titles, everyone) => `<section class="adm-card" id="recent-work"><div class="adm-row-between"><h2>${everyone ? 'Lo último en el panel' : 'Lo último que hiciste'}</h2>${everyone ? '<a class="adm-link adm-small" href="#/registro">Ver el registro</a>' : ''}</div>${recent.length
    ? `<ol class="adm-log">${recent.slice(0, everyone ? 4 : 6).map((entry) => `<li><span>${everyone ? `<strong>${esc(entry.author ?? 'El sitio')}</strong> · ` : ''}${esc(workText(entry, titles))}</span><time class="adm-muted adm-small" datetime="${esc(entry.at)}" title="${esc(when(entry.at))}">${shortTime(entry.at)}</time></li>`).join('')}</ol>`
    : done(everyone ? 'Todavía no hay cambios.' : 'Aquí sale lo que vayas haciendo en el panel.')}</section>`;

// ---------- Qué puede hacer esta cuenta ----------

// Salen de los permisos y no del nombre del rol: si un permiso cambia, el texto cambia solo.
const CAN = [
    ['catalog', 'Crear y editar cursos, clases, escuelas y rutas.'], ['catalog', 'Subir imágenes, videos y logos, y ordenarlos en carpetas.'], ['blog', 'Escribir y publicar artículos del blog. Solo borras los que escribiste tú.'],
    ['chat', 'Responder a los estudiantes en el chat.'], ['feedback', 'Leer y atender los mensajes de «Escríbenos».'], ['notify', 'Enviar notificaciones a los estudiantes y retirar las tuyas.']
];
const CANNOT = [
    ['pricing', 'Poner precios, abrir un Early Bird y marcar clases gratis.'], ['users', 'Ver las cuentas de las personas y dar acceso a un curso.'], ['sales', 'Ver pedidos, cupones y convenios, y hacer reembolsos.'],
    ['leads', 'Ver a los interesados.'], ['mail', 'Enviar correos.'], ['settings', 'Cambiar los textos y los ajustes del sitio.']
];
export function guide(permissions, open = false) {
    const can = CAN.filter(([key]) => permissions[key]);
    const cannot = CANNOT.filter(([key]) => !permissions[key]);
    if (!cannot.length) return '';
    const list = (items) => `<ul>${items.map(([, text]) => `<li>${text}</li>`).join('')}</ul>`;
    return `<details class="adm-card adm-guide" id="role-guide"${open ? ' open' : ''}><summary><h2>Qué puedes hacer aquí</h2></summary>
        <div class="adm-guide-body"><section><h3>Puedes</h3>${list(can)}</section><section><h3>Lo hace la administración</h3>${list(cannot)}</section></div>
        <p class="adm-muted adm-small">Si necesitas algo de la segunda lista, pídeselo a una persona administradora. Lo que haces en el panel queda en el registro de cambios, con tu nombre y la fecha.</p></details>`;
}

// ---------- Cifras y ventas ----------

// `demo`: versión de demostración, donde los pedidos de la gráfica son de ejemplo.
const salesBlock = (stats, demo, recent) => `<div class="adm-two is-wide">
        <section class="adm-card" id="daily-sales"><h2>Ventas por día</h2>${demo ? '<p class="adm-muted adm-small">Son los pedidos de ejemplo de la demostración: no cuentan como ingresos.</p>' : ''}${salesChart(stats.daily)}
            ${!demo && stats.demoRevenue.orders ? `<p class="adm-muted adm-small">Además hay ${plural(stats.demoRevenue.orders, 'pedido de prueba que no cuenta', 'pedidos de prueba que no cuentan')} como ingresos (${money(stats.demoRevenue.total)}).</p>` : ''}</section>
        <div class="adm-stack"><section class="adm-card"><h2>Cursos con más estudiantes</h2>${stats.topCourses.length ? rankBars(stats.topCourses.map((row) => ({ href: `#/cursos/${encodeURIComponent(row.id)}`, label: row.title, value: row.total }))) : '<p class="adm-muted">Aún no hay matrículas.</p>'}</section>${recent}</div>
    </div>
    <section class="adm-card"><div class="adm-head"><h2>Últimos pedidos</h2><a class="adm-btn ghost sm" href="#/pedidos">Ver todos</a></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Estado</th><th>Medio de pago</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
        ${stats.recentOrders.length ? stats.recentOrders.map((row) => `<tr><td data-label="Pedido"><a class="nowrap" href="#/pedidos?q=${encodeURIComponent(row.id)}">${esc(row.id)}</a></td><td data-label="Persona">${row.user_id ? `<a href="#/personas/${encodeURIComponent(row.user_id)}">${esc(row.full_name)}</a>` : esc(row.full_name)}<br><span class="adm-muted adm-small">${esc(row.email)}</span></td><td data-label="Estado">${orderBadge(row)}</td><td data-label="Medio de pago">${esc(PROVIDERS[row.provider])}</td><td class="num" data-label="Total"><span class="nowrap">${money(row.total, row.currency)}</span></td><td data-label="Fecha">${when(row.created_at)}</td></tr>`).join('') : empty('Todavía no hay pedidos.', 6)}
        </tbody></table></div></section>`;

// Una cifra. Con `href`, toda la tarjeta lleva a su sección.
function stat(name, label, value, note, { href = '', warn = false, wide = false, extra = '' } = {}) {
    const tag = href ? 'a' : 'div';
    return `<${tag} class="adm-stat${warn ? ' is-warn' : ''}${wide ? ' is-wide' : ''}" ${href ? `href="${href}"` : ''}><span class="adm-stat-label">${icon(name)}${label}</span><strong>${value}</strong><small>${note}</small>${extra}</${tag}>`;
}

// «2.000» y no «2000»: en español los números de 4 cifras no se agrupan si no se pide.
const count = (value) => Number(value ?? 0).toLocaleString('es', { useGrouping: 'always' });

// Correos que envió el sitio en las últimas 24 horas frente al límite diario del servicio.
export function mailStat(mail) {
    if (!mail) return '';
    if (!mail.configured) return stat('correos', 'Correos enviados (24 h)', '—', 'El correo saliente no está configurado: «¿Olvidaste tu contraseña?» no envía nada.', { href: '#/correos' });
    const failed = mail.failed ? ` · ${count(mail.failed)} no se ${mail.failed === 1 ? 'pudo' : 'pudieron'} enviar` : '';
    if (!mail.limit) return stat('correos', 'Correos enviados (24 h)', count(mail.sent), `Desde ${esc(mail.from)}${failed}`, { href: '#/correos' });
    const low = mail.remaining < mail.limit * 0.1;
    return stat('correos', 'Correos enviados (24 h)', `${count(mail.sent)} de ${count(mail.limit)}`, `Quedan ${count(mail.remaining)} · desde ${esc(mail.from)}${failed}`, { warn: low, href: '#/correos' });
}

// `actions`: accesos rápidos que esta cuenta puede usar (ver core/actions.js). `work`: lo que hay por hacer, sin lo que esta cuenta
// no puede ver. `permissions` y `guideOpen`: para «Qué puedes hacer aquí».
export function dashboardPage({ name, stats, pending, actions = [], demo = false, work = {}, permissions = {}, guideOpen = false }) {
    const courses = stats.courses;
    const sales = Boolean(stats.revenue);
    const cards = [work.chats && chatsCard(work.chats), work.messages && messagesCard(work.messages), work.courses && coursesCard(work.courses), work.posts && postsCard(work.posts)].filter(Boolean).join('');
    const recent = stats.recent ? recentCard(stats.recent, work.titles, Boolean(permissions.audit)) : '';
    return `${head(`Hola, ${name.split(' ')[0]}`, sales ? 'Lo que hay por hacer y cómo va la escuela en los últimos 30 días.' : 'Lo que está en tus manos: chats y mensajes que esperan respuesta, cursos por completar y tus artículos.')}
        ${actions.length ? `<nav class="adm-quick" aria-label="Accesos rápidos">${actions.map((action) => `<a class="adm-btn ghost" href="${action.href}">${icon(action.icon ?? 'nuevo')}${esc(action.label)}</a>`).join('')}</nav>` : ''}
        ${pending.length ? `<section class="adm-card adm-pending"><h2>Pendientes <span class="adm-count-soft">${pending.length}</span></h2><ul>${pending.map(({ text, href, label }) => `<li>${icon('aviso')}<span>${esc(text)}</span>${href ? `<a class="adm-btn ghost sm" href="${href}">${esc(label)}</a>` : ''}</li>`).join('')}</ul></section>` : ''}
        ${noticesCard(stats.pendingNotices)}
        ${cards ? `<div class="adm-work">${cards}</div>` : ''}
        <div class="adm-grid${sales ? ' is-four' : ''}">
            ${sales ? `${stat('pedidos', 'Ingresos (30 días)', money(stats.revenue.recent), `Total histórico ${money(stats.revenue.total)} · ${plural(stats.revenue.orders, 'pedido', 'pedidos')}`, { href: '#/pedidos', wide: true, extra: stats.revenue.recent && stats.daily ? sparkline(lastDays(stats.daily).map((row) => row.total)) : '' })}
            ${stat('personas', 'Estudiantes', stats.students.total, `${plural(stats.students.recent ?? 0, 'nuevo', 'nuevos')} en 30 días`, { href: '#/personas?rol=student' })}
            ${stat('escuelas', 'Matrículas', stats.enrollments, 'Accesos a cursos activos')}` : ''}
            ${stat('cursos', 'Cursos publicados', courses.published ?? 0, `${courses.coming_soon ?? 0} próximamente · ${plural(courses.draft ?? 0, 'borrador', 'borradores')}`, { href: '#/cursos' })}
            ${stat('archivos', 'Clases con video', `${stats.lessons.withVideo ?? 0} de ${stats.lessons.total}`, `${plural(stats.completedLessons, 'clase completada', 'clases completadas')} por estudiantes`)}
            ${stat('mensajes', 'Mensajes nuevos', stats.newFeedback, 'Ver los nuevos', { href: '#/mensajes?estado=new' })}
            ${mailStat(stats.mail)}
        </div>
        ${sales ? salesBlock(stats, demo, recent) : `${recent}${guide(permissions, guideOpen)}`}`;
}
