// Vista del inicio: pendientes, avisos por enviar, cifras, ventas por día, cursos más vistos y últimos pedidos.
import { esc, money, when, badge, plural, dateText, PROVIDERS } from '../core/format.js';
import { head, empty } from '../core/html.js';
import { icon } from '../core/icons.js';

// Avisos de lo que falta antes de abrir el sitio: texto y, si se resuelve en el panel, a dónde ir.
export function warnings(stats, settings) {
    const list = [];
    const add = (text, href = '', label = '') => list.push({ text, href, label });
    if (settings) {
        if (!settings.paypal.enabled) add('PayPal está apagado hasta tener la cuenta oficial de la escuela, así que todavía no se puede pagar con dinero real. Los pasos que faltan están en Ajustes, en «Pagos».', '#/ajustes', 'Ver los pasos');
        else if (settings.paypal.env !== 'live') add('PayPal está en modo de pruebas (sandbox): los pagos no son reales.');
        if (settings.demoPayments) add('Los pagos de demostración están activos (DEMO_PAYMENTS = "true"): cualquiera puede desbloquear cursos sin pagar. Desactívalos antes de abrir el sitio.');
        if (!settings.settings.contactInfo?.email) add('Falta el correo de contacto del pie de página.', '#/ajustes', 'Agregarlo');
    }
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) add(`${plural(stats.lessons.total - stats.lessons.withVideo, 'clase todavía no tiene', 'clases todavía no tienen')} video.`, '#/cursos', 'Ver cursos');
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

// Gráfica de ventas por día. Al pasar el mouse por una columna sale su fecha y su monto; la tabla de abajo
// tiene lo mismo para el celular, el teclado y los lectores de pantalla.
export function salesChart(daily, now = Date.now()) {
    const days = lastDays(daily, now);
    const best = days.reduce((top, row) => (row.total > top.total ? row : top));
    if (!best.total) return '<p class="adm-muted">Todavía no hay ventas en este periodo.</p>';
    const sum = (key) => days.reduce((total, row) => total + row[key], 0);
    return `<p class="adm-muted adm-small">${money(Math.round(sum('total') * 100) / 100)} en ${plural(sum('orders'), 'pedido', 'pedidos')}. El día más alto fue el ${dateText(best.day)}, con ${money(best.total)}.</p>
            <div class="adm-chart" aria-hidden="true"><small>${money(best.total)}</small>
                <div class="adm-bars">${days.map((row) => `<span title="${dateText(row.day)}: ${money(row.total)}">${row.total ? `<i style="height:${Math.max(4, (row.total / best.total) * 100)}%"></i>` : ''}</span>`).join('')}</div>
                <div class="adm-chart-days"><small>${shortDay(days[0].day)}</small><small>${shortDay(days.at(-1).day)}</small></div></div>
            <details class="adm-chart-data"><summary>Ver las ventas por día en una tabla</summary>
                <table class="adm-table"><thead><tr><th>Día</th><th class="num">Pedidos</th><th class="num">Ventas</th></tr></thead><tbody>
                ${days.filter((row) => row.orders).map((row) => `<tr><td>${dateText(row.day)}</td><td class="num">${row.orders}</td><td class="num">${money(row.total)}</td></tr>`).join('')}
                </tbody></table><p class="adm-muted adm-small">Los días que no salen no tuvieron ventas. Cada día empieza a las 6 p. m. del día anterior en Costa Rica (hora UTC).</p></details>`;
}

// `demo`: versión de demostración, donde los pedidos de la gráfica son de ejemplo.
const salesBlock = (stats, demo) => `<div class="adm-two">
        <section class="adm-card" id="daily-sales"><h2>Ventas por día</h2>${demo ? '<p class="adm-muted adm-small">Son los pedidos de ejemplo de la demostración: no cuentan como ingresos.</p>' : ''}${salesChart(stats.daily)}
            ${!demo && stats.demoRevenue.orders ? `<p class="adm-muted adm-small">Además hay ${plural(stats.demoRevenue.orders, 'pedido de prueba que no cuenta', 'pedidos de prueba que no cuentan')} como ingresos (${money(stats.demoRevenue.total)}).</p>` : ''}</section>
        <section class="adm-card"><h2>Cursos con más estudiantes</h2>${stats.topCourses.length ? `<ul class="adm-list">${stats.topCourses.map((row) => `<li><a href="#/cursos/${esc(row.id)}">${esc(row.title)}</a><strong>${row.total}</strong></li>`).join('')}</ul>` : '<p class="adm-muted">Aún no hay matrículas.</p>'}</section>
    </div>
    <section class="adm-card"><div class="adm-head"><h2>Últimos pedidos</h2><a class="adm-btn ghost sm" href="#/pedidos">Ver todos</a></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
        ${stats.recentOrders.length ? stats.recentOrders.map((row) => `<tr><td data-label="Pedido">${esc(row.id)}</td><td data-label="Persona">${esc(row.full_name)}<br><span class="adm-muted adm-small">${esc(row.email)}</span></td><td data-label="Estado">${badge(row.status)}</td><td data-label="Medio">${esc(PROVIDERS[row.provider])}</td><td class="num" data-label="Total">${money(row.total, row.currency)}</td><td data-label="Fecha">${when(row.created_at)}</td></tr>`).join('') : empty('Todavía no hay pedidos.', 6)}
        </tbody></table></div></section>`;

// Una cifra. Con `href`, toda la tarjeta lleva a su sección.
function stat(name, label, value, note, { href = '', warn = false } = {}) {
    const tag = href ? 'a' : 'div';
    return `<${tag} class="adm-stat${warn ? ' is-warn' : ''}" ${href ? `href="${href}"` : ''}><span class="adm-stat-label">${icon(name)}${label}</span><strong>${value}</strong><small>${note}</small></${tag}>`;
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

// `actions`: accesos para crear que esta cuenta puede usar (ver core/actions.js).
export function dashboardPage({ name, stats, pending, actions = [], demo = false }) {
    const courses = stats.courses;
    return `${head(`Hola, ${name.split(' ')[0]}`, 'Resumen de la escuela en los últimos 30 días.')}
        ${actions.length ? `<nav class="adm-quick" aria-label="Accesos rápidos">${actions.map((action) => `<a class="adm-btn ghost" href="${action.href}">${icon('nuevo')}${esc(action.label)}</a>`).join('')}</nav>` : ''}
        ${pending.length ? `<section class="adm-card adm-pending"><h2>Pendientes <span class="adm-count-soft">${pending.length}</span></h2><ul>${pending.map(({ text, href, label }) => `<li>${icon('aviso')}<span>${esc(text)}</span>${href ? `<a class="adm-btn ghost sm" href="${href}">${esc(label)}</a>` : ''}</li>`).join('')}</ul></section>` : ''}
        ${noticesCard(stats.pendingNotices)}
        <div class="adm-grid">
            ${stats.revenue ? `${stat('pedidos', 'Ingresos (30 días)', money(stats.revenue.recent), `Total histórico ${money(stats.revenue.total)} · ${plural(stats.revenue.orders, 'pedido', 'pedidos')}`, { href: '#/pedidos' })}
            ${stat('personas', 'Estudiantes', stats.students.total, `${plural(stats.students.recent ?? 0, 'nuevo', 'nuevos')} en 30 días`, { href: '#/personas?rol=student' })}
            ${stat('escuelas', 'Matrículas', stats.enrollments, 'Accesos a cursos activos')}` : ''}
            ${stat('cursos', 'Cursos publicados', courses.published ?? 0, `${courses.coming_soon ?? 0} próximamente · ${plural(courses.draft ?? 0, 'borrador', 'borradores')}`, { href: '#/cursos' })}
            ${stat('archivos', 'Clases con video', `${stats.lessons.withVideo ?? 0}/${stats.lessons.total}`, `${plural(stats.completedLessons, 'clase completada', 'clases completadas')} por estudiantes`)}
            ${stat('mensajes', 'Mensajes nuevos', stats.newFeedback, 'Ver mensajes', { href: '#/mensajes' })}
            ${mailStat(stats.mail)}
        </div>
        ${stats.revenue ? salesBlock(stats, demo) : ''}`;
}
