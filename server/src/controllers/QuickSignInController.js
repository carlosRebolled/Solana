// Inicio rápido con Google, Microsoft o Apple. Son direcciones a las que el navegador va (no llamadas
// de JavaScript): responden con redirecciones.
//   GET  /api/auth/oauth/:provider          → guarda el «state» en una cookie temporal y envía al servicio
//   GET  /api/auth/oauth/:provider/callback → Google y Microsoft vuelven aquí
//   POST /api/auth/oauth/apple/callback     → Apple vuelve con un formulario
// Al terminar abre la sesión y lleva a la página de regreso, o a «Completa tus datos» si falta algo.
// Si algo falla vuelve a login.html?error=motivo, y el sitio muestra el mensaje.
import { securityHeaders, badRequest } from '../lib/http.js';
import { createSession, readCookie, isSecure } from '../lib/auth.js';
import { QuickSignInError } from '../lib/oauth.js';
import { quickStartRequest } from '../requests/people.js';
import { startQuickSignIn, finishQuickSignIn, STATE_MINUTES } from '../services/QuickSignInService.js';
import { missingDetails } from '../services/AccountService.js';

const stateCookieName = (request) => (isSecure(request) ? '__Host-solara_oauth' : 'solara_oauth');

// Apple vuelve con un POST desde su sitio: la cookie necesita SameSite=None (solo con HTTPS).
function stateCookie(request, provider, value, maxAge) {
    const secure = isSecure(request);
    const parts = [`${stateCookieName(request)}=${value}`, 'Path=/', 'HttpOnly', `Max-Age=${maxAge}`, provider === 'apple' && secure ? 'SameSite=None' : 'SameSite=Lax'];
    if (secure) parts.push('Secure');
    return parts.join('; ');
}

function redirect(request, location, cookies = []) {
    const headers = securityHeaders(new Headers({ Location: new URL(location, `${new URL(request.url).origin}/`).toString(), 'Cache-Control': 'no-store' }));
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
    return new Response(null, { status: 302, headers });
}

function failure(request, error, cookies = []) {
    const reason = error instanceof QuickSignInError ? error.reason : error?.status === 400 ? 'unavailable' : 'failed';
    if (!(error instanceof QuickSignInError) && error?.status !== 400) console.error('[inicio rápido]', error);
    return redirect(request, `/login.html?error=${encodeURIComponent(reason)}`, cookies);
}

export async function start(request, env, { provider }) {
    const url = new URL(request.url);
    try {
        const { state, url: target } = await startQuickSignIn(env, url.origin, quickStartRequest(provider, url));
        return redirect(request, target, [stateCookie(request, provider, state, STATE_MINUTES * 60)]);
    } catch (error) {
        return failure(request, error);
    }
}

async function readForm(request) {
    if (Number(request.headers.get('Content-Length') ?? 0) > 16 * 1024) throw badRequest('El contenido es demasiado grande.');
    const body = await request.text();
    if (body.length > 16 * 1024) throw badRequest('El contenido es demasiado grande.');
    return new URLSearchParams(body);
}

export async function callback(request, env, { provider }) {
    const clear = stateCookie(request, provider, '', 0);
    try {
        const params = request.method === 'POST' ? await readForm(request) : new URL(request.url).searchParams;
        // La persona canceló en la ventana del servicio, o el servicio respondió con un error.
        const problem = params.get('error');
        if (problem) throw new QuickSignInError(['access_denied', 'user_cancelled_authorize', 'consent_required'].includes(problem) ? 'cancelled' : 'code_rejected');
        const { user, returnTo, passwordRemoved, invitationRejected } = await finishQuickSignIn(env, new URL(request.url).origin, provider, {
            code: params.get('code'), state: params.get('state'), cookieState: readCookie(request, stateCookieName(request)), appleUser: params.get('user')
        });
        const session = await createSession(env, request, user.id);
        // login.html lo explica: «password», la contraseña anterior dejó de servir; «referral», el código no era válido.
        const notice = passwordRemoved ? 'password' : invitationRejected ? 'referral' : '';
        const back = `/login.html?${notice ? `notice=${notice}&` : ''}next=${encodeURIComponent(returnTo)}`;
        const target = missingDetails(user).length ? `${back}#complete-profile` : notice ? back : returnTo;
        return redirect(request, target, [session, clear]);
    } catch (error) {
        return failure(request, error, [clear]);
    }
}
