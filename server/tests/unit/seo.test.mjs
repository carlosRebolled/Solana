// Lo que ven los buscadores: páginas que salen de la base de datos, mapa del sitio y cabeceras de los archivos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createEnv, seed } from '../support/fakes.mjs';
import { articlePage, courseForEnglishPage, coursePage, sitemap } from '../../src/services/SeoService.js';
import { headTags, SITE } from '../../src/views/pageHead.js';
import { securityHeaders } from '../../src/lib/http.js';
import { servePage } from '../../src/controllers/PageController.js';
import { slugify } from '../../../site/js/slug.js';

const site = (path) => fileURLToPath(new URL(`../../../site/${path}`, import.meta.url));
const read = (path) => readFileSync(site(path), 'utf8');

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo', title: 'Escuela' }],
        courses: [
            { id: 'campo', topic: 'campo', price_cents: 5550 }, { id: 'nuevo', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon' },
            { id: 'viejo', topic: 'campo', status: 'archived' }, { id: 'borrador', topic: 'campo', status: 'draft' }
        ],
        lessons: [{ id: 'c1', course: 'campo', position: 1, title: 'Antes de salir' }]
    });
    await env.DB.prepare("UPDATE courses SET title_es = 'Campo <2027>', title_en = 'Field & trail', description_es = 'Aprende a observar.', description_en = 'Learn to observe.', audience_es = 'Docentes', audience_en = 'Teachers', level = 'Avanzado', image = 'trail' WHERE id = 'campo'").run();
    return env;
}

test('ficha de un curso: título, descripción, precio y datos estructurados de la base, en el idioma de la página', async () => {
    const env = await school();
    const es = await coursePage(env, 'campo', { lang: 'es', path: '/es/courses/fieldwork-fundamentals' });
    assert.deepEqual([es.head.title, es.head.description, es.head.url], ['Campo <2027> | Curso en línea | Solara Field School', 'Aprende a observar. Para: Docentes.', `${SITE}/es/courses/fieldwork-fundamentals`]);
    assert.equal(es.texts['buy-price'].replace(/\s/g, ' '), '$55,50 USD');
    const { head, texts } = await coursePage(env, 'campo');
    assert.deepEqual([head.title, head.url, texts['course-title'], texts['buy-price'].replace(/\s/g, ' ')], ['Field & trail | Online course | Solara Field School', `${SITE}/course?course=campo`, 'Field & trail', '$55.50 USD']);
    const [course, trail] = head.jsonLd;
    assert.deepEqual([course['@type'], course.name, course.inLanguage, course.educationalLevel, course.teaches, course.about], ['Course', 'Field & trail', 'en', 'Advanced', ['Antes de salir'], 'Escuela']);
    assert.equal(trail.itemListElement.at(-1).name, 'Field & trail');
    assert.equal((await coursePage(env, 'pronto')).texts['buy-price'], 'Coming soon', 'Próximamente no dice el precio');
    for (const id of ['viejo', 'borrador', 'no-existe', '']) assert.deepEqual(await coursePage(env, id), { missing: true }, id);
});

test('sin descripción en inglés, la página y los buscadores muestran la española en vez de nada', async () => {
    const env = await school();
    await env.DB.prepare("UPDATE courses SET description_en = '', audience_en = '', audience_es = '' WHERE id = 'campo'").run();
    for (const fixed of [null, { lang: 'en', path: '/courses/fieldwork' }]) {
        const { head, texts } = await coursePage(env, 'campo', fixed);
        assert.deepEqual([head.description, texts['course-description'], head.jsonLd[0].description], ['Aprende a observar.', 'Aprende a observar.', 'Aprende a observar.']);
    }
});

test('un curso oculto da 404 también a quien solo pide las cabeceras, y al redirigir no se pierde lo que va en la dirección', async (t) => {
    // Node no trae HTMLRewriter: aquí basta con que deje pasar la página (las etiquetas se prueban arriba).
    globalThis.HTMLRewriter = class { on() { return this; } transform(response) { return response; } };
    t.after(() => { delete globalThis.HTMLRewriter; });
    const env = await school();
    const pages = { '/es/courses/fieldwork-fundamentals': 'campo', '/es/courses/draft': 'borrador' };
    env.ASSETS = { fetch: async (request) => { const id = pages[new URL(request.url).pathname]; return new Response(request.method === 'HEAD' ? null : id ? `<body data-course="${id}">` : 'nada', { status: id ? 200 : 404, headers: { 'Content-Type': 'text/html' } }); } };
    const ask = (path, method = 'GET') => servePage(new Request(`https://solara.test${path}`, { method }), env, new URL(`https://solara.test${path}`));
    for (const method of ['GET', 'HEAD']) {
        const [shown, hidden] = [await ask('/es/courses/fieldwork-fundamentals', method), await ask('/es/courses/draft', method)];
        assert.deepEqual([shown.status, hidden.status, hidden.headers.get('X-Robots-Tag')], [200, 404, 'noindex'], method);
        assert.equal((await shown.text()).length > 0, method === 'GET');
    }
    const to = async (path) => { const response = await ask(path); return [response.status, response.headers.get('Location')]; };
    assert.deepEqual(await to('/cursos/nuevo?path=b&utm_source=correo'), [302, 'https://solara.test/course.html?course=nuevo&path=b&utm_source=correo']);
    assert.deepEqual(await to('/courses/field-and-trail.html?path=b&course=otro'), [302, 'https://solara.test/course.html?course=campo&path=b']);
    assert.deepEqual(await to('/curso-campo'), [301, 'https://solara.test/cursos/campo']);
});

test('vista previa de un curso: la página abre sin datos del borrador, sin buscadores y sin guardarse', async (t) => {
    globalThis.HTMLRewriter = class { on() { return this; } transform(response) { return response; } };
    t.after(() => { delete globalThis.HTMLRewriter; });
    const env = await school();
    env.ASSETS = { fetch: async () => new Response('<body>', { headers: { 'Content-Type': 'text/html' } }) };
    const ask = (path) => servePage(new Request(`https://solara.test${path}`), env, new URL(`https://solara.test${path}`));
    const [draft, preview] = [await ask('/course?course=borrador'), await ask('/course?course=borrador&preview=1')];
    assert.deepEqual([draft.status, preview.status, preview.headers.get('X-Robots-Tag'), preview.headers.get('Cache-Control'), await preview.text()], [404, 200, 'noindex', 'no-store', '<body>']);
});

test('las etiquetas se escriben escapadas y los datos estructurados no pueden cerrar su bloque', async () => {
    const env = await school();
    await env.DB.prepare("UPDATE courses SET title_en = 'A \"b\" </script><script>x' WHERE id = 'campo'").run();
    const html = headTags((await coursePage(env, 'campo')).head).join('\n');
    assert.ok(html.includes('<title>A &quot;b&quot; &lt;/script&gt;&lt;script&gt;x | Online course'));
    assert.equal(html.match(/<\/script>/g).length, 1);
    assert.equal(JSON.parse(html.match(/ld\+json">(.*)<\/script>/)[1])[0].name, 'A "b" </script><script>x');
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}/media/compartir/trail.jpg">`));
});

test('artículo: sus textos para buscadores si los tiene; en inglés cuando existe; un borrador no se encuentra', async () => {
    const env = await school();
    const add = (id, fields) => env.DB.prepare(`INSERT INTO posts (id, title_es, body_es, published_at, updated_at, ${Object.keys(fields).join(', ')}) VALUES (?, 'Aves de altura', 'Texto', '2026-12-01T00:00:00Z', '2026-12-05T00:00:00Z', ${Object.keys(fields).map(() => '?').join(', ')})`).bind(id, ...Object.values(fields)).run();
    await add('aves', { status: 'published', excerpt_es: 'Resumen' });
    await add('birds', { status: 'published', title_en: 'Highland birds', body_en: 'Text', excerpt_es: 'Resumen', seo_title_en: 'Birds of Costa Rica', seo_description_es: 'Solo en español' });
    await add('oculto', { status: 'draft' });
    const spanish = (await articlePage(env, 'aves')).head;
    assert.deepEqual([spanish.lang, spanish.title, spanish.description, spanish.url], ['es', 'Aves de altura | Solara Field School', 'Resumen', `${SITE}/articles/aves`]);
    const english = (await articlePage(env, 'birds')).head;
    assert.deepEqual([english.lang, english.title, english.description], ['en', 'Birds of Costa Rica | Solara Field School', 'Solo en español']);
    const [article] = english.jsonLd;
    assert.deepEqual([article['@type'], article.headline, article.datePublished, article.dateModified], ['BlogPosting', 'Highland birds', '2026-12-01T00:00:00Z', '2026-12-05T00:00:00Z']);
    for (const id of ['oculto', 'no-existe', null]) assert.deepEqual(await articlePage(env, id), { missing: true });
});

test('una dirección en inglés de un curso renombrado o creado en el panel encuentra su curso', async () => {
    const env = await school();
    assert.equal(await courseForEnglishPage(env, 'field-and-trail'), 'campo');
    assert.equal(await courseForEnglishPage(env, 'nuevo'), 'nuevo');
    for (const name of ['viejo', 'no-existe']) assert.equal(await courseForEnglishPage(env, name), null, name);
    // El nombre sale igual que el de las páginas generadas.
    const pages = readdirSync(site('courses')).map((file) => [file.replace(/\.html$/, ''), read(`courses/${file}`).match(/<h1 id="course-title">([^<]+)</)[1].replaceAll('&amp;', '&')]);
    for (const [file, title] of pages) assert.equal(slugify(title), file);
    assert.equal(slugify('  Árboles & ríos: guía  '), 'arboles-and-rios-guia');
    assert.ok(slugify('palabra '.repeat(20)).length <= 70);
});

test('mapa del sitio: suma artículos y cursos del panel, y quita los que ya no se muestran', async () => {
    const env = await school();
    await env.DB.prepare("INSERT INTO posts (id, status, title_es, published_at, updated_at) VALUES ('aves', 'published', 'Aves', '2026-12-01', '2026-12-05T10:00:00Z'), ('oculto', 'draft', 'Oculto', NULL, '2026-12-05')").run();
    const xml = await sitemap(env, read('sitemap.xml'));
    const addresses = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => address.replace(SITE, ''));
    assert.ok(['/', '/catalog', '/es/courses/fieldwork-fundamentals', '/courses/fieldwork-fundamentals', '/course?course=nuevo', '/course?course=pronto', '/articles/aves'].every((address) => addresses.includes(address)), addresses.join(' '));
    assert.equal(addresses.some((address) => /sendero|reading-the-landscape|viejo|borrador|oculto/.test(address)), false, 'sin los que no están en la base o no se muestran');
    assert.equal(new Set(addresses).size, addresses.length);
    assert.match(xml, /articles\/aves<\/loc>\n {4}<lastmod>2026-12-05<\/lastmod>/);
    assert.match(xml, /<\/url>\n<\/urlset>\n$/);
});

test('site/_headers pone las mismas cabeceras de seguridad que el servidor', () => {
    const rules = {};
    let path;
    for (const line of read('_headers').split(/\r?\n/)) {
        if (line.startsWith('/')) rules[path = line] = {};
        else if (/^\s+\S/.test(line)) { const [, name, value] = line.match(/^\s+([^:]+): (.+)$/); rules[path][name.toLowerCase()] = value; }
    }
    assert.deepEqual(rules['/*'], Object.fromEntries(securityHeaders()));
    assert.ok(rules['/*.svg']['content-security-policy'].startsWith("default-src 'none'"));
    assert.match(rules['/fonts/*.woff2']['cache-control'], /immutable/);
    assert.match(rules['/fonts/*.ttf']['cache-control'], /immutable/);
});
