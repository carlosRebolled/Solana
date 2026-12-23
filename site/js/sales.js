// Portada: datos reales del hero (clases y minutos de video de la ruta «Primeros pasos en el
// campo»), preguntas frecuentes, «Para organizaciones» (próximamente) y el formulario
// «Escríbenos». Las tarjetas de cursos y su filtro por nivel los dibuja app.js; los artículos del
// blog, editorial.js. Cada curso se paga por separado: no hay membresías ni «acceso anual».
import { findPath, findCourse, salesPage, testimonials } from './data.js';
import { feedbackForm, drawFeedback } from './feedback.js';
import { $, tr, t, esc, lessonVideo, videoDuration, onLanguage } from './ui.js';
import { showPhoto } from './photos.js';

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

// Cabecera: se marca al hacer scroll.
const header = $('sales-header');
addEventListener('scroll', () => { header.dataset.scrolled = String(scrollY > 8); }, { passive: true });

// «Oportunidades y experiencias»: títulos con palabras resaltadas (<em>) en el idioma elegido.
function renderExperiences() {
    $('experiences-motto').innerHTML = tr('Aprende.<br>Vive.<br>Crece.', 'Learn.<br>Experience.<br>Grow.');
    $('experiences-title').innerHTML = tr('<em>Aprende</em> habilidades reales <em>con</em> experiencias <em>prácticas.</em>', '<em>Learn</em> real-world skills <em>through</em> hands-on <em>experiences.</em>');
    $('experiences-heading').innerHTML = tr('Nuestras <em>oportunidades</em> <span>y <em>experiencias</em> educativas</span>', 'Our educational <em>opportunities</em> <span>and <em>experiences</em></span>');
}

// Fondo del bloque: fotos de lugares reales de Costa Rica que se alternan con un fundido y un zoom
// lento (como un GIF, pero más liviano y nítido). Cada foto dice qué lugar es y quién la tomó.
// Son de Wikimedia Commons con licencia CC0 (uso libre). Los archivos están en site/media/ y se pueden
// reemplazar en el panel («Imágenes y videos» → «Portada: paisajes de Costa Rica»).
// Con «reducir movimiento» se queda la primera foto, sin zoom ni cambios.
// Solo se descargan la foto que se ve y la que sigue (juntas, las seis pesan casi 3 MB), y en celulares, sus copias livianas (photos.js).
export const XP_SLIDES = [
    { file: 'paisaje-manuel-antonio.jpg', es: 'Parque Nacional Manuel Antonio', en: 'Manuel Antonio National Park', by: 'Bernard Gagnon' },
    { file: 'paisaje-arenal.jpg', es: 'Volcán Arenal', en: 'Arenal Volcano', by: 'Bernard Gagnon' },
    { file: 'paisaje-playa-el-jobo.jpg', es: 'Playa El Jobo, Guanacaste', en: 'El Jobo Beach, Guanacaste', by: 'Y2358' },
    { file: 'paisaje-monteverde.jpg', es: 'Bosque nuboso de Monteverde', en: 'Monteverde cloud forest', by: 'Isabella Jusková' },
    { file: 'paisaje-corcovado.jpg', es: 'Parque Nacional Corcovado, península de Osa', en: 'Corcovado National Park, Osa Peninsula', by: 'Bernard Gagnon' },
    { file: 'paisaje-irazu.jpg', es: 'Volcán Irazú, Cartago', en: 'Irazú Volcano, Cartago', by: 'Bernard Gagnon' }
];
const SLIDE_MS = 6000;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let slide = 0;
let slideTimer = 0;
let paused = false;
let inView = false;

// Pone la dirección a la foto que se ve y a la siguiente; las demás esperan su turno.
function loadSlides() {
    const images = [...$('experiences-slides').querySelectorAll('img')];
    for (const image of calm() ? [images[slide]] : [images[slide], images[(slide + 1) % images.length]]) {
        if (image && !image.getAttribute('src')) showPhoto(image, image.dataset.file.replace('.jpg', ''), '(max-width: 640px) 640px, 940px');
    }
}

function showSlide(index) {
    const box = $('experiences-slides');
    const images = [...box.querySelectorAll('img')];
    if (!images.length) return;
    slide = (index + images.length) % images.length;
    images.forEach((image, position) => image.classList.toggle('is-active', position === slide));
    loadSlides();
    const current = XP_SLIDES.find((item) => item.file === images[slide].dataset.file);
    $('experiences-place').innerHTML = current ? `<strong>${esc(tr(current.es, current.en))}</strong> <span>${esc(tr('Foto', 'Photo'))}: ${esc(current.by)}</span>` : '';
}

// Pasa a la siguiente cuando ya se descargó: con una conexión lenta se queda la actual, no un hueco.
function nextSlide() {
    const images = [...$('experiences-slides').querySelectorAll('img')];
    const next = images[(slide + 1) % images.length];
    if (next?.complete && next.naturalWidth) showSlide(slide + 1);
}

function scheduleSlides() {
    clearInterval(slideTimer);
    const many = $('experiences-slides').querySelectorAll('img').length > 1;
    $('experiences-pause').hidden = !many || calm();
    if (!many || calm() || paused || !inView || document.hidden) return;
    loadSlides();
    slideTimer = setInterval(nextSlide, SLIDE_MS);
}

function drawPause() {
    const button = $('experiences-pause');
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? tr('Reanudar las fotos', 'Play the photos') : tr('Pausar las fotos', 'Pause the photos'));
    button.innerHTML = paused
        ? '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5v14l11-7Z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>';
}

function renderSlides() {
    const box = $('experiences-slides');
    if (!box) return;
    if (!box.childElementCount) {
        box.innerHTML = XP_SLIDES.map((item, index) => `<img alt="" width="1600" height="1067" loading="lazy" decoding="async" data-file="${item.file}"${index === 0 ? ' class="is-active"' : ''}>`).join('');
        // Si una foto no carga, se quita; sin fotos queda el color del bloque.
        for (const image of box.querySelectorAll('img')) {
            image.addEventListener('error', () => {
                const wasActive = image.classList.contains('is-active');
                image.remove();
                if (wasActive) showSlide(slide);
                scheduleSlides();
            });
        }
        $('experiences-pause').addEventListener('click', () => {
            paused = !paused;
            drawPause();
            scheduleSlides();
        });
        // Solo avanza mientras el bloque se ve y la pestaña está abierta.
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; scheduleSlides(); }, { rootMargin: '100px' }).observe(box);
        } else {
            inView = true;
        }
        document.addEventListener('visibilitychange', scheduleSlides);
    }
    showSlide(slide);
    drawPause();
    scheduleSlides();
}

// Testimonios: tarjetas de colores que se deslizan de lado; las flechas avanzan una tarjeta. Los cuatro
// tonos salen del modo de color elegido (solara-portada.css → --q1 … --q4), así combinan con el fondo.
// Son de ejemplo: la nota y cada tarjeta lo dicen. Cada tono tiene su forma de fondo (decorativa).
const QUOTE_SHAPES = [
    '<path d="M236 -40 H440 V300 L338 262 C318 254 306 238 302 216 Z"/>',
    '<path d="M96 480 L168 336 C178 316 198 308 220 314 L440 372 V480 Z"/>',
    '<path d="M-40 268 L168 230 C192 226 206 246 198 268 L120 480 H-40 Z"/>',
    '<path d="M276 -40 H440 V236 L356 196 C336 186 326 168 326 146 Z"/>'
];
const ARROW = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Las citas de data.js traen «» o “”: la comilla grande de la tarjeta ya las indica.
const bareQuote = (text) => text.replace(/^[«“"]\s*/, '').replace(/\s*[»”"]$/, '');

function renderTestimonial() {
    const box = $('testimonial');
    if (!box || !testimonials.length) return;
    box.innerHTML = `
        <ul class="home-quote-track" tabindex="0" aria-label="${tr('Testimonios de ejemplo. Desliza o usa las flechas para ver más.', 'Sample testimonials. Swipe or use the arrows to see more.')}">
            ${testimonials.map((item, index) => {
                const tone = index % QUOTE_SHAPES.length;
                return `<li class="home-quote-card is-tone-${tone + 1}">
                <svg class="home-quote-shape" viewBox="0 0 400 440" preserveAspectRatio="none" aria-hidden="true" focusable="false">${QUOTE_SHAPES[tone]}</svg>
                <figure>
                    <div class="home-quote-top"><span class="home-quote-mark" aria-hidden="true">“</span><span class="home-quote-badge">${tr('Ejemplo', 'Example')}</span></div>
                    <blockquote><p>${esc(bareQuote(t(item.quote)))}</p></blockquote>
                    <figcaption><strong>${esc(t(item.role))}</strong><small>${esc(t(item.context))}</small></figcaption>
                </figure>
            </li>`;
            }).join('')}
        </ul>
        <button class="home-quote-arrow is-prev" type="button" data-step="-1" aria-label="${tr('Testimonio anterior', 'Previous testimonial')}">${ARROW}</button>
        <button class="home-quote-arrow is-next" type="button" data-step="1" aria-label="${tr('Siguiente testimonio', 'Next testimonial')}">${ARROW}</button>`;
    const track = box.querySelector('.home-quote-track');
    track.addEventListener('scroll', updateQuoteArrows, { passive: true });
    updateQuoteArrows();
}

// Cada flecha se ve solo si hay más tarjetas hacia ese lado.
function updateQuoteArrows() {
    const box = $('testimonial');
    const track = box?.querySelector('.home-quote-track');
    if (!track) return;
    const end = track.scrollWidth - track.clientWidth;
    const prev = box.querySelector('.is-prev');
    const next = box.querySelector('.is-next');
    const focused = document.activeElement;
    prev.hidden = track.scrollLeft <= 2;
    next.hidden = track.scrollLeft >= end - 2;
    // Si se oculta la flecha que tenía el foco, pasa a la otra: quien usa teclado no pierde su lugar.
    if (focused === next && next.hidden) prev.focus({ preventScroll: true });
    if (focused === prev && prev.hidden) next.focus({ preventScroll: true });
}
addEventListener('resize', updateQuoteArrows);

$('testimonial')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-step]');
    if (!button) return;
    const track = $('testimonial').querySelector('.home-quote-track');
    const card = track.querySelector('.home-quote-card');
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.hasAttribute('data-a11y-calm');
    track.scrollBy({ left: Number(button.dataset.step) * (card.offsetWidth + gap), behavior: smooth ? 'smooth' : 'auto' });
});

onLanguage(() => {
    renderFacts();
    renderExperiences();
    renderSlides();
    renderTestimonial();
    drawFeedback($('home-feedback'), feedbackForm('home'));
});
durations.then((values) => { totalSeconds = seconds(values); renderFacts(); });
