import { renderHelpChat } from './help-chat.js';
import { renderEditorial } from './editorial.js';
import { hasAccess, continueCourse } from './entitlements.js';
import { courses, englishCourses, schools, pageHref, isForSale, saleState, siteTexts } from './data.js';
import { applyTexts } from './texts.js';
import { saleLabel, saleTitleAttr, salePrice, savings, paySoonNote, notifyButton, esc, levelText, lessonsText, usd, videoDuration, getSession, loginToEnrollNotice, pagerButtons } from './ui.js';
import { calm } from './motion.js';
import { favoriteButton } from './favorites.js';
import { paymentsState } from './site-status.js';
import { photoAlt, photoAttrs, showPhoto } from './photos.js';
import { shortDate } from './course-sale.js';
import { offersSpanish } from './environment.js';
import { fadeNextPage, fadeWords, popNumber, shake } from './feel.js';
import { setFieldError } from './field-error.js';

// Ancho de la foto en las tarjetas de curso: una, dos o tres por fila. En el celular ocupa el 83 %, pero se escribe 80vw:
// en una pantalla ×3 de 390 px así alcanza la copia de 960; con 83vw se pasa por 11 px y baja la de 1280.
const cardSizes = '(max-width: 639px) 80vw, (max-width: 860px) 43vw, (max-width: 1580px) 28vw, 445px';

// Estado de los pagos (site-status.js): no cambia mientras la página está abierta.
const payState = paymentsState();
const paySoon = payState === 'soon';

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

// Con los pagos por abrir, los textos que hablan de comprar usan data-soon-* si el elemento lo tiene.
const soonText = (element, target, attribute) => (paySoon && !target ? element.getAttribute(attribute) : null);
applyTexts(document, siteTexts);
const translations = [
    ['data-en', null],
    ['data-en-label', 'aria-label'],
    ['data-en-placeholder', 'placeholder'],
    ['data-en-alt', 'alt'],
    ['data-en-href', 'href']
].flatMap(([attribute, target]) => [...document.querySelectorAll(`[${attribute}]`)].map((element) => ({
    // El HTML está en inglés: data-es* guarda el texto en español y data-en* el inglés.
    element, target, en: soonText(element, target, 'data-soon-en') ?? element.getAttribute(attribute),
    es: soonText(element, target, 'data-soon-es') ?? element.getAttribute(attribute.replace('data-en', 'data-es')) ?? (target ? element.getAttribute(target) : element.textContent)
})));
// Notas sobre el estado de los pagos (data-pay-note): con PayPal activo ya no son ciertas.
const showPayNotes = payState === 'preview' || paySoon;
for (const note of document.querySelectorAll('[data-pay-note]')) note.hidden = !showPayNotes;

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
const currency = (amount) => amount === null || amount === undefined ? tr('Por confirmar', 'To be confirmed') : usd(amount);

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
const coursePage = $('course-content');
let featuredCourse = courses[0];
const cartDialog = $('cart-dialog');
const params = new URLSearchParams(location.search);
// En las páginas estáticas el curso va en <body data-course>; en course.html, en ?course=.
const activeCourse = coursePage ? courses.find((course) => course.id === (document.body.dataset.course ?? params.get('course'))) : undefined;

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
        <img ${photoAttrs(image, '(max-width: 900px) 80vw, 560px')} width="560" height="320" alt="">
        <div class="discovery-body">
            <h3>${esc(title)}</h3>
            <p>${esc(lessons[0]?.[0] ?? '')}</p>
            <div class="featured-progress">
                <progress value="${count}" max="${lessons.length}" aria-label="${tr('Progreso del curso', 'Course progress')}"></progress>
                <span>${count}/${lessons.length} ${tr('clases completadas', 'lessons completed')}</span>
            </div>
            <div class="actions">
                <a class="button primary" href="${pageHref('course', id, language)}">${tr('Ver clase de muestra', 'Watch sample lesson')}</a>
                <a class="button glass" href="${pageHref('course', id, language)}">${tr('Ver temario', 'View syllabus')}</a>
            </div>
        </div>`;
}

// Portada: 6 cursos por página con paginación numerada (en otras páginas se muestran todos).
// La portada muestra los cursos de 3 en 3; las demás listas, de 6 en 6.
const coursesPerPage = document.body.classList.contains('home-ui') ? 3 : 6;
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

    const available = matching.filter((course) => course.sample).length;
    $('results').textContent = matching.length
        ? `${matching.length} ${matching.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')} · ${available} ${available === 1 ? tr('disponible', 'available') : tr('disponibles', 'available')}`
        : tr('No se encontraron cursos. Prueba otra búsqueda o cambia el nivel.', 'No courses found. Try another search or level.');

    const pager = $('course-pages');
    const pages = pager ? Math.max(1, Math.ceil(matching.length / coursesPerPage)) : 1;
    catalogPage = Math.min(Math.max(catalogPage, 1), pages);
    const shown = pager ? matching.slice((catalogPage - 1) * coursesPerPage, catalogPage * coursesPerPage) : matching;
    // Un nivel sin cursos se dice a la vista: #results solo lo lee el lector de pantalla.
    $('course-list').innerHTML = shown.map(courseCard).join('') || ($('level-filter') ? `<p class="home-course-none" aria-hidden="true">${tr('Todavía no hay cursos de este nivel.', 'There are no courses at this level yet.')}</p>` : '');
    // Si la imagen de un curso no existe, la tarjeta usa una foto general en vez de un hueco roto.
    for (const image of $('course-list').querySelectorAll('.home-course-media img')) {
        image.addEventListener('error', () => { if (!image.src.endsWith('/media/field.jpg')) showPhoto(image, 'field', cardSizes); }, { once: true });
    }
    fillCourseTimes($('course-list'));
    if (pager) {
        pager.hidden = pages <= 1;
        pager.innerHTML = pagerButtons(catalogPage, pages, tr);
    }
}

// Tarjeta de curso de la portada (diseño «Oferta académica»): foto con el estado de venta, título,
// descripción, duración, clases y nivel, y abajo el precio por curso con el botón «Ver curso».
// Próximamente: sin precio, solo «Avísame».
function courseCard(course) {
    const { title, description } = courseText(course);
    const state = saleState(course);
    const total = course.lessons.length ? lessonsText(course) : tr('Por anunciar', 'To be announced');
    const stat = (label, value, extra = '') => `<div><dt>${esc(label)}</dt><dd${extra}>${value}</dd></div>`;
    // La duración solo se sabe cuando hay clases abiertas; antes, la casilla dice cuándo se abren (y si falta la fecha, no sale).
    const time = course.sample ? stat(tr('Duración', 'Length'), '—', ` class="home-course-time" data-course-time="${esc(course.id)}"`)
        : course.launchDate ? stat(state === 'soon' ? tr('Se abre (estimado)', 'Opens (est.)') : tr('Se abre', 'Opens'), esc(shortDate(course.launchDate, language).text)) : '';
    const mine = state !== 'soon' && hasAccess(course.id) ? continueCourse(course) : null;
    const bottom = mine
        ? `<span class="home-course-price-box"><span class="home-course-price-label">${tr('En tu campus', 'In your campus')}</span><span class="home-course-price is-owned">${mine.status}</span></span>
            <a class="d-btn is-primary is-small home-course-continue" href="${mine.href}">${mine.label}</a>`
        : state === 'soon'
        ? `<span class="home-course-price-box"><span class="home-course-price-label">${tr('Lanzamiento', 'Launch')}</span><span class="home-course-price">${tr('Próximamente', 'Coming soon')}</span></span>
            ${notifyButton(course, 'home-course-notify')}`
        : `<span class="home-course-price-box">${savings(course) ? '' : `<span class="home-course-price-label">${tr('Pago por curso', 'Pay per course')}</span>`}<span class="home-course-price">${salePrice(course, { until: true })}</span>${paySoonNote()}</span>
            <a class="home-course-link" href="${pageHref('course', course.id, language)}" aria-label="${tr('Ver curso', 'View course')}: ${esc(title)}">${tr('Ver curso', 'View course')} <span aria-hidden="true">→</span></a>`;
    return `
        <article class="card home-course" data-available="${course.sample}" data-state="${state}" data-level="${esc(course.level ?? '')}">
            <div class="home-course-media">
                <img ${photoAttrs(course.image || 'field', cardSizes)} alt="${photoAlt(course.image, language)}" width="640" height="400" loading="lazy">
                <span class="card-badge home-course-state" data-state="${state}"${saleTitleAttr(course)}>${saleLabel(course)}</span>
                ${favoriteButton(course.id, title)}
            </div>
            <div class="home-course-body">
                <h3><a class="home-course-title" href="${pageHref('course', course.id, language)}">${esc(title)}</a></h3>
                <p class="home-course-label">${tr('Descripción', 'Description')}</p>
                <p class="home-course-text">${esc(description)}</p>
                <dl class="home-course-stats">
                    ${time}
                    ${stat(tr('Lecciones', 'Lessons'), esc(total))}
                    ${stat(tr('Nivel', 'Level'), esc(levelText(course.level)), ' class="home-course-level"')}
                </dl>
                <div class="home-course-bottom">${bottom}</div>
            </div>
        </article>`;
}

// Minutos reales de video de cada curso en su tarjeta. Menos de un minuto no se dice ni se redondea: son videos de muestra y no
// cuentan cuánto dura el curso (la casilla no sale, solara-portada.css).
function fillCourseTimes(root) {
    for (const node of root.querySelectorAll('[data-course-time]')) {
        const course = courses.find((item) => item.id === node.dataset.courseTime);
        if (!course?.sample) continue;
        Promise.all(course.lessons.map((_, index) => videoDuration(`./media/${course.id}-${index + 1}.mp4`))).then((values) => {
            const total = values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
            if (Math.round(total) < 60 || !node.isConnected) return;
            const minutes = Math.round(total / 60);
            const time = minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;
            node.textContent = node.dataset.lessons ? `${time} · ${node.dataset.lessons}` : time;
            node.dataset.ready = '';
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
            behavior: calm() ? 'instant' : 'smooth'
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

function renderAddButton() {
    const added = cart.has(activeCourse.id);
    const unavailable = !isForSale(activeCourse);
    const owned = hasAccess(activeCourse.id);
    $('add-course').textContent = owned ? (saleState(activeCourse) === 'presale' ? tr('✓ Reservado', '✓ Pre-ordered') : tr('✓ Ya es tuyo', '✓ Already yours')) : unavailable ? tr('Próximamente', 'Coming soon') : added ? tr('En el carrito', 'In cart') : tr('Añadir al carrito', 'Add to cart');
    $('add-course').disabled = owned || added || unavailable;
}

function renderCourse() {
    const { title, description, lessons } = courseText(activeCourse);
    // Sin clases no hay programa que descargar.
    if ($('course-syllabus')) $('course-syllabus').hidden = !lessons.length;
    document.title = `${title} | ${tr('Curso en línea', 'Online course')} | Solara Field School`;
    $('course-title').textContent = title;
    $('course-description').textContent = description;
    $('course-level').textContent = levelText(activeCourse.level);
    $('course-count').textContent = lessons.length ? lessonsText(activeCourse) : tr('Por anunciar', 'To be announced');
    $('course-price').textContent = saleState(activeCourse) === 'soon' ? tr('Próximamente', 'Coming soon') : currency(activeCourse.price);
    showPhoto($('course-cover'), activeCourse.image, '(max-width: 699px) 80vw, 582px');
    $('course-cover').alt = photoAlt(activeCourse.image, language);
    $('course-content').hidden = false;
    renderAddButton();
}

let cartDrawn = false;
function renderCart() {
    if (!$('cart-items')) return; // El campus no tiene carrito.
    // Los cursos que ya son tuyos salen del carrito: no se vuelven a cobrar.
    const ownedInCart = [...cart].filter((id) => hasAccess(id));
    if (ownedInCart.length) {
        for (const id of ownedInCart) cart.delete(id);
        storeSet('solara-demo-cart', cart);
    }
    const selected = courses.filter((course) => cart.has(course.id) && isForSale(course));
    // Al cargar la página el número aparece ya puesto; después, el cambio se ve.
    if (cartDrawn) popNumber($('cart-count'), String(selected.length));
    else $('cart-count').textContent = selected.length;
    cartDrawn = true;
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
        <li class="cart-row"><img class="cart-thumb" ${photoAttrs(course.image, '84px')} alt="" width="80" height="56"><div class="cart-info"><strong>${esc(courseText(course).title)}</strong><small>${levelText(course.level)} · ${lessons(course.lessons?.length ?? 0)}</small><span class="cart-price">${currency(course.price)}</span></div>
            <button class="cart-remove" type="button" data-remove="${esc(course.id)}" aria-label="${tr('Quitar', 'Remove')} ${esc(courseText(course).title)}">${tr('Quitar', 'Remove')}</button></li>`).join('')}</ul>
        <form class="cart-code" id="cart-code-form" novalidate>
            <label for="cart-code">${tr('¿Tienes un código de descuento?', 'Do you have a discount code?')}</label>
            <div class="cart-code-row"><input id="cart-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="${tr('Escribe tu código', 'Enter your code')}" aria-describedby="cart-code-help"><button type="submit">${tr('Aplicar', 'Apply')}</button></div>
            <small class="feedback-error" id="cart-code-error" role="alert" hidden></small>
            <small id="cart-code-help">${tr('Se revisa y se aplica en la página de pago.', 'It is checked and applied on the payment page.')}</small>
        </form>
        <dl class="cart-sums"><div><dt>${tr('Subtotal', 'Subtotal')}</dt><dd>${total}</dd></div></dl>` : `<p class="cart-empty">${tr('Tu carrito está vacío.', 'Your cart is empty.')} <a href="./catalog.html">${tr('Explorar cursos', 'Browse courses')}</a></p>`;
    $('cart-total').innerHTML = selected.length ? `<span>${tr('Total', 'Total')}</span> <span class="cart-total-amount">${total}</span>` : '';
    $('checkout').disabled = !selected.length;
    renderCartNote();
}

// Nota de pagos del carrito. El párrafo y el botón están escritos en el HTML de cada página para la
// demostración; aquí se dice lo que es cierto hoy en el servidor.
function renderCartNote() {
    const note = cartDialog.querySelector(':scope > .muted:not(#checkout-status)');
    if (note) {
        note.hidden = !showPayNotes;
        if (paySoon) note.textContent = tr('Los pagos se abren pronto. Puedes guardar cursos en tu carrito; todavía no se cobra nada.', 'Payments open soon. You can save courses in your cart; nothing is charged yet.');
    }
    if (paySoon) $('checkout').textContent = tr('Ver mi pedido', 'View my order');
}

$('search')?.addEventListener('input', renderCatalog);
$('course-pages')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    renderCatalog(Number(button.dataset.page));
    const section = $('courses');
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    ($('course-pages').querySelector('[aria-current="page"]') ?? $('course-list').querySelector('a'))?.focus({ preventScroll: true });
});
$('level')?.addEventListener('change', renderCatalog);
// «Ver cursos de nivel inicial»: además de bajar a los cursos, elige ese nivel en el filtro.
document.addEventListener('click', ({ target }) => {
    const link = target.closest?.('[data-level-link]');
    if (link) $('level-filter')?.querySelector(`[data-level="${link.dataset.levelLink}"]`)?.click();
});
// Portada: botones «Todos / Inicial / Intermedio / Avanzado» del filtro por nivel. «Avanzado» sale cuando
// hay algún curso de ese nivel.
const advancedFilter = $('level-filter')?.querySelector('[data-level="Avanzado"]');
if (advancedFilter) advancedFilter.hidden = !courses.some((course) => !course.archived && course.level === 'Avanzado');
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

if (coursePage && !activeCourse) {
    // El curso no está en el catálogo (por ejemplo, se archivó). Las páginas generadas ya traen la ficha
    // escrita en el HTML: se esconde, para no mostrar un precio y un botón de compra que no funcionan, y se
    // pide a los buscadores que no la guarden.
    $('course-missing').hidden = false;
    coursePage.hidden = true;
    const robots = document.querySelector('meta[name="robots"]') ?? document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'robots' }));
    robots.content = 'noindex';
}

if (activeCourse) {
    $('add-course').addEventListener('click', () => {
        cart.add(activeCourse.id);
        storeSet('solara-demo-cart', cart);
        renderAddButton();
        renderCart();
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
// Si la cuenta cambió (por ejemplo, una compra desde otro dispositivo), lo que ya es tuyo sale del carrito.
addEventListener('solara:account', reloadCart);
window.addEventListener('storage', ({ key }) => {
    if (key === 'solara-demo-cart') reloadCart();
    if (key === 'solara-demo-progress') {
        completed.clear();
        for (const id of readSet(key)) completed.add(id);
        if ($('featured-course')) renderFeaturedCourse();
    }
});

$('open-cart')?.addEventListener('click', () => {
    $('checkout-status').textContent = '';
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
function showCodeError(text) {
    $('cart-code-error').textContent = text;
    $('cart-code-error').hidden = !text;
    setFieldError($('cart-code'), 'cart-code-error', Boolean(text));
}
$('cart-items')?.addEventListener('submit', (event) => {
    if (event.target.id !== 'cart-code-form') return;
    event.preventDefault();
    const code = $('cart-code').value.trim();
    if (!code) {
        showCodeError(tr('Escribe un código de descuento.', 'Enter a discount code.'));
        $('cart-code').focus();
        $('cart-code-error').scrollIntoView({ block: 'nearest' });
        shake($('cart-code'));
        return;
    }
    try { sessionStorage.setItem('solara-cart-code', code); } catch { /* se escribe a mano en el pago */ }
    location.href = './checkout.html';
});
$('cart-items')?.addEventListener('input', ({ target }) => {
    if (target.hasAttribute('aria-invalid')) showCodeError('');
});
// El carrito lleva a la página de pago (checkout.html), donde se elige el medio de pago.
$('checkout')?.addEventListener('click', () => {
    if (!cart.size) return;
    // Sin sesión no se puede matricular: se avisa aquí mismo, antes de ir al pago. Con los pagos por abrir
    // todavía no hay matrícula: se deja ver el pedido.
    if (!getSession() && !paySoon) {
        $('checkout-status').innerHTML = loginToEnrollNotice();
        $('checkout-status').querySelector('a').focus();
        return;
    }
    location.href = './checkout.html';
});

// Las páginas estáticas (courses/*, es/courses/*) tienen un idioma propio y enlazan su versión
// en el otro idioma con <link rel="alternate" hreflang>. Si la persona eligió otro idioma, se la lleva ahí.
const pageLanguage = document.documentElement.dataset.pageLang;
// data-file es el archivo local de la versión en ese idioma (href es la dirección pública).
const alternateFor = (lang) => document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`)?.dataset.file;
const goToAlternate = (lang) => {
    const target = alternateFor(lang);
    if (!pageLanguage || lang === pageLanguage || !target) return false;
    // Se arrepintió mientras llegaba esta página: la que sigue también entra con el fundido.
    const { languageFade } = document.documentElement.dataset;
    if (languageFade) try { sessionStorage.setItem('solara-language-fade', languageFade); } catch { /* sin almacenamiento: llega sin fundido */ }
    location.replace(`./${target}${location.search}${location.hash}`);
    return true;
};
const storedLanguage = readSet('solara-language');
const savedLanguage = !offersSpanish ? 'en' : storedLanguage.size ? (storedLanguage.has('en') ? 'en' : 'es') : (pageLanguage ?? 'en');
$('language').value = savedLanguage;
$('language').hidden = !offersSpanish;
language = savedLanguage;
$('language').addEventListener('change', () => {
    language = $('language').value;
    storeSet('solara-language', new Set([language]));
    if (pageLanguage && language !== pageLanguage && alternateFor(language)) { fadeNextPage(() => goToAlternate(language)); return; }
    fadeWords(renderLanguage);
});
if (!goToAlternate(savedLanguage)) renderLanguage();
const cameFrom = Number(document.documentElement.dataset.languageFade);
if (cameFrom) scrollTo({ top: cameFrom, behavior: 'instant' });

