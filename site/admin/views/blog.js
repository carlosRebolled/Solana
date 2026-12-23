// Vistas del blog: lista de artículos y formulario para escribir uno.
import { esc, day, pill } from '../core/format.js';
import { field, select, formFoot, head, empty, noMatches, rowMenu, slugAttrs } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl } from '../core/filters.js';
import { parseBody } from '../../js/posts.js';
import { imagePicker } from './media.js';
import { imageLabel } from '../core/site-media.js';
import { MISSING } from '../core/course-missing.js';
import { tr, inLang, locale } from '../core/language.js';

export const POST_TOPICS = [['campo', tr('Trabajo de campo', 'Fieldwork')], ['biodiversidad', tr('Biodiversidad', 'Biodiversity')], ['educacion', tr('Educación', 'Education')]];
const POST_STATUS = { draft: [tr('Borrador', 'Draft'), ''], published: [tr('Publicado', 'Published'), 'ok'] };
const topicName = (key) => POST_TOPICS.find(([value]) => value === key)?.[1] ?? key;
const statusBadge = (key) => pill(POST_STATUS[key]?.[0] ?? key, POST_STATUS[key]?.[1]);

export const POST_FILTERS = ['estado', 'tema', 'autor', 'falta', 'orden', 'q'];
const ORDERS = [['', tr('Fecha de publicación', 'Publication date')], ['cambio', tr('Último cambio', 'Last change')], ['titulo', tr('Título', 'Title')]];
const SORTS = { cambio: (a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')), titulo: (a, b) => inLang(a).localeCompare(inLang(b), locale()) };
// Hay que revisar la traducción: al artículo le falta el título o el texto en un idioma (lo dice el servidor: missing_en y
// missing_es) o el título es igual en los dos, porque al guardar el que falta copia al otro.
const untranslated = (post) => Boolean(post.missing_en || post.missing_es || (post.title_en && post.title_en === post.title_es));
const postsShown = (posts, { estado, tema, autor, falta }, me) => posts.filter((post) => (!estado || post.status === estado) && (!tema || post.topic === tema) && (!autor || post.author_id === (autor === 'yo' ? me.id : autor)) && (falta !== 'ingles' || untranslated(post)));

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
            <td class="is-main" data-label="${tr('Artículo', 'Post')}"><strong>${esc(inLang(post))}</strong><br><span class="adm-muted adm-small">${esc(post.id)}</span></td>
            <td class="is-state" data-label="${tr('Estado', 'Status')}">${statusBadge(post.status)}${untranslated(post) ? ` <span title="${tr('Falta el título o el texto en un idioma, o el título es igual en los dos. Lo que falta se ve en el otro idioma.', 'The title or the text is missing in one language, or the title is the same in both. Whatever is missing is shown in the other language.')}">${pill(MISSING.ingles, 'warn')}</span>` : ''}</td>
            <td data-label="${tr('Tema', 'Topic')}">${esc(topicName(post.topic))}</td>
            <td data-label="${tr('Autor', 'Author')}">${post.author_name ? esc(post.author_name) : none}</td>
            <td data-label="${tr('Publicado', 'Published')}">${post.published_at ? `<span class="nowrap">${day(post.published_at)}</span>` : none}</td>
            <td data-label="${tr('Editado', 'Edited')}">${post.updated_at ? `<span class="nowrap">${day(post.updated_at)}</span>` : none}</td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${post.status === 'published' && post.on_site !== false ? `<a class="adm-btn ghost sm" href="./articulo.html?post=${encodeURIComponent(post.id)}" target="_blank" rel="noopener" aria-label="${tr(`Ver «${esc(inLang(post))}» en el sitio`, `View “${esc(inLang(post))}” on the site`)}">${tr('Ver', 'View')}</a>` : ''}<button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr(`Editar «${esc(inLang(post))}»`, `Edit “${esc(inLang(post))}”`)}">${tr('Editar', 'Edit')}</button>${canDelete(post) ? rowMenu(`articulo-${post.id}`, inLang(post), `<button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar el artículo', 'Delete the post')}</button>`) : ''}</div></td>
        </tr>`;
    return `${head('Blog', demo ? tr('Demostración: los artículos que escribas aquí se guardan en este navegador y no salen en el blog del sitio.', 'Demo: the posts you write here are saved in this browser and don’t appear on the site’s blog.') : tr('Artículos del blog del sitio. Solo se muestran los publicados; los borradores quedan aquí hasta que los publiques.', 'Posts on the site’s blog. Only published ones are shown; drafts stay here until you publish them.'), `<button class="adm-btn" type="button" id="new-post">${tr('Nuevo artículo', 'New post')}</button>`)}
        ${filterBar({ label: tr('Buscar artículo', 'Search posts'), hint: tr('Título, tema o autor', 'Title, topic or author'), q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: [['', tr('Todos', 'All')], ['published', tr('Publicados', 'Published')], ['draft', tr('Borradores', 'Drafts')]].map(([key, text]) => ({ href: listUrl('blog', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${filterSelect('tema', tr('Tema', 'Topic'), [['', tr('Todos', 'All')], ...POST_TOPICS.map(([key, text]) => [key, `${text} (${count({ tema: key })})`])], filters.tema)}${filterSelect('autor', tr('Autor', 'Author'), [['', tr('Todos', 'All')], ['yo', `${tr('Míos', 'Mine')} (${count({ autor: 'yo' })})`], ...authors], filters.autor)}${filterSelect('falta', tr('Traducción', 'Translation'), [['', tr('Todos', 'All')], ['ingles', `${MISSING.ingles} (${count({ falta: 'ingles' })})`]], filters.falta)}${filterSelect('orden', tr('Orden', 'Sort by'), ORDERS, filters.orden)}` })}
        ${filterSummary({ section: 'blog', filters, total: list.length, one: tr('artículo', 'post'), many: tr('artículos', 'posts'), live: true, labels: { tema: (value) => `${tr('Tema', 'Topic')}: ${topicName(value)}`, autor: (value) => (value === 'yo' ? tr('Míos', 'Mine') : `${tr('Autor', 'Author')}: ${authors.find(([id]) => id === value)?.[1] ?? value}`), falta: MISSING.ingles } })}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Artículo', 'Post')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Tema', 'Topic')}</th><th>${tr('Autor', 'Author')}</th><th>${tr('Publicado', 'Published')}</th><th>${tr('Editado', 'Edited')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(7, '#/blog') : empty(tr('Todavía no hay artículos. Usa «Nuevo artículo» para escribir el primero.', 'There are no posts yet. Use “New post” to write the first one.'), 7, { name: 'blog' })}
        </tbody></table></div>`;
}

const bodyHelp = tr('Separa los párrafos con una línea en blanco. Empieza la línea con «## » para un subtítulo, con «- » para una lista, con «1. » para pasos numerados o con «> » para un consejo destacado. Para poner una imagen, usa «Insertar imagen». Con 3 subtítulos o más, el artículo muestra un índice. No se admite HTML: se muestra tal cual.', 'Leave a blank line between paragraphs. Start a line with “## ” for a subheading, “- ” for a list, “1. ” for numbered steps or “> ” for a highlighted tip. To add an image, use “Insert image”. With 3 or more subheadings, the post shows a table of contents. HTML isn’t supported: it is shown as plain text.');

// `other`: nombre de quien lo escribió, si es de otra persona.
export const postForm = (post, { images, courses, logos = [], other = '' }) => `<form novalidate><h2>${post ? tr('Editar artículo', 'Edit post') : tr('Nuevo artículo', 'New post')}</h2>${other ? `<p class="adm-note">${tr(`Este artículo lo escribió ${esc(other)}. Si lo guardas, cambias su texto.`, `This post was written by ${esc(other)}. If you save it, you change their text.`)}</p>` : ''}<div class="adm-form">
    ${post ? '' : field('id', tr('Identificador (dirección del artículo)', 'ID (the post’s address)'), '', { required: true, attrs: `${slugAttrs} autofocus`, help: tr('Minúsculas, números y guiones. Por ejemplo: como-preparar-una-salida. No se puede cambiar después.', 'Lowercase letters, numbers and hyphens. For example: how-to-plan-a-field-trip. It can’t be changed later.') })}
    ${select('status', tr('Estado', 'Status'), [['draft', tr('Borrador (no se ve en el sitio)', 'Draft (not shown on the site)')], ['published', tr('Publicado', 'Published')]], post?.status ?? 'draft')}
    ${select('topic', tr('Tema', 'Topic'), POST_TOPICS, post?.topic ?? 'educacion')}
    ${imagePicker('image', tr('Imagen de portada', 'Cover image'), images, post?.image ?? 'field', { wide: true, logos, large: true })}
    ${field('image_alt_en', tr('Qué se ve en la portada (inglés)', 'What the cover shows (English)'), post?.image_alt_en, { attrs: 'maxlength="200"', help: tr('Opcional. Lo leen en voz alta los lectores de pantalla. Por ejemplo: Estudiantes miden la pendiente de un sendero.', 'Optional. Screen readers read it aloud. For example: Students measuring the slope of a trail.') })}${field('image_alt_es', tr('Qué se ve en la portada (español)', 'What the cover shows (Spanish)'), post?.image_alt_es, { attrs: 'maxlength="200"' })}
    ${select('course_id', tr('Curso relacionado', 'Related course'), [['', tr('Ninguno', 'None')], ...courses.map((course) => [course.id, inLang(course)])], post?.course_id ?? '')}
    ${field('title_en', tr('Título (inglés)', 'Title (English)'), post?.title_en, { required: true, wide: true, attrs: 'maxlength="160"' })}
    ${field('excerpt_en', tr('Resumen (inglés)', 'Summary (English)'), post?.excerpt_en, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"', help: tr('Una o dos frases que se ven en la tarjeta del artículo.', 'One or two sentences shown on the post’s card.') })}
    ${field('body_en', tr('Texto (inglés)', 'Text (English)'), post?.body_en, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="12"', help: bodyHelp })}
    ${insertImage(images)}
    ${field('title_es', tr('Título (español)', 'Title (Spanish)'), post?.title_es, { wide: true, attrs: 'maxlength="160"', help: tr('Opcional. Si lo dejas vacío, en español se muestra el texto en inglés.', 'Optional. If you leave it empty, the Spanish version shows the English text.') })}
    ${field('excerpt_es', tr('Resumen (español)', 'Summary (Spanish)'), post?.excerpt_es, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"' })}
    ${field('body_es', tr('Texto (español)', 'Text (Spanish)'), post?.body_es, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="8"' })}
    ${field('sources', tr('Fuentes', 'Sources'), post?.sources, { type: 'textarea', wide: true, attrs: 'maxlength="4000" rows="3"', help: tr('Opcional. Una por línea; puedes agregar la dirección de la página, por ejemplo: Instituto Ejemplo, Guía de senderos https://www.ejemplo.org/guia', 'Optional. One per line; you can add the page’s address, for example: Example Institute, Trail guide https://www.example.org/guide') })}
    ${field('seo_title_en', tr('Título para buscadores (inglés)', 'Title for search engines (English)'), post?.seo_title_en, { attrs: 'maxlength="70"', help: tr('Opcional, hasta 70 letras. Es el título que muestra Google. Vacío: se usa el del artículo.', 'Optional, up to 70 characters. It is the title Google shows. Empty: the post’s title is used.') })}${field('seo_title_es', tr('Título para buscadores (español)', 'Title for search engines (Spanish)'), post?.seo_title_es, { attrs: 'maxlength="70"' })}
    ${field('seo_description_en', tr('Descripción para buscadores (inglés)', 'Description for search engines (English)'), post?.seo_description_en, { type: 'textarea', attrs: 'maxlength="170" rows="3"', help: tr('Opcional, hasta 170 letras. Vacío: se usa el resumen.', 'Optional, up to 170 characters. Empty: the summary is used.') })}${field('seo_description_es', tr('Descripción para buscadores (español)', 'Description for search engines (Spanish)'), post?.seo_description_es, { type: 'textarea', attrs: 'maxlength="170" rows="3"' })}
    <div class="wide"><button class="adm-btn ghost" type="button" data-preview aria-expanded="false" aria-controls="post-preview">${tr('Ver cómo queda', 'Preview')}</button><div class="adm-preview" id="post-preview" hidden></div></div>
    </div>${formFoot()}</form>`;

// Un bloque del texto (ver parseBody en site/js/posts.js) con el mismo formato que en el blog.
function previewBlock(block) {
    if (typeof block === 'string') return `<p>${esc(block)}</p>`;
    if (block.note !== undefined) return `<p class="adm-preview-note">${esc(block.note)}</p>`;
    if (block.image !== undefined) return `<figure><img src="./media/${esc(block.image)}.jpg" alt="">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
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
    <small>${tr('Se agrega como un párrafo aparte donde está el cursor, en el texto en español o en inglés (el último en que escribiste). Sube imágenes nuevas en «Imágenes y videos».', 'It is added as a separate paragraph where the cursor is, in the English or Spanish text (the last one you typed in). Upload new images in “Images, videos and logos”.')}</small></div>`;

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
