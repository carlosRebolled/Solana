// Controladores de ventas: pedidos (búsqueda, detalle, reembolso) y cupones.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, formData, bindListSearch } from '../core/ui.js';
import { endOfDay, expiryNote } from '../core/format.js';
import { Orders, Coupons, Income } from '../models/sales.js';
import { environment } from '../../js/environment.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { incomeForm, incomeSheets, incomeFileName, incomeToast } from '../views/income.js';
import { exportUrl } from '../models/site.js';
import { ordersPage, orderDetail, refundForm, couponsPage, couponForm } from '../views/sales.js';

export async function orders({ el, query }) {
    const q = query.get('q') ?? '';
    const status = query.get('estado') ?? '';
    const data = await Orders.search({ q, status, page: Number(query.get('page')) || 1 });
    el.innerHTML = ordersPage({ data, q, status, exportUrl: await exportUrl('orders') });

    el.querySelector('#income-excel').addEventListener('click', () => dialog(incomeForm(), { onSubmit: downloadIncome, guard: false }));
    el.querySelector('#order-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = `#/pedidos?q=${encodeURIComponent(values.q)}&estado=${encodeURIComponent(values.estado)}`;
    });
    el.querySelector('tbody').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        const id = event.target.closest('[data-order]')?.dataset.order;
        if (!button || !id) return;
        // El detalle trae el avance en cada curso, que hace falta para decidir un reembolso.
        openWith(button, () => Orders.find(id), (detail) => (button.matches('[data-detail]') ? dialog(orderDetail(detail)) : dialog(refundForm(detail.order, detail.items), {
            onSubmit: async (values) => { await Orders.refund(id, values); toast('Reembolso registrado.'); refresh(); }
        })));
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

export async function coupons({ el }) {
    const list = await Coupons.all();
    el.innerHTML = couponsPage({ coupons: list });
    bindListSearch(el);

    const edit = (coupon) => dialog(couponForm(coupon), {
        onSubmit: async (values) => {
            await Coupons.save(coupon, { ...values, expires_at: endOfDay(values.expires_at) });
            toast(`Cupón guardado.${expiryNote(values.expires_at)}`);
            refresh();
        }
    });
    el.querySelector('#new-coupon').addEventListener('click', () => edit());
    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const code = event.target.closest('[data-code]')?.dataset.code;
        if (!button || !code) return;
        if (button.matches('[data-edit]')) return edit(list.find((item) => item.code === code));
        if (await confirmAction(`Se borrará el cupón ${code}. Si ya se usó en pedidos, solo se desactiva.`, { label: 'Borrar cupón' })) {
            await busy(button, async () => { const result = await Coupons.remove(code); toast(result.disabled ? 'Cupón desactivado (ya tenía usos).' : 'Cupón borrado.'); refresh(); });
        }
    });
}
