// Carga la clave JSON de la cuenta de servicio de Google (para enviar correo desde info@ con Gmail).
//   node server/scripts/google-mail-key.mjs <archivo.json>            → server/.dev.vars (tu computadora)
//   node server/scripts/google-mail-key.mjs <archivo.json> --remote   → secreto en Cloudflare (producción)
// La clave nunca se imprime ni va al sitio. Después de cargarla, borra el archivo descargado.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runWrangler } from './wrangler.mjs';

const file = process.argv[2];
if (!file || file.startsWith('--')) {
    console.error('Uso: node server/scripts/google-mail-key.mjs <archivo.json> [--remote]');
    process.exit(1);
}

let account;
try {
    account = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
    console.error(`No se pudo leer ${file} como JSON: ${error.message}`);
    process.exit(1);
}
if (account.type !== 'service_account' || !account.client_email || !account.private_key) {
    console.error('Ese archivo no es la clave de una cuenta de servicio de Google (falta type, client_email o private_key).');
    process.exit(1);
}

// Una sola línea: .dev.vars y los secretos guardan el JSON completo como texto.
const value = JSON.stringify(account);

if (process.argv.includes('--remote')) {
    runWrangler(['secret', 'put', 'GOOGLE_SERVICE_ACCOUNT'], { input: value });
    console.log(`Listo: secreto GOOGLE_SERVICE_ACCOUNT guardado en Cloudflare (${account.client_email}).`);
} else {
    const devVars = join(dirname(fileURLToPath(import.meta.url)), '..', '.dev.vars');
    const lines = existsSync(devVars) ? readFileSync(devVars, 'utf8').split(/\r?\n/).filter((line) => !line.startsWith('GOOGLE_SERVICE_ACCOUNT=')) : [];
    while (lines.length && lines.at(-1) === '') lines.pop();
    lines.push(`GOOGLE_SERVICE_ACCOUNT='${value}'`, '');
    writeFileSync(devVars, lines.join('\n'));
    console.log(`Listo: clave de ${account.client_email} guardada en server/.dev.vars. Reinicia «npm.cmd run server:dev».`);
}
