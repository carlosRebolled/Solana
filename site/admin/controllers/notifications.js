// Controlador de «Notificaciones»: lo enviado a la bandeja del campus, su detalle y la ventana para enviar otra.
import { refresh } from '../core/events.js';
import { esc, plural } from '../core/format.js';
import { readFilters } from '../core/filters.js';
import { session } from '../core/state.js';
import { tr, inLang } from '../core/language.js';
import { keepDraft } from '../core/drafts.js';
import { toast, toastCard, fail, busy, dialog, openWith, confirmAction, formData, bindFilters, bindRowMenus, goTo, keepAddress, listHref } from '../core/ui.js';
import { environment } from '../../js/environment.js';
import { schoolToday } from '../../js/course-sale.js';
import { Notices } from '../models/notifications.js';
import { Courses } from '../models/catalog.js';
import { IDLE_DAYS, NOTICE_AHEAD, SEGMENTS, usesDays } from '../../js/schedule-rules.js';
import { scheduleText, postmark } from '../views/schedule.js';
import { reschedule, saySchedule } from './schedule.js';
import { noticesPage, noticePage, noticeForm, noticePreview, segmentText, audienceText, audienceOf, statusOf, originOf, linkKey } from '../views/notifications.js';

const FILTERS = ['ver', 'q', 'para', 'estado'];
const BLANK = { audience: 'all', course: '', email: '', kind: 'notice', title_en: '', body_en: '', title_es: '', body_es: '', event_on: '', event_time: '', link: 'none', segment: '', days: '14', when: 'now' };
const isAdmin = () => session.me.role === 'admin';
const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));
// Con qué correo se entra al campus de demostración. data.js se pide solo ahí: con servidor arranca el campus (backend.js), que
// recarga la página cuando cambia la cuenta, y en el panel eso borraría lo que se está escribiendo.
const demoEmail = async () => (environment.backend ? '' : (await import('../../js/data.js')).demoAccount.email);

export async function index({ el, query }) {
    const filters = readFilters(query, FILTERS);
    const listed = Notices.scheduled();
    listed.catch(() => {}); // si falla, lo dice la espera de abajo
    const data = await Notices.list({ origin: originOf(filters.ver, isAdmin()), q: filters.q, audience: audienceOf(filters.para), status: statusOf(filters.estado), page: Number(query.get('page')) || 1 });
    const scheduled = await listed;
    el.innerHTML = noticesPage({ data, filters, scheduled, isAdmin: isAdmin(), demo: !environment.backend });
    bindRowMenus(el);
    // «?nuevo=1&curso=<id>» o «&persona=<correo>»: la ventana se abre ya con ese destino, solo la primera vez.
    let first = query.get('persona') ? { audience: 'user', email: query.get('persona') } : query.get('curso') ? { audience: 'course', course: query.get('curso'), segment: SEGMENTS.includes(query.get('parte')) ? query.get('parte') : '', days: IDLE_DAYS.includes(Number(query.get('dias'))) ? query.get('dias') : '14' } : {};
    el.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('#new-notice, [data-new]')) {
            const start = first;
            first = {};
            return compose(button, start, refresh);
        }
        const waiting = scheduled.find((item) => item.id === button.closest('[data-scheduled]')?.dataset.scheduled);
        if (waiting) return actScheduled(button, waiting);
        const row = data.notifications.find((item) => item.id === button.closest('[data-id]')?.dataset.id);
        if (row) act(button, row, refresh);
    });
    bindFilters(el, 'notificaciones');
    // «#/notificaciones?programada=<id>» (la agenda del equipo): la ventana para cambiar su fecha.
    if (query.get('programada')) {
        keepAddress('#/notificaciones');
        const row = scheduled.find((item) => item.id === query.get('programada') && !item.sent_at);
        if (!row) toast(tr('Esa notificación ya salió o se canceló.', 'That notification already went out or was canceled.'), false, 'info');
        else if (isAdmin() || row.mine) moveDate(row);
        else el.querySelector(`[data-scheduled="${CSS.escape(row.id)}"]`)?.scrollIntoView({ block: 'center' });
    }
}

// ---------- Programadas ----------

async function cancelSending(row) {
    if (!(await confirmAction(tr(`«${inLang(row)}» no se enviará a nadie. No se puede deshacer, pero puedes escribir otra igual.`, `“${inLang(row)}” won’t be sent to anyone. You can’t undo this, but you can write another one like it.`), { label: tr('Cancelar el envío', 'Cancel it'), title: tr('¿Cancelar la notificación programada?', 'Cancel the scheduled notification?') }))) return false;
    await Notices.cancel(row.id);
    toast(tr('Ya no se enviará.', 'It won’t be sent.'));
    refresh();
    return true;
}
const moveDate = (row) => reschedule({
    title: tr('Cambiar cuándo sale', 'Change when it goes out'), name: inLang(row), iso: row.send_at, ahead: NOTICE_AHEAD, cancel: tr('Cancelar el envío', 'Cancel it'), note: audienceText(row),
    save: async (data) => { const { send_at: at } = await Notices.reschedule(row.id, data); announceDate(at); refresh(); },
    stop: () => cancelSending(row).catch((error) => { fail(error); return false; })
});
const announceDate = (at) => toastCard({ title: tr('Notificación programada.', 'Notification scheduled.'), art: postmark(at, { ahead: true }), html: tr(`Sale sola el ${esc(scheduleText(at))}, hora de Costa Rica.`, `It goes out on its own on ${esc(scheduleText(at))}, Costa Rica time.`) });

function actScheduled(button, row) {
    if (button.matches('[data-move]')) moveDate(row);
    else if (button.matches('[data-repeat]')) compose(button, copyOf(row), refresh);
    else if (button.matches('[data-cancel]')) busy(button, () => cancelSending(row));
}

export async function show({ el, id, query }) {
    const data = await Notices.find(id, Number(query.get('page')) || 1);
    el.innerHTML = noticePage(data, { isAdmin: isAdmin(), back: listHref('notificaciones') });
    el.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('[data-lang]')) {
            press(button);
            el.querySelector('[data-preview]').innerHTML = noticePreview(data.notification, button.dataset.lang, data.notification.created_at);
            return;
        }
        act(button, data.notification, () => goTo('#/notificaciones'));
    });
}

const press = (button) => { for (const other of button.parentElement.children) other.setAttribute('aria-pressed', String(other === button)); };

async function act(button, row, sent) {
    if (button.matches('[data-repeat]')) return compose(button, copyOf(row), sent);
    if (!button.matches('[data-withdraw]')) return;
    const text = row.audience === 'user' ? tr(`Desaparece de la bandeja de ${audienceText(row)}, la haya leído o no.`, `It disappears from the inbox of ${audienceText(row)}, whether they’ve read it or not.`)
        : tr(`Desaparece de la bandeja de ${people(row.people)}, la hayan leído o no.`, `It disappears from the inbox of ${people(row.people)}, whether they’ve read it or not.`);
    if (!(await confirmAction(`${text} ${tr('No se puede deshacer.', 'This can’t be undone.')}`, { label: tr('Retirar', 'Withdraw'), title: tr('¿Retirar la notificación?', 'Withdraw the notification?') }))) return;
    await busy(button, async () => { await Notices.withdraw(row.id); toast(tr('Notificación retirada.', 'Notification withdrawn.')); refresh(); });
}

// «Enviar otra igual»: los mismos textos y el mismo destino. Una fecha que ya pasó no se copia. Si se escribió en un solo
// idioma (los dos textos son iguales), va en el campo principal, que es el del inglés.
function copyOf(row) {
    const link = linkKey(row.link);
    const spanish = row.title_en !== row.title_es || row.body_en !== row.body_es;
    const upcoming = row.event_on >= schoolToday();
    return {
        audience: row.audience, course: row.course_id ?? (link === 'course' ? row.link.split('/').pop() : ''), email: row.person_email ?? '', kind: row.kind, title_en: row.title_en || row.title_es, body_en: row.body_en || row.body_es,
        title_es: spanish ? row.title_es : '', body_es: spanish ? row.body_es : '', event_on: upcoming ? row.event_on : '', event_time: upcoming ? row.event_time ?? '' : '', link, segment: row.segment ?? '', days: String(row.idle_days ?? 14)
    };
}

// ---------- Ventana para enviar ----------

const compose = (button, start, sent) => openWith(button, () => Promise.all([Courses.all(), demoEmail()]), ([courses, demo]) => {
    const key = crypto.randomUUID(); // un doble clic o un reintento no la envía dos veces
    const known = courses.some((course) => course.id === start.course) ? start.course : '';
    const box = dialog(noticeForm({ data: { ...BLANK, ...start, course: known }, courses, demo }), {
        wide: true,
        onSubmit: async ({ link_course: linkCourse, ...data }) => {
            check(data, linkCourse);
            if (data.audience === 'user' && !(await confirmOne(data))) throw Object.assign(new Error(tr('No se envió.', 'It wasn’t sent.')), { code: 'cancelled' });
            const { people: total, send_at: at } = await Notices.send({ ...data, key, course: data.audience === 'course' ? data.course : data.link === 'course' ? linkCourse : '' }, confirmGroup(data, courses));
            if (at) announceDate(at);
            else toast(tr(`Notificación enviada a ${people(total)}.`, `Notification sent to ${people(total)}.`));
            sent();
        }
    });
    const form = box.querySelector('form');
    setup(form, courses);
    // El correo de la persona no se guarda en el navegador.
    keepDraft(form, { name: 'notice:new', skip: ['email'], whole: true });
});

// Lo que falta se dice antes de preguntar «¿Enviarla?». El resto lo revisa el servidor.
function check(data, linkCourse) {
    const missing = data.audience === 'course' && !data.course ? ['course', tr('Elige el curso.', 'Choose the course.')] : data.audience === 'user' && !data.email.trim() ? ['email', tr('Escribe el correo de la persona.', 'Enter the person’s email address.')]
        : data.title_en.trim().length < 3 ? ['title_en', tr('Escribe el título en inglés, de 3 letras o más.', 'Write the title in English, with 3 or more characters.')] : data.body_en.trim().length < 3 ? ['body_en', tr('Escribe el texto en inglés, de 3 letras o más.', 'Write the text in English, with 3 or more characters.')]
            : data.link === 'course' && data.audience !== 'course' && !linkCourse ? ['link_course', tr('Elige qué curso se abre al tocarla.', 'Choose which course opens when they tap it.')] : null;
    if (missing) throw Object.assign(new Error(missing[1]), { details: { field: missing[0] } });
}

// El título que se está enviando, en el idioma del panel si se escribió.
const titleOf = (data) => inLang({ title_es: data.title_es.trim(), title_en: data.title_en.trim() });
const confirmOne = (data) => (data.when === 'later' ? true : confirmAction(tr(`Le llega a ${data.email.trim()}: «${titleOf(data)}».`, `${data.email.trim()} will get “${titleOf(data)}”.`), { label: tr('Enviar a 1 persona', 'Send to 1 person'), danger: false, title: tr('¿Enviarla a 1 persona?', 'Send it to 1 person?') }));
// La misma pregunta que haría el servidor, con el número de personas a la vista y en el botón.
const confirmGroup = (data, courses) => ({ people: total }) => {
    const course = inLang(courses.find((item) => item.id === data.course)) || data.course;
    const title = titleOf(data);
    const part = data.segment ? ` ${segmentText(data.segment, data.days)}` : '';
    if (data.when === 'later') return confirmAction(`${data.audience === 'course' ? tr(`«${title}» va a los estudiantes de «${course}»${part}.`, `“${title}” goes to the students in “${course}”${part}.`) : tr(`«${title}» va a todos los estudiantes.`, `“${title}” goes to all students.`)} ${total ? tr(`Hoy serían ${people(total)}; se cuentan otra vez cuando salga.`, `Today that’s ${people(total)}; they’re counted again when it goes out.`) : tr('Hoy no habría nadie; se cuentan otra vez cuando salga.', 'Today there’s no one; they’re counted again when it goes out.')}`, { label: tr('Programar', 'Schedule'), danger: false, title: tr('¿Programar la notificación?', 'Schedule the notification?') });
    const text = data.audience === 'course' ? tr(`Les llega a los estudiantes de «${course}»${part}: «${title}».`, `Students in “${course}”${part} will get “${title}”.`) : tr(`Les llega a todos los estudiantes: «${title}».`, `All students will get “${title}”.`);
    return confirmAction(`${text} ${tr('Si te equivocas la puedes retirar, pero algunas personas ya la habrán leído.', 'If you make a mistake you can withdraw it, but some people will have already read it.')}`, { label: tr(`Enviar a ${people(total)}`, `Send to ${people(total)}`), danger: false, title: tr(`¿Enviarla a ${people(total)}?`, `Send it to ${people(total)}?`) });
};

// Un texto para empezar: { title, body } en el idioma de `tr`. Solo se ofrece mientras no haya nada escrito.
const SAMPLED = ['not_started', 'stalled'];
const sample = (segment, name, tr) => (segment === 'not_started'
    ? { title: tr('Tu curso está listo para ti', 'Your course is ready for you'), body: tr(`Todavía no has empezado «${name}». La primera clase está abierta cuando quieras.`, `You haven’t started “${name}” yet. The first lesson is open whenever you want.`) }
    : { title: tr('Sigue donde te quedaste', 'Pick up where you left off'), body: tr(`Tu avance en «${name}» está guardado. Si algo te detuvo, escríbenos por el chat.`, `Your progress in “${name}” is saved. If something stopped you, write to us in the chat.`) });

function setup(form, courses) {
    const { elements } = form;
    const preview = form.querySelector('[data-preview]');
    const reach = form.querySelector('[data-reach]');
    let language = 'en';
    let turn = 0;
    let asked = '';
    const submit = form.querySelector('[type="submit"]');

    // A cuántas personas les llegaría. Solo vale la última respuesta.
    async function count() {
        const { audience, course, kind, segment, days } = formData(form);
        const part = audience === 'course' ? { segment, days: usesDays(segment) ? days : '' } : {};
        const question = JSON.stringify([audience, audience === 'course' ? course : '', part, elements.when.value, kind, audience === 'user' ? elements.email.value.trim() : '']);
        if (question === asked) return;
        asked = question;
        const mine = turn += 1;
        reach.classList.remove('is-none');
        if (audience === 'user') { reach.textContent = elements.email.value.trim() ? tr('Le llegará a 1 persona, si hay una cuenta activa con ese correo.', 'It will reach 1 person, if there’s an active account with that email address.') : ''; return; }
        if (audience === 'course' && !course) { reach.textContent = tr('Elige el curso para saber a cuántas personas les llegará.', 'Choose the course to see how many people it will reach.'); return; }
        const { people: total, skipped = 0 } = await Notices.audience({ audience, course, kind, ...part }).catch(() => ({ people: null }));
        const waits = elements.when.value === 'later' ? ` ${tr('Se cuentan otra vez el día en que salga.', 'They’re counted again on the day it goes out.')}` : '';
        const told = skipped ? ` ${tr(`A ${people(skipped)} más ya se le${skipped === 1 ? '' : 's'} recordó este curso esta semana.`, `${plural(skipped, 'more person was', 'more people were')} already reminded about this course this week.`)}` : '';
        if (mine !== turn || !form.isConnected) return;
        reach.classList.toggle('is-none', total === 0);
        reach.textContent = total === null ? tr('No se pudo contar a cuántas personas les llegará. Te lo preguntaremos antes de enviarla.', 'We couldn’t count how many people it will reach. We’ll check with you before sending it.')
            : total === 0 ? (kind === 'news' ? tr('No le llegará a nadie: ninguna de estas personas aceptó recibir novedades.', 'It won’t reach anyone: none of these people agreed to receive news.') : part.segment ? tr('Hoy no hay nadie así en el curso.', 'Right now there’s no one like that in the course.') : tr('No le llegará a nadie: todavía no hay estudiantes ahí.', 'It won’t reach anyone: there are no students there yet.')) : tr(`Le llegará a ${people(total)}.`, `It will reach ${people(total)}.`);
        if (total !== null) reach.textContent += told + waits;
        if (total === null) asked = '';
    }

    function draw() {
        const data = formData(form);
        const blank = !['title_en', 'body_en', 'title_es', 'body_es'].some((name) => data[name].trim());
        const visible = { days: usesDays(data.segment), later: data.when === 'later', help: data.audience === 'course' && Boolean(data.course) && SAMPLED.includes(data.segment) && blank, course: data.audience === 'course', user: data.audience === 'user', 'link-course': data.link === 'course' && data.audience !== 'course' };
        for (const part of form.querySelectorAll('[data-when]')) part.hidden = !visible[part.dataset.when];
        elements.course.required = visible.course;
        submit.textContent = visible.later ? tr('Programar notificación', 'Schedule notification') : tr('Enviar notificación', 'Send notification');
        elements.email.required = visible.user;
        for (const counter of form.querySelectorAll('[data-letters]')) {
            const used = counter.closest('label').querySelector('input, textarea').value.length;
            counter.textContent = `${used} ${tr('de', 'of')} ${counter.dataset.letters}`;
            counter.classList.toggle('is-near', used >= counter.dataset.letters * 0.9);
        }
        preview.innerHTML = noticePreview(data, language);
        const missing = language === 'es' && ![data.title_es, data.body_es].every((text) => text.trim());
        form.querySelector('[data-preview-note]').textContent = missing ? tr('Lo que no escribas en español se lee en inglés.', 'Anything you don’t write in Spanish is shown in English.') : '';
        count();
    }

    form.addEventListener('input', draw);
    form.addEventListener('change', draw);
    // Al elegir «En una fecha», el día y la hora quedan a la vista.
    form.addEventListener('change', ({ target }) => { if (target.name === 'when' && target.value === 'later') form.querySelector('[data-says]').scrollIntoView({ block: 'center' }); });
    form.addEventListener('click', (event) => {
        if (event.target.closest('[data-suggest]')) {
            const { segment, course } = formData(form);
            const { title_es: spanish, title_en: english } = courses.find((item) => item.id === course);
            for (const [key, name, speak] of [['en', english || spanish, (es, en) => en], ['es', spanish, (es) => es]]) {
                const text = sample(segment, name, speak);
                elements[`title_${key}`].value = text.title;
                elements[`body_${key}`].value = text.body;
            }
            elements.link.value = 'course';
            elements.title_es.closest('details').open = true;
            elements.title_en.dispatchEvent(new Event('input', { bubbles: true }));
            return elements.title_en.focus();
        }
        const button = event.target.closest('[data-lang]');
        if (!button) return;
        language = button.dataset.lang;
        press(button);
        draw();
    });
    // Al escribir en español, la vista previa pasa sola a español, y al revés.
    form.addEventListener('focusin', ({ target }) => {
        const next = /_en$/.test(target.name ?? '') ? 'en' : /_es$/.test(target.name ?? '') ? 'es' : '';
        if (next && next !== language) form.querySelector(`[data-lang="${next}"]`).click();
    });
    saySchedule(form, { ahead: NOTICE_AHEAD, on: () => elements.when.value === 'later' });
    draw();
}
