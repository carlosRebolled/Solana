// Vista de imágenes y videos subidos.
import { esc, day, fileSize } from '../core/format.js';
import { field, head, empty, slugAttrs } from '../core/html.js';

export const mediaPage = ({ media }) => `${head('Imágenes y videos', 'Las imágenes sirven de portada para cursos y escuelas. Los videos se suben desde cada clase.')}
    <section class="adm-card"><h2>Subir imagen</h2><form id="image-form" class="adm-form" novalidate>
        ${field('name', 'Nombre', '', { required: true, attrs: slugAttrs, help: 'Minúsculas y guiones, por ejemplo «bosque-nuboso». Si ya existe se reemplaza.' })}
        <label class="adm-field"><span>Archivo</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp" required><small>JPG, PNG o WebP de hasta 8 MB. Recomendado 1120 × 640 px.</small></label>
        <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Subir imagen</button></div></form></section>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">Vista</span></th><th>Archivo</th><th>Tipo</th><th class="num">Tamaño</th><th>Subido</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${media.length ? media.map((item) => `<tr data-key="${esc(item.key)}"><td data-label="Vista">${item.kind === 'image' ? `<img src="./media/${esc(item.key.slice(7))}" alt="">` : '🎬'}</td>
        <td data-label="Archivo">${esc(item.key)}${item.original_name ? `<br><span class="adm-muted adm-small">${esc(item.original_name)}</span>` : ''}</td><td data-label="Tipo">${item.kind === 'image' ? 'Imagen' : 'Video'}</td>
        <td class="num" data-label="Tamaño">${fileSize(item.size)}</td><td data-label="Subido">${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</td>
        <td data-label="Acciones">${item.kind === 'image' ? '<button class="adm-btn danger sm" type="button" data-delete>Borrar</button>' : ''}</td></tr>`).join('') : empty('Todavía no se han subido archivos. Las imágenes y los videos originales del sitio siguen disponibles.', 6)}
    </tbody></table></div>`;
