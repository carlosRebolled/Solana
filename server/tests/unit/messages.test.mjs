// Mensajes de error en el idioma de la página: todo lo que puede ver el sitio público tiene su versión en inglés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { badRequest, errorResponse } from '../../src/lib/http.js';
import { inEnglish } from '../../src/views/messages.js';

// Archivos con mensajes que puede ver una persona fuera del panel.
const FILES = [
    'index.js', 'lib/auth.js', 'lib/http.js', 'lib/paypal.js', 'lib/validate.js', 'middleware/sameOrigin.js', 'policies/OrderPolicy.js',
    'requests/people.js', 'requests/sales.js', 'requests/site.js', 'requests/notifications.js', 'requests/chat.js',
    'controllers/AccountController.js', 'controllers/CheckoutController.js', 'controllers/ChatController.js', 'controllers/NotificationController.js', 'controllers/PublicController.js', 'controllers/QuickSignInController.js',
    'services/AccountService.js', 'services/AgreementService.js', 'services/ChatService.js', 'services/CheckoutService.js', 'services/OrderService.js', 'services/QuickSignInService.js', 'services/RewardService.js', 'services/SessionService.js'
];
// De esos archivos, los que solo salen en el panel (en español), en la nota de un pedido o en el aviso de PayPal, y el de
// «¿Olvidaste tu contraseña?», que la página escribe por su cuenta.
const ONLY_PANEL = [
    /^El identificador solo admite/, /debe (ser un número entero|estar entre|ser verdadero o falso)/, /no es una fecha válida/, /^Alguien cambió esto mientras/,
    /^Vuelve a abrir el formulario e inténtalo/, /^Esa fecha ya pasó\.$/, /^Escribe la hora como/, /^Elige también el día/, /^Escribe cuántos créditos/, /^El descuento debe ser mayor/, /^El código (solo admite|debe tener)/, /^Escribe la fecha como/, /^La fecha «desde»/, /^Escribe cuántas becas/, /^La lista de cursos/,
    /^Indica si ya se avisó/, /^Escribe la dirección completa de/, /^Escribe la calificación/, /^El video de presentación/, /^Uno de los cursos elegidos ya no existe/,
    /^Solo se pueden reembolsar/, /^PayPal no está configurado/, /^El ajuste|^No puedes|^El motivo/, /^Si el correo tiene una cuenta/, /^Aviso (demasiado grande|no válido)/, /^Firma de PayPal/, /^PayPal abrió la disputa/, /^Pago repetido:/, /^Los textos del sitio/,
    /^Solo puedes atender tú/, /^Indica qué cambiar en la conversación/, /^Conversación no encontrada/, /^Mensaje no encontrado/, /^Esta cuenta está desactivada: la persona/, /^Este mensaje se envió sin iniciar sesión/, /^(Quien escribió|Esta persona) es del equipo/, /^Quien escribió dejó otro correo/
];

const CALL = /(?:badRequest|conflict|forbidden|unauthorized|notFound|tooMany|message =|HttpError\(\d+, '\w+',|INVALID =|\?|:)\s*\(?\s*(['`])((?:(?!\1).)*[a-záéíóúñ](?:(?!\1).)*\.)\1/g;
const messagesIn = (file) => [...readFileSync(fileURLToPath(new URL(`../../src/${file}`, import.meta.url)), 'utf8').matchAll(CALL)].map(([, , message]) => message.replace(/\$\{[^}]*\}+/g, '7'));

test('cada mensaje que puede ver el sitio público está en inglés', () => {
    const all = [...new Set(FILES.flatMap(messagesIn))].filter((message) => /[A-ZÁÉÍÓÚ«]/.test(message[0]) && message.includes(' '));
    assert.ok(all.length > 70, `se encontraron ${all.length} mensajes`);
    const missing = all.filter((message) => inEnglish(message) === message && !ONLY_PANEL.some((pattern) => pattern.test(message)));
    assert.deepEqual(missing, []);
});

test('la respuesta lleva el mensaje en el idioma de la página, con el mismo código y detalle', async () => {
    const read = async (error, language) => (await errorResponse(error, new Request('https://solara.test/api/x', { headers: language ? { 'X-Solara-Language': language } : {} })).json()).error;
    const error = badRequest('«firstName» debe tener al menos 2 caracteres.', { field: 'firstName' });
    assert.deepEqual(await read(error, 'en'), { code: 'bad_request', message: '“firstName” must have at least 2 characters.', details: { field: 'firstName' } });
    for (const language of ['es', undefined]) assert.equal((await read(error, language)).message, error.message);
    const { error: log } = console;
    console.error = () => {};
    try {
        assert.deepEqual(await read(new Error('detalle interno'), 'en'), { code: 'server_error', message: 'Something went wrong on our side. Please try again.' });
    } finally { console.error = log; }
    assert.equal(inEnglish('Un mensaje sin traducir.'), 'Un mensaje sin traducir.');
});
