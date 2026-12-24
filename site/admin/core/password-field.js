// Campo de contraseña nueva del panel: verla, generar una fácil de dictar y copiarla, con su seguridad estimada debajo.
// La contraseña vive solo en el campo: no se guarda en el navegador ni se vuelve a ver al cerrar.
import { esc } from './format.js';
import { tr } from './language.js';
import { newPassphrase } from './passphrase.js';
import { toast } from './ui.js';
import { checkPassword } from '../../js/password-rules.js';

const LEVELS = [tr('Débil', 'Weak'), tr('Débil', 'Weak'), tr('Aceptable', 'Fair'), tr('Buena', 'Good'), tr('Fuerte', 'Strong')];
const RULES = tr('Al menos 10 caracteres, con letras y números.', 'At least 10 characters, with letters and numbers.');
const button = (key, text, attrs = '') => `<button class="adm-btn ghost" type="button" data-pw="${key}" ${attrs}>${text}</button>`;

// `id` distingue los campos de una misma página. `generate`: con «Generar» y «Copiar» (para la contraseña de otra persona).
// `meter`: con la seguridad estimada. `off`: empieza apagado y no se envía.
export function passwordField({ id, name = 'password', label = tr('Contraseña nueva', 'New password'), help = '', generate = true, meter = true, autocomplete = 'new-password', off = false }) {
    const notes = [meter && `${id}-level`, help && `${id}-help`].filter(Boolean).join(' ');
    return `<div class="adm-field adm-pw wide"><label for="${id}"><span>${esc(label)}</span></label>
        <div class="adm-pw-row"><input id="${id}" name="${name}" type="password" maxlength="200" autocomplete="${autocomplete}" autocapitalize="off" spellcheck="false"${notes ? ` aria-describedby="${notes}"` : ''}${off ? ' disabled' : ''}>
            ${button('show', tr('Mostrar', 'Show'), 'aria-pressed="false"')}${generate ? button('make', tr('Generar', 'Generate')) + button('copy', tr('Copiar', 'Copy'), 'disabled') : ''}</div>
        ${meter ? `<p class="adm-pw-level" id="${id}-level" data-score="0"><span class="adm-pw-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span data-pw-text aria-live="polite">${RULES}</span></p>` : ''}
        ${help ? `<small id="${id}-help">${esc(help)}</small>` : ''}</div>`;
}

function update(input) {
    const box = input.closest('.adm-pw');
    const { ok, score } = checkPassword(input.value);
    const level = box.querySelector('.adm-pw-level');
    if (level) {
        level.dataset.score = String(ok ? score : Math.min(score, 1));
        const text = ok ? `${tr('Seguridad (estimada):', 'Strength (estimate):')} ${LEVELS[score]}` : RULES;
        const said = level.querySelector('[data-pw-text]');
        if (said.textContent !== text) said.textContent = text;
    }
    // Ya se está corrigiendo: el error de antes no se queda junto a una contraseña que sí sirve.
    if (input.hasAttribute('aria-invalid')) {
        input.removeAttribute('aria-invalid');
        input.form.querySelector('.adm-error').textContent = '';
    }
    const copy = box.querySelector('[data-pw="copy"]');
    if (copy) copy.disabled = !input.value;
}

function show(box, visible) {
    box.querySelector('input').type = visible ? 'text' : 'password';
    const toggle = box.querySelector('[data-pw="show"]');
    toggle.setAttribute('aria-pressed', String(visible));
    toggle.textContent = visible ? tr('Ocultar', 'Hide') : tr('Mostrar', 'Show');
}

export async function copyText(text, done) {
    try { await navigator.clipboard.writeText(text); toast(done); } catch { toast(tr('No se pudo copiar. Selecciona el texto y cópialo.', 'It could not be copied. Select the text and copy it.'), true); }
}

// Pasa lo escrito de un campo a otro (los dos dentro de `.adm-pw`), con la misma vista.
export function movePassword(from, to) {
    if (!from.value) return;
    show(to.closest('.adm-pw'), from.type === 'text');
    show(from.closest('.adm-pw'), false);
    to.value = from.value;
    from.value = '';
    for (const input of [from, to]) input.dispatchEvent(new Event('input', { bubbles: true }));
}

// Al cerrar una ventana su contenido sigue en la página, escondido: lo escrito en sus campos se borra.
export const forgetPasswords = (root) => root.querySelectorAll('.adm-pw input').forEach((input) => { input.value = ''; });

// Atiende todos los campos de contraseña que haya dentro de `root`, también los que se dibujen después.
export function bindPasswordFields(root) {
    root.addEventListener('input', (event) => { if (event.target.closest('.adm-pw')) update(event.target); });
    root.addEventListener('click', (event) => {
        const pressed = event.target.closest('[data-pw]');
        if (!pressed) return;
        const box = pressed.closest('.adm-pw');
        const input = box.querySelector('input');
        if (pressed.dataset.pw === 'show') return show(box, input.type === 'password');
        if (pressed.dataset.pw === 'copy') return copyText(input.value, tr('Contraseña copiada.', 'Password copied.'));
        input.value = newPassphrase();
        show(box, true);
        // El formulario se entera de que cambió, igual que al escribir.
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}
