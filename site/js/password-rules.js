// Reglas de una contraseña nueva y su seguridad estimada. Las usan el sitio (password-meter.js) y el panel. Los requisitos son
// los mismos que revisa el servidor (server/src/lib/validate.js → password): 10 caracteres, letras y números. El símbolo es
// solo una recomendación.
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
