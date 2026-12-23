// Controlador de convenios de becas: lista, crear, editar, ver quién las usó y borrar.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, startList, bindListSearch, bindFilters, bindRowMenus, bindCopy } from '../core/ui.js';
import { endOfDay, expiryNote } from '../core/format.js';
import { Agreements } from '../models/sales.js';
import { Courses } from '../models/catalog.js';
import { exportUrl } from '../models/site.js';
import { tr } from '../core/language.js';
import { agreementsPage, agreementForm, agreementDetail } from '../views/agreements.js';

export async function index({ el, query }) {
    startList(el, tr('Convenios y becas', 'Agreements and scholarships'));
    const [list, courses] = await Promise.all([Agreements.all(), Courses.all()]);
    el.innerHTML = agreementsPage({ agreements: list, courses, state: query.get('estado') ?? '' });

    const edit = (agreement) => dialog(agreementForm(agreement, courses), {
        wide: true,
        onSubmit: async (values, form) => {
            values.courses = [...form.querySelectorAll('[data-agreement-course]:checked')].map((input) => input.value);
            const result = await Agreements.save(agreement, { ...values, expires_at: endOfDay(values.expires_at) });
            toast((agreement ? tr('Convenio guardado.', 'Agreement saved.') : tr(`Convenio creado. Código: ${result.code}.`, `Agreement created. Code: ${result.code}.`)) + expiryNote(values.expires_at));
            refresh();
        }
    });
    el.querySelector('#new-agreement').addEventListener('click', () => edit());
    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const id = event.target.closest('[data-agreement]')?.dataset.agreement;
        if (!button || !id) return;
        const agreement = list.find((item) => item.id === id);
        if (button.matches('[data-edit]')) return edit(agreement);
        if (button.matches('[data-detail]')) return openWith(button, async () => ({ ...await Agreements.find(id), exportUrl: await exportUrl('scholarships', { agreement: id }) }), (detail) => dialog(agreementDetail(detail)));
        if (button.matches('[data-delete]') && await confirmAction(tr(`Se borrará el convenio con ${agreement.institution}. Si ya tiene becas usadas, solo se desactiva y quienes la usaron conservan su curso.`, `The agreement with ${agreement.institution} will be deleted. If any of its scholarships have been used, it will only be deactivated and the people who used them will keep their course.`), { label: tr('Borrar convenio', 'Delete agreement'), title: tr('¿Borrar el convenio?', 'Delete the agreement?') })) {
            await busy(button, async () => { const result = await Agreements.remove(id); toast(result.disabled ? tr('Convenio desactivado (ya tenía becas usadas).', 'Agreement deactivated (some of its scholarships had been used).') : tr('Convenio borrado.', 'Agreement deleted.')); refresh(); });
        }
    });
    bindRowMenus(el);
    bindCopy(el);
    if (!list.length) return;
    bindListSearch(el);
    bindFilters(el, 'convenios');
}
