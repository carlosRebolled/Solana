// Datos de la cuenta según las políticas 1.0: obligatorios y opcionales al registrarse, lo que la
// persona aceptó (versión de las condiciones, mayoría de edad y novedades) y cambios desde el panel.
// También lo que recibe de sus cursos (guías de las clases y cursos que no están disponibles).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createEnv, seed } from '../support/fakes.mjs';
import { registerRequest, storeUserRequest, updateUserRequest, splitName } from '../../src/requests/people.js';
import { profile, register } from '../../src/services/AccountService.js';
import { publicCatalog } from '../../src/services/CatalogService.js';
import { createSession, currentUser } from '../../src/lib/auth.js';
import { hashPassword } from '../../src/lib/crypto.js';
import * as users from '../../src/services/UserService.js';
import { User, EDUCATION_LEVELS } from '../../src/models/User.js';
import { TERMS_VERSION } from '../../src/config/legal.js';
import { educationLevels } from '../../../site/js/account-fields.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const rejects = (fn, pattern) => assert.throws(fn, (error) => pattern.test(error.message) || pattern.test(error.details?.field ?? ''));

const body = { firstName: ' Ana ', lastName: 'Mora Jiménez', email: 'ANA@example.test', password: 'clave-segura-1', country: 'cr', adult: true, acceptTerms: true };

test('registro: nombre, apellidos, correo y país son obligatorios; mayoría de edad y condiciones también', () => {
    const data = registerRequest(body);
    assert.equal(data.firstName, 'Ana');
    assert.equal(data.lastName, 'Mora Jiménez');
    assert.equal(data.country, 'CR');
    assert.deepEqual(data.consent, { termsVersion: TERMS_VERSION, adult: true, marketing: false }, 'las novedades empiezan sin aceptar');
    assert.equal(registerRequest({ ...body, marketing: true }).consent.marketing, true);
    rejects(() => registerRequest({ ...body, firstName: '' }), /firstName/);
    rejects(() => registerRequest({ ...body, lastName: undefined }), /lastName/);
    rejects(() => registerRequest({ ...body, country: '' }), /país de residencia/);
    rejects(() => registerRequest({ ...body, country: 'Costa Rica' }), /country/);
    rejects(() => registerRequest({ ...body, adult: false }), /mayor de 18/);
    rejects(() => registerRequest({ ...body, acceptTerms: undefined }), /condiciones/);
});

test('registro: teléfono, profesión y nivel educativo son opcionales y se validan', () => {
    const empty = registerRequest(body);
    assert.equal(empty.phone, null);
    assert.equal(empty.profession, null);
    assert.equal(empty.education, null);
    const full = registerRequest({ ...body, phone: '+506 8888-8888', profession: 'Bióloga', education: 'universitario' });
    assert.equal(full.phone, '+506 8888-8888');
    assert.equal(full.profession, 'Bióloga');
    assert.equal(full.education, 'universitario');
    rejects(() => registerRequest({ ...body, phone: '12345' }), /teléfono/);
    rejects(() => registerRequest({ ...body, phone: 'llámame' }), /teléfono/);
    rejects(() => registerRequest({ ...body, education: 'doctorado-honoris' }), /education/);
    rejects(() => registerRequest({ ...body, profession: 'x'.repeat(81) }), /profession/);
});

test('la versión de las condiciones y los niveles educativos coinciden con el sitio', () => {
    const legal = readFileSync(join(root, 'site', 'js', 'legal.js'), 'utf8');
    assert.equal(legal.match(/const VERSION = '([^']+)'/)[1], TERMS_VERSION);
    assert.deepEqual(educationLevels.map(([key]) => key), EDUCATION_LEVELS);
});

test('registrarse guarda los datos y lo que la persona aceptó, con fecha', async () => {
    const env = createEnv();
    const user = await register(env, '1.1.1.1', registerRequest({ ...body, phone: '+506 8888 8888', profession: 'Guía', education: 'tecnico', marketing: true }));
    assert.equal(user.full_name, 'Ana Mora Jiménez', 'el nombre completo une nombre y apellidos');
    assert.equal(user.first_name, 'Ana');
    assert.equal(user.last_name, 'Mora Jiménez');
    assert.equal(user.terms_version, TERMS_VERSION);
    assert.ok(user.terms_accepted_at && user.adult_confirmed_at && user.marketing_updated_at);
    const admin = User.toAdmin(user);
    assert.deepEqual(
        [admin.firstName, admin.lastName, admin.country, admin.phone, admin.profession, admin.education, admin.marketing, admin.termsVersion],
        ['Ana', 'Mora Jiménez', 'CR', '+506 8888 8888', 'Guía', 'tecnico', true, TERMS_VERSION]
    );
    assert.equal(User.toPublic(user).phone, '+506 8888 8888');
});

test('panel: crear y editar la cuenta con los mismos datos; cambiar las novedades guarda la fecha', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'admin', role: 'admin', name: 'Admin' }] });
    const created = await users.createUser(env, 'https://x.test', { id: 'admin' }, storeUserRequest({ email: 'luis@example.test', firstName: 'Luis', lastName: 'Vargas', country: 'mx', phone: '+52 55 0000 0000', education: 'posgrado' }));
    const before = await one(env, 'SELECT * FROM users WHERE id = ?', created.id);
    assert.deepEqual([before.full_name, before.country, before.education_level, before.terms_version, before.marketing_opt_in], ['Luis Vargas', 'MX', 'posgrado', null, 0]);

    const changed = await users.updateUser(env, created.id, before, updateUserRequest({ lastName: 'Vargas Soto', phone: '', profession: 'Docente', marketing: true }, before));
    assert.deepEqual(changed, { last_name: 'Vargas Soto', phone: null, profession: 'Docente', marketing_opt_in: 1 });
    const after = await one(env, 'SELECT * FROM users WHERE id = ?', created.id);
    assert.equal(after.full_name, 'Luis Vargas Soto');
    assert.equal(after.marketing_opt_in, 1);
    assert.ok(after.marketing_updated_at, 'queda la fecha en que cambió la preferencia');

    // Lo que no llega conserva su valor; quitar las novedades vuelve a registrar la fecha.
    await users.updateUser(env, created.id, after, updateUserRequest({ marketing: false }, after));
    const last = await one(env, 'SELECT * FROM users WHERE id = ?', created.id);
    assert.deepEqual([last.marketing_opt_in, last.profession, last.country], [0, 'Docente', 'MX']);
});

test('cuentas anteriores: el nombre completo se separa en nombre y apellidos', async () => {
    assert.deepEqual(splitName('  María José  Pérez Solís '), { first: 'María', last: 'José Pérez Solís' });
    assert.deepEqual(splitName('Jefa'), { first: 'Jefa', last: '' });

    // La migración 0009 hace lo mismo con las cuentas que ya existían.
    const sqlite = new DatabaseSync(':memory:');
    const dir = join(root, 'server', 'migrations');
    const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
    for (const file of files.filter((name) => name < '0009')) sqlite.exec(readFileSync(join(dir, file), 'utf8'));
    sqlite.exec("INSERT INTO users (id, email, password_hash, full_name) VALUES ('a', 'a@x.test', 'x', 'Ana Mora Jiménez'), ('b', 'b@x.test', 'x', 'Jefa')");
    for (const file of files.filter((name) => name >= '0009')) sqlite.exec(readFileSync(join(dir, file), 'utf8'));
    assert.deepEqual(sqlite.prepare('SELECT first_name, last_name, marketing_opt_in FROM users ORDER BY id').all().map((row) => ({ ...row })), [
        { first_name: 'Ana', last_name: 'Mora Jiménez', marketing_opt_in: 0 },
        { first_name: 'Jefa', last_name: '', marketing_opt_in: 0 }
    ]);
});

// ---------- Lo que la cuenta recibe de sus cursos ----------

test('la guía de una clase de pago no sale en el catálogo público: llega con la cuenta de quien tiene el curso', async () => {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [
            { id: 'campo', topic: 'campo' }, { id: 'viejo', topic: 'campo', status: 'archived' }, { id: 'corregir', topic: 'campo', status: 'draft', title: 'En arreglo' },
            { id: 'reserva', topic: 'campo', status: 'coming_soon', early_price_cents: 1000, launch_date: '2999-01-01' }
        ],
        lessons: ['campo', 'viejo', 'corregir', 'reserva'].flatMap((course) => [1, 2].map((position) => ({ id: `${course}-${position}`, course, position, is_preview: position === 1 ? 1 : 0 }))),
        users: [{ id: 'ana' }, { id: 'beto' }, { id: 'jefa', role: 'admin' }]
    });
    await env.DB.prepare("UPDATE lessons SET guide_es = 'Paso ' || id, guide_en = 'Step ' || id").run();
    const site = await publicCatalog(env);
    const guides = (id) => site.courses.find((course) => course.id === id).lessons.map((lesson) => lesson[2]);
    assert.deepEqual([guides('campo'), site.englishCourses.campo[2].map((lesson) => lesson[2])], [['Paso campo-1', ''], ['Step campo-1', '']]);
    assert.deepEqual(guides('reserva'), ['', ''], 'antes del lanzamiento no se envía ninguna');

    for (const user of ['ana', 'jefa']) await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) SELECT ?, id, 'admin' FROM courses").bind(user).run();
    const own = async (id) => profile(env, await User.find(env.DB, id));
    const ana = await own('ana');
    assert.deepEqual(ana.guides, { campo: { 0: ['Paso campo-1', 'Step campo-1', '', ''], 1: ['Paso campo-2', 'Step campo-2', '', ''] }, viejo: { 0: ['Paso viejo-1', 'Step viejo-1', '', ''], 1: ['Paso viejo-2', 'Step viejo-2', '', ''] } });
    assert.deepEqual(ana.unavailable, [{ id: 'corregir', title: ['En arreglo', 'En arreglo'] }], 'un curso suyo que volvió a borrador se nombra, sin su contenido');
    assert.ok((await own('jefa')).guides.reserva, 'el equipo la ve antes del lanzamiento');
    const beto = await own('beto');
    assert.deepEqual([beto.guides, beto.unavailable], [{}, []]);
});

test('la cuenta dice si tiene contraseña propia y si confirmó su correo, sin enviar la contraseña', async () => {
    const env = createEnv();
    await seed(env, { users: [{ id: 'rapida' }, { id: 'propia', password_hash: await hashPassword('clave-segura-1') }] });
    await env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = 'rapida'").run();
    const session = async (id) => {
        const cookie = (await createSession(env, new Request('http://localhost/'), id)).split(';')[0];
        return currentUser(env, new Request('http://localhost/', { headers: { Cookie: cookie } }));
    };
    const { user: quick } = await profile(env, await session('rapida'));
    const { user: own } = await profile(env, await session('propia'));
    assert.deepEqual([quick.hasPassword, quick.emailVerified, own.hasPassword, own.emailVerified], [false, true, true, false]);
    assert.equal(/disabled|pbkdf2|password_hash/.test(JSON.stringify([quick, own])), false);
    assert.ok((await session('propia')).password_hash.length < 10, 'la sesión no lleva la contraseña guardada');
});
