// Lo que el panel guarda en el navegador mientras se escribe (site/admin/core/drafts.js): una clave por cuenta y formulario. Está aquí
// porque la sesión también se puede cerrar desde el campus o el sitio, y entonces se borra igual.
export const ADMIN_DRAFTS = 'solara-admin-draft:';
export function forgetAdminDrafts(storage, account) {
    for (const key of Array.from({ length: storage.length }, (_, index) => storage.key(index))) if (key?.startsWith(`${ADMIN_DRAFTS}${account}:`)) storage.removeItem(key);
}
