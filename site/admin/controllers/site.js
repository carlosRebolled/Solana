// Controladores de ajustes del sitio y registro de cambios.
import { toast, submitForm, startList, bindFilters, bindSections, bringNew } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { environment } from '../../js/environment.js';
import { Settings, Audit } from '../models/site.js';
import { Schools } from '../models/catalog.js';
import { settingsPage, auditPage, auditQuery, AUDIT_FILTERS } from '../views/site.js';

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

export async function settings({ el, query }) {
    const [current, { paths }] = await Promise.all([Settings.get(), Schools.all()]);
    const page = () => settingsPage({ ...current, paths, demo: !environment.backend });
    // Otra persona guardó esta parte mientras tanto: su versión entra en los campos que no se tocaron y se dice cuáles son.
    async function takeNew(form, key) {
        current.settings[key] = (await Settings.get()).settings[key];
        const fresh = document.createElement('div');
        fresh.innerHTML = page();
        const names = bringNew(form, fresh.querySelector(`form[data-key="${key}"]`)).map(({ name, other }) => `«${name}»${other === null ? '' : ` (${other ? `puso «${other}»` : 'lo dejó vacío'})`}`);
        throw new Error(`Otra persona cambió ${names.length ? new Intl.ListFormat('es').format(names) : 'esta parte'} mientras editabas. Aquí ya está lo nuevo; en los campos que tú escribiste sigue lo tuyo. Revísalo y guarda otra vez.`);
    }
    el.innerHTML = page();
    bindSections(el, query.get('seccion') ?? '');
    el.addEventListener('submit', async (event) => {
        event.preventDefault();
        const { key } = event.target.dataset;
        const { settings: shown } = current;
        const save = async (values) => {
            const { value } = await Settings.save(key, SETTING_SHAPES[key](values), shown[key]).catch((error) => { if (error.code !== 'stale') throw error; return takeNew(event.target, key); });
            shown[key] = value;
        };
        if (await submitForm(event.target, save)) toast('Ajuste guardado.');
    });
}

export async function audit({ el, query }) {
    startList(el, 'Registro de cambios');
    const filters = readFilters(query, AUDIT_FILTERS);
    el.innerHTML = auditPage({ data: await Audit.page({ ...auditQuery(filters), page: Number(query.get('page')) || 1 }), filters });
    bindFilters(el, 'registro');
}
