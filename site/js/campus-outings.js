// Mis salidas (#outings): el registro de campo de cada persona. Cada salida es una doble página de cuaderno con el mismo orden de
// la hoja impresa (field-sheet.js): arriba el contexto, a la izquierda lo observado, a la derecha las ideas y las preguntas. Se guarda
// mientras se escribe, sin fotos ni ubicación. Los datos están en campus-outings-store.js, sus cuentas en outing-rules.js, y el PDF
// en outing-sheet.js.
import { $, tr, lang, esc, courseText } from './ui.js';
import { backend, findCourse } from './data.js';
import { dayKey, onLeave } from './campus-activity.js';
import { day, count, grow, hours, holder, making, pdfText } from './campus-kit.js';
import { clearField } from './feel.js';
import { addDates, datesChanged } from './campus-dates.js';
import { mergeText } from './merge-text.js';
import { ask } from './ask.js';
import { turner as arrows, keepArrow, placeText } from './notebook-turn.js';
import { saveFile } from './save-file.js';
import { patch } from './campus-work-kit.js';
import { shiftDay, isDay } from './planner-rules.js';
import { readOutings, findOuting, saveOuting, removeOuting, newOutingId, nearlyFull, readBooks, findBook, outingsIn, currentBook, saveBook, removeBook, restoreBook } from './campus-outings-store.js';
import { SKIES, LIMITS, MAX_MEASURES, MEASURE_LIMITS, OUTINGS_KEY, BOOKS_KEY, FIRST_BOOK, BOOK_NAME, leafCount, leavesOf, sortOutings, mergePages, cleanOuting, isBlank, minutesOf, lastVisit, openQuestion, placesOf, matches, recordOf } from './outing-rules.js';

let tools = null;
let filter = { q: '', course: '' };
let draft = null; // una página nueva: no se guarda hasta que tenga algo escrito
let known = null; // la página abierta tal como estaba guardada la última vez que se miró
let timer = null;
let open = { id: '', leaf: 0 }; // en una salida abierta, la hoja que se ve
const icon = (name) => tools.icon(name);

// ── Textos y formas ──
const SKY = {
    sunny: [() => tr('Soleado', 'Sunny'), '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>'],
    cloudy: [() => tr('Nublado', 'Cloudy'), '<path d="M7 18.5a4 4 0 0 1-.4-8A5.6 5.6 0 0 1 17.4 9a4.8 4.8 0 0 1-.6 9.5Z"/>'],
    rain: [() => tr('Lluvia', 'Rain'), '<path d="M7 14.5a3.7 3.7 0 0 1-.3-7.4A5.4 5.4 0 0 1 17 5.8a4.4 4.4 0 0 1 .2 8.7Z"/><path d="m8.5 17.5-1.2 3M12.6 17.5l-1.2 3M16.7 17.5l-1.2 3"/>'],
    wind: [() => tr('Viento', 'Wind'), '<path d="M3 9h11a2.6 2.6 0 1 0-2.5-3.4M3 13h15.5a2.6 2.6 0 1 1-2.5 3.4M3 17h8.2a2 2 0 1 1-1.9 2.6"/>']
};
const skyIcon = (sky) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${SKY[sky][1]}</svg>`;
const clock = (time) => new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { hour: 'numeric', minute: '2-digit' }).format(new Date(`2026-01-01T${time}`));
const times = (outing) => [outing.start, outing.end].filter(Boolean).map(clock).join(' – ');
const lasted = (outing) => { const minutes = minutesOf(outing); return minutes ? hours(minutes * 60) : ''; };
const courseTitle = (id) => { const own = tools.items().find((item) => item.id === id); const course = own ? null : findCourse(id); return own ? own.text.title : course ? courseText(course).title : ''; };
const nameOf = (outing) => outing.place?.trim() || outing.goal?.trim() || tr('Salida sin lugar', 'Outing with no place');
const firstLine = (outing) => (outing.seen || outing.ideas || outing.goal || '').replace(/\s+/g, ' ').trim();
const href = (outing) => `#outings/${encodeURIComponent(outing.id)}`;
const bookHref = (id) => `#outings/notebook/${encodeURIComponent(id)}`;
const bookName = (book) => book?.name || tr('Mi cuaderno', 'My notebook');

// ── La doble página ──
// `edit`: con campos para escribir; si no, solo para leer. `tag`: rótulo de arriba («Ejemplo»). `level`: el título de cada columna.
const fact = (label, value, className = '') => `<div class="book-fact ${className}"><dt>${label}</dt><dd>${value ? esc(value) : '<span aria-hidden="true">—</span>'}</dd></div>`;
const field = (name, label, control, className = '', hint = '') => `<div class="book-fact ${className}"><label for="out-${name}">${label}${hint ? ` <small>${hint}</small>` : ''}</label>${control}</div>`;
const input = (name, outing, type = 'text', extra = '') => `<input id="out-${name}" data-out="${name}" type="${type}"${type === 'text' ? ` maxlength="${LIMITS[name]}" autocomplete="off"` : ''} value="${esc(outing[name] ?? '')}" ${extra}>`;
const column = (title, hint, body, className = '', level = 'h3') => `<section class="book-column ${className}"><${level}>${title}</${level}><p class="book-hint">${hint}</p>${body}</section>`;

const measureRow = ([what, value], index) => `<li><input type="text" data-measure="${index}" maxlength="${MEASURE_LIMITS[0]}" value="${esc(what)}" autocomplete="off" aria-label="${tr(`Medida ${index + 1}: qué mediste`, `Measurement ${index + 1}: what you measured`)}" placeholder="${index ? '' : tr('Temperatura del aire', 'Air temperature')}"><input type="text" data-value="${index}" maxlength="${MEASURE_LIMITS[1]}" value="${esc(value)}" autocomplete="off" aria-label="${tr(`Medida ${index + 1}: cuánto dio`, `Measurement ${index + 1}: the reading`)}" placeholder="${index ? '' : tr('18 °C', '64 °F')}"></li>`;
// Siempre queda un renglón libre para la siguiente, como en una hoja.
const measureRows = (list) => [...list, ...Array.from({ length: Math.max(0, Math.min(MAX_MEASURES, Math.max(2, list.length + 1)) - list.length) }, () => ['', ''])];

function sheet(outing, { edit = false, tag = '', level = 'h3', page = '', hidden = false } = {}) {
    const sky = edit
        ? `<fieldset class="book-sky"><legend>${tr('Clima', 'Weather')}</legend><div>${SKIES.map((name) => `<label><input class="sr-only" type="checkbox" data-sky="${name}"${outing.weather?.includes(name) ? ' checked' : ''}><span>${skyIcon(name)}${SKY[name][0]()}</span></label>`).join('')}</div></fieldset>`
        : `<div class="book-fact book-sky"><dt>${tr('Clima', 'Weather')}</dt><dd>${outing.weather?.length ? outing.weather.map((name) => `<span>${skyIcon(name)}${SKY[name][0]()}</span>`).join('') : '<span aria-hidden="true">—</span>'}</dd></div>`;
    const items = edit ? tools.items() : [];
    const area = (name, label, hint) => (edit
        ? column(`<label for="out-${name}">${label}</label>`, hint, `<textarea id="out-${name}" class="book-lines" data-out="${name}" rows="9" maxlength="${LIMITS[name]}" spellcheck="true">${esc(outing[name] ?? '')}</textarea>`, '', level)
        : column(label, hint, `<div class="book-lines">${esc(outing[name] ?? '') || '&nbsp;'}</div>`, '', level));
    const measures = edit
        ? `<ul class="book-measures" data-measures>${measureRows(outing.measures ?? []).map(measureRow).join('')}</ul>`
        : `<ul class="book-measures">${(outing.measures ?? []).map(([what, value]) => `<li><span>${esc(what)}</span><strong>${esc(value)}</strong></li>`).join('')}</ul>`;
    const next = edit
        ? `<textarea id="out-next" class="book-lines is-short" data-out="next" rows="2" maxlength="${LIMITS.next}" spellcheck="true" placeholder="${tr('¿Siguen los charcos si no llueve en tres días?', 'Are the puddles still there after three days without rain?')}">${esc(outing.next ?? '')}</textarea>`
        : `<div class="book-lines is-short">${esc(outing.next ?? '') || '&nbsp;'}</div>`;
    const list = edit ? 'div' : 'dl';
    return `<div class="hoja book${edit ? ' is-open' : ''}"${hidden ? ' hidden' : ''}>
        <div class="book-page is-left">${tag ? `<span class="book-tag">${tag}</span>` : ''}
            <${list} class="book-facts">
                ${edit ? field('date', tr('Fecha', 'Date'), input('date', outing, 'date', 'required')) : fact(tr('Fecha', 'Date'), day(outing.date, { day: 'numeric', month: 'short', year: 'numeric' }))}
                ${edit ? field('start', tr('Inicio', 'Start'), input('start', outing, 'time')) : fact(tr('Inicio', 'Start'), outing.start ? clock(outing.start) : '')}
                ${edit ? field('end', tr('Cierre', 'End'), input('end', outing, 'time')) : fact(tr('Cierre', 'End'), outing.end ? clock(outing.end) : '')}
                ${edit ? field('place', tr('Lugar', 'Place'), `${input('place', outing, 'text', 'list="out-places" aria-describedby="out-back"')}<datalist id="out-places">${placesOf(readOutings()).map((place) => `<option value="${esc(place)}"></option>`).join('')}</datalist>`, 'is-wide', tr('sendero o punto de referencia', 'trail or landmark')) : fact(tr('Lugar', 'Place'), outing.place, 'is-wide')}
                ${edit ? '' : sky}
            </${list}>${edit ? sky : ''}
            ${area('seen', tr('Lo que observé', 'What I observed'), tr('Lo que cualquiera vería en el mismo lugar', 'What anyone would see in the same place'))}
            ${edit || outing.measures?.length ? column(tr('Medidas', 'Measurements'), edit ? tr('Tamaños, cantidades, temperatura: lo que se pueda comparar', 'Sizes, counts, temperature: anything you can compare') : '', measures, 'is-measures', level) : ''}
            ${page ? `<span class="book-number">${page}</span>` : ''}
        </div>
        <div class="book-page is-right">
            <${list} class="book-facts">
                ${edit ? field('people', tr('Con quién fui', 'Who came with me'), input('people', outing), 'is-wide') : fact(tr('Con quién fui', 'Who came with me'), outing.people, 'is-half')}
                ${edit ? field('course', tr('Curso', 'Course'), `<select id="out-course" data-out="course"><option value="">${tr('Ninguno', 'None')}</option>${[...items.map((item) => item.id), ...(outing.course && !items.some((item) => item.id === outing.course) ? [outing.course] : [])].map((id) => `<option value="${esc(id)}"${id === outing.course ? ' selected' : ''}>${esc(courseTitle(id) || id)}</option>`).join('')}</select>`, 'is-wide') : outing.course ? fact(tr('Curso', 'Course'), courseTitle(outing.course), 'is-half') : ''}
                ${edit ? field('goal', tr('Objetivo de la salida', 'Goal of the outing'), input('goal', outing), 'is-row') : fact(tr('Objetivo de la salida', 'Goal of the outing'), outing.goal, 'is-row')}
            </${list}>
            ${area('ideas', tr('Mis ideas y preguntas', 'My ideas and questions'), tr('Lo que supones y falta comprobar', 'What you assume and still need to check'))}
            ${column(edit ? `<label for="out-next">${tr('Una pregunta para la próxima visita', 'A question for the next visit')}</label>` : tr('Una pregunta para la próxima visita', 'A question for the next visit'), '', next, 'is-next', level)}
        </div>
    </div>`;
}

// Una hoja agregada a la salida: solo renglones, con las mismas dos columnas.
const pageText = (at) => [tr('Más observaciones', 'More observations'), tr('Más ideas y preguntas', 'More ideas and questions')][at];
function extraBook(outing, leaf, { edit = false, level = 'h3', page = '', hidden = false } = {}) {
    const pair = outing.pages?.[leaf - 1] ?? ['', ''];
    const side = (at) => `<div class="book-page ${at ? 'is-right' : 'is-left'}"><p class="book-from">${at ? tr(`Página ${leaf + 1} de esta salida`, `Page ${leaf + 1} of this outing`) : `<strong data-book-name>${esc(nameOf(outing))}</strong> · ${day(outing.date, { day: 'numeric', month: 'short', year: 'numeric' })}`}</p>${edit
        ? column(`<label for="out-page-${leaf}-${at}">${pageText(at)}</label>`, '', `<textarea id="out-page-${leaf}-${at}" class="book-lines" data-page="${at}" rows="14" maxlength="${LIMITS.seen}" spellcheck="true">${esc(pair[at])}</textarea>`, '', level)
        : column(pageText(at), '', `<div class="book-lines">${esc(pair[at]) || '&nbsp;'}</div>`, '', level)}${!at && page ? `<span class="book-number">${page}</span>` : ''}</div>`;
    return `<div class="hoja book is-extra${edit ? ' is-open' : ''}" data-leaf="${leaf}"${hidden ? ' hidden' : ''}>${side(0)}${side(1)}</div>`;
}
// Pasar las hojas: atrás, en cuál va y adelante; al lado, agregar otra.
const turner = (at, total, label, more = '') => arrows(at, total, label, { icon, more });

// Ejemplo de la primera página: sale del artículo «Cómo empezar un cuaderno de campo» (posts.js).
const example = () => ({
    id: 'ejemplo', date: dayKey(), start: '07:10', end: '08:00', weather: ['cloudy'], place: tr('Sendero del bosque, parte baja', 'Forest trail, low part'), people: tr('Una amiga', 'A friend'),
    goal: tr('Conocer el sendero y llenar mi primera página', 'Get to know the trail and fill my first page'),
    seen: tr('El suelo estaba húmedo y había charcos en la parte baja.\nUna huella junto al charco más grande.', 'The ground was damp and there were puddles in the low part.\nOne track next to the biggest puddle.'),
    ideas: tr('Creo que llovió durante la noche.\n¿De qué animal es la huella?', 'I think it rained overnight.\nWhich animal left the track?'),
    measures: [[tr('Largo de la huella', 'Length of the track'), '6 cm']], next: tr('¿Siguen los charcos en la parte baja si no llueve en tres días?', 'Are the puddles in the low part still there after three days without rain?'),
    pages: [[tr('Al volver, el agua del charco ya no tenía barro.\nDos aves tomaban agua en la orilla.', 'On the way back, the puddle water was no longer muddy.\nTwo birds were drinking at the edge.'), tr('¿Vienen siempre a la misma hora?', 'Do they always come at the same time?')]]
});
let exampleLeaf = 0;
const exampleHtml = () => { const outing = example(); const total = outing.pages.length + 1; return `${exampleLeaf ? extraBook(outing, exampleLeaf, { page: String(exampleLeaf + 1) }) : sheet(outing, { tag: tr('Ejemplo', 'Example'), page: '1' })}
        ${turner(exampleLeaf, total, placeText(exampleLeaf, total), readBooks().length ? '' : `<button class="btn btn-primary" type="button" data-out-begin>${icon('plus')} ${tr('Comenzar mi cuaderno', 'Start my notebook')}</button>`)}`; };

// ── Lista ──
const shownOutings = () => readOutings().filter((outing) => (!filter.course || outing.course === filter.course) && (!filter.q.trim() || matches(outing, filter.q, courseTitle(outing.course))));
const filtering = () => Boolean(filter.q.trim() || filter.course);
function entry(outing) {
    const meta = [times(outing), lasted(outing), outing.course ? courseTitle(outing.course) : ''].filter(Boolean);
    return `<li><a class="out-row" href="${href(outing)}">
        <time class="out-date" datetime="${outing.date}"><b>${day(outing.date, { day: 'numeric' })}</b>${day(outing.date, { month: 'short' }).replace('.', '')}</time>
        <span class="out-about"><strong>${esc(nameOf(outing))}</strong>${meta.length ? `<small>${meta.map(esc).join(' · ')}</small>` : ''}
            ${firstLine(outing) ? `<span class="out-line">${esc(firstLine(outing))}</span>` : ''}${outing.next ? `<span class="out-next">${icon('flag')}<span>${esc(outing.next)}</span></span>` : ''}</span>
        <span class="out-sky">${(outing.weather ?? []).map((sky) => `<span title="${SKY[sky][0]()}">${skyIcon(sky)}<span class="sr-only">${SKY[sky][0]()}</span></span>`).join('')}</span></a></li>`;
}
function timeline(list) {
    const years = Map.groupBy ? Map.groupBy(list, ({ date }) => date.slice(0, 4)) : list.reduce((map, outing) => map.set(outing.date.slice(0, 4), [...map.get(outing.date.slice(0, 4)) ?? [], outing]), new Map());
    return [...years].map(([year, entries]) => `<section class="out-year" aria-labelledby="out-${year}"><h2 id="out-${year}">${year}</h2><ol class="out-list">${entries.map(entry).join('')}</ol></section>`).join('');
}
function listHtml() {
    const all = readOutings();
    const list = shownOutings();
    if (filtering()) {
        return `<p class="campus-count" role="status">${count(list.length, 'salida encontrada', 'salidas encontradas', 'outing found', 'outings found')}</p>${list.length ? timeline(list)
            : `<div class="campus-empty is-row"><p>${tr('Ninguna salida coincide con tu búsqueda.', 'No outings match your search.')}</p><button class="btn btn-outline btn-small" type="button" data-out-clear>${tr('Quitar filtros', 'Clear filters')}</button></div>`}`;
    }
    if (!all.length) return '';
    const open = openQuestion(all);
    const asked = open && open.outing.id !== all[0].id ? `<aside class="out-asked">${icon('flag')}<p><strong>${tr('Quedó una pregunta', 'You left a question')}</strong> ${tr(`en ${esc(nameOf(open.outing))}, el ${day(open.outing.date, { day: 'numeric', month: 'long' })}:`, `at ${esc(nameOf(open.outing))}, on ${day(open.outing.date, { month: 'long', day: 'numeric' })}:`)} <q>${esc(open.question)}</q></p><a class="btn btn-outline btn-small" href="#outings/new/${encodeURIComponent(open.outing.id)}">${tr('Anotar otra visita', 'Log another visit')}</a></aside>` : '';
    return `${asked}<div class="out-older">${timeline(all)}</div>`;
}
// «Mis cuadernos»: cada uno con su nombre, cuántas páginas tiene y adónde fuiste.
function shelfHtml() {
    const cards = readBooks().map((book, index) => {
        const inside = outingsIn(book.id);
        const pages = leavesOf(inside).length;
        const facts = inside.length ? [count(pages, 'página', 'páginas', 'page', 'pages'), tr(`última salida: ${day(inside[0].date, { dateStyle: 'medium' })}`, `last outing: ${day(inside[0].date, { dateStyle: 'medium' })}`)].join(' · ') : tr('En blanco', 'Blank');
        return `<li class="out-book" data-book="${esc(book.id)}" data-cover="${index % 4}"><a href="${bookHref(book.id)}"><span class="out-cover" aria-hidden="true"></span><span class="out-book-text"><strong>${esc(bookName(book))}</strong><small>${facts}</small>${inside.length ? `<small class="out-book-places">${esc(placesOf(inside).slice(0, 3).join(', '))}</small>` : ''}<span class="out-book-go">${tr('Abrir y seguir escribiendo', 'Open and keep writing')} ${icon('arrow')}</span></span></a>
            <button class="out-book-remove" type="button" data-book-remove="${esc(book.id)}" aria-label="${esc(tr(`Borrar ${bookName(book)}`, `Delete ${bookName(book)}`))}">${icon('trash')}</button></li>`;
    }).join('');
    return `<section class="out-shelf" aria-labelledby="out-shelf"><h2 id="out-shelf">${tr('Mis cuadernos', 'My notebooks')}</h2><ul>${cards}<li class="out-book is-new"><button type="button" data-out-begin>${icon('plus')}<span>${tr('Nuevo cuaderno', 'New notebook')}</span></button></li></ul></section>`;
}
const actions = (some) => `<div class="campus-toolbar">
        <button class="btn btn-outline btn-small" type="button" data-out-blank>${icon('printer')} ${tr('Imprimir una hoja en blanco', 'Print a blank sheet')}</button>
        ${some ? `<button class="btn btn-outline btn-small" type="button" data-out-record>${icon('download')} ${tr('Registro de campo', 'Field record')}</button>` : ''}
        ${readBooks().length ? `<a class="btn btn-primary btn-small" href="#outings/new">${icon('plus')} ${tr('Nueva salida', 'New outing')}</a>` : `<button class="btn btn-primary btn-small" type="button" data-out-begin>${icon('plus')} ${tr('Comenzar mi cuaderno', 'Start my notebook')}</button>`}</div>`;
function listView(items) {
    const all = readOutings();
    const courses = [...new Set(all.map(({ course }) => course).filter(Boolean))];
    if (filter.course && !courses.includes(filter.course)) filter.course = '';
    const head = `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mis salidas', 'My outings')}</h1>
        <p class="campus-sub">${tr('Un cuaderno para tus salidas de campo: dónde fuiste, qué viste y qué te quedó por averiguar. Se guarda solo, en «Mis cuadernos».', 'A notebook for your field outings: where you went, what you saw and what you still want to find out. It saves on its own, in “My notebooks”.')}</p></div>${actions(all.length)}</div>`;
    const sample = `<p class="campus-sub">${tr('Es un ejemplo, con lo que explica el artículo', 'This is an example, based on the article')} <a href="./article.html?post=cuaderno-de-campo">${tr('Cómo empezar un cuaderno de campo', 'How to start a field notebook')}</a>. ${tr('El tuyo empieza en blanco, con estas mismas dos páginas.', 'Yours starts blank, with these same two pages.')}</p><div data-example>${exampleHtml()}</div>`;
    if (!readBooks().length) return `${head}<section class="out-example" aria-labelledby="out-example"><h2 id="out-example">${tr('Así se llena un cuaderno', 'How to fill in a notebook')}</h2>${sample}</section>${privacy()}`;
    const guide = `<details class="out-example out-guide"><summary>${tr('Ver el ejemplo de cómo se llena', 'See the example of how to fill it in')}</summary>${sample}</details>`;
    const { minutes, places, count: total } = recordOf(all);
    return `${head}${nearlyFull() ? `<p class="out-full" role="note">${tr('Tu cuaderno está casi lleno. Baja tu registro de campo y borra páginas viejas para seguir anotando.', 'Your notebook is almost full. Download your field record and delete old pages to keep writing.')}</p>` : ''}${guide}${shelfHtml()}
        ${all.length ? `<h2 class="out-all">${tr('Todas mis salidas', 'All my outings')}</h2>` : ''}
        ${all.length > 3 ? `<div class="campus-box out-bar"><p class="out-sum">${[count(total, 'salida', 'salidas', 'outing', 'outings'), places.length ? count(places.length, 'lugar', 'lugares', 'place', 'places') : '', minutes ? tr(`${hours(minutes * 60)} en el campo`, `${hours(minutes * 60)} in the field`) : ''].filter(Boolean).join(' · ')}</p>
            ${courses.length ? `<label class="out-course"><span class="sr-only">${tr('Curso', 'Course')}</span><select id="out-filter"><option value="">${tr('Todos los cursos', 'All courses')}</option>${courses.map((id) => `<option value="${esc(id)}"${id === filter.course ? ' selected' : ''}>${esc(courseTitle(id) || id)}</option>`).join('')}</select></label>` : ''}
            <label class="campus-filter"><span class="sr-only">${tr('Buscar en mis salidas', 'Search my outings')}</span>${icon('search')}<input id="out-q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" value="${esc(filter.q)}" placeholder="${tr('Lugar, especie, palabra…', 'Place, species, word…')}"></label></div>` : ''}
        <div id="out-results" class="out-results">${listHtml()}</div>${privacy()}`;
}
const privacy = () => `<p class="out-privacy">${icon('lock')}<span>${tr('Estas páginas son para ti: no salen en el panel del equipo. No escribas nombres de menores ni el punto exacto de una especie amenazada.', 'These pages are for you: they do not show in the team’s panel. Leave out children’s names and the exact spot of a threatened species.')}</span></p>`;

// ── Una página abierta ──
// Las salidas de un cuaderno, también la que se empezó y sigue en blanco.
const inBook = (id) => { const list = outingsIn(id); return draft?.book === id && !list.some((outing) => outing.id === draft.id) ? sortOutings([draft, ...list]) : list; };
const openOuting = (id) => findOuting(id) ?? (draft?.id === id ? draft : null);
function start(from, book = currentBook()) {
    const base = { id: newOutingId(), book, date: dayKey() };
    const before = from && findOuting(from);
    draft = before ? { ...base, place: before.place, course: before.course, people: before.people } : isDay(from) ? { ...base, date: from } : from && findCourse(from) ? { ...base, course: from } : base;
    draft = cleanOuting(draft);
    // La dirección es la del cuaderno: así «Atrás», recargar y volver a dibujar no abren otra página en blanco.
    history.replaceState(null, '', bookHref(book));
    return draft;
}
// Un cuaderno se abre donde se dejó: en sus páginas en blanco o en la última salida. `more`: con dos páginas nuevas.
function openBook(id, more) {
    if (!findBook(id) && id !== FIRST_BOOK) return null;
    if (draft?.book === id && !findOuting(draft.id)) { history.replaceState(null, '', bookHref(id)); return draft; }
    const [latest] = outingsIn(id);
    if (!latest || more) return start('', id);
    history.replaceState(null, '', href(latest));
    return latest;
}
function begin() {
    const books = readBooks();
    const book = { id: books.length ? newOutingId() : FIRST_BOOK, name: books.length ? tr(`Cuaderno ${books.length + 1}`, `Notebook ${books.length + 1}`) : tr('Mi cuaderno', 'My notebook') };
    if (saveBook(book)) { tools.toast(tr('Este navegador no deja guardar. Revisa si estás en modo privado.', 'This browser isn’t letting us save. Check whether you are in private mode.')); return; }
    draft = null;
    location.hash = bookHref(book.id);
}
const backHtml = (outing) => {
    const before = lastVisit(readOutings(), outing);
    return before ? `<div class="out-asked">${icon('flag')}<p>${tr(`Ya estuviste aquí el ${day(before.date)}.`, `You were here on ${day(before.date)}.`)}${before.next ? ` ${tr('Te preguntaste:', 'You asked yourself:')} <q>${esc(before.next.trim())}</q>` : ''}</p><a class="campus-more" href="${href(before)}">${tr('Ver esa página', 'See that page')} ${icon('arrow')}</a></div>` : '';
};
const ownLeaves = (root) => root.querySelectorAll('.book').length;
// En qué página del cuaderno está la hoja a la vista. `own`: cuántas hojas tiene ahora la salida abierta.
function placeIn(outing, leaf, own) {
    const list = inBook(outing.book ?? FIRST_BOOK).slice().reverse();
    const at = list.findIndex(({ id }) => id === outing.id);
    const size = (entry) => (entry.id === outing.id ? own : leafCount(entry));
    return { at: list.slice(0, at).reduce((sum, entry) => sum + size(entry), leaf), total: list.reduce((sum, entry) => sum + size(entry), 0), before: list[at - 1], after: list[at + 1] };
}
const bookIdOf = (outing) => (findBook(outing.book) ? outing.book : FIRST_BOOK);
const openTurner = (outing, leaf, own) => {
    const { at, total } = placeIn({ ...outing, book: bookIdOf(outing) }, leaf, own);
    return turner(at, total, placeText(at, total), `${leaf > 1 ? `<button class="campus-link-btn" type="button" data-out-less>${tr('Quitar esta página', 'Remove this page')}</button>` : ''}<button class="btn btn-outline btn-small" type="button" data-out-more>${icon('plus')} ${tr('Agregar 2 páginas', 'Add 2 pages')}</button>`);
};
const openNow = () => findOuting(form().dataset.outing) ?? draft ?? cleanOuting(written(form()));
// Deja a la vista una hoja de la salida abierta. Los renglones se miden al mostrarla: escondida no tienen alto.
function showLeaf(leaf) {
    const root = form();
    const own = ownLeaves(root);
    open = { id: root.dataset.outing, leaf: Math.max(0, Math.min(own - 1, leaf)) };
    root.querySelectorAll('.book').forEach((node, at) => { node.hidden = at !== open.leaf; });
    for (const area of root.querySelectorAll('.book:not([hidden]) textarea')) grow(area);
    document.querySelector('[data-open-turn]').innerHTML = openTurner(openNow(), open.leaf, own);
}
// Pasa la hoja. Al llegar al borde de una salida sigue con la otra del mismo cuaderno.
function turnOpen(step) {
    saveOpenOuting();
    const root = form();
    const next = open.leaf + step;
    if (next >= 0 && next < ownLeaves(root)) { showLeaf(next); keepArrow(document.querySelector('[data-open-turn]'), step); return; }
    const now = openNow();
    const { before, after } = placeIn({ ...now, book: bookIdOf(now) }, open.leaf, ownLeaves(root));
    const other = step > 0 ? after : before;
    if (!other) return;
    turning = step;
    const leaf = step > 0 ? 0 : leafCount(other) - 1;
    location.hash = other.id === draft?.id ? bookHref(other.book) : `${href(other)}/${leaf + 1}`;
}
// Dos páginas más: la de los datos y la de los renglones, como en el ejemplo.
function addPages() {
    saveOpenOuting();
    const now = openNow();
    const book = bookIdOf(now);
    const blank = draft && !findOuting(draft.id) && draft.book === book;
    if (blank) tools.toast(tr('Ya tienes dos páginas en blanco: empieza por ellas.', 'You already have two blank pages: start with those.'));
    if (blank && draft.id === now.id) { showLeaf(0); $('out-place').focus(); return; }
    location.hash = `${bookHref(book)}/add`;
}
async function removeLeaf() {
    const root = form();
    const page = root.querySelector('.book:not([hidden])');
    const has = [...page.querySelectorAll('textarea')].some((node) => node.value.trim());
    if (has && !await ask({ icon: 'delete', title: tr('¿Quitar esta página?', 'Remove this page?'), text: tr('Se borra lo que escribiste en ella. Las demás páginas de la salida quedan igual.', 'What you wrote on it will be deleted. The other pages of this outing stay the same.'), cancel: tr('Conservarla', 'Keep it'), options: [{ value: true, label: tr('Quitar', 'Remove'), tone: 'danger' }] })) return;
    const pages = written(root).pages.filter((_, at) => at !== open.leaf - 1);
    setPages(root, pages);
    saveOpenOuting();
    showLeaf(open.leaf - 1);
    document.querySelector('[data-out-more]')?.focus();
}
// Pone en el formulario las hojas agregadas que recibe, sin tocar la que ya dice lo mismo.
function setPages(root, given) {
    const pages = given.length ? given : [['', '']]; // la segunda página siempre está
    const now = cleanOuting(written(root)) ?? known;
    const books = () => [...root.querySelectorAll('.book.is-extra')];
    while (books().length > pages.length) books().at(-1).remove();
    pages.forEach((pair, at) => {
        if (!books()[at]) root.insertAdjacentHTML('beforeend', extraBook({ ...now, pages: [] }, at + 1, { edit: true, level: 'h2', hidden: true }));
        books()[at].querySelectorAll('[data-page]').forEach((node, side) => { if (node.value !== pair[side]) node.value = pair[side]; });
    });
}
function pageView(outing, leaf = open.id === outing.id ? open.leaf : 0) {
    const stored = Boolean(findOuting(outing.id));
    const book = findBook(bookIdOf(outing)) ?? { id: FIRST_BOOK, name: '' };
    const all = outingsIn(book.id);
    const at = all.findIndex(({ id }) => id === outing.id);
    const own = leafCount(outing);
    const shown = Math.max(0, Math.min(own - 1, leaf));
    const first = placeIn({ ...outing, book: book.id }, 0, own).at;
    open = { id: outing.id, leaf: shown };
    const step = (other, label, name) => (other ? `<a class="campus-more" href="${href(other)}">${name === 'back' ? icon('back') : ''}${label}${name === 'back' ? '' : icon('arrow')}<span class="sr-only">: ${esc(nameOf(other))}</span></a>` : '<span></span>');
    known = findOuting(outing.id);
    return `<div class="campus-page-head is-row out-head"><div><a class="campus-more" href="#outings">${icon('back')} ${tr('Mis salidas', 'My outings')}</a>
            <div class="out-title"><h1 id="view-title">${esc(bookName(book))}</h1><button class="campus-link-btn" type="button" data-book-rename="${esc(book.id)}">${tr('Cambiar nombre', 'Rename')}</button></div>
            <p class="out-saved" role="status" data-out-status>${statusText()}</p></div>
            <div class="campus-toolbar"><button class="btn btn-outline btn-small" type="button" data-out-remove${stored ? '' : ' hidden'}>${icon('trash')} ${tr('Borrar esta salida', 'Delete this outing')}</button>
                <button class="btn btn-outline btn-small" type="button" data-out-print>${icon('printer')} ${tr('Imprimir', 'Print')}</button>
                <button class="btn btn-primary btn-small" type="button" data-out-pdf>${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button></div></div>
        <div id="out-back" data-out-back>${backHtml(outing)}</div>
        <form class="out-form" data-outing="${esc(outing.id)}" novalidate><input type="hidden" data-out="book" value="${esc(outing.book ?? '')}">${sheet(outing, { edit: true, level: 'h2', page: String(first + 1), hidden: shown > 0 })}${Array.from({ length: own - 1 }, (_, n) => extraBook(outing, n + 1, { edit: true, level: 'h2', page: String(first + n + 2), hidden: shown !== n + 1 })).join('')}</form>
        <div data-open-turn>${openTurner(outing, shown, own)}</div>
        <div class="out-done"><p>${tr('Lo que escribes se guarda solo en este cuaderno.', 'What you write saves on its own in this notebook.')}</p><a class="btn btn-primary" href="#outings">${tr('Listo, ver mis cuadernos', 'Done, see my notebooks')}</a></div>
        ${at >= 0 && all.length > 1 ? `<nav class="out-steps" aria-label="${tr('Otras páginas', 'Other pages')}">${step(all[at + 1], tr('Salida anterior', 'Earlier outing'), 'back')}${step(all[at - 1], tr('Salida siguiente', 'Later outing'), 'next')}</nav>` : ''}${privacy()}`;
}

export function outingsView(items, route) {
    if (timer) saveOpenOuting(); // se vuelve a dibujar (otro idioma, por ejemplo) con algo recién escrito
    const [id, from, more] = route.rest;
    const outing = id === 'nueva' ? start(from) : id === 'cuaderno' ? openBook(from, more === 'add') : id ? openOuting(id) : null;
    if (!outing) return listView(items);
    // «#outings/<salida>/3» abre su tercera hoja. La dirección vuelve a la de la salida.
    const direct = id !== 'nueva' && id !== 'cuaderno';
    if (from && direct) history.replaceState(null, '', href(outing));
    adding = more === 'add';
    return pageView(outing, direct && Number(from) > 0 ? Number(from) - 1 : direct ? undefined : 0);
}
let adding = false; // se pidieron dos páginas: el cursor va al primer renglón
let turning = 0; // se pasó la hoja hacia otra salida: el teclado sigue en la flecha
export function outingsReady() {
    for (const area of document.querySelectorAll('.out-form .book:not([hidden]) textarea')) grow(area);
    const [fresh, step] = [adding, turning];
    // Después de que la vista ponga el foco en su título.
    if (fresh || step) queueMicrotask(() => { if (!form()) return; if (fresh) $('out-place').focus(); else keepArrow(document.querySelector('[data-open-turn]'), step); });
    [adding, turning] = [false, 0];
}
// ── Guardar ── al escribir, con lo que haya llegado de otra pestaña o de otro dispositivo.
const form = () => document.querySelector('.out-form');
let problem = '';
let sync = 'saved';
const unsent = () => { try { return localStorage.getItem(`solara-unsent:${OUTINGS_KEY}`) !== null; } catch { return false; } };
function statusText() {
    if (problem === 'full') return tr('No cabe más en tu cuaderno: lo último no se guardó. Baja tu registro de campo y borra páginas viejas.', 'Your notebook is full, so your last change was not saved. Download your field record and delete old pages.');
    if (problem) return tr('No se pudo guardar en este navegador. Copia lo que escribiste antes de salir.', 'It could not be saved in this browser. Copy what you wrote before you leave.');
    if (!known) return backend ? tr('Se guarda en tu cuenta mientras escribes.', 'It saves to your account as you type.') : tr('Se guarda mientras escribes, solo en este navegador.', 'It saves as you type, only in this browser.');
    if (!backend) return tr('Guardada en este navegador.', 'Saved in this browser.');
    if (!unsent()) return tr('Guardada en tu cuenta.', 'Saved to your account.');
    return ['offline', 'expired', 'rejected'].includes(sync) ? tr('Guardada en este navegador. Falta enviarla a tu cuenta.', 'Saved in this browser. It still has to reach your account.') : tr('Guardando en tu cuenta…', 'Saving to your account…');
}
const paintStatus = () => { const node = document.querySelector('[data-out-status]'); if (node && node.textContent !== statusText()) node.textContent = statusText(); node?.toggleAttribute('data-problem', Boolean(problem)); };

const written = (root) => ({
    id: root.dataset.outing,
    ...Object.fromEntries([...root.querySelectorAll('[data-out]')].map((node) => [node.dataset.out, node.value])),
    weather: [...root.querySelectorAll('[data-sky]:checked')].map((node) => node.dataset.sky),
    measures: [...root.querySelectorAll('[data-measure]')].map((node) => [node.value, root.querySelector(`[data-value="${node.dataset.measure}"]`).value]),
    pages: [...root.querySelectorAll('.book.is-extra')].map((book) => [...book.querySelectorAll('[data-page]')].map((node) => node.value))
});
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
// Lo escrito aquí más lo que cambió en otro lado desde la última vez.
function together(own, stored) {
    if (!stored) return own;
    const merged = { id: own.id };
    for (const name of new Set([...Object.keys(own), ...Object.keys(stored)])) {
        const was = known?.[name];
        if (name === 'pages' && !same(own.pages, was) && !same(stored.pages, was)) {
            merged.pages = mergePages(was, own.pages, stored.pages);
            continue;
        }
        merged[name] = same(own[name], was) ? stored[name] : same(stored[name], was) ? own[name] : ['seen', 'ideas'].includes(name) ? mergeText(was ?? '', own[name] ?? '', stored[name] ?? '') : own[name];
    }
    return merged;
}
// Escribe en los campos lo que llegó de otro lado, sin mover el cursor de quien está escribiendo.
function show(root, outing) {
    for (const node of root.querySelectorAll('[data-out]')) {
        const value = outing[node.dataset.out] ?? '';
        if (node.value === value || (!node.value.trim() && !value)) continue;
        const [from, to] = node === document.activeElement && node.matches('textarea, input[type="text"]') ? [node.selectionStart, node.selectionEnd] : [];
        node.value = value;
        if (from !== undefined) node.setSelectionRange(from, to);
        if (node.matches('textarea')) grow(node);
    }
    if (!same(cleanOuting({ ...outing, pages: written(root).pages })?.pages, outing.pages)) { setPages(root, outing.pages ?? []); showLeaf(open.leaf); }
    for (const node of root.querySelectorAll('[data-sky]')) node.checked = Boolean(outing.weather?.includes(node.dataset.sky));
    const box = root.querySelector('[data-measures]');
    if (!box.contains(document.activeElement)) box.innerHTML = measureRows(outing.measures ?? []).map(measureRow).join('');
}
export function saveOpenOuting() {
    clearTimeout(timer);
    timer = null;
    const root = form();
    if (!root) return;
    const values = written(root);
    // Una fecha a medio escribir llega vacía: se conserva la que había.
    const own = cleanOuting({ ...values, date: isDay(values.date) ? values.date : (known ?? draft)?.date ?? dayKey() });
    const stored = findOuting(own.id);
    if (!known && !stored && isBlank(own)) { draft = own; return; }
    const next = cleanOuting(together(own, stored)) ?? own;
    problem = saveOuting(next);
    if (!problem) {
        known = findOuting(own.id);
        if (draft?.id === own.id) { draft = null; history.replaceState(null, '', href(own)); }
        document.querySelector('[data-out-remove]').hidden = false;
        if (!same(next, own)) show(root, next);
    }
    paintStatus();
    for (const node of root.querySelectorAll('[data-book-name]')) node.textContent = nameOf(next);
    patch(document.querySelector('[data-out-back]'), backHtml(next));
}
// Cambió en otra pestaña o en otro dispositivo mientras la página está abierta.
function refresh() {
    const root = form();
    if (!root || !known) return;
    const stored = findOuting(known.id);
    if (!stored || same(stored, known)) return;
    saveOpenOuting();
}

// ── PDF, impresión y registro ──
const sheets = () => import('./outing-sheet.js');
// En el papel, lo de las hojas agregadas sigue debajo de su columna.
const whole = (outing, name, at) => [outing[name], ...(outing.pages ?? []).map((pair) => pair[at])].filter((part) => part?.trim()).join('\n\n');
const forPaper = (outing) => ({ ...outing, seen: whole(outing, 'seen', 0), ideas: whole(outing, 'ideas', 1), courseTitle: courseTitle(outing.course) });
const fileName = (outing) => `solara-${tr('salida', 'outing')}-${outing.date}.pdf`;
const busy = (button, work, text = pdfText()) => making(button, text, work, tools.toast);
const paperText = () => tr('Preparando la hoja…', 'Preparing the page…');
const openPage = () => { saveOpenOuting(); return findOuting(form().dataset.outing) ?? draft; };

function recordDialog() {
    const all = readOutings();
    const picked = new Set(shownOutings().map(({ id }) => id));
    const dialog = document.createElement('dialog');
    dialog.className = 'keys-dialog out-record';
    dialog.setAttribute('aria-labelledby', 'out-record-title');
    dialog.innerHTML = `<div class="section-dialog-head"><h2 id="out-record-title">${tr('Registro de campo', 'Field record')}</h2><button class="icon-btn" type="button" data-close aria-label="${tr('Cerrar', 'Close')}">✕</button></div>
        <form method="dialog" class="out-record-body"><p>${tr('Un solo documento con las salidas que elijas: la portada lleva los lugares, las fechas y las horas. Sirve para postular a algo y mostrar lo que has hecho en el campo.', 'One document with the outings you choose: the cover lists the places, dates and hours. Use it when you apply for something and want to show what you have done in the field.')}</p>
            <div class="out-pick-head"><strong data-total role="status"></strong><button class="campus-link-btn" type="button" data-all></button></div>
            <ul class="out-pick">${all.map((outing) => `<li><label><input type="checkbox" value="${esc(outing.id)}"${picked.has(outing.id) ? ' checked' : ''}><span><strong>${esc(nameOf(outing))}</strong><small>${[day(outing.date, { dateStyle: 'medium' }), lasted(outing)].filter(Boolean).join(' · ')}</small></span></label></li>`).join('')}</ul>
            <label class="out-full-pages"><input type="checkbox" data-full checked><span>${tr('Agregar la página completa de cada salida', 'Add the full page of each outing')}</span></label>
            <p class="muted">${tr('Dice que es un registro tuyo y que Solara no lo verificó.', 'It says that it is your own record and that Solara did not verify it.')}</p>
            <button class="btn btn-primary" type="button" data-make>${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button></form>`;
    const boxes = () => [...dialog.querySelectorAll('.out-pick input')];
    const chosen = () => boxes().filter((box) => box.checked);
    const paint = () => {
        dialog.querySelector('[data-total]').textContent = tr(`${chosen().length} de ${all.length} elegidas`, `${chosen().length} of ${all.length} selected`);
        dialog.querySelector('[data-all]').textContent = chosen().length === all.length ? tr('Quitar todas', 'Clear all') : tr('Elegir todas', 'Select all');
        dialog.querySelector('[data-make]').disabled = !chosen().length;
    };
    dialog.addEventListener('change', paint);
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
        if (event.target.closest('[data-all]')) { const every = chosen().length !== boxes().length; for (const box of boxes()) box.checked = every; paint(); }
        const make = event.target.closest('[data-make]');
        if (make) busy(make, async () => {
            const ids = new Set(chosen().map((box) => box.value));
            const { recordPdf } = await sheets();
            saveFile(await recordPdf(all.filter(({ id }) => ids.has(id)).reverse().map(forPaper), { language: lang(), name: holder(), full: dialog.querySelector('[data-full]').checked }), `solara-${tr('registro-de-campo', 'field-record')}.pdf`);
            dialog.close();
            tools.toast(tr('Registro de campo descargado en PDF.', 'Field record downloaded as a PDF.'), { tone: 'done' });
        });
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    paint();
    dialog.showModal();
}

async function remove() {
    const outing = openPage();
    const sure = await ask({ icon: 'delete', title: tr('¿Borrar esta salida?', 'Delete this outing?'), text: tr(`Se borran las páginas de ${nameOf(outing)}. Lo demás del cuaderno queda igual.`, `The pages for ${nameOf(outing)} will be deleted. The rest of the notebook stays the same.`), cancel: tr('Conservarla', 'Keep it'), options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] });
    if (!sure) return;
    known = null;
    draft = null;
    document.querySelector('.out-form')?.remove();
    removeOuting(outing.id);
    location.hash = '#outings';
    tools.toast(`${tr('Salida borrada.', 'Outing deleted.')} <button type="button" class="campus-link-btn" data-out-undo="1">${tr('Deshacer', 'Undo')}</button>`, { seconds: 12, key: 'outing' });
    removed = outing;
}
let removed = null;
let lost = null; // el último cuaderno borrado, para deshacer
async function removeNotebook(id) {
    const book = findBook(id);
    const total = outingsIn(id).length;
    if (!book || !await ask({ icon: 'delete', title: tr(`¿Borrar «${bookName(book)}»?`, `Delete “${bookName(book)}”?`), text: total ? tr(`Se ${total === 1 ? 'borra la salida' : `borran las ${total} salidas`} que tiene adentro.`, `The ${total === 1 ? 'outing' : `${total} outings`} inside will be deleted.`) : tr('Está en blanco.', 'It is blank.'), cancel: tr('Conservarlo', 'Keep it'), options: [{ value: true, label: tr('Borrar cuaderno', 'Delete notebook'), tone: 'danger' }] })) return;
    if (draft?.book === id) draft = null;
    lost = { ...removeBook(id), book: { id, name: bookName(book) } };
    tools.redraw();
    tools.toast(`${tr('Cuaderno borrado.', 'Notebook deleted.')} <button type="button" class="campus-link-btn" data-book-undo="1">${tr('Deshacer', 'Undo')}</button>`, { seconds: 12, key: 'outing' });
}
// El nombre se cambia ahí mismo: Enter o salir del campo lo guarda; Escape lo deja como estaba.
function renameNotebook(button) {
    const id = button.dataset.bookRename;
    const box = button.closest('.out-title');
    const name = bookName(findBook(id));
    box.innerHTML = `<label class="sr-only" for="out-book-name">${tr('Nombre del cuaderno', 'Notebook name')}</label><input id="out-book-name" type="text" maxlength="${BOOK_NAME}" autocomplete="off" value="${esc(name)}"><button class="btn btn-outline btn-small" type="button">${tr('Guardar nombre', 'Save name')}</button>`;
    const field = $('out-book-name');
    let done = false;
    const finish = (save, back = true) => {
        if (done) return;
        done = true;
        const next = save && field.value.trim() ? field.value.trim() : name;
        if (next !== name) saveBook({ id, name: next });
        box.innerHTML = `<h1 id="view-title">${esc(next)}</h1><button class="campus-link-btn" type="button" data-book-rename="${esc(id)}">${tr('Cambiar nombre', 'Rename')}</button>`;
        if (back) box.querySelector('button').focus();
    };
    field.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); finish(true); } if (event.key === 'Escape') { event.stopPropagation(); finish(false); } });
    box.querySelector('button').addEventListener('click', (event) => { event.stopPropagation(); finish(true); });
    field.addEventListener('blur', ({ relatedTarget }) => { if (!box.contains(relatedTarget)) finish(true, false); });
    field.focus();
    field.select();
}

// ── Lo que usan otras partes ──
// Para el buscador del campus.
export const findOutings = (has) => readOutings().filter((outing) => has(outing.place, outing.goal, outing.people, outing.seen, outing.ideas, outing.next, ...(outing.measures ?? []).flat(), ...(outing.pages ?? []).flat()))
    .map((outing) => ({ href: href(outing), title: nameOf(outing), meta: [day(outing.date, { dateStyle: 'medium' }), firstLine(outing).slice(0, 80)].filter(Boolean).join(' · ') }));
// Para «Mis notas»: cuántas hay y la última.
export const outingsSummary = () => { const [latest] = readOutings(); return { total: readOutings().length, latest: latest ? { href: href(latest), name: nameOf(latest), date: latest.date } : null }; };

function calendarDates() {
    const at = (date, time) => (time ? new Date(`${date}T${time}`) : null);
    return readOutings().map((outing) => ({ id: `outing-${outing.id}`, date: outing.date, at: at(outing.date, outing.start), end: outing.start && outing.end ? at(outing.end < outing.start ? shiftDay(outing.date, 1) : outing.date, outing.end) : null, kind: 'outing', title: nameOf(outing), text: outing.place ? outing.goal ?? '' : '', href: href(outing) }));
}

export function setupOutings(shared) {
    tools = shared;
    addDates('outings', calendarDates);
    addEventListener('solara:outings', () => datesChanged());
    addEventListener('storage', ({ key }) => { if (key === OUTINGS_KEY || key === BOOKS_KEY) { if (form()) refresh(); else if (document.querySelector('.out-results, .out-example')) tools.redraw(); } });
    addEventListener('solara:state', refresh);
    addEventListener('solara:sync', ({ detail }) => { sync = detail?.state ?? sync; paintStatus(); });
    onLeave(() => { if (timer) saveOpenOuting(); });
    // Antes de que otra vista reemplace la página.
    addEventListener('hashchange', () => { if (timer) saveOpenOuting(); }, true);

    document.addEventListener('input', (event) => {
        if (event.target.id === 'out-q') { filter.q = event.target.value; $('out-results').innerHTML = listHtml(); return; }
        const root = event.target.closest('.out-form');
        if (!root) return;
        if (event.target.matches('textarea')) grow(event.target);
        const row = event.target.closest('[data-measures] li');
        if (row && row === row.parentElement.lastElementChild && row.parentElement.children.length < MAX_MEASURES && event.target.value.trim()) row.insertAdjacentHTML('afterend', measureRow(['', ''], row.parentElement.children.length));
        clearTimeout(timer);
        timer = setTimeout(saveOpenOuting, 400);
    });
    document.addEventListener('change', (event) => {
        if (event.target.id === 'out-filter') { filter.course = event.target.value; $('out-results').innerHTML = listHtml(); }
        if (event.target.closest('.out-form')) saveOpenOuting();
    });
    // Enter en un renglón pasa al siguiente campo en vez de enviar el formulario.
    document.addEventListener('submit', (event) => { if (event.target.matches('.out-form')) event.preventDefault(); });
    document.addEventListener('click', (event) => {
        const on = (name) => event.target.closest(`[data-out-${name}]`);
        const step = Number(event.target.closest('[data-turn]')?.dataset.turn);
        if (step && form() && event.target.closest('[data-open-turn]')) turnOpen(step);
        else if (step && event.target.closest('[data-example]')) { exampleLeaf += step; const box = document.querySelector('[data-example]'); box.innerHTML = exampleHtml(); keepArrow(box, step); }
        if (on('begin')) begin();
        if (on('more') && form()) addPages();
        const by = (name) => event.target.closest(`[data-book-${name}]`);
        if (by('rename')) renameNotebook(by('rename'));
        if (by('remove')) removeNotebook(by('remove').dataset.bookRemove);
        if (by('undo') && lost) { restoreBook(lost); lost = null; by('undo').closest('.toast-stack > *')?.closeToast?.(); tools.redraw(); }
        if (on('less') && form()) removeLeaf();
        if (on('clear')) { filter = { q: '', course: '' }; if ($('out-filter')) $('out-filter').value = ''; $('out-results').innerHTML = listHtml(); if ($('out-q')) clearField($('out-q')); }
        if (on('record')) recordDialog();
        if (on('remove')) remove();
        if (on('undo') && removed) { saveOuting(removed); location.hash = href(removed); removed = null; on('undo').closest('.toast-stack > *')?.closeToast?.(); }
        if (on('pdf')) busy(on('pdf'), async () => { const outing = openPage(); saveFile(await (await sheets()).outingPdf(forPaper(outing), { language: lang(), name: holder() }), fileName(outing)); tools.toast(tr('Página descargada en PDF.', 'Page downloaded as a PDF.'), { tone: 'done' }); });
        if (on('print')) busy(on('print'), async () => (await sheets()).printOuting(forPaper(openPage()), { language: lang(), name: holder() }), paperText());
        if (on('blank')) busy(on('blank'), async () => (await sheets()).printBlank(lang()), paperText());
    });
}
