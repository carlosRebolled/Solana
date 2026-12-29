// Vistas de «Imágenes, videos y logos»: carpetas a la izquierda (con «Nueva carpeta» y su botón para
// borrarlas), búsqueda y orden arriba, y los archivos en tarjetas (imágenes y logos, cada una con la
// lista de carpetas) o en tabla (videos). Funciones puras: todo texto se escapa.
import { adminAddress } from '../../js/addresses.js';
import { esc, day, fileSize, plural } from '../core/format.js';
import { field, formFoot, head, rowMenu, slugAttrs } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, moreFilters, searchLabel } from '../core/filters.js';
import { folderLabel, imageLabel, mediaThumb, sitePlace, siteTitle } from '../core/site-media.js';
import { matchesText } from '../core/text.js';
import { tr, named, locale } from '../core/language.js';
import { thumbUrl } from '../../js/photos.js';

// Valor de «carpeta» para ver solo lo que no está en ninguna (una carpeta real no empieza con «(»).
export const NO_FOLDER = '(ninguna)';
// Valor de la opción «+ Nueva carpeta…» en las listas de carpetas.
export const NEW_FOLDER = '(nueva)';
const NO_FOLDER_NAME = tr('Sin carpeta', 'No folder');

const SORTS = [['recientes', tr('Más recientes', 'Newest first')], ['antiguos', tr('Más antiguos', 'Oldest first')], ['nombre', tr('Nombre (A–Z)', 'Name (A–Z)')], ['peso', tr('Más pesados', 'Largest first')]];

// Sección del menú, pestaña y palabras de cada tipo de archivo.
const KINDS = {
    image: { route: 'archivos', tab: 'imagenes', one: tr('imagen', 'image'), many: tr('imágenes', 'images'), all: tr('Todas las imágenes', 'All images'), seeAll: tr('Ver todas las imágenes', 'View all images'), pick: 'las', upload: tr('Subir imagen', 'Upload image') },
    video: { route: 'archivos', tab: 'videos', one: 'video', many: 'videos', all: tr('Todos los videos', 'All videos'), seeAll: tr('Ver todos los videos', 'View all videos'), pick: 'los', upload: '' },
    logo: { route: 'archivos', tab: 'logos', one: 'logo', many: 'logos', all: tr('Todos los logos', 'All logos'), seeAll: tr('Ver todos los logos', 'View all logos'), pick: 'los', upload: tr('Subir logo', 'Upload logo') }
};

const fileName = (item) => item.key.split('/').pop();
// Lo que vino con el sitio llega como «Del sitio: field.jpg» (la demostración puede mandarlo ya en inglés).
const ORIGINAL = /^(Del sitio|From the site): /;
const originalName = (item) => item.original_name?.replace(ORIGINAL, tr('Del sitio: ', 'From the site: '));
const coverOf = (title) => tr(`Portada de «${title}»`, `Cover: ${title}`);
const USE_TITLES = { course: coverOf, school: coverOf, post: coverOf, icon: (title) => tr(`Ícono de «${title}»`, `School icon: ${title}`), body: (title) => tr(`Imagen de «${title}»`, `Image in the post: ${title}`) };
// «bosque-nuboso.jpg» → «Bosque nuboso».
const readable = (file) => { const text = file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(); return text ? text[0].toUpperCase() + text.slice(1) : file; };

// Nombre para personas: el título de la clase de un video, el de un archivo del sitio, lo que ilustra si se usa en algo o, si no,
// su nombre de archivo escrito como se lee.
export function mediaName(item) {
    if (item.section === 'video') return named(item, 'lesson_title') || originalName(item) || fileName(item);
    const title = siteTitle(item.key, item.replaced);
    const [use] = item.uses ?? [];
    return title || (use ? USE_TITLES[use.kind](named(use)) : readable(fileName(item)));
}

// Dónde se ve, en palabras: [texto, enlace del panel o '']. Lo primero es lo fijo del sitio.
const USE_LINKS = { course: ({ id }) => `#/courses/${encodeURIComponent(id)}?section=cover`, school: () => '#/schools', icon: () => '#/schools', post: ({ id }) => `#/blog?edit=${encodeURIComponent(id)}`, body: ({ id }) => `#/blog?edit=${encodeURIComponent(id)}` };
const USE_NAMES = {
    course: (title) => tr(`Curso «${title}»`, `Course “${title}”`), school: (title) => tr(`Escuela «${title}»`, `School “${title}”`), icon: (title) => tr(`Ícono de la escuela «${title}»`, `Icon of the school “${title}”`),
    post: (title) => tr(`Artículo «${title}»`, `Post “${title}”`), body: (title) => tr(`Dentro del artículo «${title}»`, `Inside the post “${title}”`)
};
export const usesText = (item) => [...(item.site && sitePlace(item.key) ? [[sitePlace(item.key), '']] : []), ...(item.uses ?? []).map((use) => [USE_NAMES[use.kind](named(use)), USE_LINKS[use.kind](use)])];
const isUsed = (item) => item.section === 'video' || usesText(item).length > 0;

// Dirección de la lista con sus filtros (#/media?type=videos|logos&folder=…&use=…&origin=…&q=…&sort=…).
export function mediaHref(section, { folder = '', q = '', sort = '', use = '', origin = '' } = {}) {
    const kind = KINDS[section];
    const params = new URLSearchParams();
    if (kind.tab && kind.tab !== 'imagenes') params.set('tipo', kind.tab);
    if (folder) params.set('carpeta', folder);
    if (use) params.set('uso', use);
    if (origin) params.set('origen', origin);
    if (q) params.set('q', q);
    if (sort && sort !== 'recientes') params.set('orden', sort);
    const text = params.toString();
    return adminAddress(`#/${kind.route}${text ? `?${text}` : ''}`);
}

// Carpetas de una sección con cuántos archivos tiene cada una, en orden alfabético. `saved`: las
// carpetas guardadas en el servidor ({ section, name }), que aparecen aunque estén vacías.
export function foldersOf(media, section, saved = []) {
    const counts = new Map(saved.filter((folder) => folder.section === section).map((folder) => [folder.name, 0]));
    for (const item of media) if (item.section === section && item.folder) counts.set(item.folder, (counts.get(item.folder) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b, locale())).map(([name, count]) => ({ name, count }));
}

const USES = [['', tr('Todos', 'All')], ['si', tr('Se usan', 'In use')], ['no', tr('Sin usar', 'Not in use')]];
const ORIGINS = [['', tr('Todos', 'All')], ['subidos', tr('Subidos en el panel', 'Uploaded in the panel')], ['reemplazados', tr('Del sitio, ya cambiados', 'From the site, replaced')], ['sitio', tr('Del sitio, sin cambiar', 'From the site, unchanged')]];
const originOf = (item) => (!item.site ? 'subidos' : item.replaced ? 'reemplazados' : 'sitio');

// Archivos de la sección que cumplen los filtros y la búsqueda, en el orden pedido.
export function filterMedia(media, { section, folder = '', q = '', sort = 'recientes', use = '', origin = '' }) {
    const list = media.filter((item) => item.section === section
        && (!folder || (folder === NO_FOLDER ? !item.folder : item.folder === folder))
        && (!use || isUsed(item) === (use === 'si')) && (!origin || originOf(item) === origin)
        && matchesText([mediaName(item), item.key, item.original_name, item.folder, folderLabel(item.folder), item.course_title, named(item, 'course_title'), ...usesText(item).map(([text]) => text)].filter(Boolean).join(' '), q));
    const compare = {
        recientes: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
        antiguos: (a, b) => String(a.created_at).localeCompare(String(b.created_at)),
        nombre: (a, b) => mediaName(a).localeCompare(mediaName(b), locale()),
        peso: (a, b) => (b.size ?? 0) - (a.size ?? 0)
    }[sort] ?? (() => 0);
    return list.sort(compare);
}

const folderAnchor = (section, filters, value, label, count) => `<a href="${esc(mediaHref(section, { ...filters, folder: value }))}" ${filters.folder === value ? 'aria-current="true"' : ''}><span>${esc(label)}</span><span class="adm-count-soft">${count}</span></a>`;
function deleteFolderButton(name, { label = '×', className = 'adm-folder-delete' } = {}) {
    const text = esc(tr(`Borrar la carpeta «${folderLabel(name)}»`, `Delete the folder “${folderLabel(name)}”`));
    return `<button class="${className}" type="button" data-folder-delete="${esc(name)}" aria-label="${text}" title="${text}">${label}</button>`;
}

// Columna de carpetas: «Todas», cada carpeta y «Sin carpeta» (si hay). En Imágenes y Logos se crean
// con «+ Nueva carpeta» y cada una tiene su botón para borrarla. Los videos se agrupan solos por curso.
function folderNav(media, section, filters, saved) {
    const own = media.filter((item) => item.section === section);
    const loose = own.filter((item) => !item.folder).length;
    const editable = section !== 'video';
    // La carpeta de un video es su curso, así que se lee en el idioma del panel.
    const labelOf = (name) => (editable ? folderLabel(name) : named(own.find((item) => item.folder === name), 'course_title') || name);
    const folders = foldersOf(media, section, saved).map((folder) => ({ ...folder, label: labelOf(folder.name) })).sort((a, b) => a.label.localeCompare(b.label, locale()));
    const row = (folder) => `<li class="adm-folder-row">${folderAnchor(section, filters, folder.name, folder.label, folder.count)}${editable ? deleteFolderButton(folder.name) : ''}</li>`;
    return `<nav class="adm-folders" aria-label="${tr('Carpetas', 'Folders')}"><div class="adm-folders-head"><h2 class="adm-label">${editable ? tr('Carpetas', 'Folders') : tr('Por curso', 'By course')}</h2>${editable ? `<button class="adm-btn ghost sm" type="button" data-folder-new>+ ${tr('Nueva carpeta', 'New folder')}</button>` : ''}</div><ul>
        <li>${folderAnchor(section, filters, '', tr('Todas', 'All'), own.length)}</li>
        ${folders.map(row).join('')}
        ${loose ? `<li>${folderAnchor(section, filters, NO_FOLDER, editable ? NO_FOLDER_NAME : tr('Sin clase', 'No lesson'), loose)}</li>` : ''}
    </ul>${editable ? `<p class="adm-muted adm-small">${tr('Al borrar una carpeta, sus archivos no se borran: quedan en «Sin carpeta».', 'When you delete a folder, its files are not deleted: they move to “No folder”.')}</p>` : `<p class="adm-muted adm-small">${tr('Los videos se ordenan solos por el curso de su clase.', 'Videos are grouped automatically by their lesson’s course.')}</p>`}</nav>`;
}

// Lista de carpetas de un archivo: cambiarla lo mueve al momento; «+ Nueva carpeta…» crea una.
const folderSelect = (item, folders) => `<label class="adm-media-move"><span aria-hidden="true">${tr('Carpeta', 'Folder')}</span><select data-move aria-label="${esc(tr(`Carpeta de «${mediaName(item)}»`, `Folder for “${mediaName(item)}”`))}">
        <option value="" ${item.folder ? '' : 'selected'}>${NO_FOLDER_NAME}</option>
        ${folders.map((folder) => `<option value="${esc(folder.name)}" ${folder.name === item.folder ? 'selected' : ''}>${esc(folderLabel(folder.name))}</option>`).join('')}
        <option value="${NEW_FOLDER}">+ ${tr('Nueva carpeta…', 'New folder…')}</option>
    </select></label>`;

// Lo que vino con el sitio no se borra (alguna página se quedaría sin su imagen): se reemplaza, y si ya se
// reemplazó, se puede volver a la versión original.
export const restoreLabel = (item) => tr(item.section === 'logo' ? 'Volver al original' : 'Volver a la original', 'Restore original');
function removeButton(item) {
    if (!item.site) return `<button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar', 'Delete')}</button>`;
    if (item.replaced) return `<button class="adm-btn danger sm" type="button" data-restore>${restoreLabel(item)}</button>`;
    return `<button class="adm-btn danger sm" type="button" disabled>${tr('Borrar', 'Delete')}</button><p class="adm-menu-note">${tr('Viene con el sitio: se cambia con «Reemplazar».', 'It came with the site: use “Replace” to change it.')}</p>`;
}

// Una tarjeta: la foto, su nombre, dónde se ve y «Reemplazar». Lo demás va en el menú «⋯».
function card(item, folders) {
    const name = esc(mediaName(item));
    const uses = usesText(item);
    const link = ([text, href]) => (href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text));
    const visible = uses.length > 2 ? 1 : uses.length;
    const shown = uses.slice(0, visible).map(link).join(' · ');
    const more = uses.slice(visible).map(([text]) => text).join(' · ');
    const [date, by] = [day(item.created_at), esc(item.uploader)];
    const uploaded = by ? tr(`Subido el ${date} por ${by}.`, `Uploaded on ${date} by ${by}.`) : tr(`Subido el ${date}.`, `Uploaded on ${date}.`);
    const about = [uses.length > visible ? `${tr('Se ve en', 'Where it appears')}: ${uses.map(link).join(' · ')}` : '', uploaded, item.original_name ? `${tr('Archivo original', 'Original file')}: ${esc(item.original_name.replace(ORIGINAL, ''))}` : ''].filter(Boolean).join('<br>');
    return `<li class="adm-media-card" data-key="${esc(item.key)}">
    <a class="adm-media-thumb${item.section === 'logo' ? ' is-logo' : ''}" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener"><img src="${esc(mediaThumb(item))}" alt="" loading="lazy"><span class="sr-only">${tr(`Abrir ${name} (se abre en otra pestaña)`, `Open ${name} (opens in a new tab)`)}</span></a>
    <div class="adm-media-info"><strong>${name}</strong>
        <span class="adm-muted adm-small">${esc(fileName(item))}${item.site ? ` · ${item.replaced ? tr('Del sitio, ya cambiado', 'From the site, replaced') : tr('Del sitio', 'From the site')}` : ''}</span>
        <span class="adm-muted adm-small">${fileSize(item.size)} · ${item.folder ? esc(folderLabel(item.folder)) : NO_FOLDER_NAME}</span>
        <span class="adm-small adm-media-uses">${uses.length ? `<span class="sr-only">${tr('Se ve en', 'Where it appears')}: </span>${shown}${more ? ` <span title="${esc(more)}">${tr(`y en ${uses.length - visible} más`, `and ${uses.length - visible} more`)}<span class="sr-only">: ${esc(more)}</span></span>` : ''}` : tr('Sin usar', 'Not in use')}</span></div>
    <div class="adm-media-actions">
        <label class="adm-btn ghost sm">${tr('Reemplazar', 'Replace')}<input type="file" class="sr-only" accept="${item.section === 'logo' ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" data-replace aria-label="${tr(`Reemplazar «${name}»`, `Replace “${name}”`)}"></label>
        ${rowMenu(`archivo-${item.key.replace(/[^a-z0-9]+/gi, '-')}`, mediaName(item), `${folderSelect(item, folders)}<button class="adm-btn ghost sm" type="button" data-copy>${tr('Copiar enlace', 'Copy link')}</button>${removeButton(item)}<p class="adm-menu-note">${about}</p>`)}
    </div></li>`;
}

const videoRow = (item) => `<tr data-key="${esc(item.key)}"><td class="is-main" data-label="${tr('Clase', 'Lesson')}"><strong>${esc(mediaName(item))}</strong>${item.original_name ? `<br><span class="adm-muted adm-small">${esc(originalName(item))}</span>` : ''}</td>
    <td data-label="${tr('Curso', 'Course')}">${item.course_title ? esc(named(item, 'course_title')) : `<span class="adm-muted">${tr('Sin clase', 'No lesson')}</span>`}</td>
    <td class="num" data-label="${tr('Tamaño', 'Size')}">${item.size ? fileSize(item.size) : '—'}</td><td data-label="${tr('Subido', 'Uploaded')}">${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</td>
    <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${item.url ? `<a class="adm-btn ghost sm" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener" aria-label="${esc(tr(`Ver el video «${mediaName(item)}»`, `Watch the video “${mediaName(item)}”`))}">${tr('Ver', 'Watch')}</a>` : ''}${item.course_id ? `<a class="adm-btn ghost sm" href="#/courses/${esc(item.course_id)}?section=lessons">${tr('Cambiar en la clase', 'Change in the lesson')}</a>` : ''}</div></td></tr>`;

function results(list, section, filters, folders) {
    const kind = KINDS[section];
    const filtered = filters.folder || filters.q || filters.use || filters.origin;
    if (!list.length) {
        const inFolder = section !== 'video' && filters.folder && filters.folder !== NO_FOLDER && !filters.q && !filters.use && !filters.origin;
        const message = inFolder ? tr(`La carpeta «${esc(folderLabel(filters.folder))}» está vacía. Usa «Agregar ${kind.many} a esta carpeta» o elige la carpeta en el menú «⋯» de cada archivo.`, `The folder “${esc(folderLabel(filters.folder))}” is empty. Use “Add ${kind.many} to this folder” or choose the folder in each file’s “⋯” menu.`)
            : filtered ? tr(`No hay ${kind.many} con estos filtros.`, `No ${kind.many} match these filters.`) : section === 'video' ? tr('Todavía no se han subido videos. Se suben desde cada clase, en «Cursos y clases».', 'No videos have been uploaded yet. Upload them from each lesson, in “Courses and lessons”.') : tr(`Todavía no se han subido ${kind.many}.`, `No ${kind.many} have been uploaded yet.`);
        return `<p class="adm-empty adm-card">${message}${filtered ? ` <a class="adm-link" href="${esc(mediaHref(section))}">${kind.seeAll}</a>` : ''}</p>`;
    }
    if (section === 'video') return `<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Clase', 'Lesson')}</th><th>${tr('Curso', 'Course')}</th><th class="num">${tr('Tamaño', 'Size')}</th><th>${tr('Subido', 'Uploaded')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>${list.map(videoRow).join('')}</tbody></table></div>`;
    return `<ul class="adm-media-grid" id="media-list">${list.map((item) => card(item, folders)).join('')}</ul>`;
}

// Barra de la carpeta abierta: agregar archivos de otras carpetas de una vez, o borrarla.
const folderBar = (section, folder) => `<div class="adm-folder-bar"><h2>${esc(tr(`Carpeta «${folderLabel(folder)}»`, `Folder “${folderLabel(folder)}”`))}</h2><div class="adm-actions">
        <button class="adm-btn sm" type="button" data-folder-add>${tr(`Agregar ${KINDS[section].many} a esta carpeta`, `Add ${KINDS[section].many} to this folder`)}</button>
        ${deleteFolderButton(folder, { label: tr('Borrar carpeta', 'Delete folder'), className: 'adm-btn danger sm' })}
    </div></div>`;

// Página completa: pestañas Imágenes, Videos y Logos. `section`: image, video o logo. `filters`: { folder, q, sort, use, origin }.
// `folders`: carpetas guardadas en el servidor ({ section, name, count }), también las vacías. `hidden`: cuántos archivos
// más antiguos no caben en la lista.
export function mediaPage({ media, folders: saved = [], section, filters = {}, hidden = 0 }) {
    const kind = KINDS[section];
    const nameOf = (options, value) => options.find(([key]) => key === value)?.[1];
    const list = filterMedia(media, { section, ...filters });
    const folders = foldersOf(media, section, saved);
    const openFolder = section !== 'video' && filters.folder && filters.folder !== NO_FOLDER ? filters.folder : '';
    const subtitle = tr('Todo lo que usa el sitio: fotos de portada, videos de las clases y logos, incluidos los que vinieron con el sitio. Lo que reemplaces aquí cambia en todas las páginas.', 'Everything the site uses: cover photos, lesson videos and logos, including the ones that came with the site. Anything you replace here changes on every page.');
    const tabs = `<nav class="adm-tabs" aria-label="${tr('Tipo de archivo', 'File type')}">${[['image', tr('Imágenes', 'Images')], ['video', 'Videos'], ['logo', 'Logos']].map(([name, text]) => `<a href="${esc(mediaHref(name))}" ${name === section ? 'aria-current="page"' : ''}>${text} <span class="adm-count-soft">${media.filter((item) => item.section === name).length}</span></a>`).join('')}</nav>`;
    return `${head(tr('Imágenes, videos y logos', 'Images, videos and logos'), subtitle, kind.upload ? `<button class="adm-btn" type="button" id="media-upload">${kind.upload}</button>` : '')}
    ${tabs}
    ${hidden ? `<p class="adm-card" role="note">${tr(`Aquí se ven los archivos más recientes. No ${hidden === 1 ? 'sale' : 'salen'} en la lista ni en la búsqueda ${plural(hidden, 'archivo más antiguo, que sigue funcionando', 'archivos más antiguos, que siguen funcionando')} en el sitio.`, `These are the most recent files. The list and the search leave out ${plural(hidden, 'older file, which still works', 'older files, which still work')} on the site.`)}</p>` : ''}
    <div class="adm-media">
        ${folderNav(media, section, filters, saved)}
        <div class="adm-media-main">
            ${openFolder ? folderBar(section, openFolder) : ''}
            ${filterBar({ id: 'media-search', label: tr('Buscar', 'Search'), hint: section === 'video' ? tr('Clase, curso o archivo', 'Lesson, course or file') : tr('Nombre, carpeta o dónde se usa', 'Name, folder or where it’s used'), q: filters.q ?? '', hidden: { tipo: kind.tab === 'imagenes' ? '' : kind.tab, carpeta: filters.folder },
        selects: `${section === 'video' ? '' : filterSelect('uso', tr('Uso', 'Use'), USES, filters.use)}${filterSelect('orden', tr('Orden', 'Sort by'), SORTS, filters.sort || 'recientes')}`,
        more: section === 'video' ? '' : moreFilters({ origen: filters.origin }, ['origen'], filterSelect('origen', tr('Origen', 'Source'), ORIGINS, filters.origin)) })}
            ${filterSummary({ section: 'archivos', filters: { tipo: kind.tab === 'imagenes' ? '' : kind.tab, carpeta: filters.folder, uso: filters.use, origen: filters.origin, orden: filters.sort === 'recientes' ? '' : filters.sort, q: filters.q }, total: list.length, one: kind.one, many: kind.many,
        labels: { q: searchLabel, uso: (value) => nameOf(USES, value), origen: (value) => nameOf(ORIGINS, value) } })}
            ${results(list, section, filters, folders)}
        </div>
    </div>`;
}

// Carpeta al subir: se elige de la lista; con «+ Nueva carpeta…» aparece el campo para su nombre.
const folderChoice = (folders, value) => `<label class="adm-field wide"><span>${tr('Carpeta', 'Folder')}</span><select name="folder" data-folder-choice>
        <option value="" ${value ? '' : 'selected'}>${NO_FOLDER_NAME}</option>
        ${folders.map((folder) => `<option value="${esc(folder.name)}" ${folder.name === value ? 'selected' : ''}>${esc(folderLabel(folder.name))}</option>`).join('')}
        <option value="${NEW_FOLDER}">+ ${tr('Nueva carpeta…', 'New folder…')}</option>
    </select><small>${tr('Elige una carpeta de la lista o crea una nueva.', 'Choose a folder from the list or create a new one.')}</small></label>
    <div class="wide" data-new-folder-box hidden>${field('new_folder', tr('Nombre de la carpeta nueva', 'Name of the new folder'), '', { attrs: 'maxlength="40" autocomplete="off"', help: tr('Letras, números, espacios y guiones. Por ejemplo «Portadas de cursos».', 'Letters, numbers, spaces and hyphens. For example “Course covers”.') })}</div>`;

// Formulario para subir una imagen o un logo. `folder`: la carpeta que se está viendo, ya puesta.
export function uploadForm(section, folders, folder = '') {
    const isLogo = section === 'logo';
    const title = isLogo ? tr('Subir logo', 'Upload logo') : tr('Subir imagen', 'Upload image');
    return `<form novalidate><h2>${title}</h2><div class="adm-form">
        ${field('name', tr('Nombre', 'Name'), '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: tr(`Minúsculas y guiones, por ejemplo «${isLogo ? 'solara-blanco' : 'bosque-nuboso'}». Si ya existe, se reemplaza.`, `Lowercase letters and hyphens, for example “${isLogo ? 'solara-white' : 'cloud-forest'}”. If it already exists, it will be replaced.`) })}
        ${folderChoice(folders, folder === NO_FOLDER ? '' : folder)}
        <label class="adm-field wide"><span>${tr('Archivo', 'File')}</span><input name="file" type="file" accept="${isLogo ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" required><small>${isLogo ? tr('PNG, WebP o JPG de hasta 5 MB. Para fondos de color, usa PNG con fondo transparente.', 'PNG, WebP or JPG up to 5 MB. For colored backgrounds, use a PNG with a transparent background.') : tr('JPG, PNG o WebP. Para que se vea nítida en grande: horizontal y de 1920 px de ancho o más. Si es muy pesada, se reduce sola antes de subirla.', 'JPG, PNG or WebP. To look sharp at large sizes, use a horizontal photo at least 1920 px wide. If the file is very large, it is made smaller before uploading.')}</small><small class="adm-late" data-photo-note role="status"></small></label>
    </div>${formFoot(title)}</form>`;
}

// Carpeta nueva. Con `item`, el archivo se mueve a ella al crearla.
export const folderForm = (section, item = null) => `<form novalidate><h2>${tr('Nueva carpeta', 'New folder')}</h2><div class="adm-form">
    ${field('name', tr('Nombre de la carpeta', 'Folder name'), '', { required: true, wide: true, attrs: 'maxlength="40" autocomplete="off" autofocus', help: tr(`Letras, números, espacios y guiones. Por ejemplo «${section === 'logo' ? 'Aliados' : 'Portadas de cursos'}».${item ? ` «${mediaName(item)}» se moverá a esta carpeta.` : ''}`, `Letters, numbers, spaces and hyphens. For example “${section === 'logo' ? 'Partners' : 'Course covers'}”.${item ? ` “${mediaName(item)}” will be moved to this folder.` : ''}`) })}
    </div>${formFoot(tr('Crear carpeta', 'Create folder'))}</form>`;

// Agregar a una carpeta, de una vez, archivos que están en otra o sin carpeta: se marcan en la lista.
export function addToFolderForm(section, folder, media) {
    const kind = KINDS[section];
    const candidates = media.filter((item) => item.section === section && item.folder !== folder).sort((a, b) => mediaName(a).localeCompare(mediaName(b), locale()));
    const option = (item) => `<li><label class="adm-pick-item"><input type="checkbox" name="keys" value="${esc(item.key)}">
        <span class="adm-pick-thumb${section === 'logo' ? ' is-logo' : ''}"><img src="${esc(mediaThumb(item))}" alt="" loading="lazy"></span>
        <span class="adm-pick-text"><strong>${esc(mediaName(item))}</strong><small>${item.folder ? esc(tr(`En «${folderLabel(item.folder)}»`, `In “${folderLabel(item.folder)}”`)) : NO_FOLDER_NAME}</small></span></label></li>`;
    return `<form novalidate><h2>${esc(tr(`Agregar ${kind.many} a «${folderLabel(folder)}»`, `Add ${kind.many} to “${folderLabel(folder)}”`))}</h2>
        ${candidates.length
            ? `<p class="adm-muted adm-small">${tr(`Marca ${kind.pick} que quieras pasar a esta carpeta. Si estaban en otra, se cambian a esta.`, `Select the ${kind.many} you want in this folder. Any that are in another folder will be moved to this one.`)}</p><ul class="adm-pick-grid">${candidates.map(option).join('')}</ul>${formFoot(tr('Agregar a la carpeta', 'Add to folder'))}`
            : `<p class="adm-muted">${tr(`${kind.all} ya están en esta carpeta.`, `${kind.all} are already in this folder.`)}</p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div>`}</form>`;
}

// ---------- Selectores con miniatura y «Subir nueva» (cursos, escuelas y blog) ----------

export const SCHOOL_SHAPES = [['compass', tr('Brújula', 'Compass')], ['leaf', tr('Hoja', 'Leaf')], ['mountain', tr('Montaña', 'Mountain')], ['sun', tr('Sol', 'Sun')], ['people', tr('Personas', 'People')], ['tent', tr('Carpa', 'Tent')]];
// Nombre de cada grupo de la lista: el controlador lo busca para agregar ahí lo recién subido.
export const PICKER_GROUPS = { image: tr('Imágenes', 'Images'), logo: 'Logos' };

// Campo de selección con vista previa. `options`: [{ value, label, src }] o grupos { group, options }.
// El archivo que se sube no tiene `name`: no viaja con el formulario (el controlador lo sube aparte).
function picker({ name, label, value, groups, kind, accept, upload, help, wide = false, large = false }) {
    const all = groups.flatMap((group) => group.options);
    const current = all.find((option) => option.value === value) ?? all[0];
    const option = (item) => `<option value="${esc(item.value)}" ${item.src ? `data-src="${esc(item.src)}"` : ''} ${item === current ? 'selected' : ''}>${esc(item.label)}</option>`;
    const list = groups.map((group) => (group.group ? `<optgroup label="${esc(group.group)}">${group.options.map(option).join('')}</optgroup>` : group.options.map(option).join(''))).join('');
    return `<div class="adm-field adm-picker${wide ? ' wide' : ''}${large ? ' is-large' : ''}" data-picker="${kind}">
        <label for="pick-${name}"><span>${esc(label)}</span></label>
        <div class="adm-picker-row">
            <span class="adm-picker-preview${kind === 'logo' ? ' is-logo' : ''}"${current?.src ? '' : ' hidden'}><img src="${esc(current?.src ?? '')}" alt=""></span>
            <select id="pick-${name}" name="${name}">${list}</select>
            <label class="adm-btn ghost sm adm-picker-upload">${esc(upload)}<input type="file" class="sr-only" accept="${accept}" data-picker-upload aria-label="${esc(upload)}: ${esc(label)}"></label>
        </div>
        <small data-picker-status role="status">${esc(help)}</small>
    </div>`;
}

// Una imagen para elegir: { name, src, label } (ver Media.images) o solo su nombre.
const photoOption = (image) => { const name = image.name ?? image; return { value: name, label: image.label ?? imageLabel(name), src: image.src ?? thumbUrl(name) }; };

// Portada: imágenes del sitio y las subidas. Se ve la miniatura y se puede subir una nueva sin salir del formulario.
// `large`: con la portada grande al lado. `logos`: [{ name, src }] — también se pueden usar de portada.
export const imagePicker = (name, label, images, value, { wide = false, logos = [], large = false } = {}) => picker({
    name, label, value, kind: 'image', wide, large, accept: 'image/jpeg,image/png,image/webp', upload: tr('Subir nueva', 'Upload new'),
    help: tr('Elige una imagen o un logo, o sube una imagen nueva (JPG, PNG o WebP). Se guarda también en «Imágenes, videos y logos».', 'Choose an image or a logo, or upload a new image (JPG, PNG or WebP). It is also saved in “Images, videos and logos”.'),
    groups: [
        { group: logos.length ? PICKER_GROUPS.image : '', options: images.map(photoOption).sort((a, b) => a.label.localeCompare(b.label, locale())) },
        ...(logos.length ? [{ group: PICKER_GROUPS.logo, options: logos.filter((logo) => !images.some((image) => (image.name ?? image) === logo.name)).map((logo) => ({ value: logo.name, label: logo.label ?? logo.name, src: logo.src })) }] : [])
    ]
});

// Ícono de la escuela: una forma de siempre o uno de los logos subidos (logo:<archivo>).
export const iconPicker = (value, logos) => picker({
    name: 'shape', label: tr('Ícono', 'Icon'), value: value ?? 'compass', kind: 'logo', accept: 'image/png,image/webp,image/jpeg', upload: tr('Subir logo', 'Upload logo'),
    help: tr('Elige una forma o uno de tus logos, o sube uno nuevo (PNG, WebP o JPG). El logo se ve junto al nombre de la escuela en el catálogo.', 'Choose a shape or one of your logos, or upload a new one (PNG, WebP or JPG). The logo appears next to the school’s name in the catalog.'),
    groups: [
        { group: tr('Formas', 'Shapes'), options: SCHOOL_SHAPES.map(([shape, text]) => ({ value: shape, label: text })) },
        { group: PICKER_GROUPS.logo, options: logos.map((logo) => ({ value: logo.value, label: logo.label, src: logo.src })) }
    ]
});

// Nombre para el archivo subido a partir de su nombre original: «Logo Solara (1).PNG» → «logo-solara-1».
// Si ya existe, se le agrega un número para no reemplazar otro archivo.
export function uploadName(filename, taken = []) {
    const base = String(filename ?? '').replace(/\.[^.]*$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || tr('archivo', 'file');
    const name = base.length < 2 ? `${base}-1` : base;
    if (!taken.includes(name)) return name;
    let number = 2;
    while (taken.includes(`${name}-${number}`)) number += 1;
    return `${name}-${number}`;
}
