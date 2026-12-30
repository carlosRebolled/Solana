// Una cuenta con sesión para llamar a la API en las pruebas: `call(método, ruta, datos)` → { code, data, field, message }.
import worker from '../../src/index.js';
import { seed } from './fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

export async function panelOf(env, role = 'admin', id = `test-${role}`) {
    await seed(env, { users: [{ id, role, name: 'Persona de prueba' }] });
    return sessionOf(env, id);
}
export async function sessionOf(env, id) {
    const cookie = (await createSession(env, new Request('http://localhost/'), id)).split(';')[0];
    const raw = (method, path, body, headers = {}) => worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: body && JSON.stringify(body) }), env, {});
    const call = async (method, path, body, headers) => {
        const response = await raw(method, path, body, headers);
        const data = await response.json();
        return { code: response.status, data, field: data.error?.details?.field ?? data.error?.field, message: data.error?.message, error: data.error?.code };
    };
    return Object.assign(call, { raw });
}
