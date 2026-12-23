// Errores de los formularios de pago, acceso y «Avísame»: el texto queda unido a su campo, para que el lector de
// pantalla también lo lea al volver al campo.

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

// Formularios con un solo mensaje (.form-message): se lee junto al botón y, si es de un campo, debajo de ese campo.
export function formMessage(form, text, isError = false, input = null) {
    const node = form.querySelector('.form-message');
    const button = form.querySelector('[type="submit"]');
    for (const wrong of form.querySelectorAll('[aria-invalid]')) setFieldError(wrong, node.id, false);
    if (input) (input.closest('.auth-pair') ?? input.closest('.auth-field, .auth-check, .field, .check-field')).after(node);
    else if (node.nextElementSibling !== button) button.before(node);
    node.textContent = text;
    node.classList.toggle('is-error', isError);
    if (!input) return;
    setFieldError(input, node.id, true);
    input.focus();
}

// Al corregir el campo se quita su error. En el teléfono vale también cambiar el país, que va a su lado.
export function clearCorrected(form, target) {
    if (form.querySelector('[aria-invalid]')?.parentElement.contains(target)) formMessage(form, '');
}
