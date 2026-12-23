// Saca de un archivo JavaScript los textos con forma de frase que puede leer una persona, listos para buscar su traducción.
// Lee el código letra por letra (comentarios, cadenas, plantillas y expresiones regulares), sin depender de cómo se llame la
// función que manda el mensaje: así un mensaje nuevo no se escapa.

// Todas las cadenas y plantillas: { text } o { parts: [texto, código, texto, código…] }.
function literals(source) {
    const found = [];
    // Recorre desde `at` hasta el cierre `end` y devuelve dónde sigue.
    const code = (at, end) => {
        let i = at; let before = '';
        while (i < source.length) {
            const char = source[i];
            if (source.startsWith('//', i)) { i = source.indexOf('\n', i); if (i < 0) return source.length; continue; }
            if (source.startsWith('/*', i)) { i = source.indexOf('*/', i) + 2; continue; }
            if (char === end) return i + 1;
            if (char === "'" || char === '"') { i = quoted(i); before = 'x'; continue; }
            if (char === '`') { i = template(i); before = 'x'; continue; }
            if (char === '/' && /(^|[=(,:?&|!;{}[\n>]|return)$/.test(before.trimEnd())) { i = pattern(i); before = 'x'; continue; }
            if (char === '{' || char === '(' || char === '[') { i = code(i + 1, { '{': '}', '(': ')', '[': ']' }[char]); before = char === '{' ? '}' : 'x'; continue; }
            before = (before + char).slice(-12); i += 1;
        }
        return i;
    };
    const letter = (i) => [{ n: '\n', t: '\t', r: '\r' }[source[i + 1]] ?? source[i + 1], i + 2];
    const quoted = (at) => {
        let [i, text] = [at + 1, ''];
        while (source[i] !== source[at]) { if (source[i] === '\\') { const [char, next] = letter(i); text += char; i = next; } else { text += source[i]; i += 1; } }
        found.push({ text });
        return i + 1;
    };
    const template = (at) => {
        const parts = ['']; let i = at + 1;
        while (i < source.length && source[i] !== '`') {
            if (source[i] === '\\') { const [char, next] = letter(i); parts[parts.length - 1] += char; i = next; }
            else if (source.startsWith('${', i)) { const next = code(i + 2, '}'); parts.push(source.slice(i + 2, next - 1), ''); i = next; }
            else { parts[parts.length - 1] += source[i]; i += 1; }
        }
        found.push({ parts });
        return i + 1;
    };
    const pattern = (at) => {
        let i = at + 1; let set = false;
        while (source[i] !== '/' || set) { if (source[i] === '\\') i += 1; else if (source[i] === '[') set = true; else if (source[i] === ']') set = false; i += 1; }
        return i + 1;
    };
    code(0, null);
    return found;
}

// Una frase: empieza con mayúscula, signo o un dato, tiene un espacio y termina en punto o en pregunta. Las consultas SQL, no.
const SQL = /( WHERE [a-z.]+| [<>]?=| <) \?$/;
const SENTENCE = /^(?![A-Z]{2,}[ (])[A-ZÁÉÍÓÚÑ«¿¡\d][^]* [^]*[.?!]$/;

// Las frases del archivo. Una con datos adentro sale en dos versiones, para probar el singular y el plural: la primera opción
// de cada «x ? 'a' : 'b'» con «1 persona» y 1, y la segunda con «7 personas» y 7.
export function sentences(source) {
    const all = literals(source);
    const sample = (expression, option) => {
        const choice = expression.match(/\? '([^']*)' : '([^']*)'$/);
        if (choice) return choice[1 + option];
        if (/^(people|students)\(/.test(expression)) return ['1 persona', '7 personas'][option];
        // Una constante del mismo archivo que también es una plantilla.
        const constant = /^\w+$/.test(expression) && source.match(new RegExp(`const ${expression} = (\`.*\`);`))?.[1];
        if (constant) return fill(literals(constant).at(-1).parts, option);
        return ['1', '7'][option];
    };
    const fill = (parts, option) => parts.map((part, index) => (index % 2 ? sample(part, option) : part)).join('');
    return [...new Set(all.flatMap(({ text, parts }) => (parts ? [fill(parts, 0), fill(parts, 1)] : [text])))].filter((text) => SENTENCE.test(text) && !SQL.test(text));
}
