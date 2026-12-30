// Carrusel de ejemplos de «Organizaciones»: una barrita por ejemplo, flechas y deslizar con el dedo. No avanza solo, porque hay texto que leer.
import { esc, onLanguage, tr } from './ui.js';
import { calm } from './motion.js';

const track = document.getElementById('org-track');
const nav = document.getElementById('org-deck-nav');
const slides = [...track.children];
const wide = matchMedia('(min-width: 1025px)');
let at = 0;
let resting = 0;

const titleOf = (slide) => document.getElementById(slide.getAttribute('aria-labelledby')).textContent.trim();
const arrow = (step) => `<button class="org-deck-arrow" type="button" data-step="${step}" aria-label="${step < 0 ? tr('Ejemplo anterior', 'Previous example') : tr('Ejemplo siguiente', 'Next example')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${step < 0 ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'}"/></svg></button>`;

function draw() {
    nav.innerHTML = `<div class="org-deck-bars">${slides.map((slide, index) => `<button type="button" data-go="${index}" aria-label="${esc(tr(`Ejemplo ${index + 1}: `, `Example ${index + 1}: `) + titleOf(slide))}"></button>`).join('')}</div>
        <div class="org-deck-arrows"><span class="org-deck-count" aria-live="polite"></span>${arrow(-1)}${arrow(1)}</div>`;
    mark();
}
function mark() {
    nav.querySelectorAll('[data-go]').forEach((bar, index) => { if (index === at) bar.setAttribute('aria-current', 'true'); else bar.removeAttribute('aria-current'); });
    nav.querySelector('.org-deck-count').textContent = tr(`${at + 1} de ${slides.length}`, `${at + 1} of ${slides.length}`);
}
// En pantallas angostas cada ejemplo mide distinto: el carrusel toma el alto del que se ve, ya que terminó de moverse (cambiar el alto a
// media animación la corta).
const fit = () => { track.style.height = wide.matches ? '' : `${slides[at].offsetHeight}px`; };
function go(index) {
    const next = (index + slides.length) % slides.length;
    track.scrollTo({ left: slides[next].offsetLeft - track.offsetLeft, behavior: calm() || Math.abs(next - at) > 1 ? 'instant' : 'smooth' });
}

nav.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (button) go(button.dataset.go ? Number(button.dataset.go) : at + Number(button.dataset.step));
});
track.addEventListener('scroll', () => {
    const now = Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
    if (now !== at) { at = now; mark(); }
    clearTimeout(resting);
    resting = setTimeout(fit, 120);
}, { passive: true });
// Al cambiar el ancho sigue en el mismo ejemplo.
let width = track.clientWidth;
new ResizeObserver(() => {
    if (track.clientWidth !== width) { width = track.clientWidth; track.scrollTo({ left: at * width, behavior: 'instant' }); }
}).observe(track);
const sizes = new ResizeObserver(fit);
slides.forEach((slide) => sizes.observe(slide));
wide.addEventListener('change', fit);
// Las fotos de los demás ejemplos llegan antes de pasar a ellos.
new IntersectionObserver(([entry], watch) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    track.querySelectorAll('img[loading]').forEach((image) => { image.loading = 'eager'; });
}, { rootMargin: '600px' }).observe(nav.parentElement);
onLanguage(draw);
draw();
nav.hidden = false;
