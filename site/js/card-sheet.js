// La hoja blanca de la tarjeta: qué se ve encima del formulario mientras abre, cuando se cerró o mientras se confirma el pago, y la
// tarjeta de ejemplo de la demostración. PayPal y el pedido están en paypal-card.js y pago.js; aquí van solo los textos y el dibujo.
import { $, tr, esc } from './ui.js';

const reopen = () => tr('Volver a abrir la tarjeta', 'Open the card form again');
const retry = () => tr('Reintentar', 'Try again');
const wait = (text) => `<p class="co-sheet-wait">${text}</p>`;

// Cada estado: [lo que dice, el botón (si lleva)]. «open» es la tarjeta sin nada encima.
const COVERS = {
    opening: ({ changed }) => [wait(changed
        ? tr(`El total es ${esc(changed)}. Abriendo otra vez el formulario…`, `The total is ${esc(changed)}. Opening the form again…`)
        : tr('Abriendo el formulario seguro de PayPal…', 'Opening PayPal’s secure form…'))],
    slow: () => [wait(tr('PayPal está tardando más de lo normal. Puedes esperar o volver a intentarlo.', 'PayPal is taking longer than usual. You can wait or try again.')), retry()],
    open: () => [''],
    closed: () => [`<p>${tr('Cerraste el formulario. No se cobró nada.', 'You closed the form. Nothing was charged.')}</p>`, reopen()],
    broken: () => [`<p>${tr('No se pudo abrir el formulario de PayPal. No se cobró nada: revisa tu conexión y vuelve a intentarlo.', 'PayPal’s form could not be opened. Nothing was charged: check your connection and try again.')}</p>`, retry()],
    refused: () => [`<p>${tr('El formulario de la tarjeta está cerrado.', 'The card form is closed.')}</p>`, reopen()],
    account: () => [`<p>${tr('Termina el pago en la ventana de PayPal. Si la cierras, vuelves aquí y no se cobra nada.', 'Finish the payment in the PayPal window. If you close it, you come back here and nothing is charged.')}</p>`, tr('Volver a la tarjeta', 'Back to the card')],
    terms: () => [`<p>${tr('Acepta las condiciones de arriba y aquí se abre el formulario de la tarjeta.', 'Accept the terms above and the card form opens here.')}</p>`],
    buyer: () => [`<p>${tr('Guarda tus datos y aquí se abre el formulario de la tarjeta.', 'Save your details and the card form opens here.')}</p>`],
    // Los pasos de verdad, en su orden: qué ya pasó y qué se está haciendo.
    confirming: () => [`<p>${tr('No cierres esta página ni vuelvas a pagar.', 'Don’t close this page or pay again.')}</p>
        <ol class="co-progress" id="pay-progress"><li data-done>${tr('PayPal aprobó tu pago', 'PayPal approved your payment')}</li><li data-now>${tr('Confirmamos el cobro', 'We confirm the charge')}</li><li>${tr('Abrimos tu curso', 'We open your course')}</li></ol>`],
    example: () => ['']
};

let written = null;
let shown = ['opening', {}];
export const sheetState = () => shown[0];

export function showSheet(state, detail = {}) {
    shown = [state, detail];
    const [text, button] = COVERS[state](detail);
    $('card-sheet').dataset.state = state;
    // Lo mismo no se escribe dos veces: el lector de pantalla lo leería de nuevo.
    if (text !== written) $('card-status').innerHTML = written = text;
    $('card-open').hidden = !button;
    $('card-open').textContent = button ?? '';
    const covered = !['open', 'example'].includes(state);
    $('card-cover').hidden = !covered;
    // Tapado, el formulario tampoco se puede alcanzar con el teclado ni con el lector de pantalla.
    $('card-box').inert = covered;
}
// Con otro idioma se escribe de nuevo lo que ya se ve. El formulario de PayPal no se toca: se perdería lo escrito.
export const redrawSheet = () => showSheet(...shown);

// Demostración: se ve la tarjeta abierta, pero son textos y no campos. Aquí nadie puede escribir una tarjeta de verdad.
export function exampleCard({ name, total }) {
    const [first, ...rest] = name.split(' ');
    const field = (es, en, value, wide = '') => `<div${wide}><dt>${tr(es, en)}</dt><dd>${esc(value)}</dd></div>`;
    return `<div class="co-example">
        <p class="co-example-tag"><strong>${tr('Ejemplo: no escribas tu tarjeta', 'Example: don’t enter your card')}</strong> ${tr('Así se ve el pago en el sitio real. Aquí no se cobra nada.', 'This is how paying looks on the real site. Nothing is charged here.')}</p>
        <dl>${field('N.º de la tarjeta', 'Card number', '0000 0000 0000 0000', ' class="is-wide"')}${field('Vencimiento', 'Expires', '12 / 30')}${field('CSC', 'CSC', '000')}${field('Nombre', 'First name', first)}${field('Apellidos', 'Last name', rest.join(' '))}</dl>
        <button class="co-sheet-btn is-main" id="demo-approve" type="button" data-demo-approve>${tr(`Simular el pago de ${esc(total)}`, `Simulate paying ${esc(total)}`)}</button>
    </div>`;
}
