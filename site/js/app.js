import { renderHelpChat } from './help-chat.js';
import { renderEditorial } from './editorial.js';
import { isLessonUnlocked, hasAccess, previewLessons } from './entitlements.js';
import { courses, englishCourses, schools, coursesForSchool, findSchool, pageHref, isForSale, saleState } from './data.js';
import { saleLabel, salePrice, notifyButton, esc, videoDuration, getSession, loginToEnrollNotice } from './ui.js';
import { launchText } from './course-sale.js';

// Enter verified figures only. Set period to { es: '…', en: '…' } for their reporting period.
const metrics = { students: null, clients: null, graduates: null, hours: null, period: null };
let language = 'es';
const tr = (es, en) => language === 'en' ? en : es;
const getLocale = () => tr('es-CR', 'en-US');

function courseText(course) {
    const [title, description, lessons] = englishCourses[course.id];
    return language === 'en' ? { title, description, lessons } : course;
}

function renderMetrics() {
    const number = new Intl.NumberFormat(getLocale());
    document.querySelectorAll('[data-metric]').forEach((item) => {
        const value = metrics[item.dataset.metric];
        item.textContent = value === null ? tr('Por publicar', 'To be published') : number.format(value);
    });
    document.querySelectorAll('[data-period]').forEach((item) => {
        item.hidden = !metrics.period;
        item.textContent = metrics.period?.[language] ?? '';
    });
}

const translations = [
    ['data-en', null],
    ['data-en-label', 'aria-label'],
    ['data-en-placeholder', 'placeholder']
].flatMap(([attribute, target]) => [...document.querySelectorAll(`[${attribute}]`)].map((element) => ({
    // El HTML está en inglés: data-es* guarda el texto en español y data-en* el inglés.
    element, target, en: element.getAttribute(attribute),
    es: element.getAttribute(attribute.replace('data-en', 'data-es')) ?? (target ? element.getAttribute(target) : element.textContent)
})));

const baseTitle = document.title;

function renderLanguage() {
    document.documentElement.lang = language;
    // El HTML viene en inglés. Cada página usa <body data-title-es|data-title-en> si lo tiene.
    const pageTitle = language === 'en' ? document.body.dataset.titleEn : document.body.dataset.titleEs;
    document.title = pageTitle || baseTitle;
    for (const { element, target, es, en } of translations) {
        if (target) element.setAttribute(target, tr(es, en));
        else element.textContent = tr(es, en);
    }
    renderMetrics();
    if ($('course-list')) renderCatalog(catalogPage);
    if ($('featured-course')) renderFeaturedCourse();
    renderDirectories();
    renderEditorial(language);
    renderHelpChat(language);
    if (activeCourse) renderCourse();
    renderCart();
    document.dispatchEvent(new CustomEvent('solara:language', { detail: language }));
}

const $ = (id) => document.getElementById(id);
const currency = (amount) => amount === null || amount === undefined ? tr('Por confirmar', 'To be confirmed') : new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 0 }).format(amount);

function readSet(key) {
    try {
        const stored = JSON.parse(localStorage.getItem(key));
        return new Set(Array.isArray(stored) ? stored : []);
    } catch {
        return new Set();
    }
}

function storeSet(key, values) {
    try {
        localStorage.setItem(key, JSON.stringify([...values]));
    } catch {
        // The current session can still use the catalog when storage is unavailable.
    }
}

const cart = readSet('solara-demo-cart');
const completed = readSet('solara-demo-progress');
const player = $('player');
let featuredCourse = courses[0];
const cartDialog = $('cart-dialog');
const params = new URLSearchParams(location.search);
// En las páginas estáticas el curso va en <body data-course>; en curso.html, en ?curso=.
const activeCourse = player ? courses.find((course) => course.id === (document.body.dataset.course ?? params.get('curso'))) : undefined;
let activeLesson = activeCourse && !params.has('muestra')
    ? Math.max(0, activeCourse.lessons.findIndex((_, index) => !completed.has(lessonKey(index))))
    : 0;

function levelText(level) {
    if (!level) return tr('Nivel por definir', 'Level to be defined');
    return level === 'Inicial' ? tr('Inicial', 'Beginner') : tr('Intermedio', 'Intermediate');
}

function normalize(value) {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function renderFeaturedCourse() {
    const { id, image } = featuredCourse;
    const { title, lessons } = courseText(featuredCourse);
    const count = lessons.filter((_, index) => completed.has(`${id}:${index}`)).length;
    for (const button of $('topic-buttons').querySelectorAll('[data-topic]')) {
        button.setAttribute('aria-pressed', String(button.dataset.topic === id));
    }
    $('featured-course').innerHTML = `
        <img src="./media/${image}.jpg" width="560" height="320" alt="">
        <div class="discovery-body">
            <h3>${title}</h3>
            <p>${lessons[0][0]}</p>
            <div class="featured-progress">
                <progress value="${count}" max="${lessons.length}" aria-label="${tr('Progreso del curso', 'Course progress')}"></progress>
                <span>${count}/${lessons.length} ${tr('clases completadas', 'lessons completed')}</span>
            </div>
            <div class="actions">
                <a class="button primary" href="${pageHref('course', id, language)}?muestra=1#lecciones">${tr('Ver clase de muestra', 'Watch sample lesson')}</a>
                <a class="button glass" href="${pageHref('course', id, language)}">${tr('Ver temario', 'View syllabus')}</a>
            </div>
        </div>`;
}

const reducedMotionPref = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Portada: 6 cursos por página con paginación numerada (en otras páginas se muestran todos).
const coursesPerPage = 6;
let catalogPage = 1;
function renderCatalog(page = 1) {
    catalogPage = typeof page === 'number' ? page : 1;
    // La portada filtra solo por nivel con los botones de #level-filter (como en el diseño).
    const term = normalize($('search')?.value.trim() ?? '');
    const level = $('level-filter')?.querySelector('[aria-pressed="true"]')?.dataset.level ?? $('level')?.value ?? '';
    const topic = $('catalog-topic')?.value ?? '';
    if ($('clear-filters')) $('clear-filters').disabled = !term && !level && !topic;
    const matching = courses.filter((course) => !course.archived
        && (!level || course.level === level)
        && (!topic || course.topic === topic)
        && normalize([course.title, course.description, courseText(course).title, courseText(course).description, course.level].join(' ')).includes(term)
    );

    $('results').textContent = matching.length
        ? `${matching.length} ${matching.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')} · ${matching.filter((course) => course.sample).length} ${tr('disponibles', 'available')}`
        : tr('No se encontraron cursos. Prueba otra búsqueda o cambia el nivel.', 'No courses found. Try another search or level.');

    const pager = $('course-pages');
    const pages = pager ? Math.max(1, Math.ceil(matching.length / coursesPerPage)) : 1;
    catalogPage = Math.min(Math.max(catalogPage, 1), pages);
    const shown = pager ? matching.slice((catalogPage - 1) * coursesPerPage, catalogPage * coursesPerPage) : matching;
    $('course-list').innerHTML = shown.map(courseCard).join('');
    // Si la imagen de un curso no existe, la tarjeta usa una foto general en vez de un hueco roto.
    for (const image of $('course-list').querySelectorAll('.home-course-media img')) {
        image.addEventListener('error', () => { if (!image.src.endsWith('/media/field.jpg')) image.src = './media/field.jpg'; }, { once: true });
    }
    fillCourseTimes($('course-list'));
    if (pager) {
        pager.hidden = pages <= 1;
        const pageLabel = (number) => tr(`Página ${number}`, `Page ${number}`);
        pager.innerHTML = `<button class="page-step" type="button" data-page="${catalogPage - 1}" ${catalogPage === 1 ? 'disabled' : ''} aria-label="${tr('Página anterior', 'Previous page')}">←</button>
            <ol>${Array.from({ length: pages }, (_, index) => `<li><button class="page-dot" type="button" data-page="${index + 1}" aria-label="${pageLabel(index + 1)}" ${index + 1 === catalogPage ? 'aria-current="page"' : ''}>${index + 1}</button></li>`).join('')}</ol>
            <button class="page-step" type="button" data-page="${catalogPage + 1}" ${catalogPage === pages ? 'disabled' : ''} aria-label="${tr('Página siguiente', 'Next page')}">→</button>`;
    }
}

// Tarjeta de curso de la portada (diseño «Oferta académica»): foto con el estado de venta, título,
// descripción, duración, clases y nivel, y abajo el precio por curso con la flecha al curso.
// Próximamente: sin precio, solo «Avísame».
function courseCard(course) {
    const { title, description } = courseText(course);
    const state = saleState(course);
    const lessons = course.lessons.length;
    const lessonsText = `${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}`;
    const stat = (label, value, extra = '') => `<div><dt>${esc(label)}</dt><dd${extra}>${value}</dd></div>`;
    const bottom = state === 'soon'
        ? `<span class="home-course-price-box"><span class="home-course-price-label">${tr('Lanzamiento', 'Launch')}</span><span class="home-course-price">${tr('Próximamente', 'Coming soon')}</span></span>
            ${notifyButton(course, 'home-course-notify')}`
        : `<span class="home-course-price-box"><span class="home-course-price-label">${tr('Pago por curso', 'Pay per course')}</span><span class="home-course-price">${salePrice(course)}</span></span>
            <a class="home-course-link" href="${pageHref('course', course.id, language)}" aria-label="${tr('Ver curso', 'View course')}: ${esc(title)}"><span aria-hidden="true">→</span></a>`;
    return `
        <article class="card home-course" data-available="${course.sample}" data-state="${state}" data-level="${esc(course.level ?? '')}">
            <div class="home-course-media">
                <img src="./media/${esc(course.image || 'field')}.jpg" alt="" width="640" height="400" loading="lazy">
                <span class="card-badge home-course-state" data-state="${state}">${saleLabel(course)}</span>
            </div>
            <div class="home-course-body">
                <h3>${esc(title)}</h3>
                <p class="home-course-label">${tr('Descripción', 'Description')}</p>
                <p class="home-course-text">${esc(description)}</p>
                <dl class="home-course-stats">
                    ${stat(tr('Duración', 'Length'), '—', ` class="home-course-time" data-course-time="${esc(course.id)}"`)}
                    ${stat(tr('Lecciones', 'Lessons'), esc(lessonsText))}
                    ${stat(tr('Nivel', 'Level'), esc(levelText(course.level)), ' class="home-course-level"')}
                </dl>
                <div class="home-course-bottom">${bottom}</div>
            </div>
        </article>`;
}

// Minutos reales de video de cada curso en su tarjeta («12 min · 2 clases»).
function fillCourseTimes(root) {
    for (const node of root.querySelectorAll('[data-course-time]')) {
        const course = courses.find((item) => item.id === node.dataset.courseTime);
        if (!course?.sample) continue;
        Promise.all(course.lessons.map((_, index) => videoDuration(`./media/${course.id}-${index + 1}.mp4`))).then((values) => {
            const total = values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
            if (!total || !node.isConnected) return;
            const minutes = Math.max(1, Math.round(total / 60));
            const time = minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;
            node.textContent = node.dataset.lessons ? `${time} · ${node.dataset.lessons}` : time;
        });
    }
}

function renderDirectories() {
    if (document.body.classList.contains('directory-page') && $('course-list')) {
        document.title = `${tr('Catálogo', 'Course catalog')} | Solara Field School`;
    }
    if ($('pricing-courses')) {
        $('pricing-courses').innerHTML = courses.filter((course) => !course.archived).map(courseCard).join('');
        document.title = `${tr('Precios', 'Prices')} | Solara Field School`;
    }

    updateSchoolRail();
}

function updateSchoolRail() {
    const rail = $('school-rail');
    if (!rail) return;
    const end = rail.scrollWidth - rail.clientWidth;
    $('school-controls').hidden = end <= 1;
    $('schools-prev').disabled = rail.scrollLeft <= 1;
    $('schools-next').disabled = rail.scrollLeft >= end - 1;
}

const rail = $('school-rail');
if (rail) {
    rail.addEventListener('scroll', updateSchoolRail, { passive: true });
    window.addEventListener('resize', updateSchoolRail);
    for (const [id, direction] of [['schools-prev', -1], ['schools-next', 1]]) {
        $(id).addEventListener('click', () => rail.scrollBy({
            left: direction * rail.clientWidth * .7,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        }));
    }
}

const navigationToggle = $('navigation-toggle');
if (navigationToggle) {
    const navigation = $('main-navigation');
    const closeMenu = () => navigationToggle.setAttribute('aria-expanded', 'false');
    navigationToggle.addEventListener('click', () => {
        const expanded = navigationToggle.getAttribute('aria-expanded') === 'true';
        navigationToggle.setAttribute('aria-expanded', String(!expanded));
    });
    navigation.addEventListener('click', closeMenu);
    navigationToggle.closest('header').addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && navigationToggle.getAttribute('aria-expanded') === 'true') {
            closeMenu();
            navigationToggle.focus();
        }
    });
}

function lessonKey(index) {
    return `${activeCourse.id}:${index}`;
}

// Íconos de la lista de clases del aula virtual: candado (bloqueada), visto (completada) y reproducir.
const lessonIcons = {
    lock: '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="5" y="11" width="14" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="m5 12 5 5L20 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.5v7l5.5-3.5Z" fill="currentColor"/></svg>'
};

function renderProgress() {
    const count = activeCourse.lessons.filter((_, index) => completed.has(lessonKey(index))).length;
    $('progress').textContent = tr(`${count} de ${activeCourse.lessons.length} clases completadas`, `${count} of ${activeCourse.lessons.length} lessons completed`);
    if ($('progress-bar')) $('progress-bar').style.width = `${Math.round((count / activeCourse.lessons.length) * 100)}%`;
    $('lessons').innerHTML = courseText(activeCourse).lessons.map(([title], index) => {
        const done = completed.has(lessonKey(index));
        const locked = activeCourse.sample && !isLessonUnlocked(activeCourse, index);
        return `<button class="lesson" type="button" data-lesson="${index}" data-done="${done}" data-locked="${locked}" aria-current="${index === activeLesson}">
            <span class="check-mark" aria-hidden="true">${locked ? lessonIcons.lock : done ? lessonIcons.check : lessonIcons.play}</span>${locked ? `<span class="sr-only">${tr('Bloqueada:', 'Locked:')} </span>` : ''}
            <span class="lesson-name">${done ? `<span class="sr-only">${tr('Completada:', 'Completed:')} </span>` : ''}${index + 1}. ${title}</span>
            ${activeCourse.sample ? `<small class="lesson-time" data-duration-src="./media/${activeCourse.id}-${index + 1}.mp4"></small>` : ''}
        </button>`;
    }).join('');
    document.dispatchEvent(new CustomEvent('solara:progress'));
    // Una clase bloqueada no se puede marcar como vista.
    $('complete-lesson').hidden = !isLessonUnlocked(activeCourse, activeLesson);
    $('complete-lesson').textContent = completed.has(lessonKey(activeLesson))
        ? tr('Marcar como pendiente', 'Mark as incomplete')
        : tr('Marcar como completada', 'Mark as complete');
}

function selectLesson(index, focus = false) {
    activeLesson = index;
    const [title, description] = courseText(activeCourse).lessons[index];
    $('lesson-title').textContent = `${index + 1}. ${title}`;
    $('lesson-description').textContent = description;
    $('video-status').textContent = '';
    $('video-language').hidden = language === 'es';
    player.poster = `./media/${activeCourse.image}.jpg`;
    if (!activeCourse.sample) {
        player.removeAttribute('src');
        // Early Bird: el curso ya se puede reservar, pero las clases se abren el día del lanzamiento.
        const opens = launchText(activeCourse.launchDate, language);
        $('video-status').textContent = saleState(activeCourse) === 'presale'
            ? tr(`Las clases se abren el ${opens}. Si ya reservaste el curso, ese día aparecen aquí.`, `Lessons open on ${opens}. If you already pre-ordered the course, they will appear here that day.`)
            : tr('Esta lección está en preparación. Puedes ver los cursos disponibles en el catálogo.', 'This lesson is being prepared. You can browse the available courses in the catalog.');
        renderProgress();
        return;
    }
    // Clase bloqueada: no se carga el video y se ofrece desbloquear el curso con un pago.
    const lock = $('lesson-lock');
    if (!isLessonUnlocked(activeCourse, index)) {
        player.pause();
        player.removeAttribute('src');
        player.load();
        if (lock) {
            lock.hidden = false;
            lock.innerHTML = `<span class="lesson-lock-icon" aria-hidden="true">${lessonIcons.lock}</span>
                <strong>${tr('Clase bloqueada', 'Locked lesson')}</strong>
                <span>${!isForSale(activeCourse) ? tr('El curso todavía no está a la venta.', 'The course is not on sale yet.') : tr(`Compra el curso para ver sus ${activeCourse.lessons.length} clases. ${previewLessons() ? 'La primera es gratis.' : ''}`, `Buy the course to watch its ${activeCourse.lessons.length} lessons. ${previewLessons() ? 'The first one is free.' : ''}`)}</span>
                ${!isForSale(activeCourse) ? '' : `<button class="d-btn is-primary is-small" type="button" data-unlock>${tr('Desbloquear ahora', 'Unlock now')} · ${currency(activeCourse.price)}</button>`}`;
        }
        $('video-status').textContent = tr('Esta clase está bloqueada hasta que pagues el curso.', 'This lesson is locked until you pay for the course.');
        renderProgress();
        if (focus) $('lessons').querySelector(`[data-lesson="${index}"]`).focus();
        return;
    }
    if (lock) lock.hidden = true;
    const source = `./media/${activeCourse.id}-${index + 1}.mp4`;
    if (player.getAttribute('src') !== source || player.error) player.src = source;
    renderProgress();
    if (focus) $('lessons').querySelector(`[data-lesson="${index}"]`).focus();
}

function renderAddButton() {
    const added = cart.has(activeCourse.id);
    const unavailable = !isForSale(activeCourse);
    const owned = hasAccess(activeCourse.id);
    $('add-course').textContent = owned ? (saleState(activeCourse) === 'presale' ? tr('✓ Reservado', '✓ Pre-ordered') : tr('✓ Ya es tuyo', '✓ Already yours')) : unavailable ? tr('Próximamente', 'Coming soon') : added ? tr('En el carrito', 'In cart') : tr('Añadir al carrito', 'Add to cart');
    $('add-course').disabled = owned || added || unavailable;
}

function renderCourse() {
    const { title, description, lessons } = courseText(activeCourse);
    document.title = `${title} | Solara Field School`;
    $('course-title').textContent = title;
    $('course-description').textContent = description;
    $('course-level').textContent = levelText(activeCourse.level);
    $('course-count').textContent = `${lessons.length} ${lessons.length === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}`;
    $('course-price').textContent = saleState(activeCourse) === 'soon' ? tr('Próximamente', 'Coming soon') : currency(activeCourse.price);
    $('course-cover').src = `./media/${activeCourse.image}.jpg`;
    $('course-outcomes').replaceChildren(...lessons.map(([, outcome]) => {
        const item = document.createElement('li');
        item.textContent = outcome;
        return item;
    }));
    $('course-content').hidden = false;
    renderAddButton();
    selectLesson(activeLesson);
}

function renderCart() {
    if (!$('cart-items')) return; // El campus no tiene carrito.
    // Los cursos que ya son tuyos salen del carrito: no se vuelven a cobrar.
    const ownedInCart = [...cart].filter((id) => hasAccess(id));
    if (ownedInCart.length) {
        for (const id of ownedInCart) cart.delete(id);
        storeSet('solara-demo-cart', cart);
    }
    const selected = courses.filter((course) => cart.has(course.id) && isForSale(course));
    $('cart-count').textContent = selected.length;
    // Con el carrito vacío el encabezado no muestra el número (ver theme.css).
    $('open-cart').dataset.count = String(selected.length);
    const total = currency(selected.reduce((sum, course) => sum + course.price, 0));
    const count = (amount) => tr(`${amount} ${amount === 1 ? 'curso' : 'cursos'}`, `${amount} ${amount === 1 ? 'course' : 'courses'}`);
    const lessons = (amount) => tr(`${amount} ${amount === 1 ? 'clase' : 'clases'}`, `${amount} ${amount === 1 ? 'lesson' : 'lessons'}`);
    // Etiqueta «1 curso» junto al título (el marcado del diálogo es igual en todas las páginas).
    const title = $('cart-title');
    let badge = $('cart-badge');
    if (!badge && title) {
        badge = Object.assign(document.createElement('span'), { id: 'cart-badge', className: 'cart-badge' });
        title.after(badge);
    }
    if (badge) {
        badge.textContent = count(selected.length);
        badge.hidden = !selected.length;
    }
    $('cart-items').innerHTML = selected.length ? `<ul class="cart-list">${selected.map((course) => `
        <li class="cart-row"><img class="cart-thumb" src="./media/${course.image}.jpg" alt="" width="80" height="56"><div class="cart-info"><strong>${courseText(course).title}</strong><small>${levelText(course.level)} · ${lessons(course.lessons?.length ?? 0)}</small><span class="cart-price">${currency(course.price)}</span></div>
            <button class="cart-remove" type="button" data-remove="${course.id}" aria-label="${tr('Quitar', 'Remove')} ${courseText(course).title}">${tr('Quitar', 'Remove')}</button></li>`).join('')}</ul>
        <form class="cart-code" id="cart-code-form" novalidate>
            <label for="cart-code">${tr('¿Tienes un código de descuento?', 'Do you have a discount code?')}</label>
            <div class="cart-code-row"><input id="cart-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="${tr('Escribe tu código', 'Enter your code')}" aria-describedby="cart-code-help"><button type="submit">${tr('Aplicar', 'Apply')}</button></div>
            <small id="cart-code-help">${tr('Se revisa y se aplica en la página de pago.', 'It is checked and applied on the payment page.')}</small>
        </form>
        <dl class="cart-sums"><div><dt>${tr('Subtotal', 'Subtotal')}</dt><dd>${total}</dd></div></dl>` : `<p class="cart-empty">${tr('Tu carrito está vacío.', 'Your cart is empty.')} <a href="./catalogo.html">${tr('Explorar cursos', 'Browse courses')}</a></p>`;
    $('cart-total').innerHTML = selected.length ? `<span>${tr('Total', 'Total')}</span> <span class="cart-total-amount">${total}</span>` : '';
    $('checkout').disabled = !selected.length;
}

$('search')?.addEventListener('input', renderCatalog);
$('course-pages')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    renderCatalog(Number(button.dataset.page));
    const section = $('cursos');
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ behavior: reducedMotionPref() ? 'auto' : 'smooth', block: 'start' });
    ($('course-pages').querySelector('[aria-current="page"]') ?? $('course-list').querySelector('a'))?.focus({ preventScroll: true });
});
$('level')?.addEventListener('change', renderCatalog);
// Portada: botones «Todos / Inicial / Intermedio» del filtro por nivel.
$('level-filter')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-level]');
    if (!button) return;
    for (const other of $('level-filter').querySelectorAll('[data-level]')) other.setAttribute('aria-pressed', String(other === button));
    renderCatalog();
});
$('catalog-topic')?.addEventListener('change', renderCatalog);
$('find-lessons')?.addEventListener('click', () => {
    requestAnimationFrame(() => $('search').focus({ preventScroll: true }));
});
$('clear-filters')?.addEventListener('click', () => {
    for (const id of ['search', 'level', 'catalog-topic']) $(id).value = '';
    $('search').focus();
    renderCatalog();
});
$('topic-buttons')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-topic]');
    if (button) {
        featuredCourse = courses.find((course) => course.id === button.dataset.topic);
        renderFeaturedCourse();
    }
});

if (player && !activeCourse) $('course-missing').hidden = false;

if (activeCourse) {
    $('lessons').addEventListener('click', (event) => {
        const button = event.target.closest('[data-lesson]');
        if (button) selectLesson(Number(button.dataset.lesson), true);
    });
    player.addEventListener('error', () => {
        $('video-status').textContent = tr('No se pudo cargar el video. Selecciona la lección de nuevo para reintentar.', 'Could not load the video. Select the lesson again to retry.');
    });
    player.addEventListener('ended', () => {
        completed.add(lessonKey(activeLesson));
        storeSet('solara-demo-progress', completed);
        renderProgress();
    });
    $('complete-lesson').addEventListener('click', () => {
        const key = lessonKey(activeLesson);
        if (completed.has(key)) completed.delete(key);
        else completed.add(key);
        storeSet('solara-demo-progress', completed);
        renderProgress();
    });
    $('lesson-lock')?.addEventListener('click', (event) => {
        if (event.target.closest('[data-unlock]')) $('add-course').click();
    });
    $('add-course').addEventListener('click', () => {
        cart.add(activeCourse.id);
        storeSet('solara-demo-cart', cart);
        renderAddButton();
        renderCart();
        player.pause();
        $('checkout-status').textContent = '';
        cartDialog.showModal();
    });
}

function reloadCart() {
    cart.clear();
    for (const id of readSet('solara-demo-cart')) cart.add(id);
    renderCart();
    if (activeCourse) renderAddButton();
}
addEventListener('solara:cart', reloadCart);
window.addEventListener('storage', ({ key }) => {
    if (key === 'solara-demo-cart') reloadCart();
    if (key === 'solara-demo-progress') {
        completed.clear();
        for (const id of readSet(key)) completed.add(id);
        if (activeCourse) renderProgress();
        if ($('featured-course')) renderFeaturedCourse();
    }
});

$('open-cart')?.addEventListener('click', () => {
    $('checkout-status').textContent = '';
    player?.pause();
    cartDialog.showModal();
});
$('cart-items')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove]');
    if (!button) return;
    cart.delete(button.dataset.remove);
    storeSet('solara-demo-cart', cart);
    renderCart();
    if (activeCourse) renderAddButton();
    dispatchEvent(new CustomEvent('solara:cart', { detail: { from: 'dialog' } }));
    ($('cart-items').querySelector('[data-remove]') ?? cartDialog.querySelector('form button')).focus();
});
// El código del carrito se guarda para esta pestaña y se revisa en la página de pago.
$('cart-items')?.addEventListener('submit', (event) => {
    if (event.target.id !== 'cart-code-form') return;
    event.preventDefault();
    const code = $('cart-code').value.trim();
    if (!code) {
        $('checkout-status').textContent = tr('Escribe un código de descuento.', 'Enter a discount code.');
        $('cart-code').focus();
        return;
    }
    try { sessionStorage.setItem('solara-cart-code', code); } catch { /* se escribe a mano en el pago */ }
    location.href = './pago.html';
});
// El carrito lleva a la página de pago (pago.html), donde se elige el medio de pago.
$('checkout')?.addEventListener('click', () => {
    if (!cart.size) return;
    // Sin sesión no se puede matricular: se avisa aquí mismo, antes de ir al pago.
    if (!getSession()) {
        $('checkout-status').innerHTML = loginToEnrollNotice();
        $('checkout-status').querySelector('a').focus();
        return;
    }
    location.href = './pago.html';
});

// Las páginas estáticas (cursos/*, courses/*) tienen un idioma propio y enlazan su versión
// en el otro idioma con <link rel="alternate" hreflang>. Si la persona eligió otro idioma, se la lleva ahí.
const pageLanguage = document.documentElement.dataset.pageLang;
// data-file es el archivo local de la versión en ese idioma (href es la dirección pública).
const alternateFor = (lang) => document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`)?.dataset.file;
const goToAlternate = (lang) => {
    const target = alternateFor(lang);
    if (!pageLanguage || lang === pageLanguage || !target) return false;
    location.replace(`./${target}${location.search}${location.hash}`);
    return true;
};
const storedLanguage = readSet('solara-language');
const savedLanguage = storedLanguage.size ? (storedLanguage.has('en') ? 'en' : 'es') : (pageLanguage ?? 'en');
$('language').value = savedLanguage;
language = savedLanguage;
$('language').addEventListener('change', () => {
    language = $('language').value;
    storeSet('solara-language', new Set([language]));
    if (goToAlternate(language)) return;
    renderLanguage();
});
if (!goToAlternate(savedLanguage)) renderLanguage();

if (activeCourse && location.hash === '#lecciones') {
    requestAnimationFrame(() => $('lecciones').scrollIntoView());
}
