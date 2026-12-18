// Portada: datos reales del hero (clases y minutos de video de la ruta «Primeros pasos en el
// campo»), preguntas frecuentes, «Convenios universitarios» (próximamente) y el formulario
// «Escríbenos». Las tarjetas de cursos y su filtro por nivel los dibuja app.js; los artículos del
// blog, editorial.js. Cada curso se paga por separado: no hay membresías ni «acceso anual».
import { findPath, findCourse, salesPage } from './data.js';
import { feedbackForm } from './feedback.js';
import { $, tr, lessonVideo, videoDuration, onLanguage } from './ui.js';

const path = findPath(salesPage.path);
const courses = path.courses.map(findCourse).filter(Boolean);
const lessonCount = courses.reduce((sum, course) => sum + course.lessons.length, 0);
const durations = Promise.all(courses.flatMap((course) => course.lessons.map((_, index) => videoDuration(lessonVideo(course, index)))));
const seconds = (list) => list.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);

// Duración total en palabras: «48 min» o «1 h 12 min».
function minutesText(total) {
    if (!total) return '—';
    const minutes = Math.max(1, Math.round(total / 60));
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;
}

let totalSeconds = 0;
function renderFacts() {
    for (const node of document.querySelectorAll('[data-lesson-count]')) node.textContent = lessonCount;
    for (const node of document.querySelectorAll('[data-total-duration]')) node.textContent = minutesText(totalSeconds);
}

// Preguntas: una sola abierta a la vez para que la lista no se alargue de golpe.
const faq = $('faq');
faq.addEventListener('toggle', (event) => {
    if (!event.target.open) return;
    for (const other of faq.querySelectorAll('details[open]')) if (other !== event.target) other.open = false;
}, true);

// «Convenios universitarios»: función que todavía no existe. Al tocarla solo se avisa.
const soonNote = $('agreements-note');
$('agreements-soon').addEventListener('click', () => {
    soonNote.textContent = tr('Los convenios universitarios llegan pronto. Mientras tanto, escríbenos más abajo y te contamos.', 'University agreements are coming soon. Meanwhile, write to us below and we will tell you more.');
});

// Cabecera: se marca al hacer scroll.
const header = $('sales-header');
addEventListener('scroll', () => { header.dataset.scrolled = String(scrollY > 8); }, { passive: true });

// Texto alternativo en inglés (app.js traduce textos, etiquetas y marcadores de posición).
function translateAlt() {
    for (const image of document.querySelectorAll('[data-en-alt]')) {
        image.dataset.esAlt ??= image.alt;
        image.alt = tr(image.dataset.esAlt, image.dataset.enAlt);
    }
}

onLanguage(() => {
    renderFacts();
    if (soonNote.textContent) soonNote.textContent = '';
    $('home-feedback').innerHTML = feedbackForm('home');
    translateAlt();
});
durations.then((values) => { totalSeconds = seconds(values); renderFacts(); });
