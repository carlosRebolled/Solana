// Controlador de «Correos» y de la ventana para escribir, que también usan Mensajes, Interesados y Personas.
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, formData } from '../core/ui.js';
import { Mails } from '../models/site.js';
import { mailsPage, mailDetail, mailForm } from '../views/mails.js';

const demo = !environment.backend;

// Abre la ventana para escribir. `options`: campos de mailForm más `feedback` o `lead` (a quién se contesta).
// `onSent(done)`: después de enviar, con lo que se marcó en la casilla.
export function composeMail(button, { feedback = null, lead = null, ...options }, onSent) {
    return openWith(button, async () => {
        const { status } = await Mails.list();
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
    const q = query.get('q') ?? '';
    const data = await Mails.list({ q, page: Number(query.get('page')) || 1 });
    el.innerHTML = mailsPage({ data, q, demo });
    el.querySelector('#mail-search').addEventListener('submit', (event) => {
        event.preventDefault();
        location.hash = `#/correos?q=${encodeURIComponent(formData(event.target).q)}`;
    });
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (button?.id === 'new-mail') return composeMail(button, {}, refresh);
        const mail = data.mails.find((item) => item.id === button?.closest('[data-id]')?.dataset.id);
        if (!mail) return;
        if (button.matches('[data-view]')) dialog(mailDetail(mail));
        if (button.matches('[data-delete]') && await confirmAction('Se quita del historial del panel. El correo ya enviado no se puede retirar.', { label: 'Borrar del historial' })) {
            await busy(button, async () => { await Mails.remove(mail.id); toast('Correo borrado del historial.'); refresh(); });
        }
    });
}
