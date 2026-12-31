// Lo que pasa al completar una clase o el curso. Todo se cuenta una vez y en un solo lugar: en la tarjeta que sale dentro del
// video al terminar, en un aviso breve si la clase se marcó a mano o, al terminar el curso, en su ventana. Los créditos y los
// logros llegan un momento después (con servidor, hasta que responde): se suman a lo que ya está a la vista.
import { $, tr, esc, courseText } from './ui.js';
import { calm } from './motion.js';
import { isForSale } from './data.js';
import { photoAttrs } from './photos.js';
import { creditsText } from './rewards.js';
import { courseWork, examsLeft, titleOf } from './coursework.js';
import { hasPassport, inTeam } from './campus-space.js';
import { nextOnPaths, saleSummary } from './campus-trail.js';
import { diplomaPreview, paintDiplomas } from './campus-papers.js';
import { reviewBlock } from './campus-credits.js';
import { courseVisa, newStamps, plateStamp } from './campus-passport.js';
import { STAMP_PLACES } from './stamp-places.js';
import { quietToasts } from './toasts.js';


// ---------- El momento ----------
let now = null; // { credits, badges, until, paint(now) }

/** Empieza a juntar lo que se gana. `paint` lo muestra y se vuelve a llamar si llega algo más. */
export function startMoment(paint, seconds = 20) { now = { credits: 0, badges: [], until: Date.now() + seconds * 1000, paint }; return now; }
export function endMoment() { now = null; }
const joining = () => Boolean(now && Date.now() < now.until);
export function joinCredits(credits) { if (!joining()) return false; now.credits += credits; now.paint(now); return true; }
export function joinBadges(list) { if (!joining()) return false; now.badges.push(...list); now.paint(now); return true; }
// La bandeja también avisa «terminaste el curso» y «ganaste créditos»: mientras se está contando aquí, solo suma en la campana.
export const saysTheSame = (kinds = []) => joining() && kinds.length > 0 && kinds.every((kind) => ['certificate', 'credits'].includes(kind));

export const earnedText = ({ credits, badges }, { stamps = true } = {}) => [
    credits ? `+${creditsText(credits)}` : '',
    stamps && badges.length ? (badges.length === 1 ? tr('1 sello nuevo', '1 new stamp') : tr(`${badges.length} sellos nuevos`, `${badges.length} new stamps`)) : ''
].filter(Boolean).join(' · ');

// ---------- Fin de la clase ---------- una tarjeta de papel dentro del video.

/**
 * `item`: el curso con su avance ya al día. `href(position)`: el enlace de una clase. `countdown`: pasa sola a la siguiente.
 * `finished`: con esta clase se terminó el curso. `extras`: los botones de práctica y de la tarea de esta clase.
 */
export function lessonEnd({ item, index, href, countdown, finished, extras }) {
    const left = item.done.flatMap((done, position) => (done ? [] : [position]));
    const { file } = STAMP_PLACES[(index + 1) % STAMP_PLACES.length];
    const titleOf = (position) => esc(item.text.lessons[position][0]);
    const go = (position, label) => `<a class="btn btn-primary btn-small" href="${href(position)}">${label}</a>`;
    const last = index === item.total - 1;
    const all = !left.length && (last || finished);
    const [title, action] = all
        ? [tr('Terminaste todas las clases del curso.', 'You finished every lesson of the course.'), examsLeft(item.id).length ? `<a class="btn btn-primary btn-small" href="#assignments/${encodeURIComponent(examsLeft(item.id)[0].id)}">${tr('Ir al examen', 'Go to the exam')}</a>` : `<a class="btn btn-primary btn-small" href="#certificates">${tr('Ver mi certificado', 'See my certificate')}</a>`]
        : last ? [left.length === 1 ? tr(`Te falta la clase ${left[0] + 1}`, `You still have lesson ${left[0] + 1} to finish`) : tr(`Te faltan ${left.length} clases`, `You still have ${left.length} lessons to finish`), go(left[0], tr(`Ir a la clase ${left[0] + 1}`, `Go to lesson ${left[0] + 1}`))]
            : [titleOf(index + 1), go(index + 1, tr('Ir a la siguiente clase', 'Go to the next lesson'))];
    const over = all ? '' : last ? (left.length === 1 ? titleOf(left[0]) : '') : tr('Sigue', 'Up next');
    return `<div class="cierre"><div class="cierre-stamp" aria-hidden="true">${plateStamp(file)}<span class="cierre-no">${index + 1}</span></div>
        <div class="cierre-text"><p class="cierre-top"><strong>${tr('Clase completada', 'Lesson completed')}</strong><span>${tr(`${item.completed} de ${item.total}`, `${item.completed} of ${item.total}`)}</span><span class="cierre-earned" id="ws-earned" hidden></span></p>
            ${over && !last ? `<p class="cierre-over">${over}</p>` : ''}<p class="cierre-title">${title}</p>${over && last ? `<p class="cierre-over">${over}</p>` : ''}
            <div class="cierre-actions">${action}${countdown ? `<span class="ws-countdown" id="ws-countdown">${tr('Empieza en', 'Starting in')} <strong id="ws-count">5</strong> s <button class="link-btn" type="button" id="ws-cancel">${tr('Cancelar', 'Cancel')}</button></span>` : ''}</div>
            ${extras ? `<div class="cierre-extras"><span>${tr('O antes de seguir:', 'Or before you move on:')}</span>${extras}</div>` : ''}</div></div>`;
}
export function paintLessonEnd(moment) {
    const node = $('ws-earned');
    const text = earnedText(moment);
    if (node) { node.hidden = !text; node.textContent = text; }
}

// ---------- Fin del curso ---------- certificado, sello del pasaporte y curso que sigue.
let open = null; // { id, tools, failed, moment }
const celebrated = new Set(); // una vez por curso mientras la página está abierta

export const celebrate = (id) => !celebrated.has(id) && Boolean(celebrated.add(id));

// Primero lo que ya es suyo y puede seguir; después, el curso que sigue en su ruta; si no hay, el siguiente de su misma ruta por abrir.
function whatNext(items, id, opensText) {
    const own = items.find((item) => item.id !== id && item.total && item.status !== 'done');
    const ready = items.find((item) => item.id !== id && item.next >= 0 && !opensText(item.course));
    if (ready) return { course: ready.course, over: tr('Sigue con tu otro curso', 'Carry on with your other course'), text: tr(`${ready.completed} de ${ready.total} clases`, `${ready.completed} of ${ready.total} lessons`), href: `#course/${encodeURIComponent(ready.id)}/${ready.next + 1}`, action: ready.status === 'new' ? tr('Empezar', 'Start') : tr('Continuar', 'Continue') };
    const paths = nextOnPaths(items);
    const path = paths.find((entry) => entry.after.id === id) ?? paths[0];
    if (path) return { course: path.course, over: tr('Sigue en tu ruta', 'Next on your path'), text: saleSummary(path.course), href: `#catalog/${encodeURIComponent(path.course.id)}`, action: isForSale(path.course) ? tr('Ver el curso', 'View the course') : tr('Ver el curso y avisarme', 'View the course and get notified') };
    if (own) return { course: own.course, over: tr('Ya es tuyo', 'Already yours'), text: opensText(own.course), href: `#course/${encodeURIComponent(own.id)}/1`, action: tr('Ver el temario', 'View syllabus') };
    return null;
}

const paper = ({ id, tools, failed }) => {
    const cert = tools.certificateOf(id);
    const { title } = tools.items().find((item) => item.id === id).text;
    if (cert && !cert.revoked) return `<button class="fin-paper" type="button" data-certificate="${esc(id)}" aria-label="${tr('Ver el certificado en grande', 'See the certificate full size')}">${diplomaPreview(id, title)}</button>`;
    const [exam] = examsLeft(id);
    if (exam) return `<div class="fin-paper is-waiting"><span class="fin-wait">${tools.icon('award')}</span><p>${tr('Te falta aprobar un examen para recibir tu certificado:', 'You still need to pass an exam to get your certificate:')} <a href="#assignments/${encodeURIComponent(exam.id)}">${esc(titleOf(exam))}</a></p></div>`;
    return `<div class="fin-paper is-waiting"><span class="fin-wait">${tools.icon('award')}</span><p role="status">${failed ? tr('Tu certificado está tardando más de lo normal. Lo encontrarás en «Certificados».', 'Your certificate is taking longer than usual. You will find it in “Certificates”.') : tr('Estamos preparando tu certificado…', 'We’re preparing your certificate…')}</p></div>`;
};
function actions({ id, tools }) {
    const cert = tools.certificateOf(id);
    const item = tools.items().find((entry) => entry.id === id);
    return `${cert && !cert.revoked ? `<button class="btn btn-primary" type="button" data-certificate-pdf="${esc(id)}">${tools.icon('download')} ${tr('Descargar certificado', 'Download certificate')}</button>` : `<a class="btn btn-primary" href="#certificates">${tr('Ir a Certificados', 'Go to Certificates')}</a>`}${reviewBlock(item)}`;
}
function stamps({ id, tools, moment }) {
    if (!hasPassport()) return '';
    const visa = courseVisa(id, tools.certificateOf(id));
    const own = newStamps(moment.badges).filter((stamp) => stamp.html).slice(0, 2);
    if (!visa && !own.length) return '';
    return `<h3>${own.length + (visa ? 1 : 0) === 1 ? tr('Sello nuevo en tu pasaporte', 'New stamp in your passport') : tr('Sellos nuevos en tu pasaporte', 'New stamps in your passport')}</h3>
        <ul>${visa || ''}${own.map((stamp) => `<li>${stamp.html}<span class="sr-only">${esc(stamp.name)}</span></li>`).join('')}</ul>
        <a class="campus-more" href="#passport">${tr('Ver mi pasaporte', 'See my passport')}</a>`;
}
function follow({ id, tools }) {
    const next = whatNext(tools.items(), id, tools.opensText);
    if (!next) return `<div class="fin-next"><p class="fin-over">${tr('Y ahora', 'What’s next')}</p><strong>${tr('Repasa cuando quieras: tus clases y tus notas siguen aquí.', 'Come back to it any time: your lessons and notes stay here.')}</strong>${inTeam() ? `<a class="btn btn-outline btn-small" href="#courses">${tr('Ver mis cursos', 'See my courses')}</a>` : `<a class="btn btn-outline btn-small" href="#catalog">${tr('Ver el catálogo', 'Browse the catalog')}</a>`}</div>`;
    const { title } = courseText(next.course);
    return `<div class="fin-next"><img ${photoAttrs(next.course.image, '(max-width: 680px) 84vw, 20rem')} alt="" width="120" height="120">
        <div><p class="fin-over">${next.over}</p><strong>${esc(title)}</strong>${next.text ? `<small>${next.text}</small>` : ''}</div>
        <a class="btn btn-outline btn-small" href="${next.href}">${next.action}<span class="sr-only">: ${esc(title)}</span></a></div>`;
}
// Los exámenes que faltan se dicen en lugar del certificado; las demás tareas no lo cambian y van en un renglón.
function workLine({ id }) {
    const left = courseWork(id).filter((item) => item.pending && item.kind !== 'quiz').length;
    return left ? `<p class="fin-work">${left === 1 ? tr('Te queda 1 tarea por entregar. No cambia tu certificado.', 'You still have 1 assignment to turn in. It doesn’t change your certificate.') : tr(`Te quedan ${left} tareas por entregar. No cambian tu certificado.`, `You still have ${left} assignments to turn in. They don’t change your certificate.`)} <a href="#assignments/${encodeURIComponent(id)}">${tr('Ver tareas', 'See assignments')}</a></p>` : '';
}

/**
 * `tools`: { icon, items(), opensText(course), certificateOf(id), diplomaData, name }. Se abre una vez, en el momento en que el
 * curso queda terminado; al cerrarla se sigue en la clase.
 */
export function openFinish(id, tools, moment) {
    $('finish-dialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'finish-dialog';
    dialog.className = 'finish-dialog';
    dialog.setAttribute('aria-labelledby', 'finish-title');
    open = { id, tools, moment, failed: false };
    const { title } = tools.items().find((item) => item.id === id).text;
    dialog.innerHTML = `<div class="fin-body">
        <button class="icon-btn fin-close" type="button" data-finish-close aria-label="${tr('Cerrar', 'Close')}">${tools.icon('close')}</button>
        <div class="fin-main"><div data-finish="paper"></div>
            <div class="fin-text"><p class="fin-over">${tr('Curso completado', 'Course completed')}</p>
                <h2 id="finish-title" tabindex="-1">${tr('Terminaste', 'You finished')} ${esc(title)}</h2>
                <p class="fin-earned" data-finish="earned" role="status"></p>
                <div class="fin-actions" data-finish="actions"></div><div data-finish="work"></div></div></div>
        <div class="fin-more"><div class="fin-stamps" data-finish="stamps"></div><div data-finish="next"></div></div></div>`;
    dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-finish-close], a[href]')) dialog.close(); });
    dialog.addEventListener('close', () => { if ($('finish-dialog') !== dialog) return; dialog.remove(); open = null; endMoment(); quietToasts($('campus-toasts'), false); if (location.hash === hash) (document.querySelector('#ws-ended:not([hidden]) a[href]') ?? $('ws-complete'))?.focus({ preventScroll: true }); });
    // Con «Atrás» del navegador se cambia de página: la ventana no se queda encima.
    const { hash } = location;
    addEventListener('hashchange', () => dialog.close(), { once: true });
    document.body.append(dialog);
    quietToasts($('campus-toasts'), true);
    dialog.showModal();
    paintFinish();
    $('finish-title').focus({ preventScroll: true });
    if (!calm()) dialog.dataset.enter = 'true';
}

/** Pone al día la ventana: llegó el certificado, los créditos, un sello o se envió la opinión. */
export function paintFinish({ failed = open?.failed } = {}) {
    const dialog = $('finish-dialog');
    if (!open || !dialog) return;
    open.failed = failed;
    const parts = { paper: paper(open), earned: open.moment.credits ? tr(`Ganaste ${creditsText(open.moment.credits)}.`, `You earned ${creditsText(open.moment.credits)}.`) : '', actions: actions(open), work: workLine(open), stamps: stamps(open), next: follow(open) };
    for (const [name, html] of Object.entries(parts)) {
        const node = dialog.querySelector(`[data-finish="${name}"]`);
        if (node.drawn === html) continue;
        const had = node.contains(document.activeElement);
        node.innerHTML = html;
        node.drawn = html;
        node.hidden = !html;
        if (had) (node.querySelector('button, a') ?? $('finish-title')).focus({ preventScroll: true });
        if (name === 'paper') paintDiplomas(open.tools.diplomaData, dialog);
    }
}
export const finishOpen = () => Boolean(open);
