// Arma un PDF en el navegador, sin programas externos: cada página es una imagen a página completa, con su texto
// invisible encima (así se puede buscar, seleccionar y copiar) y sus enlaces.

const encoder = new TextEncoder();
// Letras que el PDF guarda con otro número que Unicode (tabla WinAnsi, posiciones 128 a 159).
const WIN_ANSI = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 157, 'Ÿ': 159 };

// Texto dentro de la página. Una letra que esa tabla no tiene va sin su tilde o, si no hay equivalente, se omite: la
// imagen la muestra bien de todos modos.
function pageText(value) {
    let hex = '';
    for (const letter of String(value).replace(/\s+/g, ' ')) {
        for (const option of [letter, letter.normalize('NFD').replace(/\p{Diacritic}/gu, '')]) {
            const code = WIN_ANSI[option] ?? (option.length === 1 ? option.charCodeAt(0) : 0);
            if ((code >= 32 && code < 127) || (code >= 128 && code <= 255)) { hex += code.toString(16).padStart(2, '0'); break; }
        }
    }
    return `<${hex}>`;
}
// Texto de los datos del documento (título, autor…): admite cualquier alfabeto.
const infoText = (value) => `<feff${[...Array(String(value).length).keys()].map((at) => String(value).charCodeAt(at).toString(16).padStart(4, '0')).join('')}>`;
const address = (url) => `(${encodeURI(decodeURI(url)).replace(/[\\()]/g, '\\$&')})`;
const number = (value) => String(Math.round(value * 1000) / 1000);
const stamp = (date) => `(D:${date.toISOString().replace(/\D/g, '').slice(0, 14)}Z)`;

/**
 * pages: [{ jpeg: Uint8Array, pixels: [ancho, alto], size: [ancho, alto] en puntos (72 por pulgada),
 *           texts: [{ text, x, y, size, stretch }], links: [{ url, x, y, width, height }] }]
 * Las medidas de textos y enlaces van en puntos desde la esquina de arriba a la izquierda; `y` es la línea base.
 */
export function buildPdf(pages, { title, subject = '', keywords = '', author = 'Solara Field School', language = 'es', created = new Date() }) {
    const objects = []; // Cada objeto es una lista de trozos: textos o bytes.
    const add = (...chunks) => objects.push(chunks);
    const stream = (dictionary, bytes) => [`<< ${dictionary} /Length ${bytes.length} >>\nstream\n`, bytes, '\nendstream'];
    // Los números de los objetos se saben de antemano: 1 catálogo, 2 páginas, 3 datos, 4 letra y, por página, los suyos.
    let next = 5;
    const plan = pages.map((page) => { const first = next; next += 3 + (page.links ?? []).length; return first; });
    add(`<< /Type /Catalog /Pages 2 0 R /Lang (${language}) /ViewerPreferences << /DisplayDocTitle true >> >>`);
    add(`<< /Type /Pages /Count ${pages.length} /Kids [${plan.map((id) => `${id} 0 R`).join(' ')}] >>`);
    add(`<< /Title ${infoText(title)} /Author ${infoText(author)} /Subject ${infoText(subject)} /Keywords ${infoText(keywords)} /Creator ${infoText(author)} /CreationDate ${stamp(created)} >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    pages.forEach((page, index) => {
        const id = plan[index];
        const [width, height] = page.size;
        const links = page.links ?? [];
        const annotations = links.length ? ` /Annots [${links.map((_, at) => `${id + 3 + at} 0 R`).join(' ')}]` : '';
        add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width)} ${number(height)}] /Resources << /XObject << /Im ${id + 2} 0 R >> /Font << /F 4 0 R >> >> /Contents ${id + 1} 0 R${annotations} >>`);
        const texts = (page.texts ?? []).map((item) => `/F ${number(item.size)} Tf ${number((item.stretch ?? 1) * 100)} Tz 1 0 0 1 ${number(item.x)} ${number(height - item.y)} Tm ${pageText(item.text)} Tj`);
        add(...stream('', encoder.encode(`q ${number(width)} 0 0 ${number(height)} 0 0 cm /Im Do Q\n${texts.length ? `BT 3 Tr\n${texts.join('\n')}\nET` : ''}`)));
        add(...stream(`/Type /XObject /Subtype /Image /Width ${page.pixels[0]} /Height ${page.pixels[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, page.jpeg));
        for (const link of links) add(`<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${number(link.x)} ${number(height - link.y - link.height)} ${number(link.x + link.width)} ${number(height - link.y)}] /A << /S /URI /URI ${address(link.url)} >> >>`);
    });

    const chunks = [];
    let length = 0;
    const write = (chunk) => { const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk; chunks.push(bytes); length += bytes.length; };
    write('%PDF-1.4\n');
    write(new Uint8Array([37, 226, 227, 207, 211, 10])); // Avisa a otros programas que el archivo trae bytes.
    const starts = objects.map((object, index) => { const at = length; write(`${index + 1} 0 obj\n`); object.forEach(write); write('\nendobj\n'); return at; });
    const table = length;
    write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`);
    write(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
    const file = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) { file.set(chunk, at); at += chunk.length; }
    return file;
}
