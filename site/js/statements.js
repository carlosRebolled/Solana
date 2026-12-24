// Recibo de pago, historial académico y constancia de matrícula en PDF: hojas carta verticales con el encabezado de la escuela.
import { sheet, paperParts, papersPdf, COLORS, TITLE } from './papers.js';

// 8.5 × 11 pulgadas, 100 unidades por pulgada.
const WIDTH = 850;
const HEIGHT = 1100;
const LEFT = 70;
const RIGHT = WIDTH - LEFT;
const { ink: INK, soft: SOFT, forest: FOREST, lime: LIME, sage: SAGE, brown: BROWN } = COLORS;
const RULE = 'rgba(38, 51, 47, .16)';

/**
 * data: { language, title, kicker, facts: [[dato, valor]], columns: [{ label, width (de 0 a 1), align }], rows: [[texto]],
 *         intro: [párrafo] (antes de la tabla), total: [dato, valor], summary: [[cifra, dato]], notes: [texto],
 *         stamp (texto cruzado), footer, page (es, en) }. Una celda vacía lleva una raya; una con null, nada.
 * Los renglones que no caben siguen en otra página, con el mismo encabezado.
 */
export async function statementPdf(data) {
    return papersPdf(await statementPages(data), { title: data.title, subject: data.subject ?? data.title, keywords: data.keywords ?? '', language: data.language });
}

// Solo sus hojas, para juntarlas con otras en un mismo PDF (outing-sheet.js, campus-notes.js).
export async function statementPages(data) {
    const image = await paperParts(JSON.stringify([data.title, data.facts, data.rows]));
    const pages = split(data);
    return pages.map((part, index) => ({ pixelsPerInch }) => drawPage(data, part, { index, count: pages.length, image, pixels: pixelsPerInch * WIDTH / 100 }));
}

const ROW = 15; // alto de cada línea de texto de la tabla
const widths = (columns) => columns.map((column) => column.width * (RIGHT - LEFT));
const INTRO = { size: 15, max: RIGHT - LEFT };
const [INTRO_ROW, INTRO_GAP] = [23, 13];

// Reparte los renglones en páginas según cuánto ocupa cada uno.
function split(data) {
    const ruler = sheet({ width: WIDTH, height: HEIGHT, pixels: 85 });
    const sizes = widths(data.columns);
    const rows = data.rows.map((row) => row.map((cell, index) => ruler.wrap(cell === null ? '' : cell || '—', { size: 11.5, weight: index ? 400 : 600, max: sizes[index] - 14 })));
    const factLines = Math.ceil(data.facts.length / 2);
    const intro = (data.intro ?? []).reduce((sum, text) => sum + ruler.wrap(text, INTRO).length * INTRO_ROW + INTRO_GAP, 0);
    const first = 220 + factLines * 48 + (data.summary?.length ? 92 : 0) + 34 + intro;
    const last = 60 + (data.total ? 56 : 0) + data.notes.length * 34;
    const pages = [{ rows: [], top: first }];
    let y = first;
    rows.forEach((row, index) => {
        const tall = Math.max(...row.map((cell) => cell.length)) * ROW + 18;
        const room = HEIGHT - 90 - (index === rows.length - 1 ? last : 0);
        if (y + tall > room && pages.at(-1).rows.length) { pages.push({ rows: [], top: 220 }); y = 220; }
        pages.at(-1).rows.push({ cells: row, tall });
        y += tall;
    });
    return pages;
}

function drawPage(data, part, { index, count, image, pixels }) {
    const paper = sheet({ width: WIDTH, height: HEIGHT, pixels });
    const { ctx, write, line } = paper;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Encabezado.
    ctx.fillStyle = FOREST;
    ctx.fillRect(0, 0, WIDTH, 112);
    ctx.fillStyle = LIME;
    ctx.fillRect(0, 112, WIDTH, 5);
    if (image) ctx.drawImage(image, LEFT, 31, 50, 50);
    write('Solara Field School', LEFT + 66, 58, { size: 23, font: TITLE, color: '#F3F5ED' });
    write('Cartago, Costa Rica', LEFT + 66, 78, { size: 11, color: SAGE });
    write(data.kicker.toUpperCase(), RIGHT, 62, { size: 10.5, weight: 600, color: LIME, spacing: 1.8, align: 'right' });
    if (count > 1) write(data.page(index + 1, count), RIGHT, 80, { size: 10.5, color: SAGE, align: 'right' });

    let y = 172;
    write(data.title, LEFT, y, { size: 32, font: TITLE, color: FOREST, max: RIGHT - LEFT, min: 18 });
    if (!index) {
        // Datos en dos columnas.
        y += 40;
        data.facts.forEach(([label, value], at) => {
            const x = LEFT + (at % 2) * (RIGHT - LEFT) / 2;
            const top = y + Math.floor(at / 2) * 48;
            write(label, x, top, { size: 10.5, color: SOFT });
            // Un nombre muy largo va en dos renglones: en uno solo se metería en la otra columna.
            const max = (RIGHT - LEFT) / 2 - 20;
            const lines = paper.halves(String(value), { size: 10, weight: 600, max });
            lines.forEach((text, row) => write(text, x, top + (lines.length > 1 ? 15 + row * 13 : 18), { size: lines.length > 1 ? 10.5 : 14, weight: 600, max, min: 4 }));
        });
        y += Math.ceil(data.facts.length / 2) * 48;
        if (data.summary?.length) {
            const wide = (RIGHT - LEFT - (data.summary.length - 1) * 12) / data.summary.length;
            data.summary.forEach(([value, label], at) => {
                const x = LEFT + at * (wide + 12);
                ctx.fillStyle = '#EEF3E6';
                ctx.beginPath();
                ctx.roundRect?.(x, y, wide, 68, 10);
                if (!ctx.roundRect) ctx.rect(x, y, wide, 68);
                ctx.fill();
                write(value, x + 16, y + 34, { size: 24, font: TITLE, color: FOREST, max: wide - 32, min: 12 });
                write(label, x + 16, y + 53, { size: 10.5, color: SOFT, max: wide - 32, min: 7 });
            });
        }
    }

    if (!index && data.intro) {
        y += 26;
        for (const text of data.intro) {
            for (const row of paper.wrap(text, INTRO)) { write(row, LEFT, y, { size: INTRO.size }); y += INTRO_ROW; }
            y += INTRO_GAP;
        }
    }

    // Tabla (una constancia no lleva).
    const sizes = widths(data.columns);
    const starts = sizes.map((_, at) => LEFT + sizes.slice(0, at).reduce((sum, size) => sum + size, 0));
    const place = (at) => (data.columns[at].align === 'right' ? { x: starts[at] + sizes[at], align: 'right' } : { x: starts[at], align: 'left' });
    y = part.top;
    data.columns.forEach((column, at) => { const { x, align } = place(at); write(column.label.toUpperCase(), x, y - 14, { size: 9.5, weight: 600, color: BROWN, spacing: 1.1, align }); });
    if (data.columns.length) line(LEFT, y - 4, RIGHT, y - 4, FOREST, 1.4);
    for (const { cells, tall } of part.rows) {
        cells.forEach((cell, at) => cell.forEach((text, row) => { const { x, align } = place(at); write(text, x, y + 17 + row * ROW, { size: 11.5, weight: at ? 400 : 600, align }); }));
        y += tall;
        line(LEFT, y - 2, RIGHT, y - 2, RULE);
    }

    if (index === count - 1) {
        if (data.total) {
            write(data.total[0], RIGHT - 190, y + 34, { size: 13, weight: 600, align: 'right' });
            write(data.total[1], RIGHT, y + 36, { size: 22, font: TITLE, color: FOREST, align: 'right', max: 180, min: 10 });
            y += 56;
        }
        y += 28;
        for (const note of data.notes) for (const part of paper.wrap(note, { size: 11, max: RIGHT - LEFT })) { write(part, LEFT, y, { size: 11, color: SOFT }); y += 16; }
    }
    if (data.stamp) {
        ctx.save();
        ctx.translate(WIDTH / 2, HEIGHT * 0.58);
        ctx.rotate(-0.5);
        ctx.fillStyle = 'rgba(137, 106, 75, .16)';
        ctx.textAlign = 'center';
        ctx.font = "600 60px 'Inter', system-ui, sans-serif";
        ctx.fillText(data.stamp.toUpperCase(), 0, 0, 860);
        ctx.restore();
        if (!index) paper.texts.push({ text: data.stamp, x: LEFT, y: HEIGHT * 0.58, size: 30 });
    }
    line(LEFT, HEIGHT - 62, RIGHT, HEIGHT - 62, RULE);
    write(data.footer, LEFT, HEIGHT - 42, { size: 10, color: SOFT, max: RIGHT - LEFT, min: 6 });
    return paper;
}
