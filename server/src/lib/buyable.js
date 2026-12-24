// ¿Se puede comprar hoy? No basta con que el curso esté a la venta: mientras PayPal siga apagado nadie puede pagarlo. Lo usan
// «Avísame», los avisos de que un curso salió a la venta, los pendientes del Resumen y el correo a los interesados.
import { environmentOf } from '../config/environment.js';
import { paypalEnabled } from './paypal.js';
import { saleOf } from './courseSale.js';

export const canPay = (env) => paypalEnabled(env) || environmentOf(env).demoPayments;

export function isBuyable(env, course) {
    const sale = saleOf(course);
    return ['available', 'presale'].includes(sale.state) && sale.price_cents !== null && (sale.price_cents === 0 || canPay(env));
}
