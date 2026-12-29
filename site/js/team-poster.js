// El cartel de un equipo: una hoja carta con el código QR del enlace de invitación, para pegarla donde la vea el equipo. Se dibuja en el navegador.
import { contours, qr } from './diploma.js';
import { sheet, paperParts, papersPdf, COLORS, TITLE } from './papers.js';

const [WIDTH, HEIGHT] = [850, 1100];
const CENTER = WIDTH / 2;
const TOP = 372; // alto de la parte verde
const { paper: PAPER, soft: SOFT, forest: FOREST, lime: LIME, sage: SAGE } = COLORS;

export const posterText = {
    es: { kicker: 'FORMACIÓN DEL EQUIPO', title: 'Entra a tu campus', scan: 'Escanea el código con la cámara de tu teléfono', steps: ['Abre el enlace.', 'Crea tu cuenta o inicia sesión.', 'Acepta la invitación y empieza.'], note: 'Enlace solo para este equipo. No lo publiques en internet.', file: 'solara-cartel' },
    en: { kicker: 'TEAM TRAINING', title: 'Join your campus', scan: 'Scan the code with your phone’s camera', steps: ['Open the link.', 'Create your account or sign in.', 'Accept the invitation and start.'], note: 'This link is only for this team. Don’t post it online.', file: 'solara-poster' }
};

/** `data`: { name, link, language }. */
export async function drawPoster({ name, link, language }, { pixels = 1700 } = {}) {
    const text = posterText[language];
    const image = await paperParts(`${name}${text.title}`);
    const paper = sheet({ width: WIDTH, height: HEIGHT, pixels });
    const { ctx, write } = paper;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = FOREST;
    ctx.fillRect(0, 0, WIDTH, TOP);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, TOP);
    ctx.clip();
    ctx.strokeStyle = 'rgba(217, 238, 146, .16)';
    ctx.lineWidth = 1.2;
    contours(ctx, 790, 60, 24, 22, 18, 2.4);
    contours(ctx, 40, 380, 22, 20, 12, 0.6);
    ctx.restore();
    ctx.fillStyle = LIME;
    ctx.fillRect(0, TOP, WIDTH, 6);

    if (image) ctx.drawImage(image, CENTER - 28, 50, 56, 56);
    write('SOLARA FIELD SCHOOL', CENTER, 134, { size: 13, weight: 600, color: LIME, spacing: 3.6, align: 'center' });
    // Un nombre largo va en dos renglones.
    const parts = paper.halves(String(name), { size: 46, font: TITLE, weight: 500, max: 700 });
    parts.forEach((part, index) => write(part, CENTER, parts.length > 1 ? 200 + index * 50 : 224, { size: parts.length > 1 ? 44 : 58, font: TITLE, weight: 500, color: '#FFFFFF', max: 720, min: 16, align: 'center' }));
    write(text.kicker, CENTER, 306, { size: 14, weight: 600, color: SAGE, spacing: 3, align: 'center' });

    write(text.title, CENTER, 456, { size: 44, font: TITLE, color: FOREST, align: 'center' });
    write(text.scan, CENTER, 492, { size: 17, color: SOFT, align: 'center' });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(CENTER - 165, 520, 330, 330);
    ctx.strokeStyle = SAGE;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(CENTER - 165, 520, 330, 330);
    qr(paper, link, CENTER - 160, 525, 320);

    text.steps.forEach((step, index) => {
        const x = 170 + index * 255;
        ctx.fillStyle = FOREST;
        ctx.beginPath();
        ctx.arc(x, 905, 17, 0, Math.PI * 2);
        ctx.fill();
        write(String(index + 1), x, 911, { size: 16, weight: 600, color: LIME, align: 'center' });
        paper.wrap(step, { size: 15, max: 210 }).forEach((row, at) => write(row, x, 948 + at * 21, { size: 15, align: 'center' }));
    });
    write(text.note, CENTER, 1040, { size: 12.5, color: SOFT, align: 'center' });
    return paper;
}
export const posterPdf = (data) => papersPdf([({ pixelsPerInch }) => drawPoster(data, { pixels: pixelsPerInch * WIDTH / 100 })], { title: `${posterText[data.language].title} · ${data.name}`, subject: data.name, keywords: '', language: data.language });
