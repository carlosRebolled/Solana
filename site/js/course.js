// 25–29 · Ficha de curso. app.js gestiona el reproductor, el progreso y el carrito;
// este módulo añade el hero, el temario por clases, la vista previa, el equipo y las opiniones.
import { courses, findCourse, findPath, pathsForCourse, schools, waves, isForSale, saleState } from './data.js';
import { $, t, tr, esc, params, courseText, lessonVideo, videoDuration, formatDuration, fillDurations, icons, onLanguage, setTitle, readProgress, link, price, levelText, courseCardUI, getSession, loginToEnrollNotice } from './ui.js';
import { teacherCards } from './edu.js';
import { isLessonUnlocked } from './entitlements.js';
import { launchText } from './course-sale.js';
import { openNotify } from './notify.js';

const course = findCourse(document.body.dataset.course ?? params.get('curso'));
// Estado de venta (Próximamente, Early Bird o Disponible) y fecha de lanzamiento en el idioma actual.
const state = () => saleState(course);
const language = () => tr('es', 'en');
const launch = () => launchText(course.launchDate, language());

// Opiniones de EJEMPLO para validar el componente. No son reales y se etiquetan así.
const sampleReviews = [
    { initials: 'A', rating: 5, text: ['Ejemplo: las consignas de cada clase son cortas y fáciles de seguir en el campo.', 'Example: each lesson’s instructions are short and easy to follow in the field.'] },
    { initials: 'B', rating: 4, text: ['Ejemplo: me gustaría tener más ejercicios para comparar dos lugares.', 'Example: I would like more exercises to compare two places.'] }
];

function modules() {
    const { lessons } = courseText(course);
    return [{ title: course.sample ? tr('Clases del curso', 'Course lessons') : tr('Temas del curso', 'Course topics'), lessons }];
}

// Íconos pequeños de la ficha (candado, visto y reproducir), en SVG para que tomen el color del texto.
const marks = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.5v7l5.5-3.5Z" fill="currentColor"/></svg>'
};

// Temario y ejercicios: una tarjeta por clase. Todas siguen bloqueadas hasta pagar el curso.
function renderSyllabus() {
    const progress = readProgress();
    const lessons = modules().flatMap((module) => module.lessons);
    const done = lessons.filter((_, index) => progress.has(`${course.id}:${index}`)).length;
    const percent = Math.round((done / lessons.length) * 100);
    const summary = course.sample
        ? tr(`${lessons.length} clases · ${done} completadas (${percent}%)`, `${lessons.length} lessons · ${done} completed (${percent}%)`)
        : tr(`${lessons.length} temas · en preparación`, `${lessons.length} topics · in preparation`);
    $('course-syllabus').innerHTML = `<p class="module-progress cd-syllabus-sum">${summary}</p>
        <ol class="cd-lessons">${lessons.map(([title, text], index) => {
            const isDone = progress.has(`${course.id}:${index}`);
            const paywall = course.sample && !isLessonUnlocked(course, index);
            const tag = !course.sample ? tr('En preparación', 'In preparation')
                : paywall ? tr('Con matrícula', 'With enrollment')
                : isDone ? tr('Completada', 'Completed') : tr('Disponible', 'Available');
            const name = `${index + 1}. ${esc(title)}`;
            return `<li class="lesson-row cd-lesson" data-locked="${!course.sample || paywall}" data-done="${isDone}">
                <p class="cd-lesson-head"><span class="cd-lesson-tag">${paywall ? marks.lock : isDone ? marks.check : ''}${tr('Clase', 'Lesson')} ${index + 1} · ${tag}</span>${paywall ? `<span class="sr-only">${tr('Bloqueada hasta pagar el curso.', 'Locked until you pay for the course.')}</span>` : ''}
                    <span class="duration" ${course.sample ? `data-duration-src="${lessonVideo(course, index)}"` : ''}>${course.sample ? '…' : ''}</span></p>
                <h3>${course.sample
                    ? `<a class="title" href="#lecciones" data-open-lesson="${index}">${name}${isDone ? ` <span class="sr-only">(${tr('completada', 'completed')})</span>` : ''}</a>`
                    : `<span class="title">${name}</span>`}</h3>
                ${text ? `<p class="cd-lesson-text">${esc(text)}</p>` : ''}
                <p class="cd-lesson-foot">${course.sample ? tr('Práctica: un ejercicio corto en tu libreta de campo.', 'Practice: a short exercise in your field notebook.') : tr('Publicaremos esta clase cuando el curso abra.', 'We will publish this lesson when the course opens.')}</p>
            </li>`;
        }).join('')}</ol>`;
    for (const node of $('course-syllabus').querySelectorAll('[data-duration-src]')) {
        videoDuration(node.dataset.durationSrc).then((seconds) => { node.textContent = formatDuration(seconds) || '—'; });
    }
}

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
            <a class="d-btn is-primary is-small" href="#lecciones" data-open-lesson="${target}">${next === -1 ? tr('Repasar', 'Review') : done ? tr(`Continuar clase ${target + 1}`, `Continue lesson ${target + 1}`) : tr(`Empezar clase ${target + 1}`, `Start lesson ${target + 1}`)}</a>
            <a class="cd-arrow" href="#temario">${tr('Temario', 'Syllabus')} <span aria-hidden="true">→</span></a>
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
    // Con clases de muestra, la tarjeta de progreso ya lleva a la siguiente clase; este botón abre el temario.
    $('course-start').textContent = tr('Ver el temario', 'View the syllabus');
    $('course-start').href = '#temario';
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

function renderReviews() {
    const stars = (value) => `<span class="stars" aria-hidden="true">${'★'.repeat(Math.round(value))}${'☆'.repeat(5 - Math.round(value))}</span>`;
    // Valoración real: todavía no hay. Las tarjetas son ejemplos de diseño y se marcan «Ejemplo».
    $('course-reviews').innerHTML = `<p class="result-count">${tr('Aún no hay valoraciones de estudiantes. Las tarjetas siguientes son ejemplos de diseño y no cuentan como opiniones reales.', 'There are no student ratings yet. The cards below are design examples and do not count as real reviews.')}</p>
        <div class="review-grid">${sampleReviews.map((review) => `<article class="review-card">
            <header><span class="teacher-avatar" aria-hidden="true">${review.initials}</span>
                <div><strong>${tr('Persona de ejemplo', 'Example person')} <span class="demo-badge">${tr('Ejemplo', 'Example')}</span></strong>${stars(review.rating)}<span class="sr-only">${review.rating} / 5</span></div></header>
            <p>${esc(t(review.text))}</p>
        </article>`).join('')}</div>`;
}

// Las pestañas del curso (y los botones que apuntan a esas secciones) abren la sección en una
// ventana emergente en lugar de desplazar la página. El contenido se mueve a la ventana y vuelve a
// su lugar al cerrarla, así el reproductor y los demás controles siguen siendo los mismos.
const dialogSections = ['aprendizaje', 'temario', 'lecciones', 'docentes', 'opiniones', 'preguntas-curso'];

function setupSectionDialog() {
    const dialog = $('section-dialog');
    const body = $('section-dialog-body');
    let current = null;

    // La pestaña de la sección abierta queda subrayada mientras la ventana está abierta.
    const markTab = (id) => {
        for (const tab of document.querySelectorAll('.course-tabs a')) {
            if (tab.getAttribute('href') === `#${id}`) tab.setAttribute('aria-current', 'true');
            else tab.removeAttribute('aria-current');
        }
    };
    const restore = () => {
        if (!current) return;
        current.placeholder.replaceWith(...current.nodes);
        current = null;
        $('player')?.pause();
    };

    const open = (id, trigger) => {
        const section = $(id);
        const heading = section?.querySelector('h2');
        if (!heading) return false;
        // Si ya hay una sección abierta, se devuelve a su lugar y la ventana sigue abierta con la nueva.
        restore();
        const nodes = [];
        for (let node = heading.nextElementSibling; node; node = node.nextElementSibling) nodes.push(node);
        const placeholder = document.createElement('div');
        placeholder.style.minHeight = `${nodes.reduce((sum, node) => sum + node.offsetHeight, 0)}px`;
        nodes[0].before(placeholder);
        body.replaceChildren(...nodes);
        current = { nodes, placeholder, trigger };
        $('section-dialog-title').textContent = heading.textContent;
        dialog.dataset.section = id;
        markTab(id);
        if (!dialog.open) dialog.showModal();
        body.scrollTop = 0;
        $('section-dialog-close').focus();
        return true;
    };

    dialog.addEventListener('close', () => {
        const trigger = current?.trigger;
        restore();
        markTab(null);
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
    // Cerrar al pulsar fuera de la ventana.
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    $('section-dialog-close').addEventListener('click', () => dialog.close());

    document.addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="#"]');
        const id = link?.getAttribute('href').slice(1);
        if (!dialogSections.includes(id)) return;
        event.preventDefault();
        const trigger = dialog.contains(link) ? current?.trigger : link;
        open(id, trigger);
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

function renderBuyCard() {
    const { title } = courseText(course);
    const current = offer();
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

function buyNow() {
    const message = $('buy-message');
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

// Para quién es: público del documento maestro, nivel y escuela.
function renderFit() {
    const school = schools.find((entry) => entry.topic === course.topic);
    const items = [
        [tr('Dirigido a', 'Who it’s for'), course.audience ? t(course.audience) : tr('Personas que quieren llevar el aprendizaje al aire libre: estudiantes, familias, docentes y líderes de grupos.', 'People who want to take learning outdoors: students, families, teachers and group leaders.')],
        [tr('Nivel', 'Level'), course.level ? `${levelText(course.level)}. ${tr('No necesitas experiencia previa en el tema.', 'No previous experience in the topic is needed.')}` : tr('Por definir. Indicaremos el nivel y los conocimientos previos al publicar el curso.', 'To be defined. We will state the level and prerequisites when the course is published.')],
        [tr('Área', 'Area'), school ? `<a href="${`./catalogo.html?escuela=${school.id}`}">${esc(t(school.title))}</a>` : '—'],
        [tr('Alcance', 'Scope'), tr('Curso en línea introductorio. No sustituye una acreditación profesional ni la práctica supervisada en el campo.', 'Introductory online course. It does not replace professional accreditation or supervised field practice.')]
    ];
    $('course-fit').innerHTML = items.map(([label, text]) => `<article class="fit-card"><h3>${label}</h3><p>${label === tr('Área', 'Area') ? text : esc(text)}</p></article>`).join('');
}

function renderFaq() {
    const questions = [
        [tr('¿Cuándo empiezo?', 'When can I start?'), state() === 'presale' ? tr(`El ${launch()}: ese día se abren todas las clases. Si compras antes, pagas el precio Early Bird.`, `On ${launch()}: every lesson opens that day. If you buy before then, you pay the Early Bird price.`) : course.sample ? tr('Cuando quieras: al comprar el curso se desbloquean todas sus clases y avanzas a tu ritmo.', 'Whenever you want: buying the course unlocks every lesson and you go at your own pace.') : tr('El curso está en preparación. Puedes revisar el temario y pedir que te avisemos cuando abra.', 'The course is in preparation. You can review the syllabus and ask to be notified when it opens.')],
        [tr('¿Recibo un certificado?', 'Do I get a certificate?'), tr('Sí, un certificado de finalización al completar todas las clases. No es una acreditación profesional oficial.', 'Yes, a certificate of completion when you finish every lesson. It is not an official professional accreditation.')],
        [tr('¿Cómo me matriculo?', 'How do I enroll?'), tr('Con «Matricularme ahora» pagas el curso con PayPal, que acepta tarjetas. Por ahora los pagos están en vista previa y no se cobra nada.', 'With «Enroll now» you pay for the course with PayPal, which accepts cards. For now payments are in preview and nothing is charged.')],
        [tr('¿Hay convenios para grupos o instituciones?', 'Are there agreements for groups or institutions?'), tr('Los convenios y el acceso por cátedra estarán disponibles próximamente. Mientras tanto, escríbenos desde la sección de Contacto.', 'Agreements and access through your course are coming soon. In the meantime, write to us from the Contact section.')]
    ];
    $('course-faq').innerHTML = questions.map(([question, answer]) => `<details><summary>${esc(question)}</summary><p>${esc(answer)}</p></details>`).join('');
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
    renderFit();
    renderFaq();
    renderRelated();
    renderSyllabus();
    renderProgressCard();
    $('course-teachers').innerHTML = teacherCards([course.id]);
    renderReviews();
}

if (course) {
    onLanguage(render);
    setupPreview();
    setupStickyBuy();
    // «Solicitar acceso por cátedra» todavía no existe: solo avisa que llegará pronto.
    $('chair-access').addEventListener('click', () => {
        $('buy-message').textContent = tr('El acceso por cátedra y los convenios universitarios estarán disponibles próximamente.', 'Access through your course and university agreements are coming soon.');
    });
    document.addEventListener('click', (event) => {
        const link = event.target.closest('[data-open-lesson]');
        if (link) requestAnimationFrame(() => document.querySelector(`#lessons [data-lesson="${link.dataset.openLesson}"]`)?.click());
    });
    // Enlace directo a una clase: ?leccion=2 abre la segunda clase en el reproductor.
    const requested = Number(params.get('leccion')) - 1;
    if (course.sample && requested >= 0 && requested < course.lessons.length) {
        addEventListener('load', () => document.querySelector(`#lessons [data-lesson="${requested}"]`)?.click(), { once: true });
    }
    // app.js avisa cada vez que cambia el progreso (clase marcada, video terminado, otra pestaña).
    document.addEventListener('solara:progress', () => {
        renderSyllabus();
        renderProgressCard();
        fillDurations($('lessons'));
    });
    setupSectionDialog();
} else {
    setTitle(tr('Curso no encontrado', 'Course not found'));
}
