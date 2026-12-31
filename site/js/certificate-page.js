// Verificar un certificado (certificate.html?folio=SFS-XXXX-XXXX). Es la página pública que enlaza
// LinkedIn: muestra solo lo impreso en el certificado (nombre, curso, clases y fecha), nunca el correo. Con un folio que existe se ve
// ese certificado; la muestra (con «sin validez») queda solo para enseñar dónde buscar el número.
import { backend } from './backend.js';
import { courses, englishCourses, demoAccount, pageHref } from './data.js';
import { $, tr, t, esc, lang, onLanguage, readProgress } from './ui.js';
import { skillLines } from './course-quality.js';
import { displayName } from './profile.js';
import { normalizeFolio, demoFolio, isDemoFolio, verifyCertificate, verifyUrl } from './certificates.js';

const root = $('verify');
let folio = normalizeFolio(new URLSearchParams(location.search).get('folio'));
let result = folio ? { state: 'loading' } : null; // { state: 'valid' | 'revoked' | 'missing' | 'error' | 'demo', certificate }

const day = (value) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'es-CR', { dateStyle: 'long' }).format(new Date(value));

// En la demostración solo existen los certificados de ejemplo de la cuenta de demostración, de los
// cursos que se terminaron en este navegador.
function demoLookup(id) {
    if (!isDemoFolio(id)) return { state: 'missing' };
    const done = readProgress();
    const course = courses.find((item) => demoFolio(item.id) === id && item.lessons.length && item.lessons.every((_, index) => done.has(`${item.id}:${index}`)));
    if (!course) return { state: 'missing' };
    return { state: 'demo', certificate: { folio: id, course: course.id, name: displayName(t(demoAccount.name)), titleEs: course.title, titleEn: englishCourses[course.id]?.[0] ?? course.title, lessons: course.lessons.length, issuedAt: new Date().toISOString() } };
}

async function check() {
    if (!folio) { result = null; return render(); }
    result = { state: 'loading' };
    render();
    if (!backend) result = demoLookup(folio);
    else {
        try {
            const certificate = await verifyCertificate(folio);
            result = !certificate ? { state: 'missing' } : { state: certificate.valid ? 'valid' : 'revoked', certificate };
        } catch {
            result = { state: 'error' };
        }
    }
    render();
    $('verify-result')?.focus();
}

// La constancia de competencias de una ruta: cursos, evaluación y lo que la persona sabe hacer.
function recordView(c) {
    const both = (row, name) => tr(row[`${name}_es`] || row[`${name}_en`], row[`${name}_en`] || row[`${name}_es`]);
    const skills = c.courses.flatMap((course) => skillLines(both(course, 'skills')));
    return `<div class="verify-result ${c.valid ? 'is-good' : 'is-bad'}" id="verify-result" tabindex="-1" role="status">
        <h2>${c.valid ? tr('Constancia auténtica', 'Genuine record') : tr('Constancia anulada', 'Revoked record')}</h2><p>${c.valid ? tr('Solara emitió esta constancia de competencias y es válida.', 'This competency record was issued by Solara and is valid.') : tr('Solara emitió esta constancia, pero la anuló. Ya no es válida.', 'Solara issued this record but revoked it. It is no longer valid.')}</p>
        <dl class="verify-facts">
            <div><dt>${tr('Otorgada a', 'Awarded to')}</dt><dd>${esc(c.name)}</dd></div>
            <div><dt>${tr('Ruta', 'Path')}</dt><dd>${esc(tr(c.titleEs, c.titleEn))}</dd></div>
            <div><dt>${tr('Cursos terminados', 'Courses completed')}</dt><dd>${c.courses.map((course) => esc(both(course, 'title'))).join('<br>')}</dd></div>
            <div><dt>${tr('Evaluación final aprobada', 'Final assessment passed')}</dt><dd>${esc(tr(c.evaluationEs, c.evaluationEn))}</dd></div>
            ${skills.length ? `<div><dt>${tr('Competencias', 'Competencies')}</dt><dd>${skills.map(esc).join('<br>')}</dd></div>` : ''}
            <div><dt>${tr('Fecha de emisión', 'Issue date')}</dt><dd>${day(c.issuedAt)}</dd></div>
            <div><dt>${tr('Folio', 'Number')}</dt><dd class="verify-folio">${esc(c.folio)}</dd></div>
        </dl>
        <p class="verify-note">${tr('Confirma que la persona terminó los cursos de la ruta y aprobó un trabajo que calificó el equipo de Solara. No es un título oficial ni una acreditación profesional.', 'It confirms the person finished the path’s courses and passed an assessment graded by the Solara team. It is not an official degree or a professional accreditation.')}</p></div>`;
}

function resultView() {
    if (!result) return '';
    if (result.state === 'loading') return `<p class="verify-result" role="status">${tr('Revisando el folio…', 'Checking the number…')}</p>`;
    if (result.state === 'error') return `<div class="verify-result is-bad" id="verify-result" tabindex="-1" role="status"><h2>${tr('No se pudo revisar', 'Could not check')}</h2><p>${tr('Hubo un problema de conexión. Vuelve a intentarlo en unos minutos.', 'There was a connection problem. Please try again in a few minutes.')}</p></div>`;
    if (result.state === 'missing') {
        return `<div class="verify-result is-bad" id="verify-result" tabindex="-1" role="status"><h2>${tr('No encontramos ese folio', 'Number not found')}</h2>
            <p>${tr(`No hay ningún certificado de Solara con el folio <strong>${esc(folio)}</strong>. Revisa que esté bien escrito.`, `There is no Solara certificate with number <strong>${esc(folio)}</strong>. Check that it is spelled correctly.`)}</p>
            ${backend ? '' : `<p>${tr('Esta es la versión de demostración: solo se pueden revisar los folios de ejemplo (SFS-DEMO-…) de los cursos que la cuenta de demostración terminó en este navegador.', 'This is the demo: only the sample numbers (SFS-DEMO-…) of the courses the demo account finished in this browser can be checked.')}</p>`}</div>`;
    }
    const c = result.certificate;
    if (c.kind === 'path') return recordView(c);
    // El curso puede haber salido del catálogo: entonces no hay a dónde llevar.
    const course = courses.find((item) => item.id === c.course && !item.archived);
    const status = {
        valid: [tr('Certificado auténtico', 'Genuine certificate'), tr('Este certificado lo emitió Solara y es válido.', 'This certificate was issued by Solara and is valid.'), 'is-good'],
        revoked: [tr('Certificado anulado', 'Revoked certificate'), tr('Solara emitió este certificado, pero lo anuló. Ya no es válido.', 'Solara issued this certificate but revoked it. It is no longer valid.'), 'is-bad'],
        demo: [tr('Certificado de demostración', 'Demo certificate'), tr('Es un ejemplo de la versión de demostración: no tiene validez.', 'This is a sample from the demo: it is not valid.'), 'is-demo']
    }[result.state];
    return `<div class="verify-result ${status[2]}" id="verify-result" tabindex="-1" role="status">
        <h2>${status[0]}</h2><p>${status[1]}</p>
        <dl class="verify-facts">
            <div><dt>${tr('Otorgado a', 'Awarded to')}</dt><dd>${esc(c.name)}</dd></div>
            <div><dt>${tr('Curso', 'Course')}</dt><dd>${esc(tr(c.titleEs, c.titleEn))}</dd></div>
            <div><dt>${tr('Clases completadas', 'Lessons completed')}</dt><dd>${c.lessons}</dd></div>
            <div><dt>${tr('Fecha de emisión', 'Issue date')}</dt><dd>${day(c.issuedAt)}</dd></div>
            <div><dt>${tr('Folio', 'Number')}</dt><dd class="verify-folio">${esc(c.folio)}</dd></div>
            <div><dt>${tr('Institución', 'Issued by')}</dt><dd>Solara</dd></div>
        </dl>
        ${course ? `<a class="d-btn is-ghost verify-course" href="${esc(pageHref('course', course.id, lang()))}">${tr('Ver este curso', 'See this course')}</a>` : ''}
        <p class="verify-note">${tr('Es un certificado de finalización: confirma que la persona completó todas las clases del curso. No es una acreditación profesional oficial.', 'This is a certificate of completion: it confirms the person completed every lesson of the course. It is not an official professional accreditation.')}</p></div>`;
}

// El certificado de verdad, con los datos que devolvió el folio.
let drawing = 0;
async function drawCertificate() {
    const box = root.querySelector('.verify-paper');
    const c = result.certificate;
    if (c.kind === 'path') return box.remove();
    const turn = ++drawing;
    try {
        const { drawDiploma } = await import('./diploma.js');
        const canvas = document.createElement('canvas');
        await drawDiploma({ language: lang(), name: c.name, title: tr(c.titleEs, c.titleEn || c.titleEs), lessons: c.lessons, issuedAt: c.issuedAt, folio: c.folio, verify: verifyUrl(c.folio), state: result.state }, { canvas, pixels: 1900 });
        if (turn !== drawing || !box.isConnected) return;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', tr(`Certificado de ${c.name}`, `Certificate of ${c.name}`));
        box.replaceChildren(canvas);
    } catch { box.remove(); } // sin el dibujo, los datos usan todo el ancho
}

// Muestra del diploma con «SFS-XXXX-XXXX» para saber dónde buscar el folio. La dibuja el mismo código del certificado de verdad
// (diploma.js), con su marca de agua «sin validez». Si no se puede dibujar, no queda un hueco: el formulario usa todo el ancho.
async function drawSample() {
    const box = root.querySelector('.verify-sample');
    const course = courses.find((item) => item.id === 'campo') ?? courses[0];
    if (!course) { box.remove(); return; }
    const turn = ++drawing;
    try {
        const { drawDiploma } = await import('./diploma.js');
        const canvas = document.createElement('canvas');
        await drawDiploma({
            language: lang(), name: tr('Nombre de la persona', 'Full name'), title: tr(course.title, englishCourses[course.id]?.[0] ?? course.title),
            lessons: course.lessons.length, issuedAt: new Date().toISOString(), folio: 'SFS-XXXX-XXXX', state: 'demo'
        }, { canvas, pixels: 1400 });
        if (turn !== drawing || !box.isConnected) return; // se redibujó mientras tanto (cambio de idioma)
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', tr('Ejemplo de certificado: el folio está abajo, a la derecha de la fecha', 'Sample certificate: the number is at the bottom, to the right of the date'));
        // En el celular el folio del diploma se ve muy chico: se dice dónde está. El lector de pantalla ya lo oye en el nombre de la imagen.
        const note = Object.assign(document.createElement('p'), { className: 'verify-note', textContent: tr('El folio está abajo, a la derecha de la fecha.', 'The number is at the bottom, to the right of the date.') });
        note.setAttribute('aria-hidden', 'true');
        box.replaceChildren(canvas, note);
    } catch { box.remove(); }
}

const folioHelp = () => tr('Escribe el folio como aparece en el certificado, por ejemplo SFS-7K3Q-X9M2.', 'Enter the number as printed on the certificate, for example SFS-7K3Q-X9M2.');

function render() {
    // Al redibujar (por ejemplo, al cambiar de idioma) se conserva lo que la persona ya escribió, y su error.
    const field = $('verify-code');
    const typed = field?.value ?? folio ?? '';
    const invalid = field?.hasAttribute('aria-invalid');
    const title = `<h1>${tr('Verificar un certificado', 'Verify a certificate')}</h1>`;
    const found = Boolean(result?.certificate);
    const form = `<form class="verify-form" id="verify-form" novalidate>
                <label for="verify-code">${tr('Folio del certificado', 'Certificate number')}</label>
                <div class="verify-row"><input id="verify-code" type="text" autocomplete="off" spellcheck="false" maxlength="20" placeholder="SFS-XXXX-XXXX" value="${esc(found && typed === folio ? '' : typed)}" aria-describedby="verify-msg"${invalid ? ' aria-invalid="true"' : ''}>
                <button class="d-btn is-primary" type="submit">${tr('Verificar', 'Verify')}</button></div>
                <p class="form-message" id="verify-msg" role="status" aria-live="polite">${invalid ? folioHelp() : ''}</p>
            </form>`;
    // Con un certificado, el resultado va de primero y el diploma al lado (debajo, en el celular). Sin él, el formulario y la muestra.
    root.innerHTML = found
        ? `<header class="article-head"><div class="d-wrap article-wrap verify-grid is-found"><div class="verify-ask"><div class="article-titles">${title}</div>${resultView()}</div><div class="verify-paper"></div></div></header>
        <section class="article-reading"><div class="d-wrap article-wrap verify-again"><h2>${tr('Verificar otro certificado', 'Verify another certificate')}</h2>${form}</div></section>`
        : `<header class="article-head"><div class="d-wrap article-wrap verify-grid"><div class="verify-ask"><div class="article-titles">${title}
            <p class="article-intro">${tr('Escribe el folio que aparece en el certificado para comprobar que lo emitió Solara. Cualquier persona puede hacerlo: no necesitas una cuenta ni iniciar sesión.', 'Enter the number printed on the certificate to check that Solara issued it. Anyone can do it: you don’t need an account or to sign in.')}</p></div>
            ${form}${resultView()}</div><div class="verify-sample"></div></div></header>`;
    // Mientras se revisa el folio no se enseña la muestra: diría «sin validez» justo antes de un certificado que sí vale.
    if (found) drawCertificate(); else if (result?.state !== 'loading') drawSample();
    $('verify-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const next = normalizeFolio($('verify-code').value);
        if (!next) {
            $('verify-code').setAttribute('aria-invalid', 'true');
            $('verify-msg').textContent = folioHelp();
            $('verify-code').focus();
            return;
        }
        folio = next;
        $('verify-code').value = folio;
        $('verify-code').removeAttribute('aria-invalid');
        history.replaceState(null, '', verifyUrl(folio));
        check();
    });
}

onLanguage(render);
if (folio) check();
