// Controlador de cursos y clases: lista, ficha, formularios, orden y subida de videos.
import { sessionEnded } from '../core/events.js';
import { toast, fail, busy, dialog, openWith, confirmAction, submitForm, redraw, reloader, goTo, startList, listHref, bindListSearch, bindFilters, bindRowMenus, bindSections } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { money, plural } from '../core/format.js';
import { Courses, Lessons, Schools, Media } from '../models/catalog.js';
import { can } from '../core/state.js';
import { tr, inLang } from '../core/language.js';
import { bindPickers } from './media.js';
import * as students from './students.js';
import { coursesPage, coursePage, newCourseForm, lessonForm, lessonFiles, earlyPriceToday, COURSE_FILTERS, COURSE_PARTS } from '../views/courses.js';

// Escuelas e imágenes que necesita el formulario del curso.
async function formOptions() {
    const [{ schools }, images, logos] = await Promise.all([Schools.all(), Media.images(), Media.logos()]);
    return { schools, images, logos, canPrice: can('pricing') };
}

export async function index({ el, query }) {
    startList(el, tr('Cursos y clases', 'Courses and lessons'));
    const [courses, { schools }] = await Promise.all([Courses.all(), Schools.all()]);
    el.innerHTML = coursesPage({ courses, schools, filters: readFilters(query, COURSE_FILTERS), canPrice: can('pricing'), canNotify: can('notify') });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'cursos');
    const button = el.querySelector('#new-course');
    button.addEventListener('click', () => openWith(button, formOptions, openNewCourse));
}

function openNewCourse(options) {
    bindPickers(dialog(newCourseForm(options), {
        wide: true,
        onSubmit: async (data) => {
            const created = await Courses.create(data);
            toast(tr('Curso creado. Ahora agrega sus clases.', 'Course created. Now add its lessons.'));
            goTo(`#/cursos/${created.id}`);
        }
    }));
}

// ---------- Subida de videos ----------

// Videos que se están subiendo, por clase. No dependen de la pantalla: la fila sigue bloqueada y con su
// avance aunque la lista se vuelva a dibujar o la persona cambie de sección.
const uploads = new Map();
export const uploading = () => [...uploads.values()];

// Ficha de curso que está en pantalla: { id, el, draw, reload }.
let view = null;
const isShown = (courseId) => view?.id === courseId && view.el.isConnected;

function paintUpload(lessonId) {
    const row = [...document.querySelectorAll('#lesson-list [data-id]')].find((item) => item.dataset.id === lessonId);
    if (!row) return;
    const percent = Math.round(uploads.get(lessonId).share * 100);
    const bar = row.querySelector('.adm-progress');
    bar.hidden = false;
    bar.setAttribute('aria-valuenow', percent);
    bar.firstElementChild.style.width = `${percent}%`;
    row.querySelectorAll('button, input').forEach((element) => { element.disabled = true; });
}

async function uploadVideo(courseId, lesson, file) {
    const title = inLang(lesson);
    const upload = { title, share: 0 };
    uploads.set(lesson.id, upload);
    paintUpload(lesson.id);
    let done = false;
    try {
        await Media.uploadVideo(lesson.id, file, (share) => { upload.share = share; paintUpload(lesson.id); });
        done = true;
        toast(tr(`Video de «${title}» subido.`, `The video for “${title}” was uploaded.`));
    } catch (error) {
        if (error?.status === 401) fail(error);
        else toast(`${tr(`No se subió el video de «${title}».`, `The video for “${title}” was not uploaded.`)} ${error?.message ?? ''}`.trim(), true);
    }
    uploads.delete(lesson.id);
    // Si se sigue viendo este curso, cambia solo la lista de clases. En otra sección basta con el aviso.
    if (isShown(courseId)) await (done ? view.reload() : view.draw());
}

// ---------- Ficha del curso ----------

export async function show({ el, id, query }) {
    // «#/cursos/<id>/estudiantes»: sus estudiantes, con filtros propios.
    if (location.hash.split('?')[0].split('/')[3] === 'estudiantes') return students.index({ el, id, query });
    // Los demás cursos solo hacen falta para saber si otro usa la misma portada: sin ellos, la ficha sale igual.
    const [first, form, courses] = await Promise.all([Courses.find(id), formOptions(), Courses.all().catch((error) => { if (error.status === 401) throw error; return []; })]);
    const options = { ...form, courses, canNotify: can('notify'), back: listHref('cursos') };
    let detail = first;
    // Fecha del último cambio que tenía el curso al dibujar su formulario. Va con lo que se guarda: si otra
    // persona lo cambió después, el servidor avisa en lugar de borrar su cambio.
    let stamp = detail.course.updated_at;
    el.innerHTML = coursePage(detail, options);
    bindPickers(el.querySelector('#course-form'));
    bindRowMenus(el);
    const markSection = bindSections(el, query.get('seccion') ?? '');

    // Vuelve a dibujar la ficha por partes: los datos del curso se quedan como están si hay algo escrito.
    const draw = (next = detail) => {
        detail = next;
        const changed = redraw(el, coursePage(detail, options), COURSE_PARTS);
        if (changed.includes('#course-data')) {
            stamp = detail.course.updated_at;
            bindPickers(el.querySelector('#course-form'));
        }
        for (const lessonId of uploads.keys()) paintUpload(lessonId);
        markSection();
    };
    const reload = reloader(el, () => Courses.find(id), draw);
    view = { id, el, draw, reload };
    for (const lessonId of uploads.keys()) paintUpload(lessonId);

    function openLesson(lesson) {
        const box = dialog(lessonForm(lesson, { canPrice: can('pricing') }), {
            wide: true,
            onStale: reload,
            onSubmit: async (data) => {
                if (lesson) await Lessons.update(lesson.id, { ...data, updated_at: lesson.updated_at });
                else await Lessons.create(id, data);
                toast(lesson ? tr('Clase guardada.', 'Lesson saved.') : tr('Clase agregada. Ábrela con «Editar» para adjuntar archivos o sube su video.', 'Lesson added. Open it with “Edit” to attach files, or upload its video.'));
                reload();
            }
        });
        if (lesson) bindLessonFiles(box, lesson, reload);
    }

    el.addEventListener('submit', async (event) => {
        const form = event.target;
        if (form.id !== 'course-form') return;
        event.preventDefault();
        // Pasar un Early Bird a otro estado borra su precio anticipado. Se avisa antes de guardar.
        const early = earlyPriceToday(detail.course);
        if (early !== null && form.elements.status.value !== 'presale'
            && !(await confirmAction(tr(`Se quitará el precio Early Bird de ${money(early)}. Solo el administrador puede volver a ponerlo.`, `The Early Bird price of ${money(early)} will be removed. Only an administrator can set it again.`), { label: tr('Guardar sin Early Bird', 'Save without Early Bird'), title: tr('¿Quitar el precio Early Bird?', 'Remove the Early Bird price?') }))) return;
        const saved = await submitForm(form, async (data) => { stamp = (await Courses.update(id, { ...data, updated_at: stamp })).updated_at; });
        if (!saved) return;
        toast(tr('Curso guardado.', 'Course saved.'));
        reload();
    });

    let moving = false;
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.id === 'add-lesson') return openLesson();
        if (button.id === 'delete-course') {
            // Con estudiantes no se puede borrar nunca: se dice antes y se ofrece lo que sí funciona.
            if (detail.enrollments) {
                if (await confirmAction(tr(`${plural(detail.enrollments, 'persona tiene', 'personas tienen')} este curso y perderían sus clases. Para dejar de venderlo, cambia su estado a «Archivado»: quienes ya lo tienen lo siguen viendo.`, `${plural(detail.enrollments, 'person has this course and would lose its lessons', 'people have this course and would lose its lessons')}. To stop selling it, change its status to “Archived”: anyone who already has it can still watch it.`), { label: tr('Ir a «Estado»', 'Go to “Status”'), danger: false, title: tr('Un curso con estudiantes no se borra', 'A course with students can’t be deleted') })) el.querySelector('#course-form [name="status"]').focus();
                return;
            }
            if (!(await confirmAction(tr(`Se borrará «${inLang(detail.course)}» con todas sus clases y videos. Si ya tiene ventas, el sistema te pedirá archivarlo.`, `“${inLang(detail.course)}” will be deleted with all its lessons and videos. If it already has sales, you’ll be asked to archive it instead.`), { label: tr('Borrar curso', 'Delete course'), title: tr('¿Borrar el curso?', 'Delete the course?') }))) return;
            return busy(button, async () => { await Courses.remove(id); toast(tr('Curso borrado.', 'Course deleted.')); goTo('#/cursos'); });
        }
        const lesson = detail.lessons.find((item) => item.id === button.closest('[data-id]')?.dataset.id);
        if (!lesson) return;
        if (button.matches('[data-edit]')) return openLesson(lesson);
        if (button.matches('[data-move]')) {
            // Un cambio de orden a la vez: el siguiente parte de la lista ya actualizada.
            if (moving) return;
            moving = true;
            const ids = detail.lessons.map((item) => item.id);
            const from = ids.indexOf(lesson.id);
            const to = from + Number(button.dataset.move);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            await busy(button, () => Lessons.reorder(id, ids));
            await reload(); // también si falló: otra persona pudo agregar o borrar una clase
            moving = false;
            return;
        }
        if (button.matches('[data-unvideo]')) {
            if (!(await confirmAction(tr(`Se quitará el video de «${inLang(lesson)}».`, `The video for “${inLang(lesson)}” will be removed.`), { label: tr('Quitar video', 'Remove video'), title: tr('¿Quitar el video?', 'Remove the video?') }))) return;
            return busy(button, async () => { await Lessons.removeVideo(lesson.id); toast(tr('Video quitado.', 'Video removed.')); reload(); });
        }
        if (button.matches('[data-delete]')) {
            if (!(await confirmAction(tr(`Se borrará la clase «${inLang(lesson)}» y su video. Las demás se renumeran.`, `The lesson “${inLang(lesson)}” and its video will be deleted. The other lessons will be renumbered.`), { label: tr('Borrar clase', 'Delete lesson'), title: tr('¿Borrar la clase?', 'Delete the lesson?') }))) return;
            return busy(button, async () => { await Lessons.remove(lesson.id); toast(tr('Clase borrada.', 'Lesson deleted.')); reload(); });
        }
    });
    el.addEventListener('change', (event) => {
        const input = event.target.closest('[data-upload]');
        const file = input?.files?.[0];
        const lesson = file && detail.lessons.find((item) => item.id === input.closest('[data-id]').dataset.id);
        if (lesson) uploadVideo(id, lesson, file);
    });
}

// Archivos de la clase dentro del diálogo: se suben o se quitan al momento y la lista se redibuja.
// `changed` actualiza la lista de clases, que muestra cuántos archivos tiene cada una.
function bindLessonFiles(box, lesson, changed) {
    const area = box.querySelector('#lesson-files').parentElement;
    const redrawFiles = (message) => {
        area.innerHTML = `<span class="adm-label">${tr('Archivos de la clase', 'Lesson files')}</span>${lessonFiles(lesson)}`;
        if (message) area.querySelector('#lesson-files-status').textContent = message;
        // El botón que se usó ya no existe: el cursor del teclado sigue en esta parte de la ventana.
        if (!box.contains(document.activeElement)) area.querySelector('[data-file-upload], [data-unfile]')?.focus();
    };
    const showError = (error) => (error?.status === 401 ? sessionEnded() : redrawFiles(error?.message ?? tr('No se pudo completar.', 'It could not be completed.')));
    area.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-file-upload]');
        const file = input?.files?.[0];
        if (!file) return;
        input.disabled = true;
        area.querySelector('#lesson-files-status').textContent = tr(`Subiendo «${file.name}»…`, `Uploading “${file.name}”…`);
        try {
            const saved = await Lessons.uploadFile(lesson.id, file);
            lesson.files = [...(lesson.files ?? []), saved];
            redrawFiles(tr(`«${saved.name}» quedó adjunto.`, `“${saved.name}” is now attached.`));
            changed();
        } catch (error) { showError(error); }
    });
    area.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-unfile]');
        if (!button) return;
        const fileId = button.closest('[data-file]').dataset.file;
        const name = lesson.files.find((item) => item.id === fileId)?.name ?? tr('el archivo', 'the file');
        // confirm() y no confirmAction: esta última reemplazaría el formulario de la clase.
        if (!(await confirmAction(tr(`Se quitará «${name}» de esta clase y ya no se podrá descargar.`, `“${name}” will be removed from this lesson and people won’t be able to download it anymore.`), { label: tr('Quitar archivo', 'Remove file'), title: tr('¿Quitar el archivo?', 'Remove the file?') }))) return;
        button.disabled = true;
        try {
            await Lessons.removeFile(lesson.id, fileId);
            lesson.files = lesson.files.filter((item) => item.id !== fileId);
            redrawFiles(tr(`Se quitó «${name}».`, `“${name}” was removed.`));
            changed();
        } catch (error) { showError(error); }
    });
}
