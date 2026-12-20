// Controlador de convenios de becas: lista, crear, editar, ver quién las usó y borrar.
import { refresh } from '../core/events.js';
import { toast, fail, busy, dialog, confirmAction } from '../core/ui.js';
import { Agreements } from '../models/sales.js';
import { Courses } from '../models/catalog.js';
import { agreementsPage, agreementForm, agreementDetail } from '../views/agreements.js';

export async function index({ el }) {
    const [list, allCourses] = await Promise.all([Agreements.all(), Courses.all()]);
    // Solo cursos que se pueden dar: publicados o en preventa (no borradores ni archivados).
    const courses = allCourses.filter((course) => ['published', 'coming_soon'].includes(course.status));
    el.innerHTML = agreementsPage({ agreements: list, courses: allCourses });

    const edit = (agreement) => dialog(agreementForm(agreement, courses), {
        wide: true,
        onSubmit: async (values, form) => {
            values.courses = [...form.querySelectorAll('[data-agreement-course]:checked')].map((input) => input.value);
            // La fecha del formulario vence al final de ese día.
            if (values.expires_at) values.expires_at = `${values.expires_at}T23:59:59Z`;
            const result = await Agreements.save(agreement, values);
            toast(agreement ? 'Convenio guardado.' : `Convenio creado. Código: ${result.code}`);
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
        if (button.matches('[data-detail]')) {
            const detail = await Agreements.find(id).catch(fail);
            if (detail) dialog(agreementDetail(detail));
            return;
        }
        if (await confirmAction(`Se borrará el convenio con ${agreement.institution}. Si ya tiene becas usadas, solo se desactiva y quienes la usaron conservan su curso.`)) {
            await busy(button, async () => { const result = await Agreements.remove(id); toast(result.disabled ? 'Convenio desactivado (ya tenía becas usadas).' : 'Convenio borrado.'); refresh(); });
        }
    });
}
