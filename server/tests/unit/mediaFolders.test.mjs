// «Imágenes y videos» y «Logos»: carpetas, subida de logos, borrado y entrega pública.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed, fakeRequest } from '../support/fakes.mjs';
import { folderName, folderRequest, logoUploadRequest, mediaKey, imageUploadRequest } from '../../src/requests/uploads.js';
import { storeImage, storeLogo, deleteMedia, moveToFolder } from '../../src/services/MediaService.js';
import { Media, describe } from '../../src/models/Media.js';
import { serveMedia } from '../../src/controllers/MediaController.js';
import { schoolRequest } from '../../src/requests/catalog.js';
import { publicCatalog } from '../../src/services/CatalogService.js';

const png = () => Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')).buffer;
const upload = (path, bytes, type = 'image/png') => fakeRequest(`https://solara.test${path}`, { method: 'POST', body: bytes, headers: { 'Content-Type': type, 'Content-Length': String(bytes.byteLength) } });
const user = { id: 'admin' };

async function env() {
    const result = createEnv();
    await seed(result, { users: [{ id: 'admin', role: 'admin' }], schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }], lessons: [{ id: 'l1', course: 'campo', position: 1 }] });
    return result;
}

test('carpetas: nombres claros, con tildes y espacios; nada de rutas ni símbolos', () => {
    assert.equal(folderName('  Portadas   de cursos '), 'Portadas de cursos');
    assert.equal(folderName('Árboles_2027'), 'Árboles_2027');
    assert.equal(folderName(''), '');
    assert.equal(folderName(undefined), '');
    assert.throws(() => folderName('../secreto'), /carpeta/);
    assert.throws(() => folderName('-guion'), /carpeta/);
    assert.throws(() => folderName('x'.repeat(41)), (error) => error.status === 400);
    assert.deepEqual(folderRequest({ key: 'logos/solara.png', folder: 'Marca' }), { key: 'logos/solara.png', folder: 'Marca' });
    assert.throws(() => mediaKey('logos/../x.png'), /Solo se pueden/);
    assert.throws(() => mediaKey('logos/solara.svg'), /Solo se pueden/);
});

test('logos: PNG, WebP o JPG revisados por su contenido, con su carpeta', async () => {
    const ok = await logoUploadRequest(upload('/api/admin/uploads/logo?name=solara-flor&folder=Marca', png()));
    assert.deepEqual([ok.name, ok.ext, ok.folder], ['solara-flor', 'png', 'Marca']);
    await assert.rejects(logoUploadRequest(upload('/api/admin/uploads/logo?name=x1', new TextEncoder().encode('<svg onload=alert(1)>').buffer)), /no parece una imagen/);
    await assert.rejects(logoUploadRequest(upload('/api/admin/uploads/logo?name=x1', png(), 'image/svg+xml')), /PNG, WebP o JPG/);
    const image = await imageUploadRequest(upload('/api/admin/uploads/image?name=bosque&folder=Cursos', png()));
    assert.equal(image.folder, 'Cursos');
});

test('archivos: cada uno en su sección y carpeta; los videos se agrupan por curso', async () => {
    const db = await env();
    await storeImage(db, user, { name: 'bosque', type: 'image/png', bytes: png(), filename: 'bosque.png', folder: 'Cursos' });
    await storeLogo(db, user, { name: 'solara', type: 'image/png', ext: 'png', bytes: png(), filename: 'logo.png', folder: 'Marca' });
    await db.DB.prepare("INSERT INTO media (key, kind, content_type, size) VALUES ('videos/campo/l1-a.mp4', 'video', 'video/mp4', 10)").run();
    await db.DB.prepare("UPDATE lessons SET video_key = 'videos/campo/l1-a.mp4' WHERE id = 'l1'").run();
    const all = await Media.all(db.DB);
    const by = (key) => all.find((item) => item.key === key);
    assert.deepEqual([by('images/bosque.jpg').section, by('images/bosque.jpg').folder, by('images/bosque.jpg').url], ['image', 'Cursos', '/media/bosque.jpg']);
    assert.deepEqual([by('logos/solara.png').section, by('logos/solara.png').folder, by('logos/solara.png').url], ['logo', 'Marca', '/media/logos/solara.png']);
    assert.deepEqual([by('videos/campo/l1-a.mp4').section, by('videos/campo/l1-a.mp4').folder, by('videos/campo/l1-a.mp4').url], ['video', 'campo', '/media/campo-1.mp4']);
    assert.equal(describe({ key: 'videos/x/y-1.mp4' }).url, null, 'video sin clase');

    await moveToFolder(db, { key: 'logos/solara.png', folder: 'Aliados' });
    assert.equal((await Media.find(db.DB, 'logos/solara.png')).folder, 'Aliados');
    await assert.rejects(moveToFolder(db, { key: 'logos/nada.png', folder: 'X' }), /no encontrado/);
    await assert.rejects(moveToFolder(db, { key: 'videos/campo/l1-a.mp4', folder: 'X' }), /no encontrado/, 'los videos no se mueven');

    // Subir el mismo logo en otro formato reemplaza al anterior.
    await storeLogo(db, user, { name: 'solara', type: 'image/webp', ext: 'webp', bytes: png(), filename: 'logo.webp' });
    assert.equal(await Media.find(db.DB, 'logos/solara.png'), null);
    assert.equal(await db.FILES.get('logos/solara.png'), null);

    // Una portada en uso no se borra; un logo sí.
    await db.DB.prepare("UPDATE courses SET image = 'bosque' WHERE id = 'campo'").run();
    await assert.rejects(deleteMedia(db, 'images/bosque.jpg'), /portada de un curso/);
    await deleteMedia(db, 'logos/solara.webp');
    assert.equal(await Media.find(db.DB, 'logos/solara.webp'), null);
    await assert.rejects(deleteMedia(db, 'logos/solara.webp'), /no encontrado/);
});

test('logos: se entregan desde /media/logos/ y nada más fuera de esa carpeta', async () => {
    const db = await env();
    await storeLogo(db, user, { name: 'solara', type: 'image/png', ext: 'png', bytes: png(), filename: 'logo.png' });
    const get = (path) => serveMedia(fakeRequest(`https://solara.test${path}`), db, new URL(`https://solara.test${path}`));
    assert.equal((await get('/media/logos/nada.png')).status, 404);
    assert.equal((await get('/media/logos/otra/solara.png')).status, 404);
    assert.equal((await get('/media/logos/solara.svg')).status, 404);
});

test('escuelas: el ícono puede ser un logo subido; no se borra mientras lo usan y sigue al logo si cambia de formato', async () => {
    const db = await env();
    const base = { title_es: 'Campo', topic: 'campo' };
    assert.equal((await schoolRequest(db.DB, { ...base, shape: 'tent' })).shape, 'tent');
    assert.equal((await schoolRequest(db.DB, base)).shape, 'compass');
    await assert.rejects(schoolRequest(db.DB, { ...base, shape: 'logo:nada.png' }), /no existe/);
    await assert.rejects(schoolRequest(db.DB, { ...base, shape: 'logo:../x.png' }), /no existe/);
    await storeLogo(db, user, { name: 'campo', type: 'image/png', ext: 'png', bytes: png(), filename: 'campo.png' });
    assert.equal((await schoolRequest(db.DB, { ...base, shape: 'logo:campo.png' })).shape, 'logo:campo.png');
    await db.DB.prepare("UPDATE schools SET shape = 'logo:campo.png' WHERE id = 'campo'").run();
    assert.equal((await publicCatalog(db)).schools[0].logo, './media/logos/campo.png');
    await assert.rejects(deleteMedia(db, 'logos/campo.png'), /ícono de una escuela/);
    await storeLogo(db, user, { name: 'campo', type: 'image/webp', ext: 'webp', bytes: png(), filename: 'campo.webp' });
    assert.equal((await db.DB.prepare("SELECT shape FROM schools WHERE id = 'campo'").first()).shape, 'logo:campo.webp');
});

test('sitio: sus imágenes y logos se traen al panel una sola vez, y las escuelas pasan a usar su logo', async () => {
    const { importSiteMedia, siteMediaMissing, SITE_MEDIA } = await import('../../src/services/SiteMediaService.js');
    const db = await env();
    await db.DB.prepare("UPDATE schools SET shape = 'tent' WHERE id = 'campo'").run();
    const asked = [];
    db.ASSETS = { fetch: async (request) => { asked.push(new URL(request.url).pathname); return new Response(png(), { headers: { 'Content-Type': 'image/png' } }); } };
    assert.equal(await siteMediaMissing(db), SITE_MEDIA.length);
    const first = await importSiteMedia(db, 'https://solara.test', user);
    assert.deepEqual([first.imported, first.schools, first.missing], [SITE_MEDIA.length, 1, 0]);
    assert.ok(asked.includes('/media/field.jpg') && asked.includes('/media/iconos/tent.png'));
    const all = await Media.all(db.DB);
    assert.deepEqual([all.find((item) => item.key === 'images/field.jpg').folder, all.find((item) => item.key === 'logos/solara-flor.png').section], ['Portada del sitio', 'logo']);
    assert.equal((await db.DB.prepare("SELECT shape FROM schools WHERE id = 'campo'").first()).shape, 'logo:icono-carpa.png');
    const again = await importSiteMedia(db, 'https://solara.test', user);
    assert.equal(again.imported, 0, 'lo que ya está no se vuelve a copiar');
});

test('lista del panel: trae sola los archivos del sitio y muestra los videos originales de las clases', async () => {
    const { mediaLibrary, SITE_MEDIA } = await import('../../src/services/SiteMediaService.js');
    const db = await env();
    await db.DB.prepare("UPDATE lessons SET video_key = 'static:campo-1.mp4' WHERE id = 'l1'").run();
    db.ASSETS = { fetch: async (request) => (request.headers.get('Range') ? new Response('x', { status: 206, headers: { 'Content-Range': 'bytes 0-0/1234' } }) : new Response(png(), { headers: { 'Content-Type': 'image/png' } })) };
    const first = await mediaLibrary(db, 'https://solara.test', user);
    assert.equal(first.imported, SITE_MEDIA.length);
    const video = first.media.find((item) => item.key === 'static:campo-1.mp4');
    assert.deepEqual([video.section, video.folder, video.url, video.size], ['video', 'campo', '/media/campo-1.mp4', 1234]);
    assert.ok(first.media.some((item) => item.key === 'images/cartago-grabado.jpg'));
    assert.equal((await mediaLibrary(db, 'https://solara.test', user)).imported, 0);
});
