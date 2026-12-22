// Campus de Solara: el área de estudio a la que se llega al iniciar sesión. Tiene su propia
// navegación (barra lateral) y un espacio de clase para ver los cursos, separado del sitio público.
// DEMOSTRACIÓN: la cuenta y sus cursos vienen de `demoAccount` (data.js). El progreso, las notas, la
// actividad, las metas y los logros son los reales de este navegador (localStorage); ver campus-activity.js.
import { demoAccount, englishCourses, findCourse, pathsForCourse, courses, schools, isForSale, saleState, backend, mailboxes } from './data.js';
import { purchases, freeAccess } from './entitlements.js';
import { $, t, tr, lang, esc, courseText, levelText, lessonVideo, videoDuration, formatDuration, readProgress, onLanguage, setTitle, getSession, endSession, ring, teacherName, price, salePrice, saleLabel, saleTitleAttr, notifyButton } from './ui.js';
import {
    keys, store, readActivity, addWatchSeconds, recordLesson, streaks, week, heatmap, readGoal, saveGoal,
    readPosition, savePosition, readMarks, addMark, removeMark, readSaved, toggleSaved, readPrefs, savePrefs,
    readLog, recommendations, badges, clearActivity
} from './campus-activity.js';
import { readProfile, saveProfile, displayName, initials, validEmail, countries, avatarColors, interestOptions, profileKey, avatarMarkup } from './profile.js';
import { cropPhoto, photoProblem } from './photo-crop.js';
import { creditsView, creditsChip, reviewBlock, setupCreditsUI, earnedToast } from './campus-credits.js';
import { watchCredits, creditState, number as creditNumber } from './rewards.js';
import { verifyUrl, linkedinUrl, demoFolio, normalizeFolio, loadCertificates } from './certificates.js';
import { drawProgressCard, shareOrDownload } from './progress-card.js';
import { readFavorites, favoriteButton, postKey, loadPostTitles } from './favorites.js';

const progressKey = 'solara-demo-progress';
const notesKey = 'solara-demo-notes';
const lastKey = 'solara-demo-last';
const noticesKey = 'solara-campus-notices-hidden';

const saveProgress = (set) => store.write(progressKey, [...set]);
const readNotes = () => store.read(notesKey, {});
function saveNote(courseId, text) {
    const notes = readNotes();
    if (text.trim()) notes[courseId] = text; else delete notes[courseId];
    return store.write(notesKey, notes);
}

const locale = () => tr('es-CR', 'en-US');
const day = (date) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(date);
const shortDay = (date) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(date);
const weekday = (date) => new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(date).replace('.', '');
const count = (n, es, esMany, en, enMany) => `${n} ${n === 1 ? tr(es, en) : tr(esMany, enMany)}`;
const minutes = (seconds) => (seconds < 60 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`);
const clock = (seconds) => formatDuration(seconds) || '0:00';
const userName = () => displayName(t(demoAccount.name));
const avatar = (extra = '') => { const profile = readProfile(); return avatarMarkup({ name: userName(), color: profile.color, photo: profile.photo, extra }); };
// Foto elegida en el formulario y aún sin guardar: null = sin cambios, '' = quitarla.
let pendingPhoto = null;
const currentPhoto = () => pendingPhoto ?? readProfile().photo;
const statusLabel = (status) => ({ new: tr('Sin empezar', 'Not started'), active: tr('En curso', 'In progress'), done: tr('Completado', 'Completed') })[status];
const actionLabel = (status) => (status === 'done' ? tr('Repasar', 'Review') : status === 'new' ? tr('Empezar', 'Start') : tr('Continuar', 'Continue'));
// Página del reproductor (se abre en una pestaña nueva desde «Empezar» o «Continuar»).
// Catálogo y pagos dentro del campus (ya no se sale al sitio público).
const catalogHref = (id) => (id ? `#catalogo/${encodeURIComponent(id)}` : '#catalogo');
const cartKey = 'solara-demo-cart';
// Todas las clases se abren en el aula del campus (#curso/…), en la misma pestaña.
const playerHref = (id, index) => `#curso/${encodeURIComponent(id)}/${Math.max(index, 0) + 1}`;
const lessonHref = (id, index, time) => `#curso/${id}/${index + 1}${time ? `/${Math.floor(time)}` : ''}`;
const typing = (target) => target.closest('input, textarea, select, [contenteditable="true"]');

// Íconos de línea fina del diseño del campus (SVG en línea, color del texto).
const ICONS = {
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 10"/>',
    book: '<path d="M2 5.5C4.5 4 7.5 4 12 6c4.5-2 7.5-2 10-.5V19c-2.5-1.5-5.5-1.5-10 .5-4.5-2-7.5-2-10-.5Z"/><path d="M12 6v13.5"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5Z"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2"/>',
    megaphone: '<path d="M3 10v4h3l7 4V6l-7 4Z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-7 0-3-1.7-5.4-3.5-7.2.2 2-1 3.7-2.5 4.2C13 8 11.5 4.5 8.5 2c.5 3.5-1.5 6-3 8.2C4.6 11.6 5 13 5 15c0 4.2 3 7 7 7Z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H4v1.5A3.5 3.5 0 0 0 8 11M16 6h4v1.5a3.5 3.5 0 0 1-4 3.5"/><path d="M12 13v4M8 21h8M9.5 17h5"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="m6 7 1 14h10l1-14"/><path d="M9 7V4h6v3"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    copy: '<rect x="8" y="8" width="13" height="13"/><path d="M16 8V3H3v13h5"/>',
    linkedin: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7"/>',
    qr: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    card: '<rect x="2" y="5" width="20" height="14"/><path d="M2 10h20"/>',
    pencil: '<path d="m4 20 1-5L16 4l4 4L9 19Z"/>',
    cash: '<rect x="2" y="6" width="20" height="12"/><circle cx="12" cy="12" r="3"/>',
    cap: '<path d="M2 9.5 12 5l10 4.5-10 4.5Z"/><path d="M6 11.5V16c3.5 2.5 8.5 2.5 12 0v-4.5"/><path d="M22 9.5V15"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 21h4"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    notes: '<path d="M4 6h12M4 11h9M4 16h5"/><path d="m14.5 19.5 6-6-2-2-6 6-.5 2.5Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    circle: '<circle cx="12" cy="12" r="9"/>',
    playFill: '<path d="M7 4.5v15l12.5-7.5Z" fill="currentColor"/>',
    pauseFill: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>',
    chevronLeft: '<path d="m14.5 6-6 6 6 6"/>',
    chevronRight: '<path d="m9.5 6 6 6-6 6"/>',
    doc: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    mute: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z"/><path d="m16 10 4 4M20 10l-4 4"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
    expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    lock: '<rect x="4" y="10" width="16" height="11"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const icon = (name, extra = '') => `<svg class="cp-icon${extra ? ` ${extra}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
// Aviso visible en lo que todavía no existe (se muestra como en el diseño, sin funcionar).
const soonNote = () => `<span class="d-soon-note">${tr('Próximamente', 'Coming soon')}</span>`;
const soonAttrs = () => `aria-disabled="true" data-soon title="${tr('Próximamente', 'Coming soon')}"`;
const schoolName = (course) => { const school = schools.find((entry) => entry.topic === course.topic); return school ? t(school.title) : ''; };
// Tarjeta de dato (etiqueta en mayúsculas, ícono y valor con letra de título).
const statCard = (label, value, name, id = '') => `<div><dt><span>${label}</span>${icon(name)}</dt><dd${id ? ` id="${id}"` : ''}>${value}</dd></div>`;
const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function ago(at) {
    const rtf = new Intl.RelativeTimeFormat(tr('es', 'en'), { numeric: 'auto' });
    const seconds = (at - Date.now()) / 1000;
    for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) {
        if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
    }
    return tr('hace un momento', 'just now');
}

// Avisos breves (clase completada, logro obtenido…). La región es aria-live.
function toast(html, { tone = 'info' } = {}) {
    const box = $('campus-toasts');
    if (!box) return;
    const node = document.createElement('div');
    node.className = 'campus-toast';
    node.dataset.tone = tone;
    node.innerHTML = `<span>${html}</span><button type="button" aria-label="${tr('Cerrar aviso', 'Dismiss')}">✕</button>`;
    node.querySelector('button').addEventListener('click', () => node.remove());
    box.append(node);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => node.remove(), 6000);
}

// Cursos con acceso y su avance.
function library() {
    const progress = readProgress();
    const log = readLog();
    const owned = [
        ...purchases().map((purchase) => ({ id: purchase.course, source: 'purchase' })),
        ...freeAccess().map((id) => ({ id, source: 'free' }))
    ];
    return owned.map((entry, order) => {
        const course = findCourse(entry.id);
        const done = course.lessons.map((_, index) => progress.has(`${course.id}:${index}`));
        const completed = done.filter(Boolean).length;
        const next = done.indexOf(false);
        const status = completed === 0 ? 'new' : completed === course.lessons.length ? 'done' : 'active';
        const recent = log.find((event) => event.course === course.id)?.at ?? -order;
        return { ...entry, course, text: courseText(course), done, completed, total: course.lessons.length, next, status, recent, percent: Math.round((completed / course.lessons.length) * 100) };
    });
}

// La clase para «Continuar»: la última abierta si sigue pendiente; si no, la primera pendiente.
function resumeTarget(items) {
    const last = store.read(lastKey, null);
    const lastItem = items.find((item) => item.id === last?.course);
    if (lastItem && lastItem.status !== 'done') return { item: lastItem, lesson: lastItem.done[last.lesson] ? lastItem.next : last.lesson };
    const item = items.find((entry) => entry.status === 'active') ?? items.find((entry) => entry.status === 'new');
    return item ? { item, lesson: item.next } : null;
}

async function watchedSeconds(items) {
    const values = await Promise.all(items.flatMap((item) => item.course.lessons.map((_, index) => (item.done[index] ? videoDuration(lessonVideo(item.course, index)) : 0))));
    return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}

function readRoute() {
    const [view = 'inicio', id, lesson, time] = decodeURIComponent(location.hash.slice(1)).split('/');
    const views = ['inicio', 'cursos', 'progreso', 'certificados', 'favoritos', 'notas', 'perfil', 'creditos', 'catalogo', 'pagos', 'curso'];
    return { view: views.includes(view) ? view : 'inicio', id, lesson: Number(lesson) - 1, time: Number(time) || 0 };
}

const greeting = () => {
    const hour = new Date().getHours();
    return hour < 12 ? tr('Buenos días', 'Good morning') : hour < 19 ? tr('Buenas tardes', 'Good afternoon') : tr('Buenas noches', 'Good evening');
};

// Tarjeta de un curso propio: foto a la izquierda, avance y botón para seguir en el reproductor.
function courseCard(item) {
    const nextTitle = item.next >= 0 ? item.text.lessons[item.next][0] : '';
    return `<article class="campus-card" data-status="${item.status}" data-title="${esc(item.text.title)}" data-percent="${item.percent}" data-recent="${item.recent}">
        <div class="campus-card-media"><img src="./media/${item.course.image}.jpg" alt="" width="400" height="225" loading="lazy"><span class="campus-tag" data-status="${item.status}">${statusLabel(item.status)}</span></div>
        <div class="campus-card-body">
            <p class="campus-eyebrow">${esc(schoolName(item.course))}</p>
            <h3><a href="${playerHref(item.id, item.next)}">${esc(item.text.title)}</a></h3>
            <p class="campus-card-next">${item.status === 'done' ? tr('Completaste todas las clases.', 'You completed every lesson.') : `${item.status === 'new' ? tr('Primera clase:', 'First lesson:') : tr('Siguiente clase:', 'Next lesson:')} <strong>${tr('Clase', 'Lesson')} ${item.next + 1} · ${esc(nextTitle)}</strong>`}</p>
            <div class="campus-card-progress"><span>${tr('Progreso del curso', 'Course progress')} · ${tr(`${item.completed} de ${item.total} clases`, `${item.completed} of ${item.total} lessons`)}</span><strong>${item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
            <div class="campus-card-foot">
                <p class="campus-card-meta">${icon('award')} ${tr('Certificado de finalización', 'Certificate of completion')} · ${levelText(item.course.level)}</p>
                <a class="btn ${item.status === 'done' ? 'btn-outline' : 'btn-primary'} btn-small" href="${playerHref(item.id, item.next)}" tabindex="-1" aria-hidden="true">${item.status === 'done' ? tr('Repasar', 'Review') : item.status === 'new' ? tr('Empezar clase', 'Start lesson') : tr('Continuar clase', 'Continue lesson')} <span aria-hidden="true">▸</span></a>
            </div>
        </div>
    </article>`;
}

// Guardar un curso del catálogo: botón de marcador (como en el diseño), con nombre accesible.
function saveButton(id, { compact = false } = {}) {
    const saved = readSaved().includes(id);
    const title = courseText(findCourse(id)).title;
    if (compact) return `<button class="campus-bookmark" type="button" data-save="${id}" aria-pressed="${saved}" aria-label="${saved ? tr('Quitar de guardados:', 'Remove from saved:') : tr('Guardar para más adelante:', 'Save for later:')} ${esc(title)}" title="${saved ? tr('Guardado', 'Saved') : tr('Guardar', 'Save')}">${icon('bookmark')}</button>`;
    return `<button class="btn ${saved ? 'btn-outline' : 'btn-primary'} btn-small" type="button" data-save="${id}" aria-pressed="${saved}">${saved ? `✓ ${tr('Guardado', 'Saved')}` : `+ ${tr('Guardar', 'Save')}`}</button>`;
}

const saleTag = (course) => (!isForSale(course) ? tr('Próximamente', 'Coming soon') : saleState(course) === 'presale' ? saleLabel(course) : tr('Matrícula abierta', 'Enrollment open'));

function recoCard({ course, because }) {
    const text = courseText(course);
    return `<article class="reco-card">
        <div class="campus-card-media"><img src="./media/${course.image}.jpg" alt="" width="320" height="180" loading="lazy"><span class="campus-tag" data-status="${isForSale(course) ? 'open' : 'soon'}"${saleTitleAttr(course)}>${saleTag(course)}</span></div>
        <div class="reco-body">
            <div class="reco-head"><h3><a href="${catalogHref(course.id)}">${esc(text.title)}</a></h3>${saveButton(course.id, { compact: true })}</div>
            <p class="reco-why">${tr('Porque estudias', 'Because you study')} <strong>${esc(because.text.title)}</strong></p>
            <p class="muted">${esc(text.description)}</p>
            <div class="reco-actions"><span>${count(course.lessons.length, 'clase', 'clases', 'lesson', 'lessons')} · ${isForSale(course) ? price(course.price) : levelText(course.level)}</span><a class="campus-more" href="${catalogHref(course.id)}">${tr('Ver curso', 'View course')} ${icon('arrow')}</a></div>
        </div>
    </article>`;
}

function logText(event) {
    const course = findCourse(event.course);
    if (!course) return null;
    const text = courseText(course);
    if (event.type === 'lesson') return { icon: 'check', html: `${tr('Completaste', 'You completed')} <a href="${lessonHref(course.id, event.lesson)}">${esc(text.lessons[event.lesson]?.[0] ?? '')}</a> <small>${esc(text.title)}</small>` };
    if (event.type === 'mark') return { icon: 'notes', html: `${tr('Guardaste una marca en', 'You saved a mark in')} <a href="${lessonHref(course.id, event.lesson)}">${esc(text.lessons[event.lesson]?.[0] ?? '')}</a>` };
    if (event.type === 'saved') return { icon: 'bookmark', html: `${tr('Guardaste', 'You saved')} <a href="${catalogHref(course.id)}">${esc(text.title)}</a> ${tr('para más adelante', 'for later')}` };
    return null;
}

function activityList(limit) {
    const entries = readLog().map((event) => ({ event, text: logText(event) })).filter((entry) => entry.text).slice(0, limit);
    if (!entries.length) return `<p class="campus-quiet">${tr('Aquí verás lo que vayas haciendo: clases completadas, marcas y cursos guardados.', 'Your activity shows up here: completed lessons, marks and saved courses.')}</p>`;
    return `<ol class="campus-feed">${entries.map(({ event, text }) => `<li><span class="feed-icon">${icon(text.icon)}</span><span>${text.html}</span><time datetime="${new Date(event.at).toISOString()}">${ago(event.at)}</time></li>`).join('')}</ol>`;
}

function badgeTile(badge) {
    return `<li class="badge-tile" data-earned="${badge.earned}">
        <span class="badge-top"><span class="badge-seal" aria-hidden="true">${badge.icon}</span>${badge.earned ? `<span class="badge-flag">${tr('Logrado', 'Earned')}</span>` : ''}</span>
        <strong>${esc(t(badge.title))}</strong>
        <small>${esc(t(badge.text))}</small>
        <span class="badge-state">${badge.earned ? `${tr('Obtenido', 'Earned')} · ${shortDay(new Date(badge.earnedAt))}` : `<span class="sr-only">${tr('Pendiente:', 'Locked:')} </span>${badge.progress}`}</span>
    </li>`;
}

// Tarjeta «Tu semana»: meta de clases editable, racha y los siete días de la semana.
function weekCard() {
    const goal = readGoal();
    const current = week();
    const streak = streaks();
    const percent = Math.min(100, Math.round((current.lessons / goal) * 100));
    return `<section class="campus-week" aria-labelledby="week-title">
        <div class="week-goal">
            ${ring(percent, 76)}
            <div>
                <h2 id="week-title">${tr('Tu semana', 'Your week')}</h2>
                <p class="muted">${current.lessons >= goal ? tr('Cumpliste tu meta. ¡Muy bien!', 'You reached your goal. Well done!') : tr(`${current.lessons} de ${goal} clases de tu meta`, `${current.lessons} of ${goal} lessons of your goal`)} · ${minutes(current.seconds)} ${tr('de video', 'of video')}</p>
                <div class="goal-stepper" role="group" aria-label="${tr('Meta semanal', 'Weekly goal')}">
                    <button type="button" data-goal="-1" aria-label="${tr('Bajar la meta', 'Lower the goal')}" ${goal <= 1 ? 'disabled' : ''}>−</button>
                    <output id="goal-value" aria-live="polite">${count(goal, 'clase', 'clases', 'lesson', 'lessons')} / ${tr('semana', 'week')}</output>
                    <button type="button" data-goal="1" aria-label="${tr('Subir la meta', 'Raise the goal')}" ${goal >= 14 ? 'disabled' : ''}>+</button>
                </div>
            </div>
        </div>
        <div class="week-streak" data-active="${streak.current > 0}">
            <p class="week-streak-value"><strong id="streak-value">${streak.current}</strong> ${streak.current === 1 ? tr('día de racha', 'day streak') : tr('días de racha', 'day streak')}</p>
            <small>${streak.today ? tr('Hoy ya estudiaste.', 'You studied today.') : streak.current ? tr('Estudia hoy para no perderla.', 'Study today to keep it.') : tr('Completa una clase o mira un video para empezar.', 'Complete a lesson or watch a video to start.')} ${tr('Mejor racha:', 'Best:')} ${streak.best}</small>
        </div>
        <ol class="week-days" aria-label="${tr('Días de esta semana', 'Days this week')}">${current.days.map((entry) => `<li data-active="${entry.active}" data-today="${entry.isToday}" data-future="${entry.future}">
            <span>${weekday(entry.date)}</span>
            <span class="week-dot" aria-hidden="true">${entry.lessons || (entry.active ? '•' : '')}</span>
            <span class="sr-only">${entry.active ? `${count(entry.lessons, 'clase', 'clases', 'lesson', 'lessons')}, ${minutes(entry.seconds)}` : tr('sin estudio', 'no study')}</span>
        </li>`).join('')}</ol>
    </section>`;
}

// ── Vistas ────────────────────────────────────────────────────────────────────────────────

function homeView(items) {
    const lessons = items.reduce((sum, item) => sum + item.total, 0);
    const done = items.reduce((sum, item) => sum + item.completed, 0);
    const percent = lessons ? Math.round((done / lessons) * 100) : 0;
    const certificates = items.filter((item) => item.status === 'done').length;
    const resume = resumeTarget(items);
    const nextSteps = items.flatMap((item) => pathsForCourse(item.id).map((path) => {
        const nextId = path.courses[path.courses.indexOf(item.id) + 1];
        return nextId && !items.some((entry) => entry.id === nextId) ? { path, course: findCourse(nextId) } : null;
    })).filter(Boolean).filter((entry, index, list) => list.findIndex((other) => other.course.id === entry.course.id) === index).slice(0, 4);
    const picks = recommendations(items, 3);
    const badgeState = badges(items).list;
    const shown = [...badgeState.filter((badge) => badge.earned).sort((a, b) => b.earnedAt - a.earnedAt), ...badgeState.filter((badge) => !badge.earned)].slice(0, 4);
    const noticesHidden = (() => { try { return sessionStorage.getItem(noticesKey) === '1'; } catch { return false; } })();
    const notices = [[tr('Bienvenida al campus virtual', 'Welcome to the virtual campus'), tr('Tus cursos, tu progreso, tus pagos y tu certificado están en este mismo lugar.', 'Your courses, progress, payments and certificate are all in this one place.')]];
    return `<section class="campus-box campus-hello">
            <div class="campus-hello-row">
                <div><p class="campus-eyebrow">${day(new Date())}</p>
                    <h1 id="view-title">${greeting()}, ${esc(userName())}</h1>
                    <p class="muted">${done ? tr(`Llevas ${done} de ${lessons} clases. Sigue a tu ritmo.`, `You have done ${done} of ${lessons} lessons. Keep your own pace.`) : tr('Todavía no empiezas ninguna clase. Te dejamos la primera lista.', 'You have not started any lesson yet. The first one is ready for you.')}</p></div>
                ${ring(percent, 84)}
            </div>
            ${resume ? `<article class="campus-resume">
                <img src="./media/${resume.item.course.image}.jpg" alt="" width="520" height="300">
                <div class="campus-resume-body">
                    <p class="campus-eyebrow">${resume.item.status === 'new' ? tr('Empieza aquí', 'Start here') : tr('Continúa donde lo dejaste', 'Pick up where you left off')}</p>
                    <h2>${esc(resume.item.text.title)}</h2>
                    <p class="campus-resume-lesson"><span class="check-mark" aria-hidden="true">${resume.lesson + 1}</span>${tr('Clase', 'Lesson')} ${resume.lesson + 1}: ${esc(resume.item.text.lessons[resume.lesson][0])}</p>
                    ${readPosition(resume.item.id, resume.lesson) > 3 ? `<p class="muted campus-resume-at">${tr('Quedaste en el minuto', 'You stopped at')} ${clock(readPosition(resume.item.id, resume.lesson))}</p>` : ''}
                    <div class="campus-card-progress"><span>${resume.item.completed}/${resume.item.total} ${tr('clases', 'lessons')}</span><strong>${resume.item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${resume.item.percent}%"></span></span></div>
                    <a class="btn btn-primary" href="${playerHref(resume.item.id, resume.lesson)}">${resume.item.status === 'new' ? tr('Empezar la clase', 'Start the lesson') : tr('Continuar la clase', 'Continue the lesson')} <span aria-hidden="true">▸</span></a>
                </div>
            </article>` : !items.length ? `<div class="campus-empty is-row"><p>${tr('Todavía no tienes cursos. Elige uno en el catálogo para empezar.', 'You don’t have any courses yet. Pick one in the catalog to get started.')}</p><a class="btn btn-primary btn-small" href="#catalogo">${tr('Ver el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>`
                : `<div class="campus-empty is-row"><p>${tr('Completaste todas tus clases. Puedes descargar tus certificados.', 'You completed every lesson. You can get your certificates.')}</p><a class="btn btn-primary btn-small" href="#certificados">${tr('Ver certificados', 'View certificates')} ${icon('arrow')}</a></div>`}
        </section>
        <dl class="campus-stats">
            ${statCard(tr('Clases completadas', 'Lessons completed'), `${done}<small>/${lessons}</small>`, 'check')}
            ${statCard(tr('Cursos en marcha', 'Courses in progress'), `${items.filter((item) => item.status === 'active').length}<small>/${items.length}</small>`, 'book')}
            ${statCard(tr('Video de clases completadas', 'Video of completed lessons'), '—', 'play', 'stat-watched')}
            ${statCard(tr('Certificados', 'Certificates'), `${certificates}<small>/${items.length}</small>`, 'award')}
        </dl>
        ${noticesHidden ? '' : `<section class="campus-notices" aria-labelledby="notices-title">
            ${icon('megaphone', 'notice-icon')}
            <h2 id="notices-title">${tr('Avisos del campus', 'Campus notices')}</h2>
            <ul>${notices.map(([title, text]) => `<li><strong>${title}</strong> — ${text}</li>`).join('')}</ul>
            <button class="campus-icon-btn" type="button" id="notices-close" aria-label="${tr('Ocultar los avisos', 'Hide the notices')}">${icon('close')}</button>
        </section>`}
        ${weekCard()}
        <section class="campus-box" aria-labelledby="your-courses-title">
            <div class="campus-section-head is-tight"><h2 id="your-courses-title">${tr('Tus cursos', 'Your courses')}</h2><a class="campus-more" href="#cursos">${tr('Ver todos', 'View all')} ${icon('arrow')}</a></div>
            ${items.length ? `<div class="campus-list">${items.map(courseCard).join('')}</div>` : `<p class="campus-quiet">${tr('Cuando te matricules en un curso, aparecerá aquí.', 'Once you enroll in a course, it will show up here.')}</p>`}
        </section>
        ${picks.length ? `<section class="campus-box" aria-labelledby="for-you-title">
            <div class="campus-section-head is-tight"><div><h2 id="for-you-title">${tr('Para ti', 'For you')}</h2><p class="muted campus-sub">${tr('Cursos del catálogo con los mismos temas que estás estudiando. Guárdalos para tenerlos a mano.', 'Catalog courses on the topics you are studying. Save them to keep them close.')}</p></div><a class="campus-more" href="#catalogo">${tr('Explorar el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>
            <div class="reco-grid">${picks.map(recoCard).join('')}</div>
        </section>` : ''}
        <div class="campus-two">
            <section class="campus-box" aria-labelledby="feed-title"><div class="campus-section-head is-tight"><h2 id="feed-title">${tr('Actividad reciente', 'Recent activity')}</h2><a class="campus-more" href="#progreso">${tr('Mi progreso', 'My progress')} ${icon('arrow')}</a></div>${activityList(5)}</section>
            <section class="campus-box" aria-labelledby="badges-title"><div class="campus-section-head is-tight"><h2 id="badges-title">${tr('Logros', 'Achievements')}</h2><span class="campus-count">${badgeState.filter((badge) => badge.earned).length}/${badgeState.length}</span></div>
                <ul class="badge-grid is-compact">${shown.map(badgeTile).join('')}</ul></section>
        </div>
        ${nextSteps.length ? `<section class="campus-box" aria-labelledby="next-title"><div class="campus-section-head is-tight"><h2 id="next-title">${tr('Siguiente en tus rutas', 'Next in your paths')}</h2></div>
        <ul class="campus-next">${nextSteps.map(({ path, course }) => `<li><a href="${catalogHref(course.id)}">
            <img src="./media/${course.image}.jpg" alt="" width="72" height="48"><span><strong>${esc(courseText(course).title)}</strong><small>${esc(t(path.title))}</small></span>
            <span class="campus-tag" data-status="${isForSale(course) ? 'open' : 'soon'}">${!isForSale(course) ? tr('Próximamente', 'Coming soon') : tr('Ver curso', 'View course')}</span></a></li>`).join('')}</ul></section>` : ''}`;
}

function coursesView(items) {
    const filters = [['all', tr('Todos', 'All'), items.length], ...['active', 'new', 'done'].map((status) => [status, statusLabel(status), items.filter((item) => item.status === status).length])];
    const saved = readSaved().map(findCourse).filter(Boolean);
    const picks = recommendations(items, 6);
    return `<div class="campus-page-head is-row">
            <h1 id="view-title">${tr('Mis cursos', 'My courses')}</h1>
            <div class="campus-toolbar">
                <div class="filter-chips campus-chips" id="course-filters" role="group" aria-label="${tr('Filtrar por estado', 'Filter by status')}">${filters.map(([id, label, total], index) =>
                    `<button type="button" data-filter="${id}" aria-pressed="${index === 0}">${label} <span>${total}</span></button>`).join('')}</div>
                <label class="campus-select"><span>${tr('Ordenar', 'Sort')}</span>
                    <select id="course-sort"><option value="recent">${tr('Actividad reciente', 'Recent activity')}</option><option value="progress">${tr('Más avance', 'Most progress')}</option><option value="title">${tr('Nombre', 'Name')}</option></select></label>
            </div>
        </div>
        <div class="campus-list" id="campus-course-grid">${[...items].sort((a, b) => b.recent - a.recent).map(courseCard).join('')}</div>
        <p class="campus-empty" id="courses-empty" ${items.length ? 'hidden' : ''}>${items.length ? tr('No tienes cursos con este estado.', 'You have no courses with this status.') : tr('Todavía no tienes cursos. Elige uno en el catálogo para empezar.', 'You don’t have any courses yet. Pick one in the catalog to get started.')}</p>
        <div class="campus-section-head"><h2>${tr('Guardados para más adelante', 'Saved for later')}</h2><span class="campus-count">${saved.length}</span></div>
        ${saved.length ? `<ul class="campus-next" id="saved-list">${saved.map((course) => `<li><div class="campus-next-row">
            <a href="${catalogHref(course.id)}"><img src="./media/${course.image}.jpg" alt="" width="72" height="48"><span><strong>${esc(courseText(course).title)}</strong><small>${course.level ? levelText(course.level) : tr('En preparación', 'In preparation')} · ${!isForSale(course) ? tr('Próximamente', 'Coming soon') : tr('Disponible', 'Available')}</small></span></a>
            <button class="btn btn-outline btn-small" type="button" data-save="${course.id}" aria-pressed="true" aria-label="${tr('Quitar de guardados:', 'Remove from saved:')} ${esc(courseText(course).title)}">${tr('Quitar', 'Remove')}</button></div></li>`).join('')}</ul>`
            : `<p class="campus-quiet">${tr('No tienes cursos guardados. Usa el ícono de marcador en cualquier curso para guardarlo aquí.', 'You have no saved courses. Use the bookmark icon on any course to save it here.')}</p>`}
        ${picks.length ? `<div class="campus-section-head"><h2>${tr('Para ti', 'For you')}</h2><a class="campus-more" href="#catalogo">${tr('Explorar el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>
        <div class="reco-grid">${picks.map(recoCard).join('')}</div>` : ''}`;
}

function progressView(items) {
    const streak = streaks();
    const current = week();
    const goal = readGoal();
    const grid = heatmap(16);
    const activity = readActivity();
    const studyDays = Object.values(activity).filter((entry) => entry.lessons > 0 || entry.seconds >= 30).length;
    const totalSeconds = Object.values(activity).reduce((sum, entry) => sum + (entry.seconds ?? 0), 0);
    const marks = readMarks();
    const notes = readNotes();
    const badgeState = badges(items).list;
    const first = grid[0][0].date;
    const events = readLog().filter((event) => logText(event)).length;
    const days = (n) => (n === 1 ? tr('día', 'day') : tr('días', 'days'));
    // Nombre del mes sobre la primera semana de cada mes.
    const monthName = (date) => new Intl.DateTimeFormat(locale(), { month: 'short' }).format(date).replace('.', '');
    const months = grid.map((column, index) => (index === 0 || column[0].date.getMonth() !== grid[index - 1][0].date.getMonth() ? monthName(column[0].date) : ''));
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Mi progreso', 'My progress')}</h1>
            <p class="campus-sub">${tr('Tu actividad de estudio en este navegador: días con clases, tiempo de video, metas y logros.', 'Your study activity in this browser: days with lessons, video time, goals and achievements.')}</p>
            <div class="campus-head-actions">
                <button class="btn btn-primary btn-small" type="button" data-progress-image="share">${icon('upload')} ${tr('Compartir mi progreso', 'Share my progress')}</button>
                <button class="btn btn-outline btn-small" type="button" data-progress-image="download">${icon('download')} ${tr('Descargar imagen', 'Download image')}</button>
            </div></div>
        <dl class="campus-stats">
            ${statCard(tr('Racha actual', 'Current streak'), `${streak.current}<small> ${days(streak.current)}</small>`, 'flame')}
            ${statCard(tr('Mejor racha', 'Best streak'), `${streak.best}<small> ${days(streak.best)}</small>`, 'trophy')}
            ${statCard(tr('Esta semana', 'This week'), `${current.lessons}<small>/${goal} ${tr('clases', 'lessons')}</small>`, 'flag')}
            ${statCard(tr('Video visto en el campus', 'Video watched in the campus'), minutes(totalSeconds), 'play')}
        </dl>
        <section class="campus-box" aria-labelledby="heat-title">
            <div class="campus-section-head is-tight"><h2 id="heat-title">${tr('Días de estudio', 'Study days')}</h2><span class="campus-count">${tr(`${studyDays} ${days(studyDays)} activos`, `${studyDays} active ${days(studyDays)}`)} · ${tr('últimas 16 semanas', 'last 16 weeks')}</span></div>
            <div class="campus-sub-box">
                <div class="heatmap-wrap">
                    <ol class="heatmap-rows" aria-hidden="true">${[0, 2, 4, 6].map((row) => `<li style="grid-row:${row + 2}">${weekday(grid[0][row].date)}</li>`).join('')}</ol>
                    <div class="heatmap-grid">
                        <ol class="heat-months" aria-hidden="true">${months.map((name) => `<li>${name}</li>`).join('')}</ol>
                        <div class="heatmap" role="img" aria-label="${tr(`Mapa de actividad desde el ${shortDay(first)}: ${studyDays} días con estudio.`, `Activity map since ${shortDay(first)}: ${studyDays} study days.`)}">
                            ${grid.map((column) => `<div class="heat-col">${column.map((cell) => `<span class="heat" data-level="${cell.level}" data-future="${cell.future}" title="${esc(`${shortDay(cell.date)} · ${count(cell.lessons, 'clase', 'clases', 'lesson', 'lessons')} · ${minutes(cell.seconds)}`)}"></span>`).join('')}</div>`).join('')}
                        </div>
                    </div>
                </div>
                <div class="heat-foot"><span>${tr('Pasa el cursor sobre un día para ver el detalle', 'Hover over a day to see the details')}</span>
                    <p class="heat-legend" aria-hidden="true">${tr('Menos', 'Less')} ${[0, 1, 2, 3, 4].map((level) => `<span class="heat" data-level="${level}"></span>`).join('')} ${tr('Más', 'More')}</p></div>
            </div>
        </section>
        <section class="campus-box" aria-labelledby="courses-progress-title">
            <div class="campus-section-head is-tight"><h2 id="courses-progress-title">${tr('Avance por curso', 'Progress by course')}</h2><a class="campus-more" href="#cursos">${tr('Ir a mis cursos', 'Go to my courses')} ${icon('arrow')}</a></div>
            ${items.length ? `<ul class="campus-course-bars">${items.map((item) => `<li class="campus-sub-box">
                <div><p class="campus-eyebrow">${statusLabel(item.status)} · ${esc(schoolName(item.course))}</p>
                    <a href="${lessonHref(item.id, Math.max(item.next, 0))}"><strong>${esc(item.text.title)}</strong></a>
                    <small>${tr(`${item.completed} de ${item.total} clases completadas`, `${item.completed} of ${item.total} lessons completed`)} · ${count(marks.filter((mark) => mark.course === item.id).length, 'marca', 'marcas', 'mark', 'marks')} · ${notes[item.id] ? tr('con notas', 'with notes') : tr('sin notas', 'no notes')}</small></div>
                <div class="campus-course-total"><span>${tr('Avance total', 'Total progress')}</span><strong>${item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
            </li>`).join('')}</ul>` : `<p class="campus-quiet">${tr('Cuando te matricules en un curso, verás aquí tu avance.', 'Once you enroll in a course, your progress shows up here.')}</p>`}
        </section>
        <section class="campus-box" aria-labelledby="all-badges-title">
            <div class="campus-section-head is-tight"><h2 id="all-badges-title">${tr('Logros', 'Achievements')}</h2><span class="campus-count is-accent">${badgeState.filter((badge) => badge.earned).length}/${badgeState.length} ${tr('desbloqueados', 'unlocked')}</span></div>
            <ul class="badge-grid">${badgeState.map(badgeTile).join('')}</ul>
        </section>
        <section class="campus-box" aria-labelledby="log-title">
            <div class="campus-section-head is-tight"><h2 id="log-title">${tr('Historial', 'History')}</h2><span class="campus-count">${count(events, 'evento reciente', 'eventos recientes', 'recent event', 'recent events')}</span></div>
            ${activityList(20)}
            <div class="campus-reset"><small class="muted">${tr('Borra la racha, el historial, las posiciones de video y los logros. No toca tu progreso ni tus notas.', 'Clears the streak, history, video positions and achievements. Your progress and notes stay.')}</small>
                <button class="btn btn-outline btn-small" type="button" id="activity-reset">${icon('trash')} ${tr('Borrar mi actividad de este navegador', 'Clear my activity in this browser')}</button></div>
        </section>`;
}

// Certificados emitidos por el servidor (curso → certificado). null hasta que se cargan.
let issued = null;
async function refreshCertificates() {
    const loaded = await loadCertificates();
    if (!loaded) return;
    const changed = JSON.stringify([...loaded]) !== JSON.stringify([...(issued ?? [])]);
    issued = loaded;
    if (changed && readRoute().view === 'certificados') render();
}

// Certificado de un curso terminado: el del servidor, o uno de ejemplo en la demostración.
function certificateOf(item) {
    if (!backend) return { folio: demoFolio(item.id), name: userName(), issuedAt: new Date().toISOString(), demo: true, revoked: false };
    const row = issued?.get(item.id);
    return row ? { ...row, demo: false } : null;
}

function certificateActions(item, cert) {
    if (!cert) return `<p class="cert-wait" role="status">${tr('Estamos emitiendo tu certificado con su folio. Aparecerá aquí en unos segundos.', 'We are issuing your certificate with its number. It will appear here in a few seconds.')}</p>`;
    if (cert.revoked) return `<p class="cert-revoked" role="status">${tr('Este certificado fue anulado. Escríbenos si crees que es un error.', 'This certificate was revoked. Write to us if you think this is a mistake.')}</p>`;
    const title = cert.demo ? item.text.title : tr(cert.titleEs, cert.titleEn);
    const share = cert.demo
        ? `<button class="btn btn-linkedin d-soon" type="button" aria-disabled="true" data-linkedin-demo>${icon('linkedin')} ${tr('Agregar a LinkedIn', 'Add to LinkedIn')}</button>
           <p class="d-soon-note">${tr('En la demostración el certificado no es real, así que no se puede agregar a LinkedIn.', 'In the demo the certificate is not real, so it cannot be added to LinkedIn.')}</p>`
        : `<a class="btn btn-linkedin" href="${esc(linkedinUrl({ title, folio: cert.folio, issuedAt: cert.issuedAt }))}" target="_blank" rel="noopener">${icon('linkedin')} ${tr('Agregar a LinkedIn', 'Add to LinkedIn')}<span class="sr-only"> (${tr('se abre en otra pestaña', 'opens in a new tab')})</span></a>`;
    return `<button class="btn btn-primary" type="button" data-certificate="${item.id}">${icon('download')} ${tr('Ver y descargar', 'View and download')}</button>
        ${share}
        <button class="btn btn-outline" type="button" data-copy-verify="${esc(verifyUrl(cert.folio))}">${icon('copy')} ${tr('Copiar enlace de verificación', 'Copy verification link')}</button>`;
}

function certificatesView(items) {
    const ready = items.filter((item) => item.status === 'done');
    const pending = items.filter((item) => item.status !== 'done');
    const lessonsDone = items.reduce((sum, item) => sum + item.completed, 0);
    const lessonsTotal = items.reduce((sum, item) => sum + item.total, 0);
    const overall = lessonsTotal ? Math.round((lessonsDone / lessonsTotal) * 100) : 0;
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Certificados', 'Certificates')}</h1>
            <p class="campus-sub">${tr('Al completar todas las clases de un curso se desbloquea su certificado de finalización. No es una acreditación profesional oficial.', 'Completing every lesson of a course unlocks its certificate of completion. It is not an official professional accreditation.')}</p></div>
        <dl class="campus-stats is-three">
            ${statCard(tr('Certificados disponibles', 'Certificates available'), ready.length, 'award')}
            ${statCard(tr('Clases completadas', 'Lessons completed'), `${lessonsDone}<small>/${lessonsTotal}</small>`, 'clock')}
            ${statCard(tr('En progreso', 'In progress'), pending.length, 'check')}
        </dl>
        <section class="campus-box" aria-labelledby="certs-ready-title">
            <div class="campus-section-head is-tight"><h2 id="certs-ready-title">${tr('Certificados disponibles', 'Certificates available')}</h2><span class="campus-count">${ready.length}</span></div>
            ${ready.length ? `<ul class="campus-certs">${ready.map((item) => `<li class="campus-cert" data-ready="true">
                <div class="cert-paper" aria-hidden="true">
                    <div class="cert-paper-head"><img src="./media/solara-flor.png" alt="" width="34" height="34"><p>Solara Field School<small>${tr('Certificado de finalización', 'Certificate of completion')}</small></p>${backend ? '' : `<span class="cert-paper-tag">${tr('Demostración', 'Demo')}</span>`}</div>
                    <p class="cert-paper-kicker">${tr('Otorgado a', 'Awarded to')}</p>
                    <p class="cert-paper-name">${esc(certificateOf(item)?.name ?? userName())}</p>
                    <p class="cert-paper-text">${tr('Por completar todas las clases del curso:', 'For completing every lesson of the course:')}</p>
                    <p class="cert-paper-course">${esc(item.text.title)}</p>
                    <p class="cert-paper-foot"><strong>${count(item.total, 'clase', 'clases', 'lesson', 'lessons')} · ${levelText(item.course.level)}</strong><span>${esc(teacherName(item.id))}</span></p>
                </div>
                <div class="cert-side">
                    <p class="campus-eyebrow">${tr('Estado del certificado', 'Certificate status')}</p>
                    <h3>${tr('Completado', 'Completed')} · 100%</h3>
                    <p class="muted">${tr('Certificado de finalización de Solara Field School. No es una acreditación profesional oficial.', 'Solara Field School certificate of completion. It is not an official professional accreditation.')}</p>
                    <dl class="cert-facts">
                        <div><dt>${tr('Curso', 'Course')}</dt><dd>${esc(item.text.title)}</dd></div>
                        <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${item.completed}/${item.total}</dd></div>
                        <div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(item.id))}</dd></div>
                        ${certificateOf(item) ? `<div><dt>${tr('Folio', 'Number')}</dt><dd class="cert-folio">${esc(certificateOf(item).folio)}</dd></div>
                        <div><dt>${tr('Emitido', 'Issued')}</dt><dd>${day(new Date(certificateOf(item).issuedAt))}</dd></div>` : ''}
                    </dl>
                    <div class="cert-actions">${certificateActions(item, certificateOf(item))}</div>
                    ${reviewBlock(item)}
                </div>
            </li>`).join('')}</ul>` : `<p class="campus-quiet">${tr('Todavía no tienes certificados. Completa todas las clases de un curso para desbloquear su certificado de finalización.', 'You have no certificates yet. Complete every lesson of a course to unlock its certificate of completion.')}</p>`}
        </section>
        ${pending.length ? `<section class="campus-box" aria-labelledby="certs-next-title">
            <div class="campus-section-head is-tight"><h2 id="certs-next-title">${tr('En progreso hacia tu próximo certificado', 'On your way to your next certificate')}</h2><span class="campus-count">${overall}% ${tr('completado', 'complete')}</span></div>
            <ul class="campus-cert-next">${pending.map((item) => `<li class="campus-sub-box" data-ready="false">
                <div><p class="campus-eyebrow">${tr(`Faltan ${item.total - item.completed} ${item.total - item.completed === 1 ? 'clase' : 'clases'}`, `${item.total - item.completed} ${item.total - item.completed === 1 ? 'lesson' : 'lessons'} to go`)}</p>
                    <strong>${esc(item.text.title)}</strong>
                    <small>${tr(`Completa las ${item.total} clases para desbloquear tu certificado de finalización.`, `Complete all ${item.total} lessons to unlock your certificate of completion.`)}</small>
                    <span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
                <a class="btn btn-primary btn-small" href="${lessonHref(item.id, item.next)}">${item.status === 'new' ? tr('Empezar curso', 'Start course') : tr('Continuar curso', 'Continue course')} ${icon('arrow')}</a>
            </li>`).join('')}</ul>
        </section>` : ''}
        <section class="campus-box campus-verify" aria-labelledby="verify-title">
            <div><h2 id="verify-title">${tr('Verificador de folio', 'Certificate number checker')}</h2>
                <p class="muted">${tr('Revisa si un certificado de Solara Field School es auténtico con el folio que aparece en él.', 'Check whether a Solara Field School certificate is genuine using the number printed on it.')}</p></div>
            <form class="campus-verify-form" id="verify-form" novalidate><label class="sr-only" for="verify-code">${tr('Folio del certificado', 'Certificate number')}</label>
                <input id="verify-code" type="text" autocomplete="off" spellcheck="false" maxlength="20" placeholder="SFS-XXXX-XXXX" aria-describedby="verify-msg">
                <button class="btn btn-outline" type="submit">${icon('qr')} ${tr('Verificar folio', 'Check number')}</button>
                <p class="form-message" id="verify-msg" role="status" aria-live="polite"></p></form>
        </section>`;
}

function markItem(mark, item, { withLesson = false } = {}) {
    const lessonTitle = item.text.lessons[mark.lesson]?.[0] ?? '';
    return `<li class="mark-item" data-mark="${mark.id}">
        <a class="mark-time" href="${lessonHref(item.id, mark.lesson, mark.time)}" data-seek="${mark.time}" aria-label="${tr('Ir a', 'Go to')} ${clock(mark.time)}${withLesson ? ` · ${esc(lessonTitle)}` : ''}">${icon('play')}${clock(mark.time)}</a>
        <span class="mark-text">${withLesson ? `<small>${tr('Clase', 'Lesson')} ${mark.lesson + 1} · ${esc(lessonTitle)}</small>` : ''}${esc(mark.text)}</span>
        <button class="icon-btn" type="button" data-remove-mark="${mark.id}" aria-label="${tr('Borrar marca', 'Delete mark')} ${clock(mark.time)}">${icon('trash')}</button>
    </li>`;
}

// ── Mis favoritos: los cursos y artículos del blog que le gustaron (el corazón de las tarjetas) ──
// Los artículos se piden aparte (/api/posts); mientras llegan, la lista muestra «Cargando…».
let postTitles = null;
function refreshFavoritePosts() {
    if (postTitles) return;
    loadPostTitles().then((list) => {
        postTitles = list;
        if (readRoute().view === 'favoritos') render();
    });
}
document.addEventListener('solara:favorites', () => { if (readRoute().view === 'favoritos') render(); });

function favoritesView(items) {
    const list = readFavorites();
    const owned = new Set(items.map((item) => item.id));
    const liked = courses.filter((course) => list.has(course.id) && !course.archived);
    const posts = (postTitles ?? []).filter((post) => list.has(postKey(post.id)));
    const courseCards = liked.map((course) => {
        const { title } = courseText(course);
        const href = owned.has(course.id) ? `#curso/${encodeURIComponent(course.id)}/1` : `./curso.html?curso=${encodeURIComponent(course.id)}`;
        return `<li class="fav-card">${favoriteButton(course.id, title, 'is-row')}
            <a href="${href}"><img src="./media/${esc(course.image)}.jpg" alt="" width="320" height="200" loading="lazy">
            <span class="fav-card-body"><strong>${esc(title)}</strong><small>${owned.has(course.id) ? tr('Ya es tuyo · Seguir', 'Already yours · Continue') : isForSale(course) ? salePrice(course) : tr('Próximamente', 'Coming soon')}</small></span></a></li>`;
    }).join('');
    const postCards = posts.map((post) => {
        const title = tr(post.es, post.en);
        return `<li class="fav-card">${favoriteButton(postKey(post.id), title, 'is-row')}
            <a href="./articulo.html?post=${encodeURIComponent(post.id)}"><img src="./media/${esc(post.image)}.jpg" alt="" width="320" height="200" loading="lazy">
            <span class="fav-card-body"><strong>${esc(title)}</strong><small>${tr('Leer artículo', 'Read article')}</small></span></a></li>`;
    }).join('');
    const empty = (text, href, link) => `<div class="campus-empty is-row"><p>${text}</p><a class="btn btn-outline btn-small" href="${href}">${link}</a></div>`;
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Mis favoritos', 'My favorites')}</h1>
            <p class="campus-sub">${tr('Los cursos y artículos que marcaste con el corazón. Se guardan en tu cuenta.', 'The courses and articles you marked with the heart. They are saved to your account.')}</p></div>
        <section class="campus-box" aria-labelledby="fav-courses-title">
            <div class="campus-section-head is-tight"><h2 id="fav-courses-title">${tr('Cursos', 'Courses')}</h2><span class="campus-count">${liked.length}</span></div>
            ${liked.length ? `<ul class="fav-grid">${courseCards}</ul>` : empty(tr('Todavía no marcaste cursos. Toca el corazón de un curso en el catálogo.', 'You haven’t liked any courses yet. Tap the heart on a course in the catalog.'), './catalogo.html', tr('Ver el catálogo', 'See the catalog'))}
        </section>
        <section class="campus-box" aria-labelledby="fav-posts-title">
            <div class="campus-section-head is-tight"><h2 id="fav-posts-title">${tr('Artículos del blog', 'Blog articles')}</h2><span class="campus-count">${postTitles ? posts.length : ''}</span></div>
            ${!postTitles ? `<p class="campus-sub">${tr('Cargando…', 'Loading…')}</p>` : posts.length ? `<ul class="fav-grid">${postCards}</ul>` : empty(tr('Todavía no marcaste artículos. Toca el corazón de un artículo en el blog.', 'You haven’t liked any articles yet. Tap the heart on an article in the blog.'), './blog.html', tr('Ir al blog', 'Go to the blog'))}
        </section>`;
}

function notesView(items) {
    const notes = readNotes();
    const marks = readMarks();
    const own = (item) => marks.filter((mark) => mark.course === item.id);
    const markCount = items.reduce((sum, item) => sum + own(item).length, 0);
    const bookCount = items.filter((item) => notes[item.id]?.trim()).length;
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mis notas', 'My notes')}</h1>
            <p class="campus-sub">${tr('Tus apuntes de campo y tus marcas de tiempo en video, guardados por curso. Se guardan mientras escribes, solo en este navegador.', 'Your field notes and timestamped video marks, saved by course. They save as you type, only in this browser.')}</p></div>
            <div class="campus-toolbar">
                <button class="btn btn-outline btn-small" type="button" id="notes-export">${icon('download')} ${tr('Descargar en .txt', 'Download as .txt')}</button>
                <span class="campus-soon-wrap"><button class="btn btn-primary btn-small d-soon" type="button" ${soonAttrs()}>${icon('plus')} ${tr('Nueva nota', 'New note')}</button>${soonNote()}</span>
            </div></div>
        <div class="campus-box campus-notes-bar">
            <div class="campus-chips d-soon" role="group" aria-label="${tr('Tipo de nota (próximamente)', 'Note type (coming soon)')}">
                <button type="button" aria-pressed="true">${tr('Todas', 'All')} <span>${markCount + bookCount}</span></button>
                <button type="button" ${soonAttrs()}>${tr('Marcas de video', 'Video marks')} <span>${markCount}</span></button>
                <button type="button" ${soonAttrs()}>${tr('Cuaderno de campo', 'Field notebook')} <span>${bookCount}</span></button>
            </div>
            <label class="campus-filter"><span class="sr-only">${tr('Buscar en mis notas', 'Search my notes')}</span>${icon('search')}<input id="notes-q" type="search" placeholder="${tr('Filtrar por texto', 'Filter by text')}" autocomplete="off"></label>
            <span class="d-soon-note">${tr('Filtros por tipo: próximamente.', 'Filters by type: coming soon.')}</span>
        </div>
        ${items.length ? '' : `<p class="campus-quiet">${tr('Cuando te matricules en un curso, aquí tendrás su cuaderno de campo y tus marcas en los videos.', 'Once you enroll in a course, its field notebook and your video marks will be here.')}</p>`}
        <div class="campus-notes">${items.map((item) => {
            const list = own(item).sort((a, b) => a.lesson - b.lesson || a.time - b.time);
            return `<article class="campus-note" data-note-card="${item.id}">
            <header><p class="campus-eyebrow"><label for="note-${item.id}">${esc(item.text.title)}</label></p>
                <a class="campus-more" href="${lessonHref(item.id, Math.max(item.next, 0))}">${tr('Abrir curso', 'Open course')} ${icon('arrow')}</a></header>
            <h2 class="sr-only">${esc(item.text.title)}</h2>
            <p class="campus-note-kind">${icon('notes')} ${tr('Cuaderno de campo', 'Field notebook')}</p>
            <textarea id="note-${item.id}" data-note="${item.id}" rows="4" placeholder="${tr('Ideas, preguntas o lo que quieras recordar…', 'Ideas, questions or anything you want to remember…')}">${esc(notes[item.id] ?? '')}</textarea>
            <p class="sheet-note-status" role="status" data-note-status="${item.id}"></p>
            ${list.length ? `<h3 class="mark-head">${icon('play')} ${tr('Marcas en los videos', 'Video marks')} <span>${list.length}</span></h3><ul class="mark-list">${list.map((mark) => markItem(mark, item, { withLesson: true })).join('')}</ul>`
                : `<p class="campus-quiet">${tr('Sin marcas todavía. En una clase, abre «Mis notas» y guarda lo que ves en un momento del video.', 'No marks yet. In a lesson, open “My notes” and save what you see at a moment of the video.')}</p>`}
        </article>`;
        }).join('')}</div>
        <p class="campus-empty" id="notes-empty" hidden>${tr('Ninguna nota coincide con la búsqueda.', 'No notes match your search.')}</p>`;
}

// Mi perfil: formulario editable (demostración, solo en este navegador).
function profileView() {
    const profile = readProfile();
    const prefs = readPrefs();
    const goal = readGoal();
    pendingPhoto = null;
    const updated = profile.updated ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(profile.updated)) : null;
    const field = (id, label, input, hint = '', extra = '') => `<div class="profile-field">
            <label for="${id}">${label}${extra}</label>${input}
            ${hint ? `<p class="profile-hint" id="${id}-hint">${hint}</p>` : ''}
            <p class="profile-error" id="${id}-error" hidden></p>
        </div>`;
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mi perfil', 'My profile')}</h1>
            <p class="campus-sub">${tr('Cómo apareces en el campus y en tus certificados.', 'How you appear in the campus and on your certificates.')}</p></div>
</div>
        <form class="profile-form" id="profile-form" novalidate>
            <section class="campus-box profile-card profile-identity" aria-labelledby="profile-id-title">
                <div class="profile-preview">
                    <div class="profile-photo" id="profile-photo-drop">${avatar('is-large')}</div>
                    <div class="profile-preview-text"><p class="profile-preview-name" id="profile-preview-name">${esc(userName())}</p>
                        <p class="muted" id="profile-preview-role">${esc(profile.role || tr('Sin descripción', 'No description'))}</p>
                        <div class="profile-photo-actions">
                            <button class="btn btn-outline btn-small" type="button" id="profile-photo-pick" aria-describedby="profile-photo-hint">${profile.photo ? tr('Cambiar foto', 'Change photo') : tr('Subir foto', 'Upload photo')}</button>
                            <input id="profile-photo-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
                            <button class="link-btn" type="button" id="profile-photo-remove" ${profile.photo ? '' : 'hidden'}>${tr('Quitar foto', 'Remove photo')}</button>
                            <p class="profile-hint" id="profile-photo-hint">${tr('JPG, PNG, WebP o GIF de hasta 8 MB. También puedes arrastrarla al cuadro. Se recorta en este navegador y no se sube a ningún servidor.', 'JPG, PNG, WebP or GIF up to 8 MB. You can also drop it on the square. It is cropped in this browser and not uploaded to any server.')}</p>
                        </div>
                        <p class="profile-error" id="profile-photo-error" role="alert" hidden></p></div>
                </div>
                <h2 id="profile-id-title">${tr('Datos personales', 'Personal details')}</h2>
                ${field('profile-name', tr('Nombre completo', 'Full name'), `<input id="profile-name" name="name" type="text" maxlength="60" autocomplete="name" value="${esc(profile.name || userName())}" placeholder="${tr('Tu nombre', 'Your name')}" aria-describedby="profile-name-hint">`, tr('Así aparece en tu saludo y en tus certificados.', 'Shown in your greeting and on your certificates.'))}
                ${field('profile-role', tr('Cómo te describes', 'How you describe yourself'), `<input id="profile-role" name="role" type="text" maxlength="60" value="${esc(profile.role)}" placeholder="${tr('Ej.: Docente de ciencias, guía de campamento', 'E.g. Science teacher, camp guide')}">`)}
                <div class="profile-row">
                    ${field('profile-email', tr('Correo electrónico', 'Email'), `<input id="profile-email" name="email" type="email" maxlength="120" autocomplete="email" value="${esc(profile.email)}" aria-describedby="profile-email-hint" required>`, tr('Aparece en tus recibos.', 'Shown on your receipts.'))}
                    ${field('profile-country', tr('País', 'Country'), `<select id="profile-country" name="country">${countries.map(([code, es, en]) => `<option value="${code}" ${profile.country === code ? 'selected' : ''}>${tr(es, en)}</option>`).join('')}</select>`)}
                </div>
                ${field('profile-bio', tr('Sobre ti', 'About you'), `<textarea id="profile-bio" name="bio" rows="4" maxlength="280" aria-describedby="profile-bio-hint" placeholder="${tr('Dónde trabajas, con qué grupos, qué te gustaría lograr…', 'Where you work, with which groups, what you want to achieve…')}">${esc(profile.bio)}</textarea>`, `<span id="profile-bio-count">${profile.bio.length}</span>/280`)}
                <fieldset class="profile-colors"><legend>${tr('Color del avatar', 'Avatar color')} <span class="muted">· ${tr('se usa cuando no hay foto', 'used when there is no photo')}</span></legend>
                    ${avatarColors.map(([value, es, en]) => `<label class="color-swatch" data-color="${value}"><input type="radio" name="color" value="${value}" ${profile.color === value ? 'checked' : ''}><span aria-hidden="true">${esc(initials(userName()))}</span><span class="sr-only">${tr(es, en)}</span></label>`).join('')}
                </fieldset>
                <div class="profile-actions">
                    <button class="btn btn-primary" type="submit" id="profile-save">${tr('Guardar cambios', 'Save changes')}</button>
                    <button class="btn btn-outline" type="button" id="profile-discard" disabled>${tr('Descartar', 'Discard')}</button>
                    <p class="profile-status" id="profile-status" role="status">${updated ? `${tr('Último cambio:', 'Last change:')} ${updated}` : ''}</p>
                </div>
            </section>
            <div class="profile-aside">
                <section class="campus-box profile-card" aria-labelledby="profile-learn-title">
                    <h2 id="profile-learn-title">${tr('Lo que quieres aprender', 'What you want to learn')}</h2>
                    <fieldset class="profile-interests"><legend class="sr-only">${tr('Intereses', 'Interests')}</legend>
                        ${interestOptions.map((pair, index) => `<label class="interest-chip"><input type="checkbox" name="interests" value="${index}" ${profile.interests.includes(index) ? 'checked' : ''}><span>${esc(t(pair))}</span></label>`).join('')}
                    </fieldset>
                    <div class="profile-row is-ruled">
                        ${field('profile-goal', tr('Meta semanal (clases)', 'Weekly goal (lessons)'), `<input id="profile-goal" name="goal" type="number" min="1" max="14" step="1" inputmode="numeric" value="${goal}">`, tr('Entre 1 y 14. Se ve en «Tu semana».', 'From 1 to 14. Shown in “Your week”.'))}
                        ${field('profile-speed', tr('Velocidad de video', 'Video speed'), `<select id="profile-speed" name="speed">${[0.75, 1, 1.25, 1.5, 2].map((speed) => `<option value="${speed}" ${Number(prefs.speed) === speed ? 'selected' : ''}>${String(speed).replace('.', tr(',', '.'))}×</option>`).join('')}</select>`)}
                    </div>
                    <label class="profile-check"><input type="checkbox" name="autoplay" ${prefs.autoplay ? 'checked' : ''}> ${tr('Pasar sola a la siguiente clase al terminar un video', 'Play the next lesson automatically when a video ends')}</label>
                </section>
                <section class="campus-box profile-card profile-account" aria-labelledby="profile-account-title">
                    <h2 id="profile-account-title">${tr('Cuenta', 'Account')}</h2>
                    <dl class="campus-mini-stats">
                        <div><dt>${tr('Miembro desde', 'Member since')}</dt><dd>${day(new Date(`${demoAccount.memberSince}T12:00`))}</dd></div>
                        <div><dt>${tr('Cursos inscritos', 'Enrolled courses')}</dt><dd>${purchases().length + freeAccess().length}</dd></div>
                    </dl>
                    <p class="muted">${tr('Los pagos y recibos están en', 'Payments and receipts are in')} <a href="#pagos">${tr('Pagos y facturación', 'Payments and billing')}</a>.</p>
                    <p class="muted profile-privacy">${tr('Para pedir una copia de tus datos o borrar tu cuenta, escribe a', 'To ask for a copy of your data or to delete your account, email')} <a href="mailto:${mailboxes.privacy}">${mailboxes.privacy}</a> ${tr('desde el correo de tu cuenta. Más detalles en la', 'from your account email. More details in the')} <a href="./privacidad.html">${tr('política de privacidad', 'privacy policy')}</a>.</p>
                </section>
            </div>
        </form>`;
}

// Pasos «Para practicar» de la clase: los que escribió el equipo en el panel (uno por línea) o,
// si no hay, los de siempre. En inglés, si falta la guía en inglés, se usa la de español.
function lessonGuide(course, index) {
    const own = (lang() === 'en' ? englishCourses[course.id]?.[2]?.[index]?.[2] : '') || course.lessons[index]?.[2] || '';
    const steps = own.split('\n').map((line) => line.trim()).filter(Boolean);
    return steps.length ? steps : [
        tr('Mira el video y pausa cuando veas algo que quieras recordar.', 'Watch the video and pause when you see something worth remembering.'),
        tr('Guárdalo en «Notas de clase» para volver a ese minuto.', 'Save it in “Lesson notes” to come back to that minute.'),
        tr('Al terminar, escribe en una frase qué harías distinto en tu próxima salida.', 'When you finish, write one sentence on what you would do differently on your next outing.')
    ];
}

const fileSize = (bytes) => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1).replace('.', tr(',', '.'))} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`);

// Espacio de clase: reproductor, acciones de la clase, pestañas de detalle y temario lateral.
function courseView(items, id, requested) {
    const item = items.find((entry) => entry.id === id);
    if (!item) {
        const course = findCourse(id);
        return `<div class="campus-empty is-block"><h1 id="view-title">${course ? esc(courseText(course).title) : tr('Curso no encontrado', 'Course not found')}</h1>
            <p>${course ? tr('Este curso no está en tu cuenta todavía.', 'This course is not in your account yet.') : tr('Revisa el enlace.', 'Check the link.')}</p>
            <p>${course ? `<a class="btn btn-primary btn-small" href="${catalogHref(course.id)}">${tr('Ver en el catálogo', 'View in the catalog')}</a> ${saveButton(course.id)} ` : ''}<a class="btn btn-outline btn-small" href="#cursos">${tr('Mis cursos', 'My courses')}</a></p></div>`;
    }
    const index = requested >= 0 && requested < item.total ? requested : Math.max(item.next, 0);
    const [title, summary] = item.text.lessons[index];
    const steps = lessonGuide(item.course, index);
    const files = item.course.files?.[index] ?? [];
    const done = item.done[index];
    const note = readNotes()[item.id] ?? '';
    const prefs = readPrefs();
    const courseMarks = readMarks().filter((mark) => mark.course === item.id);
    const marks = courseMarks.filter((mark) => mark.lesson === index).sort((a, b) => a.time - b.time);
    const lessonOf = `${tr('Clase', 'Lesson')} ${index + 1} ${tr('de', 'of')} ${item.total}`;
    const progressText = tr(`${item.completed} de ${item.total} clases`, `${item.completed} of ${item.total} lessons`);
    const speed = Number(prefs.speed) || 1;
    // Aula de clase: cabecera propia, reproductor con controles del diseño, pestañas y temario a la derecha.
    return `<div class="workspace aula" data-course="${item.id}" data-lesson="${index}">
        <header class="aula-bar">
            <div class="aula-bar-start">
                <a class="aula-back" href="#cursos">${icon('back')}<span>${tr('Mis cursos', 'My courses')}</span></a>
                <span class="aula-course"><img src="./media/${item.course.image}.jpg" alt="" width="28" height="28"><span>${esc(item.text.title)}</span></span>
            </div>
            <div class="aula-bar-end">
                <div class="aula-progress"><span id="aula-progress-text">${progressText} · ${item.percent}%</span>
                    <span class="aula-meter" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
                <button class="aula-complete" id="ws-complete" type="button" aria-pressed="${done}" title="${tr('Atajo: M', 'Shortcut: M')}">${icon('check')}<span>${done ? tr('Clase completada', 'Lesson completed') : tr('Marcar como completada', 'Mark as complete')}</span></button>
                <a class="aula-user" href="#perfil" aria-label="${tr('Mi perfil', 'My profile')}">${avatar()}</a>
            </div>
        </header>
        <div class="ws-main">
            <section class="aula-player" id="aula-player" aria-label="${tr('Reproductor de clase', 'Lesson player')}">
                <div class="aula-stage" data-playing="false">
                    <video id="ws-player" playsinline preload="metadata" poster="./media/${item.course.image}.jpg" src="${lessonVideo(item.course, index)}" aria-label="${tr('Video de la clase', 'Lesson video')}"></video>
                    <div class="aula-tags" aria-hidden="true"><span class="aula-tag">${lessonOf}</span><span class="aula-pill" id="ws-status">${tr('Pausado', 'Paused')} · 0:00</span></div>
                    <button class="aula-big-play" id="ws-big-play" type="button" aria-label="${tr('Reproducir', 'Play')}">${icon('playFill')}</button>
                </div>
                <div class="aula-controls">
                    <div class="aula-scrub">
                        <span id="ws-time">0:00</span>
                        <input type="range" id="ws-seek" min="0" max="0" step="0.1" value="0" aria-label="${tr('Posición del video', 'Video position')}">
                        <span id="ws-length">—</span>
                    </div>
                    <div class="aula-buttons">
                        <div>
                            <button class="aula-btn" type="button" id="ws-play" title="${tr('Atajo: K', 'Shortcut: K')}"><span id="ws-play-icon">${icon('playFill')}</span><span id="ws-play-label">${tr('Reproducir', 'Play')}</span></button>
                            <button class="aula-btn" type="button" id="ws-speed" data-speed="${speed}" aria-label="${tr('Velocidad', 'Speed')}: ${String(speed).replace('.', tr(',', '.'))}×">${String(speed).replace('.', tr(',', '.'))}×</button>
                            <button class="aula-btn" type="button" id="ws-mute" aria-pressed="false" aria-label="${tr('Silenciar', 'Mute')}">${icon('volume')}</button>
                        </div>
                        <div>
                            <button class="aula-btn" type="button" id="ws-note-at" title="${tr('Atajo: B', 'Shortcut: B')}">${icon('notes')}<span>${tr('Anotar en', 'Note at')} <span id="ws-note-time">0:00</span></span></button>
                            <button class="aula-btn" type="button" id="ws-keys" aria-haspopup="dialog" aria-label="${tr('Atajos de teclado', 'Keyboard shortcuts')}">${icon('keyboard')}</button>
                            <button class="aula-btn" type="button" id="ws-full" aria-label="${tr('Pantalla completa', 'Full screen')}">${icon('expand')}</button>
                        </div>
                    </div>
                </div>
            </section>
            <p class="ws-resume" id="ws-resume" hidden></p>
            <div class="ws-ended" id="ws-ended" role="status" hidden></div>
            <div class="ws-lesson-head">
                <div><p class="campus-eyebrow">${lessonOf} · <span id="ws-duration">—</span></p>
                    <h1 id="view-title">${esc(title)}</h1></div>
                <div class="ws-actions">
                    <a class="aula-step" href="${lessonHref(item.id, index - 1)}" ${index === 0 ? 'aria-disabled="true" tabindex="-1"' : ''} data-step="prev">${icon('chevronLeft')}${tr('Anterior', 'Previous')}</a>
                    <a class="aula-step is-next" href="${lessonHref(item.id, index + 1)}" ${index === item.total - 1 ? 'aria-disabled="true" tabindex="-1"' : ''} data-step="next">${tr('Siguiente', 'Next')}${icon('chevronRight')}</a>
                </div>
            </div>
            ${lang() === 'en' ? '<p class="muted ws-language">Sample video in Spanish. The lesson text is available in English.</p>' : ''}
            <section class="aula-work">
                <div class="ws-tabs" role="tablist" aria-label="${tr('Detalle de la clase', 'Lesson details')}">
                    ${[['ws-resumen', 'doc', tr('Descripción y guía', 'Description and guide')], ['ws-notas', 'notes', `${tr('Notas de clase', 'Lesson notes')}${marks.length ? ` <span class="tab-count">${marks.length}</span>` : ''}`], ['ws-curso', 'book', tr('Sobre el curso', 'About the course')]].map(([panel, name, label], position) =>
                        `<button type="button" role="tab" id="tab-${panel}" aria-controls="${panel}" aria-selected="${position === 0}" tabindex="${position === 0 ? 0 : -1}">${icon(name)}<span>${label}</span></button>`).join('')}
                </div>
                <section class="ws-panel" id="ws-resumen" role="tabpanel" aria-labelledby="tab-ws-resumen" tabindex="0">
                    <p class="aula-lead">${esc(summary)}</p>
                    <div class="aula-boxes">
                        <div class="aula-box">
                            <h3>${tr('Para practicar', 'To practice')}</h3>
                            <ol>${steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
                        </div>
                        ${files.length ? `<div class="aula-box aula-files">
                            <h3>${tr('Archivos de la clase', 'Lesson files')}</h3>
                            <ul>${files.map((file) => `<li><a href="./api/lesson-files/${encodeURIComponent(file.id)}" download>${icon('doc')}<span>${esc(file.name)}</span></a> <span class="muted">${fileSize(file.size)}</span></li>`).join('')}</ul>
                        </div>` : ''}
                        <div class="aula-box">
                            <h3>${tr('En este curso', 'In this course')}</h3>
                            <p>${esc(item.text.description)}</p>
                        </div>
                    </div>
                </section>
                <section class="ws-panel" id="ws-notas" role="tabpanel" aria-labelledby="tab-ws-notas" tabindex="0" hidden>
                    <form class="mark-form" id="mark-form">
                        <label class="sr-only" for="mark-text">${tr('Nota en el minuto actual del video', 'Note at the current time of the video')}</label>
                        <div class="mark-form-row">
                            <div class="aula-note-field"><span id="mark-time" aria-hidden="true">0:00</span>
                                <input id="mark-text" type="text" maxlength="280" autocomplete="off" placeholder="${tr('Escribe una nota vinculada a este minuto del video…', 'Write a note linked to this minute of the video…')}"></div>
                            <button class="aula-save" type="submit" id="mark-save">${tr('Guardar nota', 'Save note')}</button>
                        </div>
                    </form>
                    <ul class="mark-list" id="mark-list">${marks.map((mark) => markItem(mark, item)).join('')}</ul>
                    <p class="campus-quiet" id="mark-empty" ${marks.length ? 'hidden' : ''}>${tr('Todavía no hay notas en esta clase. Atajo: B.', 'No notes in this lesson yet. Shortcut: B.')}</p>
                    <label class="ws-note-label" for="ws-note">${tr('Libreta del curso', 'Course notebook')}</label>
                    <textarea id="ws-note" data-note="${item.id}" rows="5" placeholder="${tr('Escribe lo que observaste en esta clase…', 'Write what you observed in this lesson…')}">${esc(note)}</textarea>
                    <p class="sheet-note-status" role="status" data-note-status="${item.id}">${tr('Se guardan mientras escribes, solo en este navegador.', 'They save as you type, only in this browser.')}</p>
                </section>
                <section class="ws-panel" id="ws-curso" role="tabpanel" aria-labelledby="tab-ws-curso" tabindex="0" hidden>
                    <dl class="sheet-stats">
                        <div><dt>${tr('Nivel', 'Level')}</dt><dd>${levelText(item.course.level)}</dd></div>
                        <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${item.total}</dd></div>
                        <div><dt>${tr('Video total', 'Total video')}</dt><dd id="ws-total">—</dd></div>
                        <div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(item.id))}</dd></div>
                    </dl>
                    <p class="aula-links"><a class="link-arrow" href="${catalogHref(item.id)}">${tr('Ver la ficha del curso', 'View the course details')}</a></p>
                </section>
            </section>
        </div>
        <aside class="ws-outline" aria-labelledby="outline-title">
            <header><h2 id="outline-title">${tr('Temario del curso', 'Course outline')}</h2><p class="muted" id="outline-progress">${tr(`${item.completed} de ${item.total} clases completadas`, `${item.completed} of ${item.total} lessons completed`)}</p></header>
            <ol class="ws-lessons">${item.text.lessons.map(([lessonTitle], position) => {
                const lessonMarks = courseMarks.filter((mark) => mark.lesson === position).length;
                const at = readPosition(item.id, position);
                const current = position === index;
                const state = current ? tr('Reproduciendo', 'Playing') : item.done[position] ? tr('Completada', 'Completed') : !item.done[position] && at > 3 ? `${tr('vas en', 'at')} ${clock(at)}` : '';
                const meta = [state, lessonMarks ? `✎ ${lessonMarks}` : ''].filter(Boolean).join(' · ');
                return `<li>
                <a href="${lessonHref(item.id, position)}" data-done="${item.done[position]}" ${current ? 'aria-current="step"' : ''}>
                    ${icon(current ? 'play' : item.done[position] ? 'check' : 'circle', 'ws-lesson-icon')}
                    <span class="ws-lesson-title">${item.done[position] ? `<span class="sr-only">${tr('Completada:', 'Completed:')} </span>` : ''}${position + 1}. ${esc(lessonTitle)}
                        <small class="ws-lesson-meta"><span class="lesson-time" data-lesson-duration="${position}">—</span>${meta ? ` · ${meta}` : ''}</small></span>
                </a></li>`;
            }).join('')}</ol>
            ${item.status === 'done'
                ? `<div class="ws-cert is-ready"><strong>${tr('Certificado disponible', 'Certificate available')}</strong><button class="btn btn-primary btn-small" type="button" data-certificate="${item.id}">${tr('Ver certificado', 'View certificate')}</button></div>`
                : `<div class="ws-cert"><strong>${tr('Certificado', 'Certificate')}</strong><span>${tr('Se desbloquea al completar', 'Unlocks after')} ${count(item.total - item.completed, 'clase más', 'clases más', 'more lesson', 'more lessons')}</span></div>`}
            <label class="ws-switch"><input type="checkbox" id="ws-autoplay" ${prefs.autoplay ? 'checked' : ''}><span>${tr('Pasar sola a la siguiente clase', 'Go to the next lesson automatically')}</span></label>
        </aside>
    </div>`;
}

// ── Catálogo académico (dentro del campus) ─────────────────────────────────────────────────
const readCart = () => { try { return JSON.parse(localStorage.getItem(cartKey)) ?? []; } catch { return []; } };
const schoolOf = (course) => schools.find((school) => school.topic === course.topic);
let catalogState = { q: '', school: '', level: '', available: false };

function catalogCard(course, items) {
    const owned = items.find((item) => item.id === course.id);
    const text = courseText(course);
    const school = schoolOf(course);
    const state = owned ? 'owned' : isForSale(course) ? 'open' : 'soon';
    const badge = { owned: tr('En tu cuenta', 'In your account'), open: saleState(course) === 'presale' ? saleLabel(course) : tr('Matrícula abierta', 'Enrollment open'), soon: tr('Próximamente', 'Coming soon') }[state];
    const label = { owned: tr('Tu avance', 'Your progress'), open: tr('Matrícula', 'Enrollment'), soon: tr('Apertura', 'Opening') }[state];
    const value = owned ? `${owned.percent}%` : state === 'soon' ? (course.launchDate ? esc(new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(new Date(`${course.launchDate}T12:00`))) : tr('Por confirmar', 'To be confirmed')) : salePrice(course);
    const actions = owned
        ? `<a class="btn btn-outline btn-small" href="${catalogHref(course.id)}">${tr('Ver temario', 'View syllabus')}</a><a class="btn btn-primary btn-small" href="${playerHref(course.id, owned.next)}">${actionLabel(owned.status)}<span class="sr-only"> ${esc(text.title)}</span></a>`
        : state === 'open'
            ? `<a class="btn btn-outline btn-small" href="${catalogHref(course.id)}">${tr('Ver temario', 'View syllabus')}</a><button class="btn btn-primary btn-small" type="button" data-enroll="${course.id}">${tr('Matricularme', 'Enroll')}<span class="sr-only"> · ${esc(text.title)}</span></button>`
            : notifyButton(course, 'btn btn-outline btn-small is-wide');
    return `<article class="cat-card" data-state="${state}" data-title="${esc(text.title)}">
        <div class="campus-card-media"><img src="./media/${course.image}.jpg" alt="" width="400" height="225" loading="lazy"><span class="campus-tag cat-badge" data-state="${state}"${state === 'open' ? saleTitleAttr(course) : ''}>${badge}</span></div>
        <div class="cat-card-body">
            <p class="campus-eyebrow">${esc(school ? t(school.title) : '')}</p>
            <h3><a href="${catalogHref(course.id)}">${esc(text.title)}</a></h3>
            <p class="muted">${esc(text.description)}</p>
            <p class="cat-meta">${levelText(course.level)} · ${count(course.lessons.length, 'clase', 'clases', 'lesson', 'lessons')}</p>
        </div>
        <div class="cat-foot">
            <p class="cat-price"><span>${label}</span><strong>${value}</strong></p>
            <div class="cat-card-actions">${actions}</div>
        </div>
    </article>`;
}

function catalogList(items) {
    const query = normalize(catalogState.q.trim());
    const list = courses.filter((course) => {
        const text = courseText(course);
        return !course.archived && (!query || normalize(`${text.title} ${text.description} ${course.title}`).includes(query))
            && (!catalogState.school || course.topic === catalogState.school)
            && (!catalogState.level || course.level === catalogState.level)
            && (!catalogState.available || isForSale(course));
    });
    return { list, html: list.length ? list.map((course) => catalogCard(course, items)).join('') : `<p class="campus-empty">${tr('Ningún curso coincide con los filtros.', 'No course matches the filters.')}</p>` };
}

function catalogView(items, id) {
    if (id) return courseDetailView(items, id);
    const { list, html } = catalogList(items);
    return `<div class="campus-page-head"><div>
            <p class="campus-eyebrow is-dash">${tr('Oferta académica', 'Course offering')}</p>
            <h1 id="view-title">${tr('Catálogo académico', 'Course catalog')}</h1>
            <p class="campus-sub">${tr('Todos los cursos de Solara. Matricúlate sin salir del campus.', 'Every Solara course. Enroll without leaving the campus.')}</p></div></div>
        <form class="campus-box cat-filters" id="cat-filters" role="search" onsubmit="return false">
            <label class="cat-field is-wide"><span>${tr('Buscar', 'Search')}</span><span class="cat-search">${icon('search')}<input id="cat-q" type="search" value="${esc(catalogState.q)}" placeholder="${tr('Nombre o tema del curso', 'Course name or topic')}" autocomplete="off"></span></label>
            <label class="cat-field"><span>${tr('Escuela', 'School')}</span><select id="cat-school"><option value="">${tr('Todas', 'All')}</option>${schools.map((school) => `<option value="${school.topic}" ${catalogState.school === school.topic ? 'selected' : ''}>${esc(t(school.title))}</option>`).join('')}</select></label>
            <label class="cat-field"><span>${tr('Nivel', 'Level')}</span><select id="cat-level"><option value="">${tr('Todos', 'All')}</option><option value="Inicial" ${catalogState.level === 'Inicial' ? 'selected' : ''}>${tr('Inicial', 'Beginner')}</option><option value="Intermedio" ${catalogState.level === 'Intermedio' ? 'selected' : ''}>${tr('Intermedio', 'Intermediate')}</option></select></label>
            <label class="cat-check"><input id="cat-available" type="checkbox" ${catalogState.available ? 'checked' : ''}> ${tr('Solo con matrícula abierta', 'Only open for enrollment')}</label>
        </form>
        <p class="cat-count" id="cat-count" role="status">${list.length} ${list.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}</p>
        <div class="cat-grid" id="cat-grid">${html}</div>`;
}

function courseDetailView(items, id) {
    const course = findCourse(id);
    if (!course) return `<div class="campus-empty is-block"><h1 id="view-title">${tr('Curso no encontrado', 'Course not found')}</h1><p><a class="btn btn-outline btn-small" href="#catalogo">${tr('Volver al catálogo', 'Back to the catalog')}</a></p></div>`;
    const owned = items.find((item) => item.id === id);
    const text = courseText(course);
    const school = schoolOf(course);
    const inCart = readCart().includes(id);
    const action = owned
        ? `<a class="btn btn-primary" href="${playerHref(id, owned.next)}">▶ ${actionLabel(owned.status)}</a>`
        : isForSale(course)
            ? `<button class="btn btn-primary" type="button" data-enroll="${id}">${inCart ? tr('Completar la matrícula', 'Complete enrollment') : tr('Matricularme', 'Enroll')} · ${price(course.price)}</button>${saveButton(id)}`
            : `${notifyButton(course, 'btn btn-primary')}${saveButton(id)}`;
    return `<ol class="breadcrumbs"><li><a href="#catalogo">${tr('Catálogo académico', 'Course catalog')}</a></li><li>${esc(text.title)}</li></ol>
        <article class="cat-detail">
            <img src="./media/${course.image}.jpg" alt="" width="640" height="360">
            <div class="cat-detail-body">
                <p class="campus-eyebrow">${esc(school ? t(school.title) : '')}</p>
                <h1 id="view-title">${esc(text.title)}</h1>
                <p class="muted">${esc(text.description)}</p>
                <dl class="sheet-stats">
                    <div><dt>${tr('Nivel', 'Level')}</dt><dd>${levelText(course.level)}</dd></div>
                    <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${course.lessons.length}</dd></div>
                    <div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(id))}</dd></div>
                    <div><dt>${tr('Precio', 'Price')}</dt><dd>${owned ? tr('Incluido en tu cuenta', 'Included in your account') : salePrice(course)}</dd></div>
                </dl>
                <div class="cat-actions">${action}</div>
                <p class="sales-status cat-status" id="enroll-status" role="status"></p>
            </div>
        </article>
        <section class="campus-panel" aria-labelledby="syllabus-title">
            <div class="campus-section-head is-tight"><h2 id="syllabus-title">${tr('Plan de estudios', 'Syllabus')}</h2><span class="muted">${course.lessons.length} ${tr('clases', 'lessons')}</span></div>
            <ol class="cat-syllabus">${text.lessons.map(([title, summary], index) => `<li><span class="check-mark" aria-hidden="true">${owned?.done[index] ? '✓' : index + 1}</span><div><strong>${esc(title)}</strong><small>${esc(summary)}</small></div></li>`).join('')}</ol>
        </section>`;
}

// ── Pagos y facturación (dentro del campus) ───────────────────────────────────────────────
function paymentsView(items) {
    const paid = purchases().filter((purchase) => purchase.status === 'paid');
    const totalPaid = paid.reduce((sum, purchase) => sum + purchase.amount, 0);
    const pending = readCart().map(findCourse).filter((course) => course && isForSale(course) && !items.some((item) => item.id === course.id));
    const dateText = (value) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(`${value}T12:00`));
    const profile = readProfile();
    const country = countries.find(([code]) => code === profile.country);
    return `<div class="campus-page-head is-row"><div>
            <h1 id="view-title">${tr('Pagos y facturación', 'Payments and billing')}</h1>
            <p class="campus-sub">${tr('Historial de matrículas, recibos, método de pago y datos de facturación.', 'Enrollment history, receipts, payment method and billing details.')}</p></div></div>
        <dl class="campus-stats">
            ${statCard(tr('Total pagado', 'Total paid'), price(totalPaid), 'cash')}
            ${statCard(tr('Matrículas activas', 'Active enrollments'), count(items.length, 'curso', 'cursos', 'course', 'courses'), 'cap')}
            ${statCard(tr('Pedidos', 'Orders'), paid.length, 'check')}
            ${statCard(tr('Créditos para tu próximo curso', 'Credits for your next course'), `<a href="#creditos">${creditNumber(creditState().balance)}</a>`, 'card')}
        </dl>
        ${pending.length ? `<section class="campus-box pay-pending" aria-labelledby="pending-title">
            <div class="campus-section-head is-tight"><h2 id="pending-title">${tr('Matrícula pendiente de pago', 'Enrollment pending payment')}</h2><strong>${price(pending.reduce((sum, course) => sum + course.price, 0))}</strong></div>
            <ul class="pay-list">${pending.map((course) => `<li><img src="./media/${course.image}.jpg" alt="" width="56" height="40"><span>${esc(courseText(course).title)}</span><strong>${price(course.price)}</strong><button class="icon-btn" type="button" data-uncart="${course.id}" aria-label="${tr('Quitar', 'Remove')} ${esc(courseText(course).title)}">${icon('close')}</button></li>`).join('')}</ul>
            <button class="btn btn-primary" type="button" id="pay-now">${tr('Pagar en una pestaña segura', 'Pay in a secure tab')} <span aria-hidden="true">↗</span></button>
        </section>` : ''}
        <div class="campus-two">
            <section class="campus-box" aria-labelledby="method-title">
                <div class="campus-section-head is-tight"><div><h2 id="method-title">${tr('Método de pago', 'Payment method')}</h2><p class="muted campus-sub">${tr('Se usa al matricularte directamente desde el campus.', 'Used when you enroll directly from the campus.')}</p></div></div>
                <div class="campus-sub-box pay-method-box">
                    <span class="pay-method-icon">${icon('card')}</span>
                    <div><strong>PayPal</strong><small>${tr('Pagas en una pestaña segura de PayPal. El campus no guarda datos de tarjetas.', 'You pay in a secure PayPal tab. The campus does not store card details.')}</small></div>
                    <span class="campus-soon-wrap"><button class="campus-link-btn d-soon" type="button" ${soonAttrs()}>${tr('Actualizar', 'Update')}</button>${soonNote()}</span>
                </div>
            </section>
            <section class="campus-box" aria-labelledby="billing-title">
                <div class="campus-section-head is-tight"><div><h2 id="billing-title">${tr('Datos de facturación', 'Billing details')}</h2><p class="muted campus-sub">${tr('Información que aparece en tus recibos y comprobantes.', 'Information shown on your receipts.')}</p></div>
                    <span class="campus-soon-wrap"><button class="campus-link-btn d-soon" type="button" ${soonAttrs()}>${icon('pencil')} ${tr('Editar', 'Edit')}</button>${soonNote()}</span></div>
                <dl class="campus-sub-box pay-billing">
                    <div><dt>${tr('Titular', 'Name')}</dt><dd>${esc(userName())}</dd></div>
                    <div><dt>${tr('Identificación', 'ID number')}</dt><dd>${tr('Sin registrar', 'Not provided')}</dd></div>
                    <div><dt>${tr('Correo de recibos', 'Receipt email')}</dt><dd>${esc(profile.email || tr('Sin registrar', 'Not provided'))}</dd></div>
                    <div><dt>${tr('País', 'Country')}</dt><dd>${country ? tr(country[1], country[2]) : tr('Sin registrar', 'Not provided')}</dd></div>
                </dl>
            </section>
        </div>
        <section class="campus-box" aria-labelledby="orders-title">
            <div class="campus-section-head is-tight"><h2 id="orders-title">${tr('Historial de pagos y recibos', 'Payment and receipt history')}</h2><span class="campus-count">${count(paid.length, 'comprobante', 'comprobantes', 'receipt', 'receipts')}</span></div>
            <div class="table-wrap"><table class="pay-table data-table">
                <thead><tr><th scope="col">${tr('Fecha', 'Date')}</th><th scope="col">${tr('Concepto', 'Item')}</th><th scope="col">${tr('Método', 'Method')}</th><th scope="col">${tr('Monto', 'Amount')}</th><th scope="col">${tr('Estado', 'Status')}</th><th scope="col">${tr('Recibo', 'Receipt')}</th></tr></thead>
                <tbody>${paid.map((purchase) => `<tr>
                    <td data-label="${tr('Fecha', 'Date')}">${dateText(purchase.date)}</td>
                    <th scope="row" data-label="${tr('Concepto', 'Item')}">${esc(courseText(findCourse(purchase.course)).title)}<small>${tr('Pedido', 'Order')} ${esc(purchase.order)}</small></th>
                    <td data-label="${tr('Método', 'Method')}">${esc(purchase.method)}</td>
                    <td data-label="${tr('Monto', 'Amount')}"><strong>${price(purchase.amount)}</strong></td>
                    <td data-label="${tr('Estado', 'Status')}"><span class="campus-tag is-outline">${tr('Pagado', 'Paid')}</span></td>
                    <td><button class="campus-link-btn" type="button" data-receipt="${purchase.order}">${icon('eye')} ${tr('Ver recibo', 'View receipt')}<span class="sr-only"> ${esc(purchase.order)}</span></button></td>
                </tr>`).join('')}</tbody>
                <tfoot><tr><th scope="row" colspan="3">${tr('Total', 'Total')}</th><td colspan="3">${price(totalPaid)}</td></tr></tfoot>
            </table></div>
            ${paid.length ? '' : `<p class="campus-quiet">${tr('Todavía no tienes pagos.', 'You have no payments yet.')}</p>`}
            <p class="muted pay-help">${tr('¿Un problema con un pago o quieres pedir una devolución? Escribe a', 'A problem with a payment, or want to ask for a refund? Email')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a> ${tr('con el número de pedido.', 'with the order number.')}</p>
            <p class="muted pay-note" ${backend ? 'hidden' : ''}>${tr('Pagos de demostración: no ocurrieron y no se cobró nada. Con pagos reales, aquí aparecerán los recibos de PayPal.', 'Demo payments: they did not happen and nothing was charged. With real payments, PayPal receipts will appear here.')}</p>
        </section>
        <section class="campus-box" aria-labelledby="free-title" ${freeAccess().length ? '' : 'hidden'}>
            <div class="campus-section-head is-tight"><h2 id="free-title">${tr('Acceso gratuito', 'Free access')}</h2></div>
            <ul class="pay-list">${freeAccess().map(findCourse).map((course) => `<li><img src="./media/${course.image}.jpg" alt="" width="56" height="40"><span>${esc(courseText(course).title)}</span><strong>${tr('Sin costo', 'Free')}</strong></li>`).join('')}</ul>
        </section>`;
}

// Matricularse: el curso va al carrito y el pago se abre en otra pestaña (el campus sigue abierto).
document.addEventListener('click', (event) => {
    const enroll = event.target.closest('[data-enroll]');
    if (enroll) {
        const cart = readCart();
        if (!cart.includes(enroll.dataset.enroll)) localStorage.setItem(cartKey, JSON.stringify([...cart, enroll.dataset.enroll]));
        window.open('./pago.html', '_blank', 'noopener');
        const message = tr('Abrimos el pago en otra pestaña. El curso también queda en «Pagos y facturación».', 'We opened payment in another tab. The course also stays in “Payments and billing”.');
        if ($('enroll-status')) $('enroll-status').textContent = message; else toast(message);
    }
    if (event.target.closest('#pay-now')) window.open('./pago.html', '_blank', 'noopener');
    const uncart = event.target.closest('[data-uncart]');
    if (uncart) {
        localStorage.setItem(cartKey, JSON.stringify(readCart().filter((id) => id !== uncart.dataset.uncart)));
        render();
        toast(tr('Curso quitado de la matrícula pendiente.', 'Course removed from the pending enrollment.'));
    }
    const receipt = event.target.closest('[data-receipt]');
    if (receipt) openReceipt(receipt.dataset.receipt);
});

function openReceipt(order) {
    const purchase = purchases().find((entry) => entry.order === order);
    if (!purchase) return;
    const course = findCourse(purchase.course);
    $('certificate-dialog-title').textContent = tr('Recibo de pago', 'Payment receipt');
    $('certificate-body').innerHTML = `<div class="receipt">
            <p class="certificate-brand"><span class="brand-mark" aria-hidden="true">✳</span> Solara Field School</p>
            <dl>
                <div><dt>${tr('Pedido', 'Order')}</dt><dd>${purchase.order}</dd></div>
                <div><dt>${tr('Fecha', 'Date')}</dt><dd>${new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(new Date(`${purchase.date}T12:00`))}</dd></div>
                <div><dt>${tr('Estudiante', 'Student')}</dt><dd>${esc(userName())}</dd></div>
                <div><dt>${tr('Curso', 'Course')}</dt><dd>${esc(courseText(course).title)}</dd></div>
                <div><dt>${tr('Medio de pago', 'Payment method')}</dt><dd>${purchase.method}</dd></div>
                <div class="is-total"><dt>${tr('Total', 'Total')}</dt><dd>${price(purchase.amount)}</dd></div>
            </dl>
            <p class="certificate-demo">${tr('DEMOSTRACIÓN · Este pago no ocurrió y no tiene validez fiscal.', 'DEMO · This payment did not happen and has no tax validity.')}</p>
        </div>
        <p class="certificate-actions"><button class="btn btn-primary btn-small" type="button" id="certificate-print">${tr('Imprimir o guardar en PDF', 'Print or save as PDF')}</button></p>`;
    $('certificate-dialog').showModal();
    $('certificate-print').addEventListener('click', () => print());
}

// «Avisos del campus»: se pueden ocultar hasta la próxima visita.
document.addEventListener('click', (event) => {
    if (!event.target.closest('#notices-close')) return;
    try { sessionStorage.setItem(noticesKey, '1'); } catch { /* sin almacenamiento: solo se oculta ahora */ }
    event.target.closest('.campus-notices').remove();
    $('view-title')?.focus();
});

// Funciones que todavía no existen: se ven como en el diseño, pero solo avisan.
document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-soon]')) return;
    event.preventDefault();
    toast(tr('Esta función estará disponible próximamente.', 'This feature is coming soon.'));
});

// «Ayuda» del pie abre el panel de ayuda del sitio (su burbuja flotante se oculta en el campus).
// Al cerrarlo, el foco vuelve a este botón.
let helpWatched = false;
document.addEventListener('click', (event) => {
    if (!event.target.closest('.campus-help') || helpWatched) return;
    const panel = $('solara-help-panel');
    if (!panel) return;
    helpWatched = true;
    new MutationObserver(() => {
        const lost = !document.activeElement || document.activeElement === document.body || panel.contains(document.activeElement);
        if (panel.hidden && lost) document.querySelector('.campus-help')?.focus();
    }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
});

// Filtros del catálogo (sin recargar la vista completa).
document.addEventListener('input', (event) => {
    if (!event.target.closest('#cat-filters')) return;
    catalogState = { q: $('cat-q').value, school: $('cat-school').value, level: $('cat-level').value, available: $('cat-available').checked };
    const { list, html } = catalogList(library());
    $('cat-grid').innerHTML = html;
    $('cat-count').textContent = `${list.length} ${list.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}`;
});

// Migas de pan en la barra superior.
function renderCrumbs(route) {
    const names = { inicio: tr('Inicio', 'Home'), cursos: tr('Mis cursos', 'My courses'), progreso: tr('Mi progreso', 'My progress'), certificados: tr('Certificados', 'Certificates'), favoritos: tr('Mis favoritos', 'My favorites'), notas: tr('Mis notas', 'My notes'), perfil: tr('Mi perfil', 'My profile'), creditos: tr('Mis créditos', 'My credits'), catalogo: tr('Catálogo académico', 'Course catalog'), pagos: tr('Pagos y facturación', 'Payments and billing'), curso: tr('Mis cursos', 'My courses') };
    $('campus-crumbs').innerHTML = `<a href="./index.html" class="campus-crumb-home">${tr('Página principal', 'Main page')}</a><span aria-hidden="true">/</span><span>${tr('Campus virtual', 'Virtual campus')}</span><span aria-hidden="true">/</span><strong>${names[route.view]}</strong>`;
}

// ── Montaje ───────────────────────────────────────────────────────────────────────────────

function renderSidebar(items, route) {
    for (const anchor of document.querySelectorAll('#campus-nav a')) {
        if (anchor.dataset.view === route.view) anchor.setAttribute('aria-current', 'page'); else anchor.removeAttribute('aria-current');
    }
    $('campus-side-courses').innerHTML = items.map((item) => `<li><a href="${lessonHref(item.id, Math.max(item.next, 0))}" ${route.view === 'curso' && route.id === item.id ? 'aria-current="page"' : ''}>
        <small>${statusLabel(item.status)} · ${item.percent}%</small><span>${esc(item.text.title)}</span></a></li>`).join('');
    const streak = streaks();
    $('campus-user').innerHTML = `<a class="campus-streak" id="campus-streak" href="#progreso" data-active="${streak.today}" title="${tr('Racha de estudio', 'Study streak')}">${icon('flame')} ${streak.current}<span class="sr-only"> ${tr('días de racha', 'day streak')}</span></a>${creditsChip()}
        <a class="campus-user-link" href="#perfil" ${route.view === 'perfil' ? 'aria-current="page"' : ''}>${avatar()}<span class="campus-user-name">${esc(userName())}</span><span class="sr-only"> · ${tr('Mi perfil', 'My profile')}</span></a>`;
}

let previousView = null;
let autoTimer = null;
let flushWatch = null;
function render({ focus = false } = {}) {
    if (!getSession()) {
        location.replace('./login.html');
        return;
    }
    clearInterval(autoTimer);
    flushWatch?.();
    flushWatch = null;
    const items = library();
    const route = readRoute();
    // Antes de dibujar: así el aviso de créditos nuevos sale aunque la vista también los lea.
    checkCredits();
    const views = { inicio: homeView, cursos: coursesView, progreso: progressView, certificados: certificatesView, favoritos: favoritesView, notas: notesView, perfil: profileView, creditos: creditsView, catalogo: catalogView, pagos: paymentsView };
    $('campus-main').innerHTML = route.view === 'curso' ? courseView(items, route.id, route.lesson) : views[route.view](items, route.id);
    renderCrumbs(route);
    $('campus-main').dataset.view = route.view;
    document.body.classList.toggle('campus-aula', Boolean(document.querySelector('.workspace.aula')));
    renderSidebar(items, route);
    setTitle(`${$('view-title')?.textContent ?? 'Campus'} · Campus`);
    if (route.view === 'inicio') watchedSeconds(items).then((seconds) => { if ($('stat-watched')) $('stat-watched').textContent = clock(seconds); });
    if (route.view === 'curso') setupWorkspace(items, route);
    if (route.view === 'certificados') refreshCertificates();
    if (route.view === 'favoritos') refreshFavoritePosts();
    const routeKey = location.hash.split('/').slice(0, 3).join('/');
    if (focus || (previousView !== null && previousView !== routeKey)) {
        $('view-title')?.setAttribute('tabindex', '-1');
        $('view-title')?.focus({ preventScroll: true });
        scrollTo({ top: 0 });
    }
    previousView = routeKey;
    announceBadges(items);
}

// Créditos ganados (clases, cursos, perfil, racha u opinión): aviso breve y saldo al día.
// Al abrir la página se espera a que app.js ponga el idioma elegido, para que el aviso salga en ese idioma.
let languageReady = false;
document.addEventListener('solara:language', () => { languageReady = true; }, { once: true });
function creditsToast(earned) {
    let shown = false;
    const show = () => {
        if (shown) return;
        shown = true;
        toast(earnedToast(earned), { tone: 'badge' });
        const chip = $('campus-credits');
        if (chip) chip.outerHTML = creditsChip();
    };
    if (languageReady) { setTimeout(show, 0); return; }
    document.addEventListener('solara:language', () => setTimeout(show, 0), { once: true });
    setTimeout(show, 2000);
}
const checkCredits = watchCredits(creditsToast);
setupCreditsUI((earned) => { render(); if (earned > 0) creditsToast(earned); });

function announceBadges(items = library()) {
    for (const badge of badges(items).fresh) toast(`<strong>${tr('Logro obtenido', 'Achievement earned')}:</strong> ${esc(t(badge.title))}. <a href="#progreso">${tr('Ver logros', 'View achievements')}</a>`, { tone: 'badge' });
}

function setupWorkspace(items, route) {
    const root = document.querySelector('.workspace');
    if (!root) return;
    const item = items.find((entry) => entry.id === root.dataset.course);
    const index = Number(root.dataset.lesson);
    const player = $('ws-player');
    const prefs = readPrefs();
    store.write(lastKey, { course: item.id, lesson: index });
    const durations = Promise.all(item.course.lessons.map((_, position) => videoDuration(lessonVideo(item.course, position))));
    durations.then((values) => {
        for (const node of root.querySelectorAll('[data-lesson-duration]')) node.textContent = formatDuration(values[node.dataset.lessonDuration]) || '—';
        if ($('ws-duration')) $('ws-duration').textContent = formatDuration(values[index]) || '—';
        if ($('ws-total')) $('ws-total').textContent = formatDuration(values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0)) || '—';
    });

    const toggle = (value) => {
        const progress = readProgress();
        const key = `${item.id}:${index}`;
        const had = progress.has(key);
        const next = value ?? !had;
        if (next) progress.add(key); else progress.delete(key);
        saveProgress(progress);
        if (next !== had) recordLesson(item.id, index, next);
        return next && !had;
    };
    const completedToast = () => {
        const after = library().find((entry) => entry.id === item.id);
        toast(`✓ ${tr('Clase completada', 'Lesson completed')} · ${after.completed}/${after.total}${after.status === 'done' ? ` · <a href="#certificados">${tr('Tu certificado está listo', 'Your certificate is ready')}</a>` : ''}`, { tone: 'done' });
    };
    $('ws-complete').addEventListener('click', () => {
        const added = toggle();
        render();
        if (added) completedToast();
        $('ws-complete')?.focus();
    });

    // Velocidad, posición guardada y tiempo de estudio.
    player.playbackRate = Number(prefs.speed) || 1;
    player.addEventListener('loadedmetadata', () => { player.playbackRate = Number(readPrefs().speed) || 1; }, { once: true });
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const speedText = (value) => `${String(value).replace('.', tr(',', '.'))}×`;
    $('ws-speed').addEventListener('click', (event) => {
        const button = event.currentTarget;
        const next = speeds[(speeds.indexOf(Number(button.dataset.speed)) + 1) % speeds.length] ?? 1;
        player.playbackRate = next;
        savePrefs({ speed: next });
        button.dataset.speed = next;
        button.textContent = speedText(next);
        button.setAttribute('aria-label', `${tr('Velocidad', 'Speed')}: ${speedText(next)}`);
    });
    $('ws-autoplay').addEventListener('change', (event) => savePrefs({ autoplay: event.target.checked }));

    // Controles del aula: reproducir, barra de posición, sonido, nota en el minuto y pantalla completa.
    const stage = root.querySelector('.aula-stage');
    const seek = $('ws-seek');
    const playPause = () => (player.paused ? player.play().catch(() => {}) : player.pause());
    const showTime = () => {
        const now = clock(player.currentTime);
        $('ws-time').textContent = now;
        $('ws-note-time').textContent = now;
        $('ws-status').textContent = `${player.paused ? tr('Pausado', 'Paused') : tr('Reproduciendo', 'Playing')} · ${now}`;
        if (!seek.matches(':active')) seek.value = player.currentTime;
        seek.style.setProperty('--fill', `${player.duration ? (player.currentTime / player.duration) * 100 : 0}%`);
    };
    const showPlaying = () => {
        const playing = !player.paused;
        stage.dataset.playing = String(playing);
        $('ws-play-icon').innerHTML = icon(playing ? 'pauseFill' : 'playFill');
        $('ws-play-label').textContent = playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play');
        $('ws-big-play').setAttribute('aria-label', playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play'));
        showTime();
    };
    player.addEventListener('loadedmetadata', () => { seek.max = player.duration || 0; $('ws-length').textContent = clock(player.duration); showTime(); });
    player.addEventListener('timeupdate', showTime);
    player.addEventListener('seeked', showTime);
    player.addEventListener('play', showPlaying);
    player.addEventListener('pause', showPlaying);
    player.addEventListener('click', playPause);
    player.addEventListener('dblclick', () => $('ws-full').click());
    $('ws-big-play').addEventListener('click', playPause);
    $('ws-play').addEventListener('click', playPause);
    seek.addEventListener('input', () => { player.currentTime = Number(seek.value); showTime(); });
    $('ws-mute').addEventListener('click', (event) => {
        player.muted = !player.muted;
        event.currentTarget.setAttribute('aria-pressed', String(player.muted));
        event.currentTarget.innerHTML = icon(player.muted ? 'mute' : 'volume');
    });
    $('ws-note-at').addEventListener('click', () => { root.selectTab('ws-notas'); $('mark-text').focus(); });
    $('ws-full').addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else $('aula-player').requestFullscreen?.().catch(() => {});
    });
    const resume = $('ws-resume');
    player.addEventListener('loadedmetadata', () => {
        const saved = readPosition(item.id, index);
        const target = route.time || (saved > 3 && saved < player.duration - 5 ? saved : 0);
        if (!target) return;
        player.currentTime = Math.min(target, Math.max(player.duration - 1, 0));
        resume.hidden = false;
        resume.innerHTML = `${route.time ? tr('Desde tu marca en', 'From your mark at') : tr('Seguimos donde quedaste:', 'Resuming where you left off:')} <strong>${clock(target)}</strong> <button class="link-btn" type="button" id="ws-restart">${tr('Empezar desde el inicio', 'Start from the beginning')}</button>`;
        $('ws-restart').addEventListener('click', () => { player.currentTime = 0; resume.hidden = true; player.focus(); });
    }, { once: true });
    let last = 0;
    let pending = 0;
    let lastSave = 0;
    const flush = () => {
        if (pending >= 1) addWatchSeconds(pending);
        pending = 0;
        if (player.currentTime > 0) savePosition(item.id, index, player.currentTime);
    };
    flushWatch = flush;
    player.addEventListener('timeupdate', () => {
        const delta = player.currentTime - last;
        if (!player.paused && delta > 0 && delta < 3) pending += delta / (player.playbackRate || 1);
        last = player.currentTime;
        if ($('mark-time')) $('mark-time').textContent = clock(player.currentTime);
        if (Date.now() - lastSave > 5000) { lastSave = Date.now(); flush(); }
    });
    player.addEventListener('seeked', () => {
        last = player.currentTime;
        if ($('mark-time')) $('mark-time').textContent = clock(player.currentTime);
    });
    player.addEventListener('pause', flush);

    player.addEventListener('ended', () => {
        flush();
        savePosition(item.id, index, player.duration);
        const added = toggle(true);
        const isLast = index === item.total - 1;
        const autoplay = readPrefs().autoplay;
        render();
        if (added) completedToast();
        const message = $('ws-ended');
        message.hidden = false;
        if (isLast) {
            message.innerHTML = `✓ ${tr('Terminaste la última clase del curso.', 'You finished the last lesson of the course.')} <a href="#certificados">${tr('Ver certificados', 'View certificates')}</a>`;
            return;
        }
        const nextHref = lessonHref(item.id, index + 1);
        message.innerHTML = `✓ ${tr('Clase completada.', 'Lesson completed.')} <a class="btn btn-primary btn-small" href="${nextHref}">${tr('Ir a la siguiente clase', 'Go to the next lesson')} →</a>
            ${autoplay ? `<span class="ws-countdown" id="ws-countdown">${tr('Empieza en', 'Starting in')} <strong id="ws-count">5</strong> s <button class="link-btn" type="button" id="ws-cancel">${tr('Cancelar', 'Cancel')}</button></span>` : ''}`;
        if (!autoplay) return;
        let seconds = 5;
        autoTimer = setInterval(() => {
            seconds -= 1;
            if ($('ws-count')) $('ws-count').textContent = seconds;
            if (seconds <= 0) { clearInterval(autoTimer); location.hash = nextHref; }
        }, 1000);
        $('ws-cancel').addEventListener('click', () => {
            clearInterval(autoTimer);
            $('ws-countdown').remove();
            message.querySelector('a')?.focus();
        });
    });
    player.addEventListener('error', () => {
        const message = $('ws-ended');
        message.hidden = false;
        message.textContent = tr('No se pudo cargar el video. Vuelve a abrir la clase para reintentar.', 'The video could not be loaded. Open the lesson again to retry.');
    });

    // Marcas con tiempo.
    $('mark-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const input = $('mark-text');
        if (!input.value.trim()) { input.focus(); input.setAttribute('aria-invalid', 'true'); return; }
        input.removeAttribute('aria-invalid');
        const mark = addMark({ course: item.id, lesson: index, time: player.currentTime, text: input.value });
        input.value = '';
        $('mark-list').insertAdjacentHTML('beforeend', markItem(mark, item));
        const list = [...$('mark-list').children].sort((a, b) => Number(a.querySelector('[data-seek]').dataset.seek) - Number(b.querySelector('[data-seek]').dataset.seek));
        $('mark-list').append(...list);
        $('mark-empty').hidden = true;
        updateMarkCount();
        toast(`✎ ${tr('Marca guardada en', 'Mark saved at')} ${clock(mark.time)}`);
        announceBadges();
        input.focus();
    });
    $('mark-text').addEventListener('focus', () => { if (!player.paused) player.pause(); });

    $('ws-keys').addEventListener('click', () => $('keys-dialog').showModal());

    // Pestañas de detalle (Resumen, Mis notas, Sobre el curso) con flechas del teclado.
    const tablist = root.querySelector('.ws-tabs');
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const select = (tab, focus) => {
        for (const other of tabs) {
            const selected = other === tab;
            other.setAttribute('aria-selected', String(selected));
            other.tabIndex = selected ? 0 : -1;
            $(other.getAttribute('aria-controls')).hidden = !selected;
        }
        if (focus) tab.focus();
    };
    root.selectTab = (panel) => select($(`tab-${panel}`));
    tablist.addEventListener('click', (event) => { const tab = event.target.closest('[role="tab"]'); if (tab) select(tab); });
    tablist.addEventListener('keydown', (event) => {
        const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
        const target = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        select(tabs[(target + tabs.length) % tabs.length], true);
    });
    if (route.time) select($('tab-ws-notas'));
}

function updateMarkCount() {
    const tab = $('tab-ws-notas');
    if (!tab) return;
    const total = $('mark-list').children.length;
    tab.querySelector('.tab-count')?.remove();
    if (total) tab.insertAdjacentHTML('beforeend', ` <span class="tab-count">${total}</span>`);
}

// Atajos de teclado: «/» abre el buscador; dentro de una clase, los del reproductor.
document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing(event.target) || document.querySelector('dialog[open]')) return;
    if (event.key === '/') { event.preventDefault(); $('campus-q').focus(); return; }
    const player = $('ws-player');
    if (!player) return;
    if (event.key === '?') { event.preventDefault(); $('keys-dialog').showModal(); return; }
    const onControl = event.target.closest('button, a, video');
    const playPause = () => (player.paused ? player.play().catch(() => {}) : player.pause());
    const actions = {
        k: playPause,
        ' ': onControl ? null : playPause,
        j: () => { player.currentTime = Math.max(0, player.currentTime - 10); },
        l: () => { player.currentTime = Math.min(player.duration || 0, player.currentTime + 10); },
        m: () => $('ws-complete').click(),
        n: () => { const next = document.querySelector('[data-step="next"]:not([aria-disabled])'); if (next) location.hash = next.getAttribute('href'); },
        p: () => { const prev = document.querySelector('[data-step="prev"]:not([aria-disabled])'); if (prev) location.hash = prev.getAttribute('href'); },
        f: () => $('ws-full')?.click(),
        b: () => { document.querySelector('.workspace').selectTab('ws-notas'); $('mark-text').focus(); }
    };
    const action = actions[event.key.toLowerCase()];
    if (!action) return;
    event.preventDefault();
    action();
});

// Saltar a una marca dentro de la misma clase sin recargar el video.
document.addEventListener('click', (event) => {
    const seek = event.target.closest('#mark-list [data-seek]');
    const player = $('ws-player');
    if (!seek || !player) return;
    event.preventDefault();
    player.currentTime = Number(seek.dataset.seek);
    player.play().catch(() => {});
    player.scrollIntoView({ block: 'center', behavior: 'smooth' });
});

// Borrar una marca (en la clase o en «Mis notas»).
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-mark]');
    if (!button) return;
    removeMark(button.dataset.removeMark);
    const row = button.closest('.mark-item');
    const list = row.parentElement;
    const focusTarget = row.nextElementSibling?.querySelector('[data-remove-mark]') ?? row.previousElementSibling?.querySelector('[data-remove-mark]');
    row.remove();
    if (list.id === 'mark-list') { $('mark-empty').hidden = list.children.length > 0; updateMarkCount(); }
    (focusTarget ?? $('mark-text') ?? $('notes-q'))?.focus();
    toast(tr('Marca borrada.', 'Mark deleted.'));
});

// Meta semanal.
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-goal]');
    if (!button) return;
    saveGoal(readGoal() + Number(button.dataset.goal));
    render();
    (document.querySelector(`[data-goal="${button.dataset.goal}"]:not([disabled])`) ?? document.querySelector('[data-goal]:not([disabled])'))?.focus();
});

// Guardar o quitar un curso del catálogo.
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-save]');
    if (!button) return;
    const id = button.dataset.save;
    const saved = toggleSaved(id);
    const title = courseText(findCourse(id)).title;
    render();
    (document.querySelector(`[data-save="${id}"]`) ?? $('view-title'))?.focus();
    toast(saved ? `${tr('Guardaste', 'You saved')} «${esc(title)}». <a href="#cursos">${tr('Ver guardados', 'View saved')}</a>` : `${tr('Quitaste', 'You removed')} «${esc(title)}» ${tr('de guardados.', 'from saved.')}`);
});

// Borrar la actividad del campus.
document.addEventListener('click', (event) => {
    if (!event.target.closest('#activity-reset')) return;
    if (!confirm(tr('¿Borrar tu racha, historial, posiciones de video y logros de este navegador? Tu progreso y tus notas se quedan.', 'Clear your streak, history, video positions and achievements in this browser? Your progress and notes stay.'))) return;
    clearActivity();
    render();
    toast(tr('Actividad borrada.', 'Activity cleared.'));
});

// Perfil: vista previa en vivo, contador, validación y guardado.
const profileForm = () => $('profile-form');
function profileErrors(form) {
    const errors = {};
    const email = form.elements.email.value.trim();
    if (!email) errors['profile-email'] = tr('Escribe un correo.', 'Enter an email.');
    else if (!validEmail(email)) errors['profile-email'] = tr('Revisa el correo: debe verse como nombre@dominio.com.', 'Check the email: it should look like name@domain.com.');
    const goal = Number(form.elements.goal.value);
    if (!Number.isInteger(goal) || goal < 1 || goal > 14) errors['profile-goal'] = tr('Usa un número entero entre 1 y 14.', 'Use a whole number from 1 to 14.');
    for (const id of ['profile-email', 'profile-goal']) {
        const input = $(id);
        const box = $(`${id}-error`);
        input.toggleAttribute('aria-invalid', Boolean(errors[id]));
        input.setAttribute('aria-describedby', [`${id}-hint`, errors[id] ? `${id}-error` : ''].filter(Boolean).join(' '));
        box.hidden = !errors[id];
        box.textContent = errors[id] ?? '';
    }
    return errors;
}
function refreshPreview(form) {
    const name = form.elements.name.value.trim() || t(demoAccount.name);
    $('profile-preview-name').textContent = name;
    $('profile-preview-role').textContent = form.elements.role.value.trim() || tr('Sin descripción', 'No description');
    $('profile-photo-drop').innerHTML = avatarMarkup({ name, color: form.elements.color.value, photo: currentPhoto(), extra: 'is-large' });
    for (const node of document.querySelectorAll('.color-swatch > span[aria-hidden]')) node.textContent = initials(name);
    $('profile-photo-remove').hidden = !currentPhoto();
    $('profile-photo-pick').textContent = currentPhoto() ? tr('Cambiar foto', 'Change photo') : tr('Subir foto', 'Upload photo');
}
function markProfileDirty() {
    $('profile-discard').disabled = false;
    $('profile-status').textContent = tr('Tienes cambios sin guardar.', 'You have unsaved changes.');
}
document.addEventListener('input', (event) => {
    const form = event.target.closest('#profile-form');
    if (!form || event.target.type === 'file') return;
    refreshPreview(form);
    $('profile-bio-count').textContent = form.elements.bio.value.length;
    markProfileDirty();
    if (event.target.matches('[aria-invalid]')) profileErrors(form);
});

// Foto de perfil: elegir, arrastrar, recortar y quitar.
function photoError(message) {
    const box = $('profile-photo-error');
    if (!box) return;
    box.hidden = !message;
    box.textContent = message ?? '';
}
async function usePhotoFile(file) {
    const problem = photoProblem(file);
    if (problem) { photoError(problem); $('profile-photo-pick').focus(); return; }
    photoError(null);
    try {
        const photo = await cropPhoto(file);
        if (photo === null) { $('profile-photo-pick')?.focus(); return; }
        pendingPhoto = photo;
        refreshPreview($('profile-form'));
        markProfileDirty();
        $('profile-status').textContent = tr('Foto lista. Guarda los cambios para usarla.', 'Photo ready. Save your changes to use it.');
        $('profile-save').focus();
    } catch (error) {
        photoError(error.message === 'small' ? tr('La imagen es muy pequeña: usa una de al menos 64 × 64 px.', 'The image is too small: use one of at least 64 × 64 px.') : tr('No se pudo abrir la imagen. Prueba con otro archivo.', 'The image could not be opened. Try another file.'));
        $('profile-photo-pick')?.focus();
    }
}
document.addEventListener('click', (event) => {
    if (event.target.closest('#profile-photo-pick')) $('profile-photo-input').click();
    if (event.target.closest('#profile-photo-remove')) {
        pendingPhoto = '';
        photoError(null);
        refreshPreview($('profile-form'));
        markProfileDirty();
        $('profile-photo-pick').focus();
    }
});
document.addEventListener('change', (event) => {
    if (event.target.id !== 'profile-photo-input') return;
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) usePhotoFile(file);
});
document.addEventListener('dragover', (event) => {
    const zone = event.target.closest?.('#profile-photo-drop');
    if (!zone) return;
    event.preventDefault();
    zone.classList.add('is-over');
});
document.addEventListener('dragleave', (event) => event.target.closest?.('#profile-photo-drop')?.classList.remove('is-over'));
document.addEventListener('drop', (event) => {
    const zone = event.target.closest?.('#profile-photo-drop');
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove('is-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) usePhotoFile(file);
});
document.addEventListener('change', (event) => {
    if (event.target.closest('#profile-form') && event.target.name === 'color') event.target.dispatchEvent(new Event('input', { bubbles: true }));
});
document.addEventListener('submit', (event) => {
    const form = event.target.closest('#profile-form');
    if (!form) return;
    event.preventDefault();
    const errors = profileErrors(form);
    const first = Object.keys(errors)[0];
    if (first) {
        $('profile-status').textContent = tr('No se guardó: revisa los campos marcados.', 'Not saved: check the highlighted fields.');
        $(first).focus();
        return;
    }
    const data = new FormData(form);
    const saved = saveProfile({
        name: String(data.get('name')).trim(),
        role: String(data.get('role')).trim(),
        email: String(data.get('email')).trim(),
        country: String(data.get('country')),
        bio: String(data.get('bio')).trim(),
        color: String(data.get('color') || 'forest'),
        photo: currentPhoto(),
        interests: data.getAll('interests').map(Number)
    });
    saveGoal(Number(data.get('goal')));
    savePrefs({ speed: Number(data.get('speed')), autoplay: data.get('autoplay') === 'on' });
    render();
    $('profile-save')?.focus();
    toast(saved ? `✓ ${tr('Perfil guardado.', 'Profile saved.')}` : tr('No se pudo guardar el perfil en este navegador.', 'The profile could not be saved in this browser.'), { tone: saved ? 'done' : 'info' });
});
document.addEventListener('click', (event) => {
    if (event.target.closest('#profile-discard')) {
        render();
        $('profile-save')?.focus();
        toast(tr('Cambios descartados.', 'Changes discarded.'));
    }
});
// Avisa antes de salir del perfil con cambios sin guardar.
addEventListener('beforeunload', (event) => {
    if ($('profile-discard') && !$('profile-discard').disabled) event.preventDefault();
});

// Libreta: guarda la nota mientras se escribe (en el espacio de clase y en «Mis notas»).
let noteTimer;
document.addEventListener('input', (event) => {
    const area = event.target.closest('textarea[data-note]');
    if (!area) return;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
        const saved = saveNote(area.dataset.note, area.value);
        const status = document.querySelector(`[data-note-status="${area.dataset.note}"]`);
        if (status) status.textContent = saved ? tr('Nota guardada en este navegador.', 'Note saved in this browser.') : tr('No se pudo guardar la nota.', 'The note could not be saved.');
    }, 400);
});

// Buscar en «Mis notas».
document.addEventListener('input', (event) => {
    if (event.target.id !== 'notes-q') return;
    const query = normalize(event.target.value.trim());
    let visible = 0;
    for (const card of document.querySelectorAll('[data-note-card]')) {
        const title = normalize(card.querySelector('h2').textContent);
        const note = normalize(card.querySelector('textarea').value);
        let marks = 0;
        for (const row of card.querySelectorAll('.mark-item')) {
            row.hidden = Boolean(query) && !normalize(row.textContent).includes(query) && !title.includes(query);
            if (!row.hidden) marks += 1;
        }
        card.hidden = Boolean(query) && !title.includes(query) && !note.includes(query) && marks === 0;
        if (!card.hidden) visible += 1;
    }
    $('notes-empty').hidden = visible > 0;
});

// Descargar todas las notas y marcas en un archivo de texto.
document.addEventListener('click', (event) => {
    if (!event.target.closest('#notes-export')) return;
    const notes = readNotes();
    const marks = readMarks();
    const text = library().map((item) => {
        const own = marks.filter((mark) => mark.course === item.id).sort((a, b) => a.lesson - b.lesson || a.time - b.time);
        return [`# ${item.text.title}`, '', notes[item.id]?.trim() || tr('(Sin notas)', '(No notes)'), '',
            ...own.map((mark) => `- ${tr('Clase', 'Lesson')} ${mark.lesson + 1}, ${clock(mark.time)}: ${mark.text}`)].join('\n');
    }).join('\n\n');
    const url = URL.createObjectURL(new Blob([`Solara Campus · ${tr('Mis notas', 'My notes')} · ${day(new Date())}\n\n${text}\n`], { type: 'text/plain;charset=utf-8' }));
    const anchor = Object.assign(document.createElement('a'), { href: url, download: 'notas-solara.txt' });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Filtros y orden de «Mis cursos».
document.addEventListener('click', (event) => {
    const chip = event.target.closest('#course-filters [data-filter]');
    if (!chip) return;
    for (const other of chip.parentElement.children) other.setAttribute('aria-pressed', String(other === chip));
    let visible = 0;
    for (const card of document.querySelectorAll('#campus-course-grid .campus-card')) {
        card.hidden = chip.dataset.filter !== 'all' && card.dataset.status !== chip.dataset.filter;
        if (!card.hidden) visible += 1;
    }
    $('courses-empty').hidden = visible > 0;
});
document.addEventListener('change', (event) => {
    if (event.target.id !== 'course-sort') return;
    const grid = $('campus-course-grid');
    const by = event.target.value;
    const value = (card) => Number(card.dataset[by === 'progress' ? 'percent' : 'recent']);
    grid.append(...[...grid.children].sort((a, b) => (by === 'title' ? a.dataset.title.localeCompare(b.dataset.title, lang()) : value(b) - value(a))));
});

// Certificado de finalización (vista previa imprimible, marcada como demostración).
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-certificate]');
    if (!button) return;
    const course = findCourse(button.dataset.certificate);
    const cert = certificateOf({ id: course.id });
    if (!cert) return;
    $('certificate-dialog-title').textContent = tr('Certificado de finalización', 'Certificate of completion');
    $('certificate-body').innerHTML = `<div class="certificate">
            <p class="certificate-brand"><span class="brand-mark" aria-hidden="true">✳</span> Solara Field School</p>
            <p class="certificate-kicker">${tr('Certificado de finalización', 'Certificate of completion')}</p>
            <p>${tr('Se certifica que', 'This certifies that')}</p>
            <p class="certificate-name">${esc(cert.name)}</p>
            <p>${tr('completó todas las clases del curso', 'completed every lesson of the course')}</p>
            <p class="certificate-course">${esc(cert.demo ? courseText(course).title : tr(cert.titleEs, cert.titleEn))}</p>
            <p class="certificate-meta">${count(cert.lessons ?? course.lessons.length, 'clase', 'clases', 'lesson', 'lessons')} · ${day(new Date(cert.issuedAt))}</p>
            <p class="certificate-folio">${tr('Folio', 'Number')} <strong>${esc(cert.folio)}</strong> · ${tr('verifícalo en', 'verify it at')} ${esc(verifyUrl(cert.folio).replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</p>
            ${cert.demo ? `<p class="certificate-demo">${tr('DEMOSTRACIÓN · sin validez. No es una acreditación profesional oficial.', 'DEMO · not valid. It is not an official professional accreditation.')}</p>`
                : `<p class="certificate-note">${tr('Certificado de finalización. No es una acreditación profesional oficial.', 'Certificate of completion. It is not an official professional accreditation.')}</p>`}
        </div>
        <p class="certificate-actions"><button class="btn btn-primary btn-small" type="button" id="certificate-print">${tr('Imprimir o guardar en PDF', 'Print or save as PDF')}</button></p>`;
    $('certificate-dialog').showModal();
    $('certificate-print').addEventListener('click', () => print());
});
// Tarjeta de progreso como imagen (para redes o para guardarla).
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-progress-image]');
    if (!button) return;
    button.disabled = true;
    try {
        const items = library();
        const streak = streaks();
        const current = week();
        const activity = readActivity();
        const seconds = Object.values(activity).reduce((sum, entry) => sum + (entry.seconds ?? 0), 0);
        const days = (n) => (n === 1 ? tr('día', 'day') : tr('días', 'days'));
        const lessonsDone = items.reduce((sum, item) => sum + item.completed, 0);
        const coursesDone = items.filter((item) => item.status === 'done').length;
        const canvas = await drawProgressCard({
            subtitle: tr('Mi progreso', 'My progress'),
            title: tr('Aprendiendo en el campo', 'Learning in the field'),
            name: userName(),
            stats: [
                [tr('Racha actual', 'Current streak'), streak.current, days(streak.current)],
                [tr('Mejor racha', 'Best streak'), streak.best, days(streak.best)],
                [tr('Esta semana', 'This week'), `${current.lessons}/${readGoal()}`, tr('clases', 'lessons')],
                [tr('Video visto', 'Video watched'), Math.round(seconds / 60), 'min'],
                [tr('Clases completadas', 'Lessons completed'), lessonsDone, ''],
                [tr('Cursos terminados', 'Courses completed'), coursesDone, '']
            ],
            heatTitle: tr('Días de estudio · últimas 16 semanas', 'Study days · last 16 weeks'),
            heat: heatmap(16),
            footer: `${tr('Al', 'As of')} ${day(new Date())}`,
            site: 'solarafieldschool.com'
        });
        const name = `solara-progreso-${new Date().toISOString().slice(0, 10)}.png`;
        const result = await shareOrDownload(canvas, name, { share: button.dataset.progressImage === 'share', text: tr('Mi progreso en Solara Field School', 'My progress at Solara Field School') });
        if (result === 'downloaded') toast(`✓ ${tr('Imagen descargada.', 'Image downloaded.')}`, { tone: 'done' });
    } catch {
        toast(tr('No se pudo crear la imagen. Vuelve a intentarlo.', 'The image could not be created. Please try again.'));
    } finally {
        button.disabled = false;
    }
});

// Copiar el enlace de verificación y el verificador de folios.
document.addEventListener('click', async (event) => {
    const copy = event.target.closest('[data-copy-verify]');
    if (copy) {
        try {
            await navigator.clipboard.writeText(copy.dataset.copyVerify);
            toast(`✓ ${tr('Enlace de verificación copiado.', 'Verification link copied.')}`, { tone: 'done' });
        } catch {
            toast(esc(copy.dataset.copyVerify));
        }
    }
});
document.addEventListener('submit', (event) => {
    if (event.target.id !== 'verify-form') return;
    event.preventDefault();
    const folio = normalizeFolio($('verify-code').value);
    if (!folio) {
        $('verify-code').setAttribute('aria-invalid', 'true');
        $('verify-msg').textContent = tr('Escribe el folio como aparece en el certificado, por ejemplo SFS-7K3Q-X9M2.', 'Enter the number as printed on the certificate, for example SFS-7K3Q-X9M2.');
        return;
    }
    location.assign(verifyUrl(folio));
});
for (const id of ['certificate', 'keys']) {
    $(`${id}-close`).addEventListener('click', () => $(`${id}-dialog`).close());
    $(`${id}-dialog`).addEventListener('click', (event) => { if (event.target === $(`${id}-dialog`)) $(`${id}-dialog`).close(); });
}

// Buscador del campus: cursos, clases, notas y marcas de la cuenta.
function renderResults() {
    const query = normalize($('campus-q').value.trim());
    const box = $('campus-results');
    if (!query) { box.hidden = true; box.innerHTML = ''; return; }
    const items = library();
    const notes = readNotes();
    const matches = [
        ...items.flatMap((item) => [
            ...(normalize(item.text.title).includes(query) ? [{ href: lessonHref(item.id, Math.max(item.next, 0)), title: item.text.title, meta: tr('Curso', 'Course') }] : []),
            ...item.text.lessons.map(([lessonTitle, summary], index) => (normalize(`${lessonTitle} ${summary}`).includes(query)
                ? { href: lessonHref(item.id, index), title: lessonTitle, meta: `${item.text.title} · ${tr('Clase', 'Lesson')} ${index + 1}${item.done[index] ? ' ✓' : ''}` } : null)).filter(Boolean),
            ...(notes[item.id] && normalize(notes[item.id]).includes(query) ? [{ href: '#notas', title: notes[item.id].slice(0, 70), meta: `${tr('Nota', 'Note')} · ${item.text.title}` }] : [])
        ]),
        ...readMarks().filter((mark) => normalize(mark.text).includes(query)).map((mark) => {
            const item = items.find((entry) => entry.id === mark.course);
            return item ? { href: lessonHref(item.id, mark.lesson, mark.time), title: mark.text, meta: `${tr('Marca', 'Mark')} ${clock(mark.time)} · ${item.text.lessons[mark.lesson]?.[0] ?? ''}` } : null;
        }).filter(Boolean)
    ].slice(0, 8);
    box.hidden = false;
    box.innerHTML = matches.length
        ? `<ul>${matches.map((match) => `<li><a href="${match.href}"><strong>${esc(match.title)}</strong><small>${esc(match.meta)}</small></a></li>`).join('')}</ul>`
        : `<p>${tr('Sin resultados en tus cursos.', 'No results in your courses.')} <a href="#catalogo">${tr('Buscar en el catálogo', 'Search the catalog')}</a></p>`;
}
$('campus-q').addEventListener('input', renderResults);
$('campus-search').addEventListener('submit', (event) => {
    event.preventDefault();
    $('campus-results').querySelector('a')?.click();
});
$('campus-search').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { $('campus-q').value = ''; renderResults(); }
});
$('campus-results').addEventListener('click', (event) => {
    if (event.target.closest('a[href^="#"]')) { $('campus-q').value = ''; renderResults(); }
});
document.addEventListener('click', (event) => { if (!event.target.closest('#campus-search')) $('campus-results').hidden = true; });

// Barra lateral en móvil: se abre como panel y se cierra con Escape, el fondo o al navegar.
const setMenu = (open) => {
    $('campus-menu').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('campus-menu-open', open);
    $('campus-backdrop').hidden = !open;
    if (open) $('campus-side').querySelector('a')?.focus();
};
$('campus-menu').addEventListener('click', () => setMenu($('campus-menu').getAttribute('aria-expanded') !== 'true'));
$('campus-backdrop').addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('campus-menu-open')) { setMenu(false); $('campus-menu').focus(); }
});

$('campus-logout').addEventListener('click', async () => {
    await endSession();
    location.href = './login.html';
});

addEventListener('pagehide', () => flushWatch?.());
addEventListener('hashchange', () => {
    setMenu(false);
    render();
});
addEventListener('storage', ({ key }) => {
    if ([progressKey, 'solara-demo-session', keys.saved, keys.goal, keys.marks, profileKey].includes(key)) render();
});
onLanguage(() => render());
