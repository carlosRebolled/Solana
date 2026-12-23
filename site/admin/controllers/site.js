// Controladores de mensajes, ajustes del sitio y registro de cambios.
import { refresh } from '../core/events.js';
import { toast, busy, confirmAction, submitForm, redraw, formData } from '../core/ui.js';
import { environment } from '../../js/environment.js';
import { Feedback, Settings, Audit, exportUrl } from '../models/site.js';
import { Schools } from '../models/catalog.js';
import { can } from '../core/state.js';
import { composeMail } from './mails.js';
import { feedbackPage, settingsPage, auditPage } from '../views/site.js';

// `updateBadge` actualiza el contador de mensajes nuevos del menú.
export async function feedback({ el, query, updateBadge }) {
    const status = query.get('estado') ?? 'new';
    const filter = status === 'todos' ? {} : status === 'datos' ? { topic: 'datos personales' } : { status };
    const data = await Feedback.list({ ...filter, page: Number(query.get('page')) || 1 });
    await updateBadge();
    const options = { data, status, exportUrl: await exportUrl('feedback'), canMail: can('mail') };
    el.innerHTML = feedbackPage(options);

    // Un mensaje que ya no va en esta lista (se borró o cambió de estado) sale de ella sin tocar los demás:
    // en ellos puede haber una nota a medio escribir.
    function leave(card) {
        const next = card.nextElementSibling ?? card.previousElementSibling;
        const focused = card.contains(document.activeElement);
        card.remove();
        updateBadge();
        if (!next) return refresh();
        if (focused) next.querySelector('select').focus();
    }

    const list = el.querySelector('#feedback-list');
    list.addEventListener('submit', async (event) => {
        event.preventDefault();
        const card = event.target.closest('[data-id]');
        const item = data.feedback.find(({ id }) => String(id) === card.dataset.id);
        const saved = await submitForm(event.target, async (values) => { await Feedback.update(item.id, values); Object.assign(item, values); });
        if (!saved) return;
        toast('Mensaje actualizado.');
        if (status !== 'todos' && status !== item.status) return leave(card);
        redraw(el, feedbackPage(options), [`[data-id="${CSS.escape(card.dataset.id)}"]`]);
        updateBadge();
    });
    // Responder: con la casilla marcada el mensaje queda resuelto.
    function reply(button) {
        const card = button.closest('[data-id]');
        const item = data.feedback.find(({ id }) => String(id) === card.dataset.id);
        const subject = item.language === 'en' ? 'Re: your message to Solara Field School' : 'Re: tu mensaje a Solara Field School';
        composeMail(button, { title: 'Responder', to: item.email, name: item.name, subject, fixed: true, quote: item.message, done: 'Marcar el mensaje como resuelto', feedback: item.id }, (done) => {
            item.replied_at = new Date().toISOString();
            if (done) item.status = 'resolved';
            if (done && ['new', 'read'].includes(status)) return leave(card);
            redraw(el, feedbackPage(options), [`[data-id="${CSS.escape(card.dataset.id)}"]`]);
            updateBadge();
        });
    }
    list.addEventListener('click', async (event) => {
        const answer = event.target.closest('[data-reply]');
        if (answer) return reply(answer);
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const card = button.closest('[data-id]');
        if (!(await confirmAction('Se borrará el mensaje. Esto no se puede deshacer.', { label: 'Borrar mensaje' }))) return;
        if (await busy(button, async () => { await Feedback.remove(card.dataset.id); return true; })) {
            toast('Mensaje borrado.');
            leave(card);
        }
    });
}

// Un campo de número vacío se guardaría como 0 sin que nadie lo note: se pide escribirlo.
function numberOf(values, name) {
    if (!String(values[name] ?? '').trim()) throw Object.assign(new Error(`Escribe un número en «${name}». Si no quieres ninguno, escribe 0.`), { details: { field: name } });
    return Number(values[name]);
}

// Cada formulario de ajustes se convierte a la forma que espera el servidor.
const SETTING_SHAPES = {
    access: (v) => ({ freePreviewLessons: numberOf(v, 'freePreviewLessons') }),
    contactInfo: (v) => ({ email: v.email || null, phone: v.phone || null, whatsapp: v.whatsapp || null, location: [v.location_es, v.location_en || v.location_es], hours: v.hours_es || v.hours_en ? [v.hours_es, v.hours_en || v.hours_es] : null, instagram: v.instagram || null, facebook: v.facebook || null }),
    salesPage: (v) => ({ path: v.path, introVideo: v.introVideo, students: { value: numberOf(v, 'students'), demo: v.demo }, rating: { value: numberOf(v, 'rating'), reviews: numberOf(v, 'reviews'), demo: v.demo }, guarantee: { days: numberOf(v, 'guarantee'), demo: v.demo } }),
    discountContactEmail: (v) => v.email,
    rewards: (v) => ({
        enabled: Boolean(v.enabled),
        ...Object.fromEntries(['creditCents', 'maxPercent', 'purchasePercent', 'profile', 'lesson', 'course', 'streak', 'review', 'referrer', 'referred'].map((name) => [name, numberOf(v, name)]))
    })
};

export async function settings({ el }) {
    const [current, { paths }] = await Promise.all([Settings.get(), Schools.all()]);
    el.innerHTML = settingsPage({ ...current, paths, demo: !environment.backend });
    el.addEventListener('submit', async (event) => {
        event.preventDefault();
        const { key } = event.target.dataset;
        if (await submitForm(event.target, (values) => Settings.save(key, SETTING_SHAPES[key](values)))) toast('Ajuste guardado.');
    });
}

export async function audit({ el, query }) {
    const page = Number(query.get('page')) || 1;
    const [q, area] = [query.get('q') ?? '', query.get('area') ?? ''];
    el.innerHTML = auditPage({ data: await Audit.page({ page, q, area }), page, q, area });
    el.querySelector('#audit-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = `#/registro?q=${encodeURIComponent(values.q)}&area=${encodeURIComponent(values.area)}`;
    });
}
