// Conexión del sitio con el servidor (Cloudflare Worker de server/). En los entornos con servidor
// (desarrollo local y producción, ver environment.js) aquí se cargan el catálogo, los ajustes y la
// cuenta reales. En la demostración de GitHub Pages todo sigue con los datos fijos de data.js.
import { environment } from './environment.js';

export const backend = environment.backend;

// Cuenta con sesión iniciada (null si no hay). La llenan /api/me y el inicio de sesión.
export const account = { user: null, enrollments: [], purchases: [], state: {}, rewards: null };

export async function api(method, path, body) {
    const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: { 'X-Solara': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = (response.headers.get('Content-Type') ?? '').includes('json') ? await response.json() : null;
    if (!response.ok) {
        const error = new Error(data?.error?.message ?? `Error ${response.status}`);
        error.status = response.status;
        error.details = data?.error?.details;
        throw error;
    }
    return data;
}

// Estado del campus que se guarda en la cuenta (las mismas claves de localStorage del modo demostración).
export const STATE_KEYS = ['solara-demo-progress', 'solara-demo-notes', 'solara-demo-last', 'solara-demo-activity', 'solara-demo-goal',
    'solara-demo-positions', 'solara-demo-marks', 'solara-demo-saved', 'solara-demo-prefs', 'solara-demo-log', 'solara-demo-badges', 'solara-demo-profile', 'solara-demo-favorites'];
const LOCAL_ONLY = ['solara-demo-orders', 'solara-demo-session'];
const ownerKey = 'solara-account';

// Copia el estado de la cuenta al navegador. Si en este navegador había otra cuenta, se borra lo suyo.
function hydrate(me) {
    try {
        if (localStorage.getItem(ownerKey) !== me.user.id) {
            for (const key of [...STATE_KEYS, ...LOCAL_ONLY, 'solara-demo-cart']) localStorage.removeItem(key);
            localStorage.setItem(ownerKey, me.user.id);
        }
        for (const key of LOCAL_ONLY) localStorage.removeItem(key);
        for (const key of STATE_KEYS) {
            if (me.state[key] !== undefined) nativeSet.call(localStorage, key, me.state[key]);
            else if (localStorage.getItem(key) !== null) queue(key);
        }
    } catch { /* sin almacenamiento: el campus funciona igual, sin recordar entre visitas */ }
}

// Cada cambio en esas claves se envía a la cuenta (agrupado para no enviar en cada segundo de video).
const pending = new Set();
let timer = null;
const nativeSet = typeof Storage !== 'undefined' ? Storage.prototype.setItem : null;
const nativeRemove = typeof Storage !== 'undefined' ? Storage.prototype.removeItem : null;

function queue(key) {
    pending.add(key);
    clearTimeout(timer);
    timer = setTimeout(flush, 1500);
}

export function flush({ keepalive = false } = {}) {
    clearTimeout(timer);
    if (!account.user) { pending.clear(); return; }
    for (const key of pending) {
        const value = localStorage.getItem(key);
        fetch(`/api/me/state/${encodeURIComponent(key)}`, {
            method: 'PUT', credentials: 'same-origin', keepalive,
            headers: { 'X-Solara': '1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ value })
        })
            .then((response) => (response.ok ? response.json() : null))
            // Créditos que ganó con este cambio (clase, curso, perfil o racha): rewards.js los anuncia.
            .then((result) => { if (result?.earned > 0) dispatchEvent(new CustomEvent('solara:credits', { detail: { earned: result.earned } })); })
            .catch(() => { /* sin conexión: queda en este navegador */ });
    }
    pending.clear();
}

function watchStorage() {
    if (!nativeSet) return;
    const tracked = new Set(STATE_KEYS);
    Storage.prototype.setItem = function setItem(key, value) {
        nativeSet.call(this, key, value);
        if (this === localStorage && tracked.has(key)) queue(key);
    };
    Storage.prototype.removeItem = function removeItem(key) {
        nativeRemove.call(this, key);
        if (this === localStorage && tracked.has(key)) queue(key);
    };
    addEventListener('pagehide', () => flush({ keepalive: true }));
}

function applyAccount(me, demoAccount) {
    account.user = me.user;
    account.enrollments = me.enrollments ?? [];
    account.purchases = me.purchases ?? [];
    account.state = me.state ?? {};
    account.rewards = me.rewards ?? null;
    demoAccount.id = me.user.id;
    demoAccount.name = [me.user.name, me.user.name];
    demoAccount.email = me.user.email;
    demoAccount.country = me.user.country ?? '';
    demoAccount.memberSince = (me.user.createdAt ?? '').slice(0, 10);
    demoAccount.purchases = account.purchases;
    demoAccount.freeAccess = account.enrollments.filter((entry) => entry.source !== 'purchase').map((entry) => entry.course);
}

// Reemplaza el contenido de los datos fijos por los del servidor (mismos objetos, así los módulos
// que ya los importaron ven los nuevos valores).
function applySite(site, data) {
    const replace = (list, items) => list.splice(0, list.length, ...items);
    replace(data.courses, site.courses);
    for (const key of Object.keys(data.englishCourses)) delete data.englishCourses[key];
    Object.assign(data.englishCourses, site.englishCourses);
    replace(data.schools, site.schools);
    replace(data.paths, site.paths.map((path) => ({ ...path, school: path.school ?? undefined })));
    Object.assign(data.salesPage, site.settings.salesPage);
    Object.assign(data.contactInfo, site.settings.contactInfo);
    Object.assign(data.access, site.settings.access);
    data.payments.paypal = site.payments.paypal;
    data.payments.demo = site.payments.demo;
    if (site.rewards) Object.assign(data.rewardRules, site.rewards);
    // Los códigos los valida el servidor: el navegador ya no tiene la lista.
    data.discountCodes.length = 0;
    data.feedback.endpoint = '/api/feedback';
    data.accountFeatures.passwordRecovery = Boolean(site.passwordRecovery);
    data.accountFeatures.quickSignIn = Array.isArray(site.quickSignIn) ? site.quickSignIn.filter((id) => ['google', 'microsoft', 'apple'].includes(id)) : [];
    // Los cursos guardados por la cuenta de demostración no aplican a una cuenta real.
    data.demoAccount.wishlist = [];
    data.demoAccount.purchases = [];
    data.demoAccount.freeAccess = [];
    for (const teacher of data.teachers) teacher.courses = teacher.courses.filter((id) => site.courses.some((course) => course.id === id));
    return site.settings.discountContactEmail ?? '';
}

// Si a la cuenta le faltan datos obligatorios (inicio rápido o cuenta anterior a las condiciones 1.0),
// el campus, la clase y el pago llevan primero a «Completa tus datos» y luego vuelven aquí.
const DETAIL_PAGES = ['campus', 'clase', 'pago'];
function needsDetails(user) {
    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    if (!user.missing?.length || !DETAIL_PAGES.includes(page)) return false;
    location.replace(`./login.html?volver=${encodeURIComponent(`./${page}.html${location.search}`)}#completar`);
    return true;
}

export async function loadBackend(data) {
    const [site, me] = await Promise.all([
        api('GET', '/api/site-data').catch(() => null),
        api('GET', '/api/me').catch(() => null)
    ]);
    let discountEmail = null;
    if (site) discountEmail = applySite(site, data);
    if (me?.user) {
        // Mientras se va a «Completa tus datos», la página no sigue cargando (no redirige a otro lado).
        if (needsDetails(me.user)) return new Promise(() => {});
        // Cursos archivados que la persona compró: no salen en el catálogo, pero siguen en su campus.
        for (const course of me.archivedCourses?.courses ?? []) if (!data.courses.some((entry) => entry.id === course.id)) data.courses.push(course);
        Object.assign(data.englishCourses, me.archivedCourses?.englishCourses ?? {});
        applyAccount(me, data.demoAccount);
        hydrate(me);
        watchStorage();
    } else {
        try { localStorage.removeItem(ownerKey); } catch { /* sin almacenamiento */ }
    }
    return { loaded: Boolean(site), discountEmail };
}

export async function logout() {
    flush({ keepalive: true });
    account.user = null;
    try {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'X-Solara': '1' } });
        for (const key of [...STATE_KEYS, ...LOCAL_ONLY, 'solara-demo-cart', ownerKey]) nativeRemove.call(localStorage, key);
    } catch { /* se cierra igual en el servidor al vencer */ }
}
