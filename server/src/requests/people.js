// Validación de cuentas: registro, acceso, contraseñas y cuentas creadas o editadas desde el panel.
import { badRequest } from '../lib/http.js';
import { text, optionalText, email, password, oneOf, integer } from '../lib/validate.js';
import { USER_ROLES, USER_STATUSES } from '../models/User.js';
import { ENROLLMENT_SOURCES } from '../models/Enrollment.js';

const name = (value) => text(value, { field: 'name', min: 2, max: 80, required: true });
const language = (value) => oneOf(value, ['es', 'en'], { field: 'language', fallback: 'es' });
const country = (value) => optionalText(value, { field: 'country', max: 2 })?.toUpperCase() ?? null;

export function registerRequest(body) {
    const data = {
        name: name(body.name),
        email: email(body.email),
        password: password(body.password),
        country: text(body.country, { field: 'country', max: 2 }).toUpperCase() || null,
        language: language(body.language),
        // Código del enlace de invitación (opcional; uno que no existe se ignora).
        ref: optionalText(body.ref, { field: 'ref', max: 20 })
    };
    if (body.acceptTerms !== true) throw badRequest('Debes aceptar las condiciones para crear la cuenta.', { field: 'acceptTerms' });
    return data;
}

export function loginRequest(body) {
    const address = email(body.email);
    if (typeof body.password !== 'string' || !body.password) throw badRequest('Escribe tu contraseña.', { field: 'password' });
    return { email: address, password: body.password };
}

export const changePasswordRequest = (body) => ({ current: String(body.current ?? ''), password: password(body.password, { field: 'password' }) });

export const forgotPasswordRequest = (body) => email(body.email);

export const resetPasswordRequest = (body) => ({ token: text(body.token, { field: 'token', max: 100, required: true }), password: password(body.password) });

export const setupRequest = (body) => ({ token: String(body.token ?? ''), email: email(body.email), name: name(body.name), password: password(body.password) });

// Cuenta nueva desde el panel. Sin contraseña, se entrega un enlace para que la persona elija la suya.
export function storeUserRequest(body) {
    return {
        email: email(body.email),
        name: name(body.name),
        role: oneOf(body.role, USER_ROLES, { field: 'role', fallback: 'student' }),
        country: country(body.country),
        language: language(body.language),
        password: body.password ? password(body.password) : null
    };
}

// Los campos que no llegan conservan su valor actual.
export function updateUserRequest(body, before) {
    return {
        full_name: name(body.name ?? before.full_name),
        email: email(body.email ?? before.email),
        role: oneOf(body.role ?? before.role, USER_ROLES, { field: 'role' }),
        status: oneOf(body.status ?? before.status, USER_STATUSES, { field: 'status' }),
        country: body.country === undefined ? before.country : country(body.country)
    };
}

// Ajuste de créditos desde el panel: positivo suma, negativo resta. La nota es obligatoria.
export function creditAdjustRequest(body) {
    const amount = integer(body.amount, { field: 'amount', min: -100000, max: 100000 });
    if (amount === 0) throw badRequest('Escribe cuántos créditos sumar o restar.', { field: 'amount' });
    return { amount, note: text(body.note, { field: 'note', min: 3, max: 200, required: true }) };
}

export const grantEnrollmentRequest = (body) => ({
    source: oneOf(body.source, ENROLLMENT_SOURCES.filter((source) => source !== 'purchase'), { field: 'source', fallback: 'admin' }),
    course: String(body.course ?? '')
});

export function userSearchRequest(url) {
    const role = url.searchParams.get('role');
    return { q: text(url.searchParams.get('q'), { field: 'q', max: 100 }), role: USER_ROLES.includes(role) ? role : null };
}
