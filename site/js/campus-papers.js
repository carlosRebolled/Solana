// Documentos del campus: la miniatura de cada diploma, la ventana para verlo en grande, y sus descargas en PDF o como
// imagen; también el recibo y el historial académico. El dibujo está en diploma.js y statements.js, que se cargan solo
// cuando hacen falta.
import { offersSpanish } from './environment.js';
import { $, tr, lang, esc } from './ui.js';
import { saveFile } from './save-file.js';

const drawing = () => import('./diploma.js');

const canvasFor = (id, label) => `<canvas class="cert-canvas" data-diploma="${esc(id)}" width="1100" height="850" role="img" aria-label="${esc(label)}"></canvas>`;
export const diplomaPreview = (id, title) => canvasFor(id, `${tr('Certificado de finalización', 'Certificate of completion')}: ${title}`);

// Dibuja los diplomas que hay en pantalla. `dataFor(id)` da los datos de cada uno.
export async function paintDiplomas(dataFor, root = document) {
    const list = [...root.querySelectorAll('canvas[data-diploma]')];
    if (!list.length) return;
    const { drawDiploma } = await drawing();
    await Promise.all(list.map((canvas) => {
        const data = canvas.isConnected && dataFor(canvas.dataset.diploma, canvas.dataset.language);
        const wide = canvas.clientWidth * Math.min(devicePixelRatio || 1, 2);
        return data ? drawDiploma(data, { canvas, pixels: Math.min(2200, Math.max(700, Math.round(wide))) }) : null;
    }));
}

const languages = [['en', 'English'], ['es', 'Español']];
// Lo mismo que se ve dibujado, en texto: para lectores de pantalla.
function diplomaText(data) {
    const say = (es, en) => (data.language === 'en' ? en : es);
    const date = new Intl.DateTimeFormat(say('es-CR', 'en-US'), { dateStyle: 'long' }).format(new Date(data.issuedAt));
    return `<figcaption class="sr-only" lang="${data.language}">
        <p>${say('Se certifica que', 'This certifies that')}</p><p class="certificate-name">${esc(data.name)}</p>
        <p>${say('completó todas las clases del curso', 'completed every lesson of the course')}</p><p class="certificate-course">${esc(data.title)}</p>
        <p class="certificate-meta">${data.lessons} ${data.lessons === 1 ? say('clase', 'lesson') : say('clases', 'lessons')} · ${date}</p>
        <p class="certificate-folio">${say('Folio', 'Number')} <strong>${esc(data.folio)}</strong></p>
        <p class="certificate-${data.state === 'demo' ? 'demo' : 'note'}">${data.state === 'demo' ? say('DEMOSTRACIÓN · sin validez.', 'DEMO · not valid.') : ''} ${say('Certificado de finalización. No es una acreditación profesional oficial.', 'Certificate of completion. It is not an official professional accreditation.')}</p>
    </figcaption>`;
}

// Mientras el diploma está abierto se imprime en una hoja carta acostada y sin márgenes. No puede ir en el CSS con
// `page:`: el navegador no lo aplica a una ventana (dialog).
let landscape = null;
function printLandscape(dialog) {
    if (!landscape) { landscape = new CSSStyleSheet(); landscape.replaceSync('@page { size: 11in 8.5in; margin: 0; }'); }
    document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((sheet) => sheet !== landscape), landscape];
    dialog.addEventListener('close', () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== landscape); }, { once: true });
}

// Ventana con el diploma en grande. Se puede ver y descargar en los dos idiomas, sin cambiar el del campus.
export async function openDiploma(dataFor, id, { icon, toast }) {
    let language = lang();
    $('certificate-dialog-title').textContent = tr('Certificado de finalización', 'Certificate of completion');
    const draw = async () => {
        const data = dataFor(id, language);
        $('certificate-body').innerHTML = `<figure class="certificate is-diploma">${canvasFor(id, '').replace(/ role="img" aria-label=""/, ' aria-hidden="true"')}${diplomaText(data)}</figure>
            <div class="certificate-tools">
                <div class="certificate-language"${offersSpanish ? '' : ' hidden'} role="group" aria-label="${tr('Idioma del certificado', 'Certificate language')}">${languages.map(([key, label]) => `<button type="button" data-diploma-language="${key}" lang="${key}" aria-pressed="${key === language}">${label}</button>`).join('')}</div>
                <p class="certificate-actions">
                    <button class="btn btn-outline btn-small" type="button" id="certificate-print">${icon('printer')} ${tr('Imprimir', 'Print')}</button>
                    <button class="btn btn-outline btn-small" type="button" id="certificate-image">${icon('photo')} ${tr('Guardar imagen', 'Save image')}</button>
                    <button class="btn btn-primary btn-small" type="button" id="certificate-pdf">${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button>
                </p>
            </div>`;
        const canvas = $('certificate-body').querySelector('canvas');
        const { drawDiploma, diplomaImage, diplomaFile } = await drawing();
        await drawDiploma(data, { canvas, pixels: 1650 });
        const run = (action) => async (event) => {
            const button = event.currentTarget;
            button.setAttribute('aria-busy', 'true');
            try { await action(); } catch { toast(tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'), { tone: 'error' }); } finally { button.removeAttribute('aria-busy'); }
        };
        $('certificate-pdf').addEventListener('click', run(() => downloadDiplomas([data], toast)));
        $('certificate-image').addEventListener('click', run(async () => { saveFile(await diplomaImage(data), diplomaFile([data], 'png')); toast(tr('Imagen descargada.', 'Image downloaded.'), { tone: 'done' }); }));
        // Al imprimir se dibuja con más detalle que en pantalla.
        $('certificate-print').addEventListener('click', run(async () => { await drawDiploma(data, { canvas, pixels: 3300 }); print(); }));
        for (const button of $('certificate-body').querySelectorAll('[data-diploma-language]')) button.addEventListener('click', async () => { language = button.dataset.diplomaLanguage; await draw(); $('certificate-body').querySelector(`[data-diploma-language="${language}"]`)?.focus(); });
    };
    const ready = draw();
    if (!$('certificate-dialog').open) $('certificate-dialog').showModal();
    printLandscape($('certificate-dialog'));
    await ready;
}

export async function downloadDiplomas(list, toast) {
    const { diplomaPdf, diplomaFile } = await drawing();
    saveFile(await diplomaPdf(list), diplomaFile(list, 'pdf'));
    toast(list.length > 1 ? tr('Certificados descargados en un solo PDF.', 'Certificates downloaded as one PDF.') : tr('Certificado descargado en PDF.', 'Certificate downloaded as a PDF.'), { tone: 'done' });
}

// Recibo o historial académico: `data` es la de statements.js, sin los textos que comparten los dos.
export async function downloadStatement(data, name, toast) {
    const { statementPdf } = await import('./statements.js');
    saveFile(await statementPdf({ language: lang(), page: (page, total) => tr(`Página ${page} de ${total}`, `Page ${page} of ${total}`), ...data }), name);
    toast(tr('Documento descargado en PDF.', 'Document downloaded as a PDF.'), { tone: 'done' });
}
