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

// Adónde mandar una página de curso que no existe:
// - Direcciones viejas, de cuando las páginas estaban sueltas en site/ (/curso-campo, /course-…):
//   a su lugar nuevo en cursos/ o courses/, para siempre (301).
// - Cursos creados desde el panel, que no tienen página estática: a la ficha general (302).
export function missingPageRedirect(pathname) {
    const old = pathname.match(/^\/(curso|course)-([a-z0-9-]+?)(?:\.html)?$/);
    if (old) return { to: `/${old[1] === 'curso' ? 'cursos' : 'courses'}/${old[2]}`, status: 301 };
    const course = pathname.match(/^\/cursos\/([a-z0-9-]+?)(?:\.html)?$/);
    if (course) return { to: `/curso.html?curso=${course[1]}`, status: 302 };
    if (/^\/courses\/[a-z0-9-]+(?:\.html)?$/.test(pathname)) return { to: '/catalogo.html', status: 302 };
    return null;
}

const copy = (response, headers) => new Response(response.body, { status: response.status, statusText: response.statusText, headers });

export async function servePage(request, env, url) {
    // Ningún video sale del sitio estático sin pasar por la revisión de acceso de /media/.
    let decoded = url.pathname;
    try { decoded = decodeURIComponent(url.pathname); } catch { /* ruta mal codificada */ }
    if (/\.(mp4|m4v|webm|mov)$/i.test(decoded)) return json({ error: { code: 'not_found', message: 'No encontrado.' } }, { status: 404 });

    const response = await env.ASSETS.fetch(request);
    if (response.status === 404) {
        const target = missingPageRedirect(url.pathname);
        if (target) return Response.redirect(`${url.origin}${target.to}`, target.status);
    }
    if (!(response.headers.get('Content-Type') ?? '').includes('text/html')) return copy(response, securityHeaders(new Headers(response.headers)));

    const headers = securityHeaders(new Headers(response.headers), { html: true });
    if (url.pathname.startsWith('/admin')) {
        headers.set('X-Robots-Tag', 'noindex, nofollow');
        headers.set('Cache-Control', 'no-store');
    }
    return new HTMLRewriter().on('head', new EnvironmentMeta(environmentOf(env).name)).transform(copy(response, headers));
}
