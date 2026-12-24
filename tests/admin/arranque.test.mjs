// Lo que el panel carga siempre al abrir, siguiendo sus import fijos desde app.js.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Los archivos que se cargan sin que nadie abra una sección.
function fixed() {
    const files = new Set([new URL('../../site/admin/app.js', import.meta.url).href]);
    // Un Set se recorre también por lo que se le agrega en el camino.
    for (const file of files) {
        for (const [, ref] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export)\s(?:[^;'"]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)) files.add(new URL(ref, file).href);
    }
    return [...files].map((file) => file.split('/site/').pop());
}

test('el panel no arranca el campus ni carga los datos de ejemplo: eso se pide solo en la demostración', () => {
    const names = fixed();
    assert.ok(names.length > 25, `solo se siguieron ${names.length} archivos`);
    // Con servidor, data.js arranca backend.js: pide los datos del campus y recarga la página cuando cambia la cuenta.
    assert.deepEqual(names.filter((name) => /^js\/(?:data|backend)\.js$|^admin\/models\/demo\//.test(name)), []);
});

test('cada sección se pide al abrirla: al arrancar solo está lo que avisa del chat', () => {
    assert.deepEqual(fixed().filter((name) => name.startsWith('admin/controllers/')), ['admin/controllers/chat-presence.js']);
    // Las secciones de app.js existen y su controlador tiene lo que dicen.
    const app = readFileSync(new URL('../../site/admin/app.js', import.meta.url), 'utf8');
    const sections = [...app.matchAll(/open: \(\) => import\('\.\/(controllers\/[\w-]+\.js)'\), list: '(\w+)'(?:, detail: '(\w+)')?/g)];
    assert.equal(sections.length, 20);
    for (const [, file, ...names] of sections) {
        const code = readFileSync(new URL(`../../site/admin/${file}`, import.meta.url), 'utf8');
        for (const name of names.filter(Boolean)) assert.match(code, new RegExp(`^export (?:async function|const) ${name}\\b`, 'm'), `${file} → ${name}`);
    }
});
