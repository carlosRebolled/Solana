// Crea (o convierte en administradora) una cuenta directamente en la base de datos.
//   node server/scripts/create-admin.mjs --email persona@dominio.com --name "Nombre" [--local | --remote] [--role editor]
// La contraseña se pide en la terminal (o se toma de la variable ADMIN_PASSWORD). Solo se guarda su hash.
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWrangler } from './wrangler.mjs';

const ITERATIONS = 100000; // igual que server/src/lib/crypto.js
const b64 = (buffer) => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function option(name) {
    const index = process.argv.indexOf(`--${name}`);
    return index > -1 ? process.argv[index + 1] : undefined;
}

async function ask(question, hidden) {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text); };
    const answer = await new Promise((resolve) => rl.question(question, resolve));
    rl.close();
    if (hidden) process.stdout.write('\n');
    return answer;
}

const email = (option('email') ?? '').trim().toLowerCase();
const name = (option('name') ?? '').trim();
const role = option('role') ?? 'admin';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || name.length < 2 || !['admin', 'editor'].includes(role)) {
    console.error('Uso: node server/scripts/create-admin.mjs --email persona@dominio.com --name "Nombre" [--role admin|editor] [--local | --remote]');
    process.exit(1);
}
const password = process.env.ADMIN_PASSWORD ?? await ask('Contraseña (10+ caracteres, letras y números): ', true);
if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    console.error('La contraseña debe tener al menos 10 caracteres y combinar letras y números.');
    process.exit(1);
}

const salt = randomBytes(16);
const hash = pbkdf2Sync(password.normalize('NFKC'), salt, ITERATIONS, 32, 'sha256');
const stored = `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(hash)}`;
const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const sql = `INSERT INTO users (id, email, password_hash, full_name, role) VALUES (${q(randomUUID())}, ${q(email)}, ${q(stored)}, ${q(name)}, ${q(role)})
ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash, full_name = excluded.full_name, role = excluded.role, status = 'active', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now');
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ${q(email)});
`;
// Se pasa por archivo temporal para que el hash no quede en el historial de la terminal.
const file = join(tmpdir(), `solara-admin-${Date.now()}.sql`);
writeFileSync(file, sql);
try {
    runWrangler(['d1', 'execute', 'solara', process.argv.includes('--remote') ? '--remote' : '--local', '--file', file]);
    console.log(`Listo: ${email} es ${role === 'admin' ? 'administrador' : 'editor'}. Entra en /login.html y luego abre /admin.`);
} finally {
    rmSync(file, { force: true });
}
