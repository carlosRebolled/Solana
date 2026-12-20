// Controladores de mensajes, ajustes del sitio y registro de cambios.
import { refresh } from '../core/events.js';
import { toast, busy, confirmAction, formData } from '../core/ui.js';
import { Feedback, Settings, Audit, exportUrl } from '../models/site.js';
import { Schools } from '../models/catalog.js';
import { feedbackPage, settingsPage, auditPage } from '../views/site.js';

// `updateBadge` actualiza el contador de mensajes nuevos del menú.
export async function feedback({ el, query, updateBadge }) {
    const status = query.get('estado') ?? 'new';
    const data = await Feedback.list({ status: status === 'todos' ? '' : status, page: Number(query.get('page')) || 1 });
    await updateBadge();
    el.innerHTML = feedbackPage({ data, status, exportUrl: await exportUrl('feedback') });

    const list = el.querySelector('#feedback-list');
    list.addEventListener('submit', async (event) => {
        event.preventDefault();
        const id = event.target.closest('[data-id]').dataset.id;
        await busy(event.target.querySelector('[type="submit"]'), async () => { await Feedback.update(id, formData(event.target)); toast('Mensaje actualizado.'); refresh(); });
    });
    list.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const id = button.closest('[data-id]').dataset.id;
        if (await confirmAction('Se borrará el mensaje. Esto no se puede deshacer.')) await busy(button, async () => { await Feedback.remove(id); toast('Mensaje borrado.'); refresh(); });
    });
}

// Cada formulario de ajustes se convierte a la forma que espera el servidor.
const SETTING_SHAPES = {
    access: (v) => ({ freePreviewLessons: Number(v.freePreviewLessons) }),
    contactInfo: (v) => ({ email: v.email || null, phone: v.phone || null, whatsapp: v.whatsapp || null, location: [v.location_es, v.location_en || v.location_es], hours: v.hours_es || v.hours_en ? [v.hours_es, v.hours_en || v.hours_es] : null, instagram: v.instagram || null, facebook: v.facebook || null }),
    salesPage: (v) => ({ path: v.path, introVideo: v.introVideo, students: { value: Number(v.students), demo: v.demo }, rating: { value: Number(v.rating), reviews: Number(v.reviews), demo: v.demo }, guarantee: { days: Number(v.guarantee), demo: v.demo } }),
    discountContactEmail: (v) => v.email,
    rewards: (v) => ({
        enabled: Boolean(v.enabled),
        ...Object.fromEntries(['creditCents', 'maxPercent', 'purchasePercent', 'profile', 'lesson', 'course', 'streak', 'review', 'referrer', 'referred'].map((name) => [name, Number(v[name])]))
    })
};

export async function settings({ el }) {
    const [current, { paths }] = await Promise.all([Settings.get(), Schools.all()]);
    el.innerHTML = settingsPage({ ...current, paths });
    el.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const key = form.dataset.key;
        await busy(form.querySelector('[type="submit"]'), async () => { await Settings.save(key, SETTING_SHAPES[key](formData(form))); toast('Ajuste guardado.'); });
    });
}

export async function audit({ el, query }) {
    const page = Number(query.get('page')) || 1;
    el.innerHTML = auditPage({ data: await Audit.page(page), page });
}
