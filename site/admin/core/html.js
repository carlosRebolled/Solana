// Piezas de HTML que comparten todas las vistas: campos, encabezados, tablas vacías y paginación.
import { adminAddress } from '../../js/addresses.js';
import { esc, emailText, initials } from './format.js';
import { icon } from './icons.js';
import { tr } from './language.js';
import { stamp, SECTION_STAMP } from './stamp.js';
import { schoolToday } from '../../js/course-sale.js';

// Teclado del celular para un número: con coma o punto si admite decimales. Uno que puede ser negativo se queda con el teclado
// completo, porque en iPhone el de números no trae el signo menos.
const keyboard = (type, attrs) => (type !== 'number' || /inputmode=|min="-/.test(attrs) ? '' : ` inputmode="${/step="0?\.\d/.test(attrs) ? 'decimal' : 'numeric'}"`);

// Un código o una dirección: el celular no corrige ni cambia mayúsculas por su cuenta.
export const codeAttrs = 'autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" style="text-transform:uppercase"';

export const field = (name, label, value = '', { type = 'text', help = '', wide = false, required = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span>${type === 'textarea'
    ? `<textarea name="${name}" ${required ? 'required' : ''} ${attrs}>${esc(value)}</textarea>`
    : `<input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} ${attrs}${keyboard(type, attrs)}>`}${help ? `<small>${esc(help)}</small>` : ''}</label>`;

export const select = (name, label, options, value, { help = '', wide = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span><select name="${name}" ${attrs}>${options.map(([key, text, off]) => `<option value="${esc(key)}" ${String(key) === String(value ?? '') ? 'selected' : ''}${off ? ' disabled' : ''}>${esc(text)}</option>`).join('')}</select>${help ? `<small>${esc(help)}</small>` : ''}</label>`;

export const check = (name, label, checked) => `<label class="adm-check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;

// Campos de un mismo asunto, con su título. `part`: su clave en el índice de la página (ver sections).
export const fieldGroup = (title, fields, part = '', pairs = false) => `<fieldset class="adm-group wide"${part ? ` data-part="${part}"` : ''}><legend>${title}</legend><div class="adm-form${pairs ? ' is-pairs' : ''}">${fields}</div></fieldset>`;

// El error va en la barra de los botones: en un formulario largo es lo único que siempre está a la vista.
export const formFoot = (label = tr('Guardar', 'Save')) => `<div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${esc(label)}</button></div>`;

// `subtitle` y `crumb` pueden llevar HTML ya escapado (insignias, enlaces). `before`: algo a la izquierda del título (iniciales).
export const head = (title, subtitle = '', actions = '', crumb = '', before = '') => `<div class="adm-head">${before}<div>${crumb ? `<div class="adm-crumb">${crumb}</div>` : ''}<h1 tabindex="-1">${esc(title)}</h1>${subtitle ? `<p class="adm-muted">${subtitle}</p>` : ''}</div><div class="adm-actions">${actions}</div></div>`;

// Tabla sin filas. `name`: ícono de la sección; `action`: HTML de un botón o enlace para salir de ahí.
// `name`: el ícono; si es una sección que todavía no tiene nada, lleva su sello grabado (core/stamp.js).
export const emptyArt = (name) => (SECTION_STAMP[name] === undefined ? (name ? icon(name) : '') : stamp(SECTION_STAMP[name]));
export const empty = (text, cols, { name = '', action = '' } = {}) => `<tr><td class="adm-empty" colspan="${cols}">${emptyArt(name)}<p>${esc(text)}</p>${action}</td></tr>`;
// Con filtros puestos: no es que no haya nada, es que nada coincide.
export const noMatches = (cols, href) => empty(tr('Nada coincide con estos filtros.', 'Nothing matches these filters.'), cols, { name: 'buscar', action: `<a class="adm-btn ghost sm" href="${esc(href)}">${tr('Quitar filtros', 'Clear filters')}</a>` });

// Mientras llega una lista: su título de verdad y renglones grises, para que la página no salte.
// `frame`: encabezado y barra que ya estaban (ver startList en core/ui.js).
export const listLoading = (title, frame = '') => `${frame ? `<div inert>${frame}</div>` : head(title)}<div class="adm-skeleton"><p class="sr-only" role="status">${tr('Cargando…', 'Loading…')}</p>${'<span aria-hidden="true"></span>'.repeat(7)}</div>`;

// Persona con sus iniciales. El color sale del nombre, siempre el mismo, y solo de tonos de la marca: el verde y el naranja
// de los estados se quedan para las etiquetas. `note` puede llevar HTML ya escapado.
const TONES = ['#A8CBB9', '#C9A47D', '#D9EE92'];
export const avatar = (name, size = '') => `<span class="adm-avatar${size ? ` ${size}` : ''}" aria-hidden="true" style="--tone:${TONES[[...String(name ?? '')].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TONES.length]}">${esc(initials(name))}</span>`;
export const person = ({ name, email = '', href = '', note = '' }) => `<div class="adm-person">${avatar(name)}<span>${href ? `<a href="${esc(href)}"><strong>${esc(name)}</strong></a>` : `<strong>${esc(name)}</strong>`}${email || note ? `<br><span class="adm-muted adm-small">${emailText(email)}${note}</span>` : ''}</span></div>`;

// Menú «⋯» con las acciones que no caben a la vista. `items`: botones o enlaces .adm-btn. Se coloca con bindRowMenus.
const COPY = '<svg class="adm-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-1h-11v11h1"/></svg>';
const DOTS = '<svg class="adm-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
export const rowMenu = (id, label, items) => `<button class="adm-btn ghost sm adm-dots" type="button" popovertarget="menu-${esc(id)}" data-menu aria-label="${tr('Más acciones', 'More actions')}: ${esc(label)}">${DOTS}</button><div class="adm-menu" id="menu-${esc(id)}" popover>${items}</div>`;

// Menú «Descargar» de una lista: Excel (lo arma core/download.js) y CSV, con los filtros puestos. `parts`: [{ kind, name, file, url,
// query }], una por archivo; `name` se lee en el menú y nombra la hoja. `note`: qué filas trae.
export function downloadMenu(parts, note) {
    const items = parts.map(({ kind, name, file, url, query = {} }) => `${parts.length > 1 ? `<p class="adm-menu-title">${esc(name)}</p>` : ''}<button class="adm-btn ghost" type="button" data-excel="${esc(kind)}" data-name="${esc(name)}" data-query="${esc(JSON.stringify(query))}">Excel (.xlsx)${parts.length > 1 ? `<span class="sr-only">: ${esc(name)}</span>` : ''}</button>
        <a class="adm-btn ghost" href="${esc(url)}" download="solara-${esc(file)}-${schoolToday()}.csv">CSV${parts.length > 1 ? `<span class="sr-only">: ${esc(name)}</span>` : ''}</a>`).join('');
    return `<button class="adm-btn ghost" type="button" popovertarget="download-menu" data-menu>${icon('descargar')}${tr('Descargar', 'Download')}</button><div class="adm-menu" id="download-menu" popover><p class="adm-menu-note">${esc(note)}</p>${items}</div>`;
}

// Datos principales de una ficha, en una fila. `facts`: [nombre, HTML ya escapado].
export const factRow = (facts) => `<dl class="adm-facts">${facts.map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

// Página larga con un índice de sus partes. `items`: [clave, nombre, HTML ya escapado para una marca]. Cada parte lleva
// `data-part="clave"`; lo atiende bindSections, en core/ui.js.
export const sectionIndex = (label, base, items) => `<nav class="adm-index" aria-label="${esc(label)}">${items.map(([key, name, mark = '']) => `<a href="${esc(adminAddress(`${base}?seccion=${key}`))}" data-section="${esc(key)}"><span>${esc(name)}</span>${mark}</a>`).join('')}</nav>`;
export const sections = (label, base, items, content) => `<div class="adm-sections">${sectionIndex(label, base, items)}<div class="adm-sections-body">${content}</div></div>`;

// Enlace para descargar un CSV. Con servidor, el nombre del archivo lo pone la respuesta; en la demostración, este.
export const csvLink = (url, name, label = tr('Exportar CSV', 'Export CSV')) => `<a class="adm-btn ghost" href="${esc(url)}" download="solara-${name}-${schoolToday()}.csv">${label}</a>`;

// Botón de copiar un código: lo atiende bindCopy, en core/ui.js.
export const copyButton = (text, label = text) => `<button class="adm-copy-btn" type="button" data-copy="${esc(text)}" aria-label="${tr('Copiar', 'Copy')} ${esc(label)}">${COPY}</button>`;

export const slugAttrs = 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60" autocapitalize="none" autocorrect="off" spellcheck="false"';

// Dirección de algo nuevo: opcional, sale del título (core/address.js). `help`: dónde se usa.
export const addressField = (label, help, { name = 'id', wide = false } = {}) => field(name, label, '', { wide, attrs: `${slugAttrs} data-from-title autocomplete="off"`, help });

export function pager(data, base) {
    const pages = Math.max(1, Math.ceil((data.total ?? 0) / data.pageSize));
    if (pages <= 1 && data.page === 1) return '';
    const link = (page) => `${base}${base.includes('?') ? '&' : '?'}page=${page}`;
    return `<nav class="adm-pager" aria-label="${tr('Páginas', 'Pages')}">${data.page > 1 ? `<a class="adm-btn ghost sm" href="${link(data.page - 1)}">← ${tr('Anterior', 'Previous')}</a>` : ''}<span class="adm-muted adm-small">${tr(`Página ${data.page} de ${pages}`, `Page ${data.page} of ${pages}`)}</span>${data.page < pages ? `<a class="adm-btn ghost sm" href="${link(data.page + 1)}">${tr('Siguiente', 'Next')} →</a>` : ''}</nav>`;
}
