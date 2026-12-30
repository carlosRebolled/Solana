// Vistas de cursos y clases: lista, ficha del curso y formularios.
import { adminValue } from '../../js/addresses.js';
import { esc, money, badge, pill, day, duration, fileSize, plural, COURSE_STATUSES, courseState } from '../core/format.js';
import { launchText, saleOf, schoolToday } from '../../js/course-sale.js';
import { addressField, field, fieldGroup, select, check, formFoot, head, empty, noMatches, rowMenu, factRow, sections } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl, moreFilters } from '../core/filters.js';
import { MISSING, coverCounts, needsTranslation, pendingDetail, pendingOf } from '../core/course-missing.js';
import { tr, inLang, lang, locale } from '../core/language.js';
import { icon } from '../core/icons.js';
import { courseReach } from '../core/course-reach.js';
import { thumbUrl } from '../../js/photos.js';
import { courseTabs } from './surveys.js';
import { cardValues, catalogPreview, courseTrail, qualityCard } from './course-aids.js';
import { imagePicker } from './media.js';
import { courseWorkBlock } from './coursework.js';
import { CAPTION_LANGUAGES, languageName, learningBlocks } from './learning.js';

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

// Un curso que todavía no está en el sitio: su página como quedaría, solo para el equipo.
const previewLink = (course, size = '') => `<a class="adm-btn ghost ${size}" href="./course.html?course=${esc(course.id)}&amp;preview=1" target="_blank" rel="noopener" data-preview="${esc(course.id)}">${tr('Vista previa', 'Preview')}${size ? '' : ' ↗'}</a>`;
const siteLink = (course) => ((course.status === 'published' || course.status === 'coming_soon') && course.on_site !== false ? `./course.html?course=${esc(course.id)}` : '');
const noticeLink = (course) => `#/notifications?new=1&course=${encodeURIComponent(course.id)}`;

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
        ? `<div class="adm-lacks">${pendingDetail(course, covers, canPrice).map((item) => `<a href="#/courses/${encodeURIComponent(course.id)}?section=${adminValue('seccion', item.part)}" title="${esc(item.text)}">${pill(MISSING[item.key], 'warn')}<span class="sr-only">: ${tr(`ir a «${esc(item.name)}» de ${esc(inLang(course))}`, `go to “${esc(item.name)}” in ${esc(inLang(course))}`)}</span></a>`).join('')}</div>`
        : `<span class="adm-muted adm-small">${course.status === 'archived' ? '—' : tr('Completo', 'Complete')}</span>`);
    const row = (course) => {
        const link = `#/courses/${encodeURIComponent(course.id)}`;
        const title = esc(inLang(course));
        const where = [school(course.topic), levelName(course.level), course.wave && tr(`Ola ${course.wave}`, `Wave ${course.wave}`), course.id].filter(Boolean).join(' · ');
        const menu = `<a class="adm-btn ghost sm" href="${link}/estudiantes">${tr('Ver sus estudiantes', 'View the students')}</a>${canNotify && course.enrollment_count ? `<a class="adm-btn ghost sm" href="${noticeLink(course)}">${tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost sm" href="${siteLink(course)}" target="_blank" rel="noopener">${tr('Ver en el sitio', 'View on the site')}</a>` : previewLink(course, 'sm')}<button class="adm-btn ghost sm" type="button" data-duplicate>${tr('Duplicar', 'Duplicate')}</button>`;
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
        ${courseTabs('')}
        ${filterBar({ label: tr('Buscar curso', 'Search courses'), hint: tr('Nombre o identificador del curso', 'Course name or ID'), q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: [['', tr('Todos', 'All')], ...COURSE_STATUSES].map(([key, text]) => ({ href: listUrl('cursos', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${filterSelect('falta', tr('Qué falta', 'What’s missing'), lackOptions, filters.falta)}${filterSelect('orden', tr('Orden', 'Sort by'), ORDERS, filters.orden)}`,
        more: moreFilters(filters, ['escuela', 'nivel'], `${schools.length ? filterSelect('escuela', tr('Escuela', 'School'), [['', tr('Todas', 'All')], ...schools.map((item) => [item.topic, inLang(item)])], filters.escuela) : ''}${filterSelect('nivel', tr('Nivel', 'Level'), [['', tr('Todos', 'All')], ...LEVELS, ['ninguno', tr('Sin nivel', 'No level')]], filters.nivel)}`) })}
        ${filterSummary({ section: 'cursos', filters, total: list.length, one: tr('curso', 'course'), many: tr('cursos', 'courses'), live: true, labels: { falta: (value) => (value === 'algo' ? tr('Algo por completar', 'Something missing') : MISSING[value]), escuela: (value) => `${tr('Escuela', 'School')}: ${school(value)}`, nivel: (value) => (value === 'ninguno' ? tr('Sin nivel', 'No level') : tr(`Nivel ${value.toLowerCase()}`, `${levelName(value)} level`)) } })}
        <div class="adm-table-wrap"><table class="adm-table stack is-courses"><thead><tr><th><span class="sr-only">${tr('Imagen', 'Image')}</span></th><th>${tr('Curso', 'Course')}</th><th>${tr('Estado', 'Status')}</th><th class="num">${tr('Precio', 'Price')}</th><th class="num">${tr('Clases', 'Lessons')}</th><th>${tr('Qué falta', 'What’s missing')}</th><th class="num">${tr('Estudiantes', 'Students')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(8, '#/courses') : empty(tr('Todavía no hay cursos. Usa «Nuevo curso» para crear el primero.', 'There are no courses yet. Use “New course” to create the first one.'), 8, { name: 'cursos' })}
        </tbody></table></div>`;
}

// Campos del curso, compartidos por «Nuevo curso» y la ficha.
// `canPrice`: solo el administrador cambia precios y clases gratis (el servidor lo vuelve a revisar).
const onlyAdmin = tr('Solo el administrador puede cambiarlo.', 'Only an administrator can change it.');
// Sin permiso de precios, un curso no puede pasar a Early Bird si todavía no tiene su precio anticipado.
const statusOptions = (course, canPrice) => COURSE_STATUSES.map(([key, text]) => (key === 'presale' && !canPrice && (course.early_price ?? null) === null ? [key, tr('Early Bird (falta el precio de la administración)', 'Early Bird (an administrator must set the price)'), true] : [key, text]));
// Un precio. A quien no puede cambiarlo se le muestra como dato, sin campo.
const priceField = (name, label, value, canPrice, help) => (canPrice ? field(name, label, value ?? '', { type: 'number', attrs: 'min="0" max="100000" step="0.01" inputmode="decimal"', help })
    : `<div class="adm-field adm-datum" data-datum="${name}"><span>${esc(label)}</span><strong>${(value ?? null) === null ? tr('Sin precio', 'No price') : value === 0 ? tr('Gratis', 'Free') : money(value)}</strong><small>${(value ?? null) === null ? tr('Lo pone la administración.', 'An administrator sets it.') : onlyAdmin}</small></div>`);
// Foto elegida al dibujar: después la sigue la lista de fotos (controllers/courses.js).
const photoOf = (image, images, logos) => { const found = [...images, ...logos].find((item) => (item.name ?? item) === image); return found?.src ?? thumbUrl(image); };
export const courseFields = (course, { schools, images, logos = [], canPrice = true, lessons = 0 }) => `${fieldGroup(tr('Textos', 'Texts'), `${field('title_en', tr('Título (inglés)', 'Title (English)'), course.title_en, { required: true, attrs: `maxlength="160"${course.id ? '' : ' autofocus'}` })}
    ${field('title_es', tr('Título (español)', 'Title (Spanish)'), course.title_es, { help: tr('Si lo dejas vacío, se usa el título en inglés.', 'If you leave it empty, the English title is used.'), attrs: 'maxlength="160"' })}
    ${field('description_en', tr('Descripción (inglés)', 'Description (English)'), course.description_en, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('description_es', tr('Descripción (español)', 'Description (Spanish)'), course.description_es, { type: 'textarea', attrs: 'maxlength="2000"' })}
    ${field('audience_en', tr('Para quién es (inglés)', 'Who it’s for (English)'), course.audience_en, { attrs: 'maxlength="400"' })}
    ${field('audience_es', tr('Para quién es (español)', 'Who it’s for (Spanish)'), course.audience_es, { attrs: 'maxlength="400"' })}
    ${field('skills_en', tr('Competencias (inglés)', 'Competencies (English)'), course.skills_en, { type: 'textarea', attrs: 'maxlength="2000" rows="4"', help: tr('Qué sabrá hacer quien lo termine: una por línea, hasta 12. Se ve en el campus.', 'What people will be able to do when they finish: one per line, up to 12. Shown in the campus.') })}
    ${field('skills_es', tr('Competencias (español)', 'Competencies (Spanish)'), course.skills_es, { type: 'textarea', attrs: 'maxlength="2000" rows="4"' })}`, 'textos', true)}
    ${fieldGroup(tr('Publicación y precio', 'Publishing and price'), `${select('status', tr('Estado', 'Status'), statusOptions(course, canPrice), course.status ? courseState(course) : 'draft', { help: tr('Próximamente: se muestra sin precio, con «Avísame». Early Bird: se vende a precio anticipado y se abre el día del lanzamiento. Disponible: se vende y se ven sus clases. Borrador y archivado: no se muestran.', 'Coming soon: shown without a price, with “Notify me”. Early Bird: sold at an early price, and it opens on the launch date. Available: on sale, with its lessons open. Draft and Archived: not shown.') })}
    ${field('launch_date', tr('Fecha de lanzamiento', 'Launch date'), course.launch_date ?? '', { type: 'date', help: tr('Early Bird: obligatoria; ese día se abre el curso solo. Próximamente: fecha estimada (opcional). Disponible: no se usa.', 'Early Bird: required; the course opens on its own that day. Coming soon: estimated date (optional). Available: not used.') })}
    ${priceField('price', tr('Precio regular (USD)', 'Regular price (USD)'), course.price, canPrice, tr('Vacío = sin precio (no se vende). 0 = gratis. En Próximamente no se muestra.', 'Empty = no price (not for sale). 0 = free. It isn’t shown while the course is Coming soon.'))}
    ${priceField('early_price', tr('Precio Early Bird (USD)', 'Early Bird price (USD)'), course.early_price, canPrice, tr('Solo para Early Bird: menor que el regular. Vale hasta el día del lanzamiento, incluido.', 'Only for Early Bird: lower than the regular price. It is valid through the launch date.'))}`, 'publicacion', true)}
    ${fieldGroup(tr('Portada y lugar en el catálogo', 'Cover and place in the catalog'), `<div class="wide cover-split"><div class="adm-form is-pairs">${imagePicker('image', tr('Imagen de portada', 'Cover image'), images, course.image ?? 'forest', { wide: true, logos, large: true })}
    ${select('topic', tr('Escuela', 'School'), schools.map((school) => [school.topic, inLang(school)]), course.topic)}
    ${select('level', tr('Nivel', 'Level'), [['', tr('Sin nivel', 'No level')], ...LEVELS], course.level)}
    ${select('wave', tr('Ola de lanzamiento', 'Launch wave'), [['', tr('Ninguna', 'None')], ['A', tr('A · Lanzamiento prioritario', 'A · Priority launch')], ['B', tr('B · Segunda ola', 'B · Second wave')], ['C', tr('C · Expansión', 'C · Expansion')]], course.wave)}
    ${field('position', tr('Orden en el catálogo', 'Order in the catalog'), course.position ?? 0, { type: 'number', attrs: 'min="0" max="10000" step="1"', help: tr('Números menores aparecen primero.', 'Lower numbers appear first.') })}</div>
    ${catalogPreview(cardValues(course), { src: photoOf(course.image ?? 'forest', images, logos), lessons })}</div>`, 'portada')}`;

export const newCourseForm = (options) => `<form novalidate class="course-new"><h2>${tr('Nuevo curso', 'New course')}</h2><div class="adm-form">
    ${courseFields({}, options)}
    ${fieldGroup(tr('Dirección (opcional)', 'Address (optional)'), addressField(tr('Dirección del curso', 'The course’s address'), tr('Sale del título; cámbiala si quieres. Va en la dirección de la página: /course?course=<dirección>. Solo minúsculas, números y guiones. No se puede cambiar después.', 'It comes from the title; change it if you like. It’s part of the page’s web address: /course?course=<address>. Lowercase letters, numbers and hyphens only. It can’t be changed later.'), { wide: true }))}</div>${formFoot(tr('Crear curso', 'Create course'))}</form>`;

// Una copia: qué pasa y qué no, antes de crearla.
export const copyCourseText = (course, canPrice) => tr(
    `Se crea un borrador con los textos, la portada${canPrice ? ', el precio' : ''}, las clases con su guía y sus preguntas de práctica, y las tareas (también en borrador). No se copian los videos, los subtítulos, los archivos, los estudiantes, las ventas ni las notas del equipo${canPrice ? '' : ', y queda sin precio'}.`,
    `This creates a draft with the texts, the cover${canPrice ? ', the price' : ''}, the lessons with their guides and practice questions, and the assignments (also as drafts). Videos, subtitles, files, students, sales and team notes aren’t copied${canPrice ? '' : ', and the copy has no price'}.`);
// Una clase no tiene borrador: en un curso que ya se ve, la copia sale de una vez.
export const copyLessonText = (course) => tr('Se agrega al final del curso, con sus textos, su guía y sus preguntas de práctica. No se copian el video, los subtítulos ni los archivos.', 'It’s added at the end of the course, with its texts, guide and practice questions. The video, subtitles and files aren’t copied.')
    + (siteLink(course) ? ` ${tr('Este curso ya se ve en el sitio: la copia aparece ahí enseguida y cuenta como una clase más por completar. Cámbiale el título en cuanto se cree.', 'This course is already on the site: the copy shows up there right away and counts as one more lesson to complete. Change its title as soon as it’s created.')}` : '');

const arrow = (d) => `<svg class="adm-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const [UP, DOWN] = [arrow('m6 14 6-6 6 6'), arrow('m6 10 6 6 6-6')];
const untranslated = (lesson) => needsTranslation(lesson, 'summary');

// Una clase, como una estación del sendero: llena si tiene video. Lo de todos los días a la vista y lo demás en el menú «⋯».
// `reach`: hasta dónde llegan los estudiantes (core/course-reach.js).
function lessonRow(course, lesson, index, total, reach) {
    const title = esc(inLang(lesson));
    const { done } = reach.steps[index];
    const video = lesson.video_key ? `${tr('Con video', 'With video')} · ${duration(lesson.duration_s)}` : MISSING.video;
    const facts = [lesson.video_key?.startsWith('static:') && tr('Video del sitio', 'Site video'), lesson.files?.length && plural(lesson.files.length, ...tr(['archivo', 'archivos'], ['file', 'files'])), lesson.captions?.length && `${tr('Subtítulos', 'Subtitles')}: ${CAPTION_LANGUAGES.filter((language) => lesson.captions.some((caption) => caption.language === language)).map((language) => tr(languageName(language).toLowerCase(), languageName(language))).join(', ')}`, lesson.questions && plural(lesson.questions, ...tr(['pregunta de práctica', 'preguntas de práctica'], ['practice question', 'practice questions'])), lesson.is_preview && tr('Vista previa gratis', 'Free preview')].filter(Boolean);
    const change = lesson.video_key ? tr('Cambiar video', 'Change video') : tr('Subir video', 'Upload video');
    const reached = reach.total ? `<span class="lesson-reach"><span class="adm-meter-track" aria-hidden="true"><span style="width:${Math.round((done / reach.total) * 100)}%"></span></span><small>${done === 1 ? tr(`1 persona la completó, de ${reach.total}`, `1 of ${reach.total} completed it`) : tr(`${done} la completaron, de ${reach.total}`, `${done} of ${reach.total} completed it`)}</small>${reach.stop?.lesson === lesson ? pill(tr('Más gente se detiene antes de esta', 'Most people stop before this one'), 'warn') : ''}</span>` : '';
    return `<li class="adm-lesson" data-id="${esc(lesson.id)}">
    <span class="lesson-stop${lesson.video_key ? ' has-video' : ''}"><span class="pos">${lesson.position}</span></span>
    <span class="adm-lesson-move">${total > 1 ? `<span class="work-grip" data-grip title="${tr('Arrastra para ordenar', 'Drag to reorder')}" aria-hidden="true">${icon('mover')}</span>` : ''}<button class="adm-btn ghost sm" type="button" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="${tr(`Subir «${title}»`, `Move “${title}” up`)}">${UP}</button><button class="adm-btn ghost sm" type="button" data-move="1" ${index === total - 1 ? 'disabled' : ''} aria-label="${tr(`Bajar «${title}»`, `Move “${title}” down`)}">${DOWN}</button></span>
    <div><strong>${title}</strong><span class="adm-lesson-facts">${lesson.status === 'draft' ? pill(tr('Borrador', 'Draft')) : ''}${pill(video, lesson.video_key ? 'ok' : 'warn')}${untranslated(lesson) ? pill(MISSING.ingles, 'warn') : ''}<span class="adm-muted adm-small">${facts.join(' · ')}</span></span>${reached}
        <div class="adm-progress" role="progressbar" aria-label="${tr(`Subiendo el video de «${title}»`, `Uploading the video for “${title}”`)}" aria-valuemin="0" aria-valuemax="100" hidden><span></span></div></div>
    <div class="adm-actions">
        <button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr(`Editar «${title}»`, `Edit “${title}”`)}">${tr('Editar', 'Edit')}</button>
        <label class="adm-btn ghost sm">${change}<input type="file" class="sr-only" accept="video/mp4" data-upload aria-label="${tr(`${change} de «${title}»`, `${change} for “${title}”`)}"></label>
        ${rowMenu(`clase-${lesson.id}`, inLang(lesson), `<button class="adm-btn ghost sm" type="button" data-see-lesson>${tr('Verla como estudiante', 'See it as a student')}</button>${lesson.video_key ? `<a class="adm-btn ghost sm" href="${esc(lessonVideoUrl(course, lesson))}" target="_blank" rel="noopener">${tr('Ver el video', 'View the video')}</a><button class="adm-btn ghost sm" type="button" data-unvideo>${tr('Quitar el video', 'Remove the video')}</button>` : ''}<button class="adm-btn ghost sm" type="button" data-duplicate-lesson>${tr('Duplicar la clase', 'Duplicate the lesson')}</button><button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar la clase', 'Delete the lesson')}</button>`)}
    </div></li>`;
}
export const lessonVideoUrl = (course, lesson) => (lesson.video_key ? lesson.video_url ?? `./media/${course.id}-${lesson.position}.mp4` : '');

// ---------- Ficha ----------

// La ficha se vuelve a dibujar por partes (ver controllers/courses.js): cada una se busca con su selector.
export const COURSE_PARTS = ['.adm-head', '#course-facts', '#course-note', '.adm-index', '#course-data', '#course-lessons'];

// `options`: escuelas, imágenes y permisos; `courses`: todos, para saber si otro usa la misma portada; `back`: la lista como se dejó.
export function coursePage({ course, lessons, enrollments, completions }, options) {
    const { canPrice = true, canNotify = false, canWork = false, canSee = true, workCount = '…', courses = [], back = '#/courses' } = options;
    const base = `#/courses/${encodeURIComponent(course.id)}`;
    const open = lessons.filter((lesson) => lesson.status !== 'draft'); // las que ven los estudiantes
    const withVideo = lessons.filter((lesson) => lesson.video_key).length;
    const missing = open.filter((lesson) => !lesson.video_key).length;
    const seconds = lessons.reduce((total, lesson) => total + (lesson.duration_s ?? 0), 0);
    const now = { ...course, lesson_count: open.length, video_count: open.filter((lesson) => lesson.video_key).length, lessons_no_english: lessons.filter(untranslated).length };
    const lacks = pendingDetail(now, coverCounts([...courses.filter((item) => item.id !== course.id), now]), canPrice);
    // Un Early Bird se abre solo: avisa si llegaría el día del lanzamiento con clases sin video.
    const warning = courseState(course) === 'presale' && missing ? `<div class="adm-card" role="note"><h2>${tr('Antes del lanzamiento', 'Before the launch')}</h2><p>${esc(tr(`Este curso se abre solo el ${launchText(course.launch_date)}. Faltan videos en ${plural(missing, 'clase', 'clases')}.`, `This course opens on its own on ${launchText(course.launch_date, 'en')}. ${plural(missing, 'lesson has', 'lessons have')} no video yet.`))}</p></div>` : '';
    const lacking = courseTrail(now, lacks, { base, canPrice });
    const reach = courseReach({ lessons, completions, enrollments });
    const mark = (part) => (lacks.some((item) => item.part === part) ? `<span class="adm-index-warn"><span class="sr-only">, ${tr('falta algo', 'something is missing')}</span></span>` : '');
    const facts = [
        [tr('Precio', 'Price'), priceText(course)],
        [tr('Clases', 'Lessons'), `${lessons.length}<small>${lessons.length ? `${withVideo} ${tr('con video', 'with video')}${seconds ? ` · ${duration(seconds)} ${tr('en total', 'in total')}` : ''}` : tr('Agrega la primera', 'Add the first one')}</small>`],
        [tr('Estudiantes', 'Students'), `${enrollments}<small><a href="${base}/estudiantes">${!enrollments ? tr('Ver la lista', 'View the list') : canSee ? tr('Ver quiénes son y su avance', 'See who they are and their progress') : tr('Ver cómo van', 'See how they’re doing')}</a></small>`],
        [tr('Último cambio', 'Last change'), `${day(course.updated_at)}`]
    ];
    const content = `<section class="adm-card" id="course-data"><h2>${tr('Datos del curso', 'Course details')}</h2><form id="course-form" novalidate><div class="adm-form">${courseFields(course, { ...options, lessons: lessons.length })}</div><div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Guardar cambios', 'Save changes')}</button></div></form></section>
        <section class="adm-card" id="course-lessons" data-part="clases"><div class="adm-head"><div><h2>${tr('Clases', 'Lessons')}</h2><p class="adm-muted adm-small">${tr('El video se entrega solo a quien compró el curso, salvo las clases de vista previa. Formato MP4 (H.264), hasta 5 GB.', 'Only people who bought the course can watch the videos, except for preview lessons. MP4 format (H.264), up to 5 GB.')}</p></div><button class="adm-btn" type="button" id="add-lesson">${tr('Agregar clase', 'Add lesson')}</button></div>
            <ol class="adm-lessons" id="lesson-list">${lessons.length ? lessons.map((lesson, index) => lessonRow(course, lesson, index, lessons.length, reach)).join('') : `<li class="adm-empty">${tr('Este curso todavía no tiene clases.', 'This course has no lessons yet.')}</li>`}</ol></section>
        ${canWork ? `<section class="adm-card" id="course-work" data-part="tareas"><div>${courseWorkBlock(null, course.id)}</div></section>` : ''}
        <section class="adm-card" id="course-team" data-part="equipo"><h2>${tr('Notas y pendientes del equipo', 'Team notes and to-dos')}</h2><div><p class="adm-muted">${tr('Cargando…', 'Loading…')}</p></div></section>`;
    return `${head(inLang(course), `${badge(courseState(course))}${saleNote(course) ? ` ${saleNoteHtml(course)}` : ''}`,
        `${canNotify && enrollments ? `<a class="adm-btn ghost" href="${noticeLink(course)}">${tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : ''}${siteLink(course) ? `<a class="adm-btn ghost" href="${siteLink(course)}" target="_blank" rel="noopener">${tr('Ver en el sitio', 'View on the site')} ↗</a>` : previewLink(course)}<button class="adm-btn ghost" type="button" id="duplicate-course">${tr('Duplicar', 'Duplicate')}</button><button class="adm-btn danger" type="button" id="delete-course">${tr('Borrar', 'Delete')}</button>`,
        `<a href="${esc(back)}">← ${tr('Cursos', 'Courses')}</a>`)}<div id="course-facts">${factRow(facts)}</div><div id="course-note">${warning}${lacking}${qualityCard(course, lessons, base)}</div>
        ${sections(tr('Partes del curso', 'Course sections'), base, [['textos', tr('Textos', 'Texts'), mark('textos')], ['publicacion', tr('Publicación y precio', 'Publishing and price'), mark('publicacion')], ['portada', tr('Portada y catálogo', 'Cover and catalog'), mark('portada')], ['clases', tr('Clases', 'Lessons'), `<span class="adm-count-soft">${lessons.length}</span>${mark('clases')}`], ...(canWork ? [['tareas', tr('Tareas', 'Assignments'), `<span class="adm-count-soft">${workCount}</span>`]] : []), ['equipo', tr('Notas del equipo', 'Team notes')]], content)}`;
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

export const lessonForm = (lesson, { canPrice = true } = {}) => `<form novalidate class="lesson-form"><h2>${lesson ? tr('Editar clase', 'Edit lesson') : tr('Nueva clase', 'New lesson')}</h2><div class="post-body"><div class="adm-form">
    ${select('status', tr('Estado', 'Status'), [['published', tr('Publicada: la ven los estudiantes', 'Published: students can see it')], ['draft', tr('Borrador: solo la ve el equipo', 'Draft: only the team can see it')]], lesson?.status ?? 'published', { wide: true, help: tr('Los borradores van siempre al final de la lista y no cuentan en el avance.', 'Drafts always go at the end of the list and don’t count toward progress.') })}
    ${field('title_en', tr('Título (inglés)', 'Title (English)'), lesson?.title_en, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
    ${field('title_es', tr('Título (español)', 'Title (Spanish)'), lesson?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Si lo dejas vacío, se usa el título en inglés.', 'If you leave it empty, the English title is used.') })}
    ${field('summary_en', tr('Descripción (inglés)', 'Description (English)'), lesson?.summary_en, { type: 'textarea', wide: true, attrs: 'maxlength="1000"', help: tr('Se ve arriba de la pestaña «Descripción y guía» y en el temario.', 'It appears at the top of the “Description and guide” tab and in the syllabus.') })}
    ${field('summary_es', tr('Descripción (español)', 'Description (Spanish)'), lesson?.summary_es, { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    ${field('guide_en', tr('Guía para practicar (inglés)', 'Practice guide (English)'), lesson?.guide_en, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: tr('Un paso por línea. Si la dejas vacía, el campus muestra los pasos de siempre (ver la clase, anotar ideas y aplicarlo).', 'One step per line. If you leave it empty, the campus shows the usual steps (watch the lesson, write down ideas and apply them).') })}
    ${field('guide_es', tr('Guía para practicar (español)', 'Practice guide (Spanish)'), lesson?.guide_es, { type: 'textarea', wide: true, attrs: 'maxlength="3000" rows="5"', help: tr('Un paso por línea. Si la dejas vacía, se usa la guía en inglés.', 'One step per line. If you leave it empty, the English guide is used.') })}
    ${field('exercise_en', tr('Ejercicio de cuaderno (inglés)', 'Notebook exercise (English)'), lesson?.exercise_en, { type: 'textarea', wide: true, attrs: 'maxlength="2000" rows="3"', help: tr('Con él termina la clase. Si lo dejas vacío, el campus propone uno general: observar diez minutos y anotar.', 'The lesson ends with it. If you leave it empty, the campus suggests a general one: ten minutes of observation and notes.') })}
    ${field('exercise_es', tr('Ejercicio de cuaderno (español)', 'Notebook exercise (Spanish)'), lesson?.exercise_es, { type: 'textarea', wide: true, attrs: 'maxlength="2000" rows="3"' })}
    ${select('video_language', tr('Idioma en que se habla en el video', 'Language spoken in the video'), [['', tr('Sin indicar', 'Not set')], ...CAPTION_LANGUAGES.map((language) => [language, languageName(language)])], lesson?.video_language ?? '', { wide: true, help: tr('Se dice debajo del video en el campus y decide si los subtítulos salen puestos.', 'The campus says it below the video, and uses it to decide whether subtitles start on.') })}
    ${learningBlocks(lesson)}
    <div class="wide"><span class="adm-label">${tr('Archivos de la clase', 'Lesson files')}</span>${lessonFiles(lesson)}</div>
    <div class="wide">${canPrice ? check('is_preview', tr('Vista previa gratis (se ve sin comprar el curso)', 'Free preview (people can watch it without buying the course)'), lesson?.is_preview) : `<p class="adm-muted">${tr('Vista previa gratis', 'Free preview')}: ${lesson?.is_preview ? tr('sí', 'yes') : 'no'}. ${onlyAdmin}</p>`}<small class="adm-muted">${tr('Sin marcar, la clase solo se ve después de comprar el curso (salvo «Clases de vista previa» en Ajustes).', 'If it isn’t checked, people can only watch the lesson after buying the course (except for the “Preview lessons” in Settings).')}</small></div>
    </div><section class="post-preview adm-preview" id="lesson-preview" aria-label="${tr('Vista previa', 'Preview')}" hidden></section></div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-preview-lesson aria-expanded="false" aria-controls="lesson-preview">${tr('Ver cómo queda', 'Preview')}</button><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${lesson ? tr('Guardar', 'Save') : tr('Agregar clase', 'Add lesson')}</button></div></form>`;
