// Controlador de «Correos» y de la ventana para escribir, que también usan Mensajes, Interesados y Personas.
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, startList, bindFilters, bindRowMenus } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { Mails } from '../models/site.js';
import { mailsPage, mailDetail, mailForm, mailQuery, MAIL_FILTERS } from '../views/mails.js';

const demo = !environment.backend;

// Abre la ventana para escribir. `options`: campos de mailForm más `feedback` o `lead` (a quién se contesta).
// `onSent(done)`: después de enviar, con lo que se marcó en la casilla.
export function composeMail(button, { feedback = null, lead = null, ...options }, onSent) {
    return openWith(button, async () => {
        const status = await Mails.status();
        if (!status.configured) throw new Error('El correo saliente no está configurado en este servidor.');
        return status;
    }, ({ from }) => dialog(mailForm({ ...options, from, demo }), {
        wide: true,
        onSubmit: async (values) => {
            await Mails.send({ ...values, name: options.name ?? '', language: options.language, feedback, lead });
            toast(demo ? 'Anotado como enviado. En la demostración no sale ningún correo.' : `Correo enviado a ${values.to}.`);
            onSent?.(Boolean(values.done));
        }
    }));
}

export async function index({ el, query }) {
    startList(el, 'Correos');
    const filters = readFilters(query, MAIL_FILTERS);
    const data = await Mails.list({ ...mailQuery(filters), page: Number(query.get('page')) || 1 });
    el.innerHTML = mailsPage({ data, filters, demo });
    // Empieza un correo nuevo con los datos de otro. Si era la respuesta a un mensaje, sigue siéndolo.
    const again = (button, mail) => composeMail(button, { title: 'Escribir otra vez', to: mail.to_email, name: mail.to_name ?? '', subject: mail.subject, body: mail.body, feedback: mail.feedback_id, fixed: Boolean(mail.feedback_id) }, refresh);
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (button?.id === 'new-mail') return composeMail(button, {}, refresh);
        const mail = data.mails.find((item) => item.id === button?.closest('[data-id]')?.dataset.id);
        if (!mail) return;
        if (button.matches('[data-view]')) dialog(mailDetail(mail)).querySelector('[data-again]').addEventListener('click', ({ currentTarget }) => again(currentTarget, mail));
        if (button.matches('[data-again]')) again(button, mail);
        if (button.matches('[data-delete]') && await confirmAction('Se quita del historial del panel. El correo ya enviado no se puede retirar.', { label: 'Borrar del historial', title: '¿Borrar del historial?' })) {
            await busy(button, async () => { await Mails.remove(mail.id); toast('Correo borrado del historial.'); refresh(); });
        }
    });
    bindRowMenus(el);
    bindFilters(el, 'correos');
}
