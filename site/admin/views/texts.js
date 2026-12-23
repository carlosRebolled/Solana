// Vistas de «Textos del sitio».
import { esc } from '../core/format.js';
import { field, head, listSearch } from '../core/html.js';
import { PAGES } from '../models/texts.js';

const NAMES = Object.fromEntries(PAGES);
const where = (pages) => (pages.length === PAGES.length ? 'Todas las páginas' : pages.length > 3 ? `${NAMES[pages[0]]} y ${pages.length - 1} páginas más` : pages.map((page) => NAMES[page]).join(', '));

const row = (item, index) => `<tr data-index="${index}"><td data-label="Texto"><strong>${esc(item.change?.es ?? item.es)}</strong><br><span class="adm-muted adm-small" lang="en">${esc(item.change?.en ?? item.key)}</span></td>
    <td data-label="Dónde se ve">${esc(where(item.pages))}${item.soon ? '<br><span class="adm-muted adm-small">Mientras PayPal no esté activo</span>' : ''}</td>
    <td data-label="Estado">${item.change ? '<span class="adm-badge ok">Cambiado</span>' : '<span class="adm-muted">Original</span>'}</td>
    <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="Editar: ${esc(item.es)}">Editar</button></div></td></tr>`;

// `page`: página elegida; «cambiados» = solo lo que ya no es el original.
export function textsPage({ items, page = 'index', demo = false }) {
    const shown = items.map((item, index) => [item, index]).filter(([item]) => (page === 'cambiados' ? item.change : item.pages.includes(page)))
        // Primero lo propio de la página; el menú y el pie, que se repiten en casi todas, al final.
        .sort(([a], [b]) => (a.pages.length > 3) - (b.pages.length > 3));
    const option = ([id, label]) => `<option value="${id}"${id === page ? ' selected' : ''}>${esc(label)}</option>`;
    return `${head('Textos del sitio', demo ? 'Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.' : 'Títulos, botones, explicaciones y preguntas frecuentes. Lo que cambies se ve en el sitio en menos de un minuto.')}
        <div class="adm-toolbar"><label class="adm-field"><span>Página</span><select id="texts-page">${[...PAGES, ['cambiados', 'Solo los que cambié']].map(option).join('')}</select></label></div>
        ${listSearch('Buscar un texto', shown.length)}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Texto</th><th>Dónde se ve</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
        ${shown.map(([item, index]) => row(item, index)).join('') || '<tr><td colspan="4" class="adm-empty">Todavía no has cambiado ningún texto.</td></tr>'}</tbody></table></div>
        <p class="adm-muted adm-small">Los cursos, los artículos del blog y los datos de contacto se cambian en sus propias secciones. Las páginas de privacidad y condiciones no se editan aquí porque la gente las acepta por versión.</p>`;
}

export const textForm = (item) => `<form novalidate><h2>Editar texto</h2>
    <p class="adm-muted adm-small">Se ve en: ${esc(item.pages.map((page) => NAMES[page]).join(', '))}.${item.soon ? ' Es el texto que sale mientras PayPal no esté activo.' : ''}</p>
    <div class="adm-form">${field('es', 'Español', item.change?.es ?? item.es, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" autofocus' })}
    ${field('en', 'Inglés', item.change?.en ?? item.key, { type: 'textarea', required: true, wide: true, attrs: 'maxlength="1000" rows="4" lang="en"' })}</div>
    ${item.change ? `<p class="adm-muted adm-small">Original: ${esc(item.es)} / <span lang="en">${esc(item.key)}</span></p>` : ''}
    <p class="adm-error" role="alert"></p><div class="adm-form-foot">${item.change ? '<button class="adm-btn ghost" type="button" data-original>Volver al original</button>' : ''}<button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Guardar</button></div></form>`;
