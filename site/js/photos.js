// Copias livianas de las fotos que vienen con el sitio: site/media/480/, 960/ y 1280/ (el número es el ancho).
// El navegador baja la que alcanza para el tamaño en que se ve: una miniatura no necesita la foto completa.
// Se crean con «node scripts/photo-sizes.mjs». Las fotos subidas desde el panel no tienen copias y se usan tal cual;
// si en el panel se cambia una de estas, el servidor entrega la nueva también en lugar de sus copias.
export const PHOTO_WIDTHS = [480, 960, 1280];

// Foto → ancho de la original (site/media/<foto>.jpg). Tiene una copia por cada ancho menor que el suyo.
export const SITE_PHOTOS = {
    field: 1400, forest: 1067, trail: 1067, biodiversity: 1400,
    'paisaje-manuel-antonio': 1600, 'paisaje-arenal': 1600, 'paisaje-playa-el-jobo': 1600,
    'paisaje-monteverde': 1600, 'paisaje-corcovado': 1600, 'paisaje-irazu': 1600
};

const hasCopies = (name) => Object.hasOwn(SITE_PHOTOS, name);
export const copyWidths = (name) => PHOTO_WIDTHS.filter((width) => width < SITE_PHOTOS[name]);
const url = (name, width) => `./media/${width ? `${width}/` : ''}${encodeURIComponent(name)}.jpg`;
export const srcset = (name) => [...copyWidths(name).map((width) => `${url(name, width)} ${width}w`), `${url(name)} ${SITE_PHOTOS[name]}w`].join(', ');

// Atributos de un <img>. `sizes` es el ancho que ocupa la foto en la página, como en HTML: '72px',
// '(max-width: 600px) 80vw, 360px'… En celulares va un poco menos de lo real (80vw en vez de 90): en una
// pantalla ×3 la diferencia no se nota y se baja una copia en vez de la original.
export const photoAttrs = (name, sizes) => `src="${url(name)}"${hasCopies(name) ? ` srcset="${srcset(name)}" sizes="${sizes}"` : ''}`;

// Lo mismo para un <img> que ya está en la página.
export function showPhoto(image, name, sizes) {
    if (hasCopies(name)) { image.sizes = sizes; image.srcset = srcset(name); } else { image.removeAttribute('srcset'); image.removeAttribute('sizes'); }
    image.src = url(name);
}

// Portada de un video (`poster` no admite varios tamaños): la copia más pequeña que alcanza para esta pantalla.
export const posterUrl = (name) => url(name, hasCopies(name) && copyWidths(name).find((width) => width >= Math.min(innerWidth, 1100) * devicePixelRatio * 0.85));
