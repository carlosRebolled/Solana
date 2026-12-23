// Campus con cuentas reales, sin levantar el Worker: campus.html se marca como «production» (igual que hace
// server/src/controllers/PageController.js) y las direcciones de /api se responden aquí, con datos inventados
// para la prueba. Nada sale de esta computadora.
import { readFileSync } from 'node:fs';
import * as site from '../../site/js/data.js';

const read = (path) => readFileSync(new URL(`../../site/${path}`, import.meta.url), 'utf8');

export const student = {
    id: 'cuenta-1', email: 'ana@example.com', name: 'Ana Solís', firstName: 'Ana', lastName: 'Solís', role: 'student', country: 'CR',
    language: 'es', phone: null, profession: null, education: null, marketing: false, createdAt: '2026-11-02T12:00:00.000Z', missing: [],
    hasPassword: true, emailVerified: true
};
export const owned = (course, extra = {}) => ({ course, source: 'purchase', order: 'SOL-0001', grantedAt: '2026-11-04T12:00:00.000Z', ...extra });
export const paid = (course, extra = {}) => ({ order: 'SOL-0001', course, date: '2026-11-04', amount: 39, provider: 'paypal', method: 'PayPal', status: 'paid', demo: false, ...extra });
export const certificate = (course, extra = {}) => ({
    folio: 'SFS-7K3Q-X9M2', course, name: 'Ana Solís', titleEs: 'Fundamentos de trabajo de campo', titleEn: 'Fieldwork fundamentals', lessons: 2,
    issuedAt: new Date().toISOString(), revoked: false, revokedAt: null, ...extra
});
export const progress = (...entries) => ({ 'solara-demo-progress': JSON.stringify(entries) });

const siteData = () => ({
    courses: structuredClone(site.courses), englishCourses: structuredClone(site.englishCourses), schools: structuredClone(site.schools), paths: structuredClone(site.paths),
    settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: site.mailboxes.support },
    payments: { paypal: { enabled: false, clientId: null, currency: 'USD', env: 'sandbox' }, demo: false },
    couponsAvailable: false, rewards: site.rewardRules, environment: 'production', passwordRecovery: true, quickSignIn: []
});

// `options`: user, enrollments, purchases, state, unavailable, rewards, certificates y `routes` («MÉTODO /ruta» → respuesta o función).
// Devuelve el servidor: se puede cambiar durante la prueba (`server.offline = true`, `server.status['PUT /api/me/state'] = 401`…)
// y en `server.calls` queda lo que pidió la página.
export async function mockServer(page, options = {}) {
    const server = {
        user: { ...student }, enrollments: [owned('campo')], purchases: [paid('campo')], state: {}, unavailable: [], rewards: { balance: 0, history: [], reviewed: [], earned: {} },
        certificates: [], site: siteData(), routes: {}, status: {}, offline: false, calls: [], ...options
    };
    const account = () => (server.user
        ? { user: server.user, enrollments: server.enrollments, purchases: server.purchases, state: server.state, unavailable: server.unavailable, archivedCourses: { courses: [], englishCourses: {} }, rewards: server.rewards }
        : { user: null });
    const answers = {
        'GET /api/site-data': () => server.site,
        'GET /api/me': account,
        'GET /api/me/certificates': () => ({ certificates: server.certificates }),
        'GET /api/posts': () => ({ posts: [] }),
        'POST /api/auth/logout': () => ({ ok: true })
    };
    await page.route('**/campus.html*', (route) => route.fulfill({
        body: read('campus.html').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n    <meta name="solara-env" content="production">'), contentType: 'text/html; charset=utf-8'
    }));
    await page.route('**/api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const isState = path.startsWith('/api/me/state/');
        const key = `${request.method()} ${isState ? '/api/me/state' : path}`;
        const body = request.postData() ? request.postDataJSON() : null;
        server.calls.push({ key, path, body });
        if (server.offline) return route.abort();
        const status = server.status[key] ?? 200;
        if (status !== 200) return route.fulfill({ status, json: { error: { code: 'error', message: `Error ${status}` } } });
        if (isState) server.state[decodeURIComponent(path.split('/').pop())] = body.value;
        const answer = server.routes[key] ?? answers[key] ?? { ok: true };
        const result = typeof answer === 'function' ? await answer(body, server) : answer;
        return route.fulfill({ status: result?.status ?? 200, json: result?.status ? result.json : result });
    });
    return server;
}
