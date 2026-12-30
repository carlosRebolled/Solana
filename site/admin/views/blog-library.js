// Vistas de «Blog → Fuentes» y «Blog → En Google».
import { esc, day, pill, plural } from '../core/format.js';
import { downloadMenu, empty, field, fieldGroup, check, formFoot, head, noMatches, rowMenu, select } from '../core/html.js';
import { filterBar, filterSelect, hasFilters, listUrl } from '../core/filters.js';
import { inLang, locale, pick, tr } from '../core/language.js';
import { topics } from '../../js/posts.js';
import { CRITERIA, ORIGINS, advice, checksOf, ctr, isReady, missingChecks } from '../../js/source-rules.js';
import { moveMonth } from '../../js/months.js';

export const LIBRARY_FILTERS = ['ver', 'estado', 'tema', 'q'];
export const blogTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Partes del blog', 'Parts of the blog')}">${[['', tr('Artículos', 'Posts')], ['fuentes', tr('Fuentes', 'Sources')], ['rendimiento', tr('En Google', 'On Google')]]
    .map(([ver, text]) => `<a href="${listUrl('blog', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const TOPICS = Object.entries(topics).map(([key, names]) => [key, pick(names)]);
const topicName = (key) => TOPICS.find(([value]) => value === key)?.[1] ?? '';
const named = (list, key) => { const found = list.find(([id]) => id === key); return found ? tr(found[1], found[2]) : ''; };

const state = (source) => (isReady(source) ? pill(tr('Lista para citar', 'Ready to cite'), 'ok') : pill(tr(`Faltan ${missingChecks(source).length} de 6 criterios`, `${missingChecks(source).length} of 6 checks missing`), 'warn'));

export function sourcesPage({ sources, filters = {}, exportUrl = '' }) {
    const { estado = '', tema = '', q = '' } = filters;
    const shown = (change = {}) => { const by = { estado, tema, ...change }; return sources.filter((source) => (!by.estado || isReady(source) === (by.estado === 'listas')) && (!by.tema || source.topic === by.tema)); };
    const list = shown();
    const row = (source) => `<tr data-source="${esc(source.id)}" data-search="${esc([source.title, source.author, source.supports, topicName(source.topic)].join(' '))}">
        <td class="is-main" data-label="${tr('Fuente', 'Source')}"><strong>${esc(source.title)}</strong><br><span class="adm-muted adm-small">${esc([source.author, source.year].filter(Boolean).join(', '))}</span>${source.url ? ` <a class="adm-small" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${tr('Abrir', 'Open')}<span class="sr-only">: ${esc(source.title)}</span></a>` : ''}</td>
        <td data-label="${tr('Tipo y tema', 'Type and topic')}">${esc([named(ORIGINS, source.origin), topicName(source.topic)].filter(Boolean).join(' · ')) || '—'}</td>
        <td class="is-state" data-label="${tr('Revisión', 'Review')}">${state(source)}</td>
        <td data-label="${tr('La usan', 'Used in')}">${source.posts.length ? `<span title="${esc(source.posts.map((post) => inLang(post)).join(' · '))}">${plural(source.posts.length, ...tr(['artículo', 'artículos'], ['post', 'posts']))}</span>` : tr('Ninguno todavía', 'None yet')}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit-source>${tr('Editar', 'Edit')}<span class="sr-only">: ${esc(source.title)}</span></button>${rowMenu(`fuente-${source.id}`, source.title, `<button class="adm-btn danger" type="button" data-remove-source>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`;
    const chip = (key, text) => ({ href: listUrl('blog', { ver: 'fuentes', estado: key, tema, q }), text, count: shown({ estado: key }).length, on: estado === key });
    const empties = TOPICS.filter(([key]) => !sources.some((source) => source.topic === key && isReady(source)));
    return `${head('Blog', tr('Las fuentes se revisan una vez y se usan en todos los artículos que hagan falta. Al escribir solo aparecen las que cumplen los seis criterios.', 'Sources are reviewed once and used in as many posts as needed. When you write, only the ones that pass all six checks are offered.'),
        `<button class="adm-btn" type="button" data-new-source>${tr('Nueva fuente', 'New source')}</button>${sources.length ? downloadMenu([{ kind: 'sources', name: tr('Fuentes', 'Sources'), file: tr('fuentes', 'sources'), url: exportUrl }], tr('Toda la biblioteca.', 'The whole library.')) : ''}`)}
        ${blogTabs('fuentes')}
        ${sources.length ? filterBar({ label: tr('Buscar fuente', 'Search sources'), hint: tr('Título, autor o lo que respalda', 'Title, author or what it supports'), q, live: true, hidden: { ver: 'fuentes', estado }, chips: [chip('', tr('Todas', 'All')), chip('listas', tr('Listas para citar', 'Ready to cite')), chip('incompletas', tr('Por revisar', 'To review'))],
        selects: filterSelect('tema', tr('Tema', 'Topic'), [['', tr('Todos', 'All')], ...TOPICS.map(([key, text]) => [key, `${text} (${shown({ tema: key }).length})`])], tema) }) : ''}
        ${sources.length && empties.length ? `<p class="adm-note">${tr('Temas sin ninguna fuente lista:', 'Topics with no source ready:')} ${esc(empties.map(([, text]) => text).join(', '))}.</p>` : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Fuente', 'Source')}</th><th>${tr('Tipo y tema', 'Type and topic')}</th><th>${tr('Revisión', 'Review')}</th><th>${tr('La usan', 'Used in')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters({ estado, tema, q }) ? noMatches(5, listUrl('blog', { ver: 'fuentes' })) : empty(tr('La biblioteca está vacía. Usa «Nueva fuente» para guardar la primera.', 'The library is empty. Use “New source” to save the first one.'), 5, { name: 'blog' })}
        </tbody></table></div>`;
}

export function sourceForm(source) {
    const done = checksOf(source);
    return `<form novalidate><h2>${source ? tr('Editar fuente', 'Edit source') : tr('Nueva fuente', 'New source')}</h2><div class="adm-form">
        ${field('title', tr('Título del estudio o documento', 'Title of the study or document'), source?.title, { required: true, wide: true, attrs: 'maxlength="300" autofocus' })}
        ${field('author', tr('Autor o institución', 'Author or institution'), source?.author, { attrs: 'maxlength="200"' })}${field('year', tr('Año', 'Year'), source?.year ?? '', { type: 'number', attrs: 'min="1800" max="2100" inputmode="numeric"' })}
        ${field('url', tr('Dirección o DOI', 'Address or DOI'), source?.url, { type: 'url', wide: true, attrs: 'maxlength="500" placeholder="https://doi.org/…"', help: tr('Enlaza el documento original, no el resultado de un buscador.', 'Link to the original document, not to a search result.') })}
        ${select('origin', tr('Qué clase de fuente es', 'What kind of source it is'), [['', tr('Sin elegir', 'Not chosen')], ...ORIGINS.map(([key, es, en]) => [key, tr(es, en)])], source?.origin ?? '')}${select('topic', tr('Tema', 'Topic'), [['', tr('Sin elegir', 'Not chosen')], ...TOPICS], source?.topic ?? '')}
        ${field('supports', tr('Qué datos respalda', 'Which facts it supports'), source?.supports, { type: 'textarea', wide: true, attrs: 'maxlength="1000" rows="3"', help: tr('Escribe el dato y en qué página o sección está, para encontrarlo después.', 'Write the fact and the page or section it is on, so it can be found later.') })}
        ${fieldGroup(tr('Los seis criterios', 'The six checks'), CRITERIA.map(([key, es, en]) => check(`check_${key}`, tr(es, en), done.includes(key))).join(''))}
        </div>${formFoot()}</form>`;
}

// ---------- En Google ----------

const monthName = (month) => new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
const ADVICE = { title: () => tr('Muchos lo ven y pocos entran: prueba otro título y descripción.', 'Many people see it and few click: try another title and description.'), close: () => tr('Casi llega a la primera página: amplíalo o actualízalo.', 'Almost on the first page: expand or update it.') };

export function performanceView({ month, months, posts }) {
    const known = posts.filter((post) => post.clicks !== null);
    const sum = (name) => known.reduce((total, post) => total + post[name], 0);
    const number = (value) => new Intl.NumberFormat(locale()).format(value);
    const change = (post) => (post.clicks_before === null || post.clicks === null || post.clicks === post.clicks_before ? '' : `<br><span class="adm-muted adm-small">${post.clicks > post.clicks_before ? '+' : '−'}${number(Math.abs(post.clicks - post.clicks_before))} ${tr('que el mes anterior', 'vs. the month before')}</span>`);
    const row = (post) => `<tr><td class="is-main" data-label="${tr('Artículo', 'Post')}"><strong>${esc(inLang(post))}</strong><br><span class="adm-muted adm-small">${post.keyword ? `${esc(post.keyword)} · ` : ''}${tr('Actualizado', 'Updated')} ${day(post.updated_at)}</span>${advice(post) ? `<br><span class="adm-small">${ADVICE[advice(post)]()}</span>` : ''}</td>
        ${post.clicks === null ? `<td colspan="4" data-label="Google"><span class="adm-muted">${tr('No aparece en el archivo de este mes.', 'It isn’t in this month’s file.')}</span></td>`
        : `<td data-label="${tr('Clics', 'Clicks')}">${number(post.clicks)}${change(post)}</td><td data-label="${tr('Veces que salió', 'Impressions')}">${number(post.impressions)}</td><td data-label="${tr('Entran', 'Click rate')}">${number(ctr(post))} %</td><td data-label="${tr('Posición', 'Position')}">${post.position === null ? '—' : number(post.position)}</td>`}</tr>`;
    return `${head('Blog', tr('Cuántas personas ven y abren cada artículo desde Google. Los datos salen del archivo que descargas de Search Console.', 'How many people see and open each post from Google. The data comes from the file you download from Search Console.'), `<button class="adm-btn" type="button" data-load-performance>${tr('Cargar el archivo de un mes', 'Load a month’s file')}</button>`)}
        ${blogTabs('rendimiento')}
        ${months.length ? `<form novalidate class="adm-filters" data-month-form><label class="adm-field"><span>${tr('Mes', 'Month')}</span><select name="mes">${months.map((value) => `<option value="${esc(value)}"${value === month ? ' selected' : ''}>${esc(monthName(value))}</option>`).join('')}</select></label></form>
        <p class="adm-note">${esc(monthName(month))}: ${plural(sum('clicks'), ...tr(['clic', 'clics'], ['click', 'clicks']))}, ${tr('de', 'out of')} ${number(sum('impressions'))} ${tr('veces que algún artículo salió en Google.', 'times a post showed up on Google.')}</p>` : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Artículo', 'Post')}</th><th>${tr('Clics', 'Clicks')}</th><th>${tr('Veces que salió', 'Impressions')}</th><th>${tr('Entran', 'Click rate')}</th><th>${tr('Posición', 'Position')}</th></tr></thead><tbody>
        ${months.length ? posts.map(row).join('') : empty(tr('Todavía no se ha cargado ningún mes.', 'No month has been loaded yet.'), 5, { name: 'blog' })}
        </tbody></table></div>`;
}

export const performanceForm = (latest) => `<form novalidate><h2>${tr('Cargar el archivo de Search Console', 'Load the Search Console file')}</h2>
    <ol class="adm-steps"><li>${tr('En Search Console abre «Rendimiento» y elige las fechas del mes.', 'In Search Console, open “Performance” and pick the dates of the month.')}</li><li>${tr('Toca «Exportar» → «Descargar CSV» y abre la carpeta que baja.', 'Click “Export” → “Download CSV” and open the folder you get.')}</li><li>${tr('Elige aquí el archivo «Páginas.csv».', 'Choose the “Pages.csv” file here.')}</li></ol>
    <div class="adm-form">${select('month', tr('De qué mes es', 'Which month it covers'), Array.from({ length: 12 }, (_, step) => moveMonth(latest, -step)).map((month) => [month, monthName(month)]), moveMonth(latest, -1))}
    <label class="adm-field"><span>${tr('Archivo de páginas', 'Pages file')}</span><input type="file" accept=".csv,text/csv" data-performance-file required></label></div>
    <p class="adm-muted adm-small">${tr('Si ya cargaste ese mes, los datos nuevos cambian a los de antes.', 'If you already loaded that month, the new data replaces the old.')}</p>${formFoot(tr('Cargar', 'Load'))}</form>`;
