// Ventana propia para preguntar antes de hacer algo, en lugar del aviso genérico del navegador (confirm). La usan el sitio,
// el campus y el panel. Se abre encima de cualquier otra ventana sin cerrarla ni cambiarla. Estilos en css/theme.css.
//
//   const sure = await ask({ icon: 'delete', title: '¿Vaciar el carrito?', text: 'Se quitan los 3 cursos.', options: [{ value: true, label: 'Vaciar', tone: 'danger' }] });
//
// `options`: de la menos a la más recomendada; `tone` es 'primary' (lo normal), 'danger' (borra o pierde algo) o 'quiet'.
// Devuelve el `value` elegido, o null si la persona prefirió no seguir (botón de cancelar, Escape o tocar afuera).
const ICONS = {
    question: '<path d="M9.2 9.2a2.9 2.9 0 1 1 4.3 2.6c-1 .6-1.5 1.1-1.5 2.2"/><path d="M12 17.4h.01"/>',
    unsaved: '<path d="M5 19.2 6 15 15.8 5.2a1.9 1.9 0 0 1 2.7 0l.3.3a1.9 1.9 0 0 1 0 2.7L9 18Z"/><path d="M13.6 7.4l3 3M12.5 19.2H19"/>',
    delete: '<path d="M5 7h14M10 7V4.8h4V7M7 7l.8 12.2h8.4L17 7M10.3 10.5v5.2M13.7 10.5v5.2"/>',
    leave: '<path d="M13 4.8H6.2v14.4H13"/><path d="M10.5 12H20M16.6 8.4 20.2 12l-3.6 3.6"/>',
    warn: '<path d="M12 4.6 3.6 19h16.8Z"/><path d="M12 10.2v4M12 16.6h.01"/>'
};
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
let open = null; // la pregunta que está a la vista: { mark, answer, finish }
let count = 0; // cada ventana con sus propios id: si una pregunta sigue a otra, las dos están en la página un instante

export function ask({ title, text = '', options, cancel = '', icon = 'question' }) {
    // Una sola a la vez. Si es la misma (dos toques seguidos), se responde con la que ya está abierta.
    const mark = `${title}|${text}`;
    if (open?.mark === mark) return open.answer;
    open?.finish(null);
    const risky = !options.some((option) => (option.tone ?? 'primary') === 'primary');
    const box = document.createElement('dialog');
    const id = `ask-${count += 1}`;
    box.className = 'ask';
    box.dataset.tone = risky ? 'danger' : 'primary';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-labelledby', `${id}-title`);
    if (text) box.setAttribute('aria-describedby', `${id}-text`);
    box.innerHTML = `<div class="ask-top"></div>
        <div class="ask-body"><span class="ask-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[icon] ?? ICONS.question}</svg></span><h2 id="${id}-title">${esc(title)}</h2>${text ? `<p id="${id}-text">${esc(text)}</p>` : ''}
        <div class="ask-actions"><button class="ask-btn is-cancel" type="button" data-answer="">${esc(cancel || (document.documentElement.lang === 'en' ? 'Cancel' : 'Cancelar'))}</button>${options.map((option, index) => `<button class="ask-btn is-${option.tone ?? 'primary'}" type="button" data-answer="${index}">${esc(option.label)}</button>`).join('')}</div></div>`;
    const asked = { mark };
    open = asked;
    asked.answer = new Promise((resolve) => {
        let answer = null;
        const finish = (value) => { answer = value; if (open === asked) open = null; box.close(); };
        asked.finish = finish;
        box.addEventListener('click', (event) => {
            const button = event.target.closest('[data-answer]');
            if (button) finish(button.dataset.answer === '' ? null : options[Number(button.dataset.answer)].value);
            else if (event.target === box) finish(null); // tocar afuera
        });
        // Los atajos de la página (el aula, el buscador) no funcionan mientras se pregunta.
        box.addEventListener('keydown', (event) => event.stopPropagation());
        box.addEventListener('close', () => {
            if (open === asked) open = null;
            setTimeout(() => box.remove(), 0); // después de que los avisos emergentes salgan de la ventana (toasts.js)
            resolve(answer);
        }, { once: true });
        document.body.append(box);
        box.showModal();
        // El cursor empieza en lo que no pierde nada: guardar o, si todo borra algo, cancelar.
        box.querySelector(risky ? '.is-cancel' : '.is-primary').focus();
    });
    return asked.answer;
}

// Hay algo escrito sin guardar y la persona se va (o cierra la ventana en la que escribía: `closing`). `save`: se ofrece
// guardarlo. Devuelve 'save', 'leave' o null (se queda).
export const askUnsaved = ({ text, save = false, closing = false }, tr) => ask({
    icon: 'unsaved', text, title: tr('Tienes cambios sin guardar', 'You have unsaved changes'), cancel: tr('Seguir editando', 'Keep editing'),
    options: [
        { value: 'leave', label: closing ? tr('Cerrar sin guardar', 'Close without saving') : tr('Salir sin guardar', 'Leave without saving'), tone: 'danger' },
        ...(save ? [{ value: 'save', label: closing ? tr('Guardar', 'Save') : tr('Guardar y salir', 'Save and leave') }] : [])
    ]
});

// Envía un formulario como si se tocara su botón y espera a que termine (el botón queda desactivado mientras guarda). Si un
// campo no es válido no se envía. Quien llama revisa después si quedó guardado.
export async function submitAndWait(form) {
    const button = form?.querySelector('[type="submit"]');
    if (!button) return;
    form.requestSubmit(button);
    while (button.isConnected && (button.disabled || button.getAttribute('aria-busy') === 'true')) await new Promise((resolve) => setTimeout(resolve, 60));
}

// Enlaces que salen de la página con algo sin guardar (`dirty`): se pregunta con la ventana propia (`mayLeave`). Al cerrar o
// recargar la pestaña solo puede preguntar el navegador, y no deja cambiar ese aviso.
export function guardLinks(dirty, mayLeave) {
    const page = (url) => url.origin + url.pathname + url.search;
    document.addEventListener('click', async (event) => {
        const link = event.target.closest?.('a[href]');
        if (!link || !dirty() || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if ((link.target && link.target !== '_self') || link.hasAttribute('download') || !/^https?:$/.test(link.protocol) || page(link) === page(location)) return;
        event.preventDefault();
        if (await mayLeave()) location.href = link.href;
    });
}
