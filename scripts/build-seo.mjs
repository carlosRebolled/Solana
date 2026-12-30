// Genera las páginas estáticas para buscadores: una por curso, en español (site/es/courses/) e inglés
// (site/courses/),
// con título, descripción, canónica, hreflang, Open Graph y datos estructurados; además sitemap.xml.
// Uso: npm run seo:build   (vuelve a ejecutarlo después de cambiar site/js/data.js)
//
// Cada página se prerenderiza con Chromium a partir de la plantilla course.html, así el contenido queda
// escrito en el HTML aunque el buscador no ejecute JavaScript.
// Al abrirla, los mismos scripts vuelven a pintar la página, con el carrito, el progreso y el idioma.
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { schoolToday } from '../site/js/course-sale.js';
import { shareImage } from '../site/js/photos.js';
import { offersSpanish } from '../site/js/environment.js';
import { writeOldAddresses } from './old-addresses.mjs';

const root = resolve('site');
const data = await import(pathToFileURL(resolve('site/js/data.js')).href);
const { courses, englishCourses, schools, pageFile, pageUrl, siteUrl } = data;

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (text, max = 158) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);
const pick = (pair, lang) => pair[lang === 'en' ? 1 : 0];
const courseTitle = (course, lang) => (lang === 'en' ? englishCourses[course.id][0] : course.title);
const courseDescription = (course, lang) => (lang === 'en' ? englishCourses[course.id][1] : course.description);
// Nivel del curso para los datos estructurados. Son los niveles que acepta el panel (COURSE_LEVELS en Course.js).
const LEVELS_EN = { Inicial: 'Beginner', Intermedio: 'Intermediate', Avanzado: 'Advanced' };
export const courseLevel = (level, lang) => (lang === 'en' ? LEVELS_EN[level] ?? level : level);
const courseTopics = (course, lang) => (lang === 'en' ? englishCourses[course.id][2] : course.lessons).map(([title]) => title);

function coursePage(course) {
    const school = schools.find((entry) => entry.topic === course.topic);
    return (lang) => {
        const title = courseTitle(course, lang);
        const label = lang === 'en' ? 'Online course' : 'Curso en línea';
        const description = clip(`${courseDescription(course, lang)}${course.audience ? ` ${lang === 'en' ? 'For' : 'Para'}: ${pick(course.audience, lang)}.` : ''}`);
        const jsonLd = [{
            '@context': 'https://schema.org', '@type': 'Course',
            name: title, description: courseDescription(course, lang), url: pageUrl('course', course.id, lang), inLanguage: lang,
            provider: { '@type': 'Organization', name: 'Solara Field School', url: siteUrl },
            teaches: courseTopics(course, lang),
            ...(course.audience ? { audience: { '@type': 'Audience', audienceType: pick(course.audience, lang) } } : {}),
            ...(course.level ? { educationalLevel: courseLevel(course.level, lang) } : {}),
            ...(school ? { about: pick(school.title, lang) } : {})
        }, breadcrumbs(lang, [[lang === 'en' ? 'Courses' : 'Cursos', `${siteUrl}/catalog`], ...(school ? [[pick(school.title, lang), `${siteUrl}/catalog?school=${school.id}`]] : []), [title, pageUrl('course', course.id, lang)]])];
        return { template: `/course.html?course=${course.id}`, kind: 'course', id: course.id, dataset: { course: course.id }, title: `${title} | ${label} | Solara Field School`, description, image: course.image, jsonLd };
    };
}


function breadcrumbs(lang, items) {
    return {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [[lang === 'en' ? 'Home' : 'Inicio', siteUrl], ...items].map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item }))
    };
}

// La dirección que deben mostrar los buscadores. Mientras el sitio esté solo en inglés, la página en español (que se conserva para los
// enlaces viejos y lleva a la de inglés al abrirla) apunta a la de inglés y no va en el sitemap.
const canonical = (page, lang) => pageUrl(page.kind, page.id, offersSpanish ? lang : 'en');

// Metadatos que se insertan en <head> de la página generada.
function headFor(page, lang) {
    const other = lang === 'en' ? 'es' : 'en';
    const url = pageUrl(page.kind, page.id, lang);
    return [
        `<title>${escapeHtml(page.title)}</title>`,
        `<meta name="description" content="${escapeHtml(page.description)}">`,
        `<link rel="canonical" href="${canonical(page, lang)}">`,
        `<link rel="alternate" hreflang="${lang}" href="${url}" data-file="${pageFile(page.kind, page.id, lang)}">`,
        `<link rel="alternate" hreflang="${other}" href="${pageUrl(page.kind, page.id, other)}" data-file="${pageFile(page.kind, page.id, other)}">`,
        `<link rel="alternate" hreflang="x-default" href="${pageUrl(page.kind, page.id, 'en')}">`,
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Solara Field School">',
        `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'es_CR'}">`,
        `<meta property="og:title" content="${escapeHtml(page.title)}">`,
        `<meta property="og:description" content="${escapeHtml(page.description)}">`,
        `<meta property="og:url" content="${canonical(page, lang)}">`,
        `<meta property="og:image" content="${siteUrl}/${shareImage(page.image)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        `<script type="application/ld+json">${JSON.stringify(page.jsonLd).replace(/</g, '\\u003c')}</script>`
    ].map((line) => `    ${line}`).join('\n');
}

async function render(browser, origin, page, lang) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === 'en' ? 'en-US' : 'es-CR' });
    await context.addInitScript(() => { localStorage.clear(); localStorage.setItem('solara-spanish', '1'); });
    const tab = await context.newPage();
    await tab.goto(origin + page.template, { waitUntil: 'networkidle' });
    // La plantilla viene en inglés y guarda el español en data-es*. Se elige el idioma de la página
    // (el selector va oculto dentro del panel «Configuración»: se cambia igual, sin abrirlo).
    await tab.selectOption('#language', lang, { force: true });
    await tab.waitForLoadState('networkidle');
    await tab.waitForTimeout(300);
    const html = await tab.evaluate(({ dataset, lang }) => {
        // Quita lo que los scripts vuelven a crear al abrir la página.
        document.querySelector('.help-chat')?.remove();
        // El buscador del encabezado lo crea search.js al abrir la página.
        document.getElementById('site-search')?.remove();
        document.getElementById('search-dialog')?.remove();
        document.querySelector('.d-top')?.classList.remove('is-compact', 'is-tight');
        // «Iniciar sesión» ya viene en la plantilla: se guarda como está (sin sesión).
        // El panel «Configuración» lo dibuja settings.js al abrir la página: se guarda vacío.
        const panel = document.getElementById('settings-panel');
        const language = document.getElementById('language');
        if (panel && language) { panel.replaceChildren(language); panel.hidden = true; }
        document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.removeAttribute('open'));
        // Lo propio de la demostración: la página también se abre en el sitio real. ui.js pone el aviso y la
        // nota del pie que tocan en cada entorno.
        document.querySelector('.env-banner')?.remove();
        document.querySelector('.d-footer-note')?.remove();
        document.documentElement.style.removeProperty('--env-banner-h');
        if (!document.documentElement.getAttribute('style')) document.documentElement.removeAttribute('style');
        // La marca del fundido de idioma dura medio segundo: guardada en la página se quedaría para siempre.
        delete document.documentElement.dataset.words;
        // El botón «Subir» lo crea back-to-top.js; si quedara escrito, saldría dos veces.
        document.querySelector('.back-to-top')?.remove();
        // La barra fija de compra empieza oculta, como en la plantilla: course.js la muestra al bajar.
        const sticky = document.getElementById('sticky-buy');
        sticky.removeAttribute('data-visible');
        sticky.setAttribute('aria-hidden', 'true');
        document.getElementById('sticky-action').tabIndex = -1;
        // La cuenta de días del Early Bird cambia cada día: escrita en el HTML quedaría vieja.
        document.querySelectorAll('.sale-countdown').forEach((node) => { node.parentElement.textContent = 'Early Bird'; });
        document.querySelector('meta[name="robots"]')?.remove();
        document.querySelector('meta[name="description"]')?.remove();
        document.querySelector('title')?.remove();
        document.querySelector('meta[charset]')?.remove();
        document.querySelectorAll('link[rel="canonical"], link[rel="alternate"]').forEach((node) => node.remove());
        document.documentElement.lang = lang;
        document.documentElement.dataset.pageLang = lang;
        Object.assign(document.body.dataset, dataset);
        return `<!doctype html>\n${document.documentElement.outerHTML}`;
    }, { dataset: page.dataset, lang });
    await context.close();
    // Las páginas van más adentro (courses/ o es/courses/). <base href="../"> (o «../../») hace que sus
    // enlaces «./catalog.html», «./css/…» y «./js/…» (y los que arma JavaScript) sigan apuntando a la
    // raíz del sitio, también en GitHub Pages, que sirve el sitio dentro de /Solana/. Los enlaces «#…»
    // de la misma página los resuelve ui.js.
    // El juego de caracteres va primero, como pide el estándar (dentro de los primeros 1024 bytes).
    return html.replace('<head>', () => `<head>\n    <meta charset="utf-8">\n    <base href="${lang === 'es' ? '../../' : '../'}">\n${headFor(page, lang)}`).replace(new RegExp(origin, 'g'), '.');
}

// Páginas principales del sitemap, con los archivos que guardan su contenido.
const MAIN = {
    '': ['index.html', 'js/data.js'], catalog: ['catalog.html', 'js/data.js'], organizations: ['organizations.html'],
    blog: ['blog.html', 'js/posts.js'], privacy: ['privacy.html', 'js/legal.js'], terms: ['terms.html', 'js/legal.js']
};

// Fecha del último cambio de una página (<lastmod> del sitemap): la del último commit que tocó sus archivos,
// así una página que no cambió conserva su fecha. Si alguno tiene cambios sin guardar vale la de hoy, porque
// este comando se corre antes de guardarlos.
export function lastChange(files, folder = root) {
    const git = (...args) => execFileSync('git', ['-C', folder, ...args, '--', ...files], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    try {
        if (!git('status', '--porcelain')) return git('log', '-1', '--format=%cs') || schoolToday();
    } catch { /* una copia sin git: vale la fecha de hoy */ }
    return schoolToday();
}

// Un puerto libre cualquiera: con uno fijo, si ya hay otro servidor encendido (el de otra copia del proyecto),
// las páginas saldrían de esa copia.
async function freePort() {
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    probe.close();
    await once(probe, 'close');
    return port;
}

async function build() {
    // Servidor local para la plantilla; avisa por la consola cuando ya está encendido.
    const port = await freePort();
    const server = spawn(process.execPath, ['scripts/serve-site.mjs', String(port)], { stdio: ['ignore', 'pipe', 'ignore'] });
    await once(server.stdout, 'data');
    const browser = await chromium.launch();
    try {
        const pages = [];
        for (const make of courses.map(coursePage)) {
            for (const lang of ['es', 'en']) {
                const page = make(lang);
                pages.push({ page, lang, file: pageFile(page.kind, page.id, lang), html: await render(browser, `http://127.0.0.1:${port}`, page, lang) });
            }
        }
        // Con todas listas, borra las páginas generadas anteriores (los nombres pueden cambiar si cambia un
        // título), también las de la versión vieja, que estaban sueltas en site/ (curso-*.html, course-*.html…).
        for (const file of await readdir(root)) {
            if (/^(curso|course|escuela|school|ruta|path)-[a-z0-9-]+\.html$/.test(file)) await unlink(resolve(root, file));
        }
        for (const folder of ['es/courses', 'courses', 'cursos']) {
            await rm(resolve(root, folder), { recursive: true, force: true });
            await mkdir(resolve(root, folder), { recursive: true });
        }
        for (const { file, html } of pages) await writeFile(resolve(root, file), html);
        await writeOldAddresses(root, pages.filter(({ lang }) => lang === 'es').map(({ page, file }) => [`cursos/${page.id}.html`, file]));
        // sitemap.xml con las páginas principales y todas las generadas, con sus alternativas de idioma.
        // `image`: la portada, para que salga en las búsquedas de imágenes. `id`: el curso, para que el servidor quite del mapa los que ya no se muestran (SeoService.sitemap).
        const entry = (loc, date, alternates = [], id = '', image = '') => `  <url>${id ? `<!-- curso: ${id} -->` : ''}\n    <loc>${loc}</loc>\n    <lastmod>${date}</lastmod>\n${alternates.map(([lang, href]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`).join('\n')}${alternates.length ? '\n' : ''}${image ? `    <image:image><image:loc>${siteUrl}/media/${image}.jpg</image:loc></image:image>\n` : ''}  </url>`;
        const main = Object.entries(MAIN).map(([page, files]) => entry(`${siteUrl}/${page}`, lastChange(files)));
        const listed = pages.filter(({ lang }) => offersSpanish || lang === 'en');
        const generated = listed.map(({ page, lang, file }) => entry(pageUrl(page.kind, page.id, lang), lastChange([file]), offersSpanish ? [['es', pageUrl(page.kind, page.id, 'es')], ['en', pageUrl(page.kind, page.id, 'en')]] : [], page.id, page.image));
        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[...main, ...generated].join('\n')}\n</urlset>\n`;
        await writeFile(resolve(root, 'sitemap.xml'), sitemap);
        console.log(`Generadas ${pages.length} páginas y sitemap.xml (${main.length + listed.length} direcciones).`);
    } finally {
        await browser.close();
        server.kill();
    }
}

// Solo al correrlo directo (las pruebas importan las funciones de arriba).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build();
