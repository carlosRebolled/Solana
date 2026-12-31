// Las direcciones del sitio, en inglés. Aquí está la lista de las que antes eran en español, para que los enlaces de correos, avisos
// y páginas guardadas sigan sirviendo: al abrir uno, la barra pasa a la dirección nueva. Dentro del código las secciones conservan su
// nombre de siempre («organizaciones», «cursos»…): `campusRead` y `adminRead` llevan de la dirección a ese nombre, y `campusAddress` y
// `adminAddress`, al revés. Una dirección que ya está en inglés sale igual.
const flip = (map) => Object.fromEntries(Object.entries(map).map(([old, name]) => [name, old]));

/** Página de antes → página de ahora, sin «.html». */
export const PAGES = {
    organizaciones: 'organizations', catalogo: 'catalog', curso: 'course', certificado: 'certificate', pago: 'checkout', articulo: 'article',
    clase: 'lesson', condiciones: 'terms', privacidad: 'privacy'
};
/** Partes de una página pública y del acceso: login.html#crear, index.html#preguntas… */
const PLACES = {
    'como-funciona': 'how-it-works', experiencias: 'experiences', 'para-quien': 'who-its-for', preguntas: 'questions', relacionados: 'related', testimonios: 'testimonials',
    articulos: 'articles', escribenos: 'write-to-us', beca: 'scholarship', cursos: 'courses', crear: 'sign-up', recuperar: 'reset-password', completar: 'complete-profile'
};
/** Secciones del campus. */
const VIEWS = {
    inicio: 'home', cursos: 'courses', curso: 'course', progreso: 'progress', certificados: 'certificates', favoritos: 'favorites', perfil: 'profile', creditos: 'credits',
    catalogo: 'catalog', pagos: 'billing', notificaciones: 'notifications', calendario: 'calendar', historial: 'record', pasaporte: 'passport', materiales: 'materials',
    notas: 'notes', salidas: 'outings', tareas: 'assignments', tarea: 'assignment', organizacion: 'organization', estudiantes: 'students', calificaciones: 'grades',
    asignaciones: 'assign', fechas: 'lesson-calendar', informe: 'report', preparacion: 'checklist', asesoria: 'advice', puestos: 'positions', plan: 'year-plan', manuales: 'handbooks', competencias: 'skills', avisos: 'team-notices', mensajes: 'team-chat', ideas: 'ideas', diplomas: 'team-certificates'
};
/** Lo que va después de la sección: #chat/curso/campo, #salidas/nueva… */
const INSIDE = { chat: { curso: 'course', clase: 'lesson', pedido: 'order', llamada: 'call' }, salidas: { nueva: 'new', cuaderno: 'notebook' }, creditos: { invitar: 'invite' }, tareas: { todos: 'all' } };
/** Parámetros de las páginas públicas. */
const PARAMS = {
    curso: 'course', clase: 'lesson', escuela: 'school', ruta: 'path', nivel: 'level', previa: 'preview', volver: 'next', aviso: 'notice', restablecer: 'reset',
    favoritos: 'favorites', muestra: 'sample', baja: 'unsubscribe'
};
const NOTICES = { clave: 'password', invitacion: 'referral' };

/** Secciones del panel. */
const SECTIONS = {
    panel: 'overview', tareas: 'tasks', cursos: 'courses', entregas: 'submissions', escuelas: 'schools', archivos: 'media', personas: 'people', interesados: 'waitlist',
    llamadas: 'calls', notificaciones: 'notifications', mensajes: 'messages', correos: 'emails', pedidos: 'orders', cupones: 'coupons', organizaciones: 'organizations',
    convenios: 'agreements', textos: 'texts', ajustes: 'settings', registro: 'activity'
};
const PARTS = { tareas: 'assignments', estudiantes: 'students', nueva: 'new' }; // #/cursos/<curso>/tareas/nueva
const FILTERS = {
    estado: 'status', ver: 'view', seccion: 'section', nuevo: 'new', editar: 'edit', abrir: 'open', curso: 'course', escuela: 'school', nivel: 'level', falta: 'missing',
    orden: 'sort', tipo: 'type', carpeta: 'folder', uso: 'use', origen: 'origin', tema: 'topic', autor: 'author', fecha: 'date', desde: 'from', hasta: 'to', medio: 'method',
    cupon: 'coupon', nota: 'note', rol: 'role', acceso: 'access', pais: 'country', novedades: 'news', idioma: 'language', respuesta: 'reply', mensaje: 'message', para: 'for',
    persona: 'person', programada: 'scheduled', parte: 'part', dias: 'days', avance: 'progress', avisar: 'notify', pagina: 'on-page', mes: 'month', de: 'sender', tarea: 'assignment', etapa: 'stage'
};
/** Valores fijos de esos filtros. Los que vienen de los datos (un curso, una persona, una carpeta) no cambian. */
const VALUES = {
    todas: 'all', todos: 'everything', administracion: 'administrators', organizaciones: 'organizations', datos: 'personal-data', publicadas: 'on-home', retiradas: 'hidden', privadas: 'private',
    'sin-responder': 'unanswered', abiertas: 'open', cerradas: 'closed', 'por-avisar': 'to-notify', avisados: 'notified', compraron: 'enrolled', devueltas: 'returned', calificadas: 'graded',
    'sin-empezar': 'not-started', avanzando: 'in-progress', detenidos: 'stalled', terminaron: 'finished', cambiados: 'changed', opiniones: 'reviews', testimonios: 'testimonials', preguntas: 'questions',
    programas: 'programs', boletin: 'newsletter', proximas: 'upcoming', pasadas: 'past', horario: 'hours', equipo: 'team', hechas: 'done', enviadas: 'sent', programadas: 'planned', automaticas: 'automatic', mias: 'mine', activas: 'in-inbox',
    portada: 'cover', textos: 'texts', publicacion: 'publishing', clases: 'lessons', tareas: 'assignments', pagos: 'payments', creditos: 'credits', contacto: 'contact', acceso: 'access', descuentos: 'discounts', precio: 'price', ingles: 'translation',
    encuestas: 'surveys', interesadas: 'prospects', metas: 'goals', fuentes: 'sources', rendimiento: 'performance', algo: 'any', ninguno: 'none', fecha: 'expired-date', yo: 'me', si: 'yes', imagenes: 'images', subidos: 'uploaded', reemplazados: 'replaced', sitio: 'site', recientes: 'newest-first', antiguos: 'oldest-first',
    nombre: 'a-z', peso: 'largest-first', curso: 'course', persona: 'person', estudiantes: 'most-students', cambio: 'last-change', titulo: 'by-title', respuestas: 'replies', otros: 'others'
};
const FIXED = new Set(['estado', 'ver', 'seccion', 'falta', 'orden', 'tipo', 'uso', 'origen', 'autor', 'respuesta', 'avance', 'nivel', 'pagina', 'para'].flatMap((name) => [name, FILTERS[name]]));

const place = (hash) => (hash.length > 1 ? `#${swap(PLACES, hash.slice(1)).replace(/^punto-(\d+)$/, 'section-$1')}` : hash);
const swap = (map, word) => (Object.hasOwn(map, word) ? map[word] : word);
const query = (text, keys, value) => text.split('&').map((pair) => {
    const [key, ...rest] = pair.split('=');
    return [swap(keys, key), ...(rest.length ? [value(key, rest.join('='))] : [])].join('=');
}).join('&');

function campus(hash, views, inside) {
    const [view, next, ...rest] = hash.replace(/^#/, '').split('/');
    const own = inside[view];
    return `#${[swap(views, view), ...(next === undefined ? [] : [own ? swap(own, next) : next]), ...rest].join('/')}`;
}
const INSIDE_READ = Object.fromEntries(Object.entries(INSIDE).map(([view, words]) => [swap(VIEWS, view), flip(words)]));
/** '#cursos' → '#courses'. */
export const campusAddress = (hash) => (hash.length > 1 ? campus(hash, VIEWS, INSIDE) : hash);
/** '#courses' → '#cursos', el nombre de la sección en el código. */
export const campusRead = (hash) => (hash.length > 1 ? campus(hash, flip(VIEWS), INSIDE_READ) : hash);

function panel(hash, sections, parts, filters, values, pages) {
    const at = hash.indexOf('?');
    const [path, text] = at < 0 ? [hash] : [hash.slice(0, at), hash.slice(at + 1)];
    const [section, id, ...rest] = path.replace(/^#\/?/, '').split('/');
    const words = [swap(sections, section), ...(id === undefined ? [] : [id]), ...rest.map((word) => swap(parts, word))];
    return `#/${words.join('/')}${text ? `?${query(text, filters, (key, value) => (FIXED.has(key) ? swap(values, ['pagina', 'on-page'].includes(key) ? swap(pages, value) : value) : value))}` : ''}`;
}
/** '#/organizaciones?estado=todas' → '#/organizations?status=all'. */
export const adminAddress = (hash) => (hash.length > 1 ? panel(hash, SECTIONS, PARTS, FILTERS, VALUES, PAGES) : hash);
export const adminRead = (hash) => (hash.length > 1 ? panel(hash, flip(SECTIONS), flip(PARTS), flip(FILTERS), flip(VALUES), flip(PAGES)) : hash);

/** Un valor fijo de un filtro como va en la dirección: ('estado', 'abiertas') → 'open'. */
export const adminValue = (name, value) => (FIXED.has(name) ? swap(VALUES, value) : value);

/** Los parámetros de una página pública ('?curso=campo' → '?course=campo'). Los de campañas y los que no son del sitio no cambian. */
export function searchAddress(search) {
    if (search.length < 2) return search;
    return `?${query(search.slice(1), PARAMS, (key, value) => (['aviso', 'notice'].includes(key) ? swap(NOTICES, value) : key === 'volver' || key === 'next' ? encodeURIComponent(linkAddress(decode(value))) : value))}`;
}
const decode = (text) => { try { return decodeURIComponent(text.replace(/\+/g, ' ')); } catch { return text; } };

/** Un enlace guardado antes del cambio ('./campus.html#cursos', './organizaciones.html') como se escribe ahora. Los de otros sitios salen igual. */
export function linkAddress(link) {
    if (!link) return link;
    const parts = /^((?:\.{0,2}\/)*)([a-z0-9/-]*?)(\.html)?(\?[^#]*)?(#.*)?$/i.exec(link);
    if (!parts) return link;
    const [, base, page, ext = '', search = '', hash = ''] = parts;
    const spot = page === 'admin' || hash.startsWith('#/') ? adminAddress(hash) : page === 'campus' || (!page && !base) ? campusAddress(hash) : place(hash);
    return `${base}${swap(PAGES, page)}${ext}${searchAddress(search)}${hash ? spot : ''}`;
}

/** La página de antes, en la barra ('/organizaciones' o '/organizaciones.html') → la de ahora; null si no cambió. */
export function movedPage(pathname) {
    const [, folder, page, ext = ''] = /^(.*\/)([a-z]+)(\.html)?$/.exec(pathname) ?? [];
    return page && Object.hasOwn(PAGES, page) ? `${folder}${PAGES[page]}${ext}` : null;
}

// Al abrir la página, y con cada enlace viejo que se toque adentro, la barra queda con la dirección nueva antes de que nadie la lea.
function renew() {
    const name = location.pathname.split('/').pop().replace(/\.html$/, '');
    const { hash } = location;
    const now = name === 'admin' ? adminAddress(hash) : name === 'campus' ? campusAddress(hash) : place(hash);
    const search = name === 'admin' ? location.search : searchAddress(location.search);
    if (now !== hash || search !== location.search) history.replaceState(history.state, '', `${location.pathname}${search}${now}`);
}
if (typeof window !== 'undefined' && typeof location !== 'undefined' && typeof history !== 'undefined' && location.pathname && window.addEventListener) {
    renew();
    window.addEventListener('hashchange', renew);
}
