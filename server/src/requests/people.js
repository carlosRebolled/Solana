// Validación de cuentas: registro, acceso, contraseñas y cuentas creadas o editadas desde el panel.
import { badRequest } from '../lib/http.js';
import { isMinor } from '../lib/age.js';
import { text, optionalText, email, password, oneOf, integer, bool } from '../lib/validate.js';
import { USER_ROLES, USER_STATUSES, EDUCATION_LEVELS } from '../models/User.js';
import { TERMS_VERSION } from '../config/legal.js';
import { PROVIDER_IDS } from '../lib/oauth.js';
import { birthRequest } from './consents.js';
import { ENROLLMENT_SOURCES } from '../models/Enrollment.js';

const name = (value) => text(value, { field: 'name', min: 2, max: 80, required: true });
const language = (value) => oneOf(value, ['es', 'en'], { field: 'language', fallback: 'en' });
const firstName = (value) => text(value, { field: 'firstName', min: 2, max: 60, required: true });
const lastName = (value) => text(value, { field: 'lastName', min: 2, max: 80, required: true });

// País de residencia: código de 2 letras (OT = otro país).
function country(value, { required = false } = {}) {
    const code = optionalText(value, { field: 'country', max: 2 })?.toUpperCase() ?? null;
    if (!code) {
        if (required) throw badRequest('Elige tu país de residencia.', { field: 'country' });
        return null;
    }
    if (!/^[A-Z]{2}$/.test(code)) throw badRequest('El país debe ser un código de 2 letras.', { field: 'country' });
    return code;
}

// Teléfono o WhatsApp (opcional): de 7 a 15 dígitos, con +, espacios, guiones, puntos o paréntesis.
export function phone(value) {
    const result = optionalText(value, { field: 'phone', max: 25 });
    if (!result) return null;
    const digits = result.replace(/\D/g, '').length;
    if (!/^\+?[\d\s().-]+$/.test(result) || digits < 7 || digits > 15) throw badRequest('Escribe el teléfono solo con números, por ejemplo +506 8888 8888.', { field: 'phone' });
    return result;
}

const profession = (value) => optionalText(value, { field: 'profession', max: 80 });
const education = (value) => (value === undefined || value === null || value === '' ? null : oneOf(value, EDUCATION_LEVELS, { field: 'education' }));

// Separa un nombre completo en nombre (primera palabra) y apellidos (el resto).
export function splitName(full) {
    const [first, ...rest] = full.trim().split(/\s+/);
    return { first, last: rest.join(' ') };
}

// Registro desde el sitio. Obligatorios: nombre, apellidos, correo, contraseña y país. Opcionales:
// teléfono, profesión y nivel educativo. Hay que aceptar las condiciones y confirmar ser mayor de
// edad; recibir novedades es una casilla aparte y opcional.
export function registerRequest(body) {
    const data = {
        firstName: firstName(body.firstName),
        lastName: lastName(body.lastName),
        email: email(body.email),
        password: password(body.password),
        country: country(body.country, { required: true }),
        phone: phone(body.phone),
        profession: profession(body.profession),
        education: education(body.education),
        language: language(body.language),
        // Código del enlace de invitación (opcional; uno que no existe se ignora).
        ref: optionalText(body.ref, { field: 'ref', max: 20 })
    };
    // Con una invitación de su organización, una persona de 16 o 17 años da su fecha en vez de confirmar que es mayor (ConsentService).
    data.birthDate = birthRequest(body.birthDate);
    data.invitation = optionalText(body.invitation, { field: 'invitation', max: 100 });
    if (!data.birthDate && body.adult !== true) throw badRequest('Para crear una cuenta debes ser mayor de 18 años.', { field: 'adult' });
    if (body.acceptTerms !== true) throw badRequest('Debes aceptar las condiciones para crear la cuenta.', { field: 'acceptTerms' });
    data.consent = { termsVersion: TERMS_VERSION, adult: true, marketing: body.marketing === true };
    return data;
}

// «Completa tus datos»: la propia persona llena lo que falta (cuentas del inicio rápido o anteriores a
// las condiciones 1.0) o corrige sus datos. Confirmar la edad y aceptar las condiciones se pide solo
// si todavía no lo hizo con la versión vigente.
export function detailsRequest(body, user) {
    const data = {
        first_name: firstName(body.firstName),
        last_name: lastName(body.lastName),
        country: country(body.country, { required: true }),
        // Lo opcional que no se manda se queda como está; vacío lo borra.
        phone: body.phone === undefined ? user.phone ?? null : phone(body.phone),
        profession: body.profession === undefined ? user.profession ?? null : profession(body.profession),
        education_level: body.education === undefined ? user.education_level ?? null : education(body.education),
        confirm_adult: false, birthDate: null,
        terms_version: null,
        marketing_opt_in: body.marketing === undefined ? (user.marketing_opt_in ? 1 : 0) : (body.marketing === true ? 1 : 0)
    };
    if (!user.adult_confirmed_at) {
        data.birthDate = isMinor(user) ? null : birthRequest(body.birthDate);
        if (data.birthDate) data.invitation = optionalText(body.invitation, { field: 'invitation', max: 100 });
        else if (!isMinor(user)) {
            if (body.adult !== true) throw badRequest('Para usar tu cuenta debes ser mayor de 18 años.', { field: 'adult' });
            data.confirm_adult = true;
        }
    }
    if (user.terms_version !== TERMS_VERSION) {
        if (body.acceptTerms !== true) throw badRequest('Debes aceptar las condiciones para usar tu cuenta.', { field: 'acceptTerms' });
        data.terms_version = TERMS_VERSION;
    }
    return data;
}

// Adónde volver después de entrar: solo páginas de este sitio (igual que login.js).
export const safeReturn = (value) => (/^\.\/[a-z0-9-]+\.html([?#][\w\-=&%.#/+]*)?$/i.test(value ?? '') ? value : './campus.html');

// Inicio rápido: servicio, página de regreso, código de invitación e idioma (de la dirección).
export function quickStartRequest(provider, url) {
    if (!PROVIDER_IDS.includes(provider)) throw badRequest('Ese servicio no está disponible para iniciar sesión.', { field: 'provider' });
    const ref = url.searchParams.get('ref');
    return {
        provider,
        returnTo: safeReturn(url.searchParams.get('next') ?? url.searchParams.get('volver')),
        ref: ref && /^[A-Za-z0-9]{4,20}$/.test(ref) ? ref : null,
        language: url.searchParams.get('lang') === 'es' ? 'es' : 'en'
    };
}

export function loginRequest(body) {
    const address = email(body.email);
    if (typeof body.password !== 'string' || !body.password) throw badRequest('Escribe tu contraseña.', { field: 'password' });
    return { email: address, password: body.password };
}

export const changePasswordRequest = (body) => ({ current: String(body.current ?? ''), password: password(body.password, { field: 'password' }) });

// La que administración le pone a otra persona. Al guardar su cuenta es opcional: vacía no cambia nada.
export const setPasswordRequest = (body) => password(body.password);
export const optionalPasswordRequest = (body) => (body.password ? password(body.password) : null);

export const forgotPasswordRequest = (body) => email(body.email);

export const resetPasswordRequest = (body) => ({ token: text(body.token, { field: 'token', max: 100, required: true }), password: password(body.password) });

export const setupRequest = (body) => ({ token: String(body.token ?? ''), email: email(body.email), name: name(body.name), password: password(body.password) });

// Datos de contacto y perfil que el panel puede escribir (alta y edición).
const details = (body) => ({ phone: phone(body.phone), profession: profession(body.profession), education_level: education(body.education) });

// Cuenta nueva desde el panel. Sin contraseña, se entrega un enlace para que la persona elija la suya.
export function storeUserRequest(body) {
    return {
        email: email(body.email),
        firstName: firstName(body.firstName),
        lastName: lastName(body.lastName),
        role: oneOf(body.role, USER_ROLES, { field: 'role', fallback: 'student' }),
        country: country(body.country),
        language: language(body.language),
        ...details(body),
        password: body.password ? password(body.password) : null
    };
}

// Los campos que no llegan conservan su valor actual.
export function updateUserRequest(body, before) {
    const keep = (key, column, check) => (body[key] === undefined ? before[column] ?? null : check(body[key]));
    const legacy = splitName(before.full_name);
    return {
        first_name: body.firstName === undefined ? before.first_name ?? legacy.first : firstName(body.firstName),
        last_name: body.lastName === undefined ? before.last_name ?? legacy.last : lastName(body.lastName),
        email: email(body.email ?? before.email),
        role: oneOf(body.role ?? before.role, USER_ROLES, { field: 'role' }),
        status: oneOf(body.status ?? before.status, USER_STATUSES, { field: 'status' }),
        country: keep('country', 'country', country),
        phone: keep('phone', 'phone', phone),
        profession: keep('profession', 'profession', profession),
        education_level: keep('education', 'education_level', education),
        marketing_opt_in: body.marketing === undefined ? (before.marketing_opt_in ? 1 : 0) : (bool(body.marketing) ? 1 : 0)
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

