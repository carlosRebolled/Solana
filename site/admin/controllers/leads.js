// Controlador de interesados: lista, filtro por curso, descarga (Excel y CSV) y borrado.
import { refresh } from '../core/events.js';
import { toast, busy, confirmAction } from '../core/ui.js';
import { Leads } from '../models/leads.js';
import { exportUrl } from '../models/site.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { leadsPage, leadsSheets, leadsFileName } from '../views/leads.js';

export async function index({ el, query }) {
    const leads = await Leads.all();
    const course = query.get('curso') ?? '';
    el.innerHTML = leadsPage({ leads, course, exportUrl: await exportUrl('leads') });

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
    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete]');
        const id = event.target.closest('[data-lead]')?.dataset.lead;
        if (!button || !id) return;
        const lead = leads.find((item) => String(item.id) === id);
        if (!(await confirmAction(`Se borrarán los datos de ${lead.name} (${lead.email}) para «${lead.course_title}». No se puede deshacer.`, { label: 'Borrar' }))) return;
        await busy(button, async () => { await Leads.remove(id); toast('Interesado borrado.'); refresh(); });
    });
}
