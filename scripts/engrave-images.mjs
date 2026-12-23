// Hace los grabados verdes del sello del inicio de sesión, en el estilo del de Cartago (site/media/cartago-grabado.jpg):
// tinta verde oscura sobre papel crema. Crea site/media/grabado-<lugar>.jpg a partir de site/media/paisaje-<lugar>.jpg.
//   node scripts/engrave-images.mjs todos              los seis lugares (alrededor de un minuto por lugar)
//   node scripts/engrave-images.mjs arenal irazu       solo esos; también vale el archivo: paisaje-arenal.jpg
// Cada lugar tiene su dibujo en scripts/grabados/<lugar>.mjs: qué es cielo, bosque, agua o roca y con qué trazo va cada cosa.
// Una foto sin dibujo propio sale con un grabado sencillo: líneas parejas, más juntas donde la foto es más oscura. Sirve de
// punto de partida, pero al encogerla se le notan las rayas; para el sello conviene hacerle su dibujo.
import sharp from 'sharp';
import { existsSync, readdirSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { print } from './grabados/nucleo.mjs';

const DRAWINGS = fileURLToPath(new URL('./grabados/', import.meta.url));
const PLACES = readdirSync(DRAWINGS).filter((file) => !['nucleo.mjs', 'zonas.mjs'].includes(file)).map((file) => basename(file, '.mjs'));

const SIZE = 640;
// Colores medidos en cartago-grabado.jpg: tinta (1 % más oscuro) y papel (90 % más claro).
const INK = [23, 55, 44];
const PAPER = [236, 241, 233];
const PERIOD = 3.2; // distancia entre líneas, en píxeles
const MID_TONE = 0.58; // tono medio buscado (0 negro, 1 blanco), ajustado para parecerse a cartago-grabado.jpg
// Qué parte de la foto queda en el cuadro (por defecto, el centro). Ej.: el mar de Manuel Antonio está a la izquierda.
const CROP = { 'paisaje-manuel-antonio.jpg': 'left', 'paisaje-playa-el-jobo.jpg': 'left', 'paisaje-corcovado.jpg': 'left' };

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (edge0, edge1, value) => { const t = clamp((value - edge0) / (edge1 - edge0)); return t * t * (3 - 2 * t); };

// Una familia de líneas paralelas (ángulo en grados) con ondulación suave, como el buril.
function hatch(x, y, angle, darkness, wave) {
    if (darkness <= 0) return 0;
    const radians = (angle * Math.PI) / 180;
    const along = x * Math.cos(radians) + y * Math.sin(radians);
    const across = -x * Math.sin(radians) + y * Math.cos(radians) + wave * Math.sin(along / 23);
    const offset = Math.abs(((across / PERIOD) % 1 + 1) % 1 - 0.5) * PERIOD; // distancia al centro de la línea
    const half = (PERIOD / 2) * Math.min(1, darkness * 1.05);
    return clamp(half - offset + 0.5);
}

const placeOf = (file) => basename(file, '.jpg').replace(/^paisaje-/, '');

// Lugar con dibujo propio.
async function draw(place) {
    const { default: paper } = await import(`./grabados/${place}.mjs`);
    const info = await print(paper, resolve('site/media', `grabado-${place}.jpg`));
    console.log(`paisaje-${place}.jpg → grabado-${place}.jpg (${Math.round(info.size / 1024)} KB)`);
}

// Grabado sencillo, para las demás fotos.
async function engrave(file) {
    const source = resolve('site/media', file);
    const { data } = await sharp(source)
        .resize(SIZE, SIZE, { fit: 'cover', position: CROP[file] ?? 'centre' })
        .greyscale().normalise({ lower: 1, upper: 99 }).blur(0.6)
        .raw().toBuffer({ resolveWithObject: true });
    const light = (x, y) => data[Math.min(SIZE - 1, Math.max(0, y)) * SIZE + Math.min(SIZE - 1, Math.max(0, x))] / 255;
    // Mismo tono medio en todas: la mitad de la foto (mediana) se lleva a MID_TONE, así ninguna sale más
    // oscura o más clara que el grabado de referencia.
    const sorted = Uint8Array.from(data).sort();
    const median = Math.min(0.95, Math.max(0.05, sorted[sorted.length >> 1] / 255));
    const gamma = Math.min(1.8, Math.max(0.35, Math.log(MID_TONE) / Math.log(median)));
    const out = Buffer.alloc(SIZE * SIZE * 3);
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            // Tono: se aclara un poco (el grabado de referencia es luminoso) y se oscurecen las sombras.
            const tone = Math.pow(light(x, y), gamma);
            const dark = 1 - tone;
            // Contorno (Sobel): marca las formas como el trazo del grabador.
            const gx = light(x + 1, y - 1) + 2 * light(x + 1, y) + light(x + 1, y + 1) - light(x - 1, y - 1) - 2 * light(x - 1, y) - light(x - 1, y + 1);
            const gy = light(x - 1, y + 1) + 2 * light(x, y + 1) + light(x + 1, y + 1) - light(x - 1, y - 1) - 2 * light(x, y - 1) - light(x + 1, y - 1);
            const edge = smooth(0.55, 1.4, Math.hypot(gx, gy));
            const ink = Math.max(
                hatch(x, y, 4, smooth(0.04, 1, dark) * 0.8, 1.4),
                hatch(x, y, 58, smooth(0.5, 1, dark) * 0.7, 1),
                hatch(x, y, -52, smooth(0.72, 1, dark) * 0.6, 1),
                edge * 0.7
            );
            for (let channel = 0; channel < 3; channel += 1) {
                out[(y * SIZE + x) * 3 + channel] = Math.round(PAPER[channel] + (INK[channel] - PAPER[channel]) * ink);
            }
        }
    }
    const name = `grabado-${placeOf(file)}.jpg`;
    const info = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } }).jpeg({ quality: 82, mozjpeg: true }).toFile(resolve('site/media', name));
    console.log(`${file} → ${name} (${Math.round(info.size / 1024)} KB)`);
}

const asked = process.argv.slice(2);
if (!asked.length) {
    console.log(`Uso: node scripts/engrave-images.mjs todos | ${PLACES.join(' | ')} | otra-foto.jpg`);
    process.exit(1);
}
for (const file of asked.includes('todos') ? PLACES : asked) {
    if (PLACES.includes(placeOf(file))) await draw(placeOf(file));
    else if (existsSync(resolve('site/media', file))) await engrave(file);
    else { console.error(`No existe site/media/${file}, y no hay un dibujo con ese nombre.`); process.exitCode = 1; }
}
