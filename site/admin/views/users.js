// Vistas de personas: lista, ficha y alta de cuenta.
import { esc, money, day, when, badge, orderBadge, pill, plural, dateText, deviceName, emailText, courseState, STATUS, SOURCES, KINDS, PROVIDERS } from '../core/format.js';
import { avatar, field, select, check, factRow, formFoot, head, empty, noMatches, pager, csvLink, person, rowMenu } from '../core/html.js';
import { exportLabel, filterBar, filterCheck, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { auditDetail, auditPhrase } from './site.js';
import { countries, educationLevels, countryName } from '../../js/account-fields.js';

// País y nivel educativo como listas; un código que no esté en la lista se conserva como opción.
const countryOptions = (value) => [['', 'Sin país'], ...countries.map(([code, name]) => [code, name]), ...(value && !countries.some(([code]) => code === value) ? [[value, value]] : [])];
const educationOptions = [['', 'Sin dato'], ...educationLevels.map(([key, name]) => [key, name])];
const phoneAttrs = 'maxlength="25" inputmode="tel" autocomplete="off"';

// Datos opcionales de las políticas: teléfono, profesión y nivel educativo.
const detailFields = (user = {}) => `${field('phone', 'Teléfono o WhatsApp (opcional)', user.phone ?? '', { type: 'tel', attrs: phoneAttrs, help: 'Con código de país, por ejemplo +506 8888 8888.' })}
    ${field('profession', 'Profesión u ocupación (opcional)', user.profession ?? '', { attrs: 'maxlength="80"' })}
    ${select('education', 'Último nivel educativo (opcional)', educationOptions, user.education ?? '')}`;

// Cómo entra la persona: contraseña propia y servicios del inicio rápido (Google, Microsoft, Apple).
const PROVIDER_NAMES = { google: 'Google', microsoft: 'Microsoft', apple: 'Apple' };
export function signInMethods(user, identities = []) {
    const items = [];
    if (user.hasPassword !== false) items.push('<li><span>Correo y contraseña</span><span>Sí</span></li>');
    for (const identity of identities) items.push(`<li><span>${esc(PROVIDER_NAMES[identity.provider] ?? identity.provider)}</span><span>${esc(identity.email ?? '')}${identity.last_used_at ? ` · último uso ${when(identity.last_used_at)}` : ''}</span></li>`);
    if (!items.length) items.push('<li class="adm-muted">Todavía no eligió contraseña. Usa «Enlace para nueva contraseña» si la necesita.</li>');
    return `<ul class="adm-list" id="sign-in-list">${items.join('')}</ul>`;
}

// Certificados con folio (se pueden anular) y becas de convenios que usó.
export function certificatesSection(certificates = [], scholarships = []) {
    const certs = certificates.length ? `<ul class="adm-list" id="certificate-list">${certificates.map((cert) => `<li data-folio="${esc(cert.folio)}"><span><strong>${esc(cert.titleEs)}</strong><br><span class="adm-muted adm-small"><code class="adm-code">${esc(cert.folio)}</code> · emitido ${day(cert.issuedAt)}${cert.revoked ? ` · <strong>anulado ${day(cert.revokedAt)}</strong>` : ''}</span></span>
        <span class="adm-actions"><a class="adm-btn ghost sm" href="./certificado.html?folio=${encodeURIComponent(cert.folio)}" target="_blank" rel="noopener">Verificar</a>${cert.revoked ? '<button class="adm-btn ghost sm" type="button" data-restore>Volver a validar</button>' : '<button class="adm-btn danger sm" type="button" data-cancel>Anular</button>'}</span></li>`).join('')}</ul>`
        : '<p class="adm-muted">Todavía no tiene certificados. Se emiten solos al completar todas las clases de un curso.</p>';
    const becas = scholarships.length ? `<ul class="adm-list" id="scholarship-list">${scholarships.map((row) => `<li><span>${esc(row.institution)} · <code class="adm-code">${esc(row.code)}</code></span><span>${esc(row.course_title ?? row.course_id)} · ${when(row.redeemed_at)}</span></li>`).join('')}</ul>` : '';
    return `<section class="adm-card" id="certificates-card"><h2>Certificados</h2>${certs}${becas ? `<h3 class="adm-small">Becas de convenios</h3>${becas}` : ''}</section>`;
}

// Lo que la persona aceptó al registrarse (solo lectura: no se cambia desde el panel).
export function consentList(user) {
    const date = (value) => (value ? day(value) : null);
    const terms = user.termsVersion ? `Versión ${esc(user.termsVersion)} · ${date(user.termsAcceptedAt)}` : '<span class="adm-muted">Sin registro (cuenta creada antes de la versión 1.0 o desde el panel)</span>';
    const adult = user.adultConfirmedAt ? `Sí · ${date(user.adultConfirmedAt)}` : '<span class="adm-muted">Sin registro</span>';
    const marketing = user.marketing ? `Sí${user.marketingUpdatedAt ? ` · desde ${date(user.marketingUpdatedAt)}` : ''}` : `No${user.marketingUpdatedAt ? ` · ${date(user.marketingUpdatedAt)}` : ''}`;
    return `<ul class="adm-list" id="consent-list">
        <li><span>Condiciones y privacidad aceptadas</span><span>${terms}</span></li>
        <li><span>Confirmó ser mayor de 18 años</span><span>${adult}</span></li>
        <li><span>Acepta recibir novedades y promociones</span><span>${marketing}</span></li></ul>`;
}

// Filtros de Personas, con el nombre que llevan en la dirección. `userQuery` los pasa a los del servidor.
export const USER_FILTERS = ['q', 'rol', 'curso', 'acceso', 'estado', 'pais', 'novedades', 'desde', 'hasta', 'orden'];
export const userQuery = (filters) => ({ q: filters.q, role: filters.rol, course: filters.curso, access: filters.acceso, status: filters.estado, country: filters.pais, marketing: filters.novedades, from: filters.desde, to: filters.hasta, sort: filters.orden });
const ROLES = [['', 'Todos'], ['student', 'Estudiantes'], ['team', 'Equipo'], ['editor', 'Colaboradores'], ['admin', 'Administradores']];
const VISITS = [['', 'Cualquiera'], ['30', 'Hace más de 30 días'], ['90', 'Hace más de 90 días'], ['never', 'Nunca entró']];
const STATES = [['', 'Todas'], ['active', 'Activas'], ['disabled', 'Desactivadas']];
const textOf = (options, value) => options.find(([key]) => key === value)?.[1] ?? '';

function userFilters(filters, courses, places) {
    const byName = places.map((code) => [code, countryName(code) || code]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
    const more = `${filterSelect('estado', 'Cuenta', STATES, filters.estado)}${filterSelect('pais', 'País', [['', 'Todos'], ...byName], filters.pais)}
        ${filterDate('desde', 'Alta desde', filters.desde)}${filterDate('hasta', 'Alta hasta', filters.hasta)}${filterCheck('novedades', 'Acepta novedades', filters.novedades)}<button class="adm-btn ghost sm" type="submit">Aplicar</button>`;
    return filterBar({ id: 'user-search', label: 'Buscar personas', hint: 'Nombre, correo o teléfono', q: filters.q,
        selects: filterSelect('rol', 'Rol', ROLES, filters.rol) + filterSelect('curso', 'Curso', [['', 'Todos'], ['none', 'Sin ningún curso'], ...courses.map((course) => [course.id, course.title_es]).sort((a, b) => a[1].localeCompare(b[1], 'es'))], filters.curso)
            + filterSelect('acceso', 'Última visita', VISITS, filters.acceso) + filterSelect('orden', 'Orden', [['', 'Alta reciente'], ['name', 'Nombre'], ['seen', 'Última visita'], ['spent', 'Más pagado'], ['courses', 'Más cursos']], filters.orden),
        more: moreFilters(filters, ['estado', 'pais', 'desde', 'hasta', 'novedades'], more) });
}
const userLabels = (courses) => ({
    q: searchLabel, rol: (value) => textOf(ROLES, value), curso: (value) => (value === 'none' ? 'Sin ningún curso' : courses.find((course) => course.id === value)?.title_es ?? value), acceso: (value) => (value === 'never' ? 'Nunca entró' : `Última visita: ${textOf(VISITS, value).toLowerCase()}`),
    estado: (value) => `Cuentas ${textOf(STATES, value).toLowerCase()}`, pais: (value) => countryName(value) || value, novedades: 'Acepta novedades', desde: (value) => `Alta desde ${dateText(value)}`, hasta: (value) => `Alta hasta ${dateText(value)}`
});
const none = '<span class="adm-muted adm-none">—</span>';

// En la vista del equipo, lo que hizo cada quien en el panel ocupa el lugar de sus cursos y lo que pagó.
function userRow(user, team) {
    const own = team && user.work ? `<td class="num" data-label="Cambios (30 días)">${user.work.changes ? `<a href="${esc(listUrl('registro', { persona: user.id }))}">${user.work.changes}</a>` : '0'}</td><td class="num" data-label="Artículos">${user.work.posts}${user.work.drafts ? ` <span class="adm-muted adm-small">+ ${plural(user.work.drafts, 'borrador', 'borradores')}</span>` : ''}</td>`
        : `<td class="num" data-label="Cursos">${user.courses}</td><td class="num" data-label="Pagado">${user.spent ? money(user.spent) : none}</td>`;
    return `<tr><td class="is-main" data-label="Persona">${person({ name: user.name, email: user.email, href: `#/personas/${encodeURIComponent(user.id)}`, note: user.phone ? `<br>${esc(user.phone)}` : '' })}</td><td data-label="País">${esc(countryName(user.country)) || none}</td>
        <td data-label="Rol">${badge(user.role)}</td><td class="is-state" data-label="Cuenta">${badge(user.status)}</td>${own}<td data-label="Alta"><span class="nowrap">${day(user.createdAt)}</span></td><td data-label="Última visita">${user.seenAt ?? user.lastLoginAt ? when(user.seenAt ?? user.lastLoginAt) : '<span class="adm-muted">Nunca entró</span>'}</td></tr>`;
}

export function usersPage({ data, q = '', role = '', filters: given = {}, courses = [], exportUrl, accessUrl = '' }) {
    const filters = { ...Object.fromEntries(USER_FILTERS.map((name) => [name, ''])), q, rol: role, ...given };
    const team = filters.rol === 'team';
    const all = data.accounts ?? data.total;
    return `${head('Personas', `${plural(all, 'cuenta', 'cuentas')} de estudiantes y del equipo.`, `${csvLink(exportUrl, 'personas', exportLabel(filters, data.total))}${accessUrl ? csvLink(accessUrl, 'accesos', hasFilters(filters) ? 'Descargar sus accesos' : 'Descargar accesos') : ''}<button class="adm-btn ghost" type="button" data-new-team>Nuevo colaborador</button><button class="adm-btn" type="button" id="new-user">Nueva cuenta</button>`)}
    ${userFilters(filters, courses, data.countries ?? [])}${filterSummary({ section: 'personas', filters, labels: userLabels(courses), ...data, one: 'cuenta', many: 'cuentas' })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>País</th><th>Rol</th><th>Cuenta</th>${team ? '<th class="num">Cambios (30 días)</th><th class="num">Artículos</th>' : '<th class="num">Cursos</th><th class="num">Pagado</th>'}<th>Alta</th><th>Última visita</th></tr></thead><tbody>
    ${data.users.length ? data.users.map((user) => userRow(user, team)).join('') : hasFilters(filters) ? noMatches(8, '#/personas') : empty('No hay cuentas.', 8, { name: 'personas' })}
    </tbody></table></div>${pager(data, listUrl('personas', filters))}`;
}

// Qué puede hacer cada rol del equipo (StaffPolicy.js en el servidor).
const ROLE_HELP = 'Colaborador: cursos, archivos, escuelas, blog, chat, mensajes y notificaciones. No ve ventas, personas ni ajustes. Administrador: todo.';

export const newUserForm = (role = 'student') => `<form novalidate><h2>${role === 'editor' ? 'Nuevo colaborador' : 'Nueva cuenta'}</h2><div class="adm-form">
    ${field('firstName', 'Nombre', '', { required: true, attrs: 'maxlength="60" autofocus' })}${field('lastName', 'Apellidos', '', { required: true, attrs: 'maxlength="80"' })}
    ${field('email', 'Correo', '', { type: 'email', required: true })}${select('country', 'País de residencia', countryOptions(''), '')}
    ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Colaborador'], ['admin', 'Administrador']], role, { help: ROLE_HELP })}
    ${detailFields()}
    <p class="wide adm-muted adm-small">No escribas una contraseña por la persona: se crea un enlace (válido 72 horas) para que ella elija la suya. Envíaselo por un canal de confianza.</p>
    </div>${formFoot(role === 'editor' ? 'Crear colaborador' : 'Crear cuenta')}</form>`;

// Texto para mandarle el enlace a una cuenta nueva. `panel`: dirección del panel, para quien es del equipo.
export function invitation({ firstName, role, resetLink, panel }) {
    const hello = `Hola, ${firstName}:`;
    const choose = `Elige tu contraseña aquí (el enlace vence en 72 horas y sirve una sola vez):\n${resetLink}`;
    return role === 'student' ? { subject: 'Tu cuenta en Solara', body: `${hello}\n\nYa tienes una cuenta en el campus de Solara. ${choose}` }
        : { subject: 'Tu acceso al panel de Solara', body: `${hello}\n\nYa tienes acceso al panel de Solara, en el equipo de ${role === 'admin' ? 'administración' : 'colaboración'}. ${choose}\n\nDespués entra en ${panel}` };
}

export const accountCreated = ({ name, body, canMail }) => `<div class="adm-dialog-body"><h2>Cuenta creada</h2><p>${esc(name)} todavía no tiene contraseña. Envíale este mensaje por un canal de confianza para que elija la suya.</p>
    <p class="adm-pre" id="invite-text">${esc(body)}</p>
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button><button class="adm-btn ghost" type="button" data-copy-invite>Copiar mensaje</button>${canMail ? '<button class="adm-btn" type="button" data-mail-invite>Enviárselo por correo</button>' : ''}</div></div>`;

// Ya hay una cuenta con ese correo: se ofrece abrirla en vez de dejar solo el error.
export const accountExists = ({ user, role }) => `Ya existe una cuenta ${role === 'student' ? 'de estudiante' : 'del equipo'} con ese correo. <a href="#/personas/${esc(user)}">Abre su ficha</a>${role === 'student' ? ' y cámbiale el rol.' : '.'}`;

// `self`: es la cuenta de quien está usando el panel (no puede cambiar su rol ni desactivarse).
// Motivos de cada movimiento de créditos (credit_ledger.reason).
export const CREDIT_REASONS = {
    profile: 'Completó su perfil', lesson: 'Terminó una clase', course: 'Terminó un curso', streak: '7 días seguidos de estudio',
    review: 'Opinó sobre un curso', purchase: 'Parte de una compra', referrer: 'Invitó a alguien que compró', referred: 'Llegó invitada: primera compra',
    spend: 'Usó créditos en un pedido', return: 'Devolución por reembolso', reversal: 'Reembolso: se quitaron créditos ganados', admin: 'Ajuste del equipo'
};

// Saldo, código de invitación, movimientos y ajuste a mano.
export function creditsSection(credits = {}) {
    const { balance = 0, code = null, invited = 0, rewarded = 0, referredBy = null, history = [] } = credits;
    const detail = (row) => row.note || (row.order ? `Pedido ${row.order}` : row.reason === 'lesson' || row.reason === 'course' || row.reason === 'review' ? row.reference : '');
    return `<section class="adm-card" id="credits-card"><h2>Créditos</h2>
        <ul class="adm-list">
            <li><span>Saldo</span><strong id="credits-balance">${esc(balance)}</strong></li>
            <li><span>Código de invitación</span><span>${code ? `<code>${esc(code)}</code>` : '<span class="adm-muted">Se crea cuando abre su campus</span>'}</span></li>
            <li><span>Llegó invitada por</span><span>${referredBy ? `<a href="#/personas/${esc(referredBy.id)}">${esc(referredBy.name)}</a>` : '<span class="adm-muted">Nadie</span>'}</span></li>
            <li><span>Personas que invitó</span><span>${esc(invited)} se registraron · ${esc(rewarded)} compraron</span></li>
        </ul>
        <form id="credits-form" class="adm-toolbar" style="margin-top:14px" novalidate>
            ${field('amount', 'Sumar o restar créditos', '', { type: 'number', attrs: 'min="-100000" max="100000" step="1" required', help: 'Positivo suma, negativo resta.' })}
            ${field('note', 'Motivo (lo ve la persona)', '', { attrs: 'maxlength="200" required' })}
            <button class="adm-btn" type="submit">Ajustar</button></form>
        <div class="adm-table-wrap" style="margin-top:14px"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Motivo</th><th>Detalle</th><th class="num">Créditos</th></tr></thead><tbody>
            ${history.length ? history.map((row) => `<tr><td data-label="Fecha">${day(row.date)}</td><td data-label="Motivo">${esc(CREDIT_REASONS[row.reason] ?? row.reason)}</td><td data-label="Detalle">${esc(detail(row))}</td><td class="num" data-label="Créditos">${row.amount > 0 ? '+' : ''}${esc(row.amount)}</td></tr>`).join('') : empty('Todavía no tiene movimientos.', 4)}
        </tbody></table></div></section>`;
}

// La ficha se vuelve a dibujar por tarjetas (ver controllers/users.js): cada una se busca con su selector.
export const USER_PARTS = ['.adm-head', '#user-facts', '#user-work', '#user-mails', '#user-leads', '#user-account', '#user-access', '#user-orders', '#credits-card', '#certificates-card', '#user-sessions', '#user-messages'];

// Avance en un curso: «6 de 8 clases», su barra y la última vez que completó una.
export function courseProgress(row) {
    if (!row?.lessons) return row?.done ? `<span class="adm-small">${plural(row.done, 'clase completada', 'clases completadas')}</span>` : '<span class="adm-muted adm-small">El curso todavía no tiene clases</span>';
    return `${meter({ value: row.done, max: row.lessons, label: `${row.done} de ${plural(row.lessons, 'clase', 'clases')}` })}${row.last_at ? `<span class="adm-muted adm-small">Última: ${day(row.last_at)}</span>` : ''}`;
}

// Lo que hizo en el panel una persona del equipo, según el registro de cambios.
export const workSection = (user, work) => (work ? `<section class="adm-card" id="user-work"><h2>Trabajo en el panel</h2>
    ${factRow([['Cambios en 30 días', esc(work.changes)], ['Artículos publicados', esc(work.posts)], ['Borradores', esc(work.drafts)]])}
    ${work.recent.length ? `<ul class="adm-list">${work.recent.map((entry) => `<li><span>${auditPhrase(entry)}${auditDetail(entry.detail, entry.target_name, entry.action) ? `<br><span class="adm-muted adm-small">${esc(auditDetail(entry.detail, entry.target_name, entry.action).slice(0, 160))}</span>` : ''}</span><span class="adm-muted adm-small nowrap">${when(entry.at)}</span></li>`).join('')}</ul>
    <p class="adm-small"><a href="${esc(listUrl('registro', { persona: user.id }))}">Ver todo en el registro</a></p>` : '<p class="adm-muted">Todavía no ha cambiado nada en el panel.</p>'}</section>` : '');

const mailsSection = (user, mails = []) => `<section class="adm-card" id="user-mails"><h2>Correos que se le enviaron</h2>${mails.length ? `<ul class="adm-list">${mails.map((mail) => `<li data-mail="${esc(mail.id)}"><span>${esc(mail.subject)}<br><span class="adm-muted adm-small">${when(mail.created_at)}${mail.sender ? ` · ${esc(mail.sender)}` : ''}</span></span><button class="adm-btn ghost sm" type="button" data-view-mail aria-label="Ver el correo «${esc(mail.subject)}»">Ver</button></li>`).join('')}</ul>` : '<p class="adm-muted">El equipo todavía no le ha escrito desde el panel.</p>'}</section>`;

const leadsSection = (leads = []) => (leads.length ? `<section class="adm-card" id="user-leads"><h2>Cursos de los que pidió aviso</h2><ul class="adm-list">${leads.map((lead) => `<li><span><a href="${esc(listUrl('interesados', { curso: lead.course_id }))}">${esc(lead.course_title)}</a><br><span class="adm-muted adm-small">Lo pidió el ${day(lead.created_at)}</span></span>${lead.enrolled ? pill('Ya lo tiene', 'ok') : lead.notified_at ? pill('Avisado', 'info') : pill('Por avisar', 'warn')}</li>`).join('')}</ul></section>` : '');

// Acciones de la ficha: escribirle queda a la vista; lo demás, en el menú.
function userActions(user, self, { canChat, canNotify }) {
    const student = user.role === 'student' && user.status === 'active';
    const menu = `<button class="adm-btn ghost" type="button" id="reset-link">Enlace para nueva contraseña</button><button class="adm-btn ghost" type="button" id="revoke-sessions">Cerrar sus sesiones</button>${self ? '' : `<button class="adm-btn ghost" type="button" id="toggle-access">${user.status === 'active' ? 'Suspender acceso' : 'Devolver acceso'}</button><button class="adm-btn danger" type="button" id="delete-user">Borrar cuenta</button>`}`;
    return `${canChat && student ? '<button class="adm-btn" type="button" id="open-chat">Abrir chat</button>' : ''}<button class="adm-btn${canChat && student ? ' ghost' : ''}" type="button" id="write-user">Escribir correo</button>${canNotify && student ? `<a class="adm-btn ghost" href="${esc(listUrl('notificaciones', { nuevo: 1, persona: user.email }))}">Enviarle una notificación</a>` : ''}${rowMenu('user', user.name, menu)}`;
}

const SESSIONS = 4;
function sessionsSection(sessions) {
    const rows = sessions.map((session) => `<li><span title="${esc(session.user_agent)}">${esc(deviceName(session.user_agent))}<br><span class="adm-muted adm-small">${session.last_seen_at ? `Usada ${when(session.last_seen_at)} · ` : ''}Desde ${when(session.created_at)} · IP ${esc(session.ip)}</span></span></li>`);
    return `<section class="adm-card" id="user-sessions"><h2>Sesiones abiertas</h2><ul class="adm-list">${rows.length ? rows.slice(0, SESSIONS).join('') : '<li class="adm-muted">Ninguna.</li>'}</ul>${rows.length > SESSIONS ? `<details class="adm-more"><summary>Ver ${plural(rows.length - SESSIONS, 'sesión más', 'sesiones más')}</summary><ul class="adm-list">${rows.slice(SESSIONS).join('')}</ul></details>` : ''}</section>`;
}

export function userPage({ data, courses, self, back = '#/personas', canChat = false, canNotify = false, demo = false }) {
    const { user } = data;
    const owned = new Set(data.enrollments.map((row) => row.course_id));
    const progress = Object.fromEntries(data.progress.map((row) => [row.course_id, row]));
    const paid = data.orders.filter((order) => order.status === 'paid' && (order.provider !== 'demo' || demo));
    const seen = user.seenAt ?? user.lastLoginAt;
    return `${head(user.name, `${emailText(user.email)} · ${badge(user.role)} ${badge(user.status)}`, userActions(user, self, { canChat, canNotify }), `<a href="${esc(back)}">← Personas</a>`, avatar(user.name, 'is-big'))}
        <div id="user-facts">${factRow([['Última visita', seen ? when(seen) : 'Nunca entró'], ['Cursos', esc(data.enrollments.length)], ['Pagado', paid.length ? [...new Set(paid.map((order) => order.currency))].map((currency) => money(paid.filter((order) => order.currency === currency).reduce((sum, order) => sum + order.total - (order.refunded ?? 0), 0), currency)).join(' + ') : '—'], ['Créditos', esc(data.credits?.balance ?? 0)], ['Cuenta desde', day(user.createdAt)]])}</div>
        ${workSection(user, data.work)}
        <div class="adm-two">
        <section class="adm-card" id="user-account"><h2>Cuenta</h2><form id="user-form" class="adm-form" novalidate>
            ${field('firstName', 'Nombre', user.firstName ?? user.name, { required: true, attrs: 'maxlength="60"' })}${field('lastName', 'Apellidos', user.lastName ?? '', { required: true, attrs: 'maxlength="80"' })}
            ${field('email', 'Correo', user.email, { type: 'email', required: true, help: data.identities?.length ? 'Si lo cambias, ya no podrá entrar con el Google, Microsoft o Apple del correo anterior.' : '' })}${select('country', 'País de residencia', countryOptions(user.country), user.country ?? '')}
            ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Colaborador'], ['admin', 'Administrador']], user.role, { attrs: self ? 'disabled' : '', help: user.role === 'student' ? '' : ROLE_HELP })}
            ${select('status', 'Estado', [['active', 'Activa'], ['disabled', 'Desactivada (no puede entrar)']], user.status, { attrs: self ? 'disabled' : '' })}
            ${detailFields(user)}
            <div class="wide">${check('marketing', 'Acepta recibir novedades y promociones por correo', user.marketing)}<small class="adm-muted adm-small">Quítalo si la persona pide no recibir más correos de promoción. Queda la fecha del cambio.</small></div>
            <div class="wide"><h3 class="adm-small">Lo que aceptó al registrarse</h3>${consentList(user)}</div>
            <div class="wide"><h3 class="adm-small">Cómo entra</h3>${signInMethods(user, data.identities)}</div>
            <p class="adm-muted adm-small wide">Alta ${day(user.createdAt)} · último inicio de sesión: ${when(user.lastLoginAt)}${self ? ' · Es tu cuenta: no puedes cambiar tu propio rol ni desactivarla.' : ''}</p>
            <div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <div class="adm-column"><section class="adm-card" id="user-access"><h2>Acceso a cursos</h2>
            <ul class="adm-list" id="enrollment-list">${data.enrollments.length ? data.enrollments.map((row) => `<li data-course="${esc(row.course_id)}"><span><a href="#/cursos/${esc(row.course_id)}">${esc(row.title)}</a><br><span class="adm-muted adm-small">${esc(SOURCES[row.source])}${row.order_id ? ` · ${esc(row.order_id)}` : ''}${row.granted_by_name ? ` · por ${esc(row.granted_by_name)}` : ''} · desde el ${day(row.granted_at)}</span><br>${courseProgress(progress[row.course_id])}</span><button class="adm-btn danger sm" type="button" data-revoke>Quitar</button></li>`).join('') : '<li class="adm-muted">Sin cursos.</li>'}</ul>
            <form id="grant-form" class="adm-toolbar" style="margin-top:14px">${select('course', 'Dar acceso a', courses.filter((course) => !owned.has(course.id)).map((course) => [course.id, `${course.title_es} (${STATUS[courseState(course)][0]})`]), '')}${select('source', 'Motivo', [['admin', 'Acceso manual'], ['scholarship', 'Beca'], ['free', 'Gratis']], 'admin')}<button class="adm-btn" type="submit">Dar acceso</button></form>
        </section>
        <section class="adm-card" id="user-messages"><h2>Mensajes que envió</h2>${data.feedback.length ? `<p class="adm-small"><a href="${esc(listUrl('mensajes', { estado: 'todos', q: user.email }))}">Verlos en «Mensajes»</a></p>` : ''}<ul class="adm-list">${data.feedback.length ? data.feedback.map((item) => `<li><span>${esc(item.message)}<br><span class="adm-muted adm-small">${esc(KINDS[item.kind])} · ${day(item.created_at)}</span></span>${badge(item.status)}</li>`).join('') : '<li class="adm-muted">Ninguno.</li>'}</ul></section>
        ${mailsSection(user, data.mails)}${leadsSection(data.leads)}</div></div>
        <section class="adm-card" id="user-orders"><h2>Pedidos</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
            ${data.orders.length ? data.orders.map((order) => `<tr><td class="is-main" data-label="Pedido"><button class="adm-link" type="button" data-order-detail="${esc(order.id)}">${esc(order.id)}</button></td><td class="is-state" data-label="Estado">${orderBadge(order)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td><td class="num" data-label="Total">${money(order.total, order.currency)}</td><td data-label="Fecha">${when(order.created_at)}</td></tr>`).join('') : empty('Sin pedidos.', 5)}
        </tbody></table></div></section>
        ${creditsSection(data.credits)}
        ${certificatesSection(data.certificates, data.scholarships)}
        ${sessionsSection(data.sessions)}
        <p class="adm-small"><a href="${esc(listUrl('registro', { q: user.id }))}">Ver en el registro los cambios hechos a esta cuenta</a></p>`;
}
