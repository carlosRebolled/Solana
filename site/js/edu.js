// Componentes educativos compartidos: tarjetas de ruta, vista previa de cursos y equipo docente.
import { findCourse, teachers, pathsForCourse, saleState, withPath } from './data.js';
import { t, tr, esc, courseText, levelText, teacherName, link, saleLabel, saleTitleAttr, salePrice, notifyButton } from './ui.js';
import { favoriteButton } from './favorites.js';
import { hasAccess, continueCourse } from './entitlements.js';
import { launchText } from './course-sale.js';
import { lang, paySoonNote } from './ui.js';
import { photoAttrs } from './photos.js';

export function pathCard(path) {
    const list = path.courses.map(findCourse);
    const available = list.filter((course) => course.sample).length;
    return `<article class="path-card">
        <h3><a href="${`./catalogo.html?ruta=${path.id}`}">${esc(t(path.title))}</a></h3>
        <p>${esc(t(path.description))}</p>
        <ul class="course-meta"><li>${list.length} ${list.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses')}</li><li>${available} ${available === 1 ? tr('disponible', 'available') : tr('disponibles', 'available')}</li></ul>
        <ul class="path-preview" aria-label="${tr('Cursos de la ruta', 'Courses in the path')}">${list.map((course) => `<li title="${esc(courseText(course).title)}"><img ${photoAttrs(course.image, '84px')} alt="${esc(courseText(course).title)}" width="56" height="56" loading="lazy"></li>`).join('')}</ul>
        <button class="btn btn-outline btn-small path-expand" type="button" aria-expanded="false" aria-controls="path-${path.id}-list">${tr('Ver cursos', 'Show courses')}</button>
        <ol class="path-inline-list" id="path-${path.id}-list" hidden>${list.map((course) => `<li><a href="${esc(withPath(link('course', course.id), path.id))}">${esc(courseText(course).title)}</a></li>`).join('')}</ol>
        <a class="btn btn-primary btn-small" href="${`./catalogo.html?ruta=${path.id}`}">${tr('Ver los cursos de la ruta', 'See the path courses')}</a>
    </article>`;
}

export function setupPathCards(container) {
    container.addEventListener('click', (event) => {
        const button = event.target.closest('.path-expand');
        if (!button) return;
        const list = document.getElementById(button.getAttribute('aria-controls'));
        const open = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(open));
        list.hidden = !open;
        button.textContent = open ? tr('Ocultar cursos', 'Hide courses') : tr('Ver cursos', 'Show courses');
    });
}

export function teacherCards(courseIds) {
    const list = teachers.filter((teacher) => teacher.courses.some((id) => courseIds.includes(id)));
    return `<div class="teacher-grid">${list.map((teacher) => `<article class="teacher-card">
        <span class="teacher-avatar" aria-hidden="true">${teacher.initials}</span>
        <div><strong>${esc(t(teacher.name))}</strong><span>${esc(t(teacher.role))}</span></div>
    </article>`).join('')}</div>
    <p class="result-count">${tr('Publicaremos los perfiles del equipo docente cuando estén confirmados.', 'We will publish the teaching team’s profiles once they are confirmed.')}</p>`;
}

export function courseRow(course, { pathId } = {}) {
    const { title, description } = courseText(course);
    const text = description ? `<p class="course-row-text">${esc(description)}</p>` : '';
    const routes = pathsForCourse(course.id).map((path) => t(path.title)).join(' · ');
    const state = saleState(course);
    const top = `<div class="course-row-top"><span class="course-row-kicker">${esc(teacherName(course.id))}</span><span class="course-row-tag" data-state="${state}"${saleTitleAttr(course)}>${saleLabel(course)}</span></div>`;
    // Próximamente: sin enlace a la ficha; solo el estado y «Avísame».
    if (state === 'soon') {
        const date = course.launchDate && launchText(course.launchDate, lang());
        return `<article class="course-row is-soon">
        <div class="course-row-media"><img ${photoAttrs(course.image, '(max-width: 640px) 80vw, 320px')} alt="" width="176" height="110" loading="lazy"></div>
        ${favoriteButton(course.id, title, 'is-row')}
        <div class="course-row-body">
            ${top}
            <h3>${esc(title)}</h3>
            ${text}
            <p class="course-row-note">${date ? tr(`Fecha estimada: ${date}.`, `Estimated date: ${date}.`) : tr('Estamos preparando este curso.', 'We are preparing this course.')}</p>
            ${notifyButton(course, 'course-row-notify')}
        </div>
    </article>`;
    }
    const href = esc(withPath(link('course', course.id), pathId));
    const lessons = course.lessons.length;
    // Ya es tuyo: en vez del precio, «Ya lo tienes» y un enlace para seguir con la clase.
    const mine = hasAccess(course.id) ? continueCourse(course) : null;
    return `<article class="course-row${mine ? ' is-owned' : ''}">
        <a class="course-row-media" href="${href}" tabindex="-1" aria-hidden="true"><img ${photoAttrs(course.image, '(max-width: 640px) 80vw, 320px')} alt="" width="176" height="110" loading="lazy"></a>
        ${favoriteButton(course.id, title, 'is-row')}
        <div class="course-row-body">
            ${top}
            <h3><a href="${href}">${esc(title)}</a></h3>
            ${text}
            <p class="course-meta"><span>${levelText(course.level)}</span><span aria-hidden="true">·</span><span>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</span><span aria-hidden="true">·</span><span class="course-row-price${mine ? ' is-owned' : ''}">${mine ? mine.status : salePrice(course)}</span></p>
            ${mine ? '' : paySoonNote()}
            <div class="course-row-foot">${routes ? `<span class="row-paths">${esc(routes)}</span>` : '<span></span>'}${mine
                ? `<a class="course-row-more is-continue" href="${mine.href}" aria-label="${esc(mine.label)}: ${esc(title)}">${esc(mine.label)} <span aria-hidden="true">→</span></a>`
                : `<a class="course-row-more" href="${href}" aria-label="${tr('Ver curso', 'View course')}: ${esc(title)}">${tr('Ver curso', 'View course')} <span aria-hidden="true">→</span></a>`}</div>
        </div>
    </article>`;
}
