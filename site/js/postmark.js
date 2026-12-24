// Matasellos con una fecha confirmada, de la misma familia que el sello del inicio de sesión: dos círculos, el texto en arco, la
// fecha al centro y las ondas que cancelan el sello. Es un dibujo en SVG: se ve nítido a cualquier tamaño. Estilos en css/solara-curso.css.
import { esc } from './ui.js';

let count = 0;
// `date`: lo que devuelve shortDate(); `top`: texto del arco de arriba (hasta unas 14 letras); `label`: lo que lee un lector de pantalla.
export function postmark({ date, top, label, bottom = 'COSTA RICA' }) {
    const id = `postmark-${(count += 1)}`;
    const wave = (y) => `<path d="M2 ${y}c9-6 17 6 26 0s17 6 26 0 13-3 20-3"/>`;
    return `<svg class="postmark" viewBox="0 0 212 148" role="img" aria-label="${esc(label)}">
        <defs><path id="${id}-a" d="M83 74a55 55 0 1 1 110 0"/><path id="${id}-b" d="M75 74a63 63 0 0 0 126 0"/></defs>
        <g class="postmark-waves">${[50, 62, 74, 86, 98].map(wave).join('')}</g>
        <circle class="postmark-disc" cx="138" cy="74" r="71"/><circle class="postmark-ring" cx="138" cy="74" r="45"/>
        <g class="postmark-arc"><text><textPath href="#${id}-a" startOffset="50%">${esc(top)}</textPath></text><text><textPath href="#${id}-b" startOffset="50%">${esc(bottom)}</textPath></text></g>
        <g class="postmark-date"><text x="138" y="60">${esc(date.month.toUpperCase())}</text><text class="is-day" x="138" y="91">${esc(date.day)}</text><text x="138" y="107">${esc(date.year)}</text></g>
    </svg>`;
}
