// Trabajo escrito y actividad de campo en el campus: la hoja para escribir, los archivos y el comprobante de la entrega. No guarda
// nada: usa `write`, `addFiles` y compañía (coursework.js). La página que lo contiene es campus-assignments.js, que pasa
// `ctx`: { id, task, state, root, draw, submit, tell }. `state`: { mode: 'edit' | 'sent', shown }.
import { tr, esc } from './ui.js';
import { ask } from './ask.js';
import { holder, capital } from './campus-kit.js';
import { postmark } from './postmark.js';
import { write, addFiles, cancelUpload, retryUpload, removeFile, downloadFile, fileUrl } from './coursework.js';
import { countWords, LIMITS, PHOTO_EXTENSIONS } from './coursework-rules.js';
import { circled, editable, shownOf } from './campus-quiz.js';
import { glyph, moment, wordsText, fileWeight, prose, patch, typesText } from './campus-work-kit.js';

const isPhoto = (name) => PHOTO_EXTENSIONS.includes(name.split('.').pop().toLowerCase());
const extension = (name) => name.split('.').pop().toUpperCase().slice(0, 4);
const takesPhotos = (assignment) => assignment.fileTypes.some((type) => PHOTO_EXTENSIONS.includes(type));
const onlyPhotos = (assignment) => assignment.fileTypes.every((type) => PHOTO_EXTENSIONS.includes(type));

export function writtenStart(task) {
    const last = task.submissions[0];
    return { mode: !last || (editable(task) && (task.draft || task.dirty || last.status === 'returned')) ? 'edit' : 'sent' };
}
export const writtenScreen = (task, state) => [state.mode, state.shown ?? '', editable(task), task.submissions.map((row) => row.id + row.status + row.grade).join()].join('|');
export const writtenView = (task, state) => (state.mode === 'sent' ? sentView(task, state) : editView(task));

// ---------- Escribir ----------

function sheet(task) {
    const { assignment } = task;
    const field = assignment.kind === 'field';
    const off = editable(task) ? '' : ' readonly';
    return `<section class="hoja is-sheet" aria-labelledby="sheet-title">
        <header class="hoja-head"><span class="sheet-who"><small>${tr('Nombre', 'Name')}</small>${esc(holder())}</span><span class="sheet-who"><small>${tr('Fecha', 'Date')}</small>${esc(new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { dateStyle: 'long' }).format(new Date()))}</span></header>
        <h2 class="sr-only" id="sheet-title">${field ? tr('Tus observaciones', 'Your observations') : tr('Tu trabajo', 'Your work')}</h2>
        <textarea class="sheet-text" id="work-text" aria-labelledby="sheet-title" aria-describedby="sheet-count" rows="12" maxlength="${LIMITS.text}" spellcheck="true" placeholder="${field ? tr('Escribe aquí lo que viste: lugar, hora, clima y lo que te llamó la atención…', 'Write what you saw here: place, time, weather and what caught your eye…') : tr('Escribe aquí. Se guarda solo mientras avanzas…', 'Write here. It saves on its own as you go…')}"${off}>${esc(task.text)}</textarea>
        <footer class="sheet-foot"><span id="sheet-count" data-count></span><span class="hoja-saved" data-saved></span></footer>
    </section>`;
}
function filesBox({ assignment }, can) {
    const photos = takesPhotos(assignment);
    const accept = assignment.fileTypes.map((type) => `.${type}`).join(',');
    return `<section class="campus-box work-files" aria-labelledby="files-title">
        <div class="campus-section-head is-tight"><h2 id="files-title">${onlyPhotos(assignment) ? tr('Tus fotos', 'Your photos') : tr('Tus archivos', 'Your files')}</h2><span class="work-files-count" data-files-count></span></div>
        <ul class="file-list" data-files></ul>
        ${can ? `<div class="file-drop" data-drop><span class="file-drop-icon" aria-hidden="true">${glyph(onlyPhotos(assignment) ? 'camera' : 'upload')}</span>
            <div><p><strong class="only-mouse">${onlyPhotos(assignment) ? tr('Arrastra tus fotos aquí', 'Drag your photos here') : tr('Arrastra tus archivos aquí', 'Drag your files here')}</strong><strong class="only-touch">${onlyPhotos(assignment) ? tr('Agrega tus fotos', 'Add your photos') : tr('Agrega tus archivos', 'Add your files')}</strong></p>
                <p class="muted" id="files-help">${tr(`${capital(typesText(assignment.fileTypes))}. Hasta ${assignment.maxFiles}, de 20 MB cada uno.`, `${capital(typesText(assignment.fileTypes))}. Up to ${assignment.maxFiles}, 20 MB each.`)}</p></div>
            <div class="file-buttons"><label class="btn btn-outline btn-small"><input class="sr-only" type="file" multiple accept="${accept}" data-pick data-key="pick" aria-describedby="files-help">${glyph('file')}${onlyPhotos(assignment) ? tr('Elegir fotos', 'Choose photos') : tr('Elegir archivos', 'Choose files')}</label>
                ${photos ? `<label class="btn btn-outline btn-small only-touch"><input class="sr-only" type="file" accept="image/*" capture="environment" data-pick data-key="camera">${glyph('camera')}${tr('Tomar una foto', 'Take a photo')}</label>` : ''}</div></div>` : ''}
    </section>`;
}
// Los criterios con que se califica; con `got`, los puntos que dio el equipo.
export const rubricTable = (rows, graded = false) => `<ul class="rubric-list">${rows.map((row) => `<li><span>${esc(tr(row.text_es, row.text_en))}</span><strong>${graded ? tr(`${row.got} de ${row.points}`, `${row.got} of ${row.points}`) : tr(`${row.points} puntos`, `${row.points} points`)}</strong></li>`).join('')}</ul>`;

function editView(task) {
    const { assignment } = task;
    const can = editable(task);
    const last = task.submissions[0];
    const back = last?.status === 'returned' ? `<div class="work-note" data-tone="returned"><h2>${tr('El equipo te pide unos cambios', 'The team is asking for a few changes')}</h2>${prose(last.feedback)}<p class="muted">${tr('Abajo está lo que entregaste. Corrígelo y vuelve a entregarlo.', 'What you submitted is below. Fix it and submit it again.')}</p></div>`
        : last && can ? `<div class="work-note"><p>${tr('Estás cambiando algo que ya entregaste. Hasta que lo entregues otra vez, vale la versión anterior.', 'You are changing something you already submitted. Until you submit it again, the earlier version counts.')}</p></div>` : '';
    const parts = [assignment.allowText ? sheet(task) : '', assignment.allowFiles ? filesBox(task, can) : ''];
    return `${back}${(assignment.kind === 'field' ? parts.reverse() : parts).join('')}
        ${can ? `<div class="work-send"><div><p class="work-send-what" data-what></p><p class="hoja-problem" data-problem role="alert"></p></div>
            ${last && last.status !== 'returned' ? `<button class="btn btn-outline" type="button" data-written="cancel">${tr('Ver lo que entregué', 'See what I submitted')}</button>` : ''}<button class="btn btn-primary" type="button" data-submit data-key="submit">${last ? tr('Volver a entregar', 'Submit again') : tr('Entregar', 'Submit')}</button></div>` : ''}`;
}

// ---------- Archivos ----------

const picture = (file) => (isPhoto(file.name) ? `<span class="file-thumb"><img data-photo="${esc(file.id)}" data-ext="${esc(extension(file.name))}" alt="" width="56" height="56"></span>` : `<span class="file-thumb"><span>${esc(extension(file.name))}</span></span>`);
const savedFile = (file, can) => `<li>${picture(file)}<div class="file-about"><button class="file-name" type="button" data-download="${esc(file.id)}" data-name="${esc(file.name)}" data-key="file-${esc(file.id)}">${esc(file.name)}<span class="sr-only"> · ${tr('descargar', 'download')}</span></button><small>${fileWeight(file.size)}</small></div>
    ${can ? `<button class="campus-icon-btn" type="button" data-remove="${esc(file.id)}" data-key="remove-${esc(file.id)}" aria-label="${esc(tr(`Quitar ${file.name}`, `Remove ${file.name}`))}">${glyph('trash')}</button>` : ''}</li>`;
const upload = (item) => (item.state === 'sending'
    ? `<li data-upload="${item.id}"><span class="file-thumb"><span>${esc(extension(item.name))}</span></span><div class="file-about"><strong class="file-name">${esc(item.name)}</strong><span class="file-bar" role="progressbar" aria-label="${esc(tr(`Subiendo ${item.name}`, `Uploading ${item.name}`))}" aria-valuemin="0" aria-valuemax="100"><span></span></span><small data-percent></small></div>
        <button class="btn btn-outline btn-small" type="button" data-cancel="${item.id}" data-key="cancel-${item.id}">${tr('Cancelar', 'Cancel')}<span class="sr-only"> ${esc(item.name)}</span></button></li>`
    : `<li data-failed><span class="file-thumb"><span>${esc(extension(item.name))}</span></span><div class="file-about"><strong class="file-name">${esc(item.name)}</strong><small class="file-error">${esc(item.error)}</small></div>
        <span class="file-acts">${item.canRetry ? `<button class="btn btn-outline btn-small" type="button" data-retry="${item.id}" data-key="retry-${item.id}">${glyph('retry')}${tr('Reintentar', 'Try again')}</button>` : ''}<button class="campus-icon-btn" type="button" data-cancel="${item.id}" data-key="cancel-${item.id}" aria-label="${esc(tr(`Quitar ${item.name} de la lista`, `Remove ${item.name} from the list`))}">${glyph('cross')}</button></span></li>`);

// Las fotos se piden una vez y se quedan mientras la página esté abierta.
const photos = new Map();
export function showPhotos(root) {
    for (const image of root.querySelectorAll('img[data-photo]:not([src])')) {
        const id = image.dataset.photo;
        if (!photos.has(id)) photos.set(id, fileUrl(id).catch(() => ''));
        photos.get(id).then((url) => { if (url) image.src = url; else image.replaceWith(Object.assign(document.createElement('span'), { textContent: image.dataset.ext })); });
    }
}

// ---------- Comprobante ----------

function sentView(task, state) {
    const sent = shownOf(task, state);
    const { assignment } = task;
    const latest = sent === task.submissions[0];
    const graded = sent.status === 'graded';
    const at = new Date(sent.submittedAt);
    const part = (options) => new Intl.DateTimeFormat(tr('es-CR', 'en-US'), options).format(at);
    const title = graded ? tr('Tu trabajo tiene nota', 'Your work has been graded') : sent.status === 'returned' ? tr('Esta versión se devolvió para corregir', 'This version was returned for changes') : tr('Recibimos tu trabajo', 'We received your work');
    const line = graded ? tr(`Calificado el ${moment(sent.gradedAt)}`, `Graded on ${moment(sent.gradedAt)}`).replace(/\.?$/, '.') : sent.status === 'returned' ? '' : editable(task) && latest ? tr('Lo está revisando el equipo. Mientras no tenga nota, lo puedes cambiar.', 'The team is reviewing it. You can change it until it has a grade.') : tr('Lo está revisando el equipo. Te avisamos en la campana cuando esté listo.', 'The team is reviewing it. You’ll get a notification when it’s ready.');
    return `<section class="hoja is-receipt" aria-labelledby="sheet-title">
        <header class="hoja-head"><span class="hoja-no">${esc(sent.number)}</span><span>${moment(sent.submittedAt)}</span>${sent.late ? `<span class="hoja-worth">${tr('Fuera de fecha', 'Late')}</span>` : ''}</header>
        <div class="hoja-body"><div class="result-top${graded ? '' : ' has-mark'}">${graded ? circled(sent.grade, tr(`Nota: ${sent.grade} de 100.`, `Grade: ${sent.grade} out of 100.`)) : ''}
            <div><h2 class="hoja-title" id="sheet-title" tabindex="-1">${title}</h2>${line ? `<p class="hoja-note">${line}</p>` : ''}</div>
            ${graded ? '' : postmark({ date: { month: part({ month: 'short' }).replace('.', ''), day: part({ day: 'numeric' }), year: part({ year: 'numeric' }) }, top: tr('RECIBIDO', 'RECEIVED'), bottom: 'SOLARA CAMPUS', label: tr(`Recibido el ${moment(sent.submittedAt)}`, `Received ${moment(sent.submittedAt)}`) })}</div>
            ${sent.rubric?.length ? `<h3 class="receipt-label">${tr('Cómo se calificó', 'How it was graded')}</h3>${rubricTable(sent.rubric, true)}` : ''}
            ${sent.feedback ? `<div class="hoja-comment"><h3>${tr('Comentario del equipo', 'Comment from the team')}</h3>${prose(sent.feedback)}</div>` : ''}
            ${sent.text ? `<h3 class="receipt-label">${tr('Lo que escribiste', 'What you wrote')} <span>${wordsText(countWords(sent.text))}</span></h3><div class="receipt-text" tabindex="0" role="region" aria-label="${tr('Lo que escribiste', 'What you wrote')}">${esc(sent.text)}</div>` : ''}
            ${sent.files.length ? `<h3 class="receipt-label">${tr('Archivos entregados', 'Files you submitted')} <span>${sent.files.length}</span></h3><ul class="file-list">${sent.files.map((file) => savedFile(file, false)).join('')}</ul>` : ''}</div>
        <footer class="hoja-foot">${editable(task) && latest ? `<button class="hoja-btn" type="button" data-written="edit" data-key="edit">${tr('Cambiar mi entrega', 'Change my submission')}</button>` : ''}<a class="hoja-btn is-quiet" href="#assignments">${tr('Ver mis tareas', 'See my assignments')}</a>
            ${assignment.lesson ? `<a class="hoja-link" href="#course/${encodeURIComponent(assignment.course)}/${assignment.lesson}">${tr(`Volver a la clase ${assignment.lesson}`, `Back to lesson ${assignment.lesson}`)}</a>` : ''}</footer>
    </section>`;
}

// ---------- Lo que cambia mientras se trabaja ----------

const whatText = (task) => [task.assignment.allowText ? wordsText(countWords(task.text)) : '', task.assignment.allowFiles ? (task.files.length === 1 ? tr('1 archivo', '1 file') : tr(`${task.files.length} archivos`, `${task.files.length} files`)) : ''].filter(Boolean).join(' · ');
// La hoja crece con lo escrito. Donde el navegador no lo hace solo, se mide.
const grow = (area) => { if (CSS.supports('field-sizing', 'content')) return; area.style.height = 'auto'; area.style.height = `${area.scrollHeight}px`; };

export function writtenSync(root, task, state) {
    if (state.mode !== 'edit') return;
    const can = editable(task);
    const area = root.querySelector('#work-text');
    if (area) {
        if (area !== document.activeElement && area.value !== task.text) area.value = task.text;
        area.readOnly = !can || task.submitting;
        root.querySelector('[data-count]').textContent = wordsText(countWords(task.text));
        grow(area);
    }
    const files = root.querySelector('[data-files]');
    if (files) {
        patch(files, [...task.files.map((file) => savedFile(file, can)), ...task.uploads.map(upload)].join(''));
        for (const item of task.uploads) {
            const row = files.querySelector(`[data-upload="${item.id}"]`);
            if (!row) continue;
            const percent = Math.round(item.progress * 100);
            row.querySelector('.file-bar').setAttribute('aria-valuenow', percent);
            row.querySelector('.file-bar span').style.width = `${percent}%`;
            row.querySelector('[data-percent]').textContent = percent ? `${percent}% ${tr('de', 'of')} ${fileWeight(item.size)}` : tr('En espera', 'Waiting');
        }
        showPhotos(files);
        root.querySelector('[data-files-count]').textContent = tr(`${task.files.length} de ${task.assignment.maxFiles}`, `${task.files.length} of ${task.assignment.maxFiles}`);
        const drop = root.querySelector('[data-drop]');
        const full = task.files.length >= task.assignment.maxFiles;
        if (drop) { drop.classList.toggle('is-full', full); for (const input of drop.querySelectorAll('[data-pick]')) input.disabled = full || task.submitting; }
    }
    const what = root.querySelector('[data-what]');
    if (what) what.textContent = whatText(task);
}

export function writtenInput(event, { id }) { if (event.target.id === 'work-text') write(id, { text: event.target.value }); }
export function writtenChange(event, { id }) {
    if (!event.target.matches('[data-pick]')) return;
    addFiles(id, [...event.target.files]);
    event.target.value = ''; // para poder elegir el mismo otra vez
}
export function writtenClick(event, ctx) {
    const button = event.target.closest('button');
    if (!button) return;
    const { id, task, state, tell } = ctx;
    const { written, download, name, remove, cancel, retry } = button.dataset;
    if (written === 'edit') { Object.assign(state, { mode: 'edit', shown: null }); ctx.draw({ focus: task.assignment.allowText ? 'work-text' : 'files-title' }); }
    if (written === 'cancel') { Object.assign(state, { mode: 'sent', shown: null }); ctx.draw({ focus: 'sheet-title' }); }
    if (cancel) cancelUpload(id, cancel);
    if (retry) retryUpload(id, retry);
    if (download) downloadFile({ id: download, name }).then((found) => { if (!found) tell(tr('Ese archivo ya no está en este navegador.', 'That file is no longer in this browser.'), 'error'); }, (error) => tell(error.message, 'error'));
    if (remove) dropFile(ctx, remove);
}
async function dropFile({ id, task, root, tell }, fileId) {
    const file = task.files.find((item) => item.id === fileId);
    if (!file || !(await ask({ icon: 'delete', title: tr('¿Quitar este archivo?', 'Remove this file?'), text: tr(`«${file.name}» sale de tu entrega.`, `“${file.name}” will be taken out of your submission.`), options: [{ value: true, label: tr('Quitar', 'Remove'), tone: 'danger' }] }))) return;
    try { await removeFile(id, fileId); (root.querySelector('[data-pick]') ?? root.querySelector('[data-submit]'))?.focus({ preventScroll: true }); } catch (error) { tell(error.message, 'error'); }
}

// Antes de entregar: qué se va a mandar y qué no.
export function confirmWork(task) {
    const failed = task.uploads.filter((item) => item.state === 'failed').map((item) => item.name);
    return ask({
        icon: 'question', title: tr('¿Entregar tu trabajo?', 'Submit your work?'), cancel: tr('Seguir trabajando', 'Keep working'),
        text: `${tr('Vas a entregar', 'You’re submitting')} ${whatText(task).replace(' · ', tr(' y ', ' and '))}. ${tr('Lo puedes cambiar mientras el equipo no lo califique.', 'You can change it until the team grades it.')}${failed.length ? ` ${tr(`No se subió: ${failed.join(', ')}.`, `Not uploaded: ${failed.join(', ')}.`)}` : ''}`,
        options: [{ value: true, label: tr('Entregar', 'Submit') }]
    });
}

// ---------- Arrastrar y pegar ----------

const carries = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
export function setupDrop(current) {
    const open = () => { const ctx = current(); return ctx?.state?.mode === 'edit' && ctx.task?.assignment.allowFiles && editable(ctx.task) ? ctx : null; };
    let leave = null;
    const lit = (on) => { const drop = document.querySelector('[data-drop]'); if (drop) drop.classList.toggle('is-over', on); };
    addEventListener('dragover', (event) => {
        // Soltarlo fuera de la zona no debe sacar a nadie de la página: el navegador abriría el archivo.
        if (!carries(event) || !document.querySelector('[data-work-page]')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = open() ? 'copy' : 'none';
        if (open()) { lit(true); clearTimeout(leave); leave = setTimeout(() => lit(false), 160); }
    });
    addEventListener('drop', (event) => {
        if (!carries(event) || !document.querySelector('[data-work-page]')) return;
        event.preventDefault();
        lit(false);
        const ctx = open();
        if (ctx) addFiles(ctx.id, [...event.dataTransfer.files]);
    });
    // Una captura o una foto copiada también se puede pegar en la hoja.
    addEventListener('paste', (event) => {
        const ctx = open();
        const files = [...(event.clipboardData?.files ?? [])];
        if (!ctx || !files.length || event.clipboardData.types.includes('text/plain')) return;
        event.preventDefault();
        addFiles(ctx.id, files);
    });
}
