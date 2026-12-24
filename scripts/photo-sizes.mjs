// Crea las copias de las fotos del sitio (site/media/480/, 960/, 1280/… en WebP) que usa site/js/photos.js, y la imagen
// de 1200×630 que sale al compartir un enlace (site/media/compartir/).
// El navegador baja la que alcanza para el tamaño en que se ve y la densidad de la pantalla. No toca las originales.
// Tampoco toca las copias .jpg de 480/, 960/ y 1280/: ya nadie las crea, pero una página que quedó abierta desde antes de
// publicar las pide todavía. No las borres.
// Córrelo si cambias una de esas fotos o agregas otra a la lista de photos.js.
//   node scripts/photo-sizes.mjs                 todas
//   node scripts/photo-sizes.mjs field forest    solo esas
import sharp from 'sharp';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { SITE_PHOTOS, copyWidths } from '../site/js/photos.js';

// Las copias grandes solo las piden las pantallas de alta densidad, donde la compresión se nota menos.
const quality = (width) => (width <= 480 ? 74 : width <= 960 ? 64 : width <= 1400 ? 54 : 48);
const kb = async (file) => Math.round((await stat(file)).size / 1024);

// La parte importante de cada foto (la misma que usa el sitio al recortarla).
const theme = await readFile('site/css/theme.css', 'utf8');
const focus = Object.fromEntries([...theme.matchAll(/img\[src\$="\/media\/([a-z-]+)\.jpg"\][^{]*\{ object-position: (\d+)% (\d+)%/g)].map(([, name, x, y]) => [name, [Number(x), Number(y)]]));

async function shareImage(source, name) {
    const [x, y] = focus[name] ?? [50, 50];
    const { width, height } = await sharp(source).metadata();
    const scale = Math.max(1200 / width, 630 / height);
    const [wide, tall] = [Math.round(width * scale), Math.round(height * scale)];
    const file = `site/media/compartir/${name}.jpg`;
    await mkdir('site/media/compartir', { recursive: true });
    await sharp(source).resize(wide, tall).extract({ left: Math.round((wide - 1200) * x / 100), top: Math.round((tall - 630) * y / 100), width: 1200, height: 630 })
        .jpeg({ quality: 80, mozjpeg: true }).toFile(file);
    return kb(file);
}

const chosen = process.argv.slice(2);
const unknown = chosen.filter((name) => !Object.hasOwn(SITE_PHOTOS, name));
if (unknown.length) throw new Error(`No están en SITE_PHOTOS (site/js/photos.js): ${unknown.join(', ')}.`);

await Promise.all(Object.entries(SITE_PHOTOS).filter(([name]) => !chosen.length || chosen.includes(name)).map(async ([name, original]) => {
    const source = `site/media/${name}.jpg`;
    const { width: real } = await sharp(source).metadata();
    if (real !== original) throw new Error(`${source} mide ${real} px de ancho: corrige SITE_PHOTOS en site/js/photos.js (dice ${original}).`);
    const sizes = [];
    for (const width of copyWidths(name)) {
        const file = `site/media/${width}/${name}.webp`;
        await mkdir(`site/media/${width}`, { recursive: true });
        await sharp(source).resize({ width }).webp({ quality: quality(width), effort: 6, smartSubsample: true }).toFile(file);
        sizes.push(`${width}: ${await kb(file)} KB`);
    }
    console.log(`${name}: original ${await kb(source)} KB · ${sizes.join(' · ')} · compartir: ${await shareImage(source, name)} KB`);
}));
