// Con qué nombre responde Solara en el chat del campus, sea quien sea del equipo que escriba.
export const CHAT_HOST = { name: 'Jose Ángel Zamora', role: ['Gerente de Programas y Alianzas', 'Manager of Programs and Partnerships'] };

// A quien dirige una organización lo atienden por turnos. Los estudiantes siempre ven a CHAT_HOST.
// `role: null`: todavía sin puesto escrito; se muestra solo el nombre.
export const ADVISORS = { jose: CHAT_HOST, carlos: { name: 'Carlos Rebolledo', role: null } };
export const SESSIONS_PER_ADVISOR = 7;
export const SESSION_GAP_MS = 30 * 60_000; // volver al chat tras este rato sin usarlo cuenta como otra sesión

// A quién le toca en la sesión número `visits` (la primera es la 1): siete seguidas con cada quien.
export function advisorFor(visits) {
    const order = Object.keys(ADVISORS);
    return order[Math.floor(Math.max(0, visits - 1) / SESSIONS_PER_ADVISOR) % order.length];
}
