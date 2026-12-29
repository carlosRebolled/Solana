// Publicación en GitHub Pages: cada script y estilo propio lleva la versión de la publicación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { leanCss, leanJs, publishedBase, publishedUrl, versionFolder, versionHtml, versionJs, withBase, withDemoBanner, withShareUrl } from '../../scripts/version-assets.mjs';

test('html: versiona los scripts y estilos propios, no los externos ni los que ya tienen versión', () => {
    const html = '<script src="./js/app.js"></script><link rel="stylesheet" href="../css/ui.css"><link href="https://x.com/a.css"><a href="./blog.html">b</a><script src="./js/a.js?v=1"></script>';
    assert.equal(versionHtml(html, 'abc'), '<script src="./js/app.js?v=abc"></script><link rel="stylesheet" href="../css/ui.css?v=abc"><link href="https://x.com/a.css"><a href="./blog.html">b</a><script src="./js/a.js?v=1"></script>');
});

test('html: la precarga de un módulo lleva la misma versión que su import (si no, se bajaría dos veces)', () => {
    assert.equal(versionHtml('<link rel="modulepreload" href="./js/ui.js">', 'abc'), '<link rel="modulepreload" href="./js/ui.js?v=abc">');
    assert.equal(versionJs("import { t } from './ui.js';", 'abc'), "import { t } from './ui.js?v=abc';");
});

test('404: la base es la carpeta en la que GitHub Pages publica el sitio', () => {
    assert.equal(publishedBase('dueño/Solana'), '/Solana/');
    // Una página de usuario y un sitio con su propio dominio se publican en la raíz.
    assert.equal(publishedBase('dueño/dueño.github.io'), '/');
    assert.equal(publishedBase(undefined), '/');
    assert.equal(withBase('<head><base href="/"><title>x</title>', '/Solana/'), '<head><base href="/Solana/"><title>x</title>');
    // La base de las páginas de curso es relativa y no cambia.
    assert.equal(withBase('<head><base href="../">', '/Solana/'), '<head><base href="../">');
});

test('al compartir un enlace de GitHub Pages, la foto y la dirección son las de esa publicación', () => {
    assert.deepEqual([publishedUrl('Dueño/Solana'), publishedUrl('dueño/dueño.github.io'), publishedUrl(undefined)], ['https://dueño.github.io/Solana/', 'https://dueño.github.io/', null]);
    for (const page of ['index', 'blog', 'es/courses/fieldwork-fundamentals', 'courses/fieldwork-fundamentals']) {
        const html = readFileSync(new URL(`../../site/${page}.html`, import.meta.url), 'utf8');
        const shared = withShareUrl(html, 'https://dueño.github.io/Solana/');
        assert.match(shared, /og:image" content="https:\/\/dueño\.github\.io\/Solana\/media\/compartir\/[\w-]+\.jpg"/, page);
        assert.match(shared, /og:url" content="https:\/\/dueño\.github\.io\/Solana\//, page);
        assert.match(shared, /<link rel="canonical" href="https:\/\/solarafieldschool\.com\//, `${page}: los buscadores siguen en el dominio`);
        assert.equal(withShareUrl(html, null), html);
    }
});

test('aviso de demostración: primero en la página, en su idioma, y solo al publicar en GitHub Pages', () => {
    const english = withDemoBanner('<html lang="en"><body class="ui" data-title-en="A">\n    <a class="skip">x</a></body></html>');
    assert.match(english, /<body class="ui" data-title-en="A">\n    <div class="env-banner is-demo" role="complementary" aria-label="Environment notice"><strong>Demo version<\/strong><span>[^<]+<\/span><\/div>\n    <a class="skip">/);
    assert.match(withDemoBanner('<html lang="es"><body></body></html>'), /aria-label="Aviso del entorno"><strong>Versión de demostración<\/strong>/);

    const folder = mkdtempSync(join(tmpdir(), 'solara-'));
    const page = join(folder, 'a.html');
    try {
        // server/scripts/deploy.mjs (Cloudflare) no pide el aviso: en el sitio real no existe.
        writeFileSync(page, '<html lang="en"><body></body></html>');
        assert.equal(versionFolder(folder, 'abc'), 0);
        assert.equal(versionFolder(folder, 'abc', { demo: true }), 1);
        assert.match(readFileSync(page, 'utf8'), /env-banner is-demo/);
    } finally {
        rmSync(folder, { recursive: true });
    }
});

test('js: versiona los tres tipos de import con la misma versión', () => {
    const code = "import { a } from './a.js';\nimport './b.js';\nconst c = await import('../c.js');\nimport x from 'paquete';";
    assert.equal(versionJs(code, 'abc'), "import { a } from './a.js?v=abc';\nimport './b.js?v=abc';\nconst c = await import('../c.js?v=abc');\nimport x from 'paquete';");
});

test('campus y panel: al publicar se anuncian juntos los módulos de entrada, con la versión de su import y sin los que se piden al usarlos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'solara-modulos-'));
    try {
        mkdirSync(join(dir, 'js'));
        writeFileSync(join(dir, 'campus.html'), '<head>\n    <script type="module" src="./js/a.js"></script>\n</head>');
        writeFileSync(join(dir, 'blog.html'), '<head>\n    <script type="module" src="./js/a.js"></script>\n</head>');
        writeFileSync(join(dir, 'js/a.js'), "import { b } from './b.js';\nexport { c } from './c.js';\nconst later = () => import('./d.js');\n");
        writeFileSync(join(dir, 'js/b.js'), "import { c } from './c.js';\nimport './a.js';\n");
        for (const name of ['c', 'd']) writeFileSync(join(dir, `js/${name}.js`), 'export const c = 1;\n');
        versionFolder(dir, 'abc');
        assert.equal(readFileSync(join(dir, 'campus.html'), 'utf8'), '<head>\n    <link rel="modulepreload" href="./js/b.js?v=abc"><link rel="modulepreload" href="./js/c.js?v=abc">\n    <script type="module" src="./js/a.js?v=abc"></script>\n</head>');
        assert.doesNotMatch(readFileSync(join(dir, 'blog.html'), 'utf8'), /modulepreload/, 'las páginas que ya traen su contenido escrito no lo necesitan');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('theme-init.js se publica con su versión, que compara con la que pide la página', () => {
    const dir = mkdtempSync(join(tmpdir(), 'solara-version-'));
    try {
        writeFileSync(join(dir, 'theme-init.js'), readFileSync(new URL('../../site/js/theme-init.js', import.meta.url)));
        versionFolder(dir, 'abc');
        assert.match(readFileSync(join(dir, 'theme-init.js'), 'utf8'), /var version = 'abc';/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// esbuild viene con wrangler. Sin espacios ni comentarios, cada archivo tiene que quedar igual antes y después.
test('al publicar se quitan los comentarios, y ningún script ni estilo cambia lo que hace', async () => {
    assert.equal(leanJs("// una\nconst a = 'https://x.com'; // dos\n    // tres\nconst b = 2;\n"), "const a = 'https://x.com'; // dos\nconst b = 2;\n");
    assert.equal(leanCss('/* uno */\n.a { color: red; /* dos */ }\n\n/* tres\n   cuatro */\n.b { top: 0; }\n').replace(/\s+/g, ' ').trim(), '.a { color: red; } .b { top: 0; }');
    // Una licencia («/*!») se publica: la de las letras debe ir con ellas.
    assert.equal(leanCss('/*! licencia */\n/* nota */\n.a { top: 0; }'), '/*! licencia */\n.a { top: 0; }');
    assert.match(leanCss(readFileSync(new URL('../../site/fonts/fonts.css', import.meta.url), 'utf8')), /^\/\*![^*]*Open Font License/);
    const { transformSync } = await import('esbuild');
    const site = new URL('../../site/', import.meta.url);
    const files = readdirSync(site, { recursive: true }).filter((name) => /\.(js|css)$/.test(name));
    assert.ok(files.length > 150);
    for (const name of files) {
        const [code, loader, lean] = [readFileSync(new URL(name.replaceAll('\\', '/'), site), 'utf8'), ...(name.endsWith('.js') ? ['js', leanJs] : ['css', leanCss])];
        const shape = (text) => transformSync(text, { loader, minifyWhitespace: true, legalComments: 'none' }).code;
        assert.equal(shape(lean(code)), shape(code), name);
    }
});
