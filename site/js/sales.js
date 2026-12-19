// Portada: datos reales del hero (clases y minutos de video de la ruta «Primeros pasos en el
// campo»), preguntas frecuentes, «Para organizaciones» (próximamente) y el formulario
// «Escríbenos». Las tarjetas de cursos y su filtro por nivel los dibuja app.js; los artículos del
// blog, editorial.js. Cada curso se paga por separado: no hay membresías ni «acceso anual».
import { findPath, findCourse, salesPage, testimonials } from './data.js';
import { feedbackForm } from './feedback.js';
import { $, tr, t, esc, lessonVideo, videoDuration, onLanguage } from './ui.js';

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

// «Para organizaciones»: la línea institucional todavía no existe. Al tocarla solo se avisa.
const soonNote = $('agreements-note');
$('agreements-soon').addEventListener('click', () => {
    soonNote.textContent = tr('La capacitación de equipos y el diseño de programas para organizaciones llegan pronto. Mientras tanto, escríbenos más abajo y te contamos.', 'Staff training and program design for organizations are coming soon. Meanwhile, write to us below and we will tell you more.');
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

// «Oportunidades y experiencias»: títulos con palabras resaltadas (<em>) en el idioma elegido.
function renderExperiences() {
    $('experiences-motto').innerHTML = tr('Aprende.<br>Vive.<br>Crece.', 'Learn.<br>Experience.<br>Grow.');
    $('experiences-title').innerHTML = tr('<em>Aprende</em> habilidades reales <em>con</em> experiencias <em>prácticas.</em>', '<em>Learn</em> real-world skills <em>through</em> hands-on <em>experiences.</em>');
    $('experiences-heading').innerHTML = tr('Nuestras <em>oportunidades</em> <span>y <em>experiencias</em> educativas</span>', 'Our educational <em>opportunities</em> <span>and <em>experiences</em></span>');
}

// Testimonios: uno a la vez, con «anterior» y «siguiente». Son de ejemplo: la etiqueta lo dice.
let testimonialIndex = 0;
const initials = (text) => text.split(/\s+/).filter((word) => word.length > 2).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
function renderTestimonial() {
    const box = $('testimonial');
    if (!box || !testimonials.length) return;
    const item = testimonials[testimonialIndex];
    const total = String(testimonials.length).padStart(2, '0');
    box.innerHTML = `
        <div class="home-quote-side"><span class="home-quote-mark" aria-hidden="true">“</span><span class="home-quote-badge">${tr('Ejemplo', 'Example')}</span></div>
        <figure class="home-quote-main">
            <blockquote><p>${esc(t(item.quote))}</p></blockquote>
            <div class="home-quotes-rule is-short" aria-hidden="true"></div>
            <figcaption class="home-quote-foot">
                <span class="home-quote-person"><span class="home-quote-avatar" aria-hidden="true">${esc(initials(t(item.role)))}</span><span><strong>${esc(t(item.role))}</strong><small>${esc(t(item.context))}</small></span></span>
                <span class="home-quote-controls">
                    <span class="home-quote-count">${String(testimonialIndex + 1).padStart(2, '0')} / ${total}</span>
                    <button class="home-quote-btn" type="button" data-step="-1" aria-label="${tr('Testimonio anterior', 'Previous testimonial')}"><span aria-hidden="true">←</span></button>
                    <button class="home-quote-btn is-next" type="button" data-step="1" aria-label="${tr('Siguiente testimonio', 'Next testimonial')}"><span aria-hidden="true">→</span></button>
                </span>
            </figcaption>
        </figure>`;
}
$('testimonial')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-step]');
    if (!button) return;
    testimonialIndex = (testimonialIndex + Number(button.dataset.step) + testimonials.length) % testimonials.length;
    renderTestimonial();
    $('testimonial').querySelector(`[data-step="${button.dataset.step}"]`)?.focus();
});

onLanguage(() => {
    renderFacts();
    renderExperiences();
    renderTestimonial();
    if (soonNote.textContent) soonNote.textContent = '';
    $('home-feedback').innerHTML = feedbackForm('home');
    translateAlt();
});
durations.then((values) => { totalSeconds = seconds(values); renderFacts(); });
