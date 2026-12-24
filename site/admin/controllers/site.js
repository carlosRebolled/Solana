// Controladores de ajustes del sitio y registro de cambios.
import { toast, submitForm, startList, bindFilters, bindSections, bringNew } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { environment } from '../../js/environment.js';
import { Settings, Audit } from '../models/site.js';
import { Schools } from '../models/catalog.js';
import { settingsPage, auditPage, auditQuery, AUDIT_FILTERS } from '../views/site.js';
import { tr, locale } from '../core/language.js';

// Un campo de número vacío se guardaría como 0 sin que nadie lo note: se pide escribirlo.
function numberOf(values, name) {
    if (!String(values[name] ?? '').trim()) throw Object.assign(new Error(tr(`Escribe un número en «${name}». Si no quieres ninguno, escribe 0.`, `Type a number in “${name}”. If you don’t want any, type 0.`)), { details: { field: name } });
    return Number(values[name]);
}

// [español, inglés]: el que quede vacío toma el texto del otro.
const bothLanguages = (es, en) => [es || en, en || es];

// Cada formulario de ajustes se convierte a la forma que espera el servidor.
const SETTING_SHAPES = {
    access: (v) => ({ freePreviewLessons: numberOf(v, 'freePreviewLessons') }),
    contactInfo: (v) => ({ email: v.email || null, phone: v.phone || null, whatsapp: v.whatsapp || null, location: bothLanguages(v.location_es, v.location_en), hours: v.hours_es || v.hours_en ? bothLanguages(v.hours_es, v.hours_en) : null, instagram: v.instagram || null, facebook: v.facebook || null, tiktok: v.tiktok || null, linkedin: v.linkedin || null }),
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
        const names = bringNew(form, fresh.querySelector(`form[data-key="${key}"]`)).map(({ name, other }) => `${tr(`«${name}»`, `“${name}”`)}${other === null ? '' : ` (${other ? tr(`puso «${other}»`, `they wrote “${other}”`) : tr('lo dejó vacío', 'they left it empty')})`}`);
        const what = names.length ? new Intl.ListFormat(locale()).format(names) : tr('esta parte', 'this section');
        throw new Error(tr(`Otra persona cambió ${what} mientras editabas. Aquí ya está lo nuevo; en los campos que tú escribiste sigue lo tuyo. Revísalo y guarda otra vez.`, `Someone else changed ${what} while you were editing. Their changes are already here; the fields you edited still have what you wrote. Check everything and save again.`));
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
        if (await submitForm(event.target, save)) toast(tr('Ajuste guardado.', 'Setting saved.'));
    });
}

export async function audit({ el, query }) {
    startList(el, tr('Registro de cambios', 'Activity log'));
    const filters = readFilters(query, AUDIT_FILTERS);
    el.innerHTML = auditPage({ data: await Audit.page({ ...auditQuery(filters), page: Number(query.get('page')) || 1 }), filters });
    bindFilters(el, 'registro');
}
