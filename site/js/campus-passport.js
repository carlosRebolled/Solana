// Pasaporte de campo (#pasaporte): los 8 logros de siempre como sellos con una lámina grabada, y la «visa» de cada curso
// terminado. Los logros, sus reglas y sus claves viven en campus-activity.js; aquí solo se dibujan. También arma la tira
// de sellos del inicio y de «Mi progreso» y el sello que acompaña al aviso de un logro nuevo.
// Es un recuerdo: el documento es el certificado (certificates.js).
import { $, tr, t, lang, esc } from './ui.js';
import { demoAccount, backend } from './data.js';
import { STAMP_PLACES } from './login-stamp.js';
import { badges, readLog, readGoal } from './campus-activity.js';
import { readProfile, displayName, initials } from './profile.js';
import { shareFile, saveFile } from './save-file.js';

// Qué lámina lleva cada logro, en el orden del pasaporte (es también su número). `corner`: la esquina más despejada del
// grabado, donde va el matasellos. `todo`: qué falta para ganarlo.
const STAMPS = [
    ['first-lesson', 'cartago-grabado.jpg', 'right', () => tr('Completa tu primera clase.', 'Complete your first lesson.')],
    ['three-lessons', 'grabado-manuel-antonio.jpg', 'left', () => tr('Completa 3 clases.', 'Complete 3 lessons.')],
    ['streak-3', 'grabado-arenal.jpg', 'right', () => tr('Estudia 3 días seguidos.', 'Study 3 days in a row.')],
    ['weekly-goal', 'grabado-playa-el-jobo.jpg', 'left', () => (readGoal() === 1 ? tr('Completa 1 clase en una semana: es tu meta.', 'Complete 1 lesson in a week: that is your goal.') : tr(`Completa ${readGoal()} clases en una semana: es tu meta.`, `Complete ${readGoal()} lessons in a week: that is your goal.`))],
    ['first-mark', 'grabado-monteverde.jpg', 'right', () => tr('Guarda una nota en un minuto de un video.', 'Save a note at a minute of a video.')],
    ['explorer', 'grabado-corcovado.jpg', 'right', () => tr('Reproduce una clase de cada uno de tus cursos.', 'Play a lesson from each of your courses.')],
    ['first-course', 'grabado-irazu.jpg', 'left', () => tr('Termina todas las clases de un curso.', 'Finish every lesson of a course.')],
    ['all-courses', 'grabado-flor.jpg', 'right', () => tr('Termina todos tus cursos.', 'Finish all your courses.')]
];
const FLOWER = { es: 'Flor de Solara', en: 'Solara flower' }; // el sello de la escuela: no es un lugar

let tools = null;
const day = (date, options) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'es-CR', options).format(new Date(date));
const longDay = (date) => day(date, { dateStyle: 'long' });
const shortDay = (date) => day(date, { day: 'numeric', month: 'short', year: 'numeric' });
// Matasellos: «DEC 23» y «2026»; en español, «23 DIC».
const markDay = (date) => day(date, { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' ').toUpperCase();

/** Los logros en el orden del pasaporte, con su lámina, su lugar y su número. */
export function stampList(list) {
    return STAMPS.map(([id, file, corner, todo], index) => {
        const badge = list.find((entry) => entry.id === id);
        const place = STAMP_PLACES.find((entry) => entry.file === file);
        const [now, total] = badge.progress.split('/').map(Number);
        return {
            id, file, corner, icon: badge.icon, number: String(index + 1).padStart(2, '0'), name: t(badge.title), text: t(badge.text), todo: todo(),
            place: place ? tr(place.es, place.en) : tr(FLOWER.es, FLOWER.en), region: place ? 'Costa Rica' : 'Field School',
            earned: badge.earned, at: badge.earnedAt, now, total: Math.max(total, 1)
        };
    });
}

// ── Dibujo de un sello ── `size`: 'big' (abierto en grande), 'mini' (tiras y avisos) o el de la página del pasaporte.
let marks = 0;
// Las ondas salen del círculo hacia adentro del grabado: por eso el dibujo depende de la esquina.
function postmark(at, corner) {
    const id = `ps-ring-${++marks}`; // cada anillo de texto necesita su propio trazo
    return `<svg viewBox="0 0 120 120" class="ps-mark" aria-hidden="true">
        <defs><path id="${id}a" d="M21.6 80.4A43.5 43.5 0 1 1 98.4 80.4"/><path id="${id}b" d="M8.8 60a51.2 51.2 0 0 0 102.4 0"/></defs>
        <g fill="none" stroke="currentColor"><circle cx="60" cy="60" r="56" stroke-width="2.4"/><circle cx="60" cy="60" r="36" stroke-width="1.5"/>
        <path stroke-width="2.2"${corner === 'right' ? ' transform="matrix(-1 0 0 1 120 0)"' : ''} d="${[34, 47, 60, 73, 86].map((y) => `M${116 - Math.abs(60 - y) * 0.14} ${y}q13-8 26 0t26 0 26 0 26 0`).join('')}"/></g>
        <g fill="currentColor" text-anchor="middle"><text class="ps-mark-ring"><textPath href="#${id}a" startOffset="50%">SOLARA FIELD SCHOOL</textPath></text>
        <text class="ps-mark-ring"><textPath href="#${id}b" startOffset="50%">COSTA RICA</textPath></text>
        <text x="60" y="61" class="ps-mark-day">${markDay(at)}</text><text x="60" y="78" class="ps-mark-year">${day(at, { year: 'numeric' })}</text></g></svg>`;
}
const picture = (stamp, lazy = true) => `<img src="./media/${stamp.file}" alt="" width="780" height="780"${lazy ? ' loading="lazy"' : ''} decoding="async">`;
function stampArt(stamp, size = '') {
    if (size === 'mini') return `<span class="ps-stamp is-mini" aria-hidden="true"><span class="ps-paper">${picture(stamp)}</span></span>`;
    return `<span class="ps-stamp${size ? ` is-${size}` : ''}" aria-hidden="true"><span class="ps-paper">
        <span class="ps-photo" data-corner="${stamp.corner}">${picture(stamp, size !== 'big')}${postmark(stamp.at, stamp.corner)}</span>
        <span class="ps-name">${esc(stamp.name)}</span>
        <span class="ps-foot"><span>${esc(stamp.place)}<br>${esc(stamp.region)}</span><span class="ps-no">${stamp.number}</span></span></span></span>`;
}
const bar = ({ now, total }) => `<span class="ps-bar" aria-hidden="true"><span style="width:${Math.round(Math.min(1, now / total) * 100)}%"></span></span>`;
const pendingSlot = (stamp) => `<span class="ps-slot">
        <span class="ps-slot-icon" aria-hidden="true">${tools.icon(stamp.icon)}</span>
        <strong>${esc(stamp.name)}</strong><span class="ps-slot-todo"><span class="sr-only">${tr('Te falta:', 'Still to earn:')} </span>${esc(stamp.todo)}</span>
        <span class="ps-slot-foot">${bar(stamp)}<span>${stamp.now}/${stamp.total}</span><span class="ps-no" aria-hidden="true">${stamp.number}</span></span></span>`;
const stampItem = (stamp) => `<li data-stamp-id="${stamp.id}" data-earned="${stamp.earned}">${stamp.earned
    ? `<button type="button" class="ps-open" data-stamp="${stamp.id}" aria-haspopup="dialog" aria-label="${esc(`${stamp.name} · ${stamp.place} · ${tr('ganado el', 'earned on')} ${longDay(stamp.at)}. ${tr('Ver el sello en grande', 'See the stamp full size')}`)}">${stampArt(stamp)}</button>`
    : pendingSlot(stamp)}</li>`;

// ── Visas ── una por curso terminado, con la fecha y el folio de su certificado. En la demostración la fecha es la de la
// última clase que se completó en este navegador; si no se sabe, no se escribe ninguna.
function visaList(items) {
    const { certificates } = tools.sources();
    const issued = certificates.map((cert) => {
        const item = items.find((entry) => entry.id === cert.course);
        return {
            course: cert.course, title: cert.demo ? item.text.title : tr(cert.titleEs, cert.titleEn || cert.titleEs), folio: cert.folio, revoked: cert.revoked,
            at: cert.issuedAt ?? readLog().find((event) => event.type === 'lesson' && event.course === cert.course)?.at ?? null
        };
    });
    const waiting = items.filter((item) => item.status === 'done' && !issued.some((visa) => visa.course === item.id)).map((item) => ({ course: item.id, title: item.text.title, folio: '', at: null }));
    return [...waiting, ...issued.sort((a, b) => new Date(b.at ?? 0) - new Date(a.at ?? 0))];
}
const visaStamp = (visa, index) => `<li><a class="ps-visa" href="#certificados" data-tilt="${index % 3}">
        <span class="ps-visa-top">${tr('Curso completado', 'Course completed')}</span>
        <strong>${esc(visa.title)}</strong>
        ${visa.at ? `<span class="ps-visa-date">${esc(longDay(visa.at))}</span>` : ''}
        <span class="ps-visa-folio">${visa.revoked ? tr('Certificado anulado', 'Certificate revoked') : visa.folio ? `<span class="sr-only">${tr('Certificado', 'Certificate')} </span>${esc(visa.folio)}` : tr('Certificado en camino', 'Certificate on its way')}</span></a></li>`;
function visaPending(item) {
    const left = item.total - item.completed;
    const opens = tools.opensText(item.course);
    return `<li><a class="ps-visa is-pending" href="${opens || item.next < 0 ? `#catalogo/${encodeURIComponent(item.id)}` : `#curso/${encodeURIComponent(item.id)}/${item.next + 1}`}">
        <span class="ps-visa-top">${tr('Próxima visa', 'Next visa')}</span><strong>${esc(item.text.title)}</strong>
        <span class="ps-visa-date">${opens || (left === 1 ? tr('Falta 1 clase', '1 lesson to go') : tr(`Faltan ${left} clases`, `${left} lessons to go`))}</span>
        ${bar({ now: item.completed, total: Math.max(item.total, 1) })}</a></li>`;
}

// ── Página ──
const PAGE_VISAS = 2; // las que caben al pie de la segunda página; las demás van en otra hoja
const person = () => {
    const { photo, color } = readProfile();
    const name = displayName(t(demoAccount.name));
    return { name, photo, color, initials: initials(name), since: demoAccount.memberSince ? `${demoAccount.memberSince}T12:00` : null };
};
// Los dos renglones al pie de la hoja de datos, como en un pasaporte de verdad. Son un adorno y salen solo en el celular.
const CODE = 32;
const codeLine = (text) => `<span>${esc(text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().replace(/[^A-Z0-9<]+/g, '<').padEnd(CODE, '<').slice(0, CODE))}</span>`;
const codeLines = ({ name, since }) => `<p class="ps-code solo-celular" aria-hidden="true">${codeLine(`P<SFS<${name}`)}${codeLine(`${since ? since.slice(0, 10).replaceAll('-', '') : 'SOLARA<'}CRI<<Cartago<Costa Rica`)}</p>`;

export function passportView(items) {
    const who = person();
    const stamps = stampList(badges(items).list);
    const earned = stamps.filter((stamp) => stamp.earned).length;
    const visas = visaList(items);
    const open = items.filter((item) => item.status !== 'done' && item.total).sort((a, b) => b.percent - a.percent);
    const shown = visas.slice(0, PAGE_VISAS);
    const slots = [...shown.map(visaStamp), ...open.slice(0, PAGE_VISAS - shown.length).map(visaPending)];
    const facts = [
        [tr('Con Solara desde', 'With Solara since'), who.since ? longDay(who.since) : ''],
        [tr('Sellos', 'Stamps'), tr(`${earned} de ${stamps.length}`, `${earned} of ${stamps.length}`)],
        [tr('Cursos terminados', 'Courses finished'), visas.length]
    ].filter(([, value]) => value !== '');
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Pasaporte de campo', 'Field passport')}</h1>
            <p class="campus-sub">${tr('Cada logro deja un sello y cada curso terminado, su visa. Es un recuerdo de tu paso por el campus, no un documento.', 'Every achievement leaves a stamp, and every finished course leaves a visa. It is a keepsake of your time on campus, not a document.')}</p>
            <div class="campus-head-actions">
                <button class="btn btn-primary btn-small" type="button" data-passport-image="share">${tools.icon('upload')} ${tr('Compartir mi pasaporte', 'Share my passport')}</button>
                <button class="btn btn-outline btn-small" type="button" data-passport-image="download">${tools.icon('download')} ${tr('Descargar imagen', 'Download image')}</button>
            </div></div>
        <div class="ps-book" id="passport-book">
            <section class="ps-page" aria-labelledby="passport-owner">
                <div class="ps-owner">
                    <span class="ps-portrait" data-color="${esc(who.color)}" aria-hidden="true">${who.photo ? `<img src="${who.photo}" alt="">` : esc(who.initials)}</span>
                    <div class="ps-owner-text">
                        <p class="ps-kicker">Solara Field School${backend ? '' : ` <span class="ps-demo">${tr('Demostración', 'Demo')}</span>`}</p>
                        <h2 id="passport-owner">${esc(who.name)}</h2>
                        <dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
                    </div>
                    ${codeLines(who)}
                </div>
                <ul class="ps-stamps" aria-label="${tr('Sellos 1 a 4', 'Stamps 1 to 4')}">${stamps.slice(0, 4).map(stampItem).join('')}</ul>
                <span class="ps-folio" aria-hidden="true">1</span>
            </section>
            <section class="ps-page" aria-labelledby="passport-visas">
                <ul class="ps-stamps" aria-label="${tr('Sellos 5 a 8', 'Stamps 5 to 8')}">${stamps.slice(4).map(stampItem).join('')}</ul>
                <div class="ps-visas"><h2 id="passport-visas">${tr('Visas de curso', 'Course visas')}</h2>
                    ${slots.length ? `<ul data-one="${slots.length === 1}">${slots.join('')}</ul>`
        : `<ul data-one="true"><li><a class="ps-visa is-pending" href="#catalogo"><span class="ps-visa-top">${tr('Tu primera visa', 'Your first visa')}</span><strong>${tr('Elige un curso para empezar', 'Choose a course to get started')}</strong><span class="ps-visa-date">${tr('Ver el catálogo', 'Browse the catalog')}</span></a></li></ul>`}</div>
                <span class="ps-folio" aria-hidden="true">2</span>
            </section>
            ${visas.length > PAGE_VISAS ? `<section class="ps-page is-wide" aria-labelledby="passport-more"><div class="ps-visas"><h2 id="passport-more">${tr('Más visas', 'More visas')}</h2><ul>${visas.slice(PAGE_VISAS).map(visaStamp).join('')}</ul></div><span class="ps-folio" aria-hidden="true">3</span></section>` : ''}
        </div>`;
}
export function repaintPassport() {
    const book = $('passport-book');
    if (!book) return;
    const fresh = document.createElement('template');
    fresh.innerHTML = passportView(tools.items());
    const next = fresh.content.getElementById('passport-book');
    // Solo las visas dependen de lo que llega de la cuenta: los sellos no se vuelven a cargar.
    for (const [index, box] of [...book.querySelectorAll('.ps-visas')].entries()) { const then = next.querySelectorAll('.ps-visas')[index]; if (then && then.innerHTML !== box.innerHTML) box.innerHTML = then.innerHTML; }
    const [now, then] = [book.querySelector('.ps-owner dl'), next.querySelector('.ps-owner dl')];
    if (now.innerHTML !== then.innerHTML) now.innerHTML = then.innerHTML;
    if (next.children.length !== book.children.length) book.replaceChildren(...next.children);
}

// ── Tira ── los últimos sellos ganados y el que sigue. `limit`: cuántos se ven; lo que falte queda como hueco numerado.
export function passportStrip(list, { limit = 3 } = {}) {
    const stamps = stampList(list);
    const earned = stamps.filter((stamp) => stamp.earned).sort((a, b) => b.at - a.at);
    // El que sigue: el que va más adelantado; si hay empate, el primero del pasaporte.
    const waiting = stamps.filter((stamp) => !stamp.earned).sort((a, b) => b.now / b.total - a.now / a.total);
    const next = waiting[0];
    const cells = [...earned.slice(0, limit), ...waiting.slice(1)].slice(0, limit);
    return `<div class="ps-strip" style="--ps-cells:${cells.length}">
        <ul>${cells.map((stamp) => `<li data-earned="${stamp.earned}">${stamp.earned
        ? `<button type="button" class="ps-open" data-stamp="${stamp.id}" aria-haspopup="dialog">${stampArt(stamp, 'mini')}<strong>${esc(stamp.name)}</strong><small><span class="sr-only">${tr('Ganado el', 'Earned on')} </span>${esc(shortDay(stamp.at))}</small></button>`
        : `<span class="ps-hole" aria-hidden="true"><span class="ps-no">${stamp.number}</span></span><strong>${esc(stamp.name)}</strong><small><span class="sr-only">${tr('Pendiente:', 'Locked:')} </span>${stamp.now}/${stamp.total}</small>`}</li>`).join('')}</ul>
        ${next ? `<div class="ps-next"><span class="ps-slot-icon" aria-hidden="true">${tools.icon(next.icon)}</span><p><span class="ps-next-label">${earned.length ? tr('El que sigue', 'Next stamp') : tr('Tu primer sello', 'Your first stamp')}</span><strong>${esc(next.name)}</strong><small>${esc(next.todo)}</small></p><span class="ps-next-count">${bar(next)}${next.now}/${next.total}</span></div>`
        : `<div class="ps-next is-full"><span class="ps-slot-icon" aria-hidden="true">${tools.icon('check')}</span><p><strong>${tr('Tienes los 8 sellos', 'You have all 8 stamps')}</strong><small>${tr('Tu pasaporte está completo.', 'Your passport is complete.')}</small></p></div>`}
    </div>`;
}
export const passportLink = (list) => { const earned = list.filter((badge) => badge.earned).length; return `<a class="campus-more" href="#pasaporte">${tr(`${earned} de ${list.length} sellos`, `${earned} of ${list.length} stamps`)} ${tools.icon('arrow')}</a>`; };
// El sello que acompaña al aviso de un logro nuevo (toasts.js → `art`).
export const stampThumb = (badge) => stampArt({ file: STAMPS.find(([id]) => id === badge.id)[1] }, 'mini');
// Para el cierre de una clase o un curso (campus-finish.js): una lámina en papel dentado, los sellos recién ganados y la visa.
export const plateStamp = (file) => stampArt({ file }, 'mini');
export const newStamps = (fresh) => stampList(badges(tools.items()).list).filter((stamp) => fresh.some(({ id }) => id === stamp.id)).map((stamp) => ({ name: stamp.name, html: stampArt(stamp) }));
// `cert`: el certificado, si ya llegó antes que los datos del pasaporte (al terminar el curso).
export const courseVisa = (course, cert = null) => {
    const visa = visaList(tools.items()).find((entry) => entry.course === course);
    return visa ? visaStamp(visa.folio || !cert ? visa : { ...visa, folio: cert.folio, revoked: cert.revoked, at: cert.issuedAt }, 0) : '';
};

// ── Sello en grande ──
let dialog = null;
let current = null;
const demoText = () => (backend ? '' : tr('Demostración', 'Demo'));
function openStamp(id) {
    const stamps = stampList(badges(tools.items()).list).filter((stamp) => stamp.earned);
    current = stamps.find((stamp) => stamp.id === id);
    if (!current) return;
    if (!dialog) {
        dialog = Object.assign(document.createElement('dialog'), { className: 'ps-dialog', id: 'stamp-dialog' });
        dialog.setAttribute('aria-labelledby', 'stamp-title');
        document.body.append(dialog);
        // Tocar afuera también lo cierra.
        dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-stamp-close]')) dialog.close(); });
    }
    const at = stamps.indexOf(current);
    const step = (to, label, name) => (stamps[to] ? `<button class="icon-btn" type="button" data-stamp="${stamps[to].id}" aria-label="${label}: ${esc(stamps[to].name)}">${tools.icon(name)}</button>` : '<span></span>');
    dialog.innerHTML = `<div class="ps-dialog-body">
        <button class="icon-btn ps-dialog-close" type="button" data-stamp-close aria-label="${tr('Cerrar', 'Close')}">${tools.icon('close')}</button>
        ${stampArt(current, 'big')}
        <div class="ps-dialog-text"><h2 id="stamp-title" tabindex="-1">${esc(current.name)}</h2>
            <p>${esc(current.text)}</p><p class="ps-dialog-date">${esc(longDay(current.at))} · ${esc(current.place)}</p>
            <div class="ps-dialog-actions">
                <button class="btn btn-primary" type="button" data-stamp-image="share">${tools.icon('upload')} ${tr('Compartir', 'Share')}</button>
                <button class="btn btn-outline" type="button" data-stamp-image="download">${tools.icon('download')} ${tr('Descargar imagen', 'Download image')}</button>
            </div>
            ${stamps.length > 1 ? `<div class="ps-dialog-steps">${step(at - 1, tr('Sello anterior', 'Previous stamp'), 'chevronLeft')}<span>${tr(`${at + 1} de ${stamps.length}`, `${at + 1} of ${stamps.length}`)}</span>${step(at + 1, tr('Sello siguiente', 'Next stamp'), 'chevronRight')}</div>` : ''}
        </div></div>`;
    if (!dialog.open) dialog.showModal();
    $('stamp-title').focus({ preventScroll: true });
}

// ── Imágenes ── se dibujan en el navegador (passport-image.js, que se carga solo cuando hace falta).
const fileDay = () => new Date().toISOString().slice(0, 10);
async function makeImage(kind) {
    const images = await import('./passport-image.js');
    const who = person();
    const data = { person: { ...who, label: tr('Con Solara desde', 'With Solara since'), since: who.since ? longDay(who.since) : '' }, demo: demoText(), title: tr('Pasaporte de campo', 'Field passport'), markDay, year: (at) => day(at, { year: 'numeric' }), keepsake: tr('Un recuerdo del campus, no un documento.', 'A campus keepsake, not a document.'), site: 'solarafieldschool.com' };
    if (kind === 'stamp') return [await images.stampImage({ ...data, stamp: current, date: tr(`Ganado el ${longDay(current.at)}`, `Earned on ${longDay(current.at)}`) }), `solara-${tr('sello', 'stamp')}-${current.number}.png`, tr(`Gané el sello «${current.name}» en Solara Field School`, `I earned the “${current.name}” stamp at Solara Field School`)];
    const items = tools.items();
    const stamps = stampList(badges(items).list);
    const visas = visaList(items).filter((visa) => !visa.revoked).slice(0, PAGE_VISAS).map((visa) => ({ ...visa, date: visa.at ? longDay(visa.at) : '' }));
    const count = stamps.filter((stamp) => stamp.earned).length;
    return [await images.passportImage({ ...data, stamps, visas, visaLabel: tr('Curso completado', 'Course completed'), visaTitle: tr('Visas de curso', 'Course visas'), noVisas: tr('Mi primera visa está en camino', 'My first visa is on its way'), count: tr(`${count} de ${stamps.length} sellos`, `${count} of ${stamps.length} stamps`) }),
        `solara-${tr('pasaporte', 'passport')}-${fileDay()}.png`, tr('Mi pasaporte de campo de Solara Field School', 'My Solara Field School field passport')];
}
async function sendImage(button, kind, share) {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    try {
        const [blob, name, text] = await makeImage(kind);
        if (share) { if (await shareFile(blob, name, { text }) !== 'downloaded') return; } else saveFile(blob, name);
        tools.toast(tr('Imagen descargada.', 'Image downloaded.'), { tone: 'done' });
    } catch {
        tools.toast(tr('No se pudo crear la imagen. Vuelve a intentarlo.', 'The image could not be created. Please try again.'), { tone: 'error' });
    } finally { button.removeAttribute('aria-busy'); }
}

export function setupPassport(shared) {
    tools = shared;
    document.addEventListener('click', (event) => {
        const stamp = event.target.closest('[data-stamp]');
        if (stamp) return openStamp(stamp.dataset.stamp);
        const one = event.target.closest('[data-stamp-image]');
        if (one) return sendImage(one, 'stamp', one.dataset.stampImage === 'share');
        const all = event.target.closest('[data-passport-image]');
        if (all) sendImage(all, 'passport', all.dataset.passportImage === 'share');
    });
}
