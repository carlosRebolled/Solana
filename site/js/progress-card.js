// Tarjeta de progreso para compartir: una imagen PNG (1080 × 1350, buena para redes) con la racha,
// la semana, el tiempo de video, los cursos terminados y los días de estudio de las últimas 16
// semanas. Se dibuja en el navegador (canvas): no se envía nada a ningún servidor.

const W = 1080;
const H = 1350;
const COLORS = { bg: '#005044', panel: '#0b5f52', line: 'rgba(168, 203, 185, .3)', text: '#F3F5ED', muted: '#A8CBB9', accent: '#D9EE92', heat: ['rgba(168, 203, 185, .16)', '#5f8f6f', '#8fb878', '#b8d985', '#D9EE92'] };
const TITLE = "'Newsreader', Georgia, serif";
const SANS = "'Inter', system-ui, sans-serif";

const loadImage = (src) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
});

// Recorta el texto con «…» si no cabe en el ancho dado.
function fit(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
}

/**
 * Dibuja la tarjeta. `data`: { name, title, subtitle, stats: [[label, value, unit]], heatTitle, heat (columnas
 * de 7 días con `level` 0–4 y `future`), footer, site }. Devuelve el canvas.
 */
export async function drawProgressCard(data) {
    await document.fonts?.ready;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    // Luz suave arriba a la izquierda, como en el sitio.
    const glow = ctx.createRadialGradient(140, 80, 40, 140, 80, 760);
    glow.addColorStop(0, 'rgba(217, 238, 146, .18)');
    glow.addColorStop(1, 'rgba(217, 238, 146, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Marca.
    const flower = await loadImage(new URL('./media/solara-flor.png', location.href).href);
    if (flower) ctx.drawImage(flower, 80, 76, 64, 64);
    ctx.fillStyle = COLORS.text;
    ctx.font = `600 34px ${SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('solara', 160, 96);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 17px ${SANS}`;
    ctx.fillText('FIELD SCHOOL · CARTAGO', 160, 128);

    // Título y nombre.
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.accent;
    ctx.font = `600 24px ${SANS}`;
    ctx.fillText(data.subtitle.toUpperCase(), 80, 250);
    ctx.fillStyle = COLORS.text;
    ctx.font = `400 84px ${TITLE}`;
    ctx.fillText(fit(ctx, data.title, W - 160), 80, 340);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `400 36px ${SANS}`;
    ctx.fillText(fit(ctx, data.name, W - 160), 80, 400);

    // Cifras en una cuadrícula de 2 × 3.
    const cols = 2;
    const gap = 20;
    const boxW = (W - 160 - gap) / cols;
    const boxH = 136;
    data.stats.slice(0, 6).forEach(([label, value, unit], index) => {
        const x = 80 + (index % cols) * (boxW + gap);
        const y = 460 + Math.floor(index / cols) * (boxH + gap);
        ctx.fillStyle = COLORS.panel;
        ctx.fillRect(x, y, boxW, boxH);
        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, boxW - 2, boxH - 2);
        ctx.fillStyle = COLORS.muted;
        ctx.font = `600 20px ${SANS}`;
        ctx.fillText(fit(ctx, label.toUpperCase(), boxW - 56), x + 28, y + 44);
        ctx.fillStyle = COLORS.text;
        ctx.font = `400 64px ${TITLE}`;
        const text = String(value);
        ctx.fillText(text, x + 28, y + 108);
        if (unit) {
            const width = ctx.measureText(text).width;
            ctx.fillStyle = COLORS.muted;
            ctx.font = `400 26px ${SANS}`;
            ctx.fillText(fit(ctx, unit, boxW - 56 - width - 12), x + 28 + width + 12, y + 108);
        }
    });

    // Días de estudio (últimas semanas).
    const heatTop = 460 + 3 * (boxH + gap) + 30;
    ctx.fillStyle = COLORS.muted;
    ctx.font = `600 20px ${SANS}`;
    ctx.fillText(data.heatTitle.toUpperCase(), 80, heatTop);
    // Ocupa todo el ancho y el alto libre hasta el pie, sin tocarlo.
    const weeks = data.heat.length;
    const gapX = 8;
    const gapY = 6;
    const gridTop = heatTop + 22;
    const cellW = Math.floor((W - 160 - (weeks - 1) * gapX) / weeks);
    const cellH = Math.floor((H - 150 - gridTop - 6 * gapY) / 7);
    data.heat.forEach((column, x) => column.forEach((dayCell, y) => {
        if (dayCell.future) return;
        ctx.fillStyle = COLORS.heat[dayCell.level] ?? COLORS.heat[0];
        ctx.fillRect(80 + x * (cellW + gapX), gridTop + y * (cellH + gapY), cellW, cellH);
    }));

    // Pie.
    ctx.fillStyle = COLORS.line;
    ctx.fillRect(80, H - 120, W - 160, 2);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `400 24px ${SANS}`;
    ctx.fillText(fit(ctx, data.footer, W - 460), 80, H - 70);
    ctx.fillStyle = COLORS.accent;
    ctx.font = `600 24px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(data.site, W - 80, H - 70);
    ctx.textAlign = 'left';
    return canvas;
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

// Comparte la imagen con el menú del teléfono (WhatsApp, Instagram…) si el navegador lo permite;
// si no, la descarga. Devuelve 'shared', 'downloaded' o 'cancelled'.
export async function shareOrDownload(canvas, fileName, { share = true, text = '' } = {}) {
    const blob = await toBlob(canvas);
    const file = new File([blob], fileName, { type: 'image/png' });
    if (share && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], text });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled';
        }
    }
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: fileName });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return 'downloaded';
}
