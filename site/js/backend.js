// Conexión del sitio con el servidor (Cloudflare Worker de server/). En los entornos con servidor
// (desarrollo local y producción, ver environment.js) aquí se cargan el catálogo, los ajustes y la
// cuenta reales. En la demostración de GitHub Pages todo sigue con los datos fijos de data.js.
import { environment } from './environment.js';
import { extensionCents } from './access-period.js';
import { forgetAdminDrafts } from './admin-drafts.js';
import { applyState, clearCampus, confirmedSends, flush, hasUnsaved, isExpired, pauseSync, startSync } from './campus-sync.js';

export { flush, isExpired };
export const backend = environment.backend;

// Cuenta con sesión iniciada (`user` null si no hay). La llenan /api/me y el inicio de sesión.
export const account = { user: null, enrollments: [], purchases: [], state: {}, rewards: null, organizations: [], unavailable: [], expired: [], unread: 0, chatUnread: 0 };
// Si se pudo consultar el catálogo y la cuenta. Que la cuenta falle no es lo mismo que no tener sesión.
export const connection = { site: true, account: true };

const tr = (es, en) => (document.documentElement.lang === 'en' ? en : es);
const failure = (message, details) => Object.assign(new Error(message), details);

// Lo que el navegador termina de enviar aunque se cierre la página: 64 KB entre todo.
const KEEPALIVE_LIMIT = 60 * 1024;
let kept = 0;

// Si algo falla lanza un Error con `message` listo para mostrar en el idioma de la página, `status` (0 = sin conexión),
// `code` y `details`. Opciones: `keepalive` (sigue enviándose si se cierra la página), `timeout` en milisegundos y `cache`
// (la de fetch: 'reload' no usa la copia que guardó el navegador).
export async function api(method, path, body, { keepalive = false, timeout, cache, raw } = {}) {
    // `raw`: un archivo, que va tal cual en el cuerpo.
    const text = body === undefined ? undefined : JSON.stringify(body);
    const size = keepalive ? new Blob([text]).size : 0;
    const keep = keepalive && kept + size <= KEEPALIVE_LIMIT;
    if (keep) kept += size;
    let response;
    let data = null;
    try {
        response = await fetch(path, {
            method, body: raw ?? text, credentials: 'same-origin', keepalive: keep, cache, signal: timeout ? AbortSignal.timeout?.(timeout) : undefined,
            headers: {
                'X-Solara': '1',
                'X-Solara-Language': tr('es', 'en'),
                ...(account.user ? { 'X-Solara-Account': account.user.id } : {}),
                ...(raw ? { 'Content-Type': 'application/octet-stream' } : text === undefined ? {} : { 'Content-Type': 'application/json' })
            }
        });
        if ((response.headers.get('Content-Type') ?? '').includes('json')) data = await response.json();
    } catch {
        throw failure(tr('No hay conexión. Revisa tu internet e inténtalo de nuevo.', 'You are offline. Check your internet and try again.'), { status: 0 });
    } finally {
        if (keep) kept -= size;
    }
    if (!response.ok) {
        throw failure(data?.error?.message ?? tr('No pudimos completar la operación. Inténtalo de nuevo.', 'We couldn’t complete that. Please try again.'), {
            status: response.status, code: data?.error?.code, details: data?.error?.details
        });
    }
    return data;
}

// Datos del sitio (data.js) que se reemplazan por los del servidor: los mismos objetos, así los módulos que ya los
// importaron ven los nuevos valores.
let content = null;

function applySite(site) {
    const data = content;
    const replace = (list, items) => list.splice(0, list.length, ...items);
    replace(data.courses, site.courses);
    for (const key of Object.keys(data.englishCourses)) delete data.englishCourses[key];
    Object.assign(data.englishCourses, site.englishCourses);
    replace(data.schools, site.schools);
    replace(data.paths, site.paths.map((path) => ({ ...path, school: path.school ?? undefined })));
    Object.assign(data.salesPage, site.settings.salesPage);
    Object.assign(data.contactInfo, site.settings.contactInfo);
    Object.assign(data.access, site.settings.access);
    Object.assign(data.siteTexts, site.settings.texts);
    Object.assign(data.homeQuotes, { testimonials: site.settings.testimonials ?? null, reviews: site.reviews ?? [] });
    data.payments.paypal = site.payments.paypal;
    data.payments.demo = site.payments.demo;
    if (site.rewards) Object.assign(data.rewardRules, site.rewards);
    data.accountFeatures.passwordRecovery = Boolean(site.passwordRecovery);
    data.accountFeatures.quickSignIn = Array.isArray(site.quickSignIn) ? site.quickSignIn.filter((id) => ['google', 'microsoft', 'apple'].includes(id)) : [];
    for (const teacher of data.teachers) teacher.courses = teacher.courses.filter((id) => site.courses.some((course) => course.id === id));
    return site.settings.discountContactEmail ?? '';
}

// El día de una fecha del servidor (viene en UTC) en la hora de quien mira: 2026-12-22.
function localDay(value) {
    if (!value) return '';
    const date = new Date(value);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

export function applyExtensions(courses) {
    for (const { course: id } of account.expired) {
        const course = courses.find((entry) => entry.id === id);
        if (!course || course.extension || !(course.price > 0)) continue;
        Object.assign(course, { extension: true, price: extensionCents(Math.round(course.price * 100)) / 100, regularPrice: undefined });
    }
}

function applyAccount(me) {
    const { courses, englishCourses, demoAccount } = content;
    Object.assign(account, {
        unread: me.notifications?.unread ?? 0, chatUnread: me.chat?.unread ?? 0, user: me.user, organizations: me.organizations ?? [], enrollments: me.enrollments ?? [], expired: me.expired ?? [], purchases: (me.purchases ?? []).map((row) => ({ ...row, date: localDay(row.paidAt) || row.date })), state: me.state ?? {}, rewards: me.rewards ?? null, unavailable: me.unavailable ?? []
    });
    Object.assign(demoAccount, {
        id: me.user.id, name: [me.user.name, me.user.name], email: me.user.email, country: me.user.country ?? '', memberSince: localDay(me.user.createdAt),
        purchases: account.purchases, freeAccess: account.enrollments.filter((entry) => entry.source !== 'purchase').map((entry) => entry.course)
    });
    // Cursos archivados que la persona compró: no salen en el catálogo, pero siguen en su campus.
    for (const course of me.archivedCourses?.courses ?? []) if (!courses.some((entry) => entry.id === course.id)) courses.push(course);
    Object.assign(englishCourses, me.archivedCourses?.englishCourses ?? {});
    // Un acceso terminado se extiende por una parte del precio: así lo muestran el catálogo, el carrito y el pago (el servidor cobra lo mismo).
    applyExtensions(courses);
    // Las competencias de sus cursos: el catálogo público no las trae.
    for (const course of courses) course.skills = me.skills?.[course.id];
    // Guías y ejercicios de las clases de sus cursos: el catálogo público solo trae los de las clases de muestra.
    for (const [id, guides] of Object.entries(me.guides ?? {})) {
        const spanish = courses.find((course) => course.id === id)?.lessons;
        const english = englishCourses[id]?.[2];
        for (const [index, [es, en, taskEs, taskEn]] of Object.entries(guides)) {
            if (spanish?.[index]) [spanish[index][2], spanish[index][3]] = [es, taskEs];
            if (english?.[index]) [english[index][2], english[index][3]] = [en, taskEn];
        }
    }
}

// ── Datos del campus en este navegador ───────────────────────────────────────────────────────
// `solara-account` dice de quién son. Solo cambia al cerrar sesión o si entra otra persona: si la sesión vence o el servidor
// falla se conserva, para no borrar lo que falte por enviar.
const OWNER = 'solara-account';
// Cuándo cambió la cuenta en una pestaña (una compra, por ejemplo): las demás la vuelven a pedir.
const CHANGED = 'solara-account-changed';
// Los últimos créditos ganados: una pestaña del campus se lo dice a la otra (rewards.js).
export const EARNED = 'solara-credits-earned';
// Hasta cuándo se avisó de las notificaciones nuevas, para no repetir el aviso en otra pestaña (campus-inbox.js).
export const INBOX_SEEN = 'solara-inbox-seen';
// Lo escrito sin enviar en el chat (campus-chat-store.js) y en «Escríbenos» (feedback.js): vive en la pestaña.
export const CHAT_DRAFT = 'solara-chat-draft';
export const FEEDBACK_DRAFT = 'solara-feedback-draft';
// El código aplicado y los datos cambiados en la página de pago (pago.js): viven en la pestaña.
export const CHECKOUT_DRAFT = 'solara-checkout';
// Lo escrito en una tarea que la cuenta todavía no confirmó (coursework.js): queda en el navegador aunque se cierre la página.
export const WORK_DRAFTS = 'solara-work-drafts';
export const forgetWriting = () => { try { for (const key of [CHAT_DRAFT, FEEDBACK_DRAFT, CHECKOUT_DRAFT]) sessionStorage.removeItem(key); localStorage.removeItem(WORK_DRAFTS); } catch { /* sin almacenamiento no hay nada que borrar */ } };
const CART = 'solara-demo-cart';
const DEMO_ONLY = ['solara-demo-orders', 'solara-demo-session'];
const owner = () => { try { return localStorage.getItem(OWNER); } catch { return null; } };
// Con qué orden de clases se cargó esta página: { curso: versión }.
const orderOf = (courses) => Object.fromEntries(courses.filter((course) => course.lessonsVersion !== undefined).map((course) => [course.id, course.lessonsVersion]));
const lessonOrder = () => orderOf(content.courses);
// El panel movió o borró clases: la cuenta trae otra versión que el catálogo de esta página.
const reordered = (order, versions = {}) => Object.entries(versions).some(([id, version]) => id in order && order[id] !== version);
// Si con ese cambio se emitió un certificado, la respuesta trae cuántas notificaciones hay sin leer.
async function saveKey(key, body) {
    const result = await api('PUT', `/api/me/state/${encodeURIComponent(key)}`, body, { keepalive: true, timeout: 15_000 });
    setUnread(result?.notifications?.unread);
    return result;
}

function openCampus(me) {
    try {
        const before = owner();
        if (before !== me.user.id) {
            clearCampus();
            // El carrito y lo escrito antes de iniciar sesión se conservan; lo de otra persona, no.
            if (before !== null) { localStorage.removeItem(CART); forgetWriting(); }
            localStorage.setItem(OWNER, me.user.id);
        }
        for (const key of DEMO_ONLY) localStorage.removeItem(key);
        applyState(me.state ?? {});
        startSync(saveKey, lessonOrder, () => owner() === me.user.id);
    } catch { /* sin almacenamiento: el campus funciona igual, sin recordar entre visitas */ }
}

// Si en otra pestaña se cerró la sesión o entró otra persona, esta página se vuelve a cargar: no debe mostrar ni guardar
// datos de una cuenta en la otra. Lo mismo al volver atrás a una página que el navegador tenía guardada; si es la misma
// persona, solo se pone al día.
function watchOwner() {
    const mine = owner();
    const check = () => {
        if (owner() === mine) return;
        forgetWriting();
        location.reload();
    };
    addEventListener('pageshow', (event) => { if (event.persisted) { check(); refreshAccount().catch(() => { /* se intenta al volver otra vez */ }); } });
    if (!account.user) return;
    addEventListener('storage', ({ key }) => {
        if (key === OWNER || key === null) check();
        // En otra pestaña cambió la cuenta (pagó un curso, por ejemplo): se pide ahora o al volver a esta.
        if (key !== CHANGED) return;
        refreshedAt = 0;
        if (!document.hidden) refreshAccount().catch(() => { /* se intenta al volver otra vez */ });
    });
}

// Vuelve a pedir la cuenta: matrículas, compras, créditos y lo guardado desde otro dispositivo. Avisa con `solara:account`
// y `solara:state` si algo cambió.
let refreshedAt = 0;
export async function refreshAccount() {
    if (!account.user) return;
    refreshedAt = Date.now();
    await flush();
    const since = confirmedSends();
    const me = await api('GET', '/api/me');
    if (!me.user) { pauseSync(); return; }
    if (me.user.id !== account.user.id) { location.reload(); return; }
    // Con el orden de clases de antes, el avance se vería en otra clase. Con un video en marcha no se interrumpe; si marca
    // algo de ese curso, el servidor avisa.
    if (reordered(lessonOrder(), me.lessonVersions)) {
        if (![...document.querySelectorAll('video')].some((video) => !video.paused)) location.reload();
        return;
    }
    const facts = () => JSON.stringify([account.user, account.enrollments, account.purchases, account.rewards, account.organizations, account.unavailable]);
    const before = facts();
    const waiting = [account.unread, account.chatUnread];
    applyAccount(me);
    // Una notificación o un mensaje nuevo no vuelve a dibujar la sección abierta: solo cambian la campana y el chat.
    if (account.unread !== waiting[0]) dispatchEvent(new CustomEvent('solara:notifications'));
    if (account.chatUnread !== waiting[1]) dispatchEvent(new CustomEvent('solara:chat'));
    const keys = applyState(account.state, since);
    if (keys.length) dispatchEvent(new CustomEvent('solara:state', { detail: { keys } }));
    if (facts() === before) return;
    try { localStorage.setItem(CHANGED, String(Date.now())); } catch { /* sin almacenamiento: las otras pestañas se ponen al día al volver */ }
    dispatchEvent(new CustomEvent('solara:account'));
}

// Cuántas notificaciones y cuántos mensajes del chat faltan por leer, cuando lo dice otra respuesta del servidor.
export function setUnread(total) {
    if (!Number.isInteger(total) || total === account.unread) return;
    account.unread = total;
    dispatchEvent(new CustomEvent('solara:notifications'));
}
export function setChatUnread(total) {
    if (!Number.isInteger(total) || total === account.chatUnread) return;
    account.chatUnread = total;
    dispatchEvent(new CustomEvent('solara:chat'));
}
// Las demás pestañas vuelven a pedir la cuenta (por ejemplo, al leer una notificación en esta).
export function tellOtherTabs() {
    try { localStorage.setItem(CHANGED, String(Date.now())); } catch { /* sin almacenamiento: se ponen al día al volver */ }
}

function refreshOnReturn() {
    refreshedAt = Date.now();
    document.addEventListener('visibilitychange', () => {
        // Con la sesión vencida se revisa siempre: pudo volver a entrar en otra pestaña.
        if (!document.hidden && (isExpired() || Date.now() - refreshedAt > 60_000)) refreshAccount().catch(() => { /* se intenta al volver otra vez */ });
    });
}

// Si a la cuenta le faltan datos obligatorios (inicio rápido o cuenta anterior a las condiciones 1.0),
// el campus, la clase y el pago llevan primero a «Completa tus datos» y luego vuelven aquí.
const DETAIL_PAGES = ['campus', 'lesson', 'checkout'];
function needsDetails(user) {
    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    if (!user.missing?.length || !DETAIL_PAGES.includes(page)) return false;
    location.replace(`./login.html?next=${encodeURIComponent(`./${page}.html${location.search}${location.hash}`)}#complete-profile`);
    return true;
}

// Una falla de un momento no debe dejar la página sin catálogo ni sin cuenta: se pide una segunda vez. null si no se pudo.
async function load(path, options) {
    const get = () => api('GET', path, undefined, { timeout: 12_000, ...options });
    try {
        return await get().catch(() => new Promise((resolve) => { setTimeout(resolve, 500); }).then(get));
    } catch {
        return null;
    }
}

export async function loadBackend(data) {
    content = data;
    // Aunque el servidor no responda, nada de la demostración debe pasar por real, y «Escríbenos» debe llegar al servidor.
    data.feedback.endpoint = '/api/feedback';
    data.discountCodes.length = 0;
    Object.assign(data.demoAccount, { wishlist: [], purchases: [], freeAccess: [] });

    let [site, me] = await Promise.all([load('/api/site-data'), load('/api/me')]);
    // El navegador guarda el catálogo medio minuto: si las clases cambiaron de orden hace un momento, se pide de nuevo.
    if (site && reordered(orderOf(site.courses), me?.lessonVersions)) site = await load('/api/site-data', { cache: 'reload' }) ?? site;
    Object.assign(connection, { site: site !== null, account: me !== null });
    const discountEmail = site && applySite(site);
    if (me?.user) {
        // Mientras se va a «Completa tus datos», la página no sigue cargando (no redirige a otro lado).
        if (needsDetails(me.user)) return new Promise(() => {});
        applyAccount(me);
        openCampus(me);
        refreshOnReturn();
    }
    watchOwner();
    return { loaded: connection.site, discountEmail };
}

// Otras partes que guardan por su cuenta (coursework.js): `save` termina de guardar y devuelve si no quedó nada sin guardar.
const savers = new Set();
export const beforeLogout = (save) => { savers.add(save); };

// Termina cuando el servidor confirmó el cierre. Si falla, la sesión sigue abierta y lanza el error para mostrarlo. Si queda
// algo sin guardar en la cuenta (la sesión venció o no se aceptó un cambio), al cerrar se perdería: lanza un error con
// `code: 'unsaved'`, para preguntar, y con `force` cierra de todas formas.
export async function logout({ force = false } = {}) {
    if (!force) {
        const kept = (await Promise.all([...savers].map((save) => save()))).every(Boolean);
        await flush();
        if (hasUnsaved()) await flush(); // lo que cambió mientras se enviaba
        if (hasUnsaved() || !kept) {
            await api('GET', '/api/me', undefined, { timeout: 15_000 }); // sin conexión tampoco se puede cerrar: ese es el aviso
            throw failure(isExpired()
                ? tr('Tu sesión venció y hay cambios que no se guardaron en tu cuenta. Si entras de nuevo, se guardan.', 'Your session expired and some changes were not saved to your account. If you sign in again, they will be saved.')
                : tr('Hay cambios que todavía no se guardaron en tu cuenta.', 'Some changes are not saved to your account yet.'), { code: 'unsaved' });
        }
    }
    await api('POST', '/api/auth/logout', undefined, { timeout: 15_000 });
    const { id } = account.user ?? {};
    account.user = null;
    try {
        if (id) forgetAdminDrafts(localStorage, id);
        // Primero el dueño: es lo que hace que las demás pestañas se vuelvan a cargar.
        for (const key of [OWNER, CHANGED, EARNED, INBOX_SEEN, CART, ...DEMO_ONLY]) localStorage.removeItem(key);
        clearCampus();
    } catch { /* sin almacenamiento no hay nada que borrar */ }
    forgetWriting();
}
