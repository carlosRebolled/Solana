// Controlador de «Textos del sitio».
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { toast, busy, dialog, bindListSearch } from '../core/ui.js';
import { Texts, PAGES } from '../models/texts.js';
import { textsPage, textForm } from '../views/texts.js';

export async function index({ el, query }) {
    const items = await Texts.all();
    const wanted = query.get('pagina');
    const page = wanted === 'cambiados' || PAGES.some(([id]) => id === wanted) ? wanted : 'index';
    el.innerHTML = textsPage({ items, page, demo: !environment.backend });
    bindListSearch(el);
    el.querySelector('#texts-page').addEventListener('change', (event) => { location.hash = `#/textos?pagina=${event.target.value}`; });
    el.addEventListener('click', (event) => {
        const button = event.target.closest('[data-edit]');
        if (!button) return;
        const item = items[Number(button.closest('[data-index]').dataset.index)];
        const save = async (value, message) => { await Texts.save(item.key, value); toast(message); refresh(); };
        const box = dialog(textForm(item), {
            wide: true,
            onSubmit: ({ es, en }) => {
                const same = es.trim() === item.es && en.trim() === item.key;
                return save(same ? null : { es, en }, 'Texto guardado.');
            }
        });
        box.querySelector('[data-original]')?.addEventListener('click', (click) => busy(click.currentTarget, async () => { await save(null, 'El texto volvió al original.'); box.close(); }));
    });
}
