// Blog: portada, índice con buscador y página de cada artículo. Con servidor, los artículos son los
// publicados desde el panel (/api/posts); sin servidor (demostración), los de ejemplo de posts.js.
// Todo texto se escapa: los artículos los escriben personas desde el panel.
import { pageHref, backend, account, findCourse, englishCourses, saleState, siteUrl } from './data.js';
import { esc, salePrice, pagerButtons, setTitle } from './ui.js';
import { calm } from './motion.js';
import { countries } from './account-fields.js';
import { api } from './backend.js';
import { topics, postLink, postAtAddress, staticPosts, parseBody, blockText, parseSources } from './posts.js';
import { favoriteButton, postKey } from './favorites.js';
import { hasAccess, continueCourse } from './entitlements.js';
import { schoolToday, launchText } from './course-sale.js';
import { photoAttrs } from './photos.js';
import { fitPlaceholder } from './fit-placeholder.js';
import { shareLink, shareNotice } from './share-link.js';
import { checkItems, checkKeys, startChecklist } from './checklist.js';
import { followIndex, placeFigure, printArticle } from './article-tools.js';
import { sheetCard, startSheetCard } from './article-sheet.js';
import { popNumber, shake, working, checkOnLeave, clearField } from './feel.js';
import { setFieldError } from './field-error.js';

// Formato común: { id, topic, image, course, date, es: [título, resumen, secciones], en: [...] }, donde
// cada sección es [subtítulo, bloques[]] (ver parseBody en posts.js). Además: `alt`, texto alternativo de la
// portada; `seo`, [título, descripción] para buscadores (el título y el resumen si no se escribieron), y
// `sources`, las fuentes (parseSources).
const fromStatic = (post) => ({
    ...post,
    es: [post.es[0], post.es[1], parseBody(post.es[2])], en: [post.en[0], post.en[1], parseBody(post.en[2])],
    alt: { es: post.alt?.[0] ?? '', en: post.alt?.[1] ?? '' }, seo: { es: post.es, en: post.en }, sources: []
});
const fromServer = (post) => ({
    id: post.id, topic: post.topic, image: post.image, course: post.course_id ?? null, date: post.published_at,
    es: [post.title_es, post.excerpt_es, parseBody(post.body_es)],
    en: [post.title_en || post.title_es, post.excerpt_en || post.excerpt_es, parseBody(post.body_en || post.body_es)],
    alt: { es: post.image_alt_es, en: post.image_alt_en || post.image_alt_es },
    seo: {
        es: [post.seo_title_es || post.title_es, post.seo_description_es || post.excerpt_es],
        en: [post.seo_title_en || post.title_en || post.seo_title_es || post.title_es, post.seo_description_en || post.excerpt_en || post.seo_description_es || post.excerpt_es]
    },
    sources: parseSources(post.sources)
});

// Solo se piden en las páginas que muestran artículos (portada, blog y artículo). Si no se pudieron cargar
// se dice así: no es lo mismo que no tener artículos o que el artículo no exista.
let loadFailed = false;
async function loadPosts() {
    if (!['home-posts', 'blog-featured', 'blog-article'].some((id) => document.getElementById(id))) return [];
    if (!backend) return staticPosts.map(fromStatic);
    try {
        const response = await fetch('/api/posts', { credentials: 'same-origin', headers: { 'X-Solara': '1' } });
        if (response.ok) return (await response.json()).posts.map(fromServer);
    } catch { /* sin conexión o respuesta incompleta */ }
    loadFailed = true;
    return [];
}
const posts = await loadPosts();

const byId = (id) => document.getElementById(id);
let language = 'es';
const tr = (es, en) => language === 'en' ? en : es;
const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const topicName = (topic) => tr(...(topics[topic] ?? topics.educacion));
const sectionText = (sections) => sections.flatMap(([heading, blocks]) => [heading, ...blocks.map(blockText)]).join(' ');
const words = (post) => { const [title, excerpt, sections] = post[language]; return `${title} ${excerpt} ${sectionText(sections)}`; };
// Lo que mira el buscador: títulos, resúmenes, tema y texto completo, en los dos idiomas.
const haystack = new Map(posts.map((post) => [post.id, normalize([...post.es.slice(0, 2), ...post.en.slice(0, 2), ...(topics[post.topic] ?? []), sectionText(post.es[2]), sectionText(post.en[2])].join(' '))]));
// Fecha de publicación legible («15 de diciembre de 2026»); sin fecha válida no se muestra. El servidor la
// guarda en UTC y se muestra el día de Costa Rica: a las 7 de la noche allí, en UTC ya es mañana. Los
// artículos de ejemplo traen solo el día.
function timeTag(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : schoolToday(date);
    return `<time datetime="${day}">${esc(launchText(day, language))}</time>`;
}

// Minutos de lectura calculados con el texto real del artículo (unas 200 palabras por minuto).
const readingTime = (post) => Math.max(1, Math.round(words(post).split(/\s+/).length / 200));

const starIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const arrowIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const minutes = (post) => `${readingTime(post)} ${tr('min de lectura', 'min read')}`;
const author = () => `<span class="post-author"><span class="post-avatar" aria-hidden="true">S</span>${tr('Equipo Solara', 'Solara team')}</span>`;

// Tarjeta de un artículo. 'featured': el destacado del blog; 'home': la versión de la portada
// (fecha abajo en lugar del autor); sin opción: la tarjeta de la lista del blog.
// Ancho de la foto según la tarjeta (en el celular 80vw y no 83: ver cardSizes en app.js). En el blog, la última fila va más ancha si quedan una o dos (solara-blog.css).
const photoSizes = {
    home: '(max-width: 680px) 80vw, (max-width: 1024px) 45vw, (max-width: 1580px) 28vw, 445px',
    wide: '(max-width: 680px) 80vw, (max-width: 1024px) 45vw, (max-width: 1580px) 44vw, 700px',
    featured: '(max-width: 680px) 80vw, (max-width: 1024px) 92vw, (max-width: 1580px) 47vw, 735px'
};
const inLastRow = (index, total) => total % 3 !== 0 && index >= total - (total % 3);
function card(post, variant = '') {
    const [title, excerpt] = post[language];
    const featured = variant === 'featured';
    const home = variant === 'home';
    const heading = featured ? 'h2' : 'h3';
    const date = timeTag(post.date);
    const meta = featured
        ? `<p class="editorial-meta"><span class="post-chip">${esc(topicName(post.topic))}</span><span class="post-stamp">${minutes(post)}${date ? ` · ${date}` : ''}</span></p>`
        : `<p class="editorial-meta"><span class="post-chip">${esc(topicName(post.topic))}</span><span class="post-stamp">${minutes(post)}</span></p>${!home && date ? `<p class="post-date">${date}</p>` : ''}`;
    const foot = home
        ? `<span class="post-date">${date}</span><span class="editorial-read">${tr('Leer artículo', 'Read article')}</span>`
        : `${author()}<span class="editorial-read">${featured ? `${tr('Leer artículo', 'Read article')}${arrowIcon}` : tr('Leer', 'Read')}</span>`;
    return `<article class="editorial-card${featured ? ' editorial-featured' : ''}${home ? ' is-home' : ''}">
        ${favoriteButton(postKey(post.id), title)}
        <a href="${postLink(post.id)}">
            <figure class="post-media">
                <img ${photoAttrs(post.image, photoSizes[variant] ?? photoSizes.home)} width="640" height="400" alt="" ${featured ? 'fetchpriority="high"' : 'loading="lazy"'}>
                ${featured ? `<span class="post-flag">${starIcon}${tr('Destacado', 'Featured')}</span>` : ''}
            </figure>
            <div class="editorial-card-copy">
                <div class="post-top">
                    ${meta}
                    <${heading}>${esc(title)}</${heading}>
                    <p class="post-excerpt">${esc(excerpt)}</p>
                </div>
                <div class="post-foot">${foot}</div>
            </div>
        </a>
    </article>`;
}

const retryButton = () => `<button class="d-btn is-ghost" type="button" data-posts-retry>${tr('Reintentar', 'Try again')}</button>`;
document.addEventListener('click', (event) => { if (event.target.closest('[data-posts-retry]')) location.reload(); });

// En lugar de las tarjetas: no hay artículos o no se pudieron cargar.
const emptyBlog = () => (loadFailed
    ? `<div class="blog-error"><p>${tr('No pudimos cargar los artículos. Inténtalo de nuevo.', 'We could not load the articles. Please try again.')}</p>${retryButton()}</div>`
    : `<p class="muted">${tr('Todavía no hay artículos publicados.', 'No articles have been published yet.')}</p>`);

// Por qué la lista del blog está vacía. Sin búsqueda ni tema, el único artículo ya se ve como destacado.
function emptyListText(filtered) {
    if (loadFailed) return tr('No pudimos cargar los artículos.', 'We could not load the articles.');
    if (filtered) return tr('No hay artículos para estos filtros.', 'No articles match these filters.');
    return posts.length ? tr('Pronto publicaremos más artículos.', 'More articles coming soon.') : '';
}

// Tema elegido con las píldoras del blog ('' = todos).
let activeTopic = '';

function filterPosts() {
    const results = byId('blog-posts');
    if (!results) return;
    const term = normalize(byId('blog-search').value.trim());
    const topic = activeTopic;
    // Con una búsqueda o un tema, el destacado no se queda arriba estorbando: si coincide, sale en la lista como los demás.
    const filtered = Boolean(term || topic);
    document.querySelector('.blog-featured-band').hidden = filtered && posts.length > 0;
    const matching = posts.filter((post, index) =>
        (filtered || index > 0) &&
        (!topic || post.topic === topic) &&
        haystack.get(post.id).includes(term)
    );
    results.innerHTML = matching.length || !filtered || !posts.length
        ? matching.map((post, index) => card(post, inLastRow(index, matching.length) ? 'wide' : '')).join('')
        : nothingFound(byId('blog-search').value.trim());
    // El número cambia a la vista al buscar o al elegir un tema.
    popNumber(byId('blog-results'), matching.length
        ? tr(`${matching.length} ${matching.length === 1 ? 'artículo' : 'artículos'}`, `${matching.length} ${matching.length === 1 ? 'article' : 'articles'}`)
        : emptyListText(filtered));
}

// Nada coincide: qué se buscó, cómo volver a verlo todo y los temas que sí tienen artículos con esa búsqueda o, si no hay, todos.
function nothingFound(text) {
    const withPosts = Object.keys(topics).filter((topic) => topic !== activeTopic && posts.some((post) => post.topic === topic));
    const words = normalize(text);
    const elsewhere = text && activeTopic ? withPosts.filter((topic) => posts.some((post) => post.topic === topic && haystack.get(post.id).includes(words))) : [];
    const shown = elsewhere.length ? elsewhere : withPosts;
    const title = !text ? tr(`Todavía no hay artículos de ${topicName(activeTopic)}`, `No articles about ${topicName(activeTopic)} yet`)
        : activeTopic ? tr(`Nada sobre «${text}» en ${topicName(activeTopic)}`, `Nothing about “${text}” in ${topicName(activeTopic)}`)
        : tr(`Nada sobre «${text}»`, `Nothing about “${text}”`);
    const help = elsewhere.length ? tr('Sí lo encontramos en otro tema:', 'We did find it in another topic:')
        : text ? tr('Prueba con otra palabra o mira un tema:', 'Try another word, or look at a topic:')
        : tr('Mira otro tema:', 'Look at another topic:');
    return `<div class="blog-nothing">
        <img src="./media/grabado-arenal.jpg" alt="" width="160" height="160">
        <div><h3>${esc(title)}</h3><p>${help}</p>
            <div class="blog-nothing-actions">${shown.map((topic) => `<button class="d-btn is-ghost" type="button" data-pick-topic="${topic}"${elsewhere.length ? ' data-keep-search' : ''}>${esc(topicName(topic))}</button>`).join('')}
                <button class="d-btn is-primary" type="button" data-clear-search>${text ? tr('Borrar la búsqueda', 'Clear search') : tr('Ver todos los artículos', 'See all articles')}</button></div></div>
    </div>`;
}

// La portada muestra los artículos de 3 en 3, con números para pasar de bloque.
const postsPerPage = 3;
let homePage = 1;
function renderHomePosts() {
    const pages = Math.max(1, Math.ceil(posts.length / postsPerPage));
    homePage = Math.min(Math.max(homePage, 1), pages);
    byId('home-posts').innerHTML = posts.slice((homePage - 1) * postsPerPage, homePage * postsPerPage).map((post) => card(post, 'home')).join('') || emptyBlog();
    const pager = byId('home-post-pages');
    if (!pager) return;
    pager.hidden = pages <= 1;
    pager.innerHTML = pages > 1 ? pagerButtons(homePage, pages, tr) : '';
}
byId('home-post-pages')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    homePage = Number(button.dataset.page);
    renderHomePosts();
    const section = byId('blog');
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    byId('home-post-pages').querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
});

export function renderEditorial(locale) {
    language = locale;
    const homepage = byId('home-posts');
    const featured = byId('blog-featured');
    const article = byId('blog-article');

    if (homepage) renderHomePosts();
    if (featured) {
        document.title = 'Blog | Solara Field School';
        featured.innerHTML = posts[0] ? card(posts[0], 'featured') : emptyBlog();
        filterPosts();
        fillNewsletter();
    }
    if (!article) return;
    stopReading();

    const id = new URLSearchParams(location.search).get('post') ?? postAtAddress(decodeURIComponent(location.pathname.split('/').pop()));
    const post = posts.find((entry) => entry.id === id);
    if (!post) {
        const heading = loadFailed ? tr('No pudimos cargar el artículo', 'We could not load the article') : tr('Artículo no encontrado', 'Article not found');
        setTitle(heading);
        // Un artículo que no existe no debe salir en los buscadores; un fallo al cargar es pasajero.
        if (!loadFailed) headTag('meta[name="robots"]', 'meta', { name: 'robots', content: 'noindex' });
        article.innerHTML = `<section class="page-missing d-hero"><div class="d-wrap page-missing-grid"><div class="page-missing-copy">${backLink()}<h1>${heading}</h1>
            <p>${loadFailed
                ? tr('Puede ser un problema pasajero. Inténtalo de nuevo.', 'It may be a temporary problem. Please try again.')
                : tr('Puede que se haya movido o que el enlace esté incompleto.', 'It may have moved, or the link may be incomplete.')}</p>
            <div class="page-missing-actions">${loadFailed ? retryButton() : ''}<a class="d-btn is-primary" href="./blog.html">${tr('Ver todos los artículos', 'See all articles')}</a><a class="d-btn is-ghost" href="./catalog.html">${tr('Ver los cursos', 'See the courses')}</a></div></div>
            <figure class="page-missing-stamp" aria-hidden="true"><span><img src="./media/grabado-corcovado.jpg" alt="" width="220" height="220"><figcaption><b>Corcovado</b><i>Costa Rica</i></figcaption></span></figure></div></section>`;
        return;
    }

    const [title, excerpt, sections] = post[language];
    const [seoTitle, description] = post.seo[language];
    setTitle(seoTitle);
    if (description) headTag('meta[name="description"]', 'meta', { name: 'description' }).content = description;
    headTag('link[rel="canonical"]', 'link', { rel: 'canonical', href: `${siteUrl}/article?post=${encodeURIComponent(id)}` });
    const date = timeTag(post.date);
    // Las claves de los puntos para marcar, en el orden en que se dibujan.
    const keys = checkKeys(checkItems(sections), checkItems(post[language === 'en' ? 'es' : 'en'][2]));
    const nextKey = keys.values();
    // Cada subtítulo lleva un ancla (seccion-1, seccion-2…) para el índice.
    let count = 0;
    const anchored = sections.map(([heading, blocks]) => [heading, blocks, heading ? `seccion-${++count}` : '']);
    const headings = anchored.filter(([heading]) => heading);
    const course = post.course && findCourse(post.course);
    // Primero los del mismo tema; después, los más recientes.
    const related = posts.filter((entry) => entry.id !== id).sort((a, b) => (b.topic === post.topic) - (a.topic === post.topic)).slice(0, 2);
    const lessons = course ? course.lessons.length : 0;
    // Diseño del artículo: cabecera (volver, tema, lectura y fecha, título, resumen, autor y «Compartir»),
    // foto de portada, texto con índice y curso relacionado a la derecha, y «Sigue leyendo» abajo.
    article.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap">
            <div class="article-top">
                ${backLink()}
                <p class="article-meta"><span class="post-chip">${esc(topicName(post.topic))}</span><span class="article-meta-text">${minutes(post)}${date ? ` · ${date}` : ''}</span></p>
            </div>
            <div class="article-titles"><h1>${esc(title)}</h1><p class="article-intro">${esc(excerpt)}</p></div>
            <div class="article-author">
                <p class="article-byline"><span class="post-avatar" aria-hidden="true">S</span><span><strong>${tr('Equipo Solara', 'Solara team')}</strong><small>Solara Field School · Cartago, Costa Rica</small></span></p>
                <div class="article-share">
                    ${favoriteButton(postKey(post.id), title, 'article-action is-like', { withText: true })}
                    <button class="article-action" type="button" data-copy-link>${shareIcon}<span>${tr('Compartir', 'Share')}</span></button>
                    <button class="article-action" type="button" data-print>${printIcon}<span>${tr('Imprimir', 'Print')}</span></button>
                    <span role="status" data-copy-status></span>
                </div>
            </div>
        </div></header>
        <section class="article-reading"><div class="d-wrap article-wrap">
            <img class="article-cover" ${photoAttrs(post.image, '(max-width: 1580px) 92vw, 1456px')} width="1040" height="585" alt="${esc(post.alt[language])}" fetchpriority="high">
            <div class="article-layout">
                <div class="article-body">
                    ${anchored.map(([heading, blocks, anchor]) => `<section${anchor ? ` id="${anchor}"` : ''}>${heading ? `<h2>${esc(heading)}</h2>` : ''}${blocks.map((block) => renderBlock(block, nextKey)).join('')}</section>`).join('')}
                    ${sheetCard(id)}
                    ${sourcesSection(post.sources)}
                </div>
                ${headings.length >= 2 || course || keys.length ? `<aside class="article-side">
                    ${headings.length >= 2 ? `<nav class="article-toc" aria-label="${tr('En este artículo', 'In this article')}"><p class="article-toc-title">${tr('En este artículo', 'In this article')}</p><ol>${headings.map(([heading, , anchor]) => `<li><a href="#${anchor}">${esc(heading)}</a></li>`).join('')}</ol></nav>` : ''}
                    ${keys.length ? checklistCard() : ''}
                    ${course ? `<div class="article-course" role="complementary" aria-label="${tr('Curso relacionado', 'Related course')}">
                        <p class="article-course-top"><span class="article-course-chip">${tr('Curso relacionado', 'Related course')}</span><span>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</span></p>
                        <h2>${esc(courseTitle(course))}</h2><p class="article-course-text">${esc(courseDescription(course))}</p>
                        ${hasAccess(course.id) && saleState(course) !== 'soon'
                            ? `<p class="article-course-foot"><span class="article-course-price is-owned">${continueCourse(course).status}</span><a class="article-course-link" href="${continueCourse(course).href}">${esc(continueCourse(course).label)} <span aria-hidden="true">→</span></a></p>`
                            : `<p class="article-course-foot"><span class="article-course-price">${salePrice(course)}</span><a class="article-course-link" href="${pageHref('course', post.course, language)}">${tr('Ver curso', 'View course')} <span aria-hidden="true">→</span></a></p>`}
                    </div>` : ''}
                </aside>` : ''}
            </div>
            <p class="article-print-foot">${esc(location.href.split('#')[0])}</p>
        </div></section>
        ${related.length ? `<section class="article-more related-posts" aria-labelledby="related-title"><div class="d-wrap article-wrap">
            <div class="article-more-head"><h2 id="related-title">${tr('Sigue leyendo', 'Keep reading')}</h2><a href="./blog.html">${tr('Ver todos los artículos', 'View all articles')} <span aria-hidden="true">→</span></a></div>
            <div class="article-more-grid">${related.map(relatedCard).join('')}</div>
        </div></section>` : ''}`;
    // Si una imagen del texto no existe (se borró o el nombre está mal escrito), no queda un hueco roto.
    for (const image of article.querySelectorAll('.article-figure img')) {
        image.addEventListener('error', () => image.closest('figure').remove(), { once: true });
        placeFigure(image);
    }
    const stops = [followIndex(article), startChecklist(article, id, keys, tr), startSheetCard(language)];
    stopReading = () => stops.forEach((stop) => stop());
}

// Apaga lo que sigue la lectura (índice y casillas) del artículo que está dibujado, antes de dibujarlo otra vez.
let stopReading = () => {};

// Cuántos puntos de la lista llevas, para quitar las marcas y para imprimirla. Los textos los pone checklist.js.
const checklistCard = () => `<section class="article-checklist" data-checklist aria-label="${tr('Tu lista', 'Your checklist')}">
        <p class="article-checklist-count" role="status" data-checklist-count></p>
        <span class="article-checklist-bar" aria-hidden="true" data-checklist-bar></span>
        <p class="article-checklist-note">${tr('Tus marcas se quedan en este navegador.', 'Your marks stay in this browser.')}</p>
        <p class="article-checklist-tools"><button type="button" data-checklist-clear></button><button type="button" data-print>${tr('Imprimir', 'Print')}</button></p>
    </section>`;

// Etiqueta de la cabecera de la página. En la demostración la crea este archivo; con servidor puede venir
// ya escrita en el HTML y se usa esa, para no repetirla.
const headTag = (selector, tag, attributes) => document.head.querySelector(selector) ?? document.head.appendChild(Object.assign(document.createElement(tag), attributes));

// «Fuentes» al final del artículo, si las tiene. Sus direcciones son enlaces a otros sitios: se abren aparte,
// sin acceso a esta página (noopener) y sin recomendarlos a los buscadores (nofollow).
function sourcesSection(sources) {
    if (!sources.length) return '';
    const part = (value) => (typeof value === 'string' ? esc(value) : `<a href="${esc(value.url)}" target="_blank" rel="noopener nofollow">${esc(value.url)}</a>`);
    return `<section class="article-sources" aria-labelledby="sources-title"><h2 id="sources-title">${tr('Fuentes', 'Sources')}</h2><ul>${sources.map((parts) => `<li>${parts.map(part).join('')}</li>`).join('')}</ul></section>`;
}

const printIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 9V3.5h10V9M7 17.5H4.5a1.5 1.5 0 0 1-1.5-1.5v-5A2 2 0 0 1 5 9h14a2 2 0 0 1 2 2v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14.5h10v6H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const shareIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 8a3 3 0 1 0-2.8-4M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

// Tarjeta de «Sigue leyendo»: foto (vacía para el lector de pantalla: el título ya la nombra), tema, minutos de lectura, título, resumen y «Leer artículo →».
function relatedCard(post) {
    const [title, excerpt] = post[language];
    const href = postLink(post.id);
    return `<article class="article-more-card">
        <img class="article-more-photo" ${photoAttrs(post.image, '(max-width: 680px) 84vw, (max-width: 1024px) 44vw, 220px')} width="352" height="352" alt="" loading="lazy">
        <div class="article-more-copy">
        <p class="article-more-meta"><span class="article-more-topic">${esc(topicName(post.topic))}</span><span>${minutes(post)}</span></p>
        <h3><a href="${href}">${esc(title)}</a></h3>
        <p>${esc(excerpt)}</p>
        <span class="article-more-link" aria-hidden="true">${tr('Leer artículo', 'Read article')} →</span>
        </div>
    </article>`;
}

const backLink = () => `<a class="article-back" href="./blog.html">${tr('Volver al blog', 'Back to the blog')}</a>`;
const courseTitle = (course) => (language === 'en' ? englishCourses[course.id]?.[0] : null) ?? course.title;
const courseDescription = (course) => (language === 'en' ? englishCourses[course.id]?.[1] : null) ?? course.description ?? '';

// Un bloque del texto → HTML, con todo el texto escapado. Las listas solo pueden ser ul, ol o check
// (parseBody). `nextKey`: de dónde sale la clave de cada punto para marcar.
function renderBlock(block, nextKey) {
    if (typeof block === 'string') return `<p>${esc(block)}</p>`;
    if (block.note !== undefined) return `<p class="article-note" role="note">${esc(block.note)}</p>`;
    // El pie de foto la describe; sin pie, la imagen es decorativa (alt vacío).
    if (block.image !== undefined) return `<figure class="article-figure"><img ${photoAttrs(block.image, '(max-width: 900px) 80vw, 760px')} width="960" height="600" alt="" loading="lazy">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
    if (block.list === 'check') return `<ul class="article-checks">${block.items.map((item) => `<li><label><input type="checkbox" data-check="${nextKey.next().value}"><span>${esc(item)}</span></label></li>`).join('')}</ul>`;
    const tag = block.list === 'ol' ? 'ol' : 'ul';
    return `<${tag}>${block.items.map((item) => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
}

// Compartir el artículo (sin el #sección): menú del teléfono o, en computadora, copiar el enlace.
byId('blog-article')?.addEventListener('click', async (event) => {
    if (event.target.closest('[data-print]')) { printArticle(byId('blog-article')); return; }
    if (!event.target.closest('[data-copy-link]')) return;
    const link = location.href.split('#')[0];
    const result = await shareLink(link, byId('blog-article').querySelector('h1').textContent);
    byId('blog-article').querySelector('[data-copy-status]').textContent = shareNotice(result, link, tr);
});

byId('blog-search')?.addEventListener('input', filterPosts);
byId('blog-search-clear')?.addEventListener('click', () => clearField(byId('blog-search')));
if (byId('blog-search')) fitPlaceholder(byId('blog-search'), () => [tr('Busca artículos, ideas o guías…', 'Search articles, ideas, guides…'), tr('Buscar artículos', 'Search articles'), tr('Buscar', 'Search')]);
byId('blog-search-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    filterPosts();
    byId('articles').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
});
byId('blog-topics')?.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-topic]');
    if (!button) return;
    chooseTopic(button.dataset.topic);
});
function chooseTopic(topic) {
    activeTopic = topic;
    for (const item of byId('blog-topics').querySelectorAll('button')) item.setAttribute('aria-pressed', String(item.dataset.topic === topic));
    filterPosts();
}
// Botones del aviso «Nada sobre…». El aviso desaparece al usarlos, así que el foco pasa a lo que quedó elegido.
byId('blog-posts')?.addEventListener('click', ({ target }) => {
    const pick = target.closest('[data-pick-topic]');
    if (!pick && !target.closest('[data-clear-search]')) return;
    if (!pick || !('keepSearch' in pick.dataset)) clearField(byId('blog-search'));
    chooseTopic(pick?.dataset.pickTopic ?? '');
    if (pick) byId('blog-topics').querySelector('[aria-pressed="true"]').focus();
    else byId('blog-search').focus();
});

// Boletín: guarda los datos de quien se suscribe (/api/newsletter). En la demostración se valida igual, pero no se guarda nada.
const newsletter = byId('blog-newsletter');
// Las listas se llenan en el idioma de la página, sin perder lo elegido.
function fillNewsletter() {
    if (!newsletter) return;
    for (const [name, options] of [['country', countries.map(([code, es, en]) => [code, tr(es, en)])], ['interest', Object.entries(topics).map(([key, names]) => [key, tr(...names)])]]) {
        const select = newsletter.elements[name];
        const chosen = select.value;
        select.innerHTML = [['', tr('Elige una opción', 'Choose an option')], ...options].map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join('');
        select.value = chosen;
    }
    for (const input of newsletter.querySelectorAll('[aria-invalid]')) newsletterError(input, newsletterProblem(input) || byId(`newsletter-${input.name}-error`).textContent); // en el idioma nuevo
    newsletterMessage(newsletterSaid, byId('newsletter-message').classList.contains('is-error'));
    accountNote();
    if (subscribed) drawOwn();
    if (!leaveId) return;
    drawLeave();
    // Se baja hasta aquí una sola vez, con los artículos de arriba ya dibujados.
    if (!leaveShown) requestAnimationFrame(() => byId('newsletter-leave').scrollIntoView({ block: 'center', behavior: 'instant' }));
    leaveShown = true;
}
// Lo mismo que revisa el servidor, para avisar antes de enviar.
function newsletterProblem(input) {
    if (input.name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.value.trim())) return tr('Escribe un correo válido.', 'Enter a valid email.');
    if (input.name === 'name' && input.value.trim().length < 2) return tr('Escribe tu nombre.', 'Enter your name.');
    if (input.name === 'consent' && !input.checked) return tr('Marca la casilla para que podamos escribirte.', 'Tick the box so we can email you.');
    return '';
}
// Cada campo tiene su mensaje al lado y unido a él, así se vuelve a leer al regresar; al corregirlo, se quita.
function newsletterError(input, text) {
    const node = byId(`newsletter-${input.name}-error`);
    if (node.textContent !== text) node.textContent = text;
    setFieldError(input, node.id, Boolean(text));
}
// `text` puede ser una función: así el mensaje que ya se ve también cambia de idioma.
let newsletterSaid = '';
function newsletterMessage(text, isError = false) {
    newsletterSaid = text;
    const words = typeof text === 'function' ? text() : text;
    if (byId('newsletter-message').textContent !== words) byId('newsletter-message').textContent = words;
    byId('newsletter-message').classList.toggle('is-error', isError);
}
// Con la sesión abierta, tu correo y tu nombre ya están puestos. El correo es el de la cuenta y no se cambia aquí. La casilla la marcas tú.
function useAccount() {
    const own = account.user?.email;
    if (own) { newsletter.elements.email.value = own; newsletter.elements.name.value = account.user.name ?? ''; }
    newsletter.elements.email.readOnly = Boolean(own);
    accountNote();
}
// Sin sesión queda vacía.
function accountNote() {
    const own = account.user?.email;
    byId('newsletter-email-own').hidden = !own;
    byId('newsletter-email-own').textContent = own ? tr('Es el correo de tu cuenta.', 'This is your account email.') : '';
}
// Con la sesión abierta y el correo de la cuenta ya suscrito: se ve cuál es y se quita aquí mismo, en lugar del formulario.
let subscribed = false;
function drawOwn() {
    const box = byId('newsletter-own');
    [box.hidden, newsletter.hidden] = [!subscribed, subscribed];
    box.innerHTML = subscribed ? `<p class="blog-newsletter-own">${tr('Correo suscrito', 'Subscribed email')}</p><p><strong>${esc(account.user.email)}</strong></p>
        <p>${tr('Te avisamos por correo cuando hay un artículo nuevo.', 'We email you when there’s a new article.')}</p>
        <button class="blog-newsletter-btn is-quiet" type="button">${tr('Quitar mi suscripción', 'Unsubscribe')}</button><p class="blog-newsletter-message" role="status"></p>` : '';
}
async function showOwn() {
    if (!backend || !account.user || leaveId) return;
    try { ({ subscribed } = await api('GET', '/api/newsletter')); } catch { return; } // sin respuesta queda el formulario
    if (subscribed) drawOwn();
}
async function leaveOwn({ target }) {
    const button = target.closest('button');
    if (!button) return;
    const ready = working(button, () => tr('Un momento…', 'One moment…'));
    try {
        await api('DELETE', '/api/newsletter');
        subscribed = false;
        drawOwn();
        newsletterMessage(() => tr('Listo. Ya no recibirás el boletín. Puedes volver a suscribirte cuando quieras.', 'Done. You won’t get the newsletter anymore. You can subscribe again whenever you like.'));
        newsletter.elements.consent.focus({ preventScroll: true });
    } catch (error) { ready(); const said = byId('newsletter-own').querySelector('.blog-newsletter-message'); said.classList.add('is-error'); said.textContent = error.message; }
}
// Baja desde el enlace de un correo (blog?unsubscribe=…). Se confirma con un botón: algunos programas de correo abren los enlaces solos.
let leaving = '';
let leaveShown = false;
const leaveId = new URLSearchParams(location.search).get('unsubscribe');
function drawLeave() {
    const box = byId('newsletter-leave');
    box.innerHTML = leaving === 'done' ? `<p role="status">${tr('Listo. Ya no recibirás el boletín.', 'Done. You won’t get the newsletter anymore.')}</p>`
        : `<p>${tr('¿Quieres dejar de recibir el boletín de Solara?', 'Do you want to stop getting the Solara newsletter?')}</p><button class="blog-newsletter-btn" type="button">${tr('Darme de baja', 'Unsubscribe')}</button><p class="blog-newsletter-message" role="status"></p>`;
}
function offerLeave() {
    if (!leaveId) return;
    const box = byId('newsletter-leave');
    [box.hidden, newsletter.hidden] = [false, true];
    drawLeave();
    box.addEventListener('click', async ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        const ready = working(button, () => tr('Un momento…', 'One moment…'));
        try {
            if (backend) await api('POST', '/api/newsletter/leave', { id: leaveId });
            leaving = 'done';
            drawLeave();
        } catch (error) { ready(); const said = box.querySelector('.blog-newsletter-message'); said.classList.add('is-error'); said.textContent = error.message; }
    });
}
if (newsletter) {
    checkOnLeave(newsletter, newsletterProblem, newsletterError);
    useAccount();
    offerLeave();
    byId('newsletter-own').addEventListener('click', leaveOwn);
    showOwn();
}
newsletter?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = newsletter.elements;
    newsletterMessage('');
    // Se marcan todos los que faltan, y el foco va al primero.
    const wrong = [fields.email, fields.name, fields.consent].filter((input) => { const text = newsletterProblem(input); newsletterError(input, text); return text; });
    if (wrong.length) {
        wrong[0].focus();
        shake(wrong[0] === fields.consent ? wrong[0].closest('label') : wrong[0]);
        return;
    }
    const ready = working(newsletter.querySelector('button[type=submit]'), () => tr('Guardando…', 'Saving…'));
    let mail = false;
    try {
        if (backend) {
            const values = Object.fromEntries(['name', 'email', 'country', 'profession', 'interest', 'website'].map((name) => [name, fields[name].value.trim()]));
            ({ mail } = await api('POST', '/api/newsletter', { ...values, consent: true, language }));
        }
        newsletter.reset();
        useAccount();
        if (backend && account.user) {
            subscribed = true;
            drawOwn();
            byId('newsletter-own').querySelector('button').focus({ preventScroll: true });
            return;
        }
        newsletterMessage(() => backend ? `${tr('¡Listo! Te avisaremos por correo cuando haya un artículo nuevo.', 'Done! We’ll email you when there’s a new article.')} ${mail
            ? tr('Te enviamos un correo de confirmación: desde ahí puedes darte de baja cuando quieras.', 'We’ve sent you a confirmation email: you can unsubscribe from there at any time.')
            : tr('Para darte de baja, usa el enlace que trae cada correo.', 'To unsubscribe, use the link in any of our emails.')}`
            : tr('Gracias. Es una demostración: tus datos no se guardaron ni se enviaron.', 'Thank you. This is a demo: your details were not saved or sent.'));
    } catch (error) {
        const input = fields[error.details?.field];
        if (input && byId(`newsletter-${input.name}-error`)) newsletterError(input, error.message);
        else newsletterMessage(error.message, true);
        if (input?.closest('details')) input.closest('details').open = true;
        input?.focus();
    } finally { ready(); }
});
newsletter?.addEventListener('input', ({ target }) => {
    if (target.hasAttribute('aria-invalid') && !newsletterProblem(target)) newsletterError(target, '');
});
