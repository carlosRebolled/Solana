// Compartir un certificado: la imagen de 1200 × 630 (la medida que usan LinkedIn y los mensajes) y la ventana con lo que se
// puede hacer con ella. Todo se dibuja en el navegador de la persona: su nombre no se envía a ningún servidor.
import { sheet, paperParts, toBlob, COLORS, TITLE } from './papers.js';
import { contours, seal, words, longDate } from './diploma.js';
import { saveFile, shareFile } from './save-file.js';

const [W, H, BAND, ART] = [1200, 630, 46, 790];
const { paper: PAPER, soft: SOFT, forest: FOREST, lime: LIME, brown: BROWN } = COLORS;

const engraving = () => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = new URL('./media/grabado-monteverde.jpg', document.baseURI).href;
});

/** `data` es lo mismo que recibe drawDiploma (campus.js, diplomaData). Devuelve el canvas. */
export async function drawCertificateCard(data) {
    const text = words[data.language];
    const [flower, picture] = await Promise.all([paperParts(`${data.name}${data.title}`), engraving()]);
    const paper = sheet({ width: W, height: H, pixels: W });
    const { ctx, canvas, write, halves } = paper;
    const bottom = H - BAND;

    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, ART, bottom); ctx.clip();
    ctx.strokeStyle = 'rgba(0, 80, 68, .085)';
    ctx.lineWidth = 1;
    contours(ctx, 40, 560, 26, 21, 15, 0.6);
    contours(ctx, 760, 40, 22, 20, 14, 2.4);
    ctx.restore();

    // La lámina, a la derecha. Si no carga, queda el verde de la escuela: nunca un hueco.
    ctx.fillStyle = FOREST;
    ctx.fillRect(ART, 0, W - ART, bottom);
    if (picture) {
        const zoom = Math.max((W - ART) / picture.naturalWidth, bottom / picture.naturalHeight);
        const [w, h] = [(W - ART) / zoom, bottom / zoom];
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, (picture.naturalWidth - w) / 2, (picture.naturalHeight - h) / 2, w, h, ART, 0, W - ART, bottom);
    }
    ctx.fillStyle = BROWN;
    ctx.fillRect(ART, 0, 2, bottom);
    ctx.fillRect(ART - 7, 0, 1, bottom);

    // La escuela, la persona y el curso.
    const [left, wide] = [64, 650];
    ctx.fillStyle = FOREST;
    ctx.beginPath(); ctx.arc(left + 27, 79, 27, 0, Math.PI * 2); ctx.fill();
    if (flower) ctx.drawImage(flower, left + 8, 60, 38, 38);
    write('SOLARA FIELD SCHOOL', left + 70, 85, { size: 17, weight: 600, color: FOREST, spacing: 3.4 });
    write(text.kicker, left, 178, { size: 32, font: TITLE, color: BROWN });
    // Un nombre o un curso muy largo va en dos renglones, y si aun así no cabe, la letra se hace más chica.
    const rows = (value, y, { big, small, ...look }) => {
        const parts = halves(String(value), { size: big, font: TITLE, weight: 500, max: wide });
        const size = parts.length > 1 ? small : big;
        parts.forEach((part, index) => write(part, left, y + size * (0.76 + index * 1.08), { size, font: TITLE, weight: 500, max: wide, min: 12, ...look }));
        return y + size * (0.76 + (parts.length - 1) * 1.08);
    };
    const name = rows(data.name, 210, { big: 58, small: 42 });
    write(text.completed, left, name + 45, { size: 18, color: SOFT });
    rows(data.title, name + 64, { big: 40, small: 33, color: FOREST });
    [[text.issued, longDate(data.issuedAt, data.language)], [text.folio, data.folio]].forEach(([label, value], index) => {
        const x = left + index * 270;
        write(label.toUpperCase(), x, 512, { size: 12.5, weight: 600, color: BROWN, spacing: 1.6 });
        write(value, x, 540, { size: 20, weight: 600, max: 240, min: 12 });
    });
    ctx.fillStyle = PAPER;
    ctx.beginPath(); ctx.arc(ART, 478, 88, 0, Math.PI * 2); ctx.fill();
    seal(ctx, ART, 478, 76, flower);

    // Abajo: dónde comprobarlo o, en la demostración, que no vale.
    const demo = data.state === 'demo';
    ctx.fillStyle = demo ? BROWN : FOREST;
    ctx.fillRect(0, bottom, W, BAND);
    if (demo) write(text.demo.toUpperCase(), W / 2, H - 16, { size: 20, weight: 600, color: '#FFFFFF', spacing: 4, align: 'center' });
    else {
        write(text.verify, left, H - 17, { size: 17, weight: 600, color: PAPER });
        write(data.verify.replace(/^https?:\/\//, '').replace(/\?.*$/, ''), W - 40, H - 17, { size: 17, color: LIME, align: 'right', max: 700, min: 10 });
    }
    return canvas;
}

// La línea para el currículum: curso, escuela, folio y mes. Nada que el certificado no diga.
export function resumeLine({ title, folio, issuedAt, language, state }) {
    const month = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CR', { month: 'long', year: 'numeric' }).format(new Date(issuedAt));
    const line = `${title}, Solara Field School, ${language === 'en' ? 'certificate' : 'certificado'} ${folio}, ${month}`;
    return state === 'demo' ? `${line} (${words[language].demo})` : line;
}

let dialog = null;
/** En el celular abre su menú de compartir con la imagen; en computadora, una ventana para guardarla o copiar los textos. */
export async function shareCertificate(data, { icon, toast, tr, esc }) {
    const canvas = await drawCertificateCard(data);
    const blob = await toBlob(canvas, 'image/png');
    const name = `solara-${data.language === 'en' ? 'certificate' : 'certificado'}-${data.folio.toLowerCase()}-${data.language === 'en' ? 'share' : 'compartir'}.png`;
    const line = resumeLine(data);
    const saved = () => toast(tr('Imagen descargada.', 'Image downloaded.'), { tone: 'done' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] })) {
        if (await shareFile(blob, name, { text: `${line}\n${data.verify}` }) === 'downloaded') saved();
        return;
    }
    if (!dialog) {
        dialog = Object.assign(document.createElement('dialog'), { className: 'ps-dialog cert-share', id: 'certificate-share' });
        dialog.setAttribute('aria-labelledby', 'certificate-share-title');
        document.body.append(dialog);
        dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-share-close]')) dialog.close(); });
    }
    dialog.innerHTML = `<div class="cert-share-body">
        <button class="icon-btn ps-dialog-close" type="button" data-share-close aria-label="${tr('Cerrar', 'Close')}">${icon('close')}</button>
        <h2 id="certificate-share-title" tabindex="-1">${tr('Compartir tu certificado', 'Share your certificate')}</h2>
        <figure></figure>
        <dl class="cert-share-texts">
            <div><dt>${tr('Para tu currículum', 'For your résumé')}</dt><dd>${esc(line)}</dd><button class="btn btn-outline btn-small" type="button" data-share-copy="line">${icon('copy')} ${tr('Copiar línea', 'Copy line')}</button></div>
            <div><dt>${tr('Enlace para verificarlo', 'Verification link')}</dt><dd>${esc(data.verify)}</dd><button class="btn btn-outline btn-small" type="button" data-share-copy="link">${icon('copy')} ${tr('Copiar enlace', 'Copy link')}</button></div>
        </dl>
        <button class="btn btn-primary" type="button" data-share-download>${icon('download')} ${tr('Descargar imagen', 'Download image')}</button></div>`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', tr(`Imagen para compartir: certificado de ${data.name}, ${data.title}`, `Image to share: certificate of ${data.name}, ${data.title}`));
    dialog.querySelector('figure').append(canvas);
    dialog.querySelector('[data-share-download]').addEventListener('click', () => { saveFile(blob, name); saved(); });
    for (const button of dialog.querySelectorAll('[data-share-copy]')) button.addEventListener('click', async () => {
        const link = button.dataset.shareCopy === 'link';
        try {
            await navigator.clipboard.writeText(link ? data.verify : line);
            toast(link ? tr('Enlace de verificación copiado.', 'Verification link copied.') : tr('Línea copiada.', 'Line copied.'), { tone: 'done' });
        } catch {
            // Sin permiso para copiar: el texto queda seleccionado para copiarlo a mano.
            getSelection().selectAllChildren(button.parentElement.querySelector('dd'));
            toast(tr('Tu navegador no dejó copiar. El texto quedó seleccionado: cópialo con el teclado.', 'Your browser blocked copying. The text is selected: copy it with the keyboard.'), { tone: 'error' });
        }
    });
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('h2').focus({ preventScroll: true });
}
