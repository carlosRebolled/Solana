// El panel abre en inglés y el español es opcional. Aquí se revisa la pieza de idioma y que ningún texto quede solo en español;
// las vistas dibujadas en inglés están en idioma-vistas.test.mjs e idioma-comunidad.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_FOLDERS } from '../../site/admin/core/site-media.js';
import { untranslated } from './sin-traducir.mjs';

const PANEL = fileURLToPath(new URL('../../site/admin/', import.meta.url));
const read = (file) => readFileSync(PANEL + file, 'utf8');
const files = ['app.js', ...['controllers', 'core', 'models', 'views'].flatMap((folder) => readdirSync(PANEL + folder).filter((name) => name.endsWith('.js')).map((name) => `${folder}/${name}`))];

// La pieza de idioma recién cargada, con lo que hubiera guardado en el navegador.
let copies = 0;
async function languageWith(saved) {
    const store = { getItem: () => saved, setItem: (key, value) => { store.last = [key, value]; } };
    globalThis.localStorage = store;
    try { return { ...await import(`../../site/admin/core/language.js?copia=${copies += 1}`), store }; } finally { delete globalThis.localStorage; }
}

test('sin nada elegido, el panel abre en inglés; el español solo si se eligió', async () => {
    for (const saved of [null, '', 'roto', '{}', '[]', '["en"]', '["es","en"]', '"es"']) assert.equal((await languageWith(saved)).lang(), 'en', String(saved));
    const spanish = await languageWith('["es"]');
    assert.equal(spanish.lang(), 'es');
    assert.equal(spanish.tr('Guardar', 'Save'), 'Guardar');
    assert.equal(spanish.locale(), 'es');
});

test('se guarda en el mismo ajuste del sitio', async () => {
    const { saveLanguage, store } = await languageWith(null);
    globalThis.localStorage = store;
    saveLanguage('es');
    delete globalThis.localStorage;
    assert.deepEqual(store.last, ['solara-language', '["es"]']);
    assert.match(readFileSync(new URL('../../site/js/app.js', import.meta.url), 'utf8'), /solara-language/);
});

test('los nombres salen en el idioma del panel y, si faltan, en el otro', async () => {
    const english = await languageWith(null);
    assert.equal(english.inLang({ title_es: 'Aves', title_en: 'Birds' }), 'Birds');
    assert.equal(english.inLang({ title_es: 'Aves', title_en: '' }), 'Aves');
    assert.equal(english.named({ course_title: 'Aves', course_title_en: 'Birds' }, 'course_title'), 'Birds');
    assert.equal(english.named({ course_title: 'Aves' }, 'course_title'), 'Aves');
    assert.equal(english.named({}, 'course_title'), '');
    const spanish = await languageWith('["es"]');
    assert.equal(spanish.inLang({ title_es: '', title_en: 'Birds' }), 'Birds');
    assert.equal(spanish.named({ course_title: 'Aves', course_title_en: 'Birds' }, 'course_title'), 'Aves');
});

// Lo único que sigue en español con el panel en inglés, y por qué.
const ON_PURPOSE = {
    // Nombres propios, y los nombres con que el servidor guarda las carpetas del sitio (folderLabel los muestra en inglés).
    'core/site-media.js': [/^El Jobo Beach$/, /^Irazú Volcano$/, ...Object.values(SITE_FOLDERS).map(([saved]) => new RegExp(`^${saved}$`))],
    'core/ui.js': [/^«…»$/], // comillas del lado en español
    'views/agreements.js': [/BECA-7K3Q9M/], // ejemplo de código
    'views/coursework.js': [/^Español$/], // el botón para escribir o mirar la tarea en español
    'views/layout.js': [/^Español$/], // el botón para cambiar de idioma
    'views/leads.js': [/^Sobre «…»$/, /^Nos pediste que te avisáramos/], // correo para quien usa el sitio en español
    'views/mails.js': [/“Correo saliente”/], // título del README del servidor
    'views/media.js': [/^\(nueva\)$/], // valor interno, no se lee
    'views/messages.js': [/^Re: tu mensaje/], // correo para quien usa el sitio en español
    'views/site.js': [/^demostración$/] // dato guardado en el registro, que ahí mismo se traduce
};
test('ningún texto del panel se quedó solo en español', () => {
    assert.ok(files.length > 50, 'se revisan todos los archivos del panel');
    const left = files.flatMap((file) => untranslated(read(file)).filter(({ text }) => !ON_PURPOSE[file]?.some((allowed) => allowed.test(text))).map(({ line, text }) => `${file}:${line} ${text}`));
    assert.deepEqual(left, []);
});

test('la búsqueda de textos sin traducir sí los encuentra', () => {
    assert.deepEqual(untranslated("const a = tr('Guardar curso', 'Save course');"), []);
    assert.deepEqual(untranslated("// el curso\nconst a = 'Borrar esto';").map(({ line, text }) => [line, text]), [[2, 'Borrar esto']]);
    assert.deepEqual(untranslated("const a = `<b title=\"Curso nuevo\">${tr('uno', 'one')}</b>`;").map(({ text }) => text), ['Curso nuevo …']);
    assert.deepEqual(untranslated("const a = tr('hola', 'Este curso');").map(({ text }) => text), ['Este curso'], 'también revisa el lado en inglés');
});

test('la página del panel también está en inglés antes de cargar', () => {
    const html = readFileSync(new URL('../../site/admin.html', import.meta.url), 'utf8');
    assert.match(html, /<html lang="en"/);
    // El aviso para quien no tiene JavaScript va en los dos idiomas: sin él no se sabe cuál eligió.
    const body = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ');
    assert.doesNotMatch(body, /[áéíóúñ¿¡]|\b(el|los|las|que|para|cargando|panel de)\b/i);
});
