// Controlador de imágenes y videos subidos.
import { refresh } from '../core/events.js';
import { toast, busy, confirmAction } from '../core/ui.js';
import { Media } from '../models/catalog.js';
import { mediaPage } from '../views/media.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export async function index({ el }) {
    el.innerHTML = mediaPage({ media: await Media.all() });

    el.querySelector('#image-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const file = form.elements.file.files[0];
        const name = form.elements.name.value.trim();
        // Revisión rápida para avisar antes de subir; el servidor vuelve a revisar todo.
        if (!SLUG.test(name)) { form.elements.name.setAttribute('aria-invalid', 'true'); return toast('El nombre solo admite minúsculas, números y guiones.', true); }
        if (!file) return toast('Elige un archivo.', true);
        await busy(form.querySelector('[type="submit"]'), async () => { await Media.uploadImage(name, file); toast('Imagen subida.'); refresh(); });
    });

    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const key = button.closest('[data-key]').dataset.key;
        if (await confirmAction(`Se borrará ${key}.`)) await busy(button, async () => { await Media.removeImage(key); toast('Imagen borrada.'); refresh(); });
    });
}
