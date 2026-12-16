// Páginas del sitio estático (site/). Agrega cabeceras de seguridad y la marca con el entorno
// (development o production). Con esa marca, site/js/environment.js sabe que hay servidor y carga
// el catálogo y las cuentas de la base de datos; sin ella (GitHub Pages) el sitio es demostración.
import { json, securityHeaders } from '../lib/http.js';
import { environmentOf } from '../config/environment.js';

class EnvironmentMeta {
    constructor(name) { this.name = name; }
    element(head) {
        head.prepend(`<meta name="solara-env" content="${this.name}">`, { html: true });
    }
}

const copy = (response, headers) => new Response(response.body, { status: response.status, statusText: response.statusText, headers });

export async function servePage(request, env, url) {
    // Ningún video sale del sitio estático sin pasar por la revisión de acceso de /media/.
    let decoded = url.pathname;
    try { decoded = decodeURIComponent(url.pathname); } catch { /* ruta mal codificada */ }
    if (/\.(mp4|m4v|webm|mov)$/i.test(decoded)) return json({ error: { code: 'not_found', message: 'No encontrado.' } }, { status: 404 });

    const response = await env.ASSETS.fetch(request);
    // Los cursos creados desde el panel no tienen página estática: se abren en la ficha general.
    if (response.status === 404) {
        const course = url.pathname.match(/^\/curso-([a-z0-9-]+?)(?:\.html)?$/);
        if (course) return Response.redirect(`${url.origin}/curso.html?curso=${course[1]}`, 302);
        if (/^\/course-[a-z0-9-]+(?:\.html)?$/.test(url.pathname)) return Response.redirect(`${url.origin}/catalogo.html`, 302);
    }
    if (!(response.headers.get('Content-Type') ?? '').includes('text/html')) return copy(response, securityHeaders(new Headers(response.headers)));

    const headers = securityHeaders(new Headers(response.headers), { html: true });
    if (url.pathname.startsWith('/admin')) {
        headers.set('X-Robots-Tag', 'noindex, nofollow');
        headers.set('Cache-Control', 'no-store');
    }
    return new HTMLRewriter().on('head', new EnvironmentMeta(environmentOf(env).name)).transform(copy(response, headers));
}
