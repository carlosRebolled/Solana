// Lo que encontró la revisión del panel ya unido.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../../site/admin/', import.meta.url);
const files = ['controllers/', 'views/'].flatMap((folder) => readdirSync(new URL(folder, root)).map((name) => [folder + name, readFileSync(new URL(folder + name, root), 'utf8')]));

test('ningún formulario del panel deja los errores al aviso genérico del navegador, que sale en su idioma y no en el del panel', () => {
    const native = files.flatMap(([name, text]) => (text.match(/<form\b[^>]*>/g) ?? []).filter((tag) => !/novalidate|role="search"/.test(tag)).map((tag) => `${name}: ${tag}`));
    assert.deepEqual(native, []);
});
