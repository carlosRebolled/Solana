// Controlador de «Imágenes, videos y logos»: filtros en la dirección, subir, carpetas (crear, borrar
// y agregar varios archivos de una vez), mover cada archivo desde su lista de carpetas, copiar el
// enlace y borrar.
import { refresh, sessionEnded } from '../core/events.js';
import { toast, fail, busy, dialog, confirmAction, startList, bindFilters, bindRowMenus } from '../core/ui.js';
import { photoWidth, smallPhotoText } from '../core/photo-file.js';
import { folderLabel, folderNames } from '../core/site-media.js';
import { tr } from '../core/language.js';
import { Media } from '../models/catalog.js';
import { mediaPage, mediaHref, mediaName, restoreLabel, foldersOf, uploadForm, folderForm, addToFolderForm, uploadName, NEW_FOLDER, PICKER_GROUPS } from '../views/media.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Mismas reglas que el servidor para el nombre de una carpeta (avisa antes de enviar).
const FOLDER = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u;
const fieldError = (message, field) => Object.assign(new Error(message), { details: { field } });
function folderNameOf(value, field) {
    const name = String(value ?? '').trim().replace(/\s+/g, ' ');
    if (!name) throw fieldError(tr('Escribe el nombre de la carpeta.', 'Enter the folder name.'), field);
    if (name.length > 40 || !FOLDER.test(name)) throw fieldError(tr('La carpeta solo admite letras, números, espacios y guiones (hasta 40), y debe empezar con letra o número.', 'Folder names can only have letters, numbers, spaces and hyphens (up to 40 characters), and must start with a letter or number.'), field);
    return name;
}

// La carpeta que ya se lee con ese nombre, si hay una. Las del sitio cuentan en los dos idiomas: cada quien ve el panel en el suyo.
const sameFolder = (folders, name) => folders.find((folder) => folderNames(folder.name).some((text) => text.toLowerCase() === name.toLowerCase()));

// #/archivos (imágenes), #/archivos?tipo=videos y #/archivos?tipo=logos.
const SECTION_OF = { videos: 'video', logos: 'logo' };
export const index = ({ el, query }) => show(el, SECTION_OF[query.get('tipo')] ?? 'image', query);

async function show(el, section, query) {
    startList(el, tr('Imágenes, videos y logos', 'Images, videos and logos'));
    const { media, folders: saved = [], hidden } = await Media.library();
    const filters = { folder: query.get('carpeta') ?? '', q: query.get('q') ?? '', sort: query.get('orden') || 'recientes', use: query.get('uso') ?? '', origin: query.get('origen') ?? '' };
    el.innerHTML = mediaPage({ media, folders: saved, section, filters, hidden });
    bindRowMenus(el);
    const folders = foldersOf(media, section, saved);
    const many = section === 'logo' ? 'logos' : tr('imágenes', 'images');

    // «+ Nueva carpeta» (o «+ Nueva carpeta…» en la lista de un archivo, que además lo mueve ahí).
    const newFolder = (item = null) => dialog(folderForm(section, item), {
        onSubmit: async (values) => {
            const name = folderNameOf(values.name, 'name');
            const taken = sameFolder(folders, name);
            if (taken) throw fieldError(tr(`Ya hay una carpeta «${folderLabel(taken.name)}».`, `There is already a folder called “${folderLabel(taken.name)}”.`), 'name');
            await Media.createFolder(section, name);
            if (item) {
                await Media.move(item.key, name);
                toast(tr(`Carpeta «${name}» creada y «${mediaName(item)}» movido ahí.`, `Folder “${name}” created and “${mediaName(item)}” moved to it.`));
                return refresh();
            }
            toast(tr(`Carpeta «${name}» creada. Agrega ${many} con «Agregar ${many} a esta carpeta».`, `Folder “${name}” created. Use “Add ${many} to this folder” to fill it.`));
            location.hash = mediaHref(section, { folder: name });
        }
    });

    // Carpetas: crear, borrar (desde la columna o la barra de la carpeta abierta) y agregar varios de una vez.
    el.addEventListener('click', async (event) => {
        if (event.target.closest('[data-folder-new]')) return newFolder();
        const remove = event.target.closest('[data-folder-delete]');
        if (remove) {
            const name = remove.dataset.folderDelete;
            const count = folders.find((folder) => folder.name === name)?.count ?? 0;
            const files = !count ? tr(' Está vacía.', ' It is empty.') : count === 1 ? tr(' Su archivo no se borra: queda en «Sin carpeta».', ' Its file is not deleted: it moves to “No folder”.')
                : tr(` Sus ${count} archivos no se borran: quedan en «Sin carpeta».`, ` Its ${count} files are not deleted: they move to “No folder”.`);
            if (!await confirmAction(`${tr(`Se borrará la carpeta «${folderLabel(name)}».`, `The folder “${folderLabel(name)}” will be deleted.`)}${files}`, { label: tr('Borrar carpeta', 'Delete folder'), title: tr('¿Borrar la carpeta?', 'Delete the folder?') })) return;
            await busy(remove, async () => {
                await Media.deleteFolder(section, name);
                toast(tr(`Carpeta «${name}» borrada.`, `Folder “${name}” deleted.`));
                if (filters.folder === name) location.hash = mediaHref(section, { ...filters, folder: '' });
                else refresh();
            });
            return;
        }
        if (event.target.closest('[data-folder-add]')) {
            const folder = filters.folder;
            dialog(addToFolderForm(section, folder, media), {
                wide: true,
                onSubmit: async (values, form) => {
                    const keys = [...form.querySelectorAll('[name="keys"]:checked')].map((input) => input.value);
                    if (!keys.length) throw new Error(section === 'logo' ? tr('Marca al menos uno de los logos.', 'Select at least one logo.') : tr('Marca al menos una de las imágenes.', 'Select at least one image.'));
                    await Media.move(keys, folder);
                    toast(keys.length === 1 ? tr(`Se agregó 1 archivo a «${folderLabel(folder)}».`, `1 file was added to “${folderLabel(folder)}”.`) : tr(`Se agregaron ${keys.length} archivos a «${folderLabel(folder)}».`, `${keys.length} files were added to “${folderLabel(folder)}”.`));
                    refresh();
                }
            });
        }
    });

    el.querySelector('#media-upload')?.addEventListener('click', () => {
        const box = dialog(uploadForm(section, folders, filters.folder), {
        onSubmit: async (values, form) => {
            const file = form.elements.file.files[0];
            const name = values.name.trim();
            // Revisión rápida para avisar antes de subir; el servidor vuelve a revisar todo.
            if (!SLUG.test(name)) throw Object.assign(new Error(tr('El nombre solo admite minúsculas, números y guiones.', 'The name can only have lowercase letters, numbers and hyphens.')), { details: { field: 'name' } });
            if (!file) throw Object.assign(new Error(tr('Elige un archivo.', 'Choose a file.')), { details: { field: 'file' } });
            const typed = values.folder === NEW_FOLDER ? folderNameOf(values.new_folder, 'new_folder') : '';
            const folder = typed ? sameFolder(folders, typed)?.name ?? typed : values.folder;
            if (section === 'logo') await Media.uploadLogo(name, file, folder);
            else await Media.uploadImage(name, file, folder);
            toast(section === 'logo' ? tr('Logo subido.', 'Logo uploaded.') : tr('Imagen subida.', 'Image uploaded.'));
            refresh();
        }
        });
        // «+ Nueva carpeta…» muestra el campo para escribir su nombre.
        const choice = box.querySelector('[data-folder-choice]');
        const extra = box.querySelector('[data-new-folder-box]');
        choice.addEventListener('change', () => {
            extra.hidden = choice.value !== NEW_FOLDER;
            if (!extra.hidden) extra.querySelector('input').focus();
        });
        // Si la foto es chica para verse en grande, se dice al elegirla. Igual se puede subir.
        const chosen = box.querySelector('[name="file"]');
        if (section === 'image') chosen.addEventListener('change', async () => {
            const [file] = chosen.files;
            const text = file ? smallPhotoText(await photoWidth(file)) : '';
            if (chosen.files[0] === file) box.querySelector('[data-photo-note]').textContent = text;
        });
    });

    // Lista de carpetas de cada archivo: al cambiarla se mueve en el momento.
    el.querySelector('#media-list')?.addEventListener('change', async (event) => {
        const select = event.target.closest('[data-move]');
        if (!select) return;
        const item = media.find((entry) => entry.key === select.closest('[data-key]').dataset.key);
        if (select.value === NEW_FOLDER) {
            select.value = item.folder;
            return newFolder(item);
        }
        const folder = select.value;
        select.disabled = true;
        try {
            await Media.move(item.key, folder);
            toast(folder ? tr(`«${mediaName(item)}» ahora está en «${folderLabel(folder)}».`, `“${mediaName(item)}” is now in “${folderLabel(folder)}”.`) : tr(`«${mediaName(item)}» quedó sin carpeta.`, `“${mediaName(item)}” is no longer in a folder.`));
            refresh();
        } catch (error) {
            select.disabled = false;
            select.value = item.folder;
            fail(error);
        }
    });

    // «Reemplazar»: sube otro archivo con el mismo nombre y carpeta. El sitio lo muestra en todas sus páginas.
    el.querySelector('#media-list')?.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-replace]');
        const file = input?.files?.[0];
        if (!file) return;
        const item = media.find((entry) => entry.key === input.closest('[data-key]').dataset.key);
        const name = item.key.split('/').pop().replace(/\.[^.]+$/, '');
        const small = item.section === 'image' ? smallPhotoText(await photoWidth(file)) : '';
        if (small && !await confirmAction(small, { label: tr('Subir de todas formas', 'Upload anyway'), danger: false, title: tr('La foto es pequeña', 'The photo is small') })) { input.value = ''; return; }
        input.disabled = true;
        try {
            if (item.section === 'logo') await Media.uploadLogo(name, file, item.folder);
            else await Media.uploadImage(name, file, item.folder);
            toast(tr(`«${mediaName(item)}» se reemplazó. El sitio ya muestra la nueva versión.`, `“${mediaName(item)}” was replaced. The site now shows the new version.`));
            refresh();
        } catch (error) {
            input.disabled = false;
            input.value = '';
            fail(error);
        }
    });

    el.querySelector('#media-list')?.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const key = button?.closest('[data-key]')?.dataset.key;
        if (!key) return;
        const item = media.find((entry) => entry.key === key);
        if (button.matches('[data-copy]')) {
            const link = new URL(`.${item.url}`, location.href).href;
            try { await navigator.clipboard.writeText(link); toast(tr('Enlace copiado.', 'Link copied.')); } catch { toast(tr(`Enlace: ${link}`, `Link: ${link}`)); }
            return;
        }
        if (button.matches('[data-restore]')) {
            if (!await confirmAction(tr(`Se quitará tu versión de «${mediaName(item)}» y todas las páginas volverán a mostrar ${section === 'logo' ? 'el logo' : 'la imagen'} original del sitio.`, `Your version of “${mediaName(item)}” will be removed and every page will show the site’s original ${section === 'logo' ? 'logo' : 'image'} again.`), { label: restoreLabel(item), title: tr('¿Volver a la original?', 'Restore the original?') })) return;
            await busy(button, async () => { await Media.restore(key); toast(section === 'logo' ? tr('Volvió el logo original.', 'The original logo is back.') : tr('Volvió la imagen original.', 'The original image is back.')); refresh(); });
            return;
        }
        if (button.matches('[data-delete]') && await confirmAction(tr(`Se borrará «${mediaName(item)}». Si una página lo usa, dejará de verse.`, `“${mediaName(item)}” will be deleted. Any page that uses it will stop showing it.`), { label: tr('Borrar', 'Delete'), title: tr('¿Borrar este archivo?', 'Delete this file?') })) {
            await busy(button, async () => { await Media.remove(key); toast(section === 'logo' ? tr('Logo borrado.', 'Logo deleted.') : tr('Imagen borrada.', 'Image deleted.')); refresh(); });
        }
    });
    bindFilters(el, 'archivos');
}

// Selectores con miniatura (views/media.js → imagePicker, iconPicker): al cambiar se actualiza la
// vista previa; «Subir nueva» sube el archivo ahí mismo, lo agrega a la lista y lo deja elegido.
export function bindPickers(root) {
    for (const box of root.querySelectorAll('[data-picker]')) {
        const select = box.querySelector('select');
        const preview = box.querySelector('.adm-picker-preview');
        const status = box.querySelector('[data-picker-status]');
        const show = () => {
            const src = select.selectedOptions[0]?.dataset.src;
            preview.hidden = !src;
            if (src) preview.querySelector('img').src = src;
        };
        select.addEventListener('change', show);
        box.querySelector('[data-picker-upload]').addEventListener('change', async (event) => {
            const input = event.target;
            const file = input.files[0];
            if (!file) return;
            const isLogo = box.dataset.picker === 'logo';
            const taken = [...select.options].map((option) => (isLogo ? option.value.replace(/^logo:/, '').replace(/\.[^.]+$/, '') : option.value));
            const name = uploadName(file.name, taken);
            input.disabled = true;
            status.textContent = tr(`Subiendo «${file.name}»…`, `Uploading “${file.name}”…`);
            try {
                const small = isLogo ? '' : smallPhotoText(await photoWidth(file));
                const saved = isLogo ? await Media.uploadLogo(name, file) : await Media.uploadImage(name, file);
                const value = isLogo ? `logo:${saved.key.slice(6)}` : saved.name;
                const option = Object.assign(document.createElement('option'), { value, textContent: isLogo ? saved.key.slice(6) : saved.name });
                option.dataset.src = `.${saved.url}`;
                (select.querySelector(`optgroup[label="${isLogo ? PICKER_GROUPS.logo : PICKER_GROUPS.image}"]`) ?? select).append(option);
                select.value = value;
                show();
                select.dispatchEvent(new Event('change', { bubbles: true })); // la vista previa y el borrador lo siguen
                status.textContent = `${tr(`Listo: «${option.textContent}» quedó elegido. Guarda el formulario para usarlo.`, `Done: “${option.textContent}” is selected. Save the form to use it.`)}${small ? ` ${small}` : ''}`;
            } catch (error) {
                status.textContent = error?.message ?? tr('No se pudo subir el archivo.', 'The file could not be uploaded.');
                if (error?.status === 401) sessionEnded();
            } finally {
                input.disabled = false;
                input.value = '';
            }
        });
    }
    return root;
}
