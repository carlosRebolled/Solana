// Una salida anotada en el campus (#salidas), puesta en la hoja de campo de la escuela: los mismos títulos y lugares que la hoja en
// blanco (field-sheet.js), con lo escrito en su sitio y el croquis libre para dibujarlo a mano. Lo que no cabe sigue en otra hoja.
// También el registro de varias salidas: una portada con lugares, fechas y horas, y las páginas que se quieran agregar.
import { sheet, paperParts, papersPdf, toBlob, COLORS, TITLE } from './papers.js';
import { TEXTS, drawFieldSheet } from './field-sheet.js';
import { statementPages } from './statements.js';
import { SKIES, recordOf } from './outing-rules.js';

const [WIDTH, HEIGHT, LEFT, RIGHT] = [850, 1100, 60, 790];
const { ink: INK, soft: SOFT, forest: FOREST, lime: LIME, sage: SAGE, brown: BROWN } = COLORS;
const RULE = 'rgba(38, 51, 47, .28)';
const HALF = (RIGHT - LEFT - 20) / 2;
const LINE = 18; // un renglón de lo escrito
const BODY = { size: 12.5, max: HALF - 24 };
const FIRST = 19; // renglones de cada columna en la primera hoja
const MORE = 47; // y en las que siguen

const MORE_TEXTS = {
    es: { measures: 'Medidas', course: 'Curso', continued: 'continúa', log: 'Registro propio de', unchecked: 'Solara no lo verificó.', page: (n, of) => `Página ${n} de ${of}`, record: 'Registro de campo',
        name: 'Nombre', period: 'Período', outings: ['salida', 'salidas'], days: ['día en el campo', 'días en el campo'], places: ['lugar', 'lugares'], hours: 'horas anotadas', partial: 'Las horas suman solo las salidas que tienen anotados el inicio y el cierre.',
        columns: ['Fecha', 'Lugar', 'Horario', 'Objetivo'], note: (name) => `Registro propio de ${name}, escrito en su cuaderno del campus de Solara. Solara Field School no verificó las salidas, las fechas ni las horas.`, footer: 'Solara Field School · Cartago, Costa Rica' },
    en: { measures: 'Measurements', course: 'Course', continued: 'continued', log: 'Personal record of', unchecked: 'Not verified by Solara.', page: (n, of) => `Page ${n} of ${of}`, record: 'Field record',
        name: 'Name', period: 'Period', outings: ['outing', 'outings'], days: ['day in the field', 'days in the field'], places: ['place', 'places'], hours: 'recorded hours', partial: 'The hours only add up outings with both a start and an end time.',
        columns: ['Date', 'Place', 'Time', 'Goal'], note: (name) => `Personal record of ${name}, written in their notebook on the Solara campus. Solara Field School did not verify the outings, dates or hours.`, footer: 'Solara Field School · Cartago, Costa Rica' }
};
const locale = (language) => (language === 'en' ? 'en-US' : 'es-CR');
const dateText = (key, language, options = { dateStyle: 'long' }) => new Intl.DateTimeFormat(locale(language), options).format(new Date(`${key}T12:00`));
const clock = (time, language) => (time ? new Intl.DateTimeFormat(locale(language), { hour: 'numeric', minute: '2-digit' }).format(new Date(`2026-01-01T${time}`)) : '');

// Cada línea escrita empieza en su renglón. Una palabra más ancha que la columna (una dirección, por ejemplo) se parte.
function linesOf(ruler, value) {
    return String(value ?? '').replace(/\s+$/, '').split('\n').flatMap((text) => (text.trim() ? ruler.wrap(text.trim(), BODY).flatMap((line) => {
        const parts = [];
        let rest = line;
        while (ruler.measure(rest, BODY) > BODY.max) { let at = rest.length; while (at > 1 && ruler.measure(rest.slice(0, at), BODY) > BODY.max) at -= 1; parts.push(rest.slice(0, at)); rest = rest.slice(at); }
        return [...parts, rest];
    }) : ['']));
}

// Las hojas de una salida: [función que dibuja cada una]. `name`: de quién es.
export async function outingPages(outing, { language, name }) {
    const say = { ...TEXTS[language], ...MORE_TEXTS[language] };
    const image = await paperParts(JSON.stringify([say, outing, name]));
    const ruler = sheet({ width: WIDTH, height: HEIGHT, pixels: 85 });
    const columns = [linesOf(ruler, outing.seen), linesOf(ruler, outing.ideas)];
    const longest = Math.max(...columns.map((lines) => lines.length));
    const total = 1 + Math.max(0, Math.ceil((longest - FIRST) / MORE));
    return Array.from({ length: total }, (_, index) => ({ pixelsPerInch }) => {
        const paper = sheet({ width: WIDTH, height: HEIGHT, pixels: pixelsPerInch * WIDTH / 100 });
        paper.ctx.fillStyle = '#FFFFFF';
        paper.ctx.fillRect(0, 0, WIDTH, HEIGHT);
        head(paper, { image, title: say.title, side: index ? `${dateText(outing.date, language)} · ${say.continued}` : 'Solara Field School' });
        const from = index ? FIRST + (index - 1) * MORE : 0;
        if (index) writtenColumns(paper, say, columns, { top: 128, rows: MORE, from }); else firstPage(paper, say, outing, columns, language);
        paper.write(`${say.log} ${name}. ${say.unchecked}`, LEFT, 1068, { size: 9.5, color: SOFT, max: 460, min: 6 });
        paper.write([total > 1 ? say.page(index + 1, total) : '', 'solarafieldschool.com'].filter(Boolean).join('  ·  '), RIGHT, 1068, { size: 9.5, color: SOFT, align: 'right' });
        return paper;
    });
}

function head({ ctx, write }, { image, title, side }) {
    if (image) ctx.drawImage(image, LEFT, 38, 44, 44);
    write(title, LEFT + 58, 70, { size: 32, font: TITLE, color: FOREST });
    write(side, RIGHT, 66, { size: 13, weight: 600, color: FOREST, align: 'right' });
    ctx.fillStyle = LIME;
    ctx.fillRect(LEFT, 94, RIGHT - LEFT, 4);
}

function writtenColumns({ ctx, write, line }, say, columns, { top, rows, from }) {
    [[say.seen, say.seenHint], [say.ideas, say.ideasHint]].forEach(([title, hint], index) => {
        const x = LEFT + index * (HALF + 20);
        const tall = 44 + rows * LINE + 8;
        ctx.fillStyle = index ? '#F4F6EE' : '#EAF1E4';
        ctx.fillRect(x, top, HALF, 44);
        write(title, x + 12, top + 20, { size: 14, font: TITLE, weight: 500, color: FOREST });
        write(hint, x + 12, top + 35, { size: 9.5, color: SOFT, max: HALF - 24, min: 7 });
        for (let row = 1; row <= rows; row += 1) {
            const y = top + 44 + row * LINE;
            line(x + 12, y + 4, x + HALF - 12, y + 4, 'rgba(38, 51, 47, .13)');
            const text = columns[index][from + row - 1];
            if (text) write(text, x + 12, y, { size: BODY.size });
        }
        ctx.strokeStyle = SAGE;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, top, HALF, tall);
    });
}

function firstPage(paper, say, outing, columns, language) {
    const { ctx, write, line } = paper;
    // Contexto: un dato por renglón, sobre su línea.
    const datum = (label, value, x, y, wide) => {
        write(label, x, y, { size: 10.5, weight: 600, color: FOREST });
        if (value) write(value.replace(/\s+/g, ' ').trim(), x, y + 21, { size: 14, max: wide, min: 7 });
        line(x, y + 28, x + wide, y + 28, RULE);
    };
    const third = (RIGHT - LEFT - 40) / 3;
    [[say.date, dateText(outing.date, language)], [say.start, clock(outing.start, language)], [say.end, clock(outing.end, language)]].forEach(([label, value], index) => datum(label, value, LEFT + index * (third + 20), 122, third));
    datum(say.place, outing.place, LEFT, 172, HALF);
    write(say.weather, LEFT + HALF + 20, 172, { size: 10.5, weight: 600, color: FOREST });
    say.skies.forEach((sky, index) => {
        const x = LEFT + HALF + 20 + index * (HALF / 4);
        const on = outing.weather?.includes(SKIES[index]);
        ctx.strokeStyle = on ? FOREST : SOFT;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x, 182, 13, 13);
        if (on) { ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x + 2.5, 189); ctx.lineTo(x + 5.6, 192.2); ctx.lineTo(x + 11, 184.8); ctx.stroke(); }
        write(sky, x + 19, 193, { size: 11.5, weight: on ? 600 : 400, color: on ? INK : SOFT, max: HALF / 4 - 22, min: 7 });
    });
    datum(say.people, outing.people, LEFT, 222, HALF);
    datum(say.course, outing.courseTitle, LEFT + HALF + 20, 222, HALF);
    datum(say.goal, outing.goal, LEFT, 272, RIGHT - LEFT);
    writtenColumns(paper, say, columns, { top: 320, rows: FIRST, from: 0 });

    // Medidas a la izquierda y el croquis a la derecha; sin medidas, el croquis usa todo el ancho.
    const box = { y: 762, tall: 196 };
    const left = outing.measures?.length ? LEFT + HALF + 20 : LEFT;
    if (outing.measures?.length) {
        write(say.measures, LEFT, box.y - 8, { size: 14, font: TITLE, weight: 500, color: FOREST });
        const row = Math.min(24, box.tall / outing.measures.length);
        line(LEFT, box.y, LEFT + HALF, box.y, SAGE);
        outing.measures.forEach(([what, value], index) => {
            const y = box.y + (index + 1) * row;
            write(what, LEFT, y - row * 0.3, { size: 12, max: HALF * 0.62, min: 6 });
            write(value, LEFT + HALF, y - row * 0.3, { size: 12, weight: 600, color: BROWN, align: 'right', max: HALF * 0.34, min: 6 });
            line(LEFT, y, LEFT + HALF, y, RULE);
        });
        // Renglones libres para anotar más a mano.
        for (let y = box.y + (outing.measures.length + 1) * row; y <= box.y + box.tall + 1; y += row) line(LEFT, y, LEFT + HALF, y, RULE);
    }
    write(say.sketch, left, box.y - 8, { size: 14, font: TITLE, weight: 500, color: FOREST });
    write(say.sketchHint, RIGHT, box.y - 8, { size: 9, color: SOFT, align: 'right', max: RIGHT - left - 60, min: 6 });
    ctx.fillStyle = SAGE;
    for (let x = left + 18; x < RIGHT - 6; x += 18) for (let y = box.y + 18; y < box.y + box.tall - 6; y += 18) ctx.fillRect(x, y, 1.3, 1.3);
    ctx.strokeStyle = SAGE;
    ctx.lineWidth = 1;
    ctx.strokeRect(left, box.y, RIGHT - left, box.tall);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = SOFT;
    ctx.beginPath();
    ctx.arc(RIGHT - 30, box.y + 30, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    write(say.north, RIGHT - 30, box.y + 34, { size: 12, weight: 600, color: SOFT, align: 'center' });

    write(say.next, LEFT, 986, { size: 14, font: TITLE, weight: 500, color: FOREST });
    const next = (outing.next ?? '').replace(/\s+/g, ' ').trim();
    // Hasta tres renglones: la letra baja solo si la pregunta es muy larga.
    let look = { size: 13, max: RIGHT - LEFT };
    while (next && paper.wrap(next, look).length > 3 && look.size > 7) look = { ...look, size: look.size - 0.5 };
    const rows = next ? paper.wrap(next, look) : [];
    rows.forEach((text, index) => write(text, LEFT, 1006 + index * (rows.length > 2 ? 17 : 22), { size: look.size, max: RIGHT - LEFT, min: 6 }));
    if (rows.length < 3) for (const y of [1012, 1034]) line(LEFT, y, RIGHT, y, RULE);
}

const details = (language, title) => ({ title, subject: 'Solara Field School', keywords: '', language });
export async function outingPdf(outing, options) {
    return papersPdf(await outingPages(outing, options), details(options.language, `${TEXTS[options.language].title} · ${dateText(outing.date, options.language)}`));
}

/** Registro de varias salidas (de la más vieja a la más nueva). `full`: con la página completa de cada una. */
export async function recordPdf(outings, { language, name, full }) {
    const say = MORE_TEXTS[language];
    const record = recordOf(outings);
    const short = (key) => dateText(key, language, { dateStyle: 'medium' });
    const one = (total, [single, many]) => [String(total), total === 1 ? single : many];
    const cover = await statementPages({
        language, title: say.record, kicker: say.record, facts: [[say.name, name], [say.period, record.from === record.to ? short(record.from) : `${short(record.from)} – ${short(record.to)}`]],
        summary: [one(record.count, say.outings), one(record.days, say.days), one(record.places.length, say.places), ...(record.minutes ? [[new Intl.NumberFormat(locale(language), { maximumFractionDigits: 1 }).format(record.minutes / 60), say.hours]] : [])],
        columns: [{ label: say.columns[0], width: .17 }, { label: say.columns[1], width: .33 }, { label: say.columns[2], width: .2 }, { label: say.columns[3], width: .3 }],
        rows: outings.map((outing) => [short(outing.date), outing.place?.trim() ?? '', [outing.start, outing.end].filter(Boolean).map((time) => clock(time, language)).join(' – '), outing.goal?.trim() ?? '']),
        notes: [say.note(name), ...(record.minutes && record.timed < record.count ? [say.partial] : [])], footer: say.footer, page: say.page
    });
    const pages = full ? (await Promise.all(outings.map((outing) => outingPages(outing, { language, name })))).flat() : [];
    // Con muchas hojas, menos puntos por pulgada: sigue nítido al imprimir y se puede enviar por correo.
    return papersPdf([...cover, ...pages], details(language, `${say.record} · ${name}`), cover.length + pages.length > 12 ? 170 : 240);
}

// ── Imprimir ── las mismas hojas del PDF, sin el resto de la página (campus-cuaderno.css esconde lo demás).
let paperSize = null;
async function printPages(draws) {
    const box = document.createElement('div');
    box.className = 'print-pages';
    box.setAttribute('aria-hidden', 'true');
    for (const draw of draws) {
        const { canvas } = await draw({ pixelsPerInch: 200 });
        const image = new Image();
        image.src = URL.createObjectURL(await toBlob(canvas, 'image/png'));
        await image.decode();
        box.append(image);
    }
    if (!paperSize) { paperSize = new CSSStyleSheet(); paperSize.replaceSync('@page { size: 8.5in 11in; margin: 0; }'); }
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, paperSize];
    document.body.append(box);
    const clear = () => {
        for (const image of box.children) URL.revokeObjectURL(image.src);
        box.remove();
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== paperSize);
    };
    // En algunos teléfonos `print` vuelve antes de que se termine de imprimir.
    addEventListener('afterprint', clear, { once: true });
    print();
}
export const printOuting = async (outing, options) => printPages(await outingPages(outing, options));
export const printBlank = (language) => printPages([({ pixelsPerInch }) => drawFieldSheet({ language, pixels: pixelsPerInch * WIDTH / 100 })]);
