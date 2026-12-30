// Pedidos → Metas: lo que entró en un mes contra la meta que escribió la administración.
import { esc, money } from '../core/format.js';
import { field, formFoot, head } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { meter } from '../core/charts.js';
import { locale, tr } from '../core/language.js';
import { GOALS } from '../../js/income-goals.js';
import { moveMonth, thisMonth } from '../../js/months.js';

export const orderTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Partes de pedidos', 'Parts of orders')}">${[['', tr('Pedidos', 'Orders')], ['metas', tr('Metas del mes', 'Monthly goals')]]
    .map(([ver, text]) => `<a href="${listUrl('pedidos', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

export const monthName = (month) => { const text = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`)); return text[0].toUpperCase() + text.slice(1); };
const percent = (got, goal) => Math.round((got / goal) * 100);

export function goalsView({ month, income, goals }, now = thisMonth()) {
    const step = (to, text) => `<a class="adm-btn ghost sm" href="${listUrl('pedidos', { ver: 'metas', mes: to })}">${text}</a>`;
    const row = ([key, es, en]) => {
        const [got, goal] = [income[key], goals[key]];
        const left = goal ? goal - got : 0;
        return `<tr><td class="is-main" data-label="${tr('Ingresos', 'Income')}"><strong>${tr(es, en)}</strong></td><td class="num" data-label="${tr('Entró', 'Received')}">${money(got / 100)}</td><td class="num" data-label="${tr('Meta', 'Goal')}">${goal === null ? `<span class="adm-muted">${tr('Sin meta', 'No goal')}</span>` : money(goal / 100)}</td>
            <td data-label="${tr('Avance', 'Progress')}">${goal ? meter({ value: Math.max(0, Math.min(got, goal)), max: goal, label: `${percent(got, goal)} %` }) : '—'}</td><td class="num" data-label="${tr('Falta', 'Left')}">${goal ? (left > 0 ? money(left / 100) : tr('Cumplida', 'Reached')) : '—'}</td></tr>`;
    };
    return `${head(tr('Pedidos', 'Orders'), tr('Lo que entró en el mes, sin lo devuelto ni los pedidos de prueba, contra la meta que escribió la administración.', 'What came in during the month, without refunds or test orders, against the goal set by the administration.'), `<button class="adm-btn" type="button" data-edit-goals>${tr('Escribir las metas', 'Set the goals')}</button>`)}
        ${orderTabs('metas')}
        <div class="adm-row-between" style="margin:18px 0"><h2 style="margin:0">${esc(monthName(month))}</h2><div class="adm-actions">${step(moveMonth(month, -1), tr('Mes anterior', 'Previous month'))}${month < now ? step(moveMonth(month, 1), tr('Mes siguiente', 'Next month')) : ''}</div></div>
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Ingresos', 'Income')}</th><th class="num">${tr('Entró', 'Received')}</th><th class="num">${tr('Meta', 'Goal')}</th><th>${tr('Avance', 'Progress')}</th><th class="num">${tr('Falta', 'Left')}</th></tr></thead><tbody>${GOALS.map(row).join('')}</tbody></table></div>
        <p class="adm-muted adm-small">${tr(`Pagos de organizaciones en el mes: ${money(income.organizations / 100)}. Las rutas no se venden aparte: su renglón es la parte de las ventas que corresponde a cursos de alguna ruta.`, `Organization payments this month: ${money(income.organizations / 100)}. Paths are not sold separately: their row is the share of sales from courses that belong to a path.`)}</p>`;
}

export const goalsForm = (month, goals) => `<form novalidate><h2>${tr('Metas de', 'Goals for')} ${esc(monthName(month))}</h2><p class="adm-muted adm-small">${tr('En dólares. Deja vacío lo que no tenga meta.', 'In US dollars. Leave blank anything without a goal.')}</p><div class="adm-form">
    ${GOALS.map(([key, es, en], index) => field(key, tr(es, en), goals[key] === null ? '' : goals[key] / 100, { type: 'number', wide: true, attrs: `min="0" step="0.01" inputmode="decimal"${index ? '' : ' autofocus'}` })).join('')}</div>${formFoot()}</form>`;
