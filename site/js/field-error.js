// Errores de los formularios de pago, acceso y «Avísame»: el texto queda unido a su campo, para que el lector de
// pantalla también lo lea al volver al campo.
import { shake } from './feel.js';

// El texto se suma a la ayuda que el campo ya tenga en aria-describedby (por ejemplo, los requisitos de la
// contraseña) y se quita al corregirlo.
export function setFieldError(input, messageId, hasError) {
    const ids = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== messageId);
    if (hasError) ids.push(messageId);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
    if (hasError) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
}

const FIELD = '.auth-field, .auth-check, .field, .check-field';
const mainMessage = (form) => form.querySelector('.form-message:not(.field-note)');
// Debajo de su campo; con dos campos lado a lado (.auth-pair), dentro del suyo. Lo plegado se abre para que se vea.
function putBelow(input, node) {
    const folded = input.closest('details');
    if (folded) folded.open = true;
    const field = input.closest(FIELD);
    if (field.closest('.auth-pair')) field.append(node); else field.after(node);
}

// Formularios con un mensaje general (.form-message): se lee junto al botón y, si es de un campo, debajo de ese campo. Quita los
// errores anteriores. `focus: false` lo muestra sin mover a la persona de donde está.
export function formMessage(form, text, isError = false, input = null, { focus = true } = {}) {
    const node = mainMessage(form);
    const button = form.querySelector('[type="submit"]');
    for (const wrong of form.querySelectorAll('[aria-invalid]')) clearError(form, wrong);
    if (input) putBelow(input, node);
    else if (node.nextElementSibling !== button) button.before(node);
    node.textContent = text;
    node.classList.toggle('is-error', isError);
    if (!input) return;
    setFieldError(input, node.id, true);
    if (!focus) return;
    input.focus();
    shake(input.type === 'checkbox' ? input.closest('label') : input);
}

// El error de un solo campo, sin tocar los demás. `aloud`: el lector de pantalla lo dice en el momento.
export function fieldNote(form, input, text, aloud = false) {
    clearError(form, input);
    const id = `${input.id || `${form.id}-${input.name}`}-error`;
    const note = Object.assign(document.createElement('p'), { id, className: `${mainMessage(form).className} field-note is-error`, textContent: text });
    if (aloud) note.setAttribute('role', 'alert');
    putBelow(input, note);
    setFieldError(input, id, true);
}

// Al enviar se marcan a la vez todos los campos con problema y se va al primero. `wrong`: lista de [campo, texto].
export function formErrors(form, wrong) {
    formMessage(form, wrong[0][1], true, wrong[0][0]);
    for (const [input, text] of wrong.slice(1)) fieldNote(form, input, text);
}

function clearError(form, input) {
    const node = mainMessage(form);
    for (const id of (input.getAttribute('aria-describedby') ?? '').split(/\s+/)) {
        const own = id && form.querySelector(`.field-note[id="${id}"]`);
        if (own) own.remove();
        else if (id === node.id) { node.textContent = ''; node.classList.remove('is-error'); } else continue;
        setFieldError(input, id, false);
    }
}

// Al corregir un campo se quita su error, y solo el suyo. En el teléfono vale también cambiar el país, que va a su lado.
export function clearCorrected(form, target) {
    for (const input of target.closest(FIELD)?.querySelectorAll('[aria-invalid]') ?? []) clearError(form, input);
}
