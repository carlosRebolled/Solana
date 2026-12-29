// Vistas de convenios de becas con colegios: lista, formulario y quién usó cada beca.
import { esc, when, codeBadge, codeState, dateText, schoolDay, plural, STATUS } from '../core/format.js';
import { codeAttrs, field, check, formFoot, head, empty, noMatches, copyButton, csvLink, rowMenu } from '../core/html.js';
import { filterBar, filterSummary } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { codeChips } from './sales.js';
import { courseProgress } from './users.js';
import { tr, inLang, named } from '../core/language.js';

const titleOf = (courses, id) => inLang(courses.find((course) => course.id === id)) || id;
export { titleOf as courseTitle };
// Por qué un curso ya elegido no está a la venta: borrador, archivado o borrado.
export function courseNote(courses, id) {
    const course = courses.find((item) => item.id === id);
    if (!course) return tr('Curso borrado', 'Deleted course');
    return ['published', 'coming_soon'].includes(course.status) ? '' : STATUS[course.status]?.[0] ?? course.status;
}
const coursesText = (agreement, courses) => (agreement.courses.length ? agreement.courses.map((id) => titleOf(courses, id)).join(', ') : tr('Cualquier curso a la venta', 'Any course on sale'));

// Cursos que se pueden marcar: los publicados o por abrir y, además, los que el convenio ya tiene aunque
// ahora estén en borrador, archivados o borrados. Si no salieran, al guardar se quitarían de la lista, y
// una lista vacía significa «cualquier curso a la venta».
export function agreementCourses(agreement, courses) {
    const chosen = agreement?.courses ?? [];
    const open = (course) => ['published', 'coming_soon'].includes(course.status);
    return [
        ...courses.filter((course) => open(course) || chosen.includes(course.id)).map((course) => ({ id: course.id, title: inLang(course), note: open(course) ? '' : STATUS[course.status]?.[0] ?? course.status })),
        ...chosen.filter((id) => !courses.some((course) => course.id === id)).map((id) => ({ id, title: id, note: tr('Curso borrado', 'Deleted course') }))
    ].map((course) => ({ ...course, checked: chosen.includes(course.id) }));
}

export const agreementsPage = ({ agreements, courses, state = '' }) => {
    const list = agreements.filter((agreement) => !state || codeState(agreement, agreement.seats) === state);
    return `${head(tr('Convenios y becas', 'Agreements and scholarships'), tr('Cada convenio tiene un código que el colegio da a sus estudiantes. Con él, cada estudiante elige un curso y lo recibe gratis, hasta llenar los cupos.', 'Each agreement has a code that the institution gives to its students. With it, each student picks one course and gets it for free, until all the scholarships are used.'), `<button class="adm-btn" type="button" id="new-agreement">${tr('Nuevo convenio', 'New agreement')}</button>`)}
    ${agreements.length ? filterBar({ label: tr('Buscar convenio', 'Search agreements'), hint: tr('Institución, contacto o código', 'Institution, contact or code'), chips: codeChips('convenios', agreements, state, 'seats', tr('Sin cupos', 'All used')), hidden: { estado: state }, live: true }) + filterSummary({ section: 'convenios', filters: { estado: state }, total: list.length, one: tr('convenio', 'agreement'), many: tr('convenios', 'agreements'), live: true }) : ''}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Institución', 'Institution')}</th><th>${tr('Código', 'Code')}</th><th>${tr('Cursos', 'Courses')}</th><th>${tr('Becas usadas', 'Scholarships used')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Vence', 'Expires')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${list.length ? list.map((agreement) => `<tr data-agreement="${esc(agreement.id)}"><td class="is-main" data-label="${tr('Institución', 'Institution')}"><strong>${esc(agreement.institution)}</strong>${agreement.contact ? `<br><span class="adm-muted adm-small">${esc(agreement.contact)}</span>` : ''}</td>
        <td data-label="${tr('Código', 'Code')}"><span class="nowrap"><code class="adm-code">${esc(agreement.code)}</code>${copyButton(agreement.code, tr(`el código ${agreement.code}`, `the code ${agreement.code}`))}</span></td><td data-label="${tr('Cursos', 'Courses')}"><span class="adm-clip" title="${esc(coursesText(agreement, courses))}">${esc(coursesText(agreement, courses))}</span></td>
        <td data-label="${tr('Becas usadas', 'Scholarships used')}">${meter({ value: agreement.used, max: agreement.seats, label: `${agreement.used} / ${agreement.seats}` })}</td><td class="is-state" data-label="${tr('Estado', 'Status')}">${codeBadge(agreement, agreement.seats, tr('Sin cupos', 'All used'))}</td><td data-label="${tr('Vence', 'Expires')}">${agreement.expires_at ? dateText(schoolDay(agreement.expires_at)) : tr('Nunca', 'Never')}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>${tr('Becas usadas', 'View uses')}</button><button class="adm-btn ghost sm" type="button" data-edit>${tr('Editar', 'Edit')}</button>${rowMenu(`convenio-${agreement.id}`, agreement.institution, `<button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`).join('') : state ? noMatches(7, '#/convenios') : empty(tr('Todavía no hay convenios. Crea uno para dar becas a un colegio o una institución.', 'There are no agreements yet. Create one to give scholarships to a school or institution.'), 7, { name: 'convenios' })}
    </tbody></table></div>`;
};

export const agreementForm = (agreement, courses) => `<form novalidate><h2>${agreement ? `${tr('Editar convenio', 'Edit agreement')} · ${esc(agreement.code)}` : tr('Nuevo convenio', 'New agreement')}</h2><div class="adm-form">
    ${field('institution', tr('Colegio o institución', 'School or institution'), agreement?.institution, { required: true, attrs: 'maxlength="120" autofocus' })}
    ${field('contact', tr('Contacto (opcional)', 'Contact (optional)'), agreement?.contact ?? '', { attrs: 'maxlength="200"', help: tr('Nombre y correo o teléfono de quien coordina en la institución. Solo lo ve el equipo.', 'Name and email address or phone number of the coordinator at the institution. Only the team sees it.') })}
    ${agreement ? '' : field('code', tr('Código', 'Code'), '', { attrs: `maxlength="40" ${codeAttrs}`, help: tr('Vacío: se crea uno al azar, por ejemplo BECA-7K3Q9M. Letras, números y guiones.', 'Leave it empty to get a random one, such as BECA-7K3Q9M. Letters, numbers and hyphens.') })}
    ${field('seats', tr('Número de becas', 'Number of scholarships'), agreement?.seats ?? '', { type: 'number', required: true, attrs: 'min="1" max="10000" step="1"', help: tr('Cada beca es para una persona y un curso.', 'Each scholarship is for one person and one course.') })}
    ${field('expires_at', tr('Vence', 'Expires on'), schoolDay(agreement?.expires_at), { type: 'date', help: tr('Vale hasta el final de ese día en Costa Rica. Vacío: no vence. Las becas ya usadas no se pierden al vencer.', 'Valid until the end of that day in Costa Rica. Empty: never expires. Scholarships already used are not lost when it expires.') })}
    <fieldset class="adm-field wide adm-choices"><legend>${tr('Cursos que cubre', 'Courses it covers')}</legend><small>${tr('Sin marcar ninguno: cualquier curso a la venta.', 'If you check none: any course on sale.')}</small>
        ${agreementCourses(agreement, courses).map((course) => `<label class="adm-check"><input type="checkbox" data-agreement-course value="${esc(course.id)}" ${course.checked ? 'checked' : ''}><span>${esc(course.title)}${course.note ? ` <small class="adm-muted">(${esc(course.note)})</small>` : ''}</span></label>`).join('')}
    </fieldset>
    ${field('notes', tr('Notas internas', 'Internal notes'), agreement?.notes ?? '', { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    <div class="wide">${check('active', tr('Activo (el código se puede usar)', 'Active (the code can be used)'), agreement ? agreement.active : true)}</div></div>${formFoot()}</form>`;

const finishedText = (total) => tr(`${plural(total, 'persona terminó', 'personas terminaron')} su curso`, `${plural(total, 'person has', 'people have')} finished their course`);

// `exportUrl`: descarga de estas becas, con el avance de cada persona.
export const agreementDetail = ({ agreement, redemptions, exportUrl = '' }) => `<div class="adm-dialog-body"><h2>${esc(agreement.institution)} · ${esc(agreement.code)}</h2>
    <p class="adm-muted">${tr(`${agreement.used} de ${agreement.seats} becas usadas`, `${agreement.used} of ${plural(agreement.seats, 'scholarship', 'scholarships')} used`)}${redemptions.length ? ` · ${finishedText(redemptions.filter((row) => row.lessons && row.done >= row.lessons).length)}` : ''}.</p>
    ${redemptions.length ? `<ul class="adm-list" id="redemption-list">${redemptions.map((row) => `<li><span><a href="#/personas/${esc(row.user_id)}">${esc(row.full_name)}</a><br><span class="adm-muted adm-small">${esc(row.email)}</span></span><span>${esc(named(row, 'course_title') || row.course_id)}<br>${courseProgress(row)}<br><span class="adm-muted adm-small">${tr('Beca usada', 'Scholarship used')} ${when(row.redeemed_at)}${row.folio && !row.revoked_at ? ` · ${tr('con certificado', 'with certificate')}` : ''}</span></span></li>`).join('')}</ul>`
        : `<p class="adm-muted">${tr('Nadie ha usado todavía una beca de este convenio.', 'Nobody has used a scholarship from this agreement yet.')}</p>`}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button>${exportUrl && redemptions.length ? `<button class="adm-btn ghost" type="button" data-excel="scholarships" data-name="${tr('Becas', 'Scholarships')}" data-query="${esc(JSON.stringify({ agreement: agreement.id }))}">${tr('Descargar la lista (Excel)', 'Download the list (Excel)')}</button>` : ''}${exportUrl && redemptions.length ? csvLink(exportUrl, tr('becas', 'scholarships'), tr('Descargar la lista (CSV)', 'Download the list (CSV)')) : ''}</div></div>`;
