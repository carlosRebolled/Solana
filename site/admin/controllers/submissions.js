// Controlador de «Entregas»: la cola, la ficha con su calificación y el número del menú.
import { environment } from '../../js/environment.js';
import { readFilters } from '../core/filters.js';
import { can } from '../core/state.js';
import { bindFilters, bindRowMenus, busy, dialog, forgetChanges, listHref, startList, submitForm, toast, trackForms } from '../core/ui.js';
import { tr } from '../core/language.js';
import { Courses } from '../models/catalog.js';
import { Assignments, Submissions } from '../models/coursework.js';
import { exportUrl } from '../models/site.js';
import { gradeSoFar, photoBox, QUEUE_FILTERS, queuePage, queueQuery, quizTotal, rubricLine, reviewLink, reviewPage } from '../views/submissions.js';
import { gradeRubric } from '../../js/coursework-rules.js';

// ---------- El número del menú ----------

let onCount = () => {};
let asked = 0;
let live = false;
export const countSubmissions = (total) => { asked = Date.now(); onCount(total); };
async function recount() {
    if (!can('coursework')) return null;
    asked = Date.now();
    try { const { pending } = await Submissions.waiting(); onCount(pending); return pending; } catch { return null; /* sin el número, el menú funciona igual */ }
}
// `listener` recibe cuántas esperan. Se vuelve a preguntar al regresar a la pestaña, como mucho una vez por minuto. En la
// demostración, el campus abierto en otra pestaña avisa al momento.
export function watchSubmissions(listener) {
    onCount = listener;
    if (!live) {
        live = true;
        document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - asked > 60_000) recount(); });
        Submissions.onOtherTab(recount);
    }
    return recount();
}

// ---------- Cola ----------

export async function index({ el, query }) {
    startList(el, tr('Entregas', 'Submissions'));
    const filters = readFilters(query, QUEUE_FILTERS);
    const wanted = queueQuery(filters);
    const [data, courses, found, csv] = await Promise.all([
        Submissions.page({ ...wanted, page: Number(query.get('page')) || 1 }), Courses.all(), filters.tarea ? Assignments.find(filters.tarea).catch((error) => { if (error.status === 404) return null; throw error; }) : null, exportUrl('submissions', wanted)
    ]);
    el.innerHTML = queuePage({ data, filters, courses, assignment: found?.assignment, exportUrl: csv });
    if (!Object.values(filters).some(Boolean)) countSubmissions(data.totals.pending);
    bindRowMenus(el);
    bindFilters(el, 'entregas');
}

// ---------- Una entrega ----------

const typing = (target) => Boolean(target.closest?.('input, textarea, select, [contenteditable]'));

export async function show({ el, id, query }) {
    const filters = readFilters(query, QUEUE_FILTERS);
    const wanted = queueQuery(filters);
    let detail = await Submissions.find(id, wanted);
    const urls = [];

    function draw() {
        el.innerHTML = reviewPage(detail, { filters, back: listHref('entregas') === '#/submissions' ? reviewLink('', filters).replace('entregas/', 'entregas') : listHref('entregas'), demo: !environment.backend });
        trackForms(el);
        for (const file of detail.submission.files.filter(({ type }) => /^image\//.test(type))) showPhoto(file);
    }
    // Las fotos se ven aquí mismo. En la demostración salen del navegador, si se subieron en este.
    async function showPhoto(file) {
        const button = el.querySelector(`[data-photo="${CSS.escape(file.id)}"]`);
        const url = await Submissions.photo(file).catch(() => null);
        if (!url || !button?.isConnected) return;
        if (url.startsWith('blob:')) urls.push(url);
        file.url = url;
        const image = Object.assign(new Image(), { src: url, alt: '', loading: 'lazy' });
        image.addEventListener('load', () => button.prepend(image), { once: true });
        image.addEventListener('error', () => { file.url = null; }, { once: true });
        if (image.complete && image.naturalWidth) button.prepend(image); else image.loading = 'eager';
    }

    const marks = () => Object.fromEntries([...el.querySelectorAll('[data-mark]')].map((input) => [input.dataset.mark, input.value === '' ? null : Number(input.value)]));
    const nextOne = () => detail.next && reviewLink(detail.next, filters);
    // `send`: calificar o devolver. Con `onward`, pasa a la siguiente.
    async function review(send, done, onward = false, pressed = null) {
        const form = el.querySelector('#review-form');
        const to = onward && nextOne();
        const saved = await submitForm(form, async ({ points, feedback }) => {
            const data = { feedback, updated_at: detail.submission.updated_at, points: detail.submission.kind === 'quiz' ? { ...detail.submission.marks, ...marks() } : detail.assignment.rubric?.length ? marks() : points === undefined ? undefined : points };
            // Un punto de más no se recorta en silencio.
            const wrong = [...form.querySelectorAll('[type="number"]')].find((input) => !input.checkValidity());
            if (wrong) throw Object.assign(new Error(tr(`Escribe un número entre ${wrong.min} y ${wrong.max}.`, `Enter a number between ${wrong.min} and ${wrong.max}.`)), { details: { field: wrong.name } });
            detail = await send(id, data, wanted);
        }, pressed);
        if (!saved || !el.isConnected) return;
        forgetChanges();
        const left = await recount();
        toast(`${done(detail.submission)}${left ? ` ${tr(`${left === 1 ? 'Queda 1' : `Quedan ${left}`} por revisar.`, `${left} left to review.`)}` : left === 0 ? ` ${tr('No queda nada por revisar.', 'Nothing left to review.')}` : ''}`);
        if (to) { location.hash = to; return; }
        draw();
        el.querySelector('h1').focus({ preventScroll: true });
    }
    const grade = (onward, pressed) => review(Submissions.grade, ({ grade: points, name, kind, feedback }) => (kind === 'questionnaire' ? (feedback ? tr(`Leído. ${name} ya puede ver tu comentario.`, `Marked as read. ${name} can now see your comment.`) : tr('Marcado como leído.', 'Marked as read.')) : tr(`Nota de ${name}: ${points}.`, `${name}’s grade: ${points}.`)), onward, pressed);

    draw();
    el.addEventListener('submit', (event) => { if (event.target.id === 'review-form') { event.preventDefault(); grade(false); } });
    el.addEventListener('input', ({ target }) => { if (target.dataset.mark) el.querySelector('[data-total]').textContent = detail.assignment.rubric?.length ? rubricLine(gradeRubric(detail.assignment.rubric, marks())) : quizTotal(gradeSoFar(detail.submission, { ...detail.submission.marks, ...marks() })); });
    el.addEventListener('click', ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        const data = button.dataset;
        const file = detail.submission.files.find((item) => item.id === (data.photo ?? button.closest('[data-file]')?.dataset.file));
        if (data.quick) { const input = button.closest('.review-mark, .review-grade').querySelector('input'); input.value = data.quick; input.dispatchEvent(new Event('input', { bubbles: true })); }
        else if (data.answer) { const answer = el.querySelector(`#answer-${data.answer}`); answer.scrollIntoView({ block: 'center' }); answer.tabIndex = -1; answer.focus({ preventScroll: true }); }
        else if ('saveNext' in data) grade(true, button);
        else if ('return' in data) review(Submissions.giveBack, ({ name }) => tr(`Devuelta. ${name} ya puede ver qué corregir.`, `Returned. ${name} can now see what to change.`), false, button);
        else if (data.photo) { if (file.url) dialog(photoBox(file, file.url), { wide: true, guard: false }); else toast(tr('Esa foto ya no está en este navegador.', 'That photo is no longer in this browser.'), true); }
        else if ('download' in data) busy(button, async () => { if (!(await Submissions.download(file))) toast(tr('Ese archivo ya no está en este navegador.', 'That file is no longer in this browser.'), true); });
    });
    const onKey = (event) => {
        if (!el.isConnected) { document.removeEventListener('keydown', onKey); for (const url of urls) URL.revokeObjectURL(url); return; }
        if (document.querySelector('dialog[open]') || event.altKey) return;
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && el.querySelector('#review-form')) { event.preventDefault(); grade(true); return; }
        if (event.ctrlKey || event.metaKey || typing(event.target)) return;
        const link = { n: '[data-go-next]', p: '[data-go-previous]' }[event.key.toLowerCase()];
        if (link) el.querySelector(link)?.click();
    };
    document.addEventListener('keydown', onKey);
}
