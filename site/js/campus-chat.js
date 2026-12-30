// Chat del campus con el equipo de Solara: el botón flotante con su ventana y la sección #chat. Hay una sola conversación
// en la página: es la misma pieza, que pasa de la ventana a la sección, así no se pierde nada de lo escrito.
// La conversación y su ritmo están en campus-chat-store.js, y el HTML, en campus-chat-view.js.
import { campusRead } from './addresses.js';
import { backend, account } from './data.js';
import { tr, esc, getSession, onLanguage } from './ui.js';
import { openHelp } from './help-chat.js';
import { popsUp } from './campus-popups.js';
import { initials } from './profile.js';
import { isPhone } from './campus-celular.js';
import { LIMIT, chat, connect, load, loadOlder, plan, typed, send, sendFile, retry, discard, saveDraft, restoreDraft, watchDemo } from './campus-chat-store.js';
import { FILE_EXTENSIONS, PROBLEMS, fileProblem } from './coursework-rules.js';
import { setupQuick } from './campus-quick.js';
import { hostOf, hostTitle, icon, topics, topicPills, page, pieces, stateText, stateStart, demoNote, emptyBox, failedBox, staffBox, loadingBox, readContext, sameContext, contextLabel } from './campus-chat-view.js';

const NEAR = 60; // a esta distancia del final se cuenta como leyendo lo último
let tools = null;
let box = null; // la conversación
let panel = null; // la ventana que la muestra
let launcher = null;
let opener = null; // a dónde vuelve el foco al cerrar
let missed = 0; // mensajes que llegaron mientras se leía más arriba
let dismissed = null; // tema que la persona quitó o ya envió: no se vuelve a poner solo
let appliedHash = '';
let quick = null; // «Preguntas rápidas» (campus-quick.js)
let place = null; // por dónde iba quien lee mensajes de más arriba (null: abajo, en lo último)
const el = (name) => box.querySelector(`[data-chat="${name}"]`);

const slot = () => document.getElementById('chat-slot');
const inSection = () => Boolean(slot());
const isOpen = () => Boolean(box) && (inSection() ? slot().contains(box) : !panel.hidden);
const atEnd = () => { const log = el('log'); return log.scrollHeight - log.scrollTop - log.clientHeight < NEAR; };

export const chatView = page;

export function setupChat(campusTools) {
    tools = campusTools;
    if (!getSession()) return;
    build();
    connect(draw, () => ({ open: isOpen(), reading: isOpen() && atEnd() }));
    restoreDraft();
    watchDemo();
    document.body.classList.add('has-chat');
    onLanguage(() => { texts(); draw({ first: true }); });
    let seen = account.chatUnread;
    addEventListener('solara:chat', () => {
        if (account.chatUnread > seen && !isOpen() && popsUp('equipo')) announce(account.chatUnread);
        seen = account.chatUnread;
        count();
    });
    addEventListener('hashchange', () => {
        // Un enlace de la hoja del celular lleva a otra sección: la hoja se quita para verla.
        if (panel.classList.contains('is-sheet')) setOpen(false, { focus: false });
        // La sección se dibuja con el mismo aviso; después se sabe en qué clase o curso está.
        setTimeout(() => { if (!inSection()) { appliedHash = ''; if (isOpen()) suggest(); } }, 80);
    });
}

// Después de dibujar la sección #chat, la conversación pasa a su lugar. También sirve para enlaces que dicen de qué se
// pregunta: #chat/course/<id>, #chat/lesson/<id>/<n> y #chat/order/<id>.
export function chatReady(route) {
    if (!box) return;
    const wanted = inPanel() && !panel.hidden && panel.contains(document.activeElement);
    if (!panel.hidden) setOpen(false, { focus: false });
    // La misma sección se puede volver a dibujar (llegó algo de la cuenta): quien leía más arriba sigue ahí.
    const again = location.hash === appliedHash;
    const from = again ? place : null;
    move(slot());
    let asked = null;
    if (!again) {
        appliedHash = location.hash;
        const [kind, id, lesson] = route.rest ?? [];
        asked = id && readContext({ curso: `course:${id}`, clase: `lesson:${id}:${lesson}`, pedido: `order:${id}` }[kind] ?? '');
        if (asked) setContext(asked);
    }
    begin(from);
    // El campus deja el foco en el título; si se venía escribiendo o el enlace trae el tema, sigue en el cuadro de texto.
    if (wanted || asked) setTimeout(() => el('text').focus({ preventScroll: true }), 0);
}

// Abre el chat desde cualquier botón del campus. `context`: «course:<id>», «lesson:<id>:<n>», «order:<id>» o el objeto.
// `draft`: cómo empieza el mensaje («At 0:34 of the video: »). Solo se pone con el cuadro vacío, y se quita si no se siguió escribiendo.
let started = '';
export function openChat({ context = null, draft = '' } = {}) {
    if (!box) return;
    const about = context && readContext(context);
    if (about) setContext(about);
    if (!chat.draft.trim() || (started && chat.draft.trim() === started.trim())) {
        if (draft || chat.draft) { chat.draft = draft; saveDraft(); el('text').value = draft; measure(); }
        started = draft;
    }
    if (inSection()) el('text').focus(); else setOpen(true, { suggested: !about });
}
document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-chat-toggle]');
    if (toggle && box) { if (panel.hidden) openChat(); else setOpen(false); return; }
    const button = event.target.closest('[data-open-chat]');
    if (!button || !box) return;
    event.preventDefault();
    button.closest('.toast-stack > *')?.closeToast?.();
    openChat({ context: button.dataset.openChat || null, draft: button.dataset.chatDraft ?? '' });
});

// ── Armado ─────────────────────────────────────────────────────────────────────────────────
function build() {
    box = document.createElement('div');
    box.className = 'chat-box';
    box.innerHTML = `
        <header class="chat-head">
            <span class="chat-mark" aria-hidden="true"><img src="./media/solara-flor.png" alt="" width="28" height="28"><span class="solo-celular" data-chat="initials"></span></span>
            <div class="chat-who"><h2 id="chat-title"></h2><p class="chat-state" data-chat="state" role="status"></p><p class="chat-now solo-celular" data-chat="now" role="status"></p></div>
            <a class="chat-call-pill solo-celular" href="#chat/call" data-chat-call>${icon('phone')}<span></span></a>
            <a class="chat-tool" data-chat="expand" href="#chat">${icon('expand')}</a>
            <button class="chat-tool" data-chat="close" type="button">${icon('close')}</button>
        </header>
        <p class="chat-strip" data-chat="strip" hidden></p>
        <div class="chat-middle">
            <div class="chat-log" data-chat="log" role="log" aria-live="off" tabindex="0">
                <button class="chat-older" type="button" data-chat="older" hidden></button>
                <div data-chat="note"></div>
                <ol class="chat-list" data-chat="list"></ol>
            </div>
            <button class="chat-jump" type="button" data-chat="jump" hidden></button>
        </div>
        <p class="chat-typing" data-chat="typing" role="status"></p>
        <form class="chat-form" data-chat="form" novalidate>
            <div class="chat-pills solo-celular" role="group" data-chat="pills"></div>
            <p class="chat-chip" data-chat="chip" hidden><span data-chat="about"></span><button type="button" data-chat="unchip">${icon('close')}</button></p>
            <div class="chat-field">
                <label class="sr-only" for="chat-text" data-chat="label"></label>
                <textarea id="chat-text" data-chat="text" rows="1" enterkeyhint="send" aria-describedby="chat-hint chat-count" aria-controls="chat-quick-list" aria-haspopup="listbox" aria-autocomplete="list"></textarea>
                <div class="chat-field-row"><button class="chat-quick" type="button" data-chat="quick" aria-haspopup="listbox" aria-expanded="false" aria-controls="chat-quick-list">${icon('bolt')}<span></span>${icon('up')}</button>
                    <label class="chat-clip" data-chat="clip">${icon('clip')}<input class="sr-only" type="file" data-chat="file" accept="${FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')}"></label>
                    <button class="chat-send" type="submit" data-chat="send">${icon('send')}</button></div>
                <ul class="chat-quick-list" id="chat-quick-list" role="listbox" data-chat="topics" hidden></ul>
                <span class="sr-only" role="status" data-chat="found"></span>
            </div>
            <div class="chat-foot"><span id="chat-hint" class="chat-hint" data-chat="hint"></span><span id="chat-count" class="chat-letters" data-chat="count" role="status"></span>
                <a class="chat-link chat-call" href="#chat/call" data-chat="call"></a><button type="button" class="chat-link" data-chat-form data-chat="feedback"></button></div>
        </form>`;
    panel = document.createElement('div');
    panel.className = 'chat-panel';
    panel.id = 'chat-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'chat-title');
    panel.hidden = true;
    panel.append(box);
    launcher = document.createElement('button');
    launcher.className = 'chat-launcher';
    launcher.type = 'button';
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-controls', 'chat-panel');
    launcher.innerHTML = `<span class="chat-launcher-icon">${icon('chat')}</span><span class="chat-launcher-text">Chat</span><span class="chat-badge" aria-hidden="true" hidden></span>`;
    document.body.append(panel, launcher);

    launcher.addEventListener('click', () => (panel.hidden ? openChat() : setOpen(false)));
    // Al bajar por la página queda solo el ícono, para tapar lo menos posible de lo que se lee. En el celular se quita al bajar
    // y vuelve al subir o al llegar al final (css/campus-inicio.css); con mensajes sin leer se queda.
    let before = scrollY;
    const shrink = () => {
        launcher.classList.toggle('is-down', scrollY > 240);
        const end = innerHeight + scrollY > document.documentElement.scrollHeight - 160;
        if (Math.abs(scrollY - before) < 12 && !end) return;
        launcher.classList.toggle('is-away', scrollY > before && scrollY > 120 && !end && panel.hidden);
        before = scrollY;
    };
    addEventListener('scroll', shrink, { passive: true });
    addEventListener('hashchange', () => launcher.classList.remove('is-away'));
    shrink();
    el('close').addEventListener('click', () => setOpen(false));
    el('older').addEventListener('click', loadOlder);
    el('jump').addEventListener('click', () => { toEnd(); el('text').focus({ preventScroll: true }); });
    el('send').addEventListener('pointerdown', (event) => event.preventDefault()); // al enviar con el dedo, el teclado no se cierra y se vuelve a abrir
    el('unchip').addEventListener('click', () => { dismissed = chat.context; setContext(null); el('text').focus(); });
    el('file').addEventListener('change', (event) => attach(event.currentTarget));
    el('form').addEventListener('submit', (event) => { event.preventDefault(); submit(); });
    quick = setupQuick({ text: el('text'), button: el('quick'), list: el('topics'), status: el('found'), choose: startWith });
    el('text').addEventListener('input', () => { chat.draft = el('text').value; saveDraft(); measure(); typed(); });
    el('text').addEventListener('keydown', (event) => {
        // Enter envía y Mayús + Enter baja de línea. Al elegir una palabra del teclado (acentos, otros idiomas) no se envía.
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        submit();
    });
    let near = true;
    let height = 0;
    el('log').addEventListener('scroll', () => {
        // Se movió porque cambió el alto, no porque la persona subiera: lo acomoda el ResizeObserver de abajo.
        if (el('log').clientHeight !== height) return;
        if (el('log').scrollTop < 40 && chat.more && isOpen()) loadOlder();
        const now = atEnd();
        if (isOpen()) place = now ? null : el('log').scrollTop;
        // Llegó al final: lo nuevo ya se vio y se avisa enseguida.
        if (now && !near) { missed = 0; jump(); if (account.chatUnread) plan(300); }
        near = now;
    }, { passive: true });
    // Al crecer el cuadro de texto o abrirse el teclado del celular, lo último sigue a la vista.
    new ResizeObserver(() => { height = el('log').clientHeight; if (place === null && isOpen()) toEnd(); }).observe(el('log'));
    box.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (button?.dataset.chatRetry) retry(button.dataset.chatRetry);
        else if (button?.dataset.chatDiscard) { discard(button.dataset.chatDiscard); el('text').focus(); } else if (button?.hasAttribute('data-chat-reload')) load();
    });
    document.addEventListener('click', (event) => {
        const topic = event.target.closest('[data-chat-topic]')?.dataset.chatTopic;
        if (topic) startWith(topic);
        if (event.target.closest('[data-chat-form]')) openForm(event.target.closest('[data-chat-form]'));
    });
    panel.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
        // Los atajos del aula (M, K, P…) no son para quien está en el chat.
        event.stopPropagation();
    });
    addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('scroll', fit);
    // El formulario «Escríbenos» se abre en la misma esquina: si se abre, la ventana del chat se cierra.
    const help = document.getElementById('solara-help-panel');
    if (help) new MutationObserver(() => { if (help.hidden) return; if (panel.hidden) fit(); else setOpen(false, { focus: false }); }).observe(help, { attributes: true, attributeFilter: ['hidden'] });
}

function texts() {
    const name = (node, text) => { node.setAttribute('aria-label', text); node.title = text; };
    name(el('expand'), tr('Abrir en grande', 'Open full view'));
    name(el('close'), tr('Cerrar el chat', 'Close chat'));
    name(el('unchip'), tr('Quitar el tema', 'Remove the topic'));
    name(el('send'), tr('Enviar mensaje', 'Send message'));
    el('clip').title = tr('Adjuntar un archivo (hasta 20 MB)', 'Attach a file (up to 20 MB)');
    el('file').setAttribute('aria-label', el('clip').title);
    el('log').setAttribute('aria-label', tr('Mensajes', 'Messages'));
    el('label').textContent = tr('Tu mensaje', 'Your message');
    el('text').placeholder = tr('Escribe tu mensaje…', 'Write your message…');
    el('hint').textContent = tr('Enter envía · Mayús + Enter baja de línea', 'Enter sends · Shift + Enter adds a line');
    quick.texts();
    el('pills').setAttribute('aria-label', tr('Preguntas rápidas', 'Quick questions'));
    el('pills').innerHTML = topicPills();
    el('feedback').textContent = tr('Enviar un comentario o una queja', 'Send a comment or a complaint');
    count();
}

// Con quién se habla. Se revisa en cada dibujo: cambia al pasar del campus personal al de una organización.
function host() {
    const title = box.querySelector('#chat-title');
    const html = hostTitle(chat);
    if (title.dataset.html !== html) { title.dataset.html = html; title.innerHTML = html; }
    el('initials').textContent = initials(hostOf(chat.advisor).name);
}

// ── Dibujar ────────────────────────────────────────────────────────────────────────────────
// Cambia solo lo que cambió. `first`: se acaba de cargar; `older`: llegaron mensajes de antes; `mine`: escribió la
// persona; `arrived`: cuántos escribió el equipo.
function draw({ first = false, older = false, mine = false, arrived = 0 } = {}) {
    host();
    const log = el('log');
    const follow = first || mine || atEnd();
    const heightBefore = log.scrollHeight;
    // Un lector de pantalla solo debe leer lo que llega ahora, no toda la conversación al abrir ni la parte vieja.
    if (first || older) quiet();
    const ready = chat.phase === 'ready' && !chat.staff;
    const list = ready || chat.pending.length ? pieces(chat, owned()) : [];
    const note = chat.staff ? 'staff' : chat.phase === 'failed' ? 'failed' : chat.phase !== 'ready' ? 'loading' : list.length ? '' : 'empty';
    const html = { staff: staffBox, failed: () => failedBox(chat), loading: loadingBox, empty: emptyBox, '': () => '' }[note]();
    if (el('note').dataset.html !== html) { el('note').dataset.html = html; el('note').innerHTML = html; }
    patch(el('list'), chat.phase === 'failed' ? [] : list);
    el('older').hidden = !ready || !chat.more;
    el('older').textContent = chat.loadingOlder ? tr('Cargando…', 'Loading…') : tr('Ver mensajes anteriores', 'Show earlier messages');
    el('form').hidden = chat.staff;
    box.dataset.empty = String(!list.length);

    const state = el('state');
    const said = stateText(chat);
    if (state.textContent !== said) state.textContent = said;
    state.dataset.online = String(chat.phase === 'ready' && chat.online && !chat.staff);
    state.hidden = chat.staff || !said;
    const now = state.hidden ? '' : stateStart(said);
    if (el('now').textContent !== now) el('now').textContent = now;
    const strip = el('strip');
    strip.hidden = chat.staff || (backend && !(ready && chat.problem));
    strip.classList.toggle('is-problem', Boolean(ready && chat.problem));
    strip.innerHTML = ready && chat.problem ? esc(chat.problem) : backend ? '' : demoNote();
    const typing = ready && chat.typing ? tr('El equipo está escribiendo…', 'The team is typing…') : '';
    if (el('typing').textContent !== typing) el('typing').textContent = typing;

    if (older) log.scrollTop += log.scrollHeight - heightBefore;
    else if (follow) toEnd();
    else if (arrived) missed += arrived;
    jump();
    if (el('text').value !== chat.draft) el('text').value = chat.draft;
    chip();
    measure();
}
const owned = () => { let mine = null; return (id) => (mine ??= new Set(tools.items().map((item) => item.id))).has(id); };

function patch(list, wanted) {
    const nodes = new Map([...list.children].map((node) => [node.dataset.key, node]));
    let next = list.firstElementChild;
    for (const { key, className, main, meta = '' } of wanted) {
        let node = nodes.get(key);
        nodes.delete(key);
        if (!node) {
            node = document.createElement('li');
            node.dataset.key = key;
            node.innerHTML = '<div class="chat-main"></div><div class="chat-meta"></div>';
        }
        if (node.className !== className) node.className = className;
        for (const [part, html] of [[node.firstElementChild, main], [node.lastElementChild, meta]]) {
            if (part.source !== html) { part.source = html; part.innerHTML = html; }
        }
        if (node === next) next = next.nextElementSibling; else list.insertBefore(node, next);
    }
    for (const node of nodes.values()) node.remove();
}

let quietTimer = 0;
function quiet() {
    el('log').setAttribute('aria-live', 'off');
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => el('log').setAttribute('aria-live', 'polite'), 600);
}
// Sin mensajes no hay final: la bienvenida se ve desde arriba.
function toEnd() { const log = el('log'); log.scrollTop = el('list').children.length ? log.scrollHeight : 0; place = null; missed = 0; jump(); }
function jump() {
    el('jump').hidden = !missed;
    if (missed) el('jump').innerHTML = `${icon('down')}<span>${missed === 1 ? tr('1 mensaje nuevo', '1 new message') : tr(`${missed} mensajes nuevos`, `${missed} new messages`)}</span>`;
}

// Alto del cuadro de texto (crece con lo escrito), letras que quedan y si se puede enviar.
function measure() {
    const text = el('text');
    const length = chat.draft.trim().length;
    // Para medirlo, el cuadro se encoge un instante y la conversación se corre: después vuelve a donde estaba.
    const from = el('log').scrollTop;
    text.style.height = 'auto';
    if (text.scrollHeight) text.style.height = `${text.scrollHeight + 2}px`;
    el('log').scrollTop = from;
    const over = length - LIMIT;
    el('count').textContent = over > 0 ? tr(`Te pasaste por ${over} ${over === 1 ? 'letra' : 'letras'}`, `${over} ${over === 1 ? 'character' : 'characters'} over the limit`) : length > LIMIT - 200 ? `${length}/${LIMIT}` : '';
    el('count').dataset.over = String(over > 0);
    el('send').disabled = !length || over > 0;
}

function chip() {
    el('chip').hidden = !chat.context;
    if (chat.context) el('about').innerHTML = `${tr('Sobre:', 'About:')} <strong>${esc(contextLabel(chat.context))}</strong>`;
}
function setContext(context) { chat.context = context; saveDraft(); chip(); }

// Si se abre desde una clase o la ficha de un curso, la pregunta empieza con ese tema (se puede quitar).
function suggest() {
    const aula = document.querySelector('.workspace.aula');
    const [view, id] = decodeURIComponent(campusRead(location.hash).slice(1)).split('/');
    const here = readContext(aula ? `lesson:${aula.dataset.course}:${Number(aula.dataset.lesson) + 1}` : ['catalogo', 'curso'].includes(view) && id ? `course:${id}` : '');
    if (chat.draft.trim() || (here && sameContext(here, dismissed))) return;
    setContext(here);
}

// `replace`: lo escrito era solo la palabra con la que se buscó el tema.
function startWith(id, { replace = false } = {}) {
    const list = topics();
    const { start } = list.find((topic) => topic.id === id);
    // Lo escrito se conserva: solo se cambia el comienzo que haya puesto otro tema.
    const before = list.find((topic) => chat.draft.startsWith(topic.start.trimEnd()));
    const rest = replace ? '' : (before ? chat.draft.slice(before.start.trimEnd().length) : chat.draft).trimStart();
    chat.draft = start + rest;
    saveDraft();
    const text = el('text');
    text.value = chat.draft;
    measure();
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
}

// Un archivo sale apenas se elige.
function attach(input) {
    const [file] = input.files;
    input.value = '';
    if (!file || chat.staff) return;
    const problem = fileProblem(file, { file_types: [] });
    if (problem) { tools.toast(tr(...PROBLEMS[problem])); return; }
    sendFile(file);
}

function submit() {
    const body = chat.draft.trim();
    if (!body || body.length > LIMIT || chat.staff) return;
    const { context } = chat;
    quick.close();
    chat.draft = '';
    chat.context = null;
    if (context) dismissed = context;
    send(body, context);
    el('text').focus({ preventScroll: true });
}

// ── Abrir y cerrar ─────────────────────────────────────────────────────────────────────────
const inPanel = () => panel.contains(box);
function move(parent) {
    if (box.parentElement === parent) return;
    quiet();
    parent.append(box);
}
function begin(from = null) {
    if (chat.phase === 'idle' || chat.phase === 'failed') load(); else plan(0);
    draw({ first: true });
    if (from !== null) el('log').scrollTop = from;
}

// En el aula el botón flotante caía sobre el temario o la guía: ahí va en la barra de la clase, junto a la campana (campus-aula.css
// esconde el flotante). El botón a la vista es a donde vuelve el foco.
export const chatButton = () => `<button class="campus-bell aula-chat" type="button" data-chat-toggle aria-expanded="${Boolean(panel) && !panel.hidden}" aria-controls="chat-panel" aria-label="${chatName()}">${icon('chat')}<span class="inbox-count" data-chat-count aria-hidden="true"${account.chatUnread ? '' : ' hidden'}>${account.chatUnread > 9 ? '9+' : account.chatUnread || 0}</span></button>`;
// En el celular el chat está en la barra de abajo.
const shownButton = () => [launcher, document.querySelector('[data-chat-toggle]'), document.getElementById('campus-tab-chat')].find((node) => node?.getClientRects().length) ?? document.querySelector('[data-chat-toggle]') ?? launcher;

function setOpen(open, { focus = true, suggested = false } = {}) {
    if (!open) quick.close();
    if (open === !panel.hidden) { if (open && focus) el('text').focus(); return; }
    const had = panel.contains(document.activeElement);
    if (open) {
        opener = document.activeElement;
        // La campana usa el mismo lado de la pantalla: una ventana a la vez.
        document.querySelector('dialog.campus-inbox[open]')?.close();
        move(panel);
    }
    panel.hidden = !open;
    for (const button of [launcher, ...document.querySelectorAll('[data-chat-toggle]')]) button.setAttribute('aria-expanded', String(open));
    fit();
    count();
    if (open) {
        if (suggested) suggest();
        begin();
        if (focus) (chat.staff ? el('close') : el('text')).focus({ preventScroll: true });
    } else if (focus && (had || document.activeElement === document.body)) {
        const back = opener?.isConnected && opener !== document.body && opener.getClientRects().length ? opener : shownButton();
        back.focus({ preventScroll: true });
    }
}

// En computadora la ventana cabe entre la barra de arriba y el botón. En un celular, o si con la letra grande no hay
// lugar, ocupa toda la pantalla y lo de atrás queda fuera del teclado.
function fit() {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const bar = [...document.querySelectorAll('.campus-top, .aula-bar')].find((node) => node.getClientRects().length);
    const top = Math.max(0, bar?.getBoundingClientRect().bottom ?? 0);
    const free = innerHeight - top - launcher.offsetHeight;
    const sheet = innerWidth < Math.max(641, 28 * rem) || free < 22 * rem;
    panel.classList.toggle('is-sheet', sheet);
    document.documentElement.style.setProperty('--chat-top', `${Math.round(top)}px`);
    // Con el teclado del celular abierto, la hoja usa solo lo que se ve.
    const view = window.visualViewport;
    const section = slot();
    for (const node of [panel, section]) {
        node?.style.setProperty('--chat-view', `${Math.round(view?.height ?? innerHeight)}px`);
        node?.style.setProperty('--chat-shift', `${Math.round(view?.offsetTop ?? 0)}px`);
    }
    // Y en la sección #chat, mientras se escribe, la conversación se queda con todo lo que se ve; al cerrar el teclado vuelve a su lugar.
    const keyboard = isPhone() && Boolean(view) && innerHeight - view.height * view.scale > 120;
    panel.classList.toggle('has-keyboard', keyboard);
    if (section) {
        const before = section.classList.contains('has-keyboard');
        const now = keyboard && (before || section.contains(document.activeElement));
        section.classList.toggle('has-keyboard', now);
        if (before && !now) scrollTo({ top: 0 });
    }
    const covers = sheet && !panel.hidden;
    if (covers) panel.setAttribute('aria-modal', 'true'); else panel.removeAttribute('aria-modal');
    document.documentElement.classList.toggle('has-chat-sheet', covers);
    for (const node of document.body.children) {
        if (node === panel || node.matches('script, style, dialog, .toast-stack')) continue;
        if (covers && !node.inert) { node.inert = true; node.dataset.chatInert = ''; } else if (!covers && 'chatInert' in node.dataset) { node.inert = false; delete node.dataset.chatInert; }
    }
    if (!panel.hidden) measure();
}

// Número sin leer en el botón, y en su nombre para quien no lo ve.
function chatName() {
    const total = account.chatUnread;
    const unread = total === 1 ? tr('1 mensaje sin leer', '1 unread message') : tr(`${total} mensajes sin leer`, `${total} unread messages`);
    return `${!panel || panel.hidden ? tr('Chat con el equipo', 'Chat with the team') : tr('Cerrar el chat', 'Close chat')}${total ? `, ${unread}` : ''}`;
}
function count() {
    const total = account.chatUnread;
    const badge = launcher.querySelector('.chat-badge');
    badge.hidden = !total;
    badge.textContent = !total ? '' : total > 9 ? '9+' : String(total);
    for (const button of [launcher, ...document.querySelectorAll('[data-chat-toggle]')]) button.setAttribute('aria-label', chatName());
}

function announce(total) {
    tools.toast(`${total === 1 ? tr('Tienes un mensaje sin leer en el chat.', 'You have an unread chat message.') : tr(`Tienes ${total} mensajes sin leer en el chat.`, `You have ${total} unread chat messages.`)} <button type="button" class="chat-toast-open" data-open-chat>${tr('Abrir el chat', 'Open chat')}</button>`,
        { tone: 'bell', key: 'chat', title: tr('El equipo te respondió', 'The team replied to you'), seconds: 12 });
}

// El formulario de siempre (help-chat.js). Al cerrarlo, el foco vuelve a donde se abrió.
function openForm(from) {
    const help = document.getElementById('solara-help-panel');
    const back = panel.contains(from) ? shownButton() : from;
    setOpen(false, { focus: false });
    openHelp();
    const watch = new MutationObserver(() => {
        if (!help.hidden) return;
        watch.disconnect();
        const lost = document.activeElement === document.body || help.contains(document.activeElement) || !document.activeElement?.getClientRects().length;
        if (lost) back.focus();
    });
    watch.observe(help, { attributes: true, attributeFilter: ['hidden'] });
}
