// Controlador de interesados: lista con filtros, marca de «ya avisado» (de una en una o a varias), descarga (Excel y CSV) y borrado.
import { refresh } from '../core/events.js';
import { toast, busy, redraw, confirmAction, startList, keepAddress, bindListSearch, bindFilters, bindRowMenus } from '../core/ui.js';
import { exportLabel, listUrl, readFilters } from '../core/filters.js';
import { Leads } from '../models/leads.js';
import { exportUrl } from '../models/site.js';
import { xlsx, XLSX_TYPE } from '../core/xlsx.js';
import { can } from '../core/state.js';
import { tr, named } from '../core/language.js';
import { courseState, plural } from '../core/format.js';
import { Courses } from '../models/catalog.js';
import { composeMail } from './mails.js';
import { saveFile } from '../../js/save-file.js';
import { notifyEveryone } from './lead-mails.js';
import { leadsPage, leadsBulk, leadsShown, leadMail, leadQuery, pendingEmails, leadsSheets, leadsFileName, LEAD_FILTERS } from '../views/leads.js';

// Que el curso salga a la venta no basta: con los pagos apagados todavía nadie lo puede comprar.
const buyable = (course, paymentsOpen) => paymentsOpen && ['published', 'presale'].includes(course && courseState(course)) && (course.price ?? null) !== null;

export async function index({ el, query }) {
    if (['boletin', 'programas'].includes(query.get('ver'))) return (await import('./newsletter.js')).index({ el, query });
    startList(el, tr('Interesados', 'Waitlist'));
    const filters = readFilters(query, LEAD_FILTERS);
    let [{ leads, total, paymentsOpen }, csv] = await Promise.all([Leads.list(), exportUrl('leads', leadQuery(filters))]);
    const canMail = can('mail');
    // Filas marcadas y, después de copiar correos, a quiénes corresponden.
    const picked = new Set();
    let copied = [];
    const draw = () => leadsPage({ leads, total, filters, exportUrl: csv, canMail, picked, copied: copied.length, paymentsOpen });
    el.innerHTML = draw();
    if (!leads.length) return;
    const search = bindListSearch(el);
    const boxes = () => [...el.querySelectorAll('[data-pick-one]')].filter((box) => !box.closest('tr').hidden);
    const idOf = (node) => node.closest('[data-lead]').dataset.lead;
    // Las personas que se ven ahora, con los filtros y lo escrito en el buscador.
    const visible = () => { const ids = new Set(boxes().map(idOf)); return leadsShown(leads, filters).filter((lead) => ids.has(String(lead.id))); };

    function drawBulk() {
        const list = visible();
        redraw(el, leadsBulk({ picked: picked.size, shown: list.length, pending: pendingEmails(list).length, copied: copied.length, canNotify: canMail }), ['#leads-bulk']);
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
        toast(!changed ? tr('No hubo nada que cambiar.', 'There was nothing to change.')
            : notified ? tr(`${plural(changed, 'persona quedó', 'personas quedaron')} con la marca de avisado.`, `${plural(changed, 'person is', 'people are')} now marked as notified.`)
                : tr(`Se quitó la marca a ${plural(changed, 'persona', 'personas')}.`, `The mark was removed from ${plural(changed, 'person', 'people')}.`));
        el.querySelector('#leads-bulk button')?.focus({ preventScroll: true });
    }
    async function write(button, lead) {
        const all = await busy(button, () => Courses.all());
        if (!all) return;
        const found = all.find((item) => item.id === lead.course_id);
        const onSale = buyable(found, paymentsOpen);
        // En esta computadora el enlace sería «localhost», que a la otra persona no le abre.
        const link = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : new URL(`./curso.html?curso=${encodeURIComponent(lead.course_id)}`, location.href).href;
        composeMail(button, { title: tr(`Escribir a ${lead.name}`, `Write to ${lead.name}`), to: lead.email, name: lead.name, ...leadMail(lead, { onSale, link }), fixed: true, done: onSale && !lead.notified_at ? tr('Marcar como avisado', 'Mark as notified') : '', lead: lead.id }, async (done) => {
            if (!done) return;
            ({ leads } = await Leads.list());
            update();
        });
    }

    // Avisar de una vez a todos los pendientes: solo de cursos que ya se pueden comprar.
    async function writeAll(button, course = '') {
        const all = await busy(button, () => Courses.all());
        if (!all) return;
        const ready = leads.filter((lead) => (!course || lead.course_id === course) && !lead.notified_at && !lead.enrolled && buyable(all.find((item) => item.id === lead.course_id), paymentsOpen));
        if (!ready.length) return toast(paymentsOpen ? tr('Todavía no hay a quién avisar: esos cursos no se pueden comprar aún.', 'There’s nobody to notify yet: those courses can’t be bought yet.') : tr('Los pagos todavía están apagados: nadie puede comprar el curso. Avísales cuando los enciendas.', 'Payments are still off, so nobody can buy the course. Notify them once you turn payments on.'), false, 'info');
        return notifyEveryone(button, { leads: ready, course, onDone: async () => { ({ leads } = await Leads.list()); picked.clear(); copied = []; update(); } });
    }
    // Desde el Resumen: «#/interesados?curso=aves&avisar=1».
    if (query.get('avisar') && canMail) {
        keepAddress(listUrl('interesados', { ...filters }));
        setTimeout(() => { const button = el.querySelector('[data-notify-all]'); if (button) writeAll(button, filters.curso); });
    }

    el.querySelector('#leads-excel').addEventListener('click', () => {
        const list = visible();
        const file = new Blob([xlsx(leadsSheets(list))], { type: XLSX_TYPE });
        saveFile(file, leadsFileName());
        toast(tr(`Excel descargado con ${plural(list.length, 'interesado', 'interesados')}.`, `Excel file downloaded with ${plural(list.length, 'person', 'people')} on the waitlist.`));
    });
    el.addEventListener('click', async (event) => {
        if (event.target.closest('[data-notify-all]')) return writeAll(event.target.closest('button'), filters.curso);
        if (event.target.closest('[data-copy-emails]')) {
            const list = visible().filter((lead) => !lead.notified_at && !lead.enrolled);
            const emails = pendingEmails(list).join(', ');
            try { await navigator.clipboard.writeText(emails); toast(tr('Correos copiados. Pégalos en «CCO» y, al terminar, marca que ya les escribiste.', 'Email addresses copied. Paste them in “BCC” and, when you’re done, mark that you’ve written to them.')); } catch { toast(`${tr('Correos', 'Email addresses')}: ${emails}`); }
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
            toast(lead.notified_at ? tr(`Se quitó la marca de ${lead.name}.`, `The mark was removed from ${lead.name}.`) : tr(`${lead.name} quedó con la marca de avisado.`, `${lead.name} is now marked as notified.`));
            return;
        }
        if (!(await confirmAction(tr(`Se borrarán los datos de ${lead.name} (${lead.email}) para «${lead.course_title}». No se puede deshacer.`, `The data of ${lead.name} (${lead.email}) for “${named(lead, 'course_title')}” will be deleted. This can’t be undone.`), { label: tr('Borrar', 'Delete'), title: tr('¿Borrar sus datos?', 'Delete their data?') }))) return;
        await busy(button, async () => { await Leads.remove(id); toast(tr('Interesado borrado.', 'Deleted from the waitlist.')); refresh(); });
    });
    el.addEventListener('change', (event) => {
        if (!event.target.matches('[data-pick-one]')) return;
        picked[event.target.checked ? 'add' : 'delete'](idOf(event.target));
        drawBulk();
    });
    bindRowMenus(el);
    bindFilters(el, 'interesados');
}
