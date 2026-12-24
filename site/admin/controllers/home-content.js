// Controlador de «Textos del sitio → Preguntas» y «→ Testimonios». Cada cambio (agregar, editar, ordenar, quitar) se guarda al momento.
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { busy, confirmAction, dialog, fail, formData, startList, toast } from '../core/ui.js';
import { lang, tr } from '../core/language.js';
import { Home, Reviews } from '../models/home.js';
import { currentFaq, faqChanged, sampleTestimonials, withoutFaqTexts } from '../../js/home-content.js';
import { KINDS, homeItem, homeItemForm, homeListPage, livePreview } from '../views/home-content.js';

export async function index({ el, query }) {
    const section = query.get('ver');
    const kind = KINDS[section];
    startList(el, tr('Textos del sitio', 'Site texts'));
    const [settings, { counts }] = await Promise.all([Home.all(), section === 'testimonios' ? Reviews.list({ view: 'published' }) : { counts: { published: 0 } }]);
    let stored = settings[kind.key] ?? null;
    const view = { look: lang(), paySoon: false };
    const items = () => (section === 'preguntas' ? currentFaq({ faq: stored, texts: settings.texts }) : stored ?? sampleTestimonials());
    const changed = () => (section === 'preguntas' ? faqChanged({ faq: stored, texts: settings.texts }) : stored !== null);
    const draw = () => { el.innerHTML = homeListPage({ section, items: items(), changed: changed(), ...view, published: counts.published, demo: !environment.backend }); };
    draw();

    async function save(value, message) {
        try { stored = await Home.save(kind.key, value, stored); } catch (error) {
            // Otra persona cambió la lista: se ve la nueva antes de volver a intentarlo.
            if (error.code === 'stale' && !document.getElementById('adm-dialog').open) { fail(error); refresh(); return false; }
            throw error;
        }
        if (section === 'preguntas') settings.texts = withoutFaqTexts(settings.texts);
        draw();
        toast(message);
        return true;
    }

    function edit(index) {
        const list = items();
        const item = index === null ? null : list[index];
        const box = dialog(homeItemForm(section, item), {
            wide: true,
            onSubmit: async (values) => {
                const next = homeItem(section, values);
                await save(item ? list.map((other, place) => (place === index ? next : other)) : [...list, next], item ? tr('Cambio guardado.', 'Change saved.') : tr('Agregado al final de la lista.', 'Added to the end of the list.'));
            }
        });
        const form = box.querySelector('form');
        const live = () => { box.querySelector('[data-live]').innerHTML = livePreview(section, homeItem(section, formData(form))); };
        form.addEventListener('input', live);
        form.addEventListener('change', live);
        live();
    }

    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('[data-look]')) {
            view.look = button.dataset.look;
            draw();
            return el.querySelector(`[data-look="${view.look}"]`).focus();
        }
        if (button.matches('[data-add]')) return edit(null);
        if (button.matches('[data-restore]')) {
            if (!(await confirmAction(kind.restore, { label: tr('Volver a los originales', 'Restore the originals'), title: tr('¿Volver a los originales?', 'Restore the originals?') }))) return;
            return busy(button, () => save(null, tr('Los originales están de vuelta.', 'The originals are back.')));
        }
        const index = Number(button.closest('[data-index]')?.dataset.index);
        const list = items();
        if (button.matches('[data-edit]')) return edit(index);
        if (button.matches('[data-remove]')) {
            if (!(await confirmAction(tr('Deja de salir en la portada. Si lo necesitas otra vez, tendrás que escribirlo.', 'It will stop showing on the home page. If you need it again, you’ll have to write it.'), { label: tr('Quitar', 'Remove'), title: tr(`¿Quitar «${kind.name(list[index])}»?`, `Remove “${kind.name(list[index])}”?`) }))) return;
            return busy(button, () => save(list.filter((other, place) => place !== index), tr('Quitado de la portada.', 'Removed from the home page.')));
        }
        if (button.matches('[data-move]')) {
            const step = Number(button.dataset.move);
            const next = [...list];
            [next[index], next[index + step]] = [next[index + step], next[index]];
            const done = await busy(button, () => save(next, tr(`Ahora está en el lugar ${index + step + 1}.`, `Now in position ${index + step + 1}.`)));
            // El cursor sigue a lo que se movió, para subirlo o bajarlo varias veces seguidas.
            if (done) (el.querySelector(`[data-index="${index + step}"] [data-move="${step}"]:not([disabled])`) ?? el.querySelector(`[data-index="${index + step}"] [data-move]:not([disabled])`))?.focus();
        }
    });
    el.addEventListener('change', (event) => {
        if (!event.target.matches('[data-pay-soon]')) return;
        view.paySoon = event.target.checked;
        draw();
        el.querySelector('[data-pay-soon]').focus();
    });
}
