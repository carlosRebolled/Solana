// Escribirle a una persona del equipo o a varias: el mensaje se propone aquí, se puede cambiar y se manda desde el correo de quien dirige.
// Solara no envía nada. A varias personas van en copia oculta, para que no vean los correos de las demás.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { titleOf } from './campus-training.js';

const LONGEST = 1900; // algunos programas de correo cortan un enlace más largo

export const mailtoHref = (emails, subject, body) => `mailto:${emails.length === 1 ? encodeURIComponent(emails[0]) : ''}?${emails.length > 1 ? `bcc=${emails.map(encodeURIComponent).join(',')}&` : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;

/** El texto que se propone. A una persona se le dice lo que le falta; a varias, solo los cursos, sin decir quién va atrasado. */
export function reminderText({ name, track: courses }, people, site = new URL('./campus.html#inicio', location.href).href) {
    // A una sola persona, con su propia fecha si le dieron más días.
    const track = courses.map((course) => ({ ...course, dueOn: (people.length === 1 && people[0].courses.find((row) => row.course === course.id)?.dueOn) || course.dueOn }));
    const pending = track.filter((course) => people.some((member) => member.courses.some((row) => row.course === course.id && row.state !== 'finished')));
    const plain = (course) => `- ${tr(course.titleEs, course.titleEn || course.titleEs)}${course.dueOn ? ` (${tr('fecha límite:', 'due')} ${day(course.dueOn)})` : ''}`;
    const hello = people.length === 1 ? tr(`Hola, ${people[0].name}:`, `Hi ${people[0].name},`) : tr('Hola a todo el equipo:', 'Hi everyone,');
    return [hello, '', pending.length ? tr(`Te escribo por la formación de ${name}. Todavía hay cursos por terminar:`, `I’m writing about your ${name} training. There are still courses to finish:`) : tr(`Te escribo por la formación de ${name}.`, `I’m writing about your ${name} training.`),
        ...pending.map(plain), '', `${tr('Puedes seguir aquí:', 'You can pick up here:')} ${site}`, '', tr('Gracias.', 'Thank you.')].join('\n');
}

export function openReminder(org, people, tools) {
    const emails = people.map((row) => row.email);
    const subject = tr(`Tu formación en ${org.name}`, `Your ${org.name} training`);
    const dialog = document.createElement('dialog');
    dialog.className = 'keys-dialog remind-dialog';
    dialog.setAttribute('aria-labelledby', 'remind-title');
    dialog.innerHTML = `<div class="section-dialog-head"><h2 id="remind-title">${people.length === 1 ? tr(`Escribirle a ${esc(people[0].name)}`, `Write to ${esc(people[0].name)}`) : tr(`Escribirles a ${people.length} personas`, `Write to ${people.length} people`)}</h2><button class="icon-btn" type="button" data-close aria-label="${tr('Cerrar', 'Close')}">✕</button></div>
        <div class="remind-body"><p class="muted">${people.length === 1 ? esc(emails[0]) : people.map((row) => esc(row.name)).join(', ')}</p>
        <label for="remind-text">${tr('Mensaje', 'Message')}</label><textarea id="remind-text" rows="11">${esc(reminderText(org, people))}</textarea>
        <p class="muted">${tr('Sale desde tu correo, no desde Solara.', 'It is sent from your own email, not by Solara.')}${people.length > 1 ? ` ${tr('Van en copia oculta: nadie ve los correos de los demás.', 'They go in blind copy: nobody sees the others’ addresses.')}` : ''}</p>
        <div class="remind-actions"><a class="btn btn-primary" data-mail>${tools.icon('mail')} ${tr('Abrir en mi correo', 'Open in my email')}</a><button class="btn btn-outline" type="button" data-copy="text">${tr('Copiar mensaje', 'Copy message')}</button><button class="btn btn-outline" type="button" data-copy="emails">${count(emails.length, 'Copiar correo', 'Copiar correos', 'Copy address', 'Copy addresses').replace(/^\d+ /, '')}</button></div><p class="profile-status" role="status"></p></div>`;
    const text = dialog.querySelector('textarea');
    const mail = dialog.querySelector('[data-mail]');
    const status = dialog.querySelector('[role="status"]');
    const aim = () => {
        const href = mailtoHref(emails, subject, text.value);
        mail.hidden = href.length > LONGEST;
        if (mail.hidden) mail.removeAttribute('href'); else mail.href = href;
        if (mail.hidden) status.textContent = tr('Son muchas personas o el mensaje es largo: copia los correos y el mensaje en tu correo.', 'That’s a lot of people or a long message: copy the addresses and the message into your email.');
    };
    text.addEventListener('input', aim);
    dialog.addEventListener('click', async (event) => {
        if (event.target === dialog || event.target.closest('[data-close]')) { dialog.close(); return; }
        const what = event.target.closest('[data-copy]')?.dataset.copy;
        if (!what) return;
        try {
            await navigator.clipboard.writeText(what === 'emails' ? emails.join(', ') : text.value);
            status.textContent = what === 'emails' ? tr('Correos copiados.', 'Addresses copied.') : tr('Mensaje copiado.', 'Message copied.');
        } catch { status.textContent = tr('No se pudo copiar. Selecciona el texto y cópialo.', 'It could not be copied. Select the text and copy it.'); }
    });
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    aim();
    dialog.showModal();
}
