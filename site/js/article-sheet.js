// La hoja de campo de la escuela, al final de los artículos que la explican: una miniatura de la hoja real y su PDF en el idioma de la
// página. Es la misma hoja de Materiales (field-sheet.js), que se carga solo al llegar a esta parte del artículo.
import { tr } from './ui.js';
import { saveFile } from './save-file.js';

const POSTS = ['cuaderno-de-campo', 'salida-de-campo-segura'];
export const sheetCard = (id) => (POSTS.includes(id) ? `<section class="article-sheet" aria-labelledby="article-sheet-title"><canvas width="340" height="440" aria-hidden="true"></canvas>
    <div><h2 id="article-sheet-title">${tr('Una hoja para llevar', 'A sheet to take with you')}</h2>
        <p>${tr('Es la hoja de campo de la escuela, en una página: lugar y clima arriba, lo que observaste a la izquierda, tus ideas a la derecha y espacio para el croquis.', 'This is the school’s one-page field sheet: place and weather at the top, what you observed on the left, your ideas on the right and room for a sketch.')}</p>
        <p class="article-sheet-actions"><button class="article-sheet-button" type="button" data-field-sheet>${tr('Descargar PDF', 'Download PDF')}</button><a href="./campus.html#salidas">${tr('Anotar mis salidas en el campus', 'Log my outings on campus')}</a></p>
        <p class="article-sheet-status" role="status"></p></div></section>` : '');

export function startSheetCard(language) {
    const card = document.querySelector('.article-sheet');
    if (!card) return () => {};
    const canvas = card.querySelector('canvas');
    const status = card.querySelector('[role="status"]');
    const button = card.querySelector('button');
    const sheet = () => import('./field-sheet.js');
    const paint = async () => { const { drawFieldSheet } = await sheet(); await drawFieldSheet({ language, canvas, pixels: Math.round((canvas.clientWidth || 200) * Math.min(3, Math.max(1, devicePixelRatio || 1))) }); };
    const near = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        paint().catch(() => { canvas.hidden = true; });
    }, { rootMargin: '600px' });
    near.observe(card);
    button.addEventListener('click', async () => {
        if (button.getAttribute('aria-busy') === 'true') return;
        button.setAttribute('aria-busy', 'true');
        try {
            saveFile(await (await sheet()).fieldSheetPdf(language), tr('solara-hoja-de-campo.pdf', 'solara-field-sheet.pdf'));
            status.textContent = tr('Hoja descargada.', 'Sheet downloaded.');
        } catch { status.textContent = tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'); } finally { button.removeAttribute('aria-busy'); }
    });
    return () => near.disconnect();
}
