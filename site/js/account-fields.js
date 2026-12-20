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
export const phoneCodes = [
    ['US', '1', 'Estados Unidos', 'United States'], ['CR', '506', 'Costa Rica', 'Costa Rica'], ['MX', '52', 'México', 'Mexico'], ['GT', '502', 'Guatemala', 'Guatemala'],
    ['HN', '504', 'Honduras', 'Honduras'], ['SV', '503', 'El Salvador', 'El Salvador'], ['NI', '505', 'Nicaragua', 'Nicaragua'],
    ['PA', '507', 'Panamá', 'Panama'], ['CO', '57', 'Colombia', 'Colombia'], ['EC', '593', 'Ecuador', 'Ecuador'],
    ['PE', '51', 'Perú', 'Peru'], ['BO', '591', 'Bolivia', 'Bolivia'], ['CL', '56', 'Chile', 'Chile'],
    ['AR', '54', 'Argentina', 'Argentina'], ['UY', '598', 'Uruguay', 'Uruguay'], ['PY', '595', 'Paraguay', 'Paraguay'],
    ['VE', '58', 'Venezuela', 'Venezuela'], ['BR', '55', 'Brasil', 'Brazil'], ['DO', '1', 'República Dominicana', 'Dominican Republic'],
    ['PR', '1', 'Puerto Rico', 'Puerto Rico'], ['CU', '53', 'Cuba', 'Cuba'],
    ['CA', '1', 'Canadá', 'Canada'], ['ES', '34', 'España', 'Spain'], ['GB', '44', 'Reino Unido', 'United Kingdom'],
    ['FR', '33', 'Francia', 'France'], ['DE', '49', 'Alemania', 'Germany'], ['IT', '39', 'Italia', 'Italy'], ['NL', '31', 'Países Bajos', 'Netherlands']
];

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

// Une país y número en el formato que se guarda. Un número que ya empieza con + se deja como está.
export function joinPhone(iso, number) {
    const value = String(number ?? '').trim();
    if (!value) return '';
    if (value.startsWith('+')) return value;
    const dial = phoneCodes.find(([code]) => code === iso)?.[1];
    return dial ? `+${dial} ${value.replace(/^0+(?=\d)/, '')}` : value;
}
