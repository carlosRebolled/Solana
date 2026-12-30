// Lo que orienta en el catálogo, además de la lista: el sendero de una ruta, la cabecera de la escuela elegida y la fila con las
// demás escuelas. Son funciones que devuelven HTML; catalog.js decide cuándo salen. Los textos y las fotos de rutas y escuelas se
// cambian en el panel («Escuelas y rutas»).
import { courses, schools, findCourse, saleState } from './data.js';
import { t, tr, esc, lang, link, courseText, price } from './ui.js';
import { hasAccess, continueCourse } from './entitlements.js';
import { launchText } from './course-sale.js';
import { withPath } from './data.js';
import { photoAlt, photoAttrs } from './photos.js';
import { postHref } from './post-list.js';

const listed = courses.filter((course) => !course.archived);
const inSchool = (school) => listed.filter((course) => course.topic === school.topic);
const countText = (amount) => (amount ? `${amount} ${amount === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}` : tr('Todavía sin cursos abiertos', 'No courses open yet'));
export const pathCourses = (path) => path.courses.map(findCourse).filter((course) => course && !course.archived);

// Una parada: el curso, su estado y su precio o su fecha. Si ya es de la persona, lleva a la clase con la que sigue.
function stop(course, path, index, last) {
    const state = saleState(course);
    const mine = state !== 'soon' && hasAccess(course.id) ? continueCourse(course) : null;
    const date = course.launchDate && launchText(course.launchDate, lang());
    const text = mine ? `${mine.status} · ${mine.label}`
        : state === 'available' ? `${tr('Disponible', 'Available')} · ${price(course.price)}`
        : state === 'presale' ? tr(`Se abre el ${date}`, `Opens ${date}`)
        : date ? tr(`Estimado: ${date}`, `Estimated: ${date}`) : tr('Próximamente', 'Coming soon');
    const href = mine ? mine.href : withPath(link('course', course.id), path.id);
    // El camino que sale de un curso abierto va en línea continua; lo que falta por abrir, en puntos.
    const way = last ? '' : `<svg class="cat-way${course.sample ? '' : ' is-far'}" viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden="true"><path d="${index % 2 ? 'M0 42C34 66 64-4 100 20' : 'M0 20C34-4 64 66 100 42'}"/></svg>`;
    return `<li class="cat-stop${course.sample ? ' is-open' : ''}${mine ? ' is-mine' : ''}">${way}<a href="${esc(href)}"><b aria-hidden="true">${index + 1}</b><strong>${esc(courseText(course).title)}</strong><span>${esc(text)}</span></a></li>`;
}

export function trail(path, others = []) {
    const list = pathCourses(path);
    if (!list.length) return '';
    const more = others.length ? `<p class="cat-trail-more">${tr('Otras rutas', 'Other paths')}: ${others.map((other) => `<a href="./catalog.html?path=${encodeURIComponent(other.id)}">${esc(t(other.title))}</a>`).join(' · ')}</p>` : '';
    return `<section class="cat-trail${list.length > 4 ? ' is-long' : ''}" aria-labelledby="trail-title">
        <div class="cat-trail-copy"><p class="cat-kicker">${tr('Ruta', 'Path')} · ${countText(list.length)}</p><h2 id="trail-title">${esc(t(path.title))}</h2><p>${esc(t(path.description) ?? '')}</p>${more}</div>
        <ol class="cat-stops" style="--stops: ${Math.min(list.length, 4)}">${list.map((course, index) => stop(course, path, index, index === list.length - 1)).join('')}</ol>
    </section>`;
}

// Temas del blog que van con cada escuela (el tema es el mismo en la demostración y en la base). Una escuela que no esté aquí
// muestra los artículos más nuevos.
const READS = { 'field-studies': 'campo', biodiversity: 'biodiversidad', 'outdoor-skills': 'habilidades', 'experiential-education': 'educacion', 'youth-leadership': 'liderazgo', 'camp-management': 'campamentos' };
const newest = (a, b) => String(b.date).localeCompare(String(a.date));
export function readsFor(school, posts) {
    const match = (post) => post.topic === READS[school.topic];
    return [...posts].sort((a, b) => match(b) - match(a) || newest(a, b)).slice(0, 2);
}

// Cabecera de la escuela elegida. Sin cursos lo dice primero, y ofrece dos lecturas del blog y pedir un tema.
export function schoolHeader(school, posts) {
    const amount = inSchool(school).length;
    const reads = amount ? [] : readsFor(school, posts);
    return `<section class="cat-school" aria-labelledby="school-title">
        ${school.image ? `<div class="cat-school-photo"><img ${photoAttrs(school.image, '(max-width: 760px) 92vw, 560px')} alt="${photoAlt(school.image, lang())}" width="640" height="400"></div>` : ''}
        <div class="cat-school-copy">
            <p class="cat-kicker">${countText(amount)}</p>
            <h2 id="school-title">${school.logo ? `<img class="cat-school-logo" src="${esc(school.logo)}" alt="" width="40" height="40">` : ''}${esc(t(school.title))}</h2>
            <p>${esc(t(school.description) ?? '')}</p>
            ${reads.length ? `<ul class="cat-reads" aria-label="${tr('Lecturas del blog', 'Reads from the blog')}">${reads.map((post) => `<li><a href="${postHref(post.id)}">${esc(post[lang()].title)}</a><span>${post[lang()].minutes} ${tr('min de lectura', 'min read')}</span></li>`).join('')}</ul>` : ''}
            ${amount ? '' : `<a class="d-btn is-primary" href="./#write-to-us" data-open-help data-help-topic="cursos">${tr('Cuéntanos qué quieres aprender', 'Tell us what you want to learn')}</a>`}
        </div>
    </section>`;
}

// Las escuelas (menos la que ya se está viendo), con su foto y cuántos cursos tiene cada una.
export function schoolTiles(current) {
    const list = schools.filter((school) => school !== current);
    if (!list.length) return '';
    return `<section class="cat-schools" aria-labelledby="schools-title"><h2 id="schools-title">${current ? tr('Otras escuelas', 'Other schools') : tr('Explora por escuela', 'Browse by school')}</h2>
        <ul>${list.map((school) => `<li><a href="./catalog.html?school=${encodeURIComponent(school.id)}#courses">${school.image ? `<img ${photoAttrs(school.image, '96px')} alt="" width="96" height="96" loading="lazy">` : ''}<span><strong>${esc(t(school.title))}</strong><small>${countText(inSchool(school).length)}</small></span></a></li>`).join('')}</ul>
    </section>`;
}
