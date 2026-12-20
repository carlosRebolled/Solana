// Controlador de «Imágenes y videos» y «Logos»: filtros en la dirección, subir, mover de carpeta,
// copiar el enlace y borrar.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, confirmAction, formData } from '../core/ui.js';
import { Media } from '../models/catalog.js';
import { mediaPage, mediaHref, mediaName, foldersOf, uploadForm, moveForm, uploadName } from '../views/media.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// #/archivos (imágenes), #/archivos?tipo=videos y #/archivos?tipo=logos.
const SECTION_OF = { videos: 'video', logos: 'logo' };
export const index = ({ el, query }) => show(el, SECTION_OF[query.get('tipo')] ?? 'image', query);

async function show(el, section, query) {
    const media = await Media.all();
    const filters = { folder: query.get('carpeta') ?? '', q: query.get('q') ?? '', sort: query.get('orden') ?? 'recientes' };
    el.innerHTML = mediaPage({ media, section, filters });
    const folders = foldersOf(media, section);

    el.querySelector('#media-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = mediaHref(section, { folder: filters.folder, q: values.q.trim(), sort: values.orden });
    });
    el.querySelector('#media-search [name="orden"]').addEventListener('change', (event) => event.target.form.requestSubmit());

    el.querySelector('#media-upload')?.addEventListener('click', () => dialog(uploadForm(section, folders, filters.folder), {
        onSubmit: async (values, form) => {
            const file = form.elements.file.files[0];
            const name = values.name.trim();
            // Revisión rápida para avisar antes de subir; el servidor vuelve a revisar todo.
            if (!SLUG.test(name)) throw Object.assign(new Error('El nombre solo admite minúsculas, números y guiones.'), { details: { field: 'name' } });
            if (!file) throw Object.assign(new Error('Elige un archivo.'), { details: { field: 'file' } });
            const folder = values.folder.trim();
            if (section === 'logo') await Media.uploadLogo(name, file, folder);
            else await Media.uploadImage(name, file, folder);
            toast(section === 'logo' ? 'Logo subido.' : 'Imagen subida.');
            refresh();
        }
    }));

    // «Reemplazar»: sube otro archivo con el mismo nombre y carpeta. El sitio lo muestra en todas sus páginas.
    el.querySelector('#media-list')?.addEventListener('change', async (event) => {
        const input = event.target.closest('[data-replace]');
        const file = input?.files?.[0];
        if (!file) return;
        const item = media.find((entry) => entry.key === input.closest('[data-key]').dataset.key);
        const name = item.key.split('/').pop().replace(/\.[^.]+$/, '');
        input.disabled = true;
        try {
            if (item.section === 'logo') await Media.uploadLogo(name, file, item.folder);
            else await Media.uploadImage(name, file, item.folder);
            toast(`«${mediaName(item)}» se reemplazó. El sitio ya muestra la nueva versión.`);
            refresh();
        } catch (error) {
            input.disabled = false;
            input.value = '';
            toast(error?.message ?? 'No se pudo reemplazar.', true);
        }
    });

    el.querySelector('#media-list')?.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const key = button?.closest('[data-key]')?.dataset.key;
        if (!key) return;
        const item = media.find((entry) => entry.key === key);
        if (button.matches('[data-move]')) {
            return dialog(moveForm(item, folders), {
                onSubmit: async (values) => {
                    const folder = values.folder.trim();
                    await Media.move(key, folder);
                    toast(folder ? `Movido a «${folder}».` : 'Quedó sin carpeta.');
                    refresh();
                }
            });
        }
        if (button.matches('[data-copy]')) {
            const link = new URL(`.${item.url}`, location.href).href;
            try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast(`Enlace: ${link}`); }
            return;
        }
        if (button.matches('[data-delete]') && await confirmAction(`Se borrará «${mediaName(item)}». Si una página lo usa, dejará de verse.`, { label: 'Borrar' })) {
            await busy(button, async () => { await Media.remove(key); toast(section === 'logo' ? 'Logo borrado.' : 'Imagen borrada.'); refresh(); });
        }
    });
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
                const saved = isLogo ? await Media.uploadLogo(name, file) : await Media.uploadImage(name, file);
                const value = isLogo ? `logo:${saved.key.slice(6)}` : saved.name;
                const option = Object.assign(document.createElement('option'), { value, textContent: isLogo ? saved.key.slice(6) : saved.name });
                option.dataset.src = `.${saved.url}`;
                (select.querySelector(`optgroup[label="${isLogo ? 'Logos' : 'Imágenes'}"]`) ?? select).append(option);
                select.value = value;
                show();
                status.textContent = `Listo: «${option.textContent}» quedó elegido. Guarda el formulario para usarlo.`;
            } catch (error) {
                status.textContent = error?.message ?? 'No se pudo subir el archivo.';
            } finally {
                input.disabled = false;
                input.value = '';
            }
        });
    }
}
