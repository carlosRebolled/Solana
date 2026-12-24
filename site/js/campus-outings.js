// Mis salidas (#salidas): el registro de campo de cada persona. Cada salida es una doble página de cuaderno con el mismo orden de
// la hoja impresa (field-sheet.js): arriba el contexto, a la izquierda lo observado, a la derecha las ideas y las preguntas. Se guarda
// mientras se escribe, sin fotos ni ubicación. Los datos están en campus-outings-store.js, sus cuentas en outing-rules.js, y el PDF
// en outing-sheet.js.
import { $, tr, lang, esc, courseText } from './ui.js';
import { backend, findCourse } from './data.js';
import { dayKey, onLeave } from './campus-activity.js';
import { day, count, grow, hours, holder } from './campus-kit.js';
import { addDates, datesChanged } from './campus-dates.js';
import { mergeText } from './merge-text.js';
import { ask } from './ask.js';
import { saveFile } from './save-file.js';
import { patch } from './campus-work-kit.js';
import { shiftDay, isDay } from './planner-rules.js';
import { readOutings, findOuting, saveOuting, removeOuting, newOutingId, nearlyFull } from './campus-outings-store.js';
import { SKIES, LIMITS, MAX_MEASURES, MEASURE_LIMITS, OUTINGS_KEY, cleanOuting, isBlank, minutesOf, lastVisit, openQuestion, placesOf, matches, recordOf } from './outing-rules.js';

let tools = null;
let filter = { q: '', course: '' };
let draft = null; // una página nueva: no se guarda hasta que tenga algo escrito
let known = null; // la página abierta tal como estaba guardada la última vez que se miró
let timer = null;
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
const href = (outing) => `#salidas/${encodeURIComponent(outing.id)}`;

// ── La doble página ──
// `edit`: con campos para escribir; si no, solo para leer. `tag`: rótulo de arriba («Ejemplo»). `level`: el título de cada columna.
const fact = (label, value, className = '') => `<div class="book-fact ${className}"><dt>${label}</dt><dd>${value ? esc(value) : '<span aria-hidden="true">—</span>'}</dd></div>`;
const field = (name, label, control, className = '', hint = '') => `<div class="book-fact ${className}"><label for="out-${name}">${label}${hint ? ` <small>${hint}</small>` : ''}</label>${control}</div>`;
const input = (name, outing, type = 'text', extra = '') => `<input id="out-${name}" data-out="${name}" type="${type}"${type === 'text' ? ` maxlength="${LIMITS[name]}" autocomplete="off"` : ''} value="${esc(outing[name] ?? '')}" ${extra}>`;
const column = (title, hint, body, className = '', level = 'h3') => `<section class="book-column ${className}"><${level}>${title}</${level}><p class="book-hint">${hint}</p>${body}</section>`;

const measureRow = ([what, value], index) => `<li><input type="text" data-measure="${index}" maxlength="${MEASURE_LIMITS[0]}" value="${esc(what)}" autocomplete="off" aria-label="${tr(`Medida ${index + 1}: qué mediste`, `Measurement ${index + 1}: what you measured`)}" placeholder="${index ? '' : tr('Temperatura del aire', 'Air temperature')}"><input type="text" data-value="${index}" maxlength="${MEASURE_LIMITS[1]}" value="${esc(value)}" autocomplete="off" aria-label="${tr(`Medida ${index + 1}: cuánto dio`, `Measurement ${index + 1}: the reading`)}" placeholder="${index ? '' : tr('18 °C', '64 °F')}"></li>`;
// Siempre queda un renglón libre para la siguiente, como en una hoja.
const measureRows = (list) => [...list, ...Array.from({ length: Math.max(0, Math.min(MAX_MEASURES, Math.max(2, list.length + 1)) - list.length) }, () => ['', ''])];

function book(outing, { edit = false, tag = '', level = 'h3', page = '' } = {}) {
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
    return `<div class="hoja book${edit ? ' is-open' : ''}">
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

// Ejemplo de la primera página: sale del artículo «Cómo empezar un cuaderno de campo» (posts.js).
const example = () => ({
    id: 'ejemplo', date: dayKey(), start: '07:10', end: '08:00', weather: ['cloudy'], place: tr('Sendero del bosque, parte baja', 'Forest trail, low part'), people: tr('Una amiga', 'A friend'),
    goal: tr('Conocer el sendero y llenar mi primera página', 'Get to know the trail and fill my first page'),
    seen: tr('El suelo estaba húmedo y había charcos en la parte baja.\nUna huella junto al charco más grande.', 'The ground was damp and there were puddles in the low part.\nOne track next to the biggest puddle.'),
    ideas: tr('Creo que llovió durante la noche.\n¿De qué animal es la huella?', 'I think it rained overnight.\nWhich animal left the track?'),
    measures: [[tr('Largo de la huella', 'Length of the track'), '6 cm']], next: tr('¿Siguen los charcos en la parte baja si no llueve en tres días?', 'Are the puddles in the low part still there after three days without rain?')
});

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
    const [latest, ...rest] = all;
    const open = openQuestion(all);
    const asked = open && open.outing.id !== latest.id ? `<aside class="out-asked">${icon('flag')}<p><strong>${tr('Quedó una pregunta', 'You left a question')}</strong> ${tr(`en ${esc(nameOf(open.outing))}, el ${day(open.outing.date, { day: 'numeric', month: 'long' })}:`, `at ${esc(nameOf(open.outing))}, on ${day(open.outing.date, { month: 'long', day: 'numeric' })}:`)} <q>${esc(open.question)}</q></p><a class="btn btn-outline btn-small" href="#salidas/nueva/${encodeURIComponent(open.outing.id)}">${tr('Anotar otra visita', 'Log another visit')}</a></aside>` : '';
    return `${asked}<section class="out-latest" aria-labelledby="out-latest"><div class="campus-section-head is-tight"><h2 id="out-latest">${tr('Tu última página', 'Your latest page')}</h2><a class="campus-more" href="${href(latest)}">${tr('Abrir y seguir escribiendo', 'Open and keep writing')} ${icon('arrow')}</a></div>
        ${book(latest, { page: String(all.length) })}</section>${rest.length ? `<div class="out-older">${timeline(rest)}</div>` : ''}`;
}
const actions = (some) => `<div class="campus-toolbar">
        <button class="btn btn-outline btn-small" type="button" data-out-blank>${icon('printer')} ${tr('Imprimir una hoja en blanco', 'Print a blank sheet')}</button>
        ${some ? `<button class="btn btn-outline btn-small" type="button" data-out-record>${icon('download')} ${tr('Registro de campo', 'Field record')}</button>` : ''}
        <a class="btn btn-primary btn-small" href="#salidas/nueva">${icon('plus')} ${some ? tr('Nueva salida', 'New outing') : tr('Anotar mi primera salida', 'Log my first outing')}</a></div>`;
function listView(items) {
    const all = readOutings();
    const courses = [...new Set(all.map(({ course }) => course).filter(Boolean))];
    if (filter.course && !courses.includes(filter.course)) filter.course = '';
    const head = `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mis salidas', 'My outings')}</h1>
        <p class="campus-sub">${tr('Una página de cuaderno por cada salida de campo: dónde fuiste, qué viste y qué te quedó por averiguar.', 'One notebook page for every field outing: where you went, what you saw and what you still want to find out.')}</p></div>${actions(all.length)}</div>`;
    if (!all.length) {
        return `${head}<section class="out-example" aria-labelledby="out-example"><h2 id="out-example">${tr('Así queda una página', 'This is what a page looks like')}</h2>
            <p class="campus-sub">${tr('Es un ejemplo, con lo que explica el artículo', 'This is an example, based on the article')} <a href="./articulo.html?post=cuaderno-de-campo">${tr('Cómo empezar un cuaderno de campo', 'How to start a field notebook')}</a>. ${tr('La tuya empieza en blanco.', 'Yours starts blank.')}</p>${book(example(), { tag: tr('Ejemplo', 'Example') })}</section>${privacy()}`;
    }
    const { minutes, places, count: total } = recordOf(all);
    return `${head}${nearlyFull() ? `<p class="out-full" role="note">${tr('Tu cuaderno está casi lleno. Baja tu registro de campo y borra páginas viejas para seguir anotando.', 'Your notebook is almost full. Download your field record and delete old pages to keep writing.')}</p>` : ''}
        ${all.length > 3 ? `<div class="campus-box out-bar"><p class="out-sum">${[count(total, 'salida', 'salidas', 'outing', 'outings'), places.length ? count(places.length, 'lugar', 'lugares', 'place', 'places') : '', minutes ? tr(`${hours(minutes * 60)} en el campo`, `${hours(minutes * 60)} in the field`) : ''].filter(Boolean).join(' · ')}</p>
            ${courses.length ? `<label class="out-course"><span class="sr-only">${tr('Curso', 'Course')}</span><select id="out-filter"><option value="">${tr('Todos los cursos', 'All courses')}</option>${courses.map((id) => `<option value="${esc(id)}"${id === filter.course ? ' selected' : ''}>${esc(courseTitle(id) || id)}</option>`).join('')}</select></label>` : ''}
            <label class="campus-filter"><span class="sr-only">${tr('Buscar en mis salidas', 'Search my outings')}</span>${icon('search')}<input id="out-q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" value="${esc(filter.q)}" placeholder="${tr('Lugar, especie, palabra…', 'Place, species, word…')}"></label></div>` : ''}
        <div id="out-results" class="out-results">${listHtml()}</div>${privacy()}`;
}
const privacy = () => `<p class="out-privacy">${icon('lock')}<span>${tr('Estas páginas son para ti: no salen en el panel del equipo. No escribas nombres de menores ni el punto exacto de una especie amenazada.', 'These pages are for you: they do not show in the team’s panel. Leave out children’s names and the exact spot of a threatened species.')}</span></p>`;

// ── Una página abierta ──
const openOuting = (id) => findOuting(id) ?? (draft?.id === id ? draft : null);
function start(from) {
    const base = { id: newOutingId(), date: dayKey() };
    const before = from && findOuting(from);
    draft = before ? { ...base, place: before.place, course: before.course, people: before.people } : isDay(from) ? { ...base, date: from } : from && findCourse(from) ? { ...base, course: from } : base;
    draft = cleanOuting(draft);
    // La dirección lleva desde ya el id: así «Atrás» y volver a dibujar no abren otra página en blanco.
    history.replaceState(null, '', href(draft));
    return draft;
}
const backHtml = (outing) => {
    const before = lastVisit(readOutings(), outing);
    return before ? `<div class="out-asked">${icon('flag')}<p>${tr(`Ya estuviste aquí el ${day(before.date)}.`, `You were here on ${day(before.date)}.`)}${before.next ? ` ${tr('Te preguntaste:', 'You asked yourself:')} <q>${esc(before.next.trim())}</q>` : ''}</p><a class="campus-more" href="${href(before)}">${tr('Ver esa página', 'See that page')} ${icon('arrow')}</a></div>` : '';
};
function pageView(outing) {
    const all = readOutings();
    const at = all.findIndex(({ id }) => id === outing.id);
    const number = at < 0 ? all.length + 1 : all.length - at;
    const step = (other, label, name) => (other ? `<a class="campus-more" href="${href(other)}">${name === 'back' ? icon('back') : ''}${label}${name === 'back' ? '' : icon('arrow')}<span class="sr-only">: ${esc(nameOf(other))}</span></a>` : '<span></span>');
    known = findOuting(outing.id);
    return `<div class="campus-page-head is-row out-head"><div><a class="campus-more" href="#salidas">${icon('back')} ${tr('Mis salidas', 'My outings')}</a>
            <h1 id="view-title">${outing.place ? esc(outing.place) : tr('Nueva salida', 'New outing')}</h1>
            <p class="out-saved" role="status" data-out-status>${statusText()}</p></div>
            <div class="campus-toolbar"><button class="btn btn-outline btn-small" type="button" data-out-remove${at < 0 ? ' hidden' : ''}>${icon('trash')} ${tr('Borrar', 'Delete')}</button>
                <button class="btn btn-outline btn-small" type="button" data-out-print>${icon('printer')} ${tr('Imprimir', 'Print')}</button>
                <button class="btn btn-primary btn-small" type="button" data-out-pdf>${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button></div></div>
        <div id="out-back" data-out-back>${backHtml(outing)}</div>
        <form class="out-form" data-outing="${esc(outing.id)}" novalidate>${book(outing, { edit: true, level: 'h2', page: String(number) })}</form>
        ${at >= 0 && all.length > 1 ? `<nav class="out-steps" aria-label="${tr('Otras páginas', 'Other pages')}">${step(all[at + 1], tr('Salida anterior', 'Earlier outing'), 'back')}${step(all[at - 1], tr('Salida siguiente', 'Later outing'), 'next')}</nav>` : ''}${privacy()}`;
}

export function outingsView(items, route) {
    if (timer) saveOpenOuting(); // se vuelve a dibujar (otro idioma, por ejemplo) con algo recién escrito
    const [id, from] = route.rest;
    const outing = id === 'nueva' ? start(from) : id ? openOuting(id) : null;
    return outing ? pageView(outing) : listView(items);
}
export function outingsReady() {
    for (const area of document.querySelectorAll('.out-form textarea')) grow(area);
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
    measures: [...root.querySelectorAll('[data-measure]')].map((node) => [node.value, root.querySelector(`[data-value="${node.dataset.measure}"]`).value])
});
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
// Lo escrito aquí más lo que cambió en otro lado desde la última vez.
function together(own, stored) {
    if (!stored) return own;
    const merged = { id: own.id };
    for (const name of new Set([...Object.keys(own), ...Object.keys(stored)])) {
        const was = known?.[name];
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
        draft = null;
        document.querySelector('[data-out-remove]').hidden = false;
        if (!same(next, own)) show(root, next);
    }
    paintStatus();
    const title = $('view-title');
    if (title) title.textContent = next.place?.trim() || tr('Nueva salida', 'New outing');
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
const forPaper = (outing) => ({ ...outing, courseTitle: courseTitle(outing.course) });
const fileName = (outing) => `solara-${tr('salida', 'outing')}-${outing.date}.pdf`;
async function busy(button, work) {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    try { await work(); } catch (error) { console.error(error); tools.toast(tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'), { tone: 'error' }); } finally { button.removeAttribute('aria-busy'); }
}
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
    const sure = await ask({ icon: 'delete', title: tr('¿Borrar esta página?', 'Delete this page?'), text: tr(`Se borra lo que anotaste en ${nameOf(outing)}.`, `What you wrote at ${nameOf(outing)} will be deleted.`), cancel: tr('Conservarla', 'Keep it'), options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] });
    if (!sure) return;
    known = null;
    draft = null;
    document.querySelector('.out-form')?.remove();
    removeOuting(outing.id);
    location.hash = '#salidas';
    tools.toast(`${tr('Página borrada.', 'Page deleted.')} <button type="button" class="campus-link-btn" data-out-undo="1">${tr('Deshacer', 'Undo')}</button>`, { seconds: 12, key: 'outing' });
    removed = outing;
}
let removed = null;

// ── Lo que usan otras partes ──
// Para el buscador del campus.
export const findOutings = (has) => readOutings().filter((outing) => has(outing.place, outing.goal, outing.people, outing.seen, outing.ideas, outing.next, ...(outing.measures ?? []).flat()))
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
    addEventListener('storage', ({ key }) => { if (key === OUTINGS_KEY) { if (form()) refresh(); else if (document.querySelector('.out-results, .out-example')) tools.redraw(); } });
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
        if (on('clear')) { filter = { q: '', course: '' }; if ($('out-q')) $('out-q').value = ''; if ($('out-filter')) $('out-filter').value = ''; $('out-results').innerHTML = listHtml(); $('out-q')?.focus(); }
        if (on('record')) recordDialog();
        if (on('remove')) remove();
        if (on('undo') && removed) { saveOuting(removed); location.hash = href(removed); removed = null; on('undo').closest('.toast-stack > *')?.closeToast?.(); }
        if (on('pdf')) busy(on('pdf'), async () => { const outing = openPage(); saveFile(await (await sheets()).outingPdf(forPaper(outing), { language: lang(), name: holder() }), fileName(outing)); tools.toast(tr('Página descargada en PDF.', 'Page downloaded as a PDF.'), { tone: 'done' }); });
        if (on('print')) busy(on('print'), async () => (await sheets()).printOuting(forPaper(openPage()), { language: lang(), name: holder() }));
        if (on('blank')) busy(on('blank'), async () => (await sheets()).printBlank(lang()));
    });
}
