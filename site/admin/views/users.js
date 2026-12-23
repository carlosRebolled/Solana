// Vistas de personas: lista, ficha y alta de cuenta.
import { esc, money, day, when, badge, plural, STATUS, SOURCES, KINDS, PROVIDERS } from '../core/format.js';
import { field, select, check, formFoot, head, empty, pager, csvLink } from '../core/html.js';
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
    const becas = scholarships.length ? `<ul class="adm-list" id="scholarship-list">${scholarships.map((row) => `<li><span>${esc(row.institution)} · <code class="adm-code">${esc(row.code)}</code></span><span>${esc(row.course_id)} · ${when(row.redeemed_at)}</span></li>`).join('')}</ul>` : '';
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

export const usersPage = ({ data, q, role, exportUrl }) => `${head('Personas', plural(data.total, 'cuenta', 'cuentas'), `${csvLink(exportUrl, 'personas')}<button class="adm-btn" type="button" id="new-user">Nueva cuenta</button>`)}
    <form class="adm-toolbar" id="user-search" role="search">${field('q', 'Buscar por nombre, correo o teléfono', q, { type: 'search' })}${select('rol', 'Rol', [['', 'Todos'], ['student', 'Estudiantes'], ['editor', 'Editores'], ['admin', 'Administradores']], role)}<button class="adm-btn ghost" type="submit">Buscar</button></form>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>País</th><th>Rol</th><th>Estado</th><th class="num">Cursos</th><th class="num">Pagado</th><th>Alta</th><th>Último acceso</th></tr></thead><tbody>
    ${data.users.length ? data.users.map((user) => `<tr><td data-label="Persona"><a href="#/personas/${esc(user.id)}"><strong>${esc(user.name)}</strong></a><br><span class="adm-muted adm-small">${esc(user.email)}${user.phone ? ` · ${esc(user.phone)}` : ''}</span></td><td data-label="País">${esc(countryName(user.country)) || '<span class="adm-muted">—</span>'}</td><td data-label="Rol">${badge(user.role)}</td><td data-label="Estado">${badge(user.status)}</td>
        <td class="num" data-label="Cursos">${user.courses}</td><td class="num" data-label="Pagado">${money(user.spent)}</td><td data-label="Alta">${day(user.createdAt)}</td><td data-label="Último acceso">${when(user.lastLoginAt)}</td></tr>`).join('') : empty('No hay cuentas que coincidan.', 8)}
    </tbody></table></div>${pager(data, `#/personas?q=${encodeURIComponent(q)}&rol=${encodeURIComponent(role)}`)}`;

export const newUserForm = () => `<form novalidate><h2>Nueva cuenta</h2><div class="adm-form">
    ${field('firstName', 'Nombre', '', { required: true, attrs: 'maxlength="60" autofocus' })}${field('lastName', 'Apellidos', '', { required: true, attrs: 'maxlength="80"' })}
    ${field('email', 'Correo', '', { type: 'email', required: true })}${select('country', 'País de residencia', countryOptions(''), '')}
    ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Editor (catálogo y mensajes)'], ['admin', 'Administrador (todo)']], 'student')}
    ${detailFields()}
    <p class="wide adm-muted adm-small">No escribas una contraseña por la persona: se crea un enlace (válido 72 horas) para que ella elija la suya. Envíaselo por un canal de confianza.</p>
    </div>${formFoot('Crear cuenta')}</form>`;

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
export const USER_PARTS = ['.adm-head', '#user-account', '#user-access', '#user-orders', '#credits-card', '#certificates-card', '#user-sessions', '#user-messages'];

export function userPage({ data, courses, self }) {
    const { user } = data;
    const owned = new Set(data.enrollments.map((row) => row.course_id));
    const progress = Object.fromEntries(data.progress.map((row) => [row.course_id, row.done]));
    return `${head(user.name, `${esc(user.email)} · ${badge(user.role)} ${badge(user.status)}`, `<button class="adm-btn" type="button" id="write-user">Escribir correo</button><button class="adm-btn ghost" type="button" id="reset-link">Enlace para nueva contraseña</button><button class="adm-btn ghost" type="button" id="revoke-sessions">Cerrar sus sesiones</button>${self ? '' : '<button class="adm-btn danger" type="button" id="delete-user">Borrar cuenta</button>'}`, '<a href="#/personas">← Personas</a>')}
        <div class="adm-two">
        <section class="adm-card" id="user-account"><h2>Cuenta</h2><form id="user-form" class="adm-form" novalidate>
            ${field('firstName', 'Nombre', user.firstName ?? user.name, { required: true, attrs: 'maxlength="60"' })}${field('lastName', 'Apellidos', user.lastName ?? '', { required: true, attrs: 'maxlength="80"' })}
            ${field('email', 'Correo', user.email, { type: 'email', required: true, help: data.identities?.length ? 'Si lo cambias, ya no podrá entrar con el Google, Microsoft o Apple del correo anterior.' : '' })}${select('country', 'País de residencia', countryOptions(user.country), user.country ?? '')}
            ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Editor'], ['admin', 'Administrador']], user.role, { attrs: self ? 'disabled' : '' })}
            ${select('status', 'Estado', [['active', 'Activa'], ['disabled', 'Desactivada (no puede entrar)']], user.status, { attrs: self ? 'disabled' : '' })}
            ${detailFields(user)}
            <div class="wide">${check('marketing', 'Acepta recibir novedades y promociones por correo', user.marketing)}<small class="adm-muted adm-small">Quítalo si la persona pide no recibir más correos de promoción. Queda la fecha del cambio.</small></div>
            <div class="wide"><h3 class="adm-small">Lo que aceptó al registrarse</h3>${consentList(user)}</div>
            <div class="wide"><h3 class="adm-small">Cómo entra</h3>${signInMethods(user, data.identities)}</div>
            <p class="adm-muted adm-small wide">Alta ${day(user.createdAt)} · último acceso ${when(user.lastLoginAt)}${self ? ' · Es tu cuenta: no puedes cambiar tu propio rol ni desactivarla.' : ''}</p>
            <p class="adm-error wide" role="alert"></p><div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <section class="adm-card" id="user-access"><h2>Acceso a cursos</h2>
            <ul class="adm-list" id="enrollment-list">${data.enrollments.length ? data.enrollments.map((row) => `<li data-course="${esc(row.course_id)}"><span><a href="#/cursos/${esc(row.course_id)}">${esc(row.title)}</a><br><span class="adm-muted adm-small">${esc(SOURCES[row.source])}${row.order_id ? ` · ${esc(row.order_id)}` : ''}${row.granted_by_name ? ` · por ${esc(row.granted_by_name)}` : ''} · ${day(row.granted_at)} · ${plural(progress[row.course_id] ?? 0, 'clase completada', 'clases completadas')}</span></span><button class="adm-btn danger sm" type="button" data-revoke>Quitar</button></li>`).join('') : '<li class="adm-muted">Sin cursos.</li>'}</ul>
            <form id="grant-form" class="adm-toolbar" style="margin-top:14px">${select('course', 'Dar acceso a', courses.filter((course) => !owned.has(course.id)).map((course) => [course.id, `${course.title_es} (${STATUS[course.status][0]})`]), '')}${select('source', 'Motivo', [['admin', 'Acceso manual'], ['scholarship', 'Beca'], ['free', 'Gratis']], 'admin')}<button class="adm-btn" type="submit">Dar acceso</button></form>
        </section></div>
        <section class="adm-card" id="user-orders"><h2>Pedidos</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
            ${data.orders.length ? data.orders.map((order) => `<tr><td data-label="Pedido"><a href="#/pedidos?q=${esc(order.id)}">${esc(order.id)}</a></td><td data-label="Estado">${badge(order.status)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td><td class="num" data-label="Total">${money(order.total, order.currency)}</td><td data-label="Fecha">${when(order.created_at)}</td></tr>`).join('') : empty('Sin pedidos.', 5)}
        </tbody></table></div></section>
        ${creditsSection(data.credits)}
        ${certificatesSection(data.certificates, data.scholarships)}
        <div class="adm-two">
        <section class="adm-card" id="user-sessions"><h2>Sesiones abiertas</h2><ul class="adm-list">${data.sessions.length ? data.sessions.map((session) => `<li><span>${esc((session.user_agent || 'Navegador desconocido').slice(0, 90))}<br><span class="adm-muted adm-small">Desde ${when(session.created_at)} · IP ${esc(session.ip)}</span></span></li>`).join('') : '<li class="adm-muted">Ninguna.</li>'}</ul></section>
        <section class="adm-card" id="user-messages"><h2>Mensajes que envió</h2><ul class="adm-list">${data.feedback.length ? data.feedback.map((item) => `<li><span>${esc(item.message)}<br><span class="adm-muted adm-small">${esc(KINDS[item.kind])} · ${day(item.created_at)}</span></span>${badge(item.status)}</li>`).join('') : '<li class="adm-muted">Ninguno.</li>'}</ul></section></div>`;
}
