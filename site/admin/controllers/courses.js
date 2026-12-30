// Controlador de cursos y clases: lista, ficha, formularios, orden y subida de videos.
import { adminRead } from '../../js/addresses.js';
import { sessionEnded } from '../core/events.js';
import { atWork, toast, fail, busy, dialog, openWith, confirmAction, submitForm, redraw, reloader, goTo, startList, listHref, bindListSearch, bindFilters, bindRowMenus, bindSections } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { money, plural } from '../core/format.js';
import { Courses, Lessons, Schools, Media } from '../models/catalog.js';
import { can } from '../core/state.js';
import { environment } from '../../js/environment.js';
import { tr, inLang, lang } from '../core/language.js';
import { bindPickers } from './media.js';
import { loadDesk } from './team.js';
import * as students from './students.js';
import { bindLearning } from './learning.js';
import * as coursework from './coursework.js';
import { bindDragOrder } from '../core/drag-order.js';
import { keepDraft } from '../core/drafts.js';
import { bindAddress } from '../core/address.js';
import { formData } from '../core/ui.js';
import { thumbUrl } from '../../js/photos.js';
import { surveysPage } from '../views/surveys.js';
import { catalogCard, qualityQuestion } from '../views/course-aids.js';
import { lessonPreview, lessonViewer } from '../views/lesson-preview.js';
import { coursesPage, coursePage, copyCourseText, copyLessonText, newCourseForm, lessonForm, lessonFiles, lessonVideoUrl, earlyPriceToday, COURSE_FILTERS, COURSE_PARTS } from '../views/courses.js';

// Escuelas e imágenes que necesita el formulario del curso.
async function formOptions() {
    const [{ schools }, images, logos] = await Promise.all([Schools.all(), Media.images(), Media.logos()]);
    return { schools, images, logos, canPrice: can('pricing') };
}

export async function index({ el, query }) {
    startList(el, tr('Cursos y clases', 'Courses and lessons'));
    if (query.get('ver') === 'encuestas') { el.innerHTML = surveysPage(await Courses.surveys()); bindRowMenus(el); return; }
    const [courses, { schools }] = await Promise.all([Courses.all(), Schools.all()]);
    el.innerHTML = coursesPage({ courses, schools, filters: readFilters(query, COURSE_FILTERS), canPrice: can('pricing'), canNotify: can('notify') });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'cursos');
    bindPreview(el.querySelector('tbody'));
    const button = el.querySelector('#new-course');
    button.addEventListener('click', () => openWith(button, formOptions, openNewCourse));
    el.querySelector('tbody').addEventListener('click', (event) => {
        const copy = event.target.closest('[data-duplicate]');
        if (copy) duplicateCourse(copy, courses.find((course) => course.id === copy.closest('[data-course]').dataset.course));
    });
}

// Con servidor, la vista previa es un enlace normal. En la demostración los cursos viven en este navegador: antes se le deja el curso.
function bindPreview(el) {
    if (environment.backend) return;
    el.addEventListener('click', async (event) => {
        const link = event.target.closest('a[data-preview]');
        if (!link) return;
        event.preventDefault();
        try {
            const { DEMO_PREVIEW } = await import('../../js/course-preview.js');
            localStorage.setItem(DEMO_PREVIEW, JSON.stringify(await Courses.preview(link.dataset.preview)));
            open(link.href, '_blank');
        } catch (error) { fail(error); }
    });
}

async function duplicateCourse(button, course) {
    if (!(await confirmAction(copyCourseText(course, can('pricing')), { label: tr('Crear la copia', 'Create the copy'), danger: false, title: tr(`¿Duplicar «${inLang(course)}»?`, `Duplicate “${inLang(course)}”?`) }))) return;
    await busy(button, async () => {
        const { id } = await Courses.duplicate(course.id);
        toast(tr('Copia creada, en borrador. Arriba ves lo que le falta.', 'Copy created, as a draft. What’s missing is at the top.'));
        goTo(`#/courses/${id}`);
    });
}

// La tarjeta del catálogo sigue lo que se escribe. `course`: lo guardado, para los precios que esta cuenta solo ve.
function bindCard(form, course = {}) {
    const card = form?.querySelector('[data-catalog-card]');
    if (!card) return;
    const draw = () => { card.innerHTML = catalogCard({ price: course.price, early_price: course.early_price, ...formData(form) }, { src: form.elements.image.selectedOptions[0]?.dataset.src ?? '', lessons: Number(card.dataset.lessons) }); };
    form.addEventListener('input', draw);
    form.addEventListener('change', draw);
}

function openNewCourse(options) {
    const box = bindPickers(dialog(newCourseForm(options), {
        wide: true,
        onSubmit: async (data) => {
            const created = await Courses.create(data);
            toast(tr('Curso creado. Ahora agrega sus clases.', 'Course created. Now add its lessons.'));
            goTo(`#/courses/${created.id}`);
        }
    }));
    const form = box.querySelector('form');
    bindAddress(form);
    bindCard(form);
    keepDraft(form, { name: 'course:new' });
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
    // «#/courses/<id>/estudiantes»: sus estudiantes, con filtros propios.
    const [, , , place, taskId] = adminRead(location.hash).split('?')[0].split('/');
    if (place === 'estudiantes') return students.index({ el, id, query });
    // «#/courses/<id>/assignments/<tarea>»: el editor de una tarea, a página completa.
    if (place === 'tareas' && taskId) return coursework.editor({ el, id, taskId, query });
    // Los demás cursos solo hacen falta para saber si otro usa la misma portada: sin ellos, la ficha sale igual.
    const [first, form, courses] = await Promise.all([Courses.find(id), formOptions(), Courses.all().catch((error) => { if (error.status === 401) throw error; return []; })]);
    const options = { ...form, courses, canNotify: can('notify'), canWork: can('coursework'), canSee: can('users'), back: listHref('cursos') };
    let detail = first;
    // Fecha del último cambio que tenía el curso al dibujar su formulario. Va con lo que se guarda: si otra
    // persona lo cambió después, el servidor avisa en lugar de borrar su cambio.
    let stamp = detail.course.updated_at;
    el.innerHTML = coursePage(detail, options);
    const bindForm = () => {
        const form = el.querySelector('#course-form');
        bindPickers(form);
        bindCard(form, detail.course);
        keepDraft(form, { name: `course:${id}` });
    };
    bindForm();
    bindRowMenus(el);
    loadDesk(el.querySelector('#course-team > div'), { type: 'course', id, name: inLang(first.course) });
    const markSection = bindSections(el, query.get('seccion') ?? '');
    // Las tareas llegan aparte, como las notas del equipo. Su número en el índice se conserva al volver a dibujar la ficha.
    if (options.canWork) coursework.loadCourseWork(el.querySelector('#course-work > div'), first.course, (total) => { options.workCount = total; const count = el.querySelector('.adm-index [data-section="tareas"] .adm-count-soft'); if (count) count.textContent = total; });

    // Vuelve a dibujar la ficha por partes: los datos del curso se quedan como están si hay algo escrito.
    const draw = (next = detail) => {
        detail = next;
        const changed = redraw(el, coursePage(detail, options), COURSE_PARTS);
        if (changed.includes('#course-data')) {
            stamp = detail.course.updated_at;
            bindForm();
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
        const form = box.querySelector('form');
        keepDraft(form, { name: lesson ? `lesson:${lesson.id}` : `lesson:new:${id}` });
        bindLessonPreview(form, lesson);
        if (lesson) { bindLessonFiles(box, lesson, reload); bindLearning(box, lesson, reload); }
    }

    // ---- Como la verá el estudiante ----
    const videoOf = (lesson) => (lesson?.video_key ? { url: lessonVideoUrl(detail.course, lesson), poster: thumbUrl(detail.course.image) } : null);
    const seeOptions = (lesson, language) => ({ language, course: detail.course, video: videoOf(lesson), place: { number: lesson?.position ?? detail.lessons.length + 1, total: detail.lessons.length + (lesson ? 0 : 1) } });
    // En la ventana de la clase, con lo que se está escribiendo y todavía no se guarda.
    function bindLessonPreview(form, lesson) {
        const button = form.querySelector('[data-preview-lesson]');
        const area = form.querySelector('#lesson-preview');
        let language = lang();
        let shown = '';
        const draw = () => {
            if (area.hidden) return;
            const html = lessonPreview({ ...lesson, ...formData(form) }, seeOptions(lesson, language));
            if (html !== shown) area.innerHTML = shown = html;
        };
        button.addEventListener('click', () => {
            area.hidden = !area.hidden;
            button.setAttribute('aria-expanded', String(!area.hidden));
            button.textContent = area.hidden ? tr('Ver cómo queda', 'Preview') : tr('Ocultar vista previa', 'Hide preview');
            form.closest('dialog')?.classList.toggle('is-split', !area.hidden);
            draw();
            if (!area.hidden && area.getBoundingClientRect().top > innerHeight - 200) area.scrollIntoView({ block: 'start' });
        });
        area.addEventListener('click', (event) => {
            const choice = event.target.closest('[data-see-lang]');
            if (!choice) return;
            language = choice.dataset.seeLang;
            draw();
            area.querySelector(`[data-see-lang="${language}"]`).focus();
        });
        let waiting;
        form.addEventListener('input', () => { clearTimeout(waiting); waiting = setTimeout(draw, 250); });
        form.addEventListener('change', draw);
    }
    // Desde el menú de cada clase: una tras otra, sin abrir el formulario.
    function seeLesson(start) {
        let index = detail.lessons.indexOf(start);
        let language = lang();
        const box = dialog(lessonViewer(index, detail.lessons.length), { wide: true, guard: false });
        const draw = () => {
            const lesson = detail.lessons[index];
            box.querySelector('[data-see]').innerHTML = lessonPreview(lesson, seeOptions(lesson, language));
            for (const step of box.querySelectorAll('[data-see-step]')) step.disabled = !detail.lessons[index + Number(step.dataset.seeStep)];
        };
        box.querySelector('.see-viewer').addEventListener('click', (event) => {
            const button = event.target.closest('button');
            if (button?.matches('[data-see-step]')) { index += Number(button.dataset.seeStep); draw(); box.scrollTop = 0; if (button.disabled) box.querySelector('[data-see-step]:not([disabled])')?.focus(); }
            if (button?.matches('[data-see-lang]')) { language = button.dataset.seeLang; draw(); box.querySelector(`[data-see-lang="${language}"]`).focus(); }
            if (button?.matches('[data-see-edit]')) openLesson(detail.lessons[index]);
        });
        draw();
    }

    // Un cambio de orden a la vez: el siguiente parte de la lista ya actualizada.
    let moving = false;
    async function reorder(ids, button = null) {
        if (moving) return;
        moving = true;
        const save = () => Lessons.reorder(id, ids);
        await (button ? busy(button, save) : save().catch(fail));
        await reload(); // también si falló: otra persona pudo agregar o borrar una clase
        moving = false;
    }
    bindDragOrder(el, { list: '#lesson-list', item: '.adm-lesson', onDrop: (ids) => reorder(ids) });

    el.addEventListener('submit', async (event) => {
        const form = event.target;
        if (form.id !== 'course-form') return;
        event.preventDefault();
        // Pasar un Early Bird a otro estado borra su precio anticipado. Se avisa antes de guardar.
        const early = earlyPriceToday(detail.course);
        if (early !== null && form.elements.status.value !== 'presale'
            && !(await confirmAction(tr(`Se quitará el precio Early Bird de ${money(early)}. Solo el administrador puede volver a ponerlo.`, `The Early Bird price of ${money(early)} will be removed. Only an administrator can set it again.`), { label: tr('Guardar sin Early Bird', 'Save without Early Bird'), title: tr('¿Quitar el precio Early Bird?', 'Remove the Early Bird price?') }))) return;
        // Pasarlo a «Disponible» con algo pendiente: se dice qué falta y decide la persona.
        const pending = form.elements.status.value === 'published' && detail.course.status !== 'published' && detail.lessons.length ? qualityQuestion({ ...detail.course, ...formData(form) }, detail.lessons) : '';
        if (pending && !(await confirmAction(pending, { label: tr('Publicar', 'Publish'), danger: false, title: tr('Revisión de calidad', 'Quality review') }))) return toast(tr('No se hizo ningún cambio.', 'No changes were made.'), false, 'info');
        const saved = await submitForm(form, async (data) => { stamp = (await Courses.update(id, { ...data, updated_at: stamp })).updated_at; });
        if (!saved) return;
        toast(tr('Curso guardado.', 'Course saved.'));
        reload();
    });

    bindPreview(el);
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.id === 'add-lesson') return openLesson();
        if (button.id === 'duplicate-course') return duplicateCourse(button, detail.course);
        if (button.id === 'delete-course') {
            // Con estudiantes no se puede borrar nunca: se dice antes y se ofrece lo que sí funciona.
            if (detail.enrollments) {
                if (await confirmAction(tr(`${plural(detail.enrollments, 'persona tiene', 'personas tienen')} este curso y perderían sus clases. Para dejar de venderlo, cambia su estado a «Archivado»: quienes ya lo tienen lo siguen viendo.`, `${plural(detail.enrollments, 'person has this course and would lose its lessons', 'people have this course and would lose its lessons')}. To stop selling it, change its status to “Archived”: anyone who already has it can still watch it.`), { label: tr('Ir a «Estado»', 'Go to “Status”'), danger: false, title: tr('Un curso con estudiantes no se borra', 'A course with students can’t be deleted') })) el.querySelector('#course-form [name="status"]').focus();
                return;
            }
            if (!(await confirmAction(tr(`Se borrará «${inLang(detail.course)}» con todas sus clases y videos. Si ya tiene ventas, el sistema te pedirá archivarlo.`, `“${inLang(detail.course)}” will be deleted with all its lessons and videos. If it already has sales, you’ll be asked to archive it instead.`), { label: tr('Borrar curso', 'Delete course'), title: tr('¿Borrar el curso?', 'Delete the course?') }))) return;
            return busy(button, async () => { await Courses.remove(id); toast(tr('Curso borrado.', 'Course deleted.')); goTo('#/courses'); });
        }
        const lesson = detail.lessons.find((item) => item.id === button.closest('[data-id]')?.dataset.id);
        if (!lesson) return;
        if (button.matches('[data-edit]')) return openLesson(lesson);
        if (button.matches('[data-move]')) {
            const ids = detail.lessons.map((item) => item.id);
            const from = ids.indexOf(lesson.id);
            const to = from + Number(button.dataset.move);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            return reorder(ids, button);
        }
        if (button.matches('[data-see-lesson]')) return seeLesson(lesson);
        if (button.matches('[data-duplicate-lesson]')) {
            if (!(await confirmAction(copyLessonText(detail.course), { label: tr('Crear la copia', 'Create the copy'), danger: false, title: tr(`¿Duplicar «${inLang(lesson)}»?`, `Duplicate “${inLang(lesson)}”?`) }))) return;
            return busy(button, async () => { await Lessons.duplicate(lesson.id); toast(tr('Clase duplicada, al final del curso.', 'Lesson duplicated, at the end of the course.')); reload(); });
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
        const ready = atWork(button);
        try {
            await Lessons.removeFile(lesson.id, fileId);
            lesson.files = lesson.files.filter((item) => item.id !== fileId);
            redrawFiles(tr(`Se quitó «${name}».`, `“${name}” was removed.`));
            changed();
        } catch (error) { showError(error); } finally { ready(); }
    });
}
