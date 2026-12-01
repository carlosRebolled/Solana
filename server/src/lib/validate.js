// Validación de datos que llegan del navegador. Todo lo que entra se limpia y se limita aquí.
import { badRequest } from './http.js';

export function text(value, { field, min = 0, max = 500, required = false, trim = true } = {}) {
    if (value === undefined || value === null) {
        if (required) throw badRequest(`Falta el campo «${field}».`, { field });
        return '';
    }
    if (typeof value !== 'string' && typeof value !== 'number') throw badRequest(`El campo «${field}» no es válido.`, { field });
    let result = String(value);
    if (trim) result = result.trim();
    // Se quitan caracteres de control (salvo saltos de línea y tabuladores).
    result = result.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (required && !result) throw badRequest(`Falta el campo «${field}».`, { field });
    if (result.length < min) throw badRequest(`«${field}» debe tener al menos ${min} caracteres.`, { field });
    if (result.length > max) throw badRequest(`«${field}» admite como máximo ${max} caracteres.`, { field });
    return result;
}

export const optionalText = (value, options) => (value === undefined || value === null || value === '' ? null : text(value, options));

export function email(value, { field = 'email', required = true } = {}) {
    const result = text(value, { field, max: 254, required }).toLowerCase();
    if (!result && !required) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result)) throw badRequest('El correo no tiene un formato válido.', { field });
    return result;
}

export function password(value, { field = 'password' } = {}) {
    if (typeof value !== 'string') throw badRequest('Falta la contraseña.', { field });
    if (value.length < 10) throw badRequest('La contraseña debe tener al menos 10 caracteres.', { field });
    if (value.length > 200) throw badRequest('La contraseña es demasiado larga.', { field });
    if (!/[A-Za-zÀ-ÿ]/.test(value) || !/[0-9]/.test(value)) throw badRequest('La contraseña debe combinar letras y números.', { field });
    return value;
}

export function oneOf(value, allowed, { field, fallback } = {}) {
    if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
    if (!allowed.includes(value)) throw badRequest(`«${field}» debe ser uno de: ${allowed.join(', ')}.`, { field });
    return value;
}

export function integer(value, { field, min = -Infinity, max = Infinity, nullable = false } = {}) {
    if ((value === null || value === '' || value === undefined) && nullable) return null;
    const number = Number(value);
    if (!Number.isInteger(number)) throw badRequest(`«${field}» debe ser un número entero.`, { field });
    if (number < min || number > max) throw badRequest(`«${field}» debe estar entre ${min} y ${max}.`, { field });
    return number;
}

export const bool = (value) => value === true || value === 1 || value === '1' || value === 'true';

export function slug(value, { field = 'id' } = {}) {
    const result = text(value, { field, min: 2, max: 60, required: true }).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result)) throw badRequest('El identificador solo admite letras minúsculas, números y guiones.', { field });
    return result;
}

// Convierte un precio en dólares (39 o "39.50") a centavos; null si viene vacío.
export function priceToCents(value, { field = 'price' } = {}) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 100000) throw badRequest('El precio no es válido.', { field });
    return Math.round(number * 100);
}

export function isoDate(value, { field } = {}) {
    if (value === null || value === undefined || value === '') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw badRequest(`«${field}» no es una fecha válida.`, { field });
    return date.toISOString();
}
