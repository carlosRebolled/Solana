// Controlador de cursos y clases: lista, ficha, formularios, orden y subida de videos.
import { refresh } from '../core/events.js';
import { toast, fail, busy, dialog, confirmAction, onFormSubmit } from '../core/ui.js';
import { Courses, Lessons, Schools, Media } from '../models/catalog.js';
import { can } from '../core/state.js';
import { coursesPage, coursePage, newCourseForm, lessonForm } from '../views/courses.js';

// Escuelas e imágenes que necesita el formulario del curso.
async function formOptions() {
    const [{ schools }, images] = await Promise.all([Schools.all(), Media.imageNames()]);
    return { schools, images, canPrice: can('pricing') };
}

export async function index({ el, query }) {
    const courses = await Courses.all();
    el.innerHTML = coursesPage({ courses, filter: query.get('estado') ?? '' });
    el.querySelector('#new-course').addEventListener('click', openNewCourse);
}

async function openNewCourse() {
    dialog(newCourseForm(await formOptions()), {
        wide: true,
        onSubmit: async (data) => {
            const created = await Courses.create(data);
            toast('Curso creado. Ahora agrega sus clases.');
            location.hash = `#/cursos/${created.id}`;
        }
    });
}

function openLesson(courseId, lesson) {
    dialog(lessonForm(lesson, { canPrice: can('pricing') }), {
        onSubmit: async (data) => {
            if (lesson) await Lessons.update(lesson.id, data);
            else await Lessons.create(courseId, data);
            toast(lesson ? 'Clase guardada.' : 'Clase agregada. Ya puedes subir su video.');
            refresh();
        }
    });
}

export async function show({ el, id }) {
    const [detail, options] = await Promise.all([Courses.find(id), formOptions()]);
    const { course, lessons } = detail;
    el.innerHTML = coursePage(detail, options);

    onFormSubmit(el.querySelector('#course-form'), async (data) => {
        await Courses.update(id, data);
        toast('Curso guardado.');
        refresh();
    });
    el.querySelector('#delete-course').addEventListener('click', async () => {
        if (!(await confirmAction(`Se borrará «${course.title_es}» con todas sus clases y videos. Si ya tiene ventas, el sistema te pedirá archivarlo.`, { label: 'Borrar curso' }))) return;
        await busy(null, async () => { await Courses.remove(id); toast('Curso borrado.'); location.hash = '#/cursos'; });
    });
    el.querySelector('#add-lesson').addEventListener('click', () => openLesson(id));

    const list = el.querySelector('#lesson-list');
    list.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const row = event.target.closest('[data-id]');
        if (!button || !row) return;
        const lesson = lessons.find((item) => item.id === row.dataset.id);
        if (button.matches('[data-edit]')) return openLesson(id, lesson);
        if (button.matches('[data-move]')) {
            const ids = lessons.map((item) => item.id);
            const from = ids.indexOf(lesson.id);
            const to = from + Number(button.dataset.move);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            return busy(button, async () => { await Lessons.reorder(id, ids); refresh(); });
        }
        if (button.matches('[data-unvideo]')) {
            if (!(await confirmAction(`Se quitará el video de «${lesson.title_es}».`, { label: 'Quitar video' }))) return;
            return busy(button, async () => { await Lessons.removeVideo(lesson.id); toast('Video quitado.'); refresh(); });
        }
        if (button.matches('[data-delete]')) {
            if (!(await confirmAction(`Se borrará la clase «${lesson.title_es}» y su video. Las demás se renumeran.`, { label: 'Borrar clase' }))) return;
            return busy(button, async () => { await Lessons.remove(lesson.id); toast('Clase borrada.'); refresh(); });
        }
    });

    // Subida de video con barra de progreso; la fila queda bloqueada mientras sube.
    list.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-upload]');
        const file = input?.files?.[0];
        if (!file) return;
        const row = input.closest('[data-id]');
        const bar = row.querySelector('.adm-progress');
        const controls = row.querySelectorAll('button, input');
        bar.hidden = false;
        controls.forEach((element) => { element.disabled = true; });
        try {
            await Media.uploadVideo(row.dataset.id, file, (share) => { bar.firstElementChild.style.width = `${Math.round(share * 100)}%`; });
            toast('Video subido.');
            refresh();
        } catch (error) {
            bar.hidden = true;
            controls.forEach((element) => { element.disabled = false; });
            fail(error);
        }
    });
}
