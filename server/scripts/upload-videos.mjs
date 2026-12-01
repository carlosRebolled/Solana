// Copia los videos de clase de site/media/ al bucket R2 (videos/<curso>-<n>.mp4).
//   node server/scripts/upload-videos.mjs --local    (bucket local de wrangler dev)
//   node server/scripts/upload-videos.mjs --remote   (bucket de producción)
// Después de subirlos a producción, el servidor los entrega desde R2 y solo a quien tiene acceso.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runWrangler } from './wrangler.mjs';

const media = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'media');
const target = process.argv.includes('--remote') ? '--remote' : '--local';
const files = readdirSync(media).filter((file) => /^[a-z0-9-]+-\d+\.mp4$/.test(file));
for (const file of files) {
    console.log(`Subiendo ${file}…`);
    runWrangler(['r2', 'object', 'put', `solara-files/videos/${file}`, '--file', join(media, file), '--content-type', 'video/mp4', target]);
}
console.log(`${files.length} videos subidos (${target === '--remote' ? 'producción' : 'local'}).`);
