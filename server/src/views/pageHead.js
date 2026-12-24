// Lo que leen los buscadores y las redes de una página: título, descripción, dirección, imagen y datos estructurados.
// Sin base de datos ni HTTP: recibe los datos con el formato del sitio (site/js/data.js).
import { addressOfPost } from '../../../site/js/posts.js';
import { shareImage } from '../../../site/js/photos.js';

export const SITE = 'https://solarafieldschool.com';

const NAME = 'Solara Field School';
const school = { '@type': 'Organization', name: NAME, url: SITE };
const LEVELS_EN = { Inicial: 'Beginner', Intermedio: 'Intermediate', Avanzado: 'Advanced' };
const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Corta en una palabra entera, con el largo que muestran los buscadores.
const clip = (text, max = 158) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);
const tr = (lang, es, en) => (lang === 'en' ? en : es);

const breadcrumbs = (lang, items) => ({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [[tr(lang, 'Inicio', 'Home'), SITE], ...items].map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
});

// `english` es [título, descripción, clases] del curso en inglés; `topic`, la escuela a la que pertenece.
export function courseHead({ course, english, topic }, { lang, url }) {
    const [title, description, lessons] = lang === 'en' ? english : [course.title, course.description, course.lessons];
    const audience = course.audience && tr(lang, ...course.audience);
    return {
        type: 'website', lang, url, image: course.image,
        title: `${title} | ${tr(lang, 'Curso en línea', 'Online course')} | ${NAME}`,
        description: clip([description, audience && `${tr(lang, 'Para', 'For')}: ${audience}.`].filter(Boolean).join(' ')),
        jsonLd: [{
            '@context': 'https://schema.org', '@type': 'Course',
            name: title, description, url, inLanguage: lang, provider: school,
            teaches: lessons.map(([lesson]) => lesson),
            ...(audience ? { audience: { '@type': 'Audience', audienceType: audience } } : {}),
            ...(course.level ? { educationalLevel: tr(lang, course.level, LEVELS_EN[course.level] ?? course.level) } : {}),
            ...(topic ? { about: tr(lang, ...topic.title) } : {})
        }, breadcrumbs(lang, [
            [tr(lang, 'Cursos', 'Courses'), `${SITE}/catalogo`],
            ...(topic ? [[tr(lang, ...topic.title), `${SITE}/catalogo?escuela=${topic.id}`]] : []),
            [title, url]
        ])]
    };
}

// Artículo del blog (fila de la tabla posts). El sitio abre en inglés: si falta esa versión, se usa la de español.
export function articleHead(post) {
    const lang = post.body_en ? 'en' : 'es';
    // El mismo orden que site/js/editorial.js: el sitio abre en inglés y usa el español donde falte la traducción.
    const title = post.title_en || post.title_es;
    const url = `${SITE}/articles/${addressOfPost(post.id)}`;
    const description = clip(post.seo_description_en || post.excerpt_en || post.seo_description_es || post.excerpt_es || title);
    return {
        type: 'article', lang, url, image: post.image, description, title: `${post.seo_title_en || post.title_en || post.seo_title_es || post.title_es} | ${NAME}`,
        jsonLd: [{
            '@context': 'https://schema.org', '@type': 'BlogPosting',
            headline: title, description, image: `${SITE}/media/${post.image}.jpg`, inLanguage: lang, mainEntityOfPage: url,
            datePublished: post.published_at, dateModified: post.published_at > post.updated_at ? post.published_at : post.updated_at,
            author: school, publisher: { ...school, logo: { '@type': 'ImageObject', url: `${SITE}/media/solara-flor.png` } }
        }, breadcrumbs(lang, [['Blog', `${SITE}/blog`], [title, url]])]
    };
}

// Etiquetas para <head>, una por línea.
export function headTags({ type, lang, url, image, title, description, jsonLd }) {
    const og = { type, site_name: NAME, locale: tr(lang, 'es_CR', 'en_US'), title, description, url, image: `${SITE}/${shareImage(image)}` };
    return [
        `<title>${escape(title)}</title>`,
        `<meta name="description" content="${escape(description)}">`,
        `<link rel="canonical" href="${escape(url)}">`,
        ...Object.entries(og).map(([name, content]) => `<meta property="og:${name}" content="${escape(content)}">`),
        '<meta name="twitter:card" content="summary_large_image">',
        `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    ];
}
