// Contraseñas (PBKDF2-SHA256 con sal), tokens aleatorios e identificadores.
// Formato del hash: pbkdf2$<iteraciones>$<sal base64url>$<hash base64url>. El mismo formato lo
// genera scripts/create-admin.mjs con Node, así se puede crear el primer administrador.
import { schoolToday } from './courseSale.js';

const encoder = new TextEncoder();
export const PBKDF2_ITERATIONS = 100000; // máximo que admite PBKDF2 en Workers

export function base64url(bytes) {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(text) {
    const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));
export const randomToken = (length = 32) => base64url(randomBytes(length));
export const newId = () => crypto.randomUUID();
// Identificador que empieza por la fecha: ordenar por él es ordenar por llegada. Dentro de una petición el reloj de Workers
// no avanza, así que cada uno suma al menos un milisegundo al anterior: los de un mismo lote también quedan en orden.
let lastTime = 0;
export function timedId() {
    lastTime = Math.max(Date.now(), lastTime + 1);
    return `${lastTime.toString(36)}-${randomToken(9)}`;
}

export async function sha256(text) {
    return base64url(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function derive(password, salt, iterations) {
    const key = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password) {
    const salt = randomBytes(16);
    const hash = await derive(password, salt, PBKDF2_ITERATIONS);
    return `pbkdf2$${PBKDF2_ITERATIONS}$${base64url(salt)}$${base64url(hash)}`;
}

// Comparación en tiempo constante.
function equal(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
    return diff === 0;
}

// Hash con el mismo costo que uno real, para comparar cuando no hay contraseña guardada.
const DUMMY_HASH = 'pbkdf2$100000$c29sYXJhLWR1bW15LXNhbHQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// Siempre hace el cálculo completo, también si la cuenta no existe o no tiene contraseña: así el tiempo de
// respuesta no revela cuáles cuentas hay ni cuáles entran solo con Google.
export async function verifyPassword(password, stored) {
    const usable = /^pbkdf2\$\d+\$[\w-]+\$[\w-]+$/.test(stored ?? '');
    const [, iterations, salt, hash] = (usable ? stored : DUMMY_HASH).split('$');
    const derived = await derive(password, fromBase64url(salt), Number(iterations));
    return equal(derived, fromBase64url(hash)) && usable;
}

// Número de pedido legible: SOL-AAAAMMDD-XXXXXX, con el día de la escuela (Costa Rica).
export function orderId(now = new Date()) {
    const date = schoolToday(now).replace(/-/g, '');
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const random = Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join('');
    return `SOL-${date}-${random}`;
}
