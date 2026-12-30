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
// Una notificación tal como la devuelve GET /api/me/notifications. `minutes`: hace cuánto llegó.
const TEAM = ['notice', 'news', 'answer', 'reply', 'chat'];
const COURSES = ['course_open', 'course_date', 'course_available', 'lessons', 'certificate'];
let noticeCount = 0;
export function notice(minutes, title, extra = {}) {
    const at = Date.now() - minutes * 60_000;
    const kind = extra.kind ?? 'notice';
    noticeCount += 1;
    return {
        id: `${at.toString(36).padStart(9, '0')}-aviso${String(noticeCount).padStart(4, '0')}`, kind, group: TEAM.includes(kind) ? 'team' : COURSES.includes(kind) ? 'courses' : 'account',
        titleEs: title, titleEn: `EN ${title}`, bodyEs: `Texto de ${title}`, bodyEn: `Text of ${title}`, link: '', course: null, eventOn: null, eventTime: null, date: new Date(at).toISOString(), read: false, ...extra
    };
}
export const progress = (...entries) => ({ 'solara-demo-progress': JSON.stringify(entries) });

const siteData = () => ({
    courses: structuredClone(site.courses), englishCourses: structuredClone(site.englishCourses), schools: structuredClone(site.schools), paths: structuredClone(site.paths),
    settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: site.mailboxes.support },
    payments: { paypal: { enabled: false, clientId: null, currency: 'USD', env: 'sandbox' }, demo: false },
    couponsAvailable: false, rewards: site.rewardRules, environment: 'production', passwordRecovery: true, quickSignIn: []
});

// `options`: notices, chatUnread, user, enrollments, purchases, state, unavailable, rewards, certificates y `routes` («MÉTODO /ruta» → respuesta o función).
// Devuelve el servidor: se puede cambiar durante la prueba (`server.offline = true`, `server.status['PUT /api/me/state'] = 401`…)
// y en `server.calls` queda lo que pidió la página.
export async function mockServer(page, options = {}) {
    const server = {
        user: { ...student }, enrollments: [owned('campo')], purchases: [paid('campo')], state: {}, unavailable: [], rewards: { balance: 0, history: [], reviewed: [], earned: {} },
        expired: [], certificates: [], site: siteData(), routes: {}, status: {}, offline: false, calls: [], notices: [], chatUnread: 0, ...options
    };
    // La bandeja: lo borrado se guarda aparte, como en el servidor, para poder deshacer.
    const hidden = new Set();
    const PAGE = 20;
    const visible = () => server.notices.filter((row) => !hidden.has(row.id)).sort((a, b) => (a.id < b.id ? 1 : -1));
    const unread = () => visible().filter((row) => !row.read).length;
    const inbox = ({ method, url, body }) => {
        const id = decodeURIComponent(url.pathname.split('/')[4] ?? '');
        if (method === 'GET') {
            const [filter, before] = [url.searchParams.get('filter'), url.searchParams.get('before')];
            const count = (group) => visible().filter((row) => row.group === group).length;
            const rows = visible().filter((row) => !filter || (filter === 'unread' ? !row.read : filter === 'dates' ? row.eventOn : row.group === filter)).filter((row) => !before || row.id < before);
            return { notifications: structuredClone(rows.slice(0, PAGE)), next: rows.length > PAGE ? rows[PAGE - 1].id : null, unread: unread(), counts: { total: visible().length, unread: unread(), team: count('team'), courses: count('courses'), account: count('account') } };
        }
        if (id === 'read') { for (const row of visible()) if (row.id <= body.until) row.read = true; return { ok: true, unread: unread() }; }
        const row = server.notices.find((entry) => entry.id === id);
        if (!row) return { status: 404, json: { error: { code: 'not_found', message: 'No existe' } } };
        if (method === 'DELETE') hidden.add(id); else { if (body.hidden === false) hidden.delete(id); if ('read' in body) row.read = body.read; }
        return { ok: true, unread: unread() };
    };
    const account = () => (server.user
        ? { user: server.user, enrollments: server.enrollments, purchases: server.purchases, state: server.state, unavailable: server.unavailable, expired: server.expired, archivedCourses: { courses: [], englishCourses: {} }, rewards: server.rewards, organizations: server.organizations ?? [], notifications: { unread: unread() }, chat: { unread: server.chatUnread } }
        : { user: null });
    const answers = {
        'GET /api/site-data': () => server.site,
        'GET /api/me': account,
        'GET /api/me/certificates': () => ({ certificates: server.certificates }),
        'GET /api/me/completion': () => server.completion ?? { paths: [], records: [], surveys: [] },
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
        const inboxCall = path.startsWith('/api/me/notifications') && (() => inbox({ method: request.method(), url: new URL(request.url()), body }));
        const answer = server.routes[key] ?? answers[key] ?? (inboxCall || null) ?? { ok: true };
        const result = typeof answer === 'function' ? await answer(body, server) : answer;
        return route.fulfill({ status: result?.status ?? 200, json: result?.status ? result.json : result });
    });
    return server;
}
