// Favoritos («me gusta»): el corazón de las tarjetas de curso (portada, catálogo, cursos relacionados)
// y de los artículos del blog. Solo funcionan con sesión iniciada: se guardan en la cuenta (backend.js
// sincroniza la clave como el resto del estado del campus; en la demostración, con la cuenta de
// demostración en este navegador). Sin sesión, el corazón invita a iniciar sesión.
// En el campus, «Favoritos» muestra los cursos y artículos que le gustaron a la persona; en el catálogo
// se puede filtrar por favoritos.
// Cada favorito es un texto: el id del curso, o «post:<id>» para un artículo.
import { tr, esc, getSession, courseText, findCourse, onLanguage } from './ui.js';
import { backend } from './data.js';
import { staticPosts } from './posts.js';

const KEY = 'solara-demo-favorites';
const PENDING = 'solara-fav-pending'; // lo que se quiso guardar antes de iniciar sesión
export const postKey = (id) => `post:${id}`;

export const signedIn = () => Boolean(getSession());

export function readFavorites() {
    if (!signedIn()) return new Set();
    try {
        const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
        return new Set(Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []);
    } catch {
        return new Set();
    }
}

export const isFavorite = (id) => readFavorites().has(id);

export function toggleFavorite(id) {
    const list = readFavorites();
    const on = !list.has(id);
    if (on) list.add(id);
    else list.delete(id);
    try { localStorage.setItem(KEY, JSON.stringify([...list])); } catch { /* sin almacenamiento: dura hasta recargar */ }
    document.dispatchEvent(new CustomEvent('solara:favorites', { detail: { id, on } }));
    return on;
}

const HEART = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.8 4 7.4 4c2 0 3.5 1.1 4.6 2.7C13.1 5.1 14.6 4 16.6 4c3.6 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4Z" fill="var(--fav-fill, none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

const label = (title, on) => (on ? tr(`Quitar «${title}» de favoritos`, `Remove “${title}” from favorites`) : tr(`Agregar «${title}» a favoritos`, `Add “${title}” to favorites`));
const hint = (on) => (on ? tr('En tus favoritos', 'In your favorites') : tr('Agregar a favoritos', 'Add to favorites'));
// Con texto a la vista, el nombre empieza por ese texto: así también responde al control por voz («Me gusta»).
const labelWithText = (title, on) => (on ? tr(`En tus favoritos: quitar «${title}»`, `In your favorites: remove “${title}”`) : tr(`Me gusta: agregar «${title}» a favoritos`, `Like: add “${title}” to favorites`));
const buttonText = (on) => (on ? tr('En tus favoritos', 'In your favorites') : tr('Me gusta', 'Like'));

// Botón del corazón. Va fuera de cualquier enlace (un botón dentro de <a> no es válido).
// `withText`: con texto al lado («Me gusta»), como en la página de un artículo.
export function favoriteButton(id, title, className = '', { withText = false } = {}) {
    const on = isFavorite(id);
    return `<button class="fav-btn ${className}" type="button" data-favorite="${esc(id)}" data-title="${esc(title)}" aria-pressed="${on}" aria-label="${esc((withText ? labelWithText : label)(title, on))}" title="${esc(hint(on))}">${HEART}${withText ? `<span class="fav-text">${buttonText(on)}</span>` : ''}</button>`;
}

// Aviso para lectores de pantalla.
function announce(text) {
    let status = document.getElementById('fav-status');
    if (!status) {
        status = Object.assign(document.createElement('p'), { id: 'fav-status' });
        status.setAttribute('role', 'status');
        document.body.append(status);
    }
    status.textContent = text;
}

// Esta misma página, como la acepta el inicio de sesión para volver: en la raíz del sitio y con «.html». Las
// fichas de courses/ y es/courses/ vuelven como course.html?course=<id>, y /catalog, como catalog.html.
function thisPage() {
    const { course } = document.body.dataset;
    if (course) return `course.html?course=${encodeURIComponent(course)}`;
    const page = location.pathname.split('/').pop() || 'index.html';
    return `${page.endsWith('.html') ? page : `${page}.html`}${location.search}${location.hash}`;
}

// Sin sesión: aviso flotante con el enlace para iniciar sesión (vuelve a esta misma página).
function askToSignIn(button) {
    document.getElementById('fav-login')?.remove();
    forget();
    const back = thisPage();
    const box = Object.assign(document.createElement('div'), { id: 'fav-login', className: 'fav-login' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', tr('Inicia sesión para guardar favoritos', 'Sign in to save favorites'));
    box.innerHTML = `<p>${tr('Inicia sesión para guardar tus favoritos en tu cuenta y verlos en el campus.', 'Sign in to save your favorites to your account and see them in the campus.')}</p>
        <div class="fav-login-actions"><a class="d-btn is-primary" href="./login.html?next=${encodeURIComponent(`./${back}`)}">${tr('Iniciar sesión', 'Sign in')}</a>
        <button class="d-btn is-ghost" type="button" data-fav-close>${tr('Ahora no', 'Not now')}</button></div>`;
    document.body.append(box);
    box.querySelector('a').focus();
    box.querySelector('a').addEventListener('click', () => { try { sessionStorage.setItem(PENDING, JSON.stringify([button.dataset.favorite, button.dataset.title])); } catch { /* se toca otra vez al volver */ } });
    const close = () => { box.remove(); button.focus(); document.removeEventListener('keydown', onKey); };
    const onKey = (event) => { if (event.key === 'Escape') close(); };
    box.querySelector('[data-fav-close]').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
}

const forget = () => { try { sessionStorage.removeItem(PENDING); } catch { /* sin almacenamiento */ } };

// Al volver de iniciar sesión, el favorito que se tocó queda guardado y se dice. El aviso se va solo; el corazón queda marcado.
function keepPending() {
    let id, title;
    try { [id, title] = JSON.parse(sessionStorage.getItem(PENDING)) ?? []; } catch { return; }
    if (!id || !signedIn()) return;
    forget();
    if (!isFavorite(id)) toggleFavorite(id);
    paint(id, true);
    const box = Object.assign(document.createElement('div'), { id: 'fav-login', className: 'fav-login' });
    box.setAttribute('role', 'status');
    document.body.append(box);
    // Si se cambia el idioma con el aviso abierto, se vuelve a escribir, también el título.
    onLanguage(() => {
        const course = findCourse(id);
        const name = course ? courseText(course).title : document.querySelector(`[data-favorite="${CSS.escape(id)}"]`)?.dataset.title ?? title;
        box.innerHTML = `<p>${esc(tr(`«${name}» está en tus favoritos.`, `“${name}” is in your favorites.`))}</p>
        <div class="fav-login-actions"><a class="d-btn is-ghost" href="./campus.html#favorites">${tr('Ver mis favoritos', 'View my favorites')}</a>
        <button class="d-btn is-ghost" type="button">${tr('Cerrar', 'Close')}</button></div>`;
    });
    box.addEventListener('click', ({ target }) => { if (target.closest('button')) box.remove(); });
    const leave = () => setTimeout(() => (box.matches(':hover, :focus-within') ? leave() : box.remove()), 8000);
    leave();
}
document.addEventListener('solara:language', keepPending, { once: true }); // cuando la página ya está escrita en su idioma

function paint(id, on) {
    for (const other of document.querySelectorAll(`[data-favorite="${CSS.escape(id)}"]`)) {
        other.setAttribute('aria-pressed', String(on));
        other.setAttribute('aria-label', (other.querySelector('.fav-text') ? labelWithText : label)(other.dataset.title, on));
        other.title = hint(on);
        const text = other.querySelector('.fav-text');
        if (text) text.textContent = buttonText(on);
    }
}

document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-favorite]');
    // Si se publica una versión nueva con la página abierta, puede haber dos copias de este archivo: el clic lo atiende solo la primera (si no,
    // una guarda el favorito y la otra lo quita).
    if (!button || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    if (!signedIn()) return askToSignIn(button);
    const { favorite: id, title } = button.dataset;
    const on = toggleFavorite(id);
    paint(id, on);
    button.classList.remove('is-popping');
    void button.offsetWidth;
    if (on) button.classList.add('is-popping');
    announce(on ? tr(`«${title}» está en tus favoritos.`, `“${title}” is in your favorites.`) : tr(`Quitaste «${title}» de tus favoritos.`, `You removed “${title}” from your favorites.`));
});

// Artículos del blog para la sección «Favoritos» del campus: título y resumen en los dos idiomas.
export async function loadPostTitles() {
    if (!backend) return staticPosts.map((post) => ({ id: post.id, image: post.image, es: post.es[0], en: post.en[0], aboutEs: post.es[1], aboutEn: post.en[1] }));
    try {
        const response = await fetch('/api/posts', { credentials: 'same-origin', headers: { 'X-Solara': '1' } });
        if (!response.ok) return [];
        return (await response.json()).posts.map((post) => ({ id: post.id, image: post.image, es: post.title_es, en: post.title_en || post.title_es, aboutEs: post.excerpt_es, aboutEn: post.excerpt_en || post.excerpt_es }));
    } catch {
        return [];
    }
}
