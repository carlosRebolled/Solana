// Copias en WebP de las fotos que vienen con el sitio: site/media/480/, 960/, 1280/… (el número es el ancho).
// El navegador baja la que alcanza para el tamaño en que se ve y la densidad de la pantalla: una miniatura no necesita
// la foto completa. Se crean con «node scripts/photo-sizes.mjs». Las fotos subidas desde el panel no tienen copias y se usan tal cual;
// si en el panel se cambia una de estas, el servidor entrega la nueva también en lugar de sus copias.
export const PHOTO_WIDTHS = [480, 960, 1280];

// Foto → ancho de la original (site/media/<foto>.jpg). Tiene una copia por cada ancho menor que el suyo y una de su ancho.
export const SITE_PHOTOS = {
    field: 1400, forest: 1400, trail: 1400, biodiversity: 1400,
    'paisaje-manuel-antonio': 1920, 'paisaje-arenal': 1920, 'paisaje-playa-el-jobo': 1920,
    'paisaje-monteverde': 1920, 'paisaje-corcovado': 1920, 'paisaje-irazu': 1920
};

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
