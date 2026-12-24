// Estado de la sesión del panel: quién entró y qué permisos le dio el servidor. Solo sirve para
// mostrar u ocultar opciones; el servidor vuelve a revisar el permiso en cada petición.
export const session = { me: null, permissions: {} };

// Cuántas copias de este archivo hay en la página. Si hay más de una, se publicó una versión nueva con el panel abierto: la parte que se
// pidió después trae las piezas nuevas, que no saben quién entró. app.js recarga la página.
globalThis.solaraPanelCopies = (globalThis.solaraPanelCopies ?? 0) + 1;
export const mixed = () => globalThis.solaraPanelCopies > 1;

export function setSession({ user, permissions }) {
    session.me = user;
    session.permissions = permissions;
}

export const can = (permission) => Boolean(session.permissions[permission]);
