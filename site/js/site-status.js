// Lo que las páginas públicas preguntan sobre el servidor: si el catálogo cargó y si ya se puede pagar.
// Un solo lugar lo decide; las tarjetas, la ficha, el carrito y los textos solo preguntan. Cuando se pongan
// las claves de PayPal en el servidor, todo cambia sin tocar el sitio.
import * as server from './backend.js';
import { payments } from './data.js';

// El catálogo del servidor no se pudo cargar: se ven los datos fijos de data.js.
export const catalogFailed = () => server.backend && server.connection?.site === false;

// open     PayPal activo: se compra normalmente, sin avisos.
// preview  Demostración (o pagos simulados en desarrollo): los textos de siempre.
// soon     Con servidor y sin PayPal: «Los pagos se abren pronto».
// unknown  No se pudo preguntar al servidor: no se afirma ni una cosa ni la otra.
export function paymentsState() {
    if (payments.paypal?.enabled) return 'open';
    if (!server.backend || payments.demo) return 'preview';
    return catalogFailed() ? 'unknown' : 'soon';
}
export const paymentsSoon = () => paymentsState() === 'soon';
