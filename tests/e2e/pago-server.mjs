// Pago y acceso con cuentas reales, sin levantar el Worker: las páginas se marcan como «production» (igual que hace
// server/src/controllers/PageController.js), las direcciones de /api se responden aquí con datos inventados para la
// prueba y PayPal se reemplaza por uno de mentira. Nada sale de esta computadora.
import { expect } from '@playwright/test';
import * as site from '../../site/js/data.js';

export const student = {
    id: 'cuenta-1', email: 'ana@example.com', name: 'Ana Solís', firstName: 'Ana', lastName: 'Solís', role: 'student', country: 'GT',
    language: 'es', phone: null, profession: null, education: null, marketing: false, createdAt: '2026-11-02T12:00:00.000Z', missing: [],
    hasPassword: true, emailVerified: true, termsCurrent: true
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

// PayPal de mentira, con el mismo trato que su SDK v6: sesiones con start, cancel y destroy, el formulario de la tarjeta en un marco
// que se queda con el foco, y onApprove antes de onComplete. `paypalPlan` (una variable de la página) hace fallar la apertura (`fail`) o la demora (`wait`).
// En `paypalLog` queda lo que pasó: { opened, orders, locales, most (formularios abiertos a la vez) }.
const paypalSdk = `(() => {
    const log = window.paypalLog = { opened: 0, orders: [], locales: [], most: 0 };
    // Su botón oficial, con el rótulo y el atributo «disabled» del de verdad.
    if (!customElements.get('paypal-button')) customElements.define('paypal-button', class extends HTMLElement {
        static observedAttributes = ['disabled'];
        constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<style>button{width:100%;height:45px;border:0;background:#ffc439}</style><button aria-label="PayPal">PayPal</button>'; }
        attributeChangedCallback() { this.shadowRoot.querySelector('button').disabled = this.hasAttribute('disabled'); }
    });
    const form = '<style>body{margin:0;font:16px sans-serif}input,button{display:block;box-sizing:border-box;width:100%;height:44px;margin:0 0 10px}</style>'
        + '<button id="cerrar" aria-label="Cancel and go back">X</button><input name="cardnumber" aria-label="Número"><input name="expiry-date" aria-label="Vence"><input name="credit-card-security" aria-label="CSC">'
        + '<button id="pagar">Pagar</button><button id="avisar">Dato no aceptado</button><button id="fallar">Falla</button>';
    window.paypal = { createInstance: async ({ locale }) => {
        if (locale.endsWith('-OT')) throw Object.assign(new Error('locale'), { code: 'ERR_DEV_UNSUPPORTED_LOCALE' });
        log.locales.push(locale);
        return {
            createPayPalGuestOneTimePaymentSession: async (answers) => {
                let frame = null;
                let gone = false;
                const remove = () => { frame?.remove(); frame = null; };
                return {
                    destroy: () => { gone = true; remove(); }, cancel: remove,
                    start: async ({ targetElement }, orderPromise) => {
                        const { orderId } = await orderPromise;
                        if (gone) return;
                        if (!targetElement.isConnected || targetElement.localName !== 'paypal-basic-card-button' || targetElement.parentElement.localName !== 'paypal-basic-card-container') throw new Error('targetElement');
                        if (window.paypalPlan?.fail > 0) { window.paypalPlan.fail -= 1; throw new Error('orden'); }
                        if (window.paypalPlan?.wait) await new Promise((resolve) => { setTimeout(resolve, window.paypalPlan.wait); });
                        const host = document.createElement('paypal-sdk-iframe');
                        frame = Object.assign(document.createElement('iframe'), { title: 'paypal_card_form', srcdoc: form });
                        frame.style.cssText = 'display:block;width:100%;height:400px;border:0';
                        const mine = frame;
                        await new Promise((resolve) => { mine.onload = resolve; host.append(mine); targetElement.after(host); });
                        if (gone) return;
                        log.opened += 1;
                        log.orders.push(orderId);
                        log.most = Math.max(log.most, document.querySelectorAll('paypal-sdk-iframe iframe').length);
                        const inside = mine.contentDocument;
                        const on = (id, run) => inside.getElementById(id).addEventListener('click', run);
                        on('pagar', async () => { await answers.onApprove({ orderId }); remove(); answers.onComplete?.({}); });
                        on('cerrar', () => { remove(); answers.onCancel({}); });
                        on('avisar', () => answers.onWarn({ code: 'WARN' }));
                        on('fallar', () => answers.onError(Object.assign(new Error('falla'), { code: 'ERR' })));
                        setTimeout(() => { if (!gone) inside.querySelector('input').focus(); }, 60);
                    }
                };
            },
            createPayPalOneTimePaymentSession: (answers) => ({
                destroy: () => document.getElementById('paypal-window')?.remove(), cancel() {},
                start: async (options, orderPromise) => {
                    const { orderId } = await orderPromise;
                    const view = Object.assign(document.createElement('div'), { id: 'paypal-window', innerHTML: '<button id="paypal-ok">Pagar con mi cuenta</button><button id="paypal-cancel">Cerrar</button>' });
                    view.style.cssText = 'position:fixed;z-index:99999;top:0;left:0';
                    document.body.append(view);
                    view.children[0].onclick = () => { view.remove(); answers.onApprove({ orderId }); };
                    view.children[1].onclick = () => { view.remove(); answers.onCancel({}); };
                }
            })
        };
    } };
})();`;

export const cardForm = (page) => page.frameLocator('#card-box iframe');
export const cardOpen = (page) => expect(page.locator('#card-sheet')).toHaveAttribute('data-state', 'open');
// Paga con la tarjeta que ya está abierta.
export async function payByCard(page) {
    await cardOpen(page);
    await cardForm(page).locator('#pagar').click();
}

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
    // Los pagos de la prueba son de Sandbox: si la página pidiera el SDK real, la prueba fallaría.
    await page.route('https://www.paypal.com/**', (route) => route.abort());
    await page.route('https://www.sandbox.paypal.com/**', (route) => route.fulfill({ body: paypalSdk, contentType: 'text/javascript; charset=utf-8' }));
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
