// Ejecuta wrangler con la configuración del servidor (server/wrangler.jsonc).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const config = join(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.jsonc');

export function runWrangler(args, { input, quiet = false } = {}) {
    // Las pruebas aisladas (tests/run-e2e.mjs) usan su propia base local.
    if (process.env.E2E_PERSIST_TO && args.includes('--local')) args = [...args, '--persist-to', process.env.E2E_PERSIST_TO];
    const result = spawnSync('wrangler', [...args, '--config', config], {
        stdio: input ? ['pipe', quiet ? 'pipe' : 'inherit', 'inherit'] : quiet ? ['ignore', 'pipe', 'inherit'] : 'inherit',
        input,
        shell: process.platform === 'win32',
        encoding: 'utf8'
    });
    if (result.status !== 0) {
        console.error(`wrangler terminó con error (${result.status ?? result.error?.message}).`);
        process.exit(result.status ?? 1);
    }
    return result.stdout;
}
