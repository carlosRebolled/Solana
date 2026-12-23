// Controlador de interesados: lista con filtros, marca de «ya avisado» (de una en una o a varias), descarga (Excel y CSV) y borrado.
import { refresh } from '../core/events.js';
import { toast, busy, redraw, confirmAction, startList, bindListSearch, bindFilters, bindRowMenus } from '../core/ui.js';
import { exportLabel, readFilters } from '../core/filters.js';
import { Leads } from '../models/leads.js';
import { exportUrl } from '../models/site.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { can } from '../core/state.js';
import { courseState, plural } from '../core/format.js';
import { Courses } from '../models/catalog.js';
import { composeMail } from './mails.js';
import { leadsPage, leadsBulk, leadsShown, leadMail, leadQuery, pendingEmails, leadsSheets, leadsFileName, LEAD_FILTERS } from '../views/leads.js';

export async function index({ el, query }) {
    startList(el, 'Interesados');
    const filters = readFilters(query, LEAD_FILTERS);
    let [{ leads, total }, csv] = await Promise.all([Leads.list(), exportUrl('leads', leadQuery(filters))]);
    const canMail = can('mail');
    // Filas marcadas y, después de copiar correos, a quiénes corresponden.
    const picked = new Set();
    let copied = [];
    const draw = () => leadsPage({ leads, total, filters, exportUrl: csv, canMail, picked, copied: copied.length });
    el.innerHTML = draw();
    if (!leads.length) return;
    const search = bindListSearch(el);
    const boxes = () => [...el.querySelectorAll('[data-pick-one]')].filter((box) => !box.closest('tr').hidden);
    const idOf = (node) => node.closest('[data-lead]').dataset.lead;
    // Las personas que se ven ahora, con los filtros y lo escrito en el buscador.
    const visible = () => { const ids = new Set(boxes().map(idOf)); return leadsShown(leads, filters).filter((lead) => ids.has(String(lead.id))); };

    function drawBulk() {
        const list = visible();
        redraw(el, leadsBulk({ picked: picked.size, shown: list.length, pending: pendingEmails(list).length, copied: copied.length }), ['#leads-bulk']);
    }
    // Lo que se descarga es lo que se ve. Al escribir, las filas que ya no se ven dejan de estar marcadas.
    let turn = 0;
    async function follow() {
        const ids = new Set(boxes().map(idOf));
        for (const id of picked) if (!ids.has(id)) picked.delete(id);
        copied = [];
        drawBulk();
        filters.q = el.querySelector('[data-list-search]').value.trim();
        const now = { ...filters };
        const mine = turn += 1;
        const url = await exportUrl('leads', leadQuery(now));
        if (mine !== turn) return;
        const link = el.querySelector('.adm-head a[download]');
        link.href = url;
        link.textContent = exportLabel(now, ids.size);
    }
    el.addEventListener('adm:filtered', follow);
    if (filters.q) follow();

    function update() {
        redraw(el, draw(), ['.adm-chips', '#leads-count', '#leads-list']);
        search();
        drawBulk();
    }
    // Marca (o quita la marca) a varias personas y vuelve a dibujar la lista en su sitio.
    async function mark(button, ids, notified) {
        const changed = await busy(button, async () => { const total = await Leads.setManyNotified(ids.map(Number), notified); ({ leads } = await Leads.list()); return total; });
        if (changed === undefined) return;
        picked.clear();
        copied = [];
        update();
        toast(!changed ? 'No hubo nada que cambiar.' : notified ? `${plural(changed, 'persona quedó', 'personas quedaron')} con la marca de avisado.` : `Se quitó la marca a ${plural(changed, 'persona', 'personas')}.`);
        el.querySelector('#leads-bulk button')?.focus({ preventScroll: true });
    }
    async function write(button, lead) {
        const all = await busy(button, () => Courses.all());
        if (!all) return;
        const found = all.find((item) => item.id === lead.course_id);
        const onSale = ['published', 'presale'].includes(found && courseState(found)) && (found.price ?? null) !== null;
        // En esta computadora el enlace sería «localhost», que a la otra persona no le abre.
        const link = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : new URL(`./curso.html?curso=${encodeURIComponent(lead.course_id)}`, location.href).href;
        composeMail(button, { title: `Escribir a ${lead.name}`, to: lead.email, name: lead.name, ...leadMail(lead, { onSale, link }), fixed: true, done: onSale && !lead.notified_at ? 'Marcar como avisado' : '', lead: lead.id }, async (done) => {
            if (!done) return;
            ({ leads } = await Leads.list());
            update();
        });
    }

    el.querySelector('#leads-excel').addEventListener('click', () => {
        const list = visible();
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
            const list = visible().filter((lead) => !lead.notified_at && !lead.enrolled);
            const emails = pendingEmails(list).join(', ');
            try { await navigator.clipboard.writeText(emails); toast('Correos copiados. Pégalos en «CCO» y, al terminar, marca que ya les escribiste.'); } catch { toast(`Correos: ${emails}`); }
            copied = list.map((lead) => lead.id);
            return drawBulk();
        }
        if (event.target.closest('[data-bulk-copied]')) return mark(event.target.closest('button'), copied, true);
        if (event.target.closest('[data-bulk]')) return mark(event.target.closest('button'), [...picked], event.target.closest('[data-bulk]').dataset.bulk === 'true');
        const pick = event.target.closest('[data-pick]')?.dataset.pick;
        if (pick) {
            picked.clear();
            for (const box of boxes()) { box.checked = pick === 'all'; if (box.checked) picked.add(idOf(box)); }
            drawBulk();
            return el.querySelector('#leads-bulk button').focus({ preventScroll: true });
        }
        const button = event.target.closest('[data-delete], [data-notify], [data-write]');
        const id = button?.closest('[data-lead]').dataset.lead;
        if (!id) return;
        const lead = leads.find((item) => String(item.id) === id);
        if (button.matches('[data-write]')) return write(button, lead);
        if (button.matches('[data-notify]')) {
            // Se marca a varias personas seguidas: solo se redibuja la lista, sin mover la página ni el cursor.
            // Se dibuja al terminar «busy», cuando el botón ya recuperó el cursor y se puede devolver a su fila.
            const next = await busy(button, async () => { await Leads.setNotified(id, !lead.notified_at); return Leads.list(); });
            if (!next) return;
            ({ leads } = next);
            update();
            toast(lead.notified_at ? `Se quitó la marca de ${lead.name}.` : `${lead.name} quedó con la marca de avisado.`);
            return;
        }
        if (!(await confirmAction(`Se borrarán los datos de ${lead.name} (${lead.email}) para «${lead.course_title}». No se puede deshacer.`, { label: 'Borrar', title: '¿Borrar sus datos?' }))) return;
        await busy(button, async () => { await Leads.remove(id); toast('Interesado borrado.'); refresh(); });
    });
    el.addEventListener('change', (event) => {
        if (!event.target.matches('[data-pick-one]')) return;
        picked[event.target.checked ? 'add' : 'delete'](idOf(event.target));
        drawBulk();
    });
    bindRowMenus(el);
    bindFilters(el, 'interesados');
}
