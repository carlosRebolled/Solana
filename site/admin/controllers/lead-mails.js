// Aviso a todos los pendientes de un curso, desde Interesados y el Resumen. Envía un correo por persona con la misma dirección que
// el correo individual (`once`: el servidor aparta a la persona, así nunca le llegan dos). Cada envío queda en Correos y en el registro.
import { environment } from '../../js/environment.js';
import { dialog, fail, formData, openWith } from '../core/ui.js';
import { tr } from '../core/language.js';
import { Mails } from '../models/site.js';
import { noticeDraft, noticeFor, noticeForm, noticeProgress, noticeReview, waitingByCourse } from '../views/lead-mails.js';

const demo = !environment.backend;
// Tantas fallas seguidas son del servicio, no de una dirección: se para.
const MAX_FAILS = 3;

// Envía a `leads` de uno en uno. `stopped()`: si se pidió parar. `onStep(estado)`: después de cada persona. Aparte para probarlo.
export async function sendNotices(leads, values, { send, stopped = () => false, onStep = () => {} }) {
    const result = { total: leads.length, sent: 0, skipped: 0, failed: [], state: 'sending', reason: '' };
    let row = 0;
    for (const lead of leads) {
        if (stopped()) break;
        try {
            await send({ ...noticeFor(lead, values), lead: lead.id, language: lead.language, once: true });
            result.sent += 1;
            row = 0;
        } catch (error) {
            if (error.code === 'already_notified') result.skipped += 1;
            else if (error.code === 'mail_failed' && (row += 1) < MAX_FAILS) result.failed.push(lead);
            else { result.reason = error.message; result.error = error; break; }
        }
        onStep(result);
    }
    return { ...result, state: 'done' };
}

// `course`: con cuál empezar. `onDone`: al cerrar después de enviar algo.
export function notifyEveryone(button, { leads, course = '', onDone }) {
    const courses = waitingByCourse(leads);
    // En esta computadora el enlace sería «localhost», que a la otra persona no le abre.
    const linkTo = (id) => (['localhost', '127.0.0.1'].includes(location.hostname) ? '' : new URL(`./course.html?course=${encodeURIComponent(id)}`, location.href).href);
    const draftOf = (item) => noticeDraft(item.leads[0], linkTo(item.id));

    function write(status, chosen, values = draftOf(chosen)) {
        const box = dialog(noticeForm({ courses, course: chosen, values }), { wide: true, onSubmit: async ({ course: ignored, ...texts }) => {
            for (const [name, text] of Object.entries(texts)) if (!text.trim()) throw Object.assign(new Error(tr('Escribe el asunto y el mensaje en los dos idiomas.', 'Write the subject and the message in both languages.')), { details: { field: name } });
            review(status, chosen, texts);
        } });
        // Al cambiar de curso cambia el texto de partida; lo que ya se escribió a mano se queda.
        box.querySelector('[name="course"]')?.addEventListener('change', ({ target }) => {
            const next = courses.find((item) => item.id === target.value);
            const [before, after, written] = [draftOf(chosen), draftOf(next), formData(target.form)];
            write(status, next, Object.fromEntries(Object.keys(after).map((name) => [name, written[name] === before[name] ? after[name] : written[name]])));
        });
    }
    function review(status, chosen, values) {
        const box = dialog(noticeReview({ course: chosen, values, remaining: status.remaining ?? null, from: status.from, demo }), { wide: true, guard: false, onSubmit: async () => { run(status, chosen, values); } });
        box.querySelector('[data-back]').addEventListener('click', () => write(status, chosen, values));
        box.querySelector('[type="submit"]').focus();
    }
    async function run(status, chosen, values) {
        const list = chosen.leads.slice(0, status.remaining ?? chosen.leads.length);
        let open = true;
        let stop = false;
        const show = (state) => {
            if (!open) return;
            const box = document.getElementById('adm-dialog');
            const next = document.createElement('div');
            next.innerHTML = noticeProgress(state);
            const now = box.querySelector('.adm-mailing');
            // Mientras envía solo cambian las cifras: el botón «Detener» conserva el cursor.
            if (state.state === 'sending' && now?.querySelector('progress')) for (const part of ['progress', '[role="status"]']) now.querySelector(part).replaceWith(next.querySelector(part));
            else {
                now.replaceWith(next.firstElementChild);
                const button = box.querySelector('[data-stop], [data-close]');
                button.addEventListener('click', () => { if (button.matches('[data-stop]')) { stop = true; button.disabled = true; } else box.close(); });
                button.focus();
            }
        };
        dialog('<form class="adm-mailing" novalidate></form>', { guard: false, onClose: () => { open = false; stop = true; } });
        show({ total: list.length, state: 'sending' });
        const result = await sendNotices(list, values, { send: Mails.send, stopped: () => stop, onStep: show });
        if (result.error?.status === 401) fail(result.error);
        show(result);
        if (result.sent || result.skipped) onDone?.(result);
    }

    return openWith(button, async () => {
        const status = await Mails.status();
        if (!status.configured) throw new Error(tr('El correo saliente no está configurado en este servidor.', 'Outgoing email isn’t set up on this server.'));
        return status;
    }, (status) => write(status, courses.find((item) => item.id === course) ?? courses[0]));
}
