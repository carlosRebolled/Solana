// Vistas de «Textos del sitio».
import { esc, pill } from '../core/format.js';
import { field, head, empty, noMatches } from '../core/html.js';
import { filterBar, hasFilters, listUrl } from '../core/filters.js';
import { matchesText } from '../core/text.js';
import { PAGES } from '../models/texts.js';

const NAMES = Object.fromEntries(PAGES);
// «todas» no es una página: junta los textos de todo el sitio.
export const TEXT_FILTERS = ['pagina', 'estado', 'q'];
export const ALL = 'todas';
export const FIRST_ROWS = 40;
// Páginas que se abren solas; las demás piden un curso, un artículo o una cuenta.
const OPEN = { index: './', organizaciones: './organizaciones.html', catalogo: './catalogo.html', blog: './blog.html', login: './login.html' };

const listNames = (pages) => (pages.length > 3 ? `${NAMES[pages[0]]} y ${pages.length - 1} páginas más` : pages.map((page) => NAMES[page]).join(', '));
function where(item, page) {
    if (item.pages.length === PAGES.length) return 'En todas las páginas';
    const others = item.pages.filter((id) => id !== page);
    if (page === ALL) return listNames(item.pages);
    return others.length ? `También en: ${listNames(others)}` : 'Solo aquí';
}

// Los textos que cumplen los filtros, con su lugar en la lista completa: primero lo propio de la página; el menú y el pie,
// que se repiten en casi todas, al final.
export function textsShown(items, { pagina = 'index', estado = '', q = '' }) {
    return items.map((item, index) => [item, index])
        .filter(([item]) => (pagina === ALL || item.pages.includes(pagina)) && (estado !== 'cambiados' || item.change) && matchesText(`${item.change?.es ?? ''} ${item.change?.en ?? ''} ${item.es} ${item.key}`, q))
        .sort(([a], [b]) => (a.pages.length > 3) - (b.pages.length > 3));
}

const row = (item, index, page) => `<tr data-index="${index}"><td class="is-main" data-label="Texto"><strong>${esc(item.change?.es ?? item.es)}</strong><br><span class="adm-muted adm-small" lang="en">${esc(item.change?.en ?? item.key)}</span></td>
    <td data-label="Dónde se ve">${item.change ? `${pill('Cambiado', 'ok')} ` : ''}<span class="adm-muted adm-small">${esc(where(item, page))}${item.soon ? '<br>Mientras PayPal no esté activo' : ''}</span></td>
    <td class="is-actions" data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="Editar: ${esc(item.es)}">Editar</button></div></td></tr>`;

// La lista, que se vuelve a dibujar al escribir en el buscador. `limit`: cuántas filas van a la vista.
export function textsList({ items, filters, limit = FIRST_ROWS }) {
    const shown = textsShown(items, filters);
    const elsewhere = filters.q && filters.pagina !== ALL ? textsShown(items, { ...filters, pagina: ALL }).length - shown.length : 0;
    const none = hasFilters({ estado: filters.estado, q: filters.q }) && (filters.q || !shown.length)
        ? filters.estado && !filters.q ? empty(filters.pagina === ALL ? 'Todavía no has cambiado ningún texto.' : 'Todavía no has cambiado ningún texto de esta página.', 3, { name: 'textos' }) : noMatches(3, listUrl('textos', { pagina: filters.pagina }))
        : empty('Esta página no tiene textos que se cambien aquí.', 3, { name: 'textos' });
    return `<div class="adm-result"><p role="status" data-list-count>${shown.length} ${shown.length === 1 ? 'texto' : 'textos'}</p>${elsewhere ? `<a class="adm-link adm-small" href="${esc(listUrl('textos', { ...filters, pagina: ALL }))}">${elsewhere === 1 ? 'Hay 1 más en otra página' : `Hay ${elsewhere} más en otras páginas`}: buscar en todo el sitio</a>` : ''}</div>
        <div class="adm-table-wrap"><table class="adm-table stack is-texts"><thead><tr><th>Texto</th><th>Dónde se ve</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${shown.slice(0, limit).map(([item, index]) => row(item, index, filters.pagina)).join('') || none}</tbody></table></div>
        ${shown.length > limit ? `<p class="adm-more-rows"><button class="adm-btn ghost" type="button" data-more>Mostrar los ${shown.length - limit} que faltan</button></p>` : ''}`;
}

export function textsPage({ items, filters: given = {}, limit, demo = false }) {
    const filters = { pagina: 'index', estado: '', q: '', ...given };
    const total = (pagina, estado = '') => textsShown(items, { pagina, estado }).length;
    const places = [[ALL, 'Todas las páginas'], ...PAGES].map(([id, name]) => ({ id, name, count: total(id), changed: total(id, 'cambiados') }));
    const here = places.find((place) => place.id === filters.pagina);
    const href = (change) => listUrl('textos', { ...filters, ...change });
    return `${head('Textos del sitio', demo ? 'Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.' : 'Títulos, botones, explicaciones y preguntas frecuentes. Lo que cambies se ve en el sitio en menos de un minuto.')}
        <div class="adm-sections is-guide"><nav class="adm-index" aria-label="Páginas del sitio">${places.map((place) => `<a href="${esc(href({ pagina: place.id }))}"${place.id === filters.pagina ? ' aria-current="true"' : ''}><span>${esc(place.name)}${place.changed ? `<small>${place.changed} ${place.changed === 1 ? 'cambiado' : 'cambiados'}</small>` : ''}</span><span class="adm-count-soft">${place.count}</span></a>`).join('')}</nav>
        <div class="adm-sections-body"><label class="adm-field adm-guide-select"><span>Página</span><select id="texts-page">${places.map((place) => `<option value="${place.id}"${place.id === filters.pagina ? ' selected' : ''}>${esc(place.name)} (${place.count}${place.changed ? `, ${place.changed} ${place.changed === 1 ? 'cambiado' : 'cambiados'}` : ''})</option>`).join('')}</select></label>
        <div class="adm-guide-title"><h2>${esc(here.name)}</h2>${OPEN[here.id] ? `<a class="adm-link adm-small" href="${OPEN[here.id]}" target="_blank" rel="noopener">Ver la página ↗</a>` : ''}</div>
        ${filterBar({ label: 'Buscar un texto', hint: 'Lo que dice, en español o en inglés', q: filters.q, live: true, hidden: { pagina: filters.pagina, estado: filters.estado },
        chips: [['', 'Todos', here.count], ['cambiados', 'Cambiados', here.changed]].map(([estado, text, count]) => ({ href: href({ estado }), text, count, on: filters.estado === estado })) })}
        <div id="texts-list">${textsList({ items, filters, limit })}</div>
        <p class="adm-muted adm-small">Los cursos, los artículos del blog y los datos de contacto se cambian en sus propias secciones. Las páginas de privacidad y condiciones no se editan aquí porque la gente las acepta por versión.</p></div></div>`;
}

export const textForm = (item) => `<form novalidate><h2>Editar texto</h2>
    <p class="adm-muted adm-small">Se ve en: ${esc(item.pages.map((page) => NAMES[page]).join(', '))}.${item.soon ? ' Es el texto que sale mientras PayPal no esté activo.' : ''}</p>
    <div class="adm-form">${field('es', 'Español', item.change?.es ?? item.es, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" autofocus' })}
    ${field('en', 'Inglés', item.change?.en ?? item.key, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" lang="en"' })}</div>
    ${item.change ? `<p class="adm-muted adm-small">Original: ${esc(item.es)} / <span lang="en">${esc(item.key)}</span></p>` : ''}
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p>${item.change ? '<button class="adm-btn ghost" type="button" data-original>Volver al original</button>' : ''}<button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Guardar</button></div></form>`;
