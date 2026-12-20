// Blog: portada, índice con buscador y página de cada artículo. Con servidor, los artículos son los
// publicados desde el panel (/api/posts); sin servidor (demostración), los de ejemplo de posts.js.
// Todo texto se escapa: los artículos los escriben personas desde el panel.
import { pageHref, backend, findCourse, englishCourses, saleState } from './data.js';
import { esc, salePrice, pagerButtons, reducedMotion } from './ui.js';
import { topics, staticPosts, parseBody, blockText } from './posts.js';
import { favoriteButton, postKey } from './favorites.js';
import { hasAccess, continueCourse } from './entitlements.js';

// Formato común: { id, topic, image, course, date, es: [título, resumen, secciones], en: [...] }, donde
// cada sección es [subtítulo, bloques[]] (ver parseBody en posts.js).
const fromStatic = (post) => ({ ...post, es: [post.es[0], post.es[1], parseBody(post.es[2])], en: [post.en[0], post.en[1], parseBody(post.en[2])] });
const fromServer = (post) => ({
    id: post.id, topic: post.topic, image: post.image, course: post.course_id ?? null, date: post.published_at,
    es: [post.title_es, post.excerpt_es, parseBody(post.body_es)],
    en: [post.title_en || post.title_es, post.excerpt_en || post.excerpt_es, parseBody(post.body_en || post.body_es)]
});

// Solo se piden en las páginas que muestran artículos (portada, blog y artículo).
async function loadPosts() {
    if (!['home-posts', 'blog-featured', 'blog-article'].some((id) => document.getElementById(id))) return [];
    if (!backend) return staticPosts.map(fromStatic);
    try {
        const response = await fetch('/api/posts', { credentials: 'same-origin', headers: { 'X-Solara': '1' } });
        if (!response.ok) return [];
        return (await response.json()).posts.map(fromServer);
    } catch {
        return [];
    }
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
// Fecha de publicación legible («15 de diciembre de 2026»); sin fecha válida no se muestra.
function dateText(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}
const timeTag = (value) => { const text = dateText(value); return text ? `<time datetime="${esc(String(value).slice(0, 10))}">${esc(text)}</time>` : ''; };

// Minutos de lectura calculados con el texto real del artículo (unas 200 palabras por minuto).
const readingTime = (post) => Math.max(1, Math.round(words(post).split(/\s+/).length / 200));

const starIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const arrowIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const minutes = (post) => `${readingTime(post)} ${tr('min de lectura', 'min read')}`;
const author = () => `<span class="post-author"><span class="post-avatar" aria-hidden="true">S</span>${tr('Equipo Solara', 'Solara team')}</span>`;

// Tarjeta de un artículo. 'featured': el destacado del blog; 'home': la versión de la portada
// (fecha abajo en lugar del autor); sin opción: la tarjeta de la lista del blog.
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
        <a href="./articulo.html?post=${encodeURIComponent(post.id)}">
            <figure class="post-media">
                <img src="./media/${esc(post.image)}.jpg" width="640" height="400" alt="" ${featured ? '' : 'loading="lazy"'}>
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

const emptyBlog = () => `<p class="muted">${tr('Todavía no hay artículos publicados.', 'No articles have been published yet.')}</p>`;

// Tema elegido con las píldoras del blog ('' = todos).
let activeTopic = '';

function filterPosts() {
    const results = byId('blog-posts');
    if (!results) return;
    const term = normalize(byId('blog-search').value.trim());
    const topic = activeTopic;
    const matching = posts.filter((post, index) =>
        (term || topic || index > 0) &&
        (!topic || post.topic === topic) &&
        haystack.get(post.id).includes(term)
    );
    results.innerHTML = matching.map((post) => card(post)).join('');
    byId('blog-results').textContent = matching.length
        ? tr(`${matching.length} ${matching.length === 1 ? 'artículo' : 'artículos'}`, `${matching.length} ${matching.length === 1 ? 'article' : 'articles'}`)
        : tr('No hay artículos para estos filtros.', 'No articles match these filters.');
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
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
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
    }
    if (!article) return;

    const id = new URLSearchParams(location.search).get('post');
    const post = posts.find((entry) => entry.id === id);
    if (!post) {
        article.innerHTML = `<header class="article-head d-hero"><div class="d-wrap article-wrap">${backLink()}<h1>${tr('Artículo no encontrado', 'Article not found')}</h1>
            <p class="article-intro">${tr('Puede que se haya movido o que el enlace esté incompleto.', 'It may have moved, or the link may be incomplete.')}</p></div></header>`;
        return;
    }

    const [title, excerpt, sections] = post[language];
    document.title = `${title} | Solara Field School`;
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
                <p class="article-meta"><span class="post-chip">${esc(topicName(post.topic))}</span><span class="article-meta-text">${minutes(post)}${post.date ? ` · ${timeTag(post.date)}` : ''}</span></p>
            </div>
            <div class="article-titles"><h1>${esc(title)}</h1><p class="article-intro">${esc(excerpt)}</p></div>
            <div class="article-author">
                <p class="article-byline"><span class="post-avatar" aria-hidden="true">S</span><span><strong>${tr('Equipo Solara', 'Solara team')}</strong><small>Solara Field School · Cartago, Costa Rica</small></span></p>
                <div class="article-share">
                    ${favoriteButton(postKey(post.id), title, 'article-action is-like', { withText: true })}
                    <button class="article-action" type="button" data-copy-link>${shareIcon}<span>${tr('Compartir', 'Share')}</span></button>
                    <span role="status" data-copy-status></span>
                </div>
            </div>
        </div></header>
        <section class="article-reading"><div class="d-wrap article-wrap">
            <img class="article-cover" src="./media/${esc(post.image)}.jpg" width="1040" height="585" alt="">
            <div class="article-layout">
                <div class="article-body">
                    ${anchored.map(([heading, blocks, anchor]) => `<section${anchor ? ` id="${anchor}"` : ''}>${heading ? `<h2>${esc(heading)}</h2>` : ''}${blocks.map(renderBlock).join('')}</section>`).join('')}
                </div>
                ${headings.length >= 2 || course ? `<aside class="article-side">
                    ${headings.length >= 2 ? `<nav class="article-toc" aria-label="${tr('En este artículo', 'In this article')}"><p class="article-toc-title">${tr('En este artículo', 'In this article')}</p><ol>${headings.map(([heading, , anchor]) => `<li><a href="#${anchor}">${esc(heading)}</a></li>`).join('')}</ol></nav>` : ''}
                    ${course ? `<div class="article-course" role="complementary" aria-label="${tr('Curso relacionado', 'Related course')}">
                        <p class="article-course-top"><span class="article-course-chip">${tr('Curso relacionado', 'Related course')}</span><span>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</span></p>
                        <h2>${esc(courseTitle(course))}</h2><p class="article-course-text">${esc(courseDescription(course))}</p>
                        ${hasAccess(course.id) && saleState(course) !== 'soon'
                            ? `<p class="article-course-foot"><span class="article-course-price is-owned">${continueCourse(course).status}</span><a class="article-course-link" href="${continueCourse(course).href}">${esc(continueCourse(course).label)} <span aria-hidden="true">→</span></a></p>`
                            : `<p class="article-course-foot"><span class="article-course-price">${salePrice(course)}</span><a class="article-course-link" href="${pageHref('course', post.course, language)}">${tr('Ver curso', 'View course')} <span aria-hidden="true">→</span></a></p>`}
                    </div>` : ''}
                </aside>` : ''}
            </div>
        </div></section>
        ${related.length ? `<section class="article-more related-posts" aria-labelledby="related-title"><div class="d-wrap article-wrap">
            <div class="article-more-head"><h2 id="related-title">${tr('Sigue leyendo', 'Keep reading')}</h2><a href="./blog.html">${tr('Ver todos los artículos', 'View all articles')} <span aria-hidden="true">→</span></a></div>
            <div class="article-more-grid">${related.map(relatedCard).join('')}</div>
        </div></section>` : ''}`;
    // Si una imagen del texto no existe (se borró o el nombre está mal escrito), no queda un hueco roto.
    for (const image of article.querySelectorAll('.article-figure img')) {
        image.addEventListener('error', () => image.closest('figure').remove(), { once: true });
    }
}

const shareIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 8a3 3 0 1 0-2.8-4M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

// Tarjeta de «Sigue leyendo»: tema, minutos de lectura, título, resumen y «Leer artículo →».
function relatedCard(post) {
    const [title, excerpt] = post[language];
    const href = `./articulo.html?post=${encodeURIComponent(post.id)}`;
    return `<article class="article-more-card">
        <p class="article-more-meta"><span class="article-more-topic">${esc(topicName(post.topic))}</span><span>${minutes(post)}</span></p>
        <h3><a href="${href}">${esc(title)}</a></h3>
        <p>${esc(excerpt)}</p>
        <span class="article-more-link" aria-hidden="true">${tr('Leer artículo', 'Read article')} →</span>
    </article>`;
}

const backLink = () => `<a class="article-back" href="./blog.html">${tr('Volver al blog', 'Back to the blog')}</a>`;
const courseTitle = (course) => (language === 'en' ? englishCourses[course.id]?.[0] : null) ?? course.title;
const courseDescription = (course) => (language === 'en' ? englishCourses[course.id]?.[1] : null) ?? course.description ?? '';

// Un bloque del texto → HTML, con todo el texto escapado. Las listas solo pueden ser ul u ol (parseBody).
function renderBlock(block) {
    if (typeof block === 'string') return `<p>${esc(block)}</p>`;
    if (block.note !== undefined) return `<p class="article-note" role="note">${esc(block.note)}</p>`;
    // El pie de foto la describe; sin pie, la imagen es decorativa (alt vacío).
    if (block.image !== undefined) return `<figure class="article-figure"><img src="./media/${esc(block.image)}.jpg" width="960" height="600" alt="" loading="lazy">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
    const tag = block.list === 'ol' ? 'ol' : 'ul';
    return `<${tag}>${block.items.map((item) => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
}

// Copiar el enlace del artículo (sin el #sección).
byId('blog-article')?.addEventListener('click', async (event) => {
    if (!event.target.closest('[data-copy-link]')) return;
    const status = byId('blog-article').querySelector('[data-copy-status]');
    const link = location.href.split('#')[0];
    try {
        await navigator.clipboard.writeText(link);
        status.textContent = tr('Enlace copiado.', 'Link copied.');
    } catch {
        status.textContent = tr(`Copia este enlace: ${link}`, `Copy this link: ${link}`);
    }
});

byId('blog-search')?.addEventListener('input', filterPosts);
byId('blog-search-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    filterPosts();
    byId('articulos').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
byId('blog-topics')?.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-topic]');
    if (!button) return;
    activeTopic = button.dataset.topic;
    for (const item of byId('blog-topics').querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
    filterPosts();
});

// Boletín de DEMOSTRACIÓN: valida el correo, pero no lo guarda ni lo envía.
byId('blog-newsletter')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = byId('newsletter-email');
    const message = byId('newsletter-message');
    const valid = input.checkValidity() && input.value.trim() !== '';
    input.setAttribute('aria-invalid', String(!valid));
    message.textContent = valid
        ? tr('Gracias. Es una demostración: tu correo no se guardó ni se envió.', 'Thank you. This is a demo: your email was not saved or sent.')
        : tr('Escribe un correo válido.', 'Enter a valid email.');
    if (valid) input.value = '';
});
