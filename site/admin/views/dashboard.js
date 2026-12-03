// Vista del inicio: pendientes, cifras, ventas por día, cursos más vistos y últimos pedidos.
import { esc, money, when, badge, PROVIDERS } from '../core/format.js';
import { head, empty } from '../core/html.js';

// Avisos de lo que falta antes de abrir el sitio.
export function warnings(stats, settings) {
    const list = [];
    if (settings) {
        if (!settings.paypal.enabled) list.push('PayPal no está configurado: las personas todavía no pueden pagar con dinero real. Ver server/README.md.');
        else if (settings.paypal.env !== 'live') list.push('PayPal está en modo de pruebas (sandbox): los pagos no son reales.');
        if (settings.demoPayments) list.push('Los pagos de demostración están activos (DEMO_PAYMENTS = "true"): cualquiera puede desbloquear cursos sin pagar. Desactívalos antes de abrir el sitio.');
        if (!settings.settings.contactInfo?.email) list.push('Falta el correo de contacto del pie de página (Ajustes del sitio).');
    }
    if (stats.lessons.total > stats.lessons.withVideo && stats.courses.published) list.push(`${stats.lessons.total - stats.lessons.withVideo} clases todavía no tienen video.`);
    return list;
}

const salesBlock = (stats) => {
    const max = Math.max(1, ...stats.daily.map((row) => row.total));
    return `<div class="adm-two">
        <section class="adm-card"><h2>Ventas por día</h2>${stats.daily.length ? `<div class="adm-bars" role="img" aria-label="Ventas de los últimos 30 días">${stats.daily.map((row) => `<span style="height:${Math.max(4, (row.total / max) * 100)}%" title="${esc(row.day)}: ${money(row.total)}"></span>`).join('')}</div>` : '<p class="adm-muted">Todavía no hay ventas en este periodo.</p>'}
            ${stats.demoRevenue.orders ? `<p class="adm-muted adm-small">Además hay ${stats.demoRevenue.orders} pedidos de demostración (${money(stats.demoRevenue.total)}) que no cuentan como ingresos.</p>` : ''}</section>
        <section class="adm-card"><h2>Cursos con más estudiantes</h2>${stats.topCourses.length ? `<ul class="adm-list">${stats.topCourses.map((row) => `<li><a href="#/cursos/${esc(row.id)}">${esc(row.title)}</a><strong>${row.total}</strong></li>`).join('')}</ul>` : '<p class="adm-muted">Aún no hay matrículas.</p>'}</section>
    </div>
    <section class="adm-card"><div class="adm-head"><h2>Últimos pedidos</h2><a class="adm-btn ghost sm" href="#/pedidos">Ver todos</a></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
        ${stats.recentOrders.length ? stats.recentOrders.map((row) => `<tr><td data-label="Pedido">${esc(row.id)}</td><td data-label="Persona">${esc(row.full_name)}<br><span class="adm-muted adm-small">${esc(row.email)}</span></td><td data-label="Estado">${badge(row.status)}</td><td data-label="Medio">${esc(PROVIDERS[row.provider])}</td><td class="num" data-label="Total">${money(row.total, row.currency)}</td><td data-label="Fecha">${when(row.created_at)}</td></tr>`).join('') : empty('Todavía no hay pedidos.', 6)}
        </tbody></table></div></section>`;
};

// «2.000» y no «2000»: en español los números de 4 cifras no se agrupan si no se pide.
const count = (value) => Number(value ?? 0).toLocaleString('es', { useGrouping: 'always' });

// Correos que envió el sitio en las últimas 24 horas frente al límite diario del servicio.
export function mailStat(mail) {
    if (!mail) return '';
    if (!mail.configured) return `<div class="adm-stat"><span>Correos enviados (24 h)</span><strong>—</strong><small>El correo saliente no está configurado: «¿Olvidaste tu contraseña?» no envía nada.</small></div>`;
    const failed = mail.failed ? ` · ${count(mail.failed)} no se pudieron enviar` : '';
    if (!mail.limit) return `<div class="adm-stat"><span>Correos enviados (24 h)</span><strong>${count(mail.sent)}</strong><small>Desde ${esc(mail.from)}${failed}</small></div>`;
    const low = mail.remaining < mail.limit * 0.1;
    return `<div class="adm-stat${low ? ' is-warn' : ''}"><span>Correos enviados (24 h)</span><strong>${count(mail.sent)} de ${count(mail.limit)}</strong>
        <small>Quedan ${count(mail.remaining)} · desde ${esc(mail.from)}${failed}</small></div>`;
}

export function dashboardPage({ name, stats, pending }) {
    const courses = stats.courses;
    return `${head(`Hola, ${name.split(' ')[0]}`, 'Resumen de la escuela en los últimos 30 días.')}
        ${pending.length ? `<div class="adm-card" role="note"><h2>Pendientes</h2><ul>${pending.map((text) => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}
        <div class="adm-grid">
            ${stats.revenue ? `<div class="adm-stat"><span>Ingresos (30 días)</span><strong>${money(stats.revenue.recent)}</strong><small>Total histórico ${money(stats.revenue.total)} · ${stats.revenue.orders} pedidos</small></div>
            <div class="adm-stat"><span>Estudiantes</span><strong>${stats.students.total}</strong><small>${stats.students.recent ?? 0} nuevos en 30 días</small></div>
            <div class="adm-stat"><span>Matrículas</span><strong>${stats.enrollments}</strong><small>Accesos a cursos activos</small></div>` : ''}
            <div class="adm-stat"><span>Cursos publicados</span><strong>${courses.published ?? 0}</strong><small>${courses.coming_soon ?? 0} próximamente · ${courses.draft ?? 0} borradores</small></div>
            <div class="adm-stat"><span>Clases con video</span><strong>${stats.lessons.withVideo ?? 0}/${stats.lessons.total}</strong><small>${stats.completedLessons} clases completadas por estudiantes</small></div>
            <div class="adm-stat"><span>Mensajes nuevos</span><strong>${stats.newFeedback}</strong><small><a href="#/mensajes">Ver mensajes</a></small></div>
            ${mailStat(stats.mail)}
        </div>
        ${stats.revenue ? salesBlock(stats) : ''}`;
}
