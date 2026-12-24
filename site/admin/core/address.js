// La dirección de algo nuevo (curso, artículo, escuela, ruta) sale sola del título mientras se escribe, y se puede cambiar antes de
// guardar. En cuanto la persona escribe la suya, ya no se toca. Los campos llevan `data-from-title` (addressField en core/html.js).
import { slugify } from '../../js/slug.js';

// La misma cuenta que hace el servidor si el campo va vacío (identifier en server/src/requests/catalog.js).
export const addressOf = (title) => slugify(String(title ?? '')).slice(0, 60).replace(/-$/, '');

export function bindAddress(form) {
    const inputs = [...form.querySelectorAll('[data-from-title]')];
    if (!inputs.length) return;
    const { title_en: english, title_es: spanish } = form.elements;
    const current = () => addressOf(english.value.trim() || spanish?.value);
    const own = new Set();
    for (const input of inputs) input.addEventListener('input', () => { if (input.value && input.value !== current()) own.add(input); else own.delete(input); });
    const follow = () => { for (const input of inputs) if (!own.has(input)) input.value = current(); };
    english.addEventListener('input', follow);
    spanish?.addEventListener('input', follow);
}
