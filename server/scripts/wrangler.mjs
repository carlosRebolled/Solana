// Ejecuta el wrangler del proyecto con la configuración del servidor (server/wrangler.jsonc).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const server = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = join(server, 'wrangler.jsonc');
// Siempre el de node_modules (la versión de package-lock.json), aunque la computadora tenga otro instalado.
const cli = join(server, '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');

// Programa y argumentos para abrir wrangler. Se llama con Node, sin pasar por la consola: así cada argumento llega
// entero aunque la carpeta del proyecto tenga espacios.
export function wranglerCommand(args) {
    if (!existsSync(cli)) {
        console.error('Faltan las dependencias del proyecto. Corre «npm.cmd ci» en la carpeta principal y vuelve a intentarlo.');
        process.exit(1);
    }
    return [process.execPath, [cli, ...args, '--config', config]];
}

export function runWrangler(args, { input, quiet = false } = {}) {
    // Las pruebas aisladas (tests/run-e2e.mjs) usan su propia base local.
    if (process.env.E2E_PERSIST_TO && args.includes('--local')) args = [...args, '--persist-to', process.env.E2E_PERSIST_TO];
    const result = spawnSync(...wranglerCommand(args), {
        stdio: input ? ['pipe', quiet ? 'pipe' : 'inherit', 'inherit'] : quiet ? ['ignore', 'pipe', 'inherit'] : 'inherit',
        input,
        encoding: 'utf8'
    });
    if (result.status !== 0) {
        console.error(`wrangler terminó con error (${result.status ?? result.error?.message}).`);
        process.exit(result.status ?? 1);
    }
    return result.stdout;
}
