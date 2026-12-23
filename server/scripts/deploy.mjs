// Publica la aplicación en Cloudflare:
//   npm.cmd run server:deploy                    publica
//   npm.cmd run server:deploy -- --dry-run       arma todo sin publicar
// No publica site/ tal cual, sino una copia en la que la dirección de cada script y estilo lleva la versión (?v=…). Así el
// navegador los guarda un año sin volver a preguntar por ellos en cada página, y con la siguiente publicación pide los nuevos.
import { appendFileSync, cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { versionFolder } from '../../scripts/version-assets.mjs';
import { runWrangler } from './wrangler.mjs';

const server = join(dirname(fileURLToPath(import.meta.url)), '..');
const LONG_CACHE = ['/css/*', '/js/*', '/admin/*.js'].map((path) => `\n${path}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('');

export function buildSite(target, version) {
    rmSync(target, { recursive: true, force: true });
    cpSync(join(server, '..', 'site'), target, { recursive: true });
    versionFolder(target, version);
    appendFileSync(join(target, '_headers'), `\n# Con la versión en la dirección, un script o un estilo nunca cambia.${LONG_CACHE}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const copy = join(server, '.wrangler', 'site-publicado');
    buildSite(copy, new Date().toISOString().replace(/\D/g, '').slice(0, 14));
    runWrangler(['deploy', '--assets', copy, ...process.argv.slice(2)]);
}
