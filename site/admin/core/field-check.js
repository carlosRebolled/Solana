// Qué tiene mal un campo, dicho con palabras del panel y no con las del navegador (que salen en el idioma del navegador). Se basa en lo que
// el campo ya declara: su tipo, su mínimo y máximo, su paso y su patrón. Lo que decide si se guarda sigue siendo el servidor.
import { tr } from './language.js';

const number = (value) => value !== '' && value !== undefined;

// Texto del error, o '' si está bien. Un campo vacío no se reclama aquí: eso lo dice el formulario al enviarse.
export function fieldProblem(input) {
    if (!input.closest('.adm-field') || input.closest('[role="search"]') || input.disabled || input.readOnly || !input.value.trim() || input.validity.valid) return '';
    const { typeMismatch, patternMismatch, rangeUnderflow, rangeOverflow, stepMismatch } = input.validity;
    if (typeMismatch) return input.type === 'email' ? tr('Escribe el correo completo, por ejemplo ana@correo.com.', 'Enter the full email address, for example ana@example.com.')
        : tr('Escribe la dirección completa, con https:// al principio.', 'Enter the full address, starting with https://.');
    if (patternMismatch && input.pattern.startsWith('[a-z0-9]')) return tr('Usa solo minúsculas sin tilde, números y guiones.', 'Use only unaccented lowercase letters, numbers and hyphens.');
    if (input.type !== 'number') return '';
    if (rangeUnderflow || rangeOverflow) return number(input.min) && number(input.max) ? tr(`Escribe un número entre ${input.min} y ${input.max}.`, `Enter a number between ${input.min} and ${input.max}.`)
        : rangeUnderflow ? tr(`Escribe ${input.min} o más.`, `Enter ${input.min} or more.`) : tr(`Escribe ${input.max} o menos.`, `Enter ${input.max} or less.`);
    if (stepMismatch) return Number(input.step || 1) === 1 ? tr('Escribe un número entero, sin decimales.', 'Enter a whole number, without decimals.') : tr('Son demasiados decimales.', 'That’s too many decimals.');
    return '';
}
