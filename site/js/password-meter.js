// Indicador de la contraseña nueva (crear cuenta y elegir contraseña nueva): barra de seguridad
// estimada y la lista de requisitos, que se marcan mientras se escribe. Los requisitos están
// en password-rules.js.
import { tr, esc } from './ui.js';
import { checkPassword } from './password-rules.js';

export { checkPassword };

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
