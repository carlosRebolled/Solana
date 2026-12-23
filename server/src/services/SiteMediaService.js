// Trae al panel las imágenes y los logos que vienen con el sitio (site/media/), para verlos en
// «Imágenes y videos» y poder cambiarlos. Se hace solo al abrir la lista (mediaLibrary). Se copian a R2 con su registro en la tabla media;
// desde entonces el sitio los entrega desde R2 (MediaController), así que reemplazarlos en el panel
// cambia todas las páginas que los usan. Se puede repetir: lo que ya se trajo no se toca.
import { badRequest, notFound } from '../lib/http.js';
import { SITE_MEDIA, SHAPE_LOGOS } from '../config/siteMedia.js';
import { storeImage, storeLogo } from './MediaService.js';
import { Media, describe } from '../models/Media.js';
import { MediaFolder } from '../models/MediaFolder.js';
import { School } from '../models/School.js';
import { usesOf } from '../../../site/js/media-uses.js';

// Nombre que se guarda con el archivo original; al reemplazarlo desde el panel queda el del archivo nuevo.
const ORIGINAL = 'Del sitio: ';
// Un logo reemplazado puede haber cambiado de extensión: vale cualquiera de las tres.
const variants = (key) => (key.startsWith('logos/') ? ['png', 'webp', 'jpg'].map((ext) => key.replace(/[^.]+$/, ext)) : [key]);
const siteEntry = (key) => SITE_MEDIA.find(([, original]) => variants(original).includes(key));

// ¿Se cambió esta imagen del sitio desde el panel?
export async function siteImageReplaced(env, key) {
    const image = await Media.find(env.DB, key);
    return Boolean(image) && !image.original_name?.startsWith(ORIGINAL);
}

// Lo mismo para un archivo de site/media/ (una foto o un logo, con cualquier extensión). null si no viene con el sitio.
export async function siteFileReplaced(env, file) {
    const key = SITE_MEDIA.find(([name]) => name === file)?.[1];
    if (!key) return null;
    return (await Media.originalNames(env.DB, variants(key))).some((name) => !name?.startsWith(ORIGINAL));
}

async function missingFiles(env) {
    const present = await Media.existing(env.DB, SITE_MEDIA.flatMap(([, key]) => variants(key)));
    return SITE_MEDIA.filter(([, key]) => !variants(key).some((option) => present.has(option)));
}

// Cuántos archivos del sitio faltan por traer.
export const siteMediaMissing = async (env) => (await missingFiles(env)).length;

// Archivo del sitio estático, o null si no está.
async function siteFile(env, origin, file) {
    const response = await env.ASSETS.fetch(new Request(new URL(`/media/${file}`, origin)));
    if (!response.ok) return null;
    const contentType = (response.headers.get('Content-Type') ?? (file.endsWith('.png') ? 'image/png' : 'image/jpeg')).split(';')[0];
    return { bytes: await response.arrayBuffer(), contentType };
}

export async function importSiteMedia(env, origin, user) {
    const statements = [];
    let imported = 0;
    for (const [file, key, folder] of await missingFiles(env)) {
        const found = await siteFile(env, origin, file);
        if (!found) continue;
        await env.FILES.put(key, found.bytes, { httpMetadata: { contentType: found.contentType } });
        statements.push(
            Media.saveImageStatement(env.DB, { key, contentType: found.contentType, size: found.bytes.byteLength, originalName: `${ORIGINAL}${file}`, userId: user.id, folder }),
            MediaFolder.ensureStatement(env.DB, describe({ key }).section, folder)
        );
        imported += 1;
    }
    // Un solo lote: D1 limita cuántas consultas hace cada petición.
    if (statements.length) await env.DB.batch(statements);
    return { imported, schools: await useShapeLogos(env), missing: await siteMediaMissing(env) };
}

// Las escuelas con una forma pasan a usar su logo: así se ve en el catálogo y se cambia en «Logos». Devuelve cuántas.
async function useShapeLogos(env) {
    const logos = await Media.existing(env.DB, Object.values(SHAPE_LOGOS).flatMap((logo) => variants(`logos/${logo}.png`)));
    const changes = Object.entries(SHAPE_LOGOS).map(([shape, logo]) => [shape, variants(`logos/${logo}.png`).find((key) => logos.has(key))])
        .filter(([, key]) => key).map(([shape, key]) => School.useLogoForShapeStatement(env.DB, shape, key.slice(6)));
    if (!changes.length) return 0;
    return (await env.DB.batch(changes)).reduce((total, result) => total + (result.meta?.changes ?? 0), 0);
}

// Vuelve a poner el archivo original del sitio en lugar del que se subió desde el panel. Sigue en su carpeta.
export async function restoreSiteMedia(env, origin, user, key) {
    const [file, original] = siteEntry(key) ?? [];
    if (!file) throw badRequest('Este archivo no viene con el sitio, así que no tiene una versión original.', { field: 'key' });
    const current = await Media.find(env.DB, key);
    const found = await siteFile(env, origin, file);
    if (!current || !found) throw notFound('Archivo no encontrado.');
    const [, name, ext] = original.match(/^\w+\/(.+)\.(\w+)$/);
    const store = original.startsWith('logos/') ? storeLogo : storeImage;
    return store(env, user, { name, ext, type: found.contentType, bytes: found.bytes, filename: `${ORIGINAL}${file}`, folder: current.folder });
}

// Lista completa del panel: lo subido, lo que vino con el sitio (se trae solo la primera vez) y los
// videos originales de las clases. Así todo aparece en «Imágenes y videos».
export async function mediaLibrary(env, origin, user) {
    let imported = 0;
    if (await siteMediaMissing(env)) imported = (await importSiteMedia(env, origin, user)).imported;
    const videos = await Promise.all((await Media.siteVideos(env.DB)).map(async (video) => {
        const file = video.key.slice(7);
        let size = 0;
        try {
            // Se pide solo el primer byte: el tamaño total viene en Content-Range (o en Content-Length).
            const response = await env.ASSETS.fetch(new Request(new URL(`/media/${file}`, origin), { headers: { Range: 'bytes=0-0' } }));
            size = Number(response.headers.get('Content-Range')?.split('/')[1] ?? response.headers.get('Content-Length') ?? 0) || 0;
            await response.body?.cancel();
        } catch { /* sin tamaño */ }
        return { ...video, kind: 'video', section: 'video', content_type: 'video/mp4', size, folder: video.course_title ?? '', url: `/media/${video.course_id}-${video.lesson_position}.mp4`, original_name: `${ORIGINAL}${file}`, site: true };
    }));
    // `site`: viene con el sitio. `replaced`: se cambió desde el panel (se puede volver a la original).
    const saved = await Media.all(env.DB, SITE_MEDIA.flatMap(([, key]) => variants(key)));
    // `uses`: dónde se usa cada imagen o logo (portadas, íconos y dentro de los artículos).
    const [uses, images] = [await Media.uses(env.DB), new Set(saved.map((item) => item.key))];
    const files = saved.map((item) => ({
        ...item, ...(siteEntry(item.key) ? { site: true, replaced: !item.original_name?.startsWith(ORIGINAL) } : {}),
        ...(item.section === 'video' ? {} : { uses: usesOf(item.key, uses, (name) => images.has(`images/${name}.jpg`)) })
    }));
    // `hidden`: los más antiguos, que no caben en la lista.
    return { media: [...files, ...videos], imported, hidden: Math.max(0, await Media.count(env.DB) - saved.length) };
}
