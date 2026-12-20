// Vistas de «Imágenes y videos» y «Logos»: carpetas a la izquierda, búsqueda y orden arriba, y los
// archivos en tarjetas (imágenes y logos) o en tabla (videos). Funciones puras: todo texto se escapa.
import { esc, day, fileSize } from '../core/format.js';
import { field, select, formFoot, head, slugAttrs } from '../core/html.js';

// Valor de «carpeta» para ver solo lo que no está en ninguna (una carpeta real no empieza con «(»).
export const NO_FOLDER = '(ninguna)';

const SORTS = [['recientes', 'Más recientes'], ['antiguos', 'Más antiguos'], ['nombre', 'Nombre (A–Z)'], ['peso', 'Más pesados']];

// Sección del menú y pestaña de cada tipo de archivo.
const KINDS = {
    image: { route: 'archivos', tab: 'imagenes', one: 'imagen', many: 'imágenes', upload: 'Subir imagen' },
    video: { route: 'archivos', tab: 'videos', one: 'video', many: 'videos', upload: '' },
    logo: { route: 'archivos', tab: 'logos', one: 'logo', many: 'logos', upload: 'Subir logo' }
};

// Nombre corto del archivo: «bosque.jpg», «solara.png» o el título de la clase del video.
export const mediaName = (item) => (item.section === 'video' ? item.lesson_title || item.original_name || item.key.split('/').pop() : item.key.split('/').pop());

// Dirección de la lista con sus filtros (#/archivos?tipo=videos|logos&carpeta=…&q=…&orden=…).
export function mediaHref(section, { folder = '', q = '', sort = '' } = {}) {
    const kind = KINDS[section];
    const params = new URLSearchParams();
    if (kind.tab && kind.tab !== 'imagenes') params.set('tipo', kind.tab);
    if (folder) params.set('carpeta', folder);
    if (q) params.set('q', q);
    if (sort && sort !== 'recientes') params.set('orden', sort);
    const text = params.toString();
    return `#/${kind.route}${text ? `?${text}` : ''}`;
}

// Carpetas de una sección con cuántos archivos tiene cada una, en orden alfabético.
export function foldersOf(media, section) {
    const counts = new Map();
    for (const item of media) if (item.section === section && item.folder) counts.set(item.folder, (counts.get(item.folder) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([name, count]) => ({ name, count }));
}

// Archivos de la sección que cumplen la carpeta y la búsqueda, en el orden pedido.
export function filterMedia(media, { section, folder = '', q = '', sort = 'recientes' }) {
    const words = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
    const plain = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const list = media.filter((item) => item.section === section
        && (!folder || (folder === NO_FOLDER ? !item.folder : item.folder === folder))
        && words.every((word) => plain(`${item.key} ${item.original_name} ${item.folder} ${item.lesson_title} ${item.course_title}`).includes(word)));
    const compare = {
        recientes: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
        antiguos: (a, b) => String(a.created_at).localeCompare(String(b.created_at)),
        nombre: (a, b) => mediaName(a).localeCompare(mediaName(b), 'es'),
        peso: (a, b) => (b.size ?? 0) - (a.size ?? 0)
    }[sort] ?? (() => 0);
    return list.sort(compare);
}

const folderLink = (section, filters, value, label, count) => `<li><a href="${esc(mediaHref(section, { ...filters, folder: value }))}" ${filters.folder === value ? 'aria-current="true"' : ''}><span>${esc(label)}</span><span class="adm-count-soft">${count}</span></a></li>`;

// Columna de carpetas: «Todas», «Sin carpeta» (si hay) y cada carpeta.
function folderNav(media, section, filters) {
    const own = media.filter((item) => item.section === section);
    const loose = own.filter((item) => !item.folder).length;
    const folders = foldersOf(media, section);
    return `<nav class="adm-folders" aria-label="Carpetas"><h2 class="adm-label">${section === 'video' ? 'Por curso' : 'Carpetas'}</h2><ul>
        ${folderLink(section, filters, '', 'Todas', own.length)}
        ${folders.map((folder) => folderLink(section, filters, folder.name, folder.name, folder.count)).join('')}
        ${loose ? folderLink(section, filters, NO_FOLDER, section === 'video' ? 'Sin clase' : 'Sin carpeta', loose) : ''}
    </ul>${section === 'video' ? '<p class="adm-muted adm-small">Los videos se ordenan solos por el curso de su clase.</p>' : '<p class="adm-muted adm-small">Las carpetas se crean al subir o mover un archivo, y desaparecen cuando quedan vacías.</p>'}</nav>`;
}

const card = (item) => `<li class="adm-media-card" data-key="${esc(item.key)}">
    <a class="adm-media-thumb${item.section === 'logo' ? ' is-logo' : ''}" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener"><img src="${esc(`.${item.url}`)}" alt="" loading="lazy"><span class="sr-only">Abrir ${esc(mediaName(item))} (se abre en otra pestaña)</span></a>
    <div class="adm-media-info"><strong>${esc(mediaName(item))}</strong>
        <span class="adm-muted adm-small">${fileSize(item.size)} · ${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</span>
        <span class="adm-media-folder adm-small">${item.folder ? esc(item.folder) : '<span class="adm-muted">Sin carpeta</span>'}</span>
        ${item.original_name ? `<span class="adm-muted adm-small" title="Nombre del archivo original">${esc(item.original_name)}</span>` : ''}</div>
    <div class="adm-media-actions">
        <label class="adm-btn ghost sm">Reemplazar<input type="file" accept="${item.section === 'logo' ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" data-replace hidden></label>
        <button class="adm-btn ghost sm" type="button" data-move>Mover</button>
        <button class="adm-btn ghost sm" type="button" data-copy>Copiar enlace</button>
        <button class="adm-btn danger sm" type="button" data-delete>Borrar</button>
    </div></li>`;

const videoRow = (item) => `<tr data-key="${esc(item.key)}"><td data-label="Clase"><strong>${esc(mediaName(item))}</strong>${item.original_name ? `<br><span class="adm-muted adm-small">${esc(item.original_name)}</span>` : ''}</td>
    <td data-label="Curso">${item.course_title ? esc(item.course_title) : '<span class="adm-muted">Sin clase</span>'}</td>
    <td class="num" data-label="Tamaño">${item.size ? fileSize(item.size) : '—'}</td><td data-label="Subido">${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</td>
    <td data-label="Acciones"><div class="adm-actions">${item.url ? `<a class="adm-btn ghost sm" href="${esc(`.${item.url}`)}" target="_blank" rel="noopener">Ver</a>` : ''}${item.course_id ? `<a class="adm-btn ghost sm" href="#/cursos/${esc(item.course_id)}">Cambiar en la clase</a>` : ''}</div></td></tr>`;

function results(list, section, filters) {
    const kind = KINDS[section];
    const filtered = filters.folder || filters.q;
    if (!list.length) {
        const message = filtered ? `No hay ${kind.many} con estos filtros.` : section === 'video' ? 'Todavía no se han subido videos. Se suben desde cada clase, en «Cursos y clases».' : `Todavía no se han subido ${kind.many}.`;
        return `<p class="adm-empty adm-card">${message}${filtered ? ` <a class="adm-link" href="${esc(mediaHref(section))}">Ver todos</a>` : ''}</p>`;
    }
    const count = `<p class="adm-muted adm-small" role="status">${list.length} ${list.length === 1 ? kind.one : kind.many}</p>`;
    if (section === 'video') return `${count}<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Clase</th><th>Curso</th><th class="num">Tamaño</th><th>Subido</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${list.map(videoRow).join('')}</tbody></table></div>`;
    return `${count}<ul class="adm-media-grid" id="media-list">${list.map(card).join('')}</ul>`;
}

// Página completa: pestañas Imágenes, Videos y Logos. `section`: image, video o logo. `filters`: { folder, q, sort }.
export function mediaPage({ media, section, filters = {} }) {
    const kind = KINDS[section];
    const list = filterMedia(media, { section, ...filters });
    const subtitle = 'Todo lo que usa el sitio: fotos de portada, videos de las clases y logos, incluidos los que vinieron con el sitio. Lo que reemplaces aquí cambia en todas las páginas.';
    const tabs = `<nav class="adm-tabs" aria-label="Tipo de archivo">${[['image', 'Imágenes'], ['video', 'Videos'], ['logo', 'Logos']].map(([name, text]) => `<a href="${esc(mediaHref(name))}" ${name === section ? 'aria-current="page"' : ''}>${text} <span class="adm-count-soft">${media.filter((item) => item.section === name).length}</span></a>`).join('')}</nav>`;
    return `${head('Imágenes, videos y logos', subtitle, kind.upload ? `<button class="adm-btn" type="button" id="media-upload">${kind.upload}</button>` : '')}
    ${tabs}
    <div class="adm-media">
        ${folderNav(media, section, filters)}
        <div class="adm-media-main">
            <form class="adm-toolbar" id="media-search" role="search">
                ${field('q', 'Buscar por nombre o carpeta', filters.q ?? '', { type: 'search' })}
                ${select('orden', 'Ordenar', SORTS, filters.sort || 'recientes')}
                <button class="adm-btn ghost" type="submit">Buscar</button>
            </form>
            ${results(list, section, filters)}
        </div>
    </div>`;
}

const folderField = (folders, value, help) => `${field('folder', 'Carpeta', value, { help, attrs: 'list="media-folders" maxlength="40" autocomplete="off"' })}
    <datalist id="media-folders">${folders.map((folder) => `<option value="${esc(folder.name)}"></option>`).join('')}</datalist>`;

// Formulario para subir una imagen o un logo. `folder`: la carpeta que se está viendo, ya puesta.
export function uploadForm(section, folders, folder = '') {
    const isLogo = section === 'logo';
    return `<form novalidate><h2>${isLogo ? 'Subir logo' : 'Subir imagen'}</h2><div class="adm-form">
        ${field('name', 'Nombre', '', { required: true, wide: true, attrs: `${slugAttrs} autofocus`, help: `Minúsculas y guiones, por ejemplo «${isLogo ? 'solara-blanco' : 'bosque-nuboso'}». Si ya existe, se reemplaza.` })}
        <div class="wide">${folderField(folders, folder === NO_FOLDER ? '' : folder, 'Elige una carpeta o escribe una nueva. Déjala vacía para no usar carpeta.')}</div>
        <label class="adm-field wide"><span>Archivo</span><input name="file" type="file" accept="${isLogo ? 'image/png,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp'}" required><small>${isLogo ? 'PNG, WebP o JPG de hasta 5 MB. Para fondos de color, usa PNG con fondo transparente.' : 'JPG, PNG o WebP de hasta 8 MB. Recomendado 1120 × 640 px.'}</small></label>
    </div>${formFoot(isLogo ? 'Subir logo' : 'Subir imagen')}</form>`;
}

// Formulario para mover un archivo a otra carpeta.
export const moveForm = (item, folders) => `<form novalidate><h2>Mover «${esc(mediaName(item))}»</h2><div class="adm-form">
    <div class="wide">${folderField(folders, item.folder, 'Elige una carpeta o escribe una nueva. Déjala vacía para sacarlo de su carpeta.')}</div>
    </div>${formFoot('Mover')}</form>`;

// ---------- Selectores con miniatura y «Subir nueva» (cursos, escuelas y blog) ----------

export const SCHOOL_SHAPES = [['compass', 'Brújula'], ['leaf', 'Hoja'], ['mountain', 'Montaña'], ['sun', 'Sol'], ['people', 'Personas'], ['tent', 'Carpa']];

// Campo de selección con vista previa. `options`: [{ value, label, src }] o grupos { group, options }.
// El archivo que se sube no tiene `name`: no viaja con el formulario (el controlador lo sube aparte).
function picker({ name, label, value, groups, kind, accept, upload, help, wide = false }) {
    const all = groups.flatMap((group) => group.options);
    const current = all.find((option) => option.value === value) ?? all[0];
    const option = (item) => `<option value="${esc(item.value)}" ${item.src ? `data-src="${esc(item.src)}"` : ''} ${item === current ? 'selected' : ''}>${esc(item.label)}</option>`;
    const list = groups.map((group) => (group.group ? `<optgroup label="${esc(group.group)}">${group.options.map(option).join('')}</optgroup>` : group.options.map(option).join(''))).join('');
    return `<div class="adm-field adm-picker${wide ? ' wide' : ''}" data-picker="${kind}">
        <label for="pick-${name}"><span>${esc(label)}</span></label>
        <div class="adm-picker-row">
            <span class="adm-picker-preview${kind === 'logo' ? ' is-logo' : ''}"${current?.src ? '' : ' hidden'}><img src="${esc(current?.src ?? '')}" alt=""></span>
            <select id="pick-${name}" name="${name}">${list}</select>
            <label class="adm-btn ghost sm adm-picker-upload">${esc(upload)}<input type="file" accept="${accept}" data-picker-upload hidden></label>
        </div>
        <small data-picker-status role="status">${esc(help)}</small>
    </div>`;
}

// Portada: imágenes del sitio y las subidas. Se ve la miniatura y se puede subir una nueva sin salir del formulario.
// `logos`: [{ name, src }] — también se pueden usar de portada.
export const imagePicker = (name, label, images, value, { wide = false, logos = [] } = {}) => picker({
    name, label, value, kind: 'image', wide, accept: 'image/jpeg,image/png,image/webp', upload: 'Subir nueva',
    help: 'Elige una imagen o un logo, o sube una imagen nueva (JPG, PNG o WebP de hasta 8 MB). Se guarda también en «Imágenes, videos y logos».',
    groups: [
        { group: logos.length ? 'Imágenes' : '', options: images.map((image) => ({ value: image, label: image, src: `./media/${image}.jpg` })) },
        ...(logos.length ? [{ group: 'Logos', options: logos.filter((logo) => !images.includes(logo.name)).map((logo) => ({ value: logo.name, label: logo.name, src: logo.src })) }] : [])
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
