// Modelo de la cuenta propia, dentro del panel: contraseña y sesiones abiertas. Son las mismas rutas que usa el campus.
import { request, id } from './api.js';

export const Account = {
    // Con la contraseña actual equivocada el servidor responde 401, igual que si la sesión hubiera vencido; `field` dice cuál de
    // las dos cosas fue. Aquí la sesión sigue abierta, así que es un error del formulario.
    changePassword: (data) => request('POST', '/api/me/password', data).catch((error) => { if (error.status === 401 && error.details?.field === 'current') error.status = 400; throw error; }),
    sessions: () => request('GET', '/api/me/sessions'),
    closeSession: (sessionId) => request('DELETE', `/api/me/sessions/${id(sessionId)}`),
    closeOthers: () => request('DELETE', '/api/me/sessions'),
    // Si el sitio puede mandar por correo el enlace para crear una contraseña.
    canRecover: async () => Boolean((await request('GET', '/api/site-data', undefined, { anyone: true })).passwordRecovery),
    mailLink: (email) => request('POST', '/api/auth/forgot', { email }, { anyone: true })
};
