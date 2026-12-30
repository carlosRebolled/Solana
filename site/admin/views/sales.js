// Vistas de ventas: pedidos (lista, detalle y reembolso) y cupones.
import { orderTabs } from './goals.js';
import { esc, money, day, clock, when, orderBadge, plural, codeBadge, codeState, couponDiscount, dateText, schoolDay, PROVIDERS } from '../core/format.js';
import { codeAttrs, field, select, check, formFoot, head, empty, noMatches, pager, downloadMenu, person, rowMenu, copyButton } from '../core/html.js';
import { exportNote, filterBar, filterCheck, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { schoolToday } from '../../js/course-sale.js';
import { tr, inLang, named, locale } from '../core/language.js';

const CREDITS = tr(['crédito', 'créditos'], ['credit', 'credits']);

// Rebajas del pedido, cada una con su motivo: lo del cupón y lo pagado con créditos.
const discounts = (order) => [
    couponDiscount(order) > 0 ? `−${money(couponDiscount(order), order.currency)} ${esc(order.coupon_code ?? '')}` : '',
    order.credits_value > 0 ? `−${money(order.credits_value, order.currency)} ${tr('con', 'with')} ${plural(order.credits_used, ...CREDITS)}` : ''
].filter(Boolean);

// Filtros de Pedidos, con el nombre que llevan en la dirección. `orderQuery` los pasa a los del servidor.
export const ORDER_FILTERS = ['q', 'estado', 'medio', 'curso', 'cupon', 'nota', 'fecha', 'desde', 'hasta', 'orden'];
export const orderQuery = (filters) => ({ q: filters.q, status: filters.estado, provider: filters.medio, course: filters.curso, coupon: filters.cupon, note: filters.nota, date: filters.fecha, from: filters.desde, to: filters.hasta, sort: filters.orden });
const ORDER_STATES = [['', tr('Compras', 'Purchases')], ['paid', tr('Pagados', 'Paid')], ['unfinished', tr('Sin terminar', 'Not finished')], ['review', tr('En revisión de PayPal', 'Under review by PayPal')], ['partial', tr('Con reembolso parcial', 'Partially refunded')], ['refunded', tr('Reembolsados', 'Refunded')], ['failed', tr('Fallidos', 'Failed')], ['cancelled', tr('Cancelados', 'Canceled')]];
const ORDER_DATES = [['', tr('en que se hizo el pedido', 'the order was placed')], ['paid', tr('en que se pagó', 'it was paid')], ['refunded', tr('en que se reembolsó', 'it was refunded')]];
const nameIn = (options, value) => options.find(([key]) => key === value)?.[1] ?? '';
const courseName = (courses, id) => inLang(courses.find((course) => course.id === id)) || id;
export const courseOptions = (courses) => courses.map((course) => [course.id, inLang(course)]).sort((a, b) => a[1].localeCompare(b[1], locale()));

function orderFilters(filters, courses) {
    const more = `${filterSelect('medio', tr('Medio de pago', 'Payment method'), [['', tr('Todos', 'All')], ...Object.entries(PROVIDERS)], filters.medio)}
        <label class="adm-filter"><span>${tr('Cupón', 'Coupon')}</span><input name="cupon" value="${esc(filters.cupon)}" maxlength="40" autocomplete="off" size="12"></label>
        ${filterSelect('fecha', tr('Día', 'Day'), ORDER_DATES, filters.fecha)}${filterDate('desde', tr('Desde', 'From'), filters.desde)}${filterDate('hasta', tr('Hasta', 'To'), filters.hasta)}${filterCheck('nota', tr('Con notas de PayPal o del equipo', 'With notes from PayPal or the team'), filters.nota)}<button class="adm-btn ghost sm" type="submit">${tr('Aplicar', 'Apply')}</button>`;
    return filterBar({ id: 'order-search', label: tr('Buscar pedidos', 'Search orders'), hint: tr('Pedido, persona, cupón o cobro', 'Order, person, coupon or charge'), q: filters.q,
        selects: filterSelect('estado', tr('Estado', 'Status'), ORDER_STATES, filters.estado) + filterSelect('curso', tr('Curso', 'Course'), [['', tr('Todos', 'All')], ...courseOptions(courses)], filters.curso) + filterSelect('orden', tr('Orden', 'Sort by'), [['', tr('Más recientes', 'Newest first')], ['oldest', tr('Más antiguos', 'Oldest first')], ['total', tr('Mayor total', 'Highest total')]], filters.orden),
        more: moreFilters(filters, ['medio', 'cupon', 'fecha', 'desde', 'hasta', 'nota'], more) });
}
const orderLabels = (courses) => ({
    q: searchLabel, estado: (value) => nameIn(ORDER_STATES, value), curso: (value) => courseName(courses, value), medio: (value) => PROVIDERS[value], cupon: (value) => tr(`Cupón ${value.toUpperCase()}`, `Coupon ${value.toUpperCase()}`),
    fecha: (value) => (value ? `${tr('Día', 'Day')} ${nameIn(ORDER_DATES, value)}` : ''), desde: (value) => tr(`Desde ${dateText(value)}`, `From ${dateText(value)}`), hasta: (value) => tr(`Hasta ${dateText(value)}`, `To ${dateText(value)}`), nota: tr('Con notas', 'With notes')
});
// Lo cobrado de todo lo que coincide, no solo de esta página.
const orderSums = (sums = []) => sums.filter((row) => row.paid > 0).map((row) => `${money(row.paid, row.currency)} ${tr('cobrados', 'collected')}`).join(tr(' y ', ' and '));

// Lo que se lee primero de un pedido: quién, cómo está, cuánto y cuándo. Son las mismas celdas aquí y en «Últimos pedidos» del Resumen.
export const orderCells = (order) => ({
    person: `<td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: order.full_name, email: order.email, href: order.user_id ? `#/people/${encodeURIComponent(order.user_id)}` : '' })}</td>`,
    state: `<td class="is-state" data-label="${tr('Estado', 'Status')}">${orderBadge(order)}</td>`,
    total: `<span class="nowrap">${money(order.total, order.currency)}</span>`,
    date: `<td data-label="${tr('Fecha', 'Date')}"><span class="nowrap">${day(order.created_at)}</span> <span class="adm-muted adm-small nowrap">${clock(order.created_at)}</span></td>`
});

// Una fila: arriba quién y su pedido. La primera línea de la nota sale aquí porque avisa de disputas y revisiones de PayPal.
function orderRow(order) {
    const fullNote = named(order, 'note');
    const note = fullNote?.split('\n')[0].trim();
    const extra = [...discounts(order), order.refunded > 0 ? `−${money(order.refunded, order.currency)} ${tr('devueltos', 'refunded')}` : ''].filter(Boolean);
    const menu = rowMenu(order.id, tr(`pedido ${order.id}`, `order ${order.id}`), `<button class="adm-btn ghost sm" type="button" data-detail>${tr('Ver el detalle', 'View details')}</button><button class="adm-btn ghost sm" type="button" data-write>${tr('Escribir a la persona', 'Write to this person')}</button><a class="adm-btn ghost sm" href="#/people/${esc(order.user_id)}">${tr('Ver su ficha', 'View profile')}</a>${order.status === 'paid' ? `<button class="adm-btn danger sm" type="button" data-refund>${tr('Reembolsar', 'Refund')}</button>` : ''}`);
    const items = named(order, 'items');
    const cells = orderCells(order);
    return `<tr data-order="${esc(order.id)}">${cells.person}
        <td data-label="${tr('Pedido', 'Order')}"><button class="adm-link nowrap" type="button" data-detail aria-label="${tr('Detalle del pedido', 'Details of order')} ${esc(order.id)}">${esc(order.id)}</button><br><span class="adm-muted adm-small">${esc(PROVIDERS[order.provider])}</span></td><td data-label="${tr('Cursos', 'Courses')}"><span class="adm-clip" title="${esc(items)}">${esc(items)}</span>${note ? `<span class="adm-muted adm-small adm-clip" title="${esc(fullNote)}">${esc(note)}</span>` : ''}</td>
        ${cells.state}<td class="num" data-label="Total">${cells.total}${extra.map((text) => `<br><span class="adm-muted adm-small adm-extra">${text}</span>`).join('')}</td>
        ${cells.date}
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${menu}</div></td></tr>`;
}

export const ordersPage = ({ data, q = '', status = '', filters: given = {}, courses = [], exportUrl }) => {
    const filters = { ...Object.fromEntries(ORDER_FILTERS.map((name) => [name, ''])), q, estado: status, ...given };
    return `${head(tr('Pedidos', 'Orders'), tr('Compras de cursos. Los pagos a medias están en «Sin terminar».', 'Course purchases. Unfinished payments are under “Not finished”.'), `${downloadMenu([{ kind: 'orders', name: tr('Pedidos', 'Orders'), file: tr('pedidos', 'orders'), url: exportUrl, query: orderQuery(filters) }], exportNote(filters, data.total))}<button class="adm-btn" type="button" id="income-excel">${tr('Descargar ingresos (Excel)', 'Download income (Excel)')}</button>`)}
    ${orderTabs('')}
    ${orderFilters(filters, courses)}${filterSummary({ section: 'pedidos', filters, labels: orderLabels(courses), ...data, one: tr('pedido', 'order'), many: tr('pedidos', 'orders'), note: orderSums(data.sums) ? `<span title="${tr('Sin lo devuelto ni los pedidos de prueba', 'Doesn’t include refunds or test orders')}">${orderSums(data.sums)}</span>` : '' })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Pedido', 'Order')}</th><th>${tr('Cursos', 'Courses')}</th><th>${tr('Estado', 'Status')}</th><th class="num">Total</th><th>${tr('Fecha', 'Date')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${data.orders.length ? data.orders.map(orderRow).join('') : hasFilters(filters) ? noMatches(7, '#/orders') : empty(tr('Todavía no hay pedidos. Aparecen aquí cuando alguien compra un curso.', 'There are no orders yet. They show up here when someone buys a course.'), 7, { name: 'pedidos' })}
    </tbody></table></div>${pager(data, listUrl('pedidos', filters))}`;
};

// Garantía que dan las condiciones de compra (site/js/legal.js, «Garantía, devoluciones y retracto»).
const GUARANTEE = { days: 7, percent: 25 };

// Lo que hay que mirar antes de reembolsar: días desde el pago y avance en cada curso, al lado de lo que
// dice la garantía. El servidor no reembolsa si ya hay certificado o más de la mitad de un curso (OrderService).
export function refundGuide(order, items = [], today = schoolToday()) {
    if (order.status !== 'paid' || !order.paid_at || !(order.total > 0)) return '';
    const paid = schoolDay(order.paid_at);
    const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(paid)) / 86400000));
    const since = days === 0 ? tr('Se pagó hoy', 'Paid today') : tr(`Se pagó hace ${plural(days, 'día', 'días')}`, `Paid ${plural(days, 'day', 'days')} ago`);
    const progress = items.map((item) => {
        const known = Number.isInteger(item.lessons) && Number.isInteger(item.done);
        const share = known && item.lessons ? item.done / item.lessons * 100 : 0;
        return `<li><span>${esc(named(item))}</span><span>${known ? `${tr(`${item.done} de ${plural(item.lessons, 'clase completada', 'clases completadas')}`, `${item.done} of ${plural(item.lessons, 'lesson completed', 'lessons completed')}`)}: <strong>${Math.floor(share)}${tr(' %', '%')}</strong> (${share < GUARANTEE.percent ? tr(`menos del ${GUARANTEE.percent} %`, `less than ${GUARANTEE.percent}%`) : tr(`${GUARANTEE.percent} % o más`, `${GUARANTEE.percent}% or more`)})` : tr('No se pudo medir el avance', 'Progress could not be measured')}</span></li>`;
    });
    return `<section class="adm-note"><h3>${tr('Antes de reembolsar', 'Before you refund')}</h3>
        <p>${since} (${dateText(paid)}): ${days <= GUARANTEE.days ? tr(`está dentro de los ${GUARANTEE.days} días de la garantía`, `still within the ${GUARANTEE.days}-day guarantee`) : tr(`ya pasaron los ${GUARANTEE.days} días de la garantía. Cuenta el día en que la persona lo pidió, no el de hoy`, `the ${GUARANTEE.days}-day guarantee period is over. What counts is the day the person asked for the refund, not today`)}.</p>
        ${progress.length ? `<ul class="adm-list">${progress.join('')}</ul>` : ''}
        <p class="adm-muted adm-small">${tr(`La garantía devuelve el dinero si la persona lo pide dentro de los ${GUARANTEE.days} días naturales después de la compra y completó menos del ${GUARANTEE.percent} % del curso. Con el certificado o con más de la mitad de un curso completado, el panel no reembolsa. Aparte se revisan los derechos que da la ley (en Costa Rica, ocho días hábiles para retractarse), los cobros dobles y las fallas: ese dinero se devuelve por fuera y se marca «Solo registrar».`, `The guarantee refunds the money if the person asks within ${GUARANTEE.days} calendar days of the purchase and has completed less than ${GUARANTEE.percent}% of the course. Once a person has the certificate, or has completed more than half of a course, the panel won’t refund the order. Rights given by law (in Costa Rica, eight business days to withdraw from the purchase), double charges and technical failures are reviewed separately: return that money outside the panel and check “Record only”.`)}</p></section>`;
}

export function orderDetail({ order: o, items }) {
    return `<div class="adm-dialog-body"><h2>${tr('Pedido', 'Order')} ${esc(o.id)}</h2>
        <ul class="adm-list">${items.map((item) => `<li><span>${esc(named(item))}</span><strong>${money(item.price, o.currency)}</strong></li>`).join('')}
        <li><span>Subtotal</span><span>${money(o.subtotal, o.currency)}</span></li>${couponDiscount(o) > 0 ? `<li><span>${tr('Descuento', 'Discount')} ${esc(o.coupon_code ?? '')}</span><span>−${money(couponDiscount(o), o.currency)}</span></li>` : ''}${o.credits_value > 0 ? `<li><span>${tr('Pagado con', 'Paid with')} ${plural(o.credits_used, ...CREDITS)}</span><span>−${money(o.credits_value, o.currency)}</span></li>` : ''}<li><strong>Total</strong><strong>${money(o.total, o.currency)}</strong></li></ul>
        <p class="adm-small">${tr('Estado', 'Status')} ${orderBadge(o)} · ${esc(PROVIDERS[o.provider])}<br>${tr('Comprador', 'Buyer')}: ${esc(o.buyer_name ?? o.full_name)} · ${esc(o.buyer_email ?? o.email)} ${o.buyer_country ? `· ${esc(o.buyer_country)}` : ''}<br>
        ${tr('Creado', 'Placed')} ${when(o.created_at)}${o.paid_at ? ` · ${tr('pagado', 'paid')} ${when(o.paid_at)}` : ''}${o.refunded_at ? ` · ${tr('reembolsado', 'refunded')} ${when(o.refunded_at)}` : ''}<br>
        ${o.provider_order_id ? `${o.provider === 'paypal' ? tr('Orden PayPal', 'PayPal order') : tr('Orden', 'Order reference')}: ${esc(o.provider_order_id)}<br>` : ''}${o.provider_capture_id ? `${o.provider === 'paypal' ? tr('Cobro PayPal', 'PayPal charge') : tr('Cobro de prueba', 'Test charge')}: ${esc(o.provider_capture_id)}<br>` : ''}
        ${o.terms_accepted_at ? `${tr('Aceptó las condiciones', 'Accepted the terms')}${o.terms_version ? ` (${tr('versión', 'version')} ${esc(o.terms_version)})` : ''} ${tr('el', 'on')} ${when(o.terms_accepted_at)}` : ''}</p>${o.note ? `<p class="adm-pre">${esc(named(o, 'note'))}</p>` : ''}
        ${refundGuide(o, items)}
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button><a class="adm-btn ghost" href="#/people/${esc(o.user_id)}">${tr('Ver su ficha', 'View profile')}</a></div></div>`;
}

export const refundForm = (order, items = []) => `<form novalidate><h2>${tr('Reembolsar', 'Refund')} ${esc(order.id)}</h2><p>Total: <strong>${money(order.total, order.currency)}</strong> · ${esc(PROVIDERS[order.provider])}</p>
    <p class="adm-muted adm-small">${order.provider === 'paypal' ? tr('Se devolverá el dinero por PayPal. Si ya lo devolviste desde PayPal, marca «Solo registrar».', 'The money will be returned through PayPal. If you already returned it from PayPal, check “Record only”.') : tr('Este pedido no pasó por PayPal: solo se registra el reembolso.', 'This order didn’t go through PayPal: the refund is only recorded.')}</p>
    ${refundGuide(order, items)}${order.credits_used > 0 ? `<p class="adm-muted adm-small">${tr(`Al reembolsar vuelven a su cuenta los ${plural(order.credits_used, 'crédito', 'créditos')} que usó y se quitan los que ganó con este pedido.`, `When you refund the order, the ${plural(order.credits_used, 'credit this person used goes', 'credits this person used go')} back to their account, and any credits earned with this order are removed.`)}</p>` : ''}
    ${order.refunded > 0 ? `<p class="adm-note">${tr(`PayPal ya devolvió ${money(order.refunded, order.currency)} de este pedido.`, `PayPal has already returned ${money(order.refunded, order.currency)} of this order.`)}</p>` : ''}<div class="adm-form">${check('revoke', tr('Quitar el acceso a los cursos del pedido', 'Remove access to the courses in this order'), true)}${order.provider === 'paypal' || order.total > 0 ? check('recordOnly', tr('Solo registrar (el dinero ya se devolvió por fuera)', 'Record only (the money was already returned outside the panel)'), false) : ''}${field('note', tr('Nota interna', 'Internal note'), '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div>
    ${formFoot(tr('Reembolsar', 'Refund'))}</form>`;

// Quitar un curso a una persona: hay que elegir qué pasa con el dinero, y nada viene elegido. `detail` es el pedido con el que lo pagó
// (el de Orders.find), con dinero por devolver; sin eso no hay nada que elegir y basta la pregunta. Un reembolso siempre es del pedido completo.
export const toReturn = (order) => Math.round((order.total - (order.refunded ?? 0)) * 100) / 100;
export const REFUND_CHOICES = ['refund', 'record'];
export function removeAccessForm({ course, person: owner, detail }) {
    const { order, items } = detail;
    const amount = money(toReturn(order), order.currency);
    const others = items.filter((item) => item.course_id !== course.id).map((item) => esc(named(item)));
    const tooFar = items.some((item) => item.lessons && item.done * 2 > item.lessons);
    const option = (value, title, help, off = false) => `<label class="team-reason${off ? ' is-off' : ''}"><input type="radio" name="choice" value="${value}"${off ? ' disabled' : ''}><span><strong>${title}</strong><small>${help}</small></span></label>`;
    const also = others.length ? ` ${tr(`El reembolso es del pedido completo: también pierde ${others.join(', ')}.`, `A refund covers the whole order: they also lose ${others.join(', ')}.`)}` : '';
    const refund = !['paypal', 'demo'].includes(order.provider) ? '' : option('refund', tr(`Quitar y devolver ${amount}`, `Remove and refund ${amount}`),
        tooFar ? tr('No disponible: ya completó más de la mitad de un curso de este pedido.', 'Not available: they already completed more than half of a course in this order.')
            : (order.provider === 'paypal' ? tr('El dinero vuelve por PayPal a quien pagó.', 'PayPal returns the money to the buyer.') : tr('Es un pedido de prueba: solo se registra, no se mueve dinero.', 'This is a test order: it’s only recorded and no money moves.')) + also, tooFar);
    const record = option('record', tr('Quitar: el dinero ya se devolvió por fuera', 'Remove: the money was already returned elsewhere'),
        tr('El pedido queda como reembolsado. El panel no envía dinero.', 'The order is marked as refunded. The panel sends no money.') + also);
    const only = option('only', tr('Quitar sin devolver dinero', 'Remove without a refund'),
        tr('El pedido sigue como pagado. Puedes reembolsarlo después en «Pedidos».', 'The order stays paid. You can refund it later in “Orders”.'));
    return `<form novalidate class="remove-access"><h2>${tr(`Quitar «${esc(named(course))}»`, `Remove “${esc(named(course))}”`)}</h2>
        <p>${tr(`<strong>${esc(owner.name)}</strong> dejará de ver las clases de este curso y recibirá un aviso en su campus.`, `<strong>${esc(owner.name)}</strong> will no longer see this course’s lessons and will get a notice in their campus.`)} ${tr('Pedido', 'Order')} ${esc(order.id)} · ${esc(PROVIDERS[order.provider])}.</p>
        <fieldset class="team-reasons"><legend>${tr('¿Qué hacemos con el dinero?', 'What happens to the money?')}</legend>${refund}${record}${only}</fieldset>
        <div data-refund-only hidden>${refundGuide(order, items)}${order.credits_used > 0 ? `<p class="adm-muted adm-small">${tr(`También vuelven a su cuenta los ${plural(order.credits_used, ...CREDITS)} que usó.`, `The ${plural(order.credits_used, ...CREDITS)} they used also go back to their account.`)}</p>` : ''}<div class="adm-form">${field('note', tr('Nota interna (opcional)', 'Internal note (optional)'), '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div></div>
        ${formFoot(tr('Continuar', 'Continue'))}</form>`;
}

// La última pregunta, con lo que va a pasar escrito tal cual.
export function removeAccessQuestion(choice, { course, person: owner, detail }) {
    const name = tr(`«${named(course)}»`, `“${named(course)}”`);
    const amount = detail ? money(toReturn(detail.order), detail.order.currency) : '';
    const all = (detail?.items.length ?? 0) > 1;
    const lost = all ? tr(`los ${detail.items.length} cursos del pedido`, `the ${detail.items.length} courses in the order`) : name;
    return {
        refund: { title: tr(`¿Devolver ${amount}?`, `Refund ${amount}?`), label: tr('Quitar y devolver', 'Remove and refund'), text: tr(`${owner.name} pierde ${lost} y se devuelven ${amount}. Un reembolso no se puede deshacer.`, `${owner.name} loses ${lost} and ${amount} is refunded. A refund can’t be undone.`) },
        record: { title: tr('¿Marcar como reembolsado?', 'Mark as refunded?'), label: tr('Quitar y registrar', 'Remove and record'), text: tr(`${owner.name} pierde ${lost} y el pedido queda como reembolsado. El panel no envía dinero, y esto no se puede deshacer.`, `${owner.name} loses ${lost} and the order is marked as refunded. The panel sends no money, and this can’t be undone.`) },
        only: { title: tr('¿Quitar el acceso?', 'Remove access?'), label: tr('Quitar el curso', 'Remove course'), text: detail ? tr(`${owner.name} pierde ${name} y no se devuelve dinero.`, `${owner.name} loses ${name} and no money is refunded.`) : tr(`${owner.name} pierde ${name}. Puedes volver a dárselo después.`, `${owner.name} loses ${name}. You can give it back later.`) }
    }[choice];
}

// Estado de los códigos (codeState en core/format.js), también para los convenios.
export const codeChips = (section, list, state, limit, full) => [['', tr('Todos', 'All')], ['active', tr('Activos', 'Active')], ['expiring', tr('Por vencer', 'Expiring soon')], ['expired', tr('Vencidos', 'Expired')], ['full', full], ['inactive', tr('Inactivos', 'Inactive')]]
    .map(([key, text]) => ({ key, href: listUrl(section, { estado: key }), text, count: list.filter((item) => !key || codeState(item, item[limit]) === key).length, on: state === key }))
    .filter((item) => item.count || item.on || !item.key);

export const couponsPage = ({ coupons, state = '' }) => {
    const list = coupons.filter((coupon) => !state || codeState(coupon, coupon.max_uses) === state);
    return `${head(tr('Cupones', 'Coupons'), tr('Códigos de descuento que la persona escribe al pagar. El servidor revisa el código y recalcula el total.', 'Discount codes that people type at checkout. The server checks the code and recalculates the total.'), `<button class="adm-btn" type="button" id="new-coupon">${tr('Nuevo cupón', 'New coupon')}</button>`)}
    ${coupons.length ? filterBar({ label: tr('Buscar cupón', 'Search coupons'), hint: tr('Código o texto', 'Code or text'), chips: codeChips('cupones', coupons, state, 'max_uses', tr('Sin usos', 'No uses left')), hidden: { estado: state }, live: true }) + filterSummary({ section: 'cupones', filters: { estado: state }, total: list.length, one: tr('cupón', 'coupon'), many: tr('cupones', 'coupons'), live: true }) : ''}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Código', 'Code')}</th><th>${tr('Descuento', 'Discount')}</th><th>${tr('Estado', 'Status')}</th><th class="num">${tr('Usos', 'Uses')}</th><th class="num">${tr('Vendido con él', 'Sold with it')}</th><th>${tr('Vence', 'Expires')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${list.length ? list.map((coupon) => `<tr data-code="${esc(coupon.code)}"><td class="is-main" data-label="${tr('Código', 'Code')}"><strong>${esc(coupon.code)}</strong>${copyButton(coupon.code, tr(`el código ${coupon.code}`, `the code ${coupon.code}`))}${inLang(coupon, 'label') ? `<br><span class="adm-muted adm-small">${esc(inLang(coupon, 'label'))}</span>` : ''}</td>
        <td data-label="${tr('Descuento', 'Discount')}">${coupon.kind === 'percent' ? `${coupon.value}${tr(' %', '%')}` : money(coupon.value)}</td><td class="is-state" data-label="${tr('Estado', 'Status')}">${codeBadge(coupon, coupon.max_uses, tr('Sin usos', 'No uses left'))}</td>
        <td class="num" data-label="${tr('Usos', 'Uses')}">${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</td><td class="num" data-label="${tr('Vendido con él', 'Sold with it')}">${coupon.orders ? `<a href="${esc(listUrl('pedidos', { cupon: coupon.code, estado: 'paid' }))}" title="${plural(coupon.orders, ...tr(['pedido pagado', 'pedidos pagados'], ['paid order', 'paid orders']))}">${money(coupon.sold)}</a>` : '<span class="adm-muted">—</span>'}</td><td data-label="${tr('Vence', 'Expires')}">${coupon.expires_at ? dateText(schoolDay(coupon.expires_at)) : tr('Nunca', 'Never')}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>${tr('Editar', 'Edit')}</button>${rowMenu(`cupon-${coupon.code}`, tr(`cupón ${coupon.code}`, `coupon ${coupon.code}`), `<a class="adm-btn ghost sm" href="${esc(listUrl('pedidos', { cupon: coupon.code }))}">${tr('Ver sus pedidos', 'View its orders')}</a><button class="adm-btn ghost sm" type="button" data-copy-coupon>${tr('Duplicar', 'Duplicate')}</button><button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`).join('') : state ? noMatches(7, '#/coupons') : empty(tr('Todavía no hay cupones. Crea el primero para una campaña o un grupo.', 'There are no coupons yet. Create the first one for a campaign or a group.'), 7, { name: 'cupones' })}
    </tbody></table></div>`;
};

// `copy`: datos de otro cupón para empezar uno nuevo parecido.
export const couponForm = (saved, copy = null) => couponFields(saved ?? copy, Boolean(saved));
const couponFields = (coupon, editing) => `<form novalidate><h2>${editing ? `${tr('Editar', 'Edit')} ${esc(coupon.code)}` : tr('Nuevo cupón', 'New coupon')}</h2><div class="adm-form">
    ${editing ? '' : field('code', tr('Código', 'Code'), '', { required: true, attrs: `maxlength="40" autofocus ${codeAttrs}`, help: tr('Letras, números y guiones. Se guarda en mayúsculas.', 'Letters, numbers and hyphens. It is saved in capital letters.') })}
    ${select('kind', tr('Tipo', 'Type'), [['percent', tr('Porcentaje', 'Percentage')], ['amount', tr('Monto fijo (USD)', 'Fixed amount (USD)')]], coupon?.kind ?? 'percent')}
    ${field('value', tr('Valor', 'Value'), coupon?.value ?? '', { type: 'number', required: true, attrs: 'min="0.01" step="0.01"', help: tr('Porcentaje de 1 a 100, o monto en dólares.', 'A percentage from 1 to 100, or an amount in dollars.') })}
    ${field('label_en', tr('Texto que ve la persona (inglés)', 'Text people see (English)'), coupon?.label_en, { attrs: 'maxlength="120"' })}${field('label_es', tr('Texto (español)', 'Text (Spanish)'), coupon?.label_es, { attrs: 'maxlength="120"' })}
    ${field('max_uses', tr('Usos máximos', 'Maximum uses'), coupon?.max_uses ?? '', { type: 'number', attrs: 'min="1" step="1"', help: tr('Vacío = sin límite.', 'Empty = no limit.') })}
    ${field('expires_at', tr('Vence', 'Expires on'), schoolDay(coupon?.expires_at), { type: 'date', help: tr('Vale hasta el final de ese día en Costa Rica. Vacío = no vence.', 'Valid until the end of that day in Costa Rica. Empty = never expires.') })}
    <div class="wide">${check('active', tr('Activo', 'Active'), coupon ? coupon.active : true)}</div></div>${formFoot()}</form>`;
