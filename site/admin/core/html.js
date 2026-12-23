// Piezas de HTML que comparten todas las vistas: campos, encabezados, tablas vacías y paginación.
import { esc } from './format.js';
import { schoolToday } from '../../js/course-sale.js';

export const field = (name, label, value = '', { type = 'text', help = '', wide = false, required = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span>${type === 'textarea'
    ? `<textarea name="${name}" ${required ? 'required' : ''} ${attrs}>${esc(value)}</textarea>`
    : `<input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} ${attrs}>`}${help ? `<small>${esc(help)}</small>` : ''}</label>`;

export const select = (name, label, options, value, { help = '', wide = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span><select name="${name}" ${attrs}>${options.map(([key, text]) => `<option value="${esc(key)}" ${String(key) === String(value ?? '') ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>${help ? `<small>${esc(help)}</small>` : ''}</label>`;

export const check = (name, label, checked) => `<label class="adm-check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;

export const formFoot = (label = 'Guardar') => `<p class="adm-error" role="alert"></p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">${esc(label)}</button></div>`;

// `subtitle` y `crumb` pueden llevar HTML ya escapado (insignias, enlaces).
export const head = (title, subtitle = '', actions = '', crumb = '') => `<div class="adm-head"><div>${crumb ? `<div class="adm-crumb">${crumb}</div>` : ''}<h1 tabindex="-1">${esc(title)}</h1>${subtitle ? `<p class="adm-muted">${subtitle}</p>` : ''}</div><div class="adm-actions">${actions}</div></div>`;

export const empty = (text, cols) => `<tr><td class="adm-empty" colspan="${cols}">${esc(text)}</td></tr>`;

// Enlace para descargar un CSV. Con servidor, el nombre del archivo lo pone la respuesta; en la demostración, este.
export const csvLink = (url, name, label = 'Exportar CSV') => `<a class="adm-btn ghost" href="${esc(url)}" download="solara-${name}-${schoolToday()}.csv">${label}</a>`;

// Buscador de una lista que ya está completa en la página (ver bindListSearch en core/ui.js). Con una sola fila no hace falta.
export const listSearch = (label, total) => (total > 1 ? `<div class="adm-toolbar" role="search"><label class="adm-field"><span>${esc(label)}</span><input type="search" data-list-search autocomplete="off"></label><p class="adm-muted adm-small" data-list-count role="status"></p></div>` : '');

export const slugAttrs = 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60"';

export function pager(data, base) {
    const pages = Math.max(1, Math.ceil((data.total ?? 0) / data.pageSize));
    if (pages <= 1 && data.page === 1) return '';
    const link = (page) => `${base}${base.includes('?') ? '&' : '?'}page=${page}`;
    return `<nav class="adm-pager" aria-label="Páginas">${data.page > 1 ? `<a class="adm-btn ghost sm" href="${link(data.page - 1)}">← Anterior</a>` : ''}<span class="adm-muted adm-small">Página ${data.page} de ${pages}</span>${data.page < pages ? `<a class="adm-btn ghost sm" href="${link(data.page + 1)}">Siguiente →</a>` : ''}</nav>`;
}
