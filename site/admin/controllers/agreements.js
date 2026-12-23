// Controlador de convenios de becas: lista, crear, editar, ver quién las usó y borrar.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, bindListSearch } from '../core/ui.js';
import { endOfDay, expiryNote } from '../core/format.js';
import { Agreements } from '../models/sales.js';
import { Courses } from '../models/catalog.js';
import { agreementsPage, agreementForm, agreementDetail } from '../views/agreements.js';

export async function index({ el }) {
    const [list, courses] = await Promise.all([Agreements.all(), Courses.all()]);
    el.innerHTML = agreementsPage({ agreements: list, courses });
    bindListSearch(el);

    const edit = (agreement) => dialog(agreementForm(agreement, courses), {
        wide: true,
        onSubmit: async (values, form) => {
            values.courses = [...form.querySelectorAll('[data-agreement-course]:checked')].map((input) => input.value);
            const result = await Agreements.save(agreement, { ...values, expires_at: endOfDay(values.expires_at) });
            toast((agreement ? 'Convenio guardado.' : `Convenio creado. Código: ${result.code}.`) + expiryNote(values.expires_at));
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
        if (button.matches('[data-detail]')) return openWith(button, () => Agreements.find(id), (detail) => dialog(agreementDetail(detail)));
        if (await confirmAction(`Se borrará el convenio con ${agreement.institution}. Si ya tiene becas usadas, solo se desactiva y quienes la usaron conservan su curso.`, { label: 'Borrar convenio' })) {
            await busy(button, async () => { const result = await Agreements.remove(id); toast(result.disabled ? 'Convenio desactivado (ya tenía becas usadas).' : 'Convenio borrado.'); refresh(); });
        }
    });
}
