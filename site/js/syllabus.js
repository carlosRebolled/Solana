// «Descargar el programa (PDF)» de la ficha de un curso: pide nombre y correo, y arma el PDF en el navegador con lo que dice el sitio.
// Con servidor se guarda quién lo pidió (/api/courses/:id/syllabus); en la demostración no se guarda nada.
import { backend, account, api } from './backend.js';
import { tr, lang, esc, t, courseText, levelText } from './ui.js';
import { pageUrl } from './data.js';
import { formMessage, formErrors, clearCorrected } from './field-error.js';
import { working } from './feel.js';
import { warnOnLeave } from './notify.js';
import { saveFile } from './save-file.js';
import { shortDate } from './course-sale.js';

const ID = 'syllabus-dialog';

// El archivo. El generador se pide aquí: casi nadie lo necesita al abrir la página.
async function syllabusFile(course) {
    const { statementPdf } = await import('./statements.js');
    const { title, description, lessons } = courseText(course);
    return statementPdf({
        language: lang(), title, subject: tr(`Programa del curso ${title}`, `Syllabus: ${title}`), kicker: tr('Programa del curso', 'Course syllabus'),
        facts: [
            [tr('Nivel', 'Level'), course.level ? levelText(course.level) : tr('Por definir', 'To be defined')],
            [tr('Clases', 'Lessons'), String(lessons.length)],
            [tr('Formato', 'Format'), tr('En línea, a tu ritmo', 'Online, self-paced')],
            [tr('Apertura', 'Opening'), course.launchDate ? shortDate(course.launchDate, lang()).text : course.state === 'available' ? tr('Ya abierto', 'Open now') : tr('Por anunciar', 'To be announced')]
        ],
        intro: [description, ...(course.audience ? [`${tr('Dirigido a', 'For')}: ${t(course.audience)}.`] : [])],
        columns: [{ label: tr('Clase', 'Lesson'), width: .36 }, { label: tr('Qué se trabaja', 'What it covers'), width: .64 }],
        rows: lessons.map(([name, text], index) => [`${index + 1}. ${name}`, text]),
        notes: [tr('Cada clase termina con un ejercicio en la libreta de campo.', 'Every lesson ends with a field notebook exercise.'), tr('El programa puede cambiar. La versión vigente está en la página del curso.', 'This syllabus may change. The current version is on the course page.')],
        page: (page, total) => tr(`Página ${page} de ${total}`, `Page ${page} of ${total}`),
        footer: pageUrl('course', course.id, lang())
    });
}

const form = (course) => {
    const user = backend ? account.user : null;
    return `<div class="dialog-heading"><h2 id="syllabus-title">${tr('Descargar el programa', 'Download the syllabus')}</h2>
            <form method="dialog"><button class="d-btn is-ghost is-small" aria-label="${tr('Cerrar', 'Close')}">${tr('Cerrar', 'Close')}</button></form></div>
        <p class="muted">${esc(tr(`Déjanos tu nombre y tu correo, y descarga el programa de «${courseText(course).title}» en PDF.`, `Leave your name and email, and download the syllabus for “${courseText(course).title}” as a PDF.`))}</p>
        <form class="notify-form" id="syllabus-form" novalidate>
            <label class="field"><span>${tr('Nombre', 'Name')}</span><input name="name" autocomplete="name" autocapitalize="words" maxlength="100" required value="${esc(user?.name ?? '')}"></label>
            <label class="field"><span>${tr('Correo electrónico', 'Email')}</span><input name="email" type="email" autocomplete="email" maxlength="254" required value="${esc(user?.email ?? '')}"></label>
            <label class="notify-trap" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
            <label class="check-field"><input name="marketing" type="checkbox"> <span>${tr('También quiero recibir el boletín de Solara por correo (opcional).', 'I’d also like to receive the Solara newsletter by email (optional).')}</span></label>
            <p class="muted">${tr('Guardamos tu nombre y tu correo para saber a quién le interesa el curso.', 'We keep your name and email to know who is interested in the course.')} <a href="./privacidad.html">${tr('Política de privacidad', 'Privacy policy')}</a></p>
            <p class="form-message" id="syllabus-message" role="status" aria-live="polite"></p>
            <button class="d-btn is-primary" type="submit">${tr('Descargar PDF', 'Download PDF')}</button>
        </form>`;
};

export function openSyllabus(course) {
    document.getElementById(ID)?.remove();
    const dialog = Object.assign(document.createElement('dialog'), { id: ID, className: 'cart-dialog notify-dialog', innerHTML: form(course) });
    dialog.setAttribute('aria-labelledby', 'syllabus-title');
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    const element = dialog.querySelector('#syllabus-form');
    const { name, email, marketing, website } = element.elements;
    element.addEventListener('input', ({ target }) => clearCorrected(element, target));
    const problem = (input) => {
        if (input === name && name.value.trim().length < 2) return tr('Escribe tu nombre.', 'Enter your name.');
        if (input === email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return tr('Escribe un correo válido.', 'Enter a valid email.');
        return '';
    };
    warnOnLeave(element, problem);
    element.addEventListener('submit', async (event) => {
        event.preventDefault();
        const wrong = [name, email].map((input) => [input, problem(input)]).filter(([, text]) => text);
        if (wrong.length) return formErrors(element, wrong);
        // El botón dice el paso que de verdad va: guardar los datos (solo con servidor) y crear el archivo.
        const button = element.querySelector('button[type=submit]');
        const creating = tr('Creando el PDF…', 'Creating the PDF…');
        let ready = working(button, backend ? tr('Guardando tus datos…', 'Saving your details…') : creating);
        try {
            if (backend) await api('POST', `/api/courses/${encodeURIComponent(course.id)}/syllabus`, { name: name.value, email: email.value, marketing: marketing.checked, website: website.value, language: lang() });
            ready();
            ready = working(button, creating);
            saveFile(await syllabusFile(course), `solara-${lang() === 'en' ? 'syllabus' : 'programa'}-${course.id}.pdf`);
            element.innerHTML = `<p class="notify-done" tabindex="-1">${tr('Programa descargado.', 'Syllabus downloaded.')}${backend ? '' : ` ${tr('Es una demostración: tus datos no se guardaron.', 'This is a demo: your details were not saved.')}`}</p>`;
            element.querySelector('.notify-done').focus();
        } catch (error) {
            formMessage(element, error.message || tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'), true, { name, email }[error.details?.field] ?? null);
        } finally {
            ready();
        }
    });
    dialog.showModal();
    ([name, email].find((input) => !input.value) ?? element.querySelector('[type=submit]')).focus();
}
