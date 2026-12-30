// Vistas de organizaciones: lista, formulario, equipo y el enlace para quien dirige.
import { esc, pill, courseState, when, codeBadge, codeState, dateText, schoolDay, plural } from '../core/format.js';
import { field, select, check, formFoot, head, empty, noMatches, copyButton, rowMenu, person } from '../core/html.js';
import { filterBar, filterSummary } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { codeChips } from './sales.js';
import { courseNote, courseTitle } from './agreements.js';
import { toReview } from './consents.js';
import { tr, inLang, pick } from '../core/language.js';
import { organizationTabs } from './prospects.js';
import { PLANS } from '../../js/organization-plans.js';

export const planName = (plan) => (PLANS[plan] ? pick([PLANS[plan].es, PLANS[plan].en]) : plan);
// Con los nombres que usan las etiquetas y los filtros de cupones y convenios.
const dated = (row) => ({ ...row, expires_at: row.ends_at });
const FULL = () => tr('Sin asientos', 'No seats left');

// Un enlace a la vista, recortado si no cabe, con su botón de copiar.
const linkLine = (label, link) => `<span class="adm-link-line"><span>${label}</span><code title="${esc(link)}">${esc(link)}</code>${copyButton(link, label)}</span>`;
const directorLink = (row) => (row.director_link ? linkLine(tr('Enlace para quien dirige', 'Director’s link'), row.director_link) : '');
const teamLink = (row) => (row.join_link ? linkLine(tr('Enlace para el equipo', 'Team link'), row.join_link) : '');

export const organizationsPage = ({ organizations, state = '' }) => {
    const all = organizations.map(dated);
    const list = all.filter((row) => !state || codeState(row, row.seats) === state);
    return `${head(tr('Organizaciones', 'Organizations'), tr('Cada campamento tiene su espacio: quien lo dirige invita a su equipo desde el campus, sin pasar de los asientos de su plan.', 'Each camp has its own space: its director invites the team from the campus, up to the seats in the plan.'), `<button class="adm-btn ghost" type="button" id="organization-board">${tr('Tablero', 'Dashboard')}</button><button class="adm-btn ghost" type="button" id="new-proposal">${tr('Hacer una propuesta', 'Make a proposal')}</button><button class="adm-btn" type="button" id="new-organization">${tr('Nueva organización', 'New organization')}</button>`)}
    ${organizationTabs('')}
    ${all.length ? filterBar({ label: tr('Buscar organización', 'Search organizations'), hint: tr('Nombre, contacto o plan', 'Name, contact or plan'), chips: codeChips('organizaciones', all, state, 'seats', FULL()), hidden: { estado: state }, live: true }) + filterSummary({ section: 'organizaciones', filters: { estado: state }, total: list.length, one: tr('organización', 'organization'), many: tr('organizaciones', 'organizations'), live: true }) : ''}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Organización', 'Organization')}</th><th>${tr('Plan', 'Plan')}</th><th>${tr('Asientos en uso', 'Seats in use')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Termina', 'Ends')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${list.length ? list.map((row) => `<tr data-organization="${esc(row.id)}"><td class="is-main" data-label="${tr('Organización', 'Organization')}"><strong>${esc(row.name)}</strong>${row.quiet ? ` ${pill(tr('Poco uso', 'Low use'), 'warn')}` : ''}${row.contact ? `<br><span class="adm-muted adm-small">${esc(row.contact)}</span>` : ''}${row.cases_waiting ? `<br><button class="adm-btn ghost sm" type="button" data-advice>${plural(row.cases_waiting, tr('consulta por responder', 'question to answer'), tr('consultas por responder', 'questions to answer'))}</button>` : ''}${row.consents_waiting ? `<br><button class="adm-btn ghost sm" type="button" data-consents>${toReview(row.consents_waiting)}</button>` : ''}${row.directors ? '' : `<br>${pill(tr('Sin director', 'No director yet'), 'warn')}`}${row.courses?.length ? '' : ` ${pill(tr('Sin ruta de cursos', 'No course track yet'), 'warn')}`}${directorLink(row)}${teamLink(row)}</td>
        <td data-label="${tr('Plan', 'Plan')}">${esc(planName(row.plan))}</td><td data-label="${tr('Asientos en uso', 'Seats in use')}">${meter({ value: row.used, max: row.seats, label: `${row.used} / ${row.seats}` })}</td>
        <td class="is-state" data-label="${tr('Estado', 'Status')}">${codeBadge(row, row.seats, FULL())}</td><td data-label="${tr('Termina', 'Ends')}">${row.ends_at ? dateText(schoolDay(row.ends_at)) : tr('Sin fecha', 'No end date')}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>${tr('Ver equipo', 'View team')}</button><button class="adm-btn ghost sm" type="button" data-edit>${tr('Editar', 'Edit')}</button>${rowMenu(`organizacion-${row.id}`, row.name, `<button class="adm-btn ghost sm" type="button" data-advice>${tr('Asesoría', 'Advice')}</button><button class="adm-btn ghost sm" type="button" data-pilot>${tr('Seguimiento y pagos', 'Follow-up and payments')}</button><button class="adm-btn ghost sm" type="button" data-proposal>${tr('Hacer una propuesta', 'Make a proposal')}</button><button class="adm-btn ghost sm" type="button" data-consents>${tr('Permisos de 16 y 17 años', 'Permissions for 16 and 17')}</button><button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`).join('')
        : state ? noMatches(6, '#/organizations') : empty(tr('Todavía no hay organizaciones. Crea la primera cuando un campamento acepte un plan o un piloto.', 'There are no organizations yet. Create the first one when a camp accepts a plan or a pilot.'), 6, { name: 'organizaciones' })}
    </tbody></table></div>`;
};

// La fecha de fin que propone un plan (el piloto). Va puesta desde que se abre el formulario: así no cuenta como un cambio sin guardar.
export const planEnd = (plan) => (PLANS[plan].days ? schoolDay(new Date(Date.now() + PLANS[plan].days * 864e5).toISOString()) : '');

// Los cursos que se pueden poner en la ruta: los que ya tienen sus clases abiertas y los que la ruta ya tiene, en su orden.
export function trackCourses(organization, courses) {
    const chosen = organization?.courses ?? [];
    const open = courses.filter((course) => courseState(course) === 'published' && !chosen.includes(course.id)).map((course) => ({ id: course.id, title: inLang(course), note: '', checked: false }));
    return [...chosen.map((id) => ({ id, title: courseTitle(courses, id), note: courseNote(courses, id), checked: true })), ...open];
}

export const organizationForm = (organization, courses = []) => `<form novalidate><h2>${organization ? `${tr('Editar', 'Edit')} · ${esc(organization.name)}` : tr('Nueva organización', 'New organization')}</h2><div class="adm-form">
    ${field('name', tr('Nombre del campamento u organización', 'Camp or organization name'), organization?.name, { required: true, wide: true, attrs: 'maxlength="120" autofocus' })}
    ${select('plan', tr('Plan', 'Plan'), Object.keys(PLANS).map((plan) => [plan, planName(plan)]), organization?.plan ?? 'pilot')}
    ${field('seats', tr('Asientos', 'Seats'), organization?.seats ?? PLANS.pilot.seats, { type: 'number', required: true, attrs: 'min="1" max="5000" step="1"', help: tr('Empleados que pueden tener acceso a la vez. Si uno sale, su lugar queda libre.', 'Staff members who can have access at the same time. When one leaves, the seat is free again.') })}
    ${field('ends_at', tr('Termina', 'Ends on'), organization ? schoolDay(organization.ends_at) : planEnd('pilot'), { type: 'date', help: tr('Hasta el final de ese día en Costa Rica. Vacío: sin fecha.', 'Until the end of that day in Costa Rica. Empty: no end date.') })}
    <fieldset class="adm-field wide adm-choices"><legend>${tr('Ruta de formación', 'Training track')}</legend><small>${tr('Los cursos que quien dirige puede asignar a su equipo. Solo salen los que ya están abiertos.', 'The courses the director can assign to the team. Only courses that are already open are listed.')}</small>
        ${trackCourses(organization, courses).map((course) => `<label class="adm-check"><input type="checkbox" data-track-course value="${esc(course.id)}" ${course.checked ? 'checked' : ''}><span>${esc(course.title)}${course.note ? ` <small class="adm-muted">(${esc(course.note)})</small>` : ''}</span></label>`).join('') || `<p class="adm-muted">${tr('Todavía no hay cursos abiertos.', 'There are no open courses yet.')}</p>`}
    </fieldset>
    ${organization ? '' : field('director', tr('Correo de quien dirige (opcional)', 'Director’s email (optional)'), '', { type: 'email', attrs: 'maxlength="254" autocomplete="off"', help: tr('Le creamos una invitación al guardar. También puedes hacerlo después.', 'We create an invitation when you save. You can also do it later.') })}
    ${field('contact', tr('Contacto (opcional)', 'Contact (optional)'), organization?.contact ?? '', { attrs: 'maxlength="200"', help: tr('Nombre y correo o teléfono. Solo lo ve el equipo de Solara.', 'Name and email address or phone number. Only the Solara team sees it.') })}
    ${field('monthly', tr('Pago acordado al mes, en USD (opcional)', 'Agreed monthly price, in USD (optional)'), organization?.monthly_cents ? organization.monthly_cents / 100 : '', { type: 'number', attrs: 'min="0" max="100000" step="0.01" inputmode="decimal"', help: tr('Para el tablero. Si paga por trimestre o por año, divídelo entre los meses.', 'For the dashboard. If they pay quarterly or yearly, divide it by the months.') })}
    ${field('course_quota', tr('Cursos por persona y trimestre (opcional)', 'Courses per person each quarter (optional)'), organization?.course_quota ?? '', { type: 'number', attrs: 'min="1" max="50" step="1" inputmode="numeric"', help: tr('Vacío: no se cuentan.', 'Empty: they aren’t counted.') })}
    ${field('notes', tr('Notas internas', 'Internal notes'), organization?.notes ?? '', { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
    <div class="wide">${check('active', tr('Activa (se puede invitar y entrar)', 'Active (people can be invited and join)'), organization ? organization.active : true)}
        ${check('minors', tr('Recibe personal de 16 y 17 años, con permiso firmado por la familia', 'Accepts staff aged 16 and 17, with a permission signed by their family'), organization?.minors ?? false)}<small class="adm-muted">${tr('Actívalo solo cuando la persona abogada haya revisado el permiso y el contrato de este campamento lo incluya.', 'Turn it on only once the lawyer has reviewed the permission and this camp’s contract includes it.')}</small></div></div>${formFoot()}</form>`;

const roleText = (role) => (role === 'director' ? tr('Dirige', 'Director') : tr('Equipo', 'Staff'));

export const organizationDetail = ({ organization, members, invitations }, courses = []) => `<form novalidate><h2>${esc(organization.name)}</h2>
    <p class="adm-muted">${esc(planName(organization.plan))} · ${tr(`${organization.used} de ${organization.seats} asientos en uso`, `${organization.used} of ${plural(organization.seats, 'seat', 'seats')} in use`)}</p>
    <p id="organization-track"><strong>${tr('Ruta', 'Track')}:</strong> ${organization.courses?.length ? organization.courses.map((id) => esc(courseTitle(courses, id))).join(' · ') : `<span class="adm-muted">${tr('sin cursos. Agrégalos en «Editar».', 'no courses. Add them in “Edit”.')}</span>`}</p>
    ${organization.join_link ? `<div id="organization-links">${teamLink(organization)}<p class="adm-muted adm-small">${tr('Con este enlace se entra como estudiante. Para dar la dirección, invita abajo.', 'This link lets people join as students. To add a director, invite them below.')}</p></div>` : ''}
    ${members.length ? `<ul class="adm-list" id="organization-team">${members.map((row) => `<li>${person({ name: row.full_name, email: row.email, href: `#/people/${encodeURIComponent(row.user_id)}` })}<span>${roleText(row.role)}${row.waiting ? ` ${pill(tr('Espera permiso', 'Waiting for permission'), 'warn')}` : ''}<br><span class="adm-muted adm-small">${tr('Entró', 'Joined')} ${when(row.joined_at)}</span></span></li>`).join('')}</ul>` : `<p class="adm-muted">${tr('Todavía no ha entrado nadie.', 'Nobody has joined yet.')}</p>`}
    ${invitations.length ? `<h3>${tr('Invitaciones pendientes', 'Pending invitations')}</h3><ul class="adm-list" id="organization-invitations">${invitations.map((row) => `<li><span>${esc(row.email)}${row.link ? linkLine(tr('Enlace', 'Link'), row.link) : `<br><span class="adm-muted adm-small">${tr('Sin enlace para copiar: invita otra vez a ese correo.', 'No link to copy: invite that email again.')}</span>`}</span><span>${roleText(row.role)}<br><span class="adm-muted adm-small">${tr('Vence', 'Expires')} ${when(row.expires_at)}</span></span></li>`).join('')}</ul>` : ''}
    <div class="adm-form">${field('email', tr('Invitar a quien dirige', 'Invite a director'), '', { type: 'email', wide: true, required: true, attrs: 'maxlength="254" autocomplete="off"', help: tr('Podrá invitar a su equipo y sacar a quien ya no esté. Si ya tenía una invitación, el enlace anterior deja de servir.', 'They can invite their team and remove anyone who leaves. If they already had an invitation, the earlier link stops working.') })}</div>
    ${formFoot(tr('Invitar', 'Invite'))}</form>`;

export const inviteResult = ({ email, sent, link }) => `<div class="adm-dialog-body"><h2>${tr('Invitación lista', 'Invitation ready')}</h2>
    <p>${sent ? tr(`Se la enviamos a ${esc(email)}.`, `We sent it to ${esc(email)}.`) : tr(`No salió ningún correo. Copia este enlace y mándaselo a ${esc(email)}.`, `No email was sent. Copy this link and send it to ${esc(email)}.`)}</p>
    <p class="adm-invite-link"><code class="adm-code">${esc(link)}</code>${copyButton(link, tr('el enlace de invitación', 'the invitation link'))}</p>
    <p class="adm-muted adm-small">${tr('Sirve una sola vez y vence en 14 días. Mientras no se use, lo encuentras también en la lista de organizaciones.', 'It works once and expires in 14 days. Until it’s used, you can also find it in the list of organizations.')}</p>
    <div class="adm-form-foot"><button class="adm-btn" type="button" data-close>${tr('Listo', 'Done')}</button></div></div>`;
