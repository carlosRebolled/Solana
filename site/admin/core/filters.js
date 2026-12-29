// Barra de filtros de las listas: funciones puras que arman la dirección y el HTML. El comportamiento (aplicar al
// cambiar, no perder el cursor, volver a la lista) está en bindFilters, en core/ui.js.
import { esc } from './format.js';
import { icon } from './icons.js';
import { adminAddress } from '../../js/addresses.js';
import { tr } from './language.js';

const isSet = (value) => value !== '' && value !== null && value !== undefined && value !== false;

// Solo los que están puestos, para pedirle la lista al servidor.
export const used = (filters = {}) => Object.fromEntries(Object.entries(filters).filter(([, value]) => isSet(value)));

// Dirección de una lista con sus filtros, sin los vacíos: «#/orders?status=paid&course=aves». Las secciones y los filtros se piden con
// su nombre en el código («pedidos», «estado») y en la barra salen en inglés (site/js/addresses.js).
export function listUrl(section, filters = {}) {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => isSet(value)).map(([name, value]) => [name, String(value)]));
    return adminAddress(`#/${section}${query.size ? `?${query}` : ''}`);
}

// Lee de la dirección los filtros que usa una lista: siempre están todos, vacíos si no vienen.
export const readFilters = (query, names) => Object.fromEntries(names.map((name) => [name, query.get(name) ?? '']));

// Si alguno está puesto. `except`: los que no quitan filas, como el orden.
export const hasFilters = (filters, except = ['orden']) => Object.entries(filters).some(([name, value]) => isSet(value) && !except.includes(name));

// Ficha con enlace: un filtro rápido con su cuenta.
export const chip = ({ href, text, count, on = false }) => `<a class="adm-chip${count === 0 && !on ? ' is-zero' : ''}" href="${esc(href)}"${on ? ' aria-current="true"' : ''}>${esc(text)}${count === undefined ? '' : ` (${count})`}</a>`;

// `options`: [valor, texto] o { group, options } para agruparlas.
const option = (value) => ([key, text]) => `<option value="${esc(key)}"${String(key) === String(value ?? '') ? ' selected' : ''}>${esc(text)}</option>`;
export const filterSelect = (name, label, options, value) => `<label class="adm-filter"><span>${esc(label)}</span><select name="${esc(name)}">${options.map((item) => (Array.isArray(item) ? option(value)(item) : `<optgroup label="${esc(item.group)}">${item.options.map(option(value)).join('')}</optgroup>`)).join('')}</select></label>`;
export const filterDate = (name, label, value) => `<label class="adm-filter"><span>${esc(label)}</span><input type="date" name="${esc(name)}" value="${esc(value)}"></label>`;
export const filterCheck = (name, label, value) => `<label class="adm-check"><input type="checkbox" name="${esc(name)}" value="1"${isSet(value) ? ' checked' : ''}><span>${esc(label)}</span></label>`;

// Filtros que no hacen falta todos los días: quedan guardados en «Más filtros» y se abren solos si alguno está puesto.
export function moreFilters(filters, names, html) {
    const used = names.filter((name) => isSet(filters[name])).length;
    return `<details class="adm-more"${used ? ' open' : ''}><summary>${tr('Más filtros', 'More filters')}${used ? ` (${used})` : ''}</summary><div class="adm-more-body">${html}</div></details>`;
}

// `chips`: filtros rápidos (ver chip). `selects`: HTML de las listas desplegables; `more`, el de moreFilters. `hidden`: filtros
// que manejan las fichas y que el formulario debe conservar. `live`: la lista ya está completa en la página y se filtra al
// escribir (bindListSearch).
const CROSS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
const putOn = (html) => (html.match(/<option value="[^"]+" selected|<input type="checkbox"[^>]* checked|<input type="date"[^>]* value="[^"]+"/g) ?? []).length;
export const filterBar = ({ id = '', label, hint = '', q = '', chips = [], selects = '', more = '', hidden = {}, live = false }) => `<div class="adm-bar">
    ${chips.length ? `<nav class="adm-chips" aria-label="${tr('Filtros rápidos', 'Quick filters')}">${chips.map(chip).join('')}</nav>` : ''}
    <form class="adm-filters"${id ? ` id="${esc(id)}"` : ''} role="search" data-filters>${Object.entries(hidden).filter(([, value]) => isSet(value)).map(([name, value]) => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`).join('')}
        <div class="adm-search"><label><span class="sr-only">${esc(label)}</span>${icon('buscar')}<input type="search" name="q" value="${esc(q)}" placeholder="${esc(hint || ' ')}" maxlength="100" autocomplete="off" enterkeyhint="search"${live ? ' data-list-search' : ''}></label><button class="adm-search-clear" type="button" data-search-clear aria-label="${tr('Vaciar el buscador', 'Clear search')}">${CROSS}</button></div>
        ${selects || more ? `<button class="adm-btn ghost sm adm-filter-toggle" type="button" data-filter-toggle aria-expanded="false">${icon('filtros')}${tr('Filtros', 'Filters')}${putOn(selects + more) ? ` (${putOn(selects + more)})` : ''}</button>` : ''}${selects}${live ? '' : `<button class="adm-btn ghost sm" type="submit">${tr('Buscar', 'Search')}</button>`}${more}</form></div>`;

// Cuántos hay y qué filtros están puestos, cada uno con su enlace para quitarlo. `labels`: { nombre: texto o función que
// recibe el valor }. Un filtro sin texto (o con texto vacío) no sale. `note`: HTML ya escapado, por ejemplo una suma.
// `live`: la cuenta la escribe bindListSearch.
export function filterSummary({ section, filters, labels = {}, total = 0, page = 1, pageSize = 0, one, many, note = '', live = false }) {
    const tags = Object.entries(labels).filter(([name]) => isSet(filters[name])).map(([name, label]) => [name, typeof label === 'function' ? label(filters[name]) : label]).filter(([, text]) => text);
    const first = (page - 1) * pageSize + 1;
    const last = Math.min(page * pageSize, total);
    const range = pageSize && total > pageSize && first <= total ? `${first}–${last} ${tr('de', 'of')} ` : '';
    return `<div class="adm-result"><p role="status" tabindex="-1" data-result${live ? ' data-list-count' : ''}>${range}${esc(total)} ${esc(Number(total) === 1 ? one : many)}</p>${note ? `<p class="adm-muted">${note}</p>` : ''}
        ${tags.map(([name, text]) => `<a class="adm-chip is-tag" href="${esc(listUrl(section, { ...filters, [name]: '' }))}">${esc(text)}<span aria-hidden="true">×</span><span class="sr-only">: ${tr('quitar este filtro', 'remove this filter')}</span></a>`).join('')}
        ${tags.length ? `<a class="adm-link adm-small" href="${esc(listUrl(section, filters.orden ? { orden: filters.orden } : {}))}">${tr('Quitar filtros', 'Clear filters')}</a>` : ''}</div>`;
}

// Etiquetas de los filtros de fecha y del buscador, iguales en todas las listas.
export const searchLabel = (value) => tr(`Busca: ${value}`, `Search: ${value}`);

// Lo que dice el menú «Descargar»: cuántas filas trae el archivo y si son las de los filtros puestos.
export const exportNote = (filters, total) => (hasFilters(filters) ? tr(`${total === 1 ? 'La fila' : `Las ${total} filas`} que ves con estos filtros`, `The ${total === 1 ? 'row' : `${total} rows`} matching your filters`) : tr('La lista completa', 'The full list'));

// Texto del botón que descarga: con filtros dice cuántas filas trae.
export const exportLabel = (filters, total) => (hasFilters(filters) ? tr(`Descargar ${total === 1 ? 'esta fila' : `estas ${total} filas`} (CSV)`, `Download ${total === 1 ? 'this row' : `these ${total} rows`} (CSV)`) : tr('Exportar CSV', 'Export CSV'));
