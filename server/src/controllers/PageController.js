// Páginas del sitio estático (site/). Agrega cabeceras de seguridad y la marca con el entorno
// (development o production). Con esa marca, site/js/environment.js sabe que hay servidor y carga
// el catálogo y las cuentas de la base de datos; sin ella (GitHub Pages) el sitio es demostración.
import { json, securityHeaders } from '../lib/http.js';
import { environmentOf } from '../config/environment.js';
import { articlePage, courseForEnglishPage, coursePage, homePage, sitemap } from '../services/SeoService.js';
import { headTags } from '../views/pageHead.js';
import { offersSpanish } from '../../../site/js/environment.js';
import { movedPage, searchAddress } from '../../../site/js/addresses.js';
import { addressOfPost, postAtAddress } from '../../../site/js/posts.js';

class EnvironmentMeta {
    constructor(name) { this.name = name; }
    element(head) {
        head.prepend(`<meta name="solara-env" content="${this.name}">`, { html: true });
    }
}

// Etiquetas de <head> que se reemplazan por las de la base de datos. En una página que no existe se quitan.
const HEAD = ['link[rel="canonical"]', 'meta[property^="og:"]', 'meta[name="twitter:card"]', 'meta[name="robots"]', 'script[type="application/ld+json"]'];
const TEXT = ['title', 'meta[name="description"]'];

// Escribe en la página lo que hay ahora en la base (ver SeoService).
function writePage(rewriter, { missing, head, texts = {}, blocks = null }) {
    // La portada conserva su encabezado: solo cambian sus preguntas.
    if (blocks) {
        for (const [id, html] of Object.entries(blocks)) rewriter.on(`#${id}`, { element: (element) => { element.setInnerContent(html, { html: true }); } });
        return rewriter;
    }
    for (const selector of missing ? HEAD : [...HEAD, ...TEXT]) rewriter.on(`head > ${selector}`, { element: (element) => { element.remove(); } });
    const tags = missing ? ['<meta name="robots" content="noindex">'] : headTags(head);
    rewriter.on('head', { element: (element) => { element.append(tags.map((tag) => `    ${tag}\n`).join(''), { html: true }); } });
    for (const [id, text] of Object.entries(texts)) rewriter.on(`#${id}`, { element: (element) => { element.setInnerContent(text); } });
    return rewriter;
}

// Las páginas de curso de antes (/cursos/campo): site/cursos/ guarda adónde lleva cada una.
const OLD_COURSE = /^\/cursos\/[a-z0-9-]+(?:\.html)?$/;

// Páginas con datos de la base: la portada, un artículo, la ficha general y las páginas fijas de los cursos.
// Un artículo se abre en /articles/<nombre>; article.html es su plantilla.
const ARTICLE = /^\/articles\/([a-z0-9-]+)$/;
const FROM_DATABASE = /^\/(?:|articles\/[a-z0-9-]+|course|(?:es\/)?courses\/[a-z0-9-]+)$/;

// Datos de la página, o null para dejarla como está.
async function databasePage(env, url, html) {
    if (url.pathname === '/') return homePage(env);
    const article = url.pathname.match(ARTICLE);
    if (article) return articlePage(env, postAtAddress(article[1]));
    if (url.pathname !== '/course') {
        // El curso de una página fija va escrito en <body data-course="…">.
        const id = html.match(/ data-course="([a-z0-9-]+)"/)?.[1];
        const lang = url.pathname.startsWith('/courses/') ? 'en' : 'es';
        // Mientras el sitio esté solo en inglés, la página en español apunta a la de inglés, como la escribe build-seo.mjs.
        const english = lang === 'es' && !offersSpanish && html.match(/hreflang="en" href="https?:\/\/[^/"]+([^"]+)"/)?.[1];
        return id ? coursePage(env, id, { lang, path: english || url.pathname }) : null;
    }
    const id = url.searchParams.get('course') ?? '';
    const page = await coursePage(env, id);
    // Si el curso tiene página fija, la que deben mostrar los buscadores es esa: la ficha general sigue sin indexarse.
    const fixed = !page.missing && (await env.ASSETS.fetch(new Request(new URL(`/cursos/${id}`, url), { method: 'HEAD' }))).ok;
    return fixed ? null : page;
}

// Si la base falla, el sitio fijo se entrega igual.
const orNull = (work) => work.catch((error) => {
    console.error('No se pudo leer la base para esta página', error?.stack ?? error);
    return null;
});

// Adónde mandar una página de curso que no existe:
// - Direcciones viejas, de cuando las páginas estaban sueltas en site/ (/curso-campo, /course-…): a /cursos/… (que lleva a su
//   página de ahora, ver OLD_COURSE) o a courses/, para siempre (301).
// - Cursos creados desde el panel, que no tienen página estática: a la ficha general (302). En inglés el nombre
//   sale del título: servePage lo busca antes en la base y aquí queda el catálogo como último recurso.
export function missingPageRedirect(pathname) {
    // «Practica: lee un paisaje» se quitó del sitio: sus enlaces viejos van a los cursos.
    if (/^\/practica(?:\.html)?$/.test(pathname)) return { to: '/catalog.html', status: 302 };
    const old = pathname.match(/^\/(curso|course)-([a-z0-9-]+?)(?:\.html)?$/);
    if (old) return { to: `/${old[1] === 'curso' ? 'cursos' : 'courses'}/${old[2]}`, status: 301 };
    const course = pathname.match(/^\/cursos\/([a-z0-9-]+?)(?:\.html)?$/);
    if (course) return { to: `/course.html?course=${course[1]}`, status: 302 };
    if (/^\/(?:es\/)?courses\/[a-z0-9-]+(?:\.html)?$/.test(pathname)) return { to: '/catalog.html', status: 302 };
    return null;
}

// Los parámetros de la dirección pedida (la ruta de la que viene, etiquetas de campañas) siguen en la nueva.
function redirect(url, { to, status }) {
    const target = new URL(to, url.origin);
    for (const [name, value] of url.searchParams) if (!target.searchParams.has(name)) target.searchParams.append(name, value);
    return Response.redirect(target.href, status);
}

const copy = (response, headers) => new Response(response.body, { status: response.status, statusText: response.statusText, headers });

export async function servePage(request, env, url) {
    // Ningún video sale del sitio estático sin pasar por la revisión de acceso de /media/.
    let decoded = url.pathname;
    try { decoded = decodeURIComponent(url.pathname); } catch { /* ruta mal codificada */ }
    if (/\.(mp4|m4v|webm|mov)$/i.test(decoded)) return json({ error: { code: 'not_found', message: 'No encontrado.' } }, { status: 404 });

    // Las direcciones que antes estaban en español llevan a la de ahora, con sus parámetros, para siempre.
    const moved = movedPage(url.pathname);
    if (moved) return Response.redirect(new URL(`${moved.replace(/\.html$/, '')}${searchAddress(url.search)}`, url.origin).href, 301);
    if (OLD_COURSE.test(url.pathname)) {
        const page = await env.ASSETS.fetch(new Request(new URL(url.pathname.replace(/\.html$/, ''), url)));
        const to = page.ok && (await page.text()).match(/ data-moved="([a-z0-9/-]+)\.html"/)?.[1];
        if (to) return Response.redirect(new URL(`/${to}${searchAddress(url.search)}`, url.origin).href, 301);
    }

    // Los enlaces de antes (article.html?post=…) siguen llevando a su artículo, para siempre.
    const old = /^\/article(?:\.html)?$/.test(url.pathname) && url.searchParams.get('post');
    if (old && /^[a-z0-9-]+$/.test(old)) {
        const target = new URL(url);
        target.pathname = `/articles/${addressOfPost(old)}`;
        target.searchParams.delete('post');
        return Response.redirect(target.href, 301);
    }

    // Con datos de la base, el navegador no puede reutilizar una copia vieja: se pide sin sus condiciones de caché. Y
    // siempre completa, también si solo piden las cabeceras (HEAD): el contenido dice de qué curso es.
    const live = FROM_DATABASE.test(url.pathname) || url.pathname === '/sitemap.xml';
    const response = await env.ASSETS.fetch(live ? new Request(ARTICLE.test(url.pathname) ? new URL('/article', url) : url) : request);
    if (response.status === 404) {
        const english = url.pathname.match(/^\/courses\/([a-z0-9-]+?)(?:\.html)?$/);
        const id = english && await orNull(courseForEnglishPage(env, english[1]));
        const target = id ? { to: `/course.html?course=${id}`, status: 302 } : missingPageRedirect(url.pathname);
        if (target) return redirect(url, target);
    }
    if (live) {
        const page = await serveLivePage(env, url, response);
        return request.method === 'HEAD' ? new Response(null, page) : page;
    }
    if (!(response.headers.get('Content-Type') ?? '').includes('text/html')) return copy(response, securityHeaders(new Headers(response.headers)));

    const headers = securityHeaders(new Headers(response.headers), { html: true });
    if (url.pathname.startsWith('/admin')) {
        headers.set('X-Robots-Tag', 'noindex, nofollow');
        headers.set('Cache-Control', 'no-store');
    }
    return new HTMLRewriter().on('head', new EnvironmentMeta(environmentOf(env).name)).transform(copy(response, headers));
}

async function serveLivePage(env, url, response) {
    const map = url.pathname === '/sitemap.xml';
    const headers = securityHeaders(new Headers(response.headers), { html: !map });
    if (!response.ok) return copy(response, headers);
    headers.delete('ETag');
    const text = await response.text();
    if (map) return new Response(await orNull(sitemap(env, text)) ?? text, { headers });
    // La vista previa de un curso sin publicar: la página sale vacía y el curso llega después, con el permiso del equipo (course-preview.js).
    const preview = url.pathname === '/course' && url.searchParams.get('preview') === '1';
    const page = preview ? null : await orNull(databasePage(env, url, text));
    if (preview || page?.missing) headers.set('X-Robots-Tag', 'noindex');
    if (preview) headers.set('Cache-Control', 'no-store');
    const rewriter = new HTMLRewriter().on('head', new EnvironmentMeta(environmentOf(env).name));
    // La plantilla está en la raíz: así sus enlaces «./…» siguen llevando ahí.
    if (ARTICLE.test(url.pathname)) rewriter.on('head', { element: (head) => { head.prepend('<base href="/">', { html: true }); } });
    return (page ? writePage(rewriter, page) : rewriter).transform(new Response(text, { status: page?.missing ? 404 : 200, headers }));
}
