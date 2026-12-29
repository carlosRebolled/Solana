// Páginas de cursos que no existen: direcciones viejas y cursos creados desde el panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingPageRedirect } from '../../src/controllers/PageController.js';

test('las direcciones viejas de los cursos llevan a cursos/ y courses/ (301)', () => {
    assert.deepEqual(missingPageRedirect('/curso-campo'), { to: '/cursos/campo', status: 301 });
    assert.deepEqual(missingPageRedirect('/curso-campo.html'), { to: '/cursos/campo', status: 301 });
    assert.deepEqual(missingPageRedirect('/course-fieldwork-fundamentals'), { to: '/courses/fieldwork-fundamentals', status: 301 });
});

test('un curso sin página estática se abre en la ficha general; en inglés, el catálogo', () => {
    assert.deepEqual(missingPageRedirect('/cursos/nuevo-curso'), { to: '/course.html?course=nuevo-curso', status: 302 });
    assert.deepEqual(missingPageRedirect('/courses/new-course.html'), { to: '/catalog.html', status: 302 });
});

test('cualquier otra página que no existe no se redirige', () => {
    for (const path of ['/no-existe', '/cursos/', '/cursos/a/b', '/curso-<x>', '/admin/curso-x']) assert.equal(missingPageRedirect(path), null, path);
});
