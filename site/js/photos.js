// Copias en WebP de las fotos que vienen con el sitio: site/media/480/, 960/, 1280/… (el número es el ancho).
// El navegador baja la que alcanza para el tamaño en que se ve y la densidad de la pantalla: una miniatura no necesita
// la foto completa. Se crean con «node scripts/photo-sizes.mjs». Las fotos subidas desde el panel no tienen copias y se usan tal cual;
// si en el panel se cambia una de estas, el servidor entrega la nueva también en lugar de sus copias.
export const PHOTO_WIDTHS = [480, 960, 1280];

// Foto → ancho de la original (site/media/<foto>.jpg). Tiene una copia por cada ancho menor que el suyo y una de su ancho.
export const SITE_PHOTOS = {
    field: 1400, forest: 1400, trail: 1400, biodiversity: 1400,
    'paisaje-manuel-antonio': 1920, 'paisaje-arenal': 1920, 'paisaje-playa-el-jobo': 1920,
    'paisaje-monteverde': 1920, 'paisaje-corcovado': 1920, 'paisaje-irazu': 1920,
    'gente-equipo': 1400, 'gente-campamento': 1400, 'gente-naturaleza': 1400, 'gente-jovenes': 1400, 'gente-docentes': 1400,
    'gente-cuaderno': 1400, 'gente-apuntes': 1400, 'gente-lupa': 1400, 'gente-binoculares': 1400, 'gente-mapa': 1400, 'gente-mirador': 1400, 'gente-limpieza': 1400, 'gente-voluntarios': 1400, 'gente-aprendizaje': 1400, 'gente-liderazgo': 1400, 'gente-rescate': 1400, 'gente-sendero': 1400, 'gente-estudiantes': 1400, 'gente-guias': 1400
};

// Qué se ve en cada foto de personas (español, inglés): lo leen los buscadores y los lectores de pantalla.
const PHOTO_ALT = {
    'gente-cuaderno': ['Persona anotando lo que observa en un cuaderno de campo', 'Person writing observations in a field notebook'],
    'gente-apuntes': ['Persona tomando apuntes al aire libre', 'Person taking notes outdoors'],
    'gente-lupa': ['Persona observando una planta con lupa', 'Person looking at a plant through a magnifying glass'],
    'gente-binoculares': ['Persona observando aves con binoculares en el bosque', 'Person birdwatching with binoculars in the forest'],
    'gente-mapa': ['Persona con mochila y mapa leyendo el paisaje', 'Person with a backpack and a map reading the landscape'],
    'gente-mirador': ['Persona mirando un bosque desde un mirador', 'Person looking over a forest from a viewpoint'],
    'gente-limpieza': ['Persona recogiendo basura en el bosque', 'Person picking up litter in the forest'],
    'gente-voluntarios': ['Dos personas voluntarias después de limpiar un campo', 'Two volunteers after cleaning up a field'],
    'gente-aprendizaje': ['Grupo de personas aprendiendo en el bosque', 'Group of people learning in the forest'],
    'gente-liderazgo': ['Grupo orientándose con mapa y binoculares', 'Group finding their way with a map and binoculars'],
    'gente-rescate': ['Equipo de rescate en montaña con botiquín', 'Mountain rescue team with a first aid kit'],
    'gente-sendero': ['Grupo caminando por un sendero con mochilas', 'Group walking along a trail with backpacks'],
    'gente-estudiantes': ['Tres jóvenes planeando su salida en el bosque', 'Three young adults planning their outing in the forest'],
    'gente-guias': ['Grupo con mochilas revisando un mapa en el bosque', 'Group with backpacks checking a map in the forest']
};
export const photoAlt = (name, lang) => PHOTO_ALT[name]?.[lang === 'es' ? 0 : 1] ?? '';

const hasCopies = (name) => Object.hasOwn(SITE_PHOTOS, name);
export const copyWidths = (name) => [...PHOTO_WIDTHS.filter((width) => width < SITE_PHOTOS[name]), SITE_PHOTOS[name]];
const url = (name, width) => `./media/${width ? `${width}/` : ''}${encodeURIComponent(name)}.${width ? 'webp' : 'jpg'}`;
export const srcset = (name) => copyWidths(name).map((width) => `${url(name, width)} ${width}w`).join(', ');

// Atributos de un <img>. `sizes` es el ancho que ocupa la foto en la página, como en HTML: '72px',
// '(max-width: 600px) 92vw, 460px'… Tiene que ser el ancho de verdad: si dice menos, la foto se estira y se ve borrosa.
export const photoAttrs = (name, sizes) => `src="${url(name)}"${hasCopies(name) ? ` srcset="${srcset(name)}" sizes="${sizes}"` : ''}`;

// Lo mismo para un <img> que ya está en la página.
export function showPhoto(image, name, sizes) {
    if (hasCopies(name)) { image.sizes = sizes; image.srcset = srcset(name); } else { image.removeAttribute('srcset'); image.removeAttribute('sizes'); }
    image.src = url(name);
}

// Miniatura para listas y tarjetas chicas del panel.
export const thumbUrl = (name) => url(name, hasCopies(name) && 480);

// Imagen que sale al compartir un enlace (og:image): 1200×630 y liviana, porque WhatsApp no muestra las de más de 600 KB.
// Las fotos subidas desde el panel van tal cual. Sin «./»: se escribe después de la dirección del sitio.
export const shareImage = (name) => `media/${hasCopies(name) ? 'compartir/' : ''}${name}.jpg`;

// Portada de un video (`poster` no admite varios tamaños): la copia más pequeña que alcanza. `box`: ancho del reproductor en px de CSS.
export const posterUrl = (name, box = innerWidth) => url(name, hasCopies(name) && (copyWidths(name).find((width) => width >= box * devicePixelRatio * 0.85) ?? SITE_PHOTOS[name]));
