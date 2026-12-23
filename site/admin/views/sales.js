// Vistas de ventas: pedidos (lista, detalle y reembolso) y cupones.
import { esc, money, when, badge, plural, codeBadge, couponDiscount, dateText, schoolDay, PROVIDERS } from '../core/format.js';
import { field, select, check, formFoot, head, empty, pager, csvLink, listSearch } from '../core/html.js';
import { schoolToday } from '../../js/course-sale.js';

// Rebajas del pedido, cada una con su motivo: lo del cupón y lo pagado con créditos.
const discounts = (order) => [
    couponDiscount(order) > 0 ? `−${money(couponDiscount(order), order.currency)} ${esc(order.coupon_code ?? '')}` : '',
    order.credits_value > 0 ? `−${money(order.credits_value, order.currency)} con ${plural(order.credits_used, 'crédito', 'créditos')}` : ''
].filter(Boolean);

export const ordersPage = ({ data, q, status, exportUrl }) => `${head('Pedidos', plural(data.total, 'pedido', 'pedidos'), `${csvLink(exportUrl, 'pedidos')}<button class="adm-btn" type="button" id="income-excel">Descargar ingresos (Excel)</button>`)}
    <form class="adm-toolbar" id="order-search" role="search">${field('q', 'Buscar por pedido, nombre o correo', q, { type: 'search' })}${select('estado', 'Estado', [['', 'Todos'], ['paid', 'Pagados'], ['pending', 'Pendientes'], ['refunded', 'Reembolsados'], ['failed', 'Fallidos'], ['cancelled', 'Cancelados']], status)}<button class="adm-btn ghost" type="submit">Buscar</button></form>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Cursos</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.orders.length ? data.orders.map((order) => `<tr data-order="${esc(order.id)}"><td data-label="Pedido">${esc(order.id)}</td><td data-label="Persona"><a href="#/personas/${esc(order.user_id)}">${esc(order.full_name)}</a><br><span class="adm-muted adm-small">${esc(order.email)}</span></td>
        <td data-label="Cursos">${esc(order.items)}</td><td data-label="Estado">${badge(order.status)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td>
        <td class="num" data-label="Total">${money(order.total, order.currency)}${discounts(order).map((text) => `<br><span class="adm-muted adm-small">${text}</span>`).join('')}</td><td data-label="Fecha">${when(order.created_at)}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>Detalle</button>${order.status === 'paid' ? '<button class="adm-btn danger sm" type="button" data-refund>Reembolsar</button>' : ''}</div></td></tr>`).join('') : empty('No hay pedidos que coincidan.', 8)}
    </tbody></table></div>${pager(data, `#/pedidos?q=${encodeURIComponent(q)}&estado=${encodeURIComponent(status)}`)}`;

// Garantía que dan las condiciones de compra (site/js/legal.js, «Garantía, devoluciones y retracto»).
const GUARANTEE = { days: 7, percent: 25 };

// Lo que hay que mirar antes de reembolsar: días desde el pago y avance en cada curso, al lado de lo que
// dice la garantía. Solo informa: la decisión es de quien reembolsa.
export function refundGuide(order, items = [], today = schoolToday()) {
    if (order.status !== 'paid' || !order.paid_at || !(order.total > 0)) return '';
    const paid = schoolDay(order.paid_at);
    const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(paid)) / 86400000));
    const since = days === 0 ? 'Se pagó hoy' : `Se pagó hace ${plural(days, 'día', 'días')}`;
    const progress = items.map((item) => {
        const known = Number.isInteger(item.lessons) && Number.isInteger(item.done);
        const share = known && item.lessons ? item.done / item.lessons * 100 : 0;
        return `<li><span>${esc(item.title)}</span><span>${known ? `${item.done} de ${plural(item.lessons, 'clase completada', 'clases completadas')}: <strong>${Math.floor(share)} %</strong> (${share < GUARANTEE.percent ? `menos del ${GUARANTEE.percent} %` : `${GUARANTEE.percent} % o más`})` : 'No se pudo medir el avance'}</span></li>`;
    });
    return `<section class="adm-note"><h3>Antes de reembolsar</h3>
        <p>${since} (${dateText(paid)}): ${days <= GUARANTEE.days ? `está dentro de los ${GUARANTEE.days} días de la garantía` : `ya pasaron los ${GUARANTEE.days} días de la garantía. Cuenta el día en que la persona lo pidió, no el de hoy`}.</p>
        ${progress.length ? `<ul class="adm-list">${progress.join('')}</ul>` : ''}
        <p class="adm-muted adm-small">La garantía devuelve el dinero si la persona lo pide dentro de los ${GUARANTEE.days} días naturales después de la compra y completó menos del ${GUARANTEE.percent} % del curso. Aparte se revisan los derechos que da la ley (en Costa Rica, ocho días hábiles para retractarse), los cobros dobles y las fallas. La decisión es tuya.</p></section>`;
}

export function orderDetail({ order: o, items }) {
    return `<div class="adm-dialog-body"><h2>Pedido ${esc(o.id)}</h2>
        <ul class="adm-list">${items.map((item) => `<li><span>${esc(item.title)}</span><strong>${money(item.price, o.currency)}</strong></li>`).join('')}
        <li><span>Subtotal</span><span>${money(o.subtotal, o.currency)}</span></li>${couponDiscount(o) > 0 ? `<li><span>Descuento ${esc(o.coupon_code ?? '')}</span><span>−${money(couponDiscount(o), o.currency)}</span></li>` : ''}${o.credits_value > 0 ? `<li><span>Pagado con ${plural(o.credits_used, 'crédito', 'créditos')}</span><span>−${money(o.credits_value, o.currency)}</span></li>` : ''}<li><strong>Total</strong><strong>${money(o.total, o.currency)}</strong></li></ul>
        <p class="adm-small">Estado ${badge(o.status)} · ${esc(PROVIDERS[o.provider])}<br>Comprador: ${esc(o.buyer_name ?? o.full_name)} · ${esc(o.buyer_email ?? o.email)} ${o.buyer_country ? `· ${esc(o.buyer_country)}` : ''}<br>
        Creado ${when(o.created_at)}${o.paid_at ? ` · pagado ${when(o.paid_at)}` : ''}${o.refunded_at ? ` · reembolsado ${when(o.refunded_at)}` : ''}<br>
        ${o.provider_order_id ? `Orden${o.provider === 'paypal' ? ' PayPal' : ''}: ${esc(o.provider_order_id)}<br>` : ''}${o.provider_capture_id ? `${o.provider === 'paypal' ? 'Cobro PayPal' : 'Cobro de prueba'}: ${esc(o.provider_capture_id)}<br>` : ''}
        ${o.terms_accepted_at ? `Aceptó las condiciones${o.terms_version ? ` (versión ${esc(o.terms_version)})` : ''} el ${when(o.terms_accepted_at)}` : ''}</p>${o.note ? `<p class="adm-pre">${esc(o.note)}</p>` : ''}
        ${refundGuide(o, items)}
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></div>`;
}

export const refundForm = (order, items = []) => `<form novalidate><h2>Reembolsar ${esc(order.id)}</h2><p>Total: <strong>${money(order.total, order.currency)}</strong> · ${esc(PROVIDERS[order.provider])}</p>
    ${order.provider === 'paypal' ? '<p class="adm-muted adm-small">Se devolverá el dinero por PayPal. Si ya lo devolviste desde PayPal, marca «Solo registrar».</p>' : '<p class="adm-muted adm-small">Este pedido no pasó por PayPal: solo se registra el reembolso.</p>'}
    ${refundGuide(order, items)}${order.credits_used > 0 ? `<p class="adm-muted adm-small">Al reembolsar vuelven a su cuenta los ${plural(order.credits_used, 'crédito', 'créditos')} que usó y se quitan los que ganó con este pedido.</p>` : ''}
    <div class="adm-form">${check('revoke', 'Quitar el acceso a los cursos del pedido', true)}${order.provider === 'paypal' ? check('recordOnly', 'Solo registrar (el dinero ya se devolvió por fuera)', false) : ''}${field('note', 'Nota interna', '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div>
    ${formFoot('Reembolsar')}</form>`;

export const couponsPage = ({ coupons }) => `${head('Cupones', 'Códigos de descuento que la persona escribe al pagar. El servidor revisa el código y recalcula el total.', '<button class="adm-btn" type="button" id="new-coupon">Nuevo cupón</button>')}
    ${listSearch('Buscar cupón', coupons.length)}<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Código</th><th>Descuento</th><th>Estado</th><th class="num">Usos</th><th>Vence</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${coupons.length ? coupons.map((coupon) => `<tr data-code="${esc(coupon.code)}"><td data-label="Código"><strong>${esc(coupon.code)}</strong><br><span class="adm-muted adm-small">${esc(coupon.label_es)}</span></td>
        <td data-label="Descuento">${coupon.kind === 'percent' ? `${coupon.value} %` : money(coupon.value)}</td><td data-label="Estado">${codeBadge(coupon, coupon.max_uses, 'Sin usos')}</td>
        <td class="num" data-label="Usos">${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</td><td data-label="Vence">${coupon.expires_at ? dateText(schoolDay(coupon.expires_at)) : 'Nunca'}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('No hay cupones.', 6)}
    </tbody></table></div>`;

export const couponForm = (coupon) => `<form novalidate><h2>${coupon ? `Editar ${esc(coupon.code)}` : 'Nuevo cupón'}</h2><div class="adm-form">
    ${coupon ? '' : field('code', 'Código', '', { required: true, attrs: 'maxlength="40" autofocus style="text-transform:uppercase"', help: 'Letras, números y guiones. Se guarda en mayúsculas.' })}
    ${select('kind', 'Tipo', [['percent', 'Porcentaje'], ['amount', 'Monto fijo (USD)']], coupon?.kind ?? 'percent')}
    ${field('value', 'Valor', coupon?.value ?? '', { type: 'number', required: true, attrs: 'min="0.01" step="0.01"', help: 'Porcentaje de 1 a 100, o monto en dólares.' })}
    ${field('label_es', 'Texto que ve la persona (español)', coupon?.label_es, { attrs: 'maxlength="120"' })}${field('label_en', 'Texto (inglés)', coupon?.label_en, { attrs: 'maxlength="120"' })}
    ${field('max_uses', 'Usos máximos', coupon?.max_uses ?? '', { type: 'number', attrs: 'min="1" step="1"', help: 'Vacío = sin límite.' })}
    ${field('expires_at', 'Vence', schoolDay(coupon?.expires_at), { type: 'date', help: 'Vale hasta el final de ese día en Costa Rica. Vacío = no vence.' })}
    <div class="wide">${check('active', 'Activo', coupon ? coupon.active : true)}</div></div>${formFoot()}</form>`;
