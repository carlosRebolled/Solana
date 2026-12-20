// Pruebas de punta a punta en un entorno aislado: crea una base local nueva en
// server/.wrangler/test-state (no la de `npm run server:dev`), la migra y la siembra, levanta
// `wrangler dev` en otro puerto, corre tests/api-smoke.mjs y lo apaga. Al final borra esa base.
//   node server/tests/run-e2e.mjs
import { spawn, spawnSync } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, '..');
const root = join(server, '..');
const state = join(server, '.wrangler', 'test-state');
const config = join(server, 'wrangler.jsonc');
const port = Number(process.env.E2E_PORT ?? 8790);
const base = `http://127.0.0.1:${port}`;
const shell = process.platform === 'win32';
// Con shell, el comando va como un solo texto con cada argumento entre comillas.
const command = (args) => ['wrangler', ...args.map((arg) => `"${arg}"`)].join(' ');

function wrangler(args) {
    const result = spawnSync(command([...args, '--config', config, '--persist-to', state]), { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], shell: true, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} falló (${result.status}).`);
}

function stop(child) {
    if (!child || child.exitCode !== null) return;
    // En Windows wrangler corre dentro de una consola: hay que cerrar todo el árbol de procesos.
    if (shell) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM'); // todo el grupo (shell + wrangler)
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

if (!existsSync(join(server, '.dev.vars'))) {
    console.error('Falta server/.dev.vars con DEMO_PAYMENTS=true y SETUP_TOKEN (ver server/README.md).');
    process.exit(1);
}

rmSync(state, { recursive: true, force: true });
let dev;
let code = 1;
try {
    console.log('Preparando una base de prueba nueva…');
    wrangler(['d1', 'migrations', 'apply', 'solara', '--local']);
    spawnSync(process.execPath, [join(server, 'scripts', 'seed.mjs'), '--demo'], { cwd: root, stdio: 'ignore' });
    wrangler(['d1', 'execute', 'solara', '--local', '--file', join(server, 'seed.sql')]);
    // «Lectura del paisaje» está en Próximamente en los datos de ejemplo; las pruebas lo compran, así que
    // aquí queda Disponible para no depender de la fecha.
    wrangler(['d1', 'execute', 'solara', '--local', '--command', "UPDATE courses SET status = 'published' WHERE id = 'sendero'"]);

    console.log(`Iniciando el servidor de prueba en ${base}…`);
    // Correo simulado (Cloudflare local): aunque .dev.vars tenga la clave de Google, las pruebas
    // nunca envían correos reales a las direcciones inventadas que usan.
    dev = spawn(command(['dev', '--config', config, '--persist-to', state, '--port', String(port), '--ip', '127.0.0.1', '--local', '--var', 'MAIL_PROVIDER:cloudflare', '--var', 'GOOGLE_CLIENT_ID:prueba', '--var', 'GOOGLE_CLIENT_SECRET:prueba']), { cwd: root, stdio: 'ignore', shell: true, detached: !shell });
    await waitForServer(dev);

    const smoke = spawnSync(process.execPath, [join(here, 'api-smoke.mjs'), base], { cwd: root, stdio: 'inherit', env: { ...process.env, E2E_PERSIST_TO: state } });
    code = smoke.status ?? 1;
} catch (error) {
    console.error(error.message);
} finally {
    stop(dev);
    // El seed.sql de siempre (sin cupones de demostración) se vuelve a generar para no dejar el de prueba.
    spawnSync(process.execPath, [join(server, 'scripts', 'seed.mjs')], { cwd: root, stdio: 'ignore' });
    await new Promise((resolve) => setTimeout(resolve, 500));
    try { rmSync(state, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltar los archivos */ }
}
process.exit(code);
