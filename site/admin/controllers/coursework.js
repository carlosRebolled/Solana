// Controlador de las tareas de un curso: el bloque de la ficha del curso y el editor a página completa.
import { ask } from '../../js/ask.js';
import { hasQuestions, gradeAnswers, cleanAnswers, cleanQuestions, KINDS, LIMITS, schoolDay, totalPoints } from '../../js/coursework-rules.js';
import { courseState, plural } from '../core/format.js';
import { bindDragOrder } from '../core/drag-order.js';
import { keepDraft, renameDraft } from '../core/drafts.js';
import { blankQuestion, copyQuestion, looksSpanish, readQuestions, splitCopies, untranslated, workTexts } from '../core/question-text.js';
import { bindRowMenus, busy, confirmAction, dialog, fail, goTo, keepAddress, sheet, submitForm, toast, trackForms } from '../core/ui.js';
import { sessionEnded } from '../core/events.js';
import { inLang, lang, tr } from '../core/language.js';
import { Courses } from '../models/catalog.js';
import { Assignments } from '../models/coursework.js';
import { blankWork, courseWorkBlock, editorFoot, editorHead, editorLink, editorPage, languageBar, missingOf, MODES, pasteExample, pasteForm, pasteResult, previewBox, previewSheet, questionMarks, questionTitle, questionsPart, rubricPart, rubricTotal, statusPart, textsPart, typesOfGroups } from '../views/coursework.js';

const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));

// ---------- Antes de algo que afecta a estudiantes ----------

// Publicar: dice cuántas personas la verán y ofrece avisarles. Devuelve null (no), 'publish' o 'notify'.
// `open`: si las clases del curso ya están abiertas; `lacks`: textos en un solo idioma, si se sabe.
export function askPublish({ students, open = true, lacks = 0 }) {
    const who = !students ? tr('Todavía nadie tiene este curso. La verá cada persona que lo obtenga.', 'Nobody has this course yet. Everyone who gets it will see this.')
        : open ? tr(`${people(students)} ${students === 1 ? 'tiene' : 'tienen'} este curso y la ${students === 1 ? 'verá' : 'verán'} en su campus desde ahora.`, `${people(students)} ${students === 1 ? 'has' : 'have'} this course and will see it in the campus from now on.`)
            : tr(`${people(students)} ${students === 1 ? 'tiene' : 'tienen'} este curso y la ${students === 1 ? 'verá' : 'verán'} cuando abra.`, `${people(students)} ${students === 1 ? 'has' : 'have'} this course and will see it when it opens.`);
    const words = lacks ? ` ${tr(`${lacks === 1 ? '1 texto está' : `${lacks} textos están`} en un solo idioma y ${lacks === 1 ? 'saldrá' : 'saldrán'} igual en los dos.`, `${lacks === 1 ? '1 text is' : `${lacks} texts are`} in one language only and will look the same in both.`)}` : '';
    return ask({
        title: tr('¿Publicar la tarea?', 'Publish the assignment?'), text: who + words,
        options: students && open ? [{ value: 'publish', label: tr('Publicar sin avisar', 'Publish quietly'), tone: 'quiet' }, { value: 'notify', label: tr('Publicar y avisar', 'Publish and notify') }] : [{ value: 'publish', label: tr('Publicar', 'Publish') }]
    });
}
const published = (announced, asked) => (announced ? tr(`Tarea publicada. Le avisamos a ${people(announced)} en su campus.`, `Assignment published. We notified ${people(announced)} in the campus.`) : asked ? tr('Tarea publicada. Ya se había avisado antes: no se repite el aviso.', 'Assignment published. People had already been notified, so no new notice was sent.') : tr('Tarea publicada.', 'Assignment published.'));

// Dejar de recibir entregas: archivar o volver a borrador.
const askClose = (status, students, title) => confirmAction(
    `${students ? tr(`${people(students)} ${students === 1 ? 'tiene' : 'tienen'} este curso y ya no ${students === 1 ? 'podrá' : 'podrán'} entregarla.`, `${people(students)} ${students === 1 ? 'has' : 'have'} this course and won’t be able to hand it in anymore.`) : tr('Hoy nadie tiene este curso.', 'Nobody has this course today.')} ${tr('Lo que ya se entregó se conserva y se puede calificar.', 'What was already handed in is kept and can still be graded.')}`,
    status === 'archived' ? { label: tr('Archivar', 'Archive'), danger: false, title: tr(`¿Archivar «${title}»?`, `Archive “${title}”?`) } : { label: tr('Pasar a borrador', 'Move back to draft'), danger: false, title: tr(`¿Pasar «${title}» a borrador?`, `Move “${title}” back to draft?`) }
);
const askDelete = (title) => confirmAction(tr(`Se borrará «${title}» con sus preguntas. No se puede deshacer.`, `“${title}” will be deleted with its questions. This can’t be undone.`), { label: tr('Borrar tarea', 'Delete assignment'), title: tr('¿Borrar la tarea?', 'Delete the assignment?') });

// ---------- Bloque en la ficha del curso ----------

// `box`: la sección vacía de la ficha. `course`: el curso, para saber si está abierto. `counted(total)`: el número del índice.
export async function loadCourseWork(box, course, counted = () => {}) {
    let data = null;
    const load = async () => {
        try { data = await Assignments.inCourse(course.id); } catch (error) { if (error.status === 401) return sessionEnded(); box.innerHTML = courseWorkBlock(null, course.id, error.message); return undefined; }
        if (!box.isConnected) return undefined;
        box.innerHTML = courseWorkBlock(data, course.id);
        return counted(data.assignments.length);
    };
    // `goals`: dónde queda el teclado después: el mismo botón o, si la tarea llegó a la orilla, el otro.
    const reorder = async (ids, goals = []) => {
        try { await Assignments.reorder(course.id, ids); } catch (error) { fail(error); }
        await load();
        goals.map((goal) => box.querySelector(goal)).find(Boolean)?.focus({ preventScroll: true });
    };
    bindRowMenus(box);
    bindDragOrder(box, { list: '[data-work-list]', item: '.work-row', onDrop: (ids) => reorder(ids) });
    box.addEventListener('click', async ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        if ('workRetry' in button.dataset) return load();
        const work = data?.assignments.find((item) => item.id === button.closest('[data-id]')?.dataset.id);
        if (!work) return;
        const title = inLang(work);
        if (button.dataset.shift) {
            const ids = data.assignments.map((item) => item.id);
            const from = ids.indexOf(work.id);
            const to = from + Number(button.dataset.shift);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            for (const other of box.querySelectorAll('[data-shift]')) other.disabled = true;
            const row = `[data-id="${CSS.escape(work.id)}"]`;
            return reorder(ids, [`${row} [data-shift="${button.dataset.shift}"]:not([disabled])`, `${row} [data-shift]:not([disabled])`]);
        }
        const act = button.dataset.work;
        const run = (action) => busy(button, async () => { try { await action(); } finally { await load(); } });
        if (act === 'publish') {
            const answer = await askPublish({ students: data.students, open: courseState(course) === 'published' });
            if (!answer) return undefined;
            return busy(button, async () => {
                try {
                    const { announced } = await Assignments.update(work.id, { status: 'published', updated_at: work.updated_at }, { announce: answer === 'notify' });
                    toast(published(announced, answer === 'notify'));
                    await load();
                } catch (error) {
                    if (!error.details?.reason) throw error;
                    // Le falta algo: el editor dice qué y lleva ahí.
                    toast(tr(`Todavía no se puede publicar. ${error.message}`, `It can’t be published yet. ${error.message}`), true);
                    location.hash = editorLink(work.course_id, work.id);
                }
            });
        }
        if (act === 'archive' || act === 'draft') {
            const status = act === 'archive' ? 'archived' : 'draft';
            if (work.status === 'published' && !(await askClose(status, data.students, title))) return undefined;
            return run(async () => { await Assignments.update(work.id, { status, updated_at: work.updated_at }); toast(act === 'archive' ? tr('Tarea archivada.', 'Assignment archived.') : tr('La tarea volvió a borrador.', 'The assignment is a draft again.')); });
        }
        if (act === 'duplicate') return run(async () => { await Assignments.duplicate(work.id); toast(tr('Copia creada al final de la lista, en borrador.', 'Copy created at the end of the list, as a draft.')); });
        if (act === 'delete' && await askDelete(title)) return run(async () => { await Assignments.remove(work.id); toast(tr('Tarea borrada.', 'Assignment deleted.')); });
        return undefined;
    });
    await load();
}

// ---------- Editor ----------

// En qué idioma se escribe: se recuerda en este navegador. La primera vez, el del panel.
const MODE = 'solara-work-language';
const savedMode = () => { try { const mode = localStorage.getItem(MODE); return MODES.some(([key]) => key === mode) ? mode : lang(); } catch { return lang(); } };

// «#/courses/<curso>/assignments/<id>» o «…/assignments/new?type=quiz».
export async function editor({ el, id: courseId, taskId, query }) {
    let work;
    let updatedAt = null;
    if (taskId === 'nueva') work = blankWork(KINDS.includes(query.get('tipo')) ? query.get('tipo') : 'quiz');
    else {
        const { assignment } = await Assignments.find(taskId);
        updatedAt = assignment.updated_at;
        work = splitCopies({ ...assignment, questions: assignment.questions.map((question) => ({ ...blankQuestion(question.type, assignment.kind), ...question, options: question.options?.length ? question.options : blankQuestion().options })) });
        courseId = assignment.course_id;
        keepAddress(editorLink(courseId, taskId));
    }
    const { course, lessons, enrollments: students } = await Courses.find(courseId);
    if (!el.isConnected) return;
    const open = courseState(course) === 'published';
    let mode = savedMode();
    let removed = null; // la última pregunta que se quitó, para «Deshacer»
    // Las tarjetas abiertas. Una sola pregunta se ve abierta; con más, primero la lista entera.
    const opened = new Set(work.questions.length === 1 ? [work.questions[0].id] : []);
    el.innerHTML = editorPage(work, { course, lessons, students, open, mode, opened });
    const form = el.querySelector('#work-form');
    const part = (selector) => el.querySelector(selector);
    const card = (questionId) => form.querySelector(`.work-q[data-id="${CSS.escape(questionId)}"]`);

    // Lo que se manda al guardar: los datos de la tarea, sin las cuentas que trae el servidor.
    const payload = () => {
        const { id, course_id: course, course_title: title, course_title_en: titleEn, delivered, drafts, lesson, position, points, questions_version: version, published_at: at, created_at: created, updated_at: changed, ...data } = work;
        return data;
    };
    // Lo escrito en los textos y en las tarjetas viaja en un campo oculto: así el panel sabe si hay algo sin guardar.
    const keep = () => { const { status, ...data } = payload(); form.elements.questions.value = JSON.stringify(data); };
    keep();
    trackForms(el);
    const refresh = () => {
        keep();
        part('#work-langs').innerHTML = languageBar(work, mode);
        part('#work-status').innerHTML = statusPart(work, { students, open });
        const size = part('[data-q-size]');
        if (size) size.textContent = `${plural(work.questions.length, ...tr(['pregunta', 'preguntas'], ['question', 'questions']))}${work.kind === 'quiz' ? ` · ${plural(totalPoints(work.questions), ...tr(['punto', 'puntos'], ['point', 'points']))}` : ''}`;
    };
    // Cambió algo que no se escribió en un campo (una pregunta nueva, el orden): cuenta igual como cambio sin guardar.
    const touched = () => { refresh(); form.dispatchEvent(new Event('change', { bubbles: true })); };
    const drawQuestions = (goal) => { part('#work-body').innerHTML = questionsPart(work, mode, opened, removed?.question); if (goal) { const to = [goal].flat().map(part).find(Boolean); to?.focus({ preventScroll: true }); to?.closest('.work-q')?.scrollIntoView({ block: 'nearest' }); } };
    const inCard = (question, selector) => `.work-q[data-id="${CSS.escape(question.id)}"] ${selector}`;
    const first = (question) => inCard(question, '.work-q-body [data-text^="text_"]');

    function add(questions) {
        const room = LIMITS.questions - work.questions.length;
        const added = questions.slice(0, room);
        work.questions.push(...added);
        opened.clear();
        removed = null;
        if (added.length === 1) opened.add(added[0].id);
        drawQuestions(added.length === 1 ? first(added[0]) : null);
        touched();
        return added.length;
    }
    // Lo que se escribe en una tarjeta. `target` lleva en qué dato va (data-text, data-points…).
    function writeQuestion(question, target) {
        const data = target.dataset;
        if (data.text) { const row = data.option ? question.options.find((option) => option.id === data.option) : question; row[data.text] = target.value; }
        else if ('accepted' in data) question.accepted = target.value.split('\n').map((line) => line.trim()).filter(Boolean);
        else if ('points' in data) question.points = Math.min(LIMITS.points, Math.max(0, Number(target.value) || 0));
        else if ('required' in data) question.required = target.checked;
        else if (data.bool) question.answer = data.bool === 'true';
        else if (data.right) for (const option of question.options) { if (option.id === data.right) option.correct = target.checked; else if (question.type === 'single') option.correct = false; }
        const box = card(question.id);
        box.querySelector('[data-q-title]').innerHTML = questionTitle(question);
        box.querySelector('[data-q-marks]').innerHTML = questionMarks(question, work.kind);
    }
    // Un campo vacío muestra en gris lo que dice el mismo texto en el otro idioma: también al borrarlo o al escribir el otro.
    function twin(input) {
        const question = work.questions.find((item) => item.id === input.closest('.work-q')?.dataset.id);
        const row = input.dataset.option ? question.options.find((option) => option.id === input.dataset.option) : question ?? work;
        const key = input.dataset.text.slice(0, -3);
        const around = input.closest('[data-option-row], .work-pair');
        for (const language of ['es', 'en']) {
            const box = around.querySelector(`[data-text="${key}_${language}"]`);
            if (!box) continue;
            box.dataset.hint ??= box.closest('.is-pending') || (input.dataset.option && row[`${key}_${language === 'es' ? 'en' : 'es'}`] === box.placeholder) ? '' : box.placeholder;
            const other = row[`${key}_${language === 'es' ? 'en' : 'es'}`] ?? '';
            box.placeholder = other || box.dataset.hint;
            box.closest('.adm-field')?.classList.toggle('is-pending', !box.value && Boolean(other));
        }
    }
    const NUMBERS = ['attempts', 'pass_grade', 'due_days'];
    function write(event) {
        const { target } = event;
        if (!target.closest || target.type === 'hidden' || target === form) return;
        const criterion = work.rubric?.find((item) => item.id === target.closest('[data-criterion]')?.dataset.criterion);
        if (criterion) {
            criterion[target.dataset.rubricKey] = target.type === 'number' ? Number(target.value) || '' : target.value;
            part('[data-rubric-total]').textContent = rubricTotal(work.rubric);
            return refresh();
        }
        const question = work.questions.find((item) => item.id === target.closest('.work-q')?.dataset.id);
        if (question && !('type' in target.dataset)) writeQuestion(question, target);
        else if (target.dataset.filesOf) work.file_types = typesOfGroups([...form.querySelectorAll('[data-files-of]:checked')].map((input) => input.dataset.filesOf));
        else if (target.name in work) {
            work[target.name] = target.type === 'checkbox' ? target.checked : NUMBERS.includes(target.name) ? Number(target.value) || null : ['lesson_id', 'due_on'].includes(target.name) ? target.value || null : target.value;
            for (const box of form.querySelectorAll('[data-when]')) box.hidden = box.dataset.when !== work.due_kind;
            form.querySelector('[data-late]').hidden = work.due_kind === 'none';
            const files = form.querySelector('[data-files]');
            if (files) files.hidden = !work.allow_files;
        }
        if (target.dataset.text) twin(target);
        refresh();
    }
    form.addEventListener('input', write);
    form.addEventListener('change', (event) => {
        const { target } = event;
        if (!('type' in (target.dataset ?? {}))) return;
        const question = work.questions.find((item) => item.id === target.closest('.work-q').dataset.id);
        question.type = target.value;
        // De «varias correctas» a una: queda la primera.
        if (question.type === 'single') { const right = question.options.findIndex((option) => option.correct); question.options.forEach((option, index) => { option.correct = index === right; }); }
        drawQuestions(inCard(question, '[data-type]'));
        touched();
    });

    function setMode(next) {
        mode = next;
        try { localStorage.setItem(MODE, mode); } catch { /* sin almacenamiento, vale para esta página */ }
        part('#work-texts').innerHTML = textsPart(work, mode);
        if (hasQuestions(work.kind)) drawQuestions();
        refresh();
        part(`[data-mode="${mode}"]`).focus({ preventScroll: true });
    }
    const move = (from, to) => { const [question] = work.questions.splice(from, 1); work.questions.splice(to, 0, question); };
    function addOption(question) {
        const option = blankQuestion().options[0];
        question.options.push(option);
        drawQuestions(inCard(question, `[data-option="${option.id}"]`));
        touched();
    }
    // Lleva a lo que falta: abre la pregunta o pone el cursor en el campo.
    function go({ go: goal, question: number }) {
        const question = work.questions[number - 1];
        if (question) { opened.add(question.id); drawQuestions(first(question)); return card(question.id).scrollIntoView({ block: 'center' }); }
        const field = goal === 'questions' ? part('[data-add]') : form.querySelector(`[name="${goal}"], [name="${goal}_${mode === 'both' ? 'en' : mode}"]`);
        field?.scrollIntoView({ block: 'center' });
        return field?.focus({ preventScroll: true });
    }

    bindDragOrder(form, { list: '.work-qs', item: '.work-q', onDrop: (ids) => { work.questions.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); drawQuestions(); touched(); } });
    form.addEventListener('click', ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        const data = button.dataset;
        const at = work.questions.findIndex((item) => item.id === button.closest('.work-q')?.dataset.id);
        const question = work.questions[at];
        if (data.mode) return setMode(data.mode);
        if (data.go) return go({ go: data.go, question: Number(data.goQuestion) || null });
        if ('criterionAdd' in data) { work.rubric = [...(work.rubric ?? []), { id: `n${Date.now().toString(36)}`, text_en: '', text_es: '', points: 10 }]; part('#work-rubric').innerHTML = rubricPart(work); part('#work-rubric li:last-child input').focus(); return touched(); }
        if ('criterionOff' in data) { const gone = button.closest('li').dataset.criterion; work.rubric = work.rubric.filter((item) => item.id !== gone); part('#work-rubric').innerHTML = rubricPart(work); part('[data-criterion-add]').focus(); return touched(); }
        if (data.add) return add([blankQuestion(data.add, work.kind)]);
        if ('paste' in data) return openPaste();
        if ('preview' in data) return openPreview();
        if ('publish' in data) return publish(button);
        if (data.fold) { if (data.fold === 'open') for (const item of work.questions) opened.add(item.id); else opened.clear(); return drawQuestions('[data-fold]'); }
        if ('undo' in data) { const back = removed; removed = null; work.questions.splice(back.at, 0, back.question); drawQuestions(inCard(back.question, '[data-toggle]')); return touched(); }
        if (!question) return undefined;
        if ('toggle' in data) { if (opened.has(question.id)) opened.delete(question.id); else opened.add(question.id); return drawQuestions(inCard(question, '[data-toggle]')); }
        if (data.shift) { move(at, at + Number(data.shift)); drawQuestions([`[data-shift="${data.shift}"]:not([disabled])`, '[data-shift]:not([disabled])'].map((selector) => inCard(question, selector))); return touched(); }
        if ('copyQ' in data) { const copy = copyQuestion(question); work.questions.splice(at + 1, 0, copy); opened.clear(); opened.add(copy.id); drawQuestions(first(copy)); return touched(); }
        if ('addOption' in data) return addOption(question);
        if (data.unoption) { const gone = question.options.findIndex((option) => option.id === data.unoption); question.options.splice(gone, 1); drawQuestions(inCard(question, `[data-option="${question.options[Math.max(0, gone - 1)].id}"]`)); return touched(); }
        if ('removeQ' in data) {
            work.questions.splice(at, 1);
            removed = inLang(question, 'text') ? { question, at } : null; // sin nada escrito no hay qué recuperar
            const near = work.questions[Math.min(at, work.questions.length - 1)];
            drawQuestions(near ? inCard(near, '[data-toggle]') : '[data-add]');
            return touched();
        }
        return undefined;
    });
    // Enter no envía el formulario: en una opción pasa a la siguiente (o crea otra) y con Ctrl agrega una pregunta del mismo tipo.
    form.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        const question = work.questions.find((item) => item.id === event.target.closest('.work-q')?.dataset.id);
        if ((event.ctrlKey || event.metaKey) && question) { event.preventDefault(); if (work.questions.length < LIMITS.questions) add([blankQuestion(question.type, work.kind)]); return; }
        if (event.target.tagName !== 'INPUT') return;
        event.preventDefault();
        const { option } = event.target.dataset;
        if (!option) return;
        const next = question.options[question.options.findIndex((item) => item.id === option) + 1];
        if (next) card(question.id).querySelector(`[data-option="${CSS.escape(next.id)}"][data-text="${event.target.dataset.text}"]`)?.focus();
        else if (event.target.value.trim() && question.options.length < LIMITS.options) addOption(question);
    });

    function openPaste() {
        const room = LIMITS.questions - work.questions.length;
        const read = (text) => readQuestions(text, work.kind, mode === 'both' ? (looksSpanish(text) ? 'es' : 'en') : mode);
        const box = sheet(pasteForm(work.kind), {
            wide: true,
            onSubmit: async ({ text }) => {
                const questions = read(text);
                if (!questions.length) throw Object.assign(new Error(tr('Pega al menos una pregunta.', 'Paste at least one question.')), { details: { field: 'text' } });
                const total = add(questions);
                toast(tr(`${plural(total, 'pregunta agregada', 'preguntas agregadas')}. Falta guardar.`, `${plural(total, 'question', 'questions')} added. Remember to save.`));
            }
        });
        const input = box.querySelector('[name="text"]');
        const paint = () => { box.querySelector('[data-found]').innerHTML = pasteResult(read(input.value), work.kind, room); };
        input.addEventListener('input', paint);
        box.querySelector('[data-example]').addEventListener('click', () => { input.value = pasteExample(work.kind); input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); });
        paint();
    }

    function openPreview() {
        const box = dialog(previewBox(work), { wide: true, guard: false });
        const area = box.querySelector('[data-sheet]');
        const questions = cleanQuestions(work.questions, work.kind);
        let language = lang();
        let answers = {};
        let checked = null;
        const draw = () => { area.innerHTML = previewSheet(work, { language, answers, checked, lessons }); };
        const read = () => {
            const given = {};
            for (const question of questions) {
                const inputs = [...area.querySelectorAll(`[name="v-${CSS.escape(question.id)}"]`)];
                const on = inputs.filter((input) => input.checked).map((input) => input.value);
                given[question.id] = question.type === 'multiple' ? on : question.type === 'single' ? on[0] : question.type === 'boolean' ? (on[0] ? on[0] === 'true' : undefined) : question.type === 'scale' ? Number(on[0]) : inputs[0]?.value;
            }
            answers = cleanAnswers(questions, given);
        };
        area.addEventListener('submit', (event) => event.preventDefault());
        // Al cambiar una respuesta, el resultado anterior ya no vale.
        area.addEventListener('change', () => { read(); if (checked) { checked = null; draw(); } });
        box.querySelector('[data-see]').parentElement.addEventListener('click', ({ target }) => {
            const button = target.closest('[data-see]');
            if (!button) return;
            read();
            language = button.dataset.see;
            for (const other of box.querySelectorAll('[data-see]')) other.setAttribute('aria-pressed', String(other === button));
            draw();
        });
        box.querySelector('[data-check]')?.addEventListener('click', () => { read(); checked = gradeAnswers(questions, answers); draw(); area.querySelector('.work-grade').scrollIntoView({ block: 'nearest' }); });
        draw();
    }

    // Lo escrito queda en este navegador hasta guardar. Al recuperarlo se vuelven a dibujar los textos, las preguntas y los ajustes.
    const draftName = () => (work.id ? `work:${work.id}` : `work:new:${course.id}:${work.kind}`);
    keepDraft(form, {
        name: draftName(), read: () => ({ questions: form.elements.questions.value }), label: work.id ? tr('la tarea', 'the assignment') : '',
        restore: ({ questions }) => {
            if (!questions) return;
            Object.assign(work, splitCopies(JSON.parse(questions)));
            removed = null;
            const page = document.createElement('div');
            page.innerHTML = editorPage(work, { course, lessons, students, open, mode, opened });
            for (const id of ['#work-texts', '#work-body', '#work-settings']) part(id).innerHTML = page.querySelector(id).innerHTML;
            touched();
        }
    });

    // ---------- Guardar ----------

    // Guarda la tarea con su estado (o con otro, para publicar) y deja la página al día sin volver a dibujarla.
    const save = async (status = work.status, announce = false) => {
        const missing = missingOf({ ...work, status });
        const [blocking] = status === 'published' ? missing : missing.filter((item) => item.go === 'title');
        if (blocking) { go(blocking); throw Object.assign(new Error(blocking.text), { details: {} }); }
        const saved = work.id ? await Assignments.update(work.id, { ...payload(), status, updated_at: updatedAt }, { announce }) : await Assignments.create(course.id, { ...payload(), status }, { announce });
        updatedAt = saved.updated_at;
        work = Object.assign(work, { status, id: work.id ?? saved.id });
        part('#work-head').innerHTML = editorHead(work, course);
        const note = part('.work-foot > .adm-draft-note');
        part('.work-foot').innerHTML = editorFoot(work);
        if (note) part('.work-foot').prepend(note);
        renameDraft(form, draftName());
        refresh();
        keepAddress(editorLink(course.id, work.id));
        return saved;
    };
    // Con la fecha ya pasada y sin recibir tardías, publicada deja de recibir entregas: se dice antes a cuántas personas.
    const closes = () => work.status === 'published' && work.due_kind === 'date' && work.due_on && work.due_on < schoolDay() && !work.accept_late;
    let wasClosed = closes();
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (closes() && !wasClosed && students && !(await confirmAction(tr(`Con esa fecha, ${people(students)} ya no ${students === 1 ? 'podrá' : 'podrán'} entregarla.`, `With that date, ${people(students)} won’t be able to hand it in anymore.`), { title: tr('La fecha ya pasó', 'That date has passed'), label: tr('Guardar así', 'Save anyway'), danger: false }))) return;
        if (await submitForm(form, () => save())) { wasClosed = closes(); toast(work.status === 'published' ? tr('Cambios guardados. Ya se ven en el campus.', 'Changes saved. They’re live in the campus.') : tr('Guardado.', 'Saved.')); }
    });
    async function publish(button) {
        const [blocking] = missingOf(work);
        if (blocking) { form.querySelector('.work-foot .adm-error').textContent = tr(`Antes de publicar: ${blocking.text}`, `Before publishing: ${blocking.text}`); return go(blocking); }
        const lacks = untranslated(workTexts(work));
        const answer = await askPublish({ students, open, lacks: lacks.es + lacks.en });
        if (!answer) return undefined;
        return submitForm(form, async () => toast(published((await save('published', answer === 'notify')).announced, answer === 'notify')), button);
    }
    bindRowMenus(el);
    part('#work-head').addEventListener('click', async ({ target }) => {
        const button = target.closest('[data-act]');
        if (!button) return;
        const { act } = button.dataset;
        const title = inLang(work);
        if (act === 'delete') { if (await askDelete(title)) busy(button, async () => { await Assignments.remove(work.id); toast(tr('Tarea borrada.', 'Assignment deleted.')); goTo(`#/courses/${encodeURIComponent(course.id)}?section=assignments`); }); return; }
        if (act === 'duplicate') { busy(button, async () => { const copy = await Assignments.duplicate(work.id); toast(tr('Copia creada, en borrador.', 'Copy created, as a draft.')); location.hash = editorLink(course.id, copy.id); }); return; }
        const status = act === 'archive' ? 'archived' : 'draft';
        if (work.status === 'published' && !(await askClose(status, students, title))) return;
        if (await submitForm(form, () => save(status))) toast(act === 'archive' ? tr('Tarea archivada.', 'Assignment archived.') : tr('La tarea volvió a borrador.', 'The assignment is a draft again.'));
    });
}
