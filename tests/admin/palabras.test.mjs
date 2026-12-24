// Una sola palabra para cada cosa: «tarea» es lo que entrega un estudiante, así que no se usa para otras cosas,
// y el inglés es el de Estados Unidos.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { rewardsSection } from '../../site/admin/views/site.js';

const root = new URL('../../', import.meta.url);
const files = (folder) => readdirSync(new URL(folder, root), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js')).map((entry) => join(entry.parentPath, entry.name));
const code = [...files('site/js/'), ...files('site/admin/'), ...files('server/src/views/')].map((path) => [path, readFileSync(path, 'utf8')]);
const found = (pattern) => code.flatMap(([path, text]) => text.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line) && pattern.test(line)).map((line) => `${path}: ${line.trim().slice(0, 120)}`));

test('palabras: «canceled» se escribe igual en todo el sitio, el panel y las descargas', () => {
    assert.ok(code.length > 100);
    assert.deepEqual(found(/'Cancelled'|You cancelled/), []);
});

test('palabras: los correos y textos no usan la raya larga entre palabras', () => {
    assert.deepEqual(found(/['"`>][^'"`]*\p{L} — \p{L}/u), []);
});

test('créditos: los ajustes no llaman «tareas» a lo que da créditos, y aclaran que las tareas no dan', () => {
    const html = rewardsSection();
    assert.match(html, /Créditos por cada acción|Credits for each action/);
    assert.match(html, /Las tareas de los cursos no dan créditos|Course assignments don’t earn credits/);
    assert.doesNotMatch(html, /cada tarea|each task/);
});
