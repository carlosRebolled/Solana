// Lámina grabada en papel dentado, como el sello del inicio de sesión pero en pequeño: acompaña lo que todavía está
// vacío en el campus. Los grabados y sus nombres son los de login-stamp.js y se cambian en el panel. Va una por página.
import { tr, esc } from './ui.js';
import { STAMP_PLACES } from './login-stamp.js';

export function plate(name) {
    const place = STAMP_PLACES.find(({ file }) => file.includes(name)) ?? STAMP_PLACES[0];
    const label = tr(place.es, place.en);
    return `<span class="plate"><span class="plate-paper"><img src="./media/${place.file}" alt="${esc(tr(`Grabado: ${label}`, `Engraving: ${label}`))}" width="640" height="640" loading="lazy" decoding="async"><span aria-hidden="true">${esc(label)}</span></span></span>`;
}

// Una caja vacía con su lámina: dice qué va a haber ahí y qué se puede hacer. Todo llega ya escapado.
export const plateState = ({ art, title = '', text, href = '', link = '', id = '', tone = 'btn-primary', heading = 'strong' }) => `<div class="campus-empty has-plate"${id ? ` id="${id}"` : ''}>${plate(art)}
    <div>${title ? `<${heading} class="plate-title">${title}</${heading}>` : ''}<p>${text}</p>${href ? `<a class="btn ${tone} btn-small" href="${href}">${link}</a>` : ''}</div></div>`;
