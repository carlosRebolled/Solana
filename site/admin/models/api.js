// Conexión con la API del servidor. Todas las llamadas del panel pasan por aquí.
export class ApiError extends Error {
    constructor(status, payload) {
        super(payload?.error?.message ?? `Error ${status}`);
        this.status = status;
        this.details = payload?.error?.details;
    }
}

export async function request(method, path, body, { raw, headers = {} } = {}) {
    const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: { 'X-Solara': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    const data = (response.headers.get('Content-Type') ?? '').includes('json') ? await response.json() : null;
    if (!response.ok) throw new ApiError(response.status, data);
    return data;
}

export const id = (value) => encodeURIComponent(value);

// Arma «?a=1&b=2» con los valores codificados.
export const query = (params) => `?${new URLSearchParams(params)}`;
