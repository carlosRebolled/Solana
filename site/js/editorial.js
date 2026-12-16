// Blog: portada, índice con buscador y página de cada artículo. Con servidor, los artículos son los
// publicados desde el panel (/api/posts); sin servidor (demostración), los de ejemplo de posts.js.
// Todo texto se escapa: los artículos los escriben personas desde el panel.
import { pageHref, backend, findCourse } from './data.js';
import { esc } from './ui.js';
import { topics, staticPosts, parseBody } from './posts.js';

// Formato común: { id, topic, image, course, es: [título, resumen, secciones], en: [...] }, donde cada
// sección es [subtítulo, párrafos[]].
const fromStatic = (post) => ({ ...post, es: [post.es[0], post.es[1], post.es[2].map(([h, b]) => [h, [b]])], en: [post.en[0], post.en[1], post.en[2].map(([h, b]) => [h, [b]])] });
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
const words = (post) => { const [title, excerpt, sections] = post[language]; return [title, excerpt, ...sections.flat(2)].join(' '); };

// Minutos de lectura calculados con el texto real del artículo (unas 200 palabras por minuto).
const readingTime = (post) => Math.max(1, Math.round(words(post).split(/\s+/).length / 200));

function card(post, featured = false) {
    const [title, excerpt] = post[language];
    const heading = featured ? 'h2' : 'h3';
    return `<article class="editorial-card${featured ? ' editorial-featured' : ''}">
        <a href="./articulo.html?post=${encodeURIComponent(post.id)}">
            <figure class="post-media">
                <img src="./media/${esc(post.image)}.jpg" width="640" height="360" alt="" ${featured ? '' : 'loading="lazy"'}>
                ${featured ? `<span class="post-flag">${tr('Destacado', 'Featured')}</span>` : ''}
            </figure>
            <div class="editorial-card-copy">
                <p class="editorial-meta"><span class="post-chip">${esc(topicName(post.topic))}</span><span>${readingTime(post)} ${tr('min de lectura', 'min read')}</span></p>
                <${heading}>${esc(title)}</${heading}>
                <p class="post-excerpt">${esc(excerpt)}</p>
                <div class="post-foot">
                    <span class="post-author"><span class="post-avatar" aria-hidden="true">S</span>${tr('Equipo Solara', 'Solara team')}</span>
                    <span class="editorial-read">${featured ? tr('Leer artículo', 'Read article') : tr('Leer', 'Read')}</span>
                </div>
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
        normalize([...post.es.slice(0, 2), ...post.en.slice(0, 2), ...(topics[post.topic] ?? [])].join(' ')).includes(term)
    );
    results.innerHTML = matching.map((post) => card(post)).join('');
    byId('blog-results').textContent = matching.length
        ? tr(`${matching.length} ${matching.length === 1 ? 'artículo' : 'artículos'}`, `${matching.length} ${matching.length === 1 ? 'article' : 'articles'}`)
        : tr('No hay artículos para estos filtros.', 'No articles match these filters.');
}

export function renderEditorial(locale) {
    language = locale;
    const homepage = byId('home-posts');
    const featured = byId('blog-featured');
    const article = byId('blog-article');

    if (homepage) homepage.innerHTML = posts.slice(0, 3).map((post) => card(post)).join('') || emptyBlog();
    if (featured) {
        document.title = 'Blog | Solara Field School';
        featured.innerHTML = posts[0] ? card(posts[0], true) : emptyBlog();
        filterPosts();
    }
    if (!article) return;

    const id = new URLSearchParams(location.search).get('post');
    const post = posts.find((entry) => entry.id === id);
    if (!post) {
        article.innerHTML = `<h1>${tr('Artículo no encontrado', 'Article not found')}</h1>`;
        return;
    }

    const [title, excerpt, sections] = post[language];
    document.title = `${title} | Solara Field School`;
    const related = post.course && findCourse(post.course);
    article.innerHTML = `<p class="editorial-meta">${esc(topicName(post.topic))}</p>
        <h1>${esc(title)}</h1><p class="article-intro">${esc(excerpt)}</p>
        <img class="article-cover" src="./media/${esc(post.image)}.jpg" width="960" height="480" alt="">
        <div class="article-body">
            ${sections.map(([heading, paragraphs]) => `<section>${heading ? `<h2>${esc(heading)}</h2>` : ''}${paragraphs.map((text) => `<p>${esc(text)}</p>`).join('')}</section>`).join('')}
            ${related ? `<a class="button dark" href="${pageHref('course', post.course, language)}">${tr('Ver curso relacionado', 'View related course')}</a>` : ''}
        </div>
        ${posts.length > 1 ? `<section class="related-posts"><h2>${tr('También te puede interesar', 'You may also like')}</h2>
            <div class="editorial-grid">${posts.filter((entry) => entry.id !== id).slice(0, 2).map((entry) => card(entry)).join('')}</div>
        </section>` : ''}`;
}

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
