// Vistas de ventas: pedidos (lista, detalle y reembolso) y cupones.
import { esc, money, day, clock, when, orderBadge, plural, codeBadge, codeState, couponDiscount, dateText, schoolDay, PROVIDERS } from '../core/format.js';
import { field, select, check, formFoot, head, empty, noMatches, pager, csvLink, person, rowMenu, copyButton } from '../core/html.js';
import { exportLabel, filterBar, filterCheck, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { schoolToday } from '../../js/course-sale.js';

// Rebajas del pedido, cada una con su motivo: lo del cupón y lo pagado con créditos.
const discounts = (order) => [
    couponDiscount(order) > 0 ? `−${money(couponDiscount(order), order.currency)} ${esc(order.coupon_code ?? '')}` : '',
    order.credits_value > 0 ? `−${money(order.credits_value, order.currency)} con ${plural(order.credits_used, 'crédito', 'créditos')}` : ''
].filter(Boolean);

// Filtros de Pedidos, con el nombre que llevan en la dirección. `orderQuery` los pasa a los del servidor.
export const ORDER_FILTERS = ['q', 'estado', 'medio', 'curso', 'cupon', 'nota', 'fecha', 'desde', 'hasta', 'orden'];
export const orderQuery = (filters) => ({ q: filters.q, status: filters.estado, provider: filters.medio, course: filters.curso, coupon: filters.cupon, note: filters.nota, date: filters.fecha, from: filters.desde, to: filters.hasta, sort: filters.orden });
const ORDER_STATES = [['', 'Todos'], ['paid', 'Pagados'], ['pending', 'Pendientes'], ['review', 'En revisión de PayPal'], ['partial', 'Con reembolso parcial'], ['refunded', 'Reembolsados'], ['failed', 'Fallidos'], ['cancelled', 'Cancelados']];
const ORDER_DATES = [['', 'en que se hizo el pedido'], ['paid', 'en que se pagó'], ['refunded', 'en que se reembolsó']];
const nameIn = (options, value) => options.find(([key]) => key === value)?.[1] ?? '';
const courseName = (courses, id) => courses.find((course) => course.id === id)?.title_es ?? id;
export const courseOptions = (courses) => courses.map((course) => [course.id, course.title_es]).sort((a, b) => a[1].localeCompare(b[1], 'es'));

function orderFilters(filters, courses) {
    const more = `${filterSelect('medio', 'Medio de pago', [['', 'Todos'], ...Object.entries(PROVIDERS)], filters.medio)}
        <label class="adm-filter"><span>Cupón</span><input name="cupon" value="${esc(filters.cupon)}" maxlength="40" autocomplete="off" size="12"></label>
        ${filterSelect('fecha', 'Día', ORDER_DATES, filters.fecha)}${filterDate('desde', 'Desde', filters.desde)}${filterDate('hasta', 'Hasta', filters.hasta)}${filterCheck('nota', 'Con notas de PayPal o del equipo', filters.nota)}<button class="adm-btn ghost sm" type="submit">Aplicar</button>`;
    return filterBar({ id: 'order-search', label: 'Buscar pedidos', hint: 'Pedido, persona, cupón o cobro', q: filters.q,
        selects: filterSelect('estado', 'Estado', ORDER_STATES, filters.estado) + filterSelect('curso', 'Curso', [['', 'Todos'], ...courseOptions(courses)], filters.curso) + filterSelect('orden', 'Orden', [['', 'Más recientes'], ['oldest', 'Más antiguos'], ['total', 'Mayor total']], filters.orden),
        more: moreFilters(filters, ['medio', 'cupon', 'fecha', 'desde', 'hasta', 'nota'], more) });
}
const orderLabels = (courses) => ({
    q: searchLabel, estado: (value) => nameIn(ORDER_STATES, value), curso: (value) => courseName(courses, value), medio: (value) => PROVIDERS[value], cupon: (value) => `Cupón ${value.toUpperCase()}`,
    fecha: (value) => (value ? `Día ${nameIn(ORDER_DATES, value)}` : ''), desde: (value) => `Desde ${dateText(value)}`, hasta: (value) => `Hasta ${dateText(value)}`, nota: 'Con notas'
});
// Lo cobrado de todo lo que coincide, no solo de esta página.
const orderSums = (sums = []) => sums.filter((row) => row.paid > 0).map((row) => `${money(row.paid, row.currency)} cobrados`).join(' y ');

// Una fila: arriba quién y su pedido. La primera línea de la nota sale aquí porque avisa de disputas y revisiones de PayPal.
function orderRow(order) {
    const note = order.note?.split('\n')[0].trim();
    const extra = [...discounts(order), order.refunded > 0 ? `−${money(order.refunded, order.currency)} devueltos` : ''].filter(Boolean);
    const menu = rowMenu(order.id, `pedido ${order.id}`, `<button class="adm-btn ghost sm" type="button" data-detail>Ver el detalle</button><button class="adm-btn ghost sm" type="button" data-write>Escribir a la persona</button><a class="adm-btn ghost sm" href="#/personas/${esc(order.user_id)}">Ver su ficha</a>${order.status === 'paid' ? '<button class="adm-btn danger sm" type="button" data-refund>Reembolsar</button>' : ''}`);
    return `<tr data-order="${esc(order.id)}"><td class="is-main" data-label="Persona">${person({ name: order.full_name, email: order.email, href: `#/personas/${encodeURIComponent(order.user_id)}` })}</td>
        <td data-label="Pedido"><button class="adm-link nowrap" type="button" data-detail aria-label="Detalle del pedido ${esc(order.id)}">${esc(order.id)}</button><br><span class="adm-muted adm-small">${esc(PROVIDERS[order.provider])}</span></td><td data-label="Cursos"><span class="adm-clip" title="${esc(order.items)}">${esc(order.items)}</span>${note ? `<span class="adm-muted adm-small adm-clip" title="${esc(order.note)}">${esc(note)}</span>` : ''}</td>
        <td class="is-state" data-label="Estado">${orderBadge(order)}</td><td class="num" data-label="Total"><span class="nowrap">${money(order.total, order.currency)}</span>${extra.map((text) => `<br><span class="adm-muted adm-small adm-extra">${text}</span>`).join('')}</td>
        <td data-label="Fecha"><span class="nowrap">${day(order.created_at)}</span> <span class="adm-muted adm-small nowrap">${clock(order.created_at)}</span></td>
        <td class="is-actions" data-label="Acciones"><div class="adm-actions">${menu}</div></td></tr>`;
}

export const ordersPage = ({ data, q = '', status = '', filters: given = {}, courses = [], exportUrl }) => {
    const filters = { ...Object.fromEntries(ORDER_FILTERS.map((name) => [name, ''])), q, estado: status, ...given };
    return `${head('Pedidos', 'Compras de cursos: qué se pagó, qué falta y qué se devolvió.', `${csvLink(exportUrl, 'pedidos', exportLabel(filters, data.total))}<button class="adm-btn" type="button" id="income-excel">Descargar ingresos (Excel)</button>`)}
    ${orderFilters(filters, courses)}${filterSummary({ section: 'pedidos', filters, labels: orderLabels(courses), ...data, one: 'pedido', many: 'pedidos', note: orderSums(data.sums) ? `<span title="Sin lo devuelto ni los pedidos de prueba">${orderSums(data.sums)}</span>` : '' })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>Pedido</th><th>Cursos</th><th>Estado</th><th class="num">Total</th><th>Fecha</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.orders.length ? data.orders.map(orderRow).join('') : hasFilters(filters) ? noMatches(7, '#/pedidos') : empty('Todavía no hay pedidos. Aparecen aquí cuando alguien compra un curso.', 7, { name: 'pedidos' })}
    </tbody></table></div>${pager(data, listUrl('pedidos', filters))}`;
};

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
        <p class="adm-small">Estado ${orderBadge(o)} · ${esc(PROVIDERS[o.provider])}<br>Comprador: ${esc(o.buyer_name ?? o.full_name)} · ${esc(o.buyer_email ?? o.email)} ${o.buyer_country ? `· ${esc(o.buyer_country)}` : ''}<br>
        Creado ${when(o.created_at)}${o.paid_at ? ` · pagado ${when(o.paid_at)}` : ''}${o.refunded_at ? ` · reembolsado ${when(o.refunded_at)}` : ''}<br>
        ${o.provider_order_id ? `Orden${o.provider === 'paypal' ? ' PayPal' : ''}: ${esc(o.provider_order_id)}<br>` : ''}${o.provider_capture_id ? `${o.provider === 'paypal' ? 'Cobro PayPal' : 'Cobro de prueba'}: ${esc(o.provider_capture_id)}<br>` : ''}
        ${o.terms_accepted_at ? `Aceptó las condiciones${o.terms_version ? ` (versión ${esc(o.terms_version)})` : ''} el ${when(o.terms_accepted_at)}` : ''}</p>${o.note ? `<p class="adm-pre">${esc(o.note)}</p>` : ''}
        ${refundGuide(o, items)}
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button><a class="adm-btn ghost" href="#/personas/${esc(o.user_id)}">Ver su ficha</a></div></div>`;
}

export const refundForm = (order, items = []) => `<form novalidate><h2>Reembolsar ${esc(order.id)}</h2><p>Total: <strong>${money(order.total, order.currency)}</strong> · ${esc(PROVIDERS[order.provider])}</p>
    ${order.provider === 'paypal' ? '<p class="adm-muted adm-small">Se devolverá el dinero por PayPal. Si ya lo devolviste desde PayPal, marca «Solo registrar».</p>' : '<p class="adm-muted adm-small">Este pedido no pasó por PayPal: solo se registra el reembolso.</p>'}
    ${refundGuide(order, items)}${order.credits_used > 0 ? `<p class="adm-muted adm-small">Al reembolsar vuelven a su cuenta los ${plural(order.credits_used, 'crédito', 'créditos')} que usó y se quitan los que ganó con este pedido.</p>` : ''}
    ${order.refunded > 0 ? `<p class="adm-note">PayPal ya devolvió ${money(order.refunded, order.currency)} de este pedido.</p>` : ''}<div class="adm-form">${check('revoke', 'Quitar el acceso a los cursos del pedido', true)}${order.provider === 'paypal' ? check('recordOnly', 'Solo registrar (el dinero ya se devolvió por fuera)', false) : ''}${field('note', 'Nota interna', '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div>
    ${formFoot('Reembolsar')}</form>`;

// Estado de los códigos (codeState en core/format.js), también para los convenios.
export const codeChips = (section, list, state, limit, full) => [['', 'Todos'], ['active', 'Activos'], ['expiring', 'Por vencer'], ['expired', 'Vencidos'], ['full', full], ['inactive', 'Inactivos']]
    .map(([key, text]) => ({ href: listUrl(section, { estado: key }), text, count: list.filter((item) => !key || codeState(item, item[limit]) === key).length, on: state === key }))
    .filter((item) => item.count || item.on || item.text === 'Todos');

export const couponsPage = ({ coupons, state = '' }) => {
    const list = coupons.filter((coupon) => !state || codeState(coupon, coupon.max_uses) === state);
    return `${head('Cupones', 'Códigos de descuento que la persona escribe al pagar. El servidor revisa el código y recalcula el total.', '<button class="adm-btn" type="button" id="new-coupon">Nuevo cupón</button>')}
    ${coupons.length ? filterBar({ label: 'Buscar cupón', hint: 'Código o texto', chips: codeChips('cupones', coupons, state, 'max_uses', 'Sin usos'), hidden: { estado: state }, live: true }) + filterSummary({ section: 'cupones', filters: { estado: state }, total: list.length, one: 'cupón', many: 'cupones', live: true }) : ''}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Código</th><th>Descuento</th><th>Estado</th><th class="num">Usos</th><th class="num">Vendido con él</th><th>Vence</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${list.length ? list.map((coupon) => `<tr data-code="${esc(coupon.code)}"><td class="is-main" data-label="Código"><strong>${esc(coupon.code)}</strong>${copyButton(coupon.code, `el código ${coupon.code}`)}${coupon.label_es ? `<br><span class="adm-muted adm-small">${esc(coupon.label_es)}</span>` : ''}</td>
        <td data-label="Descuento">${coupon.kind === 'percent' ? `${coupon.value} %` : money(coupon.value)}</td><td class="is-state" data-label="Estado">${codeBadge(coupon, coupon.max_uses, 'Sin usos')}</td>
        <td class="num" data-label="Usos">${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</td><td class="num" data-label="Vendido con él">${coupon.orders ? `<a href="${esc(listUrl('pedidos', { cupon: coupon.code, estado: 'paid' }))}" title="${plural(coupon.orders, 'pedido pagado', 'pedidos pagados')}">${money(coupon.sold)}</a>` : '<span class="adm-muted">—</span>'}</td><td data-label="Vence">${coupon.expires_at ? dateText(schoolDay(coupon.expires_at)) : 'Nunca'}</td>
        <td class="is-actions" data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button>${rowMenu(`cupon-${coupon.code}`, `cupón ${coupon.code}`, `<a class="adm-btn ghost sm" href="${esc(listUrl('pedidos', { cupon: coupon.code }))}">Ver sus pedidos</a><button class="adm-btn ghost sm" type="button" data-copy-coupon>Duplicar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button>`)}</div></td></tr>`).join('') : state ? noMatches(7, '#/cupones') : empty('Todavía no hay cupones. Crea el primero para una campaña o un grupo.', 7, { name: 'cupones' })}
    </tbody></table></div>`;
};

// `copy`: datos de otro cupón para empezar uno nuevo parecido.
export const couponForm = (saved, copy = null) => couponFields(saved ?? copy, Boolean(saved));
const couponFields = (coupon, editing) => `<form novalidate><h2>${editing ? `Editar ${esc(coupon.code)}` : 'Nuevo cupón'}</h2><div class="adm-form">
    ${editing ? '' : field('code', 'Código', '', { required: true, attrs: 'maxlength="40" autofocus style="text-transform:uppercase"', help: 'Letras, números y guiones. Se guarda en mayúsculas.' })}
    ${select('kind', 'Tipo', [['percent', 'Porcentaje'], ['amount', 'Monto fijo (USD)']], coupon?.kind ?? 'percent')}
    ${field('value', 'Valor', coupon?.value ?? '', { type: 'number', required: true, attrs: 'min="0.01" step="0.01"', help: 'Porcentaje de 1 a 100, o monto en dólares.' })}
    ${field('label_es', 'Texto que ve la persona (español)', coupon?.label_es, { attrs: 'maxlength="120"' })}${field('label_en', 'Texto (inglés)', coupon?.label_en, { attrs: 'maxlength="120"' })}
    ${field('max_uses', 'Usos máximos', coupon?.max_uses ?? '', { type: 'number', attrs: 'min="1" step="1"', help: 'Vacío = sin límite.' })}
    ${field('expires_at', 'Vence', schoolDay(coupon?.expires_at), { type: 'date', help: 'Vale hasta el final de ese día en Costa Rica. Vacío = no vence.' })}
    <div class="wide">${check('active', 'Activo', coupon ? coupon.active : true)}</div></div>${formFoot()}</form>`;
