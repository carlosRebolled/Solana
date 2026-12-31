// Campus de Solara: el área de estudio a la que se llega al iniciar sesión. Tiene su propia
// navegación (barra lateral) y un espacio de clase para ver los cursos, separado del sitio público.
// DEMOSTRACIÓN: la cuenta y sus cursos vienen de `demoAccount` (data.js). El progreso, las notas, la
// actividad, las metas y los logros son los reales de este navegador (localStorage); ver campus-activity.js.
// Con servidor, las matrículas y los pagos vienen de la cuenta (`account`), que también guarda lo demás.
import { campusRead } from './addresses.js';
import { demoAccount, englishCourses, findCourse, courses, schools, isForSale, saleState, backend, account, mailboxes } from './data.js';
import * as server from './backend.js';
import { postLink } from './posts.js';
import { purchases, freeAccess, accessUntil } from './entitlements.js';
import { $, t, tr, dollars, lang, esc, courseText, levelText, lessonsText, lessonVideo, videoDuration, formatDuration, readProgress, onLanguage, setTitle, getSession, endSession, ring, teacherName, price, salePrice, saleLabel, saleTitleAttr, daysToLaunch, notifyButton } from './ui.js';
import { skillLines } from './course-quality.js';
import { launchText } from './course-sale.js';
import { calm } from './motion.js';
import {
    keys, store, readActivity, addWatchSeconds, recordLesson, streaks, week, heatmap, readGoal, saveGoal,
    readPosition, savePosition, readMarks, addMark, removeMark, readSaved, toggleSaved, readPrefs, savePrefs,
    readLog, lastWeek, recommendations, badges, clearActivity, dayKey, onLeave
} from './campus-activity.js';
import { signInLink, lessonsClosed, openingText, closedText, retiredCourse, videoProblem, fileSize } from './lesson-content.js';
import { saveWaitingNote, refreshNotes, noteHint, noteKey } from './notebook.js';
import { hasNotes } from './note-pages.js';
import { readProfile, saveProfile, displayName, initials, validEmail, countries, avatarColors, interestOptions, profileKey, avatarMarkup } from './profile.js';
import { cropPhoto, photoProblem } from './photo-crop.js';
import { accountSections, setupAccountUI, formChanged, unsavedForms } from './campus-account.js';
import { accountLinkState, setupAccountMenu } from './campus-account-menu.js';
import { creditsView, creditsChip, popCredits, reviewBlock, setupCreditsUI, earnedToast } from './campus-credits.js';
import { watchCredits, rules, tasks, creditState, creditsText, number as creditNumber } from './rewards.js';
import { examsLeft, onWork, titleOf, work } from './coursework.js';
import { completionBlock, loadCompletion } from './campus-completion.js';
import { verifyUrl, linkedinUrl, demoFolio, normalizeFolio, loadCertificates } from './certificates.js';
import { drawProgressCard, shareOrDownload } from './progress-card.js';
import { hubOf, hubTabs } from './campus-hubs.js';
import { readFavorites, favoriteButton, postKey, loadPostTitles } from './favorites.js';
import { photoAttrs, posterUrl } from './photos.js';
import { showToast } from './toasts.js';
import { ask, askUnsaved, guardLinks, submitAndWait } from './ask.js';
import { organizationCourses, organizationHome, organizationLessons, waitingPage, waitingReady } from './campus-organization.js';
import { campCourses, closedForTeam, directs, hasPassport, inTeam, followRoute, paintSpace, setupSpaces, space, spaceName } from './campus-space.js';
import { UNIVERSITY, setupUniversity, requirementsList, sessionsCard } from './campus-university.js';
import { planDraft, studyGoal } from './campus-calendar.js';
import { atNoon, imageText, making, pdfText, relay, signInHref } from './campus-kit.js';
import { checkOnLeave, shake, swapText } from './feel.js';
import { daysBox } from './campus-days.js';
import { passportStrip, passportLink, stampThumb } from './campus-passport.js';
import { chatView, chatReady, setupChat, chatButton } from './campus-chat.js';
import { setupCalls, callsReady } from './campus-calls.js';
import { inboxView, inboxReady, inboxRow, setupInbox, checkInbox, latestNotices, inboxSettled, bellButton } from './campus-inbox.js';
import { videoLine } from './lesson-extras.js';
import { lessonExercise, lessonSteps } from './lesson-steps.js';
import { captionsButton, hasCaptions, seekVideo, setupCaptions, transcriptPanel } from './campus-captions.js';
import { hasPractice, practiceInvite, practicePanel, practiceTab, setupPractice } from './campus-practice.js';
import { diplomaPreview, paintDiplomas, openDiploma, downloadDiplomas, downloadStatement } from './campus-papers.js';
import { plate, plateState } from './campus-plate.js';
import { nextOnPaths, trailSection } from './campus-trail.js';
import { finishCard, waitingCard, arrange } from './campus-home.js';
import { setupSearch, openSearch } from './campus-search.js';
import { isPhone, paintPhoneTop, paintPhoneMenu, holdPage, setupPhone } from './campus-celular.js';
import { popsUp } from './campus-popups.js';
import { setupSideMenu } from './campus-menu.js';
import { courseStrip, lessonWork, outlineLessons, outlineNotes, outlinePanel, outlineTabs, pickTab, refreshTask, todoBox, todoSize, workInvite } from './campus-assignments.js';
import { closedCourse, lessonCover, quickNote, setupAula, setupMarkEditing, showSaved, sidePlate, theaterName } from './campus-aula.js';
import { celebrate, earnedText, finishOpen, joinBadges, joinCredits, lessonEnd, openFinish, paintFinish, paintLessonEnd, saysTheSame, startMoment } from './campus-finish.js';

const progressKey = 'solara-demo-progress';
const notesKey = 'solara-demo-notes';
const lastKey = 'solara-demo-last';
const noticesKey = () => `solara-campus-notices-hidden:${account.user?.id ?? 'demo'}`; // de cada cuenta: en la misma pestaña puede entrar otra

const saveProgress = (set) => store.write(progressKey, [...set]);
const readNotes = () => store.read(notesKey, {});

const locale = () => tr('es-CR', 'en-US');
const day = (date) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(date);
const longDay = (key) => new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' }).format(new Date(`${key}T12:00`));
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
const catalogHref = (id) => (id ? `#catalog/${encodeURIComponent(id)}` : '#catalog');
const cartKey = 'solara-demo-cart';
// Todas las clases se abren en el aula del campus (#course/…), en la misma pestaña.
const playerHref = (id, index) => `#course/${encodeURIComponent(id)}/${Math.max(index, 0) + 1}`;
const lessonHref = (id, index, time) => `#course/${id}/${index + 1}${time ? `/${Math.floor(time)}` : ''}`;
const typing = (target) => target.closest('input, textarea, select, [contenteditable="true"]');

// Íconos de línea fina del diseño del campus (SVG en línea, color del texto).
const ICONS = {
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 10"/>',
    tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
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
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    chat: '<path d="M4 5h16v11.5H11L6.5 20v-3.5H4Z"/><path d="M8 9.5h8M8 12.5h5"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="1"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.8 2.5-1.8s2.5.7 2.5 1.8-1 1.6-2.5 1.9-2.5.9-2.5 1.9 1 1.9 2.5 1.9 2.5-.8 2.5-1.8"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>',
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
    transcript: '<path d="M4 5h16v12H9l-5 3.5Z"/><path d="M8 9h8M8 13h5"/>',
    practice: '<path d="M4 4h13l3 3v13H4Z"/><path d="m8 12.5 2.8 2.8L16 10"/>',
    volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    mute: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z"/><path d="m16 10 4 4M20 10l-4 4"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
    tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    theater: '<path d="M3 5h18v11H3Z"/><path d="M8 20h8M12 16v4"/>',
    expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    back10: '<path d="M12 5a8 8 0 1 1-7.75 6"/><path d="m14.7 2.2-2.9 2.8 2.9 2.8"/><text x="12.1" y="15.7" text-anchor="middle">10</text>',
    forward10: '<path d="M12 5a8 8 0 1 0 7.75 6"/><path d="m9.3 2.2 2.9 2.8-2.9 2.8"/><text x="11.8" y="15.7" text-anchor="middle">10</text>',
    lock: '<rect x="4" y="10" width="16" height="11"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    printer: '<path d="M7 8V3h10v5M7 18H4V9h16v9h-3"/><path d="M7 14h10v7H7Z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.6-4.4 3.6-7 8-7s7.4 2.6 8 7"/>',
    shield: '<path d="M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6Z"/><path d="m9 11.8 2.2 2.2 4-4.2"/>'
};
const icon = (name, extra = '') => `<svg class="cp-icon${extra ? ` ${extra}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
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
function toast(html, options = {}) {
    if (saysTheSame(options.kinds)) return; // ya se está contando en el cierre de la clase o del curso
    // En el aula y en el celular salen de uno en uno, para no tapar la clase ni el contenido.
    $('campus-toasts').dataset.max = document.body.classList.contains('campus-aula') || matchMedia('(max-width: 900px)').matches ? '1' : '3';
    showToast($('campus-toasts'), { html, closeLabel: tr('Cerrar aviso', 'Dismiss'), ...options });
}

// Cursos de la cuenta. Con servidor son sus matrículas: un pago reembolsado puede conservar el acceso, y un
// acceso devuelto a mano no debe repetir el curso. En la demostración, los pagos y el acceso gratuito.
const ownedEntries = () => (backend
    ? account.enrollments.map((entry) => ({ id: entry.course, source: entry.source === 'purchase' ? 'purchase' : 'free' }))
    : [...purchases().map((purchase) => ({ id: purchase.course, source: 'purchase' })), ...freeAccess().map((id) => ({ id, source: 'free' }))]);

// Cursos con acceso y su avance.
function library() {
    const progress = readProgress();
    const log = readLog();
    return ownedEntries().map((entry, order) => {
        const course = findCourse(entry.id);
        if (!course || closedForTeam(entry.id)) return null; // en el campus del equipo, un curso cerrado no se ve
        const done = course.lessons.map((_, index) => progress.has(`${course.id}:${index}`));
        const completed = done.filter(Boolean).length;
        const next = done.indexOf(false);
        const status = completed === 0 ? 'new' : completed === course.lessons.length ? 'done' : 'active';
        const recent = log.find((event) => event.course === course.id)?.at ?? -order;
        const total = course.lessons.length;
        return { ...entry, course, text: courseText(course), done, completed, total, next, status, recent, percent: total ? Math.round((completed / total) * 100) : 0 };
    }).filter(Boolean);
}

// Cursos de la cuenta que ahora no están en el catálogo (el equipo los retiró por un tiempo): siguen siendo
// de la persona, así que se dice en vez de quitarlos sin explicación.
const unavailableCourses = () => [...new Set([...ownedEntries(), ...(account.unavailable ?? [])].map((entry) => entry.id))].filter((id) => !findCourse(id));
// Nombre de un curso aunque ya no se pueda ver.
function courseName(id) {
    const course = findCourse(id);
    if (course) return courseText(course).title;
    const title = account.unavailable?.find((entry) => entry.id === id)?.title;
    return (title && (t(title) || title[0])) || tr('Curso no disponible por ahora', 'Course not available right now');
}
// Un curso reservado (Early Bird), o que volvió a «Próximamente», todavía no abre sus clases aunque ya esté en la
// cuenta; el equipo sí las ve (server/src/policies/LessonPolicy.js). En lugar de «Empezar» se dice cuándo abre.
function opensText(course) {
    const state = saleState(course);
    if (state === 'available' || (backend && ['admin', 'editor'].includes(account.user?.role))) return '';
    const date = launchText(course.launchDate, lang());
    return state === 'presale' && date ? tr(`Abre el ${date}`, `Opens on ${date}`) : tr('Próximamente', 'Coming soon');
}
const opensNote = (course) => `<p class="campus-opens">${icon('clock')}<span>${opensText(course)}</span></p>`;
// Cursos con acceso y sin un pago vigente: los únicos que se anuncian como gratuitos.
const freeCourses = () => { const paid = new Set(purchases().map((purchase) => purchase.course)); return freeAccess().filter((id) => !paid.has(id)); };

// La clase para «Continuar»: la última abierta si sigue pendiente; si no, la primera pendiente.
function resumeTarget(items) {
    const last = store.read(lastKey, null);
    const open = items.filter((item) => item.next >= 0 && !opensText(item.course));
    const lastItem = open.find((item) => item.id === last?.course);
    if (lastItem) return { item: lastItem, lesson: lastItem.done[last.lesson] === false ? last.lesson : lastItem.next };
    const item = open.find((entry) => entry.status === 'active') ?? open.find((entry) => entry.status === 'new');
    return item ? { item, lesson: item.next } : null;
}

async function watchedSeconds(items) {
    const values = await Promise.all(items.flatMap((item) => item.course.lessons.map((_, index) => (item.done[index] ? videoDuration(lessonVideo(item.course, index)) : 0))));
    return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}

// Lo que usan las secciones que viven en su propio archivo (campus-university.js, campus-chat.js y campus-inbox.js).
const tools = { icon, ago, statCard, courseName, opensText, toast: (html, options) => toast(html, options), redraw: () => render(), items: () => library(), markItem, lessonHref, clock, studyNext: () => studyNext() };
setupUniversity(tools);
setupChat(tools);
setupCalls(tools);
setupSpaces(() => render({ focus: true }));

function readRoute() {
    const [asked = 'inicio', id, lesson, time] = decodeURIComponent(campusRead(location.hash).slice(1)).split('/');
    if (asked === 'ideas') return { view: 'mensajes', id, lesson: NaN, time: 0, rest: [id] }; // un aviso de la lluvia de ideas, que ya no está
    const view = { preparacion: 'fechas', plan: 'asignaciones' }[asked] ?? asked; // secciones que ya no están: lo suyo quedó en estas
    const views = ['inicio', 'cursos', 'progreso', 'certificados', 'favoritos', 'perfil', 'creditos', 'catalogo', 'pagos', 'curso', 'chat', 'notificaciones', ...Object.keys(UNIVERSITY)];
    return { view: views.includes(view) ? view : 'inicio', id, lesson: Number(lesson) - 1, time: Number(time) || 0, rest: [id, lesson, time] };
}

const greeting = () => {
    const hour = new Date().getHours();
    return hour < 12 ? tr('Buenos días', 'Good morning') : hour < 19 ? tr('Buenas tardes', 'Good afternoon') : tr('Buenas noches', 'Good evening');
};

// Tarjeta de un curso propio: foto a la izquierda, avance y botón para seguir en el reproductor.
// `strip`: abajo, los apartados del curso con cuántas van (campus-assignments.js).
const longDate = (day) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(new Date(`${day}T12:00`));
// Hasta cuándo se ven las clases de un curso comprado.
function accessNote(id) {
    const until = accessUntil(id);
    return until ? `<p class="campus-card-meta campus-until">${icon('clock')} ${tr('Acceso hasta el', 'Access until')} ${esc(longDate(until))}</p>` : '';
}

// Cursos comprados cuyos 12 meses terminaron: el avance sigue y el acceso se puede extender.
function endedAccess() {
    const ended = (account.expired ?? []).filter((entry) => findCourse(entry.course));
    if (!ended.length) return '';
    return `<section class="campus-box" id="courses-ended" aria-labelledby="ended-title">
        <h2 id="ended-title">${tr('Tu acceso terminó', 'Your access has ended')}</h2>
        <p class="campus-sub">${tr('Tu avance, tus notas y tus certificados siguen guardados. Extender abre las clases otros 12 meses; es un solo pago y no se renueva solo.', 'Your progress, notes and certificates are still saved. Extending opens the lessons for another 12 months; it is a single payment and never renews on its own.')}</p>
        <ul class="pay-list">${ended.map(({ course: id, endedAt }) => {
            const course = findCourse(id);
            return `<li><img ${photoAttrs(course.image, '60px')} alt="" width="56" height="40"><span>${esc(courseText(course).title)}<small> · ${tr('Terminó el', 'Ended on')} ${esc(longDate(endedAt.slice(0, 10)))}</small></span>${isForSale(course)
                ? `<button class="btn btn-primary btn-small" type="button" data-enroll="${id}">${tr('Extender 12 meses', 'Extend 12 months')} · ${price(course.price)}</button>` : ''}</li>`;
        }).join('')}</ul>
    </section>`;
}

function courseCard(item, { strip = false } = {}) {
    const nextTitle = item.next >= 0 ? item.text.lessons[item.next][0] : '';
    return `<article class="campus-card" data-status="${item.status}" data-title="${esc(item.text.title)}" data-percent="${item.percent}" data-recent="${item.recent}">
        <div class="campus-card-media"><img ${photoAttrs(item.course.image, '(max-width: 700px) 80vw, 375px')} alt="" width="400" height="225" loading="lazy"><span class="campus-tag" data-status="${item.status}">${statusLabel(item.status)}</span></div>
        <div class="campus-card-body">
            <p class="campus-eyebrow">${esc(schoolName(item.course))}</p>
            <h3><a href="${playerHref(item.id, item.next)}">${esc(item.text.title)}</a></h3>
            <p class="campus-card-next">${item.status === 'done' ? tr('Completaste todas las clases.', 'You completed every lesson.') : !item.total ? tr('Este curso todavía no tiene clases publicadas.', 'This course has no published lessons yet.') : `${item.status === 'new' ? tr('Primera clase:', 'First lesson:') : tr('Siguiente clase:', 'Next lesson:')} <strong>${tr('Clase', 'Lesson')} ${item.next + 1} · ${esc(nextTitle)}</strong>`}</p>
            <div class="campus-card-progress"><span>${tr('Progreso del curso', 'Course progress')} · ${doneOf(item)}</span><strong>${item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
            <div class="campus-card-foot">
                <p class="campus-card-meta">${icon('award')} ${tr('Certificado de finalización', 'Certificate of completion')} · ${levelText(item.course.level)}</p>
                ${accessNote(item.id)}
                ${opensText(item.course) ? opensNote(item.course) : !item.total ? '' : `<a class="btn ${item.status === 'done' ? 'btn-outline' : 'btn-primary'} btn-small" href="${playerHref(item.id, item.next)}" tabindex="-1" aria-hidden="true">${item.status === 'done' ? tr('Repasar', 'Review') : item.status === 'new' ? tr('Empezar clase', 'Start lesson') : tr('Continuar clase', 'Continue lesson')} ${icon('chevronRight')}</a>`}
            </div>
        </div>
        ${strip ? courseStrip(item, playerHref(item.id, item.next)) : ''}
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

// `extra`: en el campus del equipo, un curso que la organización no asignó ni pagó; la tarjeta lo dice.
function recoCard({ course, because, path, extra = false }) {
    const text = courseText(course);
    return `<article class="reco-card">
        <div class="campus-card-media"><img ${photoAttrs(course.image, '(max-width: 700px) 80vw, 375px')} alt="" width="320" height="180" loading="lazy"><span class="campus-tag" data-status="${isForSale(course) ? 'open' : 'soon'}"${saleTitleAttr(course)}>${extra ? tr('Extra opcional', 'Optional extra') : saleTag(course)}</span></div>
        <div class="reco-body">
            <div class="reco-head"><h3><a href="${catalogHref(course.id)}">${esc(text.title)}</a></h3>${saveButton(course.id, { compact: true })}</div>
            ${path ? `<p class="reco-why is-path">${tr('Sigue en tu ruta', 'Next on your path')} · <strong>${esc(t(path.title))}</strong></p>`
                : because ? `<p class="reco-why">${because.status === 'done' ? tr('Porque terminaste', 'Because you finished') : tr('Porque estudias', 'Because you study')} <strong>${esc(because.text.title)}</strong></p>` : ''}
            <p class="muted">${esc(text.description)}</p>
            <div class="reco-actions"><span>${lessonsText(course)} · ${isForSale(course) ? price(course.price) : levelText(course.level)}</span><a class="campus-more" href="${catalogHref(course.id)}">${tr('Ver curso', 'View course')} ${icon('arrow')}</a></div>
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

const activityEvents = () => readLog().filter((event) => logText(event)).length;
function activityList(limit, art = '') {
    const entries = readLog().map((event) => ({ event, text: logText(event) })).filter((entry) => entry.text).slice(0, limit);
    if (!entries.length) return emptyState({ icon: 'clock', art, title: tr('Todavía no hay actividad', 'No activity yet'), text: tr('Aquí verás lo que vayas haciendo: clases completadas, marcas y cursos guardados.', 'Your activity shows up here: completed lessons, marks and saved courses.') });
    return `<ol class="campus-feed">${entries.map(({ event, text }) => `<li><span class="feed-icon">${icon(text.icon)}</span><span>${text.html}</span><time datetime="${new Date(event.at).toISOString()}">${ago(event.at)}</time></li>`).join('')}</ol>`;
}

// Tarjeta «Tu semana»: meta de clases editable, racha y los siete días de la semana.
function weekCard(items) {
    const goal = readGoal();
    const target = studyGoal(items);
    const current = week();
    const streak = streaks();
    const percent = Math.min(100, Math.round((current.lessons / goal) * 100));
    return `<section class="campus-week" aria-labelledby="week-title">
        <div class="week-goal">
            ${ring(percent, 76)}
            <div>
                <h2 id="week-title">${tr('Tu semana', 'Your week')}</h2>
                <p class="muted">${current.lessons >= goal ? tr('Cumpliste tu meta. ¡Muy bien!', 'You reached your goal. Well done!') : `${current.lessons} ${tr('de', 'of')} ${count(goal, 'clase de tu meta', 'clases de tu meta', 'lesson of your goal', 'lessons of your goal')}`} · ${minutes(current.seconds)} ${tr('de video', 'of video')}</p>
                <div class="goal-stepper" role="group" aria-label="${tr('Meta semanal', 'Weekly goal')}">
                    <button type="button" data-goal="-1" aria-label="${tr('Bajar la meta', 'Lower the goal')}" ${goal <= 1 ? 'disabled' : ''}>−</button>
                    <output id="goal-value" aria-live="polite">${count(goal, 'clase', 'clases', 'lesson', 'lessons')} / ${tr('semana', 'week')}</output>
                    <button type="button" data-goal="1" aria-label="${tr('Subir la meta', 'Raise the goal')}" ${goal >= 14 ? 'disabled' : ''}>+</button>
                </div>
            </div>
        </div>
        ${target ? `<p class="week-target">${icon('target')}<span>${target.late
            ? `${tr(`Tu meta para «${esc(target.title)}» era el ${longDay(target.date)}.`, `Your goal for “${esc(target.title)}” was ${longDay(target.date)}.`)} <a href="#calendar">${tr('Poner otra fecha', 'Set another date')}</a>`
            : `<strong>${target.left === 1 ? tr('Falta 1 clase', '1 lesson left') : tr(`Faltan ${target.left} clases`, `${target.left} lessons left`)}</strong> ${tr(`para tu meta del ${longDay(target.date)}`, `before your ${longDay(target.date)} goal`)} · ${esc(target.title)} <a href="#calendar">${tr('Ver el plan', 'See the plan')}</a>`}</span></p>` : ''}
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

// «Lo nuevo», en Inicio: las últimas notificaciones de la bandeja y, con las mismas filas, lo que solo se puede calcular al
// abrir: cuánto falta para un curso reservado, los créditos de la semana y la bienvenida. Nada sale dos veces: lo que ya dice
// una notificación no se calcula. Sin novedades no se inventa nada.
function campusNews(items) {
    const recent = (value, days) => Date.now() - new Date(value).getTime() < days * 864e5;
    const row = (id, kind, title, body, link, meta = '') => ({ id, kind, computed: true, titleEs: title, titleEn: title, bodyEs: body, bodyEn: body, link, meta });
    const opening = items.flatMap(({ id, course, text }) => {
        const days = daysToLaunch(course);
        if (!days) return [];
        const date = launchText(course.launchDate, lang());
        return [row(`abre:${id}:${course.launchDate}`, 'opens', tr('Tu curso reservado', 'Your pre-ordered course'), tr(`${text.title} abre el ${date}.`, `${text.title} opens on ${date}.`), catalogHref(id), days === 1 ? tr('Falta 1 día', '1 day to go') : tr(`Faltan ${days} días`, `${days} days to go`))];
    });
    if (!inboxSettled()) return opening;
    const inbox = latestNotices(50);
    const latest = inbox.slice(0, 3);
    const calculated = [];
    // El resumen de la semana pasada sale el primer día que se entra en una semana nueva, y solo si hubo estudio.
    const past = lastWeek();
    if (past.active) {
        const seen = readPrefs().semana;
        if (seen?.week !== past.week) savePrefs({ semana: { week: past.week, day: dayKey() } });
        if (seen?.week !== past.week || seen.day === dayKey()) {
            const facts = [past.lessons > 0 && count(past.lessons, 'clase', 'clases', 'lesson', 'lessons'), past.seconds >= 30 && `${minutes(past.seconds)} ${tr('de video', 'of video')}`, count(past.active, 'día de estudio', 'días de estudio', 'study day', 'study days')].filter(Boolean).join(', ');
            opening.push(row(`semana:${past.week}`, 'week', tr('Tu semana pasada', 'Your last week'), `${facts}.${past.lessons >= readGoal() ? ` ${tr('Alcanza para tu meta semanal.', 'That is enough for your weekly goal.')}` : ''}`, '#progress'));
        }
    }
    for (const { id, item, cert } of backend ? certificateList(items) : []) {
        if (!cert || cert.revoked || !recent(cert.issuedAt, 14) || inbox.some((notice) => notice.kind === 'certificate' && notice.bodyEs.includes(cert.folio))) continue;
        calculated.push(row(`certificado:${cert.folio}`, 'certificate', tr('Certificado emitido', 'Certificate issued'), certificateTitle(id, item, cert), '#certificates'));
    }
    const history = creditState().history ?? [];
    const earned = history.filter((entry) => entry.amount > 0 && entry.reason !== 'return' && recent(entry.date, 7));
    if (earned.length && !latest.some((notice) => ['credits', 'referral'].includes(notice.kind))) {
        // El historial trae los últimos 30 movimientos: si todos son de esta semana, pudo haber más.
        const total = `${earned.length === history.length && history.length >= 30 ? tr('más de ', 'more than ') : ''}${creditsText(earned.reduce((sum, entry) => sum + entry.amount, 0))}`;
        calculated.push(row(`creditos:${earned[0].id ?? earned[0].date}`, 'credits', tr('Créditos ganados', 'Credits earned'), tr(`Ganaste ${total} en los últimos 7 días.`, `You earned ${total} in the last 7 days.`), '#credits'));
    }
    if (!inbox.some((notice) => notice.kind === 'welcome')) calculated.push(row('bienvenida', 'welcome', tr('Bienvenida al campus virtual', 'Welcome to the virtual campus'), tr('Tus cursos, tu progreso, tus pagos y tu certificado están en este mismo lugar.', 'Your courses, progress, payments and certificate are all in this one place.'), '#profile'));
    if (rules.enabled && rules.profile > 0 && !items.some((item) => item.completed) && !tasks().find((task) => task.id === 'profile').done) {
        calculated.push(row('perfil', 'profile', tr(`Completa tu perfil: +${creditsText(rules.profile)}`, `Complete your profile: +${creditsText(rules.profile)}`), tr('Cómo te describes, tu país, algo sobre ti y un interés.', 'How you describe yourself, your country, a few words about you and one interest.'), '#profile'));
    }
    return [...opening, ...latest, ...calculated];
}
// Lo que se ocultó en esta visita: los ids de las filas calculadas y «hasta:<fecha>» para las notificaciones. Si llega una
// nueva, sí se muestra; las ocultas siguen en la bandeja.
const hiddenNotices = () => { try { const list = JSON.parse(sessionStorage.getItem(noticesKey())); return Array.isArray(list) ? list : []; } catch { return []; } };
function newsSection(items) {
    const hidden = hiddenNotices();
    const until = hidden.filter((id) => id.startsWith('hasta:')).map((id) => id.slice(6)).sort().at(-1) ?? '';
    // Con tareas por hacer, que van justo antes, bastan dos: el resto está en la bandeja.
    const rows = campusNews(items).filter((notice) => (notice.computed ? !hidden.includes(notice.id) : notice.date > until)).slice(0, !isPhone() && todoSize() ? 2 : 4);
    const waiting = !inboxSettled() && !hidden.length;
    if (!rows.length && !waiting) return '';
    return `<section class="campus-notices" aria-labelledby="notices-title">
            <div class="campus-section-head"><h2 id="notices-title">${tr('Lo nuevo', 'What’s new')}</h2><button class="campus-icon-btn" type="button" id="notices-close" aria-label="${tr('Ocultar los avisos', 'Hide the notices')}" title="${tr('Ocultar por ahora', 'Hide for now')}">${icon('close')}</button></div>
            ${rows.length ? `<ol class="inbox-list">${rows.map((notice) => inboxRow(notice)).join('')}</ol>` : '<div class="inbox-wait" aria-hidden="true"><span class="inbox-wait-row"><span></span><span></span></span><span class="inbox-wait-row"><span></span><span></span></span></div>'}
            <a class="inbox-all" href="#notifications">${tr('Ver todas las notificaciones', 'View all notifications')} ${icon('arrow')}</a>
        </section>`;
}
// Vuelve a dibujar solo esta caja, y el foco sigue en la misma notificación.
let newsDrawn = '';
function paintNews(items = library()) {
    const box = $('campus-news');
    if (!box) return;
    const html = newsSection(items);
    if (newsDrawn === html) return;
    const focused = box.contains(document.activeElement) ? document.activeElement : null;
    const [name, value] = focused?.dataset.inboxRead ? ['data-inbox-read', focused.dataset.inboxRead] : focused?.dataset.inboxOpen ? ['data-inbox-open', focused.dataset.inboxOpen] : [];
    box.innerHTML = html;
    newsDrawn = html;
    if (focused) (box.querySelector(name ? `[${name}="${CSS.escape(value)}"]` : `#${focused.id || 'notices-close'}`) ?? $('view-title'))?.focus({ preventScroll: true });
}

// Cursos para sugerir: los del mismo tema que se está estudiando o, a quien todavía no tiene ninguno, los que ya se pueden
// comprar (si no hay, los que vienen).
function suggestions(items, limit, skip = []) {
    if (inTeam()) return []; // sus cursos los pone la organización
    if (items.length || unavailableCourses().length) return recommendations(items, limit, skip);
    const list = courses.filter((course) => !course.archived);
    const open = list.filter(isForSale);
    return (open.length ? open : list).slice(0, limit).map((course) => ({ course, because: null }));
}
// En el campus del equipo van aparte, al final de «Mis cursos»: cursos extra de Solara, que nadie tiene que llevar y que la organización no pagó.
function extraCourses(items) {
    const mine = new Set([...(space()?.courses ?? []), ...ownedEntries().map((entry) => entry.id)]);
    const picks = recommendations(items, 12).filter(({ course }) => !mine.has(course.id) && isForSale(course)).slice(0, 3);
    if (!picks.length) return '';
    const name = esc(space().name);
    return `<section class="team-extras" aria-labelledby="extras-title">
            <div class="campus-section-head"><h2 id="extras-title">${tr('¿Quieres aprender más?', 'Want to learn more?')}</h2><a class="campus-more" href="#catalog">${tr('Ver todos los cursos extra', 'See all extra courses')} ${icon('arrow')}</a></div>
            <p class="muted">${tr(`Cursos extra de Solara, por si deseas ampliar tu aprendizaje. <strong>Son opcionales</strong>: no son parte de tu formación en ${name} ni están incluidos en lo que pagó tu organización.`, `Extra Solara courses, in case you’d like to keep learning. <strong>They’re optional</strong>: they aren’t part of your training at ${name} or included in what your organization paid for.`)}</p>
            <div class="reco-grid">${picks.map((pick) => recoCard({ ...pick, because: null, path: null, extra: true })).join('')}</div>
        </section>`;
}
const suggestionsTitle = (picks) => (picks[0].because ? tr('Para ti', 'For you') : isForSale(picks[0].course) ? tr('Cursos con matrícula abierta', 'Courses open for enrollment') : tr('Cursos que vienen', 'Upcoming courses'));

const picksBox = (picks) => (picks.length ? `<div class="campus-section-head"><h2>${suggestionsTitle(picks)}</h2><a class="campus-more" href="#catalog">${tr('Explorar el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>
        <div class="reco-grid">${picks.map(recoCard).join('')}</div>` : '');
// Sin ningún curso, estas secciones eran un recuadro y media pantalla vacía: debajo van los cursos para empezar.
const NEEDS_COURSE = ['tareas', 'historial', 'notas', 'favoritos'];
// Con cursos pero todavía sin tareas, esa página sigue con los que faltan por terminar o, si ya no queda ninguno, con otros para elegir.
function studyNext() {
    const items = library();
    const open = [...items].sort(byStudy).filter((item) => item.status !== 'done' && item.total && !opensText(item.course));
    return open.length ? `<div class="campus-section-head"><h2>${tr('Mientras tanto, sigue con tus clases', 'Meanwhile, keep up with your lessons')}</h2><a class="campus-more" href="#courses">${tr('Mis cursos', 'My courses')} ${icon('arrow')}</a></div>
        <div class="campus-list">${open.slice(0, 2).map((item) => courseCard(item)).join('')}</div>` : picksBox(suggestions(items, 3));
}
const startHere = (items, route) => (NEEDS_COURSE.includes(route.view) && !items.length && !unavailableCourses().length ? picksBox(suggestions(items, 3)) : '');

// Una lista vacía dice qué va a haber ahí y qué se puede hacer.
// Con `art`, lleva una lámina grabada en vez del ícono: una por página, en la caja principal.
const emptyState = ({ icon: name, title, text, href = '', link = '', id = '', art = '' }) => (art ? plateState({ art, title, text, href, link, id }) : `<div class="campus-empty is-state"${id ? ` id="${id}"` : ''}><span class="empty-icon">${icon(name)}</span><div><strong>${title}</strong><p>${text}</p></div>${href ? `<a class="btn btn-outline btn-small" href="${href}">${link}</a>` : ''}</div>`);

// «Primeros pasos», para quien acaba de llegar: se marcan solos con lo que ya hizo y la caja se va al completar la primera clase.
function firstSteps(items) {
    if (items.some((item) => item.completed)) return '';
    const profile = readProfile();
    const first = items.find((item) => item.total && !opensText(item.course));
    const steps = [
        [items.length > 0, tr('Elige tu primer curso', 'Choose your first course'), tr('Mira el temario antes de decidir.', 'Look at the syllabus before you decide.'), '#catalog'],
        [Boolean(profile.role || profile.bio || profile.photo), tr('Completa tu perfil', 'Complete your profile'), tr('Tu foto, a qué te dedicas y qué quieres aprender.', 'Your photo, what you do and what you want to learn.'), '#profile'],
        [Object.entries(readPrefs()).some(([key, plan]) => key.startsWith('plan:') && plan?.days?.length), tr('Elige tus días de estudio', 'Pick your study days'), tr('El calendario te muestra los días que elegiste para estudiar.', 'The calendar shows the days you chose to study.'), '#calendar'],
        [false, tr('Completa tu primera clase', 'Complete your first lesson'), first ? tr('Al terminar el video se marca sola.', 'It is marked on its own when the video ends.') : items.length ? tr('Podrás hacerlo cuando abra tu curso.', 'You can do it once your course opens.') : tr('Está en «Mis cursos» apenas tengas uno.', 'You will find it in “My courses” as soon as you have one.'), first ? playerHref(first.id, first.next) : '#courses']
    ];
    const done = steps.filter(([ready]) => ready).length;
    return `<section class="campus-box home-steps" aria-labelledby="steps-title">
            <div class="campus-section-head is-tight"><h2 id="steps-title">${tr('Primeros pasos', 'First steps')}</h2></div>
            <p class="steps-done">${tr(`${done} de ${steps.length} tareas completadas`, `${done} of ${steps.length} tasks completed`)}</p>
            <span class="steps-meter" aria-hidden="true">${steps.map(([ready]) => `<i data-done="${ready}"></i>`).join('')}</span>
            <ol>${steps.map(([ready, title, text, href], index) => `<li data-done="${ready}"><span class="check-mark" aria-hidden="true">${ready ? icon('check') : index + 1}</span><div><a href="${href}">${title}</a>${ready ? `<p class="steps-ready">${tr('Completada', 'Completed')}</p>` : `<p class="muted">${text}</p>`}</div></li>`).join('')}</ol>
        </section>`;
}

// ── Vistas ────────────────────────────────────────────────────────────────────────────────

// Primero lo que se está estudiando; después lo que todavía no abre y, al final, lo terminado.
const studyOrder = { active: 0, new: 1, done: 2 };
const byStudy = (a, b) => studyOrder[a.status] - studyOrder[b.status] || Boolean(opensText(a.course)) - Boolean(opensText(b.course)) || b.recent - a.recent;

// Fecha en que se terminó un curso: la del certificado o, en la demostración, la de su última clase.
function finishedOn(id, write = shortDay) {
    const at = issued?.get(id)?.issuedAt ?? readLog().find((event) => event.type === 'lesson' && event.course === id)?.at;
    return at ? write(new Date(at)) : '';
}
// Todo terminado: el último curso que se completó, con su certificado si ya se emitió y no está anulado.
function finishView(items) {
    const waits = ({ item, cert }) => !cert && examsLeft(item.id).length > 0;
    // Primero el que todavía espera algo de la persona: un examen por aprobar.
    const done = certificateList(items).filter(({ item }) => item?.status === 'done').sort((a, b) => waits(b) - waits(a) || Boolean(a.cert?.revoked) - Boolean(b.cert?.revoked) || b.item.recent - a.item.recent);
    const [{ item, cert }] = done;
    const [exam] = waits(done[0]) ? examsLeft(item.id) : [];
    if (exam) {
        return finishCard({ item, paper: false, date: finishedOn(item.id, day), exam: { href: `#assignments/${encodeURIComponent(exam.id)}` }, next: nextOnPaths(items)[0],
            text: `${tr('Terminaste las clases. Para tu certificado falta aprobar:', 'You finished the lessons. To get your certificate, you still need to pass:')} <strong>${esc(titleOf(exam))}</strong>` }, { icon, courseHref: catalogHref });
    }
    const wait = !cert && ['loading', 'slow'].includes(certStatus) ? ` ${tr('Estamos preparando tu certificado: aparecerá aquí.', 'We are preparing your certificate: it will show up here.')}` : '';
    return finishCard({ item, paper: !cert?.revoked, date: finishedOn(item.id, day), text: `${homeDoneText(items)}${wait}`, next: nextOnPaths(items)[0] }, { icon, courseHref: catalogHref });
}

function homeView(items) {
    const lessons = items.reduce((sum, item) => sum + item.total, 0);
    const done = items.reduce((sum, item) => sum + item.completed, 0);
    const percent = lessons ? Math.round((done / lessons) * 100) : 0;
    const resume = resumeTarget(items);
    const badgeState = badges(items).list;
    const resting = unavailableCourses();
    // Sin clase para seguir pero con cursos por terminar: todavía no abren. Se muestra el que abre primero.
    const [waiting] = resume ? [] : items.filter((item) => item.status !== 'done').sort((a, b) => (a.course.launchDate ?? '9').localeCompare(b.course.launchDate ?? '9'));
    const finished = items.length > 0 && !resume && !waiting;
    // El curso que sigue no se repite: si ya está en la tarjeta de lo terminado, no sale también en «Para ti».
    const picks = suggestions(items, 3, finished ? nextOnPaths(items).slice(0, 1).map(({ course }) => course.id) : []);
    const sorted = [...items].sort(byStudy);
    const steps = firstSteps(items);
    const trail = trailSection(items, { icon, opensText, doneOn: finishedOn, links: { course: catalogHref, lesson: (item) => playerHref(item.id, item.next) } });
    const place = arrange({ courses: items.length, steps: Boolean(steps), trail: Boolean(trail), events: activityEvents() });
    const fresh = !items.length && !resting.length;

    const stats = `<dl class="campus-stats">
            ${statCard(tr('Clases completadas', 'Lessons completed'), `${done}<small>/${lessons}</small>`, 'check')}
            ${statCard(tr('Cursos en marcha', 'Courses in progress'), `${items.filter((item) => item.status === 'active').length}<small>/${items.length}</small>`, 'book')}
            ${statCard(tr('Video de clases completadas', 'Video of completed lessons'), '—', 'play', 'stat-watched')}
            ${statCard(tr('Certificados', 'Certificates'), certificateStat(items), 'award', 'stat-certificates')}
        </dl>`;
    const mine = `<section class="campus-box home-courses" aria-labelledby="your-courses-title">
            <div class="campus-section-head is-tight"><h2 id="your-courses-title">${tr('Tus cursos', 'Your courses')}</h2><a class="campus-more" href="#courses">${tr('Ver todos', 'View all')} ${icon('arrow')}</a></div>
            ${items.length ? `<div class="campus-list">${sorted.slice(0, isPhone() ? 3 : undefined).map((item) => courseCard(item)).join('')}</div>` : emptyState({ icon: 'book', title: resting.length ? tr('Tus cursos están en pausa', 'Your courses are on hold') : tr('Aquí van tus cursos', 'Your courses go here'), text: resting.length ? tr('Cuando vuelvan a estar disponibles, aparecerán aquí.', 'They will show up here once they are available again.') : tr('Cuando te matricules en un curso, aparecerá aquí.', 'Once you enroll in a course, it will show up here.') })}
        </section>`;
    const feed = `<section class="campus-box home-feed" aria-labelledby="feed-title"><div class="campus-section-head is-tight"><h2 id="feed-title">${tr('Actividad reciente', 'Recent activity')}</h2><a class="campus-more" href="#progress">${tr('Mi progreso', 'My progress')} ${icon('arrow')}</a></div>${activityList(5)}</section>`;
    const forYou = picks.length ? `<section class="campus-box" aria-labelledby="for-you-title">
            <div class="campus-section-head is-tight"><div><h2 id="for-you-title">${suggestionsTitle(picks)}</h2><p class="muted campus-sub">${picks[0].path ? tr('Lo que sigue en tu ruta y otros cursos de los mismos temas. Guárdalos para tenerlos a mano.', 'What comes next on your path, and other courses on the same topics. Save them to keep them close.') : picks[0].because ? tr('Cursos del catálogo con los mismos temas que estás estudiando. Guárdalos para tenerlos a mano.', 'Catalog courses on the topics you are studying. Save them to keep them close.') : tr('Mira el temario y guarda los que te interesen.', 'Look at the syllabus and save the ones you like.')}</p></div><a class="campus-more" href="#catalog">${tr('Explorar el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>
            <div class="reco-grid" data-count="${picks.length}">${picks.map(recoCard).join('')}</div>
        </section>` : '';
    const stamps = `<div class="home-stamps">
            <section class="campus-box" aria-labelledby="badges-title"><div class="campus-section-head is-tight"><h2 id="badges-title">${tr('Pasaporte de campo', 'Field passport')}</h2>${passportLink(badgeState)}</div>
                ${passportStrip(badgeState)}</section>
            </div>`;
    const rail = `<div class="home-rail">${weekCard(items)}
            ${stamps}${!fresh && place.feed === 'rail' ? feed : ''}</div>`;

    const top = `<section class="campus-box campus-hello">
            <div class="campus-hello-row">
                <div><p class="campus-eyebrow">${day(new Date())}</p>
                    <h1 id="view-title">${greeting()}, ${esc(isPhone() ? userName().split(' ')[0] : userName())}</h1>
                    <p class="muted">${done ? `${tr('Llevas', 'You have done')} ${doneOf({ completed: done, total: lessons })}. ${tr('Sigue a tu ritmo.', 'Keep your own pace.')}` : `${tr('Todavía no empiezas ninguna clase.', 'You have not started any lesson yet.')}${resume ? ` ${tr('Te dejamos la primera lista.', 'The first one is ready for you.')}` : ''}`}</p></div>
                ${ring(percent, 84)}
            </div>
            ${isPhone() ? `<div class="campus-chips-row">${streakChip()}${creditsChip()}</div>` : ''}
            ${resume ? `<article class="campus-resume">
                <img ${photoAttrs(resume.item.course.image, '(max-width: 700px) 80vw, 360px')} alt="" width="520" height="300">
                <div class="campus-resume-body">
                    <p class="campus-eyebrow">${resume.item.status === 'new' ? tr('Empieza aquí', 'Start here') : tr('Continúa donde lo dejaste', 'Pick up where you left off')}</p>
                    <h2>${esc(resume.item.text.title)}</h2>
                    <p class="campus-resume-lesson"><span class="check-mark" aria-hidden="true">${resume.lesson + 1}</span>${tr('Clase', 'Lesson')} ${resume.lesson + 1}: ${esc(resume.item.text.lessons[resume.lesson][0])}</p>
                    ${readPosition(resume.item.id, resume.lesson) > 3 ? `<p class="muted campus-resume-at">${tr('Quedaste en el minuto', 'You stopped at')} ${clock(readPosition(resume.item.id, resume.lesson))}</p>` : ''}
                    <div class="campus-card-progress"><span>${resume.item.completed}/${resume.item.total} ${tr('clases', 'lessons')}</span><strong>${resume.item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${resume.item.percent}%"></span></span></div>
                    <a class="btn btn-primary" href="${playerHref(resume.item.id, resume.lesson)}">${resume.item.status === 'new' ? tr('Empezar la clase', 'Start the lesson') : tr('Continuar la clase', 'Continue the lesson')} ${icon('chevronRight')}</a>
                </div>
            </article>` : waiting ? waitingCard({ item: waiting, opens: opensText(waiting.course), days: opensText(waiting.course) ? daysToLaunch(waiting.course) : 0 }, { icon, courseHref: catalogHref })
                : finished ? finishView(items)
                : resting.length ? plateState({ art: 'monteverde', title: tr('Tus cursos están en pausa', 'Your courses are on hold'), heading: 'h2', text: tr('Tus cursos no están disponibles por ahora, pero siguen en tu cuenta.', 'Your courses are not available right now, but they are still in your account.'), href: '#courses', link: tr('Ver mis cursos', 'View my courses') })
                : plateState({ art: 'arenal', title: tr('Elige tu primer curso', 'Choose your first course'), heading: 'h2', text: tr('Todavía no tienes cursos. Mira el temario y elige uno para empezar.', 'You don’t have any courses yet. Look at the syllabus and pick one to get started.'), href: '#catalog', link: tr('Ver el catálogo', 'Browse the catalog') })}
        </section>`;
    const news = `<div class="campus-news" id="campus-news">${newsDrawn = newsSection(items)}</div>`;
    // En el celular va todo en una columna: primero seguir la clase y lo que hay que hacer; después la semana, las novedades y el
    // resto. El orden de la página es el mismo que se ve, también para el teclado y el lector de pantalla. La actividad reciente
    // no se repite aquí: está completa en «Mi progreso».
    if (isPhone()) {
        const order = fresh ? [top, forYou, steps, todoBox(), weekCard(items), news, stamps, stats] : [top, todoBox(), steps, weekCard(items), news, mine, trail, stamps, stats, forYou];
        return `<div class="campus-home is-phone" data-state="${fresh ? 'new' : finished ? 'done' : 'studying'}">${order.join('')}</div>`;
    }
    // Al lado de la clase para seguir (o debajo): primero lo que hay que hacer y después lo nuevo.
    const hello = `<div class="home-top">${top}
        <div class="home-side">${todoBox()}${news}</div></div>`;
    // Quien acaba de llegar ve primero qué puede estudiar; las cifras en cero y las listas vacías van al final.
    if (fresh) {
        return `<div class="campus-home" data-state="new">${hello}
        <div class="home-mid"><div class="home-main">${forYou}${steps}</div>${rail}</div>
        ${stats}
        <div class="campus-two">${mine}${feed}</div></div>`;
    }
    return `<div class="campus-home" data-state="${finished ? 'done' : 'studying'}">${hello}
        <div class="home-mid"><div class="home-main">${stats}${steps}${mine}${place.trail === 'main' ? trail : ''}</div>${rail}</div>
        ${place.trail === 'wide' ? trail : ''}
        ${forYou}
        ${place.feed === 'wide' ? feed : ''}</div>`;
}

function coursesView(items) {
    const filters = [['all', tr('Todos', 'All'), items.length], ...['active', 'new', 'done'].map((status) => [status, statusLabel(status), items.filter((item) => item.status === status).length])];
    const saved = readSaved().map(findCourse).filter(Boolean);
    const resting = unavailableCourses();
    const picks = suggestions(items, 6);
    return `<div class="campus-page-head is-row">
            <h1 id="view-title">${tr('Mis cursos', 'My courses')}</h1>
            <div class="campus-toolbar">
                <div class="filter-chips campus-chips" id="course-filters" role="group" aria-label="${tr('Filtrar por estado', 'Filter by status')}">${filters.map(([id, label, total], index) =>
                    `<button type="button" data-filter="${id}" aria-pressed="${index === 0}">${label} <span>${total}</span></button>`).join('')}</div>
                <label class="campus-select"><span>${tr('Ordenar', 'Sort')}</span>
                    <select id="course-sort"><option value="study">${tr('En curso primero', 'In progress first')}</option><option value="recent">${tr('Actividad reciente', 'Recent activity')}</option><option value="progress">${tr('Más avance', 'Most progress')}</option><option value="title">${tr('Nombre', 'Name')}</option></select></label>
            </div>
        </div>
        <h2 class="sr-only">${tr('Lista de cursos', 'Course list')}</h2>
        <div class="campus-list" id="campus-course-grid">${[...items].sort(byStudy).map((item, index) => courseCard(item, { strip: true }).replace('data-status', `data-order="${-index}" data-status`)).join('')}</div>
        ${endedAccess()}
        ${resting.length ? `<section class="campus-box" id="courses-resting" aria-labelledby="resting-title">
            <h2 id="resting-title">${tr('No disponibles por ahora', 'Not available right now')}</h2>
            <p class="campus-sub">${tr('Siguen en tu cuenta, pero ahora no se pueden abrir. Tu avance y tus notas se conservan. Si tienes dudas, escribe a', 'They are still in your account, but they can’t be opened right now. Your progress and notes are kept. If you have questions, email')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a>.</p>
            <ul class="campus-resting">${resting.map((id) => `<li>${icon('lock')} <span>${esc(courseName(id))}</span></li>`).join('')}</ul>
        </section>` : ''}
        ${items.length || resting.length ? `<p class="campus-empty" id="courses-empty" hidden>${tr('No tienes cursos con este estado.', 'You have no courses with this status.')}</p>`
            : plateState({ id: 'courses-empty', art: 'arenal', title: tr('Aquí van tus cursos', 'Your courses go here'), text: tr('Todavía no tienes cursos. Elige uno en el catálogo para empezar.', 'You don’t have any courses yet. Pick one in the catalog to get started.'), href: '#catalog', link: tr('Ver el catálogo', 'Browse the catalog') })}
        <div class="campus-section-head"><h2>${tr('Guardados para más adelante', 'Saved for later')}</h2><span class="campus-count">${saved.length}</span></div>
        ${saved.length ? `<ul class="campus-next" id="saved-list">${saved.map((course) => `<li><div class="campus-next-row">
            <a href="${catalogHref(course.id)}"><img ${photoAttrs(course.image, '72px')} alt="" width="72" height="48"><span><strong>${esc(courseText(course).title)}</strong><small>${course.level ? levelText(course.level) : tr('En preparación', 'In preparation')} · ${!isForSale(course) ? tr('Próximamente', 'Coming soon') : tr('Disponible', 'Available')}</small></span></a>
            <button class="btn btn-outline btn-small" type="button" data-save="${course.id}" aria-pressed="true" aria-label="${tr('Quitar de guardados:', 'Remove from saved:')} ${esc(courseText(course).title)}">${tr('Quitar', 'Remove')}</button></div></li>`).join('')}</ul>`
            : emptyState({ icon: 'bookmark', art: items.length || resting.length ? 'playa-el-jobo' : '', title: tr('Nada guardado todavía', 'Nothing saved yet'), text: tr('No tienes cursos guardados. Usa el ícono de marcador en cualquier curso para guardarlo aquí.', 'You have no saved courses. Use the bookmark icon on any course to save it here.'), href: '#catalog', link: tr('Explorar el catálogo', 'Browse the catalog') })}
        ${picksBox(picks)}`;
}

function progressView(items) {
    const streak = streaks();
    const current = week();
    const goal = readGoal();
    const activity = readActivity();
    const totalSeconds = Object.values(activity).reduce((sum, entry) => sum + (entry.seconds ?? 0), 0);
    const marks = readMarks();
    const notes = readNotes();
    const badgeState = hasPassport() ? badges(items).list : [];
    const events = readLog().filter((event) => logText(event)).length;
    const days = (n) => (n === 1 ? tr('día', 'day') : tr('días', 'days'));
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Mi progreso', 'My progress')}</h1>
            <p class="campus-sub">${!hasPassport() ? tr('Tu actividad de estudio: días con clases, tiempo de video y metas.', 'Your study activity: days with lessons, video time and goals.') : backend ? tr('Tu actividad de estudio: días con clases, tiempo de video, metas y logros. Se guarda en tu cuenta.', 'Your study activity: days with lessons, video time, goals and achievements. It is saved to your account.')
                : tr('Tu actividad de estudio en este navegador: días con clases, tiempo de video, metas y logros.', 'Your study activity in this browser: days with lessons, video time, goals and achievements.')}</p>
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
            ${daysBox(items)}
        </section>
        <section class="campus-box" aria-labelledby="courses-progress-title">
            <div class="campus-section-head is-tight"><h2 id="courses-progress-title">${tr('Avance por curso', 'Progress by course')}</h2><a class="campus-more" href="#courses">${tr('Ir a mis cursos', 'Go to my courses')} ${icon('arrow')}</a></div>
            ${items.length ? `<ul class="campus-course-bars">${[...items].sort(byStudy).map((item) => `<li class="campus-sub-box">
                <div><p class="campus-eyebrow">${statusLabel(item.status)} · ${esc(schoolName(item.course))}</p>
                    <a href="${lessonHref(item.id, Math.max(item.next, 0))}"><strong>${esc(item.text.title)}</strong></a>
                    <small>${doneOf(item)} ${item.total === 1 ? tr('completada', 'completed') : tr('completadas', 'completed')} · ${count(marks.filter((mark) => mark.course === item.id).length, 'marca', 'marcas', 'mark', 'marks')} · ${hasNotes(notes, item.id) ? tr('con notas', 'with notes') : tr('sin notas', 'no notes')}</small></div>
                <div class="campus-course-total"><span>${tr('Avance total', 'Total progress')}</span><strong>${item.percent}%</strong><span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
            </li>`).join('')}</ul>` : emptyState({ icon: 'book', title: tr('Sin cursos por ahora', 'No courses for now'), text: tr('Cuando te matricules en un curso, verás aquí tu avance.', 'Once you enroll in a course, your progress shows up here.'), href: '#catalog', link: tr('Ver el catálogo', 'Browse the catalog') })}
        </section>
        ${!hasPassport() ? '' : `<section class="campus-box" aria-labelledby="all-badges-title">
            <div class="campus-section-head is-tight"><div><h2 id="all-badges-title">${tr('Pasaporte de campo', 'Field passport')}</h2><p class="muted campus-sub">${tr('Tus logros, en sellos: los últimos que ganaste y el que sigue.', 'Your achievements as stamps: the latest ones you earned and the next one.')}</p></div>${passportLink(badgeState)}</div>
            ${passportStrip(badgeState, { limit: 6 })}
        </section>`}
        <section class="campus-box" aria-labelledby="log-title">
            <div class="campus-section-head is-tight"><h2 id="log-title">${tr('Historial', 'History')}</h2><span class="campus-count">${count(events, 'evento reciente', 'eventos recientes', 'recent event', 'recent events')}</span></div>
            ${activityList(20, 'irazu')}
            <div class="campus-reset"><small class="muted">${(!hasPassport() ? tr('Borra la racha, el historial y las posiciones de video. No toca tu progreso ni tus notas.', 'Clears the streak, history and video positions. Your progress and notes stay.') : tr('Borra la racha, el historial, las posiciones de video y los logros. No toca tu progreso ni tus notas.', 'Clears the streak, history, video positions and achievements. Your progress and notes stay.'))}</small>
                <button class="btn btn-outline btn-small" type="button" id="activity-reset">${icon('trash')} ${backend ? tr('Borrar mi actividad', 'Clear my activity') : tr('Borrar mi actividad de este navegador', 'Clear my activity in this browser')}</button></div>
        </section>`;
}

// Certificados emitidos por el servidor (curso → certificado). null hasta que se cargan. `certStatus` dice
// cómo va la consulta: 'loading', 'ready', 'failed' (no se pudo pedir) o 'slow' (falta alguno por emitir).
let issued = null;
let certStatus = 'loading';
let certRun = 0;

// Pide los certificados de la cuenta. El servidor los emite cuando recibe la última clase, así que primero se
// espera a que salga lo pendiente y, si todavía falta alguno, se vuelve a preguntar unas pocas veces. Otra
// consulta o salir de la sección (cambian `certRun`) detienen esta.
async function refreshCertificates({ tries = 5 } = {}) {
    if (!backend) return;
    const run = ++certRun;
    await Promise.resolve(server.flush?.()).catch(() => { /* sin conexión: lo dirá la consulta */ });
    for (let attempt = 1; run === certRun; attempt += 1) {
        const loaded = await loadCertificates();
        if (run !== certRun) return;
        const list = loaded ?? issued;
        const missing = library().some((item) => item.status === 'done' && !examsLeft(item.id).length && !list?.has(item.id));
        const last = attempt >= tries || (loaded && !missing);
        const status = !loaded ? 'failed' : !missing ? 'ready' : last ? 'slow' : 'loading';
        const changed = status !== certStatus || Boolean(list) !== Boolean(issued) || JSON.stringify([...(list ?? [])]) !== JSON.stringify([...(issued ?? [])]);
        issued = list;
        certStatus = status;
        if (changed) paintCertificates();
        if (last) return;
        await new Promise((resolve) => setTimeout(resolve, 2500));
    }
}

// Muestra lo que llegó. En Certificados se redibuja la vista (sin perder el folio que se esté escribiendo); en
// Inicio solo cambian el dato, el texto y los avisos.
function paintCertificates() {
    const { view } = readRoute();
    if (view === 'inicio' && $('stat-certificates')) {
        const items = library();
        $('stat-certificates').innerHTML = certificateStat(items);
        if ($('home-finish')) {
            const focused = $('home-finish').contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
            $('home-finish').outerHTML = finishView(items);
            if (focused) $('home-finish').querySelector(`a[href="${focused}"]`)?.focus({ preventScroll: true });
            paintDiplomas(diplomaData, $('home-finish'));
        }
        paintNews(items);
    }
    if (view !== 'certificados') return;
    const input = $('verify-code');
    const [typed, focused] = [input?.value, input && input === document.activeElement];
    render({ refresh: false });
    if (typed) $('verify-code').value = typed;
    if (focused) $('verify-code').focus();
}
document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-certs-retry]')) return;
    certStatus = 'loading';
    paintCertificates();
    refreshCertificates();
    $('view-title')?.focus({ preventScroll: true });
});

// Certificado de un curso terminado: el del servidor, o uno de ejemplo en la demostración.
function certificateOf(item) {
    if (!backend && examsLeft(item.id).length) return null;
    if (!backend) return { folio: demoFolio(item.id), name: userName(), issuedAt: new Date().toISOString(), demo: true, revoked: false };
    const row = issued?.get(item.id);
    return row ? { ...row, demo: false } : null;
}
// Lo que lleva impreso el diploma, en el idioma que se pida.
function diplomaData(id, language = lang()) {
    const entry = certificateList(library()).find((row) => row.id === id) ?? { id, item: null, cert: certificateOf({ id }) };
    const { item, cert } = entry;
    const course = item?.course ?? findCourse(id);
    const [es, en] = cert && !cert.demo ? [cert.titleEs, cert.titleEn || cert.titleEs] : [course?.title ?? id, englishCourses[id]?.[0] ?? course?.title ?? id];
    return {
        language, name: cert?.name ?? account.user?.name ?? userName(), title: language === 'en' ? en : es, lessons: cert?.lessons ?? item?.total ?? course?.lessons.length ?? 0,
        issuedAt: cert?.issuedAt ?? '', folio: cert?.folio ?? '', verify: cert ? verifyUrl(cert.folio) : '', state: !cert ? 'pending' : cert.demo ? 'demo' : 'valid'
    };
}
const certificateTitle = (id, item, cert) => (cert && !cert.demo ? tr(cert.titleEs, cert.titleEn || cert.titleEs) : item?.text.title ?? courseName(id));

// Certificados de la cuenta. Con servidor manda lo que ya se emitió, aunque después el curso cambie, tenga clases
// nuevas o salga del catálogo; antes van los cursos terminados que todavía esperan el suyo.
function certificateList(items) {
    const finished = items.filter((item) => item.status === 'done');
    if (!backend) return finished.map((item) => ({ id: item.id, item, cert: certificateOf(item) }));
    const own = [...(issued?.values() ?? [])].sort((a, b) => String(b.issuedAt).localeCompare(String(a.issuedAt)));
    return [
        ...finished.filter((item) => !issued?.has(item.id)).map((item) => ({ id: item.id, item, cert: null })),
        ...own.map((cert) => ({ id: cert.course, item: items.find((item) => item.id === cert.course) ?? null, cert: { ...cert, demo: false } }))
    ];
}
// Los que valen hoy (emitidos y sin anular). null mientras no se sabe: «—» en vez de un cero que no es cierto.
const validCertificates = (items) => (backend && !issued ? null : certificateList(items).filter(({ cert }) => cert && !cert.revoked).length);
const certificateStat = (items) => `${validCertificates(items) ?? '—'}<small>/${Math.max(items.length, certificateList(items).length)}</small>`;
const homeDoneText = (items) => (!validCertificates(items) // sin saber cuántos hay, tampoco se ofrecen
    ? tr('Completaste todas tus clases.', 'You completed every lesson.')
    : tr('Completaste todas tus clases. Puedes descargar tus certificados.', 'You completed every lesson. You can get your certificates.'));

const certsRetry = () => `<button class="btn btn-outline btn-small" type="button" data-certs-retry>${tr('Volver a intentarlo', 'Try again')}</button>`;
function certificateActions(item, cert) {
    const exams = !cert && item ? examsLeft(item.id) : [];
    if (exams.length) return `<p class="cert-wait">${tr('Ya completaste las clases. Para recibir el certificado, aprueba:', 'You completed the lessons. To get the certificate, pass:')} ${exams.map((exam) => `<a href="#assignments/${encodeURIComponent(exam.id)}">${esc(titleOf(exam))}</a>`).join(', ')}</p>`;
    if (!cert && certStatus === 'failed' && server.isExpired()) return `<p class="cert-wait" role="status">${tr('Tu sesión venció. Entra de nuevo para ver tu certificado.', 'Your session expired. Sign in again to see your certificate.')} ${signInLink()}</p>`;
    if (!cert && certStatus === 'failed') return `<p class="cert-wait" role="status">${tr('No pudimos consultar tu certificado. Revisa tu conexión.', 'We couldn’t check your certificate. Check your connection.')}</p>${certsRetry()}`;
    if (!cert && certStatus === 'slow') return `<p class="cert-wait" role="status">${tr('Tu certificado está tardando más de lo normal. Tus clases ya están guardadas: vuelve a intentarlo en unos minutos.', 'Your certificate is taking longer than usual. Your lessons are saved: try again in a few minutes.')}</p>${certsRetry()}`;
    if (!cert) return `<p class="cert-wait" role="status">${tr('Estamos emitiendo tu certificado con su folio. Aparecerá aquí en unos segundos.', 'We are issuing your certificate with its number. It will appear here in a few seconds.')}</p>`;
    if (cert.revoked) return `<p class="cert-revoked" role="status">${icon('close')} <span>${tr('Este certificado fue anulado y ya no es válido. Si crees que es un error, escribe a', 'This certificate was revoked and is no longer valid. If you think this is a mistake, email')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a>.</span></p>`;
    const title = certificateTitle(item?.id, item, cert);
    const share = cert.demo
        ? `<button class="btn btn-linkedin d-soon" type="button" aria-disabled="true" data-linkedin-demo>${icon('linkedin')} ${tr('Agregar a LinkedIn', 'Add to LinkedIn')}</button>
           <p class="d-soon-note">${tr('En la demostración el certificado no es real, así que no se puede agregar a LinkedIn.', 'In the demo the certificate is not real, so it cannot be added to LinkedIn.')}</p>`
        : `<a class="btn btn-linkedin" href="${esc(linkedinUrl({ title, folio: cert.folio, issuedAt: cert.issuedAt }))}" target="_blank" rel="noopener">${icon('linkedin')} ${tr('Agregar a LinkedIn', 'Add to LinkedIn')}<span class="sr-only"> (${tr('se abre en otra pestaña', 'opens in a new tab')})</span></a>`;
    const id = esc(cert.course ?? item.id);
    return `<button class="btn btn-primary" type="button" data-certificate-pdf="${id}">${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button>
        <button class="btn btn-outline" type="button" data-certificate="${id}">${icon('eye')} ${tr('Ver en grande', 'View full size')}</button>
        <button class="btn btn-outline" type="button" data-certificate-share="${id}">${icon('upload')} ${tr('Compartir', 'Share')}</button>
        ${share}
        <button class="btn btn-outline" type="button" data-copy-verify="${esc(verifyUrl(cert.folio))}">${icon('copy')} <span data-label>${tr('Copiar enlace de verificación', 'Copy verification link')}</span></button>`;
}

// Un certificado: el diploma en pequeño y, al lado, su estado, sus datos y qué hacer con él.
function certificateCard({ id, item, cert }) {
    const course = item?.course ?? findCourse(id);
    const title = certificateTitle(id, item, cert);
    const lessons = cert?.lessons ?? item?.total ?? 0;
    const revoked = Boolean(cert?.revoked);
    const exams = !cert && item ? examsLeft(item.id).length : 0;
    return `<li class="campus-cert" data-ready="${Boolean(cert) && !revoked}" data-revoked="${revoked}">
                <div class="cert-paper">
                    ${diplomaPreview(id, title)}
                    ${revoked ? `<span class="cert-paper-void">${tr('Anulado', 'Revoked')}</span>` : ''}
                </div>
                <div class="cert-side">
                    <p class="cert-state" data-state="${revoked ? 'revoked' : cert ? 'valid' : 'waiting'}">${icon(revoked ? 'close' : cert ? 'shield' : 'clock')} ${revoked ? tr('Anulado', 'Revoked') : exams ? (exams === 1 ? tr('Falta un examen', 'One exam to go') : tr(`Faltan ${exams} exámenes`, `${exams} exams to go`)) : !cert ? tr('En emisión', 'Being issued') : cert.demo ? tr('De demostración', 'Demo') : tr('Emitido y verificable', 'Issued and verifiable')}</p>
                    <h3>${esc(title)}</h3>
                    <dl class="cert-facts">
                        <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${cert && !cert.demo ? lessons : `${item.completed}/${item.total}`}</dd></div>
                        ${course ? `<div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(id))}</dd></div>` : ''}
                        ${cert ? `<div><dt>${tr('Folio', 'Number')}</dt><dd class="cert-folio">${esc(cert.folio)}</dd></div>
                        <div><dt>${tr('Emitido', 'Issued')}</dt><dd>${day(new Date(cert.issuedAt))}</dd></div>` : ''}
                        ${revoked && cert.revokedAt ? `<div><dt>${tr('Anulado', 'Revoked')}</dt><dd>${day(new Date(cert.revokedAt))}</dd></div>` : ''}
                    </dl>
                    <div class="cert-actions">${certificateActions(item, cert)}</div>
                    ${item?.status === 'done' ? reviewBlock(item) : ''}
                </div>
            </li>`;
}

function certificatesView(items) {
    const list = certificateList(items);
    const valid = validCertificates(items);
    const pending = items.filter((item) => item.total && item.status !== 'done' && !(backend && issued?.has(item.id))).sort(byStudy);
    const lessonsDone = items.reduce((sum, item) => sum + item.completed, 0);
    const lessonsTotal = items.reduce((sum, item) => sum + item.total, 0);
    const overall = Math.round((pending.reduce((sum, item) => sum + item.completed, 0) / (pending.reduce((sum, item) => sum + item.total, 0) || 1)) * 100); // solo de los cursos que faltan
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Certificados', 'Certificates')}</h1>
            <p class="campus-sub">${tr('Al completar todas las clases de un curso y aprobar sus exámenes se desbloquea su certificado de finalización. No es una acreditación profesional oficial.', 'Completing every lesson of a course and passing its exams unlocks its certificate of completion. It is not an official professional accreditation.')}</p>
            <p class="campus-page-links"><a class="campus-more" href="#record">${tr('Ver mi historial académico y mi constancia', 'See my academic record and letter')} ${icon('arrow')}</a></p></div>
        <dl class="campus-stats is-three">
            ${statCard(tr('Certificados disponibles', 'Certificates available'), valid ?? '—', 'award')}
            ${statCard(tr('Clases completadas', 'Lessons completed'), `${lessonsDone}<small>/${lessonsTotal}</small>`, 'check')}
            ${statCard(tr('En progreso', 'In progress'), pending.length, 'clock')}
        </dl>
        <section class="campus-box" aria-labelledby="certs-ready-title">
            <div class="campus-section-head is-tight"><h2 id="certs-ready-title">${list.some(({ cert }) => !cert || cert.revoked) ? tr('Tus certificados', 'Your certificates') : tr('Certificados disponibles', 'Certificates available')}</h2>${valid > 1 ? `<button class="btn btn-outline btn-small" type="button" data-certificate-pdf="todos">${icon('download')} ${tr('Descargar todos en un PDF', 'Download all as one PDF')}</button>` : `<span class="campus-count">${valid ?? ''}</span>`}</div>
            ${list.length ? `<ul class="campus-certs" data-many="${list.length > 1}">${list.map(certificateCard).join('')}</ul>`
                : backend && !issued ? (certStatus === 'failed'
                    ? `<div class="campus-empty is-row" id="certs-problem"><p>${tr('No pudimos cargar tus certificados. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load your certificates. Check your connection and try again.')}</p>${certsRetry()}</div>`
                    : `<p class="campus-quiet" role="status">${tr('Cargando tus certificados…', 'Loading your certificates…')}</p>`)
                : emptyState({ icon: 'award', art: 'monteverde', title: tr('Tu primer certificado te espera', 'Your first certificate is waiting'), text: tr('Todavía no tienes certificados. Completa todas las clases de un curso y, si tiene examen, apruébalo para desbloquear su certificado de finalización.', 'You have no certificates yet. Complete every lesson of a course and, if it has an exam, pass it to unlock its certificate of completion.'), href: items.length ? '#courses' : '#catalog', link: items.length ? tr('Ir a mis cursos', 'Go to my courses') : tr('Ver el catálogo', 'Browse the catalog') })}
        </section>
        ${pending.length ? `<section class="campus-box" aria-labelledby="certs-next-title">
            <div class="campus-section-head is-tight"><h2 id="certs-next-title">${tr('En progreso hacia tu próximo certificado', 'On your way to your next certificate')}</h2><span class="campus-count">${overall}% ${tr('completado', 'complete')}</span></div>
            <ul class="campus-cert-next">${pending.map((item) => `<li class="campus-sub-box" data-ready="false">
                <div><p class="campus-eyebrow">${item.total - item.completed === 1 ? tr('Falta 1 clase', '1 lesson to go') : tr(`Faltan ${item.total - item.completed} clases`, `${item.total - item.completed} lessons to go`)}</p>
                    <strong>${esc(item.text.title)}</strong>
                    <small>${item.total === 1 ? tr('Completa la clase', 'Complete the lesson') : tr(`Completa las ${item.total} clases`, `Complete all ${item.total} lessons`)}${examToo(item, tr('aprueba', 'pass'))} ${tr('para desbloquear tu certificado de finalización.', 'to unlock your certificate of completion.')}</small>
                    <span class="cpl-bar" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
                ${opensText(item.course) ? opensNote(item.course) : `<a class="btn btn-primary btn-small" href="${lessonHref(item.id, item.next)}">${item.status === 'new' ? tr('Empezar curso', 'Start course') : tr('Continuar curso', 'Continue course')} ${icon('arrow')}</a>`}
            </li>`).join('')}</ul>
        </section>` : ''}
        ${completionBlock(items)}
        <section class="campus-box campus-verify" aria-labelledby="verify-title">
            <div><h2 id="verify-title">${tr('Verificador de folio', 'Certificate number checker')}</h2>
                <p class="muted">${tr('Revisa si un certificado de Solara es auténtico con el folio que aparece en él.', 'Check whether a Solara certificate is genuine using the number printed on it.')}</p></div>
            <form class="campus-verify-form" id="verify-form" novalidate><label class="sr-only" for="verify-code">${tr('Folio del certificado', 'Certificate number')}</label>
                <input id="verify-code" type="text" autocomplete="off" autocapitalize="characters" enterkeyhint="go" spellcheck="false" maxlength="20" placeholder="SFS-XXXX-XXXX" aria-describedby="verify-msg">
                <button class="btn btn-outline" type="submit">${icon('qr')} ${tr('Verificar folio', 'Check number')}</button>
                <p class="form-message" id="verify-msg" role="status" aria-live="polite"></p></form>
        </section>`;
}

function markItem(mark, item, { withLesson = false } = {}) {
    const lessonTitle = item.text.lessons[mark.lesson]?.[0] ?? '';
    return `<li class="mark-item" data-mark="${mark.id}">
        <a class="mark-time" href="${lessonHref(item.id, mark.lesson, mark.time)}" data-seek="${mark.time}" aria-label="${tr('Ir a', 'Go to')} ${clock(mark.time)}${withLesson ? ` · ${esc(lessonTitle)}` : ''}">${icon('play')}${clock(mark.time)}</a>
        <span class="mark-text">${withLesson ? `<small>${tr('Clase', 'Lesson')} ${mark.lesson + 1} · ${esc(lessonTitle)}</small>` : ''}${esc(mark.text)}</span>
        <span class="mark-tools">
            <button class="icon-btn" type="button" data-edit-mark="${mark.id}" aria-label="${tr('Corregir la nota de', 'Edit the note at')} ${clock(mark.time)}" title="${tr('Corregir', 'Edit')}">${icon('pencil')}</button>
            ${withLesson ? '' : `<a class="icon-btn" href="#chat/lesson/${encodeURIComponent(item.id)}/${mark.lesson + 1}" data-open-chat="lesson:${item.id}:${mark.lesson + 1}" data-chat-draft="${esc(tr(`Sobre mi nota en ${clock(mark.time)} («${mark.text}»): `, `About my note at ${clock(mark.time)} (“${mark.text}”): `))}" aria-label="${tr('Preguntar al equipo por la nota de', 'Ask the team about the note at')} ${clock(mark.time)}" title="${tr('Preguntar al equipo', 'Ask the team')}">${icon('chat')}</a>`}
            <button class="icon-btn" type="button" data-remove-mark="${mark.id}" aria-label="${tr('Borrar marca', 'Delete mark')} ${clock(mark.time)}" title="${tr('Borrar', 'Delete')}">${icon('trash')}</button></span>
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
    // La foto mide más cuando son una o dos tarjetas: van acostadas y llenan la fila (solara-campus.css).
    const card = ({ id, title, about, href, image, note, few }) => `<li class="fav-card">${favoriteButton(id, title, 'is-row')}
            <a href="${href}"><img ${photoAttrs(image, few ? '(max-width: 700px) 90vw, 430px' : '(max-width: 700px) 80vw, 320px')} alt="" width="320" height="200" loading="lazy">
            <span class="fav-card-body"><strong>${esc(title)}</strong>${about ? `<span class="fav-card-about">${esc(about)}</span>` : ''}<small>${note}</small></span></a></li>`;
    const courseCards = liked.map((course) => {
        const { title, description } = courseText(course);
        const mine = owned.has(course.id);
        return card({ id: course.id, title, about: description, image: course.image, few: liked.length < 3,
            href: mine ? `#course/${encodeURIComponent(course.id)}/1` : `./course.html?course=${encodeURIComponent(course.id)}`,
            note: mine ? tr('Ya es tuyo · Seguir', 'Already yours · Continue') : isForSale(course) ? salePrice(course) : tr('Próximamente', 'Coming soon') });
    }).join('');
    const postCards = posts.map((post) => card({ id: postKey(post.id), title: tr(post.es, post.en), about: tr(post.aboutEs, post.aboutEn), image: post.image, few: posts.length < 3,
        href: postLink(post.id), note: tr('Leer artículo', 'Read article') })).join('');
    const empty = (text, href, link, art) => (art ? plateState({ art, text, href, link }) : `<div class="campus-empty is-row"><p>${text}</p><a class="btn btn-outline btn-small" href="${href}">${link}</a></div>`);
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Mis favoritos', 'My favorites')}</h1>
            <p class="campus-sub">${backend ? tr('Los cursos y artículos que marcaste con el corazón. Se guardan en tu cuenta.', 'The courses and articles you marked with the heart. They are saved to your account.')
                : tr('Los cursos y artículos que marcaste con el corazón. Se guardan solo en este navegador.', 'The courses and articles you marked with the heart. They are saved only in this browser.')}</p></div>
        <section class="campus-box" aria-labelledby="fav-courses-title">
            <div class="campus-section-head is-tight"><h2 id="fav-courses-title">${tr('Cursos', 'Courses')}</h2><span class="campus-count">${liked.length}</span></div>
            ${liked.length ? `<ul class="fav-grid">${courseCards}</ul>` : empty(tr('Todavía no marcaste cursos. Toca el corazón de un curso en el catálogo.', 'You haven’t liked any courses yet. Tap the heart on a course in the catalog.'), '#catalog', tr('Ver el catálogo', 'See the catalog'), 'manuel-antonio')}
        </section>
        <section class="campus-box" aria-labelledby="fav-posts-title">
            <div class="campus-section-head is-tight"><h2 id="fav-posts-title">${tr('Artículos del blog', 'Blog articles')}</h2><span class="campus-count">${postTitles ? posts.length : ''}</span></div>
            ${!postTitles ? `<p class="campus-sub">${tr('Cargando…', 'Loading…')}</p>` : posts.length ? `<ul class="fav-grid">${postCards}</ul>` : empty(tr('Todavía no marcaste artículos. Toca el corazón de un artículo en el blog.', 'You haven’t liked any articles yet. Tap the heart on an article in the blog.'), './blog.html', tr('Ir al blog', 'Go to the blog'))}
        </section>`;
}

// Mi perfil: cómo aparece la persona en el campus. En la demostración se guarda solo en este navegador; con
// servidor, en la cuenta, y debajo van los datos de la cuenta y la contraseña (campus-account.js).
function profileView(items) {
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
    // Dónde queda la foto. En el celular no se ofrece arrastrarla al cuadro: con el dedo se elige con el botón.
    const cropped = backend ? tr('Se recorta en este navegador y se guarda en tu cuenta.', 'It is cropped in this browser and saved to your account.') : tr('Se recorta en este navegador y no se sube a ningún servidor.', 'It is cropped in this browser and not uploaded to any server.');
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mi perfil', 'My profile')}</h1>
            <p class="campus-sub">${backend ? tr('Cómo apareces en el campus, los datos de tu cuenta y tu contraseña.', 'How you appear in the campus, your account details and your password.') : tr('Cómo apareces en el campus y en tus certificados.', 'How you appear in the campus and on your certificates.')}</p></div>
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
                            <p class="profile-hint" id="profile-photo-hint"><span class="solo-amplio">${tr('JPG, PNG, WebP o GIF de hasta 8 MB. También puedes arrastrarla al cuadro.', 'JPG, PNG, WebP or GIF up to 8 MB. You can also drop it on the square.')} ${cropped}</span><span class="solo-celular">${tr('JPG, PNG, WebP o GIF de hasta 8 MB.', 'JPG, PNG, WebP or GIF up to 8 MB.')} ${cropped}</span></p>
                        </div>
                        <p class="profile-error" id="profile-photo-error" role="alert" hidden></p></div>
                </div>
                <h2 id="profile-id-title">${tr('Datos personales', 'Personal details')}</h2>
                ${field('profile-name', tr('Nombre completo', 'Full name'), `<input id="profile-name" name="name" type="text" maxlength="60" autocomplete="name" autocapitalize="words" value="${esc(profile.name || userName())}" placeholder="${tr('Tu nombre', 'Your name')}" aria-describedby="profile-name-hint">`, backend ? tr('Así aparece en tu saludo y en tus recibos. El nombre de tus certificados se cambia más abajo, en «Datos de la cuenta».', 'Shown in your greeting and on your receipts. The name on your certificates is changed below, in “Account details”.') : tr('Así aparece en tu saludo y en tus certificados.', 'Shown in your greeting and on your certificates.'))}
                ${field('profile-role', tr('Cómo te describes', 'How you describe yourself'), `<input id="profile-role" name="role" type="text" maxlength="60" value="${esc(profile.role)}" placeholder="${tr('Ej.: Docente de ciencias, guía de campamento', 'E.g. Science teacher, camp guide')}">`)}
                <div class="profile-row">
                    ${field('profile-email', tr('Correo electrónico', 'Email'), `<input id="profile-email" name="email" type="email" maxlength="120" autocomplete="email" value="${esc(profile.email)}" aria-describedby="profile-email-hint" required>`, `${tr('Aparece en tus recibos.', 'Shown on your receipts.')}${backend ? ` ${tr('No cambia el correo con el que entras.', 'It does not change the email you sign in with.')}` : ''}`)}
                    ${field('profile-country', tr('País', 'Country'), `<select id="profile-country" name="country">${countries.map(([code, es, en]) => `<option value="${code}" ${profile.country === code ? 'selected' : ''}>${tr(es, en)}</option>`).join('')}</select>`)}
                </div>
                ${field('profile-bio', tr('Sobre ti', 'About you'), `<textarea id="profile-bio" name="bio" rows="4" maxlength="280" aria-describedby="profile-bio-hint" placeholder="${tr('Dónde trabajas, con qué grupos, qué te gustaría lograr…', 'Where you work, with which groups, what you want to achieve…')}">${esc(profile.bio)}</textarea>`, `<span id="profile-bio-count">${profile.bio.length}</span>/280`)}
                <fieldset class="profile-colors"><legend>${tr('Color del avatar', 'Avatar color')} <span class="muted">· ${tr('se usa cuando no hay foto', 'used when there is no photo')}</span></legend>
                    ${avatarColors.map(([value, es, en]) => `<label class="color-swatch" data-color="${value}"><input type="radio" name="color" value="${value}" ${profile.color === value ? 'checked' : ''}><span aria-hidden="true">${esc(initials(userName()))}</span><span class="sr-only">${tr(es, en)}</span></label>`).join('')}
                </fieldset>
                <div class="profile-actions">
                    <button class="btn btn-primary" type="submit" id="profile-save">${tr('Guardar cambios', 'Save changes')}</button>
                    <button class="btn btn-outline" type="button" id="profile-discard" disabled>${tr('Descartar', 'Discard')}</button>
                    <p class="profile-status" id="profile-status" role="status" data-saved="${updated ? `${tr('Último cambio:', 'Last change:')} ${updated}` : ''}">${updated ? `${tr('Último cambio:', 'Last change:')} ${updated}` : ''}</p>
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
                        <div><dt>${tr('Cursos inscritos', 'Enrolled courses')}</dt><dd>${items.length + unavailableCourses().length}</dd></div>
                    </dl>
                    <p class="muted">${tr('Los pagos y recibos están en', 'Payments and receipts are in')} <a href="#billing">${tr('Pagos y facturación', 'Payments and billing')}</a>.</p>
                    <p class="muted profile-privacy">${tr('Para pedir una copia de tus datos o borrar tu cuenta, escribe a', 'To ask for a copy of your data or to delete your account, email')} <a href="mailto:${mailboxes.privacy}">${mailboxes.privacy}</a> ${tr('desde el correo de tu cuenta. Más detalles en la', 'from your account email. More details in the')} <a href="./privacy.html">${tr('política de privacidad', 'privacy policy')}</a>.</p>
                </section>
                <div class="profile-picture">${plate('irazu')}</div>
            </div>
        </form>
        ${accountSections()}${sessionsCard()}`;
}

// Pasos «Para practicar» de la clase: los que escribió el equipo en el panel (uno por línea) o,
// si no hay, los de siempre. En inglés, si falta la guía en inglés, se usa la de español.
const exerciseOf = (course, index) => lessonExercise((lang() === 'en' ? englishCourses[course.id]?.[2]?.[index]?.[3] : '') || course.lessons[index]?.[3], tr);
function lessonGuide(course, index) {
    const own = (lang() === 'en' ? englishCourses[course.id]?.[2]?.[index]?.[2] : '') || course.lessons[index]?.[2] || '';
    return lessonSteps(own, tr);
}

// «1 de 2 clases», «0 de 1 clase».
const doneOf = ({ completed, total }) => `${completed} ${tr('de', 'of')} ${count(total, 'clase', 'clases', 'lesson', 'lessons')}`;

// Ancho del reproductor del aula en esta ventana (px de CSS), para elegir la portada del video.
const stageWidth = () => (innerWidth <= 1000 ? innerWidth * 0.95 : Math.min(innerWidth * 0.63, 1214));

// En lugar del reproductor mientras las clases no abren: la foto del curso y la fecha.
const closedStage = (item) => `<section class="aula-player" id="aula-player" aria-label="${tr('Reproductor de clase', 'Lesson player')}">
                <div class="aula-closed">
                    <img ${photoAttrs(item.course.image, '(max-width: 1000px) 95vw, (max-width: 1536px) 63vw, 1214px')} alt="" width="1280" height="720">
                    <div class="aula-closed-box">${icon('clock')}<strong>${esc(openingText(item.course))}</strong><p>${esc(closedText(item.course))}</p></div>
                </div>
            </section>`;

// Estado del certificado al pie del temario. Con servidor manda lo que ya se emitió: puede estar anulado, y sigue
// valiendo si después se agregó una clase al curso.
// Lo que falta además de las clases, si el curso tiene exámenes sin aprobar.
const examToo = (item, pass) => ({ 0: '', 1: tr(` y ${pass} su examen`, ` and ${pass} its exam`) }[examsLeft(item.id).length] ?? tr(` y ${pass} sus exámenes`, ` and ${pass} its exams`));

// El examen que todavía falta para el certificado, con las clases ya completas. Si ya se emitió, no falta ninguno.
const examBefore = (item) => (item.status === 'done' && !certificateOf(item) ? examsLeft(item.id)[0] : undefined);

function certificateBox(item) {
    const cert = backend || item.status === 'done' ? certificateOf(item) : null;
    const station = icon('award', 'solo-celular'); // en el celular es la última estación del temario
    if (cert?.revoked) return `<div class="ws-cert is-revoked">${station}<strong>${tr('Certificado anulado', 'Certificate revoked')}</strong><span>${tr('Ya no es válido. Escríbenos si crees que es un error.', 'It is no longer valid. Write to us if you think this is a mistake.')}</span></div>`;
    const exam = examBefore(item);
    if (exam) return `<div class="ws-cert">${station}<strong>${tr('Certificado: falta un examen', 'Certificate: one exam to go')}</strong><a class="btn btn-primary btn-small" href="#assignments/${encodeURIComponent(exam.id)}">${tr('Ir al examen', 'Go to the exam')}</a></div>`;
    if (cert || item.status === 'done') return `<div class="ws-cert is-ready">${station}<strong>${tr('Certificado disponible', 'Certificate available')}</strong><button class="btn btn-primary btn-small" type="button" data-certificate="${item.id}">${tr('Ver certificado', 'View certificate')}</button></div>`;
    return `<div class="ws-cert">${station}<strong>${tr('Certificado', 'Certificate')}</strong><span>${tr('Se desbloquea al completar', 'Unlocks after')} ${count(item.total - item.completed, 'clase más', 'clases más', 'more lesson', 'more lessons')}${examToo(item, tr('aprobar', 'passing'))}</span></div>`;
}

// Espacio de clase: reproductor, acciones de la clase, pestañas de detalle y temario lateral.
function courseView(items, id, requested) {
    const item = items.find((entry) => entry.id === id);
    if (!item) {
        const course = findCourse(id);
        const dates = closedForTeam(id);
        if (dates) return `<div class="campus-empty is-block"><h1 id="view-title">${esc(courseName(id))}</h1>
            <p>${dates.state === 'soon' ? tr(`Tu equipo abre este curso el ${day(atNoon(dates.opensOn))}.`, `Your team opens this course on ${day(atNoon(dates.opensOn))}.`) : tr(`Tu equipo cerró este curso el ${day(atNoon(dates.dueOn))}. Tu avance y tus certificados se conservan. Si te falta terminarlo, escríbele a quien dirige.`, `Your team closed this course on ${day(atNoon(dates.dueOn))}. Your progress and certificates are kept. If you still need to finish it, write to your director.`)}</p>
            <p><a class="btn btn-outline btn-small" href="#courses">${tr('Mis cursos', 'My courses')}</a></p></div>`;
        if (course) return closedCourse(course, { icon, href: catalogHref(course.id), save: saveButton(course.id) });
        const retired = retiredCourse(id);
        return `<div class="campus-empty is-block"><h1 id="view-title">${esc(retired) || tr('Curso no encontrado', 'Course not found')}</h1>
            <p>${retired ? tr('Este curso no está disponible por ahora. Sigue siendo tuyo: tu avance y tus notas se conservan.', 'This course is not available right now. It is still yours: your progress and notes are kept.') : tr('Revisa el enlace.', 'Check the link.')}</p>
            <p><a class="btn btn-outline btn-small" href="#courses">${tr('Mis cursos', 'My courses')}</a></p></div>`;
    }
    const closed = lessonsClosed(item.course);
    // Un curso puede quedarse sin clases mientras el equipo lo prepara.
    if (!item.total) return `<div class="campus-empty is-block"><h1 id="view-title">${esc(item.text.title)}</h1>
            <p>${closed ? `<strong>${esc(openingText(item.course))}.</strong> ` : ''}${tr('Este curso todavía no tiene clases. Cuando estén listas, las verás aquí.', 'This course does not have lessons yet. You will see them here when they are ready.')}</p>
            <p><a class="btn btn-outline btn-small" href="#courses">${tr('Mis cursos', 'My courses')}</a></p></div>`;
    const index = requested >= 0 && requested < item.total ? requested : Math.max(item.next, 0);
    const [title, summary] = item.text.lessons[index];
    const steps = lessonGuide(item.course, index);
    const files = item.course.files?.[index] ?? [];
    const done = item.done[index];
    const noteId = noteKey(item.id, index);
    const note = readNotes()[noteId] ?? '';
    const prefs = readPrefs();
    const courseMarks = readMarks().filter((mark) => mark.course === item.id);
    const marks = courseMarks.filter((mark) => mark.lesson === index).sort((a, b) => a.time - b.time);
    const lessonOf = `${tr('Clase', 'Lesson')} ${index + 1} ${tr('de', 'of')} ${item.total}`;
    const speed = Number(prefs.speed) || 1;
    const pending = item.done.flatMap((state, position) => (state || position === index ? [] : [position]));
    const last = index === item.total - 1;
    const label = (wide, slim) => `<span class="tab-wide">${wide}</span><span class="tab-slim">${slim}</span>`;
    // Aula de clase: cabecera propia, reproductor con controles del diseño, pestañas y, a la derecha, el temario, las tareas y las notas.
    return `<div class="workspace aula" data-course="${item.id}" data-lesson="${index}" data-closed="${closed}" data-theater="${Boolean(prefs.theater && !closed)}">
        <header class="aula-bar">
            <div class="aula-bar-start">
                <a class="aula-back" href="#courses">${icon('back', 'solo-amplio')}${icon('chevronLeft', 'solo-celular')}<span>${tr('Mis cursos', 'My courses')}</span></a>
                <span class="aula-course"><strong class="solo-celular" aria-hidden="true">${lessonOf}</strong><img ${photoAttrs(item.course.image, '42px')} alt="" width="28" height="28"><span>${esc(item.text.title)}</span></span>
            </div>
            <div class="aula-bar-end">
                <div class="aula-progress"><span id="aula-progress-text">${doneOf(item)} · ${item.percent}%</span>
                    <span class="aula-meter" aria-hidden="true"><span style="width:${item.percent}%"></span></span></div>
                ${closed ? `<span class="aula-opens">${icon('clock')}${esc(openingText(item.course))}</span>`
                    : `<button class="aula-complete" id="ws-complete" type="button" aria-pressed="${done}" title="${tr('Atajo: M', 'Shortcut: M')}">${icon('check')}<span>${done ? tr('Clase completada', 'Lesson completed') : tr('Marcar como completada', 'Mark as complete')}</span></button>`}
                <button class="campus-bell aula-search" type="button" data-open-search aria-haspopup="dialog" aria-label="${tr('Buscar en el campus', 'Search the campus')}" title="${tr('Atajo: /', 'Shortcut: /')}">${icon('search')}</button>
                ${chatButton()}
                ${bellButton()}
                <a class="aula-user" href="#profile" aria-label="${tr('Mi perfil', 'My profile')} · ${esc(initials(userName()))}">${avatar()}</a>
            </div>
        </header>
        <div class="ws-main">
            ${closed ? closedStage(item) : `<section class="aula-player" id="aula-player" aria-label="${tr('Reproductor de clase', 'Lesson player')}">
                <div class="aula-stage" data-playing="false">
                    <video id="ws-player" playsinline preload="metadata" poster="${posterUrl(item.course.image, stageWidth())}" src="${lessonVideo(item.course, index)}" aria-label="${tr('Video de la clase', 'Lesson video')}"></video>
                    ${lessonCover(index, title)}
                    <div class="aula-tags" aria-hidden="true"><span class="aula-tag">${lessonOf}</span><span class="aula-pill" id="ws-status">${tr('Pausado', 'Paused')} · 0:00</span></div>
                    <button class="aula-big-play" id="ws-big-play" type="button" aria-label="${tr('Reproducir', 'Play')}">${icon('playFill')}</button>
                    <div class="ws-ended" id="ws-ended" role="status" hidden></div>
                </div>
                ${quickNote()}
                <div class="aula-controls">
                    <div class="aula-scrub">
                        <span id="ws-time">0:00</span>
                        <div class="aula-track"><input type="range" id="ws-seek" min="0" max="0" step="0.1" value="0" aria-label="${tr('Posición del video', 'Video position')}"><span class="aula-dots" aria-hidden="true"></span><span class="aula-peek" aria-hidden="true" hidden></span></div>
                        <span id="ws-length">—</span>
                    </div>
                    <div class="aula-buttons">
                        <div>
                            <button class="aula-btn" type="button" id="ws-play" title="${tr('Atajo: K', 'Shortcut: K')}"><span id="ws-play-icon">${icon('playFill')}</span><span id="ws-play-label">${tr('Reproducir', 'Play')}</span></button>
                            <button class="aula-btn is-skip" type="button" data-skip="-10" title="${tr('Atajo: J', 'Shortcut: J')}" aria-label="${tr('Retroceder 10 segundos', 'Back 10 seconds')}">${icon('back10', 'solo-celular')}<span class="solo-amplio" aria-hidden="true">−10</span></button>
                            <button class="aula-btn is-skip" type="button" data-skip="10" title="${tr('Atajo: L', 'Shortcut: L')}" aria-label="${tr('Adelantar 10 segundos', 'Forward 10 seconds')}">${icon('forward10', 'solo-celular')}<span class="solo-amplio" aria-hidden="true">+10</span></button>
                            <button class="aula-btn" type="button" id="ws-speed" data-speed="${speed}" aria-label="${tr('Velocidad', 'Speed')}: ${String(speed).replace('.', tr(',', '.'))}×">${String(speed).replace('.', tr(',', '.'))}×</button>
                            <button class="aula-btn" type="button" id="ws-mute" aria-pressed="false" aria-label="${tr('Silenciar', 'Mute')}">${icon('volume')}</button>
                            ${captionsButton(item.course, index)}
                        </div>
                        <div>
                            <button class="aula-btn" type="button" id="ws-note-at" title="${tr('Atajo: B', 'Shortcut: B')}">${icon('notes')}<span>${tr('Anotar en', 'Note at')} <span id="ws-note-time">0:00</span></span></button>
                            <button class="aula-btn" type="button" id="ws-keys" aria-haspopup="dialog" aria-label="${tr('Atajos de teclado', 'Keyboard shortcuts')}">${icon('keyboard')}</button>
                            <button class="aula-btn" type="button" id="ws-theater" aria-pressed="${Boolean(prefs.theater)}" title="${tr('Atajo: T', 'Shortcut: T')}" aria-label="${theaterName(Boolean(prefs.theater))}">${icon('theater')}</button>
                            <button class="aula-btn" type="button" id="ws-full" aria-label="${tr('Pantalla completa', 'Full screen')}">${icon('expand')}</button>
                        </div>
                    </div>
                </div>
            </section>`}
            <p class="ws-resume" id="ws-resume" hidden></p>
            <p class="sr-only" id="aula-live" role="status"></p>
            <div class="ws-lesson-head">
                <div class="ws-lesson-name"><p class="campus-eyebrow">${lessonOf}<span id="ws-duration"></span></p>
                    <h1 id="view-title">${esc(title)}</h1>
                    ${!closed && videoLine(item.course, index) ? `<p class="muted ws-language">${videoLine(item.course, index)}</p>` : ''}</div>
                <div class="ws-actions">
                    <a class="aula-step aula-ask" href="#chat/lesson/${encodeURIComponent(item.id)}/${index + 1}" data-open-chat="lesson:${item.id}:${index + 1}">${icon('chat')}${tr('Preguntar al equipo', 'Ask the team')}</a>
                    <a class="aula-step" href="${lessonHref(item.id, index - 1)}" ${index === 0 ? 'aria-disabled="true" tabindex="-1"' : ''} data-step="prev">${icon('chevronLeft')}${tr('Anterior', 'Previous')}</a>
                    ${last && examBefore(item) ? `<a class="aula-step is-next" href="#assignments/${encodeURIComponent(examBefore(item).id)}">${tr('Ir al examen', 'Go to the exam')}${icon('chevronRight')}</a>`
                        : last && item.status === 'done' ? `<a class="aula-step is-next" href="#certificates">${tr('Ver mi certificado', 'See my certificate')}${icon('chevronRight')}</a>`
                        : last && pending.length ? `<a class="aula-step is-next" href="${lessonHref(item.id, pending[0])}" data-step="next">${tr(`Ir a la clase ${pending[0] + 1}`, `Go to lesson ${pending[0] + 1}`)}${icon('chevronRight')}</a>`
                            : `<a class="aula-step is-next" href="${lessonHref(item.id, index + 1)}" ${last ? 'aria-disabled="true" tabindex="-1"' : ''} data-step="next">${tr('Siguiente', 'Next')}${icon('chevronRight')}</a>`}
                </div>
            </div>
            <section class="aula-work">
                <div class="ws-tabs" role="tablist" aria-label="${tr('Detalle de la clase', 'Lesson details')}">
                    ${[['ws-resumen', 'doc', label(tr('Descripción y guía', 'Description and guide'), tr('Guía', 'Guide'))], ...(!closed && hasCaptions(item.course, index) ? [['ws-texto', 'transcript', label(tr('Transcripción', 'Transcript'), tr('Texto', 'Transcript'))]] : []), ...(!closed && hasPractice(item.course, index) ? [['ws-practica', 'practice', practiceTab(item.course, index)]] : []), ['ws-curso', 'book', label(tr('Sobre el curso', 'About the course'), tr('Curso', 'Course'))]].map(([panel, name, text], position) =>
                        `<button type="button" role="tab" id="tab-${panel}" aria-controls="${panel}" aria-selected="${position === 0}" tabindex="${position === 0 ? 0 : -1}">${icon(name)}<span>${text}</span></button>`).join('')}
                </div>
                <section class="ws-panel" id="ws-resumen" role="tabpanel" aria-labelledby="tab-ws-resumen" tabindex="0">
                    <h2 class="sr-only">${tr('Descripción y guía', 'Description and guide')}</h2>
                    <p class="aula-lead">${esc(summary)}</p>
                    <div class="aula-boxes">
                        <div class="aula-box aula-steps">
                            <h3>${tr('Para practicar', 'To practice')}</h3>
                            <ol>${steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
                            <a class="campus-more" href="#outings/new/${encodeURIComponent(item.id)}">${tr('Anotar una salida', 'Log an outing')} ${icon('arrow')}</a>
                        </div>
                        <div class="aula-box aula-exercise">
                            <h3>${icon('notes')} ${tr('En tu cuaderno de campo', 'In your field notebook')}</h3>
                            ${exerciseOf(item.course, index).split('\n').filter((line) => line.trim()).map((line) => `<p>${esc(line)}</p>`).join('')}
                            <button class="campus-more" type="button" data-write-exercise>${tr('Escribirlo en mis notas', 'Write it in my notes')} ${icon('arrow')}</button>
                        </div>
                        ${files.length ? `<div class="aula-box aula-files">
                            <h3>${tr('Archivos de la clase', 'Lesson files')}</h3>
                            <ul>${files.map((file) => `<li>${closed ? `<span class="aula-file">${icon('doc')}<span>${esc(file.name)}</span></span>` : `<a href="./api/lesson-files/${encodeURIComponent(file.id)}" download>${icon('doc')}<span>${esc(file.name)}</span></a>`} <span class="muted">${fileSize(file.size)}</span></li>`).join('')}</ul>
                            ${closed ? `<p class="aula-files-note">${tr('Se podrán descargar cuando abran las clases.', 'You will be able to download them when the lessons open.')}</p>` : ''}
                        </div>` : ''}
                    </div>
                </section>
                ${!closed && hasCaptions(item.course, index) ? transcriptPanel(item.course, index) : ''}
                ${!closed && hasPractice(item.course, index) ? practicePanel() : ''}
                <section class="ws-panel" id="ws-curso" role="tabpanel" aria-labelledby="tab-ws-curso" tabindex="0" hidden>
                    <p class="aula-lead">${esc(item.text.description)}</p>
                    ${item.course.skills ? `<h3 class="aula-skills-title">${tr('Competencias', 'Competencies')}</h3><ul class="aula-skills">${skillLines(t(item.course.skills)).map((line) => `<li>${icon('check')}<span>${esc(line)}</span></li>`).join('')}</ul>` : ''}
                    <dl class="sheet-stats">
                        <div><dt>${tr('Nivel', 'Level')}</dt><dd>${levelText(item.course.level)}</dd></div>
                        <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${item.total}</dd></div>
                        <div><dt>${tr('Video total', 'Total video')}</dt><dd id="ws-total">—</dd></div>
                        <div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(item.id))}</dd></div>
                    </dl>
                    ${inTeam() ? '' : `<p class="aula-links"><a class="link-arrow" href="${catalogHref(item.id)}">${tr('Ver la ficha del curso', 'View the course details')}</a></p>`}
                </section>
            </section>
        </div>
        <aside class="ws-outline" aria-labelledby="outline-title" data-open="false"><div class="ws-side">
            <div class="ws-side-head">${outlineTabs(item.id, marks.length)}<button class="icon-btn ws-side-close" type="button" data-side-close aria-label="${tr('Cerrar el panel', 'Close the panel')}">${icon('close')}</button></div>
            <div class="ws-side-body">
            <div id="outline-lessons"${outlineLessons(item.id)}>
            <header><h2 id="outline-title">${tr('Temario del curso', 'Course outline')}</h2><p class="muted" id="outline-progress">${doneOf(item)} ${item.total === 1 ? tr('completada', 'completed') : tr('completadas', 'completed')}</p></header>
            <div class="ws-trail"><ol class="ws-lessons">${item.text.lessons.map(([lessonTitle], position) => {
                const lessonMarks = courseMarks.filter((mark) => mark.lesson === position).length;
                const at = readPosition(item.id, position);
                const current = position === index;
                const state = current ? tr('Clase actual', 'Current lesson') : item.done[position] ? tr('Completada', 'Completed') : !item.done[position] && at > 3 ? `${tr('vas en', 'at')} ${clock(at)}` : '';
                const meta = [state, lessonMarks ? count(lessonMarks, 'nota', 'notas', 'note', 'notes') : ''].filter(Boolean).join(' · ');
                return `<li>
                <a href="${lessonHref(item.id, position)}" data-done="${item.done[position]}" ${current ? 'aria-current="step"' : ''}>
                    <span class="ws-station" aria-hidden="true">${item.done[position] ? icon('tick') : closed ? icon('lock') : position + 1}</span>
                    <span class="ws-lesson-title">${item.done[position] ? `<span class="sr-only">${tr('Completada:', 'Completed:')} </span>` : ''}<span class="sr-only">${position + 1}. </span>${esc(lessonTitle)}
                        <small class="ws-lesson-meta"><span class="lesson-time" data-lesson-duration="${position}"></span>${meta ? `<span class="lesson-sep"> · </span>${meta}` : ''}</small></span>
                </a>${lessonWork(item.id, position + 1)}</li>`;
            }).join('')}</ol>
            <div class="ws-loose">${lessonWork(item.id, null)}</div>
            ${certificateBox(item)}</div>
            <label class="ws-switch"><input type="checkbox" id="ws-autoplay" ${prefs.autoplay ? 'checked' : ''}><span>${tr('Pasar sola a la siguiente clase', 'Go to the next lesson automatically')}</span></label>
            </div>
            ${outlinePanel(item.id)}
            <section class="ws-notes" id="ws-notas"${outlineNotes(item.id)}>
            <header><h2>${tr('Notas de esta clase', 'Notes on this lesson')}</h2><p class="muted">${tr('Cada nota recuerda su minuto del video.', 'Each note remembers its minute of the video.')}</p></header>
                ${closed ? '' : `<form class="mark-form" id="mark-form">
                    <label class="sr-only" for="mark-text">${tr('Nota en el minuto actual del video', 'Note at the current time of the video')}</label>
                    <div class="mark-form-row">
                        <div class="aula-note-field"><span id="mark-time" aria-hidden="true">0:00</span>
                            <input id="mark-text" type="text" maxlength="280" autocomplete="off" enterkeyhint="done" placeholder="${tr('¿Qué viste?', 'What did you see?')}"></div>
                        <button class="aula-save" type="submit" id="mark-save">${tr('Guardar nota', 'Save note')}</button>
                    </div>
                </form>`}
                <ul class="mark-list" id="mark-list">${marks.map((mark) => markItem(mark, item)).join('')}</ul>
                <p class="campus-quiet" id="mark-empty" ${marks.length ? 'hidden' : ''}>${closed ? tr('Podrás anotar minutos del video cuando abran las clases.', 'You will be able to note minutes of the video when the lessons open.') : tr('Todavía no hay notas en esta clase. Al escribir, el video se detiene.', 'No notes in this lesson yet. The video pauses while you write.')}</p>
                <label class="ws-note-label" for="ws-note">${tr('Cuaderno de esta clase', 'Notebook for this lesson')}</label>
                <textarea id="ws-note" data-note="${noteId}" rows="5" placeholder="${tr('Escribe lo que observaste en esta clase…', 'Write what you observed in this lesson…')}">${esc(note)}</textarea>
                <p class="sheet-note-status" role="status" data-note-status="${noteId}">${noteHint()}</p>
            </section>
            ${sidePlate(index)}
            </div></div>
        </aside>
    </div>`;
}

// ── Catálogo académico (dentro del campus) ─────────────────────────────────────────────────
const readCart = () => { try { return JSON.parse(localStorage.getItem(cartKey)) ?? []; } catch { return []; } };
const schoolOf = (course) => schools.find((school) => school.topic === course.topic);
let catalogState = { q: '', school: '', level: '', available: false };

// La etiqueta sobre la foto (en la tarjeta y, en el celular, también en la ficha) y cuándo abre.
const catalogBadge = (course, owned, extra = '') => {
    const state = owned ? 'owned' : isForSale(course) ? 'open' : 'soon';
    const badge = { owned: tr('En tu cuenta', 'In your account'), open: saleState(course) === 'presale' ? saleLabel(course) : tr('Matrícula abierta', 'Enrollment open'), soon: tr('Próximamente', 'Coming soon') }[state];
    return `<span class="campus-tag cat-badge${extra}" data-state="${state}"${state === 'open' ? saleTitleAttr(course) : ''}>${badge}</span>`;
};
// Solo un Early Bird promete el día; en «Próximamente» la fecha es estimada.
const opensWhen = (course) => (saleState(course) === 'presale' ? launchText(course.launchDate, lang()) : course.launchDate ? esc(new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(new Date(`${course.launchDate}T12:00`))) : tr('Por confirmar', 'To be confirmed'));

function catalogCard(course, items) {
    const owned = items.find((item) => item.id === course.id);
    const text = courseText(course);
    const school = schoolOf(course);
    const waits = owned && Boolean(opensText(course));
    const state = owned ? 'owned' : isForSale(course) ? 'open' : 'soon';
    const label = { owned: tr('Tu avance', 'Your progress'), open: tr('Matrícula', 'Enrollment'), soon: tr('Apertura', 'Opening') }[waits ? 'soon' : state];
    const value = waits || state === 'soon' ? opensWhen(course) : owned ? `${owned.percent}%` : salePrice(course);
    const actions = waits || (owned && !owned.total)
        ? `<a class="btn btn-outline btn-small is-wide" href="${catalogHref(course.id)}">${tr('Ver temario', 'View syllabus')}<span class="sr-only"> · ${esc(text.title)}</span></a>`
        : owned ? `<a class="btn btn-outline btn-small" href="${catalogHref(course.id)}">${tr('Ver temario', 'View syllabus')}</a><a class="btn btn-primary btn-small" href="${playerHref(course.id, owned.next)}">${actionLabel(owned.status)}<span class="sr-only"> ${esc(text.title)}</span></a>`
        : state === 'open'
            ? `<a class="btn btn-outline btn-small" href="${catalogHref(course.id)}">${tr('Ver temario', 'View syllabus')}</a><button class="btn btn-primary btn-small" type="button" data-enroll="${course.id}">${tr('Matricularme', 'Enroll')}<span class="sr-only"> · ${esc(text.title)}</span></button>`
            : notifyButton(course, 'btn btn-outline btn-small is-wide');
    return `<article class="cat-card" data-state="${state}" data-title="${esc(text.title)}">
        <div class="campus-card-media"><img ${photoAttrs(course.image, '(max-width: 700px) 80vw, 360px')} alt="" width="400" height="225" loading="lazy"><span class="cat-marks">${owned ? '' : saveButton(course.id, { compact: true })}${favoriteButton(course.id, text.title)}</span>${catalogBadge(course, owned)}</div>
        <div class="cat-card-body">
            <p class="campus-eyebrow">${esc(school ? t(school.title) : '')}</p>
            <h3><a href="${catalogHref(course.id)}">${esc(text.title)}</a></h3>
            <p class="muted">${esc(text.description)}</p>
            <p class="cat-meta">${levelText(course.level)} · ${lessonsText(course)}</p>
        </div>
        <div class="cat-foot">
            <p class="cat-price${waits ? ' is-date' : ''}"><span>${label}</span><strong>${value}</strong></p>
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
    return { list, html: list.length ? list.map((course) => catalogCard(course, items)).join('') : `<p class="campus-empty">${tr('Ningún curso coincide con los filtros.', 'No course matches the filters.')}</p><button class="btn btn-outline solo-celular" type="button" data-cat-clear>${tr('Quitar filtros', 'Clear filters')}</button>` };
}

function catalogView(items, id) {
    if (id) return courseDetailView(items, id);
    const { list, html } = catalogList(items);
    return `<div class="campus-page-head"><div>
            <p class="campus-eyebrow is-dash">${tr('Oferta académica', 'Course offering')}</p>
            <h1 id="view-title">${tr('Catálogo académico', 'Course catalog')}</h1>
            <p class="campus-sub">${tr('Todos los cursos de Solara. Matricúlate sin salir del campus.', 'Every Solara course. Enroll without leaving the campus.')}</p></div></div>
        <form class="campus-box cat-filters" id="cat-filters" role="search" aria-label="${tr('Filtrar el catálogo', 'Filter the catalog')}">
            <label class="cat-field is-wide"><span>${tr('Buscar', 'Search')}</span><span class="cat-search">${icon('search')}<input id="cat-q" type="search" enterkeyhint="search" value="${esc(catalogState.q)}" placeholder="${tr('Nombre o tema del curso', 'Course name or topic')}" autocomplete="off"></span></label>
            <label class="cat-field"><span>${tr('Escuela', 'School')}</span><select id="cat-school"><option value="">${tr('Todas', 'All')}</option>${schools.map((school) => `<option value="${school.topic}" ${catalogState.school === school.topic ? 'selected' : ''}>${esc(t(school.title))}</option>`).join('')}</select></label>
            <label class="cat-field"><span>${tr('Nivel', 'Level')}</span><select id="cat-level"><option value="">${tr('Todos', 'All')}</option><option value="Inicial" ${catalogState.level === 'Inicial' ? 'selected' : ''}>${tr('Inicial', 'Beginner')}</option><option value="Intermedio" ${catalogState.level === 'Intermedio' ? 'selected' : ''}>${tr('Intermedio', 'Intermediate')}</option><option value="Avanzado" ${catalogState.level === 'Avanzado' ? 'selected' : ''}>${tr('Avanzado', 'Advanced')}</option></select></label>
            <label class="cat-check"><input id="cat-available" type="checkbox" ${catalogState.available ? 'checked' : ''}> ${tr('Solo con matrícula abierta', 'Only open for enrollment')}</label>
        </form>
        <p class="cat-count" id="cat-count" role="status">${list.length} ${list.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}</p>
        <h2 class="sr-only">${tr('Cursos encontrados', 'Courses found')}</h2>
        <div class="cat-grid" id="cat-grid">${html}</div>`;
}

function courseDetailView(items, id) {
    const course = findCourse(id);
    if (!course) return `<div class="campus-empty is-block"><h1 id="view-title">${tr('Curso no encontrado', 'Course not found')}</h1><p><a class="btn btn-outline btn-small" href="#catalog">${tr('Volver al catálogo', 'Back to the catalog')}</a></p></div>`;
    const owned = items.find((item) => item.id === id);
    const text = courseText(course);
    const school = schoolOf(course);
    const inCart = readCart().includes(id);
    const start = !owned ? '' : opensText(course) ? opensNote(course)
        : !owned.total ? `<p class="muted">${tr('Este curso todavía no tiene clases publicadas.', 'This course has no published lessons yet.')}</p>`
            : `<a class="btn btn-primary" href="${playerHref(id, owned.next)}">${icon('playFill')} ${actionLabel(owned.status)}</a>`;
    const action = owned
        ? start
        : isForSale(course)
            ? `<button class="btn btn-primary" type="button" data-enroll="${id}">${inCart ? tr('Completar la matrícula', 'Complete enrollment') : course.extension ? tr('Extender 12 meses', 'Extend 12 months') : tr('Matricularme', 'Enroll')} · ${price(course.price)}</button>${saveButton(id)}`
            : `${notifyButton(course, 'btn btn-primary')}${saveButton(id)}`;
    return `<ol class="breadcrumbs"><li><a href="#catalog">${tr('Catálogo académico', 'Course catalog')}</a></li><li>${esc(text.title)}</li></ol>
        <article class="cat-detail">
            <img ${photoAttrs(course.image, '(max-width: 600px) 540px, (max-width: 1000px) 94vw, 540px')} alt="" width="640" height="360">${catalogBadge(course, owned, ' solo-celular')}
            <div class="cat-detail-body">
                <p class="campus-eyebrow">${esc(school ? t(school.title) : '')}</p>
                <h1 id="view-title">${esc(text.title)}</h1>
                <p class="muted">${esc(text.description)}</p>
                ${!owned && course.launchDate ? `<p class="cat-opening solo-celular">${icon('clock')}<span>${saleState(course) === 'presale' ? tr('Las clases abren el', 'Lessons open on') : tr('Apertura estimada:', 'Estimated opening:')} ${opensWhen(course)}</span></p>` : ''}
                <dl class="sheet-stats">
                    <div><dt>${tr('Nivel', 'Level')}</dt><dd>${levelText(course.level)}</dd></div>
                    <div><dt>${tr('Clases', 'Lessons')}</dt><dd>${course.lessons.length || tr('Por anunciar', 'To be announced')}</dd></div>
                    <div><dt>${tr('Docente', 'Teacher')}</dt><dd>${esc(teacherName(id))}</dd></div>
                    <div><dt>${tr('Precio', 'Price')}</dt><dd>${owned ? tr('Incluido en tu cuenta', 'Included in your account') : salePrice(course)}</dd></div>
                </dl>
                <div class="cat-actions">${action}<a class="btn btn-outline" href="#chat/course/${encodeURIComponent(id)}">${icon('chat')} ${tr('Preguntar al equipo', 'Ask the team')}</a></div>
                <p class="sales-status cat-status" id="enroll-status" role="status"></p>
            </div>
        </article>
        ${owned ? `<section class="campus-panel course-need">${requirementsList(owned, { icon, opensText, cert: backend || owned.status === 'done' ? certificateOf(owned) : null, heading: 'h2' })}</section>` : ''}
        ${text.lessons.length ? `<section class="campus-panel" aria-labelledby="syllabus-title">
            <div class="campus-section-head is-tight"><h2 id="syllabus-title">${tr('Plan de estudios', 'Syllabus')}</h2><span class="muted">${count(course.lessons.length, 'clase', 'clases', 'lesson', 'lessons')}</span></div>
            <ol class="cat-syllabus">${text.lessons.map(([title, summary], index) => `<li><span class="check-mark" aria-hidden="true">${owned?.done[index] ? icon('check') : index + 1}</span><div><strong>${esc(title)}</strong><small>${esc(summary)}</small></div></li>`).join('')}</ol>
        </section>` : ''}`;
}

// ── Pagos y facturación (dentro del campus) ───────────────────────────────────────────────
// Con servidor se ven también los pedidos reembolsados (no suman al total). Un pedido con varios cursos trae una
// fila por curso con el mismo número. Aquí los montos van siempre con centavos: es lo que se cobró de verdad.
const paymentRows = () => (backend ? account.purchases : purchases()).filter((row) => ['paid', 'refunded'].includes(row.status));
const money = (amount) => dollars(amount);
const sumRows = (rows) => rows.reduce((sum, row) => sum + row.amount, 0);
const paymentStatus = (row) => (row.status === 'refunded' ? tr('Reembolsado', 'Refunded') : tr('Pagado', 'Paid'));
// El servidor manda `method` ya escrito en español: con `provider` se dice en el idioma de la página.
const paymentMethod = ({ provider, method }) => ({ paypal: 'PayPal', demo: tr('PayPal (demostración)', 'PayPal (demo)'), free: tr('Cupón', 'Coupon') })[provider] ?? method;

function paymentsView(items) {
    const rows = paymentRows();
    const orders = new Set(rows.map((row) => row.order)).size;
    const totalPaid = sumRows(rows.filter((row) => row.status === 'paid'));
    const free = freeCourses();
    const pending = readCart().map(findCourse).filter((course) => course && isForSale(course) && !items.some((item) => item.id === course.id));
    const dateText = (value) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(`${value}T12:00`));
    const profile = readProfile();
    const country = countries.find(([code]) => code === profile.country);
    return `<div class="campus-page-head is-row"><div>
            <h1 id="view-title">${tr('Pagos y facturación', 'Payments and billing')}</h1>
            <p class="campus-sub">${tr('Historial de matrículas, recibos, método de pago y datos de facturación.', 'Enrollment history, receipts, payment method and billing details.')}</p></div></div>
        <dl class="campus-stats">
            ${statCard(tr('Total pagado', 'Total paid'), money(totalPaid), 'cash')}
            ${statCard(tr('Matrículas activas', 'Active enrollments'), count(items.length, 'curso', 'cursos', 'course', 'courses'), 'cap')}
            ${statCard(tr('Pedidos', 'Orders'), orders, 'check')}
            ${statCard(tr('Créditos para tu próximo curso', 'Credits for your next course'), `<a href="#credits">${creditNumber(creditState().balance)}</a>`, 'coin')}
        </dl>
        ${pending.length ? `<section class="campus-box pay-pending" aria-labelledby="pending-title">
            <div class="campus-section-head is-tight"><h2 id="pending-title">${tr('Matrícula pendiente de pago', 'Enrollment pending payment')}</h2><strong>${price(pending.reduce((sum, course) => sum + course.price, 0))}</strong></div>
            <ul class="pay-list">${pending.map((course) => `<li><img ${photoAttrs(course.image, '60px')} alt="" width="56" height="40"><span>${esc(courseText(course).title)}</span><strong>${price(course.price)}</strong><button class="icon-btn" type="button" data-uncart="${course.id}" aria-label="${tr('Quitar', 'Remove')} ${esc(courseText(course).title)}">${icon('close')}</button></li>`).join('')}</ul>
            <button class="btn btn-primary" type="button" id="pay-now">${tr('Pagar en una pestaña segura', 'Pay in a secure tab')} <span aria-hidden="true">↗</span></button>
        </section>` : ''}
        <div class="campus-two">
            <section class="campus-box" aria-labelledby="method-title">
                <div class="campus-section-head is-tight"><div><h2 id="method-title">${tr('Método de pago', 'Payment method')}</h2><p class="muted campus-sub">${tr('Se usa al matricularte directamente desde el campus.', 'Used when you enroll directly from the campus.')}</p></div></div>
                <div class="campus-sub-box pay-method-box">
                    <span class="pay-method-icon">${icon('card')}</span>
                    <div><strong>PayPal</strong><small>${tr('Pagas con tarjeta o con tu cuenta de PayPal, en el formulario seguro de PayPal. Solara no ve ni guarda los datos de tu tarjeta.', 'You pay by card or with your PayPal account, in PayPal’s secure form. Solara never sees or stores your card details.')}</small></div>
                </div>
            </section>
            <section class="campus-box" aria-labelledby="billing-title">
                <div class="campus-section-head is-tight"><div><h2 id="billing-title">${tr('Datos de facturación', 'Billing details')}</h2><p class="muted campus-sub">${tr('Tu nombre y tu correo salen en tus recibos.', 'Your name and email appear on your receipts.')}</p></div>
                    <a class="campus-link-btn" href="#profile">${icon('pencil')} ${tr('Editar', 'Edit')}<span class="sr-only"> ${tr('los datos de facturación en Mi perfil', 'the billing details in My profile')}</span></a></div>
                <dl class="campus-sub-box pay-billing">
                    <div><dt>${tr('Titular', 'Name')}</dt><dd>${esc(userName())}</dd></div>
                    <div><dt>${tr('Identificación', 'ID number')}</dt><dd>${tr('No hace falta', 'Not needed')}</dd></div>
                    <div><dt>${tr('Correo de recibos', 'Receipt email')}</dt><dd>${esc(profile.email || tr('Sin registrar', 'Not provided'))}</dd></div>
                    <div><dt>${tr('País', 'Country')}</dt><dd>${country ? tr(country[1], country[2]) : tr('Sin registrar', 'Not provided')}</dd></div>
                </dl>
            </section>
        </div>
        <section class="campus-box" aria-labelledby="orders-title">
            <div class="campus-section-head is-tight"><h2 id="orders-title">${tr('Historial de pagos y recibos', 'Payment and receipt history')}</h2><span class="campus-count">${count(orders, 'comprobante', 'comprobantes', 'receipt', 'receipts')}</span></div>
            ${rows.length ? `<div class="table-wrap"><table class="pay-table data-table">
                <thead><tr><th scope="col">${tr('Fecha', 'Date')}</th><th scope="col">${tr('Concepto', 'Item')}</th><th scope="col">${tr('Método', 'Method')}</th><th scope="col">${tr('Monto', 'Amount')}</th><th scope="col">${tr('Estado', 'Status')}</th><th scope="col">${tr('Recibo', 'Receipt')}</th></tr></thead>
                <tbody>${rows.map((purchase) => `<tr>
                    <td data-label="${tr('Fecha', 'Date')}">${dateText(purchase.date)}</td>
                    <th scope="row" data-label="${tr('Concepto', 'Item')}">${esc(courseName(purchase.course))}<small>${tr('Pedido', 'Order')} ${esc(purchase.order)}</small></th>
                    <td data-label="${tr('Método', 'Method')}">${esc(paymentMethod(purchase))}</td>
                    <td data-label="${tr('Monto', 'Amount')}"><strong>${purchase.amount ? money(purchase.amount) : tr('Sin costo', 'Free')}</strong></td>
                    <td data-label="${tr('Estado', 'Status')}"><span class="campus-tag is-outline"${purchase.status === 'refunded' ? ' data-status="soon"' : ''}>${paymentStatus(purchase)}</span></td>
                    <td><button class="campus-link-btn" type="button" data-receipt="${esc(purchase.order)}">${icon('eye')} ${tr('Ver recibo', 'View receipt')}<span class="sr-only"> ${esc(purchase.order)}</span></button>
                        <a class="campus-link-btn" href="#chat/order/${encodeURIComponent(purchase.order)}">${icon('chat')} <span>${tr('Preguntar', 'Ask')}<span class="pay-ask"> ${tr('por este pedido', 'about this order')}</span></span><span class="sr-only"> ${esc(purchase.order)}</span></a></td>
                </tr>`).join('')}</tbody>
                <tfoot><tr><th scope="row" colspan="3">${tr('Total', 'Total')}</th><td colspan="3">${money(totalPaid)}</td></tr></tfoot>
            </table></div>` : emptyState({ icon: 'card', art: 'playa-el-jobo', title: tr('Todavía no tienes pagos.', 'You have no payments yet.'), text: tr('Cuando te matricules en un curso, su recibo queda aquí para verlo o descargarlo.', 'When you enroll in a course, its receipt stays here to view or download.'), href: '#catalog', link: tr('Ver el catálogo', 'Browse the catalog') })}
            <p class="muted pay-help">${tr('¿Un problema con un pago o quieres pedir una devolución? Escribe a', 'A problem with a payment, or want to ask for a refund? Email')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a> ${tr('con el número de pedido.', 'with the order number.')}</p>
            <p class="muted pay-note" ${backend ? 'hidden' : ''}>${tr('Pagos de demostración: no ocurrieron y no se cobró nada. Con pagos reales, aquí aparecerán los recibos de PayPal.', 'Demo payments: they did not happen and nothing was charged. With real payments, PayPal receipts will appear here.')}</p>
        </section>
        <section class="campus-box" aria-labelledby="free-title" ${free.length ? '' : 'hidden'}>
            <div class="campus-section-head is-tight"><h2 id="free-title">${tr('Acceso gratuito', 'Free access')}</h2></div>
            <ul class="pay-list">${free.map((id) => { const course = findCourse(id); return `<li>${course ? `<img ${photoAttrs(course.image, '60px')} alt="" width="56" height="40">` : ''}<span>${esc(courseName(id))}</span><strong>${tr('Sin costo', 'Free')}</strong></li>`; }).join('')}</ul>
        </section>`;
}

// Matricularse: el curso va al carrito y el pago se abre en otra pestaña (el campus sigue abierto).
document.addEventListener('click', (event) => {
    const enroll = event.target.closest('[data-enroll]');
    if (enroll) {
        const cart = readCart();
        if (!cart.includes(enroll.dataset.enroll)) localStorage.setItem(cartKey, JSON.stringify([...cart, enroll.dataset.enroll]));
        window.open('./checkout.html', '_blank', 'noopener');
        const message = tr('Abrimos el pago en otra pestaña. El curso también queda en «Pagos y facturación».', 'We opened payment in another tab. The course also stays in “Payments and billing”.');
        if ($('enroll-status')) $('enroll-status').textContent = message; else toast(message);
    }
    if (event.target.closest('#pay-now')) window.open('./checkout.html', '_blank', 'noopener');
    const uncart = event.target.closest('[data-uncart]');
    if (uncart) {
        localStorage.setItem(cartKey, JSON.stringify(readCart().filter((id) => id !== uncart.dataset.uncart)));
        render();
        toast(tr('Curso quitado de la matrícula pendiente.', 'Course removed from the pending enrollment.'));
    }
    const receipt = event.target.closest('[data-receipt]');
    if (receipt) openReceipt(receipt.dataset.receipt);
});

// Recibo de un pedido: reúne todos sus cursos y el total es lo que se cobró. Solo dice «DEMOSTRACIÓN» si el pago lo fue.
function openReceipt(order) {
    const rows = paymentRows().filter((row) => row.order === order);
    if (!rows.length) return;
    const [purchase] = rows;
    const email = readProfile().email || account.user?.email;
    const demo = !backend || rows.some((row) => row.demo);
    const title = tr('Recibo de pago', 'Payment receipt');
    const note = demo ? tr('DEMOSTRACIÓN · Este pago no ocurrió y no tiene validez fiscal.', 'DEMO · This payment did not happen and has no tax validity.')
        : tr('Comprobante de pago de Solara. No es una factura fiscal.', 'Proof of payment from Solara. It is not a tax invoice.');
    const facts = [
        [tr('Pedido', 'Order'), purchase.order],
        [tr('Fecha', 'Date'), new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(new Date(`${purchase.date}T12:00`))],
        [tr('Estudiante', 'Student'), userName()], [tr('Correo', 'Email'), email], [tr('Medio de pago', 'Payment method'), paymentMethod(purchase)],
        [tr('Estado', 'Status'), rows.every((row) => row.status === 'refunded') ? paymentStatus(purchase) : '']
    ].filter(([, value]) => value);
    $('certificate-dialog-title').textContent = title;
    $('certificate-body').innerHTML = `<div class="receipt">
            <p class="certificate-brand"><img class="brand-mark" src="./media/solara-flor.png" alt="" width="34" height="34"> Solara</p>
            <dl>
                ${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}
                <div><dt>${rows.length > 1 ? tr('Cursos', 'Courses') : tr('Curso', 'Course')}</dt><dd>${rows.length > 1 ? `<ul class="receipt-items">${rows.map((row) => `<li><span>${esc(courseName(row.course))}</span> <span>${money(row.amount)}</span></li>`).join('')}</ul>` : esc(courseName(purchase.course))}</dd></div>
                <div class="is-total"><dt>${tr('Total', 'Total')}</dt><dd>${money(sumRows(rows))}</dd></div>
            </dl>
            <p class="certificate-${demo ? 'demo' : 'note'}">${note}</p>
        </div>
        <p class="certificate-actions"><button class="btn btn-outline btn-small" type="button" id="certificate-print">${icon('printer')} ${tr('Imprimir', 'Print')}</button>
            <button class="btn btn-primary btn-small" type="button" id="receipt-pdf">${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button></p>`;
    $('certificate-dialog').showModal();
    $('certificate-print').addEventListener('click', () => print());
    $('receipt-pdf').addEventListener('click', () => downloadStatement({
        title, kicker: tr('Comprobante', 'Proof of payment'), facts, total: [tr('Total', 'Total'), money(sumRows(rows))], notes: [note], footer: paperFooter(), stamp: demo ? tr('Demostración', 'Demo') : '',
        columns: [{ label: tr('Curso', 'Course'), width: 0.75 }, { label: tr('Importe', 'Amount'), width: 0.25, align: 'right' }], rows: rows.map((row) => [courseName(row.course), money(row.amount)])
    }, `solara-${tr('recibo', 'receipt')}-${order}.pdf`, toast));
}
// Pie de los documentos en PDF.
const paperFooter = () => `Solara · Costa Rica · ${mailboxes.support}`;

// «Lo nuevo» se puede ocultar hasta la próxima visita (o hasta que haya algo nuevo).
document.addEventListener('click', (event) => {
    if (!event.target.closest('#notices-close')) return;
    const section = event.target.closest('.campus-notices');
    const seen = campusNews(library()).filter((notice) => notice.computed).map((notice) => notice.id).concat(latestNotices(1).map((notice) => `hasta:${notice.date}`));
    try { sessionStorage.setItem(noticesKey(), JSON.stringify([...new Set([...hiddenNotices(), ...seen])])); } catch { /* sin almacenamiento: solo se oculta ahora */ }
    section.remove();
    newsDrawn = '';
    $('view-title')?.focus();
});

// «Ayuda», del pie o del menú del celular, abre el panel de ayuda del sitio (su burbuja flotante se oculta en el campus).
// Al cerrarlo, el foco vuelve al botón que lo abrió; si fue el del menú, que ya se cerró, a «Menú».
let helpOpener = null;
document.addEventListener('click', (event) => {
    const opener = event.target.closest('.campus-help, .campus-side-rows [data-open-help]');
    const panel = $('solara-help-panel');
    if (!opener || !panel) return;
    const watched = Boolean(helpOpener);
    helpOpener = opener;
    if (watched) return;
    new MutationObserver(() => {
        const lost = !document.activeElement || document.activeElement === document.body || panel.contains(document.activeElement);
        if (panel.hidden && lost) { if (helpOpener.closest('.campus-help')) helpOpener.focus(); else focusMenu(); }
    }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
});

// Filtros del catálogo (sin recargar la vista completa). Se filtra al escribir, así que Enter no envía nada.
document.addEventListener('submit', (event) => { if (event.target.id === 'cat-filters') event.preventDefault(); });
document.addEventListener('input', (event) => {
    if (!event.target.closest('#cat-filters')) return;
    catalogState = { q: $('cat-q').value, school: $('cat-school').value, level: $('cat-level').value, available: $('cat-available').checked };
    const { list, html } = catalogList(library());
    $('cat-grid').innerHTML = html;
    $('cat-count').textContent = `${list.length} ${list.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}`;
});
// «Quitar filtros», solo en el celular: ahí las pastillas se deslizan y la que filtra puede quedar fuera de la vista.
document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-cat-clear]')) return;
    for (const id of ['cat-q', 'cat-school', 'cat-level']) $(id).value = '';
    $('cat-available').checked = false;
    $('cat-q').dispatchEvent(new Event('input', { bubbles: true }));
    $('view-title')?.focus();
});

const sectionNames = () => ({ chat: tr('Chat con Solara', 'Chat with Solara'), notificaciones: tr('Notificaciones', 'Notifications'), ...Object.fromEntries(Object.entries(UNIVERSITY).map(([id, section]) => [id, section.name()])), inicio: tr('Inicio', 'Home'), cursos: tr('Mis cursos', 'My courses'), progreso: tr('Mi progreso', 'My progress'), certificados: tr('Certificados', 'Certificates'), favoritos: tr('Mis favoritos', 'My favorites'), notas: tr('Mis notas', 'My notes'), perfil: tr('Mi perfil', 'My profile'), creditos: tr('Mis créditos', 'My credits'), catalogo: tr('Catálogo académico', 'Course catalog'), pagos: tr('Pagos y facturación', 'Payments and billing'), curso: tr('Mis cursos', 'My courses') });
// Migas de pan en la barra superior.
function renderCrumbs(route) {
    const names = sectionNames();
    $('campus-crumbs').innerHTML = `<a href="./index.html" class="campus-crumb-home">${tr('Página principal', 'Main page')}</a><span aria-hidden="true">/</span><span class="campus-crumb-campus">${spaceName()}</span><span aria-hidden="true">/</span><strong>${names[route.view]}</strong>`;
}

// ── Montaje ───────────────────────────────────────────────────────────────────────────────

// La racha de estudio. En la computadora va arriba; en el celular, en Inicio y en el menú (sin `main`, para no repetir el id).
function streakChip({ main = false } = {}) {
    const streak = streaks();
    return `<a class="campus-streak"${main ? ' id="campus-streak"' : ''} href="#progress" data-active="${streak.today}" title="${tr('Racha de estudio', 'Study streak')}">${icon('flame')} ${streak.current}<span class="sr-only"> ${tr('días de racha', 'day streak')}</span></a>`;
}

function renderSidebar(items, route) {
    paintSpace();
    for (const anchor of document.querySelectorAll('#campus-side .campus-nav a, #campus-tabbar a')) {
        if (anchor.dataset.view === (route.view === 'tarea' ? 'tareas' : hubOf(route.view))) anchor.setAttribute('aria-current', 'page'); else anchor.removeAttribute('aria-current');
    }
    // Si el menú no cabe entero, la sección en la que se está queda a la vista (el pie del menú es fijo).
    const side = $('campus-side');
    const here = side.querySelector('.campus-nav:not([hidden]) [aria-current="page"]')?.getBoundingClientRect();
    const [top, bottom] = [side.getBoundingClientRect().top, side.querySelector('.campus-side-foot').getBoundingClientRect().top];
    if (here?.height && here.bottom > bottom - 8) side.scrollTop += here.bottom - bottom + 24;
    else if (here?.height && here.top < top) side.scrollTop -= top - here.top + 24;
    const own = campCourses();
    const listed = own ? items.filter((item) => own.includes(item.id)) : items;
    $('campus-side-courses').innerHTML = listed.map((item) => `<li><a href="${lessonHref(item.id, Math.max(item.next, 0))}" ${route.view === 'curso' && route.id === item.id ? 'aria-current="page"' : ''}>
        <small>${opensText(item.course) || `${statusLabel(item.status)} · ${item.percent}%`}</small><span>${esc(item.text.title)}</span></a></li>`).join('');
    // Sin cursos no hay nada que seguir: el rótulo solo no dice nada.
    $('campus-side-courses').parentElement.hidden = !listed.length || directs();
    $('campus-user').innerHTML = `${directs() ? '' : streakChip({ main: true }) + creditsChip({ main: true })}
        <a class="campus-user-link" href="#profile" ${accountLinkState()}>${avatar()}<span class="campus-user-name">${esc(userName())}</span><span class="sr-only"> · ${tr('Menú de la cuenta', 'Account menu')}</span><svg class="cp-icon campus-user-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></a>`;
    paintPhoneMenu({ avatar: avatar(), name: userName(), chips: directs() ? '' : streakChip() + creditsChip(), current: route.view === 'perfil' });
}

// No se pudo consultar la cuenta (falla del servidor o sin red). No es lo mismo que no tener sesión: en vez de
// mandar a iniciar sesión, se explica y se ofrece volver a intentarlo.
function accountProblem(route) {
    renderCrumbs(route);
    $('campus-main').innerHTML = `<section class="campus-box campus-problem" id="account-problem" role="alert">
        <h1 id="view-title">${tr('No pudimos cargar tu cuenta.', 'We couldn’t load your account.')}</h1>
        <p class="campus-sub">${tr('Revisa tu conexión y vuelve a intentarlo.', 'Check your connection and try again.')}</p>
        <button class="btn btn-primary" type="button" id="account-retry">${tr('Reintentar', 'Try again')}</button>
    </section>`;
    setTitle(`${$('view-title').textContent} · Campus`);
}
document.addEventListener('click', (event) => { if (event.target.closest('#account-retry')) location.reload(); });

let previousView = null;
let autoTimer = null;
let flushWatch = null;
// `leaving`: se está cerrando la sesión; mientras el servidor contesta no se manda a ninguna parte.
let leaving = false;
// `refresh: false` solo vuelve a dibujar, sin pedir otra vez los certificados.
function render({ focus = false, refresh = true } = {}) {
    if (server.connection?.account === false) return accountProblem(readRoute());
    if (!getSession()) {
        if (!leaving) location.replace(signInHref());
        return;
    }
    // De 16 o 17 años, sin el permiso de su familia todavía: solo ve en qué va.
    document.body.classList.toggle('campus-waiting', Boolean(backend && account.user?.waiting));
    if (backend && account.user?.waiting) {
        const route = readRoute();
        $('campus-main').innerHTML = waitingPage(route);
        $('campus-main').dataset.view = 'organizacion';
        setTitle(`${$('view-title')?.textContent ?? 'Campus'} · Campus`);
        return waitingReady();
    }
    if (!focus && refreshWorkspace()) return;
    // Una tarea abierta se pone al día sin perder lo que se está escribiendo.
    if (!focus && refreshTask()) { renderSidebar(library(), readRoute()); if (!backend) checkInbox(); return; }
    closeWorkspace();
    const items = library();
    const route = readRoute();
    followRoute(route);
    if (route.view === 'pasaporte' && !hasPassport()) { route.view = 'progreso'; history.replaceState(null, '', '#progress'); }
    // El inicio de una organización es otro que el del campus personal, y «Mis cursos» de su equipo solo tiene los que le asignó.
    const teamHome = route.view === 'inicio' && space() ? organizationHome : null;
    const teamPart = teamHome ?? (inTeam() ? { cursos: organizationCourses, tareas: organizationLessons }[route.view] : null);
    // Antes de dibujar: así el aviso de créditos o de un logro nuevo sale aunque la vista también los lea.
    checkCredits();
    announceBadges(items);
    const views = {
        inicio: teamHome ? () => teamHome.view(items, route) : homeView, cursos: coursesView, progreso: progressView, certificados: certificatesView, favoritos: favoritesView, perfil: profileView, creditos: creditsView, catalogo: catalogView, pagos: paymentsView,
        chat: () => chatView(route, tools), notificaciones: inboxView, ...Object.fromEntries(Object.entries(UNIVERSITY).map(([name, section]) => [name, () => section.view(items, route, tools)])),
        ...(teamPart === organizationCourses ? { cursos: () => organizationCourses.view(items, route) + extraCourses(items) } : teamPart === organizationLessons ? { tareas: () => UNIVERSITY.tareas.view(items, route, { before: organizationLessons.view(items, route) }) } : {})
    };
    const typed = route.view === 'perfil' ? readDrafts() : [];
    $('campus-main').innerHTML = route.view === 'curso' ? courseView(items, route.id, route.lesson) : hubTabs(route.view) + views[route.view](items, route.id) + startHere(items, route);
    restoreDrafts(typed);
    renderCrumbs(route);
    $('campus-main').dataset.view = route.view;
    const inClass = Boolean(document.querySelector('.workspace.aula'));
    document.body.classList.toggle('campus-aula', inClass);
    renderSidebar(items, route);
    setTitle(`${$('view-title')?.textContent ?? 'Campus'} · Campus`);
    if (route.view === 'inicio' && !teamHome) watchedSeconds(items).then((seconds) => { if ($('stat-watched')) $('stat-watched').textContent = clock(seconds); });
    if (route.view === 'curso') setupWorkspace(items, route);
    if (route.view === 'progreso') { const map = document.querySelector('.heatmap-wrap'); map.scrollLeft = map.scrollWidth; }
    // En Inicio solo hacen falta para el dato y los avisos: se piden una vez, o si un curso terminado espera el suyo.
    if (refresh && route.view === 'certificados') loadCompletion(toast);
    if (refresh && (route.view === 'certificados' || (route.view === 'inicio' && !teamHome && (!issued || certificateList(items).some(({ cert }) => !cert))))) refreshCertificates();
    if (route.view === 'favoritos') refreshFavoritePosts();
    if (['certificados', 'inicio'].includes(route.view)) paintDiplomas(diplomaData);
    if (route.view === 'chat') { chatReady(route, tools); callsReady(route); }
    if (route.view === 'notificaciones') inboxReady(route);
    if (!backend) checkInbox();
    if (teamPart !== teamHome) teamPart?.ready();
    (teamHome ?? UNIVERSITY[route.view])?.ready?.(items, route, tools);
    paintPhoneTop(route, sectionNames());
    const routeKey = location.hash.split('/').slice(0, 3).join('/');
    if (focus || (previousView !== null && previousView !== routeKey)) {
        $('view-title')?.setAttribute('tabindex', '-1');
        $('view-title')?.focus({ preventScroll: true });
        scrollTo({ top: 0 });
    }
    previousView = routeKey;
}

// Al abrir la página se espera a que app.js ponga el idioma elegido, para que los avisos salgan en ese idioma.
let languageReady = false;
document.addEventListener('solara:language', () => { languageReady = true; }, { once: true });
function whenLanguageReady(run) {
    if (languageReady) { run(); return; }
    let done = false;
    const once = () => { if (!done) { done = true; run(); } };
    document.addEventListener('solara:language', () => setTimeout(once, 0), { once: true });
    setTimeout(once, 2000);
}
// Créditos ganados (clases, cursos, perfil, racha u opinión): aviso breve y saldo al día, cuando la vista ya se dibujó.
const creditsToast = (earned) => setTimeout(() => whenLanguageReady(() => {
    if (directs()) return; // los créditos son de su campus personal
    const { html, title } = earnedToast(earned);
    if (popsUp('creditos') && !joinCredits(earned)) toast(html, { tone: 'credits', title });
    for (const chip of document.querySelectorAll('.campus-credits')) chip.outerHTML = creditsChip({ main: chip.id === 'campus-credits' });
    popCredits(earned);
}), 0);
const checkCredits = watchCredits(creditsToast);
setupCreditsUI((earned) => { render(); if (earned > 0) creditsToast(earned); });

// Varios logros a la vez salen en un solo aviso, para no tapar la pantalla.
function announceBadges(items = library()) {
    if (!hasPassport()) return; // se anotan y se avisan al volver al campus personal
    const { fresh } = badges(items);
    if (!fresh.length || !popsUp('creditos') || joinBadges(fresh)) return;
    whenLanguageReady(() => toast(`${esc(new Intl.ListFormat(lang()).format(fresh.map((badge) => t(badge.title))))}. <a href="#passport">${tr('Ver mi pasaporte', 'See my passport')}</a>`, {
        tone: 'badge', art: stampThumb(fresh[0]), title: fresh.length === 1 ? tr('Logro obtenido', 'Achievement earned') : tr(`Obtuviste ${fresh.length} logros`, `You earned ${fresh.length} achievements`)
    }));
}

// Antes de dibujar otra vista: guarda la nota que espera, el tiempo visto y la posición, y para la cuenta regresiva.
function closeWorkspace() {
    clearInterval(autoTimer);
    saveWaitingNote();
    flushWatch?.();
    flushWatch = null;
}

// Pone al día el aula abierta sin tocar el video, la pestaña elegida ni lo que se está escribiendo: al completar
// la clase, al terminar el video o cuando el avance cambia en otra pestaña o en otro dispositivo. La vista se
// dibuja en una plantilla, que no carga nada, y se copian solo las partes que cambiaron. Devuelve false si ya no
// es la misma clase o cambió el idioma: entonces hay que dibujarla entera.
function refreshWorkspace() {
    const root = document.querySelector('.workspace.aula');
    if (!root || root.dataset.hash !== location.hash || root.dataset.lang !== lang()) return false;
    const items = library();
    const draft = document.createElement('template');
    draft.innerHTML = courseView(items, root.dataset.course, Number(root.dataset.lesson));
    const next = draft.content.querySelector('.workspace.aula');
    if (next?.dataset.closed !== root.dataset.closed) return false;
    // Las duraciones ya leídas se conservan.
    for (const node of next.querySelectorAll('[data-lesson-duration]')) node.textContent = root.querySelector(`[data-lesson-duration="${node.dataset.lessonDuration}"]`)?.textContent ?? '';
    const focused = document.activeElement;
    for (const selector of ['.aula-progress', '#ws-complete', '.aula-user', '.ws-actions', '#outline-progress', '.ws-lessons', '.ws-loose', '#mark-list', '.ws-cert']) {
        const now = root.querySelector(selector);
        const then = next.querySelector(selector);
        if (!now || (now.className === then.className && now.innerHTML === then.innerHTML) || now.querySelector('.is-editing')) continue; // no se interrumpe a quien corrige una nota
        now.className = then.className;
        now.innerHTML = then.innerHTML;
    }
    $('ws-complete')?.setAttribute('aria-pressed', next.querySelector('#ws-complete').getAttribute('aria-pressed'));
    // Si lo que tenía el foco se volvió a dibujar, el foco sigue en lo mismo.
    if (focused && !focused.isConnected) {
        const same = focused.dataset.removeMark ? `[data-remove-mark="${focused.dataset.removeMark}"]` : focused.dataset.editMark ? `[data-edit-mark="${focused.dataset.editMark}"]` : focused.dataset.certificate ? '[data-certificate]'
            : focused.matches('.aula-step.is-next') ? '.aula-step.is-next' : `${focused.matches('.aula-step') ? '.ws-actions ' : ''}a[href="${focused.getAttribute('href')}"]`;
        root.querySelector(same)?.focus({ preventScroll: true });
    }
    $('mark-empty').hidden = $('mark-list').children.length > 0;
    updateMarkCount();
    paintFinish();
    $('ws-autoplay').checked = Boolean(readPrefs().autoplay);
    refreshNotes();
    checkCredits();
    if (!backend) checkInbox();
    renderSidebar(items, readRoute());
    setTitle(`${$('view-title').textContent} · Campus`);
    announceBadges(items);
    return true;
}

// Con servidor, el aula pide los certificados una vez por clase abierta y al completar el curso.
let certificatesAsked = false;
async function loadCertificate() {
    certificatesAsked = true;
    await refreshCertificates();
    refreshWorkspace();
    paintFinish({ failed: true }); // si ya llegó, no se nota: la ventana muestra el certificado
}

// Lo que se cuenta al completar una clase, junto y una sola vez: la ventana del curso terminado, la tarjeta del final del
// video (`ended`) o un aviso.
function announceLesson(id, { ended = false } = {}) {
    const after = library().find((entry) => entry.id === id);
    const finished = after.status === 'done';
    const cert = finished ? certificateOf(after) : null;
    if (finished && !cert && !examsLeft(id).length) loadCertificate();
    if (finished && celebrate(id)) {
        openFinish(id, { icon, items: library, opensText, diplomaData, certificateOf: (course) => { const item = library().find((entry) => entry.id === course); return item?.status === 'done' ? certificateOf(item) : null; } }, moment);
        moment.until = Infinity;
        moment.paint = () => { paintFinish(); if (ended) paintLessonEnd(moment); };
    } else if (ended) moment.paint = paintLessonEnd;
    else {
        // Con servidor el certificado tarda un momento: todavía no se dice que esté listo.
        const link = !finished || cert?.revoked ? '' : ` · <a href="#certificates">${cert ? tr('Tu certificado está listo', 'Your certificate is ready') : tr('Ver tu certificado', 'See your certificate')}</a>`;
        moment.paint = (won) => toast(`${[tr(`Llevas ${after.completed} de ${after.total}`, `${after.completed} of ${after.total} done`), earnedText(won)].filter(Boolean).join(' · ')}${link}`, { tone: 'done', key: 'lesson', title: tr('Clase completada', 'Lesson completed') });
    }
    moment.paint(moment);
}
let moment = null; // lo que se gana en este momento (campus-finish.js)

// La clase que debe empezar sola: la deja la cuenta regresiva del final y la usa la clase siguiente al abrirse.
let playOnOpen = '';

// Para la cuenta regresiva hacia la siguiente clase (el enlace para ir se queda).
function stopCountdown() {
    clearInterval(autoTimer);
    $('ws-countdown')?.remove();
}

function setupWorkspace(items, route) {
    const root = document.querySelector('.workspace');
    if (!root) return;
    const item = items.find((entry) => entry.id === root.dataset.course);
    const index = Number(root.dataset.lesson);
    const closed = root.dataset.closed === 'true';
    Object.assign(root.dataset, { hash: location.hash, lang: lang() });
    // Con servidor, los videos de las clases cerradas no se piden: su duración viene en el catálogo.
    const duration = (position) => (closed && backend ? item.course.durations?.[position] || null : videoDuration(lessonVideo(item.course, position)));
    const durations = Promise.all(item.course.lessons.map((_, position) => duration(position)));
    durations.then((values) => {
        for (const node of root.querySelectorAll('[data-lesson-duration]')) node.textContent = formatDuration(values[node.dataset.lessonDuration]) || '';
        if ($('ws-duration')) $('ws-duration').textContent = formatDuration(values[index]) || '';
        if ($('ws-total')) $('ws-total').textContent = formatDuration(values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0)) || '—';
    });
    $('ws-autoplay').addEventListener('change', (event) => {
        savePrefs({ autoplay: event.target.checked });
        if (!event.target.checked) stopCountdown();
    });
    setupTabs(root, route);
    if (closed) setupAula(root, { player: null });
    if (!closed) {
        setupLesson(root, item, index, route);
        setupCaptions(root, item.course, index, $('ws-player'));
        setupPractice(root, item.course, index, { seek: (seconds) => seekVideo($('ws-player'), seconds), leaveEnd: () => { stopCountdown(); $('ws-ended').hidden = true; } });
    }
    if (backend && !issued && !certificatesAsked) loadCertificate();
}

// Reproductor, notas con minuto y botón de completar de una clase abierta.
function setupLesson(root, item, index, route) {
    const player = $('ws-player');
    const prefs = readPrefs();
    store.write(lastKey, { course: item.id, lesson: index });
    const toggle = (value) => {
        const progress = readProgress();
        const key = `${item.id}:${index}`;
        const had = progress.has(key);
        const next = value ?? !had;
        if (next && !had) moment = startMoment(() => {}); // antes de guardar: los créditos pueden llegar en el acto
        if (next) progress.add(key); else progress.delete(key);
        saveProgress(progress);
        if (next !== had) recordLesson(item.id, index, next);
        return next && !had;
    };
    $('ws-complete').addEventListener('click', () => {
        const before = $('ws-complete').textContent;
        const added = toggle();
        refreshWorkspace();
        relay($('ws-complete')?.querySelector('span'), before.trim(), swapText);
        if (added) announceLesson(item.id);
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

    // Controles del aula: reproducir, barra de posición, sonido, nota en el minuto y pantalla completa.
    const stage = root.querySelector('.aula-stage');
    const seek = $('ws-seek');
    // Sobre el video: el final de la clase, o por qué no cargó.
    const message = $('ws-ended');
    const hideMessage = () => {
        stopCountdown();
        if (message.contains(document.activeElement)) $('ws-play').focus({ preventScroll: true });
        message.hidden = true;
    };
    // Vuelve a pedir un video que no cargó y sigue en el mismo minuto.
    const reload = ({ play = !player.paused } = {}) => {
        const at = player.currentTime;
        hideMessage();
        player.load();
        if (at > 0) player.addEventListener('loadedmetadata', () => { player.currentTime = at; }, { once: true });
        if (play) player.play().catch(() => {}); else showPlaying();
    };
    const playPause = () => {
        if (player.error) reload({ play: true });
        else if (player.paused) player.play().catch(() => {});
        else player.pause();
    };
    // Al salir del aula, el video que se quitó todavía avisa su pausa, o que terminó de cargar: sus controles ya no están.
    const showTime = () => {
        if (!player.isConnected) return;
        if (!player.paused || player.currentTime > 0) stage.dataset.started = 'true';
        const now = clock(player.currentTime);
        $('ws-time').textContent = now;
        $('ws-note-time').textContent = now;
        $('ws-status').textContent = `${player.paused ? tr('Pausado', 'Paused') : tr('Reproduciendo', 'Playing')} · ${now}`;
        if (!seek.matches(':active')) seek.value = player.currentTime;
        seek.style.setProperty('--fill', `${player.duration ? (player.currentTime / player.duration) * 100 : 0}%`);
        // El lector de pantalla dice el minuto, no el valor de la barra («3.4»).
        const spoken = `${now} ${tr('de', 'of')} ${clock(player.duration)}`;
        if (seek.getAttribute('aria-valuetext') !== spoken) seek.setAttribute('aria-valuetext', spoken);
    };
    const showPlaying = () => {
        if (!player.isConnected) return;
        const playing = !player.paused;
        stage.dataset.playing = String(playing);
        $('ws-play-icon').innerHTML = icon(playing ? 'pauseFill' : 'playFill');
        $('ws-play-label').textContent = playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play');
        // Mientras el video corre, el botón grande se quita: el foco pasa al de la barra.
        if (playing && document.activeElement === $('ws-big-play')) $('ws-play').focus({ preventScroll: true });
        $('ws-big-play').setAttribute('aria-label', playing ? tr('Pausar', 'Pause') : tr('Reproducir', 'Play'));
        showTime();
    };
    player.addEventListener('loadedmetadata', () => { if (!player.isConnected) return; seek.max = player.duration || 0; $('ws-length').textContent = clock(player.duration); showTime(); });
    player.addEventListener('timeupdate', showTime);
    player.addEventListener('seeked', showTime);
    player.addEventListener('play', showPlaying);
    player.addEventListener('pause', showPlaying);
    player.addEventListener('click', playPause);
    player.addEventListener('dblclick', () => $('ws-full').click());
    $('ws-big-play').addEventListener('click', playPause);
    $('ws-play').addEventListener('click', playPause);
    seek.addEventListener('input', () => { player.currentTime = Number(seek.value); showTime(); });
    // Con el teclado se avanza de 5 en 5 segundos: el paso de la barra (0,1 s) es para arrastrar.
    seek.addEventListener('keydown', (event) => {
        const seconds = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
        if (!seconds || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        player.currentTime = Math.min(Math.max(player.currentTime + seconds, 0), player.duration || 0);
        showTime();
    });
    $('ws-mute').addEventListener('click', (event) => {
        player.muted = !player.muted;
        event.currentTarget.setAttribute('aria-pressed', String(player.muted));
        event.currentTarget.innerHTML = icon(player.muted ? 'mute' : 'volume');
    });
    const resume = $('ws-resume');
    player.addEventListener('loadedmetadata', () => {
        const saved = readPosition(item.id, index);
        const target = route.time || (saved > 3 && saved < player.duration - 5 ? saved : 0);
        if (!target) return;
        player.currentTime = Math.min(target, Math.max(player.duration - 1, 0));
        resume.hidden = false;
        resume.innerHTML = `${route.time ? tr('Desde tu marca en', 'From your mark at') : tr('Seguimos donde quedaste:', 'Resuming where you left off:')} <strong>${clock(target)}</strong> <button class="link-btn" type="button" id="ws-restart">${tr('Empezar desde el inicio', 'Start from the beginning')}</button>`;
        resume.querySelector('#ws-restart').addEventListener('click', () => { player.currentTime = 0; resume.hidden = true; player.focus(); });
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
        // El foco pasa al aviso si estaba en el reproductor o en ninguna parte; a quien usa otro control (por
        // ejemplo, escribe en la libreta) no se le quita.
        const active = document.activeElement;
        const busy = active && !$('aula-player').contains(active) && active.matches('a, button, input, textarea, [role="tabpanel"]');
        // En pantalla completa no se vería el aviso, que está debajo del reproductor.
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        refreshWorkspace();
        clearInterval(autoTimer);
        const after = library().find((entry) => entry.id === item.id);
        const nextHref = lessonHref(item.id, index + 1);
        const finished = added && after.status === 'done';
        const countdown = autoplay && !isLast && !finished;
        message.hidden = false;
        delete message.dataset.kind;
        message.innerHTML = lessonEnd({ item: after, index, href: (position) => lessonHref(item.id, position), countdown, finished, extras: practiceInvite(item.course, index) + workInvite(item.id, index + 1) });
        if (added) announceLesson(item.id, { ended: true });
        if (finishOpen()) return;
        if (!busy) message.querySelector('a').focus();
        if (!countdown) return;
        let seconds = 5;
        autoTimer = setInterval(() => {
            seconds -= 1;
            if ($('ws-count')) $('ws-count').textContent = seconds;
            if (seconds > 0) return;
            stopCountdown();
            // A quien escribe, practica, lee la transcripción o tiene una ventana abierta no se le cambia la página: sigue con el enlace.
            if (document.activeElement?.matches('textarea, input[type="text"]') || document.activeElement?.closest('#ws-practica, #ws-texto') || document.querySelector('dialog[open]')) return;
            playOnOpen = nextHref;
            location.hash = nextHref;
        }, 1000);
        $('ws-cancel').addEventListener('click', () => {
            stopCountdown();
            message.querySelector('a')?.focus();
        });
    });
    // Volver a verla, o regresar a un minuto, cancela el paso a la siguiente.
    player.addEventListener('play', hideMessage);
    player.addEventListener('seeking', stopCountdown);
    player.addEventListener('error', async () => {
        const { html, retry } = await videoProblem(item.course, player.src);
        if (!player.isConnected || !player.error) return;
        message.hidden = false;
        message.dataset.kind = 'error';
        message.innerHTML = `<span>${html}</span>${retry ? ` <button class="btn btn-outline btn-small" type="button" id="ws-retry">${tr('Reintentar', 'Try again')}</button>` : ''}`;
        $('ws-retry')?.addEventListener('click', () => reload());
    });
    // Llegó aquí por la cuenta regresiva: empieza sola, si el navegador lo permite.
    if (playOnOpen === location.hash) player.play().catch(() => {});
    playOnOpen = '';

    // Notas con su minuto: el panel, la nota rápida y los puntos de la barra están en campus-aula.js.
    setupAula(root, { player, course: item.course, index, save: (text) => {
        const mark = addMark({ course: item.id, lesson: index, time: player.currentTime, text });
        $('mark-list').insertAdjacentHTML('beforeend', markItem(mark, item));
        const list = [...$('mark-list').children].sort((a, b) => Number(a.querySelector('[data-seek]').dataset.seek) - Number(b.querySelector('[data-seek]').dataset.seek));
        $('mark-list').append(...list);
        $('mark-empty').hidden = true;
        updateMarkCount();
        refreshWorkspace();
        showSaved(mark);
    } });

    $('ws-keys').addEventListener('click', () => $('keys-dialog').showModal());
}

// Pestañas de detalle (guía, transcripción, práctica y curso) con flechas del teclado.
function setupTabs(root, route) {
    const tablist = root.querySelector('.ws-tabs');
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const select = (tab, focus) => {
        for (const other of tabs) {
            const selected = other === tab;
            other.setAttribute('aria-selected', String(selected));
            other.tabIndex = selected ? 0 : -1;
            $(other.getAttribute('aria-controls')).hidden = !selected;
        }
        // En un celular las pestañas son una fila que se desliza: la elegida queda a la vista.
        if (tablist.scrollWidth > tablist.clientWidth) tablist.scrollTo({ left: tab.offsetLeft - tablist.offsetLeft - 16 });
        root.dispatchEvent(new CustomEvent('aula:panel', { detail: tab.getAttribute('aria-controls') }));
        if (focus) tab.focus();
    };
    // Las notas están en el panel de al lado; lo demás, en estas pestañas.
    root.selectTab = (panel) => (panel === 'ws-notas' ? pickTab('notes') : select($(`tab-${panel}`)));
    tablist.addEventListener('click', (event) => { const tab = event.target.closest('[role="tab"]'); if (tab) select(tab); });
    tablist.addEventListener('keydown', (event) => {
        const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
        const target = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        select(tabs[(target + tabs.length) % tabs.length], true);
    });
    root.addEventListener('click', (event) => {
        if (!event.target.closest('[data-write-exercise]')) return;
        root.selectTab('ws-notas');
        if (isPhone()) root.showSide?.(); // con el panel cerrado no se veía qué pasó
        $('ws-note')?.focus();
    });
    if (route.time) pickTab('notes');
}

function updateMarkCount() {
    const tab = $('tab-ws-notas');
    if (!tab) return;
    const total = $('mark-list').children.length;
    tab.querySelector('.tab-count')?.remove();
    if (total) tab.querySelector(':scope > span').insertAdjacentHTML('beforeend', ` <span class="tab-count">${total}</span>`);
    document.querySelector('.workspace').repaintMarks?.();
}

// Atajos de teclado: «/» abre el buscador; dentro de una clase, los del reproductor (también con el foco en la
// barra de posición, que no es un campo para escribir).
document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || (typing(event.target) && event.target.id !== 'ws-seek') || document.querySelector('dialog[open]')) return;
    if (event.key === '/') {
        event.preventDefault();
        openSearch(); // en el aula, encima de la clase
        return;
    }
    if (!document.querySelector('.workspace.aula')) return;
    if (event.key === '?') { event.preventDefault(); $('keys-dialog').showModal(); return; }
    // Sin reproductor (clases que todavía no abren) solo sirven los que no tienen que ver con el video.
    const player = $('ws-player');
    const onControl = event.target.closest('button, a, video');
    const playPause = () => $('ws-play')?.click();
    const skip = (seconds) => { if (player) player.currentTime = Math.min(Math.max(player.currentTime + seconds, 0), player.duration || 0); };
    const actions = {
        k: playPause,
        ' ': onControl ? null : playPause,
        j: () => skip(-10),
        l: () => skip(10),
        m: () => $('ws-complete')?.click(),
        n: () => { const next = document.querySelector('[data-step="next"]:not([aria-disabled])'); if (next) location.hash = next.getAttribute('href'); },
        p: () => { const prev = document.querySelector('[data-step="prev"]:not([aria-disabled])'); if (prev) location.hash = prev.getAttribute('href'); },
        f: () => $('ws-full')?.click(),
        c: $('ws-captions') ? () => $('ws-captions').click() : null,
        t: () => document.querySelector('.workspace').theater?.(),
        b: () => document.querySelector('.workspace').note()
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
    if (player.getBoundingClientRect().top < 0) scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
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
    (focusTarget ?? $('mark-text') ?? $('ws-note') ?? $('notes-q'))?.focus();
    refreshWorkspace();
    toast(tr('Marca borrada.', 'Mark deleted.'));
});

setupMarkEditing({ changed: () => { if (!refreshWorkspace()) document.querySelector('.workspace')?.repaintMarks?.(); } });

// Meta semanal.
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-goal]');
    if (!button) return;
    const before = $('goal-value').textContent;
    saveGoal(readGoal() + Number(button.dataset.goal));
    render();
    relay($('goal-value'), before, swapText);
    (document.querySelector(`[data-goal="${button.dataset.goal}"]:not([disabled])`) ?? document.querySelector('[data-goal]:not([disabled])'))?.focus();
});

// Guardar o quitar un curso del catálogo.
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-save]');
    if (!button) return;
    const id = button.dataset.save;
    const saved = toggleSaved(id);
    const title = courseText(findCourse(id)).title;
    const before = button.textContent;
    render();
    const now = document.querySelector(`[data-save="${id}"]`);
    relay(now, before, swapText);
    (now ?? $('view-title'))?.focus();
    toast(saved ? `${tr('Guardaste', 'You saved')} «${esc(title)}». <a href="#courses">${tr('Ver guardados', 'View saved')}</a>` : `${tr('Quitaste', 'You removed')} «${esc(title)}» ${tr('de guardados.', 'from saved.')}`);
});

// Borrar la actividad del campus.
document.addEventListener('click', async (event) => {
    if (!event.target.closest('#activity-reset')) return;
    const sure = await ask({
        icon: 'delete', title: tr('¿Borrar tu actividad?', 'Clear your activity?'),
        text: backend ? tr('Se borran tu racha, historial, posiciones de video y logros en todos tus dispositivos. Tu progreso y tus notas se quedan.', 'Your streak, history, video positions and achievements are cleared on all your devices. Your progress and notes stay.')
            : tr('Se borran tu racha, historial, posiciones de video y logros de este navegador. Tu progreso y tus notas se quedan.', 'Your streak, history, video positions and achievements in this browser are cleared. Your progress and notes stay.'),
        options: [{ value: true, label: tr('Borrar actividad', 'Clear activity'), tone: 'danger' }]
    });
    if (!sure) return;
    clearActivity();
    render();
    toast(tr('Actividad borrada.', 'Activity cleared.'));
});

// Mapa de «Días de estudio»: se recorre con las flechas o tocando un día, y el detalle se lee debajo. Es una sola
// parada de teclado: la del último día elegido (al principio, hoy).
document.addEventListener('focusin', (event) => {
    const day = event.target.closest('.heatmap .heat');
    if (!day) return;
    for (const other of document.querySelectorAll('.heatmap .heat')) other.tabIndex = other === day ? 0 : -1;
    $('heat-detail').textContent = day.getAttribute('aria-label');
});
document.addEventListener('keydown', (event) => {
    const day = event.target.closest?.('.heatmap .heat');
    if (!day) return;
    const days = [...document.querySelectorAll('.heatmap .heat[data-future="false"]')];
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    const next = event.key === 'Home' ? days[0] : event.key === 'End' ? days.at(-1) : step ? days[days.indexOf(day) + step] : null;
    if (!step && !next) return;
    event.preventDefault();
    next?.focus();
});

// Perfil: lo escrito y sin guardar. `drafts` guarda el id de cada formulario con cambios: si la vista se vuelve a
// dibujar (otro idioma, datos que llegan de la cuenta o el guardado de otro formulario), sus campos se conservan,
// y antes de salir se pregunta.
const drafts = new Set();
const unsaved = () => unsavedForms(drafts);
const draftFields = (form) => [...form.elements].filter((input) => input.matches('select, textarea, input:not([type="file"])'));
const readDrafts = () => [...drafts].map((id) => $(id)).filter(Boolean).map((form) => ({ id: form.id, photo: pendingPhoto, values: draftFields(form).map(({ value, checked }) => ({ value, checked })) }));
function restoreDrafts(list) {
    for (const { id, photo, values } of list) {
        const form = $(id);
        if (!form) { drafts.delete(id); continue; }
        draftFields(form).forEach((input, index) => { if (input.type === 'radio' || input.type === 'checkbox') input.checked = values[index].checked; else input.value = values[index].value; });
        if (id === 'profile-form') pendingPhoto = photo;
        // Pone al día la vista previa, los contadores y el aviso de «cambios sin guardar».
        form.dispatchEvent(new Event('input', { bubbles: true }));
    }
}
// true = se puede salir. Ofrece guardar, salvo si hay una contraseña a medias: esa se cambia en su formulario. `plan`: el plan de
// estudio sin guardar, que solo se pierde al salir del campus (entre secciones se conserva).
async function leaveDrafts(plan = planDraft.get()) {
    if (!unsaved().length && !plan) return true;
    const answer = await askUnsaved({
        text: !plan ? tr('Cambiaste tu perfil y todavía no lo guardas. Si sales ahora, se pierde lo que escribiste.', 'You changed your profile and have not saved it yet. If you leave now, you will lose what you wrote.')
            : unsaved().length ? tr('Cambiaste tu perfil y tu plan de estudio, y todavía no los guardas. Si sales ahora, se pierde lo que cambiaste.', 'You changed your profile and your study plan and have not saved them yet. If you leave now, you will lose your changes.')
            : tr('Cambiaste tu plan de estudio y todavía no lo guardas. Si sales ahora, se pierde.', 'You changed your study plan and have not saved it yet. If you leave now, you will lose it.'),
        save: !unsaved().includes('password-form') && plan?.days.length !== 0
    }, tr);
    if (answer === 'leave') { drafts.clear(); if (plan) planDraft.set(null); }
    // Cada formulario se busca al llegar su turno: guardar uno vuelve a dibujar el perfil.
    if (answer === 'save') {
        for (const id of unsaved()) await submitAndWait($(id));
        if (plan && !planDraft.save(plan)) toast(tr('Este navegador no pudo guardar el plan. Revisa que permita guardar datos del sitio.', 'This browser could not save the plan. Check that it allows this site to store data.'), { tone: 'error' });
    }
    return answer !== null && !unsaved().length && !(plan && planDraft.get());
}
setupAccountUI({ drafts, redraw: render, toast });
setupAccountMenu();

// Perfil: vista previa en vivo, contador, validación y guardado.
const profileChecks = {
    'profile-email': (email) => (!email ? tr('Escribe un correo.', 'Enter an email.') : validEmail(email) ? '' : tr('Revisa el correo: debe verse como nombre@dominio.com.', 'Check the email: it should look like name@domain.com.')),
    'profile-goal': (goal) => (Number.isInteger(Number(goal)) && goal >= 1 && goal <= 14 ? '' : tr('Usa un número entero entre 1 y 14.', 'Use a whole number from 1 to 14.'))
};
const profileProblem = (input) => profileChecks[input.id]?.(input.value.trim()) ?? '';
function showProfileProblem(input, text) {
    const box = $(`${input.id}-error`);
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    input.setAttribute('aria-describedby', [`${input.id}-hint`, text ? box.id : ''].filter(Boolean).join(' '));
    box.hidden = !text;
    box.textContent = text;
}
// Revisa todo al guardar y devuelve el primer campo con error.
function profileErrors() {
    const fields = Object.keys(profileChecks).map($);
    for (const input of fields) showProfileProblem(input, profileProblem(input));
    return fields.find((input) => input.hasAttribute('aria-invalid'));
}
const FOLIO_HELP = () => tr('Escribe el folio como aparece en el certificado, por ejemplo SFS-7K3Q-X9M2.', 'Enter the number as printed on the certificate, for example SFS-7K3Q-X9M2.');
function showFolioProblem(input, text) {
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    $('verify-msg').textContent = text;
    $('verify-msg').classList.toggle('is-error', Boolean(text));
}
checkOnLeave(document, (input) => (input.id === 'verify-code' && !normalizeFolio(input.value) ? FOLIO_HELP() : profileProblem(input)), (input, text) => (input.id === 'verify-code' ? showFolioProblem : showProfileProblem)(input, text));
document.addEventListener('input', ({ target }) => { if (target.matches('#verify-code[aria-invalid]')) showFolioProblem(target, ''); });
function refreshPreview(form) {
    const name = form.elements.name.value.trim() || t(demoAccount.name);
    $('profile-preview-name').textContent = name;
    $('profile-preview-role').textContent = form.elements.role.value.trim() || tr('Sin descripción', 'No description');
    $('profile-photo-drop').innerHTML = avatarMarkup({ name, color: form.elements.color.value, photo: currentPhoto(), extra: 'is-large' });
    for (const node of document.querySelectorAll('.color-swatch > span[aria-hidden]')) node.textContent = initials(name);
    $('profile-photo-remove').hidden = !currentPhoto();
    $('profile-photo-pick').textContent = currentPhoto() ? tr('Cambiar foto', 'Change photo') : tr('Subir foto', 'Upload photo');
}
// Avisa solo si algo quedó distinto de lo guardado: si se vuelve a dejar como estaba, no hay nada que guardar.
function markProfileDirty() {
    if (!formChanged($('profile-form')) && (currentPhoto() || '') === (readProfile().photo || '')) {
        drafts.delete('profile-form');
        $('profile-discard').disabled = true;
        $('profile-status').textContent = $('profile-status').dataset.saved;
        return;
    }
    drafts.add('profile-form');
    $('profile-discard').disabled = false;
    $('profile-status').textContent = tr('Tienes cambios sin guardar.', 'You have unsaved changes.');
    // En el celular aparece la barra de guardar: si tapa el campo en el que se escribe, la página se acomoda.
    const field = isPhone() && document.activeElement?.closest('#profile-form :is(input, select, textarea)');
    if (field && field.getBoundingClientRect().bottom > $('profile-save').parentElement.getBoundingClientRect().top) field.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('input', (event) => {
    const form = event.target.closest('#profile-form');
    if (!form || event.target.type === 'file') return;
    refreshPreview(form);
    $('profile-bio-count').textContent = form.elements.bio.value.length;
    markProfileDirty();
    if (event.target.matches('[aria-invalid]')) showProfileProblem(event.target, profileProblem(event.target));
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
    const wrong = profileErrors();
    if (wrong) {
        $('profile-status').textContent = tr('No se guardó: revisa los campos marcados.', 'Not saved: check the highlighted fields.');
        wrong.focus();
        shake(wrong);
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
    // Si no se pudo guardar (por ejemplo, el navegador se quedó sin espacio), lo escrito sigue en el formulario.
    if (saved) drafts.delete('profile-form');
    render();
    $('profile-save')?.focus();
    toast(saved ? tr('Perfil guardado.', 'Profile saved.') : tr('No se pudo guardar el perfil en este navegador.', 'The profile could not be saved in this browser.'), { tone: saved ? 'done' : 'error' });
});
document.addEventListener('click', (event) => {
    if (event.target.closest('#profile-discard')) {
        drafts.delete('profile-form');
        render();
        $('profile-save')?.focus();
        toast(tr('Cambios descartados.', 'Changes discarded.'));
    }
});
// Avisa antes de salir del perfil con cambios sin guardar. Si se cierra o se recarga la pestaña, solo puede preguntar el navegador.
guardLinks(() => unsaved().length > 0 || Boolean(planDraft.get()), () => leaveDrafts());
addEventListener('beforeunload', (event) => {
    if (unsaved().length || planDraft.get()) event.preventDefault();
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
    const value = (card) => Number(card.dataset[{ progress: 'percent', recent: 'recent' }[by] ?? 'order']);
    grid.append(...[...grid.children].sort((a, b) => (by === 'title' ? a.dataset.title.localeCompare(b.dataset.title, lang()) : value(b) - value(a))));
});

// Certificado de finalización (vista previa imprimible; en la demostración va marcada como tal). Si el servidor
// todavía no lo emitió, porque la última clase se acaba de completar, se espera un momento y se abre.
async function openCertificate(id) {
    if (backend && !certificateOf({ id })) {
        const here = location.hash;
        await refreshCertificates({ tries: 3 });
        if (location.hash !== here) return;
        refreshWorkspace();
    }
    const cert = certificateOf({ id });
    if (!cert) {
        toast(certStatus === 'failed' ? tr('No pudimos consultar tu certificado. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t check your certificate. Check your connection and try again.')
            : tr('Todavía estamos emitiendo tu certificado. Vuelve a intentarlo en unos minutos.', 'We are still issuing your certificate. Try again in a few minutes.'));
        return;
    }
    if (cert.revoked) {
        toast(tr('Este certificado fue anulado y ya no es válido.', 'This certificate was revoked and is no longer valid.'));
        return;
    }
    await openDiploma(diplomaData, id, { icon, toast });
}
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-certificate], [data-certificate-pdf], [data-certificate-share]');
    if (!button || button.getAttribute('aria-busy') === 'true') return;
    const { certificate, certificatePdf, certificateShare } = button.dataset;
    if (certificatePdf) {
        const list = certificateList(library()).filter(({ id, cert }) => cert && !cert.revoked && (certificatePdf === 'todos' || id === certificatePdf)).map(({ id }) => diplomaData(id));
        await making(button, list.length > 1 ? tr(`Dibujando ${list.length} certificados…`, `Drawing ${list.length} certificates…`) : pdfText(), () => downloadDiplomas(list, toast), toast);
        return;
    }
    // Los otros dos abren una ventana: el botón no se apaga, para que el foco vuelva a él al cerrarla.
    button.classList.add('is-working');
    button.setAttribute('aria-busy', 'true');
    try {
        if (certificateShare) await (await import('./certificate-card.js')).shareCertificate(diplomaData(certificateShare), { icon, toast, tr, esc });
        else await openCertificate(certificate);
    } catch {
        toast(tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'), { tone: 'error' });
    } finally { button.removeAttribute('aria-busy'); button.classList.remove('is-working'); }
});
// Tarjeta de progreso como imagen (para redes o para guardarla).
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-progress-image]');
    if (button) await making(button, imageText(), async () => {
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
        const result = await shareOrDownload(canvas, name, { share: button.dataset.progressImage === 'share', text: tr('Mi progreso en Solara', 'My progress at Solara') });
        if (result === 'downloaded') toast(tr('Imagen descargada.', 'Image downloaded.'), { tone: 'done' });
    }, toast, tr('No se pudo crear la imagen. Vuelve a intentarlo.', 'The image could not be created. Please try again.'));
});

// Copiar el enlace de verificación y el verificador de folios.
document.addEventListener('click', async (event) => {
    const copy = event.target.closest('[data-copy-verify]');
    if (copy) {
        try {
            await navigator.clipboard.writeText(copy.dataset.copyVerify);
            toast(tr('Enlace de verificación copiado.', 'Verification link copied.'), { tone: 'done' });
            const label = copy.querySelector('[data-label]');
            const before = label.textContent;
            const copied = tr('Enlace copiado', 'Link copied');
            if (before !== copied) { swapText(label, copied); setTimeout(() => swapText(label, before), 2500); }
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
        showFolioProblem($('verify-code'), FOLIO_HELP());
        $('verify-code').focus();
        shake($('verify-code'));
        return;
    }
    location.assign(verifyUrl(folio));
});
for (const id of ['certificate', 'keys']) {
    $(`${id}-close`).addEventListener('click', () => $(`${id}-dialog`).close());
    $(`${id}-dialog`).addEventListener('click', (event) => { if (event.target === $(`${id}-dialog`)) $(`${id}-dialog`).close(); });
}

// Buscador del campus (campus-search.js): lo que necesita de aquí.
setupSearch({
    items: () => library(), icon, lessonHref, courseHref: catalogHref, notes: readNotes, marks: readMarks, clock,
    orders: () => [...new Set(paymentRows().map((row) => row.order))].map((order) => {
        const rows = paymentRows().filter((row) => row.order === order);
        const title = rows.map((row) => courseName(row.course)).join(', ');
        return { order, title, meta: `${title} · ${money(sumRows(rows))}` };
    }),
    openCatalog(text) {
        catalogState = { q: text, school: '', level: '', available: false };
        if (location.hash === '#catalog') render(); else location.hash = '#catalog';
    }
});
setupSideMenu();

// Barra lateral en móvil: se abre como panel (en el celular, a pantalla completa) y se cierra con Escape, el fondo o al navegar.
const menuButtons = [...document.querySelectorAll('[aria-controls="campus-side"]')];
let menuOpener = null;
const setMenu = (open) => {
    for (const button of menuButtons) button.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('campus-menu-open', open);
    $('campus-backdrop').hidden = !open || isPhone();
    holdPage(open);
    if (open) ((isPhone() && $('campus-side-title')) || $('campus-side').querySelector('a'))?.focus();
};
const focusMenu = () => { const shown = (button) => button?.getClientRects().length; (shown(menuOpener) ? menuOpener : menuButtons.find(shown) ?? $('campus-menu')).focus(); };
for (const button of menuButtons) button.addEventListener('click', () => { menuOpener = button; setMenu(button.getAttribute('aria-expanded') !== 'true'); });
$('campus-backdrop').addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('campus-menu-open') && !document.querySelector('dialog[open]')) { setMenu(false); focusMenu(); }
});
// Al pasar a medida de celular o dejar de tenerla (al girar la pantalla), solo Inicio cambia de orden.
setupPhone({ setMenu, focusMenu, resized: () => { if (!getSession()) return; if ($('campus-main').dataset.view === 'inicio') render({ refresh: false }); else paintPhoneTop(readRoute(), sectionNames()); } });
// El alto del encabezado (con la letra grande o en el celular ocupa dos renglones), para que los avisos salgan debajo.
new ResizeObserver(([entry]) => {
    const { height } = entry.target.getBoundingClientRect();
    if (height) document.documentElement.style.setProperty('--campus-top-h', `${Math.round(height)}px`);
}).observe(document.querySelector('.campus-top'));
// El número del chat en el menú.
function paintChatCount() {
    const total = account.chatUnread || 0;
    for (const node of document.querySelectorAll('[data-chat-count]')) { node.hidden = !total; node.textContent = total > 9 ? '9+' : total; }
    for (const node of document.querySelectorAll('[data-chat-note]')) node.textContent = total ? tr(`, ${total} sin leer`, `, ${total} unread`) : '';
}
addEventListener('solara:chat', paintChatCount);
onLanguage(paintChatCount);
paintChatCount();

// La sesión solo se da por cerrada cuando el servidor lo confirma: si falla, se dice y la persona sigue aquí.
$('campus-logout').addEventListener('click', async () => {
    const [written, plan] = [[...drafts], planDraft.get()];
    if (leaving || !(await leaveDrafts())) return;
    leaving = true;
    try {
        if (await endSession()) { location.href = './login.html'; return; }
    } catch (error) {
        toast(esc(error.message), { tone: 'error' });
    }
    leaving = false;
    for (const id of written) drafts.add(id);
    if (plan) planDraft.set(plan);
});

// Al salir, cambiar de pestaña o cerrar la sesión se guarda la nota que espera, el tiempo visto y la posición.
const saveOnLeave = () => { saveWaitingNote(); flushWatch?.(); };
onLeave(saveOnLeave);
document.addEventListener('click', (event) => { if (event.target.closest('#campus-logout')) saveOnLeave(); }, true);
addEventListener('hashchange', async () => {
    setMenu(false);
    // Al salir del perfil con cambios sin guardar se pregunta. Mientras tanto la dirección sigue siendo la del perfil, que es
    // lo que se ve; si la persona acepta, se va adonde iba.
    if (unsaved().length && $('campus-main').dataset.view === 'perfil' && readRoute().view !== 'perfil') {
        const target = location.hash;
        history.replaceState(null, '', '#profile');
        if (await leaveDrafts(null)) location.hash = target;
        return;
    }
    certRun += 1;
    certificatesAsked = false;
    render();
});
// Lo que cambia en otra pestaña. La posición del video y las preferencias solo se ven en el aula.
addEventListener('storage', ({ key }) => {
    if ([keys.positions, keys.prefs].includes(key)) refreshWorkspace();
    if (key === 'solara-demo-session') render();
    if ([progressKey, keys.saved, keys.goal, keys.marks, profileKey].includes(key)) refreshSection();
});

// ── Guardado en la cuenta (con servidor) ───────────────────────────────────────────────────
// campus-sync.js avisa cómo va el envío. Sin conexión, con la sesión vencida o si la cuenta no aceptó un cambio, el
// aviso se queda a la vista (también en el aula); «guardado» solo sale un momento, después de un problema.
let syncState = 'saved';
let syncReason = ''; // por qué no se aceptó el cambio (viene listo para mostrar)
let syncTimer = null;
function showSync() {
    const box = $('campus-sync');
    // Recién publicado, el navegador puede tener guardada por unos minutos la página anterior, sin este aviso.
    if (!box) return;
    box.dataset.state = syncState;
    const text = {
        offline: tr('Sin conexión. Lo que hagas queda en este navegador y se guarda en tu cuenta cuando vuelva.', 'You are offline. What you do stays in this browser and is saved to your account once you are back.'),
        expired: `${tr('Tu sesión venció. Entra de nuevo para guardar tus cambios en tu cuenta.', 'Your session expired. Sign in again to save your changes to your account.')} <a href="${esc(signInHref())}">${tr('Iniciar sesión', 'Sign in')}</a>`,
        rejected: `${tr('Tu cuenta no aceptó un cambio, que por ahora sigue solo en este navegador.', 'Your account did not accept a change, so for now it is only in this browser.')} ${esc(syncReason)}`,
        outdated: `${tr('Las clases de un curso cambiaron de orden mientras tenías esta página abierta, y lo último que marcaste en él no se guardó.', 'The lessons in one of your courses changed order while this page was open, and what you last marked in it was not saved.')} <a href="" data-reload>${tr('Volver a cargar la página', 'Reload the page')}</a>`,
        back: tr('Cambios guardados en tu cuenta.', 'Changes saved to your account.')
    }[syncState];
    box.innerHTML = text ? `<p>${text}</p>` : '';
    syncRoom();
}
// Mientras está a la vista, los demás avisos salen encima y la caja del chat le deja su lugar (--campus-sync-h).
const syncRoom = () => { const height = $('campus-sync')?.offsetHeight ?? 0; document.body.style.setProperty('--campus-sync-h', height ? `${height + 8}px` : '0px'); };
addEventListener('resize', syncRoom);
addEventListener('solara:sync', ({ detail }) => {
    const problem = ['offline', 'expired', 'rejected'].includes(syncState);
    // Con el orden de clases viejo no hay nada que seguir contando: hay que volver a cargar.
    if (detail.state === 'saving' || syncState === 'outdated') return;
    const next = detail.state === 'saved' ? (problem ? 'back' : syncState) : detail.state;
    const reason = next === 'rejected' ? detail.message ?? '' : '';
    if (next === syncState && reason === syncReason) return;
    // Volvió a entrar: los certificados que no se pudieron consultar se piden otra vez.
    if (syncState === 'expired' && certStatus === 'failed') refreshCertificates();
    syncState = next;
    syncReason = reason;
    clearTimeout(syncTimer);
    if (next === 'back') syncTimer = setTimeout(() => { syncState = 'saved'; showSync(); }, 4000);
    showSync();
});
// El enlace lleva a la sección que está abierta al pulsarlo, no a la de cuando salió el aviso.
$('campus-sync')?.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link?.matches('[data-reload]')) { event.preventDefault(); location.reload(); } else if (link) link.href = signInHref();
});

// Cambios que llegaron de otro dispositivo o del servidor (progreso, notas, matrículas, compras). Se redibuja la
// sección abierta (el aula se pone al día sin cortar el video). Mientras se escribe solo cambia la barra lateral.
function refreshSection() {
    if (!getSession()) return;
    const route = readRoute();
    if (!$('account-problem') && route.view !== 'curso' && (typing(document.activeElement) || document.querySelector('dialog[open]:not(#campus-inbox)'))) renderSidebar(library(), route);
    else render();
}
addEventListener('solara:state', refreshSection);
addEventListener('solara:account', refreshSection);
// Se calificó un examen (o llegó la lista): lo que dice si falta alguno para el certificado se pone al día. Al llegar la lista,
// campus-assignments.js ya redibuja el inicio y el aula.
let examsKnown;
onWork(({ id }) => {
    if (id !== null || work.phase !== 'ready' || !getSession()) return;
    const now = library().flatMap((item) => examsLeft(item.id).map((exam) => exam.id)).join();
    const before = examsKnown;
    examsKnown = now;
    if (before === undefined ? now && document.querySelector('.campus-cert') : now !== before && document.querySelector('.campus-home, .workspace.aula, .campus-cert')) refreshSection();
});

// Con «Atrás», el navegador puede devolver esta página tal como quedó aunque la sesión ya se haya cerrado: solo en ese
// caso se vuelve a cargar. Con servidor lo revisa backend.js, que también sabe si entró otra persona.
addEventListener('pageshow', (event) => { if (event.persisted && !backend && !getSession()) location.reload(); });

setupInbox({ ...tools, inboxChanged: () => paintNews() });

onLanguage(() => { render(); showSync(); });
