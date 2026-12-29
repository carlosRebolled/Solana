// Validaciones (requests/): formato, tipos y valores permitidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { courseRequest, lessonRequest, lessonOrderRequest, pathRequest, identifier } from '../../src/requests/catalog.js';
import { couponRequest, couponCodeRequest, cartIds, checkoutRequest, refundRequest } from '../../src/requests/sales.js';
import { TERMS_VERSION } from '../../src/config/legal.js';
import { registerRequest, loginRequest, updateUserRequest, grantEnrollmentRequest } from '../../src/requests/people.js';
import { settingRequests, stateKey, stateValueRequest, feedbackRequest, pageRequest } from '../../src/requests/site.js';
import { looksLikeImage, videoKey, mediaKey, videoCompleteRequest } from '../../src/requests/uploads.js';

const rejects = (fn, pattern) => assert.throws(fn, (error) => error.status === 400 && pattern.test(error.message));

test('curso: tema debe ser una escuela existente y estado permitido', async () => {
    const env = createEnv();
    await seed(env, { schools: [{ id: 'campo', topic: 'campo' }] });
    const data = await courseRequest(env.DB, { title_es: 'Curso nuevo', topic: 'campo', price: '39.5' });
    assert.equal(data.status, 'draft');
    assert.equal(data.price_cents, 3950);
    assert.equal(data.title_en, 'Curso nuevo');
    await assert.rejects(courseRequest(env.DB, { title_es: 'Curso nuevo', topic: 'otro' }), /topic/);
    await assert.rejects(courseRequest(env.DB, { title_es: 'Curso nuevo', topic: 'campo', status: 'secreto' }), /status/);
    await assert.rejects(courseRequest(env.DB, { title_es: 'Curso', topic: 'campo', price: -1 }), /precio/);
});

test('identificadores: solo minúsculas, números y guiones', () => {
    assert.equal(identifier({ id: 'Mi-Curso-2' }), 'mi-curso-2');
    rejects(() => identifier({ id: 'mi curso' }), /identificador/);
    rejects(() => identifier({ id: '../x' }), /identificador/);
});

test('clases: título obligatorio y nuevo orden igual a las clases actuales', () => {
    rejects(() => lessonRequest({}), /title_en/);
    assert.equal(lessonRequest({ title_es: 'Uno', is_preview: 'true' }).is_preview, 1);
    assert.deepEqual(lessonOrderRequest({ ids: ['b', 'a'] }, ['a', 'b']), ['b', 'a']);
    rejects(() => lessonOrderRequest({ ids: ['a', 'a'] }, ['a', 'b']), /no coincide/);
    rejects(() => lessonOrderRequest({ ids: ['a', 'c'] }, ['a', 'b']), /no coincide/);
});

test('rutas: cursos, rutas y escuela deben existir; una ruta no se requiere a sí misma', async () => {
    const env = createEnv();
    await seed(env, { schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'uno', topic: 'campo' }] });
    await env.DB.prepare("INSERT INTO paths (id, title_es, title_en) VALUES ('base', 'Base', 'Base')").run();
    const data = await pathRequest(env.DB, { title_es: 'Ruta', course_ids: ['uno', 'uno'], requires: ['base'], school_id: 'campo' }, 'nueva');
    assert.equal(data.course_ids, '["uno"]');
    await assert.rejects(pathRequest(env.DB, { title_es: 'Ruta', course_ids: ['falso'] }, 'nueva'), /curso que no existe/);
    await assert.rejects(pathRequest(env.DB, { title_es: 'Ruta', requires: ['base'] }, 'base'), /otra ruta/);
    await assert.rejects(pathRequest(env.DB, { title_es: 'Ruta', school_id: 'nada' }, 'nueva'), /escuela no existe/);
});

test('cupones: descuento mayor que cero y código normalizado', () => {
    assert.deepEqual(couponRequest({ kind: 'amount', value: 5 }).value, 500);
    assert.equal(couponRequest({ kind: 'percent', value: 10 }).active, 1);
    rejects(() => couponRequest({ kind: 'percent', value: 0 }), /entre 1 y 100/);
    rejects(() => couponRequest({ kind: 'percent', value: 101 }), /entre 1 y 100/);
    rejects(() => couponRequest({ kind: 'amount', value: 0 }), /mayor que cero/);
    assert.equal(couponCodeRequest({ code: ' bien venida ' }), 'BIENVENIDA');
    rejects(() => couponCodeRequest({ code: 'ÑAÑA!' }), /solo admite/);
});

test('carrito: no vacío, sin repetidos y como máximo 25 cursos', () => {
    rejects(() => cartIds([]), /vacío/);
    rejects(() => cartIds('campo'), /vacío/);
    assert.deepEqual(cartIds(['a', 'a', ' b ']), ['a', 'b']);
    assert.equal(cartIds(Array.from({ length: 40 }, (_, index) => `c${index}`)).length, 25);
});

test('compra: el navegador no puede mandar el precio y el método es paypal o demo', () => {
    const user = { full_name: 'Ana Pérez', email: 'ana@example.test', country: 'CR' };
    const data = checkoutRequest({ courses: ['campo'], price: 1, acceptTerms: true }, user);
    assert.equal(data.method, 'paypal');
    assert.equal(data.buyer.email, 'ana@example.test');
    assert.equal('price' in data, false);
    rejects(() => checkoutRequest({ method: 'tarjeta', acceptTerms: true }, user), /method/);
    // Sin aceptar las condiciones no se empieza ningún pago.
    for (const acceptTerms of [undefined, false, 'false', 0]) rejects(() => checkoutRequest({ courses: ['campo'], acceptTerms }, user), /condiciones de uso/);
    // La cuenta que ya aceptó las vigentes no marca nada, y la compra no anota una aceptación nueva. Con una versión vieja, sí.
    const current = { ...user, terms_version: TERMS_VERSION };
    assert.equal(checkoutRequest({ courses: ['campo'] }, current).acceptTerms, false);
    assert.equal(checkoutRequest({ courses: ['campo'], acceptTerms: true }, current).acceptTerms, true);
    rejects(() => checkoutRequest({ courses: ['campo'] }, { ...user, terms_version: '0.9' }), /condiciones de uso/);
    assert.equal(refundRequest({}).revoke, true);
    assert.equal(refundRequest({ revoke: false }).revoke, false);
});

test('cuentas: registro con condiciones, contraseña segura y correo válido', () => {
    const body = { firstName: 'Ana', lastName: 'Mora', email: 'ANA@Example.test', password: 'clave-segura-1', country: 'cr', adult: true, acceptTerms: true };
    assert.equal(registerRequest(body).email, 'ana@example.test');
    rejects(() => registerRequest({ ...body, acceptTerms: false }), /condiciones/);
    rejects(() => registerRequest({ ...body, password: 'corta1' }), /10 caracteres/);
    rejects(() => registerRequest({ ...body, password: 'sololetrasaqui' }), /letras y números/);
    rejects(() => registerRequest({ ...body, email: 'ana@' }), /correo/);
    rejects(() => loginRequest({ email: 'ana@example.test' }), /contraseña/);
});

test('personas: lo que no llega conserva su valor y el rol debe existir', () => {
    const before = { full_name: 'Ana Mora', first_name: 'Ana', last_name: 'Mora', email: 'ana@example.test', role: 'student', status: 'active', country: 'CR', phone: null, profession: null, education_level: null, marketing_opt_in: 0 };
    const { full_name, ...columns } = before;
    assert.deepEqual(updateUserRequest({ role: 'editor' }, before), { ...columns, role: 'editor' });
    rejects(() => updateUserRequest({ role: 'superadmin' }, before), /role/);
    // Un acceso manual nunca se registra como compra.
    rejects(() => grantEnrollmentRequest({ course: 'campo', source: 'purchase' }), /source/);
});

test('ajustes: portada con video de presentación público (nunca una clase), cifras acotadas y correo válido', () => {
    const salesPage = settingRequests.salesPage({ path: 'ruta', rating: { value: 9 }, guarantee: { days: 14 } });
    assert.equal(salesPage.rating.value, 5);
    assert.equal(salesPage.introVideo, '', 'sin video todavía: la portada dice «próximamente»');
    assert.equal(settingRequests.salesPage({ introVideo: ' ./media/presentacion-solara.mp4 ' }).introVideo, './media/presentacion-solara.mp4');
    for (const video of ['./media/campo-1.mp4', 'https://otro.sitio/v.mp4', './media/a/b.mp4', './media/Intro.mp4']) {
        rejects(() => settingRequests.salesPage({ introVideo: video }), /video de presentación/);
    }
    rejects(() => settingRequests.access({ freePreviewLessons: 51 }), /entre 0 y 50/);
    rejects(() => settingRequests.contactInfo({ email: 'no-es-correo' }), /correo/);
    // Redes del pie: vacías (no se muestran) o la dirección completa en esa red.
    const contact = settingRequests.contactInfo({ location: ['Cartago', 'Cartago'], instagram: ' https://www.instagram.com/solara ', facebook: '' });
    assert.equal(contact.instagram, 'https://www.instagram.com/solara');
    assert.equal(contact.facebook, null);
    assert.equal(settingRequests.contactInfo({ location: ['a', 'a'], facebook: 'https://m.facebook.com/solara' }).facebook, 'https://m.facebook.com/solara');
    for (const instagram of ['http://instagram.com/solara', 'https://instagram.com.otro.sitio/solara', 'https://www.instagram.com/', 'javascript:alert(1)', 'instagram.com/solara']) {
        rejects(() => settingRequests.contactInfo({ location: ['a', 'a'], instagram }), /dirección completa de Instagram/);
    }
    assert.equal(settingRequests.discountContactEmail(''), '');
});

test('estado del campus: solo claves conocidas y valores JSON', () => {
    assert.equal(stateKey('solara-demo-progress'), 'solara-demo-progress');
    assert.equal(stateKey('solara-demo-favorites'), 'solara-demo-favorites', 'los cursos favoritos también se guardan en la cuenta');
    rejects(() => stateKey('__proto__'), /no permitida/);
    assert.equal(stateValueRequest({ value: null }), null);
    rejects(() => stateValueRequest({ value: '{roto' }), /no es JSON/);
    rejects(() => stateValueRequest({ value: 5 }), /texto JSON/);
});

test('mensajes y paginación', () => {
    const entry = feedbackRequest({ message: 'Hola, una pregunta' }, { full_name: 'Ana', email: 'ana@example.test' });
    assert.equal(entry.kind, 'pregunta');
    assert.equal(entry.name, 'Ana');
    assert.equal(entry.email, 'ana@example.test', 'con sesión, el correo sale de la cuenta');
    for (const [email, user] of [[undefined, null], ['', null], [null, null], [null, { id: 'ana', email: 'ana@example.test' }]]) {
        rejects(() => feedbackRequest({ message: 'Hola, una pregunta', email }, user), /Escribe tu correo/);
    }
    rejects(() => feedbackRequest({ message: 'Hola, una pregunta', email: 'correo-mal' }, null), /formato válido/);
    rejects(() => feedbackRequest({ message: 'hi' }, null), /al menos 5/);
    assert.deepEqual(pageRequest(new URL('https://x.test/?page=3')), { page: 3, pageSize: 50, limit: 50, offset: 100 });
    assert.equal(pageRequest(new URL('https://x.test/?page=-2')).page, 1);
});

test('subidas: la imagen se reconoce por su contenido y las claves de R2 son estrictas', () => {
    assert.equal(looksLikeImage(new Uint8Array([0xff, 0xd8, 0, 0]), 'image/jpeg'), true);
    assert.equal(looksLikeImage(new Uint8Array([0x3c, 0x73, 0x76, 0x67]), 'image/png'), false);
    assert.equal(videoKey('videos/campo/abc-123.mp4'), 'videos/campo/abc-123.mp4');
    rejects(() => videoKey('videos/../secreto.mp4'), /no válida/);
    rejects(() => mediaKey('videos/campo/abc-1.mp4'), /Solo se pueden borrar o mover imágenes y logos/);
    rejects(() => videoCompleteRequest({ key: 'videos/campo/abc-1.mp4', uploadId: 'u', parts: [] }), /partes/);
});

test('blog: título obligatorio, tema permitido y no se publica sin texto', async () => {
    const { postRequest } = await import('../../src/requests/blog.js');
    const { createEnv, seed } = await import('../support/fakes.mjs');
    const env = createEnv();
    await seed(env, { schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }] });
    await assert.rejects(postRequest(env.DB, { title_es: '' }), /title_en/);
    await assert.rejects(postRequest(env.DB, { title_es: 'Título', topic: 'otro' }), /topic/);
    await assert.rejects(postRequest(env.DB, { title_es: 'Título', status: 'published', body_es: 'corto' }), /al menos 20/);
    await assert.rejects(postRequest(env.DB, { title_es: 'Título', course_id: 'no-existe' }), /no existe/);
    const ok = await postRequest(env.DB, { title_es: '  Título  ', course_id: 'campo', body_es: 'x'.repeat(30), status: 'published' });
    assert.deepEqual([ok.title_es, ok.topic, ok.status, ok.image, ok.course_id], ['Título', 'educacion', 'published', 'field', 'campo']);
});
