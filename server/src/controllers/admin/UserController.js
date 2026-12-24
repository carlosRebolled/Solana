// Personas desde el panel: cuentas, roles, accesos a cursos, sesiones y enlaces de contraseña.
import { json, readJson, notFound } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { createSession } from '../../lib/auth.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { ensureCanUpdate, ensureCanDelete, ensureCanSetPassword } from '../../policies/UserPolicy.js';
import { ensureCanDeleteNote } from '../../policies/TeamPolicy.js';
import { PersonNote } from '../../models/PersonNote.js';
import { noteBody } from '../../requests/team.js';
import { User } from '../../models/User.js';
import { Session } from '../../models/Session.js';
import { setCertificateRevoked } from '../../services/CertificateService.js';
import * as users from '../../services/UserService.js';
import { userDetail, workSince } from '../../services/AdminService.js';
import * as rewards from '../../services/RewardService.js';
import { storeUserRequest, updateUserRequest, setPasswordRequest, optionalPasswordRequest, grantEnrollmentRequest, creditAdjustRequest } from '../../requests/people.js';
import { pageRequest } from '../../requests/site.js';
import { userListRequest } from '../../requests/lists.js';

const origin = (request) => new URL(request.url).origin;

export async function index(request, env) {
    await authorize(env, request, 'users');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const [{ rows, total }, overview] = await Promise.all([User.search(env.DB, { ...userListRequest(url), workSince: workSince(), ...page }), User.overview(env.DB)]);
    return json({ users: rows.map(User.toAdmin), total, ...overview, page: page.page, pageSize: page.pageSize });
}

// Notas internas. En el registro queda sobre quién se escribió, no lo que dice.
export async function storeNote(request, env, { id }) {
    const user = await authorize(env, request, 'users');
    const body = noteBody((await readJson(request)).body);
    if (!(await User.find(env.DB, id))) throw notFound('Persona no encontrada.');
    await PersonNote.create(env.DB, { userId: id, authorId: user.id, body });
    await audit(env, request, user, 'person.note', id);
    return json({ notes: await PersonNote.forUser(env.DB, id) }, { status: 201 });
}

export async function destroyNote(request, env, { id, note }) {
    const user = await authorize(env, request, 'users');
    const row = await PersonNote.find(env.DB, note);
    if (!row || row.user_id !== id) throw notFound('Esa nota ya no existe.');
    ensureCanDeleteNote(user, row);
    await PersonNote.delete(env.DB, note);
    await audit(env, request, user, 'person.unnote', id);
    return json({ notes: await PersonNote.forUser(env.DB, id) });
}

export async function show(request, env, { id }) {
    await authorize(env, request, 'users');
    return json(await userDetail(env, id));
}

export async function store(request, env) {
    const admin = await authorize(env, request, 'users');
    const data = storeUserRequest(await readJson(request));
    const created = await users.createUser(env, origin(request), admin, data);
    await audit(env, request, admin, 'user.create', created.id, { email: data.email, role: data.role });
    return json(created, { status: 201 });
}

export async function update(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    const before = await User.find(env.DB, id);
    if (!before) throw notFound('Persona no encontrada.');
    const body = await readJson(request);
    const data = updateUserRequest(body, before);
    const password = optionalPasswordRequest(body);
    ensureCanUpdate(admin, id, data);
    if (password) ensureCanSetPassword(admin, id);
    const changed = await users.updateUser(env, id, before, data, { password });
    const reason = password ? null : users.needsResetLink(before, data);
    const resetLink = reason ? await users.createResetLink(env, origin(request), id, admin.id) : null;
    await audit(env, request, admin, 'user.update', id, changed);
    if (password) await audit(env, request, admin, 'user.password', id);
    // Al cambiar su propio correo se cierran sus otras sesiones; en este dispositivo sigue, para que vea el enlace.
    const headers = id === admin.id && changed.email ? { 'Set-Cookie': await createSession(env, request, id) } : {};
    return json({ ok: true, ...(resetLink ? { resetLink, reason, email: data.email, expiresInHours: users.RESET_LINK_HOURS } : {}) }, { headers });
}

export async function destroy(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    ensureCanDelete(admin, id);
    const { user, remaining } = await users.deleteUser(env, id);
    await audit(env, request, admin, 'user.delete', id, { email: user.email });
    return json({ ok: true, remaining });
}

export async function adjustCredits(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    const data = creditAdjustRequest(await readJson(request));
    const result = await rewards.adjustCredits(env, admin, id, data);
    await audit(env, request, admin, 'credits.adjust', id, data);
    return json(result, { status: 201 });
}

export async function grantEnrollment(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    const data = grantEnrollmentRequest(await readJson(request));
    await users.grantEnrollment(env, admin, id, data);
    await audit(env, request, admin, 'enrollment.grant', id, { course: data.course, source: data.source });
    return json({ ok: true }, { status: 201 });
}

export async function revokeEnrollment(request, env, { id, course }) {
    const admin = await authorize(env, request, 'users');
    await users.revokeEnrollment(env, id, course);
    await audit(env, request, admin, 'enrollment.revoke', id, { course });
    return json({ ok: true });
}

export async function revokeSessions(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    if (!(await User.exists(env.DB, id))) throw notFound('Persona no encontrada.');
    await Session.deleteForUser(env.DB, id);
    await audit(env, request, admin, 'user.sessions.revoke', id);
    return json({ ok: true });
}

// Contraseña nueva para otra persona, sin enlace. Ni la respuesta ni el registro la traen: solo quién la cambió y a quién.
export async function setPassword(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    ensureCanSetPassword(admin, id);
    await users.setPassword(env, id, setPasswordRequest(await readJson(request)));
    await audit(env, request, admin, 'user.password', id);
    return json({ ok: true });
}

export async function createResetLink(request, env, { id }) {
    const admin = await authorize(env, request, 'users');
    if (!(await User.exists(env.DB, id))) throw notFound('Persona no encontrada.');
    const resetLink = await users.createResetLink(env, origin(request), id, admin.id);
    await audit(env, request, admin, 'user.reset_link', id);
    return json({ resetLink, expiresInHours: users.RESET_LINK_HOURS }, { status: 201 });
}

// Anular un certificado (por ejemplo, si se emitió por error) o volver a darlo por válido.
// La verificación pública muestra «anulado».
export async function setCertificate(request, env, { folio }) {
    const admin = await authorize(env, request, 'users');
    const { revoked } = await readJson(request);
    await setCertificateRevoked(env, folio, revoked === true);
    await audit(env, request, admin, revoked === true ? 'certificate.revoke' : 'certificate.restore', folio);
    return json({ ok: true });
}
