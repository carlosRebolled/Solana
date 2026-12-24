// Subtítulos y transcripción de una clase en el aula. Los dibuja el campus y no el navegador: así se leen igual en todos, crecen
// con el tamaño de letra elegido y también salen en pantalla completa.
import { $, tr, lang, esc, formatDuration } from './ui.js';
import { calm } from './motion.js';
import { readPrefs, savePrefs } from './campus-activity.js';
import { captionLanguages, languageName, loadCaptions, videoLanguage } from './lesson-extras.js';

const clock = (seconds) => formatDuration(Math.floor(seconds)) || '0:00';
const title = (language) => (language === 'es' ? 'Español' : 'English');
// Primero el idioma de la página.
const ordered = (course, index) => [...captionLanguages(course, index)].sort((a, b) => Number(b === lang()) - Number(a === lang()));

export const hasCaptions = (course, index) => captionLanguages(course, index).length > 0;

// Qué subtítulos salen: lo último que se eligió; si nunca se eligió, los del idioma de la página cuando el video está en otro.
function chosen(course, index) {
    const languages = ordered(course, index);
    const wanted = readPrefs().captions;
    if (wanted === 'off') return '';
    if (wanted) return languages.includes(wanted) ? wanted : languages[0] ?? '';
    const spoken = videoLanguage(course, index);
    return spoken && spoken !== lang() && languages.includes(lang()) ? lang() : '';
}

const buttonText = (language) => `<span class="aula-cc" aria-hidden="true">CC</span><span>${language ? title(language) : tr('No', 'Off')}</span>`;
const buttonName = (language) => `${tr('Subtítulos', 'Subtitles')}: ${language ? languageName(language) : tr('apagados', 'off')}`;
export function captionsButton(course, index) {
    if (!hasCaptions(course, index)) return '';
    const language = chosen(course, index);
    return `<button class="aula-btn" type="button" id="ws-captions" aria-pressed="${Boolean(language)}" aria-label="${buttonName(language)}" title="${tr('Atajo: C', 'Shortcut: C')}">${buttonText(language)}</button>`;
}

export function transcriptPanel(course, index) {
    const languages = ordered(course, index);
    return `<section class="ws-panel texto" id="ws-texto" role="tabpanel" aria-labelledby="tab-ws-texto" tabindex="0" hidden>
        <h2 class="sr-only">${tr('Transcripción', 'Transcript')}</h2>
        <div class="texto-bar">
            <label class="texto-search"><span class="sr-only">${tr('Buscar en la transcripción', 'Search the transcript')}</span><input type="search" id="texto-q" enterkeyhint="search" autocomplete="off" placeholder="${tr('Buscar en la transcripción', 'Search the transcript')}"></label>
            <p class="texto-count" id="texto-count" role="status"></p>
            ${languages.length > 1 ? `<div class="texto-lang" role="group" aria-label="${tr('Idioma de la transcripción', 'Transcript language')}">${languages.map((language, position) => `<button type="button" data-texto="${language}" lang="${language}" aria-pressed="${position === 0}">${title(language)}</button>`).join('')}</div>` : ''}
        </div>
        <div id="texto-lines"></div></section>`;
}

// Lleva el video a ese segundo y lo pone en marcha. Solo mueve la página si el video no se ve.
export function seekVideo(player, seconds) {
    player.currentTime = seconds + 0.01;
    player.play().catch(() => {});
    const place = player.getBoundingClientRect();
    if (place.bottom < 120 || place.top > innerHeight - 120) player.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
}

const bare = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
// El texto con lo buscado resaltado. Se busca sin tildes, así que las posiciones se cuentan letra por letra.
function highlighted(text, query) {
    if (!query) return esc(text);
    const letters = [...text];
    const plain = letters.map(bare);
    let html = '';
    for (let at = 0; at < letters.length;) {
        let [end, found] = [at, ''];
        while (end < letters.length && found.length < query.length) { found += plain[end]; end += 1; }
        if (plain[at] && found === query) { html += `<mark>${esc(letters.slice(at, end).join(''))}</mark>`; at = end; } else { html += esc(letters[at]); at += 1; }
    }
    return html;
}

export function setupCaptions(root, course, index, player) {
    if (!hasCaptions(course, index)) return;
    const button = $('ws-captions');
    const languages = ordered(course, index);

    // ---------- Sobre el video ----------
    // Fuera del lector de pantalla: quien lo usa tiene la transcripción, y leerlos encima de la voz estorba.
    const overlay = document.createElement('p');
    overlay.className = 'aula-subs';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.hidden = true;
    root.querySelector('.aula-stage').append(overlay);
    let language = chosen(course, index);
    let cues = [];
    const paint = () => {
        const now = player.currentTime;
        const text = cues.filter((cue) => cue.start <= now && now < cue.end).map((cue) => cue.text).join('\n');
        if (overlay.dataset.text === text) return;
        overlay.dataset.text = text;
        overlay.lang = language;
        overlay.innerHTML = text ? `<span>${esc(text)}</span>` : '';
        overlay.hidden = !text;
    };
    async function show(next) {
        language = next;
        cues = [];
        button.setAttribute('aria-pressed', String(Boolean(next)));
        button.setAttribute('aria-label', buttonName(next));
        button.innerHTML = buttonText(next);
        paint();
        if (!next) return;
        try {
            const loaded = await loadCaptions(course, index, next);
            if (language === next) { cues = loaded; paint(); }
        } catch {
            if (language !== next || !button.isConnected) return;
            button.innerHTML = `<span class="aula-cc" aria-hidden="true">CC</span><span>${tr('No cargaron', 'Not loaded')}</span>`;
            button.setAttribute('aria-label', tr('Los subtítulos no cargaron. Toca para probar otra vez.', 'The subtitles didn’t load. Tap to try again.'));
            language = null; // el siguiente toque los pide de nuevo
        }
    }
    button.addEventListener('click', () => {
        const steps = [...languages, ''];
        const next = language === null ? steps[0] : steps[(steps.indexOf(language) + 1) % steps.length];
        savePrefs({ captions: next || 'off' });
        show(next);
    });
    if (language) show(language);

    // ---------- Transcripción ----------
    const panel = $('ws-texto');
    const box = $('texto-lines');
    const input = $('texto-q');
    let reading = languages[0];
    let lines = null;
    let currentLine = null;
    let handled = 0; // cuándo movió la lista la persona: por unos segundos no se le mueve sola

    function mark() {
        if (!lines || panel.hidden) return;
        const now = player.currentTime;
        let at = -1;
        for (let position = 0; position < lines.length && lines[position].start <= now; position += 1) at = position;
        const row = at >= 0 && now > 0 ? box.querySelector(`[data-line="${at}"]`) : null;
        if (row === currentLine) return;
        currentLine?.removeAttribute('aria-current');
        row?.setAttribute('aria-current', 'true');
        currentLine = row;
        const list = box.querySelector('.texto-lines');
        if (!row || row.closest('li').hidden || player.paused || input.value || Date.now() - handled < 6000) return;
        const top = row.offsetTop - list.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2;
        list.scrollTo({ top, behavior: calm() ? 'auto' : 'smooth' });
    }
    function search() {
        const query = bare(input.value.trim());
        let found = 0;
        for (const [position, row] of [...box.querySelectorAll('li')].entries()) {
            const match = !query || bare(lines[position].text).includes(query);
            row.hidden = !match;
            found += Number(match);
            row.querySelector('.texto-text').innerHTML = highlighted(lines[position].text, match ? query : '');
        }
        $('texto-count').textContent = !query ? '' : !found ? tr('Nada coincide con lo que escribiste.', 'Nothing matches what you typed.') : found === 1 ? tr('1 línea', '1 line') : tr(`${found} líneas`, `${found} lines`);
    }
    async function draw() {
        const wanted = reading;
        lines = null;
        currentLine = null;
        box.innerHTML = `<p class="practica-wait">${tr('Cargando la transcripción…', 'Loading the transcript…')}</p>`;
        try {
            const loaded = await loadCaptions(course, index, wanted);
            if (wanted !== reading || !panel.isConnected) return;
            lines = loaded;
            box.innerHTML = `<ol class="texto-lines" lang="${wanted}">${lines.map((cue, position) => `<li><button type="button" data-line="${position}"><span class="texto-time">${clock(cue.start)}</span><span class="texto-text">${esc(cue.text)}</span></button></li>`).join('')}</ol>`;
            search();
            mark();
        } catch (error) {
            if (wanted === reading && panel.isConnected) box.innerHTML = `<div class="practica-wait"><p>${esc(error.message || tr('No pudimos cargar la transcripción.', 'We couldn’t load the transcript.'))}</p><button class="btn btn-outline btn-small" type="button" data-retry>${tr('Reintentar', 'Try again')}</button></div>`;
        }
    }
    root.addEventListener('aula:panel', (event) => { if (event.detail === 'ws-texto') { if (lines) mark(); else draw(); } });
    panel.addEventListener('click', (event) => {
        const target = event.target.closest('button');
        if (!target) return;
        if ('retry' in target.dataset) return draw();
        if (target.dataset.line) { handled = 0; return seekVideo(player, lines[target.dataset.line].start); }
        if (target.dataset.texto && target.dataset.texto !== reading) {
            reading = target.dataset.texto;
            for (const option of panel.querySelectorAll('[data-texto]')) option.setAttribute('aria-pressed', String(option === target));
            draw();
        }
    });
    input.addEventListener('input', () => { if (lines) search(); });
    for (const type of ['wheel', 'touchmove', 'keydown']) box.addEventListener(type, () => { handled = Date.now(); }, { passive: true });

    for (const type of ['timeupdate', 'seeked']) player.addEventListener(type, () => { if (player.isConnected) { paint(); mark(); } });
}
