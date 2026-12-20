// Trae al panel las imágenes y los logos que vienen con el sitio (site/media/), para verlos en
// «Imágenes y videos» y poder cambiarlos. Se hace solo al abrir la lista (mediaLibrary). Se copian a R2 con su registro en la tabla media;
// desde entonces el sitio los entrega desde R2 (MediaController), así que reemplazarlos en el panel
// cambia todas las páginas que los usan. Se puede repetir: lo que ya se trajo no se toca.
import { Media, describe } from '../models/Media.js';
import { MediaFolder } from '../models/MediaFolder.js';
import { School, SCHOOL_SHAPES } from '../models/School.js';

// Formas de las escuelas → logo que las reemplaza (site/media/iconos/, hechos con scripts/school-icons.mjs).
export const SHAPE_LOGOS = { compass: 'icono-brujula', leaf: 'icono-hoja', mountain: 'icono-montana', sun: 'icono-sol', people: 'icono-personas', tent: 'icono-carpa' };

// [archivo en site/media/, clave en R2, carpeta]
export const SITE_MEDIA = [
    ['field.jpg', 'images/field.jpg', 'Portada del sitio'],
    ['cartago-grabado.jpg', 'images/cartago-grabado.jpg', 'Portada del sitio'],
    ['forest.jpg', 'images/forest.jpg', 'Portadas de cursos'],
    ['trail.jpg', 'images/trail.jpg', 'Portadas de cursos'],
    ['biodiversity.jpg', 'images/biodiversity.jpg', 'Portadas de cursos'],
    ['pie-paisaje.jpg', 'images/pie-paisaje.jpg', 'Pie de página'],
    // Fotos que se alternan en «Aprende. Vive. Crece.» de la portada (sales.js → XP_SLIDES).
    ['paisaje-manuel-antonio.jpg', 'images/paisaje-manuel-antonio.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-arenal.jpg', 'images/paisaje-arenal.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-playa-el-jobo.jpg', 'images/paisaje-playa-el-jobo.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-monteverde.jpg', 'images/paisaje-monteverde.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-corcovado.jpg', 'images/paisaje-corcovado.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-irazu.jpg', 'images/paisaje-irazu.jpg', 'Paisajes de Costa Rica'],
    // Grabados que se alternan en el sello del inicio de sesión (login-stamp.js), además de cartago-grabado.jpg.
    ['grabado-manuel-antonio.jpg', 'images/grabado-manuel-antonio.jpg', 'Grabados del inicio de sesión'],
    ['grabado-arenal.jpg', 'images/grabado-arenal.jpg', 'Grabados del inicio de sesión'],
    ['grabado-playa-el-jobo.jpg', 'images/grabado-playa-el-jobo.jpg', 'Grabados del inicio de sesión'],
    ['grabado-monteverde.jpg', 'images/grabado-monteverde.jpg', 'Grabados del inicio de sesión'],
    ['grabado-corcovado.jpg', 'images/grabado-corcovado.jpg', 'Grabados del inicio de sesión'],
    ['grabado-irazu.jpg', 'images/grabado-irazu.jpg', 'Grabados del inicio de sesión'],
    ['solara-flor.png', 'logos/solara-flor.png', 'Marca'],
    ['oportunidad-carrera.png', 'logos/oportunidad-carrera.png', 'Íconos de la portada'],
    ['oportunidad-equipo.png', 'logos/oportunidad-equipo.png', 'Íconos de la portada'],
    ['oportunidad-juego.png', 'logos/oportunidad-juego.png', 'Íconos de la portada'],
    ...SCHOOL_SHAPES.map((shape) => [`iconos/${shape}.png`, `logos/${SHAPE_LOGOS[shape]}.png`, 'Íconos de escuelas'])
];

// Cuántos archivos del sitio faltan por traer (para mostrar el botón en el panel).
export async function siteMediaMissing(env) {
    const present = new Set((await Media.all(env.DB)).map((item) => item.key));
    return SITE_MEDIA.filter(([, key]) => !present.has(key)).length;
}

export async function importSiteMedia(env, origin, user) {
    let imported = 0;
    for (const [file, key, folder] of SITE_MEDIA) {
        if (await Media.find(env.DB, key)) continue;
        const response = await env.ASSETS.fetch(new Request(new URL(`/media/${file}`, origin)));
        if (!response.ok) continue;
        const bytes = await response.arrayBuffer();
        const contentType = (response.headers.get('Content-Type') ?? (file.endsWith('.png') ? 'image/png' : 'image/jpeg')).split(';')[0];
        await env.FILES.put(key, bytes, { httpMetadata: { contentType } });
        await Media.saveImage(env.DB, { key, contentType, size: bytes.byteLength, originalName: `Del sitio: ${file}`, userId: user.id, folder });
        if (folder) await MediaFolder.ensureStatement(env.DB, describe({ key }).section, folder).run();
        imported += 1;
    }
    // Las escuelas con una forma pasan a usar su logo: así se ve en el catálogo y se cambia en «Logos».
    let schools = 0;
    for (const shape of SCHOOL_SHAPES) {
        const file = `${SHAPE_LOGOS[shape]}.png`;
        if (await Media.find(env.DB, `logos/${file}`)) schools += (await School.useLogoForShape(env.DB, shape, file)).meta?.changes ?? 0;
    }
    return { imported, schools, missing: await siteMediaMissing(env) };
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
        return { ...video, kind: 'video', section: 'video', content_type: 'video/mp4', size, folder: video.course_title ?? '', url: `/media/${video.course_id}-${video.lesson_position}.mp4`, original_name: `Del sitio: ${file}`, site: true };
    }));
    return { media: [...(await Media.all(env.DB)), ...videos], imported };
}
