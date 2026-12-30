// Controlador de «Blog → Fuentes» y «Blog → En Google».
import { refresh } from '../core/events.js';
import { bindFilters, bindListSearch, bindRowMenus, busy, confirmAction, dialog, toast } from '../core/ui.js';
import { listUrl, readFilters } from '../core/filters.js';
import { tr } from '../core/language.js';
import { Performance, Sources } from '../models/blog.js';
import { exportUrl } from '../models/site.js';
import { keepDraft } from '../core/drafts.js';
import { thisMonth } from '../../js/months.js';
import { adminAddress } from '../../js/addresses.js';
import { LIBRARY_FILTERS, performanceForm, performanceView, sourceForm, sourcesPage } from '../views/blog-library.js';

export async function libraryPage({ el, query }) {
    const [sources, url] = await Promise.all([Sources.all(), exportUrl('sources')]);
    el.innerHTML = sourcesPage({ sources, filters: readFilters(query, LIBRARY_FILTERS), exportUrl: url });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'blog');
    const edit = (source) => {
        const box = dialog(sourceForm(source), { wide: true, onSubmit: async (data) => {
            await Sources.save(source, { ...data, updated_at: source?.updated_at });
            toast(tr('Fuente guardada.', 'Source saved.'));
            refresh();
        } });
        keepDraft(box.querySelector('form'), { name: `source:${source?.id ?? 'new'}` });
    };
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if ('newSource' in button.dataset) return edit();
        const source = sources.find((item) => item.id === button.closest('[data-source]')?.dataset.source);
        if (!source) return;
        if ('editSource' in button.dataset) return edit(source);
        if (!('removeSource' in button.dataset)) return;
        if (!(await confirmAction(tr(`Se quita «${source.title}» de la biblioteca. Los artículos que ya la citan no cambian.`, `“${source.title}” will be removed from the library. Posts that already cite it don’t change.`), { label: tr('Borrar', 'Delete') }))) return;
        if (await busy(button, () => Sources.remove(source.id))) { toast(tr('Fuente borrada.', 'Source deleted.')); refresh(); }
    });
}

export async function performancePage({ el, query }) {
    el.innerHTML = performanceView(await Performance.of(query.get('mes')));
    const go = (month) => { location.hash = adminAddress(listUrl('blog', { ver: 'rendimiento', mes: month })); };
    el.querySelector('[data-month-form]')?.addEventListener('change', (event) => go(event.target.value));
    el.querySelector('[data-load-performance]').addEventListener('click', () => {
        let file = '';
        const box = dialog(performanceForm(thisMonth()), { onSubmit: async ({ month }) => {
            const { rows } = await Performance.save({ month, file });
            toast(tr(`Listo: datos de ${rows} ${rows === 1 ? 'artículo' : 'artículos'}.`, `Done: data for ${rows} ${rows === 1 ? 'post' : 'posts'}.`));
            go(month);
            refresh();
        } });
        box.querySelector('[data-performance-file]').addEventListener('change', async (event) => { file = await event.target.files[0]?.text() ?? ''; });
    });
}
