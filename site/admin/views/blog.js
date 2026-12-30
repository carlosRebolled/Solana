// Vistas del blog: lista de artículos y formulario para escribir uno.
import { esc, day, pill, plural } from '../core/format.js';
import { icon } from '../core/icons.js';
import { addressField, check, field, fieldGroup, select, head, empty, noMatches, rowMenu } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl } from '../core/filters.js';
import { parseBody, topics } from '../../js/posts.js';
import { imagePicker } from './media.js';
import { imageLabel } from '../core/site-media.js';
import { MISSING } from '../core/course-missing.js';
import { tr, pick, inLang, locale } from '../core/language.js';
import { POST_AHEAD, isLive, isWaiting, postState } from '../../js/schedule-rules.js';
import { AUDIENCES, EVIDENCE, KINDS, STAGES, publishingProblems } from '../../js/editorial-rules.js';
import { citation, isReady } from '../../js/source-rules.js';
import { blogTabs } from './blog-library.js';
import { scheduleFields, scheduleShort, untilText } from './schedule.js';

export const POST_TOPICS = Object.entries(topics).map(([key, names]) => [key, pick(names)]);
const POST_STATUS = { draft: [tr('Borrador', 'Draft'), ''], published: [tr('Publicado', 'Published'), 'ok'], scheduled: [tr('Programado', 'Scheduled'), 'info'] };
const topicName = (key) => POST_TOPICS.find(([value]) => value === key)?.[1] ?? key;
const statusBadge = (key) => pill(POST_STATUS[key]?.[0] ?? key, POST_STATUS[key]?.[1]);

export const POST_FILTERS = ['estado', 'tema', 'autor', 'falta', 'orden', 'q'];
const ORDERS = [['', tr('Fecha de publicación', 'Publication date')], ['cambio', tr('Último cambio', 'Last change')], ['titulo', tr('Título', 'Title')]];
const SORTS = { cambio: (a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')), titulo: (a, b) => inLang(a).localeCompare(inLang(b), locale()) };
// Hay que revisar la traducción: al artículo le falta el título o el texto en un idioma (lo dice el servidor: missing_en y
// missing_es) o el título es igual en los dos, porque al guardar el que falta copia al otro.
const untranslated = (post) => Boolean(post.missing_en || post.missing_es || (post.title_en && post.title_en === post.title_es));
const postsShown = (posts, { estado, tema, autor, falta }, me) => posts.filter((post) => (!estado || postState(post) === estado) && (!tema || post.topic === tema) && (!autor || post.author_id === (autor === 'yo' ? me.id : autor)) && (falta !== 'ingles' || untranslated(post)));

// `me` es quien está conectado: un colaborador solo ve «Borrar» en sus propios artículos. `demo`: versión de
// demostración, donde los artículos nuevos no llegan al blog.
export function blogPage({ posts, me, demo = false, filters: given = {} }) {
    const filters = { ...Object.fromEntries(POST_FILTERS.map((name) => [name, ''])), ...given };
    const canDelete = (post) => me.role === 'admin' || post.author_id === me.id;
    const list = postsShown(posts, filters, me);
    if (SORTS[filters.orden]) list.sort(SORTS[filters.orden]);
    const count = (change) => postsShown(posts, { ...filters, ...change }, me).length;
    const authors = [...new Map(posts.filter((post) => post.author_id && post.author_id !== me.id).map((post) => [post.author_id, post.author_name ?? tr('Sin nombre', 'No name')]))].sort((a, b) => a[1].localeCompare(b[1], locale()));
    const none = '<span class="adm-muted adm-none">—</span>';
    const row = (post) => `<tr data-post="${esc(post.id)}" data-search="${esc([post.title_es, post.title_en, post.id, topicName(post.topic), post.author_name].join(' '))}">
            <td class="is-main" data-label="${tr('Artículo', 'Post')}"><strong>${esc(inLang(post))}</strong><br><span class="adm-muted adm-small">${esc(post.id)}</span>${post.notes ? ` <button class="team-note-mark" type="button" data-notes>${icon('notas')}${plural(post.notes, ...tr(['nota', 'notas'], ['note', 'notes']))}</button>` : ''}</td>
            <td class="is-state" data-label="${tr('Estado', 'Status')}">${statusBadge(postState(post))}${untranslated(post) ? ` <span title="${tr('Falta el título o el texto en un idioma, o el título es igual en los dos. Lo que falta se ve en el otro idioma.', 'The title or the text is missing in one language, or the title is the same in both. Whatever is missing is shown in the other language.')}">${pill(MISSING.ingles, 'warn')}</span>` : ''}</td>
            <td data-label="${tr('Tema', 'Topic')}">${esc(topicName(post.topic))}</td>
            <td data-label="${tr('Autor', 'Author')}">${post.author_name ? esc(post.author_name) : none}</td>
            <td data-label="${tr('Publicado', 'Published')}"${post.approved_name ? ` title="${esc(tr(`Lo aprobó ${post.approved_name}`, `Approved by ${post.approved_name}`))}"` : ''}>${isWaiting(post) ? `<span class="nowrap">${esc(scheduleShort(post.published_at))}</span><br><span class="adm-muted adm-small">${esc(untilText(post.published_at))}</span>` : post.published_at ? `<span class="nowrap">${day(post.published_at)}</span>` : none}</td>
            <td data-label="${tr('Editado', 'Edited')}">${post.updated_at ? `<span class="nowrap">${day(post.updated_at)}</span>` : none}</td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${isWaiting(post) ? `<button class="adm-btn ghost sm" type="button" data-date aria-label="${tr(`Cambiar la fecha de «${esc(inLang(post))}»`, `Change the date of “${esc(inLang(post))}”`)}">${tr('Cambiar fecha', 'Change date')}</button>` : ''}${isLive(post) && post.on_site !== false ? `<a class="adm-btn ghost sm" href="./article.html?post=${encodeURIComponent(post.id)}" target="_blank" rel="noopener" aria-label="${tr(`Ver «${esc(inLang(post))}» en el sitio`, `View “${esc(inLang(post))}” on the site`)}">${tr('Ver', 'View')}</a>` : ''}<button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr(`Editar «${esc(inLang(post))}»`, `Edit “${esc(inLang(post))}”`)}">${tr('Editar', 'Edit')}</button>${rowMenu(`articulo-${post.id}`, inLang(post), `${isWaiting(post) ? `<button class="adm-btn ghost sm" type="button" data-now>${tr('Publicarlo ahora', 'Publish it now')}</button><button class="adm-btn ghost sm" type="button" data-unschedule>${tr('Dejarlo en borrador', 'Turn it back into a draft')}</button>` : ''}<button class="adm-btn ghost sm" type="button" data-duplicate>${tr('Duplicar', 'Duplicate')}</button><button class="adm-btn ghost sm" type="button" data-notes>${tr('Notas y pendientes del equipo', 'Team notes and to-dos')}</button>${canDelete(post) ? `<button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar el artículo', 'Delete the post')}</button>` : ''}`)}</div></td>
        </tr>`;
    return `${head('Blog', demo ? tr('Demostración: los artículos que escribas aquí se guardan en este navegador y no salen en el blog del sitio.', 'Demo: the posts you write here are saved in this browser and don’t appear on the site’s blog.') : tr('Artículos del blog del sitio. Solo se muestran los publicados. Un borrador queda aquí hasta que lo publiques, y uno programado sale solo en su fecha.', 'Posts on the site’s blog. Only published ones are shown. Drafts stay here until you publish them, and scheduled posts go live on their own.'), `<button class="adm-btn" type="button" id="new-post">${tr('Nuevo artículo', 'New post')}</button>`)}
        ${blogTabs('')}
        ${filterBar({ label: tr('Buscar artículo', 'Search posts'), hint: tr('Título, tema o autor', 'Title, topic or author'), q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: [['', tr('Todos', 'All')], ['published', tr('Publicados', 'Published')], ['scheduled', tr('Programados', 'Scheduled')], ['draft', tr('Borradores', 'Drafts')]].map(([key, text]) => ({ href: listUrl('blog', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${filterSelect('tema', tr('Tema', 'Topic'), [['', tr('Todos', 'All')], ...POST_TOPICS.map(([key, text]) => [key, `${text} (${count({ tema: key })})`])], filters.tema)}${filterSelect('autor', tr('Autor', 'Author'), [['', tr('Todos', 'All')], ['yo', `${tr('Míos', 'Mine')} (${count({ autor: 'yo' })})`], ...authors], filters.autor)}${filterSelect('falta', tr('Traducción', 'Translation'), [['', tr('Todos', 'All')], ['ingles', `${MISSING.ingles} (${count({ falta: 'ingles' })})`]], filters.falta)}${filterSelect('orden', tr('Orden', 'Sort by'), ORDERS, filters.orden)}` })}
        ${filterSummary({ section: 'blog', filters, total: list.length, one: tr('artículo', 'post'), many: tr('artículos', 'posts'), live: true, labels: { tema: (value) => `${tr('Tema', 'Topic')}: ${topicName(value)}`, autor: (value) => (value === 'yo' ? tr('Míos', 'Mine') : `${tr('Autor', 'Author')}: ${authors.find(([id]) => id === value)?.[1] ?? value}`), falta: MISSING.ingles } })}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Artículo', 'Post')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Tema', 'Topic')}</th><th>${tr('Autor', 'Author')}</th><th>${tr('Publicado', 'Published')}</th><th>${tr('Editado', 'Edited')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(7, '#/blog') : empty(tr('Todavía no hay artículos. Usa «Nuevo artículo» para escribir el primero.', 'There are no posts yet. Use “New post” to write the first one.'), 7, { name: 'blog' })}
        </tbody></table></div>`;
}

const bodyHelp = tr('Separa los párrafos con una línea en blanco. Empieza la línea con «## » para un subtítulo, con «- » para una lista, con «- [ ] » para una lista que se puede marcar, con «1. » para pasos numerados o con «> » para un consejo destacado. Para poner una imagen, usa «Insertar imagen». Con 3 subtítulos o más, el artículo muestra un índice. No se admite HTML: se muestra tal cual.', 'Leave a blank line between paragraphs. Start a line with “## ” for a subheading, “- ” for a list, “- [ ] ” for a checklist readers can tick, “1. ” for numbered steps or “> ” for a highlighted tip. To add an image, use “Insert image”. With 3 or more subheadings, the post shows a table of contents. HTML isn’t supported: it is shown as plain text.');

// Estado al guardar. Un artículo que ya salió no se programa: primero vuelve a borrador.
function publishing(post) {
    const state = postState(post);
    const options = [['draft', tr('Borrador (no se ve en el sitio)', 'Draft (not shown on the site)')], ['published', isLive(post) ? tr('Publicado', 'Published') : tr('Publicado: sale al guardar', 'Published: goes live when you save')], ...(isLive(post) ? [] : [['scheduled', tr('Programado: sale en una fecha', 'Scheduled: goes live on a date')]])];
    return `${select('status', tr('Estado', 'Status'), options, state)}${isLive(post) ? '' : `<div class="sched-when" data-when="scheduled"${state === 'scheduled' ? '' : ' hidden'}>${scheduleFields(isWaiting(post) ? post.published_at : null, ['publish_on', 'publish_time'], { ahead: POST_AHEAD })}</div><p class="sched-says wide" data-says role="status" hidden></p>`}`;
}

// Ficha editorial: para quién y para qué se escribe. Solo la ve el equipo.
const choices = (list) => [['', tr('Sin elegir', 'Not chosen')], ...list.map(([key, es, en]) => [key, tr(es, en)])];
const editorialFields = (post) => fieldGroup(tr('Ficha editorial (solo para el equipo)', 'Editorial record (team only)'), `
    ${field('keyword', tr('Palabra clave principal', 'Main keyword'), post?.keyword, { attrs: 'maxlength="80"', help: tr('Lo que la gente escribe en Google para llegar a este artículo.', 'What people type into Google to find this post.') })}
    ${field('keywords', tr('Palabras clave secundarias', 'Secondary keywords'), post?.keywords, { attrs: 'maxlength="300"', help: tr('Separadas con comas.', 'Separated by commas.') })}
    ${select('audience', tr('Para quién es', 'Audience'), choices(AUDIENCES), post?.audience ?? '')}${select('stage', tr('En qué momento está esa persona', 'Where that person is in their decision'), choices(STAGES), post?.stage ?? '')}
    ${select('kind', tr('Tipo de artículo', 'Type of post'), choices(KINDS), post?.kind ?? '')}${select('evidence', tr('Calidad de la evidencia', 'Quality of the evidence'), choices(EVIDENCE), post?.evidence ?? '')}
    ${field('problem', tr('Qué problema resuelve', 'What problem it solves'), post?.problem, { type: 'textarea', attrs: 'maxlength="300" rows="2"' })}
    ${field('cta', tr('Qué le invita a hacer', 'What it invites the reader to do'), post?.cta, { type: 'textarea', attrs: 'maxlength="160" rows="2"' })}`, '', true);

// «Antes de publicar»: lo que falta, según lo que está escrito. En un artículo que ya salió no se muestra.
export function readyList(data) {
    const missing = publishingProblems(data);
    return missing.length ? `<p><strong>${tr('Para publicarlo falta:', 'Before publishing:')}</strong></p><ul>${missing.map(([, es, en]) => `<li>${esc(tr(es, en))}</li>`).join('')}</ul>`
        : `<p>${tr('Tiene todo lo necesario. Al guardar se compara con los demás artículos: con 60 % o más de parecido no sale.', 'It has everything it needs. When you save, it is compared with the other posts: at 60% similarity or more it won’t go live.')}</p>`;
}
const approvalFields = (post) => (post?.status === 'published' ? '' : `<div class="adm-note wide" data-ready aria-live="polite">${readyList(post ?? {})}</div>${check('approved', tr('Leí el artículo completo y lo apruebo', 'I read the whole post and I approve it'), false)}`);

// Las fuentes de la biblioteca que ya cumplen los seis criterios. Sin `name`: no se guarda con el artículo, solo escribe una línea.
function sourcePicker(sources) {
    const ready = sources.filter(isReady);
    return ready.length ? `<div class="adm-field wide adm-insert-image"><span id="pick-source-title">${tr('Agregar una fuente de la biblioteca', 'Add a source from the library')}</span>
        <div class="adm-insert-row" role="group" aria-labelledby="pick-source-title"><select data-source-pick aria-label="${tr('Fuente', 'Source')}">${ready.map((source) => `<option value="${esc(source.id)}">${esc(citation({ ...source, url: '' }))}</option>`).join('')}</select>
        <button class="adm-btn ghost sm" type="button" data-add-source>${tr('Agregar', 'Add')}</button></div></div>` : '';
}

// Primero lo que se escribe (título, resumen y texto); después cómo se ve y cuándo sale; al final el español y lo de los buscadores.
// `other`: nombre de quien lo escribió, si es de otra persona.
export const postForm = (post, { images, courses, logos = [], other = '', sources = [] }) => `<form novalidate class="post-form"><h2>${post ? tr('Editar artículo', 'Edit post') : tr('Nuevo artículo', 'New post')}</h2>${other ? `<p class="adm-note">${tr(`Este artículo lo escribió ${esc(other)}. Si lo guardas, cambias su texto.`, `This post was written by ${esc(other)}. If you save it, you change their text.`)}</p>` : ''}<div class="post-body"><div class="adm-form post-fields">
    ${field('title_en', tr('Título (inglés)', 'Title (English)'), post?.title_en, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
    ${field('excerpt_en', tr('Resumen (inglés)', 'Summary (English)'), post?.excerpt_en, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"', help: tr('Una o dos frases que se ven en la tarjeta del artículo.', 'One or two sentences shown on the post’s card.') })}
    ${field('body_en', tr('Texto (inglés)', 'Text (English)'), post?.body_en, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="14"', help: bodyHelp })}
    ${insertImage(images)}
    ${fieldGroup(tr('Portada, tema y curso', 'Cover, topic and course'), `${imagePicker('image', tr('Imagen de portada', 'Cover image'), images, post?.image ?? 'field', { wide: true, logos, large: true })}
        ${field('image_alt_en', tr('Qué se ve en la portada (inglés)', 'What the cover shows (English)'), post?.image_alt_en, { attrs: 'maxlength="200"', help: tr('Opcional. Lo leen en voz alta los lectores de pantalla. Por ejemplo: Estudiantes miden la pendiente de un sendero.', 'Optional. Screen readers read it aloud. For example: Students measuring the slope of a trail.') })}${field('image_alt_es', tr('Qué se ve en la portada (español)', 'What the cover shows (Spanish)'), post?.image_alt_es, { attrs: 'maxlength="200"' })}
        ${select('topic', tr('Tema', 'Topic'), POST_TOPICS, post?.topic ?? 'educacion')}${select('course_id', tr('Curso relacionado', 'Related course'), [['', tr('Ninguno', 'None')], ...courses.map((course) => [course.id, inLang(course)])], post?.course_id ?? '')}`, '', true)}
    ${fieldGroup(tr('Publicación', 'Publishing'), `${publishing(post)}${approvalFields(post)}`, '', true)}
    ${editorialFields(post)}
    ${fieldGroup(tr('En español (opcional)', 'In Spanish (optional)'), `<p class="adm-muted adm-small wide">${tr('Lo que quede sin escribir se lee en inglés también en la versión en español.', 'Anything you leave empty is shown in English on the Spanish version too.')}</p>
        ${field('title_es', tr('Título (español)', 'Title (Spanish)'), post?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Si lo dejas vacío, se usa el título en inglés.', 'If you leave it empty, the English title is used.') })}
        ${field('excerpt_es', tr('Resumen (español)', 'Summary (Spanish)'), post?.excerpt_es, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"' })}
        ${field('body_es', tr('Texto (español)', 'Text (Spanish)'), post?.body_es, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="8"' })}`)}
    ${fieldGroup(post ? tr('Fuentes y buscadores', 'Sources and search engines') : tr('Dirección, fuentes y buscadores', 'Address, sources and search engines'), `${post ? '' : addressField(tr('Dirección', 'Address'), tr('Sale del título; cámbiala si quieres. Minúsculas, números y guiones. Después de guardar ya no se puede cambiar.', 'It comes from the title; change it if you like. Lowercase letters, numbers and hyphens. It can’t be changed after you save.'), { wide: true })}
        ${sourcePicker(sources)}
        ${field('sources', tr('Fuentes', 'Sources'), post?.sources, { type: 'textarea', wide: true, attrs: 'maxlength="4000" rows="3"', help: tr('Una por línea; puedes agregar la dirección de la página, por ejemplo: Instituto Ejemplo, Guía de senderos https://www.ejemplo.org/guia', 'One per line; you can add the page’s address, for example: Example Institute, Trail guide https://www.example.org/guide') })}
        ${field('seo_title_en', tr('Título para buscadores (inglés)', 'Title for search engines (English)'), post?.seo_title_en, { attrs: 'maxlength="70"', help: tr('Hasta 70 letras. Es el título que muestra Google. Vacío: se usa el del artículo.', 'Up to 70 characters. It is the title Google shows. Empty: the post’s title is used.') })}${field('seo_title_es', tr('Título para buscadores (español)', 'Title for search engines (Spanish)'), post?.seo_title_es, { attrs: 'maxlength="70"' })}
        ${field('seo_description_en', tr('Descripción para buscadores (inglés)', 'Description for search engines (English)'), post?.seo_description_en, { type: 'textarea', attrs: 'maxlength="170" rows="3"', help: tr('Hasta 170 letras. Vacío: se usa el resumen.', 'Up to 170 characters. Empty: the summary is used.') })}${field('seo_description_es', tr('Descripción para buscadores (español)', 'Description for search engines (Spanish)'), post?.seo_description_es, { type: 'textarea', attrs: 'maxlength="170" rows="3"' })}`, '', true)}
    </div><section class="post-preview adm-preview" id="post-preview" aria-label="${tr('Vista previa', 'Preview')}" hidden></section></div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-preview aria-expanded="false" aria-controls="post-preview">${tr('Ver cómo queda', 'Preview')}</button><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div></form>`;

// Un bloque del texto (ver parseBody en site/js/posts.js) con el mismo formato que en el blog.
function previewBlock(block) {
    if (typeof block === 'string') return `<p>${esc(block)}</p>`;
    if (block.note !== undefined) return `<p class="adm-preview-note">${esc(block.note)}</p>`;
    if (block.image !== undefined) return `<figure><img src="./media/${esc(block.image)}.jpg" alt="">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
    if (block.list === 'check') return `<ul class="adm-preview-checks">${block.items.map((item) => `<li><label><input type="checkbox"> <span>${esc(item)}</span></label></li>`).join('')}</ul>`;
    const tag = block.list === 'ol' ? 'ol' : 'ul';
    return `<${tag}>${block.items.map((item) => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
}

// Vista previa con lo que está escrito, aunque no se haya guardado: primero en inglés. Sale cada idioma en el que se escribió algo,
// y lo que falta en uno se muestra en el otro, como en el blog.
export function postPreview(data) {
    const written = (lang) => Boolean(data[`title_${lang}`] || data[`excerpt_${lang}`] || data[`body_${lang}`]);
    const version = (label, lang, other) => {
        const [title, excerpt, body] = ['title', 'excerpt', 'body'].map((name) => data[`${name}_${lang}`] || data[`${name}_${other}`]);
        return `<article lang="${lang}"><p class="adm-muted adm-small">${label}</p><h3>${esc(title)}</h3><p><strong>${esc(excerpt)}</strong></p>${parseBody(body).map(([heading, blocks]) => `${heading ? `<h4>${esc(heading)}</h4>` : ''}${blocks.map(previewBlock).join('')}`).join('')}</article>`;
    };
    const [english, spanish] = [written('en'), written('es')];
    return `<img src="./media/${esc(data.image)}.jpg" alt="">${english || !spanish ? version(tr('Inglés', 'English'), 'en', 'es') : ''}${spanish ? version(tr('Español', 'Spanish'), 'es', 'en') : ''}`;
}

// Herramienta «Insertar imagen»: sus campos no tienen name, así que no se guardan con el artículo; solo
// escriben una línea «[imagen: nombre | pie]» («[image: …]» en el texto en inglés) en el texto (ver parseBody en site/js/posts.js).
const insertImage = (images) => `<div class="adm-field wide adm-insert-image"><span id="insert-image-title">${tr('Insertar una imagen en el texto', 'Insert an image into the text')}</span>
    <div class="adm-insert-row" role="group" aria-labelledby="insert-image-title">
        <select data-image-name aria-label="${tr('Imagen', 'Image')}">${images.map((image) => image.name ?? image).map((name) => [name, imageLabel(name)]).sort((a, b) => a[1].localeCompare(b[1], locale())).map(([name, label]) => `<option value="${esc(name)}">${esc(label)}</option>`).join('')}</select>
        <input data-image-caption type="text" maxlength="200" placeholder="${tr('Pie de foto (opcional)', 'Caption (optional)')}" aria-label="${tr('Pie de foto (opcional)', 'Caption (optional)')}">
        <button class="adm-btn ghost sm" type="button" data-insert-image>${tr('Insertar imagen', 'Insert image')}</button>
    </div>
    <small>${tr('Se agrega como un párrafo aparte donde está el cursor, en el texto en español o en inglés (el último en que escribiste). Sube imágenes nuevas en «Imágenes, videos y logos».', 'It is added as a separate paragraph where the cursor is, in the English or Spanish text (the last one you typed in). Upload new images in “Images, videos and logos”.')}</small></div>`;

// Línea que representa una imagen en el texto. El pie no puede tener saltos de línea. `mark`: «image» en el texto en inglés;
// el blog lee las dos.
export function imageLine(name, caption = '', mark = 'imagen') {
    const text = String(caption).replace(/\s+/g, ' ').trim();
    return `[${mark}: ${name}${text ? ` | ${text}` : ''}]`;
}

// Inserta `line` como un párrafo aparte (con líneas en blanco alrededor) en la posición `at` del texto.
// Devuelve el texto nuevo y dónde queda el cursor.
export function insertParagraph(text, at, line) {
    const before = text.slice(0, at).replace(/[ \t]*\n*$/, '');
    const after = text.slice(at).replace(/^[ \t]*\n*/, '');
    const head = before ? `${before}\n\n` : '';
    return { text: `${head}${line}${after ? `\n\n${after}` : '\n'}`, cursor: head.length + line.length };
}
