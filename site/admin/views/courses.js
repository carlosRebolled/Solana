// Vistas de cursos y clases: lista, ficha del curso y formularios.
import { esc, money, badge, duration, fileSize, plural, COURSE_STATUSES, courseState } from '../core/format.js';
import { launchText, saleOf, schoolToday } from '../../js/course-sale.js';
import { field, select, check, formFoot, head, empty, slugAttrs, listSearch } from '../core/html.js';
import { imagePicker } from './media.js';

// Precio como se ve en el sitio: Próximamente sin precio publicado; Early Bird, anticipado y regular.
function priceText(course) {
    const state = courseState(course);
    if (state === 'presale') return `${money(course.early_price)} <span class="adm-muted adm-small">→ ${money(course.price)}</span>`;
    if (state === 'coming_soon') return `<span class="adm-muted">Sin publicar</span>`;
    return money(course.price);
}

// Precio Early Bird que se cobra hoy (también el día del lanzamiento), o null si no hay.
export const earlyPriceToday = (course) => {
    const early = course.early_price ?? null;
    return early !== null && saleOf(course).price === early ? early : null;
};

// Próximamente con una fecha estimada que ya pasó: hay que poner otra o quitarla.
const isLate = (course) => courseState(course) === 'coming_soon' && Boolean(course.launch_date) && course.launch_date < schoolToday();

// Una línea que explica el estado comercial (fecha de lanzamiento o estimada).
function saleNote(course) {
    const state = courseState(course);
    if (isLate(course)) return `La fecha estimada ya pasó. Actualízala. Era el ${launchText(course.launch_date)}.`;
    if (state === 'presale') return `Early Bird hasta el ${launchText(course.launch_date)}: ese día se abre el curso y al día siguiente vuelve el precio regular.`;
    if (course.status === 'coming_soon' && course.early_price !== null && course.early_price !== undefined) return `Lanzado el ${launchText(course.launch_date)} (era Early Bird).`;
    if (state === 'coming_soon' && course.launch_date) return `Fecha estimada: ${launchText(course.launch_date)}.`;
    return '';
}
const saleNoteHtml = (course) => `<span class="${isLate(course) ? 'adm-late' : 'adm-muted'} adm-small">${esc(saleNote(course))}</span>`;

export function coursesPage({ courses, filter }) {
    const list = courses.filter((course) => !filter || courseState(course) === filter);
    const count = (key) => (key ? courses.filter((course) => courseState(course) === key).length : courses.length);
    return `${head('Cursos y clases', 'Crea cursos, sube sus videos, fija el precio y decide cuándo se publican.', '<button class="adm-btn" type="button" id="new-course">Nuevo curso</button>')}
        <div class="adm-toolbar" role="group" aria-label="Filtrar por estado">${[['', 'Todos'], ...COURSE_STATUSES].map(([key, text]) => `<a class="adm-btn ${filter === key ? '' : 'ghost'} sm" href="#/cursos${key ? `?estado=${key}` : ''}" ${filter === key ? 'aria-current="true"' : ''}>${esc(text)} (${count(key)})</a>`).join('')}</div>
        ${listSearch('Buscar curso', list.length)}<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">Imagen</span></th><th>Curso</th><th>Estado</th><th class="num">Precio</th><th class="num">Clases</th><th class="num">Estudiantes</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map((course) => `<tr><td data-label="Imagen"><img src="./media/${esc(course.image)}.jpg" alt="" loading="lazy"></td>
            <td data-label="Curso"><a href="#/cursos/${esc(course.id)}"><strong>${esc(course.title_es)}</strong></a><br><span class="adm-muted adm-small">${esc(course.id)}${course.wave ? ` · Ola ${esc(course.wave)}` : ''}</span></td>
            <td data-label="Estado">${badge(courseState(course))}${saleNote(course) ? `<br>${saleNoteHtml(course)}` : ''}</td><td class="num" data-label="Precio">${priceText(course)}</td>
            <td class="num" data-label="Clases">${course.lesson_count}${course.lesson_count ? ` <span class="adm-muted adm-small">(${course.video_count} con video)</span>` : ''}</td>
            <td class="num" data-label="Estudiantes">${course.enrollment_count}</td>
            <td data-label="Acciones"><a class="adm-btn ghost sm" href="#/cursos/${esc(course.id)}">Editar</a></td></tr>`).join('') : empty('No hay cursos con este estado.', 7)}
        </tbody></table></div>`;
}

// Campos del curso, compartidos por «Nuevo curso» y la ficha.
// `canPrice`: solo el administrador cambia precios y clases gratis (el servidor lo vuelve a revisar).
const onlyAdmin = 'Solo el administrador puede cambiarlo.';
const fieldGroup = (title, fields, pairs = false) => `<fieldset class="adm-group wide"><legend>${title}</legend><div class="adm-form${pairs ? ' is-pairs' : ''}">${fields}</div></fieldset>`;
export const courseFields = (course, { schools, images, logos = [], canPrice = true }) => `${fieldGroup('Textos', `${field('title_es', 'Título (español)', course.title_es, { required: true, attrs: 'maxlength="160"' })}
    ${field('title_en', 'Título (inglés)', course.title_en, { help: 'Si lo dejas vacío se usa el título en español.', attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', course.description_es, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('description_en', 'Descripción (inglés)', course.description_en, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('audience_es', 'Para quién es (español)', course.audience_es, { attrs: 'maxlength="400"' })}
    ${field('audience_en', 'Para quién es (inglés)', course.audience_en, { attrs: 'maxlength="400"' })}`, true)}
    ${fieldGroup('Publicación y precio', `${select('status', 'Estado', COURSE_STATUSES, course.status ? courseState(course) : 'draft', { help: 'Próximamente: se muestra sin precio, con «Avísame». Early Bird: se vende a precio anticipado y se abre el día del lanzamiento. Disponible: se vende y se ven sus clases. Borrador y archivado: no se muestran.' })}
    ${field('price', 'Precio regular (USD)', course.price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: canPrice ? 'Vacío = sin precio (no se vende). 0 = gratis. En Próximamente no se muestra.' : onlyAdmin })}
    ${field('early_price', 'Precio Early Bird (USD)', course.early_price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: canPrice ? 'Solo para Early Bird: menor que el regular. Vale hasta el día del lanzamiento, incluido.' : onlyAdmin })}
    ${field('launch_date', 'Fecha de lanzamiento', course.launch_date ?? '', { type: 'date', help: 'Early Bird: obligatoria; ese día se abre el curso solo. Próximamente: fecha estimada (opcional). Disponible: no se usa.' })}`)}
    ${fieldGroup('Portada y lugar en el catálogo', `${select('topic', 'Escuela', schools.map((school) => [school.topic, school.title_es]), course.topic)}
    ${select('level', 'Nivel', [['', 'Sin nivel'], ['Inicial', 'Inicial'], ['Intermedio', 'Intermedio'], ['Avanzado', 'Avanzado']], course.level)}
    ${imagePicker('image', 'Imagen de portada', images, course.image ?? 'forest', { wide: true, logos })}
    ${select('wave', 'Ola de lanzamiento', [['', 'Ninguna'], ['A', 'A · Lanzamiento prioritario'], ['B', 'B · Segunda ola'], ['C', 'C · Expansión']], course.wave)}
    ${field('position', 'Orden en el catálogo', course.position ?? 0, { type: 'number', attrs: 'min="0" max="10000" step="1"', help: 'Números menores aparecen primero.' })}`)}`;

export const newCourseForm = (options) => `<form novalidate><h2>Nuevo curso</h2><div class="adm-form">
    ${field('id', 'Identificador', '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: 'Va en la dirección: /cursos/<identificador>. Solo minúsculas, números y guiones. No se puede cambiar después.' })}
    ${courseFields({}, options)}</div>${formFoot('Crear curso')}</form>`;

const lessonRow = (course, lesson, index, total, done) => `<li class="adm-lesson" data-id="${esc(lesson.id)}">
    <span class="pos">${lesson.position}</span>
    <div><strong>${esc(lesson.title_es)}</strong><span class="adm-muted adm-small">${lesson.video_key ? `Video ${lesson.video_key.startsWith('static:') ? 'del sitio' : 'subido'} · ${duration(lesson.duration_s)}` : 'Sin video'}${lesson.files?.length ? ` · ${lesson.files.length} ${lesson.files.length === 1 ? 'archivo' : 'archivos'}` : ''}${lesson.is_preview ? ' · Vista previa gratis' : ''} · ${done === 1 ? '1 persona la completó' : `${done} la completaron`}</span>
        <div class="adm-progress" role="progressbar" aria-label="Subiendo el video de «${esc(lesson.title_es)}»" aria-valuemin="0" aria-valuemax="100" hidden><span></span></div></div>
    <div class="adm-actions">
        <button class="adm-btn ghost sm" type="button" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="Subir «${esc(lesson.title_es)}»">↑</button>
        <button class="adm-btn ghost sm" type="button" data-move="1" ${index === total - 1 ? 'disabled' : ''} aria-label="Bajar «${esc(lesson.title_es)}»">↓</button>
        <button class="adm-btn ghost sm" type="button" data-edit>Editar</button>
        <label class="adm-btn ghost sm">${lesson.video_key ? 'Cambiar video' : 'Subir video'}<input type="file" class="sr-only" accept="video/mp4" data-upload aria-label="${lesson.video_key ? 'Cambiar video' : 'Subir video'} de «${esc(lesson.title_es)}»"></label>
        ${lesson.video_key ? `<a class="adm-btn ghost sm" href="${esc(lesson.video_url ?? `./media/${course.id}-${lesson.position}.mp4`)}" target="_blank" rel="noopener">Ver</a><button class="adm-btn ghost sm" type="button" data-unvideo>Quitar video</button>` : ''}
        <button class="adm-btn danger sm" type="button" data-delete>Borrar</button>
    </div></li>`;

// La ficha se vuelve a dibujar por partes (ver controllers/courses.js): cada una se busca con su selector.
export const COURSE_PARTS = ['.adm-head', '#course-note', '#course-data', '#course-lessons'];

export function coursePage({ course, lessons, enrollments, completions }, options) {
    const done = Object.fromEntries(completions.map((row) => [row.position, row.total]));
    const visible = course.status === 'published' || course.status === 'coming_soon';
    const missing = lessons.filter((lesson) => !lesson.video_key).length;
    // Un Early Bird se abre solo: avisa si llegaría el día del lanzamiento con clases sin video.
    const warning = courseState(course) === 'presale' && missing ? `<div class="adm-card" role="note"><h2>Antes del lanzamiento</h2><p>Este curso se abre solo el ${esc(launchText(course.launch_date))}. Faltan videos en ${plural(missing, 'clase', 'clases')}.</p></div>` : '';
    return `${head(course.title_es, `${badge(courseState(course))} · ${priceText(course)} · ${plural(enrollments, 'estudiante', 'estudiantes')}${saleNote(course) ? ` · ${saleNoteHtml(course)}` : ''}`,
        `${visible && course.on_site !== false ? `<a class="adm-btn ghost" href="./curso.html?curso=${esc(course.id)}" target="_blank" rel="noopener">Ver en el sitio ↗</a>` : ''}<button class="adm-btn danger" type="button" id="delete-course">Borrar</button>`,
        '<a href="#/cursos">← Cursos</a>')}<div id="course-note">${warning}</div>
        <section class="adm-card" id="course-data"><h2>Datos del curso</h2><form id="course-form" novalidate><div class="adm-form">${courseFields(course, options)}</div><p class="adm-error" role="alert"></p><div class="adm-form-foot"><button class="adm-btn" type="submit">Guardar cambios</button></div></form></section>
        <section class="adm-card" id="course-lessons"><div class="adm-head"><div><h2>Clases</h2><p class="adm-muted adm-small">El video se entrega solo a quien compró el curso, salvo las clases de vista previa. Formato MP4 (H.264), hasta 5 GB.</p></div><button class="adm-btn" type="button" id="add-lesson">Agregar clase</button></div>
            <ol class="adm-lessons" id="lesson-list">${lessons.length ? lessons.map((lesson, index) => lessonRow(course, lesson, index, lessons.length, done[lesson.position] ?? 0)).join('') : '<li class="adm-empty">Este curso todavía no tiene clases.</li>'}</ol></section>`;
}

// Tipos de archivo que acepta el servidor (server/src/requests/uploads.js → LESSON_FILE_TYPES).
export const LESSON_FILE_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.zip,.jpg,.jpeg,.png,.txt,.csv';
export const MAX_LESSON_FILES = 10;

// Archivos de la clase. Se suben y se quitan al momento (no esperan a «Guardar»).
export const lessonFiles = (lesson) => {
    if (!lesson) return '<p class="adm-muted adm-small">Guarda la clase primero; después podrás adjuntarle archivos.</p>';
    const files = lesson.files ?? [];
    const full = files.length >= MAX_LESSON_FILES;
    return `<ul class="adm-files" id="lesson-files">${files.length ? files.map((file) => `<li data-file="${esc(file.id)}"><span class="adm-file-name">${esc(file.name)}</span><span class="adm-muted adm-small">${fileSize(file.size)}</span><button class="adm-btn ghost sm" type="button" data-unfile aria-label="Quitar «${esc(file.name)}»">Quitar</button></li>`).join('') : '<li class="adm-muted adm-small">Esta clase todavía no tiene archivos.</li>'}</ul>
    ${full ? `<p class="adm-muted adm-small">Llegaste al máximo de ${MAX_LESSON_FILES} archivos. Quita uno para subir otro.</p>` : `<label class="adm-btn ghost sm adm-file-pick">Adjuntar archivo<input type="file" class="sr-only" accept="${LESSON_FILE_ACCEPT}" data-file-upload aria-label="Adjuntar archivo a la clase"></label>`}
    <small class="adm-muted" id="lesson-files-status" role="status">PDF, Word, Excel, PowerPoint, OpenDocument, ZIP, imágenes JPG o PNG, TXT o CSV. Hasta 20 MB cada uno y ${MAX_LESSON_FILES} por clase. Solo los descarga quien puede ver la clase.</small>`;
};

export const lessonForm = (lesson, { canPrice = true } = {}) => `<form novalidate><h2>${lesson ? 'Editar clase' : 'Nueva clase'}</h2><div class="adm-form">
    ${field('title_es', 'Título (español)', lesson?.title_es, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
    ${field('title_en', 'Título (inglés)', lesson?.title_en, { wide: true, attrs: 'maxlength="160"' })}
    ${field('summary_es', 'Descripción (español)', lesson?.summary_es, { type: 'textarea', wide: true, attrs: 'maxlength="1000"', help: 'Se ve arriba de la pestaña «Descripción y guía» y en el temario.' })}
    ${field('summary_en', 'Descripción (inglés)', lesson?.summary_en, { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    ${field('guide_es', 'Guía para practicar (español)', lesson?.guide_es, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: 'Un paso por línea. Si la dejas vacía, el campus muestra los pasos de siempre (ver la clase, anotar ideas y aplicarlo).' })}
    ${field('guide_en', 'Guía para practicar (inglés)', lesson?.guide_en, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: 'Un paso por línea. Si la dejas vacía, se usa la guía en español.' })}
    <div class="wide"><span class="adm-label">Archivos de la clase</span>${lessonFiles(lesson)}</div>
    <div class="wide">${canPrice ? check('is_preview', 'Vista previa gratis (se ve sin comprar el curso)', lesson?.is_preview) : `<p class="adm-muted">Vista previa gratis: ${lesson?.is_preview ? 'sí' : 'no'}. ${onlyAdmin}</p>`}<small class="adm-muted">Sin marcar, la clase solo se ve después de comprar el curso (salvo «Clases de vista previa» en Ajustes).</small></div>
    </div>${formFoot(lesson ? 'Guardar' : 'Agregar clase')}</form>`;
