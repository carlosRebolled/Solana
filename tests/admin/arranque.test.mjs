// Lo que el panel carga siempre al abrir, siguiendo sus import fijos desde app.js.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('el panel no arranca el campus ni carga los datos de ejemplo: eso se pide solo en la demostración', () => {
    const files = new Set([new URL('../../site/admin/app.js', import.meta.url).href]);
    // Un Set se recorre también por lo que se le agrega en el camino.
    for (const file of files) {
        for (const [, ref] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export)\s(?:[^;'"]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)) files.add(new URL(ref, file).href);
    }
    const names = [...files].map((file) => file.split('/site/').pop());
    assert.ok(names.length > 40, `solo se siguieron ${names.length} archivos`);
    // Con servidor, data.js arranca backend.js: pide los datos del campus y recarga la página cuando cambia la cuenta.
    assert.deepEqual(names.filter((name) => /^js\/(?:data|backend)\.js$|^admin\/models\/demo\//.test(name)), []);
});
