// «Imágenes y videos» y «Logos»: carpetas, subida de logos, borrado y entrega pública.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed, fakeRequest } from '../support/fakes.mjs';
import { folderName, folderRequest, folderCreateRequest, folderDeleteRequest, logoUploadRequest, mediaKey, imageUploadRequest } from '../../src/requests/uploads.js';
import { storeImage, storeLogo, deleteMedia, moveToFolder, createFolder, deleteFolder } from '../../src/services/MediaService.js';
import { MediaFolder } from '../../src/models/MediaFolder.js';
import { Media, describe } from '../../src/models/Media.js';
import { serveMedia } from '../../src/controllers/MediaController.js';
import { schoolRequest } from '../../src/requests/catalog.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { SITE_MEDIA } from '../../src/config/siteMedia.js';
import { importSiteMedia, restoreSiteMedia } from '../../src/services/SiteMediaService.js';
import { SITE_PHOTOS, copyWidths } from '../../../site/js/photos.js';
import { readFileSync } from 'node:fs';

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
    assert.deepEqual(folderRequest({ key: 'logos/solara.png', folder: 'Marca' }), { keys: ['logos/solara.png'], folder: 'Marca' });
    assert.deepEqual(folderRequest({ keys: ['images/a.jpg', 'images/a.jpg', 'logos/b.png'], folder: '' }), { keys: ['images/a.jpg', 'logos/b.png'], folder: '' }, 'varios a la vez, sin repetir');
    assert.throws(() => folderRequest({ keys: [], folder: 'X' }), /entre 1 y 200/);
    assert.throws(() => folderRequest({ keys: Array.from({ length: 201 }, (_, i) => `images/a${i}.jpg`), folder: 'X' }), /entre 1 y 200/);
    assert.throws(() => folderRequest({ keys: ['images/a.jpg', 'videos/x/y-1.mp4'], folder: 'X' }), /Solo se pueden/, 'los videos no se mueven');
    // Carpeta nueva: nombre obligatorio y solo en Imágenes o Logos.
    assert.deepEqual(folderCreateRequest({ section: 'logo', name: '  Aliados   2027 ' }), { section: 'logo', name: 'Aliados 2027' });
    assert.throws(() => folderCreateRequest({ section: 'logo', name: '  ' }), (error) => error.status === 400 && error.details.field === 'name');
    assert.throws(() => folderCreateRequest({ section: 'video', name: 'Clases' }), (error) => error.details.field === 'section');
    assert.throws(() => folderCreateRequest({ section: 'image', name: '../x' }), (error) => error.details.field === 'name');
    assert.deepEqual(folderDeleteRequest(new URLSearchParams('section=image&name=Portadas%20de%20cursos')), { section: 'image', name: 'Portadas de cursos' });
    assert.throws(() => folderDeleteRequest(new URLSearchParams('section=image')), /Falta el nombre/);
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

    await moveToFolder(db, { keys: ['logos/solara.png'], folder: 'Aliados' });
    assert.equal((await Media.find(db.DB, 'logos/solara.png')).folder, 'Aliados');
    await assert.rejects(moveToFolder(db, { keys: ['logos/nada.png'], folder: 'X' }), /no encontrado/);
    await assert.rejects(moveToFolder(db, { keys: ['videos/campo/l1-a.mp4'], folder: 'X' }), /no encontrado/, 'los videos no se mueven');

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

test('carpetas: se crean vacías, se llenan de una vez y al borrarlas los archivos quedan sin carpeta', async () => {
    const db = await env();
    const folders = async (section) => (await MediaFolder.all(db.DB)).filter((item) => item.section === section).map(({ name, count }) => [name, count]);
    // Una carpeta nueva existe aunque esté vacía, y no se repite el nombre (sin importar mayúsculas).
    assert.deepEqual(await createFolder(db, { section: 'image', name: 'Portadas' }), { section: 'image', name: 'Portadas', count: 0 });
    assert.deepEqual(await folders('image'), [['Portadas', 0]]);
    await assert.rejects(createFolder(db, { section: 'image', name: 'portadas' }), (error) => error.status === 409 && /Ya hay una carpeta «Portadas»/.test(error.message));
    // Cada pestaña tiene sus carpetas: en Logos puede haber otra con el mismo nombre.
    await createFolder(db, { section: 'logo', name: 'Portadas' });

    // Subir a una carpeta que no estaba en la lista también la agrega.
    await storeImage(db, user, { name: 'bosque', type: 'image/png', bytes: png(), filename: 'bosque.png', folder: 'Cursos' });
    await storeImage(db, user, { name: 'rio', type: 'image/png', bytes: png(), filename: 'rio.png' });
    await storeImage(db, user, { name: 'volcan', type: 'image/png', bytes: png(), filename: 'volcan.png', folder: 'Cursos' });
    await storeLogo(db, user, { name: 'solara', type: 'image/png', ext: 'png', bytes: png(), filename: 'logo.png', folder: 'Portadas' });
    assert.deepEqual(await folders('image'), [['Cursos', 2], ['Portadas', 0]]);

    // Varios archivos a una carpeta de una vez; si uno no existe, no se mueve ninguno.
    await assert.rejects(moveToFolder(db, { keys: ['images/rio.jpg', 'images/nada.jpg'], folder: 'Portadas' }), /ya no existe/);
    assert.equal((await Media.find(db.DB, 'images/rio.jpg')).folder, '');
    await moveToFolder(db, { keys: ['images/rio.jpg', 'images/bosque.jpg'], folder: 'Portadas' });
    assert.deepEqual(await folders('image'), [['Cursos', 1], ['Portadas', 2]]);
    // La carpeta sigue aunque se vacíe.
    await moveToFolder(db, { keys: ['images/volcan.jpg'], folder: '' });
    assert.deepEqual(await folders('image'), [['Cursos', 0], ['Portadas', 2]]);

    // Borrar la carpeta no borra sus archivos: quedan en «Sin carpeta». Los logos de la carpeta con
    // el mismo nombre en Logos no se tocan.
    assert.deepEqual(await deleteFolder(db, { section: 'image', name: 'Portadas' }), { moved: 2 });
    assert.deepEqual(await folders('image'), [['Cursos', 0]]);
    assert.deepEqual([(await Media.find(db.DB, 'images/rio.jpg')).folder, (await Media.find(db.DB, 'images/bosque.jpg')).folder], ['', '']);
    assert.ok(await db.FILES.get('images/rio.jpg'), 'el archivo sigue en R2');
    assert.deepEqual(await folders('logo'), [['Portadas', 1]]);
    assert.equal((await Media.find(db.DB, 'logos/solara.png')).folder, 'Portadas');
    await assert.rejects(deleteFolder(db, { section: 'image', name: 'Portadas' }), (error) => error.status === 404);
    // Una carpeta vacía también se borra.
    assert.deepEqual(await deleteFolder(db, { section: 'image', name: 'Cursos' }), { moved: 0 });
    assert.deepEqual(await folders('image'), []);
});

test('logos: se entregan desde /media/logos/ y nada más fuera de esa carpeta', async () => {
    const db = await env();
    await storeLogo(db, user, { name: 'solara', type: 'image/png', ext: 'png', bytes: png(), filename: 'logo.png' });
    const get = (path) => serveMedia(fakeRequest(`https://solara.test${path}`), db, new URL(`https://solara.test${path}`));
    assert.equal((await get('/media/logos/nada.png')).status, 404);
    assert.equal((await get('/media/logos/otra/solara.png')).status, 404);
    assert.equal((await get('/media/logos/solara.svg')).status, 404);
});

test('copias livianas: si la foto se cambia en el panel, también se entrega la nueva en su lugar', async () => {
    const db = await env();
    db.ASSETS = { fetch: async (request) => { const { pathname } = new URL(request.url); return pathname.includes('nada') ? new Response('', { status: 404 }) : new Response(`sitio ${pathname}`, { headers: { 'Content-Type': 'image/jpeg' } }); } };
    const get = async (path) => { const response = await serveMedia(fakeRequest(`https://solara.test${path}`), db, new URL(`https://solara.test${path}`)); return [response.status, new TextDecoder().decode(await response.arrayBuffer())]; };
    const copy = [200, 'sitio /media/480/field.webp'];
    assert.deepEqual(await get('/media/480/field.webp'), copy);
    // Al abrir «Imágenes» las fotos del sitio pasan a R2, pero siguen siendo las mismas.
    await importSiteMedia(db, 'https://solara.test', user);
    assert.deepEqual(await get('/media/480/field.webp'), copy);
    await storeImage(db, user, { name: 'field', type: 'image/png', bytes: new TextEncoder().encode('foto nueva').buffer, filename: 'nueva.png' });
    for (const path of ['/media/480/field.webp', '/media/480/field.jpg', '/media/1400/field.webp', '/media/compartir/field.jpg', '/media/field.jpg']) assert.deepEqual(await get(path), [200, 'foto nueva'], path);
    assert.deepEqual(await get('/media/480/trail.webp'), [200, 'sitio /media/480/trail.webp'], 'las demás siguen igual');
    // Las pide quien dejó abierta una página de antes.
    assert.deepEqual(await get('/media/960/trail.jpg'), [200, 'sitio /media/960/trail.jpg'], 'la copia .jpg');
    assert.deepEqual(await get('/media/compartir/trail.jpg'), [200, 'sitio /media/compartir/trail.jpg'], 'la de compartir también tiene su copia');
    await restoreSiteMedia(db, 'https://solara.test', user, 'images/field.jpg');
    assert.deepEqual(await get('/media/480/field.webp'), copy, 'al volver a la original, vuelven sus copias');
    for (const path of ['/media/480/nada.webp', '/media/480/nada.jpg', '/media/480/field.png', '/media/500/field.webp', '/media/480/..%2ffield.webp', '/media/480/campo-1.mp4', '/media/compartir/nada.jpg', '/media/compartir/field.webp']) assert.equal((await get(path))[0], 404, path);
});

test('archivos del sitio: si no se cambiaron en el panel salen del sitio, aunque R2 guarde una copia anterior', async () => {
    const db = await env();
    let version = 'primera';
    db.ASSETS = { fetch: async () => new Response(version, { headers: { 'Content-Type': 'image/png' } }) };
    const get = async (path) => { const response = await serveMedia(fakeRequest(`https://solara.test${path}`), db, new URL(`https://solara.test${path}`)); return new TextDecoder().decode(await response.arrayBuffer()); };
    await importSiteMedia(db, 'https://solara.test', user);
    version = 'más nítida';
    for (const path of ['/media/solara-flor.png', '/media/forest.jpg']) assert.equal(await get(path), 'más nítida', path);
    // Un logo cambiado puede tener otra extensión: también manda el del panel.
    await storeLogo(db, user, { name: 'solara-flor', ext: 'webp', type: 'image/webp', bytes: new TextEncoder().encode('flor del panel').buffer, filename: 'flor.webp' });
    assert.equal(await get('/media/solara-flor.png'), 'flor del panel');
    await restoreSiteMedia(db, 'https://solara.test', user, 'logos/solara-flor.webp');
    assert.equal(await get('/media/solara-flor.png'), 'más nítida');
});

test('copias livianas: existen, tienen el ancho que dicen, pesan menos y su foto se puede cambiar en el panel', () => {
    // Ancho de un WebP con pérdida: va en su primer cuadro (bloque «VP8 »).
    const webpWidth = (bytes) => (bytes.toString('latin1', 8, 16) === 'WEBPVP8 ' ? bytes.readUInt16LE(26) & 0x3fff : 0);
    // Tamaño de un JPEG: va en el bloque SOF (FF C0–CF, menos C4, C8 y CC), primero el alto.
    const size = (bytes) => { let at = 2; while (at < bytes.length) { const mark = bytes[at + 1]; if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)]; at += 2 + bytes.readUInt16BE(at + 2); } return [0, 0]; };
    const file = (path) => readFileSync(new URL(`../../../site/media/${path}`, import.meta.url));
    for (const [name, original] of Object.entries(SITE_PHOTOS)) {
        const full = file(`${name}.jpg`);
        assert.equal(size(full)[0], original, name);
        assert.ok(SITE_MEDIA.some(([, key]) => key === `images/${name}.jpg`), `${name} está en «Imágenes»`);
        let lighter = 0;
        for (const copy of copyWidths(name)) {
            const bytes = file(`${copy}/${name}.webp`);
            assert.equal(webpWidth(bytes), copy, `${copy}/${name}`);
            assert.ok(bytes.length > lighter && bytes.length < full.length, `${copy}/${name} pesa menos que las más grandes`);
            lighter = bytes.length;
        }
        assert.ok(file(`480/${name}.webp`).length < full.length * 0.25, `${name}: la miniatura es liviana`);
        const share = file(`compartir/${name}.jpg`);
        assert.deepEqual(size(share), [1200, 630], `${name}: medida que piden las redes`);
        assert.ok(share.length < 300 * 1024, `${name}: WhatsApp la muestra`);
    }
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
    const { importSiteMedia, siteMediaMissing } = await import('../../src/services/SiteMediaService.js');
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
    // Las fotos de Costa Rica de la portada quedan juntas en su carpeta, para cambiarlas desde el panel.
    assert.ok(asked.includes('/media/paisaje-arenal.jpg') && asked.includes('/media/grabado-arenal.jpg'));
    assert.equal(all.filter((item) => item.folder === 'Grabados del inicio de sesión').length, 6);
    assert.deepEqual(all.filter((item) => item.folder === 'Paisajes de Costa Rica').map((item) => item.key).sort(), ['arenal', 'corcovado', 'irazu', 'manuel-antonio', 'monteverde', 'playa-el-jobo'].map((name) => `images/paisaje-${name}.jpg`));
    assert.equal((await db.DB.prepare("SELECT shape FROM schools WHERE id = 'campo'").first()).shape, 'logo:icono-carpa.png');
    const again = await importSiteMedia(db, 'https://solara.test', user);
    assert.equal(again.imported, 0, 'lo que ya está no se vuelve a copiar');
});

test('lista del panel: trae sola los archivos del sitio y muestra los videos originales de las clases', async () => {
    const { mediaLibrary } = await import('../../src/services/SiteMediaService.js');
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
