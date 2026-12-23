// Utilidades compartidas por las páginas con el sistema visual nuevo.
import { courses, englishCourses, contactInfo, footerColumns, payments, findCourse, teachersForCourse, pageHref, pageUrl, withPath, findSchool as findSchoolEntry, backend, account, saleState } from './data.js';
import { logout, setUnread, forgetWriting } from './backend.js';
import { ask } from './ask.js';
import { environment } from './environment.js';
import { renderThemeToggle } from './theme.js';
import { renderA11yButton } from './a11y.js';
import { renderSettings } from './settings.js';
// Botones «Avísame» de las tarjetas de cursos Próximamente (data-notify).
import './notify.js';
// Buscador del encabezado (barra junto al menú, con sugerencias que se despliegan debajo).
import { setupSearch } from './search.js';
import { setupBackToTop } from './back-to-top.js';
import { setupSliderTabs } from './slider-tabs.js';
import { favoriteButton } from './favorites.js';
import { hasAccess, continueCourse, isLessonUnlocked } from './entitlements.js';
import { schoolToday, launchText } from './course-sale.js';
import { catalogFailed, paymentsSoon } from './site-status.js';
import { photoAttrs } from './photos.js';
const findSchoolId = (id) => findSchoolEntry(id)?.id;

export const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'es');
export const t = (pair) => (Array.isArray(pair) ? pair[lang() === 'en' ? 1 : 0] : pair);
export const tr = (es, en) => (lang() === 'en' ? en : es);
// Dirección limpia de un curso, escuela o ruta en el idioma actual.
export const link = (kind, id) => pageHref(kind, id, lang());
const kinds = { curso: 'course', escuela: 'school', ruta: 'path' };
// Pasa ./curso-x.html, ./escuela-x.html o ./ruta-x.html (la forma corta que usan los textos de
// data.js y help-chat.js) a la página de ese curso, escuela o ruta en el idioma actual.
export const localHref = (href) => href.replace(/^\.\/(curso|escuela|ruta)-([a-z0-9-]+)\.html/,(_, kind, id) => link(kinds[kind], id));
export const $ = (id) => document.getElementById(id);
export const params = new URLSearchParams(location.search);
// Botones de una paginación: anterior, números y siguiente (la misma para cursos y artículos).
// `tr` es la función de traducción de quien llama, para usar su idioma.
export function pagerButtons(current, pages, tr) {
    const pageLabel = (number) => tr(`Página ${number}`, `Page ${number}`);
    return `<button class="page-step" type="button" data-page="${current - 1}" ${current === 1 ? 'disabled' : ''} aria-label="${tr('Página anterior', 'Previous page')}">←</button>
        <ol>${Array.from({ length: pages }, (_, index) => `<li><button class="page-dot" type="button" data-page="${index + 1}" aria-label="${pageLabel(index + 1)}" ${index + 1 === current ? 'aria-current="page"' : ''}>${index + 1}</button></li>`).join('')}</ol>
        <button class="page-step" type="button" data-page="${current + 1}" ${current === pages ? 'disabled' : ''} aria-label="${tr('Página siguiente', 'Next page')}">→</button>`;
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escapes[char]);

export function courseText(course) {
    const [title, description, lessons] = englishCourses[course.id];
    return lang() === 'en' ? { title, description, lessons } : course;
}

// Niveles de un curso: los mismos que se eligen en el panel.
const LEVELS = { Inicial: ['Inicial', 'Beginner'], Intermedio: ['Intermedio', 'Intermediate'], Avanzado: ['Avanzado', 'Advanced'] };
export const levelText = (level) => t(LEVELS[level] ?? ['Nivel por definir', 'Level to be defined']);

// Monto en dólares: sin decimales si es entero («USD 39») y con los centavos si los tiene («USD 29,50»).
export function usd(amount) {
    const value = Math.round(amount * 100) / 100;
    const digits = Number.isInteger(value) ? 0 : 2;
    return new Intl.NumberFormat(tr('es-CR', 'en-US'), { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

export function price(amount, { from = false } = {}) {
    if (amount === null || amount === undefined) return tr('Por confirmar', 'To be confirmed');
    if (amount === 0) return tr('Gratis', 'Free');
    return from ? `${tr('Desde', 'From')} ${usd(amount)}` : usd(amount);
}

// Duraciones reales leídas de los metadatos de cada video (no se escriben a mano).
const durationCache = new Map();
// Con servidor, la duración de cada clase viene del catálogo. Si todavía no la tiene (por ejemplo, falta
// subir su video), solo se le pregunta al video cuando la persona lo puede ver: a las demás el servidor
// les negaría un video por cada clase.
export function videoDuration(src) {
    const match = String(src).match(/media\/([a-z0-9-]+)-(\d+)\.mp4$/);
    const course = match && courses.find((item) => item.id === match[1]);
    const index = match && Number(match[2]) - 1;
    const known = course?.durations?.[index];
    if (Number.isFinite(known) && known > 0) return Promise.resolve(known);
    if (backend && course && !isLessonUnlocked(course, index)) return Promise.resolve(null);
    if (!durationCache.has(src)) {
        durationCache.set(src, new Promise((resolve) => {
            const probe = document.createElement('video');
            probe.preload = 'metadata';
            probe.muted = true;
            probe.addEventListener('loadedmetadata', () => resolve(probe.duration), { once: true });
            probe.addEventListener('error', () => resolve(null), { once: true });
            probe.src = src;
        }));
    }
    return durationCache.get(src);
}
export const lessonVideo = (course, index) => `./media/${course.id}-${index + 1}.mp4`;
export function formatDuration(seconds) {
    if (!Number.isFinite(seconds)) return '';
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
export function fillDurations(root = document) {
    for (const node of root.querySelectorAll('[data-duration-src]')) {
        videoDuration(node.dataset.durationSrc).then((seconds) => {
            const text = formatDuration(seconds);
            if (text) node.textContent = text;
        });
    }
}

// Anillo de progreso en SVG (trazo sólido, sin degradados).
export function ring(percent, size = 64) {
    const radius = 26;
    const length = 2 * Math.PI * radius;
    return `<svg class="progress-ring" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${percent}% ${tr('completado', 'complete')}">
        <circle cx="32" cy="32" r="${radius}" fill="none" stroke-width="7" class="ring-track"/>
        <circle cx="32" cy="32" r="${radius}" fill="none" stroke-width="7" class="ring-value" stroke-linecap="round"
            stroke-dasharray="${length.toFixed(2)}" stroke-dashoffset="${(length * (1 - percent / 100)).toFixed(2)}" transform="rotate(-90 32 32)"/>
        <text x="32" y="36.5" text-anchor="middle">${percent}%</text>
    </svg>`;
}

export function readProgress() {
    try {
        const stored = JSON.parse(localStorage.getItem('solara-demo-progress'));
        return new Set(Array.isArray(stored) ? stored : []);
    } catch {
        return new Set();
    }
}

export const teacherName = (courseId) => {
    const [teacher] = teachersForCourse(courseId);
    return teacher ? t(teacher.name) : tr('Equipo Solara', 'Solara team');
};

// Ilustraciones propias para cada escuela (formas geométricas simples).
const shapes = {
    compass: '<circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-width="8"/><path d="M60 22 72 60 60 98 48 60Z" fill="currentColor"/><circle cx="60" cy="60" r="7" fill="#F3F5ED"/>',
    leaf: '<path d="M18 102C18 50 52 18 104 18c0 52-32 86-86 84Z" fill="currentColor"/><path d="M26 94 88 32" stroke="#F3F5ED" stroke-width="6" stroke-linecap="round"/>',
    mountain: '<path d="M6 104 44 36l22 34 14-20 34 54Z" fill="currentColor"/><path d="M44 36 54 54 44 50 34 54Z" fill="#F3F5ED"/><circle cx="92" cy="26" r="12" fill="currentColor"/>',
    sun: '<circle cx="60" cy="60" r="26" fill="currentColor"/><g stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M60 8v14M60 98v14M8 60h14M98 60h14M23 23l10 10M87 87l10 10M97 23 87 33M33 87 23 97"/></g>',
    people: '<circle cx="38" cy="38" r="16" fill="currentColor"/><circle cx="82" cy="38" r="16" fill="currentColor"/><path d="M8 104c0-24 14-40 30-40s30 16 30 40ZM52 104c0-24 14-40 30-40s30 16 30 40Z" fill="currentColor"/>',
    tent: '<path d="M60 14 8 104h104Z" fill="currentColor"/><path d="M60 50 38 104h44Z" fill="#F3F5ED"/><path d="M60 14V4" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>'
};
export const shapeSvg = (name) => `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">${shapes[name] ?? shapes.compass}</svg>`;
export const icons = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16l14-8Z" fill="currentColor"/></svg>'
};

// Días que faltan para que abra un curso en Early Bird, contados en días de Costa Rica (como el
// servidor). null si no está en Early Bird o no tiene fecha.
export function daysToLaunch(course, now = new Date()) {
    if (saleState(course) !== 'presale' || !course.launchDate) return null;
    const days = Math.round((Date.parse(`${course.launchDate}T00:00:00Z`) - Date.parse(`${schoolToday(now)}T00:00:00Z`)) / 86_400_000);
    return days > 0 ? days : null;
}

// Etiqueta del estado comercial (HTML ya escapado): Disponible, Early Bird (preventa) o Próximamente.
// En Early Bird lleva la cuenta regresiva hasta la apertura con un reloj: «Early Bird · 🕒 39 días».
// Es corta para caber en una línea en las tarjetas angostas; la fecha completa va en saleLabelTitle.
const CLOCK = '<svg class="sale-clock" viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 7v5l3.5 2.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export function saleLabel(course) {
    const state = saleState(course);
    if (state === 'presale') {
        const days = daysToLaunch(course);
        if (!days) return 'Early Bird';
        const count = tr(`${days} ${days === 1 ? 'día' : 'días'}`, `${days} ${days === 1 ? 'day' : 'days'}`);
        // Quien usa lector de pantalla oye «faltan 39 días» («falta 1 día») / «39 days left».
        return `Early Bird · <span class="sale-countdown">${CLOCK}${tr(`<span class="sr-only">${days === 1 ? 'falta' : 'faltan'} </span>`, '')}${count}${tr('', '<span class="sr-only"> left</span>')}</span>`;
    }
    return { available: tr('Disponible', 'Available'), soon: tr('Próximamente', 'Coming soon') }[state];
}

// Fecha completa de apertura de un Early Bird, para el globo de ayuda de la etiqueta. Vacío si no aplica.
export function saleLabelTitle(course) {
    if (saleState(course) !== 'presale' || !course.launchDate) return '';
    const date = launchText(course.launchDate, lang());
    return tr(`Se abre el ${date}`, `Opens on ${date}`);
}
export const saleTitleAttr = (course) => (saleLabelTitle(course) ? ` title="${esc(saleLabelTitle(course))}"` : '');

// Precio para tarjetas: en Próximamente no se publica; en Early Bird va con el regular tachado.
export function salePrice(course) {
    const state = saleState(course);
    if (state === 'soon') return esc(tr('Próximamente', 'Coming soon'));
    const regular = course.regularPrice ? ` <s>${esc(price(course.regularPrice))}</s>` : '';
    return `${esc(price(course.price))}${regular}`;
}
// Debajo del precio de un curso a la venta, mientras PayPal no esté activo. Con PayPal (y en la
// demostración) no sale nada.
export const paySoonText = () => tr('Los pagos se abren pronto', 'Payments open soon');
export const paySoonNote = () => (paymentsSoon() ? `<p class="pay-soon">${paySoonText()}</p>` : '');

// Botón «Avísame» de un curso Próximamente; notify.js abre el formulario.
// «Notify me» de los cursos que todavía no salen: casilla con check y texto corto. Si la persona ya
// pidió el aviso (con servidor), dice «Te avisaremos». Lo que abre la ventana está en notify.js.
const NOTIFIED_KEY = 'solara-notified';
export const notifiedCourses = () => { try { return new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '[]')); } catch { return new Set(); } };
export function markNotified(id) {
    const list = notifiedCourses();
    list.add(id);
    try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...list])); } catch { /* sin almacenamiento */ }
    for (const button of document.querySelectorAll(`[data-notify="${CSS.escape(id)}"]`)) {
        button.classList.add('is-on');
        button.querySelector('.notify-text').textContent = tr('Te avisaremos', 'We’ll notify you');
    }
    dispatchEvent(new CustomEvent('solara:notified')); // la página del curso cambia su botón
}
const NOTIFY_ICON = '<span class="notify-box" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5 10 17.5 19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
export const notifyButton = (course, className = 'btn btn-primary btn-small') => {
    const on = notifiedCourses().has(course.id);
    return `<button class="${className} notify-btn${on ? ' is-on' : ''}" type="button" data-notify="${esc(course.id)}" aria-label="${tr('Avísame cuando esté disponible', 'Notify me when available')}: ${esc(courseText(course).title)}">${NOTIFY_ICON}<span class="notify-text">${on ? tr('Te avisaremos', 'We’ll notify you') : tr('Avísame', 'Notify me')}</span></button>`;
};

export function courseCardUI(course, { pathId } = {}) {
    const { title } = courseText(course);
    // Próximamente: todavía no hay ficha del curso; la tarjeta solo ofrece «Avísame».
    if (saleState(course) === 'soon') {
        return `<article class="course-card-ui is-soon">
        <figure><img ${photoAttrs(course.image, '(max-width: 640px) 80vw, 340px')} alt="" loading="lazy" width="560" height="315">
            <span class="status" data-state="soon">${saleLabel(course)}</span></figure>
        <div class="course-card-body">
            <h3>${esc(title)}</h3>
            ${notifyButton(course)}
        </div>
    </article>`;
    }
    const lessons = course.lessons.length;
    // Ya es tuyo: la tarjeta lo dice y lleva directo a la clase con la que sigues.
    const mine = hasAccess(course.id) ? continueCourse(course) : null;
    const href = mine ? mine.href : withPath(link('course', course.id), pathId);
    return `<div class="fav-host">${favoriteButton(course.id, title, 'is-row')}<a class="course-card-ui${mine ? ' is-owned' : ''}" href="${esc(href)}">
        <figure><img ${photoAttrs(course.image, '(max-width: 640px) 80vw, 340px')} alt="" loading="lazy" width="560" height="315">
            <span class="status ${course.sample ? 'is-sample' : ''}${mine ? ' is-owned' : ''}" data-state="${saleState(course)}"${mine ? '' : saleTitleAttr(course)}>${mine ? mine.status : saleLabel(course)}</span></figure>
        <div class="course-card-body">
            <h3>${esc(title)}</h3>
            <ul class="course-meta"><li>${levelText(course.level)}</li><li>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</li><li>${mine ? `<strong class="course-continue">${esc(mine.label)} →</strong>` : salePrice(course)}</li></ul>
            ${mine ? '' : paySoonNote()}
            <p class="teacher">${esc(teacherName(course.id))}</p>
        </div>
    </a></div>`;
}

// Carrusel horizontal: botones, arrastre con ratón, teclado y límites.
export function setupCarousel(track, prev, next) {
    if (!track || track.dataset.carousel) return;
    track.dataset.carousel = 'true';
    const step = () => {
        const item = track.firstElementChild;
        const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
        return item ? item.getBoundingClientRect().width + gap : track.clientWidth * .8;
    };
    const update = () => {
        const end = track.scrollWidth - track.clientWidth;
        if (prev) prev.disabled = track.scrollLeft <= 2;
        if (next) next.disabled = track.scrollLeft >= end - 2;
    };
    const move = (direction) => track.scrollBy({ left: direction * step(), behavior: reducedMotion() ? 'auto' : 'smooth' });
    prev?.addEventListener('click', () => move(-1));
    next?.addEventListener('click', () => move(1));
    track.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    track.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    });
    let start = null;
    track.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        start = { x: event.clientX, left: track.scrollLeft, moved: false };
    });
    addEventListener('pointermove', (event) => {
        if (!start) return;
        const delta = event.clientX - start.x;
        if (Math.abs(delta) > 4) {
            start.moved = true;
            track.classList.add('is-dragging');
            track.scrollLeft = start.left - delta;
        }
    });
    addEventListener('pointerup', () => {
        if (!start) return;
        const moved = start.moved;
        start = null;
        track.classList.remove('is-dragging');
        if (moved) {
            const width = step();
            track.scrollTo({ left: Math.round(track.scrollLeft / width) * width, behavior: reducedMotion() ? 'auto' : 'smooth' });
            track.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
        }
    });
    update();
    return update;
}

export function setupReveal(root = document) {
    const items = root.querySelectorAll('.reveal:not(.is-visible)');
    if (!('IntersectionObserver' in window) || reducedMotion()) {
        items.forEach((item) => item.classList.add('is-visible'));
        return;
    }
    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            }
        }
    }, { rootMargin: '0px 0px -8% 0px' });
    items.forEach((item) => observer.observe(item));
}

// «Escríbenos»: abre el chat de ayuda si la página lo tiene; si no, el enlace lleva a «Escríbenos».
document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-open-help]')) return;
    const bubble = document.querySelector('.help-bubble');
    if (!bubble) return;
    event.preventDefault();
    if (bubble.getAttribute('aria-expanded') !== 'true') bubble.click();
});

// Íconos del pie (trazo de 1.8, como el resto del sitio).
const footerIcon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const FOOTER_ICONS = {
    message: footerIcon('<path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5V16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01"/>'),
    mail: footerIcon('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7 7.5 6 7.5-6"/>'),
    phone: footerIcon('<path d="M5.5 4h3.2l1.6 4.3-2.1 1.3a10.5 10.5 0 0 0 6.2 6.2l1.3-2.1 4.3 1.6v3.2a1.6 1.6 0 0 1-1.7 1.6A15.6 15.6 0 0 1 3.9 5.7 1.6 1.6 0 0 1 5.5 4Z"/>'),
    whatsapp: footerIcon('<path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.5 18.6Z"/><path d="M9.2 8.6c0 3.1 2.6 5.7 5.8 5.8l.9-1.4-1.9-.9-.8.8a4.6 4.6 0 0 1-2.2-2.2l.8-.8-.9-1.9Z"/>'),
    pin: footerIcon('<path d="M12 20.5s-6-5.3-6-10.2a6 6 0 0 1 12 0c0 4.9-6 10.2-6 10.2Z"/><circle cx="12" cy="10.3" r="2.2"/>'),
    clock: footerIcon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    instagram: footerIcon('<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="3.8"/><path d="M17 7h.01"/>'),
    facebook: footerIcon('<path d="M14.5 8.5H17v-4h-2.5A4 4 0 0 0 10.5 8.5V11H8v4h2.5v6h4v-6H17l.5-4h-3V9a.5.5 0 0 1 .5-.5Z"/>')
};

// Color de lo que queda justo encima del pie: baja por los elementos que llegan hasta el borde de abajo
// de la página (sin contar barras fijas ni fondos transparentes) y se queda con el último fondo. Se
// devuelve como variable del modo de color (--d-alt, --d-bg…) si coincide con una; si no, el color tal cual.
const PAGE_COLORS = ['--d-alt', '--d-bg', '--d-hero', '--d-card', '--d-card-alt'];
const shown = (node) => !node.matches('script, dialog, template, noscript') && getComputedStyle(node).display !== 'none';
const seeThrough = (color) => color.startsWith('rgba(') || / \/ (0|0?\.\d+)\)$/.test(color);
function colorAbove(footer) {
    let color = getComputedStyle(document.body).backgroundColor;
    let node = footer.previousElementSibling;
    while (node && !shown(node)) node = node.previousElementSibling;
    const bottom = node?.getBoundingClientRect().bottom;
    const touchesBottom = (child) => shown(child) && !['absolute', 'fixed'].includes(getComputedStyle(child).position) && Math.abs(child.getBoundingClientRect().bottom - bottom) <= 1;
    while (node) {
        const background = getComputedStyle(node).backgroundColor;
        if (!seeThrough(background)) color = background;
        node = [...node.children].reverse().find(touchesBottom);
    }
    const probe = document.createElement('span');
    document.body.append(probe);
    const name = PAGE_COLORS.find((variable) => {
        probe.style.backgroundColor = `var(${variable})`;
        return getComputedStyle(probe).backgroundColor === color;
    });
    probe.remove();
    return name ? `var(${name})` : color;
}
// Al cambiar el modo de color (o el contraste) se vuelve a mirar, por si la sección usa otro color.
// Los colores se funden 0,4 s (theme.js → .theme-fading): se mira otra vez al terminar el fundido,
// porque a mitad del cambio el color de la sección todavía no es el final.
const fading = () => document.documentElement.classList.contains('theme-fading');
const colorFades = () => document.getAnimations().filter((animation) => animation.transitionProperty === 'background-color').map((animation) => animation.finished);
new MutationObserver(() => {
    if (fading()) return;
    // Un cuadro después, cuando el navegador ya aplicó los colores finales. En un equipo lento los fundidos
    // empiezan tarde y siguen cuando ya se quitó la clase: se espera a que termine cada uno.
    requestAnimationFrame(async () => {
        await Promise.allSettled(colorFades());
        const footer = $('site-footer');
        if (!fading() && footer?.classList.contains('d-footer')) footer.style.setProperty('--foot-top', colorAbove(footer));
    });
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-a11y-colors', 'class'] });

// Pie de página de todas las páginas: la ilustración del volcán (con el cielo en degradado desde lo que
// queda encima, teñido con el modo de color), tres columnas con enlaces a páginas y secciones que existen, el contacto que
// esté configurado (Ajustes → Contacto en el panel) y, abajo, el logo y el aviso legal.
export function renderFooter() {
    const footer = $('site-footer');
    if (!footer) return;
    const year = new Date().getFullYear();
    const info = contactInfo;
    const digits = (value) => String(value).replace(/[^\d+]/g, '');
    const courseLinks = courses.filter((course) => !course.archived).slice(0, 3).map((course) => `<li><a href="${esc(link('course', course.id))}">${esc(courseText(course).title)}</a></li>`);
    const columns = footerColumns.map((column) => `<div class="d-footer-col">
            <h2>${esc(t(column.title))}</h2>
            <ul>${(column.courses ? courseLinks : []).join('')}${column.links.map(([label, href]) => `<li><a href="${esc(localHref(href))}">${esc(t(label))}</a></li>`).join('')}</ul>
        </div>`).join('');
    const external = (href, label, icon) => `<a class="d-footer-circle" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(label)}">${icon}</a>`;
    const circles = [
        `<a class="d-footer-circle" href="./#escribenos" data-open-help aria-label="${tr('Escríbenos un mensaje', 'Send us a message')}">${FOOTER_ICONS.message}</a>`,
        info.email && `<a class="d-footer-circle" href="mailto:${esc(info.email)}" aria-label="${tr('Correo', 'Email')}: ${esc(info.email)}">${FOOTER_ICONS.mail}</a>`,
        info.instagram && external(info.instagram, 'Instagram', FOOTER_ICONS.instagram),
        info.facebook && external(info.facebook, 'Facebook', FOOTER_ICONS.facebook)
    ].filter(Boolean).join('');
    const contact = [
        info.location && [esc(t(info.location)), FOOTER_ICONS.pin],
        info.phone && [`<a href="tel:${esc(digits(info.phone))}">${tr('tel.', 'phone')}: ${esc(info.phone)}</a>`, FOOTER_ICONS.phone],
        info.whatsapp && [`<a href="https://wa.me/${esc(digits(info.whatsapp).replace('+', ''))}" target="_blank" rel="noopener">WhatsApp: ${esc(info.whatsapp)}</a>`, FOOTER_ICONS.whatsapp],
        info.email && [`<a href="mailto:${esc(info.email)}">${tr('correo', 'email')}: ${esc(info.email)}</a>`, FOOTER_ICONS.mail],
        info.hours && [esc(t(info.hours)), FOOTER_ICONS.clock],
        [`<a class="d-footer-write" href="./#escribenos" data-open-help>${tr('Escríbenos un mensaje', 'Send us a message')}</a>`, FOOTER_ICONS.message]
    ].filter(Boolean).map(([text, icon]) => `<li>${text}${icon}</li>`).join('');
    // Nota de pagos sin promesas: en la demostración no se cobra; con PayPal activo se dice cómo se paga.
    const note = environment.name === 'demo'
        ? tr('Catálogo, precios y compras de demostración. No se realiza ningún cobro.', 'Demo catalog, prices and checkout. No payment is collected.')
        : payments.paypal?.enabled ? tr('Pagos con PayPal o con tarjeta a través de PayPal.', 'Payments with PayPal, or by card through PayPal.') : '';
    footer.classList.add('d-footer');
    // A mitad del fundido del modo de color no se mira: el observador de arriba lo hace al terminar.
    if (!fading() || !footer.style.getPropertyValue('--foot-top')) footer.style.setProperty('--foot-top', colorAbove(footer));
    footer.innerHTML = `<div class="d-footer-art" aria-hidden="true"><img src="./media/pie-paisaje.jpg" alt="" width="2240" height="600" loading="lazy" decoding="async"></div>
    <div class="d-wrap d-footer-main">
        <nav class="d-footer-links" aria-label="${tr('Pie de página', 'Footer')}">${columns}</nav>
        <div class="d-footer-circles">${circles}</div>
        <address class="d-footer-contact">
            <strong>Solara Field School</strong>
            <ul>${contact}</ul>
        </address>
    </div>
    <div class="d-wrap d-footer-bottom">
        <a class="d-brand d-footer-brand" href="./"><img src="./media/solara-flor.png" alt="" width="30" height="30"><span>solara<small>Field School · Cartago</small></span></a>
        <div class="d-footer-small">
            <button class="d-footer-settings" type="button" data-open-settings><span class="d-settings-icon" aria-hidden="true"></span>${tr('Configuración', 'Settings')}</button>
            <a class="d-footer-small-link" href="./privacidad.html">${tr('Privacidad', 'Privacy')}</a>
            <a class="d-footer-small-link" href="./condiciones.html">${tr('Condiciones de uso', 'Terms of use')}</a>
            ${note ? `<span class="d-footer-note">${note}</span>` : ''}
        </div>
        <p class="d-footer-legal">© ${year} Solara Field School. ${tr('Todos los derechos reservados.', 'All rights reserved.')}</p>
    </div>`;
}

// Nombre de una página sin «.html»: el servidor la abre como /catalogo y GitHub Pages como /catalogo.html.
const pageName = (path) => path.split('/').pop().replace(/\.html$/, '') || 'index';
export function markCurrentPage() {
    const page = pageName(location.pathname);
    for (const link of document.querySelectorAll('#main-navigation a')) {
        const href = link.getAttribute('href');
        if (!href.includes('#') && pageName(href) === page) link.setAttribute('aria-current', 'page');
    }
}

// Ejecuta `render` ahora y cada vez que cambie el idioma (evento de app.js).
export function onLanguage(render) {
    render();
    document.addEventListener('solara:language', () => render());
}

export function setTitle(text) {
    document.title = `${text} | Solara Field School`;
}

// Textos con marcado (por ejemplo <em>): data-en-html guarda la versión inglesa.
const htmlTranslations = [...document.querySelectorAll('[data-en-html]')].map((element) => ({ element, es: element.innerHTML, en: element.dataset.enHtml }));
const renderHtmlTranslations = () => htmlTranslations.forEach(({ element, es, en }) => { element.innerHTML = tr(es, en); });

// Menú móvil: foco dentro del panel al abrir, cierre con Escape desde cualquier punto y por el fondo.
function setupMobileMenu() {
    const toggle = $('navigation-toggle');
    const nav = $('main-navigation');
    if (!toggle || !nav) return;
    const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
    const close = () => {
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
    };
    toggle.addEventListener('click', () => requestAnimationFrame(() => {
        if (isOpen()) nav.querySelector('a')?.focus();
    }));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen()) close();
        if (event.key === 'Tab' && isOpen() && getComputedStyle(nav).position === 'fixed') {
            const items = [...nav.querySelectorAll('a, button')];
            const first = items[0];
            const last = items.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    });
    document.addEventListener('click', (event) => {
        if (isOpen() && !nav.contains(event.target) && !toggle.contains(event.target)) close();
    });
}

// Sesión. Con servidor es la cuenta real (cookie HttpOnly que el navegador no puede leer; los datos
// vienen de /api/me). Sin servidor es la sesión de DEMOSTRACIÓN guardada en este navegador.
const sessionKey = 'solara-demo-session';
export function getSession() {
    if (backend) return account.user ? { account: account.user.id, user: account.user } : null;
    try {
        const stored = JSON.parse(localStorage.getItem(sessionKey));
        return stored?.account === 'demo' ? stored : null;
    } catch {
        return null;
    }
}
// Aviso para matricularse sin sesión: hay que entrar (o crear la cuenta) primero. Después de entrar se
// vuelve a la página de pago, con el curso ya en el carrito.
export function loginToEnrollNotice() {
    const href = `./login.html?volver=${encodeURIComponent('./pago.html')}`;
    // En la demostración no se crean cuentas: solo se entra con la cuenta de demostración.
    const detail = backend
        ? tr('Si todavía no tienes cuenta, créala: es gratis. El curso queda guardado en tu carrito.', 'If you don’t have an account yet, create one: it’s free. The course stays in your cart.')
        : tr('El curso queda guardado en tu carrito.', 'The course stays in your cart.');
    return `<span class="enroll-login"><strong>${esc(tr('Para matricularte, primero inicia sesión.', 'To enroll, please sign in first.'))}</strong> ${esc(detail)}
        <span class="enroll-login-actions"><a class="d-btn is-primary is-small" href="${href}">${esc(tr('Iniciar sesión', 'Sign in'))}</a>${backend ? `<a class="d-btn is-ghost is-small" href="${href}#crear">${esc(tr('Crear cuenta', 'Create account'))}</a>` : ''}</span></span>`;
}
export function startDemoSession() {
    if (backend) return;
    try { localStorage.setItem(sessionKey, JSON.stringify({ account: 'demo', since: new Date().toISOString() })); } catch { /* sin almacenamiento */ }
}
// Con servidor puede fallar (sin internet, por ejemplo): la sesión sigue abierta y quien la llama muestra
// el mensaje del error en vez de cambiar de página. Si hay cambios que la cuenta todavía no tiene, primero
// pregunta: devuelve false si la persona prefiere quedarse.
export async function endSession() {
    if (!backend) {
        try { localStorage.removeItem(sessionKey); } catch { /* sin almacenamiento */ }
        forgetWriting();
        return true;
    }
    try {
        await logout();
    } catch (error) {
        if (error.code !== 'unsaved') throw error;
        const sure = await ask({
            icon: 'warn', title: tr('¿Cerrar la sesión de todas formas?', 'Sign out anyway?'), cancel: tr('Quedarme', 'Stay'),
            text: `${error.message} ${tr('Si la cierras ahora, esos cambios se pierden.', 'If you sign out now, those changes will be lost.')}`,
            options: [{ value: true, label: tr('Cerrar sesión', 'Sign out'), tone: 'danger' }]
        });
        if (!sure) return false;
        await logout({ force: true });
    }
    return true;
}

const personIcon = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// Menú de la cuenta: se despliega debajo de «Mi campus» cuando hay una sesión abierta.
const accountMenu = Object.assign(document.createElement('div'), { id: 'account-menu', className: 'account-menu', hidden: true });
accountMenu.setAttribute('role', 'group');
const accountCaret = '<svg class="account-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const accountItems = () => [...accountMenu.querySelectorAll('a, button')];

function openAccountMenu(open, { focus = true } = {}) {
    if (open === !accountMenu.hidden) return;
    accountMenu.hidden = !open;
    $('account-link').setAttribute('aria-expanded', String(open));
    if (!focus) return;
    // Un cuadro después: si el menú de páginas estaba abierto, se cierra con este mismo toque y se queda el foco.
    if (open) requestAnimationFrame(() => accountItems()[0].focus());
    else $('account-link').focus();
}

// Notificaciones sin leer del campus: número en el menú de la cuenta, y un punto en su botón, que también lo dice en su nombre.
// `accountName`: el nombre del botón sin el número.
let accountName = '';
const unreadCount = () => (account.unread ? ` <span class="account-menu-count"><span aria-hidden="true">${account.unread > 99 ? '99+' : account.unread}</span><span class="sr-only">${tr(`${account.unread} sin leer`, `${account.unread} unread`)}</span></span>` : '');
function paintUnread() {
    accountMenu.querySelector('[data-account-unread]')?.replaceChildren(document.createRange().createContextualFragment(`${tr('Notificaciones', 'Notifications')}${unreadCount()}`));
    const link = accountMenu.previousElementSibling;
    if (!link) return;
    const waiting = getSession() ? account.unread : 0;
    link.classList.toggle('has-unread', waiting > 0);
    link.setAttribute('aria-label', waiting ? `${accountName}, ${tr(`${waiting} sin leer`, `${waiting} unread`)}` : accountName);
}
addEventListener('solara:notifications', paintUnread);
addEventListener('solara:account', paintUnread);

// Demostración: sin servidor, el número sale de lo guardado en este navegador.
async function countDemoUnread() {
    if (backend || !getSession() || !$('account-link')) return;
    const { demoInbox } = await import('./campus-inbox-demo.js');
    setUnread((await demoInbox.list()).unread);
}

function drawAccountMenu() {
    accountMenu.setAttribute('aria-label', tr('Menú de la cuenta', 'Account menu'));
    accountMenu.innerHTML = `<ul>
        <li><a href="./campus.html">${tr('Mi campus', 'My campus')}</a></li>
        <li><a href="./campus.html#cursos">${tr('Mis cursos', 'My courses')}</a></li>
        <li><a href="./campus.html#notificaciones" data-account-unread>${tr('Notificaciones', 'Notifications')}${unreadCount()}</a></li>
        <li><a href="./campus.html#creditos">${tr('Mis créditos', 'My credits')}</a></li>
        <li><a href="./campus.html#pagos">${tr('Pagos y facturación', 'Payments and billing')}</a></li>
        <li><a href="./campus.html#perfil">${tr('Mi perfil', 'My profile')}</a></li>
        <li><button type="button" data-sign-out>${tr('Cerrar sesión', 'Sign out')}</button></li></ul>
        <p class="account-menu-error" role="alert"></p>`;
}

async function signOut(button) {
    const message = accountMenu.querySelector('.account-menu-error');
    message.textContent = '';
    button.disabled = true;
    try {
        if (await endSession()) { location.reload(); return; }
    } catch (error) {
        // La sesión sigue abierta: se dice qué pasó y se puede volver a intentar.
        message.textContent = error.message;
    }
    button.disabled = false;
    button.focus();
}

function setupAccountMenu(link) {
    const outside = (node) => !accountMenu.contains(node) && !link.contains(node);
    // Sin sesión es un enlace normal a «Iniciar sesión». Con Ctrl, Mayús o el botón del medio se abre el campus
    // en otra pestaña, como en cualquier enlace.
    link.addEventListener('click', (event) => {
        if (!getSession() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openAccountMenu(accountMenu.hidden);
    });
    link.addEventListener('keydown', (event) => {
        if (!getSession() || ![' ', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        if (event.key === ' ') openAccountMenu(accountMenu.hidden);
        else if (accountMenu.hidden) openAccountMenu(true);
        else accountItems()[0].focus();
    });
    accountMenu.addEventListener('click', (event) => {
        const button = event.target.closest('[data-sign-out]');
        if (button) signOut(button);
        else if (event.target.closest('a')) openAccountMenu(false, { focus: false });
    });
    accountMenu.addEventListener('keydown', (event) => {
        const items = accountItems();
        const index = items.indexOf(document.activeElement);
        const next = { ArrowDown: (index + 1) % items.length, ArrowUp: (index - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        items[next].focus();
    });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') openAccountMenu(false); });
    document.addEventListener('click', (event) => { if (outside(event.target)) openAccountMenu(false, { focus: false }); });
    // Al salir con Tab se cierra. Tocar un espacio vacío del menú deja el foco en la página: eso no lo cierra.
    for (const part of [link, accountMenu]) {
        part.addEventListener('focusout', () => requestAnimationFrame(() => {
            const active = document.activeElement;
            if (active !== document.body && outside(active)) openAccountMenu(false, { focus: false });
        }));
    }
}

// Botón de acceso arriba a la derecha, en el encabezado nuevo y en el anterior. Con la sesión abierta
// despliega el menú de la cuenta.
function renderAccountLink() {
    const cartButton = $('open-cart');
    if (!cartButton) return;
    let link = $('account-link');
    if (!link) {
        link = document.createElement('a');
        link.id = 'account-link';
        const settings = $('settings-toggle');
        if (settings) {
            // Encabezado nuevo: «Iniciar sesión» va después de «Configuración».
            link.className = 'd-login';
            settings.after(link);
        } else {
            link.className = cartButton.classList.contains('btn') ? 'btn btn-outline btn-small account-link' : 'button outline account-link';
            cartButton.before(link);
        }
    }
    const session = getSession();
    const label = session ? tr('Mi campus', 'My campus') : tr('Iniciar sesión', 'Sign in');
    const name = session ? tr('Mi campus: menú de la cuenta', 'My campus: account menu') : label;
    // Si no cambió ni la sesión ni el idioma no se vuelve a dibujar: el menú puede estar abierto.
    if (accountName === name) return;
    accountName = name;
    link.href = session ? './campus.html' : './login.html';
    link.innerHTML = `${personIcon}<span class="account-label">${label}</span>${session ? accountCaret : ''}`;
    link.setAttribute('aria-label', name);
    if (!accountMenu.isConnected) {
        link.after(accountMenu);
        setupAccountMenu(link);
    }
    openAccountMenu(false, { focus: false });
    if (session) {
        drawAccountMenu();
        paintUnread();
        link.setAttribute('role', 'button');
        link.setAttribute('aria-expanded', 'false');
        link.setAttribute('aria-controls', accountMenu.id);
    } else {
        for (const attribute of ['role', 'aria-expanded', 'aria-controls']) link.removeAttribute(attribute);
        if (['mi-cuenta', 'login'].includes(pageName(location.pathname))) link.setAttribute('aria-current', 'page');
    }
}


// Direcciones con parámetros (curso.html?curso=, escuelas.html?area=, ruta.html?ruta=): la canónica
// apunta a la página del curso, la escuela o la ruta en el idioma que se está viendo.
function canonicalForParams() {
    const pairs = [['curso', 'course', 'curso'], ['area', 'school', 'escuelas'], ['ruta', 'path', 'ruta']];
    // El servidor quita el «.html» de la dirección (/curso?curso=campo); GitHub Pages lo deja.
    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    const [param, kind] = pairs.find(([key, , file]) => params.has(key) && page === file) ?? [];
    if (!param) return;
    let id = params.get(param);
    if (kind === 'school') id = findSchoolId(id);
    // Un curso que no existe no tiene página a la que apuntar.
    if (!id || (kind === 'course' && !findCourse(id))) return;
    const canonical = document.querySelector('link[rel="canonical"]') ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'canonical' }));
    canonical.href = pageUrl(kind, id, lang());
}
onLanguage(() => { try { canonicalForParams(); } catch { /* identificador desconocido */ } });

// Alto del aviso en --env-banner-h, para que las barras laterales fijas no se corten abajo.
function watchBannerHeight(node) {
    const update = () => document.documentElement.style.setProperty('--env-banner-h', `${node.offsetHeight}px`);
    update();
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(node);
}

// Aviso del entorno arriba de la página (demostración o local). En producción no hay aviso.
let watchedBanner = null;
export function renderEnvironmentBanner() {
    const banner = environment.banner;
    let node = document.querySelector('.env-banner');
    // Si el HTML ya trae un aviso escrito, manda el entorno en el que se abre la página, no el del aviso.
    if (!banner) {
        node?.remove();
        document.documentElement.style.removeProperty('--env-banner-h');
        return;
    }
    if (!node) {
        node = document.createElement('div');
        node.setAttribute('role', 'note');
        document.body.prepend(node);
    }
    node.className = `env-banner is-${banner.tone}`;
    node.innerHTML = `<strong>${t(banner.title)}</strong><span>${t(banner.text)}</span>`;
    // El alto se empieza a medir una sola vez: esta función corre en cada cambio de idioma.
    if (node !== watchedBanner) {
        watchedBanner = node;
        watchBannerHeight(node);
    }
}

onLanguage(renderEnvironmentBanner);
// El aviso es una región con nombre: quien usa un lector de pantalla la encuentra y la puede saltar.
onLanguage(() => {
    const banner = document.querySelector('.env-banner');
    banner?.setAttribute('role', 'complementary');
    banner?.setAttribute('aria-label', tr('Aviso del entorno', 'Environment notice'));
});

// Con servidor, si el catálogo no cargó, las páginas con cursos y precios muestran los datos fijos del sitio:
// se dice con claridad y se puede volver a intentar.
const loadNotice = catalogFailed() && document.querySelector('#course-list, #catalog-results, #course-content, #checkout-form') ? document.createElement('div') : null;
if (loadNotice) {
    loadNotice.className = 'load-notice';
    loadNotice.setAttribute('role', 'status');
    document.querySelector('main').prepend(loadNotice);
    loadNotice.addEventListener('click', (event) => { if (event.target.closest('button')) location.reload(); });
    onLanguage(() => {
        loadNotice.innerHTML = `<div class="d-wrap"><p>${tr('No pudimos cargar los cursos. Los precios y las fechas pueden no estar al día.', 'We couldn’t load the courses. Prices and dates may be out of date.')}</p>
            <button class="d-btn is-ghost is-small" type="button">${tr('Volver a intentarlo', 'Try again')}</button></div>`;
    });
}
// Botón de modo claro / oscuro: a la derecha de todo, junto al carrito. Las páginas sin carrito
// (campus y clase) lo llevan junto al selector de idioma.
// A su lado va el botón de accesibilidad (a11y.js).
// En las páginas con el encabezado nuevo, todo eso va dentro del panel «Configuración» (settings.js).
// El buscador entra antes de medir si el encabezado cabe (fitHeader en settings.js).
setupSearch();
const drawThemeToggle = () => renderSettings(t) || renderA11yButton(renderThemeToggle($('open-cart') ?? $('language'), t), t);
onLanguage(drawThemeToggle);
document.addEventListener('solara:theme', drawThemeToggle);
onLanguage(renderFooter);
onLanguage(renderAccountLink);
addEventListener('storage', ({ key }) => { if (key === sessionKey) { renderAccountLink(); countDemoUnread().catch(() => {}); } });
addEventListener('solara:account', renderAccountLink);
countDemoUnread().catch(() => { /* sin el número, el menú funciona igual */ });
onLanguage(renderHtmlTranslations);
markCurrentPage();
setupMobileMenu();
const backToTop = setupBackToTop(tr);
setupSliderTabs();
if (backToTop) onLanguage(backToTop.label);

export { courses, findCourse };

// Las páginas de cursos están en cursos/ y courses/ y usan <base href="../"> (ver scripts/build-seo.mjs)
// para que sus enlaces apunten a la raíz del sitio. Con <base>, un enlace «#temario» llevaría a la
// portada: aquí se queda en la misma página.
if (document.querySelector('base[href]')) {
    document.addEventListener('click', (event) => {
        const anchor = event.target.closest?.('a[href^="#"]');
        if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const hash = anchor.getAttribute('href');
        if (location.hash === hash) document.getElementById(hash.slice(1))?.scrollIntoView();
        else location.hash = hash;
    });
}
