// «Cómo funciona», en la portada: el carrusel de los cuatro pasos. Pone la línea de tiempo (un punto por paso) y las flechas; también se
// desliza con el dedo. No avanza solo, porque hay texto que leer, y después del último vuelve al primero.
import { findCourse } from './data.js';
import { calm } from './motion.js';
import { esc, onLanguage, price, tr } from './ui.js';

const track = document.getElementById('how-track');
const rail = document.getElementById('how-rail');
const arrows = document.getElementById('how-arrows');
const slides = [...track.children];
const wide = matchMedia('(min-width: 1025px)');
let at = 0;
let resting = 0;

const arrow = (step) => `<button type="button" data-step="${step}" class="${step > 0 ? 'is-next' : ''}" aria-label="${step < 0 ? tr('Paso anterior', 'Previous step') : tr('Paso siguiente', 'Next step')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${step < 0 ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'}"/></svg></button>`;

function draw() {
    rail.innerHTML = slides.map((slide, index) => { const title = esc(slide.querySelector('h3').textContent.trim()); return `<button type="button" data-go="${index}" aria-label="${tr('Paso', 'Step')} ${index + 1}: ${title}">${title}</button>`; }).join('');
    arrows.innerHTML = `<span class="how-count" aria-live="polite"></span>${arrow(-1)}${arrow(1)}`;
    // Los precios de las pantallas de ejemplo son los del catálogo, también si cambian en el panel.
    for (const node of track.querySelectorAll('[data-how-price]')) {
        const course = findCourse(node.dataset.howPrice);
        node.textContent = course?.price ? price(course.price) : tr('Próximamente', 'Coming soon');
    }
    mark();
}
function mark() {
    rail.style.setProperty('--at', at);
    [...rail.children].forEach((dot, index) => {
        dot.classList.toggle('is-past', index < at);
        if (index === at) dot.setAttribute('aria-current', 'step'); else dot.removeAttribute('aria-current');
    });
    arrows.querySelector('.how-count').textContent = tr(`${at + 1} de ${slides.length}`, `${at + 1} of ${slides.length}`);
}
// En pantallas angostas cada lámina mide distinto: el carrusel toma el alto de la que se ve cuando terminó de moverse.
const fit = () => { track.style.height = wide.matches ? '' : `${slides[at].offsetHeight}px`; };
const stride = () => slides[1].offsetLeft - slides[0].offsetLeft;
function go(index, behavior = calm() ? 'instant' : 'smooth') {
    track.scrollTo({ left: ((index + slides.length) % slides.length) * stride(), behavior });
}

rail.addEventListener('click', ({ target }) => { const dot = target.closest('button'); if (dot) go(Number(dot.dataset.go)); });
arrows.addEventListener('click', ({ target }) => { const button = target.closest('button'); if (button) go(at + Number(button.dataset.step)); });
track.addEventListener('scroll', () => {
    const now = Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / stride())));
    if (now !== at) { at = now; mark(); }
    clearTimeout(resting);
    resting = setTimeout(fit, 120);
}, { passive: true });
// Al cambiar el ancho sigue en el mismo paso.
let width = track.clientWidth;
new ResizeObserver(() => { if (track.clientWidth !== width) { width = track.clientWidth; go(at, 'instant'); } }).observe(track);
const sizes = new ResizeObserver(fit);
slides.forEach((slide) => sizes.observe(slide));
// Las fotos de los demás pasos llegan antes de pasar a ellos.
new IntersectionObserver(([entry], watch) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    track.querySelectorAll('img[loading]').forEach((image) => { image.loading = 'eager'; });
}, { rootMargin: '600px' }).observe(track);
onLanguage(draw);
draw();
rail.hidden = arrows.hidden = false;
