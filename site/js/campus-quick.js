// «Preguntas rápidas» del chat: un desplegable dentro del cuadro de texto con los temas de siempre. Se abre con su botón o al
// empezar a escribir algo que se parece a un tema («pag», «cert», «cuenta»). Nunca impide enviar: Enter solo elige un tema si se
// llegó a él con las flechas o con el botón.
import { tr, esc } from './ui.js';
import { icon, topics } from './campus-chat-view.js';

const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Palabras de cada tema, en los dos idiomas: se escribe en el que se quiera. `otra` sale solo con el botón.
const WORDS = {
    curso: 'curso clase leccion video tarea quiz modulo course lesson class assignment', pagos: 'pago pagar factura recibo tarjeta reembolso precio cupon paypal payment pay invoice receipt refund card price coupon',
    certificado: 'certificado diploma folio constancia certificate', cuenta: 'cuenta perfil contrasena clave correo sesion account profile password login email'
};
const SHORT = 4; // con más palabras ya es una pregunta: la lista no se mete

// Temas que se parecen a lo que se está escribiendo; vacío si ninguno.
export function matching(draft) {
    const words = plain(draft).split(/\s+/).filter(Boolean);
    const last = /\s$/.test(draft) ? '' : words.at(-1)?.replace(/[^\p{L}\d]/gu, '') ?? '';
    if (words.length > SHORT || last.length < 3 || topics().some((topic) => draft.startsWith(topic.start.trimEnd()))) return [];
    return topics().filter((topic) => WORDS[topic.id]?.split(' ').some((word) => word.startsWith(last)));
}

// `parts`: { text, button, list, status } del cuadro de texto. `choose(id, { replace })` pone el comienzo del mensaje; con
// `replace`, lo escrito era solo la palabra que se buscaba.
export function setupQuick({ text, button, list, status, choose }) {
    let shown = []; // temas a la vista
    let active = -1; // el que está marcado con las flechas
    let byButton = false;
    let refused = ''; // lo escrito cuando se cerró con Escape: no se vuelve a abrir por eso
    const isOpen = () => !list.hidden;
    const option = (index) => `chat-quick-${shown[index]?.id}`;

    function draw() {
        const html = shown.map((topic, index) => `<li role="option" id="chat-quick-${topic.id}" data-quick="${topic.id}" aria-selected="${index === active}">${icon(topic.icon)}<span>${esc(topic.label)}</span></li>`).join('');
        if (list.innerHTML !== html) list.innerHTML = html;
        if (active >= 0) { text.setAttribute('aria-activedescendant', option(active)); list.children[active].scrollIntoView({ block: 'nearest' }); } else text.removeAttribute('aria-activedescendant');
    }
    function open(topicsToShow, { button: pressed = false } = {}) {
        const fresh = !isOpen();
        shown = topicsToShow;
        byButton = pressed;
        active = pressed ? 0 : -1;
        list.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        draw();
        if (fresh && !pressed) status.textContent = tr(`${shown.length} ${shown.length === 1 ? 'tema parecido' : 'temas parecidos'}. Usa las flechas para elegir.`, `${shown.length} matching ${shown.length === 1 ? 'topic' : 'topics'}. Use the arrows to choose.`);
    }
    function close() {
        if (!isOpen()) return;
        list.hidden = true;
        active = -1;
        button.setAttribute('aria-expanded', 'false');
        text.removeAttribute('aria-activedescendant');
        status.textContent = '';
    }
    function pick(id) {
        const replace = !byButton && text.value.trim().split(/\s+/).length === 1;
        close();
        choose(id, { replace });
        refused = text.value;
    }

    button.addEventListener('click', () => { if (isOpen() && byButton) close(); else open(topics(), { button: true }); text.focus({ preventScroll: true }); });
    text.addEventListener('input', () => {
        const found = text.value === refused ? [] : matching(text.value);
        if (found.length) open(found); else close();
    });
    // Antes que las teclas del chat: con un tema marcado, Enter lo elige en lugar de enviar, y Escape cierra la lista y no la ventana.
    text.addEventListener('keydown', (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'ArrowDown' && event.altKey && !isOpen()) { event.preventDefault(); open(topics(), { button: true }); return; }
        if (!isOpen()) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) { event.preventDefault(); active = active < 0 ? (step > 0 ? 0 : shown.length - 1) : (active + step + shown.length) % shown.length; draw(); } else if (event.key === 'Enter' && !event.shiftKey && active >= 0) { event.preventDefault(); event.stopImmediatePropagation(); pick(shown[active].id); } else if (event.key === 'Enter') close();
        else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); refused = text.value; close(); } else if (event.key === 'Tab') close();
    });
    // Con el ratón o el dedo no se pierde el cursor del cuadro de texto.
    list.addEventListener('pointerdown', (event) => event.preventDefault());
    list.addEventListener('click', (event) => { const id = event.target.closest('[data-quick]')?.dataset.quick; if (id) pick(id); });
    document.addEventListener('pointerdown', (event) => { if (isOpen() && !list.contains(event.target) && !button.contains(event.target)) close(); });
    text.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== text && document.activeElement !== button) close(); }, 0));

    return {
        close,
        texts() {
            button.querySelector('span').textContent = tr('Preguntas rápidas', 'Quick questions');
            list.setAttribute('aria-label', tr('Preguntas rápidas', 'Quick questions'));
            if (isOpen()) { shown = topics().filter((topic) => shown.some((other) => other.id === topic.id)); draw(); }
        }
    };
}
