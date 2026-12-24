// Componentes educativos compartidos: tarjetas de ruta, vista previa de cursos y equipo docente.
import { pathsForCourse, saleState, withPath } from './data.js';
import { t, tr, esc, courseText, levelText, teacherName, link, saleLabel, saleTitleAttr, salePrice, notifyButton } from './ui.js';
import { favoriteButton } from './favorites.js';
import { hasAccess, continueCourse } from './entitlements.js';
import { launchText } from './course-sale.js';
import { lang, paySoonNote } from './ui.js';
import { photoAttrs } from './photos.js';

export function courseRow(course, { pathId } = {}) {
    const { title, description } = courseText(course);
    const text = description ? `<p class="course-row-text">${esc(description)}</p>` : '';
    const routes = pathsForCourse(course.id).map((path) => t(path.title)).join(' · ');
    const state = saleState(course);
    const lessons = course.lessons.length;
    const top = `<div class="course-row-top"><span class="course-row-kicker">${esc(teacherName(course.id))}</span><span class="course-row-tag" data-state="${state}"${saleTitleAttr(course)}>${saleLabel(course)}</span></div>`;
    // Próximamente: sin enlace a la ficha; solo el estado y «Avísame».
    if (state === 'soon') {
        const date = course.launchDate && launchText(course.launchDate, lang());
        return `<article class="course-row is-soon">
        <div class="course-row-media"><img ${photoAttrs(course.image, '(max-width: 640px) 176px, 320px')} alt="" width="176" height="110" loading="lazy"></div>
        ${favoriteButton(course.id, title, 'is-row')}
        <div class="course-row-body">
            ${top}
            <h3>${esc(title)}</h3>
            ${text}
            <p class="course-meta"><span>${course.level ? levelText(course.level) : tr('Por definir', 'To be defined')}</span>${lessons ? `<span aria-hidden="true">·</span><span>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</span>` : ''}</p>
            <p class="course-row-note">${date ? tr(`Fecha estimada: ${date}.`, `Estimated date: ${date}.`) : tr('Estamos preparando este curso.', 'We are preparing this course.')}</p>
            ${notifyButton(course, 'course-row-notify')}
        </div>
    </article>`;
    }
    const href = esc(withPath(link('course', course.id), pathId));
    // Ya es tuyo: en vez del precio, «Ya lo tienes» y un enlace para seguir con la clase.
    const mine = hasAccess(course.id) ? continueCourse(course) : null;
    return `<article class="course-row${mine ? ' is-owned' : ''}">
        <a class="course-row-media" href="${href}" tabindex="-1" aria-hidden="true"><img ${photoAttrs(course.image, '(max-width: 640px) 176px, 320px')} alt="" width="176" height="110" loading="lazy"></a>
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
