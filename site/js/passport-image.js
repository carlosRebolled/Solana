// Imágenes del pasaporte de campo para guardar o compartir: un sello en grande y la libreta entera. Se dibujan en el
// navegador (canvas) con las mismas láminas, letras y colores de la página: no se envía nada a ningún servidor.
import { paperParts, toBlob, COLORS, TITLE, SANS } from './papers.js';

const { paper: PAPER, forest: FOREST, lime: LIME, sage: SAGE } = COLORS;
const PAGE = '#26332F';
const COVER = '#002C26';
const POST = '#6A4628'; // tinta del matasellos
const DASH = 'rgba(168, 203, 185, .45)';

const loadImage = (src) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
});

function sheet(width, height) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    return { canvas, ctx: canvas.getContext('2d') };
}

// Escribe un renglón. Si no cabe en `max`, la letra se encoge hasta `min`; si aun así no cabe, termina en «…».
function write(ctx, text, x, y, { size, font = SANS, weight = 400, color = PAPER, align = 'left', spacing = 0, max = Infinity, min = size * 0.6 }) {
    let shown = String(text);
    const set = () => { ctx.font = `${weight} ${size}px ${font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`; };
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    set();
    while (size > min && ctx.measureText(shown).width > max) { size -= 0.5; set(); }
    if (ctx.measureText(shown).width > max) {
        while (shown.length > 1 && ctx.measureText(`${shown}…`).width > max) shown = shown.slice(0, -1);
        shown = `${shown.trimEnd()}…`;
    }
    ctx.fillText(shown, x, y);
    return ctx.measureText(shown).width;
}
// Un texto en varios renglones, centrado en `x`.
function paragraph(ctx, text, x, y, { width, lead, ...style }) {
    ctx.font = `${style.weight ?? 400} ${style.size}px ${style.font ?? SANS}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const lines = [''];
    for (const word of String(text).split(' ')) { const next = `${lines.at(-1)} ${word}`.trim(); if (ctx.measureText(next).width > width && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next; }
    lines.forEach((line, index) => write(ctx, line, x, y + index * lead, { ...style, align: 'center', max: width }));
    return lines.length;
}

// El papel del sello, con los medios círculos en el borde.
function perforated(ctx, x, y, width, height, tooth) {
    const side = (length) => Math.max(4, Math.round(length / tooth));
    const [across, down] = [side(width), side(height)];
    const [w, h] = [width / across, height / down];
    const radius = tooth * 0.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < across; i++) { ctx.lineTo(x + (i + 0.5) * w - radius, y); ctx.arc(x + (i + 0.5) * w, y, radius, Math.PI, 0, true); }
    ctx.lineTo(x + width, y);
    for (let i = 0; i < down; i++) { ctx.lineTo(x + width, y + (i + 0.5) * h - radius); ctx.arc(x + width, y + (i + 0.5) * h, radius, -Math.PI / 2, Math.PI / 2, true); }
    ctx.lineTo(x + width, y + height);
    for (let i = across - 1; i >= 0; i--) { ctx.lineTo(x + (i + 0.5) * w + radius, y + height); ctx.arc(x + (i + 0.5) * w, y + height, radius, 0, Math.PI, true); }
    ctx.lineTo(x, y + height);
    for (let i = down - 1; i >= 0; i--) { ctx.lineTo(x, y + (i + 0.5) * h + radius); ctx.arc(x, y + (i + 0.5) * h, radius, Math.PI / 2, -Math.PI / 2, true); }
    ctx.closePath();
}

// Letras alrededor de un círculo, centradas en `middle` (ángulo). `inward`: por debajo, para que se lean de pie.
function ringText(ctx, text, radius, middle, spacing, inward = false) {
    const letters = [...text];
    const widths = letters.map((letter) => ctx.measureText(letter).width + spacing);
    const total = widths.reduce((sum, width) => sum + width, 0);
    const turn = inward ? -1 : 1;
    let along = -total / 2;
    letters.forEach((letter, index) => {
        const angle = middle + turn * (along + widths[index] / 2) / radius;
        along += widths[index];
        ctx.save();
        ctx.translate(Math.cos(angle) * radius, Math.sin(angle) * radius);
        ctx.rotate(angle + turn * Math.PI / 2);
        ctx.fillText(letter, 0, 0);
        ctx.restore();
    });
}
// Matasellos con la fecha. `size`: su diámetro.
function postmark(ctx, x, y, size, corner, date, year) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 120, size / 120);
    ctx.fillStyle = 'rgba(243, 245, 237, .84)';
    ctx.beginPath(); ctx.arc(0, 0, 57, 0, Math.PI * 2); ctx.fill();
    ctx.rotate((corner === 'left' ? -11 : 12) * Math.PI / 180);
    ctx.strokeStyle = POST;
    ctx.fillStyle = POST;
    ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke();
    const way = corner === 'left' ? 1 : -1;
    ctx.lineWidth = 2.2;
    for (const row of [-26, -13, 0, 13, 26]) {
        ctx.beginPath();
        ctx.moveTo(way * (57 - Math.abs(row) * 0.14), row);
        for (let step = 1; step <= 52; step++) ctx.lineTo(way * (57 - Math.abs(row) * 0.14 + step * 2), row - Math.sin(step / 13 * Math.PI) * 4);
        ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = `600 10.5px ${SANS}`;
    ringText(ctx, 'SOLARA FIELD SCHOOL', 46.5, -Math.PI / 2, 0.7);
    ringText(ctx, 'COSTA RICA', 46.5, Math.PI / 2, 0.7, true);
    ctx.font = `600 17px ${SANS}`; ctx.fillText(date, 0, -5);
    ctx.font = `500 13px ${SANS}`; ctx.fillText(year, 0, 14);
    ctx.restore();
}

// Un sello completo. Todo se mide en «unidades» de un sello de 236 de ancho, como en la página.
const RATIO = 300 / 236;
function drawStamp(ctx, stamp, image, x, y, width, { markDay, year }) {
    const unit = width / 236;
    const height = width * RATIO;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .45)';
    ctx.shadowBlur = 20 * unit;
    ctx.shadowOffsetY = 9 * unit;
    ctx.fillStyle = PAPER;
    perforated(ctx, x, y, width, height, 14 * unit);
    ctx.fill();
    ctx.restore();
    const [left, top, side] = [x + 17 * unit, y + 15 * unit, 202 * unit];
    if (image) {
        const cut = Math.min(image.naturalWidth, image.naturalHeight);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (image.naturalWidth - cut) / 2, (image.naturalHeight - cut) / 2, cut, cut, left, top, side, side);
    }
    ctx.strokeStyle = 'rgba(0, 80, 68, .25)';
    ctx.lineWidth = unit;
    ctx.strokeRect(left, top, side, side);
    write(ctx, stamp.name, left, y + 243 * unit, { size: 20 * unit, font: TITLE, weight: 500, color: FOREST, max: side });
    write(ctx, stamp.place.toUpperCase(), left, y + 266 * unit, { size: 11 * unit, weight: 600, color: FOREST, spacing: 0.5 * unit, max: 150 * unit });
    write(ctx, stamp.region.toUpperCase(), left, y + 280.5 * unit, { size: 11 * unit, weight: 600, color: FOREST, spacing: 0.5 * unit, max: 150 * unit });
    write(ctx, stamp.number, left + side, y + 280.5 * unit, { size: 23 * unit, font: TITLE, color: FOREST, align: 'right' });
    const mark = 82 * unit;
    postmark(ctx, stamp.corner === 'left' ? left - 10 * unit + mark / 2 : left + side + 10 * unit - mark / 2, top - 10 * unit + mark / 2, mark, stamp.corner, markDay(stamp.at), year(stamp.at));
}

function rounded(ctx, x, y, width, height, radius) { ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); }

// El hueco de un sello que falta.
function drawSlot(ctx, stamp, x, y, width) {
    const height = width * RATIO;
    ctx.save();
    ctx.strokeStyle = DASH;
    ctx.lineWidth = 3;
    ctx.setLineDash([11, 9]);
    rounded(ctx, x + 1.5, y + 1.5, width - 3, height - 3, 10);
    ctx.stroke();
    ctx.restore();
    const middle = x + width / 2;
    write(ctx, stamp.number, middle, y + height * 0.42, { size: 84, font: TITLE, color: DASH, align: 'center' });
    write(ctx, stamp.name, middle, y + height * 0.58, { size: 29, font: TITLE, weight: 500, align: 'center', max: width - 40 });
    paragraph(ctx, stamp.todo, middle, y + height * 0.58 + 32, { width: width - 56, lead: 25, size: 18.5, color: SAGE });
}

// Curvas de nivel: la marca de agua de las hojas.
function contours(ctx, cx, cy, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    for (let ring = 0; ring < 22; ring++) {
        const base = 60 + ring * 44;
        ctx.beginPath();
        for (let point = 0; point <= 160; point++) {
            const angle = point / 160 * Math.PI * 2;
            const wave = 1 + 0.11 * Math.sin(2 * angle + 0.6) + 0.07 * Math.sin(3 * angle - 1 + ring * 0.05) + 0.03 * Math.sin(5 * angle + 1.4);
            ctx.lineTo(cx + Math.cos(angle) * base * wave * 1.2, cy + Math.sin(angle) * base * wave);
        }
        ctx.closePath();
        ctx.stroke();
    }
}
function brand(ctx, flower, x, y) {
    if (flower) ctx.drawImage(flower, x, y, 58, 58);
    write(ctx, 'solara', x + 74, y + 28, { size: 32, font: TITLE, weight: 500 });
    write(ctx, 'FIELD SCHOOL · CARTAGO', x + 74, y + 51, { size: 14, weight: 600, color: SAGE, spacing: 1.4 });
}
// «Demo»: que nadie tome la imagen de la demostración por un logro de verdad.
function demoTag(ctx, text, right, y, size = 24) {
    if (!text) return;
    ctx.font = `600 ${size}px ${SANS}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    const width = ctx.measureText(text.toUpperCase()).width + size * 1.5;
    ctx.fillStyle = LIME;
    rounded(ctx, right - width, y, width, size * 1.75, size);
    ctx.fill();
    write(ctx, text.toUpperCase(), right - width / 2 + 1, y + size * 1.23, { size, weight: 600, color: FOREST, spacing: 2, align: 'center' });
}

const media = (file) => loadImage(new URL(`./media/${file}`, document.baseURI).href);

/** Un sello en grande (1080 × 1350, buena medida para redes). */
export async function stampImage({ stamp, person, demo, title, date, keepsake, site, markDay, year }) {
    const [flower, picture] = await Promise.all([paperParts(`${person.name}${stamp.name}`), media(stamp.file)]);
    const { canvas, ctx } = sheet(1080, 1350);
    ctx.fillStyle = FOREST;
    ctx.fillRect(0, 0, 1080, 1350);
    contours(ctx, 540, 640, 'rgba(217, 238, 146, .06)');
    brand(ctx, flower, 64, 56);
    if (demo) demoTag(ctx, demo, 1016, 62);
    else write(ctx, title, 1016, 98, { size: 30, font: TITLE, align: 'right', color: SAGE });
    drawStamp(ctx, stamp, picture, 210, 164, 660, { markDay, year });
    write(ctx, person.name, 540, 1092, { size: 52, font: TITLE, align: 'center', max: 940 });
    write(ctx, date, 540, 1142, { size: 27, align: 'center', color: SAGE, max: 940 });
    ctx.fillStyle = DASH;
    ctx.fillRect(64, 1240, 952, 1.5);
    write(ctx, keepsake, 64, 1292, { size: 23, color: SAGE, max: 640 });
    write(ctx, site, 1016, 1292, { size: 23, weight: 600, color: LIME, align: 'right' });
    return toBlob(canvas, 'image/png');
}

// La foto de la persona, o sus iniciales, como en un pasaporte.
const TONES = { forest: ['#005044', PAPER], earth: ['#896A4B', '#FFFFFF'], sage: ['#A8CBB9', PAGE], charcoal: ['#1A2320', PAPER] };
async function portrait(ctx, person, x, y, width) {
    const height = width * 1.25;
    ctx.fillStyle = PAPER;
    rounded(ctx, x, y, width, height, 4);
    ctx.fill();
    const [tone, ink] = TONES[person.color] ?? TONES.forest;
    const [left, top, w, h] = [x + 9, y + 9, width - 18, height - 18];
    ctx.fillStyle = tone;
    ctx.fillRect(left, top, w, h);
    const photo = person.photo ? await loadImage(person.photo) : null;
    if (!photo) { write(ctx, person.initials, x + width / 2, y + height / 2 + 24, { size: 70, font: TITLE, color: ink, align: 'center', max: w - 34 }); return; }
    const zoom = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
    ctx.drawImage(photo, (photo.naturalWidth - w / zoom) / 2, (photo.naturalHeight - h / zoom) / 2, w / zoom, h / zoom, left, top, w, h);
}

function drawVisa(ctx, visa, label, x, y, width, height, tilt) {
    ctx.save();
    ctx.translate(x + width / 2, y + height / 2);
    ctx.rotate(tilt * Math.PI / 180);
    ctx.strokeStyle = LIME;
    ctx.lineWidth = 3.5;
    rounded(ctx, -width / 2, -height / 2, width, height, 18);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    rounded(ctx, -width / 2 + 9, -height / 2 + 9, width - 18, height - 18, 11);
    ctx.stroke();
    const rows = [[label.toUpperCase(), { size: 17, weight: 600, spacing: 2 }, 24], [visa.title, { size: 34, font: TITLE, weight: 500 }, 38], ...(visa.date ? [[visa.date, { size: 21, weight: 600 }, 28]] : []), ...(visa.folio ? [[visa.folio, { size: 19, font: 'ui-monospace, Menlo, Consolas, monospace', weight: 500, spacing: 1 }, 26]] : [])];
    let line = -rows.reduce((sum, row) => sum + row[2], 0) / 2 - 6;
    for (const [text, style, lead] of rows) { line += lead; write(ctx, text, 0, line, { ...style, color: LIME, align: 'center', max: width - 60 }); }
    ctx.restore();
}

/** La libreta entera, abierta (1800 × 1500). */
export async function passportImage({ stamps, visas, person, demo, title, count, keepsake, site, visaLabel, visaTitle, noVisas, markDay, year }) {
    const earned = stamps.filter((stamp) => stamp.earned);
    const [flower, ...pictures] = await Promise.all([paperParts(`${person.name}${visas.map((visa) => visa.title).join('')}`), ...earned.map((stamp) => media(stamp.file))]);
    const picture = new Map(earned.map((stamp, index) => [stamp.id, pictures[index]]));
    const [W, H] = [1800, 1500];
    const { canvas, ctx } = sheet(W, H);
    ctx.fillStyle = FOREST;
    ctx.fillRect(0, 0, W, H);
    brand(ctx, flower, 60, 38);
    write(ctx, title, W - 60, 84, { size: 40, font: TITLE, align: 'right' });

    // La cubierta y las dos hojas.
    const [top, bottom, middle] = [130, H - 90, W / 2];
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .5)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 24;
    ctx.fillStyle = COVER;
    rounded(ctx, 44, top, W - 88, bottom - top, 26);
    ctx.fill();
    ctx.restore();
    ctx.save();
    rounded(ctx, 58, top + 14, W - 116, bottom - top - 28, 14);
    ctx.fillStyle = PAGE;
    ctx.fill();
    ctx.clip();
    contours(ctx, 430, 700, 'rgba(168, 203, 185, .055)');
    contours(ctx, 1420, 1050, 'rgba(168, 203, 185, .055)');
    const fold = ctx.createLinearGradient(middle - 60, 0, middle + 60, 0);
    fold.addColorStop(0, 'rgba(0, 0, 0, 0)'); fold.addColorStop(0.5, 'rgba(0, 0, 0, .5)'); fold.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fold;
    ctx.fillRect(middle - 60, top, 120, bottom - top);
    ctx.restore();

    const [page, left, right, gap] = [752, 104, middle + 44, 32];
    const wide = (page - gap) / 2;
    const tall = wide * RATIO;
    // Hoja izquierda: la persona y los sellos 1 a 4.
    await portrait(ctx, person, left, 182, 168);
    const text = left + 200;
    write(ctx, 'SOLARA FIELD SCHOOL', text, 210, { size: 18, weight: 600, color: LIME, spacing: 2 });
    if (demo) demoTag(ctx, demo, left + page, 186, 19);
    write(ctx, person.name, text, 266, { size: 48, font: TITLE, max: page - 200 });
    const facts = [...(person.since ? [[person.label, person.since]] : []), [count, '']];
    facts.forEach(([label, value], index) => {
        const y = 312 + index * 44;
        ctx.fillStyle = 'rgba(168, 203, 185, .28)';
        ctx.fillRect(text, y - 28, page - 200, 1.5);
        write(ctx, label, text, y, { size: 22, color: value ? SAGE : PAPER, weight: value ? 400 : 600 });
        if (value) write(ctx, value, left + page, y, { size: 22, weight: 600, align: 'right' });
    });
    const place = (stamp, x, y) => (stamp.earned ? drawStamp(ctx, stamp, picture.get(stamp.id), x, y, wide, { markDay, year }) : drawSlot(ctx, stamp, x, y, wide));
    const lower = bottom - 46 - tall * 2 - gap;
    stamps.slice(0, 4).forEach((stamp, index) => place(stamp, left + (index % 2) * (wide + gap), lower + Math.floor(index / 2) * (tall + gap)));
    // Hoja derecha: los sellos 5 a 8 y las visas.
    stamps.slice(4).forEach((stamp, index) => place(stamp, right + (index % 2) * (wide + gap), 182 + Math.floor(index / 2) * (tall + gap)));
    const start = 182 + tall * 2 + gap + 44;
    write(ctx, visaTitle, right, start + 10, { size: 30, font: TITLE });
    const [visaTop, visaHeight] = [start + 32, bottom - 50 - start - 32];
    if (!visas.length) {
        ctx.save();
        ctx.strokeStyle = DASH; ctx.lineWidth = 3; ctx.setLineDash([11, 9]);
        rounded(ctx, right, visaTop, page, visaHeight, 10); ctx.stroke();
        ctx.restore();
        write(ctx, noVisas, right + page / 2, visaTop + visaHeight / 2 + 9, { size: 27, font: TITLE, align: 'center', color: SAGE });
    }
    const each = visas.length > 1 ? wide : page;
    visas.forEach((visa, index) => drawVisa(ctx, visa, visaLabel, right + index * (each + gap), visaTop, each, visaHeight, visas.length > 1 ? [-1.4, 1.2][index] : -0.8));
    write(ctx, keepsake, 60, H - 34, { size: 22, color: SAGE });
    write(ctx, site, W - 60, H - 34, { size: 24, weight: 600, color: LIME, align: 'right' });
    return toBlob(canvas, 'image/png');
}
