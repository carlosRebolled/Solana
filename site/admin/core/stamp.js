// Sello grabado con un lugar de Costa Rica, como el del inicio de sesión: uno distinto cada día en el Resumen y uno fijo para cada
// sección cuando todavía no tiene nada. Es un adorno: quien usa un lector de pantalla no lo oye.
import { esc } from './format.js';
import { pick } from './language.js';
import { STAMP_PLACES } from '../../js/stamp-places.js';

// La lámina de cada sección vacía, por su puesto en la lista. Fija, para que no distraiga.
export const SECTION_STAMP = { tareas: 6, chat: 4, mensajes: 1, notificaciones: 6, correos: 2, blog: 5, interesados: 3, pedidos: 0, cupones: 3, convenios: 0, organizaciones: 1, cursos: 5, personas: 4, entregas: 2, llamadas: 5 };

// El sello de hoy: cambia con el día de Costa Rica («2026-12-23»).
export const stampOfDay = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / 864e5) % STAMP_PLACES.length;

export function stamp(index, size = '') {
    const place = STAMP_PLACES[index];
    if (!place) return '';
    return `<span class="adm-stamp${size ? ` ${size}` : ''}" aria-hidden="true"><span><img src="./media/${place.file}" alt="" width="640" height="640" decoding="async"><span class="adm-stamp-foot"><span>${esc(pick([place.es, place.en]))}</span><b>${String(index + 1).padStart(2, '0')}</b></span></span></span>`;
}
