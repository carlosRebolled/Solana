// Vistas de ventas: pedidos (lista, detalle y reembolso) y cupones.
import { esc, money, day, when, badge, PROVIDERS } from '../core/format.js';
import { field, select, check, formFoot, head, empty, pager } from '../core/html.js';

export const ordersPage = ({ data, q, status, exportUrl }) => `${head('Pedidos', `${data.total} pedidos`, `<a class="adm-btn ghost" href="${exportUrl}" download>Exportar CSV</a><button class="adm-btn" type="button" id="income-excel">Descargar ingresos (Excel)</button>`)}
    <form class="adm-toolbar" id="order-search" role="search">${field('q', 'Buscar por pedido, nombre o correo', q, { type: 'search' })}${select('estado', 'Estado', [['', 'Todos'], ['paid', 'Pagados'], ['pending', 'Pendientes'], ['refunded', 'Reembolsados'], ['failed', 'Fallidos'], ['cancelled', 'Cancelados']], status)}<button class="adm-btn ghost" type="submit">Buscar</button></form>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Cursos</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.orders.length ? data.orders.map((order) => `<tr data-order="${esc(order.id)}"><td data-label="Pedido">${esc(order.id)}</td><td data-label="Persona"><a href="#/personas/${esc(order.user_id)}">${esc(order.full_name)}</a><br><span class="adm-muted adm-small">${esc(order.email)}</span></td>
        <td data-label="Cursos">${esc(order.items)}</td><td data-label="Estado">${badge(order.status)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td>
        <td class="num" data-label="Total">${money(order.total, order.currency)}${order.discount ? `<br><span class="adm-muted adm-small">−${money(order.discount, order.currency)} ${esc(order.coupon_code ?? '')}</span>` : ''}</td><td data-label="Fecha">${when(order.created_at)}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>Detalle</button>${order.status === 'paid' ? '<button class="adm-btn danger sm" type="button" data-refund>Reembolsar</button>' : ''}</div></td></tr>`).join('') : empty('No hay pedidos que coincidan.', 8)}
    </tbody></table></div>${pager(data, `#/pedidos?q=${encodeURIComponent(q)}&estado=${encodeURIComponent(status)}`)}`;

export function orderDetail({ order: o, items }) {
    return `<div class="adm-dialog-body"><h2>Pedido ${esc(o.id)}</h2>
        <ul class="adm-list">${items.map((item) => `<li><span>${esc(item.title)}</span><strong>${money(item.price, o.currency)}</strong></li>`).join('')}
        <li><span>Subtotal</span><span>${money(o.subtotal, o.currency)}</span></li>${o.discount ? `<li><span>Descuento ${esc(o.coupon_code ?? '')}</span><span>−${money(o.discount, o.currency)}</span></li>` : ''}<li><strong>Total</strong><strong>${money(o.total, o.currency)}</strong></li></ul>
        <p class="adm-small">Estado ${badge(o.status)} · ${esc(PROVIDERS[o.provider])}<br>Comprador: ${esc(o.buyer_name ?? o.full_name)} · ${esc(o.buyer_email ?? o.email)} ${o.buyer_country ? `· ${esc(o.buyer_country)}` : ''}<br>
        Creado ${when(o.created_at)}${o.paid_at ? ` · pagado ${when(o.paid_at)}` : ''}${o.refunded_at ? ` · reembolsado ${when(o.refunded_at)}` : ''}<br>
        ${o.provider_order_id ? `Orden PayPal: ${esc(o.provider_order_id)}<br>` : ''}${o.provider_capture_id ? `Cobro PayPal: ${esc(o.provider_capture_id)}` : ''}</p>${o.note ? `<p class="adm-pre">${esc(o.note)}</p>` : ''}
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></div>`;
}

export const refundForm = (order) => `<form novalidate><h2>Reembolsar ${esc(order.id)}</h2><p>Total: <strong>${money(order.total, order.currency)}</strong> · ${esc(PROVIDERS[order.provider])}</p>
    ${order.provider === 'paypal' ? '<p class="adm-muted adm-small">Se devolverá el dinero por PayPal. Si ya lo devolviste desde PayPal, marca «Solo registrar».</p>' : '<p class="adm-muted adm-small">Este pedido no pasó por PayPal: solo se registra el reembolso.</p>'}
    <div class="adm-form">${check('revoke', 'Quitar el acceso a los cursos del pedido', true)}${order.provider === 'paypal' ? check('recordOnly', 'Solo registrar (el dinero ya se devolvió por fuera)', false) : ''}${field('note', 'Nota interna', '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div>
    ${formFoot('Reembolsar')}</form>`;

export const couponsPage = ({ coupons }) => `${head('Cupones', 'Códigos de descuento que la persona escribe al pagar. El servidor revisa el código y recalcula el total.', '<button class="adm-btn" type="button" id="new-coupon">Nuevo cupón</button>')}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Código</th><th>Descuento</th><th>Estado</th><th class="num">Usos</th><th>Vence</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${coupons.length ? coupons.map((coupon) => `<tr data-code="${esc(coupon.code)}"><td data-label="Código"><strong>${esc(coupon.code)}</strong><br><span class="adm-muted adm-small">${esc(coupon.label_es)}</span></td>
        <td data-label="Descuento">${coupon.kind === 'percent' ? `${coupon.value} %` : money(coupon.value)}</td><td data-label="Estado">${coupon.active ? badge('active') : '<span class="adm-badge">Inactivo</span>'}</td>
        <td class="num" data-label="Usos">${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</td><td data-label="Vence">${coupon.expires_at ? day(coupon.expires_at) : 'Nunca'}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('No hay cupones.', 6)}
    </tbody></table></div>`;

export const couponForm = (coupon) => `<form novalidate><h2>${coupon ? `Editar ${esc(coupon.code)}` : 'Nuevo cupón'}</h2><div class="adm-form">
    ${coupon ? '' : field('code', 'Código', '', { required: true, attrs: 'maxlength="40" autofocus style="text-transform:uppercase"', help: 'Letras, números y guiones. Se guarda en mayúsculas.' })}
    ${select('kind', 'Tipo', [['percent', 'Porcentaje'], ['amount', 'Monto fijo (USD)']], coupon?.kind ?? 'percent')}
    ${field('value', 'Valor', coupon?.value ?? '', { type: 'number', required: true, attrs: 'min="0.01" step="0.01"', help: 'Porcentaje de 1 a 100, o monto en dólares.' })}
    ${field('label_es', 'Texto que ve la persona (español)', coupon?.label_es, { attrs: 'maxlength="120"' })}${field('label_en', 'Texto (inglés)', coupon?.label_en, { attrs: 'maxlength="120"' })}
    ${field('max_uses', 'Usos máximos', coupon?.max_uses ?? '', { type: 'number', attrs: 'min="1" step="1"', help: 'Vacío = sin límite.' })}
    ${field('expires_at', 'Vence', coupon?.expires_at ? coupon.expires_at.slice(0, 10) : '', { type: 'date', help: 'Vacío = no vence.' })}
    <div class="wide">${check('active', 'Activo', coupon ? coupon.active : true)}</div></div>${formFoot()}</form>`;
