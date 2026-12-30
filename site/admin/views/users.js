// Vistas de personas: lista, ficha y alta de cuenta.
import { esc, money, day, when, clock, badge, orderBadge, pill, plural, dateText, deviceName, emailText, courseState, STATUS, SOURCES, KINDS, PROVIDERS } from '../core/format.js';
import { avatar, field, select, check, factRow, formFoot, head, empty, noMatches, pager, downloadMenu, person, rowMenu } from '../core/html.js';
import { exportNote, filterBar, filterCheck, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { auditDetail, auditPhrase } from './site.js';
import { accessChoice, passwordSection, rolePassword } from './passwords.js';
import { tr, pick, inLang, named, locale } from '../core/language.js';
import { countries, educationLevels } from '../../js/account-fields.js';

// Nombre de un país en el idioma del panel; si el código no está en la lista, el código tal cual.
const countryName = (code) => { const found = countries.find(([key]) => key === code); return found ? pick(found.slice(1)) : code ?? ''; };

// País y nivel educativo como listas; un código que no esté en la lista se conserva como opción.
const countryOptions = (value) => [['', tr('Sin país', 'No country')], ...countries.map(([code, ...names]) => [code, pick(names)]), ...(value && !countries.some(([code]) => code === value) ? [[value, value]] : [])];
const educationOptions = [['', tr('Sin dato', 'Not provided')], ...educationLevels.map(([key, ...names]) => [key, pick(names)])];
const phoneAttrs = 'maxlength="25" inputmode="tel" autocomplete="off"';

// Datos opcionales de las políticas: teléfono, profesión y nivel educativo.
const detailFields = (user = {}) => `${field('phone', tr('Teléfono o WhatsApp (opcional)', 'Phone or WhatsApp (optional)'), user.phone ?? '', { type: 'tel', attrs: phoneAttrs, help: tr('Con código de país, por ejemplo +506 8888 8888.', 'With the country code, for example +506 8888 8888.') })}
    ${field('profession', tr('Profesión u ocupación (opcional)', 'Profession or occupation (optional)'), user.profession ?? '', { attrs: 'maxlength="80"' })}
    ${select('education', tr('Último nivel educativo (opcional)', 'Highest level of education (optional)'), educationOptions, user.education ?? '')}`;

// Cómo entra la persona: contraseña propia y servicios del inicio rápido (Google, Microsoft, Apple).
const PROVIDER_NAMES = { google: 'Google', microsoft: 'Microsoft', apple: 'Apple' };
export function signInMethods(user, identities = []) {
    const items = [];
    if (user.hasPassword !== false) items.push(`<li><span>${tr('Correo y contraseña', 'Email and password')}</span><span>${tr('Sí', 'Yes')}</span></li>`);
    for (const identity of identities) items.push(`<li><span>${esc(PROVIDER_NAMES[identity.provider] ?? identity.provider)}</span><span>${esc(identity.email ?? '')}${identity.last_used_at ? ` · ${tr('último uso', 'last used')} ${when(identity.last_used_at)}` : ''}</span></li>`);
    if (!items.length) items.push(`<li class="adm-muted">${tr('Todavía no eligió contraseña. Puedes ponérsela en «Contraseña».', 'They haven’t chosen a password yet. You can set one under “Password”.')}</li>`);
    return `<ul class="adm-list" id="sign-in-list">${items.join('')}</ul>`;
}

// Certificados con folio (se pueden anular) y becas de convenios que usó.
export function certificatesSection(certificates = [], scholarships = []) {
    const certs = certificates.length ? `<ul class="adm-list" id="certificate-list">${certificates.map((cert) => `<li data-folio="${esc(cert.folio)}"><span><strong>${cert.kind === 'path' ? `${tr('Ruta', 'Path')}: ` : ''}${esc(tr(cert.titleEs, cert.titleEn || cert.titleEs))}</strong><br><span class="adm-muted adm-small"><code class="adm-code">${esc(cert.folio)}</code> · ${tr('emitido', 'issued')} ${day(cert.issuedAt)}${cert.revoked ? ` · <strong>${tr('anulado', 'revoked')} ${day(cert.revokedAt)}</strong>` : ''}</span></span>
        <span class="adm-actions"><a class="adm-btn ghost sm" href="./certificate.html?folio=${encodeURIComponent(cert.folio)}" target="_blank" rel="noopener">${tr('Verificar', 'Verify')}</a>${cert.revoked ? `<button class="adm-btn ghost sm" type="button" data-restore>${tr('Volver a validar', 'Validate again')}</button>` : `<button class="adm-btn danger sm" type="button" data-cancel>${tr('Anular', 'Revoke')}</button>`}</span></li>`).join('')}</ul>`
        : `<p class="adm-muted">${tr('Todavía no tiene certificados. Se emiten solos al completar todas las clases de un curso.', 'No certificates yet. They are issued automatically when every lesson in a course is completed.')}</p>`;
    const becas = scholarships.length ? `<ul class="adm-list" id="scholarship-list">${scholarships.map((row) => `<li><span>${esc(row.institution)} · <code class="adm-code">${esc(row.code)}</code></span><span>${esc(named(row, 'course_title') || row.course_id)} · ${when(row.redeemed_at)}</span></li>`).join('')}</ul>` : '';
    return `<section class="adm-card" id="certificates-card"><h2>${tr('Certificados', 'Certificates')}</h2>${certs}${becas ? `<h3 class="adm-small">${tr('Becas de convenios', 'Scholarships from agreements')}</h3>${becas}` : ''}</section>`;
}

// Lo que la persona aceptó al registrarse (solo lectura: no se cambia desde el panel).
export function consentList(user) {
    const date = (value) => (value ? day(value) : null);
    const terms = user.termsVersion ? `${tr('Versión', 'Version')} ${esc(user.termsVersion)} · ${date(user.termsAcceptedAt)}` : `<span class="adm-muted">${tr('Sin registro (cuenta creada antes de la versión 1.0 o desde el panel)', 'No record (account created before version 1.0 or from the panel)')}</span>`;
    const adult = user.adultOn && !user.adultConfirmedAt ? `${tr('No, cumple 18 el', 'No, turns 18 on')} ${dateText(user.adultOn)}` : user.adultConfirmedAt ? `${tr('Sí', 'Yes')} · ${date(user.adultConfirmedAt)}` : `<span class="adm-muted">${tr('Sin registro', 'No record')}</span>`;
    const marketing = user.marketing ? `${tr('Sí', 'Yes')}${user.marketingUpdatedAt ? ` · ${tr('desde', 'since')} ${date(user.marketingUpdatedAt)}` : ''}` : `No${user.marketingUpdatedAt ? ` · ${date(user.marketingUpdatedAt)}` : ''}`;
    return `<ul class="adm-list" id="consent-list">
        <li><span>${tr('Condiciones y privacidad aceptadas', 'Terms and privacy policy accepted')}</span><span>${terms}</span></li>
        <li><span>${tr('Confirmó ser mayor de 18 años', 'Confirmed they are 18 or older')}</span><span>${adult}</span></li>
        <li><span>${tr('Acepta recibir novedades y promociones', 'Agrees to receive news and offers')}</span><span>${marketing}</span></li></ul>`;
}

// Filtros de Personas, con el nombre que llevan en la dirección. `userQuery` los pasa a los del servidor.
export const USER_FILTERS = ['q', 'rol', 'curso', 'acceso', 'estado', 'pais', 'novedades', 'desde', 'hasta', 'orden'];
export const userQuery = (filters) => ({ q: filters.q, role: filters.rol, course: filters.curso, access: filters.acceso, status: filters.estado, country: filters.pais, marketing: filters.novedades, from: filters.desde, to: filters.hasta, sort: filters.orden });
const ROLES = [['', tr('Todos', 'All')], ['student', tr('Estudiantes', 'Students')], ['team', tr('Equipo', 'Team')], ['editor', tr('Colaboradores', 'Collaborators')], ['admin', tr('Administradores', 'Administrators')]];
const VISITS = [['', tr('Cualquiera', 'Any time')], ['30', tr('Hace más de 30 días', 'More than 30 days ago')], ['90', tr('Hace más de 90 días', 'More than 90 days ago')], ['unused', tr('Sin uso en 24 meses', 'Unused for 24 months')], ['never', tr('Nunca entró', 'Never signed in')]];
const STATES = [['', tr('Todas', 'All')], ['active', tr('Activas', 'Active')], ['disabled', tr('Desactivadas', 'Deactivated')]];
const textOf = (options, value) => options.find(([key]) => key === value)?.[1] ?? '';

function userFilters(filters, courses, places) {
    const byName = places.map((code) => [code, countryName(code) || code]).sort((a, b) => a[1].localeCompare(b[1], locale()));
    const more = `${filterSelect('estado', tr('Cuenta', 'Account'), STATES, filters.estado)}${filterSelect('pais', tr('País', 'Country'), [['', tr('Todos', 'All')], ...byName], filters.pais)}
        ${filterDate('desde', tr('Alta desde', 'Joined since'), filters.desde)}${filterDate('hasta', tr('Alta hasta', 'Joined until'), filters.hasta)}${filterCheck('novedades', tr('Acepta novedades', 'Opted in to news'), filters.novedades)}<button class="adm-btn ghost sm" type="submit">${tr('Aplicar', 'Apply')}</button>`;
    return filterBar({ id: 'user-search', label: tr('Buscar personas', 'Search people'), hint: tr('Nombre, correo o teléfono', 'Name, email or phone'), q: filters.q,
        selects: filterSelect('rol', tr('Rol', 'Role'), ROLES, filters.rol) + filterSelect('curso', tr('Curso', 'Course'), [['', tr('Todos', 'All')], ['none', tr('Sin ningún curso', 'No courses')], ...courses.map((course) => [course.id, inLang(course)]).sort((a, b) => a[1].localeCompare(b[1], locale()))], filters.curso)
            + filterSelect('acceso', tr('Última visita', 'Last visit'), VISITS, filters.acceso) + filterSelect('orden', tr('Orden', 'Sort by'), [['', tr('Alta reciente', 'Newest')], ['name', tr('Nombre', 'Name')], ['seen', tr('Última visita', 'Last visit')], ['spent', tr('Más pagado', 'Paid the most')], ['courses', tr('Más cursos', 'Most courses')]], filters.orden),
        more: moreFilters(filters, ['estado', 'pais', 'desde', 'hasta', 'novedades'], more) });
}
const userLabels = (courses) => ({
    q: searchLabel, rol: (value) => textOf(ROLES, value), curso: (value) => (value === 'none' ? tr('Sin ningún curso', 'No courses') : inLang(courses.find((course) => course.id === value)) || value), acceso: (value) => (value === 'unused' ? tr('Sin uso en 24 meses', 'Unused for 24 months') : value === 'never' ? tr('Nunca entró', 'Never signed in') : `${tr('Última visita', 'Last visit')}: ${textOf(VISITS, value).toLowerCase()}`),
    estado: (value) => tr(`Cuentas ${textOf(STATES, value).toLowerCase()}`, `${textOf(STATES, value)} accounts`), pais: (value) => countryName(value) || value, novedades: tr('Acepta novedades', 'Opted in to news'), desde: (value) => `${tr('Alta desde', 'Joined since')} ${dateText(value)}`, hasta: (value) => `${tr('Alta hasta', 'Joined until')} ${dateText(value)}`
});
const none = '<span class="adm-muted adm-none">—</span>';

// En la vista del equipo, lo que hizo cada quien en el panel ocupa el lugar de sus cursos y lo que pagó.
function userRow(user, team) {
    const seen = user.seenAt ?? user.lastLoginAt;
    const own = team && user.work ? `<td class="num" data-label="${tr('Cambios (30 días)', 'Changes (30 days)')}">${user.work.changes ? `<a href="${esc(listUrl('registro', { persona: user.id }))}">${user.work.changes}</a>` : '0'}</td><td class="num" data-label="${tr('Artículos', 'Posts')}">${user.work.posts}${user.work.drafts ? ` <span class="adm-muted adm-small">+ ${plural(user.work.drafts, ...tr(['borrador', 'borradores'], ['draft', 'drafts']))}</span>` : ''}</td>`
        : `<td class="num" data-label="${tr('Cursos', 'Courses')}">${user.courses}</td><td class="num" data-label="${tr('Pagado', 'Paid')}">${user.spent ? `<span class="nowrap">${money(user.spent)}</span>` : none}</td>`;
    return `<tr><td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: user.name, email: user.email, href: `#/people/${encodeURIComponent(user.id)}`, note: user.phone ? `<br>${esc(user.phone)}` : '' })}</td><td data-label="${tr('País', 'Country')}">${esc(countryName(user.country)) || none}</td>
        <td data-label="${tr('Rol', 'Role')}">${badge(user.role)}</td><td class="is-state" data-label="${tr('Cuenta', 'Account')}">${badge(user.status)}</td>${own}<td data-label="${tr('Alta', 'Joined')}"><span class="nowrap">${day(user.createdAt)}</span></td><td data-label="${tr('Última visita', 'Last visit')}">${seen ? `<span class="nowrap">${day(seen)}</span> <span class="adm-muted adm-small nowrap">${clock(seen)}</span>` : `<span class="adm-muted">${tr('Nunca entró', 'Never signed in')}</span>`}</td></tr>`;
}

export function usersPage({ data, q = '', role = '', filters: given = {}, courses = [], exportUrl, accessUrl = '' }) {
    const filters = { ...Object.fromEntries(USER_FILTERS.map((name) => [name, ''])), q, rol: role, ...given };
    const team = filters.rol === 'team';
    const all = data.accounts ?? data.total;
    return `${head(tr('Personas', 'People'), tr(`${plural(all, 'cuenta', 'cuentas')} de estudiantes y del equipo.`, `${plural(all, 'account', 'accounts')} for students and the team.`), `${downloadMenu([{ kind: 'users', name: tr('Personas', 'People'), file: tr('personas', 'people'), url: exportUrl, query: userQuery(filters) }, ...(accessUrl ? [{ kind: 'enrollments', name: tr('Accesos a cursos', 'Course access'), file: tr('accesos', 'access'), url: accessUrl, query: userQuery(filters) }] : [])], exportNote(filters, data.total))}<button class="adm-btn ghost" type="button" data-new-team>${tr('Nuevo colaborador', 'New collaborator')}</button><button class="adm-btn" type="button" id="new-user">${tr('Nueva cuenta', 'New account')}</button>`)}
    ${userFilters(filters, courses, data.countries ?? [])}${filterSummary({ section: 'personas', filters, labels: userLabels(courses), ...data, one: tr('cuenta', 'account'), many: tr('cuentas', 'accounts') })}
    ${filters.acceso === 'unused' ? `<p class="adm-note">${tr('Estudiantes que no entran desde hace 24 meses, o que se inscribieron hace más tiempo y nunca entraron. Nada se borra solo: revisa cada cuenta y decide si le escribes, la desactivas o la dejas.', 'Students who have not signed in for 24 months, or who joined longer ago and never signed in. Nothing is deleted automatically: review each account and decide whether to write, deactivate it or leave it.')}</p>` : ''}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('País', 'Country')}</th><th>${tr('Rol', 'Role')}</th><th>${tr('Cuenta', 'Account')}</th>${team ? `<th class="num">${tr('Cambios (30 días)', 'Changes (30 days)')}</th><th class="num">${tr('Artículos', 'Posts')}</th>` : `<th class="num">${tr('Cursos', 'Courses')}</th><th class="num">${tr('Pagado', 'Paid')}</th>`}<th>${tr('Alta', 'Joined')}</th><th>${tr('Última visita', 'Last visit')}</th></tr></thead><tbody>
    ${data.users.length ? data.users.map((user) => userRow(user, team)).join('') : hasFilters(filters) ? noMatches(8, '#/people') : empty(tr('No hay cuentas.', 'There are no accounts.'), 8, { name: 'personas' })}
    </tbody></table></div>${pager(data, listUrl('personas', filters))}`;
}

const ROLE_OPTIONS = ['student', 'editor', 'admin'].map((key) => [key, STATUS[key][0]]);
// Qué puede hacer cada rol del equipo (StaffPolicy.js en el servidor).
const ROLE_HELP = tr('Colaborador: cursos, tareas y entregas, archivos, escuelas, blog, chat, llamadas, mensajes y notificaciones. No ve ventas, personas ni ajustes. Administrador: todo.', 'Collaborator: courses, assignments and submissions, files, schools, blog, chat, calls, messages and notifications. Can’t see sales, people or settings. Administrator: everything.');

export const newUserForm = (role = 'student', { demo = false } = {}) => `<form novalidate><h2>${role === 'editor' ? tr('Nuevo colaborador', 'New collaborator') : tr('Nueva cuenta', 'New account')}</h2><div class="adm-form">
    ${field('firstName', tr('Nombre', 'First name'), '', { required: true, attrs: 'maxlength="60" autofocus' })}${field('lastName', tr('Apellidos', 'Last name'), '', { required: true, attrs: 'maxlength="80"' })}
    ${field('email', tr('Correo', 'Email address'), '', { type: 'email', required: true })}${select('country', tr('País de residencia', 'Country of residence'), countryOptions(''), '')}
    ${select('role', tr('Rol', 'Role'), ROLE_OPTIONS, role, { help: ROLE_HELP, wide: true })}
    ${accessChoice(demo)}
    ${detailFields()}
    </div>${formFoot(role === 'editor' ? tr('Crear colaborador', 'Create collaborator') : tr('Crear cuenta', 'Create account'))}</form>`;

// Texto para mandarle el enlace a una cuenta nueva, en el idioma del panel (todavía no se sabe el de la persona). `panel`: dirección del panel, para quien es del equipo.
export function invitation({ firstName, role, resetLink, panel }) {
    const hello = tr(`Hola, ${firstName}:`, `Hi ${firstName},`);
    const choose = `${tr('Elige tu contraseña aquí (el enlace vence en 72 horas y sirve una sola vez):', 'Choose your password here (the link expires in 72 hours and works only once):')}\n${resetLink}`;
    return role === 'student' ? { subject: tr('Tu cuenta en Solara', 'Your Solara account'), body: `${hello}\n\n${tr('Ya tienes una cuenta en el campus de Solara.', 'You now have an account on the Solara campus.')} ${choose}` }
        : { subject: tr('Tu acceso al panel de Solara', 'Your access to the Solara panel'), body: `${hello}\n\n${tr(`Ya tienes acceso al panel de Solara, en el equipo de ${role === 'admin' ? 'administración' : 'colaboración'}.`, `You now have access to the Solara panel as ${role === 'admin' ? 'an administrator' : 'a collaborator'}.`)} ${choose}\n\n${tr('Después entra en', 'Then sign in at')} ${panel}` };
}

export const accountCreated = ({ name, body, canMail }) => `<div class="adm-dialog-body"><h2>${tr('Cuenta creada', 'Account created')}</h2><p>${esc(name)} ${tr('todavía no tiene contraseña. Envíale este mensaje por un canal de confianza para que elija la suya.', 'doesn’t have a password yet. Send them this message through a channel you trust so they can choose their own.')}</p>
    <p class="adm-pre" id="invite-text">${esc(body)}</p>
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button><button class="adm-btn ghost" type="button" data-copy-invite>${tr('Copiar mensaje', 'Copy message')}</button>${canMail ? `<button class="adm-btn" type="button" data-mail-invite>${tr('Enviárselo por correo', 'Send it by email')}</button>` : ''}</div></div>`;

// Ya hay una cuenta con ese correo: se ofrece abrirla en vez de dejar solo el error.
export const accountExists = ({ user, role }) => `${tr(`Ya existe una cuenta ${role === 'student' ? 'de estudiante' : 'del equipo'} con ese correo.`, `There is already a ${role === 'student' ? 'student' : 'team'} account with that email address.`)} <a href="#/people/${esc(user)}">${tr('Abre su ficha', 'Open its page')}</a>${role === 'student' ? tr(' y cámbiale el rol.', ' and change its role.') : '.'}`;

// `self`: es la cuenta de quien está usando el panel (no puede cambiar su rol ni desactivarse).
// Motivos de cada movimiento de créditos (credit_ledger.reason).
export const CREDIT_REASONS = {
    profile: tr('Completó su perfil', 'Completed their profile'), lesson: tr('Terminó una clase', 'Finished a lesson'), course: tr('Terminó un curso', 'Finished a course'), streak: tr('7 días seguidos de estudio', 'Studied 7 days in a row'),
    review: tr('Opinó sobre un curso', 'Reviewed a course'), purchase: tr('Parte de una compra', 'Credits back from a purchase'), referrer: tr('Invitó a alguien que compró', 'Invited someone who bought'), referred: tr('Llegó invitada: primera compra', 'Was invited: first purchase'),
    spend: tr('Usó créditos en un pedido', 'Used credits on an order'), return: tr('Devolución por reembolso', 'Returned after a refund'), reversal: tr('Reembolso: se quitaron créditos ganados', 'Refund: earned credits removed'), admin: tr('Ajuste del equipo', 'Adjusted by the team')
};

// Saldo, código de invitación, movimientos y ajuste a mano.
export function creditsSection(credits = {}) {
    const { balance = 0, code = null, invited = 0, rewarded = 0, referredBy = null, history = [] } = credits;
    const detail = (row) => row.note || (row.order ? `${tr('Pedido', 'Order')} ${row.order}` : row.reason === 'lesson' || row.reason === 'course' || row.reason === 'review' ? row.reference : '');
    return `<section class="adm-card" id="credits-card"><h2>${tr('Créditos', 'Credits')}</h2>
        <ul class="adm-list">
            <li><span>${tr('Saldo', 'Balance')}</span><strong id="credits-balance">${esc(balance)}</strong></li>
            <li><span>${tr('Código de invitación', 'Invitation code')}</span><span>${code ? `<code>${esc(code)}</code>` : `<span class="adm-muted">${tr('Se crea cuando abre su campus', 'Created when they open their campus')}</span>`}</span></li>
            <li><span>${tr('Llegó invitada por', 'Invited by')}</span><span>${referredBy ? `<a href="#/people/${esc(referredBy.id)}">${esc(referredBy.name)}</a>` : `<span class="adm-muted">${tr('Nadie', 'Nobody')}</span>`}</span></li>
            <li><span>${tr('Personas que invitó', 'People they invited')}</span><span>${esc(invited)} ${tr('se registraron', 'signed up')} · ${esc(rewarded)} ${tr('compraron', 'bought')}</span></li>
        </ul>
        <form id="credits-form" class="adm-toolbar" style="margin-top:14px" novalidate>
            ${field('amount', tr('Sumar o restar créditos', 'Add or subtract credits'), '', { type: 'number', attrs: 'min="-100000" max="100000" step="1" required', help: tr('Positivo suma, negativo resta.', 'A positive number adds, a negative one subtracts.') })}
            ${field('note', tr('Motivo (lo ve la persona)', 'Reason (the person sees it)'), '', { attrs: 'maxlength="200" required' })}
            <button class="adm-btn" type="submit">${tr('Ajustar', 'Adjust')}</button></form>
        <div class="adm-table-wrap" style="margin-top:14px"><table class="adm-table stack"><thead><tr><th>${tr('Fecha', 'Date')}</th><th>${tr('Motivo', 'Reason')}</th><th>${tr('Detalle', 'Details')}</th><th class="num">${tr('Créditos', 'Credits')}</th></tr></thead><tbody>
            ${history.length ? history.map((row) => `<tr><td data-label="${tr('Fecha', 'Date')}">${day(row.date)}</td><td data-label="${tr('Motivo', 'Reason')}">${esc(CREDIT_REASONS[row.reason] ?? row.reason)}</td><td data-label="${tr('Detalle', 'Details')}">${esc(detail(row))}</td><td class="num" data-label="${tr('Créditos', 'Credits')}">${row.amount > 0 ? '+' : ''}${esc(row.amount)}</td></tr>`).join('') : empty(tr('Todavía no tiene movimientos.', 'There is no activity yet.'), 4)}
        </tbody></table></div></section>`;
}

// La ficha se vuelve a dibujar por tarjetas (ver controllers/users.js): cada una se busca con su selector.
// Notas internas sobre la persona: las lee la administración, nunca quien estudia.
export const notesSection = (notes = []) => `<section class="adm-card" id="user-notes"><h2>${tr('Notas del equipo', 'Team notes')}</h2><p class="adm-muted adm-small">${tr('Solo se ven en el panel. La persona no las ve.', 'They only appear in the admin panel. The person can’t see them.')}</p>
    ${notes.length ? `<ul class="adm-list">${notes.map((note) => `<li data-note="${esc(note.id)}"><span>${esc(note.body).replaceAll('\n', '<br>')}<br><span class="adm-muted adm-small">${esc(note.author ?? tr('Una cuenta borrada', 'A deleted account'))} · ${when(note.created_at)}</span></span><button class="adm-btn ghost sm" type="button" data-delete-note>${tr('Borrar', 'Delete')}</button></li>`).join('')}</ul>` : ''}
    <form id="note-form" novalidate>${field('note', tr('Nota nueva', 'New note'), '', { type: 'textarea', attrs: 'maxlength="1000" rows="2"' })}<div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="submit">${tr('Guardar la nota', 'Save note')}</button></div></form></section>`;

export const USER_PARTS = ['#user-notes', '.adm-head', '#user-facts', '#user-work', '#user-mails', '#user-leads', '#user-account', '#user-password', '#user-access', '#user-orders', '#credits-card', '#certificates-card', '#user-sessions', '#user-messages'];

// Avance en un curso: «6 de 8 clases», su barra y la última vez que completó una.
export function courseProgress(row) {
    if (!row?.lessons) return row?.done ? `<span class="adm-small">${plural(row.done, ...tr(['clase completada', 'clases completadas'], ['lesson completed', 'lessons completed']))}</span>` : `<span class="adm-muted adm-small">${tr('El curso todavía no tiene clases', 'The course has no lessons yet')}</span>`;
    return `${meter({ value: row.done, max: row.lessons, label: `${row.done} ${tr('de', 'of')} ${plural(row.lessons, ...tr(['clase', 'clases'], ['lesson', 'lessons']))}` })}${row.last_at ? `<span class="adm-muted adm-small">${tr('Última', 'Latest')}: ${day(row.last_at)}</span>` : ''}`;
}

// Lo que hizo en el panel una persona del equipo, según el registro de cambios.
export const workSection = (user, work) => (work ? `<section class="adm-card" id="user-work"><h2>${tr('Trabajo en el panel', 'Work in the panel')}</h2>
    ${factRow([[tr('Cambios en 30 días', 'Changes in 30 days'), esc(work.changes)], [tr('Artículos publicados', 'Published posts'), esc(work.posts)], [tr('Borradores', 'Drafts'), esc(work.drafts)]])}
    ${work.recent.length ? `<ul class="adm-list">${work.recent.map((entry) => `<li><span>${auditPhrase(entry)}${auditDetail(entry.detail, entry.target_name, entry.action) ? `<br><span class="adm-muted adm-small">${esc(auditDetail(entry.detail, entry.target_name, entry.action).slice(0, 160))}</span>` : ''}</span><span class="adm-muted adm-small nowrap">${when(entry.at)}</span></li>`).join('')}</ul>
    <p class="adm-small"><a href="${esc(listUrl('registro', { persona: user.id }))}">${tr('Ver todo en el registro', 'View it all in the activity log')}</a></p>` : `<p class="adm-muted">${tr('Todavía no ha cambiado nada en el panel.', 'They haven’t changed anything in the panel yet.')}</p>`}</section>` : '');

const mailsSection = (user, mails = []) => `<section class="adm-card" id="user-mails"><h2>${tr('Correos que se le enviaron', 'Emails sent to them')}</h2>${mails.length ? `<ul class="adm-list">${mails.map((mail) => `<li data-mail="${esc(mail.id)}"><span>${esc(mail.subject)}<br><span class="adm-muted adm-small">${when(mail.created_at)}${mail.sender ? ` · ${esc(mail.sender)}` : ''}</span></span><button class="adm-btn ghost sm" type="button" data-view-mail aria-label="${tr(`Ver el correo «${esc(mail.subject)}»`, `View the email “${esc(mail.subject)}”`)}">${tr('Ver', 'View')}</button></li>`).join('')}</ul>` : `<p class="adm-muted">${tr('El equipo todavía no le ha escrito desde el panel.', 'The team hasn’t written to them from the panel yet.')}</p>`}</section>`;

const leadsSection = (leads = []) => (leads.length ? `<section class="adm-card" id="user-leads"><h2>${tr('Cursos de los que pidió aviso', 'Courses they asked to hear about')}</h2><ul class="adm-list">${leads.map((lead) => `<li><span><a href="${esc(listUrl('interesados', { curso: lead.course_id }))}">${esc(named(lead, 'course_title'))}</a><br><span class="adm-muted adm-small">${tr('Lo pidió el', 'Requested on')} ${day(lead.created_at)}</span></span>${lead.enrolled ? pill(tr('Ya lo tiene', 'Already has it'), 'ok') : lead.notified_at ? pill(tr('Avisado', 'Notified'), 'info') : pill(tr('Por avisar', 'To notify'), 'warn')}</li>`).join('')}</ul></section>` : '');

// Acciones de la ficha: escribirle queda a la vista; lo demás, en el menú.
function userActions(user, self, { canChat, canNotify }) {
    const student = user.role === 'student' && user.status === 'active';
    const menu = `<button class="adm-btn ghost" type="button" id="reset-link">${tr('Enlace para nueva contraseña', 'Link for a new password')}</button><button class="adm-btn ghost" type="button" id="revoke-sessions">${tr('Cerrar sus sesiones', 'Sign them out everywhere')}</button>${self ? '' : `<button class="adm-btn ghost" type="button" id="toggle-access">${user.status === 'active' ? tr('Suspender acceso', 'Suspend access') : tr('Devolver acceso', 'Restore access')}</button><button class="adm-btn danger" type="button" id="delete-user">${tr('Borrar cuenta', 'Delete account')}</button>`}`;
    return `${canChat && student ? `<button class="adm-btn" type="button" id="open-chat">${tr('Abrir chat', 'Open chat')}</button>` : ''}<button class="adm-btn${canChat && student ? ' ghost' : ''}" type="button" id="write-user">${tr('Escribir correo', 'Write an email')}</button>${canNotify && student ? `<a class="adm-btn ghost" href="${esc(listUrl('notificaciones', { nuevo: 1, persona: user.email }))}">${tr('Enviarle una notificación', 'Send a notification')}</a>` : ''}${rowMenu('user', user.name, menu)}`;
}

const SESSIONS = 4;
function sessionsSection(sessions) {
    const rows = sessions.map((session) => `<li><span title="${esc(session.user_agent)}">${esc(deviceName(session.user_agent))}<br><span class="adm-muted adm-small">${session.last_seen_at ? `${tr('Usada', 'Last used')} ${when(session.last_seen_at)} · ` : ''}${tr('Desde', 'Since')} ${when(session.created_at)} · IP ${esc(session.ip)}</span></span></li>`);
    return `<section class="adm-card" id="user-sessions"><h2>${tr('Sesiones abiertas', 'Open sessions')}</h2><ul class="adm-list">${rows.length ? rows.slice(0, SESSIONS).join('') : `<li class="adm-muted">${tr('Ninguna.', 'None.')}</li>`}</ul>${rows.length > SESSIONS ? `<details class="adm-more"><summary>${tr('Ver', 'View')} ${plural(rows.length - SESSIONS, ...tr(['sesión más', 'sesiones más'], ['more session', 'more sessions']))}</summary><ul class="adm-list">${rows.slice(SESSIONS).join('')}</ul></details>` : ''}</section>`;
}

export function userPage({ data, courses, self, back = '#/people', canChat = false, canNotify = false, demo = false }) {
    const { user } = data;
    const owned = new Set(data.enrollments.map((row) => row.course_id));
    const progress = Object.fromEntries(data.progress.map((row) => [row.course_id, row]));
    const paid = data.orders.filter((order) => order.status === 'paid' && (order.provider !== 'demo' || demo));
    const seen = user.seenAt ?? user.lastLoginAt;
    return `${head(user.name, `${emailText(user.email)} · ${badge(user.role)} ${badge(user.status)}`, userActions(user, self, { canChat, canNotify }), `<a href="${esc(back)}">← ${tr('Personas', 'People')}</a>`, avatar(user.name, 'is-big'))}
        <div id="user-facts">${factRow([[tr('Última visita', 'Last visit'), seen ? when(seen) : tr('Nunca entró', 'Never signed in')], [tr('Cursos', 'Courses'), esc(data.enrollments.length)], [tr('Pagado', 'Paid'), paid.length ? [...new Set(paid.map((order) => order.currency))].map((currency) => money(paid.filter((order) => order.currency === currency).reduce((sum, order) => sum + order.total - (order.refunded ?? 0), 0), currency)).join(' + ') : '—'], [tr('Créditos', 'Credits'), esc(data.credits?.balance ?? 0)], [tr('Cuenta desde', 'Joined'), day(user.createdAt)]])}</div>
        ${workSection(user, data.work)}
        <div class="adm-two">
        <div class="adm-column"><section class="adm-card" id="user-account"><h2>${tr('Cuenta', 'Account')}</h2><form id="user-form" class="adm-form" novalidate>
            ${field('firstName', tr('Nombre', 'First name'), user.firstName ?? user.name, { required: true, attrs: 'maxlength="60"' })}${field('lastName', tr('Apellidos', 'Last name'), user.lastName ?? '', { required: true, attrs: 'maxlength="80"' })}
            ${field('email', tr('Correo', 'Email address'), user.email, { type: 'email', required: true, help: data.identities?.length ? tr('Si lo cambias, ya no podrá entrar con el Google, Microsoft o Apple del correo anterior.', 'If you change it, they will no longer be able to sign in with the Google, Microsoft or Apple account from the old email address.') : '' })}${select('country', tr('País de residencia', 'Country of residence'), countryOptions(user.country), user.country ?? '')}
            ${select('role', tr('Rol', 'Role'), ROLE_OPTIONS, user.role, { attrs: self ? 'disabled' : '', help: user.role === 'student' ? '' : ROLE_HELP })}
            ${select('status', tr('Estado', 'Status'), [['active', tr('Activa', 'Active')], ['disabled', tr('Desactivada (no puede entrar)', 'Deactivated (can’t sign in)')]], user.status, { attrs: self ? 'disabled' : '' })}
            ${rolePassword(self)}
            ${detailFields(user)}
            <div class="wide">${check('marketing', tr('Acepta recibir novedades y promociones por correo', 'Agrees to receive news and offers by email'), user.marketing)}<small class="adm-muted adm-small">${tr('Quítalo si la persona pide no recibir más correos de promoción. Queda la fecha del cambio.', 'Clear this if the person asks not to receive any more promotional emails. The date of the change is kept.')}</small></div>
            <div class="wide"><h3 class="adm-small">${tr('Lo que aceptó al registrarse', 'What they accepted when they signed up')}</h3>${consentList(user)}</div>
            <div class="wide"><h3 class="adm-small">${tr('Cómo entra', 'How they sign in')}</h3>${signInMethods(user, data.identities)}</div>
            <p class="adm-muted adm-small wide">${tr('Alta', 'Joined')} ${day(user.createdAt)} · ${tr('último inicio de sesión', 'last sign-in')}: ${when(user.lastLoginAt)}${self ? tr(' · Es tu cuenta: no puedes cambiar tu propio rol ni desactivarla.', ' · This is your account: you can’t change your own role or deactivate it.') : ''}</p>
            <div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div></form></section>
        ${notesSection(data.notes)}${sessionsSection(data.sessions)}</div>
        <div class="adm-column">${passwordSection(user, { self, demo, identities: data.identities })}
        <section class="adm-card" id="user-access"><h2>${tr('Acceso a cursos', 'Course access')}</h2>
            <ul class="adm-list" id="enrollment-list">${data.enrollments.length ? data.enrollments.map((row) => `<li data-course="${esc(row.course_id)}"><span><a href="#/courses/${esc(row.course_id)}">${esc(named(row))}</a><br><span class="adm-muted adm-small">${row.organization_id ? `${SOURCES.organization}: ${esc(row.organization_name)}` : esc(SOURCES[row.source])}${row.order_id ? ` · ${esc(row.order_id)}` : ''}${row.granted_by_name ? ` · ${tr('por', 'by')} ${esc(row.granted_by_name)}` : ''} · ${tr('desde el', 'since')} ${day(row.granted_at)}${row.expires_at ? ` · ${row.expires_at <= new Date().toISOString() ? tr('terminó el', 'ended on') : tr('hasta el', 'until')} ${day(row.expires_at)}` : ''}</span><br>${courseProgress(progress[row.course_id])}</span>${row.organization_id ? '' : `<button class="adm-btn danger sm" type="button" data-revoke>${tr('Quitar', 'Remove')}</button>`}</li>`).join('') : `<li class="adm-muted">${tr('Sin cursos.', 'No courses.')}</li>`}</ul>
            <form id="grant-form" novalidate class="adm-toolbar" style="margin-top:14px">${select('course', tr('Dar acceso a', 'Give access to'), courses.filter((course) => !owned.has(course.id)).map((course) => [course.id, `${inLang(course)} (${STATUS[courseState(course)][0]})`]), '')}${select('source', tr('Motivo', 'Reason'), [['admin', tr('Acceso manual', 'Manual access')], ['scholarship', tr('Beca', 'Scholarship')], ['free', tr('Gratis', 'Free')]], 'admin')}<button class="adm-btn" type="submit">${tr('Dar acceso', 'Give access')}</button></form>
        </section>
        <section class="adm-card" id="user-messages"><h2>${tr('Mensajes que envió', 'Messages they sent')}</h2>${data.feedback.length ? `<p class="adm-small"><a href="${esc(listUrl('mensajes', { estado: 'todos', q: user.email }))}">${tr('Verlos en «Mensajes»', 'View them in “Messages”')}</a></p>` : ''}<ul class="adm-list">${data.feedback.length ? data.feedback.map((item) => `<li><span>${esc(item.message)}<br><span class="adm-muted adm-small">${esc(KINDS[item.kind])} · ${day(item.created_at)}</span></span>${badge(item.status)}</li>`).join('') : `<li class="adm-muted">${tr('Ninguno.', 'None.')}</li>`}</ul></section>
        ${mailsSection(user, data.mails)}${leadsSection(data.leads)}
        ${certificatesSection(data.certificates, data.scholarships)}</div></div>
        <section class="adm-card" id="user-orders"><h2>${tr('Pedidos', 'Orders')}</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Pedido', 'Order')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Medio', 'Method')}</th><th class="num">Total</th><th>${tr('Fecha', 'Date')}</th></tr></thead><tbody>
            ${data.orders.length ? data.orders.map((order) => `<tr><td class="is-main" data-label="${tr('Pedido', 'Order')}"><button class="adm-link" type="button" data-order-detail="${esc(order.id)}">${esc(order.id)}</button></td><td class="is-state" data-label="${tr('Estado', 'Status')}">${orderBadge(order)}</td><td data-label="${tr('Medio', 'Method')}">${esc(PROVIDERS[order.provider])}</td><td class="num" data-label="Total">${money(order.total, order.currency)}</td><td data-label="${tr('Fecha', 'Date')}">${when(order.created_at)}</td></tr>`).join('') : empty(tr('Sin pedidos.', 'No orders.'), 5)}
        </tbody></table></div></section>
        ${creditsSection(data.credits)}
        <p class="adm-small"><a href="${esc(listUrl('registro', { q: user.id }))}">${tr('Ver en el registro los cambios hechos a esta cuenta', 'View the changes made to this account in the activity log')}</a></p>`;
}
