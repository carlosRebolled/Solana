// Vistas del blog: lista de artículos y formulario para escribir uno.
import { esc, day } from '../core/format.js';
import { field, select, formFoot, head, empty, slugAttrs, listSearch } from '../core/html.js';
import { parseBody } from '../../js/posts.js';
import { imagePicker } from './media.js';

export const POST_TOPICS = [['campo', 'Trabajo de campo'], ['biodiversidad', 'Biodiversidad'], ['educacion', 'Educación']];
const POST_STATUS = { draft: ['Borrador', ''], published: ['Publicado', 'ok'] };
const topicName = (key) => POST_TOPICS.find(([value]) => value === key)?.[1] ?? key;
const statusBadge = (key) => `<span class="adm-badge ${POST_STATUS[key]?.[1] ?? ''}">${esc(POST_STATUS[key]?.[0] ?? key)}</span>`;

// `me` es quien está conectado: un colaborador solo ve «Borrar» en sus propios artículos. `demo`: versión de
// demostración, donde los artículos nuevos no llegan al blog.
export function blogPage({ posts, me, demo = false }) {
    const canDelete = (post) => me.role === 'admin' || post.author_id === me.id;
    return `${head('Blog', demo ? 'Demostración: los artículos que escribas aquí se guardan en este navegador y no salen en el blog del sitio.' : 'Artículos del blog del sitio. Solo se muestran los publicados; los borradores quedan aquí hasta que los publiques.', '<button class="adm-btn" type="button" id="new-post">Nuevo artículo</button>')}
        ${listSearch('Buscar artículo', posts.length)}<section class="adm-card"><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Artículo</th><th>Tema</th><th>Estado</th><th>Autor</th><th>Publicado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${posts.length ? posts.map((post) => `<tr data-post="${esc(post.id)}">
            <td data-label="Artículo"><strong>${esc(post.title_es)}</strong><br><span class="adm-muted adm-small">${esc(post.id)}</span></td>
            <td data-label="Tema">${esc(topicName(post.topic))}</td>
            <td data-label="Estado">${statusBadge(post.status)}</td>
            <td data-label="Autor">${esc(post.author_name ?? '—')}</td>
            <td data-label="Publicado">${post.published_at ? day(post.published_at) : '—'}</td>
            <td data-label="Acciones"><div class="adm-actions">${post.status === 'published' && post.on_site !== false ? `<a class="adm-btn ghost sm" href="./articulo.html?post=${encodeURIComponent(post.id)}" target="_blank" rel="noopener">Ver</a>` : ''}<button class="adm-btn ghost sm" type="button" data-edit>Editar</button>${canDelete(post) ? '<button class="adm-btn danger sm" type="button" data-delete>Borrar</button>' : ''}</div></td>
        </tr>`).join('') : empty('Todavía no hay artículos. Usa «Nuevo artículo» para escribir el primero.', 6)}
        </tbody></table></div></section>`;
}

const bodyHelp = 'Separa los párrafos con una línea en blanco. Empieza la línea con «## » para un subtítulo, con «- » para una lista, con «1. » para pasos numerados o con «> » para un consejo destacado. Para poner una imagen, usa «Insertar imagen». Con 3 subtítulos o más, el artículo muestra un índice. No se admite HTML: se muestra tal cual.';

export const postForm = (post, { images, courses, logos = [] }) => `<form novalidate><h2>${post ? 'Editar artículo' : 'Nuevo artículo'}</h2><div class="adm-form">
    ${post ? '' : field('id', 'Identificador (dirección del artículo)', '', { required: true, attrs: `${slugAttrs} autofocus`, help: 'Minúsculas, números y guiones. Por ejemplo: como-preparar-una-salida. No se puede cambiar después.' })}
    ${select('status', 'Estado', [['draft', 'Borrador (no se ve en el sitio)'], ['published', 'Publicado']], post?.status ?? 'draft')}
    ${select('topic', 'Tema', POST_TOPICS, post?.topic ?? 'educacion')}
    ${imagePicker('image', 'Imagen de portada', images, post?.image ?? 'field', { wide: true, logos })}
    ${field('image_alt_es', 'Qué se ve en la portada (español)', post?.image_alt_es, { attrs: 'maxlength="200"', help: 'Opcional. Lo leen en voz alta los lectores de pantalla. Por ejemplo: Estudiantes miden la pendiente de un sendero.' })}${field('image_alt_en', 'Qué se ve en la portada (inglés)', post?.image_alt_en, { attrs: 'maxlength="200"' })}
    ${select('course_id', 'Curso relacionado', [['', 'Ninguno'], ...courses.map((course) => [course.id, course.title_es])], post?.course_id ?? '')}
    ${field('title_es', 'Título (español)', post?.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}
    ${field('excerpt_es', 'Resumen (español)', post?.excerpt_es, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"', help: 'Una o dos frases que se ven en la tarjeta del artículo.' })}
    ${field('body_es', 'Texto (español)', post?.body_es, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="12"', help: bodyHelp })}
    ${insertImage(images)}
    ${field('title_en', 'Título (inglés)', post?.title_en, { wide: true, attrs: 'maxlength="160"', help: 'Opcional. Si lo dejas vacío, en inglés se muestra el texto en español.' })}
    ${field('excerpt_en', 'Resumen (inglés)', post?.excerpt_en, { type: 'textarea', wide: true, attrs: 'maxlength="400" rows="2"' })}
    ${field('body_en', 'Texto (inglés)', post?.body_en, { type: 'textarea', wide: true, attrs: 'maxlength="20000" rows="8"' })}
    ${field('sources', 'Fuentes', post?.sources, { type: 'textarea', wide: true, attrs: 'maxlength="4000" rows="3"', help: 'Opcional. Una por línea; puedes agregar la dirección de la página, por ejemplo: Instituto Ejemplo, Guía de senderos https://www.ejemplo.org/guia' })}
    ${field('seo_title_es', 'Título para buscadores (español)', post?.seo_title_es, { attrs: 'maxlength="70"', help: 'Opcional, hasta 70 letras. Es el título que muestra Google. Vacío: se usa el del artículo.' })}${field('seo_title_en', 'Título para buscadores (inglés)', post?.seo_title_en, { attrs: 'maxlength="70"' })}
    ${field('seo_description_es', 'Descripción para buscadores (español)', post?.seo_description_es, { type: 'textarea', attrs: 'maxlength="170" rows="3"', help: 'Opcional, hasta 170 letras. Vacío: se usa el resumen.' })}${field('seo_description_en', 'Descripción para buscadores (inglés)', post?.seo_description_en, { type: 'textarea', attrs: 'maxlength="170" rows="3"' })}
    <div class="wide"><button class="adm-btn ghost" type="button" data-preview aria-expanded="false" aria-controls="post-preview">Ver cómo queda</button><div class="adm-preview" id="post-preview" hidden></div></div>
    </div>${formFoot()}</form>`;

// Un bloque del texto (ver parseBody en site/js/posts.js) con el mismo formato que en el blog.
function previewBlock(block) {
    if (typeof block === 'string') return `<p>${esc(block)}</p>`;
    if (block.note !== undefined) return `<p class="adm-preview-note">${esc(block.note)}</p>`;
    if (block.image !== undefined) return `<figure><img src="./media/${esc(block.image)}.jpg" alt="">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
    const tag = block.list === 'ol' ? 'ol' : 'ul';
    return `<${tag}>${block.items.map((item) => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
}

// Vista previa con lo que está escrito, aunque no se haya guardado. En inglés, lo vacío se muestra en español, como en el blog.
export function postPreview(data) {
    const version = (label, lang, title, excerpt, body) => `<article lang="${lang}"><p class="adm-muted adm-small">${label}</p><h3>${esc(title)}</h3><p><strong>${esc(excerpt)}</strong></p>${parseBody(body).map(([heading, blocks]) => `${heading ? `<h4>${esc(heading)}</h4>` : ''}${blocks.map(previewBlock).join('')}`).join('')}</article>`;
    const english = data.title_en || data.excerpt_en || data.body_en;
    return `<img src="./media/${esc(data.image)}.jpg" alt="">${version('Español', 'es', data.title_es, data.excerpt_es, data.body_es)}${english ? version('Inglés', 'en', data.title_en || data.title_es, data.excerpt_en || data.excerpt_es, data.body_en || data.body_es) : ''}`;
}

// Herramienta «Insertar imagen»: sus campos no tienen name, así que no se guardan con el artículo; solo
// escriben una línea «[imagen: nombre | pie]» en el texto (ver parseBody en site/js/posts.js).
const insertImage = (images) => `<div class="adm-field wide adm-insert-image"><span id="insert-image-title">Insertar una imagen en el texto</span>
    <div class="adm-insert-row" role="group" aria-labelledby="insert-image-title">
        <select data-image-name aria-label="Imagen">${images.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select>
        <input data-image-caption type="text" maxlength="200" placeholder="Pie de foto (opcional)" aria-label="Pie de foto (opcional)">
        <button class="adm-btn ghost sm" type="button" data-insert-image>Insertar imagen</button>
    </div>
    <small>Se agrega como un párrafo aparte donde está el cursor, en el texto en español o en inglés (el último en que escribiste). Sube imágenes nuevas en «Imágenes y videos».</small></div>`;

// Línea que representa una imagen en el texto. El pie no puede tener saltos de línea.
export function imageLine(name, caption = '') {
    const text = String(caption).replace(/\s+/g, ' ').trim();
    return `[imagen: ${name}${text ? ` | ${text}` : ''}]`;
}

// Inserta `line` como un párrafo aparte (con líneas en blanco alrededor) en la posición `at` del texto.
// Devuelve el texto nuevo y dónde queda el cursor.
export function insertParagraph(text, at, line) {
    const before = text.slice(0, at).replace(/[ \t]*\n*$/, '');
    const after = text.slice(at).replace(/^[ \t]*\n*/, '');
    const head = before ? `${before}\n\n` : '';
    return { text: `${head}${line}${after ? `\n\n${after}` : '\n'}`, cursor: head.length + line.length };
}
