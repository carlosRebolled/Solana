// Vista de «Buscar o ir a…».
import { esc } from '../core/format.js';
import { icon } from '../core/icons.js';
import { tr } from '../core/language.js';

export const finderBox = () => `<form class="adm-finder" role="search" novalidate><h2>${tr('Buscar o ir a…', 'Search or go to…')}</h2>
    <label class="adm-field"><span>${tr('Sección, curso, artículo, persona o pedido', 'Section, course, post, person or order')}</span><input type="search" autocomplete="off" autofocus></label>
    <ul id="finder-results"></ul>
    <div class="adm-form-foot"><p class="adm-muted adm-small">${tr('Enter abre el primero. Con las flechas eliges otro.', 'Enter opens the first one. Use the arrow keys to pick another.')}</p><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></form>`;

export const finderResults = (items) => (items.length
    ? items.map((item) => `<li><a href="${esc(item.href)}">${icon(item.icon)}<span>${esc(item.label)}</span><small>${esc(item.kind)}</small></a></li>`).join('')
    : `<li class="adm-muted">${tr('Nada coincide con lo que escribiste.', 'Nothing matches what you typed.')}</li>`);
