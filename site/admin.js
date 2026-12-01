// Panel de administración de Solara. Habla solo con /api/admin/* (el servidor revisa permisos en
// cada petición: esta página no decide nada de seguridad). Rutas con «#/sección/id».
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const money = (value, currency = 'USD') => (value === null || value === undefined ? '—' : `${currency} ${new Intl.NumberFormat('es', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)}`);
const day = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(new Date(iso)) : '—');
const when = (iso) => (iso ? new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
const main = () => $('adm-main');
let me = null;
let permissions = {};
let schoolsCache = null;

const STATUS = {
    draft: ['Borrador', ''], coming_soon: ['Próximamente', 'info'], published: ['Publicado', 'ok'], archived: ['Archivado', 'warn'],
    pending: ['Pendiente', 'warn'], paid: ['Pagado', 'ok'], failed: ['Fallido', 'bad'], refunded: ['Reembolsado', 'bad'], cancelled: ['Cancelado', ''],
    new: ['Nuevo', 'warn'], read: ['Leído', 'info'], resolved: ['Resuelto', 'ok'],
    active: ['Activa', 'ok'], disabled: ['Desactivada', 'bad'],
    student: ['Estudiante', ''], editor: ['Editor', 'info'], admin: ['Administrador', 'ok']
};
const badge = (key) => `<span class="adm-badge ${STATUS[key]?.[1] ?? ''}">${esc(STATUS[key]?.[0] ?? key)}</span>`;
const PROVIDERS = { paypal: 'PayPal', demo: 'Demostración', manual: 'Manual', free: 'Gratis (cupón)' };
const SOURCES = { purchase: 'Compra', admin: 'Dado por admin', scholarship: 'Beca', free: 'Gratis' };
const KINDS = { pregunta: 'Pregunta', comentario: 'Comentario', queja: 'Queja', ayuda: 'Ayuda' };

// ---------- Utilidades ----------

class ApiError extends Error {
    constructor(status, payload) {
        super(payload?.error?.message ?? `Error ${status}`);
        this.status = status;
        this.details = payload?.error?.details;
    }
}

async function api(method, path, body, { raw, headers = {} } = {}) {
    const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: { 'X-Solara': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    const data = (response.headers.get('Content-Type') ?? '').includes('json') ? await response.json() : null;
    if (!response.ok) throw new ApiError(response.status, data);
    return data;
}

function toast(message, error = false) {
    const item = document.createElement('div');
    item.className = `adm-toast${error ? ' error' : ''}`;
    item.textContent = message;
    $('adm-toasts').append(item);
    setTimeout(() => item.remove(), error ? 7000 : 3500);
}

const fail = (error) => {
    if (error?.status === 401) return showLogin('Tu sesión terminó. Vuelve a entrar.');
    toast(error?.message ?? 'Algo salió mal.', true);
};

// Ejecuta una acción con el botón desactivado mientras espera.
async function busy(button, action) {
    if (button) button.disabled = true;
    try { return await action(); } catch (error) { fail(error); return undefined; } finally { if (button) button.disabled = false; }
}

function dialog(html, { onSubmit, wide = false } = {}) {
    const box = $('adm-dialog');
    box.style.width = wide ? 'min(860px, calc(100vw - 24px))' : '';
    box.innerHTML = html;
    box.showModal();
    box.querySelector('[data-close]')?.addEventListener('click', () => box.close());
    box.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => box.close()));
    const form = box.querySelector('form');
    if (form && onSubmit) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
            submit.disabled = true;
            try {
                await onSubmit(formData(form), form);
                box.close();
            } catch (error) {
                if (error?.status === 401) { box.close(); return showLogin('Tu sesión terminó. Vuelve a entrar.'); }
                const field = error?.details?.field && form.elements[error.details.field];
                if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
                form.querySelector('.adm-error').textContent = error?.message ?? 'No se pudo guardar.';
            } finally {
                submit.disabled = false;
            }
        });
    }
    (box.querySelector('[autofocus]') ?? box.querySelector('input, select, textarea, button'))?.focus();
    return box;
}

function confirmAction(message, { label = 'Confirmar', danger = true } = {}) {
    return new Promise((resolve) => {
        const box = dialog(`<div class="adm-dialog-body"><h2>¿Seguro?</h2><p>${esc(message)}</p>
            <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn ${danger ? 'danger' : ''}" type="button" data-ok>${esc(label)}</button></div></div>`);
        let answered = false;
        box.querySelector('[data-ok]').addEventListener('click', () => { answered = true; box.close(); resolve(true); });
        box.addEventListener('close', () => { if (!answered) resolve(false); }, { once: true });
    });
}

function showLink(title, text, link) {
    const box = dialog(`<div class="adm-dialog-body"><h2>${esc(title)}</h2><p>${esc(text)}</p>
        <div class="adm-copy"><input type="text" readonly value="${esc(link)}" aria-label="Enlace"><button class="adm-btn" type="button" data-copy>Copiar</button></div>
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Listo</button></div></div>`);
    box.querySelector('[data-copy]').addEventListener('click', async () => {
        box.querySelector('input').select();
        try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast('Selecciona el enlace y cópialo.'); }
    });
}

// Lee un formulario: los checkbox se convierten en true/false.
function formData(form) {
    const data = {};
    for (const element of form.elements) {
        if (!element.name || element.disabled) continue;
        if (element.type === 'checkbox') data[element.name] = element.checked;
        else if (element.type === 'radio') { if (element.checked) data[element.name] = element.value; }
        else if (element.multiple) data[element.name] = [...element.selectedOptions].map((option) => option.value);
        else if (element.type !== 'file' && element.type !== 'submit' && element.type !== 'button') data[element.name] = element.value;
    }
    return data;
}

const field = (name, label, value = '', { type = 'text', help = '', wide = false, required = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span>${type === 'textarea'
    ? `<textarea name="${name}" ${required ? 'required' : ''} ${attrs}>${esc(value)}</textarea>`
    : `<input name="${name}" type="${type}" value="${esc(value)}" ${required ? 'required' : ''} ${attrs}>`}${help ? `<small>${esc(help)}</small>` : ''}</label>`;
const select = (name, label, options, value, { help = '', wide = false, attrs = '' } = {}) => `<label class="adm-field${wide ? ' wide' : ''}"><span>${esc(label)}</span><select name="${name}" ${attrs}>${options.map(([key, text]) => `<option value="${esc(key)}" ${String(key) === String(value ?? '') ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>${help ? `<small>${esc(help)}</small>` : ''}</label>`;
const check = (name, label, checked) => `<label class="adm-check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;
const formFoot = (label = 'Guardar') => `<p class="adm-error" role="alert"></p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">${esc(label)}</button></div>`;
const head = (title, subtitle = '', actions = '', crumb = '') => `<div class="adm-head"><div>${crumb ? `<div class="adm-crumb">${crumb}</div>` : ''}<h1 tabindex="-1">${esc(title)}</h1>${subtitle ? `<p class="adm-muted">${subtitle}</p>` : ''}</div><div class="adm-actions">${actions}</div></div>`;
const empty = (text, cols) => `<tr><td class="adm-empty" colspan="${cols}">${esc(text)}</td></tr>`;
const pager = (data, base) => {
    const pages = Math.max(1, Math.ceil((data.total ?? 0) / data.pageSize));
    if (pages <= 1 && data.page === 1) return '';
    const link = (page) => `${base}${base.includes('?') ? '&' : '?'}page=${page}`;
    return `<nav class="adm-pager" aria-label="Páginas">${data.page > 1 ? `<a class="adm-btn ghost sm" href="${link(data.page - 1)}">← Anterior</a>` : ''}<span class="adm-muted adm-small">Página ${data.page} de ${pages}</span>${data.page < pages ? `<a class="adm-btn ghost sm" href="${link(data.page + 1)}">Siguiente →</a>` : ''}</nav>`;
};

async function schools(refresh = false) {
    if (!schoolsCache || refresh) schoolsCache = await api('GET', '/api/admin/schools');
    return schoolsCache;
}

function videoDuration(file) {
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        const url = URL.createObjectURL(file);
        const done = (value) => { URL.revokeObjectURL(url); resolve(value); };
        video.addEventListener('loadedmetadata', () => done(Number.isFinite(video.duration) ? Math.round(video.duration) : null), { once: true });
        video.addEventListener('error', () => done(null), { once: true });
        setTimeout(() => done(null), 15000);
        video.src = url;
    });
}
const duration = (seconds) => (seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—');

// ---------- Navegación ----------

const SECTIONS = [
    ['panel', 'Resumen', 'catalog'],
    ['cursos', 'Cursos y clases', 'catalog'],
    ['escuelas', 'Escuelas y rutas', 'catalog'],
    ['archivos', 'Imágenes y videos', 'catalog'],
    ['personas', 'Personas', 'users'],
    ['pedidos', 'Pedidos', 'sales'],
    ['cupones', 'Cupones', 'sales'],
    ['mensajes', 'Mensajes', 'feedback'],
    ['ajustes', 'Ajustes del sitio', 'settings'],
    ['registro', 'Registro de cambios', 'audit']
];

function renderNav(current, counts = {}) {
    $('adm-nav').innerHTML = SECTIONS.filter(([, , permission]) => permissions[permission]).map(([id, label]) => `<a href="#/${id}" ${id === current ? 'aria-current="page"' : ''}><span>${esc(label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${counts[id]} nuevos">${counts[id]}</span>` : ''}</a>`).join('');
}

let navCounts = {};
async function refreshCounts() {
    if (!permissions.feedback) return;
    try {
        const data = await api('GET', '/api/admin/feedback?status=new');
        navCounts = { mensajes: data.total };
    } catch { /* no es grave */ }
}

async function route() {
    const [section = 'panel', id, sub] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
    const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
    const allowed = SECTIONS.find(([key]) => key === section);
    renderNav(section, navCounts);
    if (!allowed || !permissions[allowed[2]]) { location.hash = '#/panel'; return; }
    // Contenedor nuevo en cada vista: así no se acumulan los eventos de vistas anteriores.
    const fresh = main().cloneNode(false);
    fresh.innerHTML = '<p class="adm-muted">Cargando…</p>';
    main().replaceWith(fresh);
    try {
        const views = { panel: viewDashboard, cursos: id ? viewCourse : viewCourses, escuelas: viewSchools, archivos: viewMedia, personas: id ? viewUser : viewUsers, pedidos: viewOrders, cupones: viewCoupons, mensajes: viewFeedback, ajustes: viewSettings, registro: viewAudit };
        await views[section]({ id, sub, query });
        document.title = `${allowed[1]} | Administración Solara`;
        main().querySelector('h1')?.focus({ preventScroll: true });
    } catch (error) {
        if (error?.status === 401) return showLogin('Tu sesión terminó. Vuelve a entrar.');
        main().innerHTML = `${head('No se pudo cargar')}<div class="adm-card"><p>${esc(error?.message ?? 'Error desconocido.')}</p><button class="adm-btn" type="button" id="adm-retry">Reintentar</button></div>`;
        $('adm-retry').addEventListener('click', route);
    }
}

// ---------- Resumen ----------

async function viewDashboard() {
    const [stats, settings] = await Promise.all([api('GET', '/api/admin/stats'), permissions.settings ? api('GET', '/api/admin/settings') : null]);
    const courses = stats.courses;
    const warnings = [];
    if (settings) {
        if (!settings.paypal.enabled) warnings.push('PayPal no está configurado: las personas todavía no pueden pagar con dinero real. Ver server/README.md.');
        else if (settings.paypal.env !== 'live') warnings.push('PayPal está en modo de pruebas (sandbox): los pagos no son reales.');
        if (settings.demoPayments) warnings.push('Los pagos de demostración están activos (DEMO_PAYMENTS = "true"): cualquiera puede desbloquear cursos sin pagar. Desactívalos antes de abrir el sitio.');
        if (!settings.settings.contactInfo?.email) warnings.push('Falta el correo de contacto del pie de página (Ajustes del sitio).');
    }
    if (stats.lessons.total > stats.lessons.withVideo && courses.published) warnings.push(`${stats.lessons.total - stats.lessons.withVideo} clases todavía no tienen video.`);
    const max = Math.max(1, ...(stats.daily ?? []).map((row) => row.total));
    main().innerHTML = `${head(`Hola, ${me.name.split(' ')[0]}`, 'Resumen de la escuela en los últimos 30 días.')}
        ${warnings.length ? `<div class="adm-card" role="note"><h2>Pendientes</h2><ul>${warnings.map((text) => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}
        <div class="adm-grid">
            ${stats.revenue ? `<div class="adm-stat"><span>Ingresos (30 días)</span><strong>${money(stats.revenue.recent)}</strong><small>Total histórico ${money(stats.revenue.total)} · ${stats.revenue.orders} pedidos</small></div>
            <div class="adm-stat"><span>Estudiantes</span><strong>${stats.students.total}</strong><small>${stats.students.recent ?? 0} nuevos en 30 días</small></div>
            <div class="adm-stat"><span>Matrículas</span><strong>${stats.enrollments}</strong><small>Accesos a cursos activos</small></div>` : ''}
            <div class="adm-stat"><span>Cursos publicados</span><strong>${courses.published ?? 0}</strong><small>${courses.coming_soon ?? 0} próximamente · ${courses.draft ?? 0} borradores</small></div>
            <div class="adm-stat"><span>Clases con video</span><strong>${stats.lessons.withVideo ?? 0}/${stats.lessons.total}</strong><small>${stats.completedLessons} clases completadas por estudiantes</small></div>
            <div class="adm-stat"><span>Mensajes nuevos</span><strong>${stats.newFeedback}</strong><small><a href="#/mensajes">Ver mensajes</a></small></div>
        </div>
        ${stats.revenue ? `<div class="adm-two">
            <section class="adm-card"><h2>Ventas por día</h2>${stats.daily.length ? `<div class="adm-bars" role="img" aria-label="Ventas de los últimos 30 días">${stats.daily.map((row) => `<span style="height:${Math.max(4, (row.total / max) * 100)}%" title="${esc(row.day)}: ${money(row.total)}"></span>`).join('')}</div>` : '<p class="adm-muted">Todavía no hay ventas en este periodo.</p>'}
                ${stats.demoRevenue.orders ? `<p class="adm-muted adm-small">Además hay ${stats.demoRevenue.orders} pedidos de demostración (${money(stats.demoRevenue.total)}) que no cuentan como ingresos.</p>` : ''}</section>
            <section class="adm-card"><h2>Cursos con más estudiantes</h2>${stats.topCourses.length ? `<ul class="adm-list">${stats.topCourses.map((row) => `<li><a href="#/cursos/${esc(row.id)}">${esc(row.title)}</a><strong>${row.total}</strong></li>`).join('')}</ul>` : '<p class="adm-muted">Aún no hay matrículas.</p>'}</section>
        </div>
        <section class="adm-card"><div class="adm-head"><h2>Últimos pedidos</h2><a class="adm-btn ghost sm" href="#/pedidos">Ver todos</a></div>
            <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
            ${stats.recentOrders.length ? stats.recentOrders.map((row) => `<tr><td data-label="Pedido">${esc(row.id)}</td><td data-label="Persona">${esc(row.full_name)}<br><span class="adm-muted adm-small">${esc(row.email)}</span></td><td data-label="Estado">${badge(row.status)}</td><td data-label="Medio">${esc(PROVIDERS[row.provider])}</td><td class="num" data-label="Total">${money(row.total, row.currency)}</td><td data-label="Fecha">${when(row.created_at)}</td></tr>`).join('') : empty('Todavía no hay pedidos.', 6)}
            </tbody></table></div></section>` : ''}`;
}

// ---------- Cursos ----------

async function viewCourses({ query }) {
    const { courses } = await api('GET', '/api/admin/courses');
    const filter = query.get('estado') ?? '';
    const list = courses.filter((course) => !filter || course.status === filter);
    main().innerHTML = `${head('Cursos y clases', 'Crea cursos, sube sus videos, fija el precio y decide cuándo se publican.', '<button class="adm-btn" type="button" id="new-course">Nuevo curso</button>')}
        <div class="adm-toolbar" role="group" aria-label="Filtrar por estado">${[['', 'Todos'], ...Object.entries(STATUS).slice(0, 4).map(([key, [text]]) => [key, text])].map(([key, text]) => `<a class="adm-btn ${filter === key ? '' : 'ghost'} sm" href="#/cursos${key ? `?estado=${key}` : ''}" ${filter === key ? 'aria-current="true"' : ''}>${esc(text)} (${key ? courses.filter((course) => course.status === key).length : courses.length})</a>`).join('')}</div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">Imagen</span></th><th>Curso</th><th>Estado</th><th class="num">Precio</th><th class="num">Clases</th><th class="num">Estudiantes</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map((course) => `<tr><td data-label="Imagen"><img src="./media/${esc(course.image)}.jpg" alt="" loading="lazy"></td>
            <td data-label="Curso"><a href="#/cursos/${esc(course.id)}"><strong>${esc(course.title_es)}</strong></a><br><span class="adm-muted adm-small">${esc(course.id)}${course.wave ? ` · Ola ${esc(course.wave)}` : ''}</span></td>
            <td data-label="Estado">${badge(course.status)}</td><td class="num" data-label="Precio">${money(course.price)}</td>
            <td class="num" data-label="Clases">${course.lesson_count}${course.lesson_count ? ` <span class="adm-muted adm-small">(${course.video_count} con video)</span>` : ''}</td>
            <td class="num" data-label="Estudiantes">${course.enrollment_count}</td>
            <td data-label="Acciones"><a class="adm-btn ghost sm" href="#/cursos/${esc(course.id)}">Editar</a></td></tr>`).join('') : empty('No hay cursos con este estado.', 7)}
        </tbody></table></div>`;
    $('new-course').addEventListener('click', () => courseDialog());
}

async function courseFields(course = {}) {
    const { schools: list } = await schools();
    const images = await imageOptions();
    return `${field('title_es', 'Título (español)', course.title_es, { required: true, wide: true, attrs: 'maxlength="160"' })}
        ${field('title_en', 'Título (inglés)', course.title_en, { wide: true, help: 'Si lo dejas vacío se usa el título en español.', attrs: 'maxlength="160"' })}
        ${field('description_es', 'Descripción (español)', course.description_es, { type: 'textarea', wide: true, attrs: 'maxlength="2000"' })}
        ${field('description_en', 'Descripción (inglés)', course.description_en, { type: 'textarea', wide: true, attrs: 'maxlength="2000"' })}
        ${field('audience_es', 'Para quién es (español)', course.audience_es, { attrs: 'maxlength="400"' })}
        ${field('audience_en', 'Para quién es (inglés)', course.audience_en, { attrs: 'maxlength="400"' })}
        ${select('topic', 'Escuela', list.map((school) => [school.topic, school.title_es]), course.topic)}
        ${select('status', 'Estado', Object.entries(STATUS).slice(0, 4).map(([key, [text]]) => [key, text]), course.status ?? 'draft', { help: 'Publicado: se vende y se ven sus clases. Próximamente: se muestra sin vender. Borrador y archivado: no se muestran.' })}
        ${field('price', 'Precio (USD)', course.price ?? '', { type: 'number', attrs: 'min="0" max="100000" step="0.01" inputmode="decimal"', help: 'Vacío = sin precio (no se vende). 0 = gratis.' })}
        ${select('level', 'Nivel', [['', 'Sin nivel'], ['Inicial', 'Inicial'], ['Intermedio', 'Intermedio'], ['Avanzado', 'Avanzado']], course.level)}
        ${select('image', 'Imagen de portada', images.map((name) => [name, name]), course.image ?? 'forest', { help: 'Sube imágenes nuevas en «Imágenes y videos».' })}
        ${select('wave', 'Ola de lanzamiento', [['', 'Ninguna'], ['A', 'A · Lanzamiento prioritario'], ['B', 'B · Segunda ola'], ['C', 'C · Expansión']], course.wave)}
        ${field('position', 'Orden en el catálogo', course.position ?? 0, { type: 'number', attrs: 'min="0" max="10000" step="1"', help: 'Números menores aparecen primero.' })}`;
}

const STATIC_IMAGES = ['biodiversity', 'field', 'forest', 'trail'];
async function imageOptions() {
    try {
        const { media } = await api('GET', '/api/admin/media');
        return [...new Set([...STATIC_IMAGES, ...media.filter((item) => item.kind === 'image').map((item) => item.key.slice(7, -4))])].sort();
    } catch {
        return STATIC_IMAGES;
    }
}

async function courseDialog() {
    dialog(`<form novalidate><h2>Nuevo curso</h2><div class="adm-form">
        ${field('id', 'Identificador', '', { required: true, wide: true, attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60" autofocus', help: 'Va en la dirección: /curso-<identificador>. Solo minúsculas, números y guiones. No se puede cambiar después.' })}
        ${await courseFields()}</div>${formFoot('Crear curso')}</form>`, {
        wide: true,
        onSubmit: async (data) => {
            const created = await api('POST', '/api/admin/courses', data);
            toast('Curso creado. Ahora agrega sus clases.');
            location.hash = `#/cursos/${created.id}`;
        }
    });
}

async function viewCourse({ id }) {
    const { course, lessons, enrollments, completions } = await api('GET', `/api/admin/courses/${encodeURIComponent(id)}`);
    const done = Object.fromEntries(completions.map((row) => [row.position, row.total]));
    main().innerHTML = `${head(course.title_es, `${badge(course.status)} · ${money(course.price)} · ${enrollments} estudiantes`,
        `${course.status === 'published' || course.status === 'coming_soon' ? `<a class="adm-btn ghost" href="./curso.html?curso=${esc(course.id)}" target="_blank" rel="noopener">Ver en el sitio ↗</a>` : ''}<button class="adm-btn danger" type="button" id="delete-course">Borrar</button>`,
        '<a href="#/cursos">← Cursos</a>')}
        <section class="adm-card"><h2>Datos del curso</h2><form id="course-form" novalidate><div class="adm-form">${await courseFields(course)}</div><p class="adm-error" role="alert"></p><div class="adm-form-foot"><button class="adm-btn" type="submit">Guardar cambios</button></div></form></section>
        <section class="adm-card"><div class="adm-head"><div><h2>Clases</h2><p class="adm-muted adm-small">El video se entrega solo a quien compró el curso, salvo las clases de vista previa. Formato MP4 (H.264), hasta 5 GB.</p></div><button class="adm-btn" type="button" id="add-lesson">Agregar clase</button></div>
            <ol class="adm-lessons" id="lesson-list">${lessons.length ? lessons.map((lesson, index) => `<li class="adm-lesson" data-id="${esc(lesson.id)}">
                <span class="pos">${lesson.position}</span>
                <div><strong>${esc(lesson.title_es)}</strong><span class="adm-muted adm-small">${lesson.video_key ? `Video ${lesson.video_key.startsWith('static:') ? 'del sitio' : 'subido'} · ${duration(lesson.duration_s)}` : 'Sin video'}${lesson.is_preview ? ' · Vista previa gratis' : ''} · ${done[lesson.position] ?? 0} la completaron</span>
                    <div class="adm-progress" hidden><span></span></div></div>
                <div class="adm-actions">
                    <button class="adm-btn ghost sm" type="button" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="Subir «${esc(lesson.title_es)}»">↑</button>
                    <button class="adm-btn ghost sm" type="button" data-move="1" ${index === lessons.length - 1 ? 'disabled' : ''} aria-label="Bajar «${esc(lesson.title_es)}»">↓</button>
                    <button class="adm-btn ghost sm" type="button" data-edit>Editar</button>
                    <label class="adm-btn ghost sm">${lesson.video_key ? 'Cambiar video' : 'Subir video'}<input type="file" accept="video/mp4" data-upload hidden></label>
                    ${lesson.video_key ? `<a class="adm-btn ghost sm" href="./media/${esc(course.id)}-${lesson.position}.mp4" target="_blank" rel="noopener">Ver</a><button class="adm-btn ghost sm" type="button" data-unvideo>Quitar video</button>` : ''}
                    <button class="adm-btn danger sm" type="button" data-delete>Borrar</button>
                </div></li>`).join('') : '<li class="adm-empty">Este curso todavía no tiene clases.</li>'}</ol></section>`;

    const form = $('course-form');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        form.querySelector('.adm-error').textContent = '';
        await busy(button, async () => {
            try {
                await api('PUT', `/api/admin/courses/${encodeURIComponent(id)}`, formData(form));
                toast('Curso guardado.');
                route();
            } catch (error) {
                form.querySelector('.adm-error').textContent = error.message;
                throw error;
            }
        });
    });
    $('delete-course').addEventListener('click', async () => {
        if (!(await confirmAction(`Se borrará «${course.title_es}» con todas sus clases y videos. Si ya tiene ventas, el sistema te pedirá archivarlo.`, { label: 'Borrar curso' }))) return;
        await busy(null, async () => { await api('DELETE', `/api/admin/courses/${encodeURIComponent(id)}`); toast('Curso borrado.'); location.hash = '#/cursos'; });
    });
    $('add-lesson').addEventListener('click', () => lessonDialog(id));

    $('lesson-list').addEventListener('click', async (event) => {
        const row = event.target.closest('[data-id]');
        if (!row) return;
        const lesson = lessons.find((item) => item.id === row.dataset.id);
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('[data-edit]')) return lessonDialog(id, lesson);
        if (button.matches('[data-move]')) {
            const ids = lessons.map((item) => item.id);
            const from = ids.indexOf(lesson.id);
            const to = from + Number(button.dataset.move);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            return busy(button, async () => { await api('PUT', `/api/admin/courses/${encodeURIComponent(id)}/lessons/order`, { ids }); route(); });
        }
        if (button.matches('[data-unvideo]')) {
            if (!(await confirmAction(`Se quitará el video de «${lesson.title_es}».`, { label: 'Quitar video' }))) return;
            return busy(button, async () => { await api('DELETE', `/api/admin/lessons/${lesson.id}/video`); toast('Video quitado.'); route(); });
        }
        if (button.matches('[data-delete]')) {
            if (!(await confirmAction(`Se borrará la clase «${lesson.title_es}» y su video. Las demás se renumeran.`, { label: 'Borrar clase' }))) return;
            return busy(button, async () => { await api('DELETE', `/api/admin/lessons/${lesson.id}`); toast('Clase borrada.'); route(); });
        }
    });
    $('lesson-list').addEventListener('change', async (event) => {
        const input = event.target.closest('[data-upload]');
        const file = input?.files?.[0];
        if (!file) return;
        const row = input.closest('[data-id]');
        const bar = row.querySelector('.adm-progress');
        bar.hidden = false;
        row.querySelectorAll('button, input').forEach((element) => { element.disabled = true; });
        try {
            await uploadVideo(row.dataset.id, file, (share) => { bar.firstElementChild.style.width = `${Math.round(share * 100)}%`; });
            toast('Video subido.');
            route();
        } catch (error) {
            bar.hidden = true;
            row.querySelectorAll('button, input').forEach((element) => { element.disabled = false; });
            fail(error);
        }
    });
}

async function uploadVideo(lessonId, file, onProgress) {
    if (file.type && file.type !== 'video/mp4') throw new Error('El video debe estar en formato MP4.');
    if (file.size > 5 * 1024 ** 3) throw new Error('El video debe pesar menos de 5 GB.');
    const seconds = await videoDuration(file);
    const start = await api('POST', '/api/admin/uploads/video', { lessonId, contentType: 'video/mp4', size: file.size });
    const parts = [];
    const query = `key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}`;
    try {
        for (let offset = 0, number = 1; offset < file.size; offset += start.partSize, number += 1) {
            parts.push(await api('PUT', `/api/admin/uploads/video/part?${query}&part=${number}`, undefined, { raw: file.slice(offset, offset + start.partSize), headers: { 'Content-Type': 'application/octet-stream' } }));
            onProgress(Math.min(1, (offset + start.partSize) / file.size));
        }
        await api('POST', '/api/admin/uploads/video/complete', { key: start.key, uploadId: start.uploadId, lessonId, parts, duration: seconds, filename: file.name.slice(0, 200) });
    } catch (error) {
        await api('POST', '/api/admin/uploads/video/abort', { key: start.key, uploadId: start.uploadId }).catch(() => {});
        throw error;
    }
}

function lessonDialog(courseId, lesson) {
    dialog(`<form novalidate><h2>${lesson ? 'Editar clase' : 'Nueva clase'}</h2><div class="adm-form">
        ${field('title_es', 'Título (español)', lesson?.title_es, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
        ${field('title_en', 'Título (inglés)', lesson?.title_en, { wide: true, attrs: 'maxlength="160"' })}
        ${field('summary_es', 'Resumen (español)', lesson?.summary_es, { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
        ${field('summary_en', 'Resumen (inglés)', lesson?.summary_en, { type: 'textarea', wide: true, attrs: 'maxlength="1000"' })}
        <div class="wide">${check('is_preview', 'Vista previa gratis (se ve sin comprar el curso)', lesson?.is_preview)}<small class="adm-muted">Además, las primeras clases de cada curso son gratis según «Clases de vista previa» en Ajustes.</small></div>
        </div>${formFoot(lesson ? 'Guardar' : 'Agregar clase')}</form>`, {
        onSubmit: async (data) => {
            if (lesson) await api('PUT', `/api/admin/lessons/${lesson.id}`, data);
            else await api('POST', `/api/admin/courses/${encodeURIComponent(courseId)}/lessons`, data);
            toast(lesson ? 'Clase guardada.' : 'Clase agregada. Ya puedes subir su video.');
            route();
        }
    });
}

// ---------- Escuelas y rutas ----------

async function viewSchools() {
    const { schools: list, paths } = await schools(true);
    const { courses } = await api('GET', '/api/admin/courses');
    const courseTitle = (id) => courses.find((course) => course.id === id)?.title_es ?? id;
    main().innerHTML = `${head('Escuelas y rutas', 'Las escuelas agrupan los cursos por área. Las rutas son recorridos sugeridos de varios cursos.')}
        <section class="adm-card"><div class="adm-head"><h2>Escuelas</h2><button class="adm-btn" type="button" id="new-school">Nueva escuela</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Escuela</th><th>Tema</th><th class="num">Cursos</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map((school) => `<tr data-school="${esc(school.id)}"><td data-label="Escuela"><strong>${esc(school.title_es)}</strong><br><span class="adm-muted adm-small">${esc(school.id)}</span></td><td data-label="Tema">${esc(school.topic)}</td><td class="num" data-label="Cursos">${school.course_count}</td><td class="num" data-label="Orden">${school.position}</td>
            <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('No hay escuelas.', 5)}
        </tbody></table></div></section>
        <section class="adm-card"><div class="adm-head"><h2>Rutas de aprendizaje</h2><button class="adm-btn" type="button" id="new-path">Nueva ruta</button></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Ruta</th><th>Cursos</th><th class="num">Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${paths.length ? paths.map((path) => `<tr data-path="${esc(path.id)}"><td data-label="Ruta"><strong>${esc(path.title_es)}</strong><br><span class="adm-muted adm-small">${esc(path.id)}</span></td><td data-label="Cursos">${path.course_ids.map((id) => esc(courseTitle(id))).join(' · ') || '—'}</td><td class="num" data-label="Orden">${path.position}</td>
            <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('No hay rutas.', 4)}
        </tbody></table></div></section>`;

    const images = await imageOptions();
    const schoolForm = (school = {}) => `${school.id ? '' : field('id', 'Identificador', '', { required: true, attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60" autofocus', help: 'Minúsculas, números y guiones.' })}
        ${field('topic', 'Tema', school.topic, { required: true, attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60"', help: 'Clave interna que une la escuela con sus cursos (por ejemplo field-studies).' })}
        ${field('title_es', 'Nombre (español)', school.title_es, { required: true, wide: true })}${field('title_en', 'Nombre (inglés)', school.title_en, { wide: true })}
        ${field('description_es', 'Descripción (español)', school.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', school.description_en, { type: 'textarea', wide: true })}
        ${select('image', 'Imagen', images.map((name) => [name, name]), school.image ?? 'forest')}
        ${select('color', 'Color', ['lime', 'leaf', 'sky', 'sun', 'clay', 'moss'].map((key) => [key, key]), school.color)}
        ${select('shape', 'Ícono', [['compass', 'Brújula'], ['leaf', 'Hoja'], ['mountain', 'Montaña'], ['sun', 'Sol'], ['people', 'Personas'], ['tent', 'Carpa']], school.shape)}
        ${field('position', 'Orden', school.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}`;
    const editSchool = (school) => dialog(`<form novalidate><h2>${school ? 'Editar escuela' : 'Nueva escuela'}</h2><div class="adm-form">${schoolForm(school)}</div>${formFoot()}</form>`, {
        wide: true,
        onSubmit: async (data) => {
            await api(school ? 'PUT' : 'POST', school ? `/api/admin/schools/${school.id}` : '/api/admin/schools', data);
            toast('Escuela guardada.');
            route();
        }
    });
    const editPath = (path) => dialog(`<form novalidate><h2>${path ? 'Editar ruta' : 'Nueva ruta'}</h2><div class="adm-form">
        ${path ? '' : field('id', 'Identificador', '', { required: true, attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60" autofocus' })}
        ${select('school_id', 'Escuela', [['', 'Ninguna'], ...list.map((school) => [school.id, school.title_es])], path?.school_id)}
        ${field('position', 'Orden', path?.position ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}
        ${field('title_es', 'Nombre (español)', path?.title_es, { required: true, wide: true })}${field('title_en', 'Nombre (inglés)', path?.title_en, { wide: true })}
        ${field('description_es', 'Descripción (español)', path?.description_es, { type: 'textarea', wide: true })}${field('description_en', 'Descripción (inglés)', path?.description_en, { type: 'textarea', wide: true })}
        <label class="adm-field wide"><span>Cursos de la ruta</span><select name="course_ids" multiple size="8">${courses.map((course) => `<option value="${esc(course.id)}" ${path?.course_ids.includes(course.id) ? 'selected' : ''}>${esc(course.title_es)} (${esc(STATUS[course.status][0])})</option>`).join('')}</select><small>Ctrl o Cmd + clic para elegir varios. Solo se muestran en el sitio los publicados o próximamente.</small></label>
        <label class="adm-field wide"><span>Rutas previas recomendadas</span><select name="requires" multiple size="4">${paths.filter((item) => item.id !== path?.id).map((item) => `<option value="${esc(item.id)}" ${path?.requires.includes(item.id) ? 'selected' : ''}>${esc(item.title_es)}</option>`).join('')}</select></label>
        </div>${formFoot()}</form>`, {
        wide: true,
        onSubmit: async (data) => {
            await api(path ? 'PUT' : 'POST', path ? `/api/admin/paths/${path.id}` : '/api/admin/paths', data);
            toast('Ruta guardada.');
            route();
        }
    });

    $('new-school').addEventListener('click', () => editSchool());
    $('new-path').addEventListener('click', () => editPath());
    main().addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const schoolRow = event.target.closest('[data-school]');
        const pathRow = event.target.closest('[data-path]');
        if (!button || (!schoolRow && !pathRow)) return;
        if (schoolRow) {
            const school = list.find((item) => item.id === schoolRow.dataset.school);
            if (button.matches('[data-edit]')) return editSchool(school);
            if (button.matches('[data-delete]') && (await confirmAction(`Se borrará la escuela «${school.title_es}».`))) await busy(button, async () => { await api('DELETE', `/api/admin/schools/${school.id}`); toast('Escuela borrada.'); route(); });
        } else {
            const path = paths.find((item) => item.id === pathRow.dataset.path);
            if (button.matches('[data-edit]')) return editPath(path);
            if (button.matches('[data-delete]') && (await confirmAction(`Se borrará la ruta «${path.title_es}».`))) await busy(button, async () => { await api('DELETE', `/api/admin/paths/${path.id}`); toast('Ruta borrada.'); route(); });
        }
    });
}

// ---------- Archivos ----------

async function viewMedia() {
    const { media } = await api('GET', '/api/admin/media');
    const size = (bytes) => (bytes > 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
    main().innerHTML = `${head('Imágenes y videos', 'Las imágenes sirven de portada para cursos y escuelas. Los videos se suben desde cada clase.')}
        <section class="adm-card"><h2>Subir imagen</h2><form id="image-form" class="adm-form" novalidate>
            ${field('name', 'Nombre', '', { required: true, attrs: 'pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="60"', help: 'Minúsculas y guiones, por ejemplo «bosque-nuboso». Si ya existe se reemplaza.' })}
            <label class="adm-field"><span>Archivo</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp" required><small>JPG, PNG o WebP de hasta 8 MB. Recomendado 1120 × 640 px.</small></label>
            <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Subir imagen</button></div></form></section>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th><span class="sr-only">Vista</span></th><th>Archivo</th><th>Tipo</th><th class="num">Tamaño</th><th>Subido</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${media.length ? media.map((item) => `<tr data-key="${esc(item.key)}"><td data-label="Vista">${item.kind === 'image' ? `<img src="./media/${esc(item.key.slice(7))}" alt="">` : '🎬'}</td>
            <td data-label="Archivo">${esc(item.key)}${item.original_name ? `<br><span class="adm-muted adm-small">${esc(item.original_name)}</span>` : ''}</td><td data-label="Tipo">${item.kind === 'image' ? 'Imagen' : 'Video'}</td>
            <td class="num" data-label="Tamaño">${size(item.size)}</td><td data-label="Subido">${day(item.created_at)}${item.uploader ? ` · ${esc(item.uploader)}` : ''}</td>
            <td data-label="Acciones">${item.kind === 'image' ? '<button class="adm-btn danger sm" type="button" data-delete>Borrar</button>' : ''}</td></tr>`).join('') : empty('Todavía no se han subido archivos. Las imágenes y los videos originales del sitio siguen disponibles.', 6)}
        </tbody></table></div>`;
    $('image-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const file = form.elements.file.files[0];
        const name = form.elements.name.value.trim();
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) { form.elements.name.setAttribute('aria-invalid', 'true'); return toast('El nombre solo admite minúsculas, números y guiones.', true); }
        if (!file) return toast('Elige un archivo.', true);
        await busy(form.querySelector('[type="submit"]'), async () => {
            await api('POST', `/api/admin/uploads/image?name=${encodeURIComponent(name)}&filename=${encodeURIComponent(file.name.slice(0, 200))}`, undefined, { raw: file, headers: { 'Content-Type': file.type } });
            toast('Imagen subida.');
            route();
        });
    });
    main().querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const key = button.closest('[data-key]').dataset.key;
        if (await confirmAction(`Se borrará ${key}.`)) await busy(button, async () => { await api('DELETE', `/api/admin/media?key=${encodeURIComponent(key)}`); toast('Imagen borrada.'); route(); });
    });
}

// ---------- Personas ----------

async function viewUsers({ query }) {
    const q = query.get('q') ?? '';
    const role = query.get('rol') ?? '';
    const page = Number(query.get('page')) || 1;
    const data = await api('GET', `/api/admin/users?q=${encodeURIComponent(q)}&role=${encodeURIComponent(role)}&page=${page}`);
    main().innerHTML = `${head('Personas', `${data.total} cuentas`, '<a class="adm-btn ghost" href="/api/admin/export/users" download>Exportar CSV</a><button class="adm-btn" type="button" id="new-user">Nueva cuenta</button>')}
        <form class="adm-toolbar" id="user-search" role="search">${field('q', 'Buscar por nombre o correo', q, { type: 'search' })}${select('rol', 'Rol', [['', 'Todos'], ['student', 'Estudiantes'], ['editor', 'Editores'], ['admin', 'Administradores']], role)}<button class="adm-btn ghost" type="submit">Buscar</button></form>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>Rol</th><th>Estado</th><th class="num">Cursos</th><th class="num">Pagado</th><th>Alta</th><th>Último acceso</th></tr></thead><tbody>
        ${data.users.length ? data.users.map((user) => `<tr><td data-label="Persona"><a href="#/personas/${esc(user.id)}"><strong>${esc(user.name)}</strong></a><br><span class="adm-muted adm-small">${esc(user.email)}</span></td><td data-label="Rol">${badge(user.role)}</td><td data-label="Estado">${badge(user.status)}</td>
            <td class="num" data-label="Cursos">${user.courses}</td><td class="num" data-label="Pagado">${money(user.spent)}</td><td data-label="Alta">${day(user.createdAt)}</td><td data-label="Último acceso">${when(user.lastLoginAt)}</td></tr>`).join('') : empty('No hay cuentas que coincidan.', 7)}
        </tbody></table></div>${pager(data, `#/personas?q=${encodeURIComponent(q)}&rol=${encodeURIComponent(role)}`)}`;
    $('user-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = `#/personas?q=${encodeURIComponent(values.q)}&rol=${encodeURIComponent(values.rol)}`;
    });
    $('new-user').addEventListener('click', () => dialog(`<form novalidate><h2>Nueva cuenta</h2><div class="adm-form">
        ${field('name', 'Nombre completo', '', { required: true, attrs: 'maxlength="80" autofocus' })}${field('email', 'Correo', '', { type: 'email', required: true })}
        ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Editor (catálogo y mensajes)'], ['admin', 'Administrador (todo)']], 'student')}${field('country', 'País (código de 2 letras)', '', { attrs: 'maxlength="2"' })}
        <p class="wide adm-muted adm-small">No escribas una contraseña por la persona: se crea un enlace (válido 72 horas) para que ella elija la suya. Envíaselo por un canal de confianza.</p>
        </div>${formFoot('Crear cuenta')}</form>`, {
        onSubmit: async (values) => {
            const created = await api('POST', '/api/admin/users', values);
            setTimeout(() => showLink('Cuenta creada', 'Envía este enlace a la persona para que elija su contraseña. Vence en 72 horas y sirve una sola vez.', created.resetLink), 50);
            route();
        }
    }));
}

async function viewUser({ id }) {
    const [data, { courses }] = await Promise.all([api('GET', `/api/admin/users/${encodeURIComponent(id)}`), api('GET', '/api/admin/courses')]);
    const { user } = data;
    const self = user.id === me.id;
    const owned = new Set(data.enrollments.map((row) => row.course_id));
    const progress = Object.fromEntries(data.progress.map((row) => [row.course_id, row.done]));
    main().innerHTML = `${head(user.name, `${esc(user.email)} · ${badge(user.role)} ${badge(user.status)}`, `<button class="adm-btn ghost" type="button" id="reset-link">Enlace para nueva contraseña</button><button class="adm-btn ghost" type="button" id="revoke-sessions">Cerrar sus sesiones</button>${self ? '' : '<button class="adm-btn danger" type="button" id="delete-user">Borrar cuenta</button>'}`, '<a href="#/personas">← Personas</a>')}
        <div class="adm-two">
        <section class="adm-card"><h2>Cuenta</h2><form id="user-form" class="adm-form" novalidate>
            ${field('name', 'Nombre', user.name, { required: true, attrs: 'maxlength="80"' })}${field('email', 'Correo', user.email, { type: 'email', required: true })}
            ${select('role', 'Rol', [['student', 'Estudiante'], ['editor', 'Editor'], ['admin', 'Administrador']], user.role, { attrs: self ? 'disabled' : '' })}
            ${select('status', 'Estado', [['active', 'Activa'], ['disabled', 'Desactivada (no puede entrar)']], user.status, { attrs: self ? 'disabled' : '' })}
            ${field('country', 'País', user.country ?? '', { attrs: 'maxlength="2"' })}
            <p class="adm-muted adm-small wide">Alta ${day(user.createdAt)} · último acceso ${when(user.lastLoginAt)}${self ? ' · Es tu cuenta: no puedes cambiar tu propio rol ni desactivarla.' : ''}</p>
            <p class="adm-error wide" role="alert"></p><div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <section class="adm-card"><h2>Acceso a cursos</h2>
            <ul class="adm-list">${data.enrollments.length ? data.enrollments.map((row) => `<li data-course="${esc(row.course_id)}"><span><a href="#/cursos/${esc(row.course_id)}">${esc(row.title)}</a><br><span class="adm-muted adm-small">${esc(SOURCES[row.source])}${row.order_id ? ` · ${esc(row.order_id)}` : ''}${row.granted_by_name ? ` · por ${esc(row.granted_by_name)}` : ''} · ${day(row.granted_at)} · ${progress[row.course_id] ?? 0} clases completadas</span></span><button class="adm-btn danger sm" type="button" data-revoke>Quitar</button></li>`).join('') : '<li class="adm-muted">Sin cursos.</li>'}</ul>
            <form id="grant-form" class="adm-toolbar" style="margin-top:14px">${select('course', 'Dar acceso a', courses.filter((course) => !owned.has(course.id)).map((course) => [course.id, `${course.title_es} (${STATUS[course.status][0]})`]), '')}${select('source', 'Motivo', [['admin', 'Acceso manual'], ['scholarship', 'Beca'], ['free', 'Gratis']], 'admin')}<button class="adm-btn" type="submit">Dar acceso</button></form>
        </section></div>
        <section class="adm-card"><h2>Pedidos</h2><div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th></tr></thead><tbody>
            ${data.orders.length ? data.orders.map((order) => `<tr><td data-label="Pedido"><a href="#/pedidos?q=${esc(order.id)}">${esc(order.id)}</a></td><td data-label="Estado">${badge(order.status)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td><td class="num" data-label="Total">${money(order.total, order.currency)}</td><td data-label="Fecha">${when(order.created_at)}</td></tr>`).join('') : empty('Sin pedidos.', 5)}
        </tbody></table></div></section>
        <div class="adm-two">
        <section class="adm-card"><h2>Sesiones abiertas</h2><ul class="adm-list">${data.sessions.length ? data.sessions.map((session) => `<li><span>${esc((session.user_agent || 'Navegador desconocido').slice(0, 90))}<br><span class="adm-muted adm-small">Desde ${when(session.created_at)} · IP ${esc(session.ip)}</span></span></li>`).join('') : '<li class="adm-muted">Ninguna.</li>'}</ul></section>
        <section class="adm-card"><h2>Mensajes que envió</h2><ul class="adm-list">${data.feedback.length ? data.feedback.map((item) => `<li><span>${esc(item.message)}<br><span class="adm-muted adm-small">${esc(KINDS[item.kind])} · ${day(item.created_at)}</span></span>${badge(item.status)}</li>`).join('') : '<li class="adm-muted">Ninguno.</li>'}</ul></section></div>`;

    const form = $('user-form');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        form.querySelector('.adm-error').textContent = '';
        await busy(form.querySelector('[type="submit"]'), async () => {
            try { await api('PUT', `/api/admin/users/${id}`, formData(form)); toast('Cuenta guardada.'); route(); } catch (error) { form.querySelector('.adm-error').textContent = error.message; throw error; }
        });
    });
    $('grant-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const values = formData(event.target);
        if (!values.course) return toast('Ya tiene acceso a todos los cursos.', true);
        await busy(event.target.querySelector('button'), async () => { await api('POST', `/api/admin/users/${id}/enrollments`, values); toast('Acceso dado.'); route(); });
    });
    main().querySelector('.adm-list').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-revoke]');
        if (!button) return;
        const course = button.closest('[data-course]').dataset.course;
        if (await confirmAction('La persona dejará de ver las clases pagadas de este curso. No se devuelve dinero: para eso usa «Reembolsar» en Pedidos.', { label: 'Quitar acceso' })) {
            await busy(button, async () => { await api('DELETE', `/api/admin/users/${id}/enrollments/${encodeURIComponent(course)}`); toast('Acceso quitado.'); route(); });
        }
    });
    $('reset-link').addEventListener('click', (event) => busy(event.currentTarget, async () => {
        const result = await api('POST', `/api/admin/users/${id}/reset-link`);
        showLink('Enlace para nueva contraseña', `Envíalo a ${user.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez. Su contraseña actual sigue funcionando hasta que lo use.`, result.resetLink);
    }));
    $('revoke-sessions').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        if (await confirmAction(self ? 'Se cerrarán todas tus sesiones, incluida esta.' : 'La persona tendrá que volver a iniciar sesión en todos sus dispositivos.', { label: 'Cerrar sesiones', danger: false })) {
            await busy(button, async () => { await api('POST', `/api/admin/users/${id}/sessions/revoke`); toast('Sesiones cerradas.'); self ? location.reload() : route(); });
        }
    });
    $('delete-user')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        if (await confirmAction(`Se borrará la cuenta de ${user.email} con su progreso. Esto no se puede deshacer. Si tiene pedidos, desactívala en su lugar.`, { label: 'Borrar cuenta' })) {
            await busy(button, async () => { await api('DELETE', `/api/admin/users/${id}`); toast('Cuenta borrada.'); location.hash = '#/personas'; });
        }
    });
}

// ---------- Pedidos ----------

async function viewOrders({ query }) {
    const q = query.get('q') ?? '';
    const status = query.get('estado') ?? '';
    const page = Number(query.get('page')) || 1;
    const data = await api('GET', `/api/admin/orders?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&page=${page}`);
    main().innerHTML = `${head('Pedidos', `${data.total} pedidos`, '<a class="adm-btn ghost" href="/api/admin/export/orders" download>Exportar CSV</a>')}
        <form class="adm-toolbar" id="order-search" role="search">${field('q', 'Buscar por pedido, nombre o correo', q, { type: 'search' })}${select('estado', 'Estado', [['', 'Todos'], ['paid', 'Pagados'], ['pending', 'Pendientes'], ['refunded', 'Reembolsados'], ['failed', 'Fallidos'], ['cancelled', 'Cancelados']], status)}<button class="adm-btn ghost" type="submit">Buscar</button></form>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Pedido</th><th>Persona</th><th>Cursos</th><th>Estado</th><th>Medio</th><th class="num">Total</th><th>Fecha</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${data.orders.length ? data.orders.map((order) => `<tr data-order="${esc(order.id)}"><td data-label="Pedido">${esc(order.id)}</td><td data-label="Persona"><a href="#/personas/${esc(order.user_id)}">${esc(order.full_name)}</a><br><span class="adm-muted adm-small">${esc(order.email)}</span></td>
            <td data-label="Cursos">${esc(order.items)}</td><td data-label="Estado">${badge(order.status)}</td><td data-label="Medio">${esc(PROVIDERS[order.provider])}</td>
            <td class="num" data-label="Total">${money(order.total, order.currency)}${order.discount ? `<br><span class="adm-muted adm-small">−${money(order.discount, order.currency)} ${esc(order.coupon_code ?? '')}</span>` : ''}</td><td data-label="Fecha">${when(order.created_at)}</td>
            <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-detail>Detalle</button>${order.status === 'paid' ? '<button class="adm-btn danger sm" type="button" data-refund>Reembolsar</button>' : ''}</div></td></tr>`).join('') : empty('No hay pedidos que coincidan.', 8)}
        </tbody></table></div>${pager(data, `#/pedidos?q=${encodeURIComponent(q)}&estado=${encodeURIComponent(status)}`)}`;
    $('order-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = `#/pedidos?q=${encodeURIComponent(values.q)}&estado=${encodeURIComponent(values.estado)}`;
    });
    main().querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const id = event.target.closest('[data-order]')?.dataset.order;
        if (!button || !id) return;
        const order = data.orders.find((item) => item.id === id);
        if (button.matches('[data-detail]')) {
            const detail = await api('GET', `/api/admin/orders/${encodeURIComponent(id)}`).catch(fail);
            if (!detail) return;
            const o = detail.order;
            dialog(`<div class="adm-dialog-body"><h2>Pedido ${esc(o.id)}</h2>
                <ul class="adm-list">${detail.items.map((item) => `<li><span>${esc(item.title)}</span><strong>${money(item.price, o.currency)}</strong></li>`).join('')}
                <li><span>Subtotal</span><span>${money(o.subtotal, o.currency)}</span></li>${o.discount ? `<li><span>Descuento ${esc(o.coupon_code ?? '')}</span><span>−${money(o.discount, o.currency)}</span></li>` : ''}<li><strong>Total</strong><strong>${money(o.total, o.currency)}</strong></li></ul>
                <p class="adm-small">Estado ${badge(o.status)} · ${esc(PROVIDERS[o.provider])}<br>Comprador: ${esc(o.buyer_name ?? o.full_name)} · ${esc(o.buyer_email ?? o.email)} ${o.buyer_country ? `· ${esc(o.buyer_country)}` : ''}<br>
                Creado ${when(o.created_at)}${o.paid_at ? ` · pagado ${when(o.paid_at)}` : ''}${o.refunded_at ? ` · reembolsado ${when(o.refunded_at)}` : ''}<br>
                ${o.provider_order_id ? `Orden PayPal: ${esc(o.provider_order_id)}<br>` : ''}${o.provider_capture_id ? `Cobro PayPal: ${esc(o.provider_capture_id)}` : ''}</p>${o.note ? `<p class="adm-pre">${esc(o.note)}</p>` : ''}
                <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></div>`);
        }
        if (button.matches('[data-refund]')) {
            dialog(`<form novalidate><h2>Reembolsar ${esc(id)}</h2><p>Total: <strong>${money(order.total, order.currency)}</strong> · ${esc(PROVIDERS[order.provider])}</p>
                ${order.provider === 'paypal' ? '<p class="adm-muted adm-small">Se devolverá el dinero por PayPal. Si ya lo devolviste desde PayPal, marca «Solo registrar».</p>' : '<p class="adm-muted adm-small">Este pedido no pasó por PayPal: solo se registra el reembolso.</p>'}
                <div class="adm-form">${check('revoke', 'Quitar el acceso a los cursos del pedido', true)}${order.provider === 'paypal' ? check('recordOnly', 'Solo registrar (el dinero ya se devolvió por fuera)', false) : ''}${field('note', 'Nota interna', '', { type: 'textarea', wide: true, attrs: 'maxlength="500"' })}</div>
                ${formFoot('Reembolsar')}</form>`, {
                onSubmit: async (values) => {
                    await api('POST', `/api/admin/orders/${encodeURIComponent(id)}/refund`, values);
                    toast('Reembolso registrado.');
                    route();
                }
            });
        }
    });
}

// ---------- Cupones ----------

async function viewCoupons() {
    const { coupons } = await api('GET', '/api/admin/coupons');
    main().innerHTML = `${head('Cupones', 'Códigos de descuento que la persona escribe al pagar. El servidor revisa el código y recalcula el total.', '<button class="adm-btn" type="button" id="new-coupon">Nuevo cupón</button>')}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Código</th><th>Descuento</th><th>Estado</th><th class="num">Usos</th><th>Vence</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${coupons.length ? coupons.map((coupon) => `<tr data-code="${esc(coupon.code)}"><td data-label="Código"><strong>${esc(coupon.code)}</strong><br><span class="adm-muted adm-small">${esc(coupon.label_es)}</span></td>
            <td data-label="Descuento">${coupon.kind === 'percent' ? `${coupon.value} %` : money(coupon.value)}</td><td data-label="Estado">${coupon.active ? badge('active') : '<span class="adm-badge">Inactivo</span>'}</td>
            <td class="num" data-label="Usos">${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ''}</td><td data-label="Vence">${coupon.expires_at ? day(coupon.expires_at) : 'Nunca'}</td>
            <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit>Editar</button><button class="adm-btn danger sm" type="button" data-delete>Borrar</button></div></td></tr>`).join('') : empty('No hay cupones.', 6)}
        </tbody></table></div>`;
    const edit = (coupon) => dialog(`<form novalidate><h2>${coupon ? `Editar ${esc(coupon.code)}` : 'Nuevo cupón'}</h2><div class="adm-form">
        ${coupon ? '' : field('code', 'Código', '', { required: true, attrs: 'maxlength="40" autofocus style="text-transform:uppercase"', help: 'Letras, números y guiones. Se guarda en mayúsculas.' })}
        ${select('kind', 'Tipo', [['percent', 'Porcentaje'], ['amount', 'Monto fijo (USD)']], coupon?.kind ?? 'percent')}
        ${field('value', 'Valor', coupon?.value ?? '', { type: 'number', required: true, attrs: 'min="0.01" step="0.01"', help: 'Porcentaje de 1 a 100, o monto en dólares.' })}
        ${field('label_es', 'Texto que ve la persona (español)', coupon?.label_es, { attrs: 'maxlength="120"' })}${field('label_en', 'Texto (inglés)', coupon?.label_en, { attrs: 'maxlength="120"' })}
        ${field('max_uses', 'Usos máximos', coupon?.max_uses ?? '', { type: 'number', attrs: 'min="1" step="1"', help: 'Vacío = sin límite.' })}
        ${field('expires_at', 'Vence', coupon?.expires_at ? coupon.expires_at.slice(0, 10) : '', { type: 'date', help: 'Vacío = no vence.' })}
        <div class="wide">${check('active', 'Activo', coupon ? coupon.active : true)}</div></div>${formFoot()}</form>`, {
        onSubmit: async (values) => {
            if (values.expires_at) values.expires_at = `${values.expires_at}T23:59:59Z`;
            await api(coupon ? 'PUT' : 'POST', coupon ? `/api/admin/coupons/${encodeURIComponent(coupon.code)}` : '/api/admin/coupons', values);
            toast('Cupón guardado.');
            route();
        }
    });
    $('new-coupon').addEventListener('click', () => edit());
    main().querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const code = event.target.closest('[data-code]')?.dataset.code;
        if (!button || !code) return;
        const coupon = coupons.find((item) => item.code === code);
        if (button.matches('[data-edit]')) return edit(coupon);
        if (await confirmAction(`Se borrará el cupón ${code}. Si ya se usó en pedidos, solo se desactiva.`)) {
            await busy(button, async () => { const result = await api('DELETE', `/api/admin/coupons/${encodeURIComponent(code)}`); toast(result.disabled ? 'Cupón desactivado (ya tenía usos).' : 'Cupón borrado.'); route(); });
        }
    });
}

// ---------- Mensajes ----------

async function viewFeedback({ query }) {
    const status = query.get('estado') ?? 'new';
    const page = Number(query.get('page')) || 1;
    const data = await api('GET', `/api/admin/feedback?status=${status === 'todos' ? '' : status}&page=${page}`);
    await refreshCounts();
    renderNav('mensajes', navCounts);
    main().innerHTML = `${head('Mensajes', 'Preguntas, comentarios, quejas y pedidos de ayuda del formulario «Escríbenos».', '<a class="adm-btn ghost" href="/api/admin/export/feedback" download>Exportar CSV</a>')}
        <div class="adm-toolbar" role="group" aria-label="Filtrar">${[['new', 'Nuevos'], ['read', 'Leídos'], ['resolved', 'Resueltos'], ['todos', 'Todos']].map(([key, text]) => `<a class="adm-btn ${status === key ? '' : 'ghost'} sm" href="#/mensajes?estado=${key}" ${status === key ? 'aria-current="true"' : ''}>${text}</a>`).join('')}</div>
        <div id="feedback-list">${data.feedback.length ? data.feedback.map((item) => `<article class="adm-card" data-id="${esc(item.id)}">
            <div class="adm-head"><div><h2>${esc(KINDS[item.kind])}${item.topic ? ` · ${esc(item.topic)}` : ''}</h2><p class="adm-muted adm-small">${when(item.created_at)} · ${esc(item.name ?? 'Sin nombre')}${item.email ? ` · <a href="mailto:${esc(item.email)}?subject=${encodeURIComponent('Re: tu mensaje a Solara Field School')}">${esc(item.email)}</a>` : ' · sin correo'}${item.page ? ` · desde ${esc(item.page)}` : ''}${item.reference ? ` · ref. ${esc(item.reference)}` : ''}</p></div>${badge(item.status)}</div>
            <p class="adm-pre">${esc(item.message)}</p>
            <form class="adm-form" style="margin-top:12px">${select('status', 'Estado', [['new', 'Nuevo'], ['read', 'Leído'], ['resolved', 'Resuelto']], item.status === 'new' ? 'read' : item.status)}${field('admin_note', 'Nota interna', item.admin_note ?? '', { attrs: 'maxlength="2000"' })}
            <div class="adm-form-foot wide"><button class="adm-btn danger sm" type="button" data-delete>Borrar</button><button class="adm-btn sm" type="submit">Guardar</button></div></form></article>`).join('') : '<div class="adm-card adm-empty">No hay mensajes aquí.</div>'}</div>${pager(data, `#/mensajes?estado=${status}`)}`;
    const list = $('feedback-list');
    list.addEventListener('submit', async (event) => {
        event.preventDefault();
        const id = event.target.closest('[data-id]').dataset.id;
        await busy(event.target.querySelector('[type="submit"]'), async () => { await api('PUT', `/api/admin/feedback/${id}`, formData(event.target)); toast('Mensaje actualizado.'); route(); });
    });
    list.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-delete]');
        if (!button) return;
        const id = button.closest('[data-id]').dataset.id;
        if (await confirmAction('Se borrará el mensaje. Esto no se puede deshacer.')) await busy(button, async () => { await api('DELETE', `/api/admin/feedback/${id}`); toast('Mensaje borrado.'); route(); });
    });
}

// ---------- Ajustes ----------

async function viewSettings() {
    const [{ settings, paypal, demoPayments }, { paths }] = await Promise.all([api('GET', '/api/admin/settings'), schools()]);
    const { access, contactInfo: contact, salesPage: sales, discountContactEmail } = settings;
    main().innerHTML = `${head('Ajustes del sitio', 'Lo que cambies aquí se ve en el sitio en menos de un minuto.')}
        <section class="adm-card"><h2>Pagos</h2><ul class="adm-list">
            <li><span>PayPal</span>${paypal.enabled ? `<span class="adm-badge ok">Conectado · ${paypal.env === 'live' ? 'pagos reales' : 'modo de pruebas'}</span>` : '<span class="adm-badge warn">Sin configurar</span>'}</li>
            <li><span>Aviso automático de PayPal (webhook)</span>${paypal.webhook ? '<span class="adm-badge ok">Configurado</span>' : '<span class="adm-badge warn">Sin configurar</span>'}</li>
            <li><span>Pagos de demostración</span>${demoPayments ? '<span class="adm-badge bad">Activos: desactivar antes de abrir</span>' : '<span class="adm-badge ok">Desactivados</span>'}</li></ul>
            <p class="adm-muted adm-small">Las claves de PayPal no se guardan en el panel ni en el código: se configuran como secretos del servidor (ver server/README.md).</p></section>
        <section class="adm-card"><h2>Acceso a las clases</h2><form data-key="access" class="adm-form" novalidate>
            ${field('freePreviewLessons', 'Clases de vista previa por curso', access.freePreviewLessons, { type: 'number', attrs: 'min="0" max="50" step="1"', help: 'Las primeras N clases de cada curso publicado se ven gratis. Con 0, todo queda bloqueado hasta pagar.' })}
            <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <section class="adm-card"><h2>Contacto (pie de página)</h2><form data-key="contactInfo" class="adm-form" novalidate>
            ${field('email', 'Correo', contact.email ?? '', { type: 'email' })}${field('phone', 'Teléfono', contact.phone ?? '', { attrs: 'maxlength="40"', help: 'Con código de país, por ejemplo +506 2222 2222.' })}
            ${field('whatsapp', 'WhatsApp', contact.whatsapp ?? '', { attrs: 'maxlength="40"' })}${field('location_es', 'Ubicación (español)', contact.location?.[0] ?? '')}${field('location_en', 'Ubicación (inglés)', contact.location?.[1] ?? '')}
            ${field('hours_es', 'Horario (español)', contact.hours?.[0] ?? '')}${field('hours_en', 'Horario (inglés)', contact.hours?.[1] ?? '')}
            <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <section class="adm-card"><h2>Portada</h2><form data-key="salesPage" class="adm-form" novalidate>
            ${select('path', 'Ruta que se presenta', paths.map((path) => [path.id, path.title_es]), sales.path)}${field('previewVideo', 'Video de presentación', sales.previewVideo, { help: 'Una clase de vista previa, por ejemplo ./media/campo-1.mp4.' })}
            ${field('students', 'Estudiantes', sales.students?.value ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('rating', 'Calificación (0 a 5)', sales.rating?.value ?? 0, { type: 'number', attrs: 'min="0" max="5" step="0.1"' })}
            ${field('reviews', 'Cantidad de opiniones', sales.rating?.reviews ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('guarantee', 'Días de garantía', sales.guarantee?.days ?? 0, { type: 'number', attrs: 'min="0" max="365" step="1"' })}
            <div class="wide">${check('demo', 'Estas cifras son de ejemplo (el sitio las marca como «Dato de ejemplo»)', sales.students?.demo || sales.rating?.demo || sales.guarantee?.demo)}<small class="adm-muted">Desmárcalo solo cuando las cifras sean reales.</small></div>
            <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>
        <section class="adm-card"><h2>Descuentos</h2><form data-key="discountContactEmail" class="adm-form" novalidate>
            ${field('email', 'Correo para pedir un código', discountContactEmail ?? '', { type: 'email', help: 'Se muestra en la página de pago. Vacío = no se muestra.' })}
            <div class="adm-form-foot wide"><button class="adm-btn" type="submit">Guardar</button></div></form></section>`;
    const shape = {
        access: (v) => ({ freePreviewLessons: Number(v.freePreviewLessons) }),
        contactInfo: (v) => ({ email: v.email || null, phone: v.phone || null, whatsapp: v.whatsapp || null, location: [v.location_es, v.location_en || v.location_es], hours: v.hours_es || v.hours_en ? [v.hours_es, v.hours_en || v.hours_es] : null }),
        salesPage: (v) => ({ path: v.path, previewVideo: v.previewVideo, students: { value: Number(v.students), demo: v.demo }, rating: { value: Number(v.rating), reviews: Number(v.reviews), demo: v.demo }, guarantee: { days: Number(v.guarantee), demo: v.demo } }),
        discountContactEmail: (v) => v.email
    };
    main().addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const key = form.dataset.key;
        await busy(form.querySelector('[type="submit"]'), async () => { await api('PUT', `/api/admin/settings/${key}`, { value: shape[key](formData(form)) }); toast('Ajuste guardado.'); });
    });
}

// ---------- Registro ----------

const ACTIONS = {
    'course.create': 'Creó el curso', 'course.update': 'Editó el curso', 'course.delete': 'Borró el curso', 'lesson.create': 'Agregó una clase a', 'lesson.update': 'Editó una clase',
    'lesson.delete': 'Borró una clase de', 'lesson.reorder': 'Reordenó las clases de', 'media.image': 'Subió la imagen', 'media.video': 'Subió un video a', 'media.video.remove': 'Quitó un video de',
    'media.delete': 'Borró el archivo', 'school.create': 'Creó la escuela', 'school.update': 'Editó la escuela', 'school.delete': 'Borró la escuela', 'path.create': 'Creó la ruta',
    'path.update': 'Editó la ruta', 'path.delete': 'Borró la ruta', 'coupon.create': 'Creó el cupón', 'coupon.update': 'Editó el cupón', 'coupon.delete': 'Borró el cupón', 'coupon.disable': 'Desactivó el cupón',
    'user.create': 'Creó la cuenta', 'user.update': 'Editó la cuenta', 'user.delete': 'Borró la cuenta', 'user.sessions.revoke': 'Cerró las sesiones de', 'user.reset_link': 'Generó un enlace de contraseña para',
    'enrollment.grant': 'Dio acceso a', 'enrollment.revoke': 'Quitó acceso a', 'order.refund': 'Reembolsó el pedido', 'feedback.update': 'Actualizó el mensaje', 'feedback.delete': 'Borró el mensaje',
    'settings.update': 'Cambió el ajuste', export: 'Exportó', 'setup.admin': 'Instaló el primer administrador'
};

async function viewAudit({ query }) {
    const page = Number(query.get('page')) || 1;
    const data = await api('GET', `/api/admin/audit?page=${page}`);
    main().innerHTML = `${head('Registro de cambios', 'Quién cambió qué en el panel. No se puede editar ni borrar desde aquí.')}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Persona</th><th>Acción</th><th>Detalle</th><th>IP</th></tr></thead><tbody>
        ${data.entries.length ? data.entries.map((entry) => `<tr><td data-label="Fecha">${when(entry.at)}</td><td data-label="Persona">${esc(entry.full_name ?? '—')}</td><td data-label="Acción">${esc(ACTIONS[entry.action] ?? entry.action)} <strong>${esc(entry.target ?? '')}</strong></td>
            <td data-label="Detalle"><span class="adm-small adm-muted">${esc((entry.detail ?? '').slice(0, 220))}</span></td><td data-label="IP">${esc(entry.ip ?? '')}</td></tr>`).join('') : empty('Sin cambios registrados.', 5)}
        </tbody></table></div>
        <nav class="adm-pager">${page > 1 ? `<a class="adm-btn ghost sm" href="#/registro?page=${page - 1}">← Más recientes</a>` : ''}${data.entries.length === data.pageSize ? `<a class="adm-btn ghost sm" href="#/registro?page=${page + 1}">Más antiguos →</a>` : ''}</nav>`;
}

// ---------- Acceso ----------

function showLogin(message = '') {
    $('adm-shell').hidden = true;
    const gate = $('adm-gate');
    gate.hidden = false;
    gate.innerHTML = `<form class="adm-login" id="adm-login" novalidate><h1>Administración de Solara</h1><p class="adm-muted">Entra con una cuenta de administrador o editor.</p>
        ${field('email', 'Correo', '', { type: 'email', required: true, attrs: 'autocomplete="username" autofocus' })}${field('password', 'Contraseña', '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
        <p class="adm-error" role="alert">${esc(message)}</p><button class="adm-btn" type="submit">Entrar</button><a class="adm-link adm-small" href="./">Volver al sitio</a></form>`;
    $('adm-login').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target;
        const error = form.querySelector('.adm-error');
        error.textContent = '';
        await busy(form.querySelector('[type="submit"]'), async () => {
            try {
                await api('POST', '/api/auth/login', formData(form));
                form.elements.password.value = '';
                await start();
            } catch (problem) {
                error.textContent = problem.message;
            }
        });
    });
    gate.querySelector('[autofocus]')?.focus();
}

async function start() {
    try {
        const data = await api('GET', '/api/admin/me');
        me = data.user;
        permissions = data.permissions;
    } catch (error) {
        if (error.status === 401) return showLogin();
        if (error.status === 403) return showLogin('Tu cuenta no tiene permiso para el panel. Entra con una cuenta de administrador.');
        return showLogin(error.message);
    }
    $('adm-gate').hidden = true;
    $('adm-shell').hidden = false;
    $('adm-who').textContent = `${me.name} · ${STATUS[me.role][0]}`;
    await refreshCounts();
    route();
}

$('adm-logout').addEventListener('click', async () => {
    await api('POST', '/api/auth/logout').catch(() => {});
    showLogin('Cerraste sesión.');
});
window.addEventListener('hashchange', route);
start();
