// Vistas de convenios de becas con colegios: lista, formulario y quién usó cada beca.
import { esc, when, codeBadge, dateText, schoolDay, STATUS } from '../core/format.js';
import { field, check, formFoot, head, empty, listSearch } from '../core/html.js';

const titleOf = (courses, id) => courses.find((course) => course.id === id)?.title_es ?? id;
const coursesText = (agreement, courses) => (agreement.courses.length ? agreement.courses.map((id) => titleOf(courses, id)).join(', ') : 'Cualquier curso a la venta');

// Cursos que se pueden marcar: los publicados o por abrir y, además, los que el convenio ya tiene aunque
// ahora estén en borrador, archivados o borrados. Si no salieran, al guardar se quitarían de la lista, y
// una lista vacía significa «cualquier curso a la venta».
export function agreementCourses(agreement, courses) {
    const chosen = agreement?.courses ?? [];
    const open = (course) => ['published', 'coming_soon'].includes(course.status);
    return [
        ...courses.filter((course) => open(course) || chosen.includes(course.id)).map((course) => ({ id: course.id, title: course.title_es, note: open(course) ? '' : STATUS[course.status]?.[0] ?? course.status })),
        ...chosen.filter((id) => !courses.some((course) => course.id === id)).map((id) => ({ id, title: id, note: 'Curso borrado' }))
    ].map((course) => ({ ...course, checked: chosen.includes(course.id) }));
}

export const agreementsPage = ({ agreements, courses }) => `${head('Convenios y becas', 'Cada convenio tiene un código que el colegio da a sus estudiantes. Con él, cada estudiante elige un curso y lo recibe gratis, hasta llenar los cupos.', '<button class="adm-btn" type="button" id="new-agreement">Nuevo convenio</button>')}
    ${listSearch('Buscar convenio', agreements.length)}<div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Institución</th><th>Código</th><th>Cursos</th><th class="num">Becas usadas</th><th>Estado</th><th>Vence</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${agreements.length ? agreements.map((agreement) => `<tr data-agreement="${esc(agreement.id)}"><td data-label="Institución"><strong>${esc(agreement.institution)}</strong>${agreement.contact ? `<br><span class="adm-muted adm-small">${esc(agreement.contact)}</span>` : ''}</td>
        <td data-label="Código"><code class="adm-code">${esc(agreement.code)}</code></td><td data-label="Cursos">${esc(coursesText(agreement, courses))}</td>
        <td class="num" data-label="Becas usadas">${agreement.used} / ${agreement.seats}</td><td data-label="Estado">${codeBadge(agreement, agreement.seats, 'Sin cupos')}</td><td data-label="Vence">${agreement.expires_at ? dateText(schoolDay(agreement.expires_at)) : 'Nunca'}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>Becas usadas</button><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('Todavía no hay convenios.', 7)}
    </tbody></table></div>`;

export const agreementForm = (agreement, courses) => `<form novalidate><h2>${agreement ? `Editar convenio · ${esc(agreement.code)}` : 'Nuevo convenio'}</h2><div class="adm-form">
    ${field('institution', 'Colegio o institución', agreement?.institution, { required: true, attrs: 'maxlength="120" autofocus' })}
    ${field('contact', 'Contacto (opcional)', agreement?.contact ?? '', { attrs: 'maxlength="200"', help: 'Nombre y correo o teléfono de quien coordina en la institución. Solo lo ve el equipo.' })}
    ${agreement ? '' : field('code', 'Código', '', { attrs: 'maxlength="40" style="text-transform:uppercase"', help: 'Vacío: se crea uno al azar, por ejemplo BECA-7K3Q9M. Letras, números y guiones.' })}
    ${field('seats', 'Número de becas', agreement?.seats ?? '', { type: 'number', required: true, attrs: 'min="1" max="10000" step="1"', help: 'Cada beca es para una persona y un curso.' })}
    ${field('expires_at', 'Vence', schoolDay(agreement?.expires_at), { type: 'date', help: 'Vale hasta el final de ese día en Costa Rica. Vacío: no vence. Las becas ya usadas no se pierden al vencer.' })}
    <fieldset class="adm-field wide adm-choices"><legend>Cursos que cubre</legend><small>Sin marcar ninguno: cualquier curso a la venta.</small>
        ${agreementCourses(agreement, courses).map((course) => `<label class="adm-check"><input type="checkbox" data-agreement-course value="${esc(course.id)}" ${course.checked ? 'checked' : ''}><span>${esc(course.title)}${course.note ? ` <small class="adm-muted">(${esc(course.note)})</small>` : ''}</span></label>`).join('')}
    </fieldset>
    ${field('notes', 'Notas internas', agreement?.notes ?? '', { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    <div class="wide">${check('active', 'Activo (el código se puede usar)', agreement ? agreement.active : true)}</div></div>${formFoot()}</form>`;

export const agreementDetail = ({ agreement, redemptions }) => `<div class="adm-dialog-body"><h2>${esc(agreement.institution)} · ${esc(agreement.code)}</h2>
    <p class="adm-muted">${agreement.used} de ${agreement.seats} becas usadas.</p>
    ${redemptions.length ? `<ul class="adm-list" id="redemption-list">${redemptions.map((row) => `<li><span><a href="#/personas/${esc(row.user_id)}">${esc(row.full_name)}</a><br><span class="adm-muted adm-small">${esc(row.email)}</span></span><span>${esc(row.course_title ?? row.course_id)}<br><span class="adm-muted adm-small">${when(row.redeemed_at)}</span></span></li>`).join('')}</ul>`
        : '<p class="adm-muted">Nadie ha usado todavía una beca de este convenio.</p>'}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></div>`;
