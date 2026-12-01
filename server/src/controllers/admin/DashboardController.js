// Inicio del panel: quién soy (con mis permisos) y las cifras generales.
import { json } from '../../lib/http.js';
import { authorize, permissionsOf } from '../../policies/StaffPolicy.js';
import { dashboard } from '../../services/AdminService.js';

export async function me(request, env) {
    const user = await authorize(env, request, 'catalog');
    return json({ user: { id: user.id, name: user.full_name, email: user.email, role: user.role }, permissions: permissionsOf(user) });
}

export async function stats(request, env) {
    const user = await authorize(env, request, 'catalog');
    return json(await dashboard(env, user));
}
