// Los dos campus de una organización (el de quien dirige y el de su equipo) y la llegada con una invitación, con el servidor simulado de micampus-server.mjs.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockServer, student } from './micampus-server.mjs';
import { answerAsk } from './ask.mjs';

const ORG = '7a1b2c3d-1111-4222-8333-444455556666';
const TOKEN = 'invitacion-de-prueba-1234567890';
const LINK = `https://solara.test/campus.html#organization/${TOKEN}`;
const json = (body) => ({ status: 200, json: body });
const fails = (status, message) => ({ status, json: { error: { code: 'error', message } } });

const TRACK = [{ id: 'campo', titleEs: 'Diseño <de> campo', titleEn: 'Field <design>', lessons: 4, everyone: false, dueOn: '2026-12-10' }, { id: 'biodiversidad', titleEs: 'Biodiversidad', titleEn: 'Biodiversity', lessons: 3, everyone: false, dueOn: null }];
const progress = (extra = {}) => ({ course: 'campo', done: 2, lessons: 4, lastAt: '2026-12-12T12:00:00.000Z', studied: ['2026-12-12'], assignedAt: '2026-12-02T12:00:00.000Z', state: 'started', late: true, grade: 65, folio: null, finishedAt: null,
    topics: [{ titleEs: 'Notas de campo', titleEn: 'Field notes' }], works: [{ titleEs: 'Examen final', titleEn: 'Final exam', kind: 'quiz', status: 'graded', grade: 65, submittedAt: '2026-12-12T12:00:00.000Z' }, { titleEs: 'Bitácora', titleEn: 'Logbook', kind: 'field', status: 'submitted', grade: null, submittedAt: '2026-12-13T12:00:00.000Z' }], ...extra });

// Un equipo con estado: lo que se invita, se cambia o se saca se ve al volver a pedirlo.
function camp(role = 'director', extra = {}) {
    const team = {
        id: ORG, name: 'Campamento <Roble>', role, open: true, pausesAt: null, track: structuredClone(TRACK), courses: role === 'staff' ? [progress()] : [], joinedAt: '2026-12-01T12:00:00.000Z', directors: ['Ana Solís'], plan: 'pilot', seats: 15, used: 1, endsAt: '2027-03-01T12:00:00.000Z', link: LINK,
        members: [{ id: 'cuenta-1', name: 'Ana Solís', email: 'ana@example.com', role: 'director', seat: false, courses: [], joinedAt: '2026-12-01T12:00:00.000Z' },
            { id: 'cuenta-2', name: 'Luis Vega', email: 'luis@example.com', role: 'staff', seat: true, courses: [progress()], joinedAt: '2026-12-02T12:00:00.000Z' }],
        invitations: [], former: [], autoRemind: true, seasonOn: null, group: null, crowd: {}, records: [], requests: [], tasks: [], advice: { cases: [], days: 1, backOn: null, projects: { used: 0, limit: 2, renewsOn: '2027-01-01' } }, ...extra,
        notices: (extra.notices ?? []).map((notice) => ({ body: '', group: null, author: 'Ana Solís', at: '2026-12-20T12:00:00.000Z', ...notice }))
    };
    const base = `/api/me/organizations/${ORG}`;
    const routes = {
        [`GET ${base}`]: () => json({ organization: structuredClone(team) }),
        [`POST ${base}/invitations`]: ({ emails, role: as }) => {
            team.invitations = [...team.invitations.filter((row) => !emails.includes(row.email)), ...emails.map((email, index) => ({ id: `inv-${email}-${index}`, email, role: as, createdAt: '2026-12-20T12:00:00.000Z', expired: false }))];
            return json({ invited: emails.map((email) => ({ email, sent: false, link: `${LINK}-${email}` })), already: [] });
        },
        [`PUT ${base}/courses/biodiversidad`]: ({ everyone, people, due_on: dueOn }) => {
            Object.assign(team.track[1], { everyone, dueOn });
            const luis = team.members.find((row) => row.id === 'cuenta-2');
            luis.courses = luis.courses.filter((row) => row.course !== 'biodiversidad');
            if (everyone || people.includes('cuenta-2')) luis.courses.push(progress({ course: 'biodiversidad', done: 0, lessons: 3, lastAt: null, state: 'new', late: false, grade: null, topics: [], works: [] }));
            return json({ ok: true, people: everyone ? 1 : people.length, added: 1 });
        },
        [`PUT ${base}/members/cuenta-2`]: (body) => { Object.assign(team.members[1], body); return json({ ok: true }); },
        [`DELETE ${base}/members/cuenta-2`]: () => { team.members.splice(1, 1); team.used = 0; return json({ ok: true }); },
        [`DELETE ${base}`]: (body, server) => { server.organizations = []; return json({ ok: true }); }
    };
    return { team, routes, organizations: [{ id: ORG, name: team.name, role }] };
}
const open = async (page, hash, options = {}) => {
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
};
const link = (page) => page.locator('.campus-nav:not([hidden]) [data-view="organizacion"]');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.use({ locale: 'es-CR' });
test.beforeEach(({ page }) => page.addInitScript(() => { if (!localStorage.getItem('solara-language')) localStorage.setItem('solara-language', '["es"]'); }));

test('sin organización, el menú no la muestra y la sección lo dice', async ({ page }) => {
    await open(page, '#organization');
    await expect(link(page)).toBeHidden();
    await expect(page.locator('#org-body')).toContainText('no está en el equipo de ninguna organización');
});

test('quien dirige invita por correo, copia el enlace si no salió, cambia permisos y saca a alguien', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    const { routes, organizations } = camp();
    const server = await open(page, '#organization', { routes, organizations });
    await expect(link(page)).toBeVisible();
    await expect(page.locator('#view-title')).toHaveText('Campamento <Roble>');
    await expect(page.locator('.campus-sub')).toContainText('1 de 15 asientos en uso');
    await expect(page.locator('#org-link')).toHaveValue(LINK);

    await page.locator('#org-invite [type="submit"]').click();
    await expect(page.locator('#org-status')).toHaveText('Escribe al menos un correo.');
    await page.locator('#org-emails').fill('marta@example.com\npedro@example.com');
    await page.locator('#org-invite [type="submit"]').click();
    await expect(page.locator('#org-status')).toContainText('Sin enviar por correo: 2');
    await expect(page.locator('[data-invitation]')).toHaveCount(2);
    await expect(page.locator('[data-invitation] [data-org-copy]').first()).toBeVisible();
    await expect(page.locator('#org-emails')).toHaveValue('');
    expect(server.calls.find((call) => call.key.endsWith('/invitations')).body).toEqual({ emails: ['marta@example.com', 'pedro@example.com'], role: 'staff' });

    const luis = page.locator('[data-member="cuenta-2"]');
    await luis.locator('[data-org-role]').click();
    await expect(luis).toContainText('Dirige');
    await luis.locator('[data-org-remove]').click();
    await expect(luis).toHaveCount(0);
    expect(answer.asked.at(-1)).toContain('Conserva su cuenta y sus certificados');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('quien dirige asigna un curso a unas personas o a todas, con fecha, y confirma antes de quitarlo', { tag: '@esencial' }, async ({ page }) => {
    const answer = await answerAsk(page);
    const { routes, organizations } = camp();
    const server = await open(page, '#assign', { routes, organizations });
    const course = page.locator('.org-track [data-course="biodiversidad"]');
    const saved = () => server.calls.filter((call) => call.key.endsWith('/courses/biodiversidad')).at(-1).body;
    await expect(course).toContainText('sin asignar');
    await course.getByRole('button').click();
    const form = page.locator('#org-assign');
    // Quien no ocupa asiento no sale en la lista.
    await expect(form.locator('[name="person"]')).toHaveCount(1);
    await form.getByText('Luis Vega').click();
    await form.locator('#org-due').fill('2099-05-01');
    await form.locator('[type="submit"]').click();
    await expect(course).toContainText('1 persona · hasta el 1 de mayo de 2099');
    expect(saved()).toEqual({ everyone: false, people: ['cuenta-2'], due_on: '2099-05-01', opens_on: null });
    // El aviso de que se guardó sale encima: se cierra antes de seguir.
    await page.locator('.campus-toast').getByRole('button').last().click();
    await expect(page.locator('.campus-toast')).toHaveCount(0);
    // Al volver a abrirlo está como se guardó; «Volver» no cambia nada.
    await course.getByRole('button').click();
    await expect(form.locator('[name="person"]')).toBeChecked();
    await page.locator('[data-org-back]').click();
    await expect(course.getByRole('button')).toBeFocused();
    await course.getByRole('button').click();
    await form.getByText('Todo el equipo').click();
    await expect(form.locator('.org-people')).toBeHidden();
    await form.locator('[type="submit"]').click();
    await expect(course).toContainText('todo el equipo');
    expect(answer.asked).toHaveLength(0);
    await course.getByRole('button').click();
    await form.getByText('Solo algunas personas').click();
    await form.getByText('Luis Vega').click();
    await form.locator('[type="submit"]').click();
    await expect(course).toContainText('sin asignar');
    expect(answer.asked.at(-1)).toContain('Luis Vega: ya no verá las clases');
    expect(saved()).toEqual({ everyone: false, people: [], due_on: '2099-05-01', opens_on: null });
});

test('el campus de quien dirige: resumen, estudiantes con búsqueda, una persona y sus notas', { tag: '@esencial' }, async ({ page }) => {
    const { routes, organizations } = camp();
    await open(page, '', { routes, organizations });
    // Quien dirige llega directo a su campus.
    await expect(page.locator('#view-title')).toHaveText('Campamento <Roble>');
    await expect(page.locator('.campus-brand small')).toHaveText('Campus directivo');
    await expect(page.locator('#campus-nav')).toBeHidden();
    await expect(page.locator('.dir-box:has(#dir-attention)')).toContainText(/Luis Vega[^]*Atrasado/);
    await page.locator('.org-nav [data-view="estudiantes"]:visible').click();
    const rows = page.locator('[data-student]');
    // Quien dirige y no toma cursos no es estudiante.
    await expect(rows).toHaveCount(1);
    await page.locator('#dir-search').fill('nadie');
    await expect(page.locator('#dir-students')).toContainText('Nadie coincide');
    await page.locator('#dir-search').fill('LUIS');
    await page.locator('[data-dir-state="late"]').click();
    await expect(page.locator('[data-dir-state="late"]')).toHaveAttribute('aria-pressed', 'true');
    await rows.getByRole('link', { name: 'Luis Vega' }).click();
    await expect(page.locator('#view-title')).toHaveText('Luis Vega');
    for (const text of ['Diseño <de> campo', '2 de 4 clases', 'nota 65 / 100', 'Por reforzar: Notas de campo', 'Bitácora', 'entregada, por revisar', 'Atrasado']) await expect(page.locator('#org-body')).toContainText(text);
    await page.locator('.org-nav [data-view="calificaciones"]:visible').click();
    await expect(page.locator('.dir-table tbody .is-low').first()).toContainText('65');
    await page.locator('#dir-course').selectOption('campo');
    await expect(page.locator('.dir-table thead')).toContainText('Bitácora');
    await expect(page.locator('.dir-table tbody')).toContainText('Por revisar');
    await page.locator('.org-nav [data-view="diplomas"]:visible').click();
    await expect(page.locator('#org-body')).toContainText('certificado de cada estudiante');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const view of ['inicio', 'estudiantes', 'calificaciones', 'asignaciones', 'informe', 'avisos', 'fechas', 'asesoria']) {
        await page.goto(`/campus.html#${view}`);
        await expect(page.locator('#org-body .campus-page-head')).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
});

test('quien dirige filtra desde el resumen, ordena, prepara un correo y descarga las notas', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-campus-space', 'demo-direccion'); });
    await page.goto('/campus.html#home');
    await page.locator('.dir-state [data-dir-show="late"]').click();
    const rows = page.locator('[data-student]');
    await expect(rows).toHaveCount(2);
    await page.locator('[data-dir-write="shown"]').click();
    const box = page.locator('.remind-dialog');
    // A varias personas, en copia oculta; se abre en el correo de quien dirige y Solara no manda nada.
    await expect(box.locator('[data-mail]')).toHaveAttribute('href', /^mailto:\?bcc=[^&]*tyler%40example\.com[^&]*&subject=/);
    await box.locator('textarea').fill('Hola & adiós');
    await expect(box.locator('[data-mail]')).toHaveAttribute('href', /body=Hola%20%26%20adi%C3%B3s$/);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await page.locator('[data-dir-state=""]').click();
    await expect(rows).toHaveCount(7);
    await page.locator('[data-dir-sort="grade"]').click();
    await expect(rows.first()).toContainText('Emily Foster');
    await expect(page.locator('th[aria-sort="descending"]')).toContainText('Nota promedio');
    // En la página de una persona se pasa a la siguiente en ese mismo orden.
    await rows.first().getByRole('link', { name: 'Emily Foster' }).click();
    await expect(page.locator('.org-pace')).toHaveText('Le falta 1 clase y quedan 5 días.');
    await page.getByRole('link', { name: /^Siguiente:/ }).click();
    await expect(page.locator('#view-title')).not.toHaveText('Emily Foster');
    await page.goto('/campus.html#grades');
    const waiting = page.waitForEvent('download');
    await page.locator('[data-dir-file="grades"]').click();
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/^solara-calificaciones-.*\.csv$/);
    const text = readFileSync(await file.path(), 'utf8');
    expect(text).toContain('Estudiante,Correo,Fundamentos de trabajo de campo,Lectura del paisaje,Promedio');
    expect(text).toContain('Ryan Anderson,ryan@example.com,Atrasado,—,'.replace('—', ''));
});

test('las fechas de los cursos asignados salen en el calendario del campus del equipo', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-campus-space', 'demo-equipo'); });
    await page.goto('/campus.html#calendar');
    // Antes vienen las de cada clase: la del curso está en la lista completa.
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.locator('#campus-main [data-cal-month]').last().click();
    await expect(page.locator('#campus-main')).toContainText('Fecha de fin del curso');
});

test('el campus del estudiante de un equipo empieza por su curso asignado y no abre lo de dirección', async ({ page }) => {
    const { routes, organizations } = camp('staff');
    await open(page, '', { routes, organizations });
    await expect(page.locator('.campus-brand small')).toHaveText('Campus del equipo');
    await expect(page.locator('#org-body')).toContainText('Tu ruta');
    await expect(page.locator('#org-body')).toContainText('Notas de campo');
    // Lo que falta para el certificado: las clases y el examen, no la bitácora.
    await expect(page.locator('.team-steps li')).toHaveCount(2);
    await expect(page.locator('.org-nav [data-view="calificaciones"]:visible')).toHaveCount(0);
    await page.goto('/campus.html#grades');
    await expect(page.locator('#org-body')).toContainText('es de quien dirige la organización');
});

test('se cambia entre el campus de la organización y el personal, y se recuerda', { tag: '@esencial' }, async ({ page }) => {
    const { routes, organizations } = camp();
    await open(page, '#students', { routes, organizations });
    await page.locator('#campus-space').selectOption('personal');
    await expect(page).toHaveURL(/#home$/);
    await expect(page.locator('#campus-nav')).toBeVisible();
    await expect(page.locator('#campus-nav [data-view="catalogo"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('#campus-nav')).toBeVisible();
    // Un enlace a la organización, por ejemplo de un aviso, vuelve a su campus.
    await link(page).click();
    await expect(page.locator('#campus-space')).toHaveValue(ORG);
    await expect(page.locator('#org-team')).toBeVisible();
});

test('en la demostración se ven los dos campus con un equipo de ejemplo', { tag: '@esencial' }, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', '{"account":"demo"}'));
    await page.goto('/campus.html#home');
    await expect(page.locator('#campus-nav')).toBeVisible();
    await page.locator('#campus-space').selectOption('demo-direccion');
    await expect(page.locator('.dir-box:has(#dir-attention)')).toContainText('Ryan Anderson');
    await page.locator('#campus-space').selectOption('demo-equipo');
    await expect(page.locator('#team-next')).toHaveText('Fundamentos de trabajo de campo');
});

test('con el plan vencido el equipo ve sus cursos en pausa, sin botón para abrirlos', async ({ page }) => {
    const { routes, organizations } = camp('staff', { open: false, pausesAt: '2026-12-15T12:00:00.000Z' });
    await open(page, '#organization', { routes, organizations, enrollments: [] });
    await expect(page.locator('.org-closed')).toContainText('están en pausa');
    await expect(page.locator('.org-track [data-course="campo"]')).toContainText('2 de 4 clases');
    await expect(page.locator('.org-track .btn')).toHaveCount(0);
});

test('el equipo ve quién dirige y qué se ve de su cuenta, y puede salir', async ({ page }) => {
    await answerAsk(page);
    const { routes, organizations } = camp('staff');
    await open(page, '#organization', { routes, organizations });
    await expect(page.locator('.org-sees')).toContainText('No ven tus chats');
    await expect(page.locator('#org-body')).not.toContainText('luis@example.com');
    await expect(page.locator('.org-track')).toContainText('Diseño <de> campo');
    await expect(page.locator('.org-track')).toContainText('2 de 4 clases');
    await page.locator('[data-org-leave]').click();
    await expect(page).toHaveURL(/#home$/);
    await expect(link(page)).toBeHidden();
});

test('la invitación pide aceptar lo que se verá y lleva al equipo', { tag: '@esencial' }, async ({ page }) => {
    const { routes, organizations } = camp('staff');
    await open(page, `#organization/${TOKEN}`, { routes: {
        ...routes,
        [`GET /api/organizations/invitations/${TOKEN}`]: () => json({ invitation: { name: 'Campamento <Roble>', role: 'staff', open: true, full: false } }),
        'POST /api/me/organizations': (body, server) => { server.organizations = organizations; return json({ id: ORG, already: false }); }
    } });
    await expect(page.locator('#view-title')).toHaveText('Campamento <Roble> te invitó a su equipo');
    await page.locator('#org-join [type="submit"]').click();
    await expect(page.locator('#org-status')).toHaveText('Marca la casilla para unirte.');
    await page.locator('#org-join [name="accept"]').check();
    await page.locator('#org-join [type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`#organization/${ORG}$`));
    await expect(page.locator('#org-directors')).toBeVisible();
    await expect(link(page)).toBeVisible();
});

test('una invitación vencida, un equipo lleno y un plan inactivo se explican', { tag: '@esencial' }, async ({ page }) => {
    let answer = fails(404, 'Esta invitación ya no sirve.');
    await open(page, `#organization/${TOKEN}`, { routes: { [`GET /api/organizations/invitations/${TOKEN}`]: () => answer } });
    await expect(page.locator('#org-body [role="alert"]')).toBeVisible();
    answer = json({ invitation: { name: 'Roble', role: 'staff', open: true, full: true } });
    await page.locator('[data-org-retry]').click();
    await expect(page.locator('#org-body')).toContainText('Ya no quedan lugares');
    answer = json({ invitation: { name: 'Roble', role: 'staff', open: false, full: false } });
    await page.reload();
    await expect(page.locator('#org-body')).toContainText('no está activo');
    await expect(page.locator('#org-join')).toHaveCount(0);
});

test('sin sesión, el acceso dice quién invita y empieza por crear la cuenta', async ({ page }) => {
    await mockServer(page, { user: null, routes: { [`GET /api/organizations/invitations/${TOKEN}`]: () => json({ invitation: { name: 'Campamento <Roble>', role: 'staff', open: true, full: false } }) } });
    const html = readFileSync(new URL('../../site/login.html', import.meta.url), 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n    <meta name="solara-env" content="production">');
    await page.route('**/login.html*', (route) => route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' }));
    await page.goto(`/campus.html#organization/${TOKEN}`);
    await expect(page).toHaveURL(/login\.html/);
    await expect(page.locator('.auth-team')).toContainText('Campamento <Roble> te invitó a su equipo');
    await expect(page.locator('#signup-first')).toBeVisible();
    await page.locator('.auth-foot').getByText('Inicia sesión').click();
    await expect(page.locator('.auth-team')).toHaveCount(1);
});

// La demostración responde igual que el servidor: sirve para recorrer las acciones completas.
const demo = async (page, who, view) => {
    await page.addInitScript((space) => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); if (!localStorage.getItem('solara-campus-space')) localStorage.setItem('solara-campus-space', space); }, who);
    await page.goto(`/campus.html#${view}`);
};
const toast = (page, text) => expect(page.locator('body')).toContainText(text);

test('quien dirige marca a varias personas: les recuerda, las pone en un grupo y les asigna un curso', async ({ page }) => {
    await demo(page, 'demo-direccion', 'estudiantes');
    for (const id of ['ryan', 'daniel']) await page.locator(`[data-mark="demo-${id}"]`).check();
    await expect(page.locator('.dir-chosen')).toContainText('2 personas marcadas');
    await page.locator('[data-many="remind"]').click();
    await toast(page, 'Recordatorio enviado a 1 persona');
    await toast(page, '1 persona no tiene nada pendiente');
    await page.locator('[data-many="remind"]').click();
    await toast(page, '1 persona ya lo recibió hoy');
    await page.locator('[data-many="group"]').click();
    await page.locator('#group-name').fill('Lago <azul>');
    await page.locator('.remind-dialog [type="submit"]').click();
    await expect(page.locator('.dir-chosen')).toHaveCount(0);
    await page.locator('#dir-group').selectOption('Lago <azul>');
    await expect(page.locator('[data-student]')).toHaveCount(2);
    await page.locator('[data-mark-all]').check();
    await page.locator('[data-many="course"]').click();
    await page.locator('.remind-dialog [value="biodiversidad"]').check();
    await page.locator('.remind-dialog [type="submit"]').click();
    await expect(page).toHaveURL(/#assign$/);
    await expect(page.locator('#org-assign [name="person"]:checked')).toHaveCount(2);
    // Un grupo se marca de una vez.
    await page.locator('[data-org-group="Trail guides"]').click();
    await expect(page.locator('#org-assign [name="person"]:checked')).toHaveCount(4);
    await page.locator('#org-assign [type="submit"]').click();
    await toast(page, 'Asignado a 4 personas');
});

test('quien dirige publica un aviso para un grupo, ve quién falta por leerlo y lo borra', async ({ page }) => {
    await answerAsk(page);
    await demo(page, 'demo-direccion', 'avisos');
    await page.locator('.notice-read summary').click();
    await expect(page.locator('.notice-people')).toContainText(/Falta[^]*Ryan Anderson[^]*Enterado[^]*Hannah Reed/);
    await page.locator('#org-notice [type="submit"]').click();
    await expect(page.locator('#org-notice-status')).toContainText('título');
    await page.locator('#notice-title').fill('Llaves <nuevas>');
    await page.locator('#notice-group').selectOption('Kitchen');
    await page.locator('#org-notice [type="submit"]').click();
    const first = page.locator('[data-notice]').first();
    await expect(first).toContainText('Llaves <nuevas>');
    await expect(first).toContainText('0 de 2');
    await expect(page.locator('#notice-title')).toHaveValue('');
    await first.locator('[data-notice-delete]').click();
    await expect(page.locator('[data-notice]')).toHaveCount(1);
});

test('el inicio de temporada se pone, se cambia y se quita desde el resumen', async ({ page }) => {
    await demo(page, 'demo-direccion', 'inicio');
    await expect(page.locator('.dir-season')).toContainText('La temporada empieza en 24 días');
    await page.locator('[data-season="open"]').click();
    await page.locator('#org-season-day').fill('');
    await page.locator('#org-season [type="submit"]').click();
    await expect(page.locator('.dir-season')).toContainText('Pon el día en que empieza la temporada');
});

test('el informe dice qué hacer, cambia de período y se descarga en Excel y PDF', { tag: '@esencial' }, async ({ page }) => {
    await demo(page, 'demo-direccion', 'informe');
    await expect(page.locator('.report-steps li').first()).toContainText('2 personas con atraso');
    await expect(page.locator('#org-body')).toContainText(/Historial[^]*Jason Coleman/);
    const period = page.locator('#report-period');
    const [from, to] = [page.locator('#report-from'), page.locator('#report-to')];
    const activity = page.locator('#report-activity');
    const dayAgo = (days) => new Date(Date.now() - 6 * 36e5 - days * 864e5).toISOString().slice(0, 10);
    // Los últimos 7 días cuentan hoy; las fechas quedan escritas al lado.
    await period.selectOption('7');
    await expect(from).toHaveValue(dayAgo(6));
    await expect(to).toHaveValue(dayAgo(0));
    // Quien dirige pone sus fechas: de hace 9 días a hace 7 solo estudiaron Ryan y Daniel, y Daniel terminó un curso.
    await from.fill(dayAgo(9));
    await to.fill(dayAgo(7));
    await expect(period).toHaveValue('custom');
    await expect(activity.locator('dd').nth(0)).toHaveText('1');
    await expect(activity.locator('dd').nth(2)).toHaveText('2/7');
    // Una fecha de inicio después de la de fin mueve la de fin.
    await from.fill(dayAgo(2));
    await expect(to).toHaveValue(dayAgo(2));
    await period.selectOption('0');
    await expect(from).toHaveValue('');
    await expect(activity).toContainText('Toda la actividad');
    const save = async (kind) => { const waiting = page.waitForEvent('download'); await page.locator(`[data-report="${kind}"]`).click(); return waiting; };
    const csv = readFileSync(await (await save('csv')).path(), 'utf8');
    expect(csv).toContain('Ryan Anderson,ryan@example.com,North cabin,Fundamentos de trabajo de campo,1,2,Atrasado');
    expect(csv).toMatch(/Jason Coleman,jason@example\.com,.*SFS-DEMO-CAMP,\d{4}-\d\d-\d\d/);
    const pdf = await save('pdf');
    expect(pdf.suggestedFilename()).toMatch(/^solara-informe-.*\.pdf$/);
    expect(readFileSync(await pdf.path()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('el equipo marca «Enterado», reparte sus clases en el calendario y descarga su registro', async ({ page }) => {
    await demo(page, 'demo-equipo', 'inicio');
    await expect(page.locator('.team-season')).toContainText('24 días');
    await expect(page.locator('.team-path')).toContainText('5 de 7 personas de tu equipo ya lo terminaron');
    await page.locator('[data-notice-read]').click();
    await expect(page.locator('.notice-seen')).toContainText('Ya leídos (1)');
    await expect(page.locator('[data-notice-read]')).toHaveCount(0);
    await page.locator('[data-plan]').click();
    await expect(page.locator('.team-plan')).toContainText('2 clases en tu calendario');
    const dates = await page.evaluate(() => JSON.parse(localStorage.getItem('solara-demo-calendar')).map((row) => row.date));
    expect(new Set(dates).size).toBe(2);
    await page.locator('[data-cal-undo]').click();
    await expect(page.locator('[data-plan]')).toBeVisible();
    const waiting = page.waitForEvent('download');
    await page.locator('[data-record]').click();
    expect((await waiting).suggestedFilename()).toMatch(/^solara-registro-.*\.pdf$/);
});

test('un aviso llega por el servidor con su texto escapado y se marca con su propia ruta', async ({ page }) => {
    const { team, routes, organizations } = camp('staff', { notices: [{ id: 'aviso-1', title: 'Hora <b>nueva</b>', body: 'Uno\nDos', readAt: null }] });
    routes[`PUT /api/me/organizations/${ORG}/notes/aviso-1/read`] = () => { team.notices[0].readAt = '2026-12-21T12:00:00.000Z'; return json({ ok: true }); };
    await open(page, `#organization/${ORG}`, { routes, organizations });
    await expect(page.locator('#org-body')).toContainText('Hora <b>nueva</b>');
    await page.locator('[data-notice-read]').click();
    await expect(page.locator('.notice-seen')).toContainText('Ya leídos (1)');
});

test('una organización nueva ve sus primeros pasos y los puede ocultar', async ({ page }) => {
    const { routes, organizations } = camp('director', { track: TRACK.map((course) => ({ ...course, dueOn: null })) });
    await open(page, '#home', { routes, organizations });
    const start = page.locator('.dir-box:has(#dir-start)');
    await expect(start).toContainText('2 de 5 listos');
    await start.locator('[data-season="open"]').click();
    await expect(page.locator('#org-season-day')).toBeFocused();
    await start.locator('[data-start-hide]').click();
    await expect(start).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#dir-attention')).toBeVisible();
    await expect(start).toHaveCount(0);
});

test('quien dirige ve lo nuevo desde su última visita y encuentra a una persona con el buscador', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-director-visit:demo-direccion', new Date(Date.now() - 1.5 * 864e5).toISOString()));
    await demo(page, 'demo-direccion', 'inicio');
    await expect(page.locator('.dir-fresh')).toHaveText(/^\d+ novedades desde tu última visita$/);
    await expect(page.locator('#dir-recent')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar en el campus' }).fill('ethan');
    await expect(page.locator('#campus-results')).toContainText('Tu equipo');
    await page.locator('#campus-results').getByRole('link', { name: /Ethan Brooks/ }).click();
    await expect(page.locator('#view-title')).toHaveText('Ethan Brooks');
});

test('la lista de correos sale de un archivo, sin repetir ni volver a invitar a quien ya está', async ({ page }) => {
    const { routes, organizations } = camp();
    const sent = [];
    const invite = routes[`POST /api/me/organizations/${ORG}/invitations`];
    routes[`POST /api/me/organizations/${ORG}/invitations`] = (body, ...rest) => { sent.push(body.emails.length); return invite(body, ...rest); };
    await open(page, `#organization/${ORG}`, { routes, organizations });
    const file = (text) => ({ name: 'equipo.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await page.locator('#org-list').setInputFiles(file('Nombre;Teléfono\nSin correo;8888'));
    await expect(page.locator('#org-status')).toContainText('No encontramos correos');
    const many = Array.from({ length: 22 }, (_, index) => `Persona ${index};p${index}@example.com`);
    await page.locator('#org-list').setInputFiles(file(['Nombre;Correo', 'Luis;LUIS@example.com', ...many, 'Otra vez;P1@example.com'].join('\r\n')));
    await expect(page.locator('#org-status')).toContainText('22 correos listos para invitar. 1 ya está en el equipo.');
    await page.locator('#org-invite [type="submit"]').click();
    await expect(page.locator('[data-invitation]')).toHaveCount(22);
    expect(sent).toEqual([20, 2]);
});

test('quien dirige descarga el cartel con el código QR del enlace', async ({ page }) => {
    await demo(page, 'demo-direccion', 'organizacion');
    const waiting = page.waitForEvent('download');
    await page.locator('[data-org-poster]').click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('solara-cartel.pdf');
    const text = readFileSync(await file.path(), 'latin1');
    expect(text).toContain('/campus.html#organization/demo');
});

test('el resumen del mes abre el informe de su organización aunque se esté en el campus personal', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-campus-space', 'personal'));
    await demo(page, 'personal', 'informe/demo-direccion');
    await expect(page.locator('#view-title')).toHaveText('Informe');
    await expect(page.locator('#campus-space')).toHaveValue('demo-direccion');
});

test('una persona del equipo pide ayuda desde su campus y ve que espera respuesta', async ({ page }) => {
    await demo(page, 'demo-equipo', 'inicio');
    await page.locator('[data-help]').first().click();
    const box = page.locator('.remind-dialog');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('Escribe qué necesitas');
    await box.locator('#help-course').selectOption('campo');
    await box.locator('#help-text').fill('No entiendo <la> clase 2');
    await box.locator('[type="submit"]').click();
    await expect(box).toHaveCount(0);
    await expect(page.locator('.dir-box:has(#team-help)')).toContainText(/Fundamentos de trabajo de campo[^]*No entiendo <la> clase 2[^]*Esperando respuesta/);
});

test('quien dirige responde un pedido de ayuda y la respuesta sale por su ruta', async ({ page }) => {
    const { team, routes, organizations } = camp('director', { requests: [{ id: 'pedido-1', person: 'cuenta-2', name: 'Luis Vega', course: 'campo', message: 'Me falta <tiempo>', at: '2026-12-20T12:00:00.000Z' }] });
    let reply = null;
    routes[`PUT /api/me/organizations/${ORG}/requests/pedido-1`] = (body) => { reply = body.reply; team.requests = []; return json({ ok: true }); };
    await open(page, `#team-notices/${ORG}`, { routes, organizations });
    const asked = page.locator('.dir-box:has(#dir-help)');
    await expect(asked).toContainText(/Luis Vega[^]*Diseño <de> campo[^]*Me falta <tiempo>/);
    await asked.locator('[data-answer]').click();
    await page.locator('#help-reply').fill('Tienes hasta el viernes.');
    await page.locator('.remind-dialog [type="submit"]').click();
    await expect(asked).toHaveCount(0);
    expect(reply).toBe('Tienes hasta el viernes.');
});

test('quien dirige le da más días a una persona y deja de estar atrasada', async ({ page }) => {
    await demo(page, 'demo-direccion', 'estudiantes/demo-ryan');
    await expect(page.locator('.dir-person .org-pill').first()).toHaveText('Atrasado');
    await page.locator('[data-extend="campo"]').click();
    const box = page.locator('.remind-dialog');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('Elige la nueva fecha');
    const next = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10);
    await expect(box.locator('#extend-day')).toHaveAttribute('min', /^\d{4}-\d\d-\d\d$/);
    await box.locator('#extend-day').fill('2020-01-01');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('después de la fecha de fin');
    await box.locator('#extend-day').fill(next);
    await box.locator('[type="submit"]').click();
    await expect(page.locator('.dir-person .org-pill').first()).toHaveText('En curso');
    await expect(page.locator('.org-extend')).toContainText('Con más días');
    await page.locator('[data-extend="campo"]').click();
    await box.locator('#extend-day').fill('');
    await box.locator('[type="submit"]').click();
    await expect(page.locator('.dir-person .org-pill').first()).toHaveText('Atrasado');
});

test('calendario del equipo: tareas, notas, eventos y llamadas se agregan, se cambian y se borran', { tag: '@esencial' }, async ({ page }) => {
    await answerAsk(page);
    await demo(page, 'demo-direccion', 'inicio');
    await expect(page.locator('#campus-side')).not.toContainText('Lista de preparación');
    await expect(page.locator('.dir-box:has(#dir-tasks)')).toContainText('2 de 7 personas tienen todo listo');
    await page.locator('.dir-box:has(#dir-tasks) a').click();
    const rows = page.locator('[data-task]');
    await expect(rows).toHaveCount(7);
    const manual = rows.filter({ hasText: 'Leer el manual del personal' });
    await manual.locator('summary').click();
    await expect(manual.locator('.notice-people')).toContainText(/Falta[^]*Ryan Anderson[^]*Listo[^]*Hannah Reed/);
    // Una tarea para un grupo, desde un día del mes que viene (lo de días pasados queda plegado).
    await page.getByRole('button', { name: 'Mes siguiente' }).click();
    const box = page.locator('.item-dialog');
    const day = page.locator('td[data-plan-day]:not([data-outside])').nth(24);
    const date = await day.getAttribute('data-plan-day');
    await day.locator('.plan-day').click({ position: { x: 12, y: 12 } });
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('Escribe al menos');
    await box.locator('[data-idea]').first().click();
    await expect(box.locator('#item-title')).toHaveValue('Leer el manual del personal');
    await box.locator('#item-title').fill('Traer <botas>');
    await box.locator('#item-for').selectOption('g:Kitchen');
    await box.locator('[type="submit"]').click();
    await expect(rows.filter({ hasText: 'Traer <botas>' })).toContainText('0 de 2');
    await expect(page.locator(`[data-plan-day="${date}"]`)).toContainText('Traer <botas>');
    // Una llamada pide un enlace seguro, y la hora en orden.
    await page.locator('[data-plan-add=""]').click();
    await box.getByLabel('Llamada', { exact: true }).check();
    await expect(box.locator('.task-who')).toBeHidden();
    await box.locator('#item-title').fill('Repaso de rutas');
    await box.locator('#plan-date').fill(date);
    await box.locator('#item-start').fill('10:00');
    await box.locator('#item-end').fill('09:00');
    await box.locator('#item-link').fill('http://example.com/sala');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('va después');
    await box.locator('#item-end').fill('10:30');
    await box.locator('[type="submit"]').click();
    await expect(box.locator('[role="status"]')).toContainText('https://');
    await box.locator('#item-link').fill('https://example.com/sala');
    await box.locator('[type="submit"]').click();
    const call = rows.filter({ hasText: 'Repaso de rutas' });
    await expect(call).toContainText(/10:00[^]*10:30/);
    // Se cambia, se arrastra a otro día y se filtra.
    await call.locator('[data-plan-item]').click();
    await box.getByLabel('Nota', { exact: true }).check();
    await box.locator('#item-for').selectOption('me');
    await box.locator('[type="submit"]').click();
    await expect(call).toContainText('Solo yo');
    await expect(call).not.toContainText('10:00');
    const other = page.locator('td[data-plan-day]:not([data-outside])').nth(20);
    const next = await other.getAttribute('data-plan-day');
    await page.locator('.plan-chip', { hasText: 'Repaso de rutas' }).dragTo(other);
    await expect(page.locator(`[data-plan-day="${next}"]`)).toContainText('Repaso de rutas');
    await page.locator('[data-plan-filter="note"]').click();
    await expect(page.locator('.plan-chip', { hasText: 'Repaso de rutas' })).toHaveCount(0);
    await call.locator('[data-task-delete]').click();
    await expect(rows).toHaveCount(8);
    // El enlace de antes sigue sirviendo.
    await page.goto('/campus.html#checklist');
    await expect(page.locator('#view-title')).toHaveText('Calendario del equipo');
});

test('el equipo marca sus tareas, ve lo próximo, y sus fechas salen en el calendario', async ({ page }) => {
    await demo(page, 'demo-equipo', 'inicio');
    const list = page.locator('.team-tasks');
    // Lo de la cocina no le toca a esta persona.
    await expect(list.locator('li')).toHaveCount(3);
    await expect(list.locator('li').last()).toContainText('Lo marca quien dirige');
    await expect(list.getByRole('checkbox')).toHaveCount(2);
    await list.getByLabel('Leer el manual del personal').check();
    await expect(page.locator('.dir-box:has(#team-tasks)')).toContainText('Tienes listo 1 de 3');
    await list.getByLabel('Leer el manual del personal').uncheck();
    await expect(page.locator('.dir-box:has(#team-tasks)')).toContainText('Tienes listo 0 de 3');
    await expect(page.locator('.dir-box:has(#team-agenda)')).toContainText(/Llamada de bienvenida[^]*9:00[^]*Reunión del equipo[^]*Entregar la hoja de ruta/);
    await page.goto('/campus.html#calendar');
    await expect(page.locator('#campus-main')).toContainText(/Leer el manual del personal\s*Tarea del equipo/);
    await expect(page.locator('#campus-main')).toContainText('Llamada de bienvenida');
});

test('en persona: quien dirige marca a quien vio, sale en la matriz del informe, y las fechas se llevan al calendario', async ({ page }) => {
    await demo(page, 'demo-direccion', 'fechas');
    await page.locator('[data-plan-add=""]').click();
    await page.locator('#item-title').fill('Encender una fogata');
    await page.getByLabel('Yo, cuando lo vea en persona').check();
    await page.locator('.item-dialog [type="submit"]').click();
    const walk = page.locator('[data-task]').filter({ hasText: 'Guiar una caminata corta' });
    await expect(walk).toContainText(/En persona[^]*2 de 7/);
    await walk.locator('summary').click();
    await walk.getByLabel('Ryan Anderson').check();
    // La lista sigue abierta para marcar a la siguiente persona.
    await expect(walk).toContainText('3 de 7');
    await walk.getByLabel('Ryan Anderson').uncheck();
    await walk.getByLabel('Tyler Richardson').check();
    await page.goto('/campus.html#report');
    const matrix = page.locator('.is-matrix');
    await expect(matrix.locator('thead th')).toHaveCount(5);
    await expect(matrix.locator('tbody tr').filter({ hasText: 'Tyler Richardson' })).toContainText(/Atrasado[^]*Comprobado[^]*Pendiente/);
    await page.goto('/campus.html#home');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-team-dates]').click()]);
    const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8');
    expect(text.match(/BEGIN:VEVENT/g).length).toBeGreaterThan(5);
    expect(text).toContain('SUMMARY:Empieza la temporada');
});

test('felicitar a quien terminó un curso, y empezar un aviso con una plantilla', async ({ page }) => {
    await demo(page, 'demo-direccion', 'inicio');
    const button = page.locator('[data-congrats="demo-daniel"]').first();
    await button.click();
    await expect(page.locator('.campus-toast')).toContainText('Felicitaste a Daniel Parker');
    await button.click();
    await expect(page.locator('.campus-toast').filter({ hasText: 'Ya habías felicitado' })).toBeVisible();
    await page.goto('/campus.html#students/demo-hannah');
    await expect(page.locator('[data-congrats="demo-hannah"]')).toHaveCount(1);
    await page.goto('/campus.html#team-notices');
    await page.getByRole('button', { name: 'Día de llegada' }).click();
    await expect(page.locator('#notice-title')).toHaveValue('Tu día de llegada');
    await expect(page.locator('#notice-body')).toHaveValue(/\[hora\]/);
});

test('la asesoría: preguntar, responder en una consulta, confirmar un trabajo y cerrar', { tag: '@esencial' }, async ({ page }) => {
    await demo(page, 'demo-direccion', 'inicio');
    await expect(page.locator('.dir-box:has(#dir-advice)')).toContainText(/Revisar nuestro manual[^]*Espera tu confirmación/);
    await page.locator('.dir-box:has(#dir-advice) a').click();
    const list = page.locator('.dir-box:has(#org-cases) > .advice-list > [data-case]');
    await expect(list).toHaveCount(2);
    await expect(list.nth(1)).toContainText('Respuesta a más tardar el');
    await list.first().locator('[data-case-do="accept"]').click();
    await expect(list.first()).toContainText('Trabajo en marcha');
    await expect(page.locator('.advice-quota')).toContainText('1 de 2 este trimestre');
    await page.locator('#org-case [type="submit"]').click();
    await expect(page.locator('#org-case-status')).toContainText('Elige de qué es');
    await page.locator('#org-case [name="category"]').selectOption('courses');
    await page.locator('#org-case [type="submit"]').click();
    await expect(page.locator('#org-case-status')).toContainText('Escribe sobre qué');
    await page.locator('#case-title').fill('Otra <b>duda</b>');
    await page.locator('#case-body').fill('¿Se puede?');
    await page.locator('#org-case [type="submit"]').click();
    await expect(page.locator('#org-case-status')).toContainText('Enviada');
    await expect(list).toHaveCount(3);
    const mine = list.filter({ hasText: 'Otra <b>duda</b>' });
    await expect(mine).toContainText('En espera');
    await mine.locator('summary').click();
    await mine.locator('textarea').fill('Un detalle más');
    await mine.locator('[type="submit"]').click();
    await expect(mine.locator('.advice-thread li')).toHaveCount(2);
    await mine.locator('summary').click();
    await mine.locator('[data-case-do="close"]').click();
    await expect(list).toHaveCount(2);
    await expect(page.locator('.notice-seen')).toContainText('2 consultas cerradas');
});

test('en inglés no queda español', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    const { routes, organizations } = camp();
    await open(page, '#organization', { routes, organizations, user: { ...student, language: 'en' } });
    await expect(page.locator('#org-body')).toContainText('1 of 15 seats in use');
    await expect(page.locator('#org-body')).not.toContainText(/equipo|enlace|asiento|correo/i);
    for (const [view, title] of [['inicio', 'Who to talk to'], ['estudiantes', 'Last activity'], ['calificaciones', 'Team average'], ['asignaciones', 'Courses in your track'], ['diplomas', 'Team certificates'], ['informe', 'Who needs help'], ['avisos', 'Write a notice'], ['fechas', 'Coming up'], ['asesoria', 'Ask Solara']]) {
        await page.goto(`/campus.html#${view}`);
        await expect(page.locator('#org-body')).toContainText(title);
        await expect(page.locator('#org-body')).not.toContainText(/estudiante|nota|curso|atras|equipo/i);
    }
});
