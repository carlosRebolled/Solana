// Chat del campus: funciones que devuelven el HTML de cada pieza. Todo texto de personas pasa por `esc`.
import { ADVISORS, CHAT_HOST } from './chat-host.js';
import { directs } from './campus-space.js';
import { fileSize } from './lesson-content.js';
import { backend, account, findCourse } from './data.js';
import { tr, esc, t, courseText } from './ui.js';

const ICONS = {
    chat: '<path d="M4 5.5h16v11H11l-4.5 3.5v-3.5H4Z"/><path d="M8 9.5h8M8 12.8h5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    clip: '<path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6"/>',
    send: '<path d="M4.5 12 20 4.5 15 20l-3.4-6.4Z"/><path d="M11.6 13.6 20 4.5"/>',
    form: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4M9 12h6M9 16h4"/>',
    people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 15c1.9.8 3 2.5 3.5 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 21h4"/>',
    book: '<path d="M2 5.5C4.5 4 7.5 4 12 6c4.5-2 7.5-2 10-.5V19c-2.5-1.5-5.5-1.5-10 .5-4.5-2-7.5-2-10-.5Z"/><path d="M12 6v13.5"/>',
    card: '<rect x="2" y="5" width="20" height="14"/><path d="M2 10h20"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    up: '<path d="m6 14.5 6-6 6 6"/>',
    bolt: '<path d="M13 3 5 13.5h6L10.5 21 19 10h-6.2Z"/>',
    more: '<circle cx="12" cy="12" r="9"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4Z"/><path d="M12 10v4.5M12 17h.01"/>',
    phone: '<path d="M7 3.8h2.8l1.5 4.2-2.1 1.7a11.6 11.6 0 0 0 5.1 5.1l1.7-2.1 4.2 1.5V17a2.2 2.2 0 0 1-2.4 2.2A15.6 15.6 0 0 1 4.8 6.2 2.2 2.2 0 0 1 7 3.8Z"/>'
};
export const icon = (name) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

const locale = () => tr('es-CR', 'en-US');
const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const time = (date) => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(date);
const fullDate = (date) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeStyle: 'short' }).format(date);
function dayName(date) {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (dayKey(date) === dayKey(today)) return tr('Hoy', 'Today');
    if (dayKey(date) === dayKey(yesterday)) return tr('Ayer', 'Yesterday');
    return new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) }).format(date);
}

// Texto con sus enlaces. Solo https://, sin usuario en la dirección («https://solara@otro.com») y siempre a la vista completa.
export function linkify(text) {
    return String(text).split(/(https:\/\/[^\s<>"'`]+)/).map((part, index) => {
        if (index % 2 === 0) return esc(part);
        const address = part.replace(/[.,;:!?)\]}»”’…]+$/, '');
        let url = null;
        try { url = new URL(address); } catch { /* no es una dirección: queda como texto */ }
        if (!url || url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return esc(part);
        return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer nofollow">${esc(address)}<span class="sr-only"> ${tr('(se abre en otra pestaña)', '(opens in a new tab)')}</span></a>${esc(part.slice(address.length))}`;
    }).join('');
}

// ── De qué trata una pregunta ──────────────────────────────────────────────────────────────
// Acepta «course:id», «lesson:id:2» y «order:id», o el mismo dato en objeto. null si no es de algo conocido.
export function readContext(value) {
    const [type, id, number] = typeof value === 'string' ? value.split(':') : [value?.type, value?.id, value?.lesson];
    if (!id) return null;
    if (type === 'order') return /^[\w-]{3,60}$/.test(id) ? { type, id, title: id, lesson: null, lessonTitle: null } : null;
    if (!['course', 'lesson'].includes(type)) return null;
    const course = findCourse(id);
    const archived = account.unavailable?.find((entry) => entry.id === id)?.title;
    if (!course && !archived) return null;
    const text = course && courseText(course);
    const title = text ? text.title : t(archived) || archived[0];
    const lesson = Number(number);
    const lessonTitle = type === 'lesson' ? text?.lessons[lesson - 1]?.[0] : null;
    return lessonTitle ? { type, id, title, lesson, lessonTitle } : { type: 'course', id, title, lesson: null, lessonTitle: null };
}
export const sameContext = (a, b) => a?.type === b?.type && a?.id === b?.id && (a?.lesson ?? null) === (b?.lesson ?? null);
export function contextLabel(context) {
    if (context.type === 'order') return `${tr('Pedido', 'Order')} ${context.id}`;
    if (context.type === 'feedback') return tr('tu mensaje del formulario', 'your message from the form');
    // El nombre en el idioma de ahora; si el curso ya no está, el que se guardó.
    const course = findCourse(context.id);
    const title = course ? courseText(course).title : context.title ?? '';
    return context.type === 'lesson' && context.lesson ? `${title} · ${tr('Clase', 'Lesson')} ${context.lesson}` : title;
}
const contextHref = (context, owned) => (context.type === 'order' ? '#billing'
    : context.type === 'feedback' ? '' : !owned(context.id) ? (findCourse(context.id) ? `#catalog/${encodeURIComponent(context.id)}` : '')
        : `#course/${encodeURIComponent(context.id)}${context.type === 'lesson' && context.lesson ? `/${context.lesson}` : ''}`);

// ── Temas rápidos ──────────────────────────────────────────────────────────────────────────
export const topics = () => [
    { id: 'curso', icon: 'book', label: tr('Mi curso o una clase', 'My course or a lesson'), start: tr('Tengo una pregunta sobre mi curso: ', 'I have a question about my course: ') },
    { id: 'pagos', icon: 'card', label: tr('Pagos y facturas', 'Payments and invoices'), start: tr('Tengo una pregunta sobre un pago o una factura: ', 'I have a question about a payment or an invoice: ') },
    { id: 'certificado', icon: 'award', label: tr('Mi certificado', 'My certificate'), start: tr('Tengo una pregunta sobre mi certificado: ', 'I have a question about my certificate: ') },
    { id: 'cuenta', icon: 'person', label: tr('Mi cuenta', 'My account'), start: tr('Necesito ayuda con mi cuenta: ', 'I need help with my account: ') },
    { id: 'otra', icon: 'more', label: tr('Otra cosa', 'Something else'), start: tr('Hola, tengo una consulta: ', 'Hi, I have a question: ') }
];
export const topicList = () => `<ul class="chat-topics">${topics().map((topic) => `<li><button type="button" data-chat-topic="${topic.id}">${icon(topic.icon)}<span>${topic.label}</span></button></li>`).join('')}</ul>`;
// En el celular, los mismos temas en una fila que se desliza encima de donde se escribe; al final, el formulario de comentarios y quejas.
export const topicPills = () => `${topics().map((topic) => `<button type="button" data-chat-topic="${topic.id}">${icon(topic.icon)}<span>${topic.label}</span></button>`).join('')}<button type="button" data-chat-form>${icon('form')}<span>${tr('Comentario o queja', 'Comment or complaint')}</span></button>`;

// ── Quién atiende ──────────────────────────────────────────────────────────────────────────
// Solo en el campus de quien dirige una organización hay asesores por turnos; en los demás, siempre el mismo nombre.
export const hostOf = (advisor) => (directs() && ADVISORS[advisor]) || CHAT_HOST;
const titled = (host, language) => (host.role ? `${host.name}, ${host.role[language]}` : host.name);
// Mientras carga la conversación no se sabe a quién le toca: no se adelanta un nombre que luego cambie.
export const hostTitle = (chat) => {
    if (directs() && chat.phase !== 'ready') return tr('Tu asesor de Solara', 'Your Solara advisor');
    const host = hostOf(chat.advisor);
    return `${esc(host.name)}${host.role ? ` <small>${tr(...host.role)}</small>` : ''}`;
};
const whoReplies = () => {
    if (!directs()) return tr(`Te responde ${titled(CHAT_HOST, 0)}, con el equipo de Solara.`, `${titled(CHAT_HOST, 1)}, and the Solara team reply to you.`);
    const both = (language, and) => Object.values(ADVISORS).map((host) => titled(host, language)).join(and);
    return tr(`Tus asesores son ${both(0, ' y ')}. Se turnan para atenderte.`, `Your advisors are ${both(1, ' and ')}. They take turns helping you.`);
};

// ── Estado del equipo ──────────────────────────────────────────────────────────────────────
// «En línea ahora» solo si el servidor lo dice. Nunca un nombre ni un tiempo inventado.
export function stateText(chat) {
    if (chat.phase !== 'ready') return '';
    if (chat.online) return tr('En línea ahora', 'Online now');
    // En una organización, sin nadie conectado se dice qué esperar. No se afirma que el asesor esté en línea.
    if (directs()) return `${tr('Siempre hay un asesor para tu organización.', 'There’s always an advisor for your organization.')}${backend ? ` ${tr('Escribe cuando quieras: te respondemos aquí y te llega una notificación.', 'Write anytime: we’ll reply here and you’ll get a notification.')}` : ''}`;
    if (!backend) return tr('Ahora no hay nadie conectado.', 'Nobody is online right now.');
    return tr('Ahora no hay nadie conectado. Deja tu mensaje: te respondemos aquí y te llegará una notificación.', 'Nobody is online right now. Leave your message: we’ll reply here and you’ll get a notification.');
}
// En el celular la cabecera y el aviso miden un renglón: va solo el comienzo, y lo demás está en «Qué esperar».
export const stateStart = (text) => text.slice(0, text.indexOf('. ') + 1) || text;
export const responseTime = () => tr('Buscamos responder en dos días hábiles', 'We aim to reply within two business days');
export const demoNote = () => `<span class="solo-amplio">${tr('Demostración: los mensajes se quedan en este navegador y nadie más los recibe. Con el panel de demostración abierto en otra pestaña, se ven en vivo.', 'Demo: messages stay in this browser and nobody else receives them. With the demo admin panel open in another tab, you can see them live.')}</span><span class="solo-celular">${tr('Demostración: los mensajes se quedan en este navegador', 'Demo: messages stay in this browser')}</span>`;

export const emptyBox = () => `<div class="chat-empty">
    <span class="chat-empty-mark" aria-hidden="true">${icon('chat')}</span>
    <h3>${tr('Escríbele al equipo de Solara', 'Write to the Solara team')}</h3>
    <p>${backend ? `${tr('Aquí respondemos tus dudas sobre tus cursos, pagos y cuenta.', 'We answer your questions about your courses, payments and account here.')} ${responseTime()}.`
        : tr('En el campus, aquí responde el equipo de Solara. En esta demostración puedes responder tú desde el panel.', 'In the campus, the Solara team replies here. In this demo you can reply yourself from the admin panel.')}</p>
    <p class="chat-empty-ask">${tr('¿De qué quieres hablar?', 'What is it about?')}</p>
    ${topicList()}
</div>`;
export const failedBox = (chat) => `<div class="chat-empty">
    <span class="chat-empty-mark" aria-hidden="true">${icon('warn')}</span>
    <h3>${tr('No pudimos cargar la conversación', 'We couldn’t load the conversation')}</h3>
    <p>${esc(chat.problem)}</p>
    <button class="btn btn-primary btn-small" type="button" data-chat-reload>${tr('Volver a intentarlo', 'Try again')}</button>
</div>`;
export const staffBox = () => `<div class="chat-empty">
    <span class="chat-empty-mark" aria-hidden="true">${icon('people')}</span>
    <h3>${tr('Eres del equipo: responde desde el panel', 'You’re on the team: reply from the admin panel')}</h3>
    <p>${tr('Este chat es para estudiantes. Sus conversaciones te esperan en el panel.', 'This chat is for students. Their conversations are waiting for you in the admin panel.')}</p>
    <a class="btn btn-primary btn-small" href="./admin.html#/chat">${tr('Abrir el chat del panel', 'Open the admin panel chat')}</a>
</div>`;
export const loadingBox = () => `<div class="chat-loading" role="status"><span class="sr-only">${tr('Cargando la conversación…', 'Loading the conversation…')}</span><span></span><span></span><span></span></div>`;

// ── Mensajes ───────────────────────────────────────────────────────────────────────────────
// Lista de piezas { key, className, main, meta }. Van por separado para cambiar solo lo que cambió: así un lector de
// pantalla lee cada mensaje una vez y no lo repite cuando pasa de «Enviado» a «Visto».
// Un archivo se ve con su nombre y su peso, y se descarga. En la demostración no hay nada que bajar.
function attachment(file) {
    const inside = `${icon('clip')}<span>${esc(file.name)}${file.size ? ` <small>${fileSize(file.size)}</small>` : ''}</span>`;
    return file.id ? `<a class="chat-file" href="./api/chat-files/${encodeURIComponent(file.id)}" download>${inside}</a>` : `<span class="chat-file">${inside}</span>`;
}
export function pieces(chat, owned) {
    const list = [...chat.messages, ...chat.pending.map((item) => ({ ...item, fromTeam: false, pending: true }))];
    const lastMine = list.findLast((message) => !message.fromTeam && !message.pending);
    const result = [];
    let before = null;
    for (const message of list) {
        const date = new Date(message.at);
        const newDay = !before || dayKey(new Date(before.at)) !== dayKey(date);
        if (newDay) result.push({ key: `day-${dayKey(date)}`, className: 'chat-day', main: `<span>${dayName(date)}</span>` });
        const first = newDay || before.fromTeam !== message.fromTeam || before.advisor !== message.advisor || date - new Date(before.at) > 300_000;
        const context = message.context && !(before && before.fromTeam === message.fromTeam && sameContext(before.context, message.context)) ? message.context : null;
        const href = context && contextHref(context, owned);
        const label = context && esc(contextLabel(context));
        const about = context ? `<p class="chat-about">${tr('Sobre:', 'About:')} ${href ? `<a href="${href}">${label}</a>` : label}</p>` : '';
        const state = message.state === 'failed' ? `<span class="chat-failed">${icon('warn')}${tr('No se envió', 'Not sent')}</span> <button type="button" data-chat-retry="${esc(message.clientId)}">${tr('Reintentar', 'Try again')}</button> <button type="button" data-chat-discard="${esc(message.clientId)}">${tr('Descartar', 'Discard')}</button>${message.error ? `<small>${esc(message.error)}</small>` : ''}`
            : message.pending ? tr('Enviando…', 'Sending…')
                : `<time datetime="${esc(message.at)}" title="${esc(fullDate(date))}">${time(date)}</time>${message === lastMine ? ` <span class="chat-receipt">${message.id <= chat.teamReadId ? tr('Visto', 'Seen') : tr('Enviado', 'Sent')}</span>` : ''}`;
        result.push({
            key: message.clientId ?? `m-${message.id}`,
            className: `chat-item${message.fromTeam ? ' is-team' : ' is-mine'}${first ? ' is-first' : ''}${message.state === 'failed' ? ' is-failed' : ''}`,
            main: `${first && message.fromTeam ? `<strong class="chat-name">${esc(hostOf(message.advisor).name)}</strong>` : `<span class="sr-only">${message.fromTeam ? `${esc(hostOf(message.advisor).name)}:` : tr('Tú:', 'You:')} </span>`}<div class="chat-bubble">${about}${message.file ? attachment(message.file) : `<p dir="auto">${linkify(message.body)}</p>`}</div>`,
            meta: state
        });
        before = message;
    }
    if (chat.status === 'closed' && !chat.pending.length) result.push({ key: 'closed', className: 'chat-closed', main: `<p>${tr('El equipo cerró esta conversación. Si necesitas algo más, escribe de nuevo y se vuelve a abrir.', 'The team closed this conversation. If you need anything else, write again and it will reopen.')}</p>` });
    return result;
}

// Sección #chat: la conversación en grande y, al lado, la tarjeta de las llamadas (campus-calls.js) y qué esperar.
export const page = () => `<div class="campus-page-head"><h1 id="view-title">${tr('Chat con el equipo', 'Chat with the team')}</h1>
        <p class="campus-sub">${tr('Pregunta lo que necesites sobre tus cursos, tus pagos o tu cuenta. La conversación se queda aquí para cuando la quieras volver a leer.', 'Ask anything about your courses, payments or account. The conversation stays here whenever you want to read it again.')}</p></div>
    <div class="chat-page">
        <section class="chat-slot" id="chat-slot" aria-labelledby="chat-title"></section>
        <aside class="chat-side" aria-label="${tr('Llamadas y qué esperar', 'Calls and what to expect')}">
            <section class="chat-side-box call-card" id="call-card" aria-labelledby="call-title"></section>
            <section class="chat-side-box"><h2>${tr('Qué esperar', 'What to expect')}</h2>
                <ul class="chat-expect">
                    <li>${icon('people')}<span>${backend ? whoReplies() : `${tr('En esta demostración nadie recibe tus mensajes: puedes responder tú desde el panel de demostración.', 'In this demo nobody receives your messages: you can reply yourself from the demo admin panel.')} <a href="./admin.html#/chat" target="_blank" rel="noopener">${tr('Abrir el panel en otra pestaña', 'Open the panel in another tab')}</a>`}</span></li>
                    ${backend ? `<li>${icon('clock')}<span>${responseTime()}.</span></li>
                    <li>${icon('bell')}<span>${tr('Si no estás aquí cuando respondamos, te llega una notificación al campus.', 'If you’re not here when we reply, you get a notification in the campus.')}</span></li>` : ''}
                    <li>${icon('form')}<span>${tr('¿Es un comentario o una queja?', 'Is it a comment or a complaint?')} <button type="button" class="chat-link" data-chat-form>${tr('Usa el formulario', 'Use the form')}</button></span></li>
                </ul></section>
        </aside>
    </div>`;
