// 25–29 · Ficha de curso. app.js gestiona el reproductor, el progreso y el carrito;
// este módulo añade el hero, el temario por clases, la vista previa, el equipo y las opiniones.
import { courses, findCourse, findPath, pathsForCourse, schools, waves, isForSale, saleState } from './data.js';
import { $, t, tr, esc, params, courseText, lessonVideo, videoDuration, icons, onLanguage, setTitle, readProgress, link, price, savings, regularMark, savingsMark, levelText, lessonsText, courseCardUI, getSession, loginToEnrollNotice, notifiedCourses } from './ui.js';
import { calm } from './motion.js';
import { isLessonUnlocked, hasAccess, continueCourse } from './entitlements.js';
import { launchText, shortDate } from './course-sale.js';
import { courseVideoLine } from './lesson-extras.js';
import { openNotify } from './notify.js';
import { backend, account, api } from './backend.js';
import { catalogFailed, paymentsSoon } from './site-status.js';
import { posterUrl, photoAttrs } from './photos.js';
import { postmark } from './postmark.js';
import { publishedPosts, postHref } from './post-list.js';
import { dayFile } from './calendar-file.js';
import { saveFile } from './save-file.js';
import { shareLink, shareNotice } from './share-link.js';
import { previewing, preview } from './course-preview.js';
import { setFieldError } from './field-error.js';
import { shake, working } from './feel.js';

const course = findCourse(document.body.dataset.course ?? params.get('course'));
// Estado de venta (Próximamente, Early Bird o Disponible) y fecha de lanzamiento en el idioma actual.
const state = () => saleState(course);
const language = () => tr('es', 'en');
const launch = () => launchText(course.launchDate, language());

// Íconos pequeños de la ficha (candado, visto y reproducir), en SVG para que tomen el color del texto.
const marks = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.5v7l5.5-3.5Z" fill="currentColor"/></svg>'
};

// Tarjeta «Tu progreso» del hero: anillo, siguiente clase y enlace a la hoja de progreso de Mi cuenta. Es de
// quien ya tiene el curso; a quien todavía no, se le ofrece la primera clase si es de muestra.
function renderProgressCard() {
    const card = $('course-progress-card');
    card.hidden = !course.sample || !isLessonUnlocked(course, 0);
    if (card.hidden) return;
    const { lessons } = courseText(course);
    if (!hasAccess(course.id)) {
        card.dataset.status = 'sample';
        card.innerHTML = `<span class="cd-ring" aria-hidden="true">${marks.play}</span>
        <div class="cpc-body">
            <p class="cpc-label">${tr('Clase de muestra', 'Sample lesson')}</p>
            <strong>${esc(lessons[0][0])}</strong>
            <small>${tr('Puedes verla ahora, antes de decidir.', 'You can watch it now, before you decide.')}</small>
        </div>
        <div class="cpc-actions"><button class="d-btn is-primary is-small" type="button" data-sample>${tr('Ver clase de muestra', 'Watch sample lesson')}</button></div>`;
        return;
    }
    const progress = readProgress();
    const done = lessons.filter((_, index) => progress.has(`${course.id}:${index}`)).length;
    const percent = Math.round((done / lessons.length) * 100);
    const next = lessons.findIndex((_, index) => !progress.has(`${course.id}:${index}`));
    card.dataset.status = done === 0 ? 'new' : next === -1 ? 'done' : 'active';
    // El porcentaje va en un recuadro (como en el diseño); conserva la clase y la etiqueta del anillo.
    const target = next === -1 ? 0 : next;
    card.innerHTML = `<span class="progress-ring cd-ring" role="img" aria-label="${percent}% ${tr('completado', 'complete')}">${percent}%</span>
        <div class="cpc-body">
            <p class="cpc-label">${tr('Tu progreso', 'Your progress')}</p>
            <strong>${tr(`${done} de ${lessons.length} clases completadas`, `${done} of ${lessons.length} lessons completed`)}</strong>
            <small>${next === -1
                ? tr('Curso completado. Ya puedes repasar cualquier clase.', 'Course completed. You can review any lesson.')
                : `${tr('Siguiente', 'Next')}: ${next + 1}. ${esc(lessons[next][0])}`}</small>
        </div>
        <div class="cpc-actions">
            <a class="d-btn is-primary is-small" href="./campus.html#course/${course.id}/${target + 1}">${next === -1 ? tr('Repasar', 'Review') : done ? tr(`Continuar clase ${target + 1}`, `Continue lesson ${target + 1}`) : tr(`Empezar clase ${target + 1}`, `Start lesson ${target + 1}`)}</a>
        </div>
        <span class="cpl-bar cd-progress-bar" aria-hidden="true"><span style="width:${percent}%"></span></span>
        <p class="cpc-note">${backend ? tr('Se guarda en tu cuenta.', 'Saved in your account.') : tr('Se guarda en este navegador.', 'Saved in this browser.')} <a href="./campus.html#progress">${tr('Hoja de progreso', 'Progress sheet')}</a></p>`;
}

const phone = matchMedia('screen and (max-width: 640px)');
// En el celular la compra va antes que los datos y las ventajas, y «Tu progreso» dentro de su tarjeta: así se ve, así se recorre
// con el teclado y así lo lee un lector de pantalla. Las piezas se mueven, no se dibujan otra vez: lo escrito no se pierde.
function arrange() {
    const [summary, more, card] = [document.querySelector('.cd-summary'), $('course-more'), $('course-progress-card')];
    const focused = document.activeElement;
    const after = [$('course-stats'), $('course-price'), card, document.querySelector('.hero-points'), $('course-practice'), $('course-wait')].filter(Boolean);
    if (!phone.matches) {
        if ($('course-stats').parentElement !== summary) summary.append(...after);
    } else {
        if ($('course-stats').parentElement !== more) more.append(...after);
        // Con el curso ya tuyo, el avance queda encima de su botón; la clase de muestra, después de comprar.
        const [place, next] = hasAccess(course.id) ? ['buy-now', $('buy-now')] : ['scholarship-toggle', $('scholarship-toggle')];
        if (card.nextElementSibling?.id !== place) next.before(card);
    }
    if (focused !== document.activeElement) focused.focus({ preventScroll: true });
}

// Cuánto dura, con su unidad: «24 s», «1 min 45 s» o «12 min». «0:24» se lee como una hora.
const lengthText = (seconds) => { const total = Math.round(seconds); return [total >= 60 && `${Math.floor(total / 60)} min`, total % 60 && `${total % 60} s`].filter(Boolean).join(' '); };

// La foto de arriba. El botón de reproducir solo sale si hay una clase de muestra que se puede ver ya; si no, un candado dice cómo se abren.
function renderPreviewPlay() {
    const open = course.sample && isLessonUnlocked(course, 0);
    const playing = Boolean($('lesson-preview').querySelector('video'));
    $('preview-play').hidden = !open || playing;
    $('preview-play').querySelector('span').innerHTML = icons.play;
    $('preview-play').setAttribute('aria-label', tr(`Reproducir la primera clase de ${courseText(course).title}`, `Play the first lesson of ${courseText(course).title}`));
    $('preview-caption').innerHTML = open ? `${marks.play}${tr('Vista previa: primera clase', 'Preview: first lesson')}` : `${marks.lock}${tr('Las clases se desbloquean al comprar el curso', 'Lessons unlock when you buy the course')}`;
    $('preview-caption').hidden = !course.sample || playing;
}

function renderHero() {
    // Próximamente: la ficha solo muestra lo básico y «Avísame» (ver ui.css).
    $('course-content').dataset.saleState = state();
    const school = schools.find((entry) => entry.topic === course.topic);
    const path = findPath(params.get('path')) ?? pathsForCourse(course.id)[0];
    const { title } = courseText(course);
    // El mismo título que tiene escrito la página del curso para los buscadores (scripts/build-seo.mjs).
    setTitle(`${title} | ${tr('Curso en línea', 'Online course')}`);
    $('course-breadcrumbs').innerHTML = `<li><a href="./catalog.html">${tr('Cursos', 'Courses')}</a></li>
        ${school ? `<li><a href="${`./catalog.html?school=${school.id}`}">${esc(t(school.title))}</a></li>` : ''}
        ${path ? `<li><a href="${`./catalog.html?path=${path.id}`}">${esc(t(path.title))}</a></li>` : ''}`;
    // Estado comercial; la ola de lanzamiento solo si el curso tiene una.
    const wave = course.wave && waves[course.wave] ? ` · ${t(waves[course.wave])}` : '';
    $('course-status').textContent = { available: tr('Curso disponible', 'Course available'), presale: `Early Bird · ${tr('se abre el', 'opens on')} ${launch()}`, soon: `${tr('Próximamente', 'Coming soon')}${wave}` }[state()];
    $('course-audience').hidden = !course.audience;
    $('course-audience').textContent = course.audience ? `${tr('Dirigido a', 'For')}: ${t(course.audience)}` : '';
    $('course-level').textContent = course.level ? levelText(course.level) : tr('Por definir', 'To be defined');
    // Sin clases abiertas no hay duración ni nada que reproducir: se dice cuándo abre.
    $('stat-length').hidden = !course.sample;
    $('stat-opens').hidden = course.sample || !course.launchDate;
    $('opens-sure').hidden = state() === 'soon';
    $('opens-maybe').hidden = state() !== 'soon';
    $('course-opens').textContent = course.launchDate ? shortDate(course.launchDate, language()).text : '';
    // El mismo dato de «Este curso incluye»; de un curso en preparación todavía no se dice.
    $('stat-language').hidden = state() === 'soon';
    $('course-language').innerHTML = course.sample ? `${tr('Español', 'Spanish')} <small>${tr('con textos en inglés', 'with English text')}</small>` : tr('Inglés', 'English');
    renderOpening();
    renderPreviewPlay();
    // Hasta tres renglones con lo que trabajan las clases; el programa completo sigue en el PDF.
    // (Recién publicado, el navegador puede tener la página anterior, sin este bloque.)
    const practice = courseText(course).lessons.map(([, text]) => text).filter(Boolean).slice(0, 3);
    if ($('course-practice')) {
        $('course-practice').hidden = state() === 'soon' || !practice.length;
        $('practice-list').innerHTML = practice.map((text) => `<li>${esc(text)}</li>`).join('');
    }
    if (course.sample) {
        Promise.all(course.lessons.map((_, index) => videoDuration(lessonVideo(course, index)))).then((values) => {
            $('course-duration').textContent = values.every(Number.isFinite) ? lengthText(values.reduce((sum, value) => sum + value, 0)) : '—';
        });
    }
}

// Early Bird: sobre la foto va el matasellos con el día en que se abren las clases y un botón para guardarlo en el calendario.
// Una fecha estimada no lleva ni lo uno ni lo otro: parecería segura.
function renderOpening() {
    const preview = $('lesson-preview');
    preview.querySelectorAll('.postmark, .cd-calendar').forEach((node) => node.remove());
    if (state() !== 'presale') return;
    const label = tr(`Las clases se abren el ${launch()}`, `Lessons open on ${launch()}`);
    preview.insertAdjacentHTML('beforeend', `<button class="cd-calendar" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v4.6M9.7 15.3h4.6"/></svg>${tr('Agregar a mi calendario', 'Add to my calendar')}</button>${postmark({ date: shortDate(course.launchDate, language()), top: tr('ABRE EL CURSO', 'LESSONS OPEN'), label })}`);
    preview.querySelector('.cd-calendar').addEventListener('click', () => {
        const { title } = courseText(course);
        const url = new URL(link('course', course.id), document.baseURI).href;
        const file = dayFile({
            id: `apertura-${course.id}`, date: course.launchDate, url,
            title: tr(`Se abre el curso: ${title}`, `Course opens: ${title}`),
            text: tr(`Ese día se abren las clases en tu campus. Si la fecha cambia, este evento no se entera: confírmala en ${url}`, `Lessons open in your campus that day. If the date changes, this event will not update: check it at ${url}`)
        });
        saveFile(new Blob([file], { type: 'text/calendar;charset=utf-8' }), `solara-${course.id}.ics`);
        showMessage(() => esc(tr('Archivo descargado. Ábrelo para agregar la fecha a tu calendario.', 'File downloaded. Open it to add the date to your calendar.')), false, 'buy');
    });
}

// Curso por abrir: el artículo del blog que va con el curso.
// Sin artículo, el bloque no sale. Con los pagos por abrir, la tarjeta de compra crece con sus avisos: en pantallas anchas la
// lectura ocupa ese alto junto a ella («is-beside»), para que «Este curso incluye» no se estire con renglones vacíos.
async function renderWait() {
    const list = $('course-wait');
    const beside = notYet();
    const post = state() === 'soon' || beside ? (await publishedPosts()).find((entry) => entry.course === course.id) : null;
    const item = (href, image, kicker, title, text) => `<li><a class="cd-wait-card" href="${esc(href)}">${image}<span class="cd-wait-text"><small>${esc(kicker)}</small><strong>${esc(title)}</strong><span>${esc(text)}</span></span></a></li>`;
    list.innerHTML = `${post ? item(postHref(post.id), `<span class="cd-wait-media"><img ${photoAttrs(post.image, '280px')} alt="" width="280" height="187" loading="lazy"></span>`,
        tr(`Lee mientras esperas · ${post.es.minutes} min`, `Read while you wait · ${post.en.minutes} min`), post[language()].title, post[language()].excerpt) : ''}`;
    list.classList.toggle('is-beside', beside);
    list.hidden = !list.childElementCount;
}

// 28 · LessonPreview: carga el video bajo demanda, con estado de carga y mensaje de error.
function setupPreview() {
    const preview = $('lesson-preview');
    $('preview-play').addEventListener('click', () => {
        preview.querySelector('.preview-error')?.remove();
        if (!isLessonUnlocked(course, 0)) return;
        preview.dataset.state = 'loading';
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        video.poster = posterUrl(course.image, preview.clientWidth || innerWidth);
        video.setAttribute('aria-label', tr('Vista previa de la primera clase', 'Preview of the first lesson'));
        video.addEventListener('canplay', () => { preview.dataset.state = 'ready'; video.play().catch(() => {}); }, { once: true });
        video.addEventListener('error', () => {
            preview.dataset.state = 'error';
            preview.insertAdjacentHTML('beforeend', `<p class="preview-error" role="alert">${tr('No se pudo cargar la vista previa. Inténtalo de nuevo.', 'The preview could not be loaded. Please try again.')}</p>`);
            video.remove();
            $('preview-play').hidden = false;
        }, { once: true });
        video.src = lessonVideo(course, 0);
        $('preview-play').hidden = true;
        $('course-cover').hidden = true;
        $('preview-caption').hidden = true;
        preview.prepend(video);
    });
    // «Ver clase de muestra» la reproduce en esta misma vista previa: el aula pide iniciar sesión.
    $('course-progress-card').addEventListener('click', (event) => {
        if (!event.target.closest('[data-sample]')) return;
        const playing = preview.querySelector('video');
        if (playing) playing.play().catch(() => {});
        else $('preview-play').click();
        preview.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
        preview.querySelector('video')?.focus({ preventScroll: true });
    });
}

// Tarjeta de compra: precio, botones y lo que incluye el curso.
const totalVideo = () => (course.sample
    ? Promise.all(course.lessons.map((_, index) => videoDuration(lessonVideo(course, index)))).then((values) => (values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null))
    : Promise.resolve(null));
const forSale = () => isForSale(course);

// Precio, nota y botón según el estado: Próximamente (sin precio, «Avísame»), Early Bird (precio
// anticipado, el regular tachado y la fecha de lanzamiento) o Disponible (precio regular; el día del
// lanzamiento de un Early Bird todavía con el anticipado).
function offer() {
    const saved = savings(course);
    const marks = saved ? `${regularMark(course)} ${savingsMark(course)} ` : '';
    const youSave = saved ? tr(`Ahorras ${price(saved.amount)}`, `Save ${price(saved.amount)}`) : tr('Precio especial', 'Special price');
    const until = (es, en) => `${marks}<span class="buy-until">${esc(tr(es, en))}</span>`;
    if (state() === 'soon') {
        const asked = notifiedCourses().has(course.id);
        return {
            price: tr('Próximamente', 'Coming soon'), note: esc(`${tr('Estamos preparando este curso. Déjanos tus datos y te avisamos cuando abra.', 'We are preparing this course. Leave your details and we will let you know when it opens.')} ${course.launchDate ? tr(`Fecha estimada: ${launch()}.`, `Estimated date: ${launch()}.`) : ''}`.trim()),
            // Si ya pidió el aviso, el botón lo dice; sigue activo para cambiar los datos.
            button: asked ? tr('Te avisaremos cuando abra', 'We’ll let you know when it opens') : tr('Avísame cuando esté disponible', 'Notify me when available'),
            sticky: tr('Próximamente', 'Coming soon'), stickyButton: asked ? tr('Te avisaremos', 'We’ll notify you') : tr('Avísame', 'Notify me')
        };
    }
    if (state() === 'presale') {
        return {
            price: price(course.price), badge: 'Early Bird', note: until(`${youSave} hasta el ${launch()}. Ese día se abren las clases.`, `${youSave} until ${launch()}. Lessons open that day.`),
            button: tr('Matricularme con precio Early Bird', 'Enroll at the Early Bird price'), sticky: `${price(course.price)} · Early Bird`, stickyButton: tr('Matricularme', 'Enroll')
        };
    }
    if (course.regularPrice) {
        return {
            price: price(course.price), badge: 'Early Bird', note: until(`${youSave}: hoy es el último día con precio Early Bird.`, `${youSave}: today is the last day at the Early Bird price.`),
            button: tr('Matricularme ahora', 'Enroll now'), sticky: price(course.price), stickyButton: tr('Matricularme', 'Enroll')
        };
    }
    return {
        price: price(course.price), note: esc(tr(`Pago por curso · desbloquea sus ${course.lessons.length} clases`, `Pay per course · unlocks its ${course.lessons.length} lessons`)),
        button: tr('Matricularme ahora', 'Enroll now'), sticky: price(course.price), stickyButton: tr('Matricularme', 'Enroll')
    };
}

const owned = () => state() !== 'soon' && hasAccess(course.id);

// Ya es tuyo: no se ofrece comprarlo otra vez; el botón lleva a la clase con la que sigues.
function ownedOffer() {
    const next = continueCourse(course);
    const note = state() === 'presale'
        ? tr(`Ya está en tu campus. Las clases abren el ${launch()}.`, `It is already in your campus. Lessons open on ${launch()}.`)
        : next.done ? tr(`Ya está en tu campus · llevas ${next.done} de ${next.total} clases.`, `It is already in your campus · ${next.done} of ${next.total} lessons done.`)
        : tr('Ya está en tu campus · todas sus clases están abiertas.', 'It is already in your campus · all its lessons are open.');
    return { price: next.status, note: esc(note), button: next.label, sticky: next.status, stickyButton: next.short };
}

// Pagos por abrir (PayPal todavía sin conectar): se ve el precio, se dice que aún no se puede comprar y el botón
// guarda el curso en el carrito. Con PayPal activo, y en la demostración, vuelve a ser «Matricularme».
const notYet = () => forSale() && !owned() && paymentsSoon();
function inCart() {
    try { return JSON.parse(localStorage.getItem('solara-demo-cart')).includes(course.id); } catch { return false; }
}
function notYetOffer() {
    const button = inCart() ? tr('Ver mi carrito', 'View my cart') : tr('Añadir al carrito', 'Add to cart');
    return { ...offer(), button, stickyButton: button };
}
function renderPaySoon() {
    if (!notYet()) { $('buy-soon')?.remove(); $('buy-notify')?.remove(); $('add-course').hidden = false; return; }
    if (!$('buy-soon')) $('buy-now').insertAdjacentHTML('beforebegin', '<p class="pay-soon buy-soon" id="buy-soon"></p>');
    $('buy-soon').innerHTML = `<strong>${tr('Los pagos se abren pronto.', 'Payments open soon.')}</strong> ${tr('Todavía no se puede comprar desde el sitio, pero puedes guardar el curso en tu carrito.', 'You can’t buy on the site yet, but you can save the course in your cart.')}`;
    // Quien quiere comprar y todavía no puede deja su correo con la misma ventana de «Avísame». Un curso gratis no espera a los pagos.
    if (!$('buy-notify') && course.price > 0) {
        $('buy-now').insertAdjacentHTML('afterend', '<button class="d-btn is-ghost has-bell" id="buy-notify" type="button"></button>');
        $('buy-notify').addEventListener('click', () => openNotify(course, language(), { payments: true }));
    }
    $('buy-notify')?.classList.toggle('is-on', notifiedCourses().has(course.id));
    if ($('buy-notify')) $('buy-notify').textContent = notifiedCourses().has(course.id) ? tr('Te escribiremos cuando abran los pagos', 'We’ll contact you when payments open') : tr('Avísame cuando pueda matricularme', 'Tell me when I can enroll');
    // El botón principal ya dice «Añadir al carrito»: el enlace de abajo vuelve cuando el curso está guardado.
    $('add-course').hidden = !inCart();
    document.querySelector('.buy-trust span').textContent = tr('El pago será con PayPal', 'Payment will be with PayPal');
}

function renderBuyCard() {
    const { title } = courseText(course);
    const current = owned() ? ownedOffer() : notYet() ? notYetOffer() : offer();
    $('buy-card').dataset.owned = String(owned());
    $('scholarship-toggle').hidden = owned();
    if (owned()) $('scholarship-form').hidden = true;
    $('buy-card').dataset.forSale = String(forSale());
    $('buy-card').dataset.state = state();
    $('buy-price').textContent = current.price;
    $('buy-price-note').innerHTML = `${current.badge ? `<span class="buy-badge">${current.badge}</span>` : ''}${current.note}`;
    $('buy-now').textContent = current.button;
    const lessons = course.lessons.length;
    $('buy-includes').innerHTML = [
        course.sample ? `<span id="buy-duration">${lessons} ${tr('clases en video', 'video lessons')}</span>` : lessonsText(course),
        ...(state() === 'presale' ? [esc(tr(`Acceso a todas las clases el ${launch()}`, `Access to every lesson on ${launch()}`))] : []),
        ...(course.sample ? [] : [tr('Formato: curso asíncrono, a tu ritmo', 'Format: self-paced course')]),
        tr('Certificado de finalización, al aprobar el examen si lo hay', 'Certificate of completion, once you pass the exam if there is one'),
        tr('Acceso desde el navegador, en computadora o celular', 'Access from your browser, on computer or phone'),
        courseVideoLine(course),
        ...(course.wave ? [t(waves[course.wave])] : [])
    ].map((item) => `<li>${item}</li>`).join('');
    totalVideo().then((seconds) => {
        // «De formación guiada» solo con varios minutos: con 24 segundos suena a promesa.
        const guided = seconds >= 300 ? tr(' de formación guiada', ' of guided training') : '';
        if ($('buy-duration') && seconds) $('buy-duration').textContent = `${lessons} ${tr('clases en video', 'video lessons')} (${lengthText(seconds)}${guided})`;
    });
    $('sticky-title').textContent = title;
    $('sticky-title').title = title; // un nombre largo se corta con puntos
    $('sticky-price').textContent = current.sticky;
    $('sticky-action').textContent = current.stickyButton;
    // «Notifícame»: los dos botones llevan la campana, o una marca si ya pidió el aviso.
    for (const button of [$('buy-now'), $('sticky-action')]) {
        button.classList.toggle('has-bell', state() === 'soon');
        button.classList.toggle('is-on', state() === 'soon' && notifiedCourses().has(course.id));
    }
    renderPaySoon();
}

// Mensaje de la tarjeta de compra. `draw` devuelve su HTML: así se escribe otra vez si cambia el idioma.
// `place` dice de qué botón es ('buy' o 'scholarship'): en el celular sale junto a él (celular-curso.css).
let drawMessage = null;
function showMessage(draw, isError = false, place = '') {
    drawMessage = draw;
    $('buy-message').dataset.place = place;
    $('buy-message').innerHTML = draw ? draw() : '';
    $('buy-message').classList.toggle('is-error', isError);
    if (draw && phone.matches) reveal($('buy-message'));
}

// En el celular la respuesta puede quedar debajo de la pantalla, del teclado o de la barra de compra: se baja lo justo para verla.
function reveal(node) {
    const [box, view] = [node.getBoundingClientRect(), window.visualViewport];
    const floor = (view ? view.offsetTop + view.height : innerHeight) - $('sticky-buy').offsetHeight - 16;
    const below = Math.min(box.bottom - floor, box.top - 72); // sin meterla debajo del encabezado
    if (below > 0) scrollBy({ top: below, behavior: calm() ? 'auto' : 'smooth' });
}

// Beca por convenio: el colegio da un código; con él, la persona obtiene este curso gratis.
function setupScholarship() {
    $('course-syllabus').addEventListener('click', async () => (await import('./syllabus.js')).openSyllabus(course));
    const toggle = $('scholarship-toggle');
    const form = $('scholarship-form');
    const input = $('scholarship-code');
    const open = () => { form.hidden = false; toggle.setAttribute('aria-expanded', 'true'); input.focus(); };
    toggle.addEventListener('click', () => {
        if (!form.hidden) { form.hidden = true; toggle.setAttribute('aria-expanded', 'false'); return; }
        showMessage(null);
        // Para usar la beca hay que entrar a la cuenta; después se vuelve aquí con el formulario abierto.
        if (!getSession()) {
            showMessage(() => `<span class="enroll-login"><strong>${esc(tr('Para usar tu beca, primero inicia sesión.', 'To use your scholarship, please sign in first.'))}</strong>
                ${esc(backend ? tr('Si todavía no tienes cuenta, créala: es gratis.', 'If you don’t have an account yet, create one: it’s free.') : '')}
                <span class="enroll-login-actions"><a class="d-btn is-primary is-small" href="${scholarshipLogin()}">${esc(tr('Iniciar sesión', 'Sign in'))}</a>${backend ? `<a class="d-btn is-ghost is-small" href="${scholarshipLogin()}#sign-up">${esc(tr('Crear cuenta', 'Create account'))}</a>` : ''}</span></span>`, false, 'scholarship');
            return;
        }
        open();
    });
    // Al corregir el código se quita su error.
    input.addEventListener('input', () => { if (input.hasAttribute('aria-invalid')) { setFieldError(input, 'buy-message', false); showMessage(null); } });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const code = input.value.trim();
        const wrong = () => { setFieldError(input, 'buy-message', true); input.focus(); shake(input); };
        setFieldError(input, 'buy-message', false);
        if (code.length < 4) {
            showMessage(() => esc(tr('Escribe el código de beca que te dio tu colegio.', 'Enter the scholarship code your school gave you.')), true, 'scholarship');
            return wrong();
        }
        if (!backend) {
            showMessage(() => tr('En la demostración no se pueden usar becas. Con las cuentas reales, aquí escribes el código que te dio tu colegio y el curso queda en tu campus sin pagar.', 'Scholarships cannot be used in the demo. With real accounts, you enter the code your school gave you here and the course is added to your campus at no cost.'), false, 'scholarship');
            return;
        }
        const ready = working(form.querySelector('button'), tr('Revisando el código…', 'Checking the code…'));
        showMessage(null);
        try {
            const result = await api('POST', '/api/me/scholarship', { code, course: course.id });
            // El curso ya es tuyo: la tarjeta deja de ofrecer la compra y app.js actualiza el carrito.
            if (!hasAccess(course.id)) account.enrollments.push({ course: course.id, source: 'scholarship', order: null, grantedAt: new Date().toISOString() });
            render();
            dispatchEvent(new CustomEvent('solara:cart'));
            // En Early Bird las clases todavía no abren: el botón lleva a «Mis cursos», no a la clase 1.
            const next = () => continueCourse(course);
            const opens = () => (state() === 'presale' ? tr(` Las clases se abren el ${launch()}.`, ` Lessons open on ${launch()}.`) : '');
            showMessage(() => `<strong>${esc(tr(`¡Listo! Tu beca de ${result.institution} te da acceso a este curso.`, `Done! Your scholarship from ${result.institution} gives you access to this course.`) + opens())}</strong>
                <a class="d-btn is-primary is-small" href="${esc(next().href)}">${esc(next().label)}</a>`, false, 'buy');
            // En el celular ese enlace no sale: el botón de la tarjeta, justo encima, ya es el mismo (celular-curso.css).
            (phone.matches ? $('buy-now') : $('buy-message').querySelector('a')).focus({ preventScroll: true });
        } catch (error) {
            showMessage(() => esc(error.message), true, 'scholarship');
            if (error.details?.field === 'code') wrong();
        } finally {
            ready();
        }
    });
    // Se llega con «#scholarship» al volver de iniciar sesión y desde el buscador: sin cuenta, dice que primero hay que entrar.
    if (location.hash === '#scholarship' && !owned() && forSale()) {
        if (getSession()) open(); else toggle.click();
        toggle.scrollIntoView({ block: 'center' });
    }
}
const scholarshipLogin = () => `./login.html?next=${encodeURIComponent(`./course.html?course=${course.id}#scholarship`)}`;

function buyNow() {
    if (owned()) {
        location.href = continueCourse(course).href;
        return;
    }
    if (!forSale()) {
        showMessage(null);
        openNotify(course, language());
        return;
    }
    if (notYet()) {
        showMessage(null);
        $($('add-course').disabled ? 'open-cart' : 'add-course').click();
        renderBuyCard();
        return;
    }
    try {
        const stored = new Set(JSON.parse(localStorage.getItem('solara-demo-cart')) ?? []);
        stored.add(course.id);
        localStorage.setItem('solara-demo-cart', JSON.stringify([...stored]));
    } catch { /* sin almacenamiento: el carrito no se guarda */ }
    // Para matricularse hay que tener sesión: primero se avisa, con el curso ya en el carrito.
    if (!getSession()) {
        showMessage(loginToEnrollNotice, false, 'buy');
        const message = $('buy-message');
        message.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
        message.querySelector('a').focus({ preventScroll: true });
        return;
    }
    location.href = './checkout.html';
}

function renderRelated() {
    // Primero los de la misma escuela; en cada grupo, los que todavía no se pueden comprar van al final.
    const rank = (entry) => (entry.topic === course.topic ? 0 : 2) + (saleState(entry) === 'soon' ? 1 : 0);
    const others = courses.filter((entry) => !entry.archived && entry.id !== course.id).sort((a, b) => rank(a) - rank(b));
    $('related-courses').innerHTML = others.slice(0, 4).map((entry) => courseCardUI(entry)).join('');
}

// La barra fija aparece cuando la tarjeta de compra sale de la pantalla; en el celular, donde la tarjeta es larga, cuando sale su botón.
function setupStickyBuy() {
    const bar = $('sticky-buy');
    $('sticky-action').addEventListener('click', buyNow);
    $('buy-now').addEventListener('click', buyNow);
    if (!('IntersectionObserver' in window)) return;
    const seen = new Map();
    const update = () => {
        const show = !seen.get($(phone.matches ? 'buy-now' : 'buy-card'));
        bar.dataset.visible = String(show);
        bar.setAttribute('aria-hidden', String(!show));
        $('sticky-action').tabIndex = show ? 0 : -1;
    };
    // Si la página va lenta llegan varios avisos juntos: vale el último (con el primero, la barra se quedaba puesta al abrir).
    const watch = new IntersectionObserver((entries) => {
        for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
        update();
    });
    for (const id of ['buy-card', 'buy-now']) watch.observe($(id));
    phone.addEventListener('change', update);
}

// Vista previa del equipo: una franja arriba lo dice, y nada se puede comprar ni compartir.
const inPreview = previewing && preview.result === 'ok';
function renderPreview() {
    let ribbon = document.querySelector('.cd-preview');
    if (!ribbon) {
        ribbon = Object.assign(document.createElement('aside'), { className: 'cd-preview' });
        $('main').prepend(ribbon);
    }
    ribbon.setAttribute('aria-label', tr('Vista previa', 'Preview'));
    ribbon.innerHTML = `<div class="d-wrap"><p><strong>${tr('Vista previa', 'Preview')}</strong> ${course.preview === 'draft' ? tr('Este curso es un borrador: solo el equipo ve esta página.', 'This course is a draft: only the team can see this page.') : tr('Solo el equipo ve esta página.', 'Only the team can see this page.')}</p><a class="d-btn is-ghost is-small" href="./admin.html#/courses/${encodeURIComponent(course.id)}">${tr('Volver al panel', 'Back to the admin panel')}</a></div>`;
    if (state() === 'available' && course.price === null) { $('buy-price').textContent = tr('Precio por definir', 'Price not set yet'); $('sticky-price').textContent = tr('Precio por definir', 'Price not set yet'); }
    for (const id of ['add-course', 'share-course', 'scholarship-toggle', 'scholarship-form', 'buy-soon', 'buy-notify']) $(id)?.setAttribute('hidden', '');
    for (const id of ['buy-now', 'sticky-action']) $(id).disabled = true;
    document.querySelector('.buy-trust').innerHTML = `<span>${tr('En la vista previa el botón no funciona.', 'The button doesn’t work in the preview.')}</span>`;
}

function render() {
    renderHero();
    renderWait();
    renderBuyCard();
    if (drawMessage) $('buy-message').innerHTML = drawMessage();
    renderRelated();
    renderProgressCard();
    arrange();
    if (inPreview) renderPreview();
}

if (course) {
    onLanguage(render);
    setupPreview();
    setupStickyBuy();
    setupScholarship();
    $('share-course').addEventListener('click', async () => {
        const url = location.href.split('#')[0];
        const result = await shareLink(url, courseText(course).title);
        if (shareNotice(result, url, tr)) showMessage(() => esc(shareNotice(result, url, tr)));
    });
    // El progreso cambia en el aula del campus (otra pestaña): la tarjeta se actualiza sola.
    addEventListener('storage', ({ key }) => { if (key === 'solara-demo-progress') renderProgressCard(); });
    // Con servidor, lo hecho en otro dispositivo: el avance, o un curso que ahora ya es tuyo. La vista previa no se toca.
    addEventListener('solara:state', renderProgressCard);
    addEventListener('solara:account', inPreview ? render : () => { renderPreviewPlay(); renderWait(); renderBuyCard(); renderProgressCard(); arrange(); });
    phone.addEventListener('change', arrange);
    // Con los pagos por abrir, el botón de la tarjeta depende de lo que haya en el carrito.
    addEventListener('solara:cart', inPreview ? render : renderBuyCard);
    addEventListener('solara:notified', inPreview ? render : renderBuyCard);
    addEventListener('storage', ({ key }) => { if (key === 'solara-demo-cart') (inPreview ? render : renderBuyCard)(); });
} else {
    onLanguage(() => setTitle(tr('Curso no encontrado', 'Course not found')));
}

// La vista previa no se pudo abrir: se dice por qué.
if (!course && previewing) {
    const texts = {
        denied: ['Esta vista previa es solo para el equipo', 'This preview is only for the team', 'Entra al panel con tu cuenta y ábrela desde el curso.', 'Sign in to the admin panel and open it from the course.'],
        missing: ['No encontramos esta vista previa', 'We couldn’t find this preview', 'Ábrela desde el curso, en el panel.', 'Open it from the course, in the admin panel.'],
        failed: ['No pudimos cargar la vista previa', 'We couldn’t load the preview', 'Vuelve a intentarlo en un momento.', 'Try again in a moment.']
    }[preview.result] ?? [];
    onLanguage(() => {
        const missing = $('course-missing');
        const title = tr(texts[0], texts[1]);
        setTitle(title);
        missing.querySelector('h1').textContent = title;
        missing.querySelector('p').textContent = tr(texts[2], texts[3]);
        const link = missing.querySelector('.page-missing-actions a');
        link.href = './admin.html#/courses';
        link.textContent = tr('Ir al panel', 'Go to the admin panel');
    });
}

// Si lo que falló fue la carga del catálogo, no se sabe si el curso existe: se dice eso.
if (!course && catalogFailed()) {
    onLanguage(() => {
        const title = tr('No pudimos cargar el curso', 'We couldn’t load the course');
        const missing = $('course-missing');
        setTitle(title);
        missing.querySelector('h1').textContent = title;
        missing.querySelector('p').textContent = tr('Vuelve a intentarlo en un momento o elige otro curso del catálogo.', 'Try again in a moment, or choose another course from the catalog.');
    });
}
