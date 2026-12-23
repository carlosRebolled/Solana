// Vistas de cursos y clases: lista, ficha del curso y formularios.
import { esc, money, badge, pill, day, duration, fileSize, plural, COURSE_STATUSES, courseState } from '../core/format.js';
import { launchText, saleOf, schoolToday } from '../../js/course-sale.js';
import { field, fieldGroup, select, check, formFoot, head, empty, noMatches, slugAttrs, rowMenu, factRow, sections } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl, moreFilters } from '../core/filters.js';
import { MISSING, coverCounts, needsTranslation, pendingDetail, pendingOf } from '../core/course-missing.js';
import { tr, inLang, lang, locale } from '../core/language.js';
import { thumbUrl } from '../../js/photos.js';
import { imagePicker } from './media.js';

// Precio como se ve en el sitio: Próximamente sin precio publicado; Early Bird, anticipado y regular.
function priceText(course) {
    const state = courseState(course);
    if (state === 'presale') return `<span class="nowrap">${money(course.early_price)}</span> <span class="adm-muted adm-small nowrap">→ ${money(course.price)}</span>`;
    if (state === 'coming_soon') return `<span class="adm-muted">${tr('Sin publicar', 'Not shown yet')}</span>`;
    if ((course.price ?? null) === null) return `<span class="adm-muted">${tr('Sin precio', 'No price')}</span>`;
    return course.price === 0 ? tr('Gratis', 'Free') : money(course.price);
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
    const date = launchText(course.launch_date, lang());
    if (isLate(course)) return tr(`La fecha estimada ya pasó. Actualízala. Era el ${date}.`, `The estimated date has passed. Update it. It was ${date}.`);
    if (state === 'presale') return tr(`Early Bird hasta el ${date}: ese día se abre el curso y al día siguiente vuelve el precio regular.`, `Early Bird until ${date}: the course opens that day, and the regular price returns the day after.`);
    if (course.status === 'coming_soon' && course.early_price !== null && course.early_price !== undefined) return tr(`Lanzado el ${date} (era Early Bird).`, `Launched on ${date} (it was Early Bird).`);
    if (state === 'coming_soon' && course.launch_date) return tr(`Fecha estimada: ${date}.`, `Estimated date: ${date}.`);
    return '';
}
const saleNoteHtml = (course) => `<span class="${isLate(course) ? 'adm-late' : 'adm-muted'} adm-small">${esc(saleNote(course))}</span>`;

// ---------- Lista ----------

export const COURSE_FILTERS = ['estado', 'escuela', 'nivel', 'falta', 'orden', 'q'];
// [valor que se guarda, texto]: el valor es siempre en español.
const LEVELS = [['Inicial', tr('Inicial', 'Beginner')], ['Intermedio', tr('Intermedio', 'Intermediate')], ['Avanzado', tr('Avanzado', 'Advanced')]];
const levelName = (key) => LEVELS.find(([value]) => value === key)?.[1] ?? key;
const ORDERS = [['', tr('Como en el catálogo', 'Catalog order')], ['nombre', tr('Nombre', 'Name')], ['estudiantes', tr('Más estudiantes', 'Most students')], ['recientes', tr('Cambiados hace poco', 'Recently changed')]];
const SORTS = {
    nombre: (a, b) => inLang(a).localeCompare(inLang(b), locale()),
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
    const school = (topic) => inLang(schools.find((item) => item.topic === topic)) || topic || '';
    const lacks = (course) => (course.missing.length
        ? `<div class="adm-lacks">${pendingDetail(course, covers, canPrice).map((item) => `<a href="#/cursos/${encodeURIComponent(course.id)}?seccion=${item.part}" title="${esc(item.text)}">${pill(MISSING[item.key], 'warn')}<span class="sr-only">: ${tr(`ir a «${esc(item.name)}» de ${esc(inLang(course))}`, `go to “${esc(item.name)}” in ${esc(inLang(course))}`)}</span></a>`).join('')}</div>`
        : `<span class="adm-muted adm-small">${course.status === 'archived' ? '—' : tr('Completo', 'Complete')}</span>`);
    const row = (course) => {
        const link = `#/cursos/${encodeURIComponent(course.id)}`;
        const title = esc(inLang(course));
        const where = [school(course.topic), levelName(course.level), course.wave && tr(`Ola ${course.wave}`, `Wave ${course.wave}`), course.id].filter(Boolean).join(' · ');
        const menu = `<a class="adm-btn ghost sm" href="${link}/estudiantes">${tr('Ver sus estudiantes', 'View the students')}</a>${canNotify && course.enrollment_count ? `<a class="adm-btn ghost sm" href="${noticeLink(course)}">${tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost sm" href="${siteLink(course)}" target="_blank" rel="noopener">${tr('Ver en el sitio', 'View on the site')}</a>` : ''}`;
        return `<tr data-course="${esc(course.id)}" data-search="${esc([course.title_es, course.title_en, course.id, where].join(' '))}"><td class="is-cover" data-label="${tr('Imagen', 'Image')}"><img src="${esc(thumbUrl(course.image))}" alt="" loading="lazy" width="56" height="38"></td>
            <td class="is-main" data-label="${tr('Curso', 'Course')}"><a href="${link}"><strong>${title}</strong></a>${where ? `<br><span class="adm-muted adm-small">${esc(where)}</span>` : ''}</td>
            <td class="is-state" data-label="${tr('Estado', 'Status')}">${badge(courseState(course))}${saleNote(course) ? `<br>${saleNoteHtml(course)}` : ''}</td><td class="num" data-label="${tr('Precio', 'Price')}">${priceText(course)}</td>
            <td class="num is-lessons" data-label="${tr('Clases', 'Lessons')}">${course.lesson_count}${course.lesson_count ? ` <span class="adm-muted adm-small">(${course.video_count} ${tr('con video', 'with video')})</span>` : ''}</td>
            <td data-label="${tr('Qué falta', 'What’s missing')}">${lacks(course)}</td>
            <td class="num" data-label="${tr('Estudiantes', 'Students')}">${course.enrollment_count ? `<a href="${link}/estudiantes" aria-label="${tr(`${plural(course.enrollment_count, 'estudiante', 'estudiantes')} de ${title}`, `${plural(course.enrollment_count, 'student', 'students')} in ${title}`)}">${course.enrollment_count}</a>` : '0'}</td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><a class="adm-btn ghost sm" href="${link}" aria-label="${tr(`Editar «${title}»`, `Edit “${title}”`)}">${tr('Editar', 'Edit')}</a>${rowMenu(`curso-${course.id}`, inLang(course), menu)}</div></td></tr>`;
    };
    const lackOptions = [['', tr('Todos', 'All')], ['algo', `${tr('Algo por completar', 'Something missing')} (${count({ falta: 'algo' })})`], ...Object.entries(MISSING).filter(([key]) => key !== 'precio' || canPrice).map(([key, text]) => [key, `${text} (${count({ falta: key })})`])];
    return `${head(tr('Cursos y clases', 'Courses and lessons'), canPrice ? tr('Crea cursos, sube sus videos, fija el precio y decide cuándo se publican.', 'Create courses, upload their videos, set the price and decide when to publish them.') : tr('Crea cursos, sube sus videos y decide cuándo se publican. El precio lo pone la administración.', 'Create courses, upload their videos and decide when to publish them. An administrator sets the price.'), `<button class="adm-btn" type="button" id="new-course">${tr('Nuevo curso', 'New course')}</button>`)}
        ${filterBar({ label: tr('Buscar curso', 'Search courses'), hint: tr('Nombre o identificador del curso', 'Course name or ID'), q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: [['', tr('Todos', 'All')], ...COURSE_STATUSES].map(([key, text]) => ({ href: listUrl('cursos', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${filterSelect('falta', tr('Qué falta', 'What’s missing'), lackOptions, filters.falta)}${filterSelect('orden', tr('Orden', 'Sort by'), ORDERS, filters.orden)}`,
        more: moreFilters(filters, ['escuela', 'nivel'], `${schools.length ? filterSelect('escuela', tr('Escuela', 'School'), [['', tr('Todas', 'All')], ...schools.map((item) => [item.topic, inLang(item)])], filters.escuela) : ''}${filterSelect('nivel', tr('Nivel', 'Level'), [['', tr('Todos', 'All')], ...LEVELS, ['ninguno', tr('Sin nivel', 'No level')]], filters.nivel)}`) })}
        ${filterSummary({ section: 'cursos', filters, total: list.length, one: tr('curso', 'course'), many: tr('cursos', 'courses'), live: true, labels: { falta: (value) => (value === 'algo' ? tr('Algo por completar', 'Something missing') : MISSING[value]), escuela: (value) => `${tr('Escuela', 'School')}: ${school(value)}`, nivel: (value) => (value === 'ninguno' ? tr('Sin nivel', 'No level') : tr(`Nivel ${value.toLowerCase()}`, `${levelName(value)} level`)) } })}
        <div class="adm-table-wrap"><table class="adm-table stack is-courses"><thead><tr><th><span class="sr-only">${tr('Imagen', 'Image')}</span></th><th>${tr('Curso', 'Course')}</th><th>${tr('Estado', 'Status')}</th><th class="num">${tr('Precio', 'Price')}</th><th class="num">${tr('Clases', 'Lessons')}</th><th>${tr('Qué falta', 'What’s missing')}</th><th class="num">${tr('Estudiantes', 'Students')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(8, '#/cursos') : empty(tr('Todavía no hay cursos. Usa «Nuevo curso» para crear el primero.', 'There are no courses yet. Use “New course” to create the first one.'), 8, { name: 'cursos' })}
        </tbody></table></div>`;
}

// Campos del curso, compartidos por «Nuevo curso» y la ficha.
// `canPrice`: solo el administrador cambia precios y clases gratis (el servidor lo vuelve a revisar).
const onlyAdmin = tr('Solo el administrador puede cambiarlo.', 'Only an administrator can change it.');
// Sin permiso de precios, un curso no puede pasar a Early Bird si todavía no tiene su precio anticipado.
const statusOptions = (course, canPrice) => COURSE_STATUSES.map(([key, text]) => (key === 'presale' && !canPrice && (course.early_price ?? null) === null ? [key, tr('Early Bird (falta el precio de la administración)', 'Early Bird (an administrator must set the price)'), true] : [key, text]));
const priceHelp = (value, canPrice, text) => (canPrice ? text : (value ?? null) === null ? tr('Sin precio todavía: lo pone la administración.', 'No price yet: an administrator sets it.') : onlyAdmin);
export const courseFields = (course, { schools, images, logos = [], canPrice = true }) => `${fieldGroup(tr('Textos', 'Texts'), `${field('title_en', tr('Título (inglés)', 'Title (English)'), course.title_en, { required: true, attrs: 'maxlength="160"' })}
    ${field('title_es', tr('Título (español)', 'Title (Spanish)'), course.title_es, { help: tr('Si lo dejas vacío, se usa el título en inglés.', 'If you leave it empty, the English title is used.'), attrs: 'maxlength="160"' })}
    ${field('description_en', tr('Descripción (inglés)', 'Description (English)'), course.description_en, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('description_es', tr('Descripción (español)', 'Description (Spanish)'), course.description_es, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('audience_en', tr('Para quién es (inglés)', 'Who it’s for (English)'), course.audience_en, { attrs: 'maxlength="400"' })}
    ${field('audience_es', tr('Para quién es (español)', 'Who it’s for (Spanish)'), course.audience_es, { attrs: 'maxlength="400"' })}`, 'textos', true)}
    ${fieldGroup(tr('Publicación y precio', 'Publishing and price'), `${select('status', tr('Estado', 'Status'), statusOptions(course, canPrice), course.status ? courseState(course) : 'draft', { help: tr('Próximamente: se muestra sin precio, con «Avísame». Early Bird: se vende a precio anticipado y se abre el día del lanzamiento. Disponible: se vende y se ven sus clases. Borrador y archivado: no se muestran.', 'Coming soon: shown without a price, with “Notify me”. Early Bird: sold at an early price, and it opens on the launch date. Available: on sale, with its lessons open. Draft and Archived: not shown.') })}
    ${field('price', tr('Precio regular (USD)', 'Regular price (USD)'), course.price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: priceHelp(course.price, canPrice, tr('Vacío = sin precio (no se vende). 0 = gratis. En Próximamente no se muestra.', 'Empty = no price (not for sale). 0 = free. It isn’t shown while the course is Coming soon.')) })}
    ${field('early_price', tr('Precio Early Bird (USD)', 'Early Bird price (USD)'), course.early_price ?? '', { type: 'number', attrs: `min="0" max="100000" step="0.01" inputmode="decimal"${canPrice ? '' : ' disabled'}`, help: priceHelp(course.early_price, canPrice, tr('Solo para Early Bird: menor que el regular. Vale hasta el día del lanzamiento, incluido.', 'Only for Early Bird: lower than the regular price. It is valid through the launch date.')) })}
    ${field('launch_date', tr('Fecha de lanzamiento', 'Launch date'), course.launch_date ?? '', { type: 'date', help: tr('Early Bird: obligatoria; ese día se abre el curso solo. Próximamente: fecha estimada (opcional). Disponible: no se usa.', 'Early Bird: required; the course opens on its own that day. Coming soon: estimated date (optional). Available: not used.') })}`, 'publicacion')}
    ${fieldGroup(tr('Portada y lugar en el catálogo', 'Cover and place in the catalog'), `${select('topic', tr('Escuela', 'School'), schools.map((school) => [school.topic, inLang(school)]), course.topic)}
    ${select('level', tr('Nivel', 'Level'), [['', tr('Sin nivel', 'No level')], ...LEVELS], course.level)}
    ${imagePicker('image', tr('Imagen de portada', 'Cover image'), images, course.image ?? 'forest', { wide: true, logos, large: true })}
    ${select('wave', tr('Ola de lanzamiento', 'Launch wave'), [['', tr('Ninguna', 'None')], ['A', tr('A · Lanzamiento prioritario', 'A · Priority launch')], ['B', tr('B · Segunda ola', 'B · Second wave')], ['C', tr('C · Expansión', 'C · Expansion')]], course.wave)}
    ${field('position', tr('Orden en el catálogo', 'Order in the catalog'), course.position ?? 0, { type: 'number', attrs: 'min="0" max="10000" step="1"', help: tr('Números menores aparecen primero.', 'Lower numbers appear first.') })}`, 'portada')}`;

export const newCourseForm = (options) => `<form novalidate><h2>${tr('Nuevo curso', 'New course')}</h2><div class="adm-form">
    ${field('id', tr('Identificador', 'ID'), '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: tr('Va en la dirección: /cursos/<identificador>. Solo minúsculas, números y guiones. No se puede cambiar después.', 'It’s part of the course’s web address. Lowercase letters, numbers and hyphens only. It can’t be changed later.') })}
    ${courseFields({}, options)}</div>${formFoot(tr('Crear curso', 'Create course'))}</form>`;

const arrow = (d) => `<svg class="adm-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const [UP, DOWN] = [arrow('m6 14 6-6 6 6'), arrow('m6 10 6 6 6-6')];
const untranslated = (lesson) => needsTranslation(lesson, 'summary');

// Una clase: su lugar a la izquierda, lo de todos los días a la vista y lo demás en el menú «⋯».
function lessonRow(course, lesson, index, total, done) {
    const title = esc(inLang(lesson));
    const video = lesson.video_key ? `${tr('Con video', 'With video')} · ${duration(lesson.duration_s)}` : MISSING.video;
    const facts = [lesson.video_key?.startsWith('static:') && tr('Video del sitio', 'Site video'), lesson.files?.length && plural(lesson.files.length, ...tr(['archivo', 'archivos'], ['file', 'files'])), lesson.is_preview && tr('Vista previa gratis', 'Free preview'), done === 1 ? tr('1 persona la completó', '1 person completed it') : tr(`${done} la completaron`, `${done} people completed it`)].filter(Boolean);
    const change = lesson.video_key ? tr('Cambiar video', 'Change video') : tr('Subir video', 'Upload video');
    return `<li class="adm-lesson" data-id="${esc(lesson.id)}">
    <span class="adm-lesson-move"><button class="adm-btn ghost sm" type="button" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="${tr(`Subir «${title}»`, `Move “${title}” up`)}">${UP}</button><span class="pos">${lesson.position}</span><button class="adm-btn ghost sm" type="button" data-move="1" ${index === total - 1 ? 'disabled' : ''} aria-label="${tr(`Bajar «${title}»`, `Move “${title}” down`)}">${DOWN}</button></span>
    <div><strong>${title}</strong><span class="adm-lesson-facts">${pill(video, lesson.video_key ? 'ok' : 'warn')}${untranslated(lesson) ? pill(MISSING.ingles, 'warn') : ''}<span class="adm-muted adm-small">${facts.join(' · ')}</span></span>
        <div class="adm-progress" role="progressbar" aria-label="${tr(`Subiendo el video de «${title}»`, `Uploading the video for “${title}”`)}" aria-valuemin="0" aria-valuemax="100" hidden><span></span></div></div>
    <div class="adm-actions">
        <button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr(`Editar «${title}»`, `Edit “${title}”`)}">${tr('Editar', 'Edit')}</button>
        <label class="adm-btn ghost sm">${change}<input type="file" class="sr-only" accept="video/mp4" data-upload aria-label="${tr(`${change} de «${title}»`, `${change} for “${title}”`)}"></label>
        ${rowMenu(`clase-${lesson.id}`, inLang(lesson), `${lesson.video_key ? `<a class="adm-btn ghost sm" href="${esc(lesson.video_url ?? `./media/${course.id}-${lesson.position}.mp4`)}" target="_blank" rel="noopener">${tr('Ver el video', 'View the video')}</a><button class="adm-btn ghost sm" type="button" data-unvideo>${tr('Quitar el video', 'Remove the video')}</button>` : ''}<button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar la clase', 'Delete the lesson')}</button>`)}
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
    const now = { ...course, lesson_count: lessons.length, video_count: withVideo, lessons_no_english: lessons.filter(untranslated).length };
    const lacks = pendingDetail(now, coverCounts([...courses.filter((item) => item.id !== course.id), now]), canPrice);
    // Un Early Bird se abre solo: avisa si llegaría el día del lanzamiento con clases sin video.
    const warning = courseState(course) === 'presale' && missing ? `<div class="adm-card" role="note"><h2>${tr('Antes del lanzamiento', 'Before the launch')}</h2><p>${esc(tr(`Este curso se abre solo el ${launchText(course.launch_date)}. Faltan videos en ${plural(missing, 'clase', 'clases')}.`, `This course opens on its own on ${launchText(course.launch_date, 'en')}. ${plural(missing, 'lesson has', 'lessons have')} no video yet.`))}</p></div>` : '';
    const lacking = lacks.length ? `<section class="adm-card" id="course-lacks"><h2>${tr('Qué le falta', 'What’s missing')}</h2><ul class="adm-list">${lacks.map((item) => `<li><span>${esc(item.text)}</span><a class="adm-btn ghost sm" href="${base}?seccion=${item.part}" data-goto="${item.part}">${tr(`Ir a «${esc(item.name)}»`, `Go to “${esc(item.name)}”`)}</a></li>`).join('')}</ul></section>` : '';
    const mark = (part) => (lacks.some((item) => item.part === part) ? `<span class="adm-index-warn"><span class="sr-only">, ${tr('falta algo', 'something is missing')}</span></span>` : '');
    const facts = [
        [tr('Precio', 'Price'), priceText(course)],
        [tr('Clases', 'Lessons'), `${lessons.length}<small>${lessons.length ? `${withVideo} ${tr('con video', 'with video')}${seconds ? ` · ${duration(seconds)} ${tr('en total', 'in total')}` : ''}` : tr('Agrega la primera', 'Add the first one')}</small>`],
        [tr('Estudiantes', 'Students'), `${enrollments}<small><a href="${base}/estudiantes">${enrollments ? tr('Ver quiénes son y su avance', 'See who they are and their progress') : tr('Ver la lista', 'View the list')}</a></small>`],
        [tr('Último cambio', 'Last change'), `${day(course.updated_at)}`]
    ];
    const content = `<section class="adm-card" id="course-data"><h2>${tr('Datos del curso', 'Course details')}</h2><form id="course-form" novalidate><div class="adm-form">${courseFields(course, options)}</div><div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Guardar cambios', 'Save changes')}</button></div></form></section>
        <section class="adm-card" id="course-lessons" data-part="clases"><div class="adm-head"><div><h2>${tr('Clases', 'Lessons')}</h2><p class="adm-muted adm-small">${tr('El video se entrega solo a quien compró el curso, salvo las clases de vista previa. Formato MP4 (H.264), hasta 5 GB.', 'Only people who bought the course can watch the videos, except for preview lessons. MP4 format (H.264), up to 5 GB.')}</p></div><button class="adm-btn" type="button" id="add-lesson">${tr('Agregar clase', 'Add lesson')}</button></div>
            <ol class="adm-lessons" id="lesson-list">${lessons.length ? lessons.map((lesson, index) => lessonRow(course, lesson, index, lessons.length, done[lesson.position] ?? 0)).join('') : `<li class="adm-empty">${tr('Este curso todavía no tiene clases.', 'This course has no lessons yet.')}</li>`}</ol></section>`;
    return `${head(inLang(course), `${badge(courseState(course))}${saleNote(course) ? ` ${saleNoteHtml(course)}` : ''}`,
        `${canNotify && enrollments ? `<a class="adm-btn ghost" href="${noticeLink(course)}">${tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost" href="${siteLink(course)}" target="_blank" rel="noopener">${tr('Ver en el sitio', 'View on the site')} ↗</a>` : ''}<button class="adm-btn danger" type="button" id="delete-course">${tr('Borrar', 'Delete')}</button>`,
        `<a href="${esc(back)}">← ${tr('Cursos', 'Courses')}</a>`)}<div id="course-facts">${factRow(facts)}</div><div id="course-note">${warning}${lacking}</div>
        ${sections(tr('Partes del curso', 'Course sections'), base, [['textos', tr('Textos', 'Texts'), mark('textos')], ['publicacion', tr('Publicación y precio', 'Publishing and price'), mark('publicacion')], ['portada', tr('Portada y catálogo', 'Cover and catalog'), mark('portada')], ['clases', tr('Clases', 'Lessons'), `<span class="adm-count-soft">${lessons.length}</span>${mark('clases')}`]], content)}`;
}

// Tipos de archivo que acepta el servidor (server/src/requests/uploads.js → LESSON_FILE_TYPES).
export const LESSON_FILE_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.zip,.jpg,.jpeg,.png,.txt,.csv';
export const MAX_LESSON_FILES = 10;

// Archivos de la clase. Se suben y se quitan al momento (no esperan a «Guardar»).
export const lessonFiles = (lesson) => {
    if (!lesson) return `<p class="adm-muted adm-small">${tr('Guarda la clase primero; después podrás adjuntarle archivos.', 'Save the lesson first; then you can attach files to it.')}</p>`;
    const files = lesson.files ?? [];
    const full = files.length >= MAX_LESSON_FILES;
    return `<ul class="adm-files" id="lesson-files">${files.length ? files.map((file) => `<li data-file="${esc(file.id)}"><span class="adm-file-name">${esc(file.name)}</span><span class="adm-muted adm-small">${fileSize(file.size)}</span><button class="adm-btn ghost sm" type="button" data-unfile aria-label="${tr(`Quitar «${esc(file.name)}»`, `Remove “${esc(file.name)}”`)}">${tr('Quitar', 'Remove')}</button></li>`).join('') : `<li class="adm-muted adm-small">${tr('Esta clase todavía no tiene archivos.', 'This lesson has no files yet.')}</li>`}</ul>
    ${full ? `<p class="adm-muted adm-small">${tr(`Llegaste al máximo de ${MAX_LESSON_FILES} archivos. Quita uno para subir otro.`, `You’ve reached the limit of ${MAX_LESSON_FILES} files. Remove one to upload another.`)}</p>` : `<label class="adm-btn ghost sm adm-file-pick">${tr('Adjuntar archivo', 'Attach file')}<input type="file" class="sr-only" accept="${LESSON_FILE_ACCEPT}" data-file-upload aria-label="${tr('Adjuntar archivo a la clase', 'Attach file to the lesson')}"></label>`}
    <small class="adm-muted" id="lesson-files-status" role="status">${tr(`PDF, Word, Excel, PowerPoint, OpenDocument, ZIP, imágenes JPG o PNG, TXT o CSV. Hasta 20 MB cada uno y ${MAX_LESSON_FILES} por clase. Solo los descarga quien puede ver la clase.`, `PDF, Word, Excel, PowerPoint, OpenDocument, ZIP, JPG or PNG images, TXT or CSV. Up to 20 MB each and ${MAX_LESSON_FILES} per lesson. Only people who can watch the lesson can download them.`)}</small>`;
};

export const lessonForm = (lesson, { canPrice = true } = {}) => `<form novalidate><h2>${lesson ? tr('Editar clase', 'Edit lesson') : tr('Nueva clase', 'New lesson')}</h2><div class="adm-form">
    ${field('title_en', tr('Título (inglés)', 'Title (English)'), lesson?.title_en, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
    ${field('title_es', tr('Título (español)', 'Title (Spanish)'), lesson?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Si lo dejas vacío, se usa el título en inglés.', 'If you leave it empty, the English title is used.') })}
    ${field('summary_en', tr('Descripción (inglés)', 'Description (English)'), lesson?.summary_en, { type: 'textarea', wide: true, attrs: 'maxlength="1000"', help: tr('Se ve arriba de la pestaña «Descripción y guía» y en el temario.', 'It appears at the top of the “Description and guide” tab and in the syllabus.') })}
    ${field('summary_es', tr('Descripción (español)', 'Description (Spanish)'), lesson?.summary_es, { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    ${field('guide_en', tr('Guía para practicar (inglés)', 'Practice guide (English)'), lesson?.guide_en, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: tr('Un paso por línea. Si la dejas vacía, el campus muestra los pasos de siempre (ver la clase, anotar ideas y aplicarlo).', 'One step per line. If you leave it empty, the campus shows the usual steps (watch the lesson, write down ideas and apply them).') })}
    ${field('guide_es', tr('Guía para practicar (español)', 'Practice guide (Spanish)'), lesson?.guide_es, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: tr('Un paso por línea. Si la dejas vacía, se usa la guía en inglés.', 'One step per line. If you leave it empty, the English guide is used.') })}
    <div class="wide"><span class="adm-label">${tr('Archivos de la clase', 'Lesson files')}</span>${lessonFiles(lesson)}</div>
    <div class="wide">${canPrice ? check('is_preview', tr('Vista previa gratis (se ve sin comprar el curso)', 'Free preview (people can watch it without buying the course)'), lesson?.is_preview) : `<p class="adm-muted">${tr('Vista previa gratis', 'Free preview')}: ${lesson?.is_preview ? tr('sí', 'yes') : 'no'}. ${onlyAdmin}</p>`}<small class="adm-muted">${tr('Sin marcar, la clase solo se ve después de comprar el curso (salvo «Clases de vista previa» en Ajustes).', 'If it isn’t checked, people can only watch the lesson after buying the course (except for the “Preview lessons” in Settings).')}</small></div>
    </div>${formFoot(lesson ? tr('Guardar', 'Save') : tr('Agregar clase', 'Add lesson'))}</form>`;
