// Vistas del aviso a todos los pendientes de un curso: escribir, revisar en los dos idiomas y ver cómo va el envío.
import { esc, plural } from '../core/format.js';
import { field, select } from '../core/html.js';
import { tr, named, locale } from '../core/language.js';
import { leadMail } from './leads.js';

const TOKEN = tr('{nombre}', '{name}');
const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));
const inEnglish = (list) => list.filter((lead) => lead.language === 'en').length;

// A quiénes les falta el aviso, por curso: ni avisados ni con el curso ya comprado. De la más antigua a la más nueva.
export function waitingByCourse(leads) {
    const courses = new Map();
    for (const lead of [...leads].reverse().filter((item) => !item.notified_at && !item.enrolled)) {
        const course = courses.get(lead.course_id) ?? { id: lead.course_id, title: named(lead, 'course_title'), leads: [] };
        course.leads.push(lead);
        courses.set(lead.course_id, course);
    }
    return [...courses.values()].sort((a, b) => a.title.localeCompare(b.title, locale()));
}

// El texto de partida: el mismo del correo individual, con el nombre por llenar.
export function noticeDraft(lead, link = '') {
    const draft = (language) => leadMail({ ...lead, name: TOKEN, language }, { onSale: true, link });
    const [en, es] = [draft('en'), draft('es')];
    return { subject_en: en.subject, body_en: en.body, subject_es: es.subject, body_es: es.body };
}

// Lo que recibe cada persona, en el idioma en que se anotó y con su nombre de pila.
export function noticeFor(lead, values) {
    const language = lead.language === 'en' ? 'en' : 'es';
    const first = lead.name.trim().split(/\s+/)[0];
    const fill = (text) => text.replace(/\{(?:nombre|name)\}/gi, () => first);
    return { subject: fill(values[`subject_${language}`]), body: fill(values[`body_${language}`]) };
}

const amounts = (leads) => {
    const en = inEnglish(leads);
    // Todas en un idioma: basta con decirlo.
    if (!en || en === leads.length) return `${people(leads.length)}, ${en ? tr('en inglés', 'in English') : tr('en español', 'in Spanish')}`;
    return tr(`${people(leads.length)}: ${en} en inglés y ${leads.length - en} en español`, `${people(leads.length)}: ${en} in English and ${leads.length - en} in Spanish`);
};
const foot = (buttons) => `<div class="adm-form-foot"><p class="adm-error" role="alert"></p>${buttons}</div>`;

// Paso 1. `remaining`: correos que el servicio todavía puede enviar hoy (null si no se sabe).
export function noticeForm({ courses, course, values }) {
    const texts = (language, name) => `${field(`subject_${language}`, `${tr('Asunto', 'Subject')} (${name})`, values[`subject_${language}`], { required: true, wide: true, attrs: `maxlength="160" lang="${language}"` })}${field(`body_${language}`, `${tr('Mensaje', 'Message')} (${name})`, values[`body_${language}`], { type: 'textarea', required: true, wide: true, attrs: `maxlength="10000" rows="7" lang="${language}"` })}`;
    return `<form novalidate class="adm-mailing"><h2>${tr('Avisar a todos los pendientes', 'Notify everyone waiting')}</h2>
        <div class="adm-form">${courses.length > 1 ? select('course', tr('Curso', 'Course'), courses.map((item) => [item.id, `${item.title} (${item.leads.length})`]), course.id, { wide: true }) : ''}</div>
        <p class="adm-note"><strong>${courses.length > 1 ? '' : `${esc(course.title)}. `}${esc(amounts(course.leads))}.</strong> ${tr('Cada persona recibe su propio correo, en el idioma en que se anotó: nadie ve las direcciones de las demás.', 'Each person gets their own email, in the language they signed up in: nobody sees the other addresses.')}</p>
        <div class="adm-form">${texts('en', tr('inglés', 'English'))}${texts('es', tr('español', 'Spanish'))}</div>
        <p class="adm-muted adm-small">${tr(`${TOKEN} se cambia por el nombre de cada persona. El nombre de la escuela se agrega solo al final.`, `${TOKEN} is replaced with each person’s first name. The school’s name is added at the end automatically.`)}</p>
        ${foot(`<button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Revisar', 'Review')}</button>`)}</form>`;
}

// Paso 2: tal como le llega a alguien de cada idioma. Si nadie lo recibe en un idioma, se dice.
export function noticeReview({ course, values, remaining = null, from = '', demo = false }) {
    const sample = (language, name) => {
        const list = course.leads.filter((lead) => (lead.language === 'en' ? 'en' : 'es') === language);
        const { subject, body } = noticeFor(list[0] ?? { name: tr('Ana', 'Ana'), language }, values);
        return `<section class="adm-mailing-mail"><h3>${name} <span class="adm-muted adm-small">${list.length ? people(list.length) : tr('nadie por ahora', 'nobody right now')}</span></h3><div lang="${language}"><strong>${esc(subject)}</strong><p class="adm-pre">${esc(body)}</p><p class="adm-mailing-sign">Solara Field School</p></div></section>`;
    };
    const now = remaining === null ? course.leads.length : Math.min(remaining, course.leads.length);
    return `<form novalidate class="adm-mailing"><h2>${tr('Revisa antes de enviar', 'Check before sending')}</h2>
        <p>${tr(`Se enviarán <strong>${plural(now, 'correo', 'correos')}</strong> sobre «${esc(course.title)}», uno por persona.`, `<strong>${plural(now, 'email', 'emails')}</strong> about “${esc(course.title)}” will be sent, one per person.`)}${demo ? ` ${tr('En la demostración no sale ningún correo.', 'In the demo no email is sent.')}` : from ? ` ${tr(`Salen desde ${esc(from)}.`, `They’re sent from ${esc(from)}.`)}` : ''}</p>
        ${now < course.leads.length ? `<p class="adm-note">${tr(`Hoy el servicio de correo solo permite ${now} más. A ${people(course.leads.length - now)} le tocará otro día: seguirán en «Por avisar».`, `Today the email service only allows ${now} more. ${people(course.leads.length - now)} will have to wait for another day and will stay in “To notify”.`)}</p>` : ''}
        <div class="adm-mailing-mails">${sample('en', tr('En inglés', 'In English'))}${sample('es', tr('En español', 'In Spanish'))}</div>
        <details class="adm-optional"><summary>${tr('Ver a quiénes', 'See who')} (${course.leads.length})</summary><ul class="adm-list">${course.leads.map((lead) => `<li><span>${esc(lead.name)}<br><span class="adm-muted adm-small">${esc(lead.email)}</span></span><span class="adm-muted adm-small">${lead.language === 'en' ? tr('Inglés', 'English') : tr('Español', 'Spanish')}</span></li>`).join('')}</ul></details>
        <p class="adm-muted adm-small">${tr('Un correo enviado no se puede retirar. Al enviarse, cada persona queda como avisada.', 'A sent email can’t be withdrawn. Once it’s sent, each person is marked as notified.')}</p>
        ${foot(`<button class="adm-btn ghost" type="button" data-back>${tr('Volver a editar', 'Back to editing')}</button><button class="adm-btn" type="submit"${now ? '' : ' disabled'}>${tr(`Enviar ${plural(now, 'correo', 'correos')}`, `Send ${plural(now, 'email', 'emails')}`)}</button>`)}</form>`;
}

// Paso 3: el avance y, al terminar o parar, el resultado exacto.
export function noticeProgress({ total, sent = 0, skipped = 0, failed = [], state = 'sending', reason = '' }) {
    const done = sent + skipped + failed.length;
    const left = total - done;
    const title = state === 'sending' ? tr('Enviando', 'Sending') : left || failed.length ? tr('No salieron todos', 'Not all of them were sent') : tr('Listo', 'Done');
    const extra = [skipped && tr(`${people(skipped)} ya tenía el aviso o el curso: no se le escribió.`, `${people(skipped)} had already been notified or had the course, so they weren’t written to.`),
        failed.length && tr(`No se pudo enviar a: ${failed.map((lead) => lead.name).join(', ')}. Siguen en «Por avisar».`, `Could not be sent to: ${failed.map((lead) => lead.name).join(', ')}. They stay in “To notify”.`),
        state !== 'sending' && left && tr(`Faltan ${left}: siguen en «Por avisar».`, `${left} still to go: they stay in “To notify”.`), reason].filter(Boolean);
    return `<form novalidate class="adm-mailing"><h2>${title}</h2><progress max="${total}" value="${done}" aria-label="${tr('Avance del envío', 'Sending progress')}"></progress>
        <p role="status"><strong>${tr(`${sent} de ${plural(total, 'correo enviado', 'correos enviados')}`, `${sent} of ${plural(total, 'email', 'emails')} sent`)}</strong></p>${extra.map((text) => `<p>${esc(text)}</p>`).join('')}
        ${state === 'sending' ? `<p class="adm-muted adm-small">${tr('Deja esta ventana abierta. Si la cierras, el envío se detiene y lo que falta queda pendiente.', 'Keep this window open. If you close it, sending stops and the rest stays pending.')}</p>` : ''}
        <div class="adm-form-foot">${state === 'sending' ? `<button class="adm-btn ghost" type="button" data-stop>${tr('Detener', 'Stop')}</button>` : `<button class="adm-btn" type="button" data-close>${tr('Cerrar', 'Close')}</button>`}</div></form>`;
}
