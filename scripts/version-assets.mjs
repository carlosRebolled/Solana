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
// En el campus y el panel, que se dibujan con JavaScript, anuncia los módulos que se van a usar (`modulepreload`): el navegador los pide
// juntos, en vez de descubrirlos por capas.
// En js/theme-init.js escribe la versión, para que una página guardada de la publicación anterior se note y se recargue.
// Y quita los comentarios de los scripts y los estilos: son para quien edita el código, y eran una cuarta parte de lo que bajaba cada página.
// Y escribe en cada página el aviso «Versión de demostración», para que no empuje el contenido al aparecer.
// La foto y la dirección que leen WhatsApp y las redes (og:image y og:url) pasan a ser las de GitHub Pages: con las del dominio,
// un enlace de la demostración se comparte sin foto mientras el dominio no esté abierto.
// Solo se usa en la publicación (sobre una copia): los archivos del repositorio no cambian.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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

// En los .js se quitan los comentarios que ocupan toda su línea; en los .css, todos menos los de licencia («/*!»). Lo que hace el archivo no cambia.
export const leanJs = (code) => code.replace(/^[ \t]*\/\/.*\r?\n/gm, '');
export const leanCss = (code) => code.replace(/\/\*(?!!)[^]*?\*\//g, '').replace(/\n\s*\n/g, '\n');

// La versión, escrita en theme-init.js: con ella nota si lo pidió una página de otra publicación.
const ownVersion = (code, version) => code.replace("var version = '';", `var version = '${version}';`);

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

// Páginas que no enseñan nada hasta que cargan sus módulos.
const DRAWN = ['campus.html', 'admin.html'];
const STATIC_IMPORT = /^(?:import|export)\s(?:[^;'"]*?\sfrom\s+)?'(\.{1,2}\/[^'"]+)'/gm;

// Anuncia los módulos que una página carga de entrada, sin los que se piden al usarlos (`import('./x.js')`).
export function withModules(html, folder) {
    const scripts = [...html.matchAll(/<script type="module" src="(\.{1,2}\/[^"?]+)"><\/script>/g)].map(([, src]) => resolve(folder, src));
    const files = new Set(scripts);
    // Un Set se recorre también por lo que se le agrega en el camino.
    for (const file of files) for (const [, ref] of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) files.add(resolve(dirname(file), ref));
    const links = [...files].filter((file) => !scripts.includes(file)).map((file) => `<link rel="modulepreload" href="./${relative(folder, file).replaceAll('\\', '/')}">`);
    return html.replace(/[ \t]*<script type="module"/, (tag) => `    ${links.join('')}\n${tag}`);
}

function walk(folder) {
    return readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

// Cambia los archivos de esa carpeta y devuelve cuántos cambió.
// La copia de demostración no sale en buscadores: la página oficial es la del dominio.
export const hidden = (html) => (/<meta name="robots"/.test(html) ? html.replace(/(<meta name="robots" content=")[^"]*/, '$1noindex') : html.replace(/<head>/, '<head>\n    <meta name="robots" content="noindex">'));

export function versionFolder(dir, version, { base = '/', demo = false, url = null } = {}) {
    const pageFix = (html) => withShareUrl(withBase(versionHtml(demo ? withDemoBanner(hidden(html)) : html, version), base), url);
    let changed = 0;
    // Antes que lo demás: los módulos se siguen por sus direcciones, todavía sin versión.
    for (const page of DRAWN.map((name) => join(dir, name)).filter((path) => existsSync(path))) writeFileSync(page, withModules(readFileSync(page, 'utf8'), dir));
    for (const file of walk(dir)) {
        const fix = file.endsWith('.html') ? pageFix : file.endsWith('.js') ? (code) => ownVersion(versionJs(leanJs(code), version), version) : file.endsWith('.css') ? leanCss : null;
        if (!fix) continue;
        const before = readFileSync(file, 'utf8');
        const after = fix(before);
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
