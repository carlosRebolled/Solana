// Guía para practicar y archivos de cada clase: validación, guardado, borrado, catálogo y descarga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed, fakeRequest } from '../support/fakes.mjs';
import { lessonRequest } from '../../src/requests/catalog.js';
import { lessonFileName, lessonFileRequest, looksLikeFile } from '../../src/requests/uploads.js';
import { storeLessonFile, deleteLessonFile } from '../../src/services/MediaService.js';
import * as catalog from '../../src/services/CourseService.js';
import { courseDetail } from '../../src/services/AdminService.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { downloadLessonFile } from '../../src/controllers/MediaController.js';
import { LessonFile } from '../../src/models/LessonFile.js';

const pdf = () => new TextEncoder().encode('%PDF-1.4 guía de campo').buffer;
const upload = (filename, bytes, type = 'application/pdf') => fakeRequest(`https://solara.test/api/admin/lessons/l1/files?filename=${encodeURIComponent(filename)}`, {
    method: 'POST', body: bytes, headers: { 'Content-Type': type, 'Content-Length': String(bytes.byteLength) }
});

async function course() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', price_cents: 3900 }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, is_preview: 1 }, { id: 'l2', course: 'campo', position: 2 }]
    });
    return env;
}

test('guía: un paso por línea, sin líneas vacías ni espacios de más', () => {
    const data = lessonRequest({ title_es: 'Uno', guide_es: '  Mira el video \r\n\n  Anota tres cosas  \n', guide_en: 'Watch\nWrite' });
    assert.equal(data.guide_es, 'Mira el video\nAnota tres cosas');
    assert.equal(data.guide_en, 'Watch\nWrite');
    assert.equal(lessonRequest({ title_es: 'Uno' }).guide_es, '');
    assert.throws(() => lessonRequest({ title_es: 'Uno', guide_es: 'x'.repeat(3001) }), (error) => error.status === 400);
});

test('archivos: solo tipos permitidos, con nombre limpio y contenido que coincide', async () => {
    assert.deepEqual(lessonFileName('C:\\docs\\Guía "final".PDF'), { name: 'Guía final.pdf', ext: 'pdf' });
    assert.throws(() => lessonFileName('script.exe'), /no se admite/);
    assert.throws(() => lessonFileName('sin-extension'), /extensión/);
    assert.equal(looksLikeFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'zip'), true);
    assert.equal(looksLikeFile(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'zip'), false);
    const ok = await lessonFileRequest(upload('guia.pdf', pdf()));
    assert.equal(ok.type, 'application/pdf');
    await assert.rejects(lessonFileRequest(upload('guia.pdf', new TextEncoder().encode('<html>').buffer)), /no coincide/);
});

test('archivos: se guardan, salen en el panel y en el catálogo, y se borran con la clase', async () => {
    const env = await course();
    const saved = await storeLessonFile(env, 'l1', await lessonFileRequest(upload('guia.pdf', pdf())));
    assert.equal(saved.name, 'guia.pdf');
    const stored = await LessonFile.find(env.DB, saved.id);
    assert.match(stored.key, /^files\/l1\/.+\.pdf$/);

    const detail = await courseDetail(env, 'campo');
    assert.deepEqual(detail.lessons[0].files.map((file) => file.name), ['guia.pdf']);
    assert.deepEqual(detail.lessons[1].files, []);

    // De muestra: su guía sale en el catálogo público (las de pago, no: ver accounts.test.mjs).
    await catalog.updateLesson(env, 'l1', { ...lessonRequest({ title_es: 'Uno', guide_es: 'Paso uno\nPaso dos', guide_en: 'Step one', is_preview: true }) });
    const site = await publicCatalog(env);
    const entry = site.courses.find((item) => item.id === 'campo');
    assert.equal(entry.lessons[0][2], 'Paso uno\nPaso dos');
    assert.equal(site.englishCourses.campo[2][0][2], 'Step one');
    assert.deepEqual(entry.files[0], [{ id: saved.id, name: 'guia.pdf', size: saved.size }]);
    assert.equal(JSON.stringify(site).includes('files/l1/'), false);

    await assert.rejects(deleteLessonFile(env, 'l2', saved.id), /no encontrado/);
    await catalog.deleteLesson(env, 'l1');
    assert.equal(await LessonFile.find(env.DB, saved.id), null);
    assert.equal(await env.FILES.get(stored.key), null);
});

test('archivos: hasta 10 por clase', async () => {
    const env = await course();
    for (let index = 0; index < 10; index += 1) await storeLessonFile(env, 'l2', await lessonFileRequest(upload(`hoja-${index}.pdf`, pdf())));
    await assert.rejects(storeLessonFile(env, 'l2', await lessonFileRequest(upload('otra.pdf', pdf()))), /hasta 10/);
});

test('descarga: solo quien puede ver la clase, siempre como archivo adjunto', async () => {
    const env = await course();
    const open = await storeLessonFile(env, 'l1', await lessonFileRequest(upload('guia.pdf', pdf())));
    const paid = await storeLessonFile(env, 'l2', await lessonFileRequest(upload('hoja.pdf', pdf())));
    const free = await downloadLessonFile(fakeRequest(`https://solara.test/api/lesson-files/${open.id}`), env, { id: open.id });
    assert.equal(free.status, 200);
    assert.equal(free.headers.get('Content-Type'), 'application/pdf');
    assert.match(free.headers.get('Content-Disposition'), /^attachment; filename="guia.pdf"/);
    const locked = await downloadLessonFile(fakeRequest(`https://solara.test/api/lesson-files/${paid.id}`), env, { id: paid.id });
    assert.equal(locked.status, 401);
    const missing = await downloadLessonFile(fakeRequest('https://solara.test/api/lesson-files/nada'), env, { id: 'nada' });
    assert.equal(missing.status, 404);
});
