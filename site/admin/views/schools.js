// Vistas de escuelas y rutas de aprendizaje.
import { esc, plural, courseState, STATUS } from '../core/format.js';
import { addressField, field, select, formFoot, head, empty, rowMenu, slugAttrs } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { MISSING, needsTranslation } from '../core/course-missing.js';
import { tr, inLang, locale } from '../core/language.js';
import { thumbUrl } from '../../js/photos.js';
import { imagePicker, iconPicker } from './media.js';

const rowActions = (kind, item, remove) => `<div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr(`Editar «${esc(inLang(item))}»`, `Edit “${esc(inLang(item))}”`)}">${tr('Editar', 'Edit')}</button>${rowMenu(`${kind}-${item.id}`, inLang(item), `<button class="adm-btn danger sm" type="button" data-delete>${remove}</button>`)}</div>`;
const byOrder = (a, b) => a.position - b.position || inLang(a).localeCompare(inLang(b), locale());
const translationNote = (item) => (needsTranslation(item) ? `<br><span class="adm-late adm-small" title="${tr('Falta el nombre en un idioma o es igual en los dos.', 'The name is missing in one language, or it is the same in both.')}">${MISSING.ingles}</span>` : '');
// Colores de la escuela en el sitio, con su nombre para personas.
const COLORS = [['lime', tr('Verde lima', 'Lime green')], ['leaf', tr('Verde claro', 'Light green')], ['sky', tr('Verde salvia', 'Sage green')], ['sun', tr('Arena', 'Sand')], ['clay', tr('Arcilla', 'Clay')], ['moss', tr('Musgo', 'Moss')]];

export function schoolsPage({ schools, paths, courses }) {
    const courseName = (id) => {
        const course = courses.find((item) => item.id === id);
        if (!course) return esc(id);
        // Lo que no se ve en el sitio se dice: la ruta sale sin ese curso.
        const hidden = ['draft', 'archived'].includes(course.status) ? ` <span class="adm-muted">(${esc(STATUS[course.status][0].toLowerCase())}, ${tr('no se ve', 'not shown')})</span>` : '';
        return `<a href="#/courses/${encodeURIComponent(id)}">${esc(inLang(course))}</a>${hidden}`;
    };
    const schoolName = (id) => inLang(schools.find((school) => school.id === id));
    return `${head(tr('Escuelas y rutas', 'Schools and paths'), tr('Las escuelas agrupan los cursos por área. Las rutas son recorridos sugeridos de varios cursos. Salen en el sitio en el orden de su número.', 'Schools group courses by area. Paths are suggested sequences of several courses. The site shows them in the order of their number.'))}
        <section class="adm-card"><div class="adm-head"><h2>${tr('Escuelas', 'Schools')}</h2><button class="adm-btn" type="button" id="new-school">${tr('Nueva escuela', 'New school')}</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">${tr('Imagen', 'Image')}</span></th><th>${tr('Escuela', 'School')}</th><th class="num">${tr('Cursos', 'Courses')}</th><th class="num">${tr('Orden', 'Order')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${schools.length ? [...schools].sort(byOrder).map((school) => `<tr data-school="${esc(school.id)}"><td class="is-cover" data-label="${tr('Imagen', 'Image')}"><img src="${esc(thumbUrl(school.image))}" alt="" loading="lazy" width="56" height="38"></td><td class="is-main" data-label="${tr('Escuela', 'School')}"><strong>${esc(inLang(school))}</strong><br><span class="adm-muted adm-small" title="${tr('Une la escuela con sus cursos', 'Links the school to its courses')}">${tr('Clave', 'Key')}: ${esc(school.topic)} · ${esc(school.id)}</span>${translationNote(school)}</td>
            <td class="num" data-label="${tr('Cursos', 'Courses')}">${school.course_count ? `<a href="${esc(listUrl('cursos', { escuela: school.topic }))}" aria-label="${tr(`${plural(school.course_count, 'curso', 'cursos')} de «${esc(inLang(school))}»: ver la lista`, `${plural(school.course_count, 'course', 'courses')} in “${esc(inLang(school))}”: view the list`)}">${school.course_count}</a>` : '0'}</td><td class="num" data-label="${tr('Orden', 'Order')}">${school.position}</td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}">${rowActions('escuela', school, tr('Borrar la escuela', 'Delete the school'))}</td></tr>`).join('') : empty(tr('Todavía no hay escuelas. Usa «Nueva escuela» para crear la primera.', 'There are no schools yet. Use “New school” to create the first one.'), 5, { name: 'escuelas' })}
        </tbody></table></div></section>
        <section class="adm-card"><div class="adm-head"><h2>${tr('Rutas de aprendizaje', 'Learning paths')}</h2><button class="adm-btn" type="button" id="new-path">${tr('Nueva ruta', 'New path')}</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Ruta', 'Path')}</th><th>${tr('Cursos, en orden', 'Courses, in order')}</th><th class="num">${tr('Orden', 'Order')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${paths.length ? [...paths].sort(byOrder).map((path) => `<tr data-path="${esc(path.id)}"><td class="is-main" data-label="${tr('Ruta', 'Path')}"><strong>${esc(inLang(path))}</strong><br><span class="adm-muted adm-small">${schoolName(path.school_id) ? esc(schoolName(path.school_id)) : tr('Sin escuela', 'No school')} · ${esc(path.id)}</span>${translationNote(path)}</td><td class="is-wide" data-label="${tr('Cursos', 'Courses')}">${path.course_ids.length ? `<ol class="adm-path-courses">${path.course_ids.map((id) => `<li>${courseName(id)}</li>`).join('')}</ol>` : `<span class="adm-late">${tr('Todavía sin cursos', 'No courses yet')}</span>`}</td><td class="num" data-label="${tr('Orden', 'Order')}">${path.position}</td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}">${rowActions('ruta', path, tr('Borrar la ruta', 'Delete the path'))}</td></tr>`).join('') : empty(tr('Todavía no hay rutas. Usa «Nueva ruta» para armar la primera.', 'There are no paths yet. Use “New path” to build the first one.'), 4, { name: 'cursos' })}
        </tbody></table></div></section>`;
}

const ADDRESS = tr('Sale del nombre; cámbiala si quieres. Solo minúsculas, números y guiones. No se puede cambiar después.', 'It comes from the name; change it if you like. Lowercase letters, numbers and hyphens only. It can’t be changed later.');
const TOPIC = [tr('Tema', 'Topic'), tr('Clave interna que une la escuela con sus cursos (por ejemplo field-studies).', 'Internal key that links the school to its courses (for example, field-studies).')];
export const schoolForm = (school, images, logos = []) => `<form novalidate><h2>${school ? tr('Editar escuela', 'Edit school') : tr('Nueva escuela', 'New school')}</h2><div class="adm-form">
    ${field('title_en', tr('Nombre (inglés)', 'Name (English)'), school?.title_en, { required: true, wide: true, attrs: `maxlength="160"${school ? '' : ' autofocus'}` })}${field('title_es', tr('Nombre (español)', 'Name (Spanish)'), school?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Si lo dejas vacío, se usa el nombre en inglés.', 'If you leave it empty, the English name is used.') })}
    ${field('description_en', tr('Descripción (inglés)', 'Description (English)'), school?.description_en, { type: 'textarea', wide: true })}${field('description_es', tr('Descripción (español)', 'Description (Spanish)'), school?.description_es, { type: 'textarea', wide: true })}
    ${imagePicker('image', tr('Imagen', 'Image'), images, school?.image ?? 'forest', { wide: true, logos, large: true })}
    ${iconPicker(school?.shape, logos)}
    ${select('color', tr('Color', 'Color'), COLORS, school?.color)}
    ${field('position', tr('Orden', 'Order'), school?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"', help: tr('El número menor sale primero.', 'The lowest number comes first.') })}
    ${school ? field('topic', TOPIC[0], school.topic, { required: true, attrs: slugAttrs, help: TOPIC[1] }) : `${addressField(tr('Dirección (opcional)', 'Address (optional)'), ADDRESS)}${addressField(TOPIC[0], TOPIC[1], { name: 'topic' })}`}</div>${formFoot()}</form>`;

export const pathForm = (path, { schools, paths, courses, finals = [] }) => `<form novalidate><h2>${path ? tr('Editar ruta', 'Edit path') : tr('Nueva ruta', 'New path')}</h2><div class="adm-form">
    ${select('school_id', tr('Escuela', 'School'), [['', tr('Ninguna', 'None')], ...schools.map((school) => [school.id, inLang(school)])], path?.school_id)}
    ${field('position', tr('Orden', 'Order'), path?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}
    ${field('title_en', tr('Nombre (inglés)', 'Name (English)'), path?.title_en, { required: true, wide: true, attrs: `maxlength="160"${path ? '' : ' autofocus'}` })}${field('title_es', tr('Nombre (español)', 'Name (Spanish)'), path?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Si lo dejas vacío, se usa el nombre en inglés.', 'If you leave it empty, the English name is used.') })}
    ${field('description_en', tr('Descripción (inglés)', 'Description (English)'), path?.description_en, { type: 'textarea', wide: true })}${field('description_es', tr('Descripción (español)', 'Description (Spanish)'), path?.description_es, { type: 'textarea', wide: true })}
    <label class="adm-field wide"><span>${tr('Cursos de la ruta', 'Courses in the path')}</span><select name="course_ids" multiple size="8">${courses.map((course) => `<option value="${esc(course.id)}" ${path?.course_ids.includes(course.id) ? 'selected' : ''}>${esc(inLang(course))} (${esc(STATUS[courseState(course)][0])})</option>`).join('')}</select><small>${tr('Ctrl o Cmd + clic para elegir varios. Solo se muestran en el sitio los publicados o próximamente.', 'Ctrl or Cmd + click to choose several. The site only shows the ones that are available or coming soon.')}</small></label>
    <label class="adm-field wide"><span>${tr('Rutas previas recomendadas', 'Recommended prerequisite paths')}</span><select name="requires" multiple size="4">${paths.filter((item) => item.id !== path?.id).map((item) => `<option value="${esc(item.id)}" ${path?.requires.includes(item.id) ? 'selected' : ''}>${esc(inLang(item))}</option>`).join('')}</select></label>
    ${select('final_assignment_id', tr('Evaluación final', 'Final assessment'), [['', tr('Sin evaluación final', 'No final assessment')], ...finals.map((item) => [item.id, `${inLang(item)} (${inLang(courses.find((course) => course.id === item.course_id)) || item.course_id})`])], path?.final_assignment_id, { wide: true, help: tr('Una tarea con nota de uno de sus cursos. Quien termina los cursos y la aprueba recibe una constancia de competencias con folio.', 'A graded assignment from one of its courses. Anyone who finishes the courses and passes it gets a competency record with a number.') })}
    ${path ? '' : addressField(tr('Dirección (opcional)', 'Address (optional)'), ADDRESS, { wide: true })}</div>${formFoot()}</form>`;
