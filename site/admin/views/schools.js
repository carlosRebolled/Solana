// Vistas de escuelas y rutas de aprendizaje.
import { esc, plural, courseState, STATUS } from '../core/format.js';
import { field, select, formFoot, head, empty, rowMenu, slugAttrs } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { thumbUrl } from '../../js/photos.js';
import { imagePicker, iconPicker } from './media.js';

const rowActions = (kind, item, remove) => `<div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="Editar «${esc(item.title_es)}»">Editar</button>${rowMenu(`${kind}-${item.id}`, item.title_es, `<button class="adm-btn danger sm" type="button" data-delete>${remove}</button>`)}</div>`;
const byOrder = (a, b) => a.position - b.position || a.title_es.localeCompare(b.title_es, 'es');
const noEnglish = (item) => (item.title_en && item.title_en !== item.title_es ? '' : '<br><span class="adm-late adm-small">Falta el nombre en inglés</span>');
// Colores de la escuela en el sitio, con su nombre para personas.
const COLORS = [['lime', 'Verde lima'], ['leaf', 'Verde claro'], ['sky', 'Verde salvia'], ['sun', 'Arena'], ['clay', 'Arcilla'], ['moss', 'Musgo']];

export function schoolsPage({ schools, paths, courses }) {
    const courseName = (id) => {
        const course = courses.find((item) => item.id === id);
        if (!course) return esc(id);
        // Lo que no se ve en el sitio se dice: la ruta sale sin ese curso.
        const hidden = ['draft', 'archived'].includes(course.status) ? ` <span class="adm-muted">(${esc(STATUS[course.status][0].toLowerCase())}, no se ve)</span>` : '';
        return `<a href="#/cursos/${encodeURIComponent(id)}">${esc(course.title_es)}</a>${hidden}`;
    };
    const schoolName = (id) => schools.find((school) => school.id === id)?.title_es;
    return `${head('Escuelas y rutas', 'Las escuelas agrupan los cursos por área. Las rutas son recorridos sugeridos de varios cursos. Salen en el sitio en el orden de su número.')}
        <section class="adm-card"><div class="adm-head"><h2>Escuelas</h2><button class="adm-btn" type="button" id="new-school">Nueva escuela</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">Imagen</span></th><th>Escuela</th><th class="num">Cursos</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${schools.length ? [...schools].sort(byOrder).map((school) => `<tr data-school="${esc(school.id)}"><td class="is-cover" data-label="Imagen"><img src="${esc(thumbUrl(school.image))}" alt="" loading="lazy" width="56" height="38"></td><td class="is-main" data-label="Escuela"><strong>${esc(school.title_es)}</strong><br><span class="adm-muted adm-small" title="Une la escuela con sus cursos">Clave: ${esc(school.topic)} · ${esc(school.id)}</span>${noEnglish(school)}</td>
            <td class="num" data-label="Cursos">${school.course_count ? `<a href="${esc(listUrl('cursos', { escuela: school.topic }))}" aria-label="${plural(school.course_count, 'curso', 'cursos')} de «${esc(school.title_es)}»: ver la lista">${school.course_count}</a>` : '0'}</td><td class="num" data-label="Orden">${school.position}</td>
            <td class="is-actions" data-label="Acciones">${rowActions('escuela', school, 'Borrar la escuela')}</td></tr>`).join('') : empty('Todavía no hay escuelas. Usa «Nueva escuela» para crear la primera.', 5, { name: 'escuelas' })}
        </tbody></table></div></section>
        <section class="adm-card"><div class="adm-head"><h2>Rutas de aprendizaje</h2><button class="adm-btn" type="button" id="new-path">Nueva ruta</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Ruta</th><th>Cursos, en orden</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${paths.length ? [...paths].sort(byOrder).map((path) => `<tr data-path="${esc(path.id)}"><td class="is-main" data-label="Ruta"><strong>${esc(path.title_es)}</strong><br><span class="adm-muted adm-small">${schoolName(path.school_id) ? esc(schoolName(path.school_id)) : 'Sin escuela'} · ${esc(path.id)}</span>${noEnglish(path)}</td><td class="is-wide" data-label="Cursos">${path.course_ids.length ? `<ol class="adm-path-courses">${path.course_ids.map((id) => `<li>${courseName(id)}</li>`).join('')}</ol>` : '<span class="adm-late">Todavía sin cursos</span>'}</td><td class="num" data-label="Orden">${path.position}</td>
            <td class="is-actions" data-label="Acciones">${rowActions('ruta', path, 'Borrar la ruta')}</td></tr>`).join('') : empty('Todavía no hay rutas. Usa «Nueva ruta» para armar la primera.', 4, { name: 'cursos' })}
        </tbody></table></div></section>`;
}

export const schoolForm = (school, images, logos = []) => `<form novalidate><h2>${school ? 'Editar escuela' : 'Nueva escuela'}</h2><div class="adm-form">
    ${school ? '' : field('id', 'Identificador', '', { required: true, attrs: `${slugAttrs} autofocus`, help: 'Minúsculas, números y guiones.' })}
    ${field('topic', 'Tema', school?.topic, { required: true, attrs: slugAttrs, help: 'Clave interna que une la escuela con sus cursos (por ejemplo field-studies).' })}
    ${field('title_es', 'Nombre (español)', school?.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}${field('title_en', 'Nombre (inglés)', school?.title_en, { wide: true, attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', school?.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', school?.description_en, { type: 'textarea', wide: true })}
    ${imagePicker('image', 'Imagen', images, school?.image ?? 'forest', { wide: true, logos, large: true })}
    ${iconPicker(school?.shape, logos)}
    ${select('color', 'Color', COLORS, school?.color)}
    ${field('position', 'Orden', school?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"', help: 'El número menor sale primero.' })}</div>${formFoot()}</form>`;

export const pathForm = (path, { schools, paths, courses }) => `<form novalidate><h2>${path ? 'Editar ruta' : 'Nueva ruta'}</h2><div class="adm-form">
    ${path ? '' : field('id', 'Identificador', '', { required: true, attrs: `${slugAttrs} autofocus` })}
    ${select('school_id', 'Escuela', [['', 'Ninguna'], ...schools.map((school) => [school.id, school.title_es])], path?.school_id)}
    ${field('position', 'Orden', path?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}
    ${field('title_es', 'Nombre (español)', path?.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}${field('title_en', 'Nombre (inglés)', path?.title_en, { wide: true, attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', path?.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', path?.description_en, { type: 'textarea', wide: true })}
    <label class="adm-field wide"><span>Cursos de la ruta</span><select name="course_ids" multiple size="8">${courses.map((course) => `<option value="${esc(course.id)}" ${path?.course_ids.includes(course.id) ? 'selected' : ''}>${esc(course.title_es)} (${esc(STATUS[courseState(course)][0])})</option>`).join('')}</select><small>Ctrl o Cmd + clic para elegir varios. Solo se muestran en el sitio los publicados o próximamente.</small></label>
    <label class="adm-field wide"><span>Rutas previas recomendadas</span><select name="requires" multiple size="4">${paths.filter((item) => item.id !== path?.id).map((item) => `<option value="${esc(item.id)}" ${path?.requires.includes(item.id) ? 'selected' : ''}>${esc(item.title_es)}</option>`).join('')}</select></label>
    </div>${formFoot()}</form>`;
