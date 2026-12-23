// Crea las copias livianas de las fotos del sitio (site/media/480/, 960/ y 1280/) que usa site/js/photos.js.
// No toca las originales. Córrelo si cambias una de esas fotos o agregas otra a la lista de photos.js.
//   node scripts/photo-sizes.mjs
import sharp from 'sharp';
import { mkdir, stat } from 'node:fs/promises';
import { PHOTO_WIDTHS, SITE_PHOTOS, copyWidths } from '../site/js/photos.js';

const kb = async (file) => Math.round((await stat(file)).size / 1024);
for (const width of PHOTO_WIDTHS) await mkdir(`site/media/${width}`, { recursive: true });
for (const [name, original] of Object.entries(SITE_PHOTOS)) {
    const source = `site/media/${name}.jpg`;
    const { width: real } = await sharp(source).metadata();
    if (real !== original) throw new Error(`${source} mide ${real} px de ancho: corrige SITE_PHOTOS en site/js/photos.js (dice ${original}).`);
    const sizes = [];
    for (const width of copyWidths(name)) {
        const file = `site/media/${width}/${name}.jpg`;
        await sharp(source).resize({ width }).jpeg({ quality: 76, mozjpeg: true }).toFile(file);
        sizes.push(`${width}: ${await kb(file)} KB`);
    }
    console.log(`${name}: original ${await kb(source)} KB · ${sizes.join(' · ')}`);
}
