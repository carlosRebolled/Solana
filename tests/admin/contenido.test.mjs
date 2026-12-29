// Contenido del panel: qué le falta a cada curso, blog, nombres y usos de las imágenes, textos del sitio, ajustes y escuelas.
import { adminAddress } from '../../site/js/addresses.js';
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imagesInText, mediaUses, usesOf } from '../../site/js/media-uses.js';
import { fitWithin, smallPhotoText } from '../../site/admin/core/photo-file.js';
import { SITE_COVERS, imageLabel, mediaThumb, sitePlace, siteTitle } from '../../site/admin/core/site-media.js';
import { coverCounts, needsTranslation, pendingDetail, pendingOf } from '../../site/admin/core/course-missing.js';
import { courseFields, coursePage, coursesPage, lessonForm } from '../../site/admin/views/courses.js';
import { blogPage, imageLine, postForm, postPreview } from '../../site/admin/views/blog.js';
import { filterMedia, mediaName, mediaPage, usesText } from '../../site/admin/views/media.js';
import { ALL, textsList, textsPage, textsShown } from '../../site/admin/views/texts.js';
import { settingsPage } from '../../site/admin/views/site.js';
import { pathForm, schoolForm, schoolsPage } from '../../site/admin/views/schools.js';

const evil = '<img src=x onerror=alert(1)>';
const count = (html, pattern) => (html.match(pattern) ?? []).length;

// ---------- Cursos ----------

const course = (extra = {}) => ({ id: 'campo', title_es: 'Campo', title_en: 'Field', topic: 'campo', status: 'published', price: 39, image: 'field', lesson_count: 2, video_count: 2, enrollment_count: 0, ...extra });

test('cursos: lo que falta se dice con palabras y lleva a la parte donde se resuelve', () => {
    const covers = coverCounts([course(), course({ id: 'b' })]);
    assert.deepEqual(pendingOf(course(), coverCounts([course()])), []);
    const bad = course({ title_en: 'Campo', video_count: 0, price: null });
    assert.deepEqual(pendingOf(bad, covers), ['video', 'ingles', 'portada', 'precio']);
    assert.deepEqual(pendingOf(bad, covers, false), ['video', 'ingles', 'portada'], 'el precio solo se le pide a quien lo pone');
    assert.deepEqual(pendingOf({ ...bad, status: 'archived' }, covers), [], 'un archivado ya no pide nada');
    assert.deepEqual(pendingDetail(bad, covers).map((item) => item.part), ['clases', 'textos', 'portada', 'publicacion']);
    assert.match(pendingDetail(bad, covers)[0].text, /Falta el video de 2 clases/);
    assert.equal(pendingDetail(course({ lessons_no_english: 1 }), coverCounts([course()]))[0].part, 'clases', 'si lo que falta es de una clase, lleva a las clases');
});

test('traducción por revisar: falta un idioma, cualquiera de los dos, o el título es igual en ambos', () => {
    assert.equal(needsTranslation({ title_es: 'Campo', title_en: 'Field' }), false);
    for (const row of [{ title_es: 'Campo', title_en: '' }, { title_en: 'Field' }, { title_es: 'Field', title_en: 'Field' }]) assert.equal(needsTranslation(row), true);
    const both = { title_es: 'Campo', title_en: 'Field' };
    assert.equal(needsTranslation({ ...both, description_en: 'Solo en inglés' }, 'description'), true);
    assert.equal(needsTranslation({ ...both, description_es: 'Solo en español', description_en: '' }, 'description'), true);
    assert.equal(needsTranslation({ ...both, description_es: '', description_en: null }, 'description'), false, 'sin descripción en ninguno no hay nada que traducir');
    assert.match(coursesPage({ courses: [course({ title_en: 'Campo' })], filters: {} }), /Revisar traducción<\/span>/);
});

test('el inglés va primero y es el obligatorio en cursos, clases, escuelas, rutas y artículos', () => {
    const forms = { curso: courseFields({}, { schools: [], images: [] }), clase: lessonForm(null), escuela: schoolForm(null, []), ruta: pathForm(null, { schools: [], paths: [], courses: [] }), 'artículo': postForm(null, { images: [], courses: [] }) };
    for (const [name, html] of Object.entries(forms)) {
        const names = [...html.matchAll(/ name="([a-z_]+)_(en|es)"/g)].map(([, field, lang]) => [field, lang]);
        assert.ok(names.length >= 4, name);
        for (const field of new Set(names.map(([key]) => key))) assert.deepEqual(names.filter(([key]) => key === field).map(([, lang]) => lang), ['en', 'es'], `${name}: ${field}`);
        assert.match(html, /name="title_en"[^>]* required /, name);
        assert.doesNotMatch(html, /name="title_es"[^>]* required /, name);
        assert.match(html, /name="title_es"[^>]*><small>[^<]*Si lo dejas vacío, [^<]*en inglés/, name);
    }
});

test('cursos: filtros por estado, escuela y lo que falta, juntos; cada falta enlaza a su parte', () => {
    const courses = [course(), course({ id: 'aves', title_es: 'Aves', topic: 'aves', image: 'trail', video_count: 1 }), course({ id: 'rio', title_es: 'Río', topic: 'aves', image: 'biodiversity', status: 'draft', price: null })];
    const schools = [{ topic: 'aves', title_es: 'Escuela de aves' }];
    const rows = (filters, extra = {}) => [...coursesPage({ courses, schools, filters, ...extra }).matchAll(/<tr data-course="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(rows({ falta: 'video' }), ['aves']);
    assert.deepEqual(rows({ falta: 'algo' }), ['aves', 'rio']);
    assert.deepEqual(rows({ falta: 'algo' }, { canPrice: false }), ['aves']);
    assert.deepEqual(rows({ escuela: 'aves', estado: 'draft' }), ['rio']);
    assert.deepEqual(rows({ orden: 'nombre' }), ['aves', 'campo', 'rio']);
    const html = coursesPage({ courses, schools, filters: { falta: 'video' } });
    assert.match(html, /href="#\/courses\/aves\?section=lessons"/);
    assert.match(html, /<option value="video" selected>/);
    assert.match(coursesPage({ courses, schools, filters: { falta: 'fecha' } }), /Nada coincide con estos filtros/);
});

test('curso: índice de partes, acciones de la clase en «⋯» y enlace para avisar a sus estudiantes', () => {
    const lessons = [{ id: 'l1', position: 1, title_es: 'Uno', title_en: 'One', video_key: 'videos/a.mp4', duration_seconds: 12 }, { id: 'l2', position: 2, title_es: evil, title_en: 'Two', video_key: null }];
    const page = (options) => coursePage({ course: course({ video_count: 1 }), lessons, enrollments: 3, completions: [] }, { schools: [], images: [], courses: [course()], ...options });
    const html = page({ canNotify: true });
    assert.equal(html.includes(evil), false);
    for (const part of ['textos', 'publicacion', 'portada', 'clases']) { assert.match(html, new RegExp(`data-section="${part}"`)); assert.match(html, new RegExp(`data-part="${part}"`)); }
    assert.match(html, /href="#\/notifications\?new=1&(?:amp;)?course=campo"/);
    assert.doesNotMatch(page({ canNotify: false }), /#\/notifications/);
    // No se pierde ninguna acción: las de todos los días a la vista y el resto en el menú.
    const [first, second] = html.split('id="lesson-list"')[1].split('<li ').slice(1);
    const [seen, menu] = first.split('popover>');
    assert.match(seen, /data-edit/);
    assert.match(seen, /data-upload/);
    assert.match(menu, /data-unvideo/);
    assert.match(menu, /data-delete/);
    assert.match(second, /Falta video/);
    assert.doesNotMatch(second, /data-unvideo/);
});

// ---------- Blog ----------

const post = (extra) => ({ id: 'uno', status: 'published', topic: 'education', image: 'field', title_es: 'Uno', author_id: 'ana', author_name: 'Ana', published_at: '2026-12-01', updated_at: '2026-12-02', missing_en: 0, ...extra });

test('blog: filtros por estado, tema, autor e inglés; el menú de borrar solo donde se puede', () => {
    const posts = [post(), post({ id: 'dos', title_es: evil, status: 'draft', author_id: 'edi', author_name: evil, missing_en: 1, updated_at: '2026-12-09' }), post({ id: 'tres', title_es: 'Aves', topic: 'biodiversity', author_id: null, author_name: null })];
    const me = { id: 'edi', role: 'editor' };
    const rows = (filters) => [...blogPage({ posts, me, filters }).matchAll(/<tr data-post="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(rows({}), ['uno', 'dos', 'tres']);
    assert.deepEqual(rows({ estado: 'draft' }), ['dos']);
    assert.deepEqual(rows({ tema: 'biodiversity' }), ['tres']);
    assert.deepEqual(rows({ autor: 'yo' }), ['dos']);
    assert.deepEqual(rows({ autor: 'ana', estado: 'draft' }), []);
    assert.deepEqual(rows({ falta: 'ingles' }), ['dos']);
    assert.deepEqual(rows({ orden: 'titulo' })[1], 'tres');
    const html = blogPage({ posts, me });
    assert.equal(html.includes(evil), false);
    assert.equal(count(html, /Revisar traducción<\/span>/g), 1);
    // También si lo que falta es el español: al guardar, el título en inglés copia al otro.
    const same = post({ title_es: 'Birds', title_en: 'Birds' });
    assert.match(blogPage({ posts: [same], me, filters: { falta: 'ingles' } }), /data-post="uno"/);
    assert.match(blogPage({ posts: [post({ title_en: 'Birds at dawn' })], me }), /data-search="Uno Birds at dawn /, 'se busca por los dos títulos');
    assert.equal(count(html, /data-delete/g), 1, 'solo el suyo');
    assert.equal(count(blogPage({ posts, me: { id: 'jefa', role: 'admin' } }), /data-delete/g), 3);
    assert.match(blogPage({ posts, me, filters: { estado: 'draft', autor: 'ana' } }), /Nada coincide con estos filtros/);
    assert.match(blogPage({ posts: [], me }), /Todavía no hay artículos/);
    assert.match(postForm(post(), { images: ['field'], courses: [], other: evil }), /Este artículo lo escribió &lt;img/);
    assert.doesNotMatch(postForm(post(), { images: ['field'], courses: [] }), /lo escribió/);
});

test('blog: la vista previa empieza en inglés y cada idioma completa lo que le falta con el otro', () => {
    const langs = (html) => [...html.matchAll(/<article lang="(..)">/g)].map(([, lang]) => lang);
    const both = postPreview({ image: 'field', title_en: 'Birds', title_es: 'Aves', excerpt_en: '', excerpt_es: 'Resumen', body_en: 'Text', body_es: '' });
    assert.deepEqual(langs(both), ['en', 'es']);
    assert.match(both, /<h3>Birds<\/h3><p><strong>Resumen<\/strong><\/p><p>Text<\/p>[\s\S]*<h3>Aves<\/h3><p><strong>Resumen<\/strong><\/p><p>Text<\/p>/);
    assert.deepEqual(langs(postPreview({ image: 'field', title_en: 'Birds' })), ['en']);
    assert.deepEqual(langs(postPreview({ image: 'field', title_es: 'Aves' })), ['es']);
    assert.deepEqual(langs(postPreview({ image: 'field' })), ['en']);
    assert.equal(imageLine('field', 'Pie', 'image'), '[image: field | Pie]');
});

// ---------- Imágenes ----------

test('imágenes: dónde se usa cada una, también dentro de un artículo', () => {
    assert.deepEqual(imagesInText('Hola\n[imagen: bosque | Un pie]\n texto [imagen: no-cuenta] aquí\r\n[image: rio]\r\n'), ['bosque', 'rio']);
    assert.deepEqual(imagesInText(null), []);
    const uses = mediaUses({
        courses: [{ id: 'c', title_es: 'Campo', image: 'bosque' }], schools: [{ id: 's', title_es: 'Escuela', image: 'solara', shape: 'logo:solara.png' }],
        posts: [{ id: 'p', title_es: 'Nota', image: 'rio', body_es: '[imagen: bosque]', body_en: '[image: bosque]' }]
    });
    assert.deepEqual(usesOf('images/bosque.jpg', uses).map((use) => use.kind), ['course', 'body'], 'en los dos idiomas cuenta una vez');
    assert.deepEqual(usesOf('logos/solara.png', uses).map((use) => use.kind), ['school', 'icon']);
    assert.deepEqual(usesOf('logos/solara.png', uses, () => true).map((use) => use.kind), ['icon'], 'si hay una imagen con ese nombre, la portada es la imagen');
    assert.deepEqual(usesOf('videos/c/l.mp4', uses), []);
});

test('imágenes: nombres que se entienden, miniatura liviana y filtros de uso y origen', () => {
    assert.equal(siteTitle('images/field.jpg'), 'Portada del sitio');
    assert.ok(SITE_COVERS.includes('paisaje-arenal'));
    assert.match(imageLabel('paisaje-arenal'), /Arenal/);
    assert.equal(imageLabel('mi-foto'), 'mi-foto');
    assert.ok(sitePlace('images/field.jpg'));
    assert.equal(siteTitle('images/trail.jpg', true), '', 'el nombre que describe la foto original no vale para otra');
    const image = (key, extra) => ({ key: `images/${key}.jpg`, section: 'image', url: `/media/${key}.jpg`, folder: '', size: 10, created_at: '2026-01-01', uses: [], ...extra });
    assert.equal(mediaThumb(image('field', { site: true, replaced: false })), './media/480/field.webp');
    assert.equal(mediaThumb(image('field', { site: true, replaced: true, created_at: '2026-02-02 10:00' })), './media/field.jpg?v=2026-02-02%2010%3A00', 'la nueva, nunca la guardada en el navegador');
    const items = [image('field', { site: true, replaced: false }), image('trail', { site: true, replaced: true }), image('bosque-nuboso', {}), image('rio', { uses: [{ kind: 'body', id: 'n 1', title: evil }] })];
    assert.equal(mediaName(items[2]), 'Bosque nuboso');
    assert.deepEqual(usesText(items[3]), [[`Dentro del artículo «${evil}»`, '#/blog?edit=n%201']]);
    const names = (filters) => filterMedia(items, { section: 'image', sort: 'nombre', ...filters }).map((item) => item.key.slice(7, -4));
    assert.deepEqual(names({ use: 'no' }).includes('bosque-nuboso'), true);
    assert.equal(names({ use: 'si' }).includes('bosque-nuboso'), false);
    assert.deepEqual(names({ origin: 'reemplazados' }), ['trail']);
    assert.deepEqual(names({ origin: 'subidos' }), ['bosque-nuboso', 'rio']);
    assert.deepEqual(names({ q: 'portada del sitio' }), ['field'], 'se busca por el nombre que se lee');
    assert.equal(mediaPage({ media: items, section: 'image' }).includes(evil), false);
});

test('fotos: caben en 1920 × 2400 sin deformarse ni agrandarse, y se avisa si son pequeñas', () => {
    assert.deepEqual(fitWithin(4000, 3000), { width: 1920, height: 1440 });
    assert.deepEqual(fitWithin(3000, 6000), { width: 1200, height: 2400 });
    assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
    assert.match(smallPhotoText(800), /mide 800 px de ancho/);
    assert.equal(smallPhotoText(1600), '');
    assert.equal(smallPhotoText(null), '', 'si no se pudo medir, no se inventa');
});

// ---------- Textos ----------

test('textos: guía con cuentas, búsqueda sin tildes en los dos idiomas y «Cambiados»', () => {
    const text = (key, es, pages, change = null) => ({ key, es, pages, change, soon: false });
    const items = [text('Menu', 'Menú', ['index', 'blog', 'pago', 'login']), text('Learn', 'Educación', ['index'], { es: 'Formación', en: 'Training' }), text('Read', 'Leer educación', ['blog'])];
    const keys = (filters) => textsShown(items, filters).map(([item]) => item.key);
    assert.deepEqual(keys({ pagina: 'index' }), ['Learn', 'Menu'], 'lo que se repite en casi todas va al final');
    assert.deepEqual(keys({ pagina: ALL, q: 'EDUCACION' }), ['Learn', 'Read']);
    assert.deepEqual(keys({ pagina: ALL, q: 'training' }), ['Learn']);
    assert.deepEqual(keys({ pagina: ALL, estado: 'cambiados' }), ['Learn']);
    const html = textsPage({ items, filters: { pagina: 'blog' } });
    assert.match(html, /<a href="#\/texts\?on-page=index"><span>Portada<small>1 cambiado<\/small><\/span><span class="adm-count-soft">2<\/span>/);
    assert.match(html, /href="#\/texts\?on-page=blog" aria-current="true"/);
    assert.match(html, /<option value="blog" selected>Blog \(2\)/);
    // Lo que no está en esta página se ofrece en las demás.
    assert.match(textsList({ items, filters: { pagina: 'blog', q: 'formacion', estado: '' } }), /Hay 1 más en otra página: buscar en todo el sitio/);
    assert.match(textsList({ items, filters: { pagina: 'blog', q: '', estado: 'cambiados' } }), /Todavía no has cambiado ningún texto de esta página/);
    const many = Array.from({ length: 45 }, (_, index) => text(`k${index}`, evil, ['index']));
    const long = textsList({ items: many, filters: { pagina: 'index', q: '', estado: '' } });
    assert.equal(count(long, /data-index=/g), 40);
    assert.match(long, /Mostrar los 5 que faltan/);
    assert.equal(long.includes(evil), false);
    assert.equal(count(textsList({ items: many, filters: { pagina: 'index', q: '', estado: '' }, limit: Infinity }), /data-index=/g), 45);
});

// ---------- Ajustes ----------

test('ajustes: índice de temas, cada uno dice qué cambia en el sitio y lo apagado se ve arriba', () => {
    const page = (settings = {}, paypal = { enabled: false, missing: ['client'] }) => settingsPage({ settings: { access: { freePreviewLessons: 0 }, contactInfo: {}, salesPage: {}, discountContactEmail: '', ...settings }, paypal, demoPayments: false, paths: [] });
    const html = page();
    for (const part of ['pagos', 'acceso', 'contacto', 'portada', 'creditos', 'descuentos']) {
        assert.match(html, new RegExp(`href="#/settings\\?section=${adminAddress(`#/settings?section=${part}`).split('=')[1]}" data-section="${part}"`));
        assert.match(html.split(`data-part="${part}"`)[1].split('</section>')[0], /<strong>En el sitio:<\/strong>/);
    }
    assert.equal(count(html, /<form data-key=/g), 5, 'cada tema conserva su formulario');
    assert.match(html, /<dt>Pagos con PayPal<\/dt><dd><a [^>]*>Apagados/);
    assert.match(html, /Correo, Teléfono, WhatsApp, Instagram, Facebook, TikTok y LinkedIn/);
    assert.match(html, /Falta el correo/);
    const full = page({ access: { freePreviewLessons: 1 }, contactInfo: { email: 'a@b.c', phone: '1', whatsapp: '1', instagram: 'x', facebook: 'x', tiktok: 'x', linkedin: 'x' }, rewards: { enabled: false } }, { enabled: true, env: 'live', webhook: true, missing: [] });
    assert.match(full, /1 clase gratis por curso/);
    assert.match(full, /Nada: está completo/);
    assert.match(full, /<dt>Créditos y referidos<\/dt><dd><a [^>]*>Apagados/);
    assert.doesNotMatch(full, /Falta el correo/);
});

// ---------- Escuelas ----------

test('escuelas y rutas: en su orden, con enlace a sus cursos y lo que no se ve en el sitio', () => {
    const schools = [{ id: 'b', topic: 'aves', title_es: evil, title_en: 'Birds', position: 2, course_count: 2, image: 'field' }, { id: 'a', topic: 'rios', title_es: 'Ríos', title_en: '', position: 1, course_count: 0, image: 'field' }];
    const paths = [{ id: 'r', title_es: 'Ruta', title_en: 'Path', position: 0, school_id: 'a', course_ids: ['campo', 'nuevo'], requires: [] }, { id: 'v', title_es: 'Vacía', title_en: 'Empty', position: 1, school_id: null, course_ids: [], requires: [] }];
    const html = schoolsPage({ schools, paths, courses: [course(), course({ id: 'nuevo', title_es: 'Nuevo', status: 'draft' })] });
    assert.equal(html.includes(evil), false);
    assert.deepEqual([...html.matchAll(/data-school="([^"]+)"/g)].map(([, id]) => id), ['a', 'b']);
    assert.match(html, /href="#\/courses\?school=aves"[^>]*>2</);
    assert.equal(count(html, /Revisar traducción<\/span>/g), 1);
    assert.match(html, /<a href="#\/courses\/nuevo">Nuevo<\/a> <span class="adm-muted">\(borrador, no se ve\)/);
    assert.match(html, /Todavía sin cursos/);
    assert.equal(count(html, /data-edit/g), 4);
    assert.equal(count(html, /data-delete/g), 4);
    const none = schoolsPage({ schools: [], paths: [], courses: [] });
    assert.match(none, /Todavía no hay escuelas/);
    assert.match(none, /Todavía no hay rutas/);
    assert.match(schoolForm(null, ['field']), /<option value="moss" >Musgo/);
});

test('identificadores a la vista, y un Early Bird se llama igual en todas las listas', async () => {
    const { userPage } = await import('../../site/admin/views/users.js');
    const early = course({ id: 'aves-eb', title_es: 'Aves', status: 'coming_soon', price: 49, early_price: 29, launch_date: '2099-05-01' });
    assert.match(coursesPage({ courses: [early], filters: {} }), /<span class="adm-muted adm-small">[^<]*aves-eb<\/span>/);
    const schools = [{ id: 'esc-1', topic: 'aves', title_es: 'Aves', title_en: 'Birds', position: 1, course_count: 1, image: 'field' }];
    const html = schoolsPage({ schools, paths: [{ id: 'ruta-1', title_es: 'Ruta', title_en: 'Path', position: 0, school_id: 'esc-1', course_ids: [], requires: [] }], courses: [early] });
    assert.match(html, /Clave: aves · esc-1</);
    assert.match(html, /Aves · ruta-1</);
    const user = { id: 'u1', email: 'a@b.c', name: 'Ana', role: 'student', status: 'active', createdAt: '2026-12-01T15:00:00.000Z' };
    const data = { user, enrollments: [], progress: [], sessions: [], feedback: [], orders: [], certificates: [], scholarships: [], mails: [], leads: [], identities: [], credits: {} };
    for (const page of [pathForm(null, { schools, paths: [], courses: [early] }), userPage({ data, courses: [early], self: false })]) {
        assert.match(page, /Aves \(Early Bird[^)]*\)/);
        assert.doesNotMatch(page, /Aves \(Próximamente\)/);
    }
});
