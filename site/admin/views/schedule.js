// Lo que sale en una fecha (artículos y avisos): cómo se dice el día y la hora, los campos para elegirlos, la ventana para cambiarlos
// y el matasellos que confirma. La hora es siempre la de Costa Rica.
import { esc } from '../core/format.js';
import { field } from '../core/html.js';
import { tr, lang, locale } from '../core/language.js';
import { DEFAULT_TIME, schoolParts } from '../../js/schedule-rules.js';
import { SCHOOL_ZONE, plusDays, schoolDay } from '../../js/school-time.js';

const format = (options) => (iso) => new Intl.DateTimeFormat(lang() === 'es' ? 'es-CR' : 'en-US', { timeZone: SCHOOL_ZONE, ...options }).format(new Date(iso)).replace(/\s(?=[ap]\.?\s?m)/i, '\u00a0');
const longDay = format({ weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = format({ weekday: 'short', month: 'short', day: 'numeric' });
const hour = format({ hour: 'numeric', minute: '2-digit' });

// «lunes, 28 de diciembre, 8:00 a. m.» y, en una lista, «lun, 28 dic, 8:00 a. m.».
export const scheduleText = (iso) => `${longDay(iso)}, ${hour(iso)}`;
export const scheduleShort = (iso) => `${shortDay(iso)}, ${hour(iso)}`;
// «en 5 días», «mañana», «hoy»: por días de Costa Rica.
export function untilText(iso, now = Date.now()) {
    const days = Math.round((Date.parse(`${schoolDay(iso)}T00:00:00Z`) - Date.parse(`${schoolDay(now)}T00:00:00Z`)) / 864e5);
    return new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(days, 'day');
}

// Día y hora. `names`: cómo se llaman los campos al enviarlos. Sin fecha todavía, propone mañana a las 8.
export function scheduleFields(iso, names, { ahead, now = Date.now() } = {}) {
    const today = schoolDay(now);
    const { day, time } = iso ? schoolParts(iso) : { day: plusDays(today, 1), time: DEFAULT_TIME };
    return `${field(names[0], tr('Día', 'Day'), day, { type: 'date', attrs: `min="${today}" max="${plusDays(today, ahead)}"` })}${field(names[1], tr('Hora de Costa Rica', 'Time in Costa Rica'), time, { type: 'time' })}`;
}

// Cambiar la fecha sin abrir todo lo demás. `cancel`: el botón que deja de programarlo.
export const rescheduleForm = ({ title, name, iso, ahead, cancel, note }) => `<form novalidate class="sched-form"><h2>${esc(title)}</h2><p class="adm-muted">${esc(name)}</p>
    <div class="adm-form">${scheduleFields(iso, ['publish_on', 'publish_time'], { ahead })}</div><p class="sched-says" data-says role="status"></p>${note ? `<p class="adm-muted adm-small">${esc(note)}</p>` : ''}
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn danger ghost sched-stop" type="button" data-stop>${esc(cancel)}</button><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button><button class="adm-btn" type="submit">${tr('Guardar fecha', 'Save date')}</button></div></form>`;

// ---------- Matasellos ----------

// Tinta de un solo color (la del texto): la fecha en el centro, el nombre de la escuela alrededor y las ondas al lado.
// `ahead`: todavía no sale, así que el borde va punteado.
let turn = 0;
export function postmark(iso, { ahead = false } = {}) {
    turn += 1;
    const [month, date, year] = [format({ month: 'short' })(iso).replace('.', '').toUpperCase(), format({ day: 'numeric' })(iso), format({ year: 'numeric' })(iso)];
    return `<svg class="sched-mark" viewBox="0 0 92 64" width="92" height="64" fill="none" stroke="currentColor" aria-hidden="true"><path id="mark-${turn}" d="M32 9.4a22.6 22.6 0 1 1-.01 0" stroke="none"/>
        <circle cx="32" cy="32" r="30" stroke-width="1.6"${ahead ? ' stroke-dasharray="4 3.2"' : ''}/><circle cx="32" cy="32" r="18.5" stroke-width="1"/>
        <g fill="currentColor" stroke="none" font-family="Inter, system-ui, sans-serif" font-weight="700" text-anchor="middle"><text font-size="6" text-anchor="start"><textPath href="#mark-${turn}" textLength="139">SOLARA FIELD SCHOOL · COSTA RICA ·</textPath></text>
        <text x="32" y="26" font-size="7.5" letter-spacing=".6">${esc(month)}</text><text x="32" y="37.5" font-size="13">${esc(date)}</text><text x="32" y="45.5" font-size="6.6" letter-spacing=".5">${esc(year)}</text></g>
        ${[20, 27, 34, 41].map((y) => `<path stroke-width="1.3" stroke-linecap="round" d="M62 ${y}c4-3 6-3 9 0s6 3 9 0 6-3 9 0"/>`).join('')}</svg>`;
}
