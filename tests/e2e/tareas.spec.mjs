// Tareas del campus sin pantalla (site/js/coursework.js): la lista, el borrador que se guarda solo, los archivos y la entrega. Con
// servidor, las direcciones las contesta aquí demo-coursework.js, que responde igual (lo compara tests/admin/coursework.test.mjs).
import { test, expect } from '@playwright/test';
import { mockServer, student } from './micampus-server.mjs';

const WORK = 'demo-w2';
const QUIZ = 'demo-w1';
const run = (page, act, arg) => page.evaluate(async ([code, value]) => { const work = await import('./js/coursework.js'); return (0, eval)(`(${code})`)(work, value); }, [act.toString(), arg]);
const see = (page, id = WORK) => run(page, (work, task) => { const { text, answers, state, files, uploads, attempt, dirty, submissions, assignment, submitting } = work.taskOf(task); return { text, answers, state, attempt, dirty, submitting, files: files.map((file) => file.name), uploads: uploads.map(({ name, state: how, error, canRetry }) => ({ name, state: how, error, canRetry })), sent: submissions.length, now: assignment.state }; }, id);
const open = (page, id = WORK) => run(page, async (work, task) => { await work.openTask(task); }, id);
const copies = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('solara-work-drafts')));

// ---------- Demostración ----------

async function demoCampus(page) {
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })));
    await page.goto('/campus.html');
    await expect(page.locator('#view-title')).toBeVisible();
    await run(page, async (work) => { work.startCoursework(); await work.loadWork(); });
}

test('demostración: la lista, los apartados del curso y las fechas del calendario', async ({ page }) => {
    await demoCampus(page);
    const seen = await run(page, async (work) => {
        const { extraDates } = await import('./js/campus-dates.js');
        return { phase: work.work.phase, pending: work.pendingWork().map((item) => item.kind), after: work.courseWork('campo', 2).map((item) => item.id), sections: work.courseSections('campo'), dates: extraDates().map(({ kind, title, text, href, done, late, link, date }) => ({ kind, title, text, href, done, late, link, dated: /^\d{4}-\d\d-\d\d$/.test(date) })) };
    });
    expect(seen).toEqual({
        phase: 'ready', pending: ['quiz', 'written', 'questionnaire'], after: [QUIZ, WORK], sections: [{ kind: 'quiz', total: 1, done: 0 }, { kind: 'questionnaire', total: 1, done: 0 }, { kind: 'written', total: 1, done: 0 }],
        dates: [['quiz del cuaderno de campo', QUIZ], ['tu primera página', WORK]].map(([title, id]) => ({ kind: 'assignment', title: `Ejemplo: ${title}`, text: 'Fundamentos de trabajo de campo', href: `#assignment/${id}`, done: false, late: false, link: null, dated: true }))
    });
});

test('demostración: el borrador y el archivo siguen ahí al volver; el panel califica en otra pestaña y se ve al momento', { tag: '@esencial' }, async ({ page, context }) => {
    await demoCampus(page);
    await open(page);
    await run(page, (work, id) => { work.write(id, { text: 'Contexto: domingo' }); work.addFiles(id, [new File(['foto'], 'Mi página.JPG', { type: 'image/jpeg' })]); }, WORK);
    await expect.poll(() => see(page)).toMatchObject({ state: 'saved', dirty: false, files: ['Mi página.jpg'], uploads: [], now: 'draft' });
    await page.reload();
    await run(page, async (work) => { work.startCoursework(); await work.loadWork(); });
    await open(page);
    expect(await see(page)).toMatchObject({ text: 'Contexto: domingo', files: ['Mi página.jpg'] });
    const download = page.waitForEvent('download');
    expect(await run(page, (work, id) => work.downloadFile(work.taskOf(id).files[0]), WORK)).toBe(true);
    expect((await download).suggestedFilename()).toBe('Mi página.jpg');

    const sent = await run(page, (work, id) => work.submitTask(id), WORK);
    expect(sent.number).toMatch(/^SW-DEMO-/);
    const panel = await context.newPage();
    await panel.goto('/admin.html');
    await panel.evaluate(async (id) => {
        const { startSession } = await import('./admin/models/demo/store.js');
        const { Submissions } = await import('./admin/models/coursework.js');
        startSession('editor');
        const { submission } = await Submissions.find(id);
        if (submission.files.length !== 1 || !(await Submissions.download(submission.files[0]))) throw new Error('sin archivo');
        await Submissions.grade(id, { points: 90, feedback: 'Muy bien', updated_at: submission.updated_at });
    }, sent.id);
    await expect.poll(() => run(page, (work, id) => { const item = work.work.list.find((row) => row.id === id); return [item.state, item.grade, work.taskOf(id).submissions[0].feedback]; }, WORK)).toEqual(['graded', 90, 'Muy bien']);
    // Y en la campana.
    const bell = await page.evaluate(async () => (await (await import('./js/campus-inbox-demo.js')).demoInbox.list()).notifications.filter((row) => row.kind === 'assignment_graded').map(({ titleEs, link, group }) => ({ titleEs, link, group })));
    expect(bell).toEqual([{ titleEs: 'Calificamos «Ejemplo: tu primera página»', link: `#assignment/${WORK}`, group: 'courses' }]);
});

// ---------- Con servidor ----------

// Un servidor por prueba, con sus propios datos. `state.fail`: qué falla ({ draft, files, submit, lost }); `state.calls`, lo que pidió la página.
let load = 0;
async function campus(page, { user = student } = {}) {
    const memory = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) } });
    globalThis.document ??= { documentElement: { lang: 'es' } };
    const { demoStudentWork: desk } = await import(`../../site/js/demo-coursework.js?prueba=${(load += 1)}`);
    const who = { id: user.id, courses: new Map([['campo', { granted: '2026-11-04T12:00:00.000Z', opens: null }]]) };
    const state = { fail: {}, calls: [], wait: 0, bodies: [], desk, who };
    const server = await mockServer(page, { user });
    await page.route('**/api/me/assignments**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const [, , , , id, what, file] = url.pathname.split('/');
        const kind = `${request.method()} ${what ?? (id ? 'detail' : 'list')}`;
        state.calls.push(kind);
        const answer = (status, json) => route.fulfill({ status, json });
        const failing = state.fail[what];
        if (failing === 'offline') return route.abort();
        if (failing) return answer(failing, { error: { code: 'error', message: `Error ${failing}` } });
        if (state.wait) await new Promise((resolve) => { setTimeout(resolve, state.wait); });
        try {
            let result;
            if (!id) result = await desk.list(who);
            else if (!what) result = await desk.detail(who, id);
            else if (kind === 'POST files') result = await desk.addFile(who, id, new File([request.postDataBuffer() ?? 'x'], url.searchParams.get('filename')));
            else if (kind === 'DELETE files') result = await desk.removeFile(who, id, file);
            else { const body = request.postDataJSON(); state.bodies.push(body); result = await (what === 'draft' ? desk.saveDraft(who, id, body) : desk.submit(who, id, body)); }
            if (state.fail.lost && what === 'submit') { state.fail.lost = false; return await route.abort(); }
            return await answer(200, result);
        } catch (error) {
            return answer(error.status ?? 500, { error: { code: error.code, message: error.message, details: error.details } }).catch(() => { /* la página lo canceló */ });
        }
    });
    await start(page);
    return { state, server };
}
async function start(page) {
    await page.goto('/campus.html');
    await expect(page.locator('#view-title')).toBeVisible();
    await run(page, async (work) => { work.startCoursework(); await work.loadWork(); });
}
const count = (state, kind) => state.calls.filter((call) => call === kind).length;
// Cada prueba guarda lo suyo en el mismo proceso: de una en una.
test.describe.configure({ mode: 'default' });

test('escribir guarda solo, una vez, y sin copia suelta en el navegador', { tag: '@esencial' }, async ({ page }) => {
    const { state } = await campus(page);
    await open(page);
    await run(page, async (work, id) => { for (const text of ['U', 'Un', 'Uno']) { work.write(id, { text }); await new Promise((resolve) => { setTimeout(resolve, 60); }); } }, WORK);
    expect(await see(page)).toMatchObject({ state: 'waiting', dirty: true });
    expect((await copies(page)).items[WORK].text).toBe('Uno');
    await expect.poll(() => see(page)).toMatchObject({ state: 'saved', dirty: false, now: 'draft' });
    expect([count(state, 'PUT draft'), state.bodies[0].text, await copies(page)]).toEqual([1, 'Uno', null]);
    expect(await run(page, (work, id) => work.work.list.find((item) => item.id === id).state, WORK)).toBe('draft');
});

test('sin conexión no se pierde: queda en el navegador, también al cerrar la página, y se guarda después', async ({ page }) => {
    const { state } = await campus(page);
    await open(page, QUIZ);
    state.fail.draft = 'offline';
    await run(page, (work, id) => work.write(id, { answers: { contexto: 'a', lapiz: 'lápiz' } }), QUIZ);
    await expect.poll(() => see(page, QUIZ)).toMatchObject({ state: 'failed', dirty: true });
    await start(page);
    state.fail.draft = null;
    await open(page, QUIZ);
    expect((await see(page, QUIZ)).answers).toEqual({ contexto: 'a', lapiz: 'lápiz' });
    await expect.poll(() => see(page, QUIZ)).toMatchObject({ state: 'saved', dirty: false });
    expect([(await state.desk.detail(state.who, QUIZ)).draft.answers, await copies(page)]).toEqual([{ contexto: 'a', lapiz: 'lápiz' }, null]);
});

test('una copia vieja no pisa lo que se guardó después desde otro dispositivo', async ({ page }) => {
    const { state } = await campus(page);
    await open(page);
    state.fail.draft = 503;
    await run(page, (work, id) => work.write(id, { text: 'Desde la computadora' }), WORK);
    await expect.poll(() => see(page)).toMatchObject({ state: 'failed' });
    await page.waitForTimeout(20);
    await state.desk.saveDraft(state.who, WORK, { text: 'Desde el teléfono, más tarde' });
    state.fail.draft = null;
    await start(page);
    await open(page);
    expect([(await see(page)).text, await copies(page)]).toEqual(['Desde el teléfono, más tarde', null]);
});

test('archivos: lo que no se puede se dice antes de subir, se cancela, se reintenta y se quita', async ({ page }) => {
    const { state } = await campus(page);
    await open(page);
    await run(page, (work, id) => work.addFiles(id, [new File(['x'], 'programa.exe'), new File([''], 'vacio.pdf'), new File(['hola'], 'uno.txt')]), WORK);
    await expect.poll(() => see(page)).toMatchObject({ files: ['uno.txt'], uploads: [{ name: 'programa.exe', state: 'failed', canRetry: false }, { name: 'vacio.pdf', state: 'failed', canRetry: false }] });
    expect(count(state, 'POST files')).toBe(1);
    expect((await see(page)).uploads.every((item) => item.error)).toBe(true);
    await run(page, (work, id) => { for (const item of [...work.taskOf(id).uploads]) work.cancelUpload(id, item.id); }, WORK);

    state.fail.files = 'offline';
    await run(page, (work, id) => work.addFiles(id, [new File(['dos'], 'dos.txt')]), WORK);
    await expect.poll(() => see(page)).toMatchObject({ uploads: [{ name: 'dos.txt', state: 'failed', canRetry: true }] });
    state.fail.files = null;
    await run(page, (work, id) => work.retryUpload(id, work.taskOf(id).uploads[0].id), WORK);
    await expect.poll(() => see(page)).toMatchObject({ files: ['uno.txt', 'dos.txt'], uploads: [] });

    // Cancelar una que está en camino.
    state.wait = 800;
    await run(page, (work, id) => work.addFiles(id, [new File(['tres'], 'tres.txt')]), WORK);
    await expect.poll(() => count(state, 'POST files')).toBe(4);
    await run(page, (work, id) => work.cancelUpload(id, work.taskOf(id).uploads[0].id), WORK);
    expect((await see(page)).uploads).toEqual([]);
    state.wait = 0;
    await run(page, (work, id) => work.removeFile(id, work.taskOf(id).files[0].id), WORK);
    expect((await see(page)).files).not.toContain('uno.txt');
});

test('un doble clic entrega una vez, y si se pierde la respuesta, repetir no entrega de nuevo', async ({ page }) => {
    const { state } = await campus(page);
    await open(page, QUIZ);
    await run(page, (work, id) => work.write(id, { answers: { contexto: 'a' } }), QUIZ);
    state.wait = 150;
    const numbers = await run(page, async (work, id) => (await Promise.all([work.submitTask(id), work.submitTask(id), work.submitTask(id)])).map((item) => item.number), QUIZ);
    expect([count(state, 'POST submit'), new Set(numbers).size]).toEqual([1, 1]);
    state.wait = 0;
    expect(await see(page, QUIZ)).toMatchObject({ sent: 1, now: 'graded', answers: {}, attempt: 2, dirty: false });

    // La entrega llegó, pero la respuesta se perdió.
    await run(page, (work, id) => work.write(id, { answers: { contexto: 'b' } }), QUIZ);
    state.fail.lost = true;
    const lost = await run(page, (work, id) => work.submitTask(id).then(() => 'bien', (error) => error.status), QUIZ);
    expect(lost).toBe(0);
    await run(page, (work, id) => work.submitTask(id), QUIZ);
    expect([(await state.desk.detail(state.who, QUIZ)).submissions.length, await copies(page)]).toEqual([2, null]);
    // Lo que se escribió no vuelve como un intento nuevo.
    await page.waitForTimeout(1800);
    expect((await state.desk.detail(state.who, QUIZ)).draft).toBeNull();
});

test('entregar sin nada dice qué falta y conserva lo demás', async ({ page }) => {
    await campus(page);
    await open(page, 'demo-w3');
    await run(page, (work, id) => work.write(id, { answers: { seguridad: 4 } }), 'demo-w3');
    const problem = await run(page, (work, id) => work.submitTask(id).catch((error) => ({ message: error.message, details: error.details })), 'demo-w3');
    expect(problem.details).toEqual({ reason: 'answer_missing', questions: ['dificil', 'pregunta'] });
    expect(problem.message.length).toBeGreaterThan(10);
    expect((await see(page, 'demo-w3')).answers).toEqual({ seguridad: 4 });
});

test('cerrar sesión con algo sin guardar pregunta; al cerrar de todas formas no queda nada en el navegador', async ({ page }) => {
    const { state } = await campus(page);
    await open(page);
    state.fail.draft = 503;
    await run(page, (work, id) => work.write(id, { text: 'Privado' }), WORK);
    const leave = (force) => page.evaluate(async (value) => (await import('./js/backend.js')).logout({ force: value }).then(() => 'cerrada', (error) => error.code), force);
    expect(await leave(false)).toBe('unsaved');
    expect((await copies(page)).items[WORK].text).toBe('Privado');
    expect(await leave(true)).toBe('cerrada');
    expect(await copies(page)).toBeNull();
});

test('lo escrito por una persona no aparece en la cuenta de otra', async ({ page }) => {
    await page.addInitScript(() => { if (!sessionStorage.getItem('puesto')) { sessionStorage.setItem('puesto', '1'); localStorage.setItem('solara-account', 'otra'); localStorage.setItem('solara-work-drafts', JSON.stringify({ owner: 'otra', items: { 'demo-w2': { text: 'De otra persona', answers: {}, attempt: 1, at: '2099-01-01' } } })); } });
    await campus(page);
    await open(page);
    expect([(await see(page)).text, await copies(page)]).toEqual(['', null]);
});
