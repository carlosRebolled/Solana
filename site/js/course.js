// 25–29 · Ficha de curso. app.js gestiona el reproductor, el progreso y el carrito;
// este módulo añade el hero, el temario por clases, la vista previa, el equipo y las opiniones.
import { courses, findCourse, findPath, pathsForCourse, schools, waves, isForSale, saleState } from './data.js';
import { $, t, tr, esc, params, courseText, lessonVideo, videoDuration, formatDuration, icons, onLanguage, setTitle, readProgress, link, price, levelText, courseCardUI, getSession, loginToEnrollNotice } from './ui.js';
import { isLessonUnlocked, hasAccess, continueCourse } from './entitlements.js';
import { launchText } from './course-sale.js';
import { openNotify } from './notify.js';
import { backend, api } from './backend.js';

const course = findCourse(document.body.dataset.course ?? params.get('curso'));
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

// Tarjeta «Tu progreso» del hero: anillo, siguiente clase y enlace a la hoja de progreso de Mi cuenta.
function renderProgressCard() {
    const card = $('course-progress-card');
    card.hidden = !course.sample;
    if (!course.sample) return;
    const progress = readProgress();
    const { lessons } = courseText(course);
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
            <a class="d-btn is-primary is-small" href="./campus.html#curso/${course.id}/${target + 1}">${next === -1 ? tr('Repasar', 'Review') : done ? tr(`Continuar clase ${target + 1}`, `Continue lesson ${target + 1}`) : tr(`Empezar clase ${target + 1}`, `Start lesson ${target + 1}`)}</a>
        </div>
        <span class="cpl-bar cd-progress-bar" aria-hidden="true"><span style="width:${percent}%"></span></span>
        <p class="cpc-note">${tr('Se guarda en este navegador.', 'Saved in this browser.')} <a href="./campus.html#progreso">${tr('Hoja de progreso', 'Progress sheet')}</a></p>`;
}

function renderHero() {
    // Próximamente: la ficha solo muestra lo básico y «Avísame» (ver ui.css).
    $('course-content').dataset.saleState = state();
    const school = schools.find((entry) => entry.topic === course.topic);
    const path = findPath(params.get('ruta')) ?? pathsForCourse(course.id)[0];
    const { title } = courseText(course);
    setTitle(title);
    $('course-breadcrumbs').innerHTML = `<li><a href="./catalogo.html">${tr('Cursos', 'Courses')}</a></li>
        ${school ? `<li><a href="${`./catalogo.html?escuela=${school.id}`}">${esc(t(school.title))}</a></li>` : ''}
        ${path ? `<li><a href="${`./catalogo.html?ruta=${path.id}`}">${esc(t(path.title))}</a></li>` : ''}`;
    // Estado comercial; la ola de lanzamiento solo si el curso tiene una.
    const wave = course.wave && waves[course.wave] ? ` · ${t(waves[course.wave])}` : '';
    $('course-status').textContent = { available: tr('Curso disponible', 'Course available'), presale: `Early Bird · ${tr('se abre el', 'opens on')} ${launch()}`, soon: `${tr('Próximamente', 'Coming soon')}${wave}` }[state()];
    $('course-audience').hidden = !course.audience;
    $('course-audience').textContent = course.audience ? `${tr('Dirigido a', 'For')}: ${t(course.audience)}` : '';
    $('course-rating').textContent = tr('Aún no hay', 'None yet');
    $('course-level').textContent = course.level ? levelText(course.level) : tr('Por definir', 'To be defined');
    $('preview-play').querySelector('span').innerHTML = icons.play;
    // Sin pago, la primera clase también está bloqueada (salvo que sea vista previa gratis).
    const open = course.sample && isLessonUnlocked(course, 0);
    $('preview-play').setAttribute('aria-label', open ? tr(`Reproducir la primera clase de ${title}`, `Play the first lesson of ${title}`) : course.sample ? tr('Clase bloqueada: compra el curso para verla', 'Locked lesson: buy the course to watch it') : tr('Vista previa no disponible', 'Preview not available'));
    $('preview-caption').innerHTML = open ? `${marks.play}${tr('Vista previa: primera clase', 'Preview: first lesson')}` : course.sample ? `${marks.lock}${tr('Las clases se desbloquean al comprar el curso', 'Lessons unlock when you buy the course')}` : tr('Vista previa no disponible todavía', 'Preview not available yet');
    if (course.sample) {
        Promise.all(course.lessons.map((_, index) => videoDuration(lessonVideo(course, index)))).then((values) => {
            $('course-duration').textContent = values.every(Number.isFinite) ? formatDuration(values.reduce((sum, value) => sum + value, 0)) : '—';
        });
    } else {
        $('course-duration').textContent = tr('Por definir', 'To be defined');
    }
}

// 28 · LessonPreview: carga el video bajo demanda, con estado de carga y mensaje de error.
function setupPreview() {
    const preview = $('lesson-preview');
    $('preview-play').addEventListener('click', () => {
        preview.querySelector('.preview-error')?.remove();
        if (!course.sample) {
            preview.insertAdjacentHTML('beforeend', `<p class="preview-error" role="status">${tr('Este curso todavía no tiene videos. Puedes revisar su temario.', 'This course has no videos yet. You can check its syllabus.')}</p>`);
            return;
        }
        if (!isLessonUnlocked(course, 0)) {
            preview.insertAdjacentHTML('beforeend', `<p class="preview-error" role="status">${tr('Esta clase se desbloquea al comprar el curso.', 'This lesson unlocks when you buy the course.')}</p>`);
            return;
        }
        preview.dataset.state = 'loading';
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        video.poster = `./media/${course.image}.jpg`;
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
    const regular = course.regularPrice ? ` <s class="buy-regular" aria-label="${tr('Precio regular', 'Regular price')} ${price(course.regularPrice)}">${price(course.regularPrice)}</s>` : '';
    if (state() === 'soon') {
        return {
            price: tr('Próximamente', 'Coming soon'), note: esc(`${tr('Estamos preparando este curso. Déjanos tus datos y te avisamos cuando abra.', 'We are preparing this course. Leave your details and we will let you know when it opens.')} ${course.launchDate ? tr(`Fecha estimada: ${launch()}.`, `Estimated date: ${launch()}.`) : ''}`.trim()),
            button: tr('Avísame cuando esté disponible', 'Notify me when available'), sticky: tr('Próximamente', 'Coming soon'), stickyButton: tr('Avísame', 'Notify me')
        };
    }
    if (state() === 'presale') {
        return {
            price: price(course.price), badge: 'Early Bird', note: `${regular} ${esc(tr(`Precio especial hasta el ${launch()}. Ese día se abren las clases.`, `Special price until ${launch()}. Lessons open that day.`))}`,
            button: tr('Matricularme con precio Early Bird', 'Enroll at the Early Bird price'), sticky: `${price(course.price)} · Early Bird`, stickyButton: tr('Matricularme', 'Enroll')
        };
    }
    if (course.regularPrice) {
        return {
            price: price(course.price), badge: 'Early Bird', note: `${regular} ${esc(tr('Hoy es el último día con precio Early Bird.', 'Today is the last day at the Early Bird price.'))}`,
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

function renderBuyCard() {
    const { title } = courseText(course);
    const current = owned() ? ownedOffer() : offer();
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
        course.sample ? `<span id="buy-duration">${lessons} ${tr('clases en video', 'video lessons')}</span>` : `${lessons} ${tr('temas en el temario', 'syllabus topics')}`,
        ...(state() === 'presale' ? [esc(tr(`Acceso a todas las clases el ${launch()}`, `Access to every lesson on ${launch()}`))] : []),
        ...(course.sample ? [] : [tr('Formato: curso asíncrono, a tu ritmo', 'Format: self-paced course')]),
        tr('Certificado de finalización', 'Certificate of completion'),
        tr('Acceso desde el navegador, en computadora o celular', 'Access from your browser, on computer or phone'),
        course.sample ? tr('Clases en español con textos de apoyo en español e inglés', 'Lessons in Spanish with support text in Spanish and English') : tr('Disponible en español e inglés', 'Available in Spanish and English'),
        ...(course.wave ? [t(waves[course.wave])] : [])
    ].map((item) => `<li>${item}</li>`).join('');
    totalVideo().then((seconds) => {
        if ($('buy-duration') && seconds) $('buy-duration').textContent = tr(`${lessons} clases en video (${formatDuration(seconds)} de formación guiada)`, `${lessons} video lessons (${formatDuration(seconds)} of guided training)`);
    });
    $('sticky-title').textContent = title;
    $('sticky-price').textContent = current.sticky;
    $('sticky-action').textContent = current.stickyButton;
}

// Beca por convenio: el colegio da un código; con él, la persona obtiene este curso gratis.
function setupScholarship() {
    const toggle = $('scholarship-toggle');
    const form = $('scholarship-form');
    const input = $('scholarship-code');
    const message = $('buy-message');
    const open = () => { form.hidden = false; toggle.setAttribute('aria-expanded', 'true'); input.focus(); };
    toggle.addEventListener('click', () => {
        if (!form.hidden) { form.hidden = true; toggle.setAttribute('aria-expanded', 'false'); return; }
        message.textContent = '';
        // Para usar la beca hay que entrar a la cuenta; después se vuelve aquí con el formulario abierto.
        if (!getSession()) {
            message.innerHTML = `<span class="enroll-login"><strong>${esc(tr('Para usar tu beca, primero inicia sesión.', 'To use your scholarship, please sign in first.'))}</strong>
                ${esc(backend ? tr('Si todavía no tienes cuenta, créala: es gratis.', 'If you don’t have an account yet, create one: it’s free.') : '')}
                <span class="enroll-login-actions"><a class="d-btn is-primary is-small" href="${scholarshipLogin()}">${esc(tr('Iniciar sesión', 'Sign in'))}</a>${backend ? `<a class="d-btn is-ghost is-small" href="${scholarshipLogin()}#crear">${esc(tr('Crear cuenta', 'Create account'))}</a>` : ''}</span></span>`;
            return;
        }
        open();
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const code = input.value.trim();
        input.removeAttribute('aria-invalid');
        message.classList.remove('is-error');
        if (code.length < 4) {
            input.setAttribute('aria-invalid', 'true');
            message.textContent = tr('Escribe el código de beca que te dio tu colegio.', 'Enter the scholarship code your school gave you.');
            message.classList.add('is-error');
            return input.focus();
        }
        if (!backend) {
            message.textContent = tr('En la demostración no se pueden usar becas. Con las cuentas reales, aquí escribes el código que te dio tu colegio y el curso queda en tu campus sin pagar.', 'Scholarships cannot be used in the demo. With real accounts, you enter the code your school gave you here and the course is added to your campus at no cost.');
            return;
        }
        const button = form.querySelector('button');
        button.disabled = true;
        message.textContent = tr('Un momento…', 'One moment…');
        try {
            const result = await api('POST', '/api/me/scholarship', { code, course: course.id });
            form.hidden = true;
            toggle.hidden = true;
            message.innerHTML = `<strong>${esc(tr(`¡Listo! Tu beca de ${result.institution} te da acceso a este curso.`, `Done! Your scholarship from ${result.institution} gives you access to this course.`))}</strong>
                <a class="d-btn is-primary is-small" href="./campus.html#curso/${encodeURIComponent(course.id)}/1">${esc(tr('Empezar el curso', 'Start the course'))}</a>`;
        } catch (error) {
            message.textContent = error.message;
            message.classList.add('is-error');
            if (error.details?.field === 'code') { input.setAttribute('aria-invalid', 'true'); input.focus(); }
        } finally {
            button.disabled = false;
        }
    });
    if (location.hash === '#beca' && getSession() && forSale()) open();
}
const scholarshipLogin = () => `./login.html?volver=${encodeURIComponent(`./curso.html?curso=${course.id}#beca`)}`;

function buyNow() {
    const message = $('buy-message');
    if (owned()) {
        location.href = continueCourse(course).href;
        return;
    }
    if (!forSale()) {
        message.textContent = '';
        openNotify(course, language());
        return;
    }
    try {
        const stored = new Set(JSON.parse(localStorage.getItem('solara-demo-cart')) ?? []);
        stored.add(course.id);
        localStorage.setItem('solara-demo-cart', JSON.stringify([...stored]));
    } catch { /* sin almacenamiento: el carrito no se guarda */ }
    // Para matricularse hay que tener sesión: primero se avisa, con el curso ya en el carrito.
    if (!getSession()) {
        message.innerHTML = loginToEnrollNotice();
        message.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        message.querySelector('a').focus({ preventScroll: true });
        return;
    }
    location.href = './pago.html';
}

function renderRelated() {
    const same = courses.filter((entry) => !entry.archived && entry.id !== course.id && entry.topic === course.topic);
    const others = courses.filter((entry) => !entry.archived && entry.id !== course.id && entry.topic !== course.topic && entry.sample);
    $('related-courses').innerHTML = [...same, ...others].slice(0, 4).map((entry) => courseCardUI(entry)).join('');
}

// La barra fija aparece cuando la tarjeta de compra sale de la pantalla.
function setupStickyBuy() {
    const bar = $('sticky-buy');
    $('sticky-action').addEventListener('click', buyNow);
    $('buy-now').addEventListener('click', buyNow);
    if (!('IntersectionObserver' in window)) return;
    new IntersectionObserver(([entry]) => {
        const show = !entry.isIntersecting;
        bar.dataset.visible = String(show);
        bar.setAttribute('aria-hidden', String(!show));
        $('sticky-action').tabIndex = show ? 0 : -1;
    }).observe($('buy-card'));
}

function render() {
    renderHero();
    renderBuyCard();
    renderRelated();
    renderProgressCard();
}

if (course) {
    onLanguage(render);
    setupPreview();
    setupStickyBuy();
    setupScholarship();
    // El progreso cambia en el aula del campus (otra pestaña): la tarjeta se actualiza sola.
    addEventListener('storage', ({ key }) => { if (key === 'solara-demo-progress') renderProgressCard(); });
} else {
    setTitle(tr('Curso no encontrado', 'Course not found'));
}
