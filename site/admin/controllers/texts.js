// Controlador de «Textos del sitio».
import { environment } from '../../js/environment.js';
import { refresh } from '../core/events.js';
import { toast, busy, dialog, startList, keepAddress } from '../core/ui.js';
import { listUrl, readFilters } from '../core/filters.js';
import { tr } from '../core/language.js';
import { index as homeIndex } from './home-content.js';
import { KINDS } from '../views/home-content.js';
import { Texts, PAGES } from '../models/texts.js';
import { textsPage, textsList, textForm, TEXT_FILTERS, ALL, FIRST_ROWS } from '../views/texts.js';

// Si se pidió ver la lista completa, sigue completa después de guardar un texto.
let whole = '';

export async function index({ el, query }) {
    if (KINDS[query.get('ver')]) return homeIndex({ el, query });
    startList(el, tr('Textos del sitio', 'Site texts'));
    const items = await Texts.all();
    const filters = readFilters(query, TEXT_FILTERS);
    // «#/textos?pagina=cambiados» era la dirección de lo cambiado en todo el sitio.
    if (filters.pagina === 'cambiados') Object.assign(filters, { pagina: ALL, estado: 'cambiados' });
    else if (filters.pagina !== ALL && !PAGES.some(([id]) => id === filters.pagina)) filters.pagina = 'index';
    const place = () => `${filters.pagina} ${filters.estado}`;
    const limit = () => (whole === place() ? Infinity : FIRST_ROWS);
    el.innerHTML = textsPage({ items, filters, limit: limit(), demo: !environment.backend });
    const list = el.querySelector('#texts-list');
    const draw = () => { list.innerHTML = textsList({ items, filters, limit: limit() }); };
    const input = el.querySelector('[name="q"]');
    input.addEventListener('input', () => { filters.q = input.value.trim(); draw(); keepAddress(listUrl('textos', filters)); });
    input.form.addEventListener('submit', (event) => event.preventDefault());
    el.querySelector('#texts-page').addEventListener('change', (event) => { location.hash = listUrl('textos', { ...filters, pagina: event.target.value }); });
    el.addEventListener('click', (event) => {
        if (event.target.closest('[data-more]')) {
            const first = list.querySelectorAll('tr[data-index]').length;
            whole = place();
            draw();
            return list.querySelectorAll('tr[data-index]')[first]?.querySelector('[data-edit]').focus();
        }
        const button = event.target.closest('[data-edit]');
        if (!button) return;
        const item = items[Number(button.closest('[data-index]').dataset.index)];
        const save = async (value, message) => {
            await Texts.save(item.key, value, item.change);
            toast(message);
            refresh();
        };
        const box = dialog(textForm(item), {
            wide: true,
            onSubmit: ({ es, en }) => {
                const same = es.trim() === item.es && en.trim() === item.key;
                return save(same ? null : { es, en }, tr('Texto guardado.', 'Text saved.'));
            }
        });
        box.querySelector('[data-original]')?.addEventListener('click', (click) => busy(click.currentTarget, async () => { await save(null, tr('El texto volvió al original.', 'The original text is back.')); box.close(); }));
    });
}
