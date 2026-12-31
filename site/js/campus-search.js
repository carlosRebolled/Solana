// Buscador del campus (la barra de arriba, y encima de la clase con «/» o la lupa del aula). Busca en lo propio (cursos,
// clases, notas, marcas, guías, archivos y pedidos), en las secciones del campus y en el catálogo. Todo sale de datos
// que ya están en la página: no se pide nada al servidor ni se guarda lo que se escribe.
import { campusAddress, campusRead } from './addresses.js';
import { $, tr, t, esc, courseText } from './ui.js';
import { courses, schools, isForSale, englishCourses } from './data.js';
import { saleSummary } from './campus-trail.js';
import { findWork } from './campus-assignments.js';
import { courseMaterials } from './campus-materials.js';
import { findOutings } from './campus-outings.js';
import { readEntries } from './campus-planner.js';
import { hubSections } from './campus-hubs.js';
import { isPhone } from './campus-celular.js';
import { clearField } from './feel.js';
import { findStudents } from './campus-organization.js';
import { pagesOf } from './note-pages.js';

const MAX = 8;
const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const words = (value) => plain(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Qué hay en cada sección y otras palabras con las que la gente la busca, en los dos idiomas. Una sección nueva del menú
// aparece sola con su nombre; aquí solo se le agregan palabras.
const SECTIONS = {
    inicio: [() => tr('Tu clase pendiente y lo nuevo', 'Your next lesson and what’s new'), 'inicio home dashboard resumen overview'],
    notificaciones: [() => tr('Mensajes del equipo y novedades de tu cuenta', 'Team messages and account updates'), 'avisos bandeja alertas mensajes notices inbox alerts messages updates'],
    cursos: [() => tr('Los cursos de tu cuenta y los guardados', 'Courses in your account and saved ones'), 'clases lecciones guardados lessons classes saved bookmarks'],
    tareas: [() => tr('Quizzes, cuestionarios y trabajos de tus cursos', 'Quizzes, questionnaires and written work from your courses'), 'tareas pendientes quiz cuestionario trabajo entrega nota calificacion examen prueba assignments homework quiz questionnaire written work essay submission grade due test'],
    calendario: [() => tr('Notas, eventos, tareas, llamadas y plan de estudio', 'Notes, events, assignments, calls and study plan'), 'fechas nota evento pendiente recordar repetir semana mes notes events to-do reminders week month agenda horario plan meta recordatorio dates schedule agenda planner goal reminder deadline ics'],
    progreso: [() => tr('Racha, meta semanal, días de estudio y logros', 'Streak, weekly goal, study days and achievements'), 'avance racha meta logros actividad estadisticas progress streak goal badges achievements activity stats'],
    pasaporte: [() => tr('Los sellos que has ganado', 'The stamps you have earned'), 'sellos logros insignias stamps badges achievements passport'],
    salidas: [() => tr('Tus salidas de campo anotadas', 'Your recorded field outings'), 'salidas campo caminatas bitacora cuaderno registro observaciones outings hikes walks log trips field notebook record observations'],
    historial: [() => tr('Tus cursos con fechas, y tu constancia', 'Your courses with dates, and your letter'), 'constancia carta expediente historial matricula transcript letter record proof enrollment'],
    certificados: [() => tr('Descarga y comparte tus certificados', 'Download and share your certificates'), 'certificado diploma titulo folio linkedin certificate diploma credential verify number'],
    catalogo: [() => tr('Todos los cursos de Solara', 'Every Solara course'), 'comprar matricula cursos nuevos precios buy enroll courses prices shop'],
    materiales: [() => tr('Guías, archivos y hoja de campo', 'Guides, files and the field sheet'), 'archivos guias descargas pdf hoja files guides downloads handouts sheet worksheets'],
    favoritos: [() => tr('Cursos y artículos con corazón', 'Courses and articles you liked'), 'corazon gustan likes heart liked wishlist'],
    notas: [() => tr('Tu cuaderno y las marcas de los videos', 'Your notebook and video marks'), 'apuntes libreta marcas notes notebook marks bookmarks'],
    chat: [() => tr('Pregunta lo que necesites', 'Ask whatever you need'), 'ayuda soporte contacto pregunta mensaje equipo llamada llamar agendar videollamada telefono help support contact question message team call schedule video phone'],
    estudiantes: [() => tr('Cómo va cada persona de tu equipo', 'How each person on your team is doing'), 'estudiantes alumnos equipo personal avance atrasados students staff progress overdue'],
    calificaciones: [() => tr('Las notas de tu equipo por curso', 'Your team’s grades by course'), 'notas calificaciones promedio examenes grades scores average exams'],
    fechas: [() => tr('Qué día toca ver cada clase', 'When each lesson is due'), 'calendario clases fechas videos programar calendar lessons dates videos schedule'],
    asignaciones: [() => tr('Quién toma cada curso y para cuándo', 'Who takes each course and by when'), 'asignar cursos fecha limite assign courses due date'],
    diplomas: [() => tr('Los certificados de tu equipo', 'Your team’s certificates'), 'certificados diplomas folio certificates verify'],
    avisos: [() => tr('Escribe a tu equipo y mira quién lo leyó', 'Write to your team and see who read it'), 'avisos anuncios mensajes comunicados equipo enterado notices announcements messages team read'],
    mensajes: [() => tr('Mensajes entre cada persona y quien dirige', 'Messages between each person and the director'), 'chat mensajes escribir director equipo organizador messages write director team'],
    ideas: [() => tr('Temas para que todo el equipo comente', 'Topics for the whole team to comment on'), 'ideas lluvia propuestas comentarios publicar foro brainstorm proposals comments post forum'],
    asesoria: [() => tr('Consultas y trabajos a la medida', 'Questions and custom work'), 'asesoria consulta pregunta duda solara trabajo medida advice question custom work consulting'],
    preparacion: [() => tr('Lo que tu equipo debe tener listo', 'What your team needs to have ready'), 'lista preparacion pendientes tareas llegada temporada checklist preparation tasks ready arrival season'],
    puestos: [() => tr('Puestos, sedes y los cursos de cada uno', 'Positions, sites and the courses for each'), 'puesto rol cargo sede area departamento temporal voluntario position role job site department temporary volunteer'],
    plan: [() => tr('Metas, recordatorios y la temporada siguiente', 'Goals, reminders and next season'), 'plan anual metas trimestre temporada recordatorios sugerencias annual year goals quarter season reminders suggestions'],
    manuales: [() => tr('Los manuales de tu campamento y quién los leyó', 'Your camp’s handbooks and who has read them'), 'manual procedimiento documento leer handbook procedure sop document read'],
    competencias: [() => tr('Qué cubre cada persona y el resumen para donantes', 'What each person covers and the summary for donors'), 'competencias habilidades impacto donantes junta repaso skills impact donors board refresher'],
    informe: [() => tr('Quién va bien, quién necesita ayuda y qué hacer', 'Who is doing well, who needs help and what to do'), 'informe reporte resumen historial descargar pdf excel report summary history download record'],
    organizacion: [() => tr('Tu equipo y sus invitaciones', 'Your team and its invitations'), 'organizacion campamento equipo empleados invitar asientos director organization camp team staff invite seats'],
    perfil: [() => tr('Nombre, foto, correo, contraseña y sesiones', 'Name, photo, email, password and sessions'), 'cuenta contrasena clave correo foto nombre sesiones idioma datos account password email photo picture name sessions settings delete privacy'],
    creditos: [() => tr('Tu saldo y cómo ganar más', 'Your balance and how to earn more'), 'puntos descuento referidos invitar amigo saldo recompensas points discount referral invite friend balance rewards'],
    pagos: [() => tr('Recibos, pedidos y datos de facturación', 'Receipts, orders and billing details'), 'recibo factura pedido pago paypal reembolso devolucion comprobante receipt invoice order payment paypal refund billing purchase']
};
// De un grupo del menú salen sus pestañas, cada una con su nombre. Las notificaciones no tienen fila: están en la campana.
const sections = () => [...new Map([...document.querySelectorAll('.campus-nav:not([hidden]) a[data-view], #campus-nav a[data-view]:not([hidden])')].map((link) => [link.dataset.view, link])).values()].flatMap((link) => {
    const { es, en } = link.querySelector('span:not(.sr-only, .inbox-count)').dataset;
    const inside = hubSections(link.dataset.view);
    return inside ? inside.map((tab) => ({ ...tab, group: `${es} ${en}` })) : [{ view: link.dataset.view, es, en }];
}).concat({ view: 'notificaciones', es: 'Notificaciones', en: 'Notifications' }).map(({ view, es, en, group = '' }) => {
    const [about, synonyms = ''] = SECTIONS[view] ?? [];
    return { href: campusAddress(`#${view}`), title: tr(es, en), meta: about?.() ?? '', names: `${es} ${en} ${group}`, synonyms };
});

let tools = null; // { items, icon, lessonHref, courseHref, notes, marks, clock, orders, openCatalog, redraw }

// Grupos de resultados: lo propio primero. Cada uno: { title, icon, rows: [{ href, title, meta, order }] }
function find(query) {
    const asked = words(query);
    // Lo escrito por personas se busca por partes de palabra; las secciones, por comienzo de palabra («not» no es «anotar»).
    const has = (...texts) => { const text = plain(texts.join(' ')); return asked.every((word) => text.includes(word)); };
    const starts = (...texts) => { const list = words(texts.join(' ')); return asked.every((word) => list.some((other) => other.startsWith(word))); };
    const items = tools.items();
    const notes = tools.notes();
    const lessonName = (item, index) => `${tr('Clase', 'Lesson')} ${index + 1}`;
    const shown = new Set(); // clases que ya salen: su guía no se repite
    const own = items.flatMap((item) => {
        const matches = has(item.text.title) ? [{ href: tools.lessonHref(item.id, Math.max(item.next, 0)), title: item.text.title, meta: `${tr('Curso', 'Course')} · ${item.percent}%` }] : [];
        return [...matches, ...item.text.lessons.flatMap(([title, summary], index) => {
            if (!has(title, summary)) return [];
            shown.add(`${item.id}:${index}`);
            return [{ href: tools.lessonHref(item.id, index), title, meta: `${item.text.title} · ${lessonName(item, index)}${item.done[index] ? ` · ${tr('Completada', 'Completed')}` : ''}` }];
        })];
    });
    const written = [
        ...items.flatMap((item) => pagesOf(item, notes).filter(({ key }) => has(notes[key] ?? '')).map((page) => ({ href: '#notes', title: around(notes[page.key], asked), meta: `${tr('Nota', 'Note')} · ${item.text.title}${page.kind === 'lesson' ? ` · ${lessonName(item, page.lesson)}` : ''}` }))),
        ...tools.marks().flatMap((mark) => {
            const item = items.find((entry) => entry.id === mark.course);
            return item && has(mark.text) ? [{ href: tools.lessonHref(item.id, mark.lesson, mark.time), title: mark.text, meta: `${tr('Marca', 'Mark')} ${tools.clock(mark.time)} · ${item.text.lessons[mark.lesson]?.[0] ?? ''}` }] : [];
        }),
        ...readEntries().filter((entry) => entry.kind === 'note' && has(entry.title, entry.text)).map((entry) => ({ href: `#calendar/${entry.date}`, title: entry.title, meta: `${tr('Nota del calendario', 'Calendar note')} · ${new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { dateStyle: 'medium' }).format(new Date(`${entry.date}T12:00`))}` }))
    ];
    const materials = courseMaterials(items).flatMap(({ item, list }) => list.filter((entry) => (entry.type === 'guide'
        ? !shown.has(`${item.id}:${entry.lesson}`) && has(entry.name, entry.steps.join(' ')) : has(entry.name)))
        .map((entry) => ({ href: tools.lessonHref(item.id, entry.lesson), title: entry.name, meta: `${item.text.title} · ${lessonName(item, entry.lesson)}` })));
    const places = sections().filter((section) => starts(section.names, section.synonyms))
        .sort((a, b) => starts(b.names) - starts(a.names));
    const catalog = courses.filter((course) => !course.archived && !items.some((item) => item.id === course.id)).filter((course) => {
        const text = courseText(course);
        const school = schools.find((entry) => entry.topic === course.topic);
        return has(text.title, text.description, course.title, englishCourses[course.id]?.[0], school ? t(school.title) : '');
    }).sort((a, b) => isForSale(b) - isForSale(a)).map((course) => ({ href: tools.courseHref(course.id), title: courseText(course).title, meta: saleSummary(course) }));
    const orders = tools.orders().filter((row) => has(row.order, row.title)).map((row) => ({ href: '#billing', order: row.order, title: `${tr('Pedido', 'Order')} ${row.order}`, meta: row.meta }));
    return fit([
        { title: tr('Tu equipo', 'Your team'), icon: 'user', rows: findStudents(has) },
        { title: tr('Mis cursos y clases', 'My courses and lessons'), icon: 'book', rows: own },
        { title: tr('Tareas', 'Assignments'), icon: 'practice', rows: findWork(has) },
        { title: tr('Mis notas y marcas', 'My notes and marks'), icon: 'notes', rows: written },
        { title: tr('Mis salidas', 'My outings'), icon: 'compass', rows: findOutings(has) },
        { title: tr('Guías y archivos', 'Guides and files'), icon: 'doc', rows: materials },
        { title: tr('Secciones del campus', 'Campus sections'), icon: 'compass', rows: places },
        { title: tr('Catálogo', 'Catalog'), icon: 'cap', rows: catalog },
        { title: tr('Pedidos', 'Orders'), icon: 'card', rows: orders }
    ].filter((group) => group.rows.length));
}
// Reparte los ocho lugares: uno por grupo y el resto, en orden, para que ningún grupo esconda a otro.
function fit(groups) {
    const size = groups.map(() => 0);
    for (let left = MAX, added = true; left > 0 && added;) {
        added = false;
        groups.forEach((group, index) => { if (left > 0 && size[index] < group.rows.length) { size[index] += 1; left -= 1; added = true; } });
    }
    return groups.map((group, index) => ({ ...group, rows: group.rows.slice(0, size[index]) })).filter((group) => group.rows.length);
}
// La parte de la nota donde está lo que se busca, no siempre su comienzo.
function around(text, asked) {
    const flat = text.replace(/\s+/g, ' ').trim();
    const at = Math.max(0, plain(flat).indexOf(asked[0] ?? ''));
    const from = at > 40 ? flat.lastIndexOf(' ', at - 20) + 1 : 0;
    return `${from ? '…' : ''}${flat.slice(from, from + 80)}${flat.length > from + 80 ? '…' : ''}`;
}

// En el celular la ventana ocupa la pantalla: antes de escribir ofrece a dónde ir, con lo que no está en la barra de abajo.
const FIRST = ['tareas', 'notas', 'catalogo', 'certificados', 'pagos'];
const start = () => `<section aria-labelledby="search-start"><h2 id="search-start">${tools.icon('compass')}${tr('Ir a una sección', 'Go to a section')}</h2>
    <ul>${sections().filter(({ href }) => FIRST.includes(campusRead(href).slice(1))).map((row) => `<li><a href="${esc(row.href)}"><strong>${esc(row.title)}</strong><small>${esc(row.meta)}</small></a></li>`).join('')}</ul></section>`;

function draw() {
    const query = $('campus-q').value.trim();
    const box = $('campus-results');
    if (!query) { box.hidden = !(isPhone() && dialog().open); box.innerHTML = box.hidden ? '' : start(); return; }
    const groups = words(query).length ? find(query) : [];
    const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
    const inCatalog = `<button class="search-catalog" type="button" data-search-catalog>${tools.icon('search')}<span>${tr(`Buscar «${esc(query)}» en el catálogo`, `Search the catalog for “${esc(query)}”`)}</span></button>`;
    box.hidden = false;
    box.innerHTML = `<p class="sr-only" role="status">${total === 1 ? tr('1 resultado', '1 result') : tr(`${total} resultados`, `${total} results`)}</p>
        ${total ? groups.map((group, index) => `<section aria-labelledby="search-group-${index}"><h2 id="search-group-${index}">${tools.icon(group.icon)}${group.title}</h2>
            <ul>${group.rows.map((row) => `<li><a href="${esc(row.href)}"${row.order ? ` data-receipt="${esc(row.order)}"` : ''}><strong>${esc(row.title)}</strong><small>${esc(row.meta)}</small></a></li>`).join('')}</ul></section>`).join('')
        : `<p>${tr('No encontramos nada con esas palabras. Prueba con otras, o pregúntale al equipo en el', 'We found nothing with those words. Try others, or ask the team in the')} <a href="#chat">chat</a>.</p>`}${inCatalog}`;
}

function clear() { $('campus-q').value = ''; draw(); }

// ── Encima de la página ── dentro de una clase y en el celular, la misma barra se muda a una ventana mientras se usa y después vuelve a su lugar.
const dialog = () => $('campus-search-dialog');
let place = null; // el lugar de la barra en el encabezado
function openOver() {
    if (dialog().open) return;
    $('ws-player')?.pause(); // se retoma en el mismo minuto
    place ??= Object.assign(document.createElement('span'), { hidden: true });
    const form = $('campus-search');
    form.replaceWith(place);
    dialog().prepend(form);
    dialog().setAttribute('aria-label', tr('Buscar en el campus', 'Search the campus'));
    dialog().showModal();
    if (isPhone()) { $('campus-q').placeholder = tr('Buscar en el campus', 'Search the campus'); draw(); } // la frase larga no cabe
    $('campus-q').focus();
}
const putBack = () => {
    if (!place?.isConnected) return;
    clear();
    place.replaceWith($('campus-search'));
    $('campus-q').placeholder = tr($('campus-q').dataset.esPlaceholder, $('campus-q').dataset.enPlaceholder);
};
export function openSearch() {
    if (document.body.classList.contains('campus-aula') || isPhone()) openOver(); else $('campus-q').focus();
}

export function setupSearch(shared) {
    tools = shared;
    const form = $('campus-search');
    const links = () => [...$('campus-results').querySelectorAll('a, [data-search-catalog]')];
    const toCatalog = () => { const text = $('campus-q').value.trim(); dialog().close(); clear(); tools.openCatalog(text); };
    $('campus-q').addEventListener('input', draw);
    $('campus-q').addEventListener('focus', () => { if ($('campus-q').value.trim() && $('campus-results').hidden) draw(); });
    form.addEventListener('submit', (event) => { event.preventDefault(); links()[0]?.click(); });
    form.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            // Dentro de la ventana, la primera vez borra lo escrito y la segunda la cierra.
            if ($('campus-q').value) { event.preventDefault(); clearField($('campus-q')); }
            return;
        }
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        const list = links();
        if (!list.length) return;
        event.preventDefault();
        const at = list.indexOf(document.activeElement);
        const next = event.key === 'ArrowDown' ? Math.min(at + 1, list.length - 1) : at - 1;
        (list[next] ?? $('campus-q')).focus();
    });
    $('campus-results').addEventListener('click', (event) => {
        if (event.target.closest('[data-search-catalog]')) { toCatalog(); return; }
        const link = event.target.closest('a[href^="#"]');
        if (!link) return;
        // Después de seguir el enlace: si se quitara antes, el navegador no llegaría a abrirlo.
        setTimeout(() => { dialog().close(); clear(); }, 0);
    });
    document.addEventListener('click', (event) => {
        if (event.target.closest('[data-open-search]')) openSearch();
        else if (event.target.closest('#campus-search-close') || (event.target === dialog() && !isPhone())) dialog().close(); // en el celular ocupa la pantalla: se cierra con su botón
        else if (!event.target.closest('#campus-search')) $('campus-results').hidden = true;
    });
    dialog().addEventListener('close', putBack);
    addEventListener('hashchange', () => { if (dialog().open) dialog().close(); $('campus-results').hidden = true; });
}
