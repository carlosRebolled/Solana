// Historial académico, constancias de matrícula y requisitos para terminar un curso. Solo informan lo que Solara tiene
// guardado: no hay notas ni créditos universitarios, y se dice en la pantalla y en el papel.
import { findCourse, account, backend, demoAccount, mailboxes, saleState } from './data.js';
import { $, t, tr, lang, esc, levelText, lessonVideo, videoDuration } from './ui.js';
import { launchText } from './course-sale.js';
import { dayKey } from './campus-activity.js';
import { downloadStatement } from './campus-papers.js';
import { day, count, hours, holder, accessOf, emptyBox } from './campus-kit.js';

const SOURCES = { purchase: ['Compra', 'Purchase'], scholarship: ['Beca', 'Scholarship'], admin: ['Acceso dado por Solara', 'Access given by Solara'], free: ['Acceso gratuito', 'Free access'] };
const DISCLAIMER = () => tr('Es un documento informativo de Solara Field School. No es una acreditación oficial ni equivale a títulos, licencias o créditos universitarios.', 'This is an informational document from Solara Field School. It is not an official accreditation and is not equivalent to degrees, licenses or university credits.');

let painted = ''; // lo último que se dibujó en #record-body
let tools = null; // { icon, statCard, courseName, opensText, toast, items, sources, loadSources }

// ── Requisitos para terminar un curso ── los usan el historial y la ficha del curso (aula).
// `item`: un curso de la cuenta (con `done`, `completed`, `total`); `cert`: su certificado, si ya se emitió.
export function courseRequirements(item, { cert = null, opens = '' } = {}) {
    const missing = item.done.flatMap((done, index) => (done ? [] : [{ index, title: item.text.lessons[index][0] }]));
    return { opens, total: item.total, completed: item.completed, missing, lessonsDone: item.total > 0 && !missing.length, cert, finished: Boolean(cert && !cert.revoked) };
}
// La lista ya dibujada. `icon` y `opensText` son los del campus; `heading`, la etiqueta del título (o '' para no ponerlo).
export function requirementsList(item, { icon, opensText = () => '', cert = null, heading = 'h3' }) {
    const need = courseRequirements(item, { cert, opens: opensText(item.course) });
    // `same`: dice lo mismo en todos los cursos sin terminar; en el celular, el historial lo muestra una sola vez.
    const step = (state, title, text, same = false) => `<li data-state="${state}"${same ? ' class="need-same"' : ''}><span class="need-icon">${icon(state === 'done' ? 'check' : state === 'info' ? 'doc' : 'circle')}</span><div><strong>${title}${state === 'info' ? '' : `<span class="sr-only"> (${state === 'done' ? tr('listo', 'done') : tr('pendiente', 'pending')})</span>`}</strong><p class="muted">${text}</p></div></li>`;
    const links = need.missing.slice(0, 3).map(({ index, title }) => `<a href="#curso/${encodeURIComponent(item.id)}/${index + 1}">${index + 1}. ${esc(title)}</a>`);
    const rest = need.missing.length - links.length;
    const lessons = !need.total ? tr('Este curso todavía no tiene clases publicadas.', 'This course has no published lessons yet.')
        : need.lessonsDone ? tr('Ya viste todas.', 'You have seen them all.')
            : need.opens ? esc(need.opens)
                : `${tr(`Llevas ${need.completed} de ${need.total}.`, `You have done ${need.completed} of ${need.total}.`)} ${need.missing.length === 1 ? tr('Te falta', 'Still to do') : tr('Te faltan', 'Still to do')}: ${links.join(', ')}${rest > 0 ? ` ${tr(`y ${rest} más`, `and ${rest} more`)}` : ''}.`;
    const certificate = cert?.revoked ? tr('Fue anulado y ya no es válido.', 'It was revoked and is no longer valid.')
        : cert ? `${tr('Emitido', 'Issued')}: <a href="#certificados">${esc(cert.folio)}</a>.`
            : need.lessonsDone ? tr('Se está emitiendo: aparecerá en Certificados.', 'It is being issued: it will show up in Certificates.') : tr('Se emite solo, al completar la última clase.', 'It is issued automatically when you complete the last lesson.');
    return `<div class="need">${heading ? `<${heading} class="need-title">${tr('Qué necesitas para terminar', 'What you need to finish')}</${heading}>` : ''}
        <ul class="need-list">
            ${step(need.lessonsDone ? 'done' : 'pending', need.total ? tr(`Completar ${need.total === 1 ? 'la clase' : `las ${need.total} clases`}`, `Complete ${need.total === 1 ? 'the lesson' : `all ${need.total} lessons`}`) : tr('Completar las clases', 'Complete the lessons'), lessons)}
            ${step(need.finished ? 'done' : 'pending', tr('Recibir tu certificado', 'Get your certificate'), certificate, !cert && !need.lessonsDone)}
            ${step('info', tr('Sin examen final', 'No final exam'), `${tr('Las tareas del curso son para practicar: no hacen falta para el certificado.', 'Course assignments are for practice: you don’t need them for the certificate.')}${cert ? '' : ` ${tr('El certificado saldrá a nombre de', 'The certificate will be issued to')} <b>${esc(holder())}</b>. <a class="need-check" href="#perfil">${tr('Revisar mi nombre', 'Check my name')}</a>`}`, !cert)}
        </ul></div>`;
}

// ── Datos ──
// Duración de las clases: la del catálogo o, en la demostración, la de cada video (llega después).
const measured = new Map();
function secondsOf(course) {
    const list = course.durations ?? measured.get(course.id) ?? [];
    return course.lessons.length && list.length === course.lessons.length && list.every((value) => value > 0) ? list : null;
}
export async function measureVideos(items) {
    if (backend) return false;
    const missing = items.filter(({ course }) => !measured.has(course.id));
    await Promise.all(missing.map(async ({ course }) => measured.set(course.id, await Promise.all(course.lessons.map((_, index) => videoDuration(lessonVideo(course, index)))))));
    return missing.length > 0;
}

// Una fila por curso con acceso, del más antiguo al más nuevo. También quedan los que ahora no se pueden abrir y los ya
// certificados que salieron de la cuenta.
export function recordRows(items, { certificates = [] } = {}) {
    const certOf = (id) => certificates.find((cert) => cert.course === id) ?? null;
    const rows = items.map((item) => {
        const seconds = secondsOf(item.course);
        return {
            id: item.id, item, title: item.text.title, level: levelText(item.course.level), access: accessOf(item.id), lessons: item.total, done: item.completed, percent: item.percent, status: item.status,
            opens: tools.opensText(item.course), seconds: seconds && seconds.reduce((sum, value) => sum + value, 0), seen: seconds && seconds.reduce((sum, value, index) => sum + (item.done[index] ? value : 0), 0), cert: certOf(item.id)
        };
    });
    const known = () => new Set(rows.map((row) => row.id));
    const outside = (id, extra) => ({ id, item: null, title: tools.courseName(id), level: '', access: accessOf(id), lessons: null, done: null, percent: null, status: 'closed', opens: '', seconds: null, seen: null, cert: certOf(id), ...extra });
    if (backend) for (const id of new Set([...account.enrollments.map((entry) => entry.course), ...account.unavailable.map((entry) => entry.id)])) if (!known().has(id)) rows.push(outside(id));
    for (const cert of certificates) if (!known().has(cert.course)) rows.push(outside(cert.course, { title: tr(cert.titleEs, cert.titleEn || cert.titleEs), lessons: cert.lessons, done: cert.lessons, percent: 100, status: 'done' }));
    return rows.sort((a, b) => (a.access?.at ?? 0) - (b.access?.at ?? 0));
}
const statusText = (row) => (row.cert?.revoked ? tr('Certificado anulado', 'Certificate revoked') : row.status === 'done' ? tr('Completado', 'Completed') : row.status === 'closed' ? tr('No disponible por ahora', 'Not available right now')
    : row.opens || (row.status === 'active' ? tr('En curso', 'In progress') : tr('Sin empezar', 'Not started')));
const dateText = (row) => (row.access?.at ? day(row.access.at) : '—');
const sourceText = (row) => (row.access ? t(SOURCES[row.access.source] ?? SOURCES.free) : '');
const lessonsText = (row) => (row.lessons === null ? '—' : `${row.done} ${tr('de', 'of')} ${row.lessons}`);
const totals = (rows) => ({
    courses: rows.length, lessons: rows.reduce((sum, row) => sum + (row.done ?? 0), 0),
    seconds: rows.some((row) => row.seen !== null) ? rows.reduce((sum, row) => sum + (row.seen ?? 0), 0) : null,
    certificates: rows.filter((row) => row.cert && !row.cert.revoked).length
});

// ── Vista ──
function certificateCell(row, state) {
    if (row.cert) return `<a href="#certificados" class="rec-folio">${esc(row.cert.folio)}</a><small>${row.cert.demo ? tr('De demostración', 'Demo') : row.cert.revoked ? tr('Anulado', 'Revoked') : day(row.cert.issuedAt)}</small>`;
    if (state === 'loading') return `<span class="muted">${tr('Consultando…', 'Checking…')}</span>`;
    if (state === 'failed') return `<span class="muted">${tr('Sin consultar', 'Not checked')}</span>`;
    return row.status === 'done' ? `<span class="muted">${tr('En emisión', 'Being issued')}</span>` : row.lessons - row.done > 0 ? `<span class="muted">${tr(`Al completar ${row.lessons - row.done === 1 ? '1 clase más' : `${row.lessons - row.done} clases más`}`, `After ${count(row.lessons - row.done, '', '', 'more lesson', 'more lessons')}`)}</span>` : '—';
}
function body() {
    const items = tools.items();
    const sources = tools.sources();
    const rows = recordRows(items, sources);
    if (!rows.length) return emptyBox(tr('Tu historial empieza con tu primer curso. Cuando te matricules, aquí quedarán la fecha, tu avance y tu certificado.', 'Your record starts with your first course. Once you enroll, the date, your progress and your certificate will be kept here.'), '#catalogo', tr('Ver el catálogo', 'View the catalog'), 'cartago');
    const sum = totals(rows);
    const withHours = rows.some((row) => row.seconds !== null);
    const labels = [tr('Matrícula', 'Enrolled'), tr('Avance', 'Progress'), ...(withHours ? [tr('Horas de clase', 'Lesson hours')] : []), tr('Estado', 'Status'), tr('Certificado', 'Certificate')];
    const cells = (row) => [
        `${dateText(row)}${sourceText(row) ? `<small>${sourceText(row)}</small>` : ''}`,
        row.lessons === null ? '—' : `<span class="rec-progress"><span>${lessonsText(row)}</span><span class="cpl-bar" aria-hidden="true"><span style="width:${row.percent}%"></span></span></span>`,
        ...(withHours ? [row.seconds === null ? '—' : `<span class="rec-hours">${hours(row.seen)}</span> <small>${tr('de', 'of')} ${hours(row.seconds)}</small>`] : []),
        `<span class="campus-tag is-outline"${row.status === 'done' && !row.cert?.revoked ? '' : ' data-status="soon"'}>${esc(statusText(row))}</span>`,
        certificateCell(row, sources.certState)
    ];
    const open = rows.filter((row) => row.item?.total && row.status !== 'done');
    const enrolled = rows.filter((row) => row.access);
    return `<dl class="campus-stats${sum.seconds === null ? ' is-three' : ''}">${tools.statCard(tr('Cursos', 'Courses'), sum.courses, 'cap')}${tools.statCard(tr('Clases completadas', 'Lessons completed'), sum.lessons, 'check')}${sum.seconds === null ? '' : tools.statCard(tr('Horas de clase vistas', 'Lesson hours seen'), hours(sum.seconds), 'clock')}${tools.statCard(tr('Certificados vigentes', 'Valid certificates'), sources.certState === 'ready' ? sum.certificates : '—', 'award')}</dl>
        ${sources.certState === 'failed' ? `<p class="campus-quiet" role="status">${tr('No pudimos consultar tus certificados. Revisa tu conexión.', 'We couldn’t check your certificates. Check your connection.')} <button class="campus-link-btn" type="button" data-uni-retry>${tr('Volver a intentarlo', 'Try again')}</button></p>` : ''}
        <section class="campus-box" aria-labelledby="record-title"><div class="campus-section-head is-tight"><h2 id="record-title">${tr('Tus cursos', 'Your courses')}</h2><span class="campus-count">${count(rows.length, 'curso', 'cursos', 'course', 'courses')}</span></div>
            <div class="uni-wrap"><table class="rec-table"><thead><tr><th scope="col">${tr('Curso', 'Course')}</th>${labels.map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
                <tbody>${rows.map((row) => `<tr><th scope="row">${esc(row.title)}${row.level ? `<small>${esc(row.level)}</small>` : ''}</th>${cells(row).map((value, index) => `<td data-label="${labels[index]}"><div>${value}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div>
            <p class="muted rec-note">${DISCLAIMER()}${withHours ? ` ${tr('Las horas son la duración de los videos de las clases.', 'Hours are the length of the lesson videos.')}` : ''}</p></section>
        ${open.length ? `<section class="campus-box" aria-labelledby="needs-title"><div class="campus-section-head is-tight"><h2 id="needs-title">${tr('Qué te falta para terminar', 'What you still need to finish')}</h2></div>
            <ul class="rec-needs">${open.map((row) => `<li class="campus-sub-box"><h3>${esc(row.title)}</h3>${requirementsList(row.item, { icon: tools.icon, opensText: tools.opensText, cert: row.cert, heading: '' })}</li>`).join('')}</ul></section>` : ''}
        ${enrolled.length ? `<section class="campus-box rec-letters-box" aria-labelledby="letters-title"><div class="campus-section-head is-tight"><div><h2 id="letters-title">${tr('Constancia de matrícula', 'Proof of enrollment')}</h2><p class="campus-sub">${tr('Una hoja en PDF que dice en qué curso estás, desde cuándo y cuánto has avanzado. Sirve para informar a tu centro educativo o a tu trabajo.', 'A one-page PDF stating which course you are in, since when and how far along you are. Useful to inform your school or workplace.')}</p></div>
                ${enrolled.length > 1 ? `<button class="btn btn-outline btn-small" type="button" data-letter="">${tools.icon('download')} ${tr('De todos mis cursos', 'For all my courses')}</button>` : ''}</div>
            <ul class="rec-letters">${enrolled.map((row) => `<li class="campus-sub-box"><span><strong>${esc(row.title)}</strong><small class="muted">${tr('Desde el', 'Since')} ${dateText(row)}</small></span><button class="btn btn-outline btn-small" type="button" data-letter="${esc(row.id)}">${tools.icon('download')} ${tr('Descargar constancia', 'Download letter')}<span class="sr-only">: ${esc(row.title)}</span></button></li>`).join('')}</ul></section>` : ''}`;
}

export function recordView(items) {
    const any = items.length || (backend && account.enrollments.length);
    return `<div class="campus-page-head is-row"><div><h1 id="view-title">${tr('Historial académico', 'Academic record')}</h1>
            <p class="campus-sub">${tr('Lo que has estudiado en Solara: tus cursos, tu avance y tus certificados.', 'What you have studied at Solara: your courses, progress and certificates.')}</p></div>
            ${any ? `<div class="uni-actions"><button class="btn btn-outline btn-small" type="button" data-uni-print>${tools.icon('printer')} ${tr('Imprimir', 'Print')}</button><button class="btn btn-primary btn-small" type="button" id="record-pdf">${tools.icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button></div>` : ''}</div>
        ${backend ? '' : `<p class="campus-quiet">${tr('Demostración: los datos son de ejemplo y los documentos salen con el sello «sin validez».', 'Demo: the data is an example and documents are stamped “not valid”.')}</p>`}
        <div id="record-body" class="uni-stack">${painted = body()}</div>`;
}
export function repaintRecord() {
    const box = $('record-body');
    if (!box) return;
    const html = body();
    if (html === painted) return; // nada cambió: no se toca lo que la persona esté usando
    const letter = document.activeElement?.dataset?.letter;
    box.innerHTML = html;
    painted = html;
    if (letter !== undefined) [...box.querySelectorAll('[data-letter]')].find((button) => button.dataset.letter === letter)?.focus();
}

// ── Documentos en PDF ──
const shared = () => ({
    stamp: backend ? '' : tr('Demostración · sin validez', 'Demo · not valid'),
    footer: tr(`Para confirmar este documento, escribe a ${mailboxes.support}`, `To confirm this document, email ${mailboxes.support}`)
});
const person = () => [[tr('Estudiante', 'Student'), holder()], [tr('Correo', 'Email'), account.user?.email ?? demoAccount.email]];

export function recordDocument(rows) {
    const sum = totals(rows);
    const withHours = rows.some((row) => row.seconds !== null);
    const columns = [[tr('Curso', 'Course'), 0.3], [tr('Matrícula', 'Enrolled'), 0.19], [tr('Clases', 'Lessons'), 0.1], ...(withHours ? [[tr('Horas', 'Hours'), 0.1]] : []), [tr('Estado', 'Status'), withHours ? 0.14 : 0.2], [tr('Certificado', 'Certificate'), withHours ? 0.17 : 0.21]];
    return {
        title: tr('Historial académico', 'Academic record'), kicker: tr('Documento informativo', 'For information only'),
        facts: [...person(), ...(demoAccount.memberSince ? [[tr('Cuenta creada', 'Account created'), day(demoAccount.memberSince)]] : []), [tr('Fecha del documento', 'Document date'), day(dayKey())]],
        summary: [[String(sum.courses), tr('Cursos', 'Courses')], [String(sum.lessons), tr('Clases completadas', 'Lessons completed')], ...(sum.seconds === null ? [] : [[hours(sum.seconds), tr('Horas de clase vistas', 'Lesson hours seen')]]), [String(sum.certificates), tr('Certificados vigentes', 'Valid certificates')]],
        columns: columns.map(([label, width], index) => ({ label, width, ...(index === columns.length - 1 ? { align: 'right' } : {}) })),
        rows: rows.map((row) => [row.level ? `${row.title} · ${row.level}` : row.title, [dateText(row), sourceText(row)].filter(Boolean).join(' · '), lessonsText(row), ...(withHours ? [row.seconds === null ? '—' : hours(row.seconds)] : []), statusText(row), row.cert ? `${row.cert.folio}${row.cert.demo ? '' : ` ${day(row.cert.issuedAt)}`}` : '—']),
        notes: [`${DISCLAIMER()} ${tr('Cada estudiante marca sus clases al terminarlas; los cursos no tienen examen final.', 'Students mark each lesson when they finish it; courses have no final exam.')}${withHours ? ` ${tr('Las horas son la duración de los videos de cada curso.', 'Hours are the length of each course’s videos.')}` : ''}`,
            ...(rows.some((row) => row.cert && !row.cert.demo) ? [tr(`Cada certificado se comprueba con su folio en ${location.host}/certificado.`, `Each certificate can be verified with its number at ${location.host}/certificado.`)] : [])],
        ...shared()
    };
}

// Un curso reservado todavía no abre: no se puede decir que ya se está cursando. Solo Early Bird promete un día.
function letterProgress(row) {
    const course = findCourse(row.id);
    const state = course ? saleState(course) : 'closed';
    if (state === 'available') return tr(`A la fecha de este documento ha completado ${row.done} de ${row.lessons} ${row.lessons === 1 ? 'clase' : 'clases'}.`, `As of the date of this document, ${row.done} of ${row.lessons} ${row.lessons === 1 ? 'lesson has' : 'lessons have'} been completed.`);
    const opens = state === 'presale' && course.launchDate ? launchText(course.launchDate, lang()) : '';
    return opens ? tr(`Las clases de este curso se abren el ${opens}.`, `The lessons of this course open on ${opens}.`) : tr('Las clases de este curso no están abiertas por ahora.', 'The lessons of this course are not open right now.');
}
export function letterDocument(rows) {
    const [row] = rows;
    const one = rows.length === 1;
    const name = holder();
    return {
        title: tr('Constancia de matrícula', 'Proof of enrollment'), kicker: tr('Documento informativo', 'For information only'),
        facts: [...person(), [tr('Fecha del documento', 'Document date'), day(dayKey())]],
        intro: [tr('A quien corresponda:', 'To whom it may concern:'),
            one ? tr(`Solara Field School hace constar que ${name} tiene matrícula activa en el curso en línea «${row.title}»${row.access.at ? ` desde el ${dateText(row)}` : ''}.`, `Solara Field School confirms that ${name} ${row.access.at ? 'has been' : 'is'} enrolled in the online course “${row.title}”${row.access.at ? ` since ${dateText(row)}` : ''}.`)
                : tr(`Solara Field School hace constar que ${name} tiene matrícula activa en estos ${rows.length} cursos en línea.`, `Solara Field School confirms that ${name} is actively enrolled in these ${rows.length} online courses.`),
            `${one ? `${letterProgress(row)} ` : ''}${tr('Los cursos se estudian a ritmo propio, sin horario fijo.', 'Courses are self-paced, with no fixed schedule.')}`,
            tr('Se extiende a solicitud de la persona interesada.', 'Issued at the request of the person named above.'),
            tr('Firma: Jean Carlo Matute Jiménez, fundador y gerente general de Solara Field School.', 'Signed: Jean Carlo Matute Jiménez, Founder and General Manager of Solara Field School.')],
        columns: one ? [] : [{ label: tr('Curso', 'Course'), width: 0.42 }, { label: tr('Matrícula', 'Enrolled'), width: 0.24 }, { label: tr('Clases', 'Lessons'), width: 0.12 }, { label: tr('Estado', 'Status'), width: 0.22, align: 'right' }],
        rows: one ? [] : rows.map((entry) => [entry.title, dateText(entry), lessonsText(entry), statusText(entry)]),
        notes: [tr('Esta constancia informa la matrícula y la firma Solara Field School. No es una acreditación oficial, un título ni una licencia, y no otorga créditos universitarios.', 'This letter confirms enrollment and is signed by Solara Field School. It is not an official accreditation, a degree or a license, and it does not grant university credits.')],
        ...shared()
    };
}

// El historial dice qué certificados hay: si no se pudieron consultar, no se entrega un papel incompleto.
async function download(button, make) {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    try {
        await make();
    } catch {
        tools.toast(tr('No se pudo crear el documento. Revisa tu conexión y vuelve a intentarlo.', 'The document could not be created. Check your connection and try again.'), { tone: 'error' });
    } finally {
        button.removeAttribute('aria-busy');
    }
}
export function setupRecords(sharedTools) {
    tools = sharedTools;
    document.addEventListener('click', (event) => {
        const record = event.target.closest('#record-pdf');
        const letter = event.target.closest('[data-letter]');
        if (record) {
            download(record, async () => {
                if (tools.sources().certState !== 'ready') await tools.loadSources();
                if (tools.sources().certState !== 'ready') throw new Error('certificates');
                await downloadStatement(recordDocument(recordRows(tools.items(), tools.sources())), tr('solara-historial-academico.pdf', 'solara-academic-record.pdf'), tools.toast);
            });
        }
        if (letter) {
            const { letter: id } = letter.dataset;
            download(letter, async () => {
                const rows = recordRows(tools.items(), tools.sources()).filter((row) => row.access && (!id || row.id === id));
                await downloadStatement(letterDocument(rows), `solara-${tr('constancia', 'enrollment')}${id ? `-${id}` : ''}.pdf`, tools.toast);
            });
        }
    });
}
