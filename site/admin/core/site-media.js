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
    'images/cartago-grabado': [tr('Grabado del Valle Central', 'Central Valley engraving'), tr('Sello del inicio de sesión y del pasaporte de campo, y sección vacía del campus', 'Stamp on the sign-in page and in the field passport, and an empty campus section')],
    'images/pie-paisaje': [tr('Paisaje del pie de página', 'Footer landscape'), tr('Al final de todas las páginas', 'At the bottom of every page')],
    ...each(PLACES, (key, name) => [`images/paisaje-${key}`, [tr(`Paisaje: ${name}`, `Landscape: ${name}`), tr('Fotos que se alternan en el inicio. Va en pareja con su grabado: si cambias una, cambia los dos.', 'Rotating photos on the home page. It is paired with its engraving: if you change one, change both.')]]),
    ...each(PLACES, (key, name) => [`images/grabado-${key}`, [tr(`Grabado: ${name}`, `Engraving: ${name}`), tr('Sello del inicio de sesión y del pasaporte de campo, portada de un curso que aún no abre, «Escríbenos» y «Organizaciones», aula (al pie del temario y al terminar una clase) y secciones vacías del campus. Va en pareja con su paisaje: si cambias uno, cambia los dos.', 'Stamp on the sign-in page and in the field passport, the cover of a course that is not open yet, “Write to us” and “Organizations”, the classroom (below the outline and when a lesson ends) and empty campus sections. It is paired with its landscape: if you change one, change both.')]]),
    'images/grabado-flor': [tr('Grabado: flor de Solara', 'Engraving: Solara flower'), tr('Sello del pasaporte de campo', 'Stamp in the field passport')],
    'images/gente-equipo': [tr('Equipo junto a una carpa', 'Team next to a tent'), tr('Portada de «Organizaciones»', 'Top of the Organizations page'), true],
    'images/gente-campamento': [tr('Dos personas arman una carpa', 'Two people setting up a tent'), tr('«Organizaciones», tipos de organización', 'Organizations page, kinds of organization'), true],
    'images/gente-naturaleza': [tr('Grupo con binoculares', 'Group with binoculars'), tr('«Organizaciones», tipos de organización', 'Organizations page, kinds of organization'), true],
    'images/gente-jovenes': [tr('Grupo con guitarra', 'Group with a guitar'), tr('«Organizaciones», tipos de organización', 'Organizations page, kinds of organization'), true],
    'images/gente-docentes': [tr('Grupo con un mapa', 'Group with a map'), tr('«Organizaciones», tipos de organización', 'Organizations page, kinds of organization'), true],
    'images/gente-cuaderno': [tr('Persona con cuaderno en el bosque', 'Person with a notebook in the forest'), '', true],
    'images/gente-apuntes': [tr('Persona tomando apuntes', 'Person taking notes'), '', true],
    'images/gente-lupa': [tr('Persona con lupa', 'Person with a magnifying glass'), '', true],
    'images/gente-binoculares': [tr('Persona con binoculares', 'Person with binoculars'), '', true],
    'images/gente-mapa': [tr('Persona con mapa en un mirador', 'Person with a map at a viewpoint'), '', true],
    'images/gente-mirador': [tr('Persona en un mirador', 'Person at a viewpoint'), '', true],
    'images/gente-limpieza': [tr('Persona recoge basura en el bosque', 'Person picking up litter in the forest'), '', true],
    'images/gente-voluntarios': [tr('Dos personas con bolsas de basura', 'Two people with litter bags'), '', true],
    'images/gente-aprendizaje': [tr('Grupo conversa en el bosque', 'Group talking in the forest'), '', true],
    'images/gente-liderazgo': [tr('Grupo con mapa y binoculares', 'Group with a map and binoculars'), '', true],
    'images/gente-rescate': [tr('Equipo de rescate con botiquín', 'Rescue team with a first aid kit'), '', true],
    'images/gente-sendero': [tr('Grupo en un sendero', 'Group on a trail'), '', true],
    'images/gente-estudiantes': [tr('Tres personas en el bosque', 'Three people in the forest'), '', true],
    'images/gente-guias': [tr('Grupo revisa un mapa en el bosque', 'Group checking a map in the forest'), '', true],
    'images/equipo-1': [tr('Retrato: Hannah Reed', 'Portrait: Hannah Reed'), tr('Persona de ejemplo «Hannah Reed», en «Organizaciones» y en «Cómo funciona» de la portada', 'Sample person “Hannah Reed”, on the Organizations page and in “How it works” on the home page'), true],
    'images/equipo-2': [tr('Retrato: Ryan Anderson', 'Portrait: Ryan Anderson'), tr('Persona de ejemplo «Ryan Anderson», en «Organizaciones» y en «Cómo funciona» de la portada', 'Sample person “Ryan Anderson”, on the Organizations page and in “How it works” on the home page'), true],
    'images/equipo-3': [tr('Retrato: Daniel Parker', 'Portrait: Daniel Parker'), tr('Persona de ejemplo «Daniel Parker», en «Organizaciones»', 'Sample person “Daniel Parker”, on the Organizations page'), true],
    'images/equipo-4': [tr('Retrato: Tyler Richardson', 'Portrait: Tyler Richardson'), tr('Persona de ejemplo «Tyler Richardson», en «Organizaciones»', 'Sample person “Tyler Richardson”, on the Organizations page'), true],
    'images/equipo-5': [tr('Retrato: Olivia Carter', 'Portrait: Olivia Carter'), tr('Persona de ejemplo «Olivia Carter», en «Organizaciones»', 'Sample person “Olivia Carter”, on the Organizations page'), true],
    'images/equipo-6': [tr('Retrato: James Mitchell', 'Portrait: James Mitchell'), tr('Persona de ejemplo «James Mitchell», en «Organizaciones»', 'Sample person “James Mitchell”, on the Organizations page'), true],
    'images/equipo-7': [tr('Retrato: Michael Bennett', 'Portrait: Michael Bennett'), tr('Persona de ejemplo «Michael Bennett», en «Organizaciones»', 'Sample person “Michael Bennett”, on the Organizations page'), true],
    'images/equipo-8': [tr('Retrato: Sarah Collins', 'Portrait: Sarah Collins'), tr('Persona de ejemplo «Sarah Collins», en «Organizaciones» y en «Cómo funciona» de la portada', 'Sample person “Sarah Collins”, on the Organizations page and in “How it works” on the home page'), true],
    'images/equipo-9': [tr('Retrato: Emily Foster', 'Portrait: Emily Foster'), tr('Persona de ejemplo «Emily Foster», en «Organizaciones»', 'Sample person “Emily Foster”, on the Organizations page'), true],
    'images/equipo-10': [tr('Retrato: Lauren Brooks', 'Portrait: Lauren Brooks'), tr('Persona de ejemplo «Lauren Brooks», en «Organizaciones»', 'Sample person “Lauren Brooks”, on the Organizations page'), true],
    'images/equipo-11': [tr('Retrato: Christopher Hayes', 'Portrait: Christopher Hayes'), tr('Persona de ejemplo «Christopher Hayes», en «Organizaciones»', 'Sample person “Christopher Hayes”, on the Organizations page'), true],
    'images/equipo-12': [tr('Retrato: Megan Sullivan', 'Portrait: Megan Sullivan'), tr('Persona de ejemplo «Megan Sullivan», en «Organizaciones»', 'Sample person “Megan Sullivan”, on the Organizations page'), true],
    'images/equipo-13': [tr('Retrato: Andrew Cooper', 'Portrait: Andrew Cooper'), tr('Persona de ejemplo «Andrew Cooper», en «Organizaciones»', 'Sample person “Andrew Cooper”, on the Organizations page'), true],
    'images/equipo-14': [tr('Retrato: Jessica Morgan', 'Portrait: Jessica Morgan'), tr('Persona de ejemplo «Jessica Morgan», en «Organizaciones» y en «Cómo funciona» de la portada', 'Sample person “Jessica Morgan”, on the Organizations page and in “How it works” on the home page'), true],
    'images/equipo-15': [tr('Retrato: Matthew Walker', 'Portrait: Matthew Walker'), tr('Persona de ejemplo «Matthew Walker», en «Organizaciones»', 'Sample person “Matthew Walker”, on the Organizations page'), true],
    'images/equipo-16': [tr('Retrato: Benjamin Scott', 'Portrait: Benjamin Scott'), tr('Persona de ejemplo «Benjamin Scott», en «Organizaciones»', 'Sample person “Benjamin Scott”, on the Organizations page'), true],
    'images/equipo-17': [tr('Retrato: Ashley Thompson', 'Portrait: Ashley Thompson'), tr('Persona de ejemplo «Ashley Thompson», en «Organizaciones»', 'Sample person “Ashley Thompson”, on the Organizations page'), true],
    'images/equipo-18': [tr('Retrato: Nathan Miller', 'Portrait: Nathan Miller'), tr('Persona de ejemplo «Nathan Miller», en «Organizaciones»', 'Sample person “Nathan Miller”, on the Organizations page'), true],
    'images/equipo-19': [tr('Retrato: Rachel Peterson', 'Portrait: Rachel Peterson'), tr('Persona de ejemplo «Rachel Peterson», en «Organizaciones»', 'Sample person “Rachel Peterson”, on the Organizations page'), true],
    'images/equipo-20': [tr('Retrato: Jonathan Davis', 'Portrait: Jonathan Davis'), tr('Persona de ejemplo «Jonathan Davis», en «Organizaciones»', 'Sample person “Jonathan Davis”, on the Organizations page'), true],
    'images/equipo-21': [tr('Retrato: Elizabeth Turner', 'Portrait: Elizabeth Turner'), tr('Persona de ejemplo «Elizabeth Turner», en «Organizaciones»', 'Sample person “Elizabeth Turner”, on the Organizations page'), true],
    'images/equipo-22': [tr('Retrato: Brandon Wilson', 'Portrait: Brandon Wilson'), tr('Persona de ejemplo «Brandon Wilson», en «Organizaciones»', 'Sample person “Brandon Wilson”, on the Organizations page'), true],
    'images/equipo-23': [tr('Retrato: Katherine Moore', 'Portrait: Katherine Moore'), tr('Persona de ejemplo «Katherine Moore», en «Organizaciones» y en «Cómo funciona» de la portada', 'Sample person “Katherine Moore”, on the Organizations page and in “How it works” on the home page'), true],
    'images/equipo-24': [tr('Retrato: Ethan Brooks', 'Portrait: Ethan Brooks'), tr('Persona de ejemplo «Ethan Brooks», en «Organizaciones»', 'Sample person “Ethan Brooks”, on the Organizations page'), true],
    'images/equipo-25': [tr('Retrato: Samantha Lewis', 'Portrait: Samantha Lewis'), tr('Persona de ejemplo «Samantha Lewis», en «Organizaciones»', 'Sample person “Samantha Lewis”, on the Organizations page'), true],
    'images/equipo-26': [tr('Retrato: Nicholas Ward', 'Portrait: Nicholas Ward'), tr('Persona de ejemplo «Nicholas Ward», en «Organizaciones»', 'Sample person “Nicholas Ward”, on the Organizations page'), true],
    'images/equipo-27': [tr('Retrato: Victoria James', 'Portrait: Victoria James'), tr('Persona de ejemplo «Victoria James», en «Organizaciones»', 'Sample person “Victoria James”, on the Organizations page'), true],
    'images/equipo-28': [tr('Retrato: Alexander Price', 'Portrait: Alexander Price'), tr('Persona de ejemplo «Alexander Price», en «Organizaciones»', 'Sample person “Alexander Price”, on the Organizations page'), true],
    'images/equipo-29': [tr('Retrato: Grace Phillips', 'Portrait: Grace Phillips'), tr('Persona de ejemplo «Grace Phillips», en «Organizaciones»', 'Sample person “Grace Phillips”, on the Organizations page'), true],
    'images/equipo-30': [tr('Retrato: Jason Coleman', 'Portrait: Jason Coleman'), tr('Persona de ejemplo «Jason Coleman», en «Organizaciones»', 'Sample person “Jason Coleman”, on the Organizations page'), true],
    'logos/solara-flor': [tr('Flor de Solara', 'Solara flower'), tr('Arriba y al pie de todas las páginas', 'At the top and bottom of every page')],
    'logos/oportunidad-carrera': [tr('Ícono «Experiencia práctica»', 'Icon: Practical experience'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    'logos/oportunidad-equipo': [tr('Ícono «Capacita a tu equipo»', 'Icon: Train your team'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    'logos/oportunidad-juego': [tr('Ícono «Aprende jugando»', 'Icon: Learn through play'), tr('Lista de experiencias del inicio', 'List of experiences on the home page')],
    ...each(SHAPES, (key, name) => [`logos/icono-${key}`, [tr(`Ícono de escuela: ${name}`, `School icon: ${name}`), '']])
};
const entry = (key) => SITE_MEDIA[key.replace(/\.[^.]+$/, '')];

// Carpetas en las que el servidor ordena esos archivos (server/src/config/siteMedia.js): [nombre guardado, en inglés].
// Las demás se llaman como las escribió el equipo.
export const SITE_FOLDERS = {
    home: ['Portada del sitio', 'Site home page'], courses: ['Portadas de cursos', 'Course covers'], footer: ['Pie de página', 'Footer'], landscapes: ['Paisajes de Costa Rica', 'Costa Rican landscapes'],
    signIn: ['Grabados del inicio de sesión', 'Sign-in page engravings'], people: ['Personas', 'People'], brand: ['Marca', 'Brand'], homeIcons: ['Íconos de la portada', 'Home page icons'], schoolIcons: ['Íconos de escuelas', 'School icons']
};
// Nombre de una carpeta para mostrar, en el idioma del panel. En la dirección y al guardar va siempre el nombre guardado.
export function folderLabel(name) {
    const names = Object.values(SITE_FOLDERS).find(([saved]) => saved === name);
    return names ? tr(...names) : name;
}
// Los nombres con los que se lee una carpeta: el suyo o, si es del sitio, los de los dos idiomas.
export const folderNames = (name) => Object.values(SITE_FOLDERS).find((pair) => pair.includes(name)) ?? [name];

// Fotos del sitio que se ofrecen como portada aunque no se pueda leer la lista de archivos.
export const SITE_COVERS = ['biodiversity', 'field', 'forest', 'trail', ...Object.keys(PLACES).map((key) => `paisaje-${key}`), ...Object.keys(SITE_MEDIA).filter((key) => key.startsWith('images/gente-')).map((key) => key.slice(7))];

// `replaced`: se cambió por otra foto, así que el nombre que describe la original ya no vale.
export const siteTitle = (key, replaced = false) => { const [title, , describes] = entry(key) ?? ['']; return replaced && describes ? '' : title; };
export const sitePlace = (key) => entry(key)?.[1] ?? '';
// Miniatura de un archivo. Las fotos del sitio tienen una copia liviana; las demás (y las del sitio que se reemplazaron) van
// con su fecha, para que el navegador no muestre la anterior.
export const mediaThumb = (item) => (item.section === 'image' && item.site && !item.replaced ? thumbUrl(item.key.slice(7, -4)) : `.${item.url}?v=${encodeURIComponent(item.created_at ?? '')}`);

// Nombre de una imagen en las listas para elegir portada.
export const imageLabel = (name) => siteTitle(`images/${name}.jpg`) || name;
