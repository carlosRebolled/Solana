// Opciones de los datos de la cuenta que piden las políticas: país de residencia (obligatorio) y
// último nivel educativo (opcional). Las usan el registro, el perfil del campus y el panel.
// Las claves de nivel educativo son las mismas que EDUCATION_LEVELS en server/src/models/User.js.

// Estados Unidos va primero y es la opción predeterminada (el público principal del sitio).
export const countries = [
    ['US', 'Estados Unidos', 'United States'], ['CR', 'Costa Rica', 'Costa Rica'], ['MX', 'México', 'Mexico'], ['GT', 'Guatemala', 'Guatemala'], ['HN', 'Honduras', 'Honduras'],
    ['SV', 'El Salvador', 'El Salvador'], ['NI', 'Nicaragua', 'Nicaragua'], ['PA', 'Panamá', 'Panama'], ['CO', 'Colombia', 'Colombia'],
    ['EC', 'Ecuador', 'Ecuador'], ['PE', 'Perú', 'Peru'], ['CL', 'Chile', 'Chile'], ['AR', 'Argentina', 'Argentina'],
    ['UY', 'Uruguay', 'Uruguay'], ['DO', 'República Dominicana', 'Dominican Republic'], ['ES', 'España', 'Spain'],
    ['CA', 'Canadá', 'Canada'], ['OT', 'Otro país', 'Other country']
];

export const educationLevels = [
    ['primaria', 'Primaria', 'Primary school'],
    ['secundaria', 'Secundaria o colegio', 'Secondary school'],
    ['tecnico', 'Técnico', 'Technical training'],
    ['universitario', 'Universitario (bachillerato o licenciatura)', 'University degree'],
    ['posgrado', 'Posgrado (maestría o doctorado)', 'Postgraduate (master’s or doctorate)'],
    ['otro', 'Otro', 'Other']
];

// Nombre en español de un país o nivel; si el código no está en la lista, el código tal cual.
export const countryName = (code) => countries.find(([key]) => key === code)?.[1] ?? code ?? '';
export const educationName = (key) => educationLevels.find(([id]) => id === key)?.[1] ?? key ?? '';

// Códigos telefónicos para el campo «Teléfono o WhatsApp»: se elige el país (con su bandera) y se
// escribe solo el número. Varios países comparten el +1; por eso cada opción va por país.
// Al final, cuántos dígitos lleva un número de ese país sin el código ni el 0 inicial; dos cantidades
// (la menor y la mayor) donde los fijos y los celulares no miden lo mismo.
export const phoneCodes = [
    ['US', '1', 'Estados Unidos', 'United States', 10], ['CR', '506', 'Costa Rica', 'Costa Rica', 8], ['MX', '52', 'México', 'Mexico', 10], ['GT', '502', 'Guatemala', 'Guatemala', 8],
    ['HN', '504', 'Honduras', 'Honduras', 8], ['SV', '503', 'El Salvador', 'El Salvador', 8], ['NI', '505', 'Nicaragua', 'Nicaragua', 8],
    ['PA', '507', 'Panamá', 'Panama', 7, 8], ['CO', '57', 'Colombia', 'Colombia', 10], ['EC', '593', 'Ecuador', 'Ecuador', 8, 9],
    ['PE', '51', 'Perú', 'Peru', 8, 9], ['BO', '591', 'Bolivia', 'Bolivia', 8], ['CL', '56', 'Chile', 'Chile', 9],
    ['AR', '54', 'Argentina', 'Argentina', 10, 11], ['UY', '598', 'Uruguay', 'Uruguay', 8], ['PY', '595', 'Paraguay', 'Paraguay', 7, 9],
    ['VE', '58', 'Venezuela', 'Venezuela', 10], ['BR', '55', 'Brasil', 'Brazil', 10, 11], ['DO', '1', 'República Dominicana', 'Dominican Republic', 10],
    ['PR', '1', 'Puerto Rico', 'Puerto Rico', 10], ['CU', '53', 'Cuba', 'Cuba', 8],
    ['CA', '1', 'Canadá', 'Canada', 10], ['ES', '34', 'España', 'Spain', 9], ['GB', '44', 'Reino Unido', 'United Kingdom', 9, 10],
    ['FR', '33', 'Francia', 'France', 9], ['DE', '49', 'Alemania', 'Germany', 7, 13], ['IT', '39', 'Italia', 'Italy', 6, 11], ['NL', '31', 'Países Bajos', 'Netherlands', 9]
];
const phoneCountry = (iso) => phoneCodes.find(([code]) => code === iso);

// Bandera del país a partir de su código de dos letras (en Windows se ve como las dos letras).
export const flag = (iso) => iso.replace(/./g, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)));

// Separa un teléfono guardado («+506 8888 8888») en país y número. `prefer` desempata el +1.
export function splitPhone(phone, prefer) {
    const match = /^\+(\d{1,4})[\s.-]*(.*)$/.exec(String(phone ?? '').trim());
    if (!match) return { iso: null, number: String(phone ?? '').trim() };
    const digits = match[1] + match[2].replace(/\D/g, '');
    const found = phoneCodes.filter(([, dial]) => digits.startsWith(dial)).sort((a, b) => b[1].length - a[1].length);
    if (!found.length) return { iso: null, number: String(phone).trim() };
    const dial = found[0][1];
    // Con +1 y sin otra pista, Estados Unidos (va primero en la lista).
    const iso = (found.find(([code]) => code === prefer) ?? found.find(([, code]) => code === dial))[0];
    const rest = `${match[1]}${match[2]}`.slice(dial.length).trim();
    return { iso, number: rest };
}

// El 0 inicial es solo para llamar dentro del país y no va después del código (salvo en Italia, donde es
// parte del número).
const withoutTrunk = (iso, number) => (iso === 'IT' ? number : number.replace(/^0+(?=\d)/, ''));

// Une país y número en el formato que se guarda, con espacios en lugar de puntos. Un número que ya empieza con + lleva
// su propio código.
export function joinPhone(iso, number) {
    const value = String(number ?? '').replace(/[\s.]+/g, ' ').trim();
    if (!value) return '';
    if (value.startsWith('+')) return value;
    const dial = phoneCountry(iso)?.[1];
    return dial ? `+${dial} ${withoutTrunk(iso, value)}` : value;
}

// Opciones de la lista «País del teléfono» (`tr` elige el idioma de la página).
export const phoneOptions = (selected, tr) => phoneCodes.map(([iso, dial, es, en]) => `<option value="${iso}"${iso === selected ? ' selected' : ''}>${flag(iso)} +${dial} · ${tr(es, en)}</option>`).join('');

// Cuántos dígitos lleva un número de ese país: «8 dígitos», en [español, inglés].
export function phoneDigits(iso) {
    const [min, max = min] = phoneCountry(iso).slice(4);
    return min === max ? [`${min} dígitos`, `${min} digits`] : [`de ${min} a ${max} dígitos`, `${min} to ${max} digits`];
}

// Revisa un teléfono antes de enviarlo (es opcional: vacío está bien). Devuelve qué corregir, en [español,
// inglés], o null. Si empieza con «+», se revisa con el país de ese código; de un país que no está en la
// lista solo se sabe la cantidad general (de 7 a 15 dígitos, como en el servidor).
export function phoneProblem(iso, number) {
    const value = String(number ?? '').trim();
    if (!value) return null;
    if (!/^\+?[\d\s().-]+$/.test(value)) return ['El teléfono solo puede tener números, espacios, guiones, paréntesis y «+».', 'The phone number can only have digits, spaces, dashes, parentheses and “+”.'];
    const typed = value.startsWith('+') ? splitPhone(value, iso) : { iso, number: value };
    const country = phoneCountry(typed.iso);
    const digits = withoutTrunk(typed.iso, typed.number.replace(/\D/g, '')).length;
    if (!country) return digits < 7 || digits > 15 ? ['Revisa el teléfono: con el código del país lleva de 7 a 15 dígitos.', 'Check the phone number: with its country code it has 7 to 15 digits.'] : null;
    const [, dial, es, en, min, max = min] = country;
    if (digits >= min && digits <= max) return null;
    const [cantidad, amount] = phoneDigits(typed.iso);
    return [`${es}: el número debe tener ${cantidad}, sin contar el código +${dial}.`, `${en}: the number must have ${amount}, not counting the +${dial} code.`];
}
