// Pone «?v=<versión>» a los scripts y estilos propios antes de publicar en GitHub Pages:
//   node scripts/version-assets.mjs <carpeta> <versión>
// GitHub Pages deja que el navegador reuse cada archivo 10 minutos. Sin versión, justo después de
// publicar, una página nueva podía cargar scripts viejos (y verse con botones que ya no existen).
// Con la versión en la dirección, cada publicación usa sus propios archivos. Se cambian:
// - en los .html: src="…js" y href="…css" relativos;
// - en los .js: los import relativos (`from './x.js'`, `import './x.js'` e `import('./x.js')`), todos con la misma
//   versión para que cada módulo se cargue una sola vez.
// Solo se usa en la publicación (sobre una copia): los archivos del repositorio no cambian.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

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

function walk(folder) {
    return readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

// Solo al correrlo directo (las pruebas importan las funciones de arriba).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [dir, version] = process.argv.slice(2);
    if (!dir || !/^[\w.-]+$/.test(version ?? '')) {
        console.error('Uso: node scripts/version-assets.mjs <carpeta> <versión>');
        process.exit(1);
    }
    let changed = 0;
    for (const file of walk(dir)) {
        const fix = file.endsWith('.html') ? versionHtml : file.endsWith('.js') ? versionJs : null;
        if (!fix) continue;
        const before = readFileSync(file, 'utf8');
        const after = fix(before, version);
        if (after !== before) {
            writeFileSync(file, after);
            changed++;
        }
    }
    console.log(`Versión ${version} en ${changed} archivos.`);
}
