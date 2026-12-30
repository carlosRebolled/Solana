// Guardado del campus en la cuenta (site/js/campus-sync.js y backend.js) con un servidor simulado: varios dispositivos, sin
// conexión, sesión vencida, cambio de cuenta y carrito. Las páginas se marcan como «production» (igual que hace
// server/src/controllers/PageController.js) y /api se responde aquí; el servidor une los cambios con su propio código.
import { createServer as createHttpServer } from 'node:http';
import { test, expect } from '@playwright/test';
import { mergeState } from '../../server/src/lib/stateMerge.js';
import * as site from '../../site/js/data.js';
import { answerAsk } from './ask.mjs';

const PROGRESS = 'solara-demo-progress';
const NOTES = 'solara-demo-notes';
const FAVORITES = 'solara-demo-favorites';
const CART = 'solara-demo-cart';

const person = (id) => ({ id, email: `${id}@example.com`, name: id, firstName: id, lastName: 'Prueba', role: 'student', country: 'CR', createdAt: '2026-11-02T12:00:00.000Z', missing: [] });
const siteData = {
    courses: site.courses, englishCourses: site.englishCourses, schools: site.schools, paths: site.paths,
    settings: { salesPage: site.salesPage, contactInfo: site.contactInfo, access: site.access, discountContactEmail: site.mailboxes.support },
    payments: { paypal: { enabled: false, clientId: null, currency: 'USD' }, demo: false }, rewards: site.rewardRules, passwordRecovery: true, quickSignIn: []
};

// `state[persona][clave]` es lo guardado; `puts`, lo que llegó. `answer(persona, clave)` puede forzar otra respuesta, `delay` es
// la demora, `earned` los créditos que da cada guardado y con `lost` el cambio se guarda pero la respuesta no vuelve.
const createServer = () => ({ state: {}, puts: [], answer: () => null, me: {}, delay: 0, earned: 0, lost: false });

// Un dispositivo: un navegador con su propia sesión (`user`) y su propio almacenamiento.
async function openDevice(browser, server, user, { page: path = 'catalog.html', store = {} } = {}) {
    const context = await browser.newContext();
    const device = { context, user, down: false };
    await context.addInitScript((values) => {
        if (localStorage.getItem('prueba')) return;
        for (const [key, value] of Object.entries({ prueba: '1', 'solara-language': '["es"]', 'solara-referral-off': 'pruebas', ...values })) localStorage.setItem(key, value);
    }, store);
    await context.addInitScript(() => {
        window.events = [];
        for (const name of ['solara:sync', 'solara:state', 'solara:credits', 'solara:account']) addEventListener(name, ({ detail }) => window.events.push([name.slice(7), detail]));
    });
    await context.route((url) => url.pathname.endsWith('.html'), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="solara-env" content="production">') });
    });
    await context.route('**/api/**', async (route) => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        const key = `${request.method()} ${pathname}`;
        if (device.down === true) return route.abort();
        if (device.down === key) return route.fulfill({ status: 500, json: { error: { code: 'server_error', message: 'Falla' } } });
        const id = device.user;
        const state = server.state[id] ??= {};
        if (key === 'GET /api/site-data') return route.fulfill({ json: server.catalog?.() ?? siteData });
        if (key === 'GET /api/me') return route.fulfill({ json: id ? { user: person(id), enrollments: [], purchases: [], state, rewards: null, ...server.me[id] } : { user: null } });
        if (key === 'POST /api/auth/logout') { device.user = null; return route.fulfill({ json: { ok: true } }); }
        if (!pathname.startsWith('/api/me/state/')) return route.fulfill({ json: { ok: true, posts: [], certificates: [] } });
        const name = decodeURIComponent(pathname.split('/').pop());
        const { value, base, lessons } = request.postDataJSON();
        server.puts.push({ id, name, value, base, lessons });
        if (server.delay) await new Promise((resolve) => { setTimeout(resolve, server.delay); });
        const forced = server.answer(id, name) ?? (!id ? [401, 'unauthorized'] : request.headers()['x-solara-account'] !== id ? [409, 'other_account'] : null);
        if (forced) return route.fulfill({ status: forced[0], json: { error: { code: forced[1], message: forced[2] ?? 'No se guardó.', details: forced[3] } } });
        state[name] = mergeState(name, { base, mine: value, theirs: state[name] ?? null });
        if (server.lost) return route.abort();
        return route.fulfill({ json: { ok: true, earned: server.earned, ...(state[name] === value ? {} : { value: state[name] }) } });
    });
    device.page = await context.newPage();
    device.open = async (to = path) => { await device.page.goto(`./${to}`); await device.ready(); };
    device.ready = () => device.page.waitForFunction(() => document.readyState === 'complete' && import('./js/data.js').then(() => true));
    device.write = (key, value) => device.page.evaluate(([name, text]) => localStorage.setItem(name, text), [key, JSON.stringify(value)]);
    device.read = (key) => device.page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
    device.call = (name) => device.page.evaluate((method) => import('./js/backend.js').then((backend) => backend[method]()).then(() => 'bien', (error) => error.message), name);
    device.events = (name) => device.page.evaluate((only) => window.events.filter(([event]) => event === only).map(([, detail]) => detail?.state ?? detail?.keys ?? null), name);
    device.unsent = () => device.page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('solara-unsent:')).map((key) => key.slice(14)));
    // Todo lo que campus-sync.js deja anotado; vacío cuando no falta nada.
    device.notes = () => device.page.evaluate(() => Object.keys(localStorage).filter((key) => /^solara-(unsent|tried|lessons)/.test(key)));
    await device.open();
    return device;
}

// Lo que se envía al cerrar la página no pasa por `context.route`: para probarlo hace falta un servidor de verdad, con las
// páginas del sitio y la cuenta de Ana.
async function realServer(baseURL) {
    const [state, puts] = [{}, []];
    const server = createHttpServer(async (request, response) => {
        const { pathname } = new URL(request.url, baseURL);
        const json = (body) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
        if (pathname === '/api/site-data') return json(siteData);
        if (pathname === '/api/me') return json({ user: person('ana'), enrollments: [], purchases: [], state, rewards: null });
        if (pathname.startsWith('/api/me/state/')) {
            const chunks = [];
            for await (const chunk of request) chunks.push(chunk);
            const { value, base } = JSON.parse(Buffer.concat(chunks));
            const key = decodeURIComponent(pathname.split('/').pop());
            puts.push({ key, value, base });
            state[key] = mergeState(key, { base, mine: value, theirs: state[key] ?? null });
            return json({ ok: true, earned: 0, ...(state[key] === value ? {} : { value: state[key] }) });
        }
        if (pathname.startsWith('/api/')) return json({ ok: true, posts: [], certificates: [] });
        const file = await fetch(new URL(request.url, baseURL));
        const body = Buffer.from(await file.arrayBuffer());
        return response.writeHead(file.status, { 'Content-Type': file.headers.get('Content-Type') ?? 'text/plain' })
            .end(pathname.endsWith('.html') ? body.toString().replace('<head>', '<head><meta name="solara-env" content="production">') : body);
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    return { origin: `http://127.0.0.1:${server.address().port}`, state, puts, close: () => { server.closeAllConnections(); server.close(); } };
}

test('dos dispositivos con la misma cuenta: queda lo de los dos', { tag: '@esencial' }, async ({ browser }) => {
    const server = createServer();
    server.state.ana = { [PROGRESS]: '["campo:0"]', [NOTES]: '{"campo":"primera"}' };
    const [phone, laptop] = await Promise.all([openDevice(browser, server, 'ana'), openDevice(browser, server, 'ana')]);
    await phone.write(PROGRESS, ['campo:0', 'campo:1']);
    await phone.write(NOTES, { campo: 'primera\ndesde el teléfono' });
    expect(await phone.call('flush')).toBe('bien');
    // La computadora estaba abierta desde antes y no lo sabía.
    await laptop.write(PROGRESS, ['campo:0', 'sendero:0']);
    await laptop.write(NOTES, { campo: 'primera\ndesde la computadora' });
    await laptop.call('flush');
    expect(JSON.parse(server.state.ana[PROGRESS]).sort()).toEqual(['campo:0', 'campo:1', 'sendero:0']);
    expect(JSON.parse(server.state.ana[NOTES]).campo.split('\n').sort()).toEqual(['desde el teléfono', 'desde la computadora', 'primera']);
    expect((await laptop.read(PROGRESS)).sort()).toEqual(['campo:0', 'campo:1', 'sendero:0']);
    expect(await laptop.events('state')).toEqual([[PROGRESS, NOTES]]);
    // El teléfono lo recibe al volver a consultar la cuenta, y quitar algo se respeta en los dos.
    await phone.call('refreshAccount');
    expect((await phone.read(PROGRESS)).sort()).toEqual(['campo:0', 'campo:1', 'sendero:0']);
    await phone.write(PROGRESS, ['campo:0', 'sendero:0']);
    await phone.call('flush');
    await laptop.call('refreshAccount');
    expect((await laptop.read(PROGRESS)).sort()).toEqual(['campo:0', 'sendero:0']);
    await Promise.all([phone.context.close(), laptop.context.close()]);
});

test('se guarda solo, y lo que cambia mientras se envía también llega', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana');
    await device.write(FAVORITES, ['campo']);
    await expect.poll(() => server.state.ana[FAVORITES], { timeout: 5000 }).toBe('["campo"]');
    await expect.poll(() => device.unsent()).toEqual([]);
    expect(await device.events('sync')).toEqual(['saving', 'saved']);
    // Otro cambio con el primero todavía en camino.
    server.delay = 400;
    await device.write(FAVORITES, ['campo', 'sendero']);
    const sending = device.call('flush');
    await expect.poll(() => server.puts.length).toBe(2);
    await device.write(FAVORITES, ['sendero']);
    await sending;
    await device.call('flush');
    expect(server.state.ana[FAVORITES]).toBe('["sendero"]');
    expect(server.puts.slice(-2).map(({ value, base }) => [value, base])).toEqual([['["campo","sendero"]', '["campo"]'], ['["sendero"]', '["campo","sendero"]']]);
    // Escribir lo mismo no envía nada.
    const before = server.puts.length;
    await device.write(FAVORITES, ['sendero']);
    await device.call('flush');
    expect(server.puts).toHaveLength(before);
    await device.context.close();
});

test('sin conexión no se pierde nada: se envía al volver, aunque se haya recargado la página', { tag: '@esencial' }, async ({ browser }) => {
    const server = createServer();
    server.state.ana = { [PROGRESS]: '["campo:0"]' };
    const device = await openDevice(browser, server, 'ana');
    device.down = true;
    await device.write(PROGRESS, ['campo:0', 'campo:1']);
    await device.call('flush');
    expect(await device.events('sync')).toEqual(['saving', 'offline']);
    // La página se recarga con la cuenta todavía sin responder: no es lo mismo que haber cerrado la sesión.
    await device.open();
    expect(await device.page.evaluate(() => import('./js/backend.js').then(({ connection, account }) => [connection, account.user]))).toEqual([{ site: false, account: false }, null]);
    expect(await device.read(PROGRESS)).toEqual(['campo:0', 'campo:1']);
    device.down = false;
    await device.open();
    await expect.poll(() => server.state.ana[PROGRESS]).toBe('["campo:0","campo:1"]');
    expect(await device.read(PROGRESS)).toEqual(['campo:0', 'campo:1']);
    // Sin recargar, al volver la red.
    device.down = true;
    await device.write(NOTES, { campo: 'en el bosque' });
    await device.call('flush');
    device.down = false;
    await device.page.evaluate(() => dispatchEvent(new Event('online')));
    await expect.poll(() => server.state.ana[NOTES]).toBe('{"campo":"en el bosque"}');
    await expect.poll(() => device.unsent()).toEqual([]);
    await device.context.close();
});

test('si la sesión venció, lo pendiente espera a esa persona; con otra cuenta no se mezcla', async ({ browser }) => {
    const server = createServer();
    server.state.ana = { [NOTES]: '{"campo":"antes"}' };
    const device = await openDevice(browser, server, 'ana');
    device.user = null;
    await device.write(NOTES, { campo: 'antes\ndespués' });
    await device.call('flush');
    expect(await device.events('sync')).toEqual(['saving', 'expired']);
    const tries = server.puts.length;
    await device.write(FAVORITES, ['campo']);
    await device.call('flush');
    expect(server.puts, 'no insiste sin sesión').toHaveLength(tries);
    const message = { get: () => device.page.evaluate(() => sessionStorage.getItem('solara-feedback-draft')), set: () => device.page.evaluate(() => sessionStorage.setItem('solara-feedback-draft', '{"help":{"message":"queja de Ana"}}')) };
    await message.set();
    device.user = 'ana';
    await device.open();
    await expect.poll(() => [server.state.ana[NOTES], server.state.ana[FAVORITES]]).toEqual(['{"campo":"antes\\ndespués"}', '["campo"]']);
    expect(await message.get(), 'su mensaje a medio escribir sigue').toContain('queja de Ana');

    // Vence otra vez y entra otra persona: ni ve ni recibe lo de Ana.
    device.user = null;
    await device.write(NOTES, { campo: 'privado de Ana' });
    await device.call('flush');
    device.user = 'beto';
    await device.open();
    await device.call('flush');
    expect(server.state.beto).toEqual({});
    expect([await device.read(NOTES), await device.unsent(), await message.get()]).toEqual([null, [], null]);
    await device.context.close();
});

test('volvió a entrar en otra pestaña: al regresar a esta se guarda enseguida, sin esperar un minuto', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana', { page: 'campus.html' });
    const notice = device.page.locator('#campus-sync');
    device.user = null;
    await device.write(NOTES, { campo: 'hola' });
    await device.call('flush');
    await expect(notice).toContainText('Tu sesión venció');
    device.user = 'ana';
    await device.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => server.state.ana[NOTES]).toBe('{"campo":"hola"}');
    await expect(notice).toHaveText('Cambios guardados en tu cuenta.');
    await device.context.close();
});

test('dos pestañas del campus: «Sin conexión» se quita en las dos y los créditos ganados se ven en las dos', async ({ browser }) => {
    const server = createServer();
    const rewards = (balance) => ({ ana: { rewards: { balance, history: [], reviewed: [], earned: {} } } });
    server.me = rewards(20);
    const device = await openDevice(browser, server, 'ana', { page: 'campus.html' });
    const other = await device.context.newPage();
    await other.goto('./campus.html');
    const pages = [device.page, other];
    for (const page of pages) await expect(page.locator('#campus-credits')).toContainText('20');
    device.down = true;
    await device.write(FAVORITES, ['campo']);
    await device.call('flush');
    await other.evaluate(() => import('./js/backend.js').then(({ flush }) => flush()));
    for (const page of pages) await expect(page.locator('#campus-sync')).toContainText('Sin conexión');
    device.down = false;
    Object.assign(server, { earned: 195, me: rewards(215) });
    await device.call('flush');
    for (const page of pages) {
        await expect(page.locator('#campus-sync')).toHaveText('Cambios guardados en tu cuenta.');
        await expect(page.locator('#campus-credits')).toContainText('215');
        await expect(page.locator('.campus-toast', { hasText: '195' })).toBeVisible();
    }
    await device.context.close();
});

test('una pestaña que quedó con otra cuenta se vuelve a cargar y no guarda en la cuenta equivocada', { tag: '@esencial' }, async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana');
    const owner = () => device.page.evaluate(() => import('./js/backend.js').then(({ account }) => account.user?.id ?? null)).catch(() => 'cargando');
    device.user = 'beto';
    await device.write(NOTES, { campo: 'privado de Ana' });
    await device.page.evaluate(() => { import('./js/backend.js').then(({ flush }) => flush()); });
    await expect.poll(owner).toBe('beto');
    expect(server.state.beto).toEqual({});
    // Si en otra pestaña se cierra la sesión, esta también se vuelve a cargar.
    const other = await device.context.newPage();
    await other.goto('./catalog.html');
    await other.waitForFunction(() => import('./js/data.js').then(() => true));
    await other.evaluate(() => import('./js/backend.js').then(({ logout }) => logout()));
    await expect.poll(owner).toBe(null);
    expect(await device.page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('solara-demo') || key === 'solara-account'))).toEqual([]);
    await device.context.close();
});

test('si ya entró otra persona, la pestaña que quedó atrás no anota nada para la cuenta nueva', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana');
    // Beto entró en otra pestaña y esta todavía no se vuelve a cargar (el aviso no llega a la misma pestaña que escribe).
    await device.page.evaluate(() => localStorage.setItem('solara-account', 'beto'));
    device.user = 'beto';
    await device.write(NOTES, { campo: 'privado de Ana' });
    await device.page.evaluate(() => localStorage.removeItem('solara-demo-progress'));
    expect(await device.read(NOTES)).toBe(null);
    expect(await device.notes()).toEqual([]);
    await device.open();
    expect(server.state.beto).toEqual({});
    expect(server.puts).toEqual([]);
    // Lo que escribe Beto sí se guarda.
    await device.write(NOTES, { campo: 'de Beto' });
    await expect.poll(() => server.state.beto[NOTES]).toBe(JSON.stringify({ campo: 'de Beto' }));
    await device.context.close();
});

test('cerrar sesión: envía lo último y, si no hay conexión, avisa y la sesión sigue abierta', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana');
    await device.write(NOTES, { campo: 'última nota' });
    device.down = true;
    expect(await device.call('logout')).toBe('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    expect(await device.page.evaluate(() => import('./js/backend.js').then(({ account }) => [account.user?.id, localStorage.getItem('solara-account')]))).toEqual(['ana', 'ana']);
    expect(await device.read(NOTES)).toEqual({ campo: 'última nota' });
    device.down = false;
    expect(await device.call('logout')).toBe('bien');
    expect(server.state.ana[NOTES]).toBe('{"campo":"última nota"}');
    expect([await device.read(NOTES), await device.unsent()]).toEqual([null, []]);
    await device.context.close();
});

test('el carrito llenado antes de iniciar sesión se conserva; el de otra persona no', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, null, { store: { [CART]: '["campo"]' } });
    device.user = 'ana';
    await device.open();
    expect(await device.read(CART)).toEqual(['campo']);
    // Un error pasajero al consultar la cuenta no la cierra ni vacía nada.
    device.down = 'GET /api/me';
    await device.open();
    expect(await device.page.evaluate(() => localStorage.getItem('solara-account'))).toBe('ana');
    device.down = false;
    await device.open();
    expect(await device.read(CART)).toEqual(['campo']);
    device.user = 'beto';
    await device.open();
    expect(await device.read(CART)).toBeNull();
    await device.context.close();
});

test('lo borrado en un dispositivo no vuelve desde otro, y lo que el servidor rechaza no se repite sin fin', async ({ browser }) => {
    const server = createServer();
    const activity = 'solara-demo-activity';
    server.state.ana = { [activity]: '{"2026-12-20":{"lessons":1,"seconds":60}}' };
    const [first, second] = await Promise.all([openDevice(browser, server, 'ana'), openDevice(browser, server, 'ana')]);
    await first.page.evaluate((key) => localStorage.removeItem(key), activity);
    await first.call('flush');
    expect(server.state.ana[activity]).toBe('{}');
    await second.open();
    await second.write(activity, { '2026-12-22': { lessons: 1, seconds: 0 } });
    await second.call('flush');
    expect(server.state.ana[activity]).toBe('{"2026-12-22":{"lessons":1,"seconds":0}}');

    server.answer = (id, name) => (name === NOTES ? [400, 'bad_request', 'Hay demasiado para guardar.'] : null);
    await first.write(NOTES, { campo: 'muy larga' });
    await first.write(FAVORITES, ['campo']);
    await first.call('flush');
    await first.call('flush');
    expect(server.puts.filter(({ name }) => name === NOTES)).toHaveLength(1);
    expect(server.state.ana[FAVORITES], 'lo demás sí se guarda').toBe('["campo"]');
    expect((await first.events('sync')).at(-1)).toBe('rejected');
    server.answer = () => null;
    await first.write(NOTES, { campo: 'corta' });
    await first.call('flush');
    expect(server.state.ana[NOTES]).toBe('{"campo":"corta"}');
    expect((await first.events('sync')).at(-1)).toBe('saved');
    await Promise.all([first.context.close(), second.context.close()]);
});

test('el tiempo de estudio no se cuenta doble con dos pestañas a la vez', async ({ browser }) => {
    const server = createServer();
    const activity = 'solara-demo-activity';
    const sent = () => server.puts.filter(({ name }) => name === activity).length;
    const device = await openDevice(browser, server, 'ana');
    const other = await device.context.newPage();
    await other.goto('./catalog.html');
    await other.waitForFunction(() => import('./js/data.js').then(() => true));
    server.delay = 300;
    await device.write(activity, { '2026-12-22': { lessons: 0, seconds: 60 } });
    const flush = () => import('./js/backend.js').then((backend) => backend.flush());
    await Promise.all([device.page.evaluate(flush), other.evaluate(flush)]);
    expect([sent(), server.state.ana[activity]]).toEqual([1, '{"2026-12-22":{"lessons":0,"seconds":60}}']);
    await device.context.close();
});

test('al salir de la página se envía lo último, y el tiempo de estudio no se cuenta doble', async ({ browser, baseURL }) => {
    const server = await realServer(baseURL);
    const activity = 'solara-demo-activity';
    const study = (seconds) => JSON.stringify({ '2026-12-22': { lessons: 0, seconds } });
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const open = async (path) => { await page.goto(`${server.origin}/${path}`); await page.waitForFunction(() => document.readyState === 'complete' && import('./js/data.js').then(() => true)); };
    const notes = () => page.evaluate(() => Object.keys(localStorage).filter((key) => /^solara-(unsent|tried)/.test(key)));
    try {
        await open('catalog.html');
        let seconds = 60;
        // Se va a otra página con el video andando. Las pantallas anotan el último tramo con el aviso «solara:leaving», que
        // llega antes del envío final; si algo se anotara después, sale en la próxima visita.
        for (const moment of ['solara:leaving', 'pagehide']) {
            const early = moment === 'solara:leaving';
            const sent = server.puts.length;
            await page.evaluate(([key, value]) => localStorage.setItem(key, value), [activity, study(seconds)]);
            await page.evaluate(([key, value, name]) => addEventListener(name, () => localStorage.setItem(key, value)), [activity, study(seconds + 3), moment]);
            await page.goto('about:blank');
            await expect.poll(() => server.puts.length, 'sale al cerrar').toBe(sent + 1);
            expect(server.state[activity]).toBe(study(early ? seconds + 3 : seconds));
            await open('blog.html');
            await expect.poll(() => server.state[activity], moment).toBe(study(seconds + 3));
            await expect.poll(notes).toEqual([]);
            expect(server.state[activity]).toBe(study(seconds + 3));
            seconds += 20;
        }
    } finally {
        await context.close();
        server.close();
    }
});

test('si un envío se guarda pero la respuesta se pierde, no se repite nada', async ({ browser }) => {
    const server = createServer();
    const activity = 'solara-demo-activity';
    server.state.ana = { [NOTES]: '{"campo":"Salida 1"}', [activity]: '{"2026-12-22":{"lessons":0,"seconds":100}}' };
    const device = await openDevice(browser, server, 'ana');
    const study = (lessons, seconds) => ({ '2026-12-22': { lessons, seconds } });
    const now = () => [JSON.parse(server.state.ana[NOTES]).campo, JSON.parse(server.state.ana[activity])['2026-12-22']];
    server.lost = true;
    await device.write(NOTES, { campo: 'Salida 1\nVimos un tuc' });
    await device.write(activity, study(1, 130));
    await device.call('flush');
    expect(await device.events('sync')).toEqual(['saving', 'offline']);
    server.lost = false;
    await device.write(NOTES, { campo: 'Salida 1\nVimos un tucán en el río' });
    await device.write(activity, study(1, 170));
    await device.call('flush');
    expect(now()).toEqual(['Salida 1\nVimos un tucán en el río', { lessons: 1, seconds: 170 }]);
    expect([await device.read(NOTES), await device.notes()]).toEqual([{ campo: 'Salida 1\nVimos un tucán en el río' }, []]);
    // Lo mismo si la página se vuelve a cargar entre un envío y el otro.
    server.lost = true;
    await device.write(NOTES, { campo: 'Salida 1\nVimos un tucán en el río\nY un perez' });
    await device.write(activity, study(1, 200));
    await device.call('flush');
    await device.write(NOTES, { campo: 'Salida 1\nVimos un tucán en el río\nY un perezoso' });
    await device.write(activity, study(2, 215));
    server.lost = false;
    await device.open();
    await expect.poll(now).toEqual(['Salida 1\nVimos un tucán en el río\nY un perezoso', { lessons: 2, seconds: 215 }]);
    await expect.poll(() => device.notes()).toEqual([]);
    await device.context.close();
});

test('cerrar sesión con cambios que la cuenta no tiene: primero pregunta', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana', { page: 'campus.html' });
    const answer = await answerAsk(device.page);
    const { asked } = answer;
    answer.accept = false;
    server.answer = (id, name) => (name === NOTES ? [400, 'bad_request', 'Hay demasiado para guardar.'] : null);
    await device.write(NOTES, { campo: 'muy larga' });
    await device.page.locator('#campus-logout').click();
    await expect.poll(() => asked).toEqual(['¿Cerrar la sesión de todas formas? Hay cambios que todavía no se guardaron en tu cuenta. Si la cierras ahora, esos cambios se pierden.']);
    expect([device.user, await device.read(NOTES)]).toEqual(['ana', { campo: 'muy larga' }]);
    // Con la sesión vencida se dice que basta con volver a entrar.
    server.answer = () => null;
    device.user = null;
    await device.write(NOTES, { campo: 'otra' });
    await device.page.locator('#campus-logout').click();
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]).toContain('Si entras de nuevo, se guardan.');
    expect(await device.read(NOTES)).toEqual({ campo: 'otra' });
    answer.accept = true;
    await device.page.evaluate(() => sessionStorage.setItem('solara-feedback-draft', '{"help":{"message":"queja"}}'));
    await device.page.locator('#campus-logout').click();
    await expect(device.page).toHaveURL(/login\.html$/);
    await device.ready();
    expect(await device.page.evaluate(() => sessionStorage.getItem('solara-feedback-draft'))).toBeNull();
    expect([await device.read(NOTES), await device.notes()]).toEqual([null, []]);
    await device.context.close();
});

test('si las clases cambiaron de orden con la página abierta, no se marca una por otra', async ({ browser }) => {
    const server = createServer();
    const versions = (campo) => ({ courses: site.courses.map((course) => ({ ...course, lessonsVersion: course.id === 'campo' ? campo : 0 })) });
    const original = siteData.courses;
    server.state.ana = { [PROGRESS]: '["campo:1"]' };
    try {
        Object.assign(siteData, versions(4));
        const device = await openDevice(browser, server, 'ana', { page: 'campus.html' });
        // El panel mueve las clases: lo guardado pasa al número nuevo.
        server.state.ana[PROGRESS] = '["campo:2"]';
        server.answer = (id, name) => {
            if (name !== PROGRESS) return null;
            const { value, base, lessons } = server.puts.at(-1);
            const own = (text) => JSON.parse(text ?? '[]').filter((item) => item.startsWith('campo:')).join();
            return own(value) !== own(base) && lessons.campo !== 5 ? [409, 'lessons_changed', 'Cambiaron de orden.', { courses: ['campo'] }] : null;
        };
        await device.write(PROGRESS, ['campo:1', 'campo:0', 'sendero:0']);
        await device.call('flush');
        await expect(device.page.locator('#campus-sync')).toContainText('Las clases de un curso cambiaron de orden');
        await expect.poll(() => server.state.ana[PROGRESS], 'lo de los demás cursos sí se guarda').toBe('["campo:2","sendero:0"]');
        await expect.poll(() => device.notes()).toEqual([]);
        await expect(device.page.locator('#campus-sync'), 'el aviso se queda').toContainText('Volver a cargar la página');
        Object.assign(siteData, versions(5));
        await device.page.locator('#campus-sync a').click();
        await device.ready();
        await expect(device.page.locator('#campus-sync')).toBeEmpty();
        await device.write(PROGRESS, ['campo:2', 'sendero:0', 'campo:1']);
        await device.call('flush');
        expect(server.state.ana[PROGRESS]).toBe('["campo:2","sendero:0","campo:1"]');
        // Al volver a la pestaña con el orden ya cambiado, se carga sola.
        server.me.ana = { lessonVersions: { campo: 6 } };
        await device.page.evaluate(() => { window.before = true; import('./js/backend.js').then(({ refreshAccount }) => refreshAccount()); });
        await expect.poll(() => device.page.evaluate(() => window.before ?? false).catch(() => true)).toBe(false);
        // Esa recarga también pide el catálogo: se espera a que termine para no mezclarla con lo que sigue.
        await device.page.waitForLoadState('networkidle');
        // Si el navegador tenía guardado el catálogo de antes, se pide otro sin usar esa copia.
        const answers = [5, 6];
        server.catalog = () => ({ ...siteData, ...versions(answers.shift()) });
        await device.context.addInitScript(() => {
            const native = window.fetch;
            window.modes = [];
            window.fetch = (path, options) => { if (path === '/api/site-data') window.modes.push(options.cache ?? 'normal'); return native(path, options); };
        });
        await device.open();
        expect(await device.page.evaluate(() => import('./js/data.js').then(({ courses }) => [window.modes, courses.find(({ id }) => id === 'campo').lessonsVersion]))).toEqual([['normal', 'reload'], 6]);
        await device.context.close();
    } finally { siteData.courses = original; }
});

test('lo escrito antes sin anotar se sube, y con el almacenamiento lleno se sigue guardando', async ({ browser }) => {
    const server = createServer();
    // Una nota escrita sin conexión con la versión anterior del sitio, que no dejaba anotación.
    const device = await openDevice(browser, server, 'ana', { store: { 'solara-account': 'ana', [NOTES]: '{"campo":"de antes"}', [FAVORITES]: '[]' } });
    await expect.poll(() => server.state.ana[NOTES]).toBe('{"campo":"de antes"}');
    expect(server.puts.map(({ name }) => name), 'lo vacío no se envía').toEqual([NOTES]);
    await expect.poll(() => device.notes()).toEqual([]);

    // No cabe nada más: ni las anotaciones ni lo que llegó de otro dispositivo.
    await device.context.addInitScript(() => {
        const native = Storage.prototype.setItem;
        Storage.prototype.setItem = function limited(key, value) {
            if (/^solara-(unsent|tried|lessons)/.test(key) || String(value).length > 200) throw new DOMException('Lleno', 'QuotaExceededError');
            return native.call(this, key, value);
        };
    });
    server.state.ana[PROGRESS] = JSON.stringify(Array.from({ length: 60 }, (_, index) => `campo:${index}`));
    await device.open();
    await device.write(FAVORITES, ['campo']);
    await device.write(NOTES, { campo: 'de ahora' });
    await device.call('flush');
    expect([server.state.ana[FAVORITES], server.state.ana[NOTES]]).toEqual(['["campo"]', '{"campo":"de ahora"}']);
    expect(JSON.parse(server.state.ana[PROGRESS])).toHaveLength(60);
    await device.context.close();
});

test('al volver a la página llegan matrículas, compras y guías nuevas', async ({ browser }) => {
    const server = createServer();
    const device = await openDevice(browser, server, 'ana');
    await device.call('refreshAccount');
    expect(await device.events('account'), 'sin cambios no avisa').toEqual([]);
    server.me.ana = { enrollments: [{ course: 'campo', source: 'scholarship', order: null, grantedAt: '2026-12-22' }], unavailable: [{ id: 'viejo', title: ['Viejo', 'Old'] }], guides: { campo: { 1: ['Paso uno', 'Step one'] } } };
    await device.call('refreshAccount');
    expect(await device.events('account')).toHaveLength(1);
    const seen = await device.page.evaluate(() => import('./js/data.js').then(({ account, courses, englishCourses }) => [
        account.enrollments[0].course, account.unavailable[0].id, courses.find((course) => course.id === 'campo').lessons[1][2], englishCourses.campo[2][1][2]
    ]));
    expect(seen).toEqual(['campo', 'viejo', 'Paso uno', 'Step one']);
    await device.context.close();
});
