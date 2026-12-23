// Carga las claves del inicio rápido (Google o Microsoft) sin copiarlas a mano.
//   npm.cmd run server:oauth-keys -- google <client_secret_….json>           → server/.dev.vars (tu computadora)
//   npm.cmd run server:oauth-keys -- google <client_secret_….json> --remote  → secretos en Cloudflare (producción)
//   npm.cmd run server:oauth-keys -- microsoft [--remote]                    → pregunta el ID y la clave
// Sin archivo, pregunta el ID de cliente y la clave secreta (la clave no se ve al escribirla).
// Las claves nunca se imprimen ni van al sitio. Después de cargarlas, borra el archivo descargado.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

export const KEY_PROVIDERS = { google: 'GOOGLE', microsoft: 'MICROSOFT' };

// Direcciones de regreso que cada servicio debe tener registradas (en tu computadora y en el dominio).
export const expectedRedirects = (provider) => [
    `http://localhost:8787/api/auth/oauth/${provider}/callback`,
    `https://solarafieldschool.com/api/auth/oauth/${provider}/callback`
];

// Lee el JSON que Google deja descargar al crear el cliente («Descargar JSON»).
export function readGoogleClient(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('Ese archivo no es un JSON. Descarga el JSON del cliente de OAuth en Google Cloud.');
    }
    if (data.installed) throw new Error('Ese cliente es de tipo «App de escritorio». Crea uno de tipo «Aplicación web».');
    const web = data.web;
    if (!web) throw new Error('Ese archivo no es el de un cliente de OAuth de Google (falta «web»).');
    if (typeof web.client_id !== 'string' || !web.client_id.endsWith('.apps.googleusercontent.com')) throw new Error('El archivo no trae un ID de cliente de Google válido.');
    if (typeof web.client_secret !== 'string' || !web.client_secret.trim()) throw new Error('El archivo no trae la clave secreta. Descárgalo justo al crear el cliente, cuando Google la muestra.');
    return {
        keys: { GOOGLE_CLIENT_ID: web.client_id.trim(), GOOGLE_CLIENT_SECRET: web.client_secret.trim() },
        redirects: Array.isArray(web.redirect_uris) ? web.redirect_uris : []
    };
}

export const missingRedirects = (provider, redirects) => expectedRedirects(provider).filter((uri) => !redirects.includes(uri));

// Cambia (o agrega) esas claves en el texto de .dev.vars y deja las demás como estaban.
export function setDevVars(text, keys) {
    const names = Object.keys(keys);
    const lines = String(text ?? '').split(/\r?\n/).filter((line) => !names.some((name) => line.startsWith(`${name}=`)));
    while (lines.length && lines.at(-1) === '') lines.pop();
    for (const [name, value] of Object.entries(keys)) lines.push(`${name}='${value}'`);
    return `${lines.join('\n')}\n`;
}

// Guarda las claves en server/.dev.vars (tu computadora) o como secretos en Cloudflare. También la usa paypal-keys.mjs.
export async function saveKeys(keys, remote) {
    const names = Object.keys(keys).join(', ');
    if (remote) {
        const { runWrangler } = await import('./wrangler.mjs');
        for (const [name, value] of Object.entries(keys)) runWrangler(['secret', 'put', name], { input: value });
        console.log(`Listo: ${names} como secretos en Cloudflare.`);
        return;
    }
    const devVars = join(dirname(fileURLToPath(import.meta.url)), '..', '.dev.vars');
    writeFileSync(devVars, setDevVars(existsSync(devVars) ? readFileSync(devVars, 'utf8') : '', keys));
    console.log(`Listo: ${names} en server/.dev.vars. Reinicia «npm.cmd run server:dev».`);
}

export function ask(question, hidden = false) {
    return new Promise((done) => {
        const prompt = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        let muted = false;
        prompt._writeToOutput = (text) => { if (!muted) prompt.output.write(text); };
        prompt.question(question, (answer) => {
            prompt.close();
            if (hidden) process.stdout.write('\n');
            done(answer.trim());
        });
        muted = hidden;
    });
}

async function main() {
    const args = process.argv.slice(2);
    const provider = args[0];
    const remote = args.includes('--remote');
    const file = args.slice(1).find((arg) => !arg.startsWith('--'));
    if (!KEY_PROVIDERS[provider]) {
        console.error('Uso: npm.cmd run server:oauth-keys -- <google|microsoft> [archivo.json] [--remote]');
        process.exit(1);
    }
    const prefix = KEY_PROVIDERS[provider];
    let keys;
    let redirects = null;
    if (file) {
        if (provider !== 'google') throw new Error('Solo Google tiene archivo JSON; para Microsoft, corre el comando sin archivo.');
        ({ keys, redirects } = readGoogleClient(readFileSync(file, 'utf8')));
    } else {
        const id = await ask(`ID de cliente de ${provider === 'google' ? 'Google' : 'Microsoft'}: `);
        const secret = await ask('Clave secreta (no se ve al escribirla): ', true);
        if (!id || !secret) throw new Error('Faltan el ID o la clave; no se guardó nada.');
        keys = { [`${prefix}_CLIENT_ID`]: id, [`${prefix}_CLIENT_SECRET`]: secret };
    }

    await saveKeys(keys, remote);
    if (redirects) {
        const missing = missingRedirects(provider, redirects);
        if (missing.length) console.log(`Ojo: en Google falta registrar ${missing.length === 1 ? 'esta dirección' : 'estas direcciones'} de regreso:\n${missing.map((uri) => `  ${uri}`).join('\n')}`);
    }
    if (file) console.log('Ahora borra el archivo descargado: ya no hace falta y la clave no debe quedar suelta.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
