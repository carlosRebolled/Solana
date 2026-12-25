// El formulario de tarjeta de PayPal, abierto dentro de la página (SDK v6), y la ventana para pagar con una cuenta de PayPal.
// Aquí no hay textos ni precios: eso es de pago.js y card-sheet.js. Los números de la tarjeta se escriben en un marco que es de
// PayPal: esta página no los puede leer.
const SDK = { live: 'https://www.paypal.com/web-sdk/v6/core', sandbox: 'https://www.sandbox.paypal.com/web-sdk/v6/core' };
const SLOW = 9_000; // desde aquí se dice que está tardando y se ofrece volver a intentarlo
const GIVE_UP = 45_000; // y desde aquí se deja de esperar

let script = null; // { node, loaded }
let tries = 0;
function loadSdk(env) {
    if (window.paypal?.createInstance) return Promise.resolve(window.paypal);
    if (!script) {
        // Con la misma dirección, el navegador seguiría esperando la descarga que se quedó a medias.
        const node = Object.assign(document.createElement('script'), { src: `${SDK[env] ?? SDK.live}${tries ? `?retry=${tries}` : ''}`, async: true });
        tries += 1;
        const loaded = new Promise((resolve, reject) => {
            node.onload = () => (window.paypal?.createInstance ? resolve(window.paypal) : node.onerror());
            node.onerror = () => { if (script?.node === node) script = null; node.remove(); reject(new Error('No cargó el SDK de PayPal')); };
        });
        script = { node, loaded };
        document.head.append(node);
    }
    return script.loaded;
}

// Una instancia por idioma y país. PayPal no conoce todas las combinaciones: si no conoce esa, se usa la de siempre.
const instances = new Map(); // idioma → { sdk, ready }
function instanceFor({ clientId, env, language, country }) {
    const locale = `${language}-${country || (language === 'es' ? 'CR' : 'US')}`;
    if (!instances.has(locale)) {
        const create = (sdk, value) => sdk.createInstance({ clientId, components: ['paypal-guest-payments', 'paypal-payments'], pageType: 'checkout', locale: value });
        const entry = { ready: false };
        entry.sdk = loadSdk(env).then((sdk) => create(sdk, locale).catch((error) => {
            if (error?.code !== 'ERR_DEV_UNSUPPORTED_LOCALE') throw error;
            return create(sdk, language === 'es' ? 'es-CR' : 'en-US');
        }));
        entry.sdk.then(() => { entry.ready = true; }, () => { if (instances.get(locale) === entry) instances.delete(locale); });
        instances.set(locale, entry);
    }
    return instances.get(locale).sdk;
}
// Olvida lo que se quedó esperando a PayPal, para que el intento siguiente empiece de nuevo en lugar de esperar lo mismo.
function dropStuck() {
    if (!window.paypal?.createInstance) { script?.node.remove(); script = null; }
    for (const [locale, { ready }] of instances) if (!ready) instances.delete(locale);
}

// Con el formulario ya puesto, espera a que se vea y deje de cambiar de alto: PayPal lo acomoda durante un segundo. La señal más segura
// de que ya se puede usar es que pone el foco en el número.
function settled(box) {
    return new Promise((resolve) => {
        let height = box.offsetHeight;
        let quiet = null;
        const seen = () => { clearTimeout(quiet); quiet = setTimeout(done, 280); };
        const observer = new ResizeObserver(() => { if (box.offsetHeight !== height) { height = box.offsetHeight; seen(); } });
        const last = setTimeout(done, 5000);
        // Se mira también cada poco: si el foco pasa de un formulario al siguiente, el navegador no avisa.
        const look = setInterval(() => { if (box.contains(document.activeElement)) { clearInterval(look); seen(); } }, 120);
        function done() {
            observer.disconnect();
            clearInterval(look);
            removeEventListener('blur', seen);
            for (const timer of [quiet, last]) clearTimeout(timer);
            resolve();
        }
        addEventListener('blur', seen);
        observer.observe(box);
    });
}

// PayPal pone el foco en el número de la tarjeta al abrir. Está bien si la persona acaba de llegar: puede escribir de una vez (y si se le
// quita, PayPal marca el número con un error que nadie cometió). Si ya estaba en otro campo, se le devuelve. La página nunca se mueve.
// Devuelve la función que deja de vigilar.
function guardFocus(box, invited) {
    const from = document.activeElement;
    let top = scrollY;
    let last = from;
    let moving = false; // la persona está moviendo la página: no se le lleva la contraria
    let still = null;
    const track = ({ target }) => { if (!box.contains(target)) last = target; };
    const byHand = () => { moving = true; clearTimeout(still); still = setTimeout(() => { moving = false; }, 400); };
    // El navegador baja hasta el número un instante después de poner el foco. Solo se deshace ese salto: lo que se mueva después se respeta.
    const hold = () => { take(); if (!taken || moving || performance.now() - taken > 250) top = scrollY; else if (scrollY !== top) scrollTo({ top, behavior: 'instant' }); };
    let taken = 0; // cuándo se llevó el foco
    const take = () => {
        if (taken || !box.contains(document.activeElement)) return;
        taken = performance.now(); // antes del salto, para saber a dónde volver
        if (last?.isConnected && last !== document.body && !(invited && last === from)) setTimeout(() => last.focus({ preventScroll: true }));
    };
    const blurred = () => { take(); setTimeout(take); };
    document.addEventListener('focusin', track);
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, byHand, { passive: true });
    addEventListener('scroll', hold, { passive: true });
    addEventListener('blur', blurred);
    // Con el foco ya puesto se deja de vigilar en el acto; si no, medio segundo más por si llega.
    return () => setTimeout(() => {
        document.removeEventListener('focusin', track);
        for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) removeEventListener(type, byHand);
        removeEventListener('scroll', hold);
        removeEventListener('blur', blurred);
    }, box.contains(document.activeElement) || taken ? 0 : 500);
}

const quietly = (run) => { try { run?.(); } catch { /* ya estaba cerrada */ } };

// El marco de PayPal trae un nombre técnico («paypal_card_form»), y es lo que lee un lector de pantalla al entrar.
function nameFrame(box, title) {
    for (const host of box.querySelectorAll('paypal-sdk-iframe, iframe')) {
        for (const node of [host, ...(host.shadowRoot?.querySelectorAll('iframe') ?? [])]) node.title = title;
    }
}

// `box`: dónde va el formulario. `config()`: { clientId, env, language, country, title }. `request(fresh)`: pide el pedido al servidor.
// `cancel(pedido)`: lo suelta. `on`: opening, slow, open, closed (la X) → true si ese pedido ya no se usa, warned (PayPal no aceptó un dato y el
// formulario sigue abierto), broken(si ya había pedido), refused(error del servidor), approve(pedido, si fue con la cuenta) → 'again' para
// abrirla otra vez, accountReady(sí o no), accountOpen y accountClosed(hubo un error).
export function paypalPayment({ box, config, request, cancel, on }) {
    let turn = 0; // solo vale el último formulario que se pidió: los demás ya no cobran ni avisan
    let live = null; // { card, account, order, paypalOrder, used }: con `used`, ya se aprobó un pago de ese pedido
    let queue = Promise.resolve();
    let stuck = false; // algo no contestó: el intento siguiente no lo espera
    let approving = false;

    // Quita el formulario y deja, si se puede, el camino de la cuenta de PayPal.
    function dropCard() {
        if (live?.card) quietly(() => live.card.destroy?.());
        if (live) live.card = null;
        box.replaceChildren();
    }
    // Suelta el pedido sin pagar, con los créditos que apartó. Va en la misma cola que los pedidos: el siguiente se pide cuando este ya se soltó.
    function release() {
        const order = live?.order;
        if (!order || live.used) return;
        live.order = null;
        live.paypalOrder = null;
        queue = queue.then(() => cancel(order)).catch(() => { /* el servidor lo cancela al hacer otro */ });
    }
    function close({ free = false } = {}) {
        turn += 1;
        if (free) release();
        dropCard();
        if (live?.account) quietly(() => live.account.destroy?.());
        live = null;
        on.accountReady(false);
    }

    // Un cobro a la vez: mientras se confirma uno, otra aprobación no hace nada.
    async function approve(session, byAccount) {
        if (approving || !session.order) return 'done';
        approving = true;
        session.used = true;
        try { return await on.approve(session.order, byAccount); } finally { approving = false; }
    }

    // Los pedidos van de uno en uno: el servidor cancela el anterior al hacer otro, y así siempre queda el último.
    function orderFor(session, current, fresh) {
        const ordered = queue.then(() => {
            if (!current()) throw new Error('Ya se pidió otro');
            return request(fresh);
        });
        queue = ordered.catch(() => { /* el siguiente no depende de este */ });
        session.paypalOrder = ordered.then((order) => { session.order = order; return { orderId: order.paypalOrderId }; });
        session.paypalOrder.catch(() => { /* lo atiende quien lo pidió */ });
        return ordered;
    }

    // `invited`: la persona pidió abrirla, así que PayPal puede dejar el foco en el número. `fresh`: con un pedido nuevo.
    async function open({ invited = false, fresh = false } = {}) {
        close();
        if (stuck) { stuck = false; dropStuck(); queue = Promise.resolve(); }
        const mine = turn;
        const current = () => mine === turn;
        on.opening();
        const slow = setTimeout(() => { if (current()) { stuck = true; on.slow(); } }, SLOW);
        const freeFocus = guardFocus(box, invited);
        const step = { opened: false }; // mientras abre, un error de PayPal se atiende aquí abajo, no en onError
        const failure = new Promise((resolve, reject) => { step.fail = reject; });
        failure.catch(() => { /* se atiende abajo */ });
        const stop = setTimeout(() => step.fail(new Error('PayPal tardó demasiado')), GIVE_UP);
        const session = { card: null, account: null, order: null, paypalOrder: null, used: false };
        let refusal = null;
        try {
            const ordered = orderFor(session, current, fresh);
            ordered.catch((error) => { refusal = error; });
            const sdk = await Promise.race([instanceFor(config()), failure]);
            if (!current()) return;
            const card = await Promise.race([sdk.createPayPalGuestOneTimePaymentSession(cardAnswers(current, session, step)), failure]);
            if (!current()) { quietly(() => card.destroy?.()); return; }
            // La cuenta de PayPal usa el mismo pedido: entre los dos caminos solo se puede cobrar una vez.
            live = Object.assign(session, { card, account: sdk.createPayPalOneTimePaymentSession(accountAnswers(current, session)) });
            const container = document.createElement('paypal-basic-card-container');
            const button = document.createElement('paypal-basic-card-button');
            container.append(button);
            box.replaceChildren(container);
            const started = card.start({ presentationMode: 'auto', targetElement: button }, session.paypalOrder);
            started.catch(() => { /* se atiende abajo */ });
            await Promise.race([ordered, failure]);
            if (!current()) return;
            on.accountReady(true);
            await Promise.race([started, failure]);
            if (!current()) return;
            await Promise.race([settled(box), failure]);
            if (!current() || live?.card !== card) return;
            stuck = false;
            step.opened = true;
            nameFrame(box, config().title);
            on.open();
        } catch (error) {
            if (!current()) return;
            if (refusal) { close(); on.refused(refusal); return; }
            // El pedido que ya estaba abierto no sirvió en PayPal: se intenta una vez con uno nuevo.
            if (session.order?.reused && !fresh) { await open({ invited, fresh: true }); return; }
            const hadOrder = Boolean(session.order);
            if (hadOrder && live?.account) dropCard(); else close();
            on.broken(hadOrder);
        } finally {
            clearTimeout(slow);
            clearTimeout(stop);
            freeFocus();
        }
    }

    function cardAnswers(current, session, step) {
        // La tarjeta fue rechazada: se abre otra vez, con una sesión nueva, cuando PayPal termine de cerrar esta. Va con un pedido nuevo (el
        // servidor cancela el anterior): con el mismo, PayPal ya no trae escritos el nombre y el apellido.
        let again = null;
        const reopen = () => { clearTimeout(again); again = null; if (current()) open({ invited: true, fresh: true }); };
        const useless = () => !current() || approving || !live?.card;
        return {
            onApprove: async () => {
                if (!current() || await approve(session, false) !== 'again' || !current()) return;
                on.accountReady(false); // ese pedido se va a cancelar: la cuenta de PayPal espera al que sigue
                again = setTimeout(reopen, 3000);
            },
            onComplete: () => { if (again) reopen(); },
            onCancel: () => { if (useless()) return; dropCard(); if (on.closed()) release(); },
            onWarn: () => { if (!useless()) on.warned(); },
            onError: (error) => {
                if (useless()) return;
                if (!step.opened) { step.fail(error); return; }
                dropCard();
                on.broken(true);
            }
        };
    }

    function accountAnswers(current, session) {
        return {
            onApprove: async () => { if (current() && await approve(session, true) === 'again' && current()) open({ invited: true, fresh: true }); },
            onCancel: () => { if (current() && !approving) on.accountClosed(false); },
            onError: () => { if (current() && !approving) on.accountClosed(true); }
        };
    }

    // Va en el mismo toque: si no, el navegador no deja abrir la ventana.
    function openAccount() {
        if (!live?.account || approving) return;
        const mine = turn;
        const session = live;
        on.accountOpen();
        // Al cerrar la tarjeta con la X su pedido se soltó: se pide otro mientras se abre la ventana.
        if (!session.paypalOrder) orderFor(session, () => mine === turn, true).catch((error) => { if (mine === turn) { close(); on.refused(error); } });
        // Siempre la misma ventana («auto» a veces usa la de pagos del navegador, que no avisa al cerrarse). Si el navegador la bloquea, PayPal
        // se abre encima de la página.
        const { account, paypalOrder } = session;
        account.start({ presentationMode: 'popup' }, paypalOrder)
            .catch((error) => { if (!error?.isRecoverable) throw error; return account.start({ presentationMode: 'modal' }, paypalOrder); })
            .catch(() => { if (mine === turn && !approving) on.accountClosed(true); });
    }

    return { open, close, release, openAccount, rename: () => nameFrame(box, config().title) };
}
