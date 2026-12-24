// Controlador de «Interesados → Boletín» y «Interesados → Programas pedidos»: listas, baja, borrado y descargas.
import { refresh } from '../core/events.js';
import { bindListSearch, bindRowMenus, busy, confirmAction, startList, toast } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { tr } from '../core/language.js';
import { Newsletter } from '../models/newsletter.js';
import { exportUrl } from '../models/site.js';
import { NEWSLETTER_FILTERS, newsletterPage, syllabusPage } from '../views/newsletter.js';

export async function index({ el, query }) {
    startList(el, tr('Interesados', 'Waitlist'));
    const filters = readFilters(query, NEWSLETTER_FILTERS);
    const letters = filters.ver === 'boletin';
    const [data, url] = await Promise.all([Newsletter.list(), letters ? exportUrl('subscribers', { status: filters.estado === 'bajas' ? 'left' : 'active' }) : exportUrl('syllabus')]);
    el.innerHTML = letters ? newsletterPage({ ...data, filters, exportUrl: url }) : syllabusPage({ ...data, filters, exportUrl: url });
    bindListSearch(el);
    bindRowMenus(el);
    const remove = async (button, name, work) => {
        if (!(await confirmAction(tr(`Se borran los datos de ${name} y no se pueden recuperar.`, `${name}’s details will be deleted and can’t be recovered.`), { label: tr('Borrar', 'Delete') }))) return;
        if (await busy(button, work)) { toast(tr('Se borró de la lista.', 'Deleted from the list.')); refresh(); }
    };
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const subscriber = data.subscribers.find((row) => row.id === button.closest('[data-subscriber]')?.dataset.subscriber);
        const asked = data.syllabus.find((row) => row.id === button.closest('[data-syllabus]')?.dataset.syllabus);
        if (subscriber && button.dataset.status) {
            if (!(await busy(button, () => Newsletter.setStatus(subscriber.id, button.dataset.status)))) return;
            toast(button.dataset.status === 'left' ? tr(`${subscriber.name} ya no recibe el boletín.`, `${subscriber.name} no longer gets the newsletter.`) : tr(`${subscriber.name} vuelve a recibir el boletín.`, `${subscriber.name} gets the newsletter again.`));
            refresh();
        } else if (subscriber && 'remove' in button.dataset) await remove(button, subscriber.name, () => Newsletter.remove(subscriber.id));
        else if (asked && 'removeSyllabus' in button.dataset) await remove(button, asked.name, () => Newsletter.removeSyllabus(asked.id));
    });
}
