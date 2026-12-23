// Dónde se usa cada imagen del panel: portadas de cursos, escuelas y artículos, imágenes puestas dentro de un artículo e íconos
// de escuelas. Una sola regla: la usan el servidor (para mostrarlo y para no borrar algo en uso) y la versión de demostración.

// Una línea «[imagen: nombre]» o «[image: nombre | pie de foto]», igual que IMAGE en posts.js.
const MARK = /^[ \t]*\[(?:imagen|image):[ \t]*([a-z0-9]+(?:-[a-z0-9]+)*)[ \t]*(?:\|.*)?\][ \t]*\r?$/gim;
export const imagesInText = (text) => [...String(text ?? '').matchAll(MARK)].map(([, name]) => name.toLowerCase());

// Filas tal como salen de la base: cursos (image), escuelas (image, shape) y artículos (image, body_es, body_en). Devuelve
// [{ kind, id, title, title_en, image }] o, para el ícono de una escuela, [{ kind: 'icon', id, title, title_en, logo }].
export function mediaUses({ courses = [], schools = [], posts = [] }) {
    const cover = (kind) => ({ id, title_es: title, title_en, image }) => ({ kind, id, title, title_en, image });
    return [
        ...courses.map(cover('course')), ...schools.map(cover('school')), ...posts.map(cover('post')),
        ...posts.flatMap(({ id, title_es: title, title_en, body_es, body_en }) => [...new Set([...imagesInText(body_es), ...imagesInText(body_en)])].map((image) => ({ kind: 'body', id, title, title_en, image }))),
        ...schools.filter(({ shape }) => String(shape ?? '').startsWith('logo:')).map(({ id, title_es: title, title_en, shape }) => ({ kind: 'icon', id, title, title_en, logo: shape.slice(5) }))
    ];
}

// Los usos de un archivo, por su clave («images/bosque.jpg», «logos/solara.png»). Un logo también vale de portada si no hay
// una imagen con su mismo nombre: `hasImage(nombre)` lo dice.
export function usesOf(key, uses, hasImage = () => false) {
    const file = key.slice(key.indexOf('/') + 1);
    const name = file.replace(/\.[^.]+$/, '');
    if (key.startsWith('images/')) return uses.filter((use) => use.image === name);
    if (key.startsWith('logos/')) return uses.filter((use) => use.logo === file || (use.image === name && !hasImage(name)));
    return [];
}
