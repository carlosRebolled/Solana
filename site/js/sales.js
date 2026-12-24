// Portada: datos reales del hero (cursos y minutos de video de la ruta «Primeros pasos en el
// campo»), preguntas frecuentes, «Para organizaciones» (próximamente) y el formulario
// «Escríbenos». Las tarjetas de cursos y su filtro por nivel los dibuja app.js; los artículos del
// blog, editorial.js. Cada curso se paga por separado: no hay membresías ni «acceso anual».
import { findPath, findCourse, salesPage, testimonials, homeQuotes as published } from './data.js';
import { homeQuotes, richTitle } from './home-content.js';
import { feedbackForm, drawFeedback } from './feedback.js';
import { $, tr, t, esc, lessonVideo, videoDuration, onLanguage } from './ui.js';
import { calm } from './motion.js';
import { showPhoto } from './photos.js';
import { LANDSCAPES } from './landscapes.js';

const path = findPath(salesPage.path);
const courses = path.courses.map(findCourse).filter(Boolean);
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
    for (const node of document.querySelectorAll('[data-course-count]')) node.textContent = courses.length;
    for (const node of document.querySelectorAll('[data-total-duration]')) node.textContent = minutesText(totalSeconds);
}

// Preguntas: una sola abierta a la vez para que la lista no se alargue de golpe.
const faq = $('faq');
faq.addEventListener('toggle', (event) => {
    if (!event.target.open) return;
    for (const other of faq.querySelectorAll('details[open]')) if (other !== event.target) other.open = false;
}, true);
// En el celular empiezan todas cerradas: la lista se ve entera de un vistazo.
if (matchMedia('(max-width: 640px)').matches) faq.querySelector('details[open]')?.removeAttribute('open');

// Cabecera: se marca al hacer scroll.
const header = $('sales-header');
addEventListener('scroll', () => { header.dataset.scrolled = String(scrollY > 8); }, { passive: true });

// Celular: buscar, «Configuración» y la cuenta están también al final del menú (index.html) y abren lo mismo que los de arriba.
$('navigation-toggle').addEventListener('click', () => { $('menu-account').textContent = document.querySelector('#account-link .account-label').textContent; });
$('menu-account').addEventListener('click', () => { location.href = $('account-link').href; });
$('menu-search').addEventListener('click', () => $('search-input')?.focus());
// Un momento después: el toque que cierra el menú también cerraría el panel (settings.js).
$('menu-settings').addEventListener('click', () => setTimeout(() => $('settings-toggle').click()));

// «Oportunidades y experiencias»: títulos con palabras resaltadas (<em>) en el idioma elegido.
function renderExperiences() {
    for (const id of ['experiences-motto', 'experiences-title', 'experiences-heading']) {
        const title = $(id);
        // Con un espacio antes de cada salto: en el celular la frase va en un solo renglón.
        title.innerHTML = richTitle(tr(title.dataset.richEs, title.dataset.richEn), { band: id === 'experiences-heading' }).replace(/<br>/g, ' <br>');
    }
}

// Fondo del bloque: fotos de lugares reales de Costa Rica que se alternan con un fundido y un zoom
// lento (como un GIF, pero más liviano y nítido). Cada foto dice qué lugar es y quién la tomó.
// Son de Wikimedia Commons con licencia CC0 (uso libre). La lista está en landscapes.js; los archivos, en site/media/, y se pueden
// reemplazar en el panel («Imágenes y videos» → «Portada: paisajes de Costa Rica»).
// Con «reducir movimiento» se queda la primera foto, sin zoom ni cambios.
// Solo se descargan la foto que se ve y la que sigue (juntas, las seis pesan casi 3 MB), y en celulares, sus copias livianas (photos.js).
export const XP_SLIDES = LANDSCAPES.map((place) => ({ ...place, file: `paisaje-${place.id}.jpg` }));
const SLIDE_MS = 6000;
let slide = 0;
let slideTimer = 0;
let paused = false;
let inView = false;

// Pone la dirección a la foto que se ve y a la siguiente; las demás esperan su turno.
function loadSlides() {
    const images = [...$('experiences-slides').querySelectorAll('img')];
    for (const image of calm() ? [images[slide]] : [images[slide], images[(slide + 1) % images.length]]) {
        if (image && !image.getAttribute('src')) showPhoto(image, image.dataset.file.replace('.jpg', ''), '(max-width: 640px) 800px, 940px');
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
        document.addEventListener('solara:a11y', scheduleSlides); // «Detener animaciones»
    }
    showSlide(slide);
    drawPause();
    scheduleSlides();
}

// Testimonios: tarjetas de colores que se deslizan de lado; las flechas avanzan una tarjeta. Los cuatro
// tonos salen del modo de color elegido (solara-portada.css → --q1 … --q4), así combinan con el fondo.
// Los de ejemplo lo dicen en la nota y en cada tarjeta; en cuanto hay una opinión publicada o un testimonio real, solo salen los reales. Cada tono tiene su forma de fondo (decorativa).
const QUOTE_SHAPES = [
    '<path d="M236 -40 H440 V300 L338 262 C318 254 306 238 302 216 Z"/>',
    '<path d="M96 480 L168 336 C178 316 198 308 220 314 L440 372 V480 Z"/>',
    '<path d="M-40 268 L168 230 C192 226 206 246 198 268 L120 480 H-40 Z"/>',
    '<path d="M276 -40 H440 V236 L356 196 C336 186 326 168 326 146 Z"/>'
];
const ARROW = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"/></svg>';
const stars = (rating) => `<span class="home-quote-stars" role="img" aria-label="${tr(`${rating} de 5 estrellas`, `${rating} out of 5 stars`)}">${[1, 2, 3, 4, 5].map((n) => `<i${n <= rating ? ' class="is-on"' : ''}>${STAR}</i>`).join('')}</span>`;
// Las largas llevan letra más pequeña y, si aun así son muchas líneas, «Leer completa».
const LONG = 170;
const VERY_LONG = 420;

// Lo que cambia de una tarjeta: una opinión publicada (en el idioma en que se escribió), un testimonio real o uno de ejemplo.
function quoteParts(item) {
    if (item.review) {
        const { rating, text, language, name, course } = item.review;
        return { mark: stars(rating), text, language, who: name || tr('Estudiante de Solara', 'Solara student'), context: t(course) };
    }
    const own = (value) => tr(value.es, value.en);
    return { mark: item.example ? `<span class="home-quote-badge">${tr('Ejemplo', 'Example')}</span>` : '', text: own(item.quote), who: own(item.who), context: own(item.context) };
}

function renderTestimonial() {
    const box = $('testimonial');
    if (!box) return;
    const { real, rewarded, items } = homeQuotes({ samples: testimonials, ...published });
    $('testimonios').hidden = !items.length;
    for (const note of document.querySelectorAll('[data-quotes]')) note.hidden = { example: real, real: !real, rewarded: !rewarded }[note.dataset.quotes];
    if (!items.length) return;
    // Con una, dos o tres tarjetas, se reparten todo el ancho: así no queda un hueco a la derecha.
    box.innerHTML = `
        <ul class="home-quote-track" data-count="${items.length}" tabindex="0" aria-label="${real ? tr('Opiniones. Desliza o usa las flechas para ver más.', 'Reviews. Swipe or use the arrows to see more.') : tr('Testimonios de ejemplo. Desliza o usa las flechas para ver más.', 'Sample testimonials. Swipe or use the arrows to see more.')}">
            ${items.map((item, index) => {
                const tone = index % QUOTE_SHAPES.length;
                const { mark, text, language, who, context } = quoteParts(item);
                const size = text.length > VERY_LONG ? ' is-long is-cut' : text.length > LONG ? ' is-long' : '';
                return `<li class="home-quote-card is-tone-${tone + 1}${size}">
                <svg class="home-quote-shape" viewBox="0 0 400 440" preserveAspectRatio="none" aria-hidden="true" focusable="false">${QUOTE_SHAPES[tone]}</svg>
                <figure>
                    <div class="home-quote-top"><span class="home-quote-mark" aria-hidden="true">“</span>${mark}</div>
                    <blockquote><p${language ? ` lang="${esc(language)}"` : ''}>${esc(text)}</p>${size.includes('is-cut') ? `<button class="home-quote-more" type="button" aria-expanded="false">${tr('Leer completa', 'Read it all')}</button>` : ''}</blockquote>
                    <figcaption><strong>${esc(who)}</strong>${context ? `<small>${esc(context)}</small>` : ''}</figcaption>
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
    const more = event.target.closest('.home-quote-more');
    if (more) {
        const open = more.closest('li').classList.toggle('is-open');
        more.setAttribute('aria-expanded', String(open));
        more.textContent = open ? tr('Leer menos', 'Read less') : tr('Leer completa', 'Read it all');
        return;
    }
    const button = event.target.closest('[data-step]');
    if (!button) return;
    const track = $('testimonial').querySelector('.home-quote-track');
    const card = track.querySelector('.home-quote-card');
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const smooth = !calm();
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
