// Controlador de «Imágenes, videos y logos»: filtros en la dirección, subir, carpetas (crear, borrar
// y agregar varios archivos de una vez), mover cada archivo desde su lista de carpetas, copiar el
// enlace y borrar.
import { refresh, sessionEnded } from '../core/events.js';
import { toast, fail, busy, dialog, confirmAction, startList, bindFilters, bindRowMenus } from '../core/ui.js';
import { photoWidth, smallPhotoText } from '../core/photo-file.js';
import { Media } from '../models/catalog.js';
import { mediaPage, mediaHref, mediaName, restoreLabel, foldersOf, uploadForm, folderForm, addToFolderForm, uploadName, NEW_FOLDER } from '../views/media.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Mismas reglas que el servidor para el nombre de una carpeta (avisa antes de enviar).
const FOLDER = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u;
const fieldError = (message, field) => Object.assign(new Error(message), { details: { field } });
function folderNameOf(value, field) {
    const name = String(value ?? '').trim().replace(/\s+/g, ' ');
    if (!name) throw fieldError('Escribe el nombre de la carpeta.', field);
    if (name.length > 40 || !FOLDER.test(name)) throw fieldError('La carpeta solo admite letras, números, espacios y guiones (hasta 40), y debe empezar con letra o número.', field);
    return name;
}

// #/archivos (imágenes), #/archivos?tipo=videos y #/archivos?tipo=logos.
const SECTION_OF = { videos: 'video', logos: 'logo' };
export const index = ({ el, query }) => show(el, SECTION_OF[query.get('tipo')] ?? 'image', query);

async function show(el, section, query) {
    startList(el, 'Imágenes, videos y logos');
    const { media, folders: saved = [], hidden } = await Media.library();
    const filters = { folder: query.get('carpeta') ?? '', q: query.get('q') ?? '', sort: query.get('orden') || 'recientes', use: query.get('uso') ?? '', origin: query.get('origen') ?? '' };
    el.innerHTML = mediaPage({ media, folders: saved, section, filters, hidden });
    bindRowMenus(el);
    const folders = foldersOf(media, section, saved);
    const many = section === 'logo' ? 'logos' : 'imágenes';

    // «+ Nueva carpeta» (o «+ Nueva carpeta…» en la lista de un archivo, que además lo mueve ahí).
    const newFolder = (item = null) => dialog(folderForm(section, item), {
        onSubmit: async (values) => {
            const name = folderNameOf(values.name, 'name');
            await Media.createFolder(section, name);
            if (item) {
                await Media.move(item.key, name);
                toast(`Carpeta «${name}» creada y «${mediaName(item)}» movido ahí.`);
                return refresh();
            }
            toast(`Carpeta «${name}» creada. Agrega ${many} con «Agregar ${many} a esta carpeta».`);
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
            const files = !count ? ' Está vacía.' : count === 1 ? ' Su archivo no se borra: queda en «Sin carpeta».' : ` Sus ${count} archivos no se borran: quedan en «Sin carpeta».`;
            if (!await confirmAction(`Se borrará la carpeta «${name}».${files}`, { label: 'Borrar carpeta', title: '¿Borrar la carpeta?' })) return;
            await busy(remove, async () => {
                await Media.deleteFolder(section, name);
                toast(`Carpeta «${name}» borrada.`);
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
                    if (!keys.length) throw new Error(`Marca al menos ${section === 'logo' ? 'uno de los logos' : 'una de las imágenes'}.`);
                    await Media.move(keys, folder);
                    toast(keys.length === 1 ? `Se agregó 1 archivo a «${folder}».` : `Se agregaron ${keys.length} archivos a «${folder}».`);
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
            if (!SLUG.test(name)) throw Object.assign(new Error('El nombre solo admite minúsculas, números y guiones.'), { details: { field: 'name' } });
            if (!file) throw Object.assign(new Error('Elige un archivo.'), { details: { field: 'file' } });
            const folder = values.folder === NEW_FOLDER ? folderNameOf(values.new_folder, 'new_folder') : values.folder;
            if (section === 'logo') await Media.uploadLogo(name, file, folder);
            else await Media.uploadImage(name, file, folder);
            toast(section === 'logo' ? 'Logo subido.' : 'Imagen subida.');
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
            toast(folder ? `«${mediaName(item)}» ahora está en «${folder}».` : `«${mediaName(item)}» quedó sin carpeta.`);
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
        if (small && !await confirmAction(small, { label: 'Subir de todas formas', danger: false, title: 'La foto es pequeña' })) { input.value = ''; return; }
        input.disabled = true;
        try {
            if (item.section === 'logo') await Media.uploadLogo(name, file, item.folder);
            else await Media.uploadImage(name, file, item.folder);
            toast(`«${mediaName(item)}» se reemplazó. El sitio ya muestra la nueva versión.`);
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
            try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast(`Enlace: ${link}`); }
            return;
        }
        if (button.matches('[data-restore]')) {
            if (!await confirmAction(`Se quitará tu versión de «${mediaName(item)}» y todas las páginas volverán a mostrar ${section === 'logo' ? 'el logo' : 'la imagen'} original del sitio.`, { label: restoreLabel(item), title: '¿Volver a la original?' })) return;
            await busy(button, async () => { await Media.restore(key); toast(section === 'logo' ? 'Volvió el logo original.' : 'Volvió la imagen original.'); refresh(); });
            return;
        }
        if (button.matches('[data-delete]') && await confirmAction(`Se borrará «${mediaName(item)}». Si una página lo usa, dejará de verse.`, { label: 'Borrar', title: '¿Borrar este archivo?' })) {
            await busy(button, async () => { await Media.remove(key); toast(section === 'logo' ? 'Logo borrado.' : 'Imagen borrada.'); refresh(); });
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
            status.textContent = `Subiendo «${file.name}»…`;
            try {
                const small = isLogo ? '' : smallPhotoText(await photoWidth(file));
                const saved = isLogo ? await Media.uploadLogo(name, file) : await Media.uploadImage(name, file);
                const value = isLogo ? `logo:${saved.key.slice(6)}` : saved.name;
                const option = Object.assign(document.createElement('option'), { value, textContent: isLogo ? saved.key.slice(6) : saved.name });
                option.dataset.src = `.${saved.url}`;
                (select.querySelector(`optgroup[label="${isLogo ? 'Logos' : 'Imágenes'}"]`) ?? select).append(option);
                select.value = value;
                show();
                status.textContent = `Listo: «${option.textContent}» quedó elegido. Guarda el formulario para usarlo.${small ? ` ${small}` : ''}`;
            } catch (error) {
                status.textContent = error?.message ?? 'No se pudo subir el archivo.';
                if (error?.status === 401) sessionEnded();
            } finally {
                input.disabled = false;
                input.value = '';
            }
        });
    }
}
