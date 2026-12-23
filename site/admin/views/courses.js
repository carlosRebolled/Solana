// Vistas de cursos y clases: lista, ficha del curso y formularios.
import { esc, money, badge, pill, day, duration, fileSize, plural, COURSE_STATUSES, courseState } from '../core/format.js';
import { launchText, saleOf, schoolToday } from '../../js/course-sale.js';
import { field, fieldGroup, select, check, formFoot, head, empty, noMatches, slugAttrs, rowMenu, factRow, sections } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl, moreFilters } from '../core/filters.js';
import { MISSING, coverCounts, pendingDetail, pendingOf } from '../core/course-missing.js';
import { thumbUrl } from '../../js/photos.js';
import { imagePicker } from './media.js';

// Precio como se ve en el sitio: Próximamente sin precio publicado; Early Bird, anticipado y regular.
function priceText(course) {
    const state = courseState(course);
    if (state === 'presale') return `<span class="nowrap">${money(course.early_price)}</span> <span class="adm-muted adm-small nowrap">→ ${money(course.price)}</span>`;
    if (state === 'coming_soon') return `<span class="adm-muted">Sin publicar</span>`;
    if ((course.price ?? null) === null) return '<span class="adm-muted">Sin precio</span>';
    return course.price === 0 ? 'Gratis' : money(course.price);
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

// ---------- Lista ----------

export const COURSE_FILTERS = ['estado', 'escuela', 'nivel', 'falta', 'orden', 'q'];
const LEVELS = ['Inicial', 'Intermedio', 'Avanzado'];
const ORDERS = [['', 'Como en el catálogo'], ['nombre', 'Nombre'], ['estudiantes', 'Más estudiantes'], ['recientes', 'Cambiados hace poco']];
const SORTS = {
    nombre: (a, b) => a.title_es.localeCompare(b.title_es, 'es'),
    estudiantes: (a, b) => b.enrollment_count - a.enrollment_count,
    recientes: (a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? ''))
};
// Los que cumplen los filtros (menos el texto, que filtra las filas al escribir). Cada curso ya trae `missing`.
const coursesShown = (courses, { estado = '', escuela = '', nivel = '', falta = '' }) => courses.filter((course) => (!estado || courseState(course) === estado) && (!escuela || course.topic === escuela)
    && (!nivel || (nivel === 'ninguno' ? !course.level : course.level === nivel)) && (!falta || (falta === 'algo' ? course.missing.length : course.missing.includes(falta))));

const siteLink = (course) => ((course.status === 'published' || course.status === 'coming_soon') && course.on_site !== false ? `./curso.html?curso=${esc(course.id)}` : '');
const noticeLink = (course) => `#/notificaciones?nuevo=1&curso=${encodeURIComponent(course.id)}`;

// `canPrice`: puede poner precios. `canNotify`: puede enviar notificaciones.
export function coursesPage({ courses, schools = [], filters: given = {}, canPrice = true, canNotify = false }) {
    const covers = coverCounts(courses);
    const all = courses.map((course) => ({ ...course, missing: pendingOf(course, covers, canPrice) }));
    const filters = { ...Object.fromEntries(COURSE_FILTERS.map((name) => [name, ''])), ...given };
    if (filters.falta !== 'algo' && !(filters.falta in MISSING)) filters.falta = '';
    const list = coursesShown(all, filters);
    if (SORTS[filters.orden]) list.sort(SORTS[filters.orden]);
    // Cada cuenta va con los demás filtros puestos: al tocar la ficha se ven justo esos cursos.
    const count = (change) => coursesShown(all, { ...filters, ...change }).length;
    const school = (topic) => schools.find((item) => item.topic === topic)?.title_es ?? topic ?? '';
    const lacks = (course) => (course.missing.length
        ? `<div class="adm-lacks">${pendingDetail(course, covers, canPrice).map((item) => `<a href="#/cursos/${encodeURIComponent(course.id)}?seccion=${item.part}" title="${esc(item.text)}">${pill(MISSING[item.key], 'warn')}<span class="sr-only">: ir a «${esc(item.name)}» de ${esc(course.title_es)}</span></a>`).join('')}</div>`
        : `<span class="adm-muted adm-small">${course.status === 'archived' ? '—' : 'Completo'}</span>`);
    const row = (course) => {
        const link = `#/cursos/${encodeURIComponent(course.id)}`;
        const where = [school(course.topic), course.level, course.wave && `Ola ${course.wave}`, course.id].filter(Boolean).join(' · ');
        const menu = `<a class="adm-btn ghost sm" href="${link}/estudiantes">Ver sus estudiantes</a>${canNotify && course.enrollment_count ? `<a class="adm-btn ghost sm" href="${noticeLink(course)}">Avisar a sus estudiantes</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost sm" href="${siteLink(course)}" target="_blank" rel="noopener">Ver en el sitio</a>` : ''}`;
        return `<tr data-course="${esc(course.id)}" data-search="${esc([course.title_es, course.title_en, course.id, where].join(' '))}"><td class="is-cover" data-label="Imagen"><img src="${esc(thumbUrl(course.image))}" alt="" loading="lazy" width="56" height="38"></td>
            <td class="is-main" data-label="Curso"><a href="${link}"><strong>${esc(course.title_es)}</strong></a>${where ? `<br><span class="adm-muted adm-small">${esc(where)}</span>` : ''}</td>
            <td class="is-state" data-label="Estado">${badge(courseState(course))}${saleNote(course) ? `<br>${saleNoteHtml(course)}` : ''}</td><td class="num" data-label="Precio">${priceText(course)}</td>
            <td class="num" data-label="Clases">${course.lesson_count}${course.lesson_count ? ` <span class="adm-muted adm-small">(${course.video_count} con video)</span>` : ''}</td>
            <td data-label="Qué falta">${lacks(course)}</td>
            <td class="num" data-label="Estudiantes">${course.enrollment_count ? `<a href="${link}/estudiantes" aria-label="${plural(course.enrollment_count, 'estudiante', 'estudiantes')} de ${esc(course.title_es)}">${course.enrollment_count}</a>` : '0'}</td>
            <td class="is-actions" data-label="Acciones"><div class="adm-actions"><a class="adm-btn ghost sm" href="${link}" aria-label="Editar «${esc(course.title_es)}»">Editar</a>${rowMenu(`curso-${course.id}`, course.title_es, menu)}</div></td></tr>`;
    };
    const lackOptions = [['', 'Todos'], ['algo', `Algo por completar (${count({ falta: 'algo' })})`], ...Object.entries(MISSING).filter(([key]) => key !== 'precio' || canPrice).map(([key, text]) => [key, `${text} (${count({ falta: key })})`])];
    return `${head('Cursos y clases', canPrice ? 'Crea cursos, sube sus videos, fija el precio y decide cuándo se publican.' : 'Crea cursos, sube sus videos y decide cuándo se publican. El precio lo pone la administración.', '<button class="adm-btn" type="button" id="new-course">Nuevo curso</button>')}
        ${filterBar({ label: 'Buscar curso', hint: 'Nombre o identificador del curso', q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: [['', 'Todos'], ...COURSE_STATUSES].map(([key, text]) => ({ href: listUrl('cursos', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${filterSelect('falta', 'Qué falta', lackOptions, filters.falta)}${filterSelect('orden', 'Orden', ORDERS, filters.orden)}`,
        more: moreFilters(filters, ['escuela', 'nivel'], `${schools.length ? filterSelect('escuela', 'Escuela', [['', 'Todas'], ...schools.map((item) => [item.topic, item.title_es])], filters.escuela) : ''}${filterSelect('nivel', 'Nivel', [['', 'Todos'], ...LEVELS.map((level) => [level, level]), ['ninguno', 'Sin nivel']], filters.nivel)}`) })}
        ${filterSummary({ section: 'cursos', filters, total: list.length, one: 'curso', many: 'cursos', live: true, labels: { falta: (value) => (value === 'algo' ? 'Algo por completar' : MISSING[value]), escuela: (value) => `Escuela: ${school(value)}`, nivel: (value) => (value === 'ninguno' ? 'Sin nivel' : `Nivel ${value.toLowerCase()}`) } })}
        <div class="adm-table-wrap"><table class="adm-table stack is-courses"><thead><tr><th><span class="sr-only">Imagen</span></th><th>Curso</th><th>Estado</th><th class="num">Precio</th><th class="num">Clases</th><th>Qué falta</th><th class="num">Estudiantes</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(8, '#/cursos') : empty('Todavía no hay cursos. Usa «Nuevo curso» para crear el primero.', 8, { name: 'cursos' })}
        </tbody></table></div>`;
}

// Campos del curso, compartidos por «Nuevo curso» y la ficha.
// `canPrice`: solo el administrador cambia precios y clases gratis (el servidor lo vuelve a revisar).
const onlyAdmin = 'Solo el administrador puede cambiarlo.';
// Sin permiso de precios, un curso no puede pasar a Early Bird si todavía no tiene su precio anticipado.
const statusOptions = (course, canPrice) => COURSE_STATUSES.map(([key, text]) => (key === 'presale' && !canPrice && (course.early_price ?? null) === null ? [key, 'Early Bird (falta el precio de la administración)', true] : [key, text]));
const priceHelp = (value, canPrice, text) => (canPrice ? text : (value ?? null) === null ? 'Sin precio todavía: lo pone la administración.' : onlyAdmin);
export const courseFields = (course, { schools, images, logos = [], canPrice = true }) => `${fieldGroup('Textos', `${field('title_es', 'Título (español)', course.title_es, { required: true, attrs: 'maxlength="160"' })}
    ${field('title_en', 'Título (inglés)', course.title_en, { help: 'Si lo dejas vacío se usa el título en español.', attrs: 'maxlength="160"' })}
    ${field('description_es', 'Descripción (español)', course.description_es, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('description_en', 'Descripción (inglés)', course.description_en, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('audience_es', 'Para quién es (español)', course.audience_es, { attrs: 'maxlength="400"' })}
    ${field('audience_en', 'Para quién es (inglés)', course.audience_en, { attrs: 'maxlength="400"' })}`, 'textos', true)}
    ${fieldGroup('Publicación y precio', `${select('status', 'Estado', statusOptions(course, canPrice), course.status ? courseState(course) : 'draft', { help: 'Próximamente: se muestra sin precio, con «Avísame». Early Bird: se vende a precio anticipado y se abre el día del lanzamiento. Disponible: se vende y se ven sus clases. Borrador y archivado: no se muestran.' })}
    ${field('price', 'Precio regular (USD)', course.price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: priceHelp(course.price, canPrice, 'Vacío = sin precio (no se vende). 0 = gratis. En Próximamente no se muestra.') })}
    ${field('early_price', 'Precio Early Bird (USD)', course.early_price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: priceHelp(course.early_price, canPrice, 'Solo para Early Bird: menor que el regular. Vale hasta el día del lanzamiento, incluido.') })}
    ${field('launch_date', 'Fecha de lanzamiento', course.launch_date ?? '', { type: 'date', help: 'Early Bird: obligatoria; ese día se abre el curso solo. Próximamente: fecha estimada (opcional). Disponible: no se usa.' })}`, 'publicacion')}
    ${fieldGroup('Portada y lugar en el catálogo', `${select('topic', 'Escuela', schools.map((school) => [school.topic, school.title_es]), course.topic)}
    ${select('level', 'Nivel', [['', 'Sin nivel'], ['Inicial', 'Inicial'], ['Intermedio', 'Intermedio'], ['Avanzado', 'Avanzado']], course.level)}
    ${imagePicker('image', 'Imagen de portada', images, course.image ?? 'forest', { wide: true, logos, large: true })}
    ${select('wave', 'Ola de lanzamiento', [['', 'Ninguna'], ['A', 'A · Lanzamiento prioritario'], ['B', 'B · Segunda ola'], ['C', 'C · Expansión']], course.wave)}
    ${field('position', 'Orden en el catálogo', course.position ?? 0, { type: 'number', attrs: 'min="0" max="10000" step="1"', help: 'Números menores aparecen primero.' })}`, 'portada')}`;

export const newCourseForm = (options) => `<form novalidate><h2>Nuevo curso</h2><div class="adm-form">
    ${field('id', 'Identificador', '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: 'Va en la dirección: /cursos/<identificador>. Solo minúsculas, números y guiones. No se puede cambiar después.' })}
    ${courseFields({}, options)}</div>${formFoot('Crear curso')}</form>`;

const arrow = (d) => `<svg class="adm-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const [UP, DOWN] = [arrow('m6 14 6-6 6 6'), arrow('m6 10 6 6 6-6')];
const noEnglish = (lesson) => lesson.title_en === lesson.title_es || Boolean(lesson.summary_es && !lesson.summary_en);

// Una clase: su lugar a la izquierda, lo de todos los días a la vista y lo demás en el menú «⋯».
function lessonRow(course, lesson, index, total, done) {
    const title = esc(lesson.title_es);
    const video = lesson.video_key ? `Con video · ${duration(lesson.duration_s)}` : 'Falta video';
    const facts = [lesson.video_key?.startsWith('static:') && 'Video del sitio', lesson.files?.length && plural(lesson.files.length, 'archivo', 'archivos'), lesson.is_preview && 'Vista previa gratis', done === 1 ? '1 persona la completó' : `${done} la completaron`].filter(Boolean);
    const change = lesson.video_key ? 'Cambiar video' : 'Subir video';
    return `<li class="adm-lesson" data-id="${esc(lesson.id)}">
    <span class="adm-lesson-move"><button class="adm-btn ghost sm" type="button" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="Subir «${title}»">${UP}</button><span class="pos">${lesson.position}</span><button class="adm-btn ghost sm" type="button" data-move="1" ${index === total - 1 ? 'disabled' : ''} aria-label="Bajar «${title}»">${DOWN}</button></span>
    <div><strong>${title}</strong><span class="adm-lesson-facts">${pill(video, lesson.video_key ? 'ok' : 'warn')}${noEnglish(lesson) ? pill('Revisar inglés', 'warn') : ''}<span class="adm-muted adm-small">${facts.join(' · ')}</span></span>
        <div class="adm-progress" role="progressbar" aria-label="Subiendo el video de «${title}»" aria-valuemin="0" aria-valuemax="100" hidden><span></span></div></div>
    <div class="adm-actions">
        <button class="adm-btn ghost sm" type="button" data-edit aria-label="Editar «${title}»">Editar</button>
        <label class="adm-btn ghost sm">${change}<input type="file" class="sr-only" accept="video/mp4" data-upload aria-label="${change} de «${title}»"></label>
        ${rowMenu(`clase-${lesson.id}`, lesson.title_es, `${lesson.video_key ? `<a class="adm-btn ghost sm" href="${esc(lesson.video_url ?? `./media/${course.id}-${lesson.position}.mp4`)}" target="_blank" rel="noopener">Ver el video</a><button class="adm-btn ghost sm" type="button" data-unvideo>Quitar el video</button>` : ''}<button class="adm-btn danger sm" type="button" data-delete>Borrar la clase</button>`)}
    </div></li>`;
}

// ---------- Ficha ----------

// La ficha se vuelve a dibujar por partes (ver controllers/courses.js): cada una se busca con su selector.
export const COURSE_PARTS = ['.adm-head', '#course-facts', '#course-note', '.adm-index', '#course-data', '#course-lessons'];

// `options`: escuelas, imágenes y permisos; `courses`: todos, para saber si otro usa la misma portada; `back`: la lista como se dejó.
export function coursePage({ course, lessons, enrollments, completions }, options) {
    const { canPrice = true, canNotify = false, courses = [], back = '#/cursos' } = options;
    const done = Object.fromEntries(completions.map((row) => [row.position, row.total]));
    const base = `#/cursos/${encodeURIComponent(course.id)}`;
    const withVideo = lessons.filter((lesson) => lesson.video_key).length;
    const missing = lessons.length - withVideo;
    const seconds = lessons.reduce((total, lesson) => total + (lesson.duration_s ?? 0), 0);
    const now = { ...course, lesson_count: lessons.length, video_count: withVideo, lessons_no_english: lessons.filter(noEnglish).length };
    const lacks = pendingDetail(now, coverCounts([...courses.filter((item) => item.id !== course.id), now]), canPrice);
    // Un Early Bird se abre solo: avisa si llegaría el día del lanzamiento con clases sin video.
    const warning = courseState(course) === 'presale' && missing ? `<div class="adm-card" role="note"><h2>Antes del lanzamiento</h2><p>Este curso se abre solo el ${esc(launchText(course.launch_date))}. Faltan videos en ${plural(missing, 'clase', 'clases')}.</p></div>` : '';
    const lacking = lacks.length ? `<section class="adm-card" id="course-lacks"><h2>Qué le falta</h2><ul class="adm-list">${lacks.map((item) => `<li><span>${esc(item.text)}</span><a class="adm-btn ghost sm" href="${base}?seccion=${item.part}" data-goto="${item.part}">Ir a «${esc(item.name)}»</a></li>`).join('')}</ul></section>` : '';
    const mark = (part) => (lacks.some((item) => item.part === part) ? '<span class="adm-index-warn"><span class="sr-only">, falta algo</span></span>' : '');
    const facts = [
        ['Precio', priceText(course)],
        ['Clases', `${lessons.length}<small>${lessons.length ? `${withVideo} con video${seconds ? ` · ${duration(seconds)} en total` : ''}` : 'Agrega la primera'}</small>`],
        ['Estudiantes', `${enrollments}<small><a href="${base}/estudiantes">${enrollments ? 'Ver quiénes son y su avance' : 'Ver la lista'}</a></small>`],
        ['Último cambio', `${day(course.updated_at)}`]
    ];
    const content = `<section class="adm-card" id="course-data"><h2>Datos del curso</h2><form id="course-form" novalidate><div class="adm-form">${courseFields(course, options)}</div><div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">Guardar cambios</button></div></form></section>
        <section class="adm-card" id="course-lessons" data-part="clases"><div class="adm-head"><div><h2>Clases</h2><p class="adm-muted adm-small">El video se entrega solo a quien compró el curso, salvo las clases de vista previa. Formato MP4 (H.264), hasta 5 GB.</p></div><button class="adm-btn" type="button" id="add-lesson">Agregar clase</button></div>
            <ol class="adm-lessons" id="lesson-list">${lessons.length ? lessons.map((lesson, index) => lessonRow(course, lesson, index, lessons.length, done[lesson.position] ?? 0)).join('') : '<li class="adm-empty">Este curso todavía no tiene clases.</li>'}</ol></section>`;
    return `${head(course.title_es, `${badge(courseState(course))}${saleNote(course) ? ` ${saleNoteHtml(course)}` : ''}`,
        `${canNotify && enrollments ? `<a class="adm-btn ghost" href="${noticeLink(course)}">Avisar a sus estudiantes</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost" href="${siteLink(course)}" target="_blank" rel="noopener">Ver en el sitio ↗</a>` : ''}<button class="adm-btn danger" type="button" id="delete-course">Borrar</button>`,
        `<a href="${esc(back)}">← Cursos</a>`)}<div id="course-facts">${factRow(facts)}</div><div id="course-note">${warning}${lacking}</div>
        ${sections('Partes del curso', base, [['textos', 'Textos', mark('textos')], ['publicacion', 'Publicación y precio', mark('publicacion')], ['portada', 'Portada y catálogo', mark('portada')], ['clases', 'Clases', `<span class="adm-count-soft">${lessons.length}</span>${mark('clases')}`]], content)}`;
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
