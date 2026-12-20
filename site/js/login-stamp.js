// Sello del inicio de sesión: el diseño no cambia (papel, «Solara Field School», lugar y número), pero la
// imagen va pasando por lugares de Costa Rica, todos en el mismo estilo de grabado verde que el de Cartago
// (hechos con scripts/engrave-images.mjs). Abajo cambian el lugar y el número: 01, 02…
// Se detiene con el puntero encima, con la pestaña oculta y con «reducir movimiento» (queda Cartago).
import { tr, onLanguage } from './ui.js';

export const STAMP_PLACES = [
    { file: 'cartago-grabado.jpg', es: 'Cartago', en: 'Cartago' },
    { file: 'grabado-manuel-antonio.jpg', es: 'Manuel Antonio', en: 'Manuel Antonio' },
    { file: 'grabado-arenal.jpg', es: 'Volcán Arenal', en: 'Arenal Volcano' },
    { file: 'grabado-playa-el-jobo.jpg', es: 'Playa El Jobo', en: 'El Jobo Beach' },
    { file: 'grabado-monteverde.jpg', es: 'Monteverde', en: 'Monteverde' },
    { file: 'grabado-corcovado.jpg', es: 'Corcovado', en: 'Corcovado' },
    { file: 'grabado-irazu.jpg', es: 'Volcán Irazú', en: 'Irazú Volcano' }
];
const STAMP_MS = 5000;

const stamp = document.querySelector('.auth-stamp');
const first = stamp?.querySelector('img');
if (stamp && first) {
    const place = stamp.querySelector('.auth-stamp-foot > span:first-child > span:first-child');
    const number = stamp.querySelector('.auth-stamp-no');
    // La imagen del sello pasa a un marco del mismo tamaño, con las demás encima (se funden una sobre otra).
    const frame = document.createElement('span');
    frame.className = 'auth-stamp-photos';
    first.replaceWith(frame);
    first.dataset.file = STAMP_PLACES[0].file;
    first.classList.add('is-active');
    frame.append(first, ...STAMP_PLACES.slice(1).map((item) => Object.assign(document.createElement('img'), {
        src: `./media/${item.file}`, alt: '', width: 640, height: 640, loading: 'lazy', decoding: 'async'
    })));
    STAMP_PLACES.slice(1).forEach((item, index) => { frame.children[index + 1].dataset.file = item.file; });
    // Si una imagen no carga, se quita de la vuelta.
    for (const image of [...frame.children].slice(1)) image.addEventListener('error', () => image.remove());

    let current = 0;
    let timer = 0;
    let hovered = false;
    const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-a11y-calm');
    const show = (index) => {
        const images = [...frame.children];
        current = (index + images.length) % images.length;
        images.forEach((image, position) => image.classList.toggle('is-active', position === current));
        const item = STAMP_PLACES.find((entry) => entry.file === images[current].dataset.file) ?? STAMP_PLACES[0];
        place.textContent = tr(item.es, item.en);
        number.textContent = String(STAMP_PLACES.indexOf(item) + 1).padStart(2, '0');
    };
    const schedule = () => {
        clearInterval(timer);
        if (calm() || hovered || document.hidden || frame.children.length < 2) return;
        timer = setInterval(() => show(current + 1), STAMP_MS);
    };
    stamp.addEventListener('pointerenter', () => { hovered = true; schedule(); });
    stamp.addEventListener('pointerleave', () => { hovered = false; schedule(); });
    document.addEventListener('visibilitychange', schedule);
    onLanguage(() => { show(current); schedule(); });
}
