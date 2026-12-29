// Mensajes en el idioma de la página: todo lo que escribe el servidor, o la demostración del panel en su lugar, y puede leer una
// persona tiene su versión en inglés (site/js/server-messages.js). Un mensaje nuevo sin traducir hace fallar esta prueba.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { badRequest, errorResponse } from '../../src/lib/http.js';
import { inEnglish } from '../../src/views/messages.js';
import { sentences } from '../support/messages.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const walk = (folder) => readdirSync(root + folder).flatMap((name) => (statSync(`${root}${folder}/${name}`).isDirectory() ? walk(`${folder}/${name}`) : [`${folder}/${name}`]));
const read = (file) => readFileSync(root + file, 'utf8');

// Lo que queda fuera, y por qué. Nada más: si un mensaje nuevo cae aquí, tiene que ser por una de estas razones.
const WITHOUT_ENGLISH = [
    // Ya se escriben en los dos idiomas ahí mismo: correos, notificaciones y lo que leen los buscadores.
    ['server/src/views/', /^/],
    // Lo recibe PayPal, no una persona: la respuesta a un aviso suyo mal firmado o mal formado.
    ['server/src/controllers/CheckoutController.js', /^(Aviso (demasiado grande|no válido)|Firma de PayPal no válida)\.$/],
    // Solo queda en el registro del servidor: por qué Google no dejó enviar un correo.
    ['server/src/lib/mail.js', /^(GOOGLE_SERVICE_ACCOUNT no es|Al JSON de la cuenta de servicio|Google no dio permiso|Gmail rechazó)/]
];
// Datos de ejemplo de la demostración (conversaciones y mensajes inventados): de estos archivos cuentan solo los errores.
const SAMPLE_DATA = ['site/admin/models/demo/chat.js', 'site/admin/models/demo/store.js', 'site/admin/models/demo/team.js', 'site/admin/models/demo/calls.js', 'site/admin/models/demo/organization-cases.js'];

const messagesIn = (file) => (SAMPLE_DATA.includes(file) ? read(file).split('\n').filter((line) => /\b(fail|needsConfirmation)\(/.test(line)).flatMap(sentences) : sentences(read(file)))
    .filter((message) => !WITHOUT_ENGLISH.some(([place, pattern]) => file.startsWith(place) && pattern.test(message)));

test('cada mensaje del servidor y de la demostración está en inglés, también en singular y en plural', () => {
    const files = [...walk('server/src'), ...walk('site/admin/models/demo'), 'site/js/changed-meanwhile.js'];
    const all = [...new Set(files.flatMap(messagesIn))];
    assert.ok(all.length > 250, `se encontraron ${all.length} mensajes`);
    // Sin traducir, o con un resto en español dentro de la traducción.
    assert.deepEqual(all.filter((message) => inEnglish(message) === message || /[áéíóúñ¿¡«»]/.test(inEnglish(message))), []);
});

test('los mensajes con un número distinguen entre uno y varios, y los que llevan un nombre lo conservan', () => {
    const pairs = {
        '1 persona tiene este curso y no podría ver sus clases hasta que vuelva a abrir. Si solo quieres dejar de venderlo, archívalo. ¿Cambiarlo de todas formas?': '1 person has this course and wouldn’t be able to watch its lessons until it opens again. If you only want to stop selling it, archive it. Change it anyway?',
        '12 personas esperan el aviso de este curso. Solo la administración puede borrarlo; tú puedes archivarlo.': '12 people are waiting to be notified about this course. Only an administrator can delete it; you can archive it.',
        '1 persona ya completó esta clase. Si la borras, se quita de su avance junto con las marcas que hicieron en el video. ¿Borrarla de todas formas?': '1 person has already completed this lesson. If you delete it, it’s removed from their progress along with the marks they made on the video. Delete it anyway?',
        'La van a recibir 1 persona. ¿Enviarla?': '1 person will receive it. Send it?',
        'La van a recibir 340 personas. ¿Enviarla?': '340 people will receive it. Send it?',
        'Ya hay una carpeta «Fotos de campo».': 'There is already a folder called “Fotos de campo”.',
        'Otra persona guardó esta nota mientras escribías: «Llamar el lunes.\nTiene dudas.». Junta las dos y guarda otra vez.': 'Someone else saved this note while you were writing: “Llamar el lunes.\nTiene dudas.”. Combine the two and save again.',
        'La persona ya tenía «Campo», «Sendero». Revisa si corresponde reembolsar esa parte.': 'The person already had “Campo”, “Sendero”. Check whether that part should be refunded.',
        'PayPal resolvió la disputa PP-D-1 (RESOLVED_BUYER_FAVOUR). Revisa el resultado en PayPal.': 'PayPal resolved dispute PP-D-1 (RESOLVED_BUYER_FAVOUR). Check the outcome in PayPal.',
        'PayPal abrió la disputa por este cobro. Respóndela en PayPal antes de su fecha límite.': 'PayPal opened a dispute over this charge. Answer it in PayPal before its deadline.',
        'Reembolso parcial en PayPal: USD 5.00 de USD 20.00. El acceso sigue activo.': 'Partial refund in PayPal: USD 5.00 of USD 20.00. Access is still active.'
    };
    for (const [spanish, english] of Object.entries(pairs)) assert.equal(inEnglish(spanish), english);
});

test('la respuesta lleva el mensaje en el idioma de la página, con el mismo código y detalle', async () => {
    const reply = async (error, language) => (await errorResponse(error, new Request('https://solara.test/api/x', { headers: language ? { 'X-Solara-Language': language } : {} })).json()).error;
    const error = badRequest('«firstName» debe tener al menos 2 caracteres.', { field: 'firstName' });
    assert.deepEqual(await reply(error, 'en'), { code: 'bad_request', message: '“firstName” must have at least 2 characters.', details: { field: 'firstName' } });
    for (const language of ['es', undefined]) assert.equal((await reply(error, language)).message, error.message);
    const { error: log } = console;
    console.error = () => {};
    try {
        assert.deepEqual(await reply(new Error('detalle interno'), 'en'), { code: 'server_error', message: 'Something went wrong on our side. Please try again.' });
    } finally { console.error = log; }
    assert.equal(inEnglish('Un mensaje sin traducir.'), 'Un mensaje sin traducir.');
});
