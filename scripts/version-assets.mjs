// Pone «?v=<versión>» a los scripts y estilos propios antes de publicar en GitHub Pages:
//   node scripts/version-assets.mjs <carpeta> <versión>
// server/scripts/deploy.mjs hace lo mismo al publicar en Cloudflare.
// GitHub Pages deja que el navegador reuse cada archivo 10 minutos. Sin versión, justo después de
// publicar, una página nueva podía cargar scripts viejos (y verse con botones que ya no existen).
// Con la versión en la dirección, cada publicación usa sus propios archivos. Se cambian:
// - en los .html: src="…js" y href="…css" relativos;
// - en los .js: los import relativos (`from './x.js'`, `import './x.js'` e `import('./x.js')`), todos con la misma
//   versión para que cada módulo se cargue una sola vez.
// También ajusta la página 404, que se muestra en cualquier dirección y por eso lleva <base href="/">: GitHub
// Pages publica el sitio en /<repositorio>/ (la variable GITHUB_REPOSITORY dice cuál es).
// Y escribe en cada página el aviso «Versión de demostración», para que no empuje el contenido al aparecer.
// La foto y la dirección que leen WhatsApp y las redes (og:image y og:url) pasan a ser las de GitHub Pages: con las del dominio,
// un enlace de la demostración se comparte sin foto mientras el dominio no esté abierto.
// Solo se usa en la publicación (sobre una copia): los archivos del repositorio no cambian.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { environment } from '../site/js/environment.js';

const local = (path) => /^\.{1,2}\//.test(path) && !path.includes('?');

export function versionHtml(html, version) {
    const tag = (path) => `${path}?v=${version}`;
    return html.replace(/(\s(?:src|href)=")([^"]+\.(?:js|css))"/g, (match, start, path) => (local(path) ? `${start}${tag(path)}"` : match));
}

export function versionJs(code, version) {
    const tag = (path) => `${path}?v=${version}`;
    return code
        .replace(/(\bfrom\s*')([^']+\.js)'/g, (match, start, path) => (local(path) ? `${start}${tag(path)}'` : match))
        .replace(/(\bimport\s*')([^']+\.js)'/g, (match, start, path) => (local(path) ? `${start}${tag(path)}'` : match))
        .replace(/(\bimport\(\s*')([^']+\.js)'/g, (match, start, path) => (local(path) ? `${start}${tag(path)}'` : match));
}

// Carpeta en la que GitHub Pages publica el sitio: «dueño/Solana» → «/Solana/»; sin repositorio, la raíz.
export function publishedBase(repository) {
    const name = repository?.split('/')[1];
    return name && !name.toLowerCase().endsWith('.github.io') ? `/${name}/` : '/';
}

// Dirección completa de esa publicación: «Dueño/Solana» → «https://dueño.github.io/Solana/». Sin repositorio, null.
export const publishedUrl = (repository) => (repository?.includes('/') ? `https://${repository.split('/')[0].toLowerCase()}.github.io${publishedBase(repository)}` : null);
export const withShareUrl = (html, url) => (url ? html.replace(/(<meta property="og:(?:image|url)" content=")https:\/\/solarafieldschool\.com\//g, (match, start) => `${start}${url}`) : html);

export const withBase = (html, base) => html.replace('<base href="/">', () => `<base href="${base}">`);

// Aviso de demostración ya escrito, en el idioma de la página; js/ui.js lo deja en el idioma de la persona.
export function withDemoBanner(html) {
    const { tone, title, text } = environment.banner;
    const spanish = /<html[^>]*\slang="es"/.test(html);
    const pick = ([es, en]) => (spanish ? es : en);
    return html.replace(/<body[^>]*>/, (body) => `${body}
    <div class="env-banner is-${tone}" role="complementary" aria-label="${pick(['Aviso del entorno', 'Environment notice'])}"><strong>${pick(title)}</strong><span>${pick(text)}</span></div>`);
}

function walk(folder) {
    return readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

// Cambia los archivos de esa carpeta y devuelve cuántos cambió.
export function versionFolder(dir, version, { base = '/', demo = false, url = null } = {}) {
    const pageFix = (html) => withShareUrl(withBase(versionHtml(demo ? withDemoBanner(html) : html, version), base), url);
    let changed = 0;
    for (const file of walk(dir)) {
        const fix = file.endsWith('.html') ? pageFix : file.endsWith('.js') ? versionJs : null;
        if (!fix) continue;
        const before = readFileSync(file, 'utf8');
        const after = fix(before, version);
        if (after !== before) {
            writeFileSync(file, after);
            changed++;
        }
    }
    return changed;
}

// Solo al correrlo directo (las pruebas importan las funciones de arriba).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [dir, version] = process.argv.slice(2);
    if (!dir || !/^[\w.-]+$/.test(version ?? '')) {
        console.error('Uso: node scripts/version-assets.mjs <carpeta> <versión>');
        process.exit(1);
    }
    const changed = versionFolder(dir, version, { base: publishedBase(process.env.GITHUB_REPOSITORY), demo: true, url: publishedUrl(process.env.GITHUB_REPOSITORY) });
    console.log(`Versión ${version} en ${changed} archivos.`);
}
