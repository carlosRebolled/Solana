// «Imágenes, videos y logos»: carpetas, filtros, pestañas y formularios.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaPage, filterMedia, foldersOf, mediaHref, uploadForm, folderForm, addToFolderForm, NO_FOLDER, NEW_FOLDER, imagePicker, iconPicker, uploadName } from '../../site/admin/views/media.js';
import { schoolForm } from '../../site/admin/views/schools.js';

const evil = '<img src=x onerror=alert(1)>';
const media = [
    { key: 'images/bosque.jpg', section: 'image', url: '/media/bosque.jpg', folder: 'Cursos', size: 2048, created_at: '2026-03-01', original_name: 'Bosque.png' },
    { key: 'images/arbol.jpg', section: 'image', url: '/media/arbol.jpg', folder: 'Árboles', size: 9000, created_at: '2026-05-01' },
    { key: 'images/suelta.jpg', section: 'image', url: '/media/suelta.jpg', folder: '', size: 100, created_at: '2026-04-01' },
    { key: 'logos/solara.png', section: 'logo', url: '/media/logos/solara.png', folder: 'Marca', size: 500, created_at: '2026-01-01' },
    { key: 'videos/campo/l1-a.mp4', section: 'video', url: '/media/campo-1.mp4', folder: 'Campo', course_title: 'Campo', lesson_title: 'Antes de salir', size: 5e6, created_at: '2026-02-01' }
];

test('archivos: filtro por carpeta, «sin carpeta», búsqueda sin tildes y orden', () => {
    const names = (list) => list.map((item) => item.key);
    assert.deepEqual(names(filterMedia(media, { section: 'image' })), ['images/arbol.jpg', 'images/suelta.jpg', 'images/bosque.jpg'], 'más recientes primero');
    assert.deepEqual(names(filterMedia(media, { section: 'image', folder: 'Cursos' })), ['images/bosque.jpg']);
    assert.deepEqual(names(filterMedia(media, { section: 'image', folder: NO_FOLDER })), ['images/suelta.jpg']);
    assert.deepEqual(names(filterMedia(media, { section: 'image', q: 'arboles' })), ['images/arbol.jpg'], 'encuentra «Árboles» sin tilde');
    assert.deepEqual(names(filterMedia(media, { section: 'image', sort: 'nombre' })), ['images/arbol.jpg', 'images/bosque.jpg', 'images/suelta.jpg']);
    assert.deepEqual(names(filterMedia(media, { section: 'image', sort: 'peso' })), ['images/arbol.jpg', 'images/bosque.jpg', 'images/suelta.jpg']);
    assert.deepEqual(names(filterMedia(media, { section: 'logo' })), ['logos/solara.png'], 'los logos van aparte');
    assert.deepEqual(foldersOf(media, 'image'), [{ name: 'Árboles', count: 1 }, { name: 'Cursos', count: 1 }]);
});

test('archivos: direcciones con filtros', () => {
    assert.equal(mediaHref('image'), '#/archivos');
    assert.equal(mediaHref('video', { folder: 'Campo' }), '#/archivos?tipo=videos&carpeta=Campo');
    assert.equal(mediaHref('logo', { q: 'flor', sort: 'nombre' }), '#/archivos?tipo=logos&q=flor&orden=nombre');
});

test('archivos: pestañas, carpetas con contador y tarjetas; los videos en tabla y sin subir', () => {
    const images = mediaPage({ media, section: 'image', filters: { folder: 'Cursos' } });
    assert.match(images, /aria-current="page">Imágenes <span class="adm-count-soft">3/);
    assert.match(images, /href="#\/archivos\?carpeta=Cursos" aria-current="true"><span>Cursos<\/span><span class="adm-count-soft">1/);
    assert.match(images, /Sin carpeta/);
    assert.match(images, /data-key="images\/bosque.jpg"/);
    assert.doesNotMatch(images, /data-key="images\/arbol.jpg"/);
    assert.match(images, /id="media-upload">Subir imagen/);
    const videos = mediaPage({ media, section: 'video' });
    assert.match(videos, /Por curso/);
    assert.match(videos, /Antes de salir/);
    assert.doesNotMatch(videos, /media-upload/);
    const logos = mediaPage({ media, section: 'logo' });
    assert.match(logos, /<h1[^>]*>Imágenes, videos y logos/);
    assert.match(logos, /is-logo/);
    assert.match(logos, /href="#\/archivos\?tipo=logos" aria-current="page">Logos <span class="adm-count-soft">1/);
    assert.match(logos, /id="media-upload">Subir logo/);
    assert.doesNotMatch(videos, /Cambiar en la clase/, 'sin curso no hay enlace');
    assert.match(mediaPage({ media, section: 'image', filters: { q: 'nada' } }), /No hay imágenes con estos filtros/);
    // Si hay más archivos de los que caben en la lista, se dice.
    assert.match(mediaPage({ media, section: 'image', hidden: 12 }), /No salen en la lista ni en la búsqueda 12 archivos más antiguos, que siguen funcionando en el sitio/);
    assert.doesNotMatch(images, /más antiguo/);
});

test('archivos: todo nombre y carpeta se escapa; el archivo no viaja con el formulario', () => {
    const bad = [{ key: 'logos/x.png', section: 'logo', url: '/media/logos/x.png', folder: evil, original_name: evil, size: 1, created_at: '2026-01-01' }];
    const saved = [{ section: 'logo', name: evil, count: 1 }];
    for (const html of [mediaPage({ media: bad, folders: saved, section: 'logo', filters: { q: evil } }), mediaPage({ media: bad, folders: saved, section: 'logo', filters: { folder: evil } }),
        folderForm('logo', bad[0]), addToFolderForm('logo', 'Marca', bad), addToFolderForm('logo', evil, bad), uploadForm('logo', foldersOf(bad, 'logo'), evil)]) {
        assert.equal(html.includes('<img src=x'), false);
    }
    // Al subir, la carpeta se elige de la lista (la que se está viendo ya viene elegida).
    assert.match(uploadForm('logo', [{ name: 'Marca', count: 1 }], 'Marca'), /<select name="folder" data-folder-choice>.*<option value="Marca" selected>Marca<\/option>/s);
    assert.match(uploadForm('image', [], NO_FOLDER), /<option value="" selected>Sin carpeta/);
    // «+ Nueva carpeta…» muestra el campo para el nombre, escondido al principio.
    assert.ok(uploadForm('image', []).includes(`<option value="${NEW_FOLDER}">+ Nueva carpeta…</option>`));
    assert.match(uploadForm('image', []), /<div class="wide" data-new-folder-box hidden>.*name="new_folder"/s);
});

test('carpetas: «+ Nueva carpeta», las vacías también se ven y cada una se puede borrar', () => {
    const saved = [{ section: 'image', name: 'Cursos', count: 1 }, { section: 'image', name: 'Vacía', count: 0 }, { section: 'logo', name: 'Aliados', count: 0 }];
    assert.deepEqual(foldersOf(media, 'image', saved), [{ name: 'Árboles', count: 1 }, { name: 'Cursos', count: 1 }, { name: 'Vacía', count: 0 }]);
    assert.deepEqual(foldersOf(media, 'logo', saved), [{ name: 'Aliados', count: 0 }, { name: 'Marca', count: 1 }], 'cada pestaña con sus carpetas');
    const images = mediaPage({ media, folders: saved, section: 'image' });
    assert.match(images, /<button class="adm-btn ghost sm" type="button" data-folder-new>\+ Nueva carpeta<\/button>/);
    assert.match(images, /<span>Vacía<\/span><span class="adm-count-soft">0<\/span><\/a><button class="adm-folder-delete" type="button" data-folder-delete="Vacía" aria-label="Borrar la carpeta «Vacía»"/);
    assert.match(images, /data-folder-delete="Cursos"/);
    assert.doesNotMatch(images, /data-folder-delete=""/, '«Todas» y «Sin carpeta» no se borran');
    assert.match(images, /sus archivos no se borran: quedan en «Sin carpeta»/);
    assert.doesNotMatch(images, /adm-folder-bar/, 'la barra solo sale dentro de una carpeta');
    assert.doesNotMatch(mediaPage({ media, folders: saved, section: 'image', filters: { folder: NO_FOLDER } }), /adm-folder-bar/);
    // Los videos se agrupan por curso: sin crear ni borrar carpetas.
    const videos = mediaPage({ media, folders: saved, section: 'video', filters: { folder: 'Campo' } });
    assert.doesNotMatch(videos, /data-folder-new|data-folder-delete|adm-folder-bar|data-move/);
});

test('carpetas: dentro de una, agregar varias de una vez o borrarla; cada archivo cambia de carpeta desde su lista', () => {
    const saved = [{ section: 'image', name: 'Cursos', count: 1 }, { section: 'image', name: 'Vacía', count: 0 }];
    const empty = mediaPage({ media, folders: saved, section: 'image', filters: { folder: 'Vacía' } });
    assert.match(empty, /<div class="adm-folder-bar"><h2>Carpeta «Vacía»<\/h2>/);
    assert.match(empty, /data-folder-add>Agregar imágenes a esta carpeta<\/button>/);
    assert.match(empty, /<button class="adm-btn danger sm" type="button" data-folder-delete="Vacía"[^>]*>Borrar carpeta<\/button>/);
    assert.match(empty, /La carpeta «Vacía» está vacía/);
    assert.match(mediaPage({ media, folders: [], section: 'logo', filters: { folder: 'Marca' } }), /Agregar logos a esta carpeta/);

    // En cada tarjeta, la lista de carpetas con la suya elegida y «+ Nueva carpeta…». Ya no hay que escribir.
    const page = mediaPage({ media, folders: saved, section: 'image' });
    const bosque = page.split('data-key="images/bosque.jpg"')[1].split('</li>')[0];
    assert.match(bosque, /<select data-move aria-label="Carpeta de «Bosque»">/);
    assert.match(bosque, /<option value="" >Sin carpeta<\/option>/);
    assert.match(bosque, /<option value="Cursos" selected>Cursos<\/option>/);
    assert.match(bosque, /<option value="Vacía" >Vacía<\/option>/, 'también las carpetas vacías');
    assert.ok(bosque.includes(`<option value="${NEW_FOLDER}">+ Nueva carpeta…</option>`));
    assert.doesNotMatch(bosque, /data-move>Mover|type="text"/);
    const suelta = page.split('data-key="images/suelta.jpg"')[1].split('</li>')[0];
    assert.match(suelta, /<option value="" selected>Sin carpeta/);

    // «Agregar a esta carpeta»: las imágenes de otras carpetas o sin carpeta, para marcar varias.
    const add = addToFolderForm('image', 'Cursos', media);
    assert.match(add, /<h2>Agregar imágenes a «Cursos»<\/h2>/);
    assert.deepEqual([...add.matchAll(/name="keys" value="([^"]+)"/g)].map(([, key]) => key), ['images/arbol.jpg', 'images/suelta.jpg']);
    assert.match(add, /En «Árboles»/);
    assert.match(add, /<small>Sin carpeta<\/small>/);
    assert.match(add, /type="submit">Agregar a la carpeta/);
    assert.doesNotMatch(add, /logos\/|videos\//, 'solo imágenes');
    const full = addToFolderForm('logo', 'Marca', media);
    assert.match(full, /Todos los logos ya están en esta carpeta/);
    assert.doesNotMatch(full, /type="submit"/);

    // Carpeta nueva desde la lista de un archivo: avisa que se moverá ahí.
    assert.match(folderForm('image', media[2]), /«Suelta» se moverá a esta carpeta/);
    assert.match(folderForm('logo'), /Por ejemplo «Aliados»/);
    assert.match(folderForm('image'), /type="submit">Crear carpeta/);
});

test('selectores: miniatura de la portada, logos como ícono y «Subir nueva» sin viajar con el formulario', () => {
    const image = imagePicker('image', 'Imagen', ['field', 'forest'], 'forest');
    assert.match(image, /<option value="forest" data-src="\.\/media\/480\/forest\.webp" selected>Selva con neblina/);
    assert.match(image, /<img src="\.\/media\/480\/forest\.webp"/, 'la copia liviana');
    assert.match(image, /Subir nueva<input type="file"[^>]*data-picker-upload/);
    assert.doesNotMatch(image.split('data-picker-upload')[0].split('<label class="adm-btn').pop(), /name=/);
    const logos = [{ value: 'logo:solara.png', label: 'solara.png', src: './media/logos/solara.png' }];
    const icon = iconPicker('logo:solara.png', logos);
    assert.match(icon, /<optgroup label="Formas">.*Carpa.*<\/optgroup><optgroup label="Logos"><option value="logo:solara.png" data-src="\.\/media\/logos\/solara\.png" selected>/s);
    assert.match(iconPicker('tent', logos), /<option value="tent"  selected>Carpa/);
    assert.match(iconPicker('tent', logos), /adm-picker-preview is-logo" hidden/, 'las formas no tienen miniatura');
    const form = schoolForm({ id: 'campo', topic: 'campo', title_es: 'Campo', image: 'field', shape: 'logo:solara.png', position: 0 }, ['field'], logos);
    assert.match(form, /name="shape"/);
    assert.match(form, /name="image"/);
    assert.equal(iconPicker(evil, [{ value: evil, label: evil, src: evil }]).includes('<img src=x'), false);
});

test('selectores: nombre del archivo subido sin tildes ni espacios, y sin pisar otro', () => {
    assert.equal(uploadName('Logo Solara (1).PNG'), 'logo-solara-1');
    assert.equal(uploadName('Árbol del río.jpg', ['arbol-del-rio']), 'arbol-del-rio-2');
    assert.equal(uploadName('a.png'), 'a-1');
    assert.equal(uploadName('###.png'), 'archivo');
});

test('archivos: «Reemplazar» en cada imagen o logo; los videos llevan a su clase', () => {
    const logos = mediaPage({ media, section: 'logo' });
    // El campo de archivo se puede alcanzar con el tabulador (no lleva «hidden») y dice qué archivo cambia.
    assert.match(logos, /Reemplazar<input type="file" class="sr-only" accept="image\/png,image\/webp,image\/jpeg" data-replace aria-label="Reemplazar «Solara»">/);
    const videos = mediaPage({ media: [{ ...media[4], course_id: 'campo' }], section: 'video' });
    assert.match(videos, /href="#\/cursos\/campo\?seccion=clases">Cambiar en la clase/);
});

test('archivos: lo que viene con el sitio no se borra; si se reemplazó, puede volver a la versión original', () => {
    const card = (extra) => mediaPage({ media: [{ ...media[0], ...extra }], section: media[0].section });
    assert.match(card({}), /data-delete>Borrar/, 'lo subido por el equipo se borra');
    const original = card({ site: true, replaced: false });
    assert.match(original, /disabled>Borrar<\/button>/, 'el botón sigue ahí, desactivado');
    assert.match(original, /Viene con el sitio: se cambia con «Reemplazar»/);
    assert.doesNotMatch(original, /data-delete|data-restore/);
    const replaced = card({ site: true, replaced: true });
    assert.match(replaced, /data-restore>Volver a la original/);
    assert.doesNotMatch(replaced, /data-delete/);
    assert.match(mediaPage({ media: [{ ...media.find((item) => item.section === 'logo'), site: true, replaced: true }], section: 'logo' }), /data-restore>Volver al original/);
});

test('portada: el selector ofrece también los logos', () => {
    const html = imagePicker('image', 'Imagen', ['field'], 'solara', { logos: [{ name: 'solara', src: './media/logos/solara.png' }] });
    assert.match(html, /<optgroup label="Imágenes"><option value="field"/);
    assert.match(html, /<optgroup label="Logos"><option value="solara" data-src="\.\/media\/logos\/solara\.png" selected>/);
});
