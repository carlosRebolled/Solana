// Interacciones comunes de la interfaz: avisos, ventanas, confirmaciones y lectura de formularios.
import { esc } from './format.js';
import { sessionEnded } from './events.js';

const $ = (id) => document.getElementById(id);

export function toast(message, error = false) {
    const item = document.createElement('div');
    item.className = `adm-toast${error ? ' error' : ''}`;
    item.textContent = message;
    $('adm-toasts').append(item);
    setTimeout(() => item.remove(), error ? 7000 : 3500);
}

export function fail(error) {
    if (error?.status === 401) return sessionEnded();
    toast(error?.message ?? 'Algo salió mal.', true);
}

// Ejecuta una acción con el botón desactivado mientras espera. Los errores se muestran como aviso.
export async function busy(button, action) {
    if (button) button.disabled = true;
    try { return await action(); } catch (error) { fail(error); return undefined; } finally { if (button) button.disabled = false; }
}

// Lee un formulario: los checkbox se convierten en true/false y las listas múltiples en arreglos.
export function formData(form) {
    const data = {};
    for (const element of form.elements) {
        if (!element.name || element.disabled) continue;
        if (element.type === 'checkbox') data[element.name] = element.checked;
        else if (element.type === 'radio') { if (element.checked) data[element.name] = element.value; }
        else if (element.multiple) data[element.name] = [...element.selectedOptions].map((option) => option.value);
        else if (element.type !== 'file' && element.type !== 'submit' && element.type !== 'button') data[element.name] = element.value;
    }
    return data;
}

// Ventana modal. Con `onSubmit`, envía su formulario y muestra el error del servidor junto al campo.
export function dialog(html, { onSubmit, wide = false } = {}) {
    const box = $('adm-dialog');
    box.style.width = wide ? 'min(860px, calc(100vw - 24px))' : '';
    box.innerHTML = html;
    box.showModal();
    box.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => box.close()));
    const form = box.querySelector('form');
    if (form && onSubmit) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
            submit.disabled = true;
            try {
                await onSubmit(formData(form), form);
                box.close();
            } catch (error) {
                if (error?.status === 401) { box.close(); return sessionEnded(); }
                const input = error?.details?.field && form.elements[error.details.field];
                if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
                form.querySelector('.adm-error').textContent = error?.message ?? 'No se pudo guardar.';
            } finally {
                submit.disabled = false;
            }
        });
    }
    (box.querySelector('[autofocus]') ?? box.querySelector('input, select, textarea, button'))?.focus();
    return box;
}

export function confirmAction(message, { label = 'Confirmar', danger = true } = {}) {
    return new Promise((resolve) => {
        const box = dialog(`<div class="adm-dialog-body"><h2>¿Seguro?</h2><p>${esc(message)}</p>
            <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn ${danger ? 'danger' : ''}" type="button" data-ok>${esc(label)}</button></div></div>`);
        let answered = false;
        box.querySelector('[data-ok]').addEventListener('click', () => { answered = true; box.close(); resolve(true); });
        box.addEventListener('close', () => { if (!answered) resolve(false); }, { once: true });
    });
}

export function showLink(title, text, link) {
    const box = dialog(`<div class="adm-dialog-body"><h2>${esc(title)}</h2><p>${esc(text)}</p>
        <div class="adm-copy"><input type="text" readonly value="${esc(link)}" aria-label="Enlace"><button class="adm-btn" type="button" data-copy>Copiar</button></div>
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Listo</button></div></div>`);
    box.querySelector('[data-copy]').addEventListener('click', async () => {
        box.querySelector('input').select();
        try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast('Selecciona el enlace y cópialo.'); }
    });
}

// Envía un formulario de la página (no de una ventana) y muestra el error dentro del formulario.
export function onFormSubmit(form, action) {
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const error = form.querySelector('.adm-error');
        if (error) error.textContent = '';
        await busy(form.querySelector('[type="submit"]'), async () => {
            try {
                await action(formData(form), form);
            } catch (problem) {
                if (error) error.textContent = problem.message;
                throw problem;
            }
        });
    });
}
