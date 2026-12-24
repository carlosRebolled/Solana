// Contraseñas en la demostración: las mismas rutas y reglas que el servidor, pero sin guardar ninguna. De la que se escribe solo
// queda anotado que la cuenta ya tiene una (`has_password`).
import { load } from './store.js';
import { deviceName } from '../../core/format.js';

// `tools`: las utilidades de server.js (permisos, validación, registro).
export function passwordRoutes({ route, authorize, fail, notFound, commit, now }) {
    // Igual que lib/validate.js → password.
    const check = (value) => {
        const password = typeof value === 'string' ? value : '';
        if (!password) fail(400, 'Falta la contraseña.', 'password');
        if (password.length < 10) fail(400, 'La contraseña debe tener al menos 10 caracteres.', 'password');
        if (password.length > 200) fail(400, 'La contraseña es demasiado larga.', 'password');
        if (!/[A-Za-zÀ-ÿ]/.test(password) || !/[0-9]/.test(password)) fail(400, 'La contraseña debe combinar letras y números.', 'password');
        return true;
    };
    const notOwn = (admin, id) => { if (id === admin.id) fail(403, 'Tu propia contraseña se cambia en «Mi cuenta», con la contraseña actual.'); };

    route('PUT', '/api/admin/users/:id/password', ({ id }, body) => {
        const admin = authorize('users');
        notOwn(admin, id);
        check(body.password);
        const user = load().users.find((item) => item.id === id) ?? notFound('Persona no encontrada.');
        user.has_password = true;
        commit(admin, 'user.password', id);
        return { ok: true };
    });
    // La propia: la entrada de la demostración no pide contraseña, así que cualquiera vale como «actual».
    route('POST', '/api/me/password', (params, body) => {
        authorize('catalog');
        check(body.password);
        return { ok: true };
    });
    // Solo existe este navegador.
    route('GET', '/api/me/sessions', () => {
        authorize('catalog');
        return { sessions: [{ id: 'demo', current: true, browser: deviceName(globalThis.navigator?.userAgent), system: null, kind: 'computer', createdAt: now(), lastSeenAt: now() }] };
    });
    route('DELETE', '/api/me/sessions', () => { authorize('catalog'); return { ok: true, closed: 0 }; });
    route('DELETE', '/api/me/sessions/:id', () => { authorize('catalog'); fail(400, 'Para salir de este navegador usa «Cerrar sesión».'); });

    return { optional: (value) => (value ? check(value) : false), notOwn };
}
