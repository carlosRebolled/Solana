// Los espacios del campus: el personal de siempre, el de quien dirige una organización y el de quien pertenece a su equipo. Es la misma
// página con otro menú y otro inicio; se cambia con el selector de arriba del menú y nada de la cuenta deja de estar disponible.
import { $, tr, esc } from './ui.js';
import { account, backend } from './data.js';
import { demoTeams } from './demo-team.js';
import { schoolToday } from './course-sale.js';
import { windowState } from './course-window.js';

const KEY = 'solara-campus-space';
const PERSONAL = 'personal';
// Secciones que solo tienen sentido para quien dirige.
const DIRECTOR = ['estudiantes', 'calificaciones', 'asignaciones', 'fechas', 'diplomas', 'avisos', 'informe', 'asesoria', 'competencias'];

/** Las organizaciones de la cuenta: { id, name, role }. En la demostración, dos de ejemplo. */
export const teams = () => (backend ? account.organizations ?? [] : demoTeams());
const directed = () => teams().find((row) => row.role === 'director');

const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let chosen = saved();

/** La organización del espacio abierto; null en el campus personal. */
export function space() {
    if (chosen === PERSONAL) return null;
    // Quien está en una organización llega a su campus; en la demostración se empieza por el personal.
    return teams().find((row) => row.id === chosen) ?? (backend ? directed() ?? teams()[0] ?? null : null);
}
/** En el campus del equipo, los cursos que asignó la organización; null en los demás espacios, donde no se separa nada. */
export const campCourses = () => { const now = space(); return now?.role === 'staff' ? now.courses ?? null : null; };
/** Las fechas de un curso en el campus del equipo si hoy no se puede ver: { state: 'soon' | 'closed', opensOn, dueOn }; null si está abierto. */
export function closedForTeam(id) {
    const now = space();
    const dates = now?.role === 'staff' ? now.windows?.find((row) => row.course === id) : null;
    const state = dates ? windowState(dates, schoolToday()) : 'open';
    return state === 'open' ? null : { state, ...dates };
}
export const inTeam = () => space()?.role === 'staff';
export const directs = () => space()?.role === 'director';
/** El pasaporte de logros es solo del campus personal: las organizaciones no lo tienen (decisión del 30 de diciembre de 2026). */
export const hasPassport = () => !space();

export function enterSpace(id) {
    chosen = id;
    try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento, dura lo que la página abierta */ }
}

/** Una dirección de una organización abre su espacio, aunque se llegue desde un aviso o un enlace guardado. */
export function followRoute({ view, rest }) {
    if (DIRECTOR.includes(view)) {
        // «#report/<organización>», desde el resumen del mes, abre esa; con varias, no la primera.
        const asked = teams().find((row) => row.id === rest[0] && row.role === 'director') ?? (directs() ? null : directed());
        if (asked && asked.id !== space()?.id) enterSpace(asked.id);
        return;
    }
    if (!['organizacion', 'mensajes', 'manuales'].includes(view)) return;
    const team = teams().find((row) => row.id === rest[0]);
    if (team) { if (team.id !== space()?.id) enterSpace(team.id); } else if (!rest[0] && !space() && teams().length) enterSpace((directed() ?? teams()[0]).id);
}

const role = (row) => (row.role === 'director' ? tr('Dirección', 'Director') : tr('Estudiante', 'Student'));
export const spaceName = () => (!space() ? tr('Campus virtual', 'Virtual campus') : directs() ? tr('Campus directivo', 'Director campus') : tr('Campus del equipo', 'Team campus'));

/** El menú, el selector y los accesos del celular, según el espacio. */
export function paintSpace() {
    const now = space();
    const kind = !now ? PERSONAL : now.role;
    document.body.dataset.space = kind;
    for (const nav of document.querySelectorAll('#campus-side .campus-nav')) nav.hidden = nav.dataset.space !== kind;
    const label = document.querySelector('.campus-brand small');
    // Sin data-es ni data-en: el idioma lo pone esta función, que se llama con cada dibujo.
    if (label) { delete label.dataset.es; delete label.dataset.en; label.textContent = spaceName(); }
    const own = document.querySelector('#campus-nav [data-view="organizacion"]');
    if (own) own.hidden = !backend || !teams().length;
    const box = $('campus-spaces');
    box.hidden = !teams().length;
    if (box.hidden || box.contains(document.activeElement) && box.dataset.now === kind + now?.id + tr('es', 'en')) return;
    box.dataset.now = kind + now?.id + tr('es', 'en');
    const focused = box.contains(document.activeElement);
    box.innerHTML = `<label for="campus-space">${tr('Estás en', 'You are in')}</label><select id="campus-space">
        ${teams().map((row) => `<option value="${esc(row.id)}"${row.id === now?.id ? ' selected' : ''}>${esc(row.name)} · ${role(row)}</option>`).join('')}
        <option value="${PERSONAL}"${now ? '' : ' selected'}>${tr('Mi campus personal', 'My personal campus')}</option></select>`;
    if (focused) $('campus-space').focus();
}

export function setupSpaces(redraw) {
    document.addEventListener('change', (event) => {
        if (event.target.id !== 'campus-space') return;
        enterSpace(event.target.value);
        if (/^#?(home)?$/.test(location.hash)) redraw(); else location.hash = '#home';
    });
}
