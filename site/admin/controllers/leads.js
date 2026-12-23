// Controlador de interesados: lista, filtro por curso, marca de «ya avisado», descarga (Excel y CSV) y borrado.
import { refresh } from '../core/events.js';
import { toast, busy, redraw, confirmAction } from '../core/ui.js';
import { Leads } from '../models/leads.js';
import { exportUrl } from '../models/site.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { leadsPage, leadsSheets, leadsFileName } from '../views/leads.js';

export async function index({ el, query }) {
    let leads = await Leads.all();
    const course = query.get('curso') ?? '';
    const csv = await exportUrl('leads');
    el.innerHTML = leadsPage({ leads, course, exportUrl: csv });

    el.querySelector('#leads-excel').addEventListener('click', () => {
        const list = leads.filter((lead) => !course || lead.course_id === course);
        const file = new Blob([xlsx(leadsSheets(list))], { type: XLSX_TYPE });
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: leadsFileName() });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        toast(`Excel descargado con ${list.length} ${list.length === 1 ? 'interesado' : 'interesados'}.`);
    });
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete], [data-notify]');
        const id = button?.closest('[data-lead]').dataset.lead;
        if (!id) return;
        const lead = leads.find((item) => String(item.id) === id);
        if (button.matches('[data-notify]')) {
            // Se marca a varias personas seguidas: solo se redibuja la lista, sin mover la página ni el cursor.
            // Se dibuja al terminar «busy», cuando el botón ya recuperó el cursor y se puede devolver a su fila.
            const next = await busy(button, async () => { await Leads.setNotified(id, !lead.notified_at); return Leads.all(); });
            if (!next) return;
            leads = next;
            redraw(el, leadsPage({ leads, course, exportUrl: csv }), ['#leads-list']);
            toast(lead.notified_at ? `Se quitó la marca de ${lead.name}.` : `${lead.name} quedó con la marca de avisado.`);
            return;
        }
        if (!(await confirmAction(`Se borrarán los datos de ${lead.name} (${lead.email}) para «${lead.course_title}». No se puede deshacer.`, { label: 'Borrar' }))) return;
        await busy(button, async () => { await Leads.remove(id); toast('Interesado borrado.'); refresh(); });
    });
}
