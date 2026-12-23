// Controlador de «Notificaciones»: lo enviado a la bandeja del campus, su detalle y la ventana para enviar otra.
import { refresh } from '../core/events.js';
import { plural } from '../core/format.js';
import { readFilters } from '../core/filters.js';
import { session } from '../core/state.js';
import { toast, busy, dialog, openWith, confirmAction, formData, bindFilters, bindRowMenus, goTo, listHref } from '../core/ui.js';
import { environment } from '../../js/environment.js';
import { schoolToday } from '../../js/course-sale.js';
import { Notices } from '../models/notifications.js';
import { Courses } from '../models/catalog.js';
import { noticesPage, noticePage, noticeForm, noticePreview, audienceText, audienceOf, statusOf, originOf, linkKey } from '../views/notifications.js';

const FILTERS = ['ver', 'q', 'para', 'estado'];
const BLANK = { audience: 'all', course: '', email: '', kind: 'notice', title_es: '', body_es: '', title_en: '', body_en: '', event_on: '', event_time: '', link: 'none' };
const isAdmin = () => session.me.role === 'admin';
const people = (total) => plural(total, 'persona', 'personas');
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
    const text = row.audience === 'user' ? `Desaparece de la bandeja de ${audienceText(row)}, la haya leído o no.` : `Desaparece de la bandeja de ${people(row.people)}, la hayan leído o no.`;
    if (!(await confirmAction(`${text} No se puede deshacer.`, { label: 'Retirar', title: '¿Retirar la notificación?' }))) return;
    await busy(button, async () => { await Notices.withdraw(row.id); toast('Notificación retirada.'); refresh(); });
}

// «Enviar otra igual»: los mismos textos y el mismo destino. Una fecha que ya pasó no se copia.
function copyOf(row) {
    const link = linkKey(row.link);
    const english = row.title_en !== row.title_es || row.body_en !== row.body_es;
    const upcoming = row.event_on >= schoolToday();
    return {
        audience: row.audience, course: row.course_id ?? (link === 'course' ? row.link.split('/').pop() : ''), email: row.person_email ?? '', kind: row.kind, title_es: row.title_es, body_es: row.body_es,
        title_en: english ? row.title_en : '', body_en: english ? row.body_en : '', event_on: upcoming ? row.event_on : '', event_time: upcoming ? row.event_time ?? '' : '', link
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
            if (data.audience === 'user' && !(await confirmOne(data))) throw Object.assign(new Error('No se envió.'), { code: 'cancelled' });
            const { people: total } = await Notices.send({ ...data, key, course: data.audience === 'course' ? data.course : data.link === 'course' ? linkCourse : '' }, confirmGroup(data, courses));
            toast(`Notificación enviada a ${people(total)}.`);
            sent();
        }
    });
    setup(box.querySelector('form'));
});

// Lo que falta se dice antes de preguntar «¿Enviarla?». El resto lo revisa el servidor.
function check(data, linkCourse) {
    const missing = data.audience === 'course' && !data.course ? ['course', 'Elige el curso.'] : data.audience === 'user' && !data.email.trim() ? ['email', 'Escribe el correo de la persona.']
        : data.title_es.trim().length < 3 ? ['title_es', 'Escribe el título, de 3 letras o más.'] : data.body_es.trim().length < 3 ? ['body_es', 'Escribe el texto, de 3 letras o más.']
            : data.link === 'course' && data.audience !== 'course' && !linkCourse ? ['link_course', 'Elige qué curso se abre al tocarla.'] : null;
    if (missing) throw Object.assign(new Error(missing[1]), { details: { field: missing[0] } });
}

const confirmOne = ({ email, title_es: title }) => confirmAction(`Le llega a ${email.trim()}: «${title.trim()}».`, { label: 'Enviar a 1 persona', danger: false, title: '¿Enviarla a 1 persona?' });
// La misma pregunta que haría el servidor, con el número de personas a la vista y en el botón.
const confirmGroup = (data, courses) => ({ people: total }) => {
    const to = data.audience === 'course' ? `Les llega a los estudiantes de «${courses.find((course) => course.id === data.course)?.title_es ?? data.course}»` : 'Les llega a todos los estudiantes';
    return confirmAction(`${to}: «${data.title_es.trim()}». Si te equivocas la puedes retirar, pero algunas personas ya la habrán leído.`, { label: `Enviar a ${people(total)}`, danger: false, title: `¿Enviarla a ${people(total)}?` });
};

function setup(form) {
    const { elements } = form;
    const preview = form.querySelector('[data-preview]');
    const reach = form.querySelector('[data-reach]');
    let language = 'es';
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
        if (audience === 'user') { reach.textContent = elements.email.value.trim() ? 'Le llegará a 1 persona, si hay una cuenta activa con ese correo.' : ''; return; }
        if (audience === 'course' && !course) { reach.textContent = 'Elige el curso para saber a cuántas personas les llegará.'; return; }
        const total = await Notices.audience({ audience, course, kind }).catch(() => null);
        if (mine !== turn || !form.isConnected) return;
        reach.classList.toggle('is-none', total === 0);
        reach.textContent = total === null ? 'No se pudo contar a cuántas personas les llegará. Te lo preguntaremos antes de enviarla.'
            : total === 0 ? (kind === 'news' ? 'No le llegará a nadie: ninguna de estas personas aceptó recibir novedades.' : 'No le llegará a nadie: todavía no hay estudiantes ahí.') : `Le llegará a ${people(total)}.`;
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
            counter.textContent = `${used} de ${counter.dataset.letters}`;
            counter.classList.toggle('is-near', used >= counter.dataset.letters * 0.9);
        }
        preview.innerHTML = noticePreview(data, language);
        const missing = language === 'en' && ![data.title_en, data.body_en].every((text) => text.trim());
        form.querySelector('[data-preview-note]').textContent = missing ? 'Lo que no escribas en inglés se lee en español.' : '';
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
    // Al escribir en inglés, la vista previa pasa sola a inglés, y al revés.
    form.addEventListener('focusin', ({ target }) => {
        const next = /_en$/.test(target.name ?? '') ? 'en' : /_es$/.test(target.name ?? '') ? 'es' : '';
        if (next && next !== language) form.querySelector(`[data-lang="${next}"]`).click();
    });
    draw();
}
