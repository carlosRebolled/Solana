// «Practica: lee un paisaje» (practica.html): una foto, su lámina grabada con un deslizador, tres preguntas con pistas y una nota
// por lugar que se guarda solo en este navegador (`solara-paisajes`). Nada va al servidor, así que en la demostración es igual.
import { findCourse, saleState } from './data.js';
import { tr, esc, lang, link, courseText } from './ui.js';
import { LANDSCAPES } from './landscapes.js';
import { photoAttrs, showPhoto } from './photos.js';
import { publishedPosts, postHref } from './post-list.js';
import { launchText } from './course-sale.js';

const KEY = 'solara-paisajes';
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const range = $('reveal');
const fields = [...document.querySelectorAll('[data-note]')];
const nameOf = (place) => tr(place.es, place.en);
const byId = (id) => LANDSCAPES.find((entry) => entry.id === id);

// ── Notas ── { lugar: ['', '', ''] }
function readNotes() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        return Object.fromEntries(LANDSCAPES.map(({ id }) => [id, fields.map((_, index) => (typeof saved?.[id]?.[index] === 'string' ? saved[id][index] : ''))]));
    } catch { return Object.fromEntries(LANDSCAPES.map(({ id }) => [id, fields.map(() => '')])); }
}
const written = (id) => notes[id].some((note) => note.trim());
let notes = readNotes();
let place = byId(new URLSearchParams(location.search).get('lugar')) ?? LANDSCAPES[0];
let cleared = null; // lo último que se borró, para poder deshacer

function store(answers) {
    const { id } = place;
    // Se parte de lo guardado: en otra pestaña pudo escribirse la nota de otro lugar.
    notes = { ...readNotes(), [id]: answers };
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(notes).filter(([key]) => written(key))))); return true; } catch { return false; }
}
function say(message) { $('notes-status').textContent = message; }
function paintClear() {
    $('notes-clear').hidden = !written(place.id) && !cleared;
    $('notes-clear').textContent = cleared ? tr('Deshacer', 'Undo') : tr('Borrar mis notas', 'Clear my notes');
}
function fill() { fields.forEach((field, index) => { field.value = notes[place.id][index]; }); }

let timer;
function save() {
    clearTimeout(timer);
    timer = undefined;
    const saved = store(fields.map((field) => field.value));
    say(saved ? tr('Nota guardada.', 'Note saved.') : tr('Este navegador no permite guardar. Copia tu nota antes de salir.', 'This browser does not allow saving. Copy your note before you leave.'));
    paintClear();
    markPlaces();
}
const flush = () => { if (timer) save(); };
$('notes').addEventListener('input', () => { cleared = null; say(''); clearTimeout(timer); timer = setTimeout(save, 500); });
$('notes').addEventListener('submit', (event) => event.preventDefault());
addEventListener('pagehide', flush);
$('notes-clear').addEventListener('click', () => {
    flush();
    const before = cleared;
    cleared = before ? null : notes[place.id];
    store(before ?? fields.map(() => ''));
    fill();
    say(before ? tr('Tus notas volvieron.', 'Your notes are back.') : tr('Notas borradas.', 'Notes cleared.'));
    paintClear();
    markPlaces();
});

// ── Foto y lámina ──
function reveal(value, glide = false) {
    range.value = value;
    stage.classList.toggle('is-gliding', glide);
    stage.style.setProperty('--cut', `${value}%`);
    range.setAttribute('aria-valuetext', Number(value) === 0 ? tr('Solo la foto', 'Photo only') : Number(value) === 100 ? tr('Solo la lámina', 'Engraving only') : tr(`${value} % lámina`, `${value}% engraving`));
    for (const button of document.querySelectorAll('[data-reveal]')) button.setAttribute('aria-pressed', String(button.dataset.reveal === String(value)));
}
range.addEventListener('input', () => reveal(range.value));
for (const button of document.querySelectorAll('[data-reveal]')) button.addEventListener('click', () => reveal(button.dataset.reveal, true));
// Si falta la lámina (se quitó en el panel), queda solo la foto y no se ofrece el deslizador.
$('stage-engraving').addEventListener('error', () => document.body.classList.add('is-photo-only'));
$('stage-engraving').addEventListener('load', () => document.body.classList.remove('is-photo-only'));

// ── Lugares ──
function markPlaces() {
    for (const anchor of $('places').querySelectorAll('a')) {
        const { id } = anchor.dataset;
        if (id === place.id) anchor.setAttribute('aria-current', 'true'); else anchor.removeAttribute('aria-current');
        anchor.querySelector('.pr-done').hidden = !written(id);
    }
}
function renderPlaces() {
    $('places').innerHTML = LANDSCAPES.map((entry) => `<li><a href="./practica.html?lugar=${entry.id}" data-id="${entry.id}"><img ${photoAttrs(`paisaje-${entry.id}`, '(max-width: 860px) 150px, 200px')} alt="" width="200" height="133"><span>${esc(tr(...entry.short))}</span><b class="pr-done" hidden><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 5"/></svg><span class="sr-only">${tr('con notas', 'with notes')}</span></b></a></li>`).join('');
    markPlaces();
}
$('places').addEventListener('click', (event) => {
    const anchor = event.target.closest('a[data-id]');
    if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    if (anchor.dataset.id === place.id) return;
    flush();
    place = byId(anchor.dataset.id);
    cleared = null;
    history.replaceState(null, '', anchor.getAttribute('href'));
    notes = readNotes();
    // Cada lugar empieza sin pistas: la foto entera y las pistas cerradas.
    for (const clues of document.querySelectorAll('.pr-clues')) clues.open = false;
    say('');
    renderPlace();
    reveal(0);
});
function renderPlace() {
    stage.dataset.place = place.id;
    const photo = $('stage-photo');
    // La foto es apaisada y llena un cuadro: pide hasta 1,65 veces el ancho del cuadro.
    if (photo.dataset.place !== place.id) { photo.dataset.place = place.id; showPhoto(photo, `paisaje-${place.id}`, '(max-width: 960px) 150vw, 990px'); $('stage-engraving').src = `./media/grabado-${place.id}.jpg`; }
    photo.alt = nameOf(place);
    $('stage-caption').innerHTML = `<strong>${esc(nameOf(place))}</strong><span>${tr('Foto', 'Photo')}: ${esc(place.by)}</span>`;
    fill();
    paintClear();
    markPlaces();
    // En pantallas angostas los lugares van en una fila que se corre: el elegido queda a la vista.
    const list = $('places');
    const chosen = list.querySelector('[aria-current]').parentElement;
    list.scrollLeft = chosen.offsetLeft - list.offsetLeft - (list.clientWidth - chosen.offsetWidth) / 2;
}

// ── Para seguir: el artículo que explica estas preguntas y el curso que va con él, si están publicados ──
async function renderMore() {
    const course = findCourse('sendero');
    const post = (await publishedPosts()).find((entry) => entry.id === 'leer-el-paisaje');
    const card = (href, image, kicker, title, text) => `<li><a class="pr-card" href="${esc(href)}"><img ${photoAttrs(image, '(max-width: 640px) 92vw, 220px')} alt="" width="220" height="147" loading="lazy"><span><small>${esc(kicker)}</small><strong>${esc(title)}</strong><span>${esc(text)}</span></span></a></li>`;
    const soon = course && saleState(course) === 'soon';
    // La foto del curso, salvo que el artículo lleve la misma: juntas se verían repetidas.
    const cover = course?.image && course.image !== post?.image ? course.image : 'trail';
    const cards = [
        post && card(postHref(post.id), post.image, tr(`Artículo · ${post.es.minutes} min de lectura`, `Article · ${post.en.minutes} min read`), post[lang()].title, post[lang()].excerpt),
        course && !course.archived && card(link('course', course.id), cover, soon ? (course.launchDate ? tr(`Curso · Fecha estimada: ${launchText(course.launchDate, 'es')}`, `Course · Estimated date: ${launchText(course.launchDate, 'en')}`) : tr('Curso · Próximamente', 'Course · Coming soon')) : tr('Curso', 'Course'), courseText(course).title, courseText(course).description)
    ].filter(Boolean);
    $('more-cards').innerHTML = cards.join('');
    $('practice-more').hidden = !cards.length;
}

// Al cambiar de idioma, lo escrito se queda: solo se vuelven a pintar los rótulos.
function render() { flush(); renderPlaces(); renderPlace(); reveal(range.value); renderMore(); }
document.addEventListener('solara:language', () => { say(''); render(); });
render();
