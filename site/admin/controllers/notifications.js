// Controlador de «Notificaciones»: lo enviado a la bandeja del campus, su detalle y la ventana para enviar otra.
import { refresh } from '../core/events.js';
import { plural } from '../core/format.js';
import { readFilters } from '../core/filters.js';
import { session } from '../core/state.js';
import { tr, inLang } from '../core/language.js';
import { toast, busy, dialog, openWith, confirmAction, formData, bindFilters, bindRowMenus, goTo, listHref } from '../core/ui.js';
import { environment } from '../../js/environment.js';
import { schoolToday } from '../../js/course-sale.js';
import { Notices } from '../models/notifications.js';
import { Courses } from '../models/catalog.js';
import { noticesPage, noticePage, noticeForm, noticePreview, audienceText, audienceOf, statusOf, originOf, linkKey } from '../views/notifications.js';

const FILTERS = ['ver', 'q', 'para', 'estado'];
const BLANK = { audience: 'all', course: '', email: '', kind: 'notice', title_en: '', body_en: '', title_es: '', body_es: '', event_on: '', event_time: '', link: 'none' };
const isAdmin = () => session.me.role === 'admin';
const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));
// Con qué correo se entra al campus de demostración. data.js se pide solo ahí: con servidor arranca el campus (backend.js), que
// recarga la página cuando cambia la cuenta, y en el panel eso borraría lo que se está escribiendo.
const demoEmail = async () => (environment.backend ? '' : (await import('../../js/data.js')).demoAccount.email);

export async function index({ el, query }) {
    const filters = readFilters(query, FILTERS);
    const data = await Notices.list({ origin: originOf(filters.ver, isAdmin()), q: filters.q, audience: audienceOf(filters.para), status: statusOf(filters.estado), page: Number(query.get('page')) || 1 });
    el.innerHTML = noticesPage({ data, filters, isAdmin: isAdmin(), demo: !environment.backend });
    bindRowMenus(el);
    // «?nuevo=1&curso=<id>» o «&persona=<correo>»: la ventana se abre ya con ese destino, solo la primera vez.
    let first = query.get('persona') ? { audience: 'user', email: query.get('persona') } : query.get('curso') ? { audience: 'course', course: query.get('curso') } : {};
    el.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('#new-notice, [data-new]')) {
            const start = first;
            first = {};
            return compose(button, start, refresh);
        }
        const row = data.notifications.find((item) => item.id === button.closest('[data-id]')?.dataset.id);
        if (row) act(button, row, refresh);
    });
    bindFilters(el, 'notificaciones');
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
        title_es: spanish ? row.title_es : '', body_es: spanish ? row.body_es : '', event_on: upcoming ? row.event_on : '', event_time: upcoming ? row.event_time ?? '' : '', link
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
            const { people: total } = await Notices.send({ ...data, key, course: data.audience === 'course' ? data.course : data.link === 'course' ? linkCourse : '' }, confirmGroup(data, courses));
            toast(tr(`Notificación enviada a ${people(total)}.`, `Notification sent to ${people(total)}.`));
            sent();
        }
    });
    setup(box.querySelector('form'));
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
const confirmOne = (data) => confirmAction(tr(`Le llega a ${data.email.trim()}: «${titleOf(data)}».`, `${data.email.trim()} will get “${titleOf(data)}”.`), { label: tr('Enviar a 1 persona', 'Send to 1 person'), danger: false, title: tr('¿Enviarla a 1 persona?', 'Send it to 1 person?') });
// La misma pregunta que haría el servidor, con el número de personas a la vista y en el botón.
const confirmGroup = (data, courses) => ({ people: total }) => {
    const course = inLang(courses.find((item) => item.id === data.course)) || data.course;
    const title = titleOf(data);
    const text = data.audience === 'course' ? tr(`Les llega a los estudiantes de «${course}»: «${title}».`, `Students in “${course}” will get “${title}”.`) : tr(`Les llega a todos los estudiantes: «${title}».`, `All students will get “${title}”.`);
    return confirmAction(`${text} ${tr('Si te equivocas la puedes retirar, pero algunas personas ya la habrán leído.', 'If you make a mistake you can withdraw it, but some people will have already read it.')}`, { label: tr(`Enviar a ${people(total)}`, `Send to ${people(total)}`), danger: false, title: tr(`¿Enviarla a ${people(total)}?`, `Send it to ${people(total)}?`) });
};

function setup(form) {
    const { elements } = form;
    const preview = form.querySelector('[data-preview]');
    const reach = form.querySelector('[data-reach]');
    let language = 'en';
    let turn = 0;
    let asked = '';

    // A cuántas personas les llegaría. Solo vale la última respuesta.
    async function count() {
        const { audience, course, kind } = formData(form);
        const question = JSON.stringify([audience, audience === 'course' ? course : '', kind, audience === 'user' ? elements.email.value.trim() : '']);
        if (question === asked) return;
        asked = question;
        const mine = turn += 1;
        reach.classList.remove('is-none');
        if (audience === 'user') { reach.textContent = elements.email.value.trim() ? tr('Le llegará a 1 persona, si hay una cuenta activa con ese correo.', 'It will reach 1 person, if there’s an active account with that email address.') : ''; return; }
        if (audience === 'course' && !course) { reach.textContent = tr('Elige el curso para saber a cuántas personas les llegará.', 'Choose the course to see how many people it will reach.'); return; }
        const total = await Notices.audience({ audience, course, kind }).catch(() => null);
        if (mine !== turn || !form.isConnected) return;
        reach.classList.toggle('is-none', total === 0);
        reach.textContent = total === null ? tr('No se pudo contar a cuántas personas les llegará. Te lo preguntaremos antes de enviarla.', 'We couldn’t count how many people it will reach. We’ll check with you before sending it.')
            : total === 0 ? (kind === 'news' ? tr('No le llegará a nadie: ninguna de estas personas aceptó recibir novedades.', 'It won’t reach anyone: none of these people agreed to receive news.') : tr('No le llegará a nadie: todavía no hay estudiantes ahí.', 'It won’t reach anyone: there are no students there yet.')) : tr(`Le llegará a ${people(total)}.`, `It will reach ${people(total)}.`);
        if (total === null) asked = '';
    }

    function draw() {
        const data = formData(form);
        const visible = { course: data.audience === 'course', user: data.audience === 'user', 'link-course': data.link === 'course' && data.audience !== 'course' };
        for (const part of form.querySelectorAll('[data-when]')) part.hidden = !visible[part.dataset.when];
        elements.course.required = visible.course;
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
    form.addEventListener('click', (event) => {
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
    draw();
}
