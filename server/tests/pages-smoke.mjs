// Prueba de punta a punta de lo que las pruebas unitarias no ven, porque usan una base en memoria y no pasan por
// Cloudflare: páginas para buscadores, cabeceras de los archivos, idioma de los errores y cursos con muchas clases.
// La corre tests/run-e2e.mjs después de api-smoke.mjs, con la misma base de prueba.
//   node server/tests/pages-smoke.mjs [http://127.0.0.1:8787]
import assert from 'node:assert/strict';
import { READY } from './support/editorial.mjs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const site = 'https://solarafieldschool.com';
const here = dirname(fileURLToPath(import.meta.url));
const stamp = Date.now().toString(36);
const password = 'Prueba-segura-2026';
let passed = 0;

class Client {
    cookie = '';
    async call(method, path, body, headers = {}) {
        const response = await fetch(base + path, {
            method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body),
            headers: { 'X-Solara': '1', Origin: base, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers }
        });
        const cookie = response.headers.get('set-cookie');
        if (cookie) this.cookie = cookie.split(';')[0];
        return { status: response.status, data: await response.json() };
    }
}

async function step(name, run) {
    try { await run(); } catch (error) { console.error(`✗ ${name}`); throw error; }
    passed += 1;
    console.log(`✓ ${name}`);
}

// Los datos de una respuesta que debe terminar en `status`.
const ok = ({ status, data }, expected = 200) => { assert.equal(status, expected, JSON.stringify(data).slice(0, 400)); return data; };
async function page(path, expected = 200) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.equal(response.status, expected, path);
    return { text: await response.text(), headers: response.headers };
}
const pick = (text, pattern) => pattern.exec(text)?.[1];
const structured = (text) => JSON.parse(pick(text, /ld\+json">(.+?)<\/script>/));

const admin = new Client();
const student = new Client();
const anon = new Client();
const courseId = `aves-${stamp}`;
const course = { title_es: 'Aves de altura', title_en: `Highland birds ${stamp}`, description_es: 'Aprende a reconocerlas.', description_en: 'Learn to tell them apart.', topic: 'field-studies', status: 'draft', price: '45.50', image: 'forest' };

await step('la primera cuenta de administración se puede crear desde la terminal', async () => {
    const email = `terminal-${stamp}@example.test`;
    const result = spawnSync(process.execPath, [join(here, '..', 'scripts', 'create-admin.mjs'), '--email', email, '--name', 'Admin Terminal', '--local'], { env: { ...process.env, ADMIN_PASSWORD: password }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    ok(await admin.call('POST', '/api/auth/login', { email, password }));
    ok(await student.call('POST', '/api/auth/register', { firstName: 'Ana', lastName: 'Mora', email: `clases-${stamp}@example.test`, password, country: 'CR', adult: true, acceptTerms: true }), 201);
});

await step('mover y borrar clases en un curso de 101: el avance, las marcas y los videos a medias siguen a su clase', async () => {
    ok(await admin.call('POST', '/api/admin/courses', { id: courseId, ...course }), 201);
    for (let number = 1; number <= 101; number += 1) ok(await admin.call('POST', `/api/admin/courses/${courseId}/lessons`, { title_es: `Clase ${number}`, guide_es: number === 1 ? 'Paso uno' : '', guide_en: number === 1 ? 'Step one' : '' }), 201);
    ok(await admin.call('PUT', `/api/admin/courses/${courseId}`, { ...course, status: 'published' }));
    const { user } = ok(await student.call('GET', '/api/me'));
    ok(await admin.call('POST', `/api/admin/users/${user.id}/enrollments`, { course: courseId, source: 'scholarship' }), 201);
    const save = async (key, value, before = null) => ok(await student.call('PUT', `/api/me/state/solara-demo-${key}`, { value: JSON.stringify(value), base: before && JSON.stringify(before) }));
    const saved = async (key) => JSON.parse(ok(await student.call('GET', '/api/me')).state[`solara-demo-${key}`]);

    // Dos dispositivos que partieron de lo mismo: queda lo de los dos.
    await save('progress', [`${courseId}:0`]);
    await save('progress', [`${courseId}:0`, `${courseId}:1`], [`${courseId}:0`]);
    await save('progress', [`${courseId}:0`, `${courseId}:100`], [`${courseId}:0`]);
    assert.deepEqual((await saved('progress')).sort(), [`${courseId}:0`, `${courseId}:1`, `${courseId}:100`]);
    await save('marks', [{ id: 'm1', course: courseId, lesson: 100, time: 5, text: 'x', created: 1 }]);
    await save('positions', { [`${courseId}:100`]: 33 });

    const ids = ok(await admin.call('GET', `/api/admin/courses/${courseId}`)).lessons.map((lesson) => lesson.id);
    ok(await admin.call('PUT', `/api/admin/courses/${courseId}/lessons/order`, { ids: [ids[100], ...ids.slice(0, 100)] }));
    assert.deepEqual((await saved('progress')).sort(), [`${courseId}:0`, `${courseId}:1`, `${courseId}:2`]);
    assert.deepEqual([(await saved('marks'))[0].lesson, await saved('positions')], [0, { [`${courseId}:0`]: 33 }]);

    const asked = await admin.call('DELETE', `/api/admin/lessons/${ids[100]}`);
    assert.deepEqual([asked.status, asked.data.error.code, asked.data.error.details], [409, 'needs_confirmation', { students: 1 }]);
    ok(await admin.call('DELETE', `/api/admin/lessons/${ids[100]}`, undefined, { 'X-Solara-Confirm': '1' }));
    assert.deepEqual([(await saved('progress')).sort(), await saved('marks'), await saved('positions')], [[`${courseId}:0`, `${courseId}:1`], [], {}]);
    const { lessons } = ok(await admin.call('GET', `/api/admin/courses/${courseId}`));
    assert.deepEqual([lessons.length, lessons[0].title_es, lessons[0].position, lessons.at(-1).position], [100, 'Clase 1', 1, 100]);
});

await step('la guía de una clase de pago solo llega a quien tiene el curso', async () => {
    const shown = ok(await anon.call('GET', '/api/site-data')).courses.find((entry) => entry.id === courseId);
    assert.equal(shown.lessons[0][2] || '', '');
    assert.deepEqual(ok(await student.call('GET', '/api/me')).guides[courseId], { 0: ['Paso uno', 'Step one', '', ''] });
});

await step('dos personas del equipo editan el mismo curso: la segunda recibe un aviso y no pisa lo de la primera', async () => {
    const opened = ok(await admin.call('GET', `/api/admin/courses/${courseId}`)).course;
    const edit = (title_es) => admin.call('PUT', `/api/admin/courses/${courseId}`, { ...course, status: 'published', title_es, updated_at: opened.updated_at });
    ok(await edit('Aves de altura y bosque'));
    assert.deepEqual([(await edit('Otro título')).data.error.code, ok(await admin.call('GET', `/api/admin/courses/${courseId}`)).course.title_es], ['stale', 'Aves de altura y bosque']);
});

await step('buscadores: un curso creado en el panel tiene su título, su precio y su dirección; uno que no existe da 404', async () => {
    const { text } = await page(`/course?course=${courseId}`);
    assert.equal(pick(text, /<title>([^<]+)</), `${course.title_en} | Online course | Solara`);
    assert.equal(pick(text, /rel="canonical" href="([^"]+)"/), `${site}/course?course=${courseId}`);
    assert.deepEqual([text.match(/<title>/g).length, text.match(/name="description"/g).length, /name="robots"/.test(text)], [1, 1, false]);
    assert.equal(structured(text)[0].name, course.title_en);
    assert.match(text, /id="buy-price"[^>]*>\$45\.50\sUSD</);
    assert.equal((await page(`/courses/highland-birds-${stamp}`, 302)).headers.get('location'), `${base}/course.html?course=${courseId}`);
    const missing = await page('/course?course=no-existe', 404);
    assert.match(missing.text, /<meta name="robots" content="noindex">/);
    assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
    assert.match((await page('/course?course=campo')).text, /name="robots" content="noindex/, 'los que tienen su propia página no se repiten');
});

await step('buscadores: la página de un curso muestra lo que se cambió en el panel', async () => {
    const { updated_at: _version, ...before } = ok(await admin.call('GET', '/api/admin/courses/campo')).course;
    const save = async (changes) => ok(await admin.call('PUT', '/api/admin/courses/campo', { ...before, ...changes }, { 'X-Solara-Confirm': '1' }));
    await save({ price: 41, title_es: 'Trabajo de campo renovado', title_en: 'Fieldwork renewed' });
    const { text, headers } = await page('/es/courses/fieldwork-fundamentals');
    assert.equal(pick(text, /<title>([^<]+)</), 'Trabajo de campo renovado | Curso en línea | Solara');
    assert.match(text, /<h1 id="course-title"[^>]*>Trabajo de campo renovado<\/h1>/);
    assert.match(text, /id="buy-price"[^>]*>\$41\sUSD</);
    assert.equal(headers.get('etag'), null, 'el navegador no debe quedarse con la versión anterior');
    assert.match((await page('/courses/fieldwork-fundamentals')).text, /<title>Fieldwork renewed \| Online course/);
    assert.equal((await page('/courses/fieldwork-renewed', 302)).headers.get('location'), `${base}/course.html?course=campo`);
    await save({ status: 'archived' });
    assert.match((await page('/es/courses/fieldwork-fundamentals', 404)).text, /<meta name="robots" content="noindex">/);
    await save({});
    assert.match((await page('/es/courses/fieldwork-fundamentals')).text, /<title>Fundamentos de trabajo de campo/);
});

await step('buscadores: artículos publicados, borradores y mapa del sitio', async () => {
    const post = { ...READY, title_es: 'Aves de «altura»', title_en: 'Highland birds', topic: 'campo', excerpt_es: 'Resumen', body_es: 'Un texto con más de veinte caracteres.', body_en: 'More than twenty characters here.', seo_title_en: 'Birds & hills' };
    ok(await admin.call('POST', '/api/admin/posts', { id: `aves-${stamp}`, status: 'published', ...post }), 201);
    ok(await admin.call('POST', '/api/admin/posts', { id: `borrador-${stamp}`, status: 'draft', ...post }), 201);
    const { text } = await page(`/articles/aves-${stamp}`);
    assert.ok((await page(`/article?post=aves-${stamp}`, 301)).headers.get('location').endsWith(`/articles/aves-${stamp}`), 'la dirección larga lleva a la corta');
    assert.equal(pick(text, /<title>([^<]+)</), 'Birds &amp; hills | Solara');
    assert.equal(structured(text)[0]['@type'], 'BlogPosting');
    for (const id of [`borrador-${stamp}`, 'no-existe']) assert.match((await page(`/articles/${id}`, 404)).text, /content="noindex"/);
    const map = await page('/sitemap.xml');
    assert.match(map.headers.get('content-type'), /xml/);
    for (const address of [`/articles/aves-${stamp}`, `/course?course=${courseId}`, '/es/courses/fieldwork-fundamentals', '/courses/fieldwork-fundamentals']) assert.ok(map.text.includes(`<loc>${site}${address}</loc>`), address);
    assert.equal(map.text.includes(`borrador-${stamp}`), false);
});

await step('una organización: quien la dirige entra con su invitación, su equipo con el enlace, y los asientos no se pasan', async () => {
    const { id } = ok(await admin.call('POST', '/api/admin/organizations', { name: `Roble ${stamp}`, plan: 'essential', seats: 1 }), 201);
    const token = (link) => link.split('#organization/')[1];
    const { invited } = ok(await admin.call('POST', `/api/admin/organizations/${id}/directors`, { email: `clases-${stamp}@example.test` }), 201);
    ok(await student.call('POST', '/api/me/organizations', { token: token(invited[0].link), accept: true }), 201);
    assert.deepEqual(ok(await student.call('GET', '/api/me')).organizations.map((row) => [row.id, row.role]), [[id, 'director']]);

    const link = token(ok(await student.call('GET', `/api/me/organizations/${id}`)).organization.link);
    assert.equal(ok(await anon.call('GET', `/api/organizations/invitations/${link}`)).invitation.name, `Roble ${stamp}`);
    const people = [];
    for (const name of ['uno', 'dos']) {
        const person = new Client();
        ok(await person.call('POST', '/api/auth/register', { firstName: 'Eva', lastName: 'Soto', email: `equipo-${name}-${stamp}@example.test`, password, country: 'US', adult: true, acceptTerms: true }), 201);
        people.push(person);
    }
    ok(await people[0].call('POST', '/api/me/organizations', { token: link, accept: true }), 201);
    assert.equal((await people[1].call('POST', '/api/me/organizations', { token: link, accept: true })).status, 409);
    const team = ok(await student.call('GET', `/api/me/organizations/${id}`)).organization;
    assert.deepEqual([team.used, team.seats, team.members.length], [1, 1, 2]);
    // Una persona del equipo no ve a las demás ni puede sacar a nadie; una ajena no ve nada.
    assert.equal(ok(await people[0].call('GET', `/api/me/organizations/${id}`)).organization.members, undefined);
    assert.equal((await people[0].call('DELETE', `/api/me/organizations/${id}/members/${team.members[0].id}`)).status, 403);
    assert.equal((await people[1].call('GET', `/api/me/organizations/${id}`)).status, 404);
    // Asignar un curso le da acceso y avance a la vista; al salir del equipo lo pierde.
    const has = async () => ok(await people[0].call('GET', '/api/me')).enrollments.map((row) => [row.course, row.source]);
    ok(await admin.call('PUT', `/api/admin/organizations/${id}`, { name: `Roble ${stamp}`, plan: 'essential', seats: 1, courses: [courseId] }));
    assert.equal(ok(await student.call('PUT', `/api/me/organizations/${id}/courses/${courseId}`, { everyone: true, due_on: '2099-01-31' })).people, 1);
    assert.deepEqual(await has(), [[courseId, 'organization']]);
    const seen = ok(await student.call('GET', `/api/me/organizations/${id}`)).organization;
    assert.deepEqual([seen.track[0].dueOn, seen.members.find((row) => row.seat).courses[0].state], ['2099-01-31', 'new']);
    ok(await people[0].call('DELETE', `/api/me/organizations/${id}`));
    assert.deepEqual(await has(), []);
    ok(await people[1].call('POST', '/api/me/organizations', { token: link, accept: true }), 201);
});

await step('los archivos que Cloudflare entrega sin pasar por el Worker llevan las cabeceras de seguridad (site/_headers)', async () => {
    for (const path of ['/js/ui.js', '/css/theme.css', '/favicon.svg', '/robots.txt']) {
        const { headers } = await page(path);
        assert.deepEqual([headers.get('x-content-type-options'), headers.get('x-frame-options')], ['nosniff', 'DENY'], path);
    }
    assert.match((await page('/favicon.svg')).headers.get('content-security-policy'), /default-src 'none'/);
    assert.match((await page('/fonts/inter-latin.woff2')).headers.get('cache-control'), /immutable/);
    await page('/_headers', 404);
});

await step('los errores llegan en el idioma de la página, y una petición dañada no rompe el servidor', async () => {
    const english = { 'X-Solara-Language': 'en' };
    const login = (headers) => anon.call('POST', '/api/auth/login', { email: `clases-${stamp}@example.test`, password: 'otra-cosa-123' }, headers);
    assert.equal((await login(english)).data.error.message, 'The email or password is incorrect.');
    assert.equal((await login()).data.error.message, 'El correo o la contraseña no son correctos.');
    assert.equal((await anon.call('PATCH', '/api/me', undefined, english)).status, 405);
    assert.equal((await student.call('GET', '/api/me/certificates', undefined, { 'X-Solara-Account': 'otra' })).data.error.code, 'other_account');
    assert.equal((await fetch(`${base}/api/me`, { headers: { Cookie: 'solara_session=%E0%A4%A' } })).status, 200);
    for (const value of [null, [], 'x']) assert.equal((await anon.call('POST', '/api/auth/login', value)).status, 400);
});

console.log(`\n${passed} pruebas correctas.`);
