// Certificados con folio verificable y becas por convenio con colegios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { saveState } from '../../src/services/AccountService.js';
import { certificatesFor, setCertificateRevoked } from '../../src/services/CertificateService.js';
import { redeemScholarship } from '../../src/services/AgreementService.js';
import { Certificate, newFolio, normalizeFolio } from '../../src/models/Certificate.js';
import { Agreement } from '../../src/models/Agreement.js';
import { User } from '../../src/models/User.js';
import { agreementRequest, agreementCodeRequest, scholarshipRequest } from '../../src/requests/sales.js';
import { api } from '../../src/routes.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();

async function setup() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', title: 'Trabajo de campo' }, { id: 'aves', topic: 'campo' }, { id: 'pronto', topic: 'campo', status: 'coming_soon', price_cents: null }],
        lessons: [{ id: 'c1', course: 'campo', position: 1 }, { id: 'c2', course: 'campo', position: 2 }, { id: 'a1', course: 'aves', position: 1 }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto' }, { id: 'caro' }, { id: 'admin', role: 'admin' }]
    });
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'purchase')").run();
    return env;
}
const user = (env, id) => User.find(env.DB, id);

test('folio: formato fácil de copiar, se acepta con o sin guiones', () => {
    const folio = newFolio();
    assert.match(folio, /^SFS-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
    assert.notEqual(newFolio(), folio);
    assert.equal(normalizeFolio(' sfs 7k3q x9m2 '), 'SFS-7K3Q-X9M2');
    assert.equal(normalizeFolio('SFS-7K3Q-X9M'), null);
    assert.equal(normalizeFolio("x' OR 1=1"), null);
});

test('al completar todas las clases se emite un certificado con folio, una sola vez', async () => {
    const env = await setup();
    const ana = await user(env, 'ana');
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0']));
    assert.deepEqual(await certificatesFor(env, ana), [], 'falta una clase');
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1', 'aves:0']));
    const [certificate, ...rest] = await certificatesFor(env, ana);
    assert.deepEqual(rest, [], 'sin acceso a «aves» no hay certificado');
    assert.deepEqual([certificate.course, certificate.name, certificate.titleEs, certificate.lessons, certificate.revoked], ['campo', 'Ana Mora', 'Trabajo de campo', 2, false]);
    // Si después se cambia el curso o el nombre, el certificado queda como se emitió.
    await env.DB.prepare("UPDATE courses SET title_es = 'Otro título' WHERE id = 'campo'").run();
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1']));
    const again = await certificatesFor(env, ana);
    assert.deepEqual(again.map((row) => [row.folio, row.titleEs]), [[certificate.folio, 'Trabajo de campo']]);
});

test('verificación pública: muestra solo lo impreso; un folio anulado sale como no válido', async () => {
    const env = await setup();
    const ana = await user(env, 'ana');
    await saveState(env, ana, 'solara-demo-progress', JSON.stringify(['campo:0', 'campo:1']));
    const [{ folio }] = await certificatesFor(env, ana);
    const call = async (path, init = {}) => {
        const request = new Request(`https://solara.test${path}`, init);
        const found = api.match(request.method, new URL(request.url).pathname);
        try { return await found.handler(request, env, found.params); } catch (error) { return { status: error.status, json: async () => ({ error: { message: error.message } }) }; }
    };
    const ok = await call(`/api/certificates/${folio.toLowerCase().replaceAll('-', '')}`);
    const { certificate } = await ok.json();
    assert.deepEqual(Object.keys(certificate).sort(), ['course', 'folio', 'issuedAt', 'lessons', 'name', 'titleEn', 'titleEs', 'valid']);
    assert.deepEqual([certificate.folio, certificate.course, certificate.name, certificate.valid], [folio, 'campo', 'Ana Mora', true]);
    assert.equal((await call('/api/certificates/SFS-2222-2222')).status, 404);
    assert.equal((await call('/api/certificates/cualquier-cosa')).status, 404);
    await setCertificateRevoked(env, folio, true);
    assert.equal((await (await call(`/api/certificates/${folio}`)).json()).certificate.valid, false);
    // Al borrar la cuenta, su certificado ya no se puede verificar.
    await User.destroy(env.DB, 'ana');
    assert.equal((await call(`/api/certificates/${folio}`)).status, 404);
});

test('convenio: datos del panel y código de beca', () => {
    const data = agreementRequest({ institution: 'Colegio Humanístico', seats: '5', courses: ['campo', 'campo'], expires_at: '2027-06-30T23:59:59Z' });
    assert.deepEqual([data.institution, data.seats, data.courses, data.active], ['Colegio Humanístico', 5, '["campo"]', 1]);
    assert.throws(() => agreementRequest({ institution: 'Colegio', seats: 0 }), /cuántas becas/);
    assert.throws(() => agreementRequest({ institution: 'Colegio', seats: 3, courses: ['<b>'] }), /cursos no es válida/);
    assert.equal(agreementCodeRequest({ code: ' beca 2027 ' }), 'BECA2027');
    assert.equal(agreementCodeRequest({}), null, 'vacío: se genera uno');
    assert.throws(() => agreementCodeRequest({ code: 'ab' }), /al menos 4/);
    assert.deepEqual(scholarshipRequest({ code: 'beca-x1', course: 'campo' }), { code: 'BECA-X1', course: 'campo' });
});

test('beca: da el curso gratis, una por persona, hasta llenar los cupos', async () => {
    const env = await setup();
    await Agreement.create(env.DB, 'conv', 'BECA-HUM', agreementRequest({ institution: 'Colegio Humanístico', seats: 2, courses: ['campo', 'aves'] }), 'admin');
    const beto = await user(env, 'beto');
    const result = await redeemScholarship(env, beto, { code: 'BECA-HUM', course: 'aves' });
    assert.deepEqual(result, { course: 'aves', institution: 'Colegio Humanístico' });
    assert.equal((await one(env, "SELECT source FROM enrollments WHERE user_id = 'beto' AND course_id = 'aves'")).source, 'scholarship');
    await assert.rejects(redeemScholarship(env, beto, { code: 'BECA-HUM', course: 'campo' }), /Ya usaste una beca/);
    await assert.rejects(redeemScholarship(env, await user(env, 'caro'), { code: 'BECA-HUM', course: 'pronto' }), /no incluye este curso/);
    await assert.rejects(redeemScholarship(env, await user(env, 'ana'), { code: 'BECA-HUM', course: 'campo' }), /Ya tienes acceso/);
    await redeemScholarship(env, await user(env, 'caro'), { code: 'BECA-HUM', course: 'campo' });
    const admin = await user(env, 'admin');
    await assert.rejects(redeemScholarship(env, admin, { code: 'BECA-HUM', course: 'aves' }), /ya se usaron todas/);
    assert.equal((await Agreement.find(env.DB, 'conv')).used, 2);
    assert.deepEqual((await Agreement.redemptions(env.DB, 'conv')).map((row) => row.user_id).sort(), ['beto', 'caro']);
    assert.equal(await one(env, "SELECT 1 AS x FROM enrollments WHERE user_id = 'admin'"), null, 'sin cupo no se da el acceso');
});

test('beca: código inexistente, apagado o vencido dice lo mismo y cuenta como intento fallido', async () => {
    const env = await setup();
    await Agreement.create(env.DB, 'off', 'BECA-OFF', { ...agreementRequest({ institution: 'Colegio', seats: 5 }), active: 0 }, 'admin');
    await Agreement.create(env.DB, 'old', 'BECA-OLD', agreementRequest({ institution: 'Colegio', seats: 5, expires_at: '2020-01-01T00:00:00Z' }), 'admin');
    const beto = await user(env, 'beto');
    for (const code of ['NO-EXISTE', 'BECA-OFF', 'BECA-OLD']) {
        await assert.rejects(redeemScholarship(env, beto, { code, course: 'campo' }), /no existe o ya no está vigente/);
    }
    for (let i = 0; i < 10; i += 1) await redeemScholarship(env, beto, { code: 'X', course: 'campo' }).catch(() => {});
    await Agreement.create(env.DB, 'ok', 'BECA-OK', agreementRequest({ institution: 'Colegio', seats: 5 }), 'admin');
    await assert.rejects(redeemScholarship(env, beto, { code: 'BECA-OK', course: 'campo' }), (error) => error.status === 429, 'tras muchos intentos fallidos espera un rato');
});
