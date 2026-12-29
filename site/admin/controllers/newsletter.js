// Controlador de «Interesados → Boletín» y «Interesados → Programas pedidos»: listas, baja, borrado y descargas.
import { refresh } from '../core/events.js';
import { bindListSearch, bindRowMenus, busy, confirmAction, dialog, startList, toast } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { plural } from '../core/format.js';
import { tr } from '../core/language.js';
import { Newsletter } from '../models/newsletter.js';
import { exportUrl } from '../models/site.js';
import { environment } from '../../js/environment.js';
import { keepDraft } from '../core/drafts.js';
import { composeMail } from './mails.js';
import { NEWSLETTER_FILTERS, issueDetail, issueForm, newsletterPage, syllabusPage } from '../views/newsletter.js';

const demo = !environment.backend;

function writeAll(subscribers) {
    const key = crypto.randomUUID(); // un doble clic o un reintento no lo envía dos veces
    const box = dialog(issueForm({ subscribers, demo }), { wide: true, onSubmit: async (values) => {
        const { people } = await Newsletter.send({ ...values, key });
        toast(demo ? tr('Anotado como enviado. En la demostración no sale ningún correo.', 'Recorded as sent. In the demo no email is sent.') : tr(`En camino a ${plural(people ?? 0, 'persona', 'personas')}. Los correos salen en los próximos minutos.`, `On its way to ${plural(people ?? 0, 'person', 'people')}. The emails go out over the next few minutes.`));
        refresh();
    } });
    keepDraft(box.querySelector('form'), { name: 'newsletter:new', whole: true });
}

export async function index({ el, query }) {
    startList(el, tr('Interesados', 'Waitlist'));
    const filters = readFilters(query, NEWSLETTER_FILTERS);
    const letters = filters.ver === 'boletin';
    const [data, overview, url] = await Promise.all([Newsletter.list(), letters ? Newsletter.overview() : {}, letters ? exportUrl('subscribers', { status: filters.estado === 'bajas' ? 'left' : 'active' }) : exportUrl('syllabus')]);
    el.innerHTML = letters ? newsletterPage({ ...data, ...overview, filters, exportUrl: url }) : syllabusPage({ ...data, filters, exportUrl: url });
    bindListSearch(el);
    bindRowMenus(el);
    const remove = async (button, name, work) => {
        if (!(await confirmAction(tr(`Se borran los datos de ${name} y no se pueden recuperar.`, `${name}’s details will be deleted and can’t be recovered.`), { label: tr('Borrar', 'Delete') }))) return;
        if (await busy(button, work)) { toast(tr('Se borró de la lista.', 'Deleted from the list.')); refresh(); }
    };
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if ('writeAll' in button.dataset) return writeAll(data.subscribers);
        if (button.dataset.auto) {
            const on = button.dataset.auto === 'true';
            if (!(await busy(button, () => Newsletter.setAuto(on)))) return;
            toast(on ? tr('Los artículos nuevos se avisarán por correo.', 'New articles will be announced by email.') : tr('Los artículos nuevos ya no se avisan por correo.', 'New articles are no longer announced by email.'));
            return refresh();
        }
        const issue = overview.issues?.find((row) => row.id === button.closest('[data-issue]')?.dataset.issue);
        if (issue && 'see' in button.dataset) return dialog(issueDetail(issue), { guard: false });
        if (issue && 'stopIssue' in button.dataset) {
            if (!(await confirmAction(tr('Deja de enviarse a quienes faltan. Los correos que ya salieron no se pueden retirar.', 'It stops going out to the people still waiting. Emails that were already sent can’t be withdrawn.'), { label: tr('Detener', 'Stop') }))) return;
            if (await busy(button, () => Newsletter.cancel(issue.id))) { toast(tr('Envío detenido.', 'Mailing stopped.')); refresh(); }
            return;
        }
        const subscriber = data.subscribers.find((row) => row.id === button.closest('[data-subscriber]')?.dataset.subscriber);
        const asked = data.syllabus.find((row) => row.id === button.closest('[data-syllabus]')?.dataset.syllabus);
        if (subscriber && button.dataset.status) {
            if (!(await busy(button, () => Newsletter.setStatus(subscriber.id, button.dataset.status)))) return;
            toast(button.dataset.status === 'left' ? tr(`${subscriber.name} ya no recibe el boletín.`, `${subscriber.name} no longer gets the newsletter.`) : tr(`${subscriber.name} vuelve a recibir el boletín.`, `${subscriber.name} gets the newsletter again.`));
            refresh();
        } else if (subscriber && 'write' in button.dataset) return composeMail(button, { title: tr(`Escribir a ${subscriber.name}`, `Write to ${subscriber.name}`), to: subscriber.email, name: subscriber.name, language: subscriber.language, fixed: true });
        else if (subscriber && 'remove' in button.dataset) await remove(button, subscriber.name, () => Newsletter.remove(subscriber.id));
        else if (asked && 'removeSyllabus' in button.dataset) await remove(button, asked.name, () => Newsletter.removeSyllabus(asked.id));
    });
}
