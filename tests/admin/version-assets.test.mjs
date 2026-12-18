// Publicación en GitHub Pages: cada script y estilo propio lleva la versión de la publicación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { versionHtml, versionJs } from '../../scripts/version-assets.mjs';

test('html: versiona los scripts y estilos propios, no los externos ni los que ya tienen versión', () => {
    const html = '<script src="./js/app.js"></script><link rel="stylesheet" href="../css/ui.css"><link href="https://x.com/a.css"><a href="./blog.html">b</a><script src="./js/a.js?v=1"></script>';
    assert.equal(versionHtml(html, 'abc'), '<script src="./js/app.js?v=abc"></script><link rel="stylesheet" href="../css/ui.css?v=abc"><link href="https://x.com/a.css"><a href="./blog.html">b</a><script src="./js/a.js?v=1"></script>');
});

test('js: versiona los tres tipos de import con la misma versión', () => {
    const code = "import { a } from './a.js';\nimport './b.js';\nconst c = await import('../c.js');\nimport x from 'paquete';";
    assert.equal(versionJs(code, 'abc'), "import { a } from './a.js?v=abc';\nimport './b.js?v=abc';\nconst c = await import('../c.js?v=abc');\nimport x from 'paquete';");
});
