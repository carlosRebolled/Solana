// Vistas del negocio con organizaciones: el tablero, el seguimiento de cada una (pasos del piloto, encuestas y pagos) y la propuesta.
import { esc, money, dateText, pill, plural, schoolDay, when } from '../core/format.js';
import { field, select, factRow, formFoot } from '../core/html.js';
import { tr } from '../core/language.js';
import { PLANS } from '../../js/organization-plans.js';
import { PILOT_STEPS } from '../../js/team-rules.js';
import { METHODS, dollars } from '../../js/organization-papers.js';
import { courseTitle } from './agreements.js';
import { planName, trackCourses } from './organizations.js';

const usd = (cents) => (cents === null || cents === undefined ? '—' : money(cents / 100));
const percent = (value) => (value === null ? '—' : `${value} %`);

/** Lo que queda de cada plan al mes después de las horas de asesoría, con el costo por hora que se escriba. */
export const marginRows = (plans, hourly) => plans.map((row) => { const cost = Math.round((row.minutes / 60) * hourly * 100); return { ...row, cost, left: row.cents - cost }; });
export const marginTable = (plans, hourly) => (plans.length ? `<table class="adm-table"><thead><tr><th>${tr('Plan', 'Plan')}</th><th>${tr('Clientes', 'Customers')}</th><th>${tr('Ingreso al mes', 'Monthly income')}</th><th>${tr('Asesoría este mes', 'Advice this month')}</th><th>${tr('Queda', 'Left')}</th></tr></thead><tbody>${marginRows(plans, hourly).map((row) => `<tr><td>${esc(planName(row.plan))}</td><td>${row.organizations}</td><td>${usd(row.cents)}</td><td>${row.minutes} min${hourly ? ` · ${usd(row.cost)}` : ''}</td><td>${hourly ? usd(row.left) : '—'}</td></tr>`).join('')}</tbody></table>` : `<p class="adm-muted">${tr('Todavía no hay planes pagados.', 'There are no paid plans yet.')}</p>`);

export function boardView({ totals, plans, organizations }, hourly = 0) {
    return `<div class="adm-dialog-body" id="organization-business"><h2>${tr('Tablero de organizaciones', 'Organizations dashboard')}</h2>
    ${factRow([[tr('Organizaciones abiertas', 'Open organizations'), `${totals.active} (${totals.paying} ${tr('con plan', 'on a plan')}, ${totals.pilots} ${tr('en piloto', 'on a pilot')})`], [tr('Ingreso mensual', 'Monthly income (MRR)'), usd(totals.mrr)], [tr('Ingreso anual', 'Yearly income (ARR)'), usd(totals.arr)], [tr('Promedio por cliente al mes', 'Monthly average per customer'), usd(totals.average)],
        [tr('Del piloto a un plan', 'Pilot to paid'), `${percent(totals.conversion)} (${totals.converted} / ${totals.pilotsDone})`], [tr('Renovación', 'Renewal'), `${percent(totals.renewal)} (${totals.renewed} / ${totals.renewed + totals.lost})`]])}
    ${totals.unpriced ? `<p>${pill(plural(totals.unpriced, tr('plan sin su pago acordado: no se suma', 'plan without its agreed price: not counted'), tr('planes sin su pago acordado: no se suman', 'plans without their agreed price: not counted')), 'warn')}</p>` : ''}
    <h3>${tr('Uso de cada organización', 'Use by organization')}</h3>
    <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>${tr('Organización', 'Organization')}</th><th>${tr('Entraron', 'Joined')}</th><th>${tr('Empezaron', 'Started')}</th><th>${tr('Terminaron', 'Finished')}</th><th>${tr('Días hasta empezar', 'Days to start')}</th></tr></thead><tbody>${organizations.length ? organizations.map((row) => `<tr><td><strong>${esc(row.name)}</strong> ${row.open ? (row.quiet ? pill(tr('Poco uso', 'Low use'), 'warn') : '') : pill(tr('Cerrada', 'Closed'))}<br><span class="adm-muted adm-small">${esc(planName(row.plan))}</span></td><td>${percent(row.joined)}<br><span class="adm-muted adm-small">${row.people} / ${row.people + row.invited}</span></td><td>${percent(row.started)}</td><td>${percent(row.finished)}</td><td>${row.startDays ?? '—'}</td></tr>`).join('') : `<tr><td colspan="5">${tr('Todavía no hay organizaciones.', 'There are no organizations yet.')}</td></tr>`}</tbody></table></div>
    <p class="adm-muted adm-small">${tr('Entraron: de las personas invitadas. Empezaron y terminaron: de los cursos asignados. «Poco uso»: dos semanas después, menos de la mitad empezó.', 'Joined: out of people invited. Started and finished: out of courses assigned. “Low use”: after two weeks, fewer than half have started.')}</p>
    <h3>${tr('Qué deja cada plan', 'What each plan leaves')}</h3>
    <div class="adm-form">${field('hourly', tr('Costo de una hora de asesoría, en USD', 'Cost of an hour of advice, in USD'), hourly || '', { type: 'number', attrs: 'min="0" max="1000" step="1" inputmode="numeric"', help: tr('Se guarda solo en este navegador. No incluye comisiones ni otros gastos.', 'Saved only in this browser. It doesn’t include fees or other costs.') })}</div>
    <div class="adm-table-wrap" id="board-margin">${marginTable(plans, hourly)}</div>
    <div class="adm-form-foot"><button class="adm-btn" type="button" data-close>${tr('Listo', 'Done')}</button></div></div>`;
}

const RENEW = { yes: () => tr('Sí quiere seguir', 'Wants to continue'), maybe: () => tr('Todavía no sabe', 'Not sure yet'), no: () => tr('No quiere seguir', 'Doesn’t want to continue') };
function surveyView({ surveys }) {
    const of = (moment) => surveys.find((row) => row.moment === moment);
    const [start, end] = [of('start'), of('end')];
    if (!start && !end) return `<p class="adm-muted">${tr('Todavía no responden. Les sale en el inicio de su campus: al empezar y en las últimas tres semanas.', 'No answers yet. It appears on their campus home page: at the start and in the last three weeks.')}</p>`;
    return factRow([[tr('Horas al mes coordinando, al empezar', 'Hours a month coordinating, at the start'), start ? String(start.hours) : '—'], [tr('Al terminar', 'At the end'), end ? String(end.hours) : '—'], ...(end ? [[tr('Reportes útiles', 'Useful reports'), `${end.reports} / 5`], [tr('Satisfacción', 'Satisfaction'), `${end.satisfaction} / 5`], [tr('Seguir', 'Continue'), RENEW[end.renew]()]] : [])]) + (end?.comment ? `<p>${esc(end.comment)}</p>` : '');
}
const paymentRow = (row) => `<li data-payment="${esc(row.id)}"><span><strong>${dollars(row.cents)}</strong> ${row.voided ? pill(tr('Anulado', 'Void')) : ''}<br><span class="adm-muted adm-small">${esc(row.id)} · ${METHODS[row.method]()}${row.reference ? ` · ${esc(row.reference)}` : ''}</span></span><span>${dateText(row.paidOn)}<br><span class="adm-muted adm-small">${dateText(row.from)} – ${dateText(row.to)}</span></span><span class="adm-actions"><button class="adm-btn ghost sm" type="button" data-receipt>${tr('Recibo', 'Receipt')}</button>${row.voided ? '' : `<button class="adm-btn ghost sm" type="button" data-void>${tr('Anular', 'Void')}</button>`}</span></li>`;
export const followView = (organization, { steps, surveys, payments }) => `<div class="adm-dialog-body" id="organization-follow"><h2>${tr('Seguimiento', 'Follow-up')} · ${esc(organization.name)}</h2>
    <h3>${tr('Pasos del piloto', 'Pilot steps')}</h3><div>${PILOT_STEPS.map(([id, es, en]) => `<label class="adm-check"><input type="checkbox" data-step="${id}" ${steps[id] ? 'checked' : ''}><span>${esc(tr(es, en))}${steps[id] ? ` <small class="adm-muted">${when(steps[id])}</small>` : ''}</span></label>`).join('')}</div>
    <h3>${tr('Lo que respondió quien dirige', 'What the director answered')}</h3>${surveyView({ surveys })}
    <h3>${tr('Pagos', 'Payments')}</h3>${payments.length ? `<ul class="adm-list">${payments.map(paymentRow).join('')}</ul>` : `<p class="adm-muted">${tr('No hay pagos anotados.', 'No payments recorded.')}</p>`}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-pay>${tr('Anotar un pago', 'Record a payment')}</button><button class="adm-btn" type="button" data-close>${tr('Listo', 'Done')}</button></div></div>`;

export const paymentForm = (today) => `<form novalidate><h2>${tr('Anotar un pago recibido', 'Record a payment received')}</h2><p class="adm-muted">${tr('No cobra nada ni cambia la fecha del plan: deja el recibo listo para quien dirige.', 'It doesn’t charge anything or change the plan’s date: it makes the receipt available to the director.')}</p><div class="adm-form">
    ${field('amount', tr('Monto en USD', 'Amount in USD'), '', { type: 'number', required: true, attrs: 'min="0.01" max="100000" step="0.01" inputmode="decimal" autofocus' })}
    ${select('method', tr('Medio', 'Method'), Object.entries(METHODS).map(([id, name]) => [id, name()]), 'paypal')}
    ${field('paid_on', tr('Fecha del pago', 'Payment date'), today, { type: 'date', required: true })}
    ${field('reference', tr('Número de la operación (opcional)', 'Transaction number (optional)'), '', { attrs: 'maxlength="80" autocomplete="off"' })}
    ${field('period_from', tr('Paga desde', 'Covers from'), today, { type: 'date', required: true })}${field('period_to', tr('Hasta', 'To'), '', { type: 'date', required: true })}</div>${formFoot()}</form>`;

/** Lo publicado para un plan, en dólares; vacío si se acuerda con cada quien. */
export const priceOf = (plan, every = 'quarter') => (PLANS[plan][every] ? PLANS[plan][every] / 100 : '');
export const proposalForm = (organization, courses) => `<form novalidate><h2>${tr('Propuesta de una página', 'One-page proposal')}</h2><div class="adm-form">
    ${field('camp', tr('Campamento u organización', 'Camp or organization'), organization?.name, { required: true, attrs: 'maxlength="80" autofocus' })}${field('contact', tr('A quién va (opcional)', 'Who it’s for (optional)'), '', { attrs: 'maxlength="80"' })}
    ${select('plan', 'Plan', Object.keys(PLANS).map((plan) => [plan, planName(plan)]), organization?.plan ?? 'essential')}${field('seats', tr('Asientos', 'Seats'), organization?.seats ?? PLANS.essential.seats, { type: 'number', required: true, attrs: 'min="1" max="5000" step="1"' })}
    ${field('amount', tr('Precio en USD', 'Price in USD'), priceOf(organization?.plan ?? 'essential'), { type: 'number', required: true, attrs: 'min="1" max="100000" step="0.01" inputmode="decimal"' })}${select('every', tr('Se paga', 'Paid'), [['quarter', tr('Por trimestre', 'Quarterly')], ['year', tr('Por año', 'Yearly')], ['pilot', tr('Una vez, por el piloto', 'Once, for the pilot')]], organization?.plan === 'pilot' ? 'pilot' : 'quarter')}
    ${field('starts', tr('Empieza (opcional)', 'Starts (optional)'), '', { type: 'date' })}
    <fieldset class="adm-field wide adm-choices"><legend>${tr('Cursos de la propuesta', 'Courses in the proposal')}</legend>${trackCourses(organization, courses).map((course) => `<label class="adm-check"><input type="checkbox" data-track-course value="${esc(course.id)}" ${course.checked ? 'checked' : ''}><span>${esc(courseTitle(courses, course.id))}</span></label>`).join('')}</fieldset>
    ${field('note', tr('Algo que acordaron (opcional)', 'Something you agreed (optional)'), '', { type: 'textarea', wide: true, attrs: 'maxlength="300"' })}</div>${formFoot(tr('Descargar PDF', 'Download PDF'))}</form>`;
export const today = () => schoolDay(new Date().toISOString());
