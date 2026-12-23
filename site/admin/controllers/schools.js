// Controlador de escuelas y rutas de aprendizaje.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, confirmAction, bindRowMenus } from '../core/ui.js';
import { Courses, Schools, Paths, Media } from '../models/catalog.js';
import { schoolsPage, schoolForm, pathForm } from '../views/schools.js';
import { bindPickers } from './media.js';

export async function index({ el }) {
    const [{ schools, paths }, courses, images, logos] = await Promise.all([Schools.all({ refresh: true }), Courses.all(), Media.images(), Media.logos()]);
    el.innerHTML = schoolsPage({ schools, paths, courses });
    bindRowMenus(el);

    const editSchool = (school) => bindPickers(dialog(schoolForm(school, images, logos), {
        wide: true,
        onSubmit: async (data) => { await Schools.save(school, data); toast('Escuela guardada.'); refresh(); }
    }));
    const editPath = (path) => dialog(pathForm(path, { schools, paths, courses }), {
        wide: true,
        onSubmit: async (data) => { await Paths.save(path, data); toast('Ruta guardada.'); refresh(); }
    });

    el.querySelector('#new-school').addEventListener('click', () => editSchool());
    el.querySelector('#new-path').addEventListener('click', () => editPath());
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const schoolRow = event.target.closest('[data-school]');
        const pathRow = event.target.closest('[data-path]');
        if (!button || (!schoolRow && !pathRow)) return;
        if (schoolRow) {
            const school = schools.find((item) => item.id === schoolRow.dataset.school);
            if (button.matches('[data-edit]')) return editSchool(school);
            if (button.matches('[data-delete]') && (await confirmAction(`Se borrará la escuela «${school.title_es}».`, { label: 'Borrar escuela', title: '¿Borrar la escuela?' }))) await busy(button, async () => { await Schools.remove(school.id); toast('Escuela borrada.'); refresh(); });
            return;
        }
        const path = paths.find((item) => item.id === pathRow.dataset.path);
        if (button.matches('[data-edit]')) return editPath(path);
        if (button.matches('[data-delete]') && (await confirmAction(`Se borrará la ruta «${path.title_es}».`, { label: 'Borrar ruta', title: '¿Borrar la ruta?' }))) await busy(button, async () => { await Paths.remove(path.id); toast('Ruta borrada.'); refresh(); });
    });
}
