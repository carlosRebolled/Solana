// Pruebas de punta a punta en un entorno aislado: crea una base local nueva en
// server/.wrangler/test-state (no la de `npm run server:dev`), la migra y la siembra, levanta
// `wrangler dev` en otro puerto, corre tests/api-smoke.mjs y tests/pages-smoke.mjs, y lo apaga. Al final borra esa base.
// No lee server/.dev.vars: usa sus propias variables, así que da igual qué claves tenga la computadora.
//   node server/tests/run-e2e.mjs
//   E2E_PORT=8959 node server/tests/run-e2e.mjs      otro puerto (por defecto, 8790)
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { wranglerCommand } from '../scripts/wrangler.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, '..');
const root = join(server, '..');
const state = join(server, '.wrangler', 'test-state');
const envFile = join(state, 'prueba.env');
const port = Number(process.env.E2E_PORT ?? 8790);
const base = `http://127.0.0.1:${port}`;
const windows = process.platform === 'win32';
const setupToken = randomBytes(24).toString('hex');
// Correo simulado (MAIL_PROVIDER=cloudflare en local): las pruebas nunca envían correos reales a las direcciones
// inventadas que usan. Las claves de Google son de mentira y sirven para probar que el botón aparece.
const vars = { APP_ENV: 'development', DEMO_PAYMENTS: 'true', SETUP_TOKEN: setupToken, MAIL_PROVIDER: 'cloudflare', GOOGLE_CLIENT_ID: 'prueba', GOOGLE_CLIENT_SECRET: 'prueba' };

function wrangler(args) {
    const result = spawnSync(...wranglerCommand([...args, '--persist-to', state]), { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} falló (${result.status}).`);
}

// Escribe server/seed.sql. Devuelve el motivo si falla.
function seed(...flags) {
    const result = spawnSync(process.execPath, [join(server, 'scripts', 'seed.mjs'), ...flags], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
    return result.status === 0 ? null : result.stderr || `código ${result.status}`;
}

function stop(child) {
    if (!child || child.exitCode !== null) return;
    // wrangler abre otros procesos: hay que cerrarlos todos.
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM');
}

async function waitForServer(child) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
        if (child.exitCode !== null) throw new Error('wrangler dev se cerró antes de responder.');
        try {
            const response = await fetch(`${base}/api/health`);
            if (response.ok) return;
        } catch { /* todavía arrancando */ }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`El servidor de prueba no respondió en ${base}.`);
}

// Si ahí ya responde otro servidor, la prueba lo usaría y crearía sus cuentas en esa base.
if (await fetch(base).then(() => true, () => false)) {
    console.error(`El puerto ${port} ya está en uso. Apaga ese servidor o elige otro puerto con la variable E2E_PORT.`);
    process.exit(1);
}

rmSync(state, { recursive: true, force: true });
let dev;
let code = 1;
try {
    console.log('Preparando una base de prueba nueva…');
    mkdirSync(state, { recursive: true });
    writeFileSync(envFile, Object.entries(vars).map(([name, value]) => `${name}=${value}\n`).join(''));
    wrangler(['d1', 'migrations', 'apply', 'solara', '--local']);
    // Si la siembra falla no se sigue: se cargaría el seed.sql de otra vez.
    const failure = seed('--demo');
    if (failure) throw new Error(`No se pudo preparar el catálogo de prueba (server/scripts/seed.mjs):\n${failure}`);
    wrangler(['d1', 'execute', 'solara', '--local', '--file', join(server, 'seed.sql')]);
    // «Lectura del paisaje» está en Próximamente en los datos de ejemplo; las pruebas lo compran, así que
    // aquí queda Disponible para no depender de la fecha.
    wrangler(['d1', 'execute', 'solara', '--local', '--command', "UPDATE courses SET status = 'published' WHERE id = 'sendero'"]);

    console.log(`Iniciando el servidor de prueba en ${base}…`);
    // Con --env-file, wrangler no lee server/.dev.vars.
    dev = spawn(...wranglerCommand(['dev', '--persist-to', state, '--port', String(port), '--ip', '127.0.0.1', '--local', '--env-file', envFile]), { cwd: root, stdio: 'ignore', detached: !windows });
    await waitForServer(dev);

    // La segunda corre aunque la primera falle, para ver todos los problemas de una vez. Si falla una, falla todo.
    const run = (name) => spawnSync(process.execPath, [join(here, name), base], { cwd: root, stdio: 'inherit', env: { ...process.env, E2E_PERSIST_TO: state, E2E_SETUP_TOKEN: setupToken } }).status;
    const results = ['api-smoke.mjs', 'pages-smoke.mjs'].map(run);
    code = results.every((status) => status === 0) ? 0 : 1;
} catch (error) {
    console.error(error.message);
} finally {
    stop(dev);
    // El seed.sql de siempre (sin cupones de demostración) se vuelve a generar para no dejar el de prueba.
    if (seed()) console.warn('Aviso: server/seed.sql quedó con los datos de la prueba. Vuelve a crearlo con «node server/scripts/seed.mjs».');
    await new Promise((resolve) => setTimeout(resolve, 500));
    try { rmSync(state, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltar los archivos */ }
}
process.exit(code);
