// Pago y acceso con cuentas reales, sin levantar el Worker: las páginas se marcan como «production» (igual que hace
// server/src/controllers/PageController.js), las direcciones de /api se responden aquí con datos inventados para la
// prueba y PayPal se reemplaza por dos botones. Nada sale de esta computadora.
import * as site from '../../site/js/data.js';

export const student = {
    id: 'cuenta-1', email: 'ana@example.com', name: 'Ana Solís', firstName: 'Ana', lastName: 'Solís', role: 'student', country: 'GT',
    language: 'es', phone: null, profession: null, education: null, marketing: false, createdAt: '2026-11-02T12:00:00.000Z', missing: [],
    hasPassword: true, emailVerified: true
};
export const failure = (status, code, message, details) => ({ status, json: { error: { code, message, details } } });

// Los estados de venta van fijos: los de data.js cambian con la fecha.
const sales = {
    campo: { state: 'available', price: 39, regularPrice: undefined, launchDate: undefined, sample: true },
    biodiversidad: { state: 'presale', price: 29, regularPrice: 49, launchDate: '2027-01-30', sample: false },
    sendero: { state: 'soon', price: null, regularPrice: undefined, launchDate: '2027-03-01', sample: false }
};
function siteData({ paypal = false, demo = false }) {
    return {
        courses: site.courses.map((course) => ({ ...structuredClone(course), ...sales[course.id] })),
        englishCourses: site.englishCourses, schools: site.schools, paths: site.paths,
        settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: site.mailboxes.support },
        payments: { paypal: { enabled: paypal, clientId: paypal ? 'prueba' : null, currency: 'USD', env: 'sandbox' }, demo },
        couponsAvailable: true, rewards: { ...site.rewardRules, enabled: true, creditCents: 1, maxPercent: 50 }, environment: 'production', passwordRecovery: true, quickSignIn: []
    };
}

// Botones de PayPal de mentira: «Pagar» crea el pedido y lo aprueba; «Cancelar» lo crea y cierra la ventana.
const paypalSdk = `window.paypal = { Buttons: (options) => ({ render: async (selector) => {
    const run = async (approve) => {
        let go = true;
        options.onClick?.({}, { resolve: () => { go = true; }, reject: () => { go = false; } });
        if (!go) return;
        try { window.paypalOrder = await options.createOrder(); } catch (error) { options.onError?.(error); return; }
        if (approve) await options.onApprove({}, { restart: () => { window.paypalRestarts = (window.paypalRestarts ?? 0) + 1; } }); else options.onCancel?.({});
    };
    for (const [id, text, approve] of [['paypal-ok', 'Pagar con PayPal de prueba', true], ['paypal-cancel', 'Cancelar en PayPal de prueba', false]]) {
        const button = Object.assign(document.createElement('button'), { id, type: 'button', textContent: text });
        button.addEventListener('click', () => run(approve));
        document.querySelector(selector).append(button);
    }
} }) };`;

// `options`: user (null = sin sesión), enrollments, rewards, cart, paypal, demo, language, routes («MÉTODO /ruta» → respuesta o
// función que recibe lo enviado; `failure(…)` arma un error) y down (rutas que responden 500). Devuelve el servidor: se puede
// cambiar durante la prueba, y en `server.calls` queda lo que pidió la página.
export async function mockServer(page, options = {}) {
    const { paypal = false, demo = false, cart = ['campo'], language = 'es', store = {} } = options;
    const server = {
        user: { ...student }, enrollments: [], purchases: [], rewards: { balance: 0, held: [], history: [], reviewed: [], earned: {} },
        site: siteData({ paypal, demo }), routes: {}, down: [], offline: false, calls: [], ...options
    };
    server.sent = (key) => server.calls.filter((call) => call.key === key).map((call) => call.body);
    const answers = {
        'GET /api/site-data': () => server.site,
        'GET /api/me': () => (server.user ? { user: server.user, enrollments: server.enrollments, purchases: server.purchases, state: {}, rewards: server.rewards } : { user: null }),
        'GET /api/posts': () => ({ posts: [] }),
        'POST /api/checkout': (body) => ({ order: 'SOL-0001', status: body.expectedTotal === 0 ? 'paid' : 'pending', paypalOrderId: 'PAYPAL-1', total: body.expectedTotal }),
        'POST /api/checkout/SOL-0001/capture': () => ({ order: 'SOL-0001', status: 'paid' })
    };
    // Solo la primera vez: al recargar la página se conserva lo que dejó.
    await page.addInitScript((values) => {
        if (sessionStorage.getItem('prueba')) return;
        sessionStorage.setItem('prueba', '1');
        for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    }, { 'solara-language': JSON.stringify([language]), 'solara-referral-off': 'pruebas', 'solara-demo-cart': JSON.stringify(cart), ...(server.user ? { 'solara-account': server.user.id } : {}), ...store });
    await page.route((url) => url.pathname === '/' || url.pathname.endsWith('.html'), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
    });
    await page.route('https://www.paypal.com/**', (route) => route.fulfill({ body: paypalSdk, contentType: 'text/javascript; charset=utf-8' }));
    await page.route('**/api/**', async (route) => {
        const request = route.request();
        const key = `${request.method()} ${new URL(request.url()).pathname}`;
        const body = request.postData() ? request.postDataJSON() : null;
        server.calls.push({ key, body });
        if (server.offline) return route.abort();
        if (server.down.includes(key)) return route.fulfill(failure(500, 'server_error', 'Algo falló en el servidor.'));
        const answer = server.routes[key] ?? answers[key] ?? { ok: true };
        const result = typeof answer === 'function' ? await answer(body, server) : answer;
        if (result === 'offline') return route.abort();
        return route.fulfill(result?.json ? result : { json: result });
    });
    return server;
}
