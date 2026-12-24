// Permisos del personal por rol. admin controla todo; editor gestiona el catálogo y los mensajes,
// pero no ventas, cuentas, ajustes ni el registro. Ocultar un botón en el panel no reemplaza esta
// revisión: cada controlador del panel la llama antes de hacer nada.
import { forbidden } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';

export const abilities = {
    catalog: (user) => ['admin', 'editor'].includes(user?.role),
    // Precios y clases gratis: dan acceso sin pagar, así que solo los cambia el administrador.
    pricing: (user) => user?.role === 'admin',
    // Blog: el administrador y los colaboradores escriben y publican artículos.
    blog: (user) => ['admin', 'editor'].includes(user?.role),
    feedback: (user) => ['admin', 'editor'].includes(user?.role),
    // Chat del campus: cualquiera del equipo responde a los estudiantes.
    chat: (user) => ['admin', 'editor'].includes(user?.role),
    // Llamadas con estudiantes: el horario en que se atiende y cada llamada.
    calls: (user) => ['admin', 'editor'].includes(user?.role),
    sales: (user) => user?.role === 'admin',
    // Interesados («Avísame»): datos de contacto de personas, solo para el administrador.
    leads: (user) => user?.role === 'admin',
    users: (user) => user?.role === 'admin',
    // Correos en nombre de la escuela desde el panel: solo el administrador.
    mail: (user) => user?.role === 'admin',
    // Notificaciones del campus: las envían el administrador y los colaboradores.
    notify: (user) => ['admin', 'editor'].includes(user?.role),
    // Tareas de los cursos: crearlas y calificar lo que entregan.
    coursework: (user) => ['admin', 'editor'].includes(user?.role),
    // Tareas, agenda y notas internas: las comparte todo el equipo.
    team: (user) => ['admin', 'editor'].includes(user?.role),
    settings: (user) => user?.role === 'admin',
    audit: (user) => user?.role === 'admin'
};

export const isStaff = (user) => ['admin', 'editor'].includes(user?.role);

export const permissionsOf = (user) => Object.fromEntries(Object.keys(abilities).map((key) => [key, abilities[key](user)]));

// Devuelve la persona con sesión si tiene el permiso; si no, 401 o 403.
export async function authorize(env, request, ability) {
    const user = await requireUser(env, request);
    if (!abilities[ability]?.(user)) throw forbidden();
    return user;
}
