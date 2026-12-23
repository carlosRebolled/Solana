// Controlador de interesados: lista, filtro por curso, marca de «ya avisado», descarga (Excel y CSV) y borrado.
import { refresh } from '../core/events.js';
import { toast, busy, redraw, confirmAction, bindListSearch } from '../core/ui.js';
import { Leads } from '../models/leads.js';
import { exportUrl } from '../models/site.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { can } from '../core/state.js';
import { courseState } from '../core/format.js';
import { Courses } from '../models/catalog.js';
import { composeMail } from './mails.js';
import { leadsPage, leadMail, pendingEmails, leadsSheets, leadsFileName } from '../views/leads.js';

export async function index({ el, query }) {
    let leads = await Leads.all();
    const course = query.get('curso') ?? '';
    const csv = await exportUrl('leads');
    const canMail = can('mail');
    const draw = () => leadsPage({ leads, course, exportUrl: csv, canMail });
    el.innerHTML = draw();
    const search = bindListSearch(el);

    function update() {
        redraw(el, draw(), ['#leads-list', '#leads-pending']);
        search();
    }
    async function write(button, lead) {
        const all = await busy(button, () => Courses.all());
        if (!all) return;
        const found = all.find((item) => item.id === lead.course_id);
        const onSale = ['published', 'presale'].includes(found && courseState(found));
        // En esta computadora el enlace sería «localhost», que a la otra persona no le abre.
        const link = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : new URL(`./curso.html?curso=${encodeURIComponent(lead.course_id)}`, location.href).href;
        composeMail(button, { title: `Escribir a ${lead.name}`, to: lead.email, name: lead.name, ...leadMail(lead, { onSale, link }), fixed: true, done: onSale && !lead.notified_at ? 'Marcar como avisado' : '', lead: lead.id }, async (done) => {
            if (!done) return;
            leads = await Leads.all();
            update();
        });
    }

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
        if (event.target.closest('[data-copy-emails]')) {
            const emails = pendingEmails(leads, course).join(', ');
            try { await navigator.clipboard.writeText(emails); toast('Correos copiados. Pégalos en «CCO» y, al terminar, marca a quién avisaste.'); } catch { toast(`Correos: ${emails}`); }
            return;
        }
        const button = event.target.closest('[data-delete], [data-notify], [data-write]');
        const id = button?.closest('[data-lead]').dataset.lead;
        if (!id) return;
        const lead = leads.find((item) => String(item.id) === id);
        if (button.matches('[data-write]')) return write(button, lead);
        if (button.matches('[data-notify]')) {
            // Se marca a varias personas seguidas: solo se redibuja la lista, sin mover la página ni el cursor.
            // Se dibuja al terminar «busy», cuando el botón ya recuperó el cursor y se puede devolver a su fila.
            const next = await busy(button, async () => { await Leads.setNotified(id, !lead.notified_at); return Leads.all(); });
            if (!next) return;
            leads = next;
            update();
            toast(lead.notified_at ? `Se quitó la marca de ${lead.name}.` : `${lead.name} quedó con la marca de avisado.`);
            return;
        }
        if (!(await confirmAction(`Se borrarán los datos de ${lead.name} (${lead.email}) para «${lead.course_title}». No se puede deshacer.`, { label: 'Borrar' }))) return;
        await busy(button, async () => { await Leads.remove(id); toast('Interesado borrado.'); refresh(); });
    });
}
