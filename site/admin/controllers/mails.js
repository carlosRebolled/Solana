// Controlador de «Correos» y de la ventana para escribir, que también usan Mensajes, Interesados y Personas.
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, startList, bindFilters, bindRowMenus } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { tr, lang } from '../core/language.js';
import { Mails } from '../models/site.js';
import { mailsPage, mailDetail, mailForm, mailQuery, MAIL_FILTERS } from '../views/mails.js';

const demo = !environment.backend;

// Abre la ventana para escribir. `options`: campos de mailForm más `feedback` o `lead` (a quién se contesta).
// `onSent(done)`: después de enviar, con lo que se marcó en la casilla.
export function composeMail(button, { feedback = null, lead = null, ...options }, onSent) {
    return openWith(button, async () => {
        const status = await Mails.status();
        if (!status.configured) throw new Error(tr('El correo saliente no está configurado en este servidor.', 'Outgoing email isn’t set up on this server.'));
        return status;
    }, ({ from }) => dialog(mailForm({ ...options, from, demo }), {
        wide: true,
        onSubmit: async (values) => {
            // `language`: en qué idioma se declara el correo. Al responder un mensaje o a un interesado lo decide el servidor, según esa persona.
            await Mails.send({ ...values, name: options.name ?? '', language: options.language ?? lang(), feedback, lead });
            toast(demo ? tr('Anotado como enviado. En la demostración no sale ningún correo.', 'Recorded as sent. In the demo no email is sent.') : tr(`Correo enviado a ${values.to}.`, `Email sent to ${values.to}.`));
            onSent?.(Boolean(values.done));
        }
    }));
}

export async function index({ el, query }) {
    startList(el, tr('Correos', 'Emails'));
    const filters = readFilters(query, MAIL_FILTERS);
    const data = await Mails.list({ ...mailQuery(filters), page: Number(query.get('page')) || 1 });
    el.innerHTML = mailsPage({ data, filters, demo });
    // Empieza un correo nuevo con los datos de otro. Si era la respuesta a un mensaje, sigue siéndolo.
    const again = (button, mail) => composeMail(button, { title: tr('Escribir otra vez', 'Write again'), to: mail.to_email, name: mail.to_name ?? '', subject: mail.subject, body: mail.body, feedback: mail.feedback_id, fixed: Boolean(mail.feedback_id) }, refresh);
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (button?.id === 'new-mail') return composeMail(button, {}, refresh);
        const mail = data.mails.find((item) => item.id === button?.closest('[data-id]')?.dataset.id);
        if (!mail) return;
        if (button.matches('[data-view]')) dialog(mailDetail(mail)).querySelector('[data-again]').addEventListener('click', ({ currentTarget }) => again(currentTarget, mail));
        if (button.matches('[data-again]')) again(button, mail);
        if (button.matches('[data-delete]') && await confirmAction(tr('Se quita del historial del panel. El correo ya enviado no se puede retirar.', 'It’s removed from the panel’s history. An email that was already sent can’t be withdrawn.'), { label: tr('Borrar del historial', 'Delete from history'), title: tr('¿Borrar del historial?', 'Delete from history?') })) {
            await busy(button, async () => { await Mails.remove(mail.id); toast(tr('Correo borrado del historial.', 'Email deleted from history.')); refresh(); });
        }
    });
    bindRowMenus(el);
    bindFilters(el, 'correos');
}
