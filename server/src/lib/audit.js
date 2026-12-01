// Registro de acciones del panel. Un fallo al registrar no debe deshacer la acción ya hecha.
import { clientIp } from './http.js';
import { AuditLog } from '../models/AuditLog.js';

export async function audit(env, request, user, action, target = null, detail = null) {
    try {
        await AuditLog.create(env.DB, { userId: user?.id ?? null, action, target, detail, ip: clientIp(request) });
    } catch (error) {
        console.error('No se pudo registrar la auditoría', error);
    }
}
