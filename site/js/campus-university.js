// Secciones del campus propias de una universidad: calendario (campus-calendar.js), historial académico y constancias
// (campus-records.js) y materiales (campus-materials.js). Aquí se registran y se piden los datos que comparten. Las
// sesiones abiertas (campus-sessions.js) van en el perfil.
import { $, tr } from './ui.js';
import { backend, api, flush } from './backend.js';
import { loadCertificates, demoFolio } from './certificates.js';
import { examsLeft } from './coursework.js';
import { calendarView, repaintCalendar, setupCalendar } from './campus-calendar.js';
import { recordView, repaintRecord, setupRecords, measureVideos } from './campus-records.js';
import { materialsView, paintFieldSheet, setupMaterials } from './campus-materials.js';
import { outingsView, outingsReady, setupOutings } from './campus-outings.js';
import { notesView, notesReady, setupNotes } from './campus-notes.js';
import { setupSessions } from './campus-sessions.js';
import { WORK, setupAssignments } from './campus-assignments.js';
import { ORGANIZATION, setupOrganization } from './campus-organization.js';
import { TEAM_TALK, setupTeamTalk } from './campus-team-talk.js';
import { passportView, repaintPassport, setupPassport } from './campus-passport.js';

export { requirementsList, courseRequirements } from './campus-records.js';
export { sessionsCard, setupSessions } from './campus-sessions.js';

let tools = null;

// ── Certificados y avisos con fecha ── se piden al abrir una sección que los usa. `certState`: 'loading', 'ready' o 'failed'.
let certificates = null;
let notices = null;
let certState = backend ? 'loading' : 'ready';
let problem = false; // no se pudieron pedir los avisos

// En la demostración, lo que se haya enviado desde el panel de demostración de este mismo navegador.
function demoNotices(items) {
    try {
        const rows = JSON.parse(localStorage.getItem('solara-demo-admin-data'))?.notifications ?? [];
        return rows.filter((row) => row.event_on && !row.withdrawn_at && (row.audience === 'all' || (row.audience === 'course' && items.some((item) => item.id === row.course_id))))
            .map((row) => ({ id: row.id, titleEs: row.title_es, titleEn: row.title_en, bodyEs: row.body_es, bodyEn: row.body_en, link: row.link, eventOn: row.event_on, eventTime: row.event_time }));
    } catch { return []; }
}
function sources() {
    if (backend) return { certificates: [...(certificates?.values() ?? [])], certState, notices: notices ?? [], problem };
    const items = tools.items();
    return { certificates: items.filter((item) => item.status === 'done' && !examsLeft(item.id).length).map((item) => ({ folio: demoFolio(item.id), course: item.id, lessons: item.total, demo: true, revoked: false })), certState, notices: demoNotices(items), problem: false };
}
let loading = null;
function loadSources() {
    if (!backend) return Promise.resolve();
    loading ??= (async () => {
        // Primero sale lo que falte por guardar: el servidor emite el certificado al recibir la última clase.
        await flush().catch(() => { /* sin conexión: lo dirá la consulta */ });
        const [certs, dated] = await Promise.all([loadCertificates(), api('GET', '/api/me/notifications?filter=dates').catch(() => null)]);
        certificates = certs ?? certificates;
        certState = certs ? 'ready' : certificates ? certState : 'failed';
        notices = Array.isArray(dated?.notifications) ? dated.notifications : notices;
        problem = !dated && !notices;
    })().finally(() => { loading = null; });
    return loading;
}
const calendarSources = () => { const data = sources(); return { ...data, certificates: data.certificates.filter((cert) => !cert.demo) }; };

async function refresh() {
    await loadSources();
    repaintCalendar(calendarSources());
    repaintRecord();
    repaintPassport();
}

export const UNIVERSITY = {
    calendario: { name: () => tr('Calendario', 'Calendar'), view: (items, route) => calendarView(items, route, calendarSources()), ready: () => { if (backend) refresh(); } },
    historial: {
        name: () => tr('Historial académico', 'Academic record'), view: (items) => recordView(items),
        ready(items) { if (backend) refresh(); else measureVideos(items).then((changed) => { if (changed) repaintRecord(); }); }
    },
    pasaporte: { name: () => tr('Pasaporte de campo', 'Field passport'), view: (items) => passportView(items), ready: () => { if (backend) refresh(); } },
    materiales: { name: () => tr('Materiales', 'Materials'), view: (items) => materialsView(items), ready: () => { paintFieldSheet().catch(() => { /* sin la vista previa la hoja igual se descarga */ }); } },
    notas: { name: () => tr('Mis notas', 'My notes'), view: (items) => notesView(items), ready: notesReady },
    salidas: { name: () => tr('Mis salidas', 'My outings'), view: (items, route) => outingsView(items, route), ready: outingsReady },
    ...ORGANIZATION,
    ...TEAM_TALK,
    ...WORK
};

export function setupUniversity(shared) {
    tools = { ...shared, sources, loadSources, calendarSources };
    setupCalendar(tools);
    setupRecords(tools);
    setupMaterials(tools);
    setupOutings(tools);
    setupNotes(tools);
    setupSessions(tools);
    setupPassport(tools);
    setupAssignments(tools);
    setupOrganization(tools);
    setupTeamTalk(tools);
    document.addEventListener('click', (event) => {
        if (event.target.closest('[data-uni-print]')) print();
        if (event.target.closest('[data-uni-retry]')) { if (certState === 'failed') certState = 'loading'; refresh().then(() => $('view-title')?.focus({ preventScroll: true })); }
    });
}
