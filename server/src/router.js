// Enrutador mínimo: método + patrón con parámetros (:id).
export class Router {
    constructor() {
        this.routes = [];
    }

    add(method, pattern, handler) {
        const keys = [];
        const regex = new RegExp(`^${pattern.replace(/\//g, '\\/').replace(/:([a-zA-Z]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
        this.routes.push({ method, regex, keys, handler });
        return this;
    }

    get(pattern, handler) { return this.add('GET', pattern, handler); }
    post(pattern, handler) { return this.add('POST', pattern, handler); }
    put(pattern, handler) { return this.add('PUT', pattern, handler); }
    patch(pattern, handler) { return this.add('PATCH', pattern, handler); }
    delete(pattern, handler) { return this.add('DELETE', pattern, handler); }

    match(method, pathname) {
        let pathMatched = false;
        for (const route of this.routes) {
            const found = route.regex.exec(pathname);
            if (!found) continue;
            pathMatched = true;
            if (route.method !== method && !(method === 'HEAD' && route.method === 'GET')) continue;
            let params;
            try {
                params = Object.fromEntries(route.keys.map((key, index) => [key, decodeURIComponent(found[index + 1])]));
            } catch {
                return null; // «%» mal escrito: la ruta no existe (404), no es un error del servidor
            }
            return { handler: route.handler, params };
        }
        return pathMatched ? { methodNotAllowed: true } : null;
    }
}
