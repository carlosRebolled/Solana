// Las pantallas de tareas del campus: #assignments, #assignment/<id> y sus piezas en el inicio, «Mis cursos», el aula y el buscador.
// Lo que guarda y entrega (coursework.js) se prueba en tareas.spec.mjs. Aquí se usa la página como una persona.
import { test, expect } from '@playwright/test';
import { mockServer, owned, student } from './micampus-server.mjs';

const task = (page) => page.locator('[data-work-page]');
const main = (page) => task(page).locator('[data-part="main"]');

async function demo(page, hash, { language = 'es', text = 0 } = {}) {
    await page.addInitScript(([lang, size]) => {
        localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' }));
        localStorage.setItem('solara-demo-progress', JSON.stringify(['campo:0']));
        localStorage.setItem('solara-language', JSON.stringify([lang]));
        if (size) localStorage.setItem('solara-a11y', JSON.stringify({ scale: size }));
    }, [language, text]);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
}

// Un servidor con los mismos datos de la demostración. `fail[qué]`: 'offline' o un estado; `change`: retoca la tarea que devuelve.
let load = 0;
async function server(page, hash, { change = (item) => item, access = ['campo'], staff = false } = {}) {
    const memory = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) } });
    globalThis.document ??= { documentElement: { lang: 'es' } };
    const { demoStudentWork: desk } = await import(`../../site/js/demo-coursework.js?pantalla=${(load += 1)}`);
    const who = { id: student.id, courses: new Map(access.map((course) => [course, { granted: '2026-11-04T12:00:00.000Z', opens: null }])) };
    const state = { fail: {}, desk, who };
    await mockServer(page, { user: student });
    await page.route('**/api/me/assignments**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const [, , , , id, what, file] = url.pathname.split('/');
        const failing = state.fail[what ?? (id ? 'detail' : 'list')];
        if (failing === 'offline') return route.abort();
        const answer = (status, json) => route.fulfill({ status, json });
        if (failing) return answer(failing, { error: { code: 'error', message: `Error ${failing}` } });
        try {
            if (!id) { const list = await desk.list(who); return await answer(200, { ...list, staff, assignments: list.assignments.map(change) }); }
            if (!what) { const detail = await desk.detail(who, id); return await answer(200, { ...detail, preview: staff, assignment: change(detail.assignment) }); }
            if (what === 'files') return await answer(200, request.method() === 'POST' ? await desk.addFile(who, id, new File([request.postDataBuffer() ?? 'x'], url.searchParams.get('filename'))) : await desk.removeFile(who, id, file));
            const body = request.postDataJSON();
            const result = await (what === 'draft' ? desk.saveDraft(who, id, body) : desk.submit(who, id, body));
            return await answer(200, { ...result, ...(result.assignment ? { assignment: change(result.assignment) } : {}) });
        } catch (error) { return answer(error.status ?? 500, { error: { code: error.code, message: error.message, details: error.details } }).catch(() => {}); }
    });
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return state;
}

// ---------- La lista y las piezas ----------

test('la lista agrupa las tareas, filtra por tipo y el menú dice cuántas faltan', async ({ page }) => {
    await demo(page, '#assignments');
    await expect(page.locator('[data-group="todo"] h3, [data-group="todo"] .work-row strong')).toHaveText(['Ejemplo: quiz del cuaderno de campo', 'Ejemplo: tu primera página', 'Ejemplo: cómo te sientes con tu cuaderno']);
    await expect(page.locator('.campus-nav:not([hidden]) a[data-view="tareas"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-work-count]').first()).toHaveText('3');
    await page.getByRole('button', { name: /Trabajos escritos/ }).click();
    await expect(page.locator('.work-first h3')).toHaveText('Ejemplo: tu primera página');
    await expect(page.locator('.work-row')).toHaveCount(0);
    await page.locator('.work-first h3 a').click();
    await expect(page).toHaveURL(/#assignment\/demo-w2$/);
    await expect(page.locator('#work-text')).toBeVisible();
});

test('en inglés, la lista y la tarea no dejan nada en español', async ({ page }) => {
    await demo(page, '#assignments', { language: 'en' });
    await expect(page.locator('#view-title')).toHaveText('Assignments');
    await expect(page.locator('.work-first h3')).toHaveText('Example: field notebook quiz');
    await page.goto('/campus.html#assignment/demo-w2');
    await expect(main(page).getByRole('button', { name: 'Submit' })).toBeVisible();
    await expect(task(page)).not.toContainText(/[áéíóúñ¿¡]|Entregar|Vence|Clase/);
});

test('«Mis cursos», el inicio, el aula y el buscador llevan a las tareas', async ({ page }) => {
    await demo(page, '#courses');
    await expect(page.locator('.work-strip li')).toHaveText([/Clases\s*1\/2/, /Quizzes\s*0\/1/, /Cuestionarios\s*0\/1/, /Trabajos escritos\s*0\/1/]);
    await expect(page.locator('.work-strip a').nth(1)).toHaveAttribute('href', '#assignment/demo-w1');
    await page.goto('/campus.html#home');
    await expect(page.locator('.todo-list a')).toHaveCount(3);
    await expect(page.locator('.todo-list a').first()).toContainText('Vence');
    await page.goto('/campus.html#course/campo/2');
    await expect(page.locator('.is-under a')).toHaveCount(2);
    const tab = page.getByRole('tab', { name: /Clases/ });
    await tab.focus();
    await tab.press('ArrowRight');
    await expect(page.locator('#outline-tab-work')).toBeFocused();
    await expect(page.locator('#outline-lessons')).toBeHidden();
    await expect(page.locator('#outline-work a')).toHaveCount(3);
    await page.goto('/campus.html#assignments');
    await page.locator('.campus-search input').fill('primera página');
    await expect(page.locator('a[href="#assignment/demo-w2"]').filter({ visible: true }).filter({ hasText: 'Trabajo escrito' }).first()).toBeVisible();
});

test('la próxima llamada encabeza «Tus pendientes»; una que ya pasó, no', async ({ page }) => {
    await demo(page, '#home');
    await expect(page.locator('.todo-list a')).toHaveCount(3);
    await page.evaluate(async () => {
        const { addDates, datesChanged } = await import('./js/campus-dates.js');
        const call = (id, hours) => { const at = new Date(Date.now() + hours * 3_600_000); return { id, date: '', at, end: new Date(at.getTime() + 1_800_000), kind: 'call', title: `Llamada ${id}`, text: '', href: '#llamadas', done: false, late: false, link: null }; };
        addDates('prueba', () => [call('de ayer', -24), call('del jueves', 48), call('de mañana', 24)]);
        datesChanged();
    });
    await expect(page.locator('.todo-list a')).toHaveCount(4);
    await expect(page.locator('.todo-list a').first()).toContainText('Llamada de mañana');
    await expect(page.locator('.todo-list')).not.toContainText('de ayer');
});

test('una cuenta sin cursos o sin tareas ve qué hacer, y la lista que falla se puede reintentar', async ({ page }) => {
    const state = await server(page, '#assignments', { access: [] });
    await expect(page.locator('[data-part="list"]')).not.toBeEmpty();
    await expect(page.locator('[data-part="list"] a').first()).toBeVisible();
    await expect(page.locator('[data-work-count]').first()).toBeHidden();
    state.fail.list = 500;
    state.who.courses.set('campo', { granted: '2026-11-04T12:00:00.000Z', opens: null });
    await page.reload();
    const again = page.locator('[data-work-retry]');
    await expect(again).toBeVisible();
    state.fail.list = null;
    await again.click();
    await expect(page.locator('.work-first')).toBeVisible();
});

test('con curso pero todavía sin tareas, la página sigue con el curso y su próxima clase', async ({ page }) => {
    await mockServer(page, { user: student, enrollments: [owned('campo')], routes: { 'GET /api/me/assignments': () => ({ assignments: [], staff: false }) } });
    await page.goto('/campus.html#assignments');
    await expect(page.getByRole('heading', { name: 'Todavía no hay tareas' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mientras tanto, sigue con tus clases' })).toBeVisible();
    await expect(page.locator('[data-part="list"] .campus-card h3 a')).toHaveAttribute('href', /campo/);
});

test('si el servidor contesta sin la lista, el aula y el inicio siguen funcionando', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await mockServer(page, { user: student });
    await page.goto('/campus.html#course/campo/1');
    await expect(page.locator('#outline-lessons .ws-lessons > li').first()).toBeVisible();
    await expect(page.locator('.work-tabs')).toBeEmpty();
    await page.goto('/campus.html#home');
    await expect(page.locator('.home-courses')).toBeVisible();
    await expect(page.locator('.home-todo')).toBeEmpty();
    expect(errors).toEqual([]);
});

// ---------- El quiz ----------

test('el quiz se responde solo con el teclado, se repasa y enseña qué era y por qué', { tag: '@esencial' }, async ({ page }) => {
    await demo(page, '#assignment/demo-w1');
    // Con un solo intento, al entregar ya se ven las respuestas: con más, salen al terminar el último.
    await page.evaluate(async () => { const { changeDemoWork } = await import(new URL('./js/demo-coursework.js', location.origin).href); changeDemoWork((data) => { data.assignments.find((row) => row.id === 'demo-w1').attempts = 1; }); });
    await page.reload();
    await main(page).getByRole('button', { name: 'Empezar' }).press('Enter');
    await expect(page.locator('#quiz-title')).toBeFocused();
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
    await page.keyboard.press('1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('1');
    await page.keyboard.press('3');
    await expect(main(page).getByRole('checkbox', { checked: true })).toHaveCount(2);
    await page.keyboard.press('ArrowLeft');
    await expect(main(page).getByRole('radio', { name: 'Verdadero' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    // Al escribir, los números y las flechas son texto.
    await main(page).locator('[data-key="answer"]').fill('lápiz 2');
    await page.keyboard.press('1');
    await expect(main(page).locator('[data-key="answer"]')).toHaveValue('lápiz 21');
    await main(page).locator('[data-key="answer"]').fill('Lapiz');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(main(page).locator('.review-list li')).toHaveCount(5);
    await expect(main(page).locator('[data-blank]')).toHaveCount(1);
    await main(page).locator('[data-submit]').click();
    await expect(page.locator('dialog[open]')).toContainText('Queda una sin responder');
    await page.locator('dialog[open]').getByRole('button', { name: 'Entregar así' }).click();
    await expect(page.locator('#quiz-title')).toBeFocused();
    await expect(main(page).locator('.hoja-grade')).toContainText('33');
    await expect(main(page).locator('.hoja-no').first()).toHaveText(/^SW-DEMO-/);
    // De una en la que faltó marcar algo no se tacha lo acertado; de la que estaba mal, sí.
    await expect(main(page).locator('.fix[data-mark="wrong"]')).toHaveCount(2);
    await expect(main(page).locator('.fix del')).toHaveText(['Verdadero']);
    await expect(main(page).locator('.fix').first()).toContainText('Es una interpretación');
    await expect(page.locator('.work-history li')).toHaveCount(1);
    await expect(page.locator('[data-work-count]').first()).toHaveText('2');
});

test('lo respondido sigue ahí al volver, en la pregunta que falta, también al cambiar de idioma', async ({ page }) => {
    await demo(page, '#assignment/demo-w1');
    await main(page).locator('[data-quiz="start"]').click();
    await main(page).getByText('El contexto: fecha, lugar y clima').click();
    await expect(main(page).locator('[data-saved]')).toContainText('Guardado a las');
    await page.reload();
    await expect(main(page).locator('.hoja-no')).toContainText('2');
    await expect(page.locator('.quiz-map [data-answered="true"]')).toHaveCount(1);
    await page.evaluate(() => { const pick = document.getElementById('language'); pick.value = 'en'; pick.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect(main(page).locator('.hoja-title')).toContainText('puddles');
    await expect(main(page).locator('.hoja-no')).toContainText('2');
});

test('un cuestionario con una obligatoria sin responder no se entrega y lleva a ella', async ({ page }) => {
    await demo(page, '#assignment/demo-w3');
    await main(page).locator('[data-quiz="start"]').click();
    await page.keyboard.press('4');
    await page.locator('.quiz-map .is-end').click();
    await main(page).locator('[data-submit]').click();
    await expect(main(page).locator('li[data-missing]')).toHaveCount(2);
    await expect(main(page).locator('[data-problem]')).not.toBeEmpty();
    await main(page).locator('li[data-missing] button').first().click();
    await expect(main(page).locator('.hoja-no')).toContainText('2');
});

// ---------- El trabajo escrito ----------

const note = { name: 'salida.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 ejemplo') };

test('escribir, subir, quitar y entregar deja un comprobante; después se puede cambiar', { tag: '@esencial' }, async ({ page }) => {
    await demo(page, '#assignment/demo-w2');
    await page.locator('#work-text').fill('Contexto: domingo, 7:15 a. m.');
    await main(page).locator('[data-key="pick"]').setInputFiles([note, { name: 'programa.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }]);
    await expect(main(page).locator('[data-files] li')).toHaveCount(2);
    await expect(main(page).locator('.file-error')).toHaveCount(1);
    await main(page).getByRole('button', { name: 'Quitar salida.pdf' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Quitar' }).click();
    await expect(main(page).locator('[data-files] li')).toHaveCount(1);
    await expect(page.locator('#work-text')).toHaveValue('Contexto: domingo, 7:15 a. m.');
    await main(page).locator('[data-submit]').click();
    await expect(page.locator('dialog[open]')).toContainText('No se subió: programa.exe');
    await page.locator('dialog[open]').getByRole('button', { name: 'Entregar' }).click();
    await expect(main(page).locator('.is-receipt .postmark')).toBeVisible();
    await expect(main(page).locator('.receipt-text')).toHaveText('Contexto: domingo, 7:15 a. m.');
    await main(page).getByRole('button', { name: 'Cambiar mi entrega' }).click();
    await expect(page.locator('#work-text')).toHaveValue('Contexto: domingo, 7:15 a. m.');
});

test('soltar un archivo en cualquier parte de la página lo sube y no saca a nadie de ella', async ({ page }) => {
    await demo(page, '#assignment/demo-w2');
    await expect(page.locator('#work-text')).toBeVisible();
    const data = await page.evaluateHandle(() => { const transfer = new DataTransfer(); transfer.items.add(new File(['hola'], 'suelto.txt', { type: 'text/plain' })); return transfer; });
    await page.locator('.work-side').dispatchEvent('dragover', { dataTransfer: data });
    await expect(main(page).locator('[data-drop]')).toHaveClass(/is-over/);
    await page.locator('.work-side').dispatchEvent('drop', { dataTransfer: data });
    await expect(main(page).getByRole('button', { name: /suelto\.txt · descargar/ })).toBeVisible();
    await expect(page).toHaveURL(/#assignment\/demo-w2$/);
});

test('entregar en blanco dice qué falta, junto al botón', async ({ page }) => {
    await demo(page, '#assignment/demo-w2');
    await main(page).locator('[data-submit]').click();
    await expect(main(page).locator('.work-send [data-problem]')).not.toBeEmpty();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// ---------- Cuando algo falla ----------

test('sin conexión o con la sesión vencida se avisa, se sigue escribiendo y nada se pierde', async ({ page }) => {
    const state = await server(page, '#assignment/demo-w2');
    state.fail.draft = 'offline';
    const sheet = page.locator('#work-text');
    await sheet.click();
    await page.keyboard.type('Uno');
    const alert = task(page).locator('[data-part="alert"]');
    await expect(alert).toContainText('Sin conexión');
    await page.keyboard.type(' dos');
    await expect(sheet).toBeFocused();
    await expect(sheet).toHaveValue('Uno dos');
    state.fail.draft = 401;
    await alert.getByRole('button', { name: 'Guardar ahora' }).click();
    await expect(alert).toContainText('Tu sesión venció');
    await expect(alert.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', './login.html?next=.%2Fcampus.html%23assignment%2Fdemo-w2');
    await page.reload();
    await expect(sheet).toHaveValue('Uno dos');
    state.fail.draft = null;
    await expect.poll(async () => (await state.desk.detail(state.who, 'demo-w2')).draft?.text, { timeout: 15_000 }).toBe('Uno dos');
    await expect(alert).toBeEmpty();
});

test('un archivo que no subió por la conexión se reintenta', async ({ page }) => {
    const state = await server(page, '#assignment/demo-w2');
    await expect(page.locator('#work-text')).toBeVisible();
    state.fail.files = 'offline';
    await main(page).locator('[data-key="pick"]').setInputFiles([note]);
    const again = main(page).getByRole('button', { name: 'Reintentar' });
    await expect(again).toBeVisible();
    state.fail.files = null;
    await again.click();
    await expect(main(page).getByRole('button', { name: /salida\.pdf · descargar/ })).toBeVisible();
});

test('mientras sube se ve el avance, no se entrega a medias y se puede cancelar', async ({ page }) => {
    await server(page, '#assignment/demo-w2');
    await page.locator('#work-text').fill('Hola');
    await page.route('**/files?*', () => { /* se queda en camino */ });
    await main(page).locator('[data-key="pick"]').setInputFiles([note]);
    await expect(main(page).getByRole('progressbar', { name: 'Subiendo salida.pdf' })).toBeVisible();
    await main(page).locator('[data-submit]').click();
    await expect(main(page).locator('[data-problem]')).toContainText('Espera a que terminen de subir');
    await main(page).getByRole('button', { name: 'Cancelar salida.pdf' }).click();
    await expect(main(page).locator('[data-files] li')).toHaveCount(0);
});

test('una tarea que ya no está o que no carga lo dice y ofrece por dónde seguir', async ({ page }) => {
    const state = await server(page, '#assignment/no-existe');
    await expect(main(page)).toContainText('Esta tarea no está disponible');
    await expect(main(page).locator('a[href="#assignments"]')).toBeVisible();
    state.fail.detail = 500;
    await page.goto('/campus.html#assignment/demo-w1');
    await expect(main(page).locator('[data-task-retry]')).toBeVisible();
    state.fail.detail = null;
    await main(page).locator('[data-task-retry]').click();
    await expect(main(page).locator('[data-quiz="start"]')).toBeVisible();
});

test('devuelta para corregir: en su grupo, con el comentario y lo entregado para arreglarlo', { tag: '@esencial' }, async ({ page }) => {
    const state = await server(page, '#assignment/demo-w2');
    await page.locator('#work-text').fill('Primera versión');
    await main(page).locator('[data-submit]').click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Entregar' }).click();
    await expect(main(page).locator('.is-receipt')).toBeVisible();
    // El panel la devuelve en el mismo almacén de la demostración.
    const { changeDemoWork } = await import(`../../site/js/demo-coursework.js?pantalla=${load}`);
    changeDemoWork((data) => { const row = data.submissions.find((entry) => entry.user_id === student.id); Object.assign(row, { status: 'returned', feedback: 'Falta <b>la hora</b>.\n\nAgrega el clima.' }); });
    expect((await state.desk.detail(state.who, 'demo-w2')).submissions[0].status).toBe('returned');
    await page.goto('/campus.html#assignments');
    await page.reload();
    await expect(page.locator('.work-group[data-group="returned"] .work-row')).toHaveCount(1);
    await page.goto('/campus.html#assignment/demo-w2');
    await expect(main(page).locator('.work-note')).toContainText('Falta <b>la hora</b>.');
    await expect(main(page).locator('.work-note p')).toHaveCount(3);
    await expect(page.locator('#work-text')).toHaveValue('Primera versión');
    await expect(main(page).getByRole('button', { name: 'Volver a entregar' })).toBeVisible();
});

test('cerrada y vista del equipo: se puede leer, no entregar', async ({ page }) => {
    await server(page, '#assignment/demo-w1', { change: (item) => ({ ...item, state: 'closed', canWork: false, pending: false, reason: 'late', late: true }) });
    await expect(task(page).locator('[data-part="alert"]')).not.toBeEmpty();
    await expect(main(page).locator('[data-quiz="start"]')).toHaveCount(0);
});
test('el equipo abre la tarea sin poder entregarla', async ({ page }) => {
    await server(page, '#assignment/demo-w2', { staff: true, change: (item) => ({ ...item, canWork: false, pending: false }) });
    await expect(task(page).locator('[data-part="alert"]')).toContainText('Vista del equipo');
    await expect(main(page).locator('[data-submit]')).toHaveCount(0);
});

// ---------- Tamaños ----------

for (const [width, text] of [[360, 0], [390, 175], [1440, 175]]) {
    test(`nada se sale de la pantalla a ${width} px${text ? ` con letra al ${text} %` : ''}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await demo(page, '#assignments', { text });
        const fits = async (name) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBeLessThanOrEqual(0);
        // Que el ajuste de verdad se aplicó: sin esto, la prueba pasaría con la letra normal.
        expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeCloseTo(16 * (text || 100) / 100, 0);
        await expect(page.locator('.work-first')).toBeVisible();
        await fits('lista');
        for (const id of ['demo-w1', 'demo-w3']) {
            await page.goto(`/campus.html#assignment/${id}`);
            // Con el teclado: a este tamaño, los avisos de logros tapan buena parte de la pantalla unos segundos.
            await main(page).locator('[data-quiz="start"]').press('Enter');
            for (const step of await page.locator('.quiz-map button').all()) { await step.press('Enter'); await fits(`${id} ${await step.textContent()}`); }
        }
        await page.goto('/campus.html#assignment/demo-w2');
        await page.locator('#work-text').fill('Una palabra larguísima: '.concat('observación'.repeat(12)));
        await main(page).locator('[data-key="pick"]').setInputFiles([{ ...note, name: `${'nombre-largo-'.repeat(8)}.pdf` }]);
        await expect(main(page).locator('[data-files] li')).toHaveCount(1);
        await fits('trabajo escrito');
        await page.goto('/campus.html#courses');
        await expect(page.locator('.work-strip li')).toHaveCount(4);
        await fits('cursos');
    });
}
