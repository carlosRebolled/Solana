// Convenios de becas con colegios desde el panel. Dan acceso gratis: solo administradores.
import { json, readJson, notFound, conflict } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { ensureUnchanged } from '../../lib/validate.js';
import { newId, randomBytes } from '../../lib/crypto.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Agreement } from '../../models/Agreement.js';
import { checkCourses } from '../../services/AgreementService.js';
import { agreementRequest, agreementCodeRequest } from '../../requests/sales.js';

// Código al azar, fácil de dictar: BECA-XXXXXX (sin 0/O ni 1/I/L).
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => `BECA-${[...randomBytes(6)].map((byte) => ALPHABET[byte % ALPHABET.length]).join('')}`;

export async function index(request, env) {
    await authorize(env, request, 'sales');
    return json({ agreements: (await Agreement.all(env.DB)).map(Agreement.serialize) });
}

export async function show(request, env, { id }) {
    await authorize(env, request, 'sales');
    const agreement = await Agreement.find(env.DB, id);
    if (!agreement) throw notFound('Convenio no encontrado.');
    return json({ agreement: Agreement.serialize(agreement), redemptions: await Agreement.redemptions(env.DB, id) });
}

// POST crea (código escrito o generado); PUT /:id edita. El código no cambia.
export async function save(request, env, params) {
    const user = await authorize(env, request, 'sales');
    const body = await readJson(request);
    const data = agreementRequest(body);
    const before = params.id ? await Agreement.find(env.DB, params.id) : null;
    if (params.id && !before) throw notFound('Convenio no encontrado.');
    if (before) ensureUnchanged(body.before, Agreement.serialize(before), Agreement.serialize(data), Object.keys(data));
    await checkCourses(env, data.courses, before);
    if (params.id) {
        await Agreement.update(env.DB, params.id, data);
        await audit(env, request, user, 'agreement.update', params.id, data);
        return json({ ok: true });
    }
    let code = agreementCodeRequest(body);
    if (code && (await Agreement.codeExists(env.DB, code))) throw conflict('Ese código ya existe.', { field: 'code' });
    while (!code || (await Agreement.codeExists(env.DB, code))) code = newCode();
    const id = newId();
    await Agreement.create(env.DB, id, code, data, user.id);
    await audit(env, request, user, 'agreement.create', id, { ...data, code });
    return json({ id, code }, { status: 201 });
}

// Un convenio con becas usadas no se borra (quedan en las cuentas): se desactiva.
export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const agreement = await Agreement.find(env.DB, id);
    if (!agreement) throw notFound('Convenio no encontrado.');
    const name = { institution: agreement.institution, code: agreement.code };
    if (agreement.used) {
        await Agreement.disable(env.DB, id);
        await audit(env, request, user, 'agreement.disable', id, name);
        return json({ ok: true, disabled: true });
    }
    await Agreement.delete(env.DB, id);
    await audit(env, request, user, 'agreement.delete', id, name);
    return json({ ok: true });
}
