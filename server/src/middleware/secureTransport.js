// En producción todo va por https. Una dirección escrita con http:// se abre en https; los datos enviados por http
// se rechazan, porque ya viajaron sin cifrar y repetirlos lo escondería. En tu computadora (localhost) no aplica.
import { json } from '../lib/http.js';
import { environmentOf } from '../config/environment.js';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/;

export function requireHttps(request, env, url) {
    if (url.protocol !== 'http:' || LOCAL.test(url.hostname) || !environmentOf(env).requiresHttps) return null;
    if (!['GET', 'HEAD'].includes(request.method)) return json({ error: { code: 'https_required', message: 'Abre el sitio con https:// para enviar datos.' } }, { status: 403 });
    const secure = new URL(url);
    secure.protocol = 'https:';
    return new Response(null, { status: 301, headers: { Location: secure.href } });
}
