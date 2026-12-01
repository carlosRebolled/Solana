// Estado de la sesión del panel: quién entró y qué permisos le dio el servidor. Solo sirve para
// mostrar u ocultar opciones; el servidor vuelve a revisar el permiso en cada petición.
export const session = { me: null, permissions: {} };

export function setSession({ user, permissions }) {
    session.me = user;
    session.permissions = permissions;
}

export const can = (permission) => Boolean(session.permissions[permission]);
