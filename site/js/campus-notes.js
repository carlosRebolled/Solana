// Mis notas (#notes): el cuaderno de cada curso, con una página por clase, por práctica y por tarea (note-pages.js), que se hojean. En
// cada página, lo escrito a la izquierda y, a la derecha, las marcas de ese video o el enlace a la práctica. Solo se abren los cuadernos con algo adentro y el del curso que se está estudiando; los demás esperan en una lista. También
// muestra las notas del calendario, con enlace a su día (se escriben allá: aquí no hay otra copia), y todo se baja en PDF o en texto.
// El cuaderno lo guarda notebook.js (textarea[data-note]); las marcas, campus-activity.js y mark-notes.js.
import { $, tr, lang, esc } from './ui.js';
import { backend } from './data.js';
import { dayKey, readMarks, store } from './campus-activity.js';
import { day, count, grow, holder, making, pdfText } from './campus-kit.js';
import { plate, plateState } from './campus-plate.js';
import { readEntries } from './campus-planner.js';
import { turner, keepArrow, placeText } from './notebook-turn.js';
import { pagesOf } from './note-pages.js';
import { loadWork, onWork, titleOf, work } from './coursework.js';
import { outingsSummary } from './campus-outings.js';
import { saveFile } from './save-file.js';

let tools = null; // los del campus y { markItem, lessonHref, clock }
const opened = new Set(); // cuadernos en blanco que la persona abrió para escribir
const turned = new Map(); // curso → la página que se está viendo
// Cuadernos contraídos: queda solo el título. Lo que la persona elige se recuerda en este navegador; si no ha elegido, solo está
// abierto el del curso que se está estudiando.
const FOLDS = 'solara-notes-folded';
const folds = () => { try { return JSON.parse(localStorage.getItem(FOLDS)) ?? {}; } catch { return {}; } };
const choices = {}; // sin almacenamiento, dura lo que la página
const isFolded = (id, active) => choices[id] ?? folds()[id] ?? !active;
function setFold(card, folded) {
    choices[card.dataset.noteCard] = folded;
    try { localStorage.setItem(FOLDS, JSON.stringify({ ...folds(), [card.dataset.noteCard]: folded })); } catch { /* sigue en la página */ }
    card.toggleAttribute('data-folded', folded);
    paintFold(card);
    filter();
    growShown();
}
const usedText = (total) => count(total, 'página con notas', 'páginas con notas', 'page with notes', 'pages with notes');
function paintFold(card) {
    card.querySelector('.notes-count').textContent = usedText([...card.querySelectorAll('[data-note-page]')].filter((page) => page.querySelector('textarea').value.trim() || page.querySelector('.mark-item')).length);
    const button = card.querySelector('[data-notes-fold]');
    const folded = card.hasAttribute('data-folded');
    button.setAttribute('aria-expanded', String(!folded));
    button.querySelector('span').textContent = folded ? tr('Abrir notas', 'Open notes') : tr('Contraer', 'Collapse');
}
const FEW = 5; // notas del calendario a la vista antes de «Ver todas»
let allDays = false;
const icon = (name) => tools.icon(name);
const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const notebooks = () => store.read('solara-demo-notes', {});
const marksOf = (item) => readMarks().filter((mark) => mark.course === item.id).sort((a, b) => a.lesson - b.lesson || a.time - b.time);
// Las más nuevas primero, como en un cuaderno que se abre por el final.
const calendarNotes = () => readEntries().filter((entry) => entry.kind === 'note').sort((a, b) => b.date.localeCompare(a.date));
const activeOf = (items) => items.filter((entry) => entry.status === 'active').sort((a, b) => b.recent - a.recent)[0] ?? items[0];

// Comienzos para quien no sabe qué escribir: los mismos títulos de la hoja de campo.
const PROMPTS = [() => tr('Lo que vi', 'What I saw'), () => tr('Lo que supongo', 'What I think'), () => tr('Mi pregunta', 'My question')];

// Cómo se llama cada página y qué lleva al lado.
function nameOf(item, { kind, lesson, task }) {
    if (kind === 'lesson') return `${tr(`Clase ${lesson + 1}`, `Lesson ${lesson + 1}`)}: ${item.text.lessons[lesson]?.[0] ?? ''}`;
    if (kind === 'practice') return tr(`Práctica de la clase ${lesson + 1}`, `Practice for lesson ${lesson + 1}`);
    if (kind === 'task') return `${tr('Práctica', 'Practice')}: ${titleOf(task)}`;
    return tr('Otras notas del curso', 'Other course notes');
}
function besideOf(item, page, marks, art) {
    if (page.kind === 'practice' || page.kind === 'task') {
        const href = page.kind === 'task' ? `#assignment/${encodeURIComponent(page.task.id)}` : tools.lessonHref(item.id, page.lesson);
        return `<div class="notes-hint"><div><h3>${tr('Tus notas de la práctica', 'Your practice notes')}</h3><p>${tr('Anota qué hiciste, qué te costó y qué cambiarías la próxima vez.', 'Write what you did, what was hard and what you would change next time.')}</p>
            <a href="${href}">${tr('Ir a la práctica', 'Go to the practice')} ${icon('arrow')}</a></div></div>`;
    }
    const next = page.lesson ?? Math.max(item.next, 0);
    return marks.length ? `<h3 class="mark-head">${icon('play')} ${tr('Marcas en los videos', 'Video marks')} <span>${marks.length}</span></h3><ul class="mark-list">${marks.map((mark) => tools.markItem(mark, item, { withLesson: true })).join('')}</ul><a class="notes-go-lesson" href="${tools.lessonHref(item.id, next)}">${tr(`Ir a la clase ${next + 1}`, `Go to lesson ${next + 1}`)} ${icon('arrow')}</a>`
        : `<div class="notes-hint${art ? ' has-plate' : ''}">${art ? plate('monteverde') : ''}<div><h3>${tr('Marcas en los videos', 'Video marks')}</h3><p>${tr('En una clase, abre «Notas» y guarda lo que ves en un momento del video. Aquí quedará con su minuto.', 'In a lesson, open “Notes” and save what you see at a moment of the video. It will be here with its minute.')}</p>
            <a href="${tools.lessonHref(item.id, next)}">${tr(`Ir a la clase ${next + 1}`, `Go to lesson ${next + 1}`)} ${icon('arrow')}</a></div></div>`;
}
const fieldId = (key) => `note-${key.replace(/[^\w-]+/g, '-')}`;

function notebook(item, { pages, art, folded }) {
    const next = Math.max(item.next, 0);
    const at = currentOf(item, pages);
    return `<article class="notes-book" data-note-card="${esc(item.id)}" data-first="${esc(pages[at].key)}"${folded ? ' data-folded' : ''}>
        <header><h2>${esc(item.text.title)}<small class="notes-count">${usedText(pages.filter(({ text, marks }) => text.trim() || marks.length).length)}</small></h2>
            <span class="notes-tools"><button class="campus-link-btn" type="button" data-notes-pdf="${esc(item.id)}">${icon('download')} PDF<span class="sr-only">: ${esc(item.text.title)}</span></button>
            <a class="campus-more" href="${tools.lessonHref(item.id, next)}">${tr('Abrir curso', 'Open course')} ${icon('arrow')}</a>
            <button class="notes-fold" type="button" data-notes-fold aria-expanded="${!folded}">${icon('chevronRight')}<span>${folded ? tr('Abrir notas', 'Open notes') : tr('Contraer', 'Collapse')}</span></button></span></header>
        ${pages.map((page, index) => `<div class="hoja book" data-note-page="${esc(page.key)}"${index === at ? '' : ' hidden'}>
            <div class="book-page is-left" data-part="book"><h3 class="notes-title"><label for="${esc(fieldId(page.key))}">${esc(nameOf(item, page))}</label></h3>
                <textarea class="book-lines" id="${esc(fieldId(page.key))}" data-note="${esc(page.key)}" rows="8" placeholder="${tr('Ideas, preguntas o lo que quieras recordar…', 'Ideas, questions or anything you want to remember…')}">${esc(page.text)}</textarea>
                <div class="notes-foot"><span role="group" aria-label="${tr('Empezar con', 'Start with')}">${PROMPTS.map((name) => `<button type="button" data-note-prompt="${esc(name())}">${icon('plus')}${name()}</button>`).join('')}</span><p class="sheet-note-status" role="status" data-note-status="${esc(page.key)}"></p></div></div>
            <div class="book-page is-right" data-part="marks">${besideOf(item, page, page.marks, art && index === at)}</div>
        </div>`).join('')}
        <div data-notes-turn>${turnerOf(at, pages.length)}</div></article>`;
}
const turnerOf = (at, total) => (total > 1 ? turner(at, total, placeText(at, total), { icon }) : '');
// Las páginas de un curso con lo escrito y las marcas de cada una. Las marcas de una clase que ya no está van en la última.
function fullPages(item, texts, marks) {
    const pages = pagesOf(item, texts);
    const own = (page) => marks.filter((mark) => (page.kind === 'lesson' ? mark.lesson === page.lesson : page === pages.at(-1) && !pages.some(({ kind, lesson }) => kind === 'lesson' && lesson === mark.lesson)));
    return pages.map((page) => ({ ...page, text: texts[page.key] ?? '', marks: own(page) }));
}
// Se abre donde se quedó; si no, en la última con algo adentro, y si está en blanco, en la clase que sigue.
function currentOf(item, pages) {
    const seen = pages.findIndex(({ key }) => key === turned.get(item.id));
    if (seen >= 0) return seen;
    const used = pages.findLastIndex(({ text, marks }) => text.trim() || marks.length);
    return used >= 0 ? used : Math.max(0, pages.findIndex(({ kind, lesson }) => kind === 'lesson' && lesson === item.next));
}
function turnTo(card, step) {
    const pages = [...card.querySelectorAll('[data-note-page]')];
    const at = Math.max(0, Math.min(pages.length - 1, pages.findIndex((page) => page.dataset.notePage === shownPage(card)) + step));
    turned.set(card.dataset.noteCard, pages[at].dataset.notePage);
    card.dataset.at = at;
    const box = card.querySelector('[data-notes-turn]');
    box.innerHTML = turnerOf(at, pages.length);
    filter();
    for (const area of pages[at].querySelectorAll('textarea')) grow(area);
    keepArrow(box, step);
}
// La página que toca ver cuando no se está buscando: la que se hojeó o la que se abrió al dibujar.
const shownPage = (card) => turned.get(card.dataset.noteCard) ?? card.dataset.first;

const dayRow = (entry) => `<li data-day-note><a class="notes-day" href="#calendar/${entry.date}" data-tone="${esc(entry.color)}"><time datetime="${entry.date}">${day(entry.date, { day: 'numeric', month: 'short', ...(entry.date.slice(0, 4) === dayKey().slice(0, 4) ? {} : { year: 'numeric' }) })}</time>
    <span><strong>${esc(entry.title)}</strong>${entry.text ? `<small>${esc(entry.text)}</small>` : ''}${entry.repeat ? `<small class="notes-again">${entry.repeat === 'week' ? tr('Cada semana', 'Every week') : tr('Cada mes', 'Every month')}</small>` : ''}</span><span class="notes-go">${tr('Ver el día', 'See the day')} ${icon('arrow')}</span></a></li>`;

// Lo que hay abajo: los días anotados en el calendario y las salidas.
function days(list) {
    if (!list.length) return '';
    return `<section class="campus-box notes-days" id="notes-days" aria-labelledby="notes-days-title"><div class="campus-section-head is-tight"><h2 id="notes-days-title">${tr('Notas del calendario', 'Calendar notes')}</h2><a class="campus-more" href="#calendar">${tr('Abrir el calendario', 'Open the calendar')} ${icon('arrow')}</a></div>
        <ul>${list.map(dayRow).join('')}</ul>${list.length > FEW ? `<button class="campus-link-btn" type="button" data-notes-all>${tr(`Ver las ${list.length}`, `See all ${list.length}`)}</button>` : ''}</section>`;
}
function outings() {
    const { total, latest } = outingsSummary();
    return `<a class="campus-box notes-outings" href="${total ? '#outings' : '#outings/new'}">${icon('compass')}<span><strong>${total ? tr('Mis salidas', 'My outings') : tr('¿Fuiste al campo?', 'Been out in the field?')}</strong>
        <small>${total ? `${count(total, 'página', 'páginas', 'page', 'pages')} · ${tr('la última', 'latest')}: ${esc(latest.name)}, ${day(latest.date)}` : tr('Anota la salida en una doble página: lugar, clima, lo que viste y tus preguntas.', 'Log the outing on a double page: place, weather, what you saw and your questions.')}</small></span>${icon('arrow')}</a>`;
}

export function notesView(items) {
    const texts = notebooks();
    const list = calendarNotes();
    const full = items.map((item) => { const marks = marksOf(item); const pages = fullPages(item, texts, marks); return { item, marks, pages, text: pages.map(({ text }) => text).join('') }; });
    const active = activeOf(items);
    const isOpen = ({ item, text, marks }) => item === active || text.trim() || marks.length || opened.has(item.id);
    // El curso que se está estudiando va primero.
    const books = full.filter(isOpen).sort((a, b) => (b.item === active) - (a.item === active));
    const blank = full.filter((entry) => !isOpen(entry));
    const withoutMarks = books.find(({ marks }) => !marks.length);
    const markCount = full.reduce((sum, { marks }) => sum + marks.length, 0);
    const bookCount = full.reduce((sum, { pages }) => sum + pages.filter(({ text }) => text.trim()).length, 0);
    const kinds = [['all', tr('Todas', 'All'), markCount + bookCount + list.length], ['marks', tr('Marcas de video', 'Video marks'), markCount], ['book', tr('Cuaderno de campo', 'Field notebook'), bookCount], ...(list.length ? [['days', tr('Calendario', 'Calendar'), list.length]] : [])];
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Mis notas', 'My notes')}</h1>
            <p class="campus-sub">${backend ? tr('Una página por cada clase y cada práctica, con tus marcas en los videos. Se guardan en tu cuenta mientras escribes.', 'One page for each lesson and each practice, with your video marks. They save to your account as you type.')
                : tr('Una página por cada clase y cada práctica, con tus marcas en los videos. Se guardan mientras escribes, solo en este navegador.', 'One page for each lesson and each practice, with your video marks. They save as you type, only in this browser.')}</p></div>
            <div class="campus-toolbar">
                <button class="btn btn-outline btn-small" type="button" id="notes-export">${icon('download')} ${tr('Descargar en .txt', 'Download as .txt')}</button>
                <button class="btn btn-outline btn-small" type="button" id="notes-pdf">${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button>
                ${items.length ? `<button class="btn btn-primary btn-small" type="button" id="notes-new">${icon('plus')} ${tr('Nueva nota', 'New note')}</button>` : ''}
            </div></div>
        <div class="campus-box campus-notes-bar">
            <div class="campus-chips" id="notes-kinds" role="group" aria-label="${tr('Tipo de nota', 'Note type')}">
                ${kinds.map(([kind, label, total]) => `<button type="button" data-notes-kind="${kind}" aria-pressed="${kind === 'all'}">${label} <span>${total}</span></button>`).join('')}
            </div>
            <label class="campus-filter"><span class="sr-only">${tr('Buscar en mis notas', 'Search my notes')}</span>${icon('search')}<input id="notes-q" type="search" enterkeyhint="search" placeholder="${tr('Filtrar por texto', 'Filter by text')}" autocomplete="off"></label>
        </div>
        ${items.length ? '' : plateState({ art: 'corcovado', title: tr('Tu cuaderno está por empezar', 'Your notebook is about to start'), text: tr('Cuando te matricules en un curso, aquí tendrás su cuaderno de campo y tus marcas en los videos.', 'Once you enroll in a course, its field notebook and your video marks will be here.'), href: '#catalog', link: tr('Ver el catálogo', 'Browse the catalog') })}
        <div class="notes-list" id="notes-list" data-kind="all">${books.map((entry) => notebook(entry.item, { ...entry, folded: isFolded(entry.item.id, entry.item === active), art: entry === withoutMarks })).join('')}
            ${blank.length ? `<section class="campus-box notes-blank" id="notes-blank" aria-labelledby="notes-blank-title"><h2 id="notes-blank-title">${tr('Cuadernos en blanco', 'Blank notebooks')}</h2>
                <ul>${blank.map(({ item }) => `<li><span>${esc(item.text.title)}</span><button class="campus-link-btn" type="button" data-notes-open="${esc(item.id)}">${icon('pencil')} ${tr('Escribir', 'Write')}<span class="sr-only">: ${esc(item.text.title)}</span></button></li>`).join('')}</ul></section>` : ''}
            ${days(list)}${outings()}</div>
        <p class="campus-empty" id="notes-empty" role="status" hidden></p>`;
}
export function notesReady() {
    filter();
    growShown();
    if (work.phase === 'idle') loadWork();
}
// Escondida, una página no tiene alto que medir.
const growShown = () => { for (const area of document.querySelectorAll('.notes-book:not([hidden]) .book:not([hidden]) textarea')) grow(area); };

// ── Buscar y filtrar ── El cuaderno vacío también se muestra: ahí se escribe.
function filter() {
    const list = $('notes-list');
    if (!list) return;
    const query = plain($('notes-q').value.trim());
    const { kind } = list.dataset;
    let visible = 0;
    for (const card of list.querySelectorAll('[data-note-card]')) {
        const title = plain(card.querySelector('h2').textContent);
        const pages = [...card.querySelectorAll('[data-note-page]')];
        const named = title.includes(query);
        // Al buscar o ver solo un tipo salen juntas todas las páginas que coinciden; si no, una, y se hojea.
        const hits = pages.filter((page) => {
            const text = page.querySelector('textarea').value;
            const about = named || plain(page.querySelector('.notes-title').textContent).includes(query);
            let marks = 0;
            for (const row of page.querySelectorAll('.mark-item')) {
                row.hidden = Boolean(query) && !plain(row.textContent).includes(query) && !about;
                if (!row.hidden) marks += 1;
            }
            if (kind === 'marks') return marks > 0;
            if (kind === 'book') return text.trim() && (about || plain(text).includes(query));
            return Boolean(query) && (plain(text).includes(query) || marks > 0 || (about && (!named || text.trim())));
        });
        const one = pages.find((page) => page.dataset.notePage === shownPage(card)) ?? pages[0];
        const alone = !hits.length && (!query || (named && kind !== 'marks')) && kind !== 'marks';
        // Contraído solo queda el título; al buscar o ver un tipo se muestra lo que coincide.
        const folded = card.hasAttribute('data-folded') && !query && kind === 'all';
        for (const page of pages) page.hidden = folded || (alone ? page !== one : !hits.includes(page));
        card.querySelector('[data-notes-turn]').hidden = folded || !alone;
        card.querySelector('[data-notes-fold]').hidden = Boolean(query) || kind !== 'all';
        card.hidden = kind === 'days' || !(alone || hits.length);
        if (!card.hidden) visible += 1;
    }
    const daily = $('notes-days');
    if (daily) {
        let shown = 0;
        [...daily.querySelectorAll('[data-day-note]')].forEach((row, index) => {
            row.hidden = query ? !plain(row.textContent).includes(query) : kind !== 'days' && !allDays && index >= FEW;
            if (!row.hidden) shown += 1;
        });
        daily.hidden = !['all', 'days'].includes(kind) || !shown;
        if (!daily.hidden) visible += 1;
        const more = daily.querySelector('[data-notes-all]');
        if (more) more.hidden = Boolean(query) || kind === 'days' || allDays;
    }
    if ($('notes-blank')) $('notes-blank').hidden = Boolean(query) || ['marks', 'days'].includes(kind);
    list.querySelector('.notes-outings').hidden = Boolean(query) || kind !== 'all';
    $('notes-empty').textContent = visible || !list.querySelector('[data-note-card]') ? '' : query ? tr('Ninguna nota coincide con la búsqueda.', 'No notes match your search.') : tr('Todavía no tienes marcas de video. En una clase, abre «Notas» y guarda lo que ves en un momento del video.', 'You have no video marks yet. In a lesson, open “Notes” and save what you see at a moment of the video.');
    $('notes-empty').hidden = !$('notes-empty').textContent;
}
function choose(kind) {
    $('notes-list').dataset.kind = kind;
    for (const chip of document.querySelectorAll('[data-notes-kind]')) chip.setAttribute('aria-pressed', String(chip.dataset.notesKind === kind));
    filter();
    growShown();
}
function writeIn(id) {
    const card = document.querySelector(`[data-note-card="${CSS.escape(id)}"]`);
    if (card.hasAttribute('data-folded')) setFold(card, false);
    const book = card.querySelector('.book:not([hidden]) textarea');
    book.focus({ preventScroll: true });
    book.setSelectionRange(book.value.length, book.value.length);
    book.closest('.notes-book').scrollIntoView({ block: 'nearest' });
}

// ── Descargas ──
function textFile() {
    const texts = notebooks();
    const text = tools.items().map((item) => {
        const written = fullPages(item, texts, marksOf(item)).filter((page) => page.text.trim() || page.marks.length);
        return [`# ${item.text.title}`, ...(written.length ? written.map((page) => [`## ${nameOf(item, page)}`, '', ...(page.text.trim() ? [page.text.trim(), ''] : []), ...page.marks.map((mark) => `- ${tr('Clase', 'Lesson')} ${mark.lesson + 1}, ${tools.clock(mark.time)}: ${mark.text}`)].join('\n')) : [tr('(Sin notas)', '(No notes)')])].join('\n\n');
    }).join('\n\n');
    const own = calendarNotes().map((entry) => `- ${day(entry.date)}: ${[entry.title, entry.text].filter(Boolean).join('. ')}`);
    saveFile(new Blob([`Solara Campus · ${tr('Mis notas', 'My notes')} · ${day(new Date())}\n\n${text}\n${own.length ? `\n# ${tr('Notas del calendario', 'Calendar notes')}\n\n${own.join('\n')}\n` : ''}`], { type: 'text/plain;charset=utf-8' }), tr('notas-solara.txt', 'solara-notes.txt'));
}
// Un renglón de la tabla por línea escrita. Una línea larguísima se reparte para que quepa en la página.
const paragraphs = (text) => text.trim().split('\n').map((line) => line.trim()).filter(Boolean).flatMap((line) => line.match(/[\s\S]{1,900}(?=\s|$)|[\s\S]{1,900}/g).map((part) => part.trim()).filter(Boolean));
async function pdf(only = '') {
    const [{ statementPages }, { papersPdf }] = await Promise.all([import('./statements.js'), import('./papers.js')]);
    const texts = notebooks();
    const base = { language: lang(), kicker: tr('Mis notas', 'My notes'), notes: [], footer: 'Solara · Costa Rica', page: (page, total) => tr(`Página ${page} de ${total}`, `Page ${page} of ${total}`) };
    const facts = [[tr('Nombre', 'Name'), holder()], [tr('Descargado', 'Downloaded'), day(new Date())]];
    const parts = [];
    for (const item of tools.items().filter(({ id }) => !only || id === only)) {
        const rows = fullPages(item, texts, marksOf(item)).flatMap((page) => [...paragraphs(page.text).map((line, index) => [index ? null : page.kind === 'lesson' ? tr(`Clase ${page.lesson + 1}`, `Lesson ${page.lesson + 1}`) : page.kind === 'practice' ? nameOf(item, page) : page.kind === 'task' ? titleOf(page.task) : tr('Cuaderno', 'Notebook'), line]), ...page.marks.map((mark) => [`${tr('Clase', 'Lesson')} ${mark.lesson + 1} · ${tools.clock(mark.time)}`, mark.text])]);
        if (rows.length) parts.push({ ...base, title: item.text.title, facts, columns: [{ label: tr('Dónde', 'Where'), width: .2 }, { label: tr('Nota', 'Note'), width: .8 }], rows });
    }
    const own = only ? [] : calendarNotes().reverse();
    if (own.length) parts.push({ ...base, title: tr('Notas del calendario', 'Calendar notes'), facts, columns: [{ label: tr('Día', 'Day'), width: .2 }, { label: tr('Nota', 'Note'), width: .8 }], rows: own.flatMap((entry) => [[day(entry.date, { dateStyle: 'medium' }), entry.title], ...paragraphs(entry.text ?? '').map((line) => [null, line])]) });
    if (!parts.length) { tools.toast(tr('Todavía no hay nada escrito para descargar.', 'There is nothing written to download yet.')); return; }
    const pages = (await Promise.all(parts.map(statementPages))).flat();
    saveFile(await papersPdf(pages, { title: `${tr('Mis notas', 'My notes')} · Solara`, subject: 'Solara', keywords: '', language: lang() }, pages.length > 12 ? 170 : 240), tr('notas-solara.pdf', 'solara-notes.pdf'));
    tools.toast(tr('Notas descargadas en PDF.', 'Notes downloaded as a PDF.'), { tone: 'done' });
}

export function setupNotes(shared) {
    tools = shared;
    document.addEventListener('input', (event) => {
        if (event.target.id === 'notes-q') filter();
        if (event.target.matches('.notes-book textarea')) grow(event.target);
    });
    addEventListener('resize', growShown);
    // Llegaron las tareas: cada una tiene su página. A quien está escribiendo no se le redibuja.
    onWork(({ id }) => { if (id === null && work.phase === 'ready' && $('notes-list') && !document.activeElement?.closest?.('#notes-list, .campus-notes-bar')) tools.redraw(); });
    document.addEventListener('click', async (event) => {
        const on = (selector) => event.target.closest(selector);
        if (on('[data-notes-kind]')) choose(on('[data-notes-kind]').dataset.notesKind);
        if (on('[data-notes-all]')) { allDays = true; filter(); document.querySelectorAll('[data-day-note] a')[FEW]?.focus(); }
        // «Nueva nota» lleva al cuaderno del curso que se está estudiando.
        if (on('#notes-new')) { $('notes-q').value = ''; choose('all'); writeIn(activeOf(tools.items()).id); }
        const fold = on('[data-notes-fold]');
        if (fold) { const card = fold.closest('.notes-book'); setFold(card, !card.hasAttribute('data-folded')); }
        const turn = on('.notes-book [data-turn]');
        if (turn) turnTo(turn.closest('.notes-book'), Number(turn.dataset.turn));
        const blank = on('[data-notes-open]');
        if (blank) { opened.add(blank.dataset.notesOpen); tools.redraw(); writeIn(blank.dataset.notesOpen); }
        const prompt = on('[data-note-prompt]');
        if (prompt) {
            const area = prompt.closest('[data-part]').querySelector('textarea');
            const before = area.value.replace(/\s+$/, '');
            area.value = `${before}${before ? '\n\n' : ''}${prompt.dataset.notePrompt}: `;
            area.focus();
            area.setSelectionRange(area.value.length, area.value.length);
            area.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (on('#notes-export')) textFile();
        const button = on('#notes-pdf, [data-notes-pdf]');
        if (button) await making(button, pdfText(), () => pdf(button.dataset.notesPdf), tools.toast);
    });
}
