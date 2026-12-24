import { thumbUrl } from '../../js/photos.js';
import { tr } from './language.js';

// Nombre para personas de cada imagen y logo que viene con el sitio, y en qué parte de las páginas se ve.
// Las portadas que se eligen en el panel no van aquí: esas las dice `uses` (site/js/media-uses.js).
const PLACES = { 'manuel-antonio': 'Manuel Antonio', arenal: tr('volcán Arenal', 'Arenal Volcano'), 'playa-el-jobo': tr('playa El Jobo', 'El Jobo Beach'), monteverde: 'Monteverde', corcovado: 'Corcovado', irazu: tr('volcán Irazú', 'Irazú Volcano') };
const SHAPES = { brujula: tr('brújula', 'compass'), hoja: tr('hoja', 'leaf'), montana: tr('montaña', 'mountain'), sol: tr('sol', 'sun'), personas: tr('personas', 'people'), carpa: tr('carpa', 'tent') };
const each = (names, make) => Object.fromEntries(Object.entries(names).map(([key, name]) => make(key, name)));

// Clave sin extensión (un logo la puede cambiar al reemplazarlo) → [nombre, dónde se ve, si el nombre describe la foto original].
const SITE_MEDIA = {
    'images/field': [tr('Portada del sitio', 'Site cover'), tr('Foto grande del inicio', 'Large photo on the home page')],
    'images/forest': [tr('Selva con neblina', 'Misty rainforest'), tr('Muestra del campus, en el inicio', 'Campus preview on the home page'), true],
    'images/trail': [tr('Quebrada entre helechos', 'Stream among ferns'), '', true],
    'images/biodiversity': [tr('Bosque con musgo', 'Mossy forest'), '', true],
    'images/cartago-grabado': [tr('Grabado de Cartago', 'Cartago engraving'), tr('Sello del inicio de sesión y del pasaporte de campo, y sección vacía del campus', 'Stamp on the sign-in page and in the field passport, and an empty campus section')],
    'images/pie-paisaje': [tr('Paisaje del pie de página', 'Footer landscape'), tr('Al final de todas las páginas', 'At the bottom of every page')],
    ...each(PLACES, (key, name) => [`images/paisaje-${key}`, [tr(`Paisaje: ${name}`, `Landscape: ${name}`), tr('Fotos que se alternan en el inicio y página «Practica». Va en pareja con su grabado: si cambias una, cambia los dos.', 'Rotating photos on the home page, and the Practice page. It is paired with its engraving: if you change one, change both.')]]),
    ...each(PLACES, (key, name) => [`images/grabado-${key}`, [tr(`Grabado: ${name}`, `Engraving: ${name}`), tr('Sello del inicio de sesión y del pasaporte de campo, página «Practica», portada de un curso que aún no abre, aula (al pie del temario y al terminar una clase) y secciones vacías del campus. Va en pareja con su paisaje: si cambias uno, cambia los dos.', 'Stamp on the sign-in page and in the field passport, the Practice page, the cover of a course that is not open yet, the classroom (below the outline and when a lesson ends) and empty campus sections. It is paired with its landscape: if you change one, change both.')]]),
    'images/grabado-flor': [tr('Grabado: flor de Solara', 'Engraving: Solara flower'), tr('Sello del pasaporte de campo', 'Stamp in the field passport')],
    'logos/solara-flor': [tr('Flor de Solara', 'Solara flower'), tr('Arriba y al pie de todas las páginas', 'At the top and bottom of every page')],
    'logos/oportunidad-carrera': [tr('Ícono «Experiencia práctica»', 'Icon: Practical experience'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    'logos/oportunidad-equipo': [tr('Ícono «Capacita a tu equipo»', 'Icon: Train your team'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    'logos/oportunidad-juego': [tr('Ícono «Aprende haciendo»', 'Icon: Learn by doing'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    ...each(SHAPES, (key, name) => [`logos/icono-${key}`, [tr(`Ícono de escuela: ${name}`, `School icon: ${name}`), '']])
};
const entry = (key) => SITE_MEDIA[key.replace(/\.[^.]+$/, '')];

// Carpetas en las que el servidor ordena esos archivos (server/src/config/siteMedia.js): [nombre guardado, en inglés].
// Las demás se llaman como las escribió el equipo.
export const SITE_FOLDERS = {
    home: ['Portada del sitio', 'Site home page'], courses: ['Portadas de cursos', 'Course covers'], footer: ['Pie de página', 'Footer'], landscapes: ['Paisajes de Costa Rica', 'Costa Rican landscapes'],
    signIn: ['Grabados del inicio de sesión', 'Sign-in page engravings'], brand: ['Marca', 'Brand'], homeIcons: ['Íconos de la portada', 'Home page icons'], schoolIcons: ['Íconos de escuelas', 'School icons']
};
// Nombre de una carpeta para mostrar, en el idioma del panel. En la dirección y al guardar va siempre el nombre guardado.
export function folderLabel(name) {
    const names = Object.values(SITE_FOLDERS).find(([saved]) => saved === name);
    return names ? tr(...names) : name;
}
// Los nombres con los que se lee una carpeta: el suyo o, si es del sitio, los de los dos idiomas.
export const folderNames = (name) => Object.values(SITE_FOLDERS).find((pair) => pair.includes(name)) ?? [name];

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
