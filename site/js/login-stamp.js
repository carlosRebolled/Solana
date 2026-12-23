// Sello del inicio de sesión: el diseño no cambia (papel, «Solara Field School», lugar y número), pero la
// imagen va pasando por lugares de Costa Rica, todos dibujados en el mismo estilo de grabado verde que el de Cartago
// (se hacen con scripts/engrave-images.mjs). Abajo cambian el lugar y el número: 01, 02…
// Cambia solo por tiempo, al mismo ritmo que las fotos de la portada (cada 6 s, fundido de 1,2 s).
// Se detiene con la pestaña oculta y con «reducir movimiento» (queda Cartago).
// Solo se descargan la imagen que se ve y la que sigue, para no traer las siete al abrir la página.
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
const STAMP_MS = 6000; // igual que SLIDE_MS de sales.js (portada)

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
    frame.append(first, ...STAMP_PLACES.slice(1).map(() => Object.assign(document.createElement('img'), {
        alt: '', width: 640, height: 640, loading: 'lazy', decoding: 'async'
    })));
    STAMP_PLACES.slice(1).forEach((item, index) => { frame.children[index + 1].dataset.file = item.file; });
    // Si una imagen no carga, se quita de la vuelta.
    for (const image of [...frame.children].slice(1)) image.addEventListener('error', () => { image.remove(); load(); });

    let current = 0;
    let timer = 0;
    const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-a11y-calm');
    // La imagen que se ve y la siguiente (con «reducir movimiento», solo la que se ve).
    const load = () => {
        const images = [...frame.children];
        for (const image of calm() ? [images[current]] : [images[current], images[(current + 1) % images.length]]) {
            if (image && !image.getAttribute('src')) image.src = `./media/${image.dataset.file}`;
        }
    };
    const show = (index) => {
        const images = [...frame.children];
        current = (index + images.length) % images.length;
        images.forEach((image, position) => image.classList.toggle('is-active', position === current));
        load();
        const item = STAMP_PLACES.find((entry) => entry.file === images[current].dataset.file) ?? STAMP_PLACES[0];
        place.textContent = tr(item.es, item.en);
        number.textContent = String(STAMP_PLACES.indexOf(item) + 1).padStart(2, '0');
    };
    // Pasa a la siguiente cuando ya se descargó: con una conexión lenta se queda la actual, no un hueco.
    const next = () => {
        const image = frame.children[(current + 1) % frame.children.length];
        if (image.complete && image.naturalWidth) show(current + 1);
    };
    const schedule = () => {
        clearInterval(timer);
        if (calm() || document.hidden || frame.children.length < 2) return;
        load();
        timer = setInterval(next, STAMP_MS);
    };
    document.addEventListener('visibilitychange', schedule);
    onLanguage(() => { show(current); schedule(); });
}
