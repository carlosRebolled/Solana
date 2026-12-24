// Piezas del aula (#curso/<curso>/<clase>): la portada de cada clase, la nota rápida dentro del reproductor, los puntos de las
// notas en la barra del video, el panel de al lado (temario, tareas y notas), «solo el video y mis notas» y corregir una nota.
// La página la arma campus.js; el final de la clase y del curso, campus-finish.js. Estilos: css/campus-aula.css.
import { $, tr, esc, courseText, levelText, formatDuration } from './ui.js';
import { calm } from './motion.js';
import { isPhone } from './campus-celular.js';
import { updateMark, readMarks, savePrefs } from './campus-activity.js';
import { pickTab } from './campus-assignments.js';
import { STAMP_PLACES } from './stamp-places.js';
import { isForSale } from './data.js';
import { isLessonUnlocked } from './entitlements.js';
import { photoAttrs } from './photos.js';
import { saleSummary } from './campus-trail.js';

// Con el panel al lado del video: computadora, tableta acostada y celular acostado. Si no, el panel sube desde abajo.
export const sideBySide = matchMedia('(min-width: 901px), (min-width: 640px) and (max-height: 500px) and (orientation: landscape)');
let onWidth = null;
const clock = (seconds) => formatDuration(Math.floor(seconds)) || '0:00';

// ---------- Lo que se dibuja ----------

// Antes de empezar, cada clase tiene su portada: el número y el título sobre la foto del curso.
export const lessonCover = (index, title) => `<div class="aula-cover" aria-hidden="true"><span class="aula-cover-no">${index + 1}</span><span class="aula-cover-title">${esc(title)}</span></div>`;

// La nota rápida: se ve en pantalla completa, en el celular y en «solo el video y mis notas», donde no está el panel.
export const quickNote = () => `<form class="aula-quick" id="aula-quick" hidden>
        <label class="sr-only" for="quick-text">${tr('Nota en el minuto actual del video', 'Note at the current time of the video')}</label>
        <span class="aula-quick-time" id="quick-time" aria-hidden="true">0:00</span>
        <input id="quick-text" type="text" maxlength="280" autocomplete="off" enterkeyhint="done" placeholder="${tr('¿Qué viste en este minuto?', 'What did you see at this minute?')}">
        <button class="aula-save" type="submit">${tr('Guardar', 'Save')}</button>
        <button class="aula-btn" type="button" data-quick-cancel>${tr('Cancelar', 'Cancel')}</button>
    </form>`;

// Debajo del temario, cuando sobra lugar: una lámina de Costa Rica, distinta en cada clase.
export function sidePlate(index) {
    const place = STAMP_PLACES[(index + 1) % STAMP_PLACES.length];
    const name = tr(place.es, place.en);
    return `<div class="ws-plate" aria-hidden="true"><figure><img src="./media/${place.file}" alt="" width="780" height="780" loading="lazy" decoding="async"><figcaption>${esc(name)}</figcaption></figure></div>`;
}

// Un curso que la persona no tiene: qué es, cuándo abre, qué clases trae y un solo botón principal, hacia su ficha.
export function closedCourse(course, { icon, href, save }) {
    const text = courseText(course);
    const sample = course.lessons.findIndex((_, position) => isLessonUnlocked(course, position));
    const own = [levelText(course.level), course.lessons.length === 1 ? tr('1 clase', '1 lesson') : tr(`${course.lessons.length} clases`, `${course.lessons.length} lessons`)];
    return `<article class="course-door"><img ${photoAttrs(course.image, '(max-width: 900px) 95vw, 640px')} alt="" width="640" height="480">
            <div class="course-door-text"><p class="course-door-state">${saleSummary(course)}</p>
                <h1 id="view-title">${esc(text.title)}</h1>
                <p>${tr('Este curso no está en tu cuenta todavía.', 'This course is not in your account yet.')} ${esc(text.description)}</p>
                <p class="course-door-meta">${own.join(' · ')}</p>
                <div class="course-door-actions"><a class="btn btn-primary" href="${href}">${isForSale(course) ? tr('Ver el curso y matricularme', 'View the course and enroll') : tr('Ver el curso y avisarme', 'View the course and get notified')}</a>${save}</div>
                <p class="course-door-links">${sample >= 0 ? `<a class="campus-more" href="./clase.html?curso=${encodeURIComponent(course.id)}&clase=${sample + 1}">${icon('playFill')} ${tr('Ver la clase de muestra', 'Watch the sample lesson')}</a>` : ''}<a class="campus-more" href="#cursos">${tr('Volver a Mis cursos', 'Back to My courses')}</a></p></div></article>
        ${text.lessons.length ? `<section class="campus-panel course-door-plan" aria-labelledby="door-title"><h2 id="door-title">${tr('Lo que verás en este curso', 'What you will see in this course')}</h2>
            <ol>${text.lessons.map(([title, summary], position) => `<li><span class="course-door-no" aria-hidden="true">${position + 1}</span><span><strong>${esc(title)}</strong><small>${esc(summary)}</small></span></li>`).join('')}</ol></section>` : ''}`;
}

// ---------- Lo que hace ----------

/**
 * `player`: el video (null si las clases todavía no abren). `save(text)`: guarda la nota en el minuto actual.
 * `icon`: los íconos del campus. Deja en `root` lo que usan los atajos: note(), theater() y repaintMarks().
 */
export function setupAula(root, { player, course, index, save, icon }) {
    const side = root.querySelector('.ws-outline');
    const closeSide = () => { if (side.dataset.open !== 'true') return; side.dataset.open = 'false'; expanded(); };
    const expanded = () => { for (const tab of side.querySelectorAll('[role="tab"]')) { if (sideBySide.matches) tab.removeAttribute('aria-expanded'); else tab.setAttribute('aria-expanded', String(side.dataset.open === 'true' && tab.getAttribute('aria-selected') === 'true')); } };

    // ── Panel ── En el celular las pestañas son la barra de abajo: tocar una sube el panel hasta el borde del video; tocarla
    // otra vez, o Escape, lo baja.
    function openSide() {
        const stage = root.querySelector('.aula-stage, .aula-closed');
        const place = stage?.getBoundingClientRect();
        // Si el video ya está fijo arriba (css/celular-aula.css), el panel llega hasta él y la página no se mueve.
        const { position, top } = stage ? getComputedStyle(stage) : {};
        const pinned = position === 'sticky' && scrollY > 0 && Math.abs(place.top - parseFloat(top)) < 2;
        const edge = !stage ? 0 : pinned ? place.bottom : place.bottom + scrollY;
        side.style.setProperty('--sheet-top', `${Math.round(Math.min(edge, innerHeight * 0.5))}px`);
        side.dataset.open = 'true';
        if (!pinned) scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
    }
    root.showSide = () => { if (!sideBySide.matches) { openSide(); expanded(); } };
    side.querySelector('.ws-side-tabs').addEventListener('click', (event) => {
        const tab = event.target.closest('[role="tab"]');
        if (!tab || sideBySide.matches) return;
        if (side.dataset.open === 'true' && tab.getAttribute('aria-selected') === 'true') side.dataset.open = 'false'; else openSide();
        setTimeout(() => { expanded(); if (isPhone()) startAt(); }, 0); // cuando la pestaña ya cambió (campus-assignments.js)
    });
    side.querySelector('[data-side-close]').addEventListener('click', () => { closeSide(); side.querySelector('[role="tab"][aria-selected="true"]')?.focus(); });
    side.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || sideBySide.matches || side.dataset.open !== 'true') return;
        event.preventDefault();
        closeSide();
        side.querySelector('[role="tab"][aria-selected="true"]')?.focus();
    });
    // Solo escucha la clase abierta: la anterior, con su video, no se queda en memoria.
    sideBySide.removeEventListener('change', onWidth);
    onWidth = () => { side.dataset.open = 'false'; expanded(); keepInView(); };
    sideBySide.addEventListener('change', onWidth);
    expanded();
    // La clase que se ve queda a la vista en un temario largo, sin mover la página.
    function keepInView() {
        const box = root.querySelector('.ws-side-body');
        const row = root.querySelector('.ws-lessons [aria-current="step"]');
        if (row && box.scrollHeight > box.clientHeight) box.scrollTop = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight / 3;
    }
    keepInView();
    // En el celular el panel estaba cerrado: se acomoda al abrirlo. Todo empieza desde arriba, salvo un temario largo.
    const startAt = () => {
        const box = root.querySelector('.ws-side-body');
        box.scrollTop = 0;
        const row = root.querySelector('#outline-lessons:not([hidden]) [aria-current="step"]');
        if (row?.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom) keepInView();
    };

    if (!player) { root.note = () => { pickTab('notes'); if (!sideBySide.matches) openSide(); $('ws-note').focus({ preventScroll: true }); }; return; }

    // «Preguntar al equipo» empieza el mensaje con el minuto que se está viendo.
    root.addEventListener('click', (event) => {
        const ask = event.target.closest('.aula-ask');
        if (ask) ask.dataset.chatDraft = player.currentTime >= 1 ? tr(`En el minuto ${clock(player.currentTime)} del video: `, `At ${clock(player.currentTime)} of the video: `) : '';
    }, true);
    // En el celular, «Ver el minuto» y la transcripción dejan el video fijo arriba (css/celular-aula.css) en vez de llevar la página
    // hasta él: así no se pierde lo que se estaba leyendo.
    root.addEventListener('click', (event) => { if (isPhone() && event.target.closest('[data-minute], [data-line]')) Object.assign(root.querySelector('.aula-stage').dataset, { started: 'true', playing: 'true' }); }, true);

    // ── Escribir detiene el video; al guardar sigue, si venía andando ──
    let carryOn = false;
    const holdVideo = () => { if (!player.paused) { player.pause(); carryOn = true; } };
    const followVideo = () => { if (carryOn) { carryOn = false; player.play().catch(() => {}); } };
    player.addEventListener('play', () => { carryOn = false; });

    // ── Nota rápida ──
    const quick = $('aula-quick');
    const quickText = $('quick-text');
    function openQuick() {
        holdVideo();
        quick.hidden = false;
        $('quick-time').textContent = clock(player.currentTime);
        // En el celular, con el video fijo arriba, la nota quedaría detrás de él.
        if (quick.getBoundingClientRect().top < root.querySelector('.aula-stage').getBoundingClientRect().bottom - 1) scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
        quickText.focus({ preventScroll: true });
    }
    function closeQuick() {
        quick.hidden = true;
        quickText.value = '';
        $('ws-note-at').focus({ preventScroll: true });
        followVideo();
    }
    quick.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!quickText.value.trim()) { quickText.focus(); return; }
        save(quickText.value);
        closeQuick();
    });
    quick.querySelector('[data-quick-cancel]').addEventListener('click', closeQuick);
    quick.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); closeQuick(); } });
    player.addEventListener('seeked', () => { if (player.isConnected) $('quick-time').textContent = clock(player.currentTime); });

    const text = $('mark-text');
    text.addEventListener('focus', holdVideo);
    text.addEventListener('input', holdVideo);
    text.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); text.value = ''; $('ws-note-at').focus({ preventScroll: true }); followVideo(); } });
    $('mark-form').addEventListener('submit', (event) => {
        event.preventDefault();
        if (!text.value.trim()) { text.focus(); text.setAttribute('aria-invalid', 'true'); return; }
        text.removeAttribute('aria-invalid');
        save(text.value);
        text.value = '';
        text.focus({ preventScroll: true });
        followVideo();
    });
    // Con el panel a la vista se escribe ahí; si no, sobre los controles del video.
    root.note = () => {
        if (sideBySide.matches && root.dataset.theater !== 'true' && !document.fullscreenElement) { pickTab('notes'); text.focus({ preventScroll: true }); } else openQuick();
    };
    $('ws-note-at').addEventListener('click', () => root.note());

    // ── Solo el video y mis notas ──
    const theater = $('ws-theater');
    root.theater = () => {
        if (!sideBySide.matches) return;
        const on = root.dataset.theater !== 'true';
        root.dataset.theater = String(on);
        savePrefs({ theater: on || undefined });
        theater.setAttribute('aria-pressed', String(on));
        theater.setAttribute('aria-label', theaterName(on));
        if (!on) quick.hidden = true;
    };
    theater.addEventListener('click', () => root.theater());

    // ── Pantalla completa ── El iPhone solo la da al video, con sus propios controles.
    $('ws-full').addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if ($('aula-player').requestFullscreen) $('aula-player').requestFullscreen().catch(() => {});
        else player.webkitEnterFullscreen?.();
    });

    // ── Diez segundos ──
    for (const button of root.querySelectorAll('[data-skip]')) button.addEventListener('click', () => { player.currentTime = Math.min(Math.max(player.currentTime + Number(button.dataset.skip), 0), player.duration || 0); });

    // ── Las notas en la barra ── Son solo dibujo: la barra se sigue arrastrando igual y el lector de pantalla tiene la lista.
    const seek = $('ws-seek');
    const dots = root.querySelector('.aula-dots');
    const peek = root.querySelector('.aula-peek');
    let marks = [];
    // El círculo de la barra mide 0,75rem: su centro no llega a los bordes.
    const place = (time) => `calc(0.375rem + (100% - 0.75rem) * ${player.duration ? Math.min(time / player.duration, 1) : 0})`;
    root.repaintMarks = () => {
        marks = readMarks().filter((mark) => mark.course === course.id && mark.lesson === index);
        dots.innerHTML = player.duration ? marks.map((mark) => `<i style="left:${place(mark.time)}"></i>`).join('') : '';
    };
    player.addEventListener('loadedmetadata', root.repaintMarks);
    root.repaintMarks();
    const timeAt = (event) => { const box = seek.getBoundingClientRect(); const thumb = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.75; return Math.min(Math.max((event.clientX - box.left - thumb / 2) / (box.width - thumb), 0), 1) * (player.duration || 0); };
    // La nota más cercana al cursor, a menos de 9 px.
    const near = (event) => {
        const width = seek.getBoundingClientRect().width;
        const at = timeAt(event);
        return marks.map((mark) => [mark, (Math.abs(mark.time - at) / (player.duration || 1)) * width]).filter(([, far]) => far < 9).sort((a, b) => a[1] - b[1])[0]?.[0];
    };
    seek.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse' || !player.duration) return;
        const mark = near(event);
        peek.hidden = false;
        peek.style.left = place(mark ? mark.time : timeAt(event));
        peek.innerHTML = `<strong>${clock(mark ? mark.time : timeAt(event))}</strong>${mark ? `<span>${esc(mark.text)}</span>` : ''}`;
    });
    seek.addEventListener('pointerleave', () => { peek.hidden = true; });
    // Un clic sobre un punto cae en el minuto exacto de la nota.
    seek.addEventListener('click', (event) => { const mark = event.pointerType === 'mouse' && near(event); if (mark) player.currentTime = mark.time; });
}

export const theaterName = (on) => (on ? tr('Volver a mostrar el temario', 'Show the outline again') : tr('Solo el video y mis notas', 'Video and notes only'));

// La nota recién guardada se resalta un momento y se dice en voz alta, en lugar de un aviso encima del aula.
export function showSaved(mark) {
    const row = document.querySelector(`#mark-list [data-mark="${CSS.escape(mark.id)}"]`);
    if (row) { row.dataset.fresh = 'true'; row.scrollIntoView({ block: 'nearest' }); setTimeout(() => { delete row.dataset.fresh; }, 2400); }
    const live = $('aula-live');
    if (live) live.textContent = `${tr('Nota guardada en', 'Note saved at')} ${clock(mark.time)}`;
}

// ---------- Corregir una nota ---------- en el aula y en «Mis notas»: Enter guarda, Escape la deja como estaba.
export function setupMarkEditing({ changed }) {
    const finish = (row, { focus = true } = {}) => {
        row.querySelector('.mark-edit')?.remove();
        row.classList.remove('is-editing');
        if (focus) row.querySelector('[data-edit-mark]')?.focus({ preventScroll: true });
    };
    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-edit-mark], [data-mark-cancel]');
        if (!button) return;
        const row = button.closest('.mark-item');
        if ('markCancel' in button.dataset || row.classList.contains('is-editing')) { finish(row); return; }
        for (const other of document.querySelectorAll('.mark-item.is-editing')) finish(other, { focus: false });
        const mark = readMarks().find((entry) => entry.id === button.dataset.editMark);
        if (!mark) return;
        row.classList.add('is-editing');
        row.querySelector('.mark-text').insertAdjacentHTML('afterend', `<form class="mark-edit"><label class="sr-only" for="mark-edit-text">${tr('Corregir la nota del minuto', 'Edit the note at')} ${clock(mark.time)}</label>
            <input id="mark-edit-text" type="text" maxlength="280" autocomplete="off" enterkeyhint="done" value="${esc(mark.text)}"><button class="aula-save" type="submit">${tr('Guardar', 'Save')}</button><button class="mark-edit-cancel" type="button" data-mark-cancel>${tr('Cancelar', 'Cancel')}</button></form>`);
        const input = row.querySelector('input');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    });
    document.addEventListener('keydown', (event) => { const form = event.key === 'Escape' && event.target.closest?.('.mark-edit'); if (form) { event.preventDefault(); finish(form.closest('.mark-item')); } });
    document.addEventListener('submit', (event) => {
        if (!event.target.matches('.mark-edit')) return;
        event.preventDefault();
        const row = event.target.closest('.mark-item');
        const input = row.querySelector('input');
        const text = input.value.trim();
        if (!text) { input.focus(); return; }
        updateMark(row.dataset.mark, text);
        // Lo último del texto es la nota; antes puede ir el nombre de la clase («Mis notas»).
        row.querySelector('.mark-text').lastChild.textContent = text;
        finish(row);
        changed();
    });
}
