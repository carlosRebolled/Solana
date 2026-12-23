// Vista del inicio: pendientes, avisos por enviar, cifras, ventas por día, cursos más vistos y últimos pedidos.
import { esc, money, when, badge, plural, dateText, PROVIDERS } from '../core/format.js';
import { head, empty } from '../core/html.js';

// Avisos de lo que falta antes de abrir el sitio.
export function warnings(stats, settings) {
    const list = [];
    if (settings) {
        if (!settings.paypal.enabled) list.push('PayPal está apagado hasta tener la cuenta oficial de la escuela, así que todavía no se puede pagar con dinero real. Los pasos que faltan están en Ajustes, en «Pagos».');
        else if (settings.paypal.env !== 'live') list.push('PayPal está en modo de pruebas (sandbox): los pagos no son reales.');
        if (settings.demoPayments) list.push('Los pagos de demostración están activos (DEMO_PAYMENTS = "true"): cualquiera puede desbloquear cursos sin pagar. Desactívalos antes de abrir el sitio.');
        if (!settings.settings.contactInfo?.email) list.push('Falta el correo de contacto del pie de página (Ajustes del sitio).');
    }
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) list.push(`${plural(stats.lessons.total - stats.lessons.withVideo, 'clase todavía no tiene', 'clases todavía no tienen')} video.`);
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

// «2.000» y no «2000»: en español los números de 4 cifras no se agrupan si no se pide.
const count = (value) => Number(value ?? 0).toLocaleString('es', { useGrouping: 'always' });

// Correos que envió el sitio en las últimas 24 horas frente al límite diario del servicio.
export function mailStat(mail) {
    if (!mail) return '';
    if (!mail.configured) return `<div class="adm-stat"><span>Correos enviados (24 h)</span><strong>—</strong><small>El correo saliente no está configurado: «¿Olvidaste tu contraseña?» no envía nada.</small></div>`;
    const failed = mail.failed ? ` · ${count(mail.failed)} no se ${mail.failed === 1 ? 'pudo' : 'pudieron'} enviar` : '';
    if (!mail.limit) return `<div class="adm-stat"><span>Correos enviados (24 h)</span><strong>${count(mail.sent)}</strong><small>Desde ${esc(mail.from)}${failed}</small></div>`;
    const low = mail.remaining < mail.limit * 0.1;
    return `<div class="adm-stat${low ? ' is-warn' : ''}"><span>Correos enviados (24 h)</span><strong>${count(mail.sent)} de ${count(mail.limit)}</strong>
        <small>Quedan ${count(mail.remaining)} · desde ${esc(mail.from)}${failed}</small></div>`;
}

export function dashboardPage({ name, stats, pending, demo = false }) {
    const courses = stats.courses;
    return `${head(`Hola, ${name.split(' ')[0]}`, 'Resumen de la escuela en los últimos 30 días.')}
        ${pending.length ? `<div class="adm-card" role="note"><h2>Pendientes</h2><ul>${pending.map((text) => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}
        ${noticesCard(stats.pendingNotices)}
        <div class="adm-grid">
            ${stats.revenue ? `<div class="adm-stat"><span>Ingresos (30 días)</span><strong>${money(stats.revenue.recent)}</strong><small>Total histórico ${money(stats.revenue.total)} · ${plural(stats.revenue.orders, 'pedido', 'pedidos')}</small></div>
            <div class="adm-stat"><span>Estudiantes</span><strong>${stats.students.total}</strong><small>${plural(stats.students.recent ?? 0, 'nuevo', 'nuevos')} en 30 días</small></div>
            <div class="adm-stat"><span>Matrículas</span><strong>${stats.enrollments}</strong><small>Accesos a cursos activos</small></div>` : ''}
            <div class="adm-stat"><span>Cursos publicados</span><strong>${courses.published ?? 0}</strong><small>${courses.coming_soon ?? 0} próximamente · ${plural(courses.draft ?? 0, 'borrador', 'borradores')}</small></div>
            <div class="adm-stat"><span>Clases con video</span><strong>${stats.lessons.withVideo ?? 0}/${stats.lessons.total}</strong><small>${plural(stats.completedLessons, 'clase completada', 'clases completadas')} por estudiantes</small></div>
            <div class="adm-stat"><span>Mensajes nuevos</span><strong>${stats.newFeedback}</strong><small><a href="#/mensajes">Ver mensajes</a></small></div>
            ${mailStat(stats.mail)}
        </div>
        ${stats.revenue ? salesBlock(stats, demo) : ''}`;
}
