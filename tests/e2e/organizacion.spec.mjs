// Los dos campus de una organización (el de quien dirige y el de su equipo) y la llegada con una invitación, con el servidor simulado de micampus-server.mjs.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockServer, student } from './micampus-server.mjs';
import { answerAsk } from './ask.mjs';

const ORG = '7a1b2c3d-1111-4222-8333-444455556666';
const TOKEN = 'invitacion-de-prueba-1234567890';
const LINK = `https://solara.test/campus.html#organizacion/${TOKEN}`;
const json = (body) => ({ status: 200, json: body });
const fails = (status, message) => ({ status, json: { error: { code: 'error', message } } });

const TRACK = [{ id: 'campo', titleEs: 'Diseño <de> campo', titleEn: 'Field <design>', lessons: 4, everyone: false, dueOn: '2026-12-10' }, { id: 'biodiversidad', titleEs: 'Biodiversidad', titleEn: 'Biodiversity', lessons: 3, everyone: false, dueOn: null }];
const progress = (extra = {}) => ({ course: 'campo', done: 2, lessons: 4, lastAt: '2026-12-12T12:00:00.000Z', assignedAt: '2026-12-02T12:00:00.000Z', state: 'started', late: true, grade: 65, folio: null, finishedAt: null,
    topics: [{ titleEs: 'Notas de campo', titleEn: 'Field notes' }], works: [{ titleEs: 'Examen final', titleEn: 'Final exam', kind: 'quiz', status: 'graded', grade: 65, submittedAt: '2026-12-12T12:00:00.000Z' }, { titleEs: 'Bitácora', titleEn: 'Logbook', kind: 'field', status: 'submitted', grade: null, submittedAt: '2026-12-13T12:00:00.000Z' }], ...extra });

// Un equipo con estado: lo que se invita, se cambia o se saca se ve al volver a pedirlo.
function camp(role = 'director', extra = {}) {
    const team = {
        id: ORG, name: 'Campamento <Roble>', role, open: true, pausesAt: null, track: structuredClone(TRACK), courses: role === 'staff' ? [progress()] : [], joinedAt: '2026-12-01T12:00:00.000Z', directors: ['Ana Solís'], plan: 'pilot', seats: 15, used: 1, endsAt: '2027-03-01T12:00:00.000Z', link: LINK,
        members: [{ id: 'cuenta-1', name: 'Ana Solís', email: 'ana@example.com', role: 'director', seat: false, courses: [], joinedAt: '2026-12-01T12:00:00.000Z' },
            { id: 'cuenta-2', name: 'Luis Vega', email: 'luis@example.com', role: 'staff', seat: true, courses: [progress()], joinedAt: '2026-12-02T12:00:00.000Z' }],
        invitations: [], ...extra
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
    await open(page, '#organizacion');
    await expect(link(page)).toBeHidden();
    await expect(page.locator('#org-body')).toContainText('no está en el equipo de ninguna organización');
});

test('quien dirige invita por correo, copia el enlace si no salió, cambia permisos y saca a alguien', async ({ page }) => {
    const answer = await answerAsk(page);
    const { routes, organizations } = camp();
    const server = await open(page, '#organizacion', { routes, organizations });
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

test('quien dirige asigna un curso a unas personas o a todas, con fecha, y confirma antes de quitarlo', async ({ page }) => {
    const answer = await answerAsk(page);
    const { routes, organizations } = camp();
    const server = await open(page, '#asignaciones', { routes, organizations });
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
    await expect(course).toContainText('1 persona · para el 1 de mayo de 2099');
    expect(saved()).toEqual({ everyone: false, people: ['cuenta-2'], due_on: '2099-05-01' });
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
    expect(saved()).toEqual({ everyone: false, people: [], due_on: '2099-05-01' });
});

test('el campus de quien dirige: resumen, estudiantes con búsqueda, una persona y sus notas', async ({ page }) => {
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
    for (const view of ['inicio', 'estudiantes', 'calificaciones', 'asignaciones']) {
        await page.goto(`/campus.html#${view}`);
        await expect(page.locator('#org-body .campus-page-head')).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
});

test('quien dirige filtra desde el resumen, ordena, prepara un correo y descarga las notas', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-campus-space', 'demo-direccion'); });
    await page.goto('/campus.html#inicio');
    await page.locator('.dir-state [data-dir-show="late"]').click();
    const rows = page.locator('[data-student]');
    await expect(rows).toHaveCount(2);
    await page.locator('[data-dir-write="shown"]').click();
    const box = page.locator('.remind-dialog');
    // A varias personas, en copia oculta; se abre en el correo de quien dirige y Solara no manda nada.
    await expect(box.locator('[data-mail]')).toHaveAttribute('href', /^mailto:\?bcc=[^&]*jo%40example\.com[^&]*&subject=/);
    await box.locator('textarea').fill('Hola & adiós');
    await expect(box.locator('[data-mail]')).toHaveAttribute('href', /body=Hola%20%26%20adi%C3%B3s$/);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await page.locator('[data-dir-state=""]').click();
    await expect(rows).toHaveCount(7);
    await page.locator('[data-dir-sort="grade"]').click();
    await expect(rows.first()).toContainText('Lena K.');
    await expect(page.locator('th[aria-sort="descending"]')).toContainText('Nota promedio');
    // En la página de una persona se pasa a la siguiente en ese mismo orden.
    await rows.first().getByRole('link', { name: 'Lena K.' }).click();
    await page.getByRole('link', { name: /^Siguiente:/ }).click();
    await expect(page.locator('#view-title')).not.toHaveText('Lena K.');
    await page.goto('/campus.html#calificaciones');
    const waiting = page.waitForEvent('download');
    await page.locator('[data-dir-file="grades"]').click();
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/^solara-calificaciones-.*\.csv$/);
    const text = readFileSync(await file.path(), 'utf8');
    expect(text).toContain('Estudiante,Correo,Fundamentos de trabajo de campo,Lectura del paisaje,Promedio');
    expect(text).toContain('Theo L.,theo@example.com,Atrasado,—,'.replace('—', ''));
});

test('las fechas de los cursos asignados salen en el calendario del campus del equipo', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('solara-demo-session', '{"account":"demo"}'); localStorage.setItem('solara-campus-space', 'demo-equipo'); });
    await page.goto('/campus.html#calendario');
    await expect(page.locator('#campus-main')).toContainText('Fecha límite del curso');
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
    await page.goto('/campus.html#calificaciones');
    await expect(page.locator('#org-body')).toContainText('es de quien dirige la organización');
});

test('se cambia entre el campus de la organización y el personal, y se recuerda', async ({ page }) => {
    const { routes, organizations } = camp();
    await open(page, '#estudiantes', { routes, organizations });
    await page.locator('#campus-space').selectOption('personal');
    await expect(page).toHaveURL(/#inicio$/);
    await expect(page.locator('#campus-nav')).toBeVisible();
    await expect(page.locator('#campus-nav [data-view="catalogo"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('#campus-nav')).toBeVisible();
    // Un enlace a la organización, por ejemplo de un aviso, vuelve a su campus.
    await link(page).click();
    await expect(page.locator('#campus-space')).toHaveValue(ORG);
    await expect(page.locator('#org-team')).toBeVisible();
});

test('en la demostración se ven los dos campus con un equipo de ejemplo', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-demo-session', '{"account":"demo"}'));
    await page.goto('/campus.html#inicio');
    await expect(page.locator('#campus-nav')).toBeVisible();
    await page.locator('#campus-space').selectOption('demo-direccion');
    await expect(page.locator('.dir-box:has(#dir-attention)')).toContainText('Theo L.');
    await page.locator('#campus-space').selectOption('demo-equipo');
    await expect(page.locator('#team-next')).toHaveText('Fundamentos de trabajo de campo');
});

test('con el plan vencido el equipo ve sus cursos en pausa, sin botón para abrirlos', async ({ page }) => {
    const { routes, organizations } = camp('staff', { open: false, pausesAt: '2026-12-15T12:00:00.000Z' });
    await open(page, '#organizacion', { routes, organizations, enrollments: [] });
    await expect(page.locator('.org-closed')).toContainText('están en pausa');
    await expect(page.locator('.org-track [data-course="campo"]')).toContainText('2 de 4 clases');
    await expect(page.locator('.org-track .btn')).toHaveCount(0);
});

test('el equipo ve quién dirige y qué se ve de su cuenta, y puede salir', async ({ page }) => {
    await answerAsk(page);
    const { routes, organizations } = camp('staff');
    await open(page, '#organizacion', { routes, organizations });
    await expect(page.locator('.org-sees')).toContainText('No ven tus chats');
    await expect(page.locator('#org-body')).not.toContainText('luis@example.com');
    await expect(page.locator('.org-track')).toContainText('Diseño <de> campo');
    await expect(page.locator('.org-track')).toContainText('2 de 4 clases');
    await page.locator('[data-org-leave]').click();
    await expect(page).toHaveURL(/#inicio$/);
    await expect(link(page)).toBeHidden();
});

test('la invitación pide aceptar lo que se verá y lleva al equipo', async ({ page }) => {
    const { routes, organizations } = camp('staff');
    await open(page, `#organizacion/${TOKEN}`, { routes: {
        ...routes,
        [`GET /api/organizations/invitations/${TOKEN}`]: () => json({ invitation: { name: 'Campamento <Roble>', role: 'staff', open: true, full: false } }),
        'POST /api/me/organizations': (body, server) => { server.organizations = organizations; return json({ id: ORG, already: false }); }
    } });
    await expect(page.locator('#view-title')).toHaveText('Campamento <Roble> te invitó a su equipo');
    await page.locator('#org-join [type="submit"]').click();
    await expect(page.locator('#org-status')).toHaveText('Marca la casilla para unirte.');
    await page.locator('#org-join [name="accept"]').check();
    await page.locator('#org-join [type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`#organizacion/${ORG}$`));
    await expect(page.locator('#org-directors')).toBeVisible();
    await expect(link(page)).toBeVisible();
});

test('una invitación vencida, un equipo lleno y un plan inactivo se explican', async ({ page }) => {
    let answer = fails(404, 'Esta invitación ya no sirve.');
    await open(page, `#organizacion/${TOKEN}`, { routes: { [`GET /api/organizations/invitations/${TOKEN}`]: () => answer } });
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
    await page.goto(`/campus.html#organizacion/${TOKEN}`);
    await expect(page).toHaveURL(/login\.html/);
    await expect(page.locator('.auth-team')).toContainText('Campamento <Roble> te invitó a su equipo');
    await expect(page.locator('#signup-first')).toBeVisible();
    await page.locator('.auth-foot').getByText('Inicia sesión').click();
    await expect(page.locator('.auth-team')).toHaveCount(1);
});

test('en inglés no queda español', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('solara-language', '["en"]'));
    const { routes, organizations } = camp();
    await open(page, '#organizacion', { routes, organizations, user: { ...student, language: 'en' } });
    await expect(page.locator('#org-body')).toContainText('1 of 15 seats in use');
    await expect(page.locator('#org-body')).not.toContainText(/equipo|enlace|asiento|correo/i);
    for (const [view, title] of [['inicio', 'Who to talk to'], ['estudiantes', 'Last activity'], ['calificaciones', 'Team average'], ['asignaciones', 'Courses in your track'], ['diplomas', 'Team certificates']]) {
        await page.goto(`/campus.html#${view}`);
        await expect(page.locator('#org-body')).toContainText(title);
        await expect(page.locator('#org-body')).not.toContainText(/estudiante|nota|curso|atras|equipo/i);
    }
});
