// Base de los documentos de Solara que se descargan (diploma, recibo e historial académico): hojas tamaño carta
// dibujadas en el navegador (canvas) con las letras y los colores de la marca, y su PDF. No se envía nada a un servidor.
import { buildPdf } from './pdf.js';

export const TITLE = "'Newsreader', Georgia, serif";
export const SANS = "'Inter', system-ui, sans-serif";
export const COLORS = { paper: '#F3F5ED', ink: '#26332F', soft: '#4C5B55', forest: '#005044', lime: '#D9EE92', sage: '#A8CBB9', brown: '#896A4B' };

let flower;
// La flor de Solara y las letras con las que se va a escribir `sample` (incluye las de nombres con tildes de otros idiomas).
export async function paperParts(sample) {
    flower ??= new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => { flower = undefined; resolve(null); };
        image.src = new URL('./media/solara-flor.png', document.baseURI).href;
    });
    const [image] = await Promise.all([flower, ...[`400 40px ${TITLE}`, `500 40px ${TITLE}`, `400 20px ${SANS}`, `600 20px ${SANS}`].map((font) => document.fonts?.load(font, sample).catch(() => null))]);
    return image;
}

/**
 * Una hoja de `width` × `height` unidades (100 por pulgada) dibujada con `pixels` de ancho. Además del canvas guarda
 * dónde quedó cada texto y cada enlace, para el PDF.
 */
export function sheet({ width, height, pixels, canvas = document.createElement('canvas') }) {
    canvas.width = pixels;
    canvas.height = Math.round(pixels * height / width);
    const ctx = canvas.getContext('2d');
    ctx.scale(pixels / width, pixels / width);
    const texts = [];
    const links = [];
    const letter = (weight, size, font, spacing = 0) => { ctx.font = `${weight} ${size}px ${font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`; };

    // Escribe una línea. `max` es el ancho disponible: si no cabe, la letra se hace más pequeña (hasta `min`).
    const write = (value, x, y, { size, font = SANS, weight = 400, color = COLORS.ink, align = 'left', spacing = 0, max = 0, min = 0 }) => {
        let fitted = size;
        const measure = () => { letter(weight, fitted, font, spacing); return ctx.measureText(value).width; };
        let wide = measure();
        while (max && wide > max && fitted > min) { fitted -= 0.5; wide = measure(); }
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const left = align === 'center' ? x - (wide - spacing) / 2 : align === 'right' ? x - wide + spacing : x;
        ctx.fillText(value, left, y);
        // El texto invisible del PDF va en Helvetica, estirado hasta el ancho que se ve.
        letter(400, fitted, 'Helvetica, Arial, sans-serif');
        texts.push({ text: value, x: left, y, size: fitted, stretch: wide / (ctx.measureText(value).width || 1) });
        return { left, width: wide, size: fitted };
    };
    const measure = (value, { size, font = SANS, weight = 400 }) => { letter(weight, size, font); return ctx.measureText(value).width; };
    // Parte un texto en las líneas que hagan falta para ese ancho.
    const wrap = (value, { max, ...look }) => String(value).split(/\s+/).reduce((lines, word) => {
        const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
        if (lines.length && measure(longer, look) <= max) lines[lines.length - 1] = longer; else lines.push(word);
        return lines;
    }, []);
    // Parte un título en dos líneas de largo parecido, si no cabe en una.
    const halves = (value, { max, ...look }) => {
        const words = value.split(/\s+/);
        if (words.length < 2 || measure(value, look) <= max) return [value];
        const widest = (pair) => Math.max(...pair.map((part) => measure(part, look)));
        return words.slice(1).map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')]).reduce((best, pair) => (widest(pair) < widest(best) ? pair : best));
    };
    const line = (x1, y1, x2, y2, color, thick = 1) => { ctx.strokeStyle = color; ctx.lineWidth = thick; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    return { ctx, canvas, width, height, pixel: width / pixels, texts, links, write, measure, wrap, halves, line, link: (url, x, y, wide, tall) => links.push({ url, x, y, width: wide, height: tall }) };
}

// El archivo de la hoja. Con `canvas.toBlob`, Chrome espera a tener ratos libres: con el círculo del botón girando tardaba el doble.
export async function toBlob(canvas, type, quality) {
    const [head, body] = canvas.toDataURL(type, quality).split(',');
    if (!body) throw new Error('canvas'); // el navegador no pudo con ese tamaño
    return new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
}

// PDF con una página por hoja, a 300 puntos por pulgada para que se imprima nítida. `draws`: funciones que reciben
// { pixelsPerInch } y devuelven su hoja; se dibuja una a la vez para no llenar la memoria del teléfono. Un documento de muchas hojas
// puede pedir menos puntos por pulgada, para que no pese demasiado.
export async function papersPdf(draws, details, pixelsPerInch = 300) {
    const points = 72 / 100;
    const pages = [];
    for (const draw of draws) {
        const paper = await draw({ pixelsPerInch });
        const jpeg = new Uint8Array(await (await toBlob(paper.canvas, 'image/jpeg', 0.93)).arrayBuffer());
        pages.push({
            jpeg, pixels: [paper.canvas.width, paper.canvas.height], size: [paper.width * points, paper.height * points],
            texts: paper.texts.map((item) => ({ ...item, x: item.x * points, y: item.y * points, size: item.size * points })),
            links: paper.links.map((item) => ({ url: item.url, x: item.x * points, y: item.y * points, width: item.width * points, height: item.height * points }))
        });
        paper.canvas.width = 0;
    }
    return new Blob([buildPdf(pages, details)], { type: 'application/pdf' });
}
