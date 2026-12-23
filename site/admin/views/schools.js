// Vistas de escuelas y rutas de aprendizaje.
import { esc, STATUS } from '../core/format.js';
import { field, select, formFoot, head, empty, slugAttrs } from '../core/html.js';
import { imagePicker, iconPicker } from './media.js';

const rowActions = '<div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div>';

export function schoolsPage({ schools, paths, courses }) {
    const courseTitle = (id) => courses.find((course) => course.id === id)?.title_es ?? id;
    return `${head('Escuelas y rutas', 'Las escuelas agrupan los cursos por área. Las rutas son recorridos sugeridos de varios cursos.')}
        <section class="adm-card"><div class="adm-head"><h2>Escuelas</h2><button class="adm-btn" type="button" id="new-school">Nueva escuela</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Escuela</th><th>Tema</th><th class="num">Cursos</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${schools.length ? schools.map((school) => `<tr data-school="${esc(school.id)}"><td data-label="Escuela"><strong>${esc(school.title_es)}</strong><br><span class="adm-muted adm-small">${esc(school.id)}</span></td><td data-label="Tema">${esc(school.topic)}</td><td class="num" data-label="Cursos">${school.course_count}</td><td class="num" data-label="Orden">${school.position}</td>
            <td data-label="Acciones">${rowActions}</td></tr>`).join('') : empty('No hay escuelas.', 5)}
        </tbody></table></div></section>
        <section class="adm-card"><div class="adm-head"><h2>Rutas de aprendizaje</h2><button class="adm-btn" type="button" id="new-path">Nueva ruta</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Ruta</th><th>Cursos</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${paths.length ? paths.map((path) => `<tr data-path="${esc(path.id)}"><td data-label="Ruta"><strong>${esc(path.title_es)}</strong><br><span class="adm-muted adm-small">${esc(path.id)}</span></td><td data-label="Cursos">${path.course_ids.map((id) => esc(courseTitle(id))).join(' · ') || '—'}</td><td class="num" data-label="Orden">${path.position}</td>
            <td data-label="Acciones">${rowActions}</td></tr>`).join('') : empty('No hay rutas.', 4)}
        </tbody></table></div></section>`;
}

export const schoolForm = (school, images, logos = []) => `<form novalidate><h2>${school ? 'Editar escuela' : 'Nueva escuela'}</h2><div class="adm-form">
    ${school ? '' : field('id', 'Identificador', '', { required: true, attrs: `${slugAttrs} autofocus`, help: 'Minúsculas, números y guiones.' })}
    ${field('topic', 'Tema', school?.topic, { required: true, attrs: slugAttrs, help: 'Clave interna que une la escuela con sus cursos (por ejemplo field-studies).' })}
    ${field('title_es', 'Nombre (español)', school?.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}${field('title_en', 'Nombre (inglés)', school?.title_en, { wide: true, attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', school?.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', school?.description_en, { type: 'textarea', wide: true })}
    ${imagePicker('image', 'Imagen', images, school?.image ?? 'forest', { wide: true, logos })}
    ${iconPicker(school?.shape, logos)}
    ${select('color', 'Color', ['lime', 'leaf', 'sky', 'sun', 'clay', 'moss'].map((key) => [key, key]), school?.color)}
    ${field('position', 'Orden', school?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}</div>${formFoot()}</form>`;

export const pathForm = (path, { schools, paths, courses }) => `<form novalidate><h2>${path ? 'Editar ruta' : 'Nueva ruta'}</h2><div class="adm-form">
    ${path ? '' : field('id', 'Identificador', '', { required: true, attrs: `${slugAttrs} autofocus` })}
    ${select('school_id', 'Escuela', [['', 'Ninguna'], ...schools.map((school) => [school.id, school.title_es])], path?.school_id)}
    ${field('position', 'Orden', path?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}
    ${field('title_es', 'Nombre (español)', path?.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}${field('title_en', 'Nombre (inglés)', path?.title_en, { wide: true, attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', path?.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', path?.description_en, { type: 'textarea', wide: true })}
    <label class="adm-field wide"><span>Cursos de la ruta</span><select name="course_ids" multiple size="8">${courses.map((course) => `<option value="${esc(course.id)}" ${path?.course_ids.includes(course.id) ? 'selected' : ''}>${esc(course.title_es)} (${esc(STATUS[course.status][0])})</option>`).join('')}</select><small>Ctrl o Cmd + clic para elegir varios. Solo se muestran en el sitio los publicados o próximamente.</small></label>
    <label class="adm-field wide"><span>Rutas previas recomendadas</span><select name="requires" multiple size="4">${paths.filter((item) => item.id !== path?.id).map((item) => `<option value="${esc(item.id)}" ${path?.requires.includes(item.id) ? 'selected' : ''}>${esc(item.title_es)}</option>`).join('')}</select></label>
    </div>${formFoot()}</form>`;
