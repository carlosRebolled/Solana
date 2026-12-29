// El diploma de Solara: un solo dibujo para verlo en pantalla, imprimirlo y descargarlo en PDF o como imagen.
import { qrMatrix } from './qr.js';
import { sheet, paperParts, papersPdf, toBlob, COLORS, TITLE, SANS } from './papers.js';

// Papel carta horizontal: 11 × 8.5 pulgadas, 100 unidades por pulgada.
const WIDTH = 1100;
const HEIGHT = 850;
const CENTER = WIDTH / 2;
const { paper: PAPER, ink: INK, soft: SOFT, forest: FOREST, lime: LIME, brown: BROWN } = COLORS;

export const words = {
    es: { kicker: 'Certificado de finalización', certify: 'Se certifica que', completed: 'completó todas las clases del curso', lessons: 'Clases', lesson: (n) => `${n} ${n === 1 ? 'clase' : 'clases'}`, issued: 'Fecha de emisión', folio: 'Folio', verify: 'Verifica este certificado', note: 'Certificado de finalización. No es una acreditación profesional oficial.', demo: 'Demostración · sin validez', revoked: 'Anulado', pending: 'En emisión', file: 'solara-certificado', locale: 'es-CR' },
    en: { kicker: 'Certificate of completion', certify: 'This certifies that', completed: 'completed every lesson of the course', lessons: 'Lessons', lesson: (n) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`, issued: 'Issue date', folio: 'Number', verify: 'Verify this certificate', note: 'Certificate of completion. It is not an official professional accreditation.', demo: 'Demo · not valid', revoked: 'Revoked', pending: 'Being issued', file: 'solara-certificate', locale: 'en-US' }
};
export const longDate = (value, language) => new Intl.DateTimeFormat(words[language].locale, { dateStyle: 'long' }).format(new Date(value));

// Curvas de nivel de un mapa, muy tenues: la marca de agua del papel.
export function contours(ctx, cx, cy, first, step, count, phase) {
    for (let ring = 0; ring < count; ring++) {
        const base = first + ring * step * (1 + ring * 0.035);
        ctx.beginPath();
        for (let point = 0; point <= 180; point++) {
            const angle = point / 180 * Math.PI * 2;
            const wave = 1 + 0.11 * Math.sin(2 * angle + phase) + 0.07 * Math.sin(3 * angle - phase * 1.7 + ring * 0.05) + 0.035 * Math.sin(5 * angle + phase * 2.3 - ring * 0.08);
            ctx.lineTo(cx + Math.cos(angle) * base * wave * 1.25, cy + Math.sin(angle) * base * wave);
        }
        ctx.closePath();
        ctx.stroke();
    }
}

// Rectángulo con las esquinas hacia adentro, como el marco de un diploma.
function notched(ctx, inset, radius) {
    const [right, bottom] = [WIDTH - inset, HEIGHT - inset];
    ctx.beginPath();
    ctx.moveTo(inset + radius, inset);
    ctx.lineTo(right - radius, inset);
    ctx.arc(right, inset, radius, Math.PI, Math.PI / 2, true);
    ctx.lineTo(right, bottom - radius);
    ctx.arc(right, bottom, radius, -Math.PI / 2, Math.PI, true);
    ctx.lineTo(inset + radius, bottom);
    ctx.arc(inset, bottom, radius, 0, -Math.PI / 2, true);
    ctx.lineTo(inset, inset + radius);
    ctx.arc(inset, inset, radius, Math.PI / 2, 0, true);
    ctx.closePath();
}

// Sello con el borde ondulado, el nombre de la escuela alrededor y la flor al centro.
export function seal(ctx, x, y, radius, image) {
    const waves = 40;
    ctx.beginPath();
    for (let point = 0; point <= waves * 8; point++) {
        const angle = point / (waves * 8) * Math.PI * 2;
        const edge = radius + Math.abs(Math.sin(angle * waves / 2)) * radius * 0.05;
        ctx.lineTo(x + Math.cos(angle) * edge, y + Math.sin(angle) * edge);
    }
    ctx.fillStyle = FOREST;
    ctx.fill();
    ctx.strokeStyle = LIME;
    ctx.lineWidth = 1.2;
    for (const ring of [0.92, 0.62]) { ctx.beginPath(); ctx.arc(x, y, radius * ring, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = LIME;
    ctx.font = `600 ${radius * 0.145}px ${SANS}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const letters = [...'SOLARA FIELD SCHOOL · CARTAGO, COSTA RICA · '];
    const widths = letters.map((letter) => ctx.measureText(letter).width + radius * 0.012);
    const total = widths.reduce((sum, width) => sum + width, 0);
    let along = 0;
    letters.forEach((letter, index) => {
        const angle = (along + widths[index] / 2) / total * Math.PI * 2 - Math.PI * 0.83;
        along += widths[index];
        ctx.save();
        ctx.translate(x + Math.cos(angle) * radius * 0.77, y + Math.sin(angle) * radius * 0.77);
        ctx.rotate(angle + Math.PI / 2);
        ctx.fillText(letter, 0, 0);
        ctx.restore();
    });
    if (image) ctx.drawImage(image, x - radius * 0.44, y - radius * 0.44, radius * 0.88, radius * 0.88);
}

export function qr(paper, url, left, top, side) {
    const { ctx, pixel } = paper;
    const grid = qrMatrix(url);
    const cell = side / (grid.length + 8);
    // Cada cuadro empieza y termina en un píxel entero: así no quedan rayitas claras entre uno y otro.
    const snap = (value) => Math.round(value / pixel) * pixel;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(left, top, side, side);
    ctx.fillStyle = INK;
    grid.forEach((row, y) => row.forEach((dark, x) => {
        if (!dark) return;
        const [x0, y0] = [snap(left + (x + 4) * cell), snap(top + (y + 4) * cell)];
        ctx.fillRect(x0, y0, snap(left + (x + 5) * cell) - x0, snap(top + (y + 5) * cell) - y0);
    }));
    paper.link(url, left, top, side, side);
}

/**
 * Dibuja el diploma. `data`: { language, name, title, lessons, issuedAt, folio, verify, state }. `state` es 'valid',
 * 'demo' (marca de agua: no tiene validez), 'revoked' (cruzado con «Anulado») o 'pending' (todavía sin folio). `pixels` es el ancho del dibujo.
 */
export async function drawDiploma(data, { pixels = 1650, canvas } = {}) {
    const text = words[data.language];
    const image = await paperParts(`${data.name}${data.title}`);
    const paper = sheet({ width: WIDTH, height: HEIGHT, pixels, canvas });
    const { ctx, write, line } = paper;

    // Papel, marca de agua y marcos.
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    notched(ctx, 58, 26);
    ctx.clip();
    ctx.strokeStyle = 'rgba(0, 80, 68, .085)';
    ctx.lineWidth = 1;
    contours(ctx, 60, 800, 26, 21, 17, 0.6);
    contours(ctx, 1050, 70, 22, 20, 16, 2.4);
    ctx.restore();
    ctx.strokeStyle = FOREST;
    ctx.lineWidth = 16;
    ctx.strokeRect(34, 34, WIDTH - 68, HEIGHT - 68);
    ctx.strokeStyle = BROWN;
    for (const [inset, thick] of [[58, 1.4], [64, 0.7]]) { ctx.lineWidth = thick; notched(ctx, inset, 26); ctx.stroke(); }

    // Marca de la escuela.
    ctx.fillStyle = FOREST;
    ctx.beginPath();
    ctx.arc(CENTER, 134, 38, 0, Math.PI * 2);
    ctx.fill();
    if (image) ctx.drawImage(image, CENTER - 27, 107, 54, 54);
    write('SOLARA FIELD SCHOOL', CENTER, 200, { size: 15, weight: 600, color: FOREST, spacing: 4.2, align: 'center' });

    // A quién y por qué.
    write(text.kicker, CENTER, 262, { size: 50, font: TITLE, color: FOREST, align: 'center' });
    write(text.certify, CENTER, 312, { size: 16.5, color: SOFT, align: 'center' });
    // Un nombre muy largo va en dos renglones: en uno solo se saldría del marco.
    const name = paper.halves(String(data.name), { size: 28, font: TITLE, weight: 500, max: 800 });
    name.forEach((part, index) => write(part, CENTER, name.length > 1 ? 352 + index * 36 : 384, { size: name.length > 1 ? 32 : 66, font: TITLE, weight: 500, max: 800, min: 10, align: 'center' }));
    line(CENTER - 230, 410, CENTER - 12, 410, BROWN);
    line(CENTER + 12, 410, CENTER + 230, 410, BROWN);
    ctx.fillStyle = BROWN;
    ctx.beginPath();
    ctx.moveTo(CENTER, 404.5); ctx.lineTo(CENTER + 5.5, 410); ctx.lineTo(CENTER, 415.5); ctx.lineTo(CENTER - 5.5, 410);
    ctx.fill();
    write(text.completed, CENTER, 450, { size: 16.5, color: SOFT, align: 'center' });
    const course = paper.halves(data.title, { size: 37, font: TITLE, weight: 500, max: 820 });
    course.forEach((part, index) => write(part, CENTER, (course.length > 1 ? 492 : 500) + index * 38, { size: course.length > 1 ? 33 : 37, font: TITLE, weight: 500, color: FOREST, max: 860, min: 18, align: 'center' }));

    // Datos: clases, fecha y folio, separados por líneas finas.
    [[text.lessons, text.lesson(data.lessons)], [text.issued, data.issuedAt ? longDate(data.issuedAt, data.language) : text.pending], [text.folio, data.folio || text.pending]].forEach(([label, value], index) => {
        const x = CENTER + (index - 1) * 212;
        write(label.toUpperCase(), x, 586, { size: 10.5, weight: 600, color: BROWN, spacing: 1.6, align: 'center' });
        write(value, x, 611, { size: 17, weight: 600, max: 196, min: 11, align: 'center' });
        if (index) line(x - 106, 572, x - 106, 616, 'rgba(137, 106, 75, .45)');
    });

    // Código para verificarlo (abajo a la izquierda) y sello (abajo a la derecha).
    if (data.verify) {
        qr(paper, data.verify, 96, 644, 112);
        write(text.verify, 224, 696, { size: 14, weight: 600 });
        const shown = write(data.verify.replace(/^https?:\/\//, '').replace(/\?.*$/, ''), 224, 717, { size: 12.5, color: FOREST, max: 330, min: 8 });
        paper.link(data.verify, 224, 704, shown.width, 18);
    }
    seal(ctx, 930, 694, 72, image);
    write(text.note, CENTER, 774, { size: 11, color: SOFT, align: 'center' });

    if (data.state === 'demo') {
        ctx.save();
        ctx.translate(CENTER, 430);
        ctx.rotate(-0.42);
        ctx.fillStyle = 'rgba(137, 106, 75, .2)';
        ctx.font = `600 74px ${SANS}`;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text.demo.toUpperCase(), 0, 0, 1040);
        ctx.restore();
        paper.texts.push({ text: text.demo, x: 100, y: 450, size: 40 });
    }
    // El mismo rótulo que le pone el campus a un certificado anulado.
    if (data.state === 'revoked') {
        const label = text.revoked.toUpperCase();
        ctx.save();
        ctx.translate(CENTER, 430);
        ctx.rotate(-0.175);
        ctx.font = `600 64px ${SANS}`;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '9px';
        const wide = ctx.measureText(label).width + 90;
        ctx.fillStyle = PAPER;
        ctx.strokeStyle = '#B3261E';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.roundRect(-wide / 2, -56, wide, 112, 18); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#B3261E';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 4, 4);
        ctx.restore();
        paper.texts.push({ text: text.revoked, x: 100, y: 450, size: 40 });
    }
    return paper;
}

// Un PDF con un diploma por página.
export function diplomaPdf(list) {
    const [first] = list;
    const title = list.length > 1 ? `${words[first.language].kicker} · ${first.name}` : `${words[first.language].kicker} · ${first.title}`;
    return papersPdf(list.map((data) => ({ pixelsPerInch }) => drawDiploma(data, { pixels: pixelsPerInch * WIDTH / 100 })), { title, subject: list.map((data) => data.title).join(' · '), keywords: list.map((data) => data.folio).join(', '), language: first.language });
}

// Imagen PNG del diploma, para compartirla.
export const diplomaImage = async (data) => toBlob((await drawDiploma(data, { pixels: 2200 })).canvas, 'image/png');

export const diplomaFile = (list, extension) => `${words[list[0].language].file}${list.length > 1 ? 's' : `-${list[0].folio.toLowerCase()}`}.${extension}`;
