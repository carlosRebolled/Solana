// Busca en un archivo del panel los textos en español que no pasan por tr('español', 'inglés'). Lo usa idioma.test.mjs.
// Es un lector mínimo de JavaScript: salta comentarios, expresiones regulares y el primer argumento de tr(); del resto mira
// las cadenas y las plantillas, sin etiquetas ni direcciones internas (#/courses).
const SPANISH = /[áéíóúñ¿¡«»]|\b(el|los|las|una|unos|unas|del|que|para|con|por|este|esta|estos|estas|sin|desde|hasta|cuando|aquí|más|tus?|sus?|ya|no hay|nuev[oa]s?|todos|todas|cursos?|clases?|escuelas?|rutas?|personas?|pedidos?|cupón|cupones|convenios?|becas?|correos?|mensajes?|archivos?|imagen|imágenes|carpetas?|guardar|borrar|quitar|editar|cerrar|abrir|enviar|buscar|agregar|crear|cambiar|volver|nombre|fecha|estado|precio|título|descripción|usuario|estudiantes?|interesados?|avisos?)\b/i;
const HOLE = '\u0001'; // lo que en la plantilla va dentro de ${…}
const READ_ALOUD = /(?:aria-label|title|placeholder|alt|data-label)="([^"]*)"/g;

// Lo que se lee de una cadena: el texto entre etiquetas y los atributos que se muestran o se leen en voz alta.
const visible = (text) => text.replace(/<[^>]*>/g, (tag) => ` ${[...tag.matchAll(READ_ALOUD)].map((match) => match[1]).join(' · ')} `).replace(new RegExp(`#/[a-z/?=&${HOLE}-]*`, 'g'), ' ').trim();
// Claves, clases, direcciones y nombres de archivo: minúsculas y signos, sin frases.
const isCode = (text, original) => /^[a-z0-9_./?=&:#%\u0001 -]*$/.test(text) && !(/>[^<]*</.test(original) && /[a-z]{3}/.test(text));

export function untranslated(source) {
    const found = [];
    const check = (at, text) => {
        const read = visible(text);
        if (SPANISH.test(read) && !isCode(read, text)) found.push({ line: source.slice(0, at).split('\n').length, text: read.replaceAll(HOLE, '…').replace(/\s+/g, ' ') });
    };
    const quoted = (at, watch) => {
        let end = at + 1; let text = '';
        while (end < source.length && source[end] !== source[at]) { if (source[end] === '\\') end += 1; text += source[end]; end += 1; }
        if (watch) check(at, text);
        return end + 1;
    };
    const template = (at, watch) => {
        let end = at + 1; let text = '';
        while (end < source.length && source[end] !== '`') {
            if (source.startsWith('${', end)) { end = code(end + 2, '}', watch); text += HOLE; continue; }
            if (source[end] === '\\') end += 1;
            text += source[end]; end += 1;
        }
        if (watch) check(at, text);
        return end + 1;
    };
    const pattern = (at) => {
        let end = at + 1; let inSet = false;
        while (end < source.length && (source[end] !== '/' || inSet)) { if (source[end] === '\\') end += 1; else if (source[end] === '[') inSet = true; else if (source[end] === ']') inSet = false; end += 1; }
        end += 1; while (/[a-z]/.test(source[end])) end += 1;
        return end;
    };
    // Recorre el código hasta `close`. Con `watch` en falso no revisa textos: es el lado en español de tr().
    function code(at, close, watch) {
        let before = '';
        while (at < source.length) {
            const char = source[at];
            if (source.startsWith('//', at)) { const end = source.indexOf('\n', at); at = end < 0 ? source.length : end; continue; }
            if (source.startsWith('/*', at)) { at = source.indexOf('*/', at) + 2; continue; }
            if (char === close) return at + 1;
            if (char === '/' && /(^|[=(,:?&|!;{}[\n]|return|=>)$/.test(before.trim().slice(-6))) { at = pattern(at); before = 'x'; continue; }
            if (char === "'" || char === '"') { at = quoted(at, watch); before = 'x'; continue; }
            if (char === '`') { at = template(at, watch); before = 'x'; continue; }
            if (source.startsWith('tr(', at) && (source.slice(at - 3, at) === '...' || !/[\w.$]/.test(source[at - 1] ?? ''))) { at = code(code(at + 3, ',', false), ')', watch); before = 'x'; continue; }
            const pair = { '(': ')', '[': ']', '{': '}' }[char];
            if (pair) { at = code(at + 1, pair, watch); before = pair === '}' ? '}' : 'x'; continue; }
            before += char; at += 1;
        }
        return at;
    }
    for (let at = 0; at < source.length;) at = code(at, '\u0000', true);
    return found;
}
