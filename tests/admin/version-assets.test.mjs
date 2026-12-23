// Publicación en GitHub Pages: cada script y estilo propio lleva la versión de la publicación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishedBase, publishedUrl, versionFolder, versionHtml, versionJs, withBase, withDemoBanner, withShareUrl } from '../../scripts/version-assets.mjs';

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
    for (const page of ['index', 'blog', 'cursos/campo', 'courses/fieldwork-fundamentals']) {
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
