// Validación de datos que llegan del navegador. Todo lo que entra se limpia y se limita aquí.
import { badRequest, stale } from './http.js';
import { changedMeanwhile } from '../../../site/js/changed-meanwhile.js';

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

// Un texto en los dos idiomas (title_es y title_en). Basta con escribir uno: el que falte copia al otro. `read` limpia cada uno.
export function bilingual(body, name, { min = 0, max, required = false, read = text }) {
    const [en, es] = ['en', 'es'].map((language) => {
        const field = `${name}_${language}`;
        const value = read(body[field], { field, max });
        return value && text(value, { field, min, max });
    });
    if (required && !en && !es) throw badRequest(`Falta el campo «${name}_en».`, { field: `${name}_en` });
    return { [`${name}_es`]: es || en, [`${name}_en`]: en || es };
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

// Un número, o un texto con un número como lo manda un formulario. Vacíos, casillas y listas no valen.
export const numeric = (value) => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN);

export function integer(value, { field, min = -Infinity, max = Infinity, nullable = false } = {}) {
    if ((value === null || value === '' || value === undefined) && nullable) return null;
    const number = numeric(value);
    if (!Number.isInteger(number)) throw badRequest(`«${field}» debe ser un número entero.`, { field });
    if (number < min || number > max) throw badRequest(`«${field}» debe estar entre ${min} y ${max}.`, { field });
    return number;
}

export const bool = (value) => value === true || value === 1 || value === '1' || value === 'true';

// Encendido o apagado (1 o 0); sin valor queda encendido. Otra cosa se rechaza, para no apagar nada por error.
export function onOff(value, { field } = {}) {
    if (value === undefined) return 1;
    if (![true, false, 1, 0, '1', '0', 'true', 'false'].includes(value)) throw badRequest(`«${field}» debe ser verdadero o falso.`, { field });
    return bool(value) ? 1 : 0;
}

// Fecha del último cambio que tenía el formulario al abrirse (para notar si otra persona guardó después), o null.
export const version = (value) => (typeof value === 'string' && value ? value.slice(0, 40) : null);
// ¿Lo que se manda ya es lo guardado? Pasa cuando se corta la conexión justo después de guardar y se intenta otra vez:
// no es un choque con otra persona. Los datos que no vienen (undefined) no cuentan.
export const alreadySaved = (row, data) => Object.entries(data).every(([key, value]) => value === undefined || row[key] === value);
// Lo mismo para lo que no lleva esa fecha: el formulario manda en `before` lo que mostraba al abrirse (ver changedMeanwhile).
export function ensureUnchanged(before, current, next, keys) {
    if (changedMeanwhile(before, current, next, keys)) throw stale();
}

export function slug(value, { field = 'id' } = {}) {
    const result = text(value, { field, min: 2, max: 60, required: true }).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result)) throw badRequest('El identificador solo admite letras minúsculas, números y guiones.', { field });
    return result;
}

// Convierte un precio en dólares (39 o "39.50") a centavos; null si viene vacío.
export function priceToCents(value, { field = 'price' } = {}) {
    if (value === null || value === undefined || value === '') return null;
    const number = numeric(value);
    if (!Number.isFinite(number) || number < 0 || number > 100000) throw badRequest('El precio no es válido.', { field });
    return Math.round(number * 100);
}

// Fecha AAAA-MM-DD, con hora opcional, guardada en UTC. El día debe existir (el 31 de febrero no se corre a marzo).
export function isoDate(value, { field } = {}) {
    if (value === null || value === undefined || value === '') return null;
    const [, day] = String(value).match(/^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/) ?? [];
    const date = new Date(day ? value : NaN);
    if (Number.isNaN(date.getTime()) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw badRequest(`«${field}» no es una fecha válida.`, { field });
    return date.toISOString();
}
