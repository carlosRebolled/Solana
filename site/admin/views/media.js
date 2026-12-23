// Vistas de «Imágenes, videos y logos»: carpetas a la izquierda (con «Nueva carpeta» y su botón para
// borrarlas), búsqueda y orden arriba, y los archivos en tarjetas (imágenes y logos, cada una con la
// lista de carpetas) o en tabla (videos). Funciones puras: todo texto se escapa.
import { esc, day, fileSize, plural } from '../core/format.js';
import { field, formFoot, head, rowMenu, slugAttrs } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, moreFilters, searchLabel } from '../core/filters.js';
import { imageLabel, mediaThumb, sitePlace, siteTitle } from '../core/site-media.js';
import { matchesText } from '../core/text.js';
import { thumbUrl } from '../../js/photos.js';

// Valor de «carpeta» para ver solo lo que no está en ninguna (una carpeta real no empieza con «(»).
export const NO_FOLDER = '(ninguna)';
// Valor de la opción «+ Nueva carpeta…» en las listas de carpetas.
export const NEW_FOLDER = '(nueva)';

const SORTS = [['recientes', 'Más recientes'], ['antiguos', 'Más antiguos'], ['nombre', 'Nombre (A–Z)'], ['peso', 'Más pesados']];

// Sección del menú y pestaña de cada tipo de archivo.
const KINDS = {
    image: { route: 'archivos', tab: 'imagenes', one: 'imagen', many: 'imágenes', all: 'Todas las imágenes', pick: 'las', upload: 'Subir imagen' },
    video: { route: 'archivos', tab: 'videos', one: 'video', many: 'videos', all: 'Todos los videos', pick: 'los', upload: '' },
    logo: { route: 'archivos', tab: 'logos', one: 'logo', many: 'logos', all: 'Todos los logos', pick: 'los', upload: 'Subir logo' }
};

const fileName = (item) => item.key.split('/').pop();
const USE_TITLES = { course: 'Portada de', school: 'Portada de', post: 'Portada de', icon: 'Ícono de', body: 'Imagen de' };
// «bosque-nuboso.jpg» → «Bosque nuboso».
const readable = (file) => { const text = file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(); return text ? text[0].toUpperCase() + text.slice(1) : file; };

// Nombre para personas: el título de la clase de un video, el de un archivo del sitio, lo que ilustra si se usa en algo o, si no,
// su nombre de archivo escrito como se lee.
export function mediaName(item) {
    if (item.section === 'video') return item.lesson_title || item.original_name || fileName(item);
    const title = siteTitle(item.key, item.replaced);
    const [use] = item.uses ?? [];
    return title || (use ? `${USE_TITLES[use.kind]} «${use.title}»` : readable(fileName(item)));
}

// Dónde se ve, en palabras: [texto, enlace del panel o '']. Lo primero es lo fijo del sitio.
const USE_LINKS = { course: ({ id }) => `#/cursos/${encodeURIComponent(id)}?seccion=portada`, school: () => '#/escuelas', icon: () => '#/escuelas', post: ({ id }) => `#/blog?editar=${encodeURIComponent(id)}`, body: ({ id }) => `#/blog?editar=${encodeURIComponent(id)}` };
const USE_NAMES = { course: 'Curso', school: 'Escuela', icon: 'Ícono de la escuela', post: 'Artículo', body: 'Dentro del artículo' };
export const usesText = (item) => [...(item.site && sitePlace(item.key) ? [[sitePlace(item.key), '']] : []), ...(item.uses ?? []).map((use) => [`${USE_NAMES[use.kind]} «${use.title}»`, USE_LINKS[use.kind](use)])];
const isUsed = (item) => item.section === 'video' || usesText(item).length > 0;

// Dirección de la lista con sus filtros (#/archivos?tipo=videos|logos&carpeta=…&uso=…&origen=…&q=…&orden=…).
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
    return `#/${kind.route}${text ? `?${text}` : ''}`;
}

// Carpetas de una sección con cuántos archivos tiene cada una, en orden alfabético. `saved`: las
// carpetas guardadas en el servidor ({ section, name }), que aparecen aunque estén vacías.
export function foldersOf(media, section, saved = []) {
    const counts = new Map(saved.filter((folder) => folder.section === section).map((folder) => [folder.name, 0]));
    for (const item of media) if (item.section === section && item.folder) counts.set(item.folder, (counts.get(item.folder) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([name, count]) => ({ name, count }));
}

const USES = [['', 'Todos'], ['si', 'Se usan'], ['no', 'Sin usar']];
const ORIGINS = [['', 'Todos'], ['subidos', 'Subidos en el panel'], ['reemplazados', 'Del sitio, ya cambiados'], ['sitio', 'Del sitio, sin cambiar']];
const originOf = (item) => (!item.site ? 'subidos' : item.replaced ? 'reemplazados' : 'sitio');

// Archivos de la sección que cumplen los filtros y la búsqueda, en el orden pedido.
export function filterMedia(media, { section, folder = '', q = '', sort = 'recientes', use = '', origin = '' }) {
    const list = media.filter((item) => item.section === section
        && (!folder || (folder === NO_FOLDER ? !item.folder : item.folder === folder))
        && (!use || isUsed(item) === (use === 'si')) && (!origin || originOf(item) === origin)
        && matchesText([mediaName(item), item.key, item.original_name, item.folder, item.course_title, ...usesText(item).map(([text]) => text)].filter(Boolean).join(' '), q));
    const compare = {
        recientes: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
        antiguos: (a, b) => String(a.created_at).localeCompare(String(b.created_at)),
        nombre: (a, b) => mediaName(a).localeCompare(mediaName(b), 'es'),
        peso: (a, b) => (b.size ?? 0) - (a.size ?? 0)
    }[sort] ?? (() => 0);
    return list.sort(compare);
}

const folderAnchor = (section, filters, value, label, count) => `<a href="${esc(mediaHref(section, { ...filters, folder: value }))}" ${filters.folder === value ? 'aria-current="true"' : ''}><span>${esc(label)}</span><span class="adm-count-soft">${count}</span></a>`;
const deleteFolderButton = (name, { label = '×', className = 'adm-folder-delete' } = {}) => `<button class="${className}" type="button" data-folder-delete="${esc(name)}" aria-label="Borrar la carpeta «${esc(name)}»" title="Borrar la carpeta «${esc(name)}»">${label}</button>`;

// Columna de carpetas: «Todas», cada carpeta y «Sin carpeta» (si hay). En Imágenes y Logos se crean
// con «+ Nueva carpeta» y cada una tiene su botón para borrarla. Los videos se agrupan solos por curso.
function folderNav(media, section, filters, saved) {
    const own = media.filter((item) => item.section === section);
    const loose = own.filter((item) => !item.folder).length;
    const folders = foldersOf(media, section, saved);
    const editable = section !== 'video';
    const row = (folder) => `<li class="adm-folder-row">${folderAnchor(section, filters, folder.name, folder.name, folder.count)}${editable ? deleteFolderButton(folder.name) : ''}</li>`;
    return `<nav class="adm-folders" aria-label="Carpetas"><div class="adm-folders-head"><h2 class="adm-label">${editable ? 'Carpetas' : 'Por curso'}</h2>${editable ? '<button class="adm-btn ghost sm" type="button" data-folder-new>+ Nueva carpeta</button>' : ''}</div><ul>
        <li>${folderAnchor(section, filters, '', 'Todas', own.length)}</li>
        ${folders.map(row).join('')}
        ${loose ? `<li>${folderAnchor(section, filters, NO_FOLDER, editable ? 'Sin carpeta' : 'Sin clase', loose)}</li>` : ''}
    </ul>${editable ? '<p class="adm-muted adm-small">Al borrar una carpeta, sus archivos no se borran: quedan en «Sin carpeta».</p>' : '<p class="adm-muted adm-small">Los videos se ordenan solos por el curso de su clase.</p>'}</nav>`;
}

// Lista de carpetas de un archivo: cambiarla lo mueve al momento; «+ Nueva carpeta…» crea una.
const folderSelect = (item, folders) => `<label class="adm-media-move"><span aria-hidden="true">Carpeta</span><select data-move aria-label="Carpeta de «${esc(mediaName(item))}»">
        <option value="" ${item.folder ? '' : 'selected'}>Sin carpeta</option>
        ${folders.map((folder) => `<option value="${esc(folder.name)}" ${folder.name === item.folder ? 'selected' : ''}>${esc(folder.name)}</option>`).join('')}
        <option value="${NEW_FOLDER}">+ Nueva carpeta…</option>
    </select></label>`;

// Lo que vino con el sitio no se borra (alguna página se quedaría sin su imagen): se reemplaza, y si ya se
// reemplazó, se puede volver a la versión original.
export const restoreLabel = (item) => (item.section === 'logo' ? 'Volver al original' : 'Volver a la original');
function removeButton(item) {
    if (!item.site) return '<button class="adm-btn danger sm" type="button" data-delete>Borrar</button>';
    if (item.replaced) return `<button class="adm-btn danger sm" type="button" data-restore>${restoreLabel(item)}</button>`;
    return '<button class="adm-btn danger sm" type="button" disabled>Borrar</button><p class="adm-menu-note">Viene con el sitio: se cambia con «Reemplazar».</p>';
}

// Una tarjeta: la foto, su nombre, dónde se ve y «Reemplazar». Lo demás va en el menú «⋯».
function card(item, folders) {
    const name = esc(mediaName(item));
    const uses = usesText(item);
    const link = ([text, href]) => (href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text));
    const visible = uses.length > 2 ? 1 : uses.length;
    const shown = uses.slice(0, visible).map(link).join(' · ');
    const more = uses.slice(visible).map(([text]) => text).join(' · ');
    const about = [uses.length > visible ? `Se ve en: ${uses.map(link).join(' · ')}` : '', `Subido el ${day(item.created_at)}${item.uploader ? ` por ${esc(item.uploader)}` : ''}.`, item.original_name ? `Archivo original: ${esc(item.original_name.replace(/^Del sitio: /, ''))}` : ''].filter(Boolean).join('<br>');
    return `<li class="adm-media-card" data-key="${esc(item.key)}">
    <a class="adm-media-thumb${item.section === 'logo' ? ' is-logo' : ''}" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener"><img src="${esc(mediaThumb(item))}" alt="" loading="lazy"><span class="sr-only">Abrir ${name} (se abre en otra pestaña)</span></a>
    <div class="adm-media-info"><strong>${name}</strong>
        <span class="adm-muted adm-small">${esc(fileName(item))}${item.site ? ` · ${item.replaced ? 'Del sitio, ya cambiado' : 'Del sitio'}` : ''}</span>
        <span class="adm-muted adm-small">${fileSize(item.size)} · ${item.folder ? esc(item.folder) : 'Sin carpeta'}</span>
        <span class="adm-small adm-media-uses">${uses.length ? `<span class="sr-only">Se ve en: </span>${shown}${more ? ` <span title="${esc(more)}">y en ${uses.length - visible} más<span class="sr-only">: ${esc(more)}</span></span>` : ''}` : 'Sin usar'}</span></div>
    <div class="adm-media-actions">
        <label class="adm-btn ghost sm">Reemplazar<input type="file" class="sr-only" accept="${item.section === 'logo' ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" data-replace aria-label="Reemplazar «${name}»"></label>
        ${rowMenu(`archivo-${item.key.replace(/[^a-z0-9]+/gi, '-')}`, mediaName(item), `${folderSelect(item, folders)}<button class="adm-btn ghost sm" type="button" data-copy>Copiar enlace</button>${removeButton(item)}<p class="adm-menu-note">${about}</p>`)}
    </div></li>`;
}

const videoRow = (item) => `<tr data-key="${esc(item.key)}"><td class="is-main" data-label="Clase"><strong>${esc(mediaName(item))}</strong>${item.original_name ? `<br><span class="adm-muted adm-small">${esc(item.original_name)}</span>` : ''}</td>
    <td data-label="Curso">${item.course_title ? esc(item.course_title) : '<span class="adm-muted">Sin clase</span>'}</td>
    <td class="num" data-label="Tamaño">${item.size ? fileSize(item.size) : '—'}</td><td data-label="Subido">${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</td>
    <td class="is-actions" data-label="Acciones"><div class="adm-actions">${item.url ? `<a class="adm-btn ghost sm" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener" aria-label="Ver el video «${esc(mediaName(item))}»">Ver</a>` : ''}${item.course_id ? `<a class="adm-btn ghost sm" href="#/cursos/${esc(item.course_id)}?seccion=clases">Cambiar en la clase</a>` : ''}</div></td></tr>`;

function results(list, section, filters, folders) {
    const kind = KINDS[section];
    const filtered = filters.folder || filters.q || filters.use || filters.origin;
    if (!list.length) {
        const inFolder = section !== 'video' && filters.folder && filters.folder !== NO_FOLDER && !filters.q && !filters.use && !filters.origin;
        const message = inFolder ? `La carpeta «${esc(filters.folder)}» está vacía. Usa «Agregar ${kind.many} a esta carpeta» o elige la carpeta en el menú «⋯» de cada archivo.`
            : filtered ? `No hay ${kind.many} con estos filtros.` : section === 'video' ? 'Todavía no se han subido videos. Se suben desde cada clase, en «Cursos y clases».' : `Todavía no se han subido ${kind.many}.`;
        return `<p class="adm-empty adm-card">${message}${filtered ? ` <a class="adm-link" href="${esc(mediaHref(section))}">${kind.all.replace(/^T/, 'Ver t')}</a>` : ''}</p>`;
    }
    if (section === 'video') return `<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Clase</th><th>Curso</th><th class="num">Tamaño</th><th>Subido</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${list.map(videoRow).join('')}</tbody></table></div>`;
    return `<ul class="adm-media-grid" id="media-list">${list.map((item) => card(item, folders)).join('')}</ul>`;
}

// Barra de la carpeta abierta: agregar archivos de otras carpetas de una vez, o borrarla.
const folderBar = (section, folder) => `<div class="adm-folder-bar"><h2>Carpeta «${esc(folder)}»</h2><div class="adm-actions">
        <button class="adm-btn sm" type="button" data-folder-add>Agregar ${KINDS[section].many} a esta carpeta</button>
        ${deleteFolderButton(folder, { label: 'Borrar carpeta', className: 'adm-btn danger sm' })}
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
    const subtitle = 'Todo lo que usa el sitio: fotos de portada, videos de las clases y logos, incluidos los que vinieron con el sitio. Lo que reemplaces aquí cambia en todas las páginas.';
    const tabs = `<nav class="adm-tabs" aria-label="Tipo de archivo">${[['image', 'Imágenes'], ['video', 'Videos'], ['logo', 'Logos']].map(([name, text]) => `<a href="${esc(mediaHref(name))}" ${name === section ? 'aria-current="page"' : ''}>${text} <span class="adm-count-soft">${media.filter((item) => item.section === name).length}</span></a>`).join('')}</nav>`;
    return `${head('Imágenes, videos y logos', subtitle, kind.upload ? `<button class="adm-btn" type="button" id="media-upload">${kind.upload}</button>` : '')}
    ${tabs}
    ${hidden ? `<p class="adm-card" role="note">Aquí se ven los archivos más recientes. No ${hidden === 1 ? 'sale' : 'salen'} en la lista ni en la búsqueda ${plural(hidden, 'archivo más antiguo, que sigue funcionando', 'archivos más antiguos, que siguen funcionando')} en el sitio.</p>` : ''}
    <div class="adm-media">
        ${folderNav(media, section, filters, saved)}
        <div class="adm-media-main">
            ${openFolder ? folderBar(section, openFolder) : ''}
            ${filterBar({ id: 'media-search', label: 'Buscar', hint: section === 'video' ? 'Clase, curso o archivo' : 'Nombre, carpeta o dónde se usa', q: filters.q ?? '', hidden: { tipo: kind.tab === 'imagenes' ? '' : kind.tab, carpeta: filters.folder },
        selects: `${section === 'video' ? '' : filterSelect('uso', 'Uso', USES, filters.use)}${filterSelect('orden', 'Orden', SORTS, filters.sort || 'recientes')}`,
        more: section === 'video' ? '' : moreFilters({ origen: filters.origin }, ['origen'], filterSelect('origen', 'Origen', ORIGINS, filters.origin)) })}
            ${filterSummary({ section: 'archivos', filters: { tipo: kind.tab === 'imagenes' ? '' : kind.tab, carpeta: filters.folder, uso: filters.use, origen: filters.origin, orden: filters.sort === 'recientes' ? '' : filters.sort, q: filters.q }, total: list.length, one: kind.one, many: kind.many,
        labels: { q: searchLabel, uso: (value) => nameOf(USES, value), origen: (value) => nameOf(ORIGINS, value) } })}
            ${results(list, section, filters, folders)}
        </div>
    </div>`;
}

// Carpeta al subir: se elige de la lista; con «+ Nueva carpeta…» aparece el campo para su nombre.
const folderChoice = (folders, value) => `<label class="adm-field wide"><span>Carpeta</span><select name="folder" data-folder-choice>
        <option value="" ${value ? '' : 'selected'}>Sin carpeta</option>
        ${folders.map((folder) => `<option value="${esc(folder.name)}" ${folder.name === value ? 'selected' : ''}>${esc(folder.name)}</option>`).join('')}
        <option value="${NEW_FOLDER}">+ Nueva carpeta…</option>
    </select><small>Elige una carpeta de la lista o crea una nueva.</small></label>
    <div class="wide" data-new-folder-box hidden>${field('new_folder', 'Nombre de la carpeta nueva', '', { attrs: 'maxlength="40" autocomplete="off"', help: 'Letras, números, espacios y guiones. Por ejemplo «Portadas de cursos».' })}</div>`;

// Formulario para subir una imagen o un logo. `folder`: la carpeta que se está viendo, ya puesta.
export function uploadForm(section, folders, folder = '') {
    const isLogo = section === 'logo';
    return `<form novalidate><h2>${isLogo ? 'Subir logo' : 'Subir imagen'}</h2><div class="adm-form">
        ${field('name', 'Nombre', '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: `Minúsculas y guiones, por ejemplo «${isLogo ? 'solara-blanco' : 'bosque-nuboso'}». Si ya existe, se reemplaza.` })}
        ${folderChoice(folders, folder === NO_FOLDER ? '' : folder)}
        <label class="adm-field wide"><span>Archivo</span><input name="file" type="file" accept="${isLogo ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" required><small>${isLogo ? 'PNG, WebP o JPG de hasta 5 MB. Para fondos de color, usa PNG con fondo transparente.' : 'JPG, PNG o WebP. Para que se vea nítida en grande: horizontal y de 1920 px de ancho o más. Si es muy pesada, se reduce sola antes de subirla.'}</small><small class="adm-late" data-photo-note role="status"></small></label>
    </div>${formFoot(isLogo ? 'Subir logo' : 'Subir imagen')}</form>`;
}

// Carpeta nueva. Con `item`, el archivo se mueve a ella al crearla.
export const folderForm = (section, item = null) => `<form novalidate><h2>Nueva carpeta</h2><div class="adm-form">
    ${field('name', 'Nombre de la carpeta', '', { required: true, wide: true, attrs: 'maxlength="40" autocomplete="off" autofocus', help: `Letras, números, espacios y guiones. Por ejemplo «${section === 'logo' ? 'Aliados' : 'Portadas de cursos'}».${item ? ` «${mediaName(item)}» se moverá a esta carpeta.` : ''}` })}
    </div>${formFoot('Crear carpeta')}</form>`;

// Agregar a una carpeta, de una vez, archivos que están en otra o sin carpeta: se marcan en la lista.
export function addToFolderForm(section, folder, media) {
    const kind = KINDS[section];
    const candidates = media.filter((item) => item.section === section && item.folder !== folder).sort((a, b) => mediaName(a).localeCompare(mediaName(b), 'es'));
    const option = (item) => `<li><label class="adm-pick-item"><input type="checkbox" name="keys" value="${esc(item.key)}">
        <span class="adm-pick-thumb${section === 'logo' ? ' is-logo' : ''}"><img src="${esc(mediaThumb(item))}" alt="" loading="lazy"></span>
        <span class="adm-pick-text"><strong>${esc(mediaName(item))}</strong><small>${item.folder ? `En «${esc(item.folder)}»` : 'Sin carpeta'}</small></span></label></li>`;
    return `<form novalidate><h2>Agregar ${kind.many} a «${esc(folder)}»</h2>
        ${candidates.length
            ? `<p class="adm-muted adm-small">Marca ${kind.pick} que quieras pasar a esta carpeta. Si estaban en otra, se cambian a esta.</p><ul class="adm-pick-grid">${candidates.map(option).join('')}</ul>${formFoot('Agregar a la carpeta')}`
            : `<p class="adm-muted">${kind.all} ya están en esta carpeta.</p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div>`}</form>`;
}

// ---------- Selectores con miniatura y «Subir nueva» (cursos, escuelas y blog) ----------

export const SCHOOL_SHAPES = [['compass', 'Brújula'], ['leaf', 'Hoja'], ['mountain', 'Montaña'], ['sun', 'Sol'], ['people', 'Personas'], ['tent', 'Carpa']];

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
    name, label, value, kind: 'image', wide, large, accept: 'image/jpeg,image/png,image/webp', upload: 'Subir nueva',
    help: 'Elige una imagen o un logo, o sube una imagen nueva (JPG, PNG o WebP). Se guarda también en «Imágenes, videos y logos».',
    groups: [
        { group: logos.length ? 'Imágenes' : '', options: images.map(photoOption).sort((a, b) => a.label.localeCompare(b.label, 'es')) },
        ...(logos.length ? [{ group: 'Logos', options: logos.filter((logo) => !images.some((image) => (image.name ?? image) === logo.name)).map((logo) => ({ value: logo.name, label: logo.name, src: logo.src })) }] : [])
    ]
});

// Ícono de la escuela: una forma de siempre o uno de los logos subidos (logo:<archivo>).
export const iconPicker = (value, logos) => picker({
    name: 'shape', label: 'Ícono', value: value ?? 'compass', kind: 'logo', accept: 'image/png,image/webp,image/jpeg', upload: 'Subir logo',
    help: 'Elige una forma o uno de tus logos, o sube uno nuevo (PNG, WebP o JPG). El logo se ve junto al nombre de la escuela en el catálogo.',
    groups: [
        { group: 'Formas', options: SCHOOL_SHAPES.map(([shape, text]) => ({ value: shape, label: text })) },
        { group: 'Logos', options: logos.map((logo) => ({ value: logo.value, label: logo.label, src: logo.src })) }
    ]
});

// Nombre para el archivo subido a partir de su nombre original: «Logo Solara (1).PNG» → «logo-solara-1».
// Si ya existe, se le agrega un número para no reemplazar otro archivo.
export function uploadName(filename, taken = []) {
    const base = String(filename ?? '').replace(/\.[^.]*$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || 'archivo';
    const name = base.length < 2 ? `${base}-1` : base;
    if (!taken.includes(name)) return name;
    let number = 2;
    while (taken.includes(`${name}-${number}`)) number += 1;
    return `${name}-${number}`;
}
