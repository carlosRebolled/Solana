// Vista de «Buscar o ir a…».
import { esc } from '../core/format.js';
import { icon } from '../core/icons.js';

export const finderBox = () => `<form class="adm-finder" role="search" novalidate><h2>Buscar o ir a…</h2>
    <label class="adm-field"><span>Sección, curso, artículo, persona o pedido</span><input type="search" autocomplete="off" autofocus></label>
    <ul id="finder-results"></ul>
    <div class="adm-form-foot"><p class="adm-muted adm-small">Enter abre el primero. Con las flechas eliges otro.</p><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></form>`;

export const finderResults = (items) => (items.length
    ? items.map((item) => `<li><a href="${esc(item.href)}">${icon(item.icon)}<span>${esc(item.label)}</span><small>${esc(item.kind)}</small></a></li>`).join('')
    : '<li class="adm-muted">Nada coincide con lo que escribiste.</li>');
