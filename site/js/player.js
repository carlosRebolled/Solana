// Reproductor de clases del campus (lesson.html?course=…&lesson=…&t=…). Se abre en una pestaña nueva.
// Controles propios: reproducir, ±10 s, barra con buffer, vista previa del minuto y marcas, volumen,
// velocidad, paso automático a la siguiente, modo cine, ventana flotante, pantalla completa,
// «Reanudar» donde quedaste y atajos de teclado. DEMOSTRACIÓN: el progreso, las posiciones, las
// marcas y las notas son los de este navegador (los mismos que usa el campus).
import { findCourse, isForSale, saleState, backend, payments } from './data.js';
import { $, tr, esc, price, courseText, levelText, lessonVideo, videoDuration, formatDuration, readProgress, onLanguage, setTitle, getSession, ring } from './ui.js';
import { calm } from './motion.js';
import { shake, swapText } from './feel.js';
import { hasAccess, isLessonUnlocked } from './entitlements.js';
import { store, recordLesson, addWatchSeconds, readPosition, savePosition, readMarks, addMark, removeMark, readPrefs, savePrefs, onLeave } from './campus-activity.js';
import { connection } from './backend.js';
import { openingDate, videoProblem, fileSize } from './lesson-content.js';
import { videoLine } from './lesson-extras.js';
import { refreshNotes, noteKey, noteHint, paintNoteStatus } from './notebook.js';
import { posterUrl } from './photos.js';

const progressKey = 'solara-demo-progress';
const lastKey = 'solara-demo-last';
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const icon = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
    replay: '<svg viewBox="0 0 24 24"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M11 18V6l-8.5 6zm9 0V6l-8.5 6z" fill="currentColor"/></svg>',
    forward: '<svg viewBox="0 0 24 24"><path d="M13 6v12l8.5-6zM4 6v12l8.5-6z" fill="currentColor"/></svg>',
    volume: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    muted: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    mark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    theater: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    pip: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4.5" width="19" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor"/></svg>',
    full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    exitFull: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};

const params = new URLSearchParams(location.search);
const courseId = params.get('course') ?? '';
const course = findCourse(courseId);
const owned = hasAccess(courseId);
// Clases bloqueadas: sin pago solo se ven las primeras clases de vista previa.
const lessonOpen = (position) => owned || (Boolean(course) && isLessonUnlocked(course, position));
const total = course?.lessons.length ?? 0;
const index = Math.min(Math.max((Number(params.get('lesson')) || 1) - 1, 0), Math.max(total - 1, 0));
const startAt = Number(params.get('t')) || 0;
const video = $('video');
const stage = $('video-stage');
const clock = (seconds) => formatDuration(seconds) || '0:00';
const lessonUrl = (position, time) => `./lesson.html?course=${encodeURIComponent(courseId)}&lesson=${position + 1}${time ? `&t=${Math.floor(time)}` : ''}`;
const text = () => courseText(course);
const isDone = (position) => readProgress().has(`${courseId}:${position}`);
const announce = (message) => { $('live').textContent = message; };

// No se pudo consultar la cuenta (falla del servidor o sin red): no es lo mismo que no tener sesión.
if (!connection.account) {
    onLanguage(() => renderNotice(tr('No pudimos cargar tu cuenta.', 'We couldn’t load your account.'), tr('Revisa tu conexión y vuelve a intentarlo.', 'Check your connection and try again.'),
        `<button class="pl-action is-primary" type="button" id="account-retry">${tr('Reintentar', 'Try again')}</button>`));
    $('missing').addEventListener('click', (event) => { if (event.target.closest('#account-retry')) location.reload(); });
    await new Promise(() => {});
}
if (!getSession()) location.replace(`./login.html?next=${encodeURIComponent(`./lesson.html${location.search}`)}`);
// Si la clase es tuya, se ve en el aula del campus. Esta página queda para las clases bloqueadas y la vista previa.
else if (course && owned && lessonOpen(index)) {
    location.replace(`./campus.html#course/${encodeURIComponent(courseId)}/${index + 1}${startAt ? `/${Math.floor(startAt)}` : ''}`);
    await new Promise(() => {});
}

// ── Estructura de la página ────────────────────────────────────────────────────────────────
function renderLocked() {
    document.body.classList.add('is-locked');
    $('video-stage').dataset.state = 'locked';
    $('controls').hidden = true;
    video.removeAttribute('src');
    video.poster = posterUrl(course.image, stage.clientWidth || innerWidth);
    const center = $('center');
    center.hidden = false;
    center.classList.add('is-locked');
    // Solo se habla de vista previa si de verdad hay alguna clase gratis.
    const freeLesson = course.lessons.findIndex((_, position) => isLessonUnlocked(course, position));
    // Un Early Bird se reserva: pagar no abre sus clases hasta el día del lanzamiento.
    const opens = saleState(course) === 'presale' ? openingDate(course) : '';
    center.innerHTML = `<div class="pl-lock">
            <span class="pl-lock-icon" aria-hidden="true">${icon.lock}</span>
            <h2>${tr('Esta clase está bloqueada', 'This lesson is locked')}</h2>
            <p>${!isForSale(course)
                ? tr('El curso todavía no está a la venta.', 'The course is not on sale yet.')
                : opens ? esc(tr(`Las clases abren el ${opens}. Si lo reservas ahora, ese día las verás en tu campus.`, `Lessons open on ${opens}. Pre-order it now and you will watch them in your campus that day.`))
                : total === 1 ? tr('Compra el curso para desbloquear su clase.', 'Buy the course to unlock its lesson.')
                : tr(`Compra el curso para desbloquear sus ${total} clases.`, `Buy the course to unlock its ${total} lessons.`)}</p>
            <div class="pl-lock-actions">
                ${!isForSale(course) ? '' : `<button class="pl-action is-primary" type="button" id="unlock-pay">${opens ? tr('Reservar', 'Pre-order') : tr('Pagar y desbloquear', 'Pay and unlock')} · ${price(course.price)}</button>`}
                ${freeLesson >= 0 && freeLesson !== index ? `<a class="pl-action" href="${lessonUrl(freeLesson)}">${tr('Ver la vista previa', 'Watch the preview')}</a>` : ''}
            </div>
            ${!backend || payments.demo ? `<p class="pl-lock-note">${tr('Pago de demostración: no se cobra nada.', 'Demo payment: nothing is charged.')}</p>` : ''}
        </div>`;
    $('lesson-complete').disabled = true;
    $('lesson-complete').hidden = true;
    $('unlock-pay')?.addEventListener('click', () => {
        let cart = [];
        try { cart = JSON.parse(localStorage.getItem('solara-demo-cart')) ?? []; } catch { cart = []; }
        if (!cart.includes(courseId)) localStorage.setItem('solara-demo-cart', JSON.stringify([...cart, courseId]));
        location.href = './checkout.html';
    });
}

// Aviso en lugar de la página: no hay clase que mostrar.
function renderNotice(title, message, action) {
    document.body.classList.add('is-missing');
    $('missing').hidden = false;
    $('missing').innerHTML = `<h1>${title}</h1>
        <p>${message}</p>
        <p>${action}</p>`;
    setTitle($('missing').querySelector('h1').textContent);
}
function renderMissing() {
    renderNotice(course ? esc(text().title) : tr('Clase no encontrada', 'Lesson not found'),
        course ? tr('Este curso todavía no tiene clases.', 'This course does not have lessons yet.') : tr('Revisa el enlace o vuelve a tus cursos.', 'Check the link or go back to your courses.'),
        `<a class="pl-action is-primary" href="./campus.html#courses">${tr('Ir a mis cursos', 'Go to my courses')}</a>`);
}

// Pasos «Para practicar» que escribió el equipo, uno por línea (en inglés, si falta la guía en inglés, la de español).
const ownSteps = () => (text().lessons[index][2] || course.lessons[index][2] || '').split('\n').map((line) => line.trim()).filter(Boolean);
const lessonCount = (n) => `${n} ${n === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}`;

function renderPage() {
    const lessons = text().lessons;
    const [title, summary] = lessons[index];
    const done = lessons.map((_, position) => isDone(position));
    const completed = done.filter(Boolean).length;
    const percent = Math.round((completed / total) * 100);
    setTitle(`${title} · ${text().title}`);
    $('pl-course-title').textContent = text().title;
    $('pl-course-meta').textContent = `${levelText(course.level)} · ${tr('Clase', 'Lesson')} ${index + 1} ${tr('de', 'of')} ${total}`;
    $('pl-top-progress').innerHTML = `<span class="pl-top-bar" aria-hidden="true"><span style="width:${percent}%"></span></span><span>${completed}/${total} · ${percent}%</span>`;
    $('lesson-eyebrow').innerHTML = `${tr('Clase', 'Lesson')} ${index + 1} ${tr('de', 'of')} ${total} · <span id="lesson-duration">—</span>`;
    $('lesson-title').textContent = title;
    renderComplete();
    for (const [id, position] of [['lesson-prev', index - 1], ['lesson-next', index + 1]]) {
        const anchor = $(id);
        const valid = position >= 0 && position < total;
        anchor.href = valid ? lessonUrl(position) : '#';
        anchor.toggleAttribute('aria-disabled', !valid);
        anchor.tabIndex = valid ? 0 : -1;
    }
    const own = ownSteps();
    const steps = own.length ? own : [
        tr('Mira el video y pausa cuando veas algo que quieras recordar.', 'Watch the video and pause when you see something worth remembering.'),
        tr('Guárdalo como marca (tecla B) para volver a ese minuto.', 'Save it as a mark (B key) to come back to that minute.'),
        tr('Al terminar, escribe en una frase qué harías distinto en tu próxima salida.', 'When you finish, write one sentence on what you would do differently on your next outing.')
    ];
    // Los archivos solo se ofrecen si la clase está abierta: de una bloqueada, el servidor no los entrega.
    const files = lessonOpen(index) ? course.files?.[index] ?? [] : [];
    $('panel-summary').innerHTML = `<p class="pl-summary">${esc(summary)}</p>
        <div class="pl-practice"><h2>${tr('Para practicar', 'To practice')}</h2><ol>${steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol></div>
        ${files.length ? `<h2>${tr('Archivos de la clase', 'Lesson files')}</h2>
        <ul class="pl-files">${files.map((file) => `<li><a class="pl-link" href="./api/lesson-files/${encodeURIComponent(file.id)}" download>${esc(file.name)}</a> <span class="pl-muted">${fileSize(file.size)}</span></li>`).join('')}</ul>` : ''}
        <h2>${tr('Sobre el curso', 'About the course')}</h2><p class="pl-muted">${esc(text().description)}</p>
        ${videoLine(course, index) ? `<p class="pl-muted">${videoLine(course, index)}</p>` : ''}`;
    $('outline-ring').innerHTML = ring(percent, 56);
    $('outline-meta').textContent = `${completed} ${tr('de', 'of')} ${lessonCount(total)} ${total === 1 ? tr('completada', 'completed') : tr('completadas', 'completed')}`;
    const marks = readMarks().filter((mark) => mark.course === courseId);
    $('outline').innerHTML = lessons.map(([lessonTitle], position) => {
        const count = marks.filter((mark) => mark.lesson === position).length;
        const at = readPosition(courseId, position);
        const meta = [count ? tr(`${count} ${count === 1 ? 'nota' : 'notas'}`, `${count} ${count === 1 ? 'note' : 'notes'}`) : '', !done[position] && at > 3 ? `${tr('vas en', 'at')} ${clock(at)}` : ''].filter(Boolean).join(' · ');
        const locked = !lessonOpen(position);
        return `<li><a href="${lessonUrl(position)}" data-done="${done[position]}" data-locked="${locked}" ${position === index ? 'aria-current="step"' : ''}>
            <span class="pl-check" aria-hidden="true">${locked ? icon.lock : done[position] ? icon.tick : position + 1}</span>${locked ? `<span class="sr-only">${tr('Bloqueada:', 'Locked:')} </span>` : ''}
            <span class="pl-lesson-name">${done[position] ? `<span class="sr-only">${tr('Completada:', 'Completed:')} </span>` : ''}${esc(lessonTitle)}${meta ? `<small>${meta}</small>` : ''}</span>
            <small class="pl-lesson-time" data-lesson-time="${position}">—</small></a></li>`;
    }).join('');
    // El certificado es de quien tiene el curso: a los demás no se les dice que está disponible.
    $('outline-foot').innerHTML = completed === total && owned
        ? `<p><strong>${tr('Certificado disponible', 'Certificate available')}</strong></p><a class="pl-action is-primary" href="./campus.html#certificates" target="_blank" rel="noopener">${tr('Ver certificado', 'View certificate')}</a>`
        : `<p><strong>${tr('Certificado', 'Certificate')}</strong> <span>${completed === total ? tr('Se obtiene con el curso en tu cuenta', 'You get it with the course in your account') : tr(`Se desbloquea al completar ${total - completed} ${total - completed === 1 ? 'clase más' : 'clases más'}`, `Unlocks after ${total - completed} more ${total - completed === 1 ? 'lesson' : 'lessons'}`)}</span></p>
           <a class="pl-link" href="./campus.html#course/${encodeURIComponent(courseId)}/${index + 1}">${tr('Abrir en el campus', 'Open in the campus')}</a>`;
    Promise.all(course.lessons.map((_, position) => videoDuration(lessonVideo(course, position)))).then((values) => {
        for (const node of document.querySelectorAll('[data-lesson-time]')) node.textContent = clock(values[node.dataset.lessonTime]);
        if ($('lesson-duration')) $('lesson-duration').textContent = clock(values[index]);
    });
    renderMarks();
}
const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'es');

function renderComplete() {
    const done = isDone(index);
    const button = $('lesson-complete');
    button.setAttribute('aria-pressed', String(done));
    button.innerHTML = `${done ? `${icon.tick} ` : ''}<span>${done ? tr('Completada', 'Completed') : tr('Marcar como completada', 'Mark as complete')}</span>`;
    button.classList.toggle('is-primary', !done);
}

function setComplete(value) {
    const progress = readProgress();
    const key = `${courseId}:${index}`;
    const had = progress.has(key);
    const next = value ?? !had;
    if (next) progress.add(key); else progress.delete(key);
    store.write(progressKey, [...progress]);
    if (next !== had) recordLesson(courseId, index, next);
    renderPage();
    announce(next ? tr('Clase marcada como completada.', 'Lesson marked as complete.') : tr('Clase marcada como pendiente.', 'Lesson marked as not complete.'));
    return next && !had;
}

// ── Marcas con tiempo ──────────────────────────────────────────────────────────────────────
function renderMarks() {
    const marks = readMarks().filter((mark) => mark.course === courseId && mark.lesson === index).sort((a, b) => a.time - b.time);
    $('mark-list').innerHTML = marks.map((mark) => `<li data-mark="${mark.id}">
        <button class="pl-mark-time" type="button" data-seek="${mark.time}" aria-label="${tr('Ir a', 'Go to')} ${clock(mark.time)}">${clock(mark.time)}</button>
        <span>${esc(mark.text)}</span>
        <button class="pl-mark-remove" type="button" data-remove="${mark.id}" aria-label="${tr('Borrar marca', 'Delete mark')} ${clock(mark.time)}">${icon.remove}</button></li>`).join('');
    $('mark-empty').hidden = marks.length > 0;
    $('notes-count').hidden = !marks.length;
    $('notes-count').textContent = marks.length;
    const duration = video.duration;
    $('mark-dots').innerHTML = Number.isFinite(duration) && duration > 0
        ? marks.map((mark) => `<span style="left:${(mark.time / duration) * 100}%" title="${esc(`${clock(mark.time)} · ${mark.text}`)}"></span>`).join('')
        : '';
}
function quickMark() {
    selectTab('tab-notes');
    video.pause();
    $('mark-text').focus();
}
$('mark-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('mark-text');
    if (!input.value.trim()) { input.setAttribute('aria-invalid', 'true'); input.focus(); shake(input); return; }
    input.removeAttribute('aria-invalid');
    const mark = addMark({ course: courseId, lesson: index, time: video.currentTime, text: input.value });
    input.value = '';
    renderMarks();
    renderPage();
    flash(`${tr('Nota en', 'Note at')} ${clock(mark.time)}`);
    announce(tr(`Marca guardada en ${clock(mark.time)}.`, `Mark saved at ${clock(mark.time)}.`));
    stage.focus({ preventScroll: true });
});
$('mark-list').addEventListener('click', (event) => {
    const seek = event.target.closest('[data-seek]');
    if (seek) { video.currentTime = Number(seek.dataset.seek); video.play().catch(() => {}); stage.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }
    const remove = event.target.closest('[data-remove]');
    if (remove) { removeMark(remove.dataset.remove); renderMarks(); renderPage(); announce(tr('Marca borrada.', 'Mark deleted.')); }
});

// Nota de la clase (la misma del campus): la guarda notebook.js.
$('course-note').dataset.note = noteKey(courseId, index);
$('note-status').dataset.noteStatus = noteKey(courseId, index);
refreshNotes();
onLanguage(() => { $('note-status').innerHTML = noteHint(); paintNoteStatus(); });

// ── Pestañas ───────────────────────────────────────────────────────────────────────────────
const tabs = [...document.querySelectorAll('.pl-tabs [role="tab"]')];
function selectTab(id, focus = false) {
    for (const tab of tabs) {
        const selected = tab.id === id;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        $(tab.getAttribute('aria-controls')).hidden = !selected;
        if (selected && focus) tab.focus();
    }
}
document.querySelector('.pl-tabs').addEventListener('click', (event) => { const tab = event.target.closest('[role="tab"]'); if (tab) selectTab(tab.id); });
document.querySelector('.pl-tabs').addEventListener('keydown', (event) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    selectTab(tabs[(current + move + tabs.length) % tabs.length].id, true);
});

// ── Reproductor ────────────────────────────────────────────────────────────────────────────
const prefs = readPrefs();
const controls = {
    play: $('btn-play'), back: $('btn-back'), forward: $('btn-forward'), mute: $('btn-mute'), mark: $('btn-mark'),
    settings: $('btn-settings'), theater: $('btn-theater'), pip: $('btn-pip'), full: $('btn-full')
};
controls.back.innerHTML = icon.back;
controls.forward.innerHTML = icon.forward;
controls.mark.innerHTML = icon.mark;
controls.settings.innerHTML = icon.settings;
controls.theater.innerHTML = icon.theater;
controls.pip.innerHTML = icon.pip;
controls.pip.hidden = !document.pictureInPictureEnabled;

function flash(label) {
    const node = $('flash');
    node.textContent = label;
    node.classList.remove('is-on');
    void node.offsetWidth;
    node.classList.add('is-on');
}

function syncPlay() {
    const playing = !video.paused && !video.ended;
    controls.play.innerHTML = video.ended ? icon.replay : playing ? icon.pause : icon.play;
    controls.play.setAttribute('aria-label', playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play'));
    controls.play.title = `${playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play')} (K)`;
    stage.dataset.state = video.ended ? 'ended' : playing ? 'playing' : 'paused';
    if (playing) stage.dataset.started = 'true';
    if (playing) $('center').hidden = true;
}
function syncVolume() {
    const silent = video.muted || video.volume === 0;
    controls.mute.innerHTML = silent ? icon.muted : icon.volume;
    controls.mute.setAttribute('aria-label', silent ? tr('Activar sonido', 'Unmute') : tr('Silenciar', 'Mute'));
    $('volume').value = video.muted ? 0 : video.volume;
    $('volume').style.setProperty('--fill', `${(video.muted ? 0 : video.volume) * 100}%`);
}
function syncFull() {
    const full = document.fullscreenElement === stage;
    controls.full.innerHTML = full ? icon.exitFull : icon.full;
    controls.full.setAttribute('aria-label', full ? tr('Salir de pantalla completa', 'Exit full screen') : tr('Pantalla completa', 'Full screen'));
}
function syncTime() {
    const duration = video.duration;
    if (video.currentTime > 0) stage.dataset.started = 'true';
    $('time-current').textContent = clock(video.currentTime);
    $('time-total').textContent = clock(duration);
    $('mark-at').textContent = clock(video.currentTime);
    if (Number.isFinite(duration) && duration > 0 && !seeking) {
        const value = Math.round((video.currentTime / duration) * 1000);
        $('seek').value = value;
        $('seek').style.setProperty('--fill', `${value / 10}%`);
        $('seek').setAttribute('aria-valuetext', `${clock(video.currentTime)} ${tr('de', 'of')} ${clock(duration)}`);
    }
}
function syncBuffered() {
    const duration = video.duration;
    if (!Number.isFinite(duration) || !video.buffered.length) return;
    $('buffered').style.width = `${(video.buffered.end(video.buffered.length - 1) / duration) * 100}%`;
}

const togglePlay = () => {
    if (video.error) retryVideo();
    else if (video.paused || video.ended) video.play().catch(() => {});
    else video.pause();
};
const skip = (seconds) => {
    video.currentTime = Math.min(Math.max(video.currentTime + seconds, 0), video.duration || 0);
    flash(seconds > 0 ? '+10 s' : '−10 s');
};
const setSpeed = (speed) => {
    video.playbackRate = speed;
    savePrefs({ speed });
    flash(`${String(speed).replace('.', tr(',', '.'))}×`);
    renderSettings();
};

controls.play.addEventListener('click', togglePlay);
controls.back.addEventListener('click', () => skip(-10));
controls.forward.addEventListener('click', () => skip(10));
controls.mute.addEventListener('click', () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = .6; });
controls.mark.addEventListener('click', quickMark);
$('volume').addEventListener('input', (event) => { video.volume = Number(event.target.value); video.muted = video.volume === 0; savePrefs({ volume: video.volume }); });
video.addEventListener('click', togglePlay);
video.addEventListener('dblclick', () => toggleFull());

// Barra de progreso: arrastrar, teclado y vista previa del minuto al pasar el cursor.
let seeking = false;
const seek = $('seek');
seek.addEventListener('input', () => {
    seeking = true;
    const time = (Number(seek.value) / 1000) * (video.duration || 0);
    seek.style.setProperty('--fill', `${Number(seek.value) / 10}%`);
    $('time-current').textContent = clock(time);
});
seek.addEventListener('change', () => {
    video.currentTime = (Number(seek.value) / 1000) * (video.duration || 0);
    seeking = false;
});
seek.addEventListener('pointermove', (event) => {
    const box = seek.getBoundingClientRect();
    const share = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
    const tip = $('seek-tip');
    tip.hidden = false;
    tip.textContent = clock(share * (video.duration || 0));
    tip.style.left = `${share * 100}%`;
});
seek.addEventListener('pointerleave', () => { $('seek-tip').hidden = true; });

// Ajustes: velocidad y paso automático a la siguiente clase.
function renderSettings() {
    const current = video.playbackRate || 1;
    $('settings').innerHTML = `<p class="pl-menu-title">${tr('Velocidad', 'Speed')}</p>
        <div class="pl-speeds" role="group" aria-label="${tr('Velocidad', 'Speed')}">${speeds.map((speed) => `<button type="button" data-speed="${speed}" aria-pressed="${speed === current}">${String(speed).replace('.', tr(',', '.'))}×</button>`).join('')}</div>
        <label class="pl-switch"><input type="checkbox" id="autoplay" ${readPrefs().autoplay ? 'checked' : ''}> ${tr('Pasar sola a la siguiente clase', 'Play the next lesson automatically')}</label>`;
}
function setMenu(open) {
    $('settings').hidden = !open;
    controls.settings.setAttribute('aria-expanded', String(open));
    if (open) { renderSettings(); $('settings').querySelector('[aria-pressed="true"]')?.focus(); }
}
controls.settings.addEventListener('click', () => setMenu($('settings').hidden));
$('settings').addEventListener('click', (event) => {
    const button = event.target.closest('[data-speed]');
    if (button) { setSpeed(Number(button.dataset.speed)); $('settings').querySelector(`[data-speed="${button.dataset.speed}"]`)?.focus(); }
});
$('settings').addEventListener('change', (event) => { if (event.target.id === 'autoplay') savePrefs({ autoplay: event.target.checked }); });
document.addEventListener('click', (event) => { if (!event.target.closest('.pl-menu-wrap') && !$('settings').hidden) setMenu(false); });

// Modo cine, ventana flotante y pantalla completa.
function toggleTheater() {
    const on = !document.body.classList.contains('is-theater');
    document.body.classList.toggle('is-theater', on);
    controls.theater.setAttribute('aria-pressed', String(on));
    savePrefs({ theater: on });
}
async function togglePip() {
    try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
    } catch { announce(tr('La ventana flotante no está disponible en este navegador.', 'Picture in picture is not available in this browser.')); }
}
async function toggleFull() {
    try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await stage.requestFullscreen();
    } catch { announce(tr('La pantalla completa no está disponible.', 'Full screen is not available.')); }
}
controls.theater.addEventListener('click', toggleTheater);
controls.pip.addEventListener('click', togglePip);
controls.full.addEventListener('click', toggleFull);
document.addEventListener('fullscreenchange', syncFull);

// Los controles se ocultan al reproducir si no se mueve el cursor.
let idleTimer;
function wake() {
    stage.dataset.idle = 'false';
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!video.paused && $('settings').hidden) stage.dataset.idle = 'true'; }, 2600);
}
stage.addEventListener('pointermove', wake);
stage.addEventListener('focusin', wake);
stage.addEventListener('pointerleave', () => { if (!video.paused) stage.dataset.idle = 'true'; });

// «Reanudar» donde quedaste o empezar desde el inicio.
function renderCenter() {
    const saved = readPosition(courseId, index);
    const resumeAt = startAt || (saved > 3 && saved < (video.duration || Infinity) - 5 ? saved : 0);
    const center = $('center');
    center.hidden = false;
    center.innerHTML = resumeAt
        ? `<button class="pl-resume" type="button" data-resume="${resumeAt}">${icon.play}<span>${startAt ? tr('Ver desde tu marca', 'Play from your mark') : tr('Reanudar', 'Resume')}</span><small>${tr('desde', 'from')} ${clock(resumeAt)}</small></button>
           <button class="pl-restart" type="button" data-resume="0">${tr('Empezar desde el inicio', 'Start from the beginning')}</button>`
        : `<button class="pl-big-play" type="button" data-resume="0" aria-label="${tr('Reproducir la clase', 'Play the lesson')}">${icon.play}</button>`;
}
// Por qué no cargó el video y, si sirve de algo, un botón para volver a pedirlo.
async function renderProblem() {
    const { html, retry } = await videoProblem(course, video.src);
    if (!video.error) return;
    stage.dataset.state = 'error';
    $('center').hidden = false;
    $('center').innerHTML = `<div class="pl-error" role="alert"><p>${html}</p>${retry ? `<button class="pl-action" type="button" data-retry>${tr('Reintentar', 'Try again')}</button>` : ''}</div>`;
}
// Vuelve a pedir el video y sigue en el mismo minuto.
function retryVideo() {
    const at = video.currentTime;
    video.load();
    if (at > 0) video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true });
    video.play().catch(() => {});
    stage.focus({ preventScroll: true });
}
$('center').addEventListener('click', (event) => {
    if (event.target.closest('[data-retry]')) { retryVideo(); return; }
    const button = event.target.closest('[data-resume]');
    if (!button) return;
    video.currentTime = Number(button.dataset.resume);
    video.play().catch(() => {});
    stage.focus({ preventScroll: true });
});

// Fin de la clase: se marca completada y se ofrece la siguiente (con cuenta regresiva si está activo).
let countdown;
function renderEnded() {
    const node = $('ended');
    const isLast = index === total - 1;
    const added = setComplete(true);
    // Clases que todavía no puede ver (la muestra puede ser cualquiera, también la última).
    const locked = course.lessons.map((_, position) => position).filter((position) => !lessonOpen(position));
    if (locked.length && (isLast || !lessonOpen(index + 1))) {
        node.hidden = false;
        node.innerHTML = `<p class="pl-ended-kicker">${icon.tick} ${tr('Terminaste la vista previa', 'You finished the preview')}</p>
            <h2>${tr('Desbloquea el curso completo', 'Unlock the full course')}</h2>
            <p class="pl-countdown">${locked.length === 1 ? tr('1 clase más te espera', '1 more lesson is waiting') : `${locked.length} ${tr('clases más te esperan', 'more lessons are waiting')}`}</p>
            <div class="pl-ended-actions">${!isForSale(course) ? '' : `<a class="pl-action is-primary" href="${lessonUrl(isLast ? locked[0] : index + 1)}">${icon.lock} ${tr('Desbloquear', 'Unlock')} · ${price(course.price)}</a>`}
            <button class="pl-action" type="button" data-replay>${tr('Volver a ver', 'Watch again')}</button></div>`;
        node.querySelector('a, button')?.focus();
        return;
    }
    node.hidden = false;
    if (isLast) {
        node.innerHTML = `<p class="pl-ended-kicker">${icon.tick} ${tr('Terminaste el curso', 'You finished the course')}</p>
            <h2>${esc(text().title)}</h2>
            <div class="pl-ended-actions">${owned ? `<a class="pl-action is-primary" href="./campus.html#certificates">${tr('Ver mi certificado', 'View my certificate')}</a>` : `<a class="pl-action is-primary" href="./campus.html#catalog/${encodeURIComponent(courseId)}">${tr('Ver el curso en el catálogo', 'View the course in the catalog')}</a>`}
            <button class="pl-action" type="button" data-replay>${tr('Volver a ver', 'Watch again')}</button></div>`;
    } else {
        const [nextTitle] = text().lessons[index + 1];
        const autoplay = readPrefs().autoplay;
        node.innerHTML = `<p class="pl-ended-kicker">${icon.tick} ${tr('Clase completada', 'Lesson completed')}</p>
            <p class="pl-ended-next">${tr('Siguiente', 'Up next')}: ${tr('Clase', 'Lesson')} ${index + 2}</p>
            <h2>${esc(nextTitle)}</h2>
            ${autoplay ? `<p class="pl-countdown">${tr('Empieza en', 'Starting in')} <strong id="count">5</strong> s</p>` : ''}
            <div class="pl-ended-actions"><a class="pl-action is-primary" href="${lessonUrl(index + 1)}">${icon.play} ${tr('Ver la siguiente', 'Watch next')}</a>
            ${autoplay ? `<button class="pl-action" type="button" data-cancel>${tr('Cancelar', 'Cancel')}</button>` : ''}
            <button class="pl-action" type="button" data-replay>${tr('Volver a ver', 'Watch again')}</button></div>`;
        if (autoplay) {
            let seconds = 5;
            clearInterval(countdown);
            countdown = setInterval(() => {
                seconds -= 1;
                if ($('count')) $('count').textContent = seconds;
                if (seconds <= 0) { clearInterval(countdown); location.href = lessonUrl(index + 1); }
            }, 1000);
        }
    }
    announce(added ? tr('Clase completada.', 'Lesson completed.') : tr('Fin de la clase.', 'End of the lesson.'));
    node.querySelector('a, button')?.focus();
}
$('ended').addEventListener('click', (event) => {
    if (event.target.closest('[data-cancel]')) { clearInterval(countdown); event.target.closest('[data-cancel]').remove(); $('ended').querySelector('.pl-countdown')?.remove(); }
    if (event.target.closest('[data-replay]')) { clearInterval(countdown); $('ended').hidden = true; video.currentTime = 0; video.play().catch(() => {}); }
});

// Tiempo de estudio y posición (para «Reanudar» y para el campus).
let last = 0;
let pending = 0;
let lastSave = 0;
function flush() {
    if (pending >= 1) addWatchSeconds(pending);
    pending = 0;
    if (video.currentTime > 0) savePosition(courseId, index, video.currentTime);
}

function wireVideo() {
    video.poster = posterUrl(course.image, stage.clientWidth || innerWidth);
    video.src = lessonVideo(course, index);
    video.playbackRate = Number(prefs.speed) || 1;
    if (Number.isFinite(prefs.volume)) video.volume = prefs.volume;
    if (prefs.theater) { document.body.classList.add('is-theater'); controls.theater.setAttribute('aria-pressed', 'true'); }
    video.addEventListener('loadedmetadata', () => {
        video.playbackRate = Number(readPrefs().speed) || 1;
        syncTime();
        // Si se volvió a pedir después de un fallo, ya se está reproduciendo.
        if (video.paused) renderCenter();
        renderMarks();
        if (startAt) video.currentTime = Math.min(startAt, video.duration - 1);
    }, { once: true });
    video.addEventListener('play', () => { syncPlay(); wake(); $('ended').hidden = true; });
    video.addEventListener('pause', () => { syncPlay(); flush(); stage.dataset.idle = 'false'; });
    video.addEventListener('ended', () => { syncPlay(); flush(); savePosition(courseId, index, video.duration); renderEnded(); });
    video.addEventListener('timeupdate', () => {
        const delta = video.currentTime - last;
        if (!video.paused && delta > 0 && delta < 3) pending += delta / (video.playbackRate || 1);
        last = video.currentTime;
        syncTime();
        if (Date.now() - lastSave > 5000) { lastSave = Date.now(); flush(); }
    });
    video.addEventListener('seeked', () => { last = video.currentTime; syncTime(); });
    video.addEventListener('progress', syncBuffered);
    video.addEventListener('volumechange', syncVolume);
    video.addEventListener('ratechange', renderSettings);
    video.addEventListener('waiting', () => { $('spinner').hidden = false; });
    video.addEventListener('playing', () => { $('spinner').hidden = true; });
    video.addEventListener('canplay', () => { $('spinner').hidden = true; });
    video.addEventListener('error', renderProblem);
    onLeave(flush);
    store.write(lastKey, { course: courseId, lesson: index });
    syncPlay();
    syncVolume();
    syncFull();
}

// Atajos de teclado.
document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]') && event.target.id !== 'seek') return;
    if (event.target.id === 'seek' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    if (event.key === 'Escape' && !$('settings').hidden) { setMenu(false); controls.settings.focus(); return; }
    const onButton = event.target.closest('button, a');
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const actions = {
        k: togglePlay, ' ': onButton ? null : togglePlay,
        j: () => skip(-10), l: () => skip(10), ArrowLeft: () => skip(-10), ArrowRight: () => skip(10),
        ArrowUp: onButton ? null : () => { video.muted = false; video.volume = Math.min(1, video.volume + .1); flash(`${Math.round(video.volume * 100)} %`); },
        ArrowDown: onButton ? null : () => { video.volume = Math.max(0, video.volume - .1); flash(`${Math.round(video.volume * 100)} %`); },
        m: () => { video.muted = !video.muted; flash(video.muted ? tr('Silencio', 'Muted') : tr('Sonido', 'Sound')); },
        '<': () => setSpeed(speeds[Math.max(speeds.indexOf(video.playbackRate) - 1, 0)] ?? 1),
        '>': () => setSpeed(speeds[Math.min(speeds.indexOf(video.playbackRate) + 1, speeds.length - 1)] ?? 1),
        b: quickMark,
        c: () => setComplete(),
        n: () => { if (index < total - 1) location.href = lessonUrl(index + 1); },
        p: () => { if (index > 0) location.href = lessonUrl(index - 1); },
        t: toggleTheater, f: toggleFull, i: togglePip
    };
    if (/^[0-9]$/.test(key)) { event.preventDefault(); video.currentTime = (Number(key) / 10) * (video.duration || 0); return; }
    const action = actions[key];
    if (!action) return;
    event.preventDefault();
    wake();
    action();
});

$('mark-text').addEventListener('input', ({ target }) => target.removeAttribute('aria-invalid'));
$('lesson-complete').addEventListener('click', () => {
    const before = $('lesson-complete').textContent.trim();
    setComplete();
    const label = $('lesson-complete').querySelector('span');
    const now = label.textContent;
    label.textContent = before;
    swapText(label, now); // dibujado de nuevo: el texto se releva desde el de antes
    $('lesson-complete').focus();
});
for (const id of ['lesson-prev', 'lesson-next']) $(id).addEventListener('click', (event) => { if ($(id).hasAttribute('aria-disabled')) event.preventDefault(); });

// Otras pestañas (por ejemplo, el campus) u otros dispositivos pueden cambiar el progreso o las marcas.
addEventListener('storage', ({ key }) => { if ([progressKey, 'solara-demo-marks'].includes(key) && total) renderPage(); });
addEventListener('solara:state', () => { if (total) renderPage(); });
// Compró el curso en otra pestaña: se vuelve a cargar y de ahí pasa a su aula.
addEventListener('solara:account', () => { if (hasAccess(courseId) !== owned) location.reload(); });

if (!total) {
    onLanguage(renderMissing);
} else if (!lessonOpen(index)) {
    onLanguage(() => { renderPage(); renderLocked(); });
} else {
    wireVideo();
    onLanguage(() => { renderPage(); renderSettings(); syncPlay(); syncVolume(); syncFull(); if (!$('center').hidden && video.paused) { if (video.error) renderProblem(); else renderCenter(); } });
}
