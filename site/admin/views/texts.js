// Vistas de «Textos del sitio».
import { esc, pill, plural } from '../core/format.js';
import { field, head, empty, noMatches } from '../core/html.js';
import { filterBar, hasFilters, listUrl } from '../core/filters.js';
import { matchesText } from '../core/text.js';
import { tr } from '../core/language.js';
import { PAGES } from '../models/texts.js';
import { textTabs } from './home-content.js';

const NAMES = Object.fromEntries(PAGES);
// «todas» no es una página: junta los textos de todo el sitio.
export const TEXT_FILTERS = ['pagina', 'estado', 'q'];
export const ALL = 'todas';
export const FIRST_ROWS = 40;
// Páginas que se abren solas; las demás piden un curso, un artículo o una cuenta.
const OPEN = { index: './', organizaciones: './organizaciones.html', catalogo: './catalogo.html', blog: './blog.html', login: './login.html' };

const listNames = (pages) => (pages.length > 3 ? tr(`${NAMES[pages[0]]} y ${pages.length - 1} páginas más`, `${NAMES[pages[0]]} and ${pages.length - 1} more pages`) : pages.map((page) => NAMES[page]).join(', '));
function where(item, page) {
    if (item.pages.length === PAGES.length) return tr('En todas las páginas', 'On every page');
    const others = item.pages.filter((id) => id !== page);
    if (page === ALL) return listNames(item.pages);
    return others.length ? tr(`También en: ${listNames(others)}`, `Also on: ${listNames(others)}`) : tr('Solo aquí', 'Only here');
}

// Los textos que cumplen los filtros, con su lugar en la lista completa: primero lo propio de la página; el menú y el pie,
// que se repiten en casi todas, al final.
export function textsShown(items, { pagina = 'index', estado = '', q = '' }) {
    return items.map((item, index) => [item, index])
        .filter(([item]) => (pagina === ALL || item.pages.includes(pagina)) && (estado !== 'cambiados' || item.change) && matchesText(`${item.change?.es ?? ''} ${item.change?.en ?? ''} ${item.es} ${item.key}`, q))
        .sort(([a], [b]) => (a.pages.length > 3) - (b.pages.length > 3));
}

// Un título con *resaltados* se lee sin los asteriscos, en un renglón.
const plain = (value, item) => (item.rich ? value.replace(/\*/g, '').replace(/\s+/g, ' ') : value);

// Los textos de una página, juntos por la parte donde salen y en el orden en que se ven. Buscando en todo el sitio no se agrupan.
function grouped(shown, page) {
    const groups = new Map();
    for (const entry of shown) {
        const place = entry[0].places?.[page];
        const key = place ? `${place.id}|${place.en}` : '';
        if (!groups.has(key)) groups.set(key, { place, rows: [] });
        groups.get(key).rows.push(entry);
    }
    // Lo que no está en una parte con título (el nombre de la página, avisos) va al final.
    return [...groups.values()].sort((a, b) => !a.place?.en - !b.place?.en);
}
function groupTitle({ place, rows }, page) {
    const name = place?.en ? tr(place.es, place.en) : tr('Otros textos de la página', 'Other texts on this page');
    const link = place?.id && OPEN[page] ? `<a class="adm-link adm-small" href="${OPEN[page]}#${esc(place.id)}" target="_blank" rel="noopener">${tr('Ver en la página', 'View on the page')} ↗</a>` : '';
    return `<tr class="adm-text-group"><th scope="colgroup" colspan="3"><span>${esc(name)} <small>${rows.length}</small></span>${link}</th></tr>`;
}

// Cada texto en el idioma del panel y, debajo, en el otro.
function row(item, index, page) {
    const [es, en] = [item.change?.es ?? item.es, item.change?.en ?? item.key];
    return `<tr data-index="${index}"><td class="is-main" data-label="${tr('Texto', 'Text')}"><strong>${esc(plain(tr(es, en), item))}</strong><br><span class="adm-muted adm-small" lang="${tr('en', 'es')}">${esc(plain(tr(en, es), item))}</span></td>
    <td data-label="${tr('Dónde se ve', 'Where it appears')}">${item.change ? `${pill(tr('Cambiado', 'Changed'), 'ok')} ` : ''}<span class="adm-muted adm-small">${esc(where(item, page))}${item.soon ? `<br>${tr('Mientras PayPal no esté activo', 'While PayPal is off')}` : ''}${item.phone ? `<br>${tr('Solo en el celular', 'Phones only')}` : ''}</span></td>
    <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr('Editar', 'Edit')}: ${esc(tr(item.es, item.key))}">${tr('Editar', 'Edit')}</button></div></td></tr>`;
}

// Los grupos que caben en las primeras `limit` filas.
function take(groups, limit) {
    let left = limit;
    return groups.map((group) => { const rows = group.rows.slice(0, Math.max(0, left)); left -= rows.length; return { ...group, rows }; }).filter((group) => group.rows.length);
}

// La lista, que se vuelve a dibujar al escribir en el buscador. `limit`: cuántas filas van a la vista.
export function textsList({ items, filters, limit = FIRST_ROWS }) {
    const shown = textsShown(items, filters);
    const elsewhere = filters.q && filters.pagina !== ALL ? textsShown(items, { ...filters, pagina: ALL }).length - shown.length : 0;
    const none = hasFilters({ estado: filters.estado, q: filters.q }) && (filters.q || !shown.length)
        ? filters.estado && !filters.q ? empty(filters.pagina === ALL ? tr('Todavía no has cambiado ningún texto.', 'You haven’t changed any texts yet.') : tr('Todavía no has cambiado ningún texto de esta página.', 'You haven’t changed any texts on this page yet.'), 3, { name: 'textos' }) : noMatches(3, listUrl('textos', { pagina: filters.pagina }))
        : empty(tr('Esta página no tiene textos que se cambien aquí.', 'This page has no texts you can change here.'), 3, { name: 'textos' });
    const rows = (list) => list.map(([item, index]) => row(item, index, filters.pagina)).join('');
    const groups = filters.pagina === ALL ? [] : grouped(shown, filters.pagina);
    const seen = groups.length > 1 ? take(groups, limit) : null;
    const body = seen ? seen.map((group) => `${groupTitle(group, filters.pagina)}${rows(group.rows)}`).join('') : rows(shown.slice(0, limit));
    return `<div class="adm-result"><p role="status" data-list-count>${plural(shown.length, ...tr(['texto', 'textos'], ['text', 'texts']))}</p>${elsewhere ? `<a class="adm-link adm-small" href="${esc(listUrl('textos', { ...filters, pagina: ALL }))}">${tr(`${elsewhere === 1 ? 'Hay 1 más en otra página' : `Hay ${elsewhere} más en otras páginas`}: buscar en todo el sitio`, `${elsewhere} more on ${elsewhere === 1 ? 'another page' : 'other pages'}: search the whole site`)}</a>` : ''}</div>
        <div class="adm-table-wrap"><table class="adm-table stack is-texts"><thead><tr><th>${tr('Texto', 'Text')}</th><th>${tr('Dónde se ve', 'Where it appears')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${body || none}</tbody></table></div>
        ${shown.length > limit ? `<p class="adm-more-rows"><button class="adm-btn ghost" type="button" data-more>${tr(`Mostrar los ${shown.length - limit} que faltan`, `Show ${shown.length - limit} more`)}</button></p>` : ''}`;
}

export function textsPage({ items, filters: given = {}, limit, demo = false }) {
    const filters = { pagina: 'index', estado: '', q: '', ...given };
    const total = (pagina, estado = '') => textsShown(items, { pagina, estado }).length;
    const places = [[ALL, tr('Todas las páginas', 'All pages')], ...PAGES].map(([id, name]) => ({ id, name, count: total(id), changed: total(id, 'cambiados') }));
    const here = places.find((place) => place.id === filters.pagina);
    const changed = (count) => plural(count, ...tr(['cambiado', 'cambiados'], ['changed', 'changed']));
    const href = (change) => listUrl('textos', { ...filters, ...change });
    return `${head(tr('Textos del sitio', 'Site texts'), demo ? tr('Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.', 'Demo: what you change here is saved in this browser and does not appear on the site.') : tr('Títulos, botones, explicaciones, preguntas frecuentes y testimonios. Lo que cambies se ve en el sitio en menos de un minuto.', 'Headings, buttons, explanations, frequently asked questions and testimonials. Your changes appear on the site in less than a minute.'))}
        ${textTabs('')}
        <div class="adm-sections is-guide"><nav class="adm-index" aria-label="${tr('Páginas del sitio', 'Site pages')}">${places.map((place) => `<a href="${esc(href({ pagina: place.id }))}"${place.id === filters.pagina ? ' aria-current="true"' : ''}><span>${esc(place.name)}${place.changed ? `<small>${changed(place.changed)}</small>` : ''}</span><span class="adm-count-soft">${place.count}</span></a>`).join('')}</nav>
        <div class="adm-sections-body"><label class="adm-field adm-guide-select"><span>${tr('Página', 'Page')}</span><select id="texts-page">${places.map((place) => `<option value="${place.id}"${place.id === filters.pagina ? ' selected' : ''}>${esc(place.name)} (${place.count}${place.changed ? `, ${changed(place.changed)}` : ''})</option>`).join('')}</select></label>
        <div class="adm-guide-title"><h2>${esc(here.name)}</h2>${OPEN[here.id] ? `<a class="adm-link adm-small" href="${OPEN[here.id]}" target="_blank" rel="noopener">${tr('Ver la página', 'View page')} ↗</a>` : ''}</div>
        ${filterBar({ label: tr('Buscar un texto', 'Search for a text'), hint: tr('Lo que dice, en español o en inglés', 'What it says, in English or Spanish'), q: filters.q, live: true, hidden: { pagina: filters.pagina, estado: filters.estado },
        chips: [['', tr('Todos', 'All'), here.count], ['cambiados', tr('Cambiados', 'Changed'), here.changed]].map(([estado, text, count]) => ({ href: href({ estado }), text, count, on: filters.estado === estado })) })}
        <div id="texts-list">${textsList({ items, filters, limit })}</div>
        <p class="adm-muted adm-small">${tr('Los cursos, los artículos del blog y los datos de contacto se cambian en sus propias secciones. Las páginas de privacidad y condiciones no se editan aquí porque la gente las acepta por versión.', 'Courses, blog posts and contact details are changed in their own sections. The privacy and terms pages can’t be edited here because people accept a specific version of them.')}</p></div></div>`;
}

// Primero el inglés, el idioma principal del sitio. Los dos hacen falta: cada texto se muestra en los dos.
export const textForm = (item) => `<form novalidate><h2>${tr('Editar texto', 'Edit text')}</h2>
    <p class="adm-muted adm-small">${tr('Se ve en', 'Appears on')}: ${esc(item.pages.map((page) => NAMES[page]).join(', '))}.${item.soon ? tr(' Es el texto que sale mientras PayPal no esté activo.', ' This is the text shown while PayPal is off.') : ''}${item.phone ? tr(' Solo sale en el celular.', ' It appears on phones only.') : ''}${item.rich ? tr(' Lo que va entre *asteriscos* sale resaltado, y cada renglón nuevo parte el título.', ' Words between *asterisks* are highlighted, and each new line breaks the title.') : ''}</p>
    <div class="adm-form">${field('en', tr('Inglés', 'English'), item.change?.en ?? item.key, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" lang="en" autofocus' })}
    ${field('es', tr('Español', 'Spanish'), item.change?.es ?? item.es, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" lang="es"' })}</div>
    ${item.change ? `<p class="adm-muted adm-small">Original: <span lang="en">${esc(item.key)}</span> / <span lang="es">${esc(item.es)}</span></p>` : ''}
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p>${item.change ? `<button class="adm-btn ghost" type="button" data-original>${tr('Volver al original', 'Restore original')}</button>` : ''}<button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div></form>`;
