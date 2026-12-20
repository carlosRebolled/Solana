// Indicador de la contraseña nueva (crear cuenta y elegir contraseña nueva): barra de seguridad
// estimada y la lista de requisitos, que se marcan mientras se escribe. Los requisitos son los mismos
// que revisa el servidor (server/src/lib/validate.js → password): 10 caracteres, letras y números.
// El símbolo es solo una recomendación.
import { tr, esc } from './ui.js';

const COMMON = /(1234|abcd|qwer|asdf|password|contrase|solara|(.)\2{3,})/i;

export function checkPassword(value = '') {
    const rules = {
        length: value.length >= 10,
        letters: /[A-Za-zÀ-ÿ]/.test(value),
        numbers: /[0-9]/.test(value),
        symbol: /[^A-Za-zÀ-ÿ0-9\s]/.test(value)
    };
    const ok = rules.length && rules.letters && rules.numbers;
    const kinds = [/[a-zà-ÿ]/, /[A-ZÀ-Ý]/, /[0-9]/, /[^A-Za-zÀ-ÿ0-9]/].filter((pattern) => pattern.test(value)).length;
    let score = 0;
    if (value) score = 1;
    if (ok) score = 2;
    if (ok && (value.length >= 14 || kinds >= 3)) score = 3;
    if (ok && value.length >= 12 && kinds >= 3 && (rules.symbol || value.length >= 18)) score = 4;
    if (score > 1 && COMMON.test(value)) score -= 1;
    return { rules, ok, score };
}

const LEVELS = () => [tr('—', '—'), tr('Débil', 'Weak'), tr('Aceptable', 'Fair'), tr('Buena', 'Good'), tr('Fuerte', 'Strong')];
const RULES = () => [
    ['length', tr('10 caracteres o más', '10 or more characters')],
    ['letters', tr('Letras', 'Letters')],
    ['numbers', tr('Números', 'Numbers')],
    ['symbol', tr('Un símbolo, como ! o # (recomendado)', 'A symbol, like ! or # (recommended)')]
];

// HTML del indicador. La lista lleva id="password-hint" para que el campo la anuncie (aria-describedby).
export function passwordMeter() {
    return `<div class="pw-meter" id="password-meter" data-score="0">
        <div class="pw-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <p class="pw-level">${tr('Seguridad (estimada):', 'Strength (estimate):')} <strong id="password-level">${LEVELS()[0]}</strong></p>
        <ul class="pw-rules" id="password-hint">${RULES().map(([key, text]) => `<li data-rule="${key}" data-met="false"><span class="pw-check" aria-hidden="true"></span>${esc(text)}<span class="pw-state">${tr(': pendiente', ': missing')}</span></li>`).join('')}</ul>
    </div>`;
}

// Mensaje bajo «Confirmar contraseña».
export const matchNote = () => '<p class="pw-match" id="password-match" aria-live="polite" hidden></p>';

export function updateMeter(password, confirm) {
    const meter = document.getElementById('password-meter');
    if (meter && password) {
        const { rules, score } = checkPassword(password.value);
        meter.dataset.score = String(score);
        document.getElementById('password-level').textContent = LEVELS()[score];
        for (const item of meter.querySelectorAll('[data-rule]')) {
            const met = rules[item.dataset.rule];
            item.dataset.met = String(met);
            item.querySelector('.pw-state').textContent = met ? tr(': listo', ': done') : tr(': pendiente', ': missing');
        }
    }
    const note = document.getElementById('password-match');
    if (note && password && confirm) {
        note.hidden = !confirm.value;
        const same = confirm.value === password.value;
        note.dataset.ok = String(same);
        note.textContent = same ? tr('✓ Las contraseñas coinciden.', '✓ The passwords match.') : tr('Todavía no coinciden.', 'They do not match yet.');
    }
}
