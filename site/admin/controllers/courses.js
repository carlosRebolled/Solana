// Controlador de cursos y clases: lista, ficha, formularios, orden y subida de videos.
import { refresh, sessionEnded } from '../core/events.js';
import { toast, fail, busy, dialog, confirmAction, onFormSubmit } from '../core/ui.js';
import { Courses, Lessons, Schools, Media } from '../models/catalog.js';
import { can } from '../core/state.js';
import { bindPickers } from './media.js';
import { coursesPage, coursePage, newCourseForm, lessonForm, lessonFiles } from '../views/courses.js';

// Escuelas e imágenes que necesita el formulario del curso.
async function formOptions() {
    const [{ schools }, images, logos] = await Promise.all([Schools.all(), Media.imageNames(), Media.logos()]);
    return { schools, images, logos, canPrice: can('pricing') };
}

export async function index({ el, query }) {
    const courses = await Courses.all();
    el.innerHTML = coursesPage({ courses, filter: query.get('estado') ?? '' });
    el.querySelector('#new-course').addEventListener('click', openNewCourse);
}

async function openNewCourse() {
    const box = dialog(newCourseForm(await formOptions()), {
        wide: true,
        onSubmit: async (data) => {
            const created = await Courses.create(data);
            toast('Curso creado. Ahora agrega sus clases.');
            location.hash = `#/cursos/${created.id}`;
        }
    });
    bindPickers(box);
}

function openLesson(courseId, lesson) {
    const box = dialog(lessonForm(lesson, { canPrice: can('pricing') }), {
        wide: true,
        onSubmit: async (data) => {
            if (lesson) await Lessons.update(lesson.id, data);
            else await Lessons.create(courseId, data);
            toast(lesson ? 'Clase guardada.' : 'Clase agregada. Ábrela con «Editar» para adjuntar archivos o sube su video.');
            refresh();
        }
    });
    if (lesson) bindLessonFiles(box, lesson);
}

// Archivos de la clase dentro del diálogo: se suben o se quitan al momento y la lista se redibuja.
function bindLessonFiles(box, lesson) {
    const area = box.querySelector('#lesson-files').parentElement;
    let changed = false;
    const redraw = (message) => {
        area.innerHTML = `<span class="adm-label">Archivos de la clase</span>${lessonFiles(lesson)}`;
        if (message) area.querySelector('#lesson-files-status').textContent = message;
    };
    const showError = (error) => {
        if (error?.status === 401) { box.close(); return sessionEnded(); }
        redraw(error?.message ?? 'No se pudo completar.');
    };
    area.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-file-upload]');
        const file = input?.files?.[0];
        if (!file) return;
        input.disabled = true;
        area.querySelector('#lesson-files-status').textContent = `Subiendo «${file.name}»…`;
        try {
            const saved = await Lessons.uploadFile(lesson.id, file);
            lesson.files = [...(lesson.files ?? []), saved];
            changed = true;
            redraw(`«${saved.name}» quedó adjunto.`);
        } catch (error) { showError(error); }
    });
    area.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-unfile]');
        if (!button) return;
        const fileId = button.closest('[data-file]').dataset.file;
        button.disabled = true;
        try {
            await Lessons.removeFile(lesson.id, fileId);
            const removed = lesson.files.find((item) => item.id === fileId);
            lesson.files = lesson.files.filter((item) => item.id !== fileId);
            changed = true;
            redraw(`Se quitó «${removed?.name ?? 'el archivo'}».`);
        } catch (error) { showError(error); }
    });
    // La lista de clases muestra cuántos archivos tiene cada una: se actualiza al cerrar.
    box.addEventListener('close', () => { if (changed) refresh(); }, { once: true });
}

export async function show({ el, id }) {
    const [detail, options] = await Promise.all([Courses.find(id), formOptions()]);
    const { course, lessons } = detail;
    el.innerHTML = coursePage(detail, options);
    bindPickers(el.querySelector('#course-form'));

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
