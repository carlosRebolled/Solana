// Controladores de ventas: pedidos (búsqueda, detalle, reembolso) y cupones.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, startList, bindFilters, bindListSearch, bindRowMenus, bindCopy } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { endOfDay, expiryNote } from '../core/format.js';
import { Orders, Coupons, Income } from '../models/sales.js';
import { environment } from '../../js/environment.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { incomeForm, incomeSheets, incomeFileName, incomeToast } from '../views/income.js';
import { exportUrl } from '../models/site.js';
import { Courses } from '../models/catalog.js';
import { composeMail } from './mails.js';
import { tr } from '../core/language.js';
import { ordersPage, orderDetail, orderQuery, refundForm, couponsPage, couponForm, ORDER_FILTERS } from '../views/sales.js';

export async function orders({ el, query }) {
    startList(el, tr('Pedidos', 'Orders'));
    const filters = readFilters(query, ORDER_FILTERS);
    const [data, courses, csv] = await Promise.all([Orders.search({ ...orderQuery(filters), page: Number(query.get('page')) || 1 }), Courses.all(), exportUrl('orders', orderQuery(filters))]);
    el.innerHTML = ordersPage({ data, filters, courses, exportUrl: csv });

    el.querySelector('#income-excel').addEventListener('click', openIncome);
    el.querySelector('tbody').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        const id = event.target.closest('[data-order]')?.dataset.order;
        if (!button || !id) return;
        const order = data.orders.find((item) => item.id === id);
        if (button.matches('[data-write]')) return composeMail(button, { title: tr(`Escribir a ${order.full_name}`, `Write to ${order.full_name}`), to: order.email, name: order.full_name, subject: tr(`Tu pedido ${order.id}`, `Your order ${order.id}`), fixed: true });
        if (button.matches('[data-detail]')) return openWith(button, () => Orders.find(id), (detail) => dialog(orderDetail(detail)));
        // El detalle trae el avance en cada curso, que hace falta para decidir un reembolso.
        if (button.matches('[data-refund]')) return openWith(button, () => Orders.find(id), (detail) => dialog(refundForm(detail.order, detail.items), {
            onSubmit: async (values) => { await Orders.refund(id, values); toast(tr('Reembolso registrado.', 'Refund recorded.')); refresh(); }
        }));
    });
    bindRowMenus(el);
    bindFilters(el, 'pedidos');
}

// Las fechas se pueden escribir o elegir con un botón («Este mes»).
function openIncome() {
    const form = dialog(incomeForm(), { onSubmit: downloadIncome, guard: false }).querySelector('form');
    form.addEventListener('click', (event) => {
        const range = event.target.closest('[data-range]')?.dataset.range.split(' ');
        if (range) [form.elements.from.value, form.elements.to.value] = range;
    });
}

// Pide los pagos al servidor, arma el Excel en el navegador y lo descarga.
async function downloadIncome(values) {
    const data = await Income.get({ from: values.from, to: values.to });
    // En la demostración todos los pedidos son de prueba: ahí sí se suman para que el reporte tenga cifras.
    const file = new Blob([xlsx(incomeSheets(data, { includeTests: !environment.backend }))], { type: XLSX_TYPE });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: incomeFileName(data) });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    toast(incomeToast(data.orders));
}

export async function coupons({ el, query }) {
    startList(el, tr('Cupones', 'Coupons'));
    const list = await Coupons.all();
    el.innerHTML = couponsPage({ coupons: list, state: query.get('estado') ?? '' });

    const edit = (coupon, copy) => dialog(couponForm(coupon, copy), {
        onSubmit: async (values) => {
            await Coupons.save(coupon, { ...values, expires_at: endOfDay(values.expires_at) });
            toast(`${tr('Cupón guardado.', 'Coupon saved.')}${expiryNote(values.expires_at)}`);
            refresh();
        }
    });
    el.querySelector('#new-coupon').addEventListener('click', () => edit());
    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const code = event.target.closest('[data-code]')?.dataset.code;
        if (!button || !code) return;
        const coupon = list.find((item) => item.code === code);
        if (button.matches('[data-edit]')) return edit(coupon);
        if (button.matches('[data-copy-coupon]')) return edit(null, coupon);
        if (button.matches('[data-delete]') && await confirmAction(tr(`Se borrará el cupón ${code}. Si ya se usó en pedidos, solo se desactiva.`, `Coupon ${code} will be deleted. If it has already been used in an order, it will only be deactivated.`), { label: tr('Borrar cupón', 'Delete coupon'), title: tr('¿Borrar el cupón?', 'Delete the coupon?') })) {
            await busy(button, async () => { const result = await Coupons.remove(code); toast(result.disabled ? tr('Cupón desactivado (ya tenía usos).', 'Coupon deactivated (it had already been used).') : tr('Cupón borrado.', 'Coupon deleted.')); refresh(); });
        }
    });
    bindRowMenus(el);
    bindCopy(el);
    if (!list.length) return;
    bindListSearch(el);
    bindFilters(el, 'cupones');
}
