// Las hojas de una organización en PDF: el recibo de un pago y la propuesta de una página. Devuelven los datos para statementPdf
// (statements.js); las usan el campus y el panel. Textos y precios salen de lo que se escribió, sin agregar promesas.
import { PLANS } from './organization-plans.js';

// Sin ui.js, que en el panel dibujaría cosas del sitio: el idioma sale de la página, que el campus y el panel ya marcan.
const tr = (es, en) => (globalThis.document?.documentElement?.lang === 'en' ? en : es);
const FOOTER = 'Solara · solarafieldschool.com';
const locale = () => tr('es', 'en-US');
const day = (date) => new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
export const dollars = (cents) => `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100)} USD`;
export const planName = (plan) => (PLANS[plan] ? tr(PLANS[plan].es, PLANS[plan].en) : plan);
export const METHODS = { paypal: () => 'PayPal', transfer: () => tr('Transferencia', 'Bank transfer'), other: () => tr('Otro medio', 'Other') };

export const receiptPaper = (organization, payment) => ({
    footer: FOOTER, title: tr('Recibo de pago', 'Payment receipt'), kicker: tr('Organizaciones', 'Organizations'), stamp: payment.voided ? tr('ANULADO', 'VOID') : undefined,
    facts: [[tr('Recibo', 'Receipt'), payment.id], [tr('Organización', 'Organization'), organization], [tr('Fecha del pago', 'Payment date'), day(payment.paidOn)], [tr('Medio', 'Method'), `${METHODS[payment.method]()}${payment.reference ? ` · ${payment.reference}` : ''}`]],
    columns: [{ label: tr('Concepto', 'Description'), width: .5 }, { label: tr('Período', 'Period'), width: .32 }, { label: tr('Monto', 'Amount'), width: .18, align: 'right' }],
    rows: [[`${planName(payment.plan)} · ${tr(`${payment.seats} asientos`, `${payment.seats} seats`)}`, `${day(payment.from)} – ${day(payment.to)}`, dollars(payment.cents)]],
    total: ['Total', dollars(payment.cents)],
    notes: [tr('Este recibo confirma un pago recibido. No es una factura fiscal.', 'This receipt confirms a payment received. It is not a tax invoice.')]
});

/** El resumen público de un plan: la misma hoja, sin nombre de campamento. */
export const planPaper = (plan, every) => { const paper = proposalPaper({ camp: '', contact: '', plan, seats: PLANS[plan].seats, cents: PLANS[plan][every], every, starts: '', courses: [], note: '' }); return { ...paper, title: `Solara · ${planName(plan)}`, facts: paper.facts.slice(1, 3) }; };

/** `offer`: { camp, contact, plan, seats, cents, every: 'pilot' | 'quarter' | 'year', starts, courses: [título], note } */
export function proposalPaper({ camp, contact, plan, seats, cents, every, starts, courses, note }, today = new Date().toISOString().slice(0, 10)) {
    const term = { pilot: tr('por el piloto de 90 días', 'for the 90-day pilot'), quarter: tr('por trimestre, por adelantado', 'per quarter, in advance'), year: tr('por año, por adelantado', 'per year, in advance') }[every];
    const { projects } = PLANS[plan];
    return {
        footer: FOOTER, title: tr(`Propuesta para ${camp}`, `Proposal for ${camp}`), kicker: tr('Formación de personal', 'Staff training'),
        facts: [[tr('Para', 'For'), contact || camp], [tr('Fecha', 'Date'), day(today)], [tr('Plan', 'Plan'), planName(plan)], [tr('Empieza', 'Starts'), starts ? day(starts) : tr('Por acordar', 'To be agreed')]],
        summary: [[String(seats), tr('personas a la vez', 'people at a time')], [dollars(cents), term]],
        columns: [{ label: tr('Qué incluye', 'What’s included'), width: .36 }, { label: tr('Detalle', 'Details'), width: .64 }],
        rows: [
            [tr('Qué resuelve', 'What it solves'), tr('Cada temporada entra personal nuevo y la formación vuelve a empezar. Aquí se asigna una vez, se ve quién terminó y el registro queda cuando alguien se va.', 'New staff join every season and training starts over. Here you assign it once, see who finished, and the record stays when someone leaves.')],
            [tr('Cursos de tu ruta', 'Courses in your track'), courses.join(', ') || tr('Los elegimos juntos entre los cursos abiertos', 'We choose them together from the open courses')],
            [tr('Campus para quien dirige', 'Director’s campus'), tr('Cursos con fecha de inicio y fin, avance de cada persona, recordatorios, informes en PDF y CSV', 'Courses with start and end dates, each person’s progress, reminders, PDF and CSV reports')],
            [tr('Campus para tu equipo', 'Campus for your team'), tr('Clases en línea, ejercicios con nota y certificado de finalización', 'Online lessons, graded exercises and a certificate of completion')],
            [tr('Asesoría', 'Advice'), projects ? tr(`Consultas por escrito y ${projects} ${projects === 1 ? 'trabajo a la medida' : 'trabajos a la medida'} por trimestre`, `Written questions and ${projects} custom ${projects === 1 ? 'project' : 'projects'} per quarter`) : tr('Consultas por escrito durante el piloto', 'Written questions during the pilot')],
            [tr('Condiciones', 'Terms'), tr('El precio cubre el período indicado. Al terminar, ustedes deciden si siguen.', 'The price covers the period shown. When it ends, you decide whether to continue.')],
            ...(note ? [[tr('Acordado con ustedes', 'Agreed with you'), note]] : [])
        ],
        notes: [tr('Cuando una persona sale, su asiento queda libre para otra. Cada persona conserva su cuenta y sus certificados.', 'When someone leaves, their seat is free for someone else. Each person keeps their account and certificates.'), tr('Los cursos no son una acreditación oficial ni certifican requisitos legales o de seguridad. Esta propuesta no es un contrato.', 'The courses are not an official accreditation and do not certify legal or safety requirements. This proposal is not a contract.')]
    };
}
