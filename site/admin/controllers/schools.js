// Controlador de escuelas y rutas de aprendizaje.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, confirmAction, bindRowMenus } from '../core/ui.js';
import { Courses, Schools, Paths, Media } from '../models/catalog.js';
import { schoolsPage, schoolForm, pathForm } from '../views/schools.js';
import { bindPickers } from './media.js';
import { bindAddress } from '../core/address.js';
import { keepDraft } from '../core/drafts.js';
import { tr, inLang } from '../core/language.js';

export async function index({ el }) {
    const [{ schools, paths, finals }, courses, images, logos] = await Promise.all([Schools.all({ refresh: true }), Courses.all(), Media.images(), Media.logos()]);
    el.innerHTML = schoolsPage({ schools, paths, courses });
    bindRowMenus(el);

    // Lo nuevo toma su dirección del nombre, y lo escrito queda en borrador hasta guardar.
    const ready = (box, name) => { const form = box.querySelector('form'); bindAddress(form); keepDraft(form, { name }); };
    const editSchool = (school) => ready(bindPickers(dialog(schoolForm(school, images, logos), {
        wide: true,
        onSubmit: async (data) => { await Schools.save(school, data); toast(tr('Escuela guardada.', 'School saved.')); refresh(); }
    })), `school:${school?.id ?? 'new'}`);
    const editPath = (path) => ready(dialog(pathForm(path, { schools, paths, courses, finals }), {
        wide: true,
        onSubmit: async (data) => { await Paths.save(path, data); toast(tr('Ruta guardada.', 'Path saved.')); refresh(); }
    }), `path:${path?.id ?? 'new'}`);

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
            if (button.matches('[data-delete]') && (await confirmAction(tr(`Se borrará la escuela «${inLang(school)}».`, `The school “${inLang(school)}” will be deleted.`), { label: tr('Borrar escuela', 'Delete school'), title: tr('¿Borrar la escuela?', 'Delete the school?') }))) await busy(button, async () => { await Schools.remove(school.id); toast(tr('Escuela borrada.', 'School deleted.')); refresh(); });
            return;
        }
        const path = paths.find((item) => item.id === pathRow.dataset.path);
        if (button.matches('[data-edit]')) return editPath(path);
        if (button.matches('[data-delete]') && (await confirmAction(tr(`Se borrará la ruta «${inLang(path)}».`, `The path “${inLang(path)}” will be deleted.`), { label: tr('Borrar ruta', 'Delete path'), title: tr('¿Borrar la ruta?', 'Delete the path?') }))) await busy(button, async () => { await Paths.remove(path.id); toast(tr('Ruta borrada.', 'Path deleted.')); refresh(); });
    });
}
