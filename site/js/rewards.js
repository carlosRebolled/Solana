// Créditos de Solara en el sitio: saldo, tareas, enlace de invitación y uso al pagar.
// Con servidor, todo lo decide el servidor: aquí solo se muestra lo que manda /api/me (`account.rewards`).
// DEMOSTRACIÓN (GitHub Pages): se calcula en este navegador con las mismas reglas y no tiene valor real.
// Los créditos no se pueden pasar a otra persona ni cambiar por dinero.
import { backend, account, rewardRules, findCourse, demoAccount } from './data.js';
import { signName } from './home-content.js';
import { api, EARNED } from './backend.js';
import { tr, dollars, esc, courseText } from './ui.js';
import { ownedIds, purchases } from './entitlements.js';
import { readActivity, dayKey } from './campus-activity.js';

export const rules = rewardRules;
const refKey = 'solara-ref';
const ledgerKey = 'solara-demo-credits';
const reviewsKey = 'solara-demo-reviews';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ } };

export const number = (value) => new Intl.NumberFormat(tr('es-CR', 'en-US')).format(value);
export const creditsText = (value) => `${number(value)} ${Math.abs(value) === 1 ? tr('crédito', 'credit') : tr('créditos', 'credits')}`;
export const creditMoney = (credits) => dollars((credits * rules.creditCents) / 100);

// Lo mismo que calcula el servidor (RewardService.creditsAllowed); aquí solo para la vista previa del pago.
export function creditsAllowed(balance, amountCents) {
    if (!rules.enabled || balance <= 0 || amountCents <= 0 || rules.creditCents <= 0) return 0;
    const cap = Math.floor((amountCents * Math.min(100, Math.max(0, rules.maxPercent))) / 100 / rules.creditCents);
    return Math.max(0, Math.min(balance, cap));
}

// ---------- Enlace de invitación ----------

// Dirección de la portada con el código. document.baseURI sirve también en las páginas de cursos (<base href="../">).
export const referralLink = (code) => (code ? `${new URL('./', document.baseURI).href}?ref=${encodeURIComponent(code)}` : '');

// Quien llega con ?ref=… queda anotado en este navegador hasta crear su cuenta (30 días).
export function captureReferral() {
    const code = new URLSearchParams(location.search).get('ref');
    const clean = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (clean) write(refKey, { code: clean, at: Date.now() });
}
export function pendingReferral() {
    const stored = read(refKey, null);
    return stored?.code && Date.now() - stored.at < 30 * 864e5 ? stored.code : null;
}
export const clearReferral = () => { try { localStorage.removeItem(refKey); } catch { /* sin almacenamiento */ } };

// ---------- DEMOSTRACIÓN: créditos calculados en este navegador ----------

function profileComplete() {
    const profile = read('solara-demo-profile', {});
    const filled = (field) => typeof profile?.[field] === 'string' && profile[field].trim().length > 0;
    return ['name', 'role', 'country', 'bio'].every(filled) && Array.isArray(profile.interests) && profile.interests.length > 0;
}

// Igual que el servidor: un premio por cada 7 días seguidos de estudio.
function streakDays() {
    const activity = readActivity();
    const today = dayKey();
    const days = Object.keys(activity).filter((key) => key <= today && (activity[key]?.lessons > 0 || activity[key]?.seconds >= 30)).sort();
    const rewards = [];
    let run = 0;
    let previous = null;
    for (const key of days) {
        const date = new Date(`${key}T12:00`);
        run = previous && Math.round((date - previous) / 864e5) === 1 ? run + 1 : 1;
        if (run % 7 === 0) rewards.push(key);
        previous = date;
    }
    return rewards;
}

function demoCandidates() {
    const list = [];
    const add = (reason, reference, amount) => { if (amount > 0) list.push({ reason, reference: String(reference), amount }); };
    if (profileComplete()) add('profile', '', rules.profile);
    for (const day of streakDays()) add('streak', day, rules.streak);
    const done = new Set(read('solara-demo-progress', []));
    for (const id of ownedIds()) {
        const course = findCourse(id);
        if (!course) continue;
        const finished = course.lessons.map((_, index) => index).filter((index) => done.has(`${id}:${index}`));
        for (const index of finished) add('lesson', `${id}:${index + 1}`, rules.lesson);
        if (course.lessons.length && finished.length === course.lessons.length) add('course', id, rules.course);
    }
    for (const course of Object.keys(read(reviewsKey, {}))) add('review', course, rules.review);
    for (const purchase of purchases().filter((entry) => entry.status === 'paid' && entry.amount > 0)) {
        add('purchase', purchase.order, Math.floor((Math.round(purchase.amount * 100) * rules.purchasePercent) / 100 / rules.creditCents));
    }
    return list;
}

// Anota lo nuevo con la fecha en que se ganó. Devuelve los créditos nuevos.
function syncDemo() {
    const ledger = read(ledgerKey, []);
    if (!rules.enabled) return 0;
    const have = new Set(ledger.map((row) => `${row.reason}:${row.reference}`));
    const fresh = demoCandidates().filter((row) => !have.has(`${row.reason}:${row.reference}`));
    if (!fresh.length) return 0;
    const now = new Date().toISOString();
    write(ledgerKey, [...ledger, ...fresh.map((row, index) => ({ ...row, id: `${Date.now()}-${index}`, date: now }))]);
    return fresh.reduce((sum, row) => sum + row.amount, 0);
}

// Pago de demostración con créditos: se descuentan del saldo de este navegador.
export function recordDemoSpend(credits, order) {
    if (backend || credits <= 0) return;
    write(ledgerKey, [...read(ledgerKey, []), { id: `${Date.now()}-spend`, reason: 'spend', reference: order, amount: -credits, date: new Date().toISOString() }]);
}

function demoState() {
    syncDemo();
    const ledger = read(ledgerKey, []);
    const earned = {};
    for (const row of ledger.filter((entry) => entry.amount > 0)) {
        earned[row.reason] = { times: (earned[row.reason]?.times ?? 0) + 1, credits: (earned[row.reason]?.credits ?? 0) + row.amount };
    }
    return {
        rules, demo: true,
        balance: Math.max(0, ledger.reduce((sum, row) => sum + row.amount, 0)),
        code: 'DEMO2026', invited: 0, rewarded: 0, earned,
        reviewed: Object.keys(read(reviewsKey, {})),
        reviews: Object.entries(read(reviewsKey, {})).map(([course, row]) => ({ course, rating: row.rating, text: row.text, publish: Boolean(row.publish), signature: row.signature ?? 'none', status: row.status ?? 'new' })),
        history: [...ledger].reverse().slice(0, 30)
    };
}

// ---------- Estado de la cuenta ----------

const empty = () => ({ rules, balance: 0, code: null, invited: 0, rewarded: 0, earned: {}, reviewed: [], reviews: [], history: [] });

// Saldo, código, tareas hechas y movimientos de la cuenta con sesión.
export function creditState() {
    if (!backend) return demoState();
    return { ...empty(), ...(account.rewards ?? {}), rules };
}

// Con servidor: vuelve a pedir el saldo (después de ganar o usar créditos).
export async function refreshCredits() {
    if (!backend || !account.user) return creditState();
    try {
        const me = await api('GET', '/api/me');
        account.rewards = me.rewards ?? account.rewards;
    } catch { /* se verá al recargar */ }
    return creditState();
}

// Avisa cuando se ganan créditos: el servidor lo dice al guardar el estado (backend.js); en la
// demostración se revisa al volver a dibujar el campus. `notify` recibe los créditos ganados. Con el campus en dos
// pestañas lo pendiente lo envía cualquiera: la que recibió la respuesta se lo dice a la otra.
export function watchCredits(notify) {
    if (backend) {
        const show = async (earned) => { await refreshCredits(); notify(earned); };
        addEventListener('solara:credits', ({ detail }) => { write(EARNED, { earned: detail.earned, at: Date.now() }); show(detail.earned); });
        addEventListener('storage', ({ key }) => { const earned = key === EARNED && read(EARNED, null)?.earned; if (earned) show(earned); });
        return () => 0;
    }
    return () => { const earned = syncDemo(); if (earned > 0) notify(earned); return earned; };
}

// Nombre de la cuenta, para mostrar cómo quedaría la firma de una opinión.
export const accountName = () => (backend ? { first: account.user?.firstName, last: account.user?.lastName, full: account.user?.name, profession: account.user?.profession } : { full: tr(...demoAccount.name) });

// Opinión de un curso terminado, con su permiso para publicarla y su firma. Devuelve los créditos ganados.
export async function submitReview(course, rating, text, { publish = false, signature = 'none' } = {}) {
    if (backend) {
        const result = await api('POST', '/api/me/reviews', { course, rating, text, publish, signature, language: tr('es', 'en') });
        await refreshCredits();
        return result.earned ?? 0;
    }
    const before = read(reviewsKey, {})[course];
    // Igual que el servidor: si no cambian el texto, la nota ni el permiso, y la firma es la misma o se quita, sigue revisada.
    const signed = publish ? signName(accountName(), signature) : '';
    const status = before?.publish && publish && before.rating === rating && before.text === text && [before.signed_as, ''].includes(signed) ? before.status ?? 'new' : 'new';
    write(reviewsKey, { ...read(reviewsKey, {}), [course]: { rating, text, publish, signature: publish ? signature : 'none', signed_as: signed, status, language: tr('es', 'en'), date: new Date().toISOString() } });
    return syncDemo();
}

// ---------- Textos ----------

const courseTitle = (id) => { const course = findCourse(String(id).split(':')[0]); return course ? courseText(course).title : String(id); };

// Descripción de un movimiento para el historial.
export function describe(row) {
    const order = row.order ?? row.reference;
    switch (row.reason) {
        case 'profile': return tr('Completaste tu perfil', 'You completed your profile');
        case 'lesson': return tr(`Terminaste una clase de «${courseTitle(row.reference)}»`, `You finished a lesson of “${courseTitle(row.reference)}”`);
        case 'course': return tr(`Terminaste el curso «${courseTitle(row.reference)}»`, `You finished the course “${courseTitle(row.reference)}”`);
        case 'streak': return tr('Estudiaste 7 días seguidos', 'You studied 7 days in a row');
        case 'review': return tr(`Opinaste sobre «${courseTitle(row.reference)}»`, `You reviewed “${courseTitle(row.reference)}”`);
        case 'purchase': return tr(`Compra ${order}: parte de lo pagado vuelve en créditos`, `Purchase ${order}: part of what you paid comes back as credits`);
        case 'referrer': return tr('Un amigo que invitaste compró su primer curso', 'A friend you invited bought their first course');
        case 'referred': return tr('Llegaste con una invitación: premio de tu primera compra', 'You were invited: first purchase reward');
        case 'spend': return tr(`Usaste créditos en el pedido ${order}`, `You used credits on order ${order}`);
        case 'return': return tr(`Te devolvimos los créditos del pedido ${order}`, `Credits from order ${order} returned`);
        case 'reversal': return tr('Reembolso: se quitaron créditos ganados con ese pedido', 'Refund: credits earned with that order were removed');
        case 'admin': return row.note || tr('Ajuste del equipo de Solara', 'Adjustment by the Solara team');
        default: return tr('Movimiento de créditos', 'Credit activity');
    }
}

// Tareas para ganar créditos, con lo que ya hizo la persona.
export function tasks(state = creditState()) {
    const times = (reason) => state.earned?.[reason]?.times ?? 0;
    const each = tr('por cada una', 'each');
    return [
        { id: 'referral', icon: 'users', credits: rules.referrer, title: tr('Invita a un amigo', 'Invite a friend'),
            text: tr(`Cuando compre su primer curso, tú recibes ${creditsText(rules.referrer)} y tu amigo ${creditsText(rules.referred)}.`, `When they buy their first course, you get ${creditsText(rules.referrer)} and your friend gets ${creditsText(rules.referred)}.`),
            done: times('referrer'), repeat: true, href: '#credits/invite' },
        { id: 'profile', icon: 'user', credits: rules.profile, title: tr('Completa tu perfil', 'Complete your profile'),
            text: tr('Nombre, cómo te describes, país, «Sobre ti» y al menos un interés.', 'Name, how you describe yourself, country, “About you” and at least one interest.'),
            done: times('profile'), href: '#profile' },
        { id: 'lesson', icon: 'check', credits: rules.lesson, title: tr('Termina clases', 'Finish lessons'),
            text: tr(`${creditsText(rules.lesson)} ${each}, en tus cursos.`, `${creditsText(rules.lesson)} each, in your courses.`), done: times('lesson'), repeat: true, href: '#courses' },
        { id: 'course', icon: 'award', credits: rules.course, title: tr('Termina un curso', 'Finish a course'),
            text: tr('Al completar todas sus clases también obtienes tu certificado de finalización.', 'Completing every lesson also gets you your certificate of completion.'), done: times('course'), repeat: true, href: '#courses' },
        { id: 'streak', icon: 'flame', credits: rules.streak, title: tr('Estudia 7 días seguidos', 'Study 7 days in a row'),
            text: tr('Cuenta cada día con una clase terminada o al menos 30 segundos de video.', 'Each day with a finished lesson or at least 30 seconds of video counts.'), done: times('streak'), repeat: true, href: '#progress' },
        { id: 'review', icon: 'star', credits: rules.review, title: tr('Opina sobre un curso terminado', 'Review a finished course'),
            text: tr('Tu opinión nos ayuda a mejorar. Una vez por curso.', 'Your review helps us improve. Once per course.'), done: times('review'), repeat: true, href: '#certificates' },
        { id: 'purchase', icon: 'receipt', credits: null, title: tr('Compra un curso', 'Buy a course'),
            text: tr(`El ${rules.purchasePercent} % de lo que pagas vuelve en créditos para tu próximo curso.`, `${rules.purchasePercent}% of what you pay comes back as credits for your next course.`), done: times('purchase'), repeat: true, href: '#catalog' }
    ].filter((task) => task.id === 'purchase' ? rules.purchasePercent > 0 : task.credits > 0);
}

export const rulesText = () => tr(
    `Los créditos son descuentos en cursos de Solara: ${creditsText(100)} = ${creditMoney(100)} y puedes pagar con ellos hasta el ${rules.maxPercent} % de un pedido. No se pueden pasar a otra persona ni cambiar por dinero.`,
    `Credits are discounts on Solara courses: ${creditsText(100)} = ${creditMoney(100)}, and you can pay up to ${rules.maxPercent}% of an order with them. They can’t be transferred or exchanged for money.`
);

// ---------- Tarjeta «Invita y gana» (ventana de la portada y campus) ----------

const svg = (path) => `<svg class="rw-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
const RW_ICONS = {
    bolt: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12Z"/>',
    crown: '<path d="m3 8 4.5 4.5L12 5l4.5 7.5L21 8l-2 10.5H5Z"/><path d="M5 21h14"/>',
    userPlus: '<circle cx="9" cy="8" r="4"/><path d="M2 21c1-4 3.8-6 7-6s6 2 7 6"/><path d="M19 7v6M16 10h6"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    cap: '<path d="M2 9.5 12 5l10 4.5-10 4.5Z"/><path d="M6 11.5V16c3.5 2.5 8.5 2.5 12 0v-4.5"/>'
};
export const rwIcon = (name) => svg(RW_ICONS[name] ?? '');

// `invited`: llegó con un enlace de invitación y todavía no tiene cuenta. `code`: su código (con sesión).
// `signupHref`: adónde se crea la cuenta. `titleId`: id del título (para aria-labelledby).
// `art`: foto o grabado; con ella la tarjeta es la de la ventana de la portada (la imagen a un lado y el texto al otro).
// `footer`: HTML extra al final de la tarjeta (por ejemplo, «Ahora no» en la ventana de la portada).
export function inviteCard({ code = null, invited = false, signupHref = './login.html', titleId = 'rw-title', level = 2, footer = '', art = '' } = {}) {
    const h = `h${level}`;
    const strong = (value) => `<strong>${creditsText(value)}</strong>`;
    const hero = invited
        ? { pill: tr('Te invitaron', 'You were invited'), title: tr('Tu primer curso tiene premio', 'Your first course comes with a reward'),
            sub: tr(`Recibe ${creditsText(rules.referred)} al comprar tu primer curso`, `Get ${creditsText(rules.referred)} when you buy your first course`) }
        : { pill: tr(`Gana ${number(rules.referrer)}+ créditos`, `Earn ${number(rules.referrer)}+ credits`), title: tr('Invita y gana', 'Refer and earn'),
            sub: tr('por cada amigo que invites', 'for each friend you invite') };
    const steps = invited
        ? [['userPlus', tr('Crea tu cuenta gratis', 'Create your free account')],
            ['crown', tr(`Compra tu primer curso y recibe ${strong(rules.referred)}`, `Buy your first course and get ${strong(rules.referred)}`)],
            ['cap', tr('Úsalos como descuento en tu próximo curso', 'Use them as a discount on your next course')]]
        : [['bolt', tr('Comparte tu enlace de invitación', 'Share your invite link')],
            ['crown', tr(`Tu amigo recibe ${strong(rules.referred)} cuando compra su primer curso`, `Your friend gets ${strong(rules.referred)} when they buy their first course`)],
            ['userPlus', tr(`Tú recibes ${strong(rules.referrer)} por cada amigo que compre`, `You get ${strong(rules.referrer)} for each friend who buys`)]];
    const link = referralLink(code);
    const action = invited
        ? `<a class="rw-button is-wide" href="${signupHref}">${tr('Crear mi cuenta', 'Create my account')}</a>`
        : code
            ? `<p class="rw-label" id="${titleId}-link-label">${tr('Tu enlace de invitación:', 'Your invite link:')}</p>
                <div class="rw-link">${rwIcon('link')}<span class="rw-url" aria-labelledby="${titleId}-link-label">${esc(link)}</span>
                    <button class="rw-button" type="button" data-copy-invite="${esc(link)}">${tr('Copiar enlace', 'Copy link')}</button></div>
                <p class="rw-copied" role="status" aria-live="polite"></p>`
            : `<p class="rw-label">${tr('Tu enlace de invitación:', 'Your invite link:')}</p>
                <div class="rw-link is-locked">${rwIcon('link')}<span class="rw-url">${tr('Crea tu cuenta para obtener tu enlace', 'Create your account to get your link')}</span>
                    <a class="rw-button" href="${signupHref}">${tr('Obtener mi enlace', 'Get my link')}</a></div>`;
    if (art) return `<div class="rw-card has-art">
        <img class="rw-art" src="${art}" alt="" width="640" height="640" decoding="async">
        <div class="rw-body">
            <p class="rw-over">${hero.pill}</p>
            <${h} class="rw-title" id="${titleId}">${hero.title}</${h}>
            <p class="rw-sub">${hero.sub}</p>
            <ul class="rw-steps">${steps.map(([name, text]) => `<li>${rwIcon(name)}<span>${text}</span></li>`).join('')}</ul>
            ${action}
            <p class="rw-fine">${rulesText()}</p>
            ${footer}
        </div>
    </div>`;
    return `<div class="rw-card">
        <div class="rw-hero">
            <span class="rw-pill">${hero.pill}</span>
            <${h} class="rw-title" id="${titleId}">${hero.title}</${h}>
            <p class="rw-sub">${hero.sub}</p>
            <img class="rw-mark" src="./media/solara-flor.png" alt="" width="180" height="180" loading="lazy" decoding="async">
        </div>
        <p class="rw-label">${tr('Cómo funciona:', 'How it works:')}</p>
        <ul class="rw-steps">${steps.map(([name, text]) => `<li>${rwIcon(name)}<span>${text}</span></li>`).join('')}</ul>
        ${action}
        <p class="rw-fine">${rulesText()}</p>
        ${footer}
    </div>`;
}

// «Copiar enlace»: un solo oyente para todas las tarjetas de la página.
let copyReady = false;
export function setupInviteCopy() {
    if (copyReady) return;
    copyReady = true;
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-copy-invite]');
        if (!button) return;
        const status = button.closest('.rw-card')?.querySelector('.rw-copied');
        try {
            await navigator.clipboard.writeText(button.dataset.copyInvite);
            if (status) status.textContent = tr('¡Enlace copiado! Ya puedes pegarlo en un mensaje.', 'Link copied! You can paste it into a message.');
            button.textContent = tr('¡Copiado!', 'Copied!');
        } catch {
            // Sin permiso para el portapapeles: se selecciona el texto para copiarlo a mano.
            const url = button.parentElement.querySelector('.rw-url');
            getSelection().selectAllChildren(url);
            if (status) status.textContent = tr('Selecciona el enlace y cópialo con Ctrl+C.', 'Select the link and copy it with Ctrl+C.');
        }
        setTimeout(() => { button.textContent = tr('Copiar enlace', 'Copy link'); }, 2500);
    });
}
