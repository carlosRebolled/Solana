import { thumbUrl } from '../../js/photos.js';

// Nombre para personas de cada imagen y logo que viene con el sitio, y en qué parte de las páginas se ve.
// Las portadas que se eligen en el panel no van aquí: esas las dice `uses` (site/js/media-uses.js).
const PLACES = { 'manuel-antonio': 'Manuel Antonio', arenal: 'volcán Arenal', 'playa-el-jobo': 'playa El Jobo', monteverde: 'Monteverde', corcovado: 'Corcovado', irazu: 'volcán Irazú' };
const SHAPES = { brujula: 'brújula', hoja: 'hoja', montana: 'montaña', sol: 'sol', personas: 'personas', carpa: 'carpa' };
const each = (names, make) => Object.fromEntries(Object.entries(names).map(([key, name]) => make(key, name)));

// Clave sin extensión (un logo la puede cambiar al reemplazarlo) → [nombre, dónde se ve, si el nombre describe la foto original].
const SITE_MEDIA = {
    'images/field': ['Portada del sitio', 'Foto grande del inicio'],
    'images/forest': ['Selva con neblina', 'Muestra del campus, en el inicio', true],
    'images/trail': ['Quebrada entre helechos', '', true],
    'images/biodiversity': ['Bosque con musgo', '', true],
    'images/cartago-grabado': ['Grabado de Cartago', 'Sello del inicio de sesión'],
    'images/pie-paisaje': ['Paisaje del pie de página', 'Al final de todas las páginas'],
    ...each(PLACES, (key, name) => [`images/paisaje-${key}`, [`Paisaje: ${name}`, 'Fotos que se alternan en el inicio']]),
    ...each(PLACES, (key, name) => [`images/grabado-${key}`, [`Grabado: ${name}`, 'Sello del inicio de sesión']]),
    'logos/solara-flor': ['Flor de Solara', 'Arriba y al pie de todas las páginas'],
    'logos/oportunidad-carrera': ['Ícono «Experiencia práctica»', 'Lista de experiencias del inicio'],
    'logos/oportunidad-equipo': ['Ícono «Capacita a tu equipo»', 'Lista de experiencias del inicio'],
    'logos/oportunidad-juego': ['Ícono «Aprende haciendo»', 'Lista de experiencias del inicio'],
    ...each(SHAPES, (key, name) => [`logos/icono-${key}`, [`Ícono de escuela: ${name}`, '']])
};
const entry = (key) => SITE_MEDIA[key.replace(/\.[^.]+$/, '')];

// Fotos del sitio que se ofrecen como portada aunque no se pueda leer la lista de archivos.
export const SITE_COVERS = ['biodiversity', 'field', 'forest', 'trail', ...Object.keys(PLACES).map((key) => `paisaje-${key}`)];

// `replaced`: se cambió por otra foto, así que el nombre que describe la original ya no vale.
export const siteTitle = (key, replaced = false) => { const [title, , describes] = entry(key) ?? ['']; return replaced && describes ? '' : title; };
export const sitePlace = (key) => entry(key)?.[1] ?? '';
// Miniatura de un archivo. Las fotos del sitio tienen una copia liviana; las demás (y las del sitio que se reemplazaron) van
// con su fecha, para que el navegador no muestre la anterior.
export const mediaThumb = (item) => (item.section === 'image' && item.site && !item.replaced ? thumbUrl(item.key.slice(7, -4)) : `.${item.url}?v=${encodeURIComponent(item.created_at ?? '')}`);

// Nombre de una imagen en las listas para elegir portada.
export const imageLabel = (name) => siteTitle(`images/${name}.jpg`) || name;
